#nullable enable
using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using Windows.Graphics.DirectX.Direct3D11;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;
using WinRT;

namespace SysOne.ProjectOne;

// One explicitly selected product window. No display capture, GDI fallback, or border suppression.
internal static class ExeWindowCapture
{
    [ComImport, Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IWindowCaptureInterop
    {
        [PreserveSig] int CreateForWindow(IntPtr window, in Guid iid, out IntPtr item);
    }

    [DllImport("d3d11.dll", ExactSpelling = true)]
    private static extern int D3D11CreateDevice(IntPtr adapter, uint driverType, IntPtr software,
        uint flags, IntPtr featureLevels, uint featureLevelCount, uint sdkVersion,
        out IntPtr device, out uint featureLevel, out IntPtr immediateContext);

    [DllImport("d3d11.dll", ExactSpelling = true)]
    private static extern int CreateDirect3D11DeviceFromDXGIDevice(IntPtr dxgiDevice, out IntPtr device);

    private static GraphicsCaptureItem ItemForWindow(IntPtr window)
    {
        var factory = GraphicsCaptureItem.As<IWindowCaptureInterop>();
        var iid = new Guid("79C3F95B-31F7-4EC2-A464-632EF5D30760");
        IntPtr item = IntPtr.Zero;
        try
        {
            Marshal.ThrowExceptionForHR(factory.CreateForWindow(window, iid, out item));
            return GraphicsCaptureItem.FromAbi(item);
        }
        finally { if (item != IntPtr.Zero) Marshal.Release(item); }
    }

    private static IDirect3DDevice CreateDevice()
    {
        IntPtr device = IntPtr.Zero, context = IntPtr.Zero, dxgi = IntPtr.Zero, projected = IntPtr.Zero;
        try
        {
            // Hardware D3D11, BGRA support, default feature levels. Fail rather than silently change capture method.
            Marshal.ThrowExceptionForHR(D3D11CreateDevice(IntPtr.Zero, 1, IntPtr.Zero, 0x20,
                IntPtr.Zero, 0, 7, out device, out _, out context));
            var iid = new Guid("54EC77FA-1377-44E6-8C32-88FD5F44C84C");
            Marshal.ThrowExceptionForHR(Marshal.QueryInterface(device, ref iid, out dxgi));
            Marshal.ThrowExceptionForHR(CreateDirect3D11DeviceFromDXGIDevice(dxgi, out projected));
            return MarshalInterface<IDirect3DDevice>.FromAbi(projected);
        }
        finally
        {
            if (projected != IntPtr.Zero) Marshal.Release(projected);
            if (dxgi != IntPtr.Zero) Marshal.Release(dxgi);
            if (context != IntPtr.Zero) Marshal.Release(context);
            if (device != IntPtr.Zero) Marshal.Release(device);
        }
    }

    private static bool Bounded(int width, int height) =>
        width > 0 && height > 0 && width <= 8192 && height <= 8192 && (long)width * height <= 8_400_000;

    internal static async Task<byte[]?> Take(IntPtr window, Func<bool> active, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        if (window == IntPtr.Zero || !active() || !GraphicsCaptureSession.IsSupported()) return null;
        var item = ItemForWindow(window);
        var size = item.Size;
        if (!Bounded(size.Width, size.Height) || !active()) return null;
        using var device = CreateDevice();
        using var pool = Direct3D11CaptureFramePool.CreateFreeThreaded(device,
            DirectXPixelFormat.B8G8R8A8UIntNormalized, 1, size);
        using var session = pool.CreateCaptureSession(item);
        // Keep OS capture indicator and protected-content policy unchanged.
        session.IsCursorCaptureEnabled = false;
        session.StartCapture();
        var clock = System.Diagnostics.Stopwatch.StartNew();
        while (clock.ElapsedMilliseconds < 2500)
        {
            token.ThrowIfCancellationRequested();
            if (!active()) return null;
            using var frame = pool.TryGetNextFrame();
            if (frame == null)
            {
                await Task.Delay(50, token);
                continue;
            }
            if (!active() || frame.ContentSize.Width != size.Width || frame.ContentSize.Height != size.Height)
                return null; // Reject resize rather than encode undefined padding.
            using var bitmap = await SoftwareBitmap.CreateCopyFromSurfaceAsync(frame.Surface, BitmapAlphaMode.Ignore);
            token.ThrowIfCancellationRequested();
            if (!active() || bitmap.PixelWidth != size.Width || bitmap.PixelHeight != size.Height) return null;
            using var stream = new InMemoryRandomAccessStream();
            var encoder = await BitmapEncoder.CreateAsync(BitmapEncoder.PngEncoderId, stream);
            encoder.SetSoftwareBitmap(bitmap);
            await encoder.FlushAsync();
            token.ThrowIfCancellationRequested();
            return active() ? await ProductTools.ReadPng(stream) : null;
        }
        return null;
    }
}
