using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace SysOne.ProjectOne
{
    internal sealed partial class Launcher
    {
        Panel productPanel;
        FlowLayoutPanel productBar;
        INativeProduct native;
        WebView2 productView;
        string userFolder,
            activeProduct,
            activeAccount;
        bool productBusy;
        System.Threading.CancellationTokenSource downloadCancel;
        string downloadingProduct;
        readonly Timer verifyTimer = new Timer { Interval = 60000 };
        const string LayerName = "SYSONE • Control Center";

        async Task<byte[]> PrivateGet(string path, int limit, string json = null, bool allowMissing = false)
        {
            var uri = new Uri(start, path);
            var cookies = await view.CoreWebView2.CookieManager.GetCookiesAsync(uri.AbsoluteUri);
            using (
                var handler = new HttpClientHandler
                {
                    AllowAutoRedirect = false,
                    UseCookies = false,
                }
            )
            using (var client = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(20) })
            using (
                var request = new HttpRequestMessage(
                    json == null ? HttpMethod.Get : HttpMethod.Post,
                    uri
                )
            )
            {
                if (json != null)
                {
                    request.Headers.TryAddWithoutValidation(
                        "Origin",
                        start.GetLeftPart(UriPartial.Authority)
                    );
                    request.Content = new StringContent(json, Encoding.UTF8, "application/json");
                }
                foreach (var cookie in cookies)
                    if (cookie.Name == "sysone_session")
                    {
                        request.Headers.TryAddWithoutValidation(
                            "Cookie",
                            "sysone_session=" + cookie.Value
                        );
                        break;
                    }
                using (
                    var res = await client.SendAsync(
                        request,
                        HttpCompletionOption.ResponseHeadersRead
                    )
                )
                {
                    if(allowMissing && res.StatusCode == HttpStatusCode.NotFound) return null;
                    res.EnsureSuccessStatusCode();
                    using (var stream = await res.Content.ReadAsStreamAsync())
                    using (var buffer = new MemoryStream())
                    {
                        var block = new byte[16384];
                        int read;
                        while ((read = await stream.ReadAsync(block, 0, block.Length)) > 0)
                        {
                            if (buffer.Length + read > limit)
                                throw new InvalidDataException("Javob hajmi limitdan oshdi.");
                            buffer.Write(block, 0, read);
                        }
                        return buffer.ToArray();
                    }
                }
            }
        }

        async Task<Envelope> AuthorizeProduct(string id)
        {
            if (!PackageFormat.Id(id) || isLocalBundle || (start.IsLoopback && !privateStaging))
                throw new InvalidDataException("Onlayn litsenziyani tasdiqlash kerak.");
            var direct = await PrivateGet("/api/v1/distribution/" + id, 2000000, null, true);
            var envelope = PackageFormat.Parse<Envelope>(direct ?? await PrivateGet("/api/v1/packages/" + id, 2000000));
            if (string.IsNullOrWhiteSpace(envelope.account))
                throw new InvalidDataException("Akkaunt tasdiqlanmadi.");
            return envelope;
        }

        string DataFolder(string account)
        {
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "SysOne",
                "ProjectOne",
                privateStaging ? "StagingAccounts" : "Accounts",
                PackageFormat.Digest(Encoding.UTF8.GetBytes(account))
            );
        }

        async Task SendInstalledInventory(string request)
        {
            string account = null;
            var ids = new List<string>();
            try
            {
                if (isLocalBundle || (start.IsLoopback && !privateStaging))
                    return;
                var serializer = new System.Web.Script.Serialization.JavaScriptSerializer();
                var me = serializer.DeserializeObject(
                    Encoding.UTF8.GetString(await PrivateGet("/api/v1/me", 32768))
                ) as Dictionary<string, object>;
                if (me == null || !(me["profile"] is Dictionary<string, object> person)
                    || !(person["id"] is string id)) return;
                account = id;
                var folder = DataFolder(account);
                var trust = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "product-key.json");
                if (privateStaging)
                    trust = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "SysOne", "ProjectOne", "Staging", "product-key.json");
#if SYSONE_WINDOWS_QA
                trust = Environment.GetEnvironmentVariable("SYSONE_QA_PRODUCT_KEY");
                folder = Environment.GetEnvironmentVariable("SYSONE_QA_ACCOUNT_ROOT");
#endif
                if (File.Exists(trust))
                {
                    var root = InstallRoot(folder);
                    if (Directory.Exists(root))
                    {
                        var store = new PackageStore(root, PackageFormat.Parse<PublicKey>(File.ReadAllBytes(trust)));
                        ids = await Task.Run(() => store.InstalledIds(account));
                    }
                }
            }
            catch (Exception) { ids.Clear(); }
            if (account != null && !IsDisposed && SameOrigin(view.Source.AbsoluteUri)
                && view.Source.AbsolutePath.StartsWith("/project-one/platform/", StringComparison.Ordinal))
                view.CoreWebView2.PostWebMessageAsJson(
                    new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(
                        new { kind = "installed-inventory", request, account, ids }));
        }

        async Task ProductAction(string action, string id, DownloadJob job=null, System.Threading.CancellationToken cancellation=default(System.Threading.CancellationToken), string expectedAccount=null)
        {
            if(action=="pause"){
                if(downloadCancel==null||downloadingProduct!=id)throw new InvalidOperationException("Faol yuklama yo‘q.");
                downloadCancel.Cancel(); return;
            }
            if (productBusy || productPanel != null)
                throw new InvalidOperationException("Boshqa amal davom etmoqda.");
            productBusy = true;
            try
            {
                var envelope = await AuthorizeProduct(id);
                cancellation.ThrowIfCancellationRequested();
                if(expectedAccount!=null&&envelope.account!=expectedAccount)throw new InvalidOperationException("Hisob o‘zgardi.");
                var folder = DataFolder(envelope.account);
                var trust = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "product-key.json");
                if (privateStaging)
                    trust = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "SysOne",
                        "ProjectOne",
                        "Staging",
                        "product-key.json"
                    );
#if SYSONE_WINDOWS_QA
                trust = Environment.GetEnvironmentVariable("SYSONE_QA_PRODUCT_KEY");
                folder = Environment.GetEnvironmentVariable("SYSONE_QA_ACCOUNT_ROOT");
#endif
                if (!File.Exists(trust))
                    throw new InvalidDataException(
                        "Ushbu Launcher nashrida paket imzolovchi kaliti sozlanmagan."
                    );
                var key=PackageFormat.Parse<PublicKey>(File.ReadAllBytes(trust));
                var store = new PackageStore(InstallRoot(folder),key);
                if (action == "install")
                {
                    var manifest=PackageFormat.Verify(envelope,id,key);
                    if(job!=null){
                        job.version=manifest.version;job.phase="download";
                        job.total=manifest.runtime=="windows.exe/1"
                            ? manifest.files.SelectMany(file=>file.chunks).GroupBy(ch=>ch.sha256).Sum(g=>(long)g.First().bytes)
                            : manifest.files.Sum(file=>file.bytes);
                        PublishQueue();
                    }
                    downloadingProduct=id;downloadCancel=System.Threading.CancellationTokenSource.CreateLinkedTokenSource(cancellation);
                    try{
                        var token=downloadCancel.Token;
                        Action<long,long> progress=(done,total)=>{
                            if(!IsDisposed&&IsHandleCreated)BeginInvoke((Action)(()=>{
                                if(job!=null){
                                    if(activeJob!=job||job.state!="running")return;
                                    job.done=Math.Max(job.done,done);job.total=total;
                                }else if(QueueSurface())view.CoreWebView2.PostWebMessageAsJson(new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new {kind="download-progress",product=id,done,total}));
                            }));
                        };
                        Action<string> phase=value=>{
                            if(job!=null&&!IsDisposed&&IsHandleCreated)BeginInvoke((Action)(()=>{if(activeJob==job){job.phase=value;PublishQueue();}}));
                        };
                        if(manifest.runtime=="windows.exe/1"){
                            await Task.Run(async()=>{
                                using(var source=new DirectDownload(manifest,n=>{if(job!=null)System.Threading.Interlocked.Add(ref job.NetworkBytes,n);}))
                                    await store.Install(id,envelope,h=>source.Get(h,token),token,progress,phase);
                            });
                        }else{
                            await store.Install(id,envelope,async h=>{
                                token.ThrowIfCancellationRequested();
                                var bytes=await PrivateGet("/api/v1/packages/"+id+"/objects/"+h,1048576);
                                if(job!=null)System.Threading.Interlocked.Add(ref job.NetworkBytes,bytes.Length);
                                token.ThrowIfCancellationRequested();return bytes;
                            },token,progress,phase);
                        }
                    }finally{downloadCancel.Dispose();downloadCancel=null;downloadingProduct=null;}
                    return;
                }
                if (action == "uninstall")
                {
                    store.Uninstall(id);
                    return;
                }
                if (action == "rollback")
                {
                    store.Rollback(id);
                    return;
                }
                string files;
                var m = store.Open(id, out files);
                if(m.runtime=="windows.exe/1")throw new InvalidOperationException("Windows EXE Runtime hali ulanmagan; mahsulot diskka o‘rnatilgan.");
                userFolder = folder;
                activeAccount = envelope.account;
                activeProduct = id;
                productPanel = new Panel
                {
                    Dock = DockStyle.Fill,
                    BackColor = Color.FromArgb(13, 26, 43),
                };
                Controls.Add(productPanel);
                productPanel.BringToFront();
                if (m.runtime == "native.canvas/1")
                {
                    var saved = Path.Combine(folder, "Saves", id + ".json");
                    native = new NativeCanvas(
                        File.ReadAllBytes(Path.Combine(files, m.entry)),
                        File.Exists(saved) ? File.ReadAllBytes(saved) : null
                    );
                    productPanel.Controls.Add(native.Surface);
                    native.Surface.Focus();
                }
                else
                {
                    productView = new WebView2 { Dock = DockStyle.Fill };
                    productPanel.Controls.Add(productView);
                    var profile = Path.Combine(folder, "WebProducts", id);
                    var env = await CoreWebView2Environment.CreateAsync(null, profile);
                    await productView.EnsureCoreWebView2Async(env);
                    var core = productView.CoreWebView2;
                    var origin = "https://product.sysone.invalid";
                    core.Settings.AreHostObjectsAllowed = false;
                    core.Settings.AreDevToolsEnabled = false;
                    core.Settings.IsWebMessageEnabled = false;
                    core.Settings.AreDefaultContextMenusEnabled = false;
                    core.Settings.AreBrowserAcceleratorKeysEnabled = false;
                    core.SetVirtualHostNameToFolderMapping(
                        "product.sysone.invalid",
                        files,
                        CoreWebView2HostResourceAccessKind.DenyCors
                    );
                    Func<string, bool> local = value =>
                        Uri.TryCreate(value, UriKind.Absolute, out var u)
                        && u.GetLeftPart(UriPartial.Authority) == origin;
                    core.NavigationStarting += (_, e) =>
                    {
                        if (!local(e.Uri))
                            e.Cancel = true;
                    };
                    core.FrameNavigationStarting += (_, e) =>
                    {
                        if (!local(e.Uri))
                            e.Cancel = true;
                    };
                    core.NewWindowRequested += (_, e) =>
                    {
                        e.Handled = true;
                    };
                    core.DownloadStarting += (_, e) =>
                    {
                        e.Cancel = true;
                    };
                    core.PermissionRequested += (_, e) =>
                    {
                        e.State = CoreWebView2PermissionState.Deny;
                    };
                    core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
                    core.WebResourceRequested += (_, e) =>
                    {
                        if (!local(e.Request.Uri))
                            e.Response = env.CreateWebResourceResponse(null, 403, "Denied", "");
                    };
                    productView.KeyDown += (_, e) =>
                    {
                        if (e.Control && e.KeyCode == Keys.K)
                        {
                            e.Handled = true;
                            BeginInvoke((Action)ToggleProductBar);
                        }
                    };
                    core.ProcessFailed += (_, e) =>
                    {
                        BeginInvoke(
                            (Action)(
                                () =>
                                {
                                    CloseProduct();
                                    MessageBox.Show("Mahsulot jarayoni to‘xtadi.", "SysOne");
                                }
                            )
                        );
                    };
                    core.Navigate(origin + "/" + m.entry);
                    productView.Focus();
                }
                BuildProductBar();
                verifyTimer.Start();
            }
            catch
            {
                if (productPanel != null)
                    CloseProduct();
                throw;
            }
            finally
            {
                productBusy = false;
            }
        }

        void BuildProductBar()
        {
            productBar = new FlowLayoutPanel
            {
                Dock = DockStyle.Bottom,
                Height = 62,
                Padding = new Padding(10),
                BackColor = Color.FromArgb(24, 40, 62),
                AccessibleName = LayerName,
                Visible = false,
            };
            Action<string, Action> add = (name, fn) =>
            {
                var button = new Button
                {
                    Text = name,
                    AutoSize = true,
                    Height = 36,
                    BackColor = Color.WhiteSmoke,
                };
                button.Click += (_, e) =>
                {
                    try
                    {
                        fn();
                    }
                    catch (Exception ex)
                    {
                        MessageBox.Show(ex.Message, "SysOne");
                    }
                };
                productBar.Controls.Add(button);
            };
            add("Qaytish", ToggleProductBar);
            if (native != null)
            {
                add("Saqlash", SaveNative);
                var cloud = new Button
                {
                    Text = "Bulutga nusxa",
                    AutoSize = true,
                    BackColor = Color.WhiteSmoke,
                };
                cloud.Click += async (_, e) =>
                {
                    try
                    {
                        await SyncNative();
                        cloud.Text = "Nusxa saqlandi";
                    }
                    catch (Exception ex)
                    {
                        MessageBox.Show(ex.Message, "SysOne");
                    }
                };
                productBar.Controls.Add(cloud);
            }
            var shot = new Button
            {
                Text = "Ekran rasmi",
                AutoSize = true,
                BackColor = Color.WhiteSmoke,
            };
            shot.Click += async (_, e) =>
            {
                try
                {
                    await Screenshot();
                }
                catch (Exception ex)
                {
                    MessageBox.Show(ex.Message, "SysOne");
                }
            };
            productBar.Controls.Add(shot);
            var record = new Button
            {
                Text = "Videoni yozish",
                AutoSize = true,
                BackColor = Color.WhiteSmoke,
            };
            record.Click += (_, e) =>
            {
                try
                {
                    if (recording == null)
                        StartRecording();
                    else
                        StopRecording();
                    record.Text = recording == null ? "Videoni yozish" : "Yozuvni tugatish";
                }
                catch (Exception ex)
                {
                    MessageBox.Show(ex.Message, "SysOne");
                }
            };
            productBar.Controls.Add(record);
            add("Mahsulotni yopish", CloseProduct);
            productPanel.Controls.Add(productBar);
            productBar.BringToFront();
            var menu = new Button
            {
                Text = "☰",
                AccessibleName = "Control Center (Ctrl+K)",
                Size = new Size(44, 36),
                Anchor = AnchorStyles.Top | AnchorStyles.Right,
                Location = new Point(productPanel.ClientSize.Width - 54, 10),
                BackColor = Color.WhiteSmoke,
            };
            menu.Click += (_, e) => ToggleProductBar();
            productPanel.Controls.Add(menu);
            menu.BringToFront();
        }

        void ToggleProductBar()
        {
            if (productBar == null)
                return;
            productBar.Visible = !productBar.Visible;
            native?.Suspend(productBar.Visible);
            if (productBar.Visible)
                productBar.Controls[0].Focus();
            else if (native != null)
                native.Surface.Focus();
            else
                productView?.Focus();
        }

        void SaveNative()
        {
            if (native == null)
                return;
            var dir = Path.Combine(userFolder, "Saves");
            Directory.CreateDirectory(dir);
            string file = Path.Combine(dir, activeProduct + ".json"),
                pending = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
            File.WriteAllBytes(pending, native.Save());
            if (File.Exists(file))
                File.Replace(pending, file, file + ".bak");
            else
                File.Move(pending, file);
        }

        void CloseProduct()
        {
            verifyTimer.Stop();
            try
            {
                StopRecording();
                SaveNative();
            }
            finally
            {
                native = null;
                productView = null;
                productBar = null;
                if (productPanel != null)
                {
                    Controls.Remove(productPanel);
                    productPanel.Dispose();
                    productPanel = null;
                }
                activeProduct = null;
                activeAccount = null;
                view.Focus();
            }
        }

        async void CheckRuntime(object sender, EventArgs args)
        {
            var id = activeProduct;
            if (id == null)
                return;
            try
            {
                var permit = await AuthorizeProduct(id);
                if (activeProduct == id && permit.account != activeAccount)
                    CloseProduct();
            }
            catch
            {
                if (activeProduct == id)
                    CloseProduct();
            }
        }

        protected override bool ProcessCmdKey(ref Message msg, Keys keys)
        {
            if (productPanel != null && keys == (Keys.Control | Keys.K))
            {
                ToggleProductBar();
                return true;
            }
            return base.ProcessCmdKey(ref msg, keys);
        }
    }
}
