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
        WindowsExeHost windowsRuntime;
        IDisposable runtimeLease;
        Label runtimeMetrics;
        readonly Timer exeTimer=new Timer{Interval=80};
        DateTime nextRuntimeMetrics;
        bool windowsGameMinimized;
        bool verifyingRuntime;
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
            var packages = new List<InstalledPackageInfo>();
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
                        packages = await Task.Run(() => store.InstalledPackages(account));
                        ids=packages.Select(p=>p.product).ToList();
                    }
                }
            }
            catch (Exception) { ids.Clear();packages.Clear(); }
            if (account != null && !IsDisposed && SameOrigin(view.Source.AbsoluteUri)
                && view.Source.AbsolutePath.StartsWith("/project-one/platform/", StringComparison.Ordinal))
                view.CoreWebView2.PostWebMessageAsJson(
                    new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(
                        new { kind = "installed-inventory", request, account, ids, packages }));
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
                        job.version=manifest.version;job.phase=manifest.runtime=="windows.exe/1"?"planning":"download";job.reused=0;job.deltaPlanned=false;
                        job.total=manifest.runtime=="windows.exe/1"
                            ? 0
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
                            byte[] contentKey=null;
                            try{
                            if(manifest.encryption!=null){
                                if(start.Scheme!="https"&&!(privateStaging&&start.IsLoopback))throw new InvalidDataException("HTTPS kerak.");
                                var digest=PackageFormat.Digest(Convert.FromBase64String(envelope.manifest));
                                var serializer=new System.Web.Script.Serialization.JavaScriptSerializer();
                                var result=serializer.Deserialize<Dictionary<string,string>>(Encoding.UTF8.GetString(await PrivateGet("/api/v1/distribution-key/"+id,4096,serializer.Serialize(new {digest}))));
                                if(result["account"]!=envelope.account||result["digest"]!=digest||!System.Text.RegularExpressions.Regex.IsMatch(result["contentKey"],@"\A[a-f0-9]{128}\z"))throw new InvalidDataException("Paket kaliti mos emas.");
                                var hex=result["contentKey"];contentKey=Enumerable.Range(0,64).Select(i=>Convert.ToByte(hex.Substring(i*2,2),16)).ToArray();
                                if(PackageFormat.Digest(contentKey)!=manifest.encryption.keyCommitment)throw new InvalidDataException("Paket kaliti tasdiqlanmadi.");
                                token.ThrowIfCancellationRequested();
                            }
                            await Task.Run(async()=>{
                                using(var source=new DirectDownload(manifest,n=>{if(job!=null)System.Threading.Interlocked.Add(ref job.NetworkBytes,n);},contentKey))
                                    await store.Install(id,envelope,h=>source.Get(h,token),token,progress,phase,(needed,reused)=>{
                                        if(job!=null&&!IsDisposed&&IsHandleCreated)BeginInvoke((Action)(()=>{if(activeJob==job){job.total=needed;job.reused=reused;job.deltaPlanned=true;PublishQueue();}}));
                                    });
                            });
                            }finally{if(contentKey!=null)Array.Clear(contentKey,0,contentKey.Length);}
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
                if(action!="open")throw new InvalidOperationException("Runtime amali yaroqsiz.");
                runtimeLease=store.AcquireRuntimeLock(id);
                var installed=await Task.Run(()=>{string payload;var installedManifest=store.OpenForAccount(id,envelope.account,out payload);return Tuple.Create(installedManifest,payload);});
                var m=installed.Item1;var files=installed.Item2;
                var authorized=PackageFormat.Verify(envelope,id,key);
                if(m.runtime!=authorized.runtime)throw new InvalidDataException("O‘rnatilgan Runtime nashri mos emas. Yangilang.");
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
                if(m.runtime=="windows.exe/1"){
                    windowsRuntime=new WindowsExeHost();
                    var host=windowsRuntime;var account=envelope.account;
                    PrepareWindowsGameControls();
                    MinimizeForWindowsGame();
                    await host.Start(Path.Combine(files,m.entry),id,Path.Combine(folder,"Saves",id),m.version,envelope.account,(achievement,progress)=>ReportAchievement(host,id,account,achievement,progress),request=>RequestSaveTicket(host,id,account,request),()=>RequestGameIntegration(host,id,account));
                    if(windowsRuntime!=host||!host.Running)throw new InvalidOperationException("O‘yin ishga tushmadi.");
                    nextRuntimeMetrics=DateTime.UtcNow;exeTimer.Start();
                    RecordDesktopEvent("runtime-standalone-started");
                }
                else if (m.runtime == "native.canvas/1")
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
                if(windowsRuntime==null)BuildProductBar();
                verifyTimer.Start();
            }
            catch
            {
                if (productPanel != null || runtimeLease != null)
                    CloseProduct();
                throw;
            }
            finally
            {
                productBusy = false;
            }
        }

        void PrepareWindowsGameControls()
        {
            // This is a launcher-only session screen, never an overlay on the game.
            productPanel.Controls.Add(new Label{
                Dock=DockStyle.Fill,Text="O‘yin alohida oynada ishlamoqda.\nAlt+Tab orqali o‘yinga qayting.",
                TextAlign=ContentAlignment.MiddleCenter,ForeColor=Color.WhiteSmoke,Font=new Font(Font.FontFamily,16)
            });
            BuildProductBar();
        }

        void MinimizeForWindowsGame()
        {
            if(DesktopClosing)return;
            windowsGameMinimized=true;
            if(tray!=null)HideDesktop();
            else WindowState=FormWindowState.Minimized;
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
                Visible = windowsRuntime != null,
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
            if(windowsRuntime!=null)add("Fonga o‘tish", MinimizeForWindowsGame);
            else add("Qaytish", ToggleProductBar);
            add("Audit (F9)", OpenAuditWindow);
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
            if(windowsRuntime!=null){
                runtimeMetrics=new Label{Text="CPU / RAM",AutoSize=true,ForeColor=Color.WhiteSmoke,Margin=new Padding(8,12,8,0)};productBar.Controls.Add(runtimeMetrics);
            }else{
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
            }
            if(windowsRuntime==null)add("Mahsulotni yopish",CloseProduct);
            else{
                var exit=new Button{Text="O‘yinni yopish",AutoSize=true,Height=36,BackColor=Color.WhiteSmoke};
                exit.Click+=async(_,e)=>{
                    exit.Enabled=false;var current=windowsRuntime;
                    try{
                        if(current==null)return;
                        var closed=await current.RequestClose();
                        if(windowsRuntime!=current)return;
                        if(closed||MessageBox.Show(this,"Mahsulot javob bermadi yoki hali ishlamoqda. Majburan to‘xtatish saqlanmagan ishni yo‘qotishi mumkin. Davom etasizmi?","SysOne · Force stop",MessageBoxButtons.YesNo,MessageBoxIcon.Warning)==DialogResult.Yes)
                            CloseProduct();
                    }finally{if(windowsRuntime==current&&!DesktopClosing)exit.Enabled=true;}
                };productBar.Controls.Add(exit);
            }
            productPanel.Controls.Add(productBar);
            // Keep the controls visible in the restored launcher, not the game.
            // Dock the bottom bar before laying out the status label.
            if(windowsRuntime!=null){
                productBar.SendToBack();
                productPanel.PerformLayout();
                return;
            }
            productBar.BringToFront();
            // Keep the existing compact mouse menu for canvas/web products.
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
            if (productBar == null || windowsRuntime != null)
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

        Task<SdkGameIntegration> RequestGameIntegration(WindowsExeHost host,string product,string account)
        {
            var result=new TaskCompletionSource<SdkGameIntegration>(TaskCreationOptions.RunContinuationsAsynchronously);
            if(IsDisposed||!IsHandleCreated){result.TrySetResult(null);return result.Task;}
            try{BeginInvoke((Action)(async()=>{
                try{
                    if(DesktopClosing||windowsRuntime!=host||!host.Running||activeProduct!=product||activeAccount!=account||start.Scheme!="https"){result.TrySetResult(null);return;}
                    var json=new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new {product,account});
                    var raw=await PrivateGet("/api/v1/multiplayer/integration",4096,json);
                    var reply=PackageFormat.Parse<SdkGameIntegration>(raw);
                    result.TrySetResult(!DesktopClosing&&windowsRuntime==host&&host.Running&&activeProduct==product&&activeAccount==account&&reply!=null&&reply.Valid(product)?reply:null);
                }catch(Exception){result.TrySetResult(null);}
            }));}catch(InvalidOperationException){result.TrySetResult(null);}
            return result.Task;
        }

        Task<SdkSaveTicket> RequestSaveTicket(WindowsExeHost host,string product,string account,SdkRequest request)
        {
            var result=new TaskCompletionSource<SdkSaveTicket>(TaskCreationOptions.RunContinuationsAsynchronously);
            if(IsDisposed||!IsHandleCreated){result.TrySetResult(null);return result.Task;}
            try{BeginInvoke((Action)(async()=>{
                try{
                    if(DesktopClosing||windowsRuntime!=host||!host.Running||activeProduct!=product||activeAccount!=account||start.Scheme!="https"){result.TrySetResult(null);return;}
                    var serializer=new System.Web.Script.Serialization.JavaScriptSerializer();
                    var json=serializer.Serialize(new {product,account,operation=request.operation,slot=request.slot,@base=request.baseVersion,version=request.version,size=request.size,digest=request.digest});
                    var raw=await PrivateGet("/api/v1/game-saves/ticket",4096,json);
                    var reply=PackageFormat.Parse<SdkSaveTicket>(raw);
                    if(windowsRuntime!=host||activeProduct!=product||activeAccount!=account||!host.Running||reply==null){result.TrySetResult(null);return;}
                    if(reply.missing&&request.operation=="download"){result.TrySetResult(reply);return;}
                    Uri uri;
                    if(reply.size<1||reply.size>16777216||!PackageFormat.Id(reply.version)||!System.Text.RegularExpressions.Regex.IsMatch(reply.digest??"",@"\A[a-f0-9]{64}\z")||!System.Text.RegularExpressions.Regex.IsMatch(reply.ticket??"",@"\A[A-Za-z0-9_-]{32}\z")||!Uri.TryCreate(reply.url,UriKind.Absolute,out uri)||uri.Scheme!="https"||!uri.IsDefaultPort||uri.AbsolutePath!="/v1/save"||uri.UserInfo.Length!=0||uri.Query.Length!=0||uri.Fragment.Length!=0){result.TrySetResult(null);return;}
                    if(request.operation=="upload"&&(reply.digest!=request.digest||reply.size!=request.size||reply.baseVersion!=request.baseVersion)){result.TrySetResult(null);return;}
                    if(request.operation=="download"&&!string.IsNullOrEmpty(request.version)&&reply.version!=request.version){result.TrySetResult(null);return;}
                    result.TrySetResult(reply);
                }catch(Exception){result.TrySetResult(null);}
            }));}catch(InvalidOperationException){result.TrySetResult(null);}
            return result.Task;
        }

        Task<bool> ReportAchievement(WindowsExeHost host,string product,string account,string achievement,long progress)
        {
            var result=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            if(IsDisposed||!IsHandleCreated){result.TrySetResult(false);return result.Task;}
            try{BeginInvoke((Action)(async()=>{
                try{
                    if(DesktopClosing||windowsRuntime!=host||!host.Running||activeProduct!=product||activeAccount!=account){result.TrySetResult(false);return;}
                    var serializer=new System.Web.Script.Serialization.JavaScriptSerializer();
                    var json=serializer.Serialize(new {product,account,achievement,progress});
                    var bytes=await PrivateGet("/api/v1/game-achievements/report",4096,json);
                    var reply=serializer.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(bytes));
                    result.TrySetResult(windowsRuntime==host&&activeAccount==account&&reply.TryGetValue("accepted",out var accepted)&&accepted is bool ok&&ok);
                }catch(Exception){result.TrySetResult(false);}
            }));}catch(InvalidOperationException){result.TrySetResult(false);}
            return result.Task;
        }

        void ExeTick(object sender,EventArgs args)
        {
            var runtime=windowsRuntime;if(runtime==null)return;
            try{
                if(!runtime.Running){RecordDesktopEvent("runtime-process-exited-"+runtime.ExitCodeDiagnostic);CloseProduct();return;}
                // A game may minimize, recreate its window or switch display mode.
                // Only process exit and authorization govern the active session.
                if(DateTime.UtcNow>=nextRuntimeMetrics){nextRuntimeMetrics=DateTime.UtcNow.AddSeconds(1);if(runtimeMetrics!=null)runtimeMetrics.Text=runtime.Metrics();}
            }catch(Exception ex){RecordDesktopEvent("runtime-tick-failed-"+ex.GetType().Name);CloseProduct();}
        }

        void CloseProduct()
        {
            verifyTimer.Stop();exeTimer.Stop();
            bool restoreLauncher=windowsGameMinimized&&!DesktopClosing&&(hiddenToTray||WindowState==FormWindowState.Minimized);
            windowsGameMinimized=false;
            try
            {
                StopRecording();
                SaveNative();
            }
            finally
            {
                windowsRuntime?.Dispose();windowsRuntime=null;runtimeMetrics=null;
                runtimeLease?.Dispose();runtimeLease=null;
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
                if(restoreLauncher)RestoreDesktop();
                if(Visible&&!DesktopClosing)view.Focus();
            }
        }

        async void CheckRuntime(object sender,EventArgs args)
        {
            var id=activeProduct;var account=activeAccount;var surface=productPanel;
            if(id==null||surface==null||verifyingRuntime)return;
            verifyingRuntime=true;
            try{
                var permit=await AuthorizeProduct(id);
                if(productPanel==surface&&permit.account!=account){RecordDesktopEvent("runtime-account-changed");CloseProduct();}
            }catch(Exception ex){if(productPanel==surface){RecordDesktopEvent("runtime-authorization-failed-"+ex.GetType().Name);CloseProduct();}}
            finally{verifyingRuntime=false;}
        }

        protected override bool ProcessCmdKey(ref Message msg, Keys keys)
        {
            if(keys==Keys.F9){OpenAuditWindow();return true;}
            if(tray!=null&&keys==(Keys.Control|Keys.Shift|Keys.M)){HideDesktop();return true;}
            if (productPanel != null && windowsRuntime == null && keys == (Keys.Control | Keys.K))
            {
                ToggleProductBar();
                return true;
            }
            return base.ProcessCmdKey(ref msg, keys);
        }
    }
}
