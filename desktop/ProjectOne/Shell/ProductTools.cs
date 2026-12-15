using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using System;
using System.IO;
using System.Threading.Tasks;
using Windows.System;
using Windows.Storage.Streams;

namespace SysOne.ProjectOne;

internal static class ProductTools
{
    private const long MaxCaptureBytes = 32 * 1024 * 1024;
    private const long CaptureBudget = 256 * 1024 * 1024;

    public static void AddCaptureControls(StackPanel bar, InstalledLaunch launch, Func<bool> live,
        Func<Task<byte[]>> capture)
    {
        var tools = new Button { Content = "Product controls" };
        var screenshot = new Button { Content = "Save screenshot" };
        var status = new TextBlock { VerticalAlignment = VerticalAlignment.Center, TextWrapping = TextWrapping.Wrap };
        var controls = new StackPanel { Spacing = 8, MaxWidth = 280 };
        controls.Children.Add(screenshot);
        controls.Children.Add(status);
        var flyout = new Flyout { Content = controls };
        tools.Flyout = flyout;
        var shortcut = new KeyboardAccelerator { Key = VirtualKey.G,
            Modifiers = VirtualKeyModifiers.Control | VirtualKeyModifiers.Shift };
        shortcut.Invoked += (_, e) => { flyout.ShowAt(tools); e.Handled = true; };
        tools.KeyboardAccelerators.Add(shortcut);
        screenshot.Click += async (_, _) =>
        {
            screenshot.IsEnabled = false;
            status.Text = "Saving screenshot…";
            try
            {
                var bytes = await capture();
                if (!live()) return;
                await Task.Run(() => WriteCapture(launch, bytes));
                status.Text = "Saved in Captures.";
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException or
                ArgumentException or InvalidOperationException or System.Runtime.InteropServices.COMException)
            {
                status.Text = "Screenshot unavailable. Check the product and capture storage.";
            }
            finally { screenshot.IsEnabled = true; }
        };
        bar.Children.Add(tools);
    }

    public static async Task<byte[]> ReadPng(IRandomAccessStream png)
    {
        if (png.Size == 0 || png.Size > MaxCaptureBytes) throw new IOException("Invalid capture size.");
        using var stream = png.GetInputStreamAt(0);
        using var reader = new DataReader(stream);
        var bytes = new byte[(int)png.Size];
        if (await reader.LoadAsync((uint)bytes.Length) != bytes.Length) throw new IOException("Incomplete capture.");
        reader.ReadBytes(bytes);
        return bytes;
    }

    private static void WriteCapture(InstalledLaunch launch, byte[] bytes)
    {
        if (bytes.Length == 0 || bytes.Length > MaxCaptureBytes) throw new IOException("Invalid capture size.");
        var folder = Path.Combine(NativePackages.AccountFolder(launch.Account), "Captures", launch.Product);
        NativePackages.NoReparse(folder);
        Directory.CreateDirectory(folder);
        NativePackages.NoReparse(folder);
        long remaining = CaptureBudget - bytes.Length;
        var count = 0;
        foreach (var file in new DirectoryInfo(folder).EnumerateFiles("*.png"))
        {
            if (++count >= 512 || (file.Attributes & FileAttributes.ReparsePoint) != 0)
                throw new IOException("Capture storage limit reached.");
            remaining -= file.Length;
            if (remaining < 0) throw new IOException("Capture storage limit reached.");
        }
        if (new DriveInfo(Path.GetPathRoot(folder)!).AvailableFreeSpace < bytes.Length + 16 * 1024 * 1024)
            throw new IOException("Insufficient disk space.");
        var path = Path.Combine(folder, Guid.NewGuid().ToString("N") + ".png");
        var temp = path + ".tmp";
        try
        {
            using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                stream.Write(bytes);
            File.Move(temp, path);
        }
        finally { if (File.Exists(temp)) File.Delete(temp); }
    }

    public static void Restore(Window? window)
    {
        if (window?.AppWindow.Presenter is Microsoft.UI.Windowing.OverlappedPresenter presenter &&
            presenter.State == Microsoft.UI.Windowing.OverlappedPresenterState.Minimized)
            presenter.Restore();
        window?.Activate();
    }
}
