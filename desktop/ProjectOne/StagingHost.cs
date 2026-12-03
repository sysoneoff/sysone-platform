using System;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;

namespace SysOne.ProjectOne
{
    internal sealed partial class Launcher
    {
        Process localService;
        bool privateStaging;

        async Task<Uri> StartStaging()
        {
            var root = AppDomain.CurrentDomain.BaseDirectory;
            var node = Path.Combine(root, "runtime", "node.exe");
            if (!File.Exists(node))
                throw new FileNotFoundException("Staging Node.js Runtime topilmadi.");
            var dir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "SysOne",
                "ProjectOne",
                "Staging"
            );
            var info = new ProcessStartInfo(
                node,
                "\"" + Path.Combine(root, "tools", "platform", "local.mjs") + "\""
            )
            {
                WorkingDirectory = root,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
            };
            info.EnvironmentVariables["SYSONE_LOCAL_PORT"] = "0";
            info.EnvironmentVariables["SYSONE_LOCAL_DATA"] = dir;
            info.EnvironmentVariables["SYSONE_LOCAL_MAIL_DIR"] = Path.Combine(dir, "Mailbox");
            privateStaging = true;
            localService = Process.Start(info);
            var first = localService.StandardOutput.ReadLineAsync();
            if (await Task.WhenAny(first, Task.Delay(14000)) != first)
                throw new IOException("Mahalliy server o‘z vaqtida javob bermadi.");
            var line = await first;
            const string marker = "SysOne staging ";
            if (
                line == null
                || !line.StartsWith(marker)
                || !Uri.TryCreate(line.Substring(marker.Length), UriKind.Absolute, out var uri)
                || uri.Host != "127.0.0.1"
                || uri.Scheme != "http"
                || uri.AbsolutePath != "/project-one/platform/index.html"
            )
                throw new IOException("Mahalliy server ochilmadi.");
            return uri;
        }

        void StopStaging()
        {
            if (localService == null)
                return;
            try
            {
                if (!localService.HasExited)
                    localService.Kill();
            }
            catch (InvalidOperationException) { }
            finally
            {
                localService.Dispose();
                localService = null;
            }
        }
    }
}
