using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace SysOne.ProjectOne
{
    // This test-only partial class does not enter the released launcher assembly.
    internal sealed partial class Launcher
    {
        internal async Task Conformance(Uri address, string session, string output)
        {
            var until = DateTime.UtcNow.AddSeconds(40);
            while (
                view.CoreWebView2 == null
                || view.Source == null
                || !view.Source.AbsoluteUri.StartsWith(address.GetLeftPart(UriPartial.Authority))
            )
            {
                if (DateTime.UtcNow > until)
                    throw new TimeoutException("WebView2 startup");
                await Task.Delay(100);
            }
            var manager = view.CoreWebView2.CookieManager;
            var cookie = manager.CreateCookie("sysone_session", session, "127.0.0.1", "/");
            cookie.IsHttpOnly = true;
            manager.AddOrUpdateCookie(cookie);
            // Conformance allows only the ephemeral loopback fixture provided by the test launcher.
            privateStaging = true;
            foreach (var id in new[] { "qa-native", "qa-web" })
            {
                await ProductAction("install", id);
                await ProductAction("open", id);
                if (Application.OpenForms.Count != 1 || productPanel?.FindForm() != this)
                    throw new Exception("Expected one application window");
                WindowState = FormWindowState.Normal;
                Size = new Size(1000, 700);
                await Task.Delay(300);
                if (id == "qa-native")
                {
                    if (native == null || native.Surface.ClientSize.Width < 300)
                        throw new Exception("Missing native renderer");
                    native.Surface.Focus();
                    if (!native.Surface.Focused)
                        throw new Exception("Native input focus");
                    using (var bmp = native.Capture())
                        bmp.Save(Path.Combine(output, "windows-native.png"), ImageFormat.Png);
                    SaveNative();
                }
                else
                {
                    string result = "";
                    var deadline = DateTime.UtcNow.AddSeconds(15);
                    while (result != "\"SDK fixture\"")
                    {
                        result = await productView.CoreWebView2.ExecuteScriptAsync(
                            "document.title"
                        );
                        if (DateTime.UtcNow > deadline)
                            throw new Exception("Installed web entry failed");
                        await Task.Delay(100);
                    }
                    using (var file = File.Create(Path.Combine(output, "windows-web.png")))
                        await productView.CoreWebView2.CapturePreviewAsync(
                            CoreWebView2CapturePreviewImageFormat.Png,
                            file
                        );
                }
                ToggleProductBar();
                if (!productBar.Visible)
                    throw new Exception("Overlay closed");
                ToggleProductBar();
                CloseProduct();
                await ProductAction("uninstall", id);
                await ProductAction("install", id);
                await ProductAction("open", id);
                CloseProduct();
                Console.WriteLine(
                    "PASS "
                        + id
                        + " physical install, hosted surface, resize, overlay, close and reinstall"
                );
            }
            await ConformanceWindowsStandalone();
        }
        async Task ConformanceWindowsStandalone(){
            var temp=Path.Combine(Path.GetTempPath(),"sysone-standalone-session-"+Guid.NewGuid().ToString("N"));
            try{
                productPanel=new Panel{Dock=DockStyle.Fill,BackColor=Color.Black};
                Controls.Add(productPanel);productPanel.BringToFront();
                windowsRuntime=new WindowsExeHost();
                PrepareWindowsGameControls();
                MinimizeForWindowsGame();
                var host=windowsRuntime;
                await host.Start(System.Reflection.Assembly.GetExecutingAssembly().Location,"qa-window-host",temp,"1.0.0","qa-account");
                if(WindowState!=FormWindowState.Minimized&&!hiddenToTray)
                    throw new Exception("Launcher must minimize during standalone game");
                nextRuntimeMetrics=DateTime.UtcNow;exeTimer.Start();
                if(!host.Running||host.GameWindow==IntPtr.Zero)
                    throw new Exception("Independent game window missing");
                await host.RequestClose();
                var deadline=DateTime.UtcNow.AddSeconds(5);
                while(windowsRuntime!=null&&DateTime.UtcNow<deadline)await Task.Delay(100);
                if(windowsRuntime!=null||productPanel!=null||hiddenToTray||WindowState==FormWindowState.Minimized)
                    throw new Exception("Game exit must restore launcher and clear session");
                Console.WriteLine("PASS standalone game session, launcher minimize and restore on process exit");
            }finally{
                CloseProduct();
                try{if(Directory.Exists(temp))Directory.Delete(temp,true);}catch(IOException){}
            }
        }
    }

    internal static class WindowsConformance
    {
        [DllImport("user32.dll",EntryPoint="GetWindowLongW")] static extern int FixtureGetStyle(IntPtr hwnd,int index);
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
        [DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
        static bool IsTopLevel(IntPtr hwnd){
            if(hwnd==IntPtr.Zero||(FixtureGetStyle(hwnd,-16)&0x40000000)!=0)return false;
            var parent=GetAncestor(hwnd,1);
            return parent==IntPtr.Zero||parent==GetDesktopWindow();
        }
        static int RunWindowFixture(){
            Application.EnableVisualStyles();
            using(var first=new Form{Text="QA bootstrap window",ClientSize=new Size(520,360)})
            using(var replacement=new Form{Text="QA replacement window",ClientSize=new Size(740,460)})
            using(var timer=new Timer{Interval=5000})
            using(var context=new ApplicationContext()){
                first.FormClosed+=(_,e)=>context.ExitThread();
                replacement.FormClosed+=(_,e)=>context.ExitThread();
                first.Show();
                timer.Tick+=(_,e)=>{timer.Stop();first.Hide();replacement.Show();};
                timer.Start();Application.Run(context);
            }
            return 0;
        }

        static SdkReply FixtureSdk(string method, string request = null, string slot = null)
        {
            using (var client = new System.Net.Sockets.TcpClient())
            {
                client.ReceiveTimeout = client.SendTimeout = 5000;
                client.Connect(System.Net.IPAddress.Loopback, int.Parse(Environment.GetEnvironmentVariable("SYSONE_SDK_PORT")));
                using (var stream = client.GetStream())
                using (var response = new MemoryStream())
                {
                    var frame = PackageFormat.Serialize(new SdkRequest
                    {
                        v = 1, id = "session-fixture", nonce = Environment.GetEnvironmentVariable("SYSONE_SDK_NONCE"),
                        method = method, capability = CooperativeSession.Capability, saveRequest = request, slot = slot
                    });
                    stream.Write(frame, 0, frame.Length);
                    stream.WriteByte(10);
                    while (response.Length < 8192)
                    {
                        var next = stream.ReadByte();
                        if (next < 0) break;
                        if (next == 10)
                        {
                            var reply = PackageFormat.Parse<SdkReply>(response.ToArray());
                            if (reply.ok && reply.id == "session-fixture" && reply.v == 1) return reply;
                            break;
                        }
                        response.WriteByte((byte)next);
                    }
                    throw new IOException("Cooperative fixture SDK reply was unconfirmed.");
                }
            }
        }

        static int RunCooperativeFixture()
        {
            var folder = Environment.GetEnvironmentVariable("SYSONE_SAVE_DIR");
            var state = FixtureSdk("session.poll").session;
            if (state.resumeSlot != null && (state.resumeSlot != "fixture" ||
                File.ReadAllText(Path.Combine(folder, state.resumeSlot + ".json")) != "42")) return 1;
            if (state.resumeSlot != null) FixtureSdk("session.restored", slot: state.resumeSlot);
            FixtureSdk("session.ready");
            var timer = Stopwatch.StartNew();
            while (timer.ElapsedMilliseconds < 20000)
            {
                state = FixtureSdk("session.poll").session;
                if (state.saveRequest != null)
                {
                    File.WriteAllText(Path.Combine(folder, "fixture.json"), "42");
                    FixtureSdk("session.saved", state.saveRequest, "fixture");
                    return 0;
                }
                System.Threading.Thread.Sleep(200);
            }
            return 1;
        }

        static async Task CheckCooperativeRuntime(string folder)
        {
            var executable = System.Reflection.Assembly.GetExecutingAssembly().Location;
            using (var host = new WindowsExeHost())
            {
                await host.Start(executable,"qa-cooperative",folder,"1.0.0","qa-account",cooperative:true);
                if (!host.CanSaveAndExit || await host.SaveAndExit(System.Threading.CancellationToken.None) != "fixture")
                    throw new Exception("Checkpoint did not survive cooperative exit.");
            }
            using (var host = new WindowsExeHost())
            {
                await host.Start(executable,"qa-cooperative",folder,"1.0.0","qa-account",cooperative:true,resumeSlot:"fixture");
                if (await host.SaveAndExit(System.Threading.CancellationToken.None) != "fixture")
                    throw new Exception("Resumed fixture did not acknowledge its next checkpoint.");
            }
            Console.WriteLine("PASS cooperative EXE ready, save and exit, and saved-state relaunch");
        }

        static int RunStandaloneRuntime(){
            Application.EnableVisualStyles();
            int result=1;
            var temp=Path.Combine(Path.GetTempPath(),"sysone-standalone-runtime-"+Guid.NewGuid().ToString("N"));
            using(var form=new Form{Text="QA launcher",ClientSize=new Size(860,640)})
            using(var host=new WindowsExeHost()){
                form.Shown+=async(_,e)=>{
                    try{
                        form.WindowState=FormWindowState.Minimized;
                        await host.Start(System.Reflection.Assembly.GetExecutingAssembly().Location,"qa-window-host",temp,"1.0.0","qa-account");
                        var first=host.GameWindow;
                        if(!IsTopLevel(first))throw new Exception("Initial game window must stay top-level");
                        if (!host.ProductWindows().Any(window => window.Handle == first) ||
                            host.RestoreProductWindow(form.Handle))
                            throw new Exception("Product switching must select only windows owned by the running product.");
                        var until=DateTime.UtcNow.AddSeconds(18);
                        while(DateTime.UtcNow<until){
                            if(!host.Running)throw new Exception("Fixture exited");
                            if(host.GameWindow!=IntPtr.Zero&&host.GameWindow!=first)break;
                            await Task.Delay(100);
                        }
                        if(!IsTopLevel(host.GameWindow)||host.GameWindow==first)throw new Exception("Replacement game window must stay top-level");
                        if (!host.ProductWindows().Any(window => window.Handle == host.GameWindow) ||
                            host.RestoreProductWindow(first))
                            throw new Exception("Product switching must follow replacement windows and reject a stale handle.");
                        form.WindowState=FormWindowState.Normal;
                        if(!host.Running||!IsTopLevel(host.GameWindow))throw new Exception("Restoring launcher must not change game parent");
                        await host.RequestClose();
                        if(host.Running)throw new Exception("Standalone game did not close gracefully");
                        Console.WriteLine("PASS independent root and replacement HWND, launcher minimize/restore and graceful exit");
                        await CheckCooperativeRuntime(temp);
                        result=0;
                    }catch(Exception error){Console.Error.WriteLine(error);}
                    finally{host.Dispose();form.Close();}
                };
                Application.Run(form);
            }
            try{if(Directory.Exists(temp))Directory.Delete(temp,true);}catch(IOException){}
            return result;
        }
        [STAThread]
        static int Main(string[] args)
        {
            if(args.Length==1&&args[0]=="--standalone-runtime")return RunStandaloneRuntime();
            if(args.Length==0&&Environment.GetEnvironmentVariable("SYSONE_RUNTIME")=="windows.exe/1"&&Environment.GetEnvironmentVariable("SYSONE_PRODUCT")=="qa-window-host")return RunWindowFixture();
            if(args.Length==0&&Environment.GetEnvironmentVariable("SYSONE_RUNTIME")=="windows.exe/1"&&Environment.GetEnvironmentVariable("SYSONE_PRODUCT")=="qa-cooperative")return RunCooperativeFixture();
            if (args.Length != 2)
                return 2;
            var url = new Uri(args[0]);
            if (url.Host != "127.0.0.1" || url.Scheme != "http")
                return 3;
            int result = 1;
            Application.EnableVisualStyles();
            var launchArgs=new[] { "--studio", args[0] };
            using (var instance=new InstanceGate(launchArgs))
            {
            if(!instance.IsPrimary)return 4;
            using (var launcher = new Launcher(launchArgs,instance))
            {
                launcher.Shown += async (_, e) =>
                {
                    try
                    {
                        await launcher.Conformance(
                            url,
                            Environment.GetEnvironmentVariable("SYSONE_QA_SESSION"),
                            args[1]
                        );
                        result = 0;
                    }
                    catch (Exception error)
                    {
                        Console.Error.WriteLine(error);
                    }
                    finally
                    {
                        launcher.Close();
                    }
                };
                Application.Run(launcher);
            }
            }
            return result;
        }
    }
}
