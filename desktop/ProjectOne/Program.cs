using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace SysOne.ProjectOne
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            VerifiedLauncherUpdate update=null;
            using(var instance=new InstanceGate(args)){
                if(!instance.IsPrimary)return;
                using(var launcher=new Launcher(args,instance)){Application.Run(launcher);update=launcher.PendingInstaller;}
            }
            if(update!=null)try{update.StartInstaller();}catch(Exception){MessageBox.Show("Installer qayta tekshiruvdan o‘tmadi yoki ochilmadi.","SysOne");}
        }
    }

    internal sealed partial class Launcher : Form
    {
        private readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
        private readonly string[] arguments;
        private Uri start;
        private Icon liveIcon;
        private bool fullScreen = true;
        private bool isLocalBundle;

        [DllImport("user32.dll")]
        private static extern bool DestroyIcon(IntPtr icon);

        internal Launcher(string[] args, InstanceGate instance)
        {
            arguments = args;
            instanceGate=instance;
            verifyTimer.Tick += CheckRuntime;
            exeTimer.Tick += ExeTick;
            queueTimer.Tick += QueueTick;
            captureTimer.Tick += RecordFrame;
            FormClosing += (_, e) =>
            {
                if(e.CloseReason==CloseReason.UserClosing&&(activeJob!=null||queuePumping||productPanel!=null)){
                    if(MessageBox.Show("Faol yuklama pauzaga o‘tadi va ochiq mahsulot yopiladi. Chiqasizmi?","SysOne",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes){e.Cancel=true;return;}
                }
                desktopExiting=true;
                try{QueueClosing();}catch(Exception){RecordDesktopEvent("queue-close-failed");}
                if(productPanel!=null||runtimeLease!=null)try{CloseProduct();}catch(Exception){RecordDesktopEvent("runtime-close-failed");}
            };
            Text = "SysOne · Project One";
            BackColor = Color.FromArgb(5, 9, 15);
            MinimumSize = new Size(740, 480);
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Maximized;
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            Controls.Add(view);
            ConfigureDesktopCore();
            Shown += Initialize;
        }

        private async void Initialize(object sender, EventArgs args)
        {
            try
            {
                var packagedStaging = File.Exists(
                    Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "staging.local")
                );
                start =
                    (arguments.Length == 1 && arguments[0] == "--local-staging")
                    || (arguments.Length == 0 && packagedStaging)
                        ? await StartStaging()
                        : ResolveStart();
                string profile = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "SysOne",
                    "ProjectOne",
                    privateStaging ? "WebView-Staging"
                        : (start.IsLoopback||isLocalBundle) ? "WebView-Workshop"
                        : "WebView-DesktopLocal-v1"
                );
                var loader = Path.Combine(
                    AppDomain.CurrentDomain.BaseDirectory,
                    "runtimes",
                    "win-x64",
                    "native"
                );
                CoreWebView2Environment.SetLoaderDllFolderPath(loader);
                var environment = await CoreWebView2Environment.CreateAsync(null, profile);
                await view.EnsureCoreWebView2Async(environment);
                var core = view.CoreWebView2;
                if (isLocalBundle)
                {
                    string data = Environment.GetEnvironmentVariable("SYSONE_STUDIO_DATA");
                    if (string.IsNullOrWhiteSpace(data))
                        data = Path.Combine(
                            Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
                            ".sysone",
                            "project-one"
                        );
                    string saved = Path.Combine(data, "viewer");
                    string folder = File.Exists(Path.Combine(saved, "index.html"))
                        ? saved
                        : Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "shell");
                    if (!File.Exists(Path.Combine(folder, "index.html")))
                        throw new FileNotFoundException("shell\\index.html topilmadi.");
                    core.SetVirtualHostNameToFolderMapping(
                        start.Host,
                        folder,
                        CoreWebView2HostResourceAccessKind.DenyCors
                    );
                }
                if(!isLocalBundle&&!privateStaging&&!start.IsLoopback)await ConfigureLocalShell(core,environment);
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                if(localDesktopShell){core.Settings.AreDevToolsEnabled=false;core.Settings.AreBrowserAcceleratorKeysEnabled=false;}
                core.Settings.AreHostObjectsAllowed = false;
                core.Settings.IsWebMessageEnabled = true;
                core.NavigationStarting += (_, e) =>
                {
                    if (!SameOrigin(e.Uri)||(localDesktopShell&&!IsShellDocument(new Uri(e.Uri))))
                        e.Cancel = true;
                };
                core.NewWindowRequested += (_, e) =>
                {
                    e.Handled = true;
                };
                core.DownloadStarting += (_, e) =>
                {
                    // Owner Studio exports only a JSON design document from its own origin.
                    if (
                        !e.DownloadOperation.Uri.StartsWith(
                            "blob:" + start.GetLeftPart(UriPartial.Authority) + "/",
                            StringComparison.OrdinalIgnoreCase
                        )
                    )
                        e.Cancel = true;
                };
                core.DocumentTitleChanged += (_, e) =>
                {
                    Text = core.DocumentTitle;
                };
                core.WebMessageReceived += Receive;
                ConfigureRendererRecovery(core);
                core.NavigationCompleted += (_, e) =>
                {
                    if(recovering){RendererNavigationFinished(e.IsSuccess);return;}
                    if(e.IsSuccess)ScheduleLauncherUpdate();
                    if (
                        !e.IsSuccess
                        && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled
                    )
                        MessageBox.Show(
                            "SysOne manzili ochilmadi. Tarmoq va platforma nashrini tekshiring. Mahalliy dizayn uchun --design-preview parametridan foydalaning.",
                            Text
                        );
                };
                core.Navigate(start.AbsoluteUri);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Launcher ishga tushmadi. Microsoft Edge WebView2 Runtime va paketdagi fayllarni tekshiring.\n\n"
                        + ex.Message,
                    "SysOne",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information
                );
                Close();
            }
        }

        private Uri ResolveStart()
        {
            if (arguments.Length == 0 || (arguments.Length == 1 && arguments[0] == "--online"))
                return new Uri("https://sysone.top/project-one/platform/index.html");
            if (arguments.Length == 1 && arguments[0] == "--design-preview")
            {
                isLocalBundle = true;
                return new Uri("https://project-one.local/index.html");
            }
            if (arguments.Length == 2 && arguments[0] == "--studio")
            {
                Uri uri;
                if (
                    Uri.TryCreate(arguments[1], UriKind.Absolute, out uri)
                    && uri.Scheme == "http"
                    && uri.Host == "127.0.0.1"
                    && uri.AbsolutePath.StartsWith("/project-one/")
                    && string.IsNullOrEmpty(uri.UserInfo)
                )
                    return uri;
            }
            if (arguments.Length == 1 && arguments[0] == "--staging")
                return new Uri("https://staging.sysone.top/project-one/platform/index.html");
            throw new ArgumentException("Manzil qabul qilinmadi.");
        }

        private bool SameOrigin(string value)
        {
            Uri uri;
            return Uri.TryCreate(value, UriKind.Absolute, out uri)
                && uri.Scheme == start.Scheme
                && uri.Host == start.Host
                && uri.Port == start.Port;
        }

        private async void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            if (!SameOrigin(e.Source) || e.WebMessageAsJson.Length > 65536)
                return;
            try
            {
                var data = new JavaScriptSerializer().Deserialize<Dictionary<string, string>>(
                    e.WebMessageAsJson
                );
                if (data == null || !data.ContainsKey("kind"))
                    return;
                if(data["kind"]=="audit-event"&&localDesktopShell&&IsShellDocument(new Uri(e.Source))){if(data.TryGetValue("code",out var code))ReceiveAudit(code);return;}
                if(data["kind"]=="audit-open"&&localDesktopShell&&IsShellDocument(new Uri(e.Source))){OpenAuditWindow();return;}
                if(data["kind"]=="publisher-native"&&IsShellDocument(new Uri(e.Source))){await NativePublisher(data);return;}
                if(data["kind"]=="launcher-update"&&IsShellDocument(new Uri(e.Source))){await CheckLauncherUpdate(true);return;}
                if(data["kind"]=="desktop-auth-open"&&IsShellDocument(new Uri(e.Source))){
                    if(data.TryGetValue("provider",out var authProvider)&&data.TryGetValue("request",out var authRequest))OpenDesktopOAuth(authProvider,authRequest);
                    return;
                }
                if (
                    data["kind"] == "storage"
                    && new Uri(e.Source).AbsolutePath.StartsWith("/project-one/platform/")
                    && (!start.IsLoopback || privateStaging)
                )
                {
                    try
                    {
                        await ChangeStorage();
                    }
                    catch (Exception error)
                    {
                        MessageBox.Show(error.Message, "SysOne");
                    }
                    return;
                }
                if (
                    data["kind"] == "installed-inventory"
                    && new Uri(e.Source).AbsolutePath.StartsWith("/project-one/platform/", StringComparison.Ordinal)
                    && data.TryGetValue("request", out var requestId)
                    && requestId != null && requestId.Length <= 20
                )
                {
                    await SendInstalledInventory(requestId);
                    return;
                }
                if(data["kind"]=="download" && new Uri(e.Source).AbsolutePath.StartsWith("/project-one/platform/",StringComparison.Ordinal)){
                    try{if(data.TryGetValue("action",out var command)){data.TryGetValue("product",out var downloadId);await QueueCommand(command,downloadId);}}
                    catch(Exception error){QueueMessage(new {kind="download-error",error=error.Message});}
                    return;
                }
                if(data["kind"]=="download-account" && new Uri(e.Source).AbsolutePath.StartsWith("/project-one/platform/",StringComparison.Ordinal)){
                    data.TryGetValue("account",out var requestedAccount);
                    if(queuePumping&&requestedAccount!=queueAccount)StopQueue("paused");
                    if(activeAccount!=null&&requestedAccount!=activeAccount)CloseProduct();
                    return;
                }
                if (data["kind"] == "product")
                {
                    string action,
                        product;
                    if (
                        !new Uri(e.Source).AbsolutePath.StartsWith(
                            "/project-one/platform/",
                            StringComparison.Ordinal
                        )
                        || !data.TryGetValue("action", out action)
                        || !data.TryGetValue("product", out product)
                        || !(
                            action == "install"
                            || action == "pause"
                            || action == "open"
                            || action == "uninstall"
                            || action == "rollback"
                        )
                    )
                        return;
                    try
                    {
                        if(queuePumping&&action!="pause")throw new InvalidOperationException("Yuklash navbati faol. Avval uni pauza qiling.");
                        RecordDesktopEvent("product-"+action+"-start");
                        await ProductAction(action, product);
                        RecordDesktopEvent("product-"+action+"-ok");
                        view.CoreWebView2.PostWebMessageAsJson(
                            new JavaScriptSerializer().Serialize(
                                new
                                {
                                    kind = "product-result",
                                    product,
                                    action,
                                    ok = true,
                                }
                            )
                        );
                    }
                    catch (Exception error)
                    {
                        RecordDesktopEvent("product-"+action+"-failed-"+error.GetType().Name);
                        view.CoreWebView2.PostWebMessageAsJson(
                            new JavaScriptSerializer().Serialize(
                                new
                                {
                                    kind = "product-result",
                                    product,
                                    action,
                                    ok = false,
                                    error = error.Message,
                                }
                            )
                        );
                    }
                    return;
                }
                // Only the verified local shell may request native launcher exit.
                // Reuse FormClosing so pending downloads and active products are handled normally.
                if(data["kind"]=="launcher-exit"){
                    if(localDesktopShell&&IsShellDocument(new Uri(e.Source))&&!DesktopClosing)Close();
                    return;
                }
                if(data["kind"]=="minimize-to-tray"&&localDesktopShell&&IsShellDocument(new Uri(e.Source))){HideDesktop();return;}
                if (data["kind"] == "window-mode")
                {
                    fullScreen = !fullScreen;
                    WindowState = FormWindowState.Normal;
                    FormBorderStyle = fullScreen ? FormBorderStyle.None : FormBorderStyle.Sizable;
                    if (fullScreen)
                        WindowState = FormWindowState.Maximized;
                    else
                        Size = new Size(1100, 700);
                    return;
                }
                if (data["kind"] == "close-window")
                {
                    Close();
                    return;
                }
                string png;
                if (
                    data["kind"] != "brand-icon"
                    || !data.TryGetValue("png", out png)
                    || !png.StartsWith("data:image/png;base64,")
                )
                    return;
                var pixels = Convert.FromBase64String(png.Substring(22));
                using (var stream = new MemoryStream(pixels))
                using (var bmp = new Bitmap(stream))
                {
                    if (bmp.Width != 64 || bmp.Height != 64)
                        return;
                    var hIcon = bmp.GetHicon();
                    Icon newIcon;
                    try
                    {
                        newIcon = (Icon)Icon.FromHandle(hIcon).Clone();
                    }
                    finally
                    {
                        DestroyIcon(hIcon);
                    }
                    var old = liveIcon;
                    Icon = liveIcon = newIcon;
                    old?.Dispose();
                }
            }
            catch (Exception ex)
                when (ex is ArgumentException
                    || ex is FormatException
                    || ex is InvalidOperationException
                    || ex is ExternalException
                ) { }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                DisposeDesktopCore();
                StopStaging();
                queueTimer.Dispose();exeTimer.Dispose();
                captureTimer.Dispose();
                verifyTimer.Dispose();
                view.Dispose();
                liveIcon?.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
