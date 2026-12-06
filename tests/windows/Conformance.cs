using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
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
        }
    }

    internal static class WindowsConformance
    {
        [STAThread]
        static int Main(string[] args)
        {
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
