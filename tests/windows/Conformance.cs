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
            await ConformanceWindowsChrome();
        }
        async Task ConformanceWindowsChrome(){
            var temp=Path.Combine(Path.GetTempPath(),"sysone-window-chrome-"+Guid.NewGuid().ToString("N"));
            try{
                productPanel=new Panel{Dock=DockStyle.Fill,BackColor=Color.Black};
                Controls.Add(productPanel);productPanel.BringToFront();
                var surface=new Panel{Dock=DockStyle.Fill,BackColor=Color.Black};
                productPanel.Controls.Add(surface);
                windowsRuntime=new WindowsExeHost(surface);
                await windowsRuntime.Start(System.Reflection.Assembly.GetExecutingAssembly().Location,"qa-window-host",temp,"1.0.0","qa-account");
                BuildProductBar();
                productPanel.PerformLayout();
                if(productBar.Visible||productPanel.Controls.Count!=2||surface.Bounds!=productPanel.ClientRectangle)
                    throw new Exception("Windows runtime must begin without permanent chrome");
                ToggleProductBar();
                productPanel.PerformLayout();
                if(!productBar.Visible||productBar.Bottom!=productPanel.ClientRectangle.Bottom||
                   surface.Top!=0||surface.Height+productBar.Height!=productPanel.ClientRectangle.Height)
                    throw new Exception("Windows Control Center must occupy only the bottom while open: surface="+surface.Bounds+" bar="+productBar.Bounds+" client="+productPanel.ClientRectangle+" visible="+productBar.Visible);
                ToggleProductBar();
                productPanel.PerformLayout();
                if(productBar.Visible||surface.Bounds!=productPanel.ClientRectangle||!windowsRuntime.Attached)
                    throw new Exception("Closing Windows Control Center must restore the full game surface");
                Console.WriteLine("PASS Windows game full surface, hidden chrome, Control Center layout and restoration");
            }finally{
                CloseProduct();
                try{if(Directory.Exists(temp))Directory.Delete(temp,true);}catch(IOException){}
            }
        }
    }

    internal static class WindowsConformance
    {
        [DllImport("user32.dll",EntryPoint="GetWindowLongW")] static extern int FixtureGetStyle(IntPtr hwnd,int index);
        [DllImport("user32.dll",EntryPoint="SetWindowLongW")] static extern int FixtureSetStyle(IntPtr hwnd,int index,int value);
        [DllImport("user32.dll")] static extern IntPtr SetParent(IntPtr child,IntPtr parent);
        static int RunWindowFixture(){
            Application.EnableVisualStyles();
            using(var first=new Form{Text="QA bootstrap window",ClientSize=new Size(520,360)})
            using(var replacement=new Form{Text="QA replacement window",ClientSize=new Size(740,460)})
            using(var timer=new Timer{Interval=5000})
            using(var context=new ApplicationContext()){
                first.Show();
                timer.Tick+=(_,e)=>{timer.Stop();first.Hide();replacement.Show();};
                timer.Start();Application.Run(context);
            }
            return 0;
        }
        static int RunWindowHostRecovery(){
            Application.EnableVisualStyles();
            int result=1;
            var temp=Path.Combine(Path.GetTempPath(),"sysone-window-recovery-"+Guid.NewGuid().ToString("N"));
            using(var form=new Form{Text="QA window host",ClientSize=new Size(860,640)})
            using(var surface=new Panel{Dock=DockStyle.Fill})
            using(var host=new WindowsExeHost(surface)){
                form.Controls.Add(surface);
                form.Shown+=async(_,e)=>{
                    try{
                        await host.Start(System.Reflection.Assembly.GetExecutingAssembly().Location,"qa-window-host",temp,"1.0.0","qa-account");
                        var first=host.AttachedWindow;if(first==IntPtr.Zero)throw new Exception("Initial HWND missing");
                        // Engine-like restyle. If the platform normalizes it,
                        // detach explicitly to exercise same-PID recovery.
                        FixtureSetStyle(first,-16,(FixtureGetStyle(first,-16)&~0x40000000)|unchecked((int)0x80000000));
                        if(host.Attached)SetParent(first,IntPtr.Zero);
                        if(host.Attached||!host.TryAttach()||host.AttachedWindow!=first)throw new Exception("Restyled HWND recovery failed: "+host.AttachDiagnostic);
                        var until=DateTime.UtcNow.AddSeconds(18);
                        while(DateTime.UtcNow<until){
                            if(!host.Running)throw new Exception("Fixture exited");
                            if(!host.Attached)host.TryAttach();
                            if(host.AttachedWindow!=IntPtr.Zero&&host.AttachedWindow!=first)break;
                            await Task.Delay(100);
                        }
                        if(!host.Attached||host.AttachedWindow==first)throw new Exception("Replacement HWND recovery failed: "+host.AttachDiagnostic);
                        Console.WriteLine("PASS restyled HWND and replacement HWND recovered inside host");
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
            if(args.Length==1&&args[0]=="--host-recovery")return RunWindowHostRecovery();
            if(args.Length==0&&Environment.GetEnvironmentVariable("SYSONE_RUNTIME")=="windows.exe/1"&&Environment.GetEnvironmentVariable("SYSONE_PRODUCT")=="qa-window-host")return RunWindowFixture();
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
