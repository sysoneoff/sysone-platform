using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace SysOne.ProjectOne
{
    internal sealed partial class Launcher
    {
        readonly Timer captureTimer = new Timer { Interval = 125 };
        MotionJpeg recording;
        bool frameBusy;
        int captureWidth,
            captureHeight;

        string CaptureDirectory()
        {
            var dir = Path.Combine(userFolder, "Captures");
            Directory.CreateDirectory(dir);
            var drive = new DriveInfo(Path.GetPathRoot(dir));
            if (drive.IsReady && drive.AvailableFreeSpace < 16L * 1024 * 1024)
                throw new IOException("Diskda joy yetarli emas.");
            return dir;
        }

        async Task<Bitmap> ProductPixels()
        {
            if (native != null)
                return native.Capture();
            if (productView?.CoreWebView2 == null)
                throw new InvalidOperationException("Mahsulot faol emas.");
            using (var stream = new MemoryStream())
            {
                await productView.CoreWebView2.CapturePreviewAsync(
                    CoreWebView2CapturePreviewImageFormat.Png,
                    stream
                );
                stream.Position = 0;
                using (var bmp = new Bitmap(stream))
                    return new Bitmap(bmp);
            }
        }

        async Task Screenshot()
        {
            var dir = CaptureDirectory();
            using (var bitmap = await ProductPixels())
                bitmap.Save(
                    Path.Combine(dir, Guid.NewGuid().ToString("N") + ".png"),
                    ImageFormat.Png
                );
        }

        void StartRecording()
        {
            if (recording != null)
                return;
            var dir = CaptureDirectory();
            var size = productPanel.ClientSize;
            double scale = Math.Min(
                1,
                Math.Min(960.0 / Math.Max(1, size.Width), 540.0 / Math.Max(1, size.Height))
            );
            captureWidth = Math.Max(2, (int)(size.Width * scale));
            captureHeight = Math.Max(2, (int)(size.Height * scale));
            recording = new MotionJpeg(
                Path.Combine(
                    dir,
                    DateTime.UtcNow.ToString("yyyyMMdd-HHmmss")
                        + "-"
                        + Guid.NewGuid().ToString("N").Substring(0, 6)
                        + ".avi"
                ),
                captureWidth,
                captureHeight,
                8
            );
            captureTimer.Start();
        }

        async void RecordFrame(object sender, EventArgs e)
        {
            if (frameBusy || recording == null)
                return;
            var target = recording;
            frameBusy = true;
            try
            {
                CaptureDirectory();
                using (var image = await ProductPixels())
                using (var resized = new Bitmap(captureWidth, captureHeight))
                {
                    using (var g = Graphics.FromImage(resized))
                        g.DrawImage(image, 0, 0, captureWidth, captureHeight);
                    using (var memory = new MemoryStream())
                    {
                        resized.Save(memory, ImageFormat.Jpeg);
                        if (recording == target)
                            target.Frame(memory.ToArray());
                    }
                }
            }
            catch (Exception ex)
            {
                StopRecording();
                MessageBox.Show(ex.Message, "SysOne");
            }
            finally
            {
                frameBusy = false;
            }
        }

        void StopRecording()
        {
            captureTimer.Stop();
            var recorder = recording;
            recording = null;
            recorder?.Dispose();
        }
    }
}
