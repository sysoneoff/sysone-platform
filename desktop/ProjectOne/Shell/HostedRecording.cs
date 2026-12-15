using System;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

namespace SysOne.ProjectOne;

internal sealed class HostedRecording : IDisposable
{
    private const int FramesPerSecond = 4;
    private const int MaxSeconds = 120;
    private const long FileBudget = 32 * 1024 * 1024;
    private readonly Stopwatch clock = Stopwatch.StartNew();
    private readonly FileStream lease;
    private readonly string path;
    private MotionJpeg? writer;
    private Frame? previous;
    private long bytes = 1024;
    private int frames;
    private long firstFrame;
    private bool discard;

    public HostedRecording(string folder)
    {
        path = Path.Combine(folder, Guid.NewGuid().ToString("N") + ".avi");
        lease = ProductTools.ReserveCapture(folder, FileBudget);
    }

    public bool HasFrames => frames > 0 && !discard;
    public bool Expired => clock.Elapsed >= TimeSpan.FromSeconds(MaxSeconds);

    public sealed record Frame(int Width, int Height, byte[] Jpeg);

    public static async Task<Frame> Encode(byte[] pngBytes)
    {
        using var png = new InMemoryRandomAccessStream();
        using (var writer = new DataWriter(png))
        {
            writer.WriteBytes(pngBytes);
            await writer.StoreAsync();
            writer.DetachStream();
        }
        png.Seek(0);
        var decoder = await BitmapDecoder.CreateAsync(BitmapDecoder.PngDecoderId, png);
        var scale = Math.Min(1, Math.Min(640.0 / decoder.PixelWidth, 360.0 / decoder.PixelHeight));
        var width = Math.Max(1, (int)(decoder.PixelWidth * scale));
        var height = Math.Max(1, (int)(decoder.PixelHeight * scale));
        var pixels = await decoder.GetPixelDataAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Ignore,
            new BitmapTransform { ScaledWidth = (uint)width, ScaledHeight = (uint)height,
                InterpolationMode = BitmapInterpolationMode.Linear },
            ExifOrientationMode.IgnoreExifOrientation, ColorManagementMode.DoNotColorManage);
        using var jpeg = new InMemoryRandomAccessStream();
        var encoder = await BitmapEncoder.CreateAsync(BitmapEncoder.JpegEncoderId, jpeg);
        encoder.SetPixelData(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Ignore,
            (uint)width, (uint)height, 96, 96, pixels.DetachPixelData());
        await encoder.FlushAsync();
        using var stream = jpeg.GetInputStreamAt(0);
        using var reader = new DataReader(stream);
        var data = new byte[checked((int)jpeg.Size)];
        if (await reader.LoadAsync((uint)data.Length) != data.Length) throw new IOException("Incomplete video frame.");
        reader.ReadBytes(data);
        return new Frame(width, height, data);
    }

    public bool Append(Frame frame)
    {
        if (Expired) return false;
        var now = clock.ElapsedMilliseconds;
        if (writer == null)
        {
            writer = new MotionJpeg(path, frame.Width, frame.Height, FramesPerSecond);
            firstFrame = now;
        }
        if (previous is { } last && (frame.Width != last.Width || frame.Height != last.Height))
            return false;
        var index = (int)((now - firstFrame) * FramesPerSecond / 1000);
        if (index - frames > FramesPerSecond * 2) return false;
        // Preserve elapsed playback time through short capture delays.
        while (frames < index)
            if (!Write(previous!.Jpeg)) return false;
        if (frames == index && !Write(frame.Jpeg)) return false;
        previous = frame;
        return true;
    }

    private bool Write(byte[] jpeg)
    {
        if (bytes + jpeg.Length + 32 > FileBudget) return false;
        try { writer!.Frame(jpeg); }
        catch { discard = true; throw; }
        bytes += jpeg.Length + 32;
        frames++;
        return true;
    }

    public void Dispose()
    {
        try
        {
            if (discard) writer?.Discard();
            else writer?.Dispose();
        }
        finally { lease.Dispose(); }
    }
}
