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

    public static void AddCaptureControls(Window window, StackPanel bar, InstalledLaunch launch, Func<bool> live,
        Func<Task<byte[]>> capture)
    {
        var tools = new Button { Content = "Product controls" };
        var screenshot = new Button { Content = "Save screenshot" };
        var status = new TextBlock { VerticalAlignment = VerticalAlignment.Center, TextWrapping = TextWrapping.Wrap };
        var controls = new StackPanel { Spacing = 8, MaxWidth = 280 };
        controls.Children.Add(screenshot);
        var record = new Button { Content = "Start video recording" };
        controls.Children.Add(record);
        controls.Children.Add(new TextBlock { Text = "Product video only. Stops after two minutes, when minimized, or on close.",
            TextWrapping = TextWrapping.Wrap });
        controls.Children.Add(status);
        var flyout = new Flyout { Content = controls };
        tools.Flyout = flyout;
        var shortcut = new KeyboardAccelerator { Key = VirtualKey.G,
            Modifiers = VirtualKeyModifiers.Control | VirtualKeyModifiers.Shift };
        shortcut.Invoked += (_, e) => { flyout.ShowAt(tools); e.Handled = true; };
        tools.KeyboardAccelerators.Add(shortcut);
        var recordingStatus = new TextBlock { VerticalAlignment = VerticalAlignment.Center };
        HostedRecording? recording = null;
        bool busy = false;
        var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(250) };
        void StopRecording(string? failure = null)
        {
            timer.Stop();
            var current = recording;
            recording = null;
            record.Content = "Start video recording";
            recordingStatus.Text = "";
            screenshot.IsEnabled = !busy;
            if (current == null) return;
            try
            {
                current.Dispose();
                status.Text = current.HasFrames ? "Video saved in Captures." : failure ?? "No video frames were captured.";
            }
            catch (Exception error) when (CaptureFailed(error))
            {
                status.Text = "Video could not be saved. Check capture storage.";
            }
        }
        record.Click += (_, _) =>
        {
            if (recording != null) { StopRecording(); return; }
            if (busy || !live()) return;
            try
            {
                recording = new HostedRecording(CaptureFolder(launch));
                record.Content = "Stop and save recording";
                recordingStatus.Text = "Recording";
                screenshot.IsEnabled = false;
                status.Text = "";
                flyout.Hide();
                timer.Start();
            }
            catch (Exception error) when (CaptureFailed(error))
            {
                status.Text = "Video unavailable. Check the product and capture storage.";
            }
        };
        timer.Tick += async (_, _) =>
        {
            if (recording is not { } current) return;
            if (!live() || current.Expired ||
                window.AppWindow.Presenter is Microsoft.UI.Windowing.OverlappedPresenter
                    { State: Microsoft.UI.Windowing.OverlappedPresenterState.Minimized })
            {
                StopRecording();
                return;
            }
            if (busy) return;
            busy = true;
            try
            {
                var frame = await HostedRecording.Encode(await capture());
                if (recording == current && live() && !current.Append(frame)) StopRecording();
            }
            catch (Exception error) when (CaptureFailed(error))
            {
                if (recording == current) StopRecording("Recording interrupted before video could be saved.");
            }
            finally
            {
                busy = false;
                screenshot.IsEnabled = recording == null;
            }
        };
        window.Closed += (_, _) => StopRecording();
        screenshot.Click += async (_, _) =>
        {
            if (busy || recording != null || !live()) return;
            busy = true;
            screenshot.IsEnabled = false;
            status.Text = "Saving screenshot…";
            try
            {
                var bytes = await capture();
                if (!live()) return;
                await Task.Run(() => WriteCapture(launch, bytes));
                status.Text = "Saved in Captures.";
            }
            catch (Exception error) when (CaptureFailed(error))
            {
                status.Text = "Screenshot unavailable. Check the product and capture storage.";
            }
            finally { busy = false; screenshot.IsEnabled = true; }
        };
        bar.Children.Add(tools);
        bar.Children.Add(recordingStatus);
    }

    private static bool CaptureFailed(Exception error) => error is IOException or UnauthorizedAccessException or
        ArgumentException or InvalidOperationException or System.Runtime.InteropServices.COMException;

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

    private static string CaptureFolder(InstalledLaunch launch)
    {
        var folder = Path.Combine(NativePackages.AccountFolder(launch.Account), "Captures", launch.Product);
        NativePackages.NoReparse(folder);
        Directory.CreateDirectory(folder);
        NativePackages.NoReparse(folder);
        return folder;
    }

    internal static FileStream ReserveCapture(string folder, long bytes)
    {
        var lockPath = Path.Combine(folder, ".capture.lock");
        NativePackages.NoReparse(lockPath);
        var lease = new FileStream(lockPath, FileMode.OpenOrCreate, FileAccess.Write, FileShare.None);
        try
        {
            CheckBudget(folder, bytes);
            return lease;
        }
        catch { lease.Dispose(); throw; }
    }

    private static void CheckBudget(string folder, long bytes)
    {
        long remaining = CaptureBudget - bytes;
        var count = 0;
        foreach (var file in new DirectoryInfo(folder).EnumerateFiles())
        {
            if (file.Name == ".capture.lock") continue;
            if (++count >= 512 || (file.Attributes & FileAttributes.ReparsePoint) != 0)
                throw new IOException("Capture storage limit reached.");
            remaining -= file.Length;
            if (remaining < 0) throw new IOException("Capture storage limit reached.");
        }
        if (new DriveInfo(Path.GetPathRoot(folder)!).AvailableFreeSpace < bytes + 16 * 1024 * 1024)
            throw new IOException("Insufficient disk space.");
    }

    internal static void WriteCapture(InstalledLaunch launch, byte[] bytes, Func<bool>? active = null)
    {
        if (active != null && !active()) throw new InvalidOperationException("Capture session ended.");
        if (bytes.Length == 0 || bytes.Length > MaxCaptureBytes) throw new IOException("Invalid capture size.");
        var folder = CaptureFolder(launch);
        using var lease = ReserveCapture(folder, bytes.Length);
        var path = Path.Combine(folder, Guid.NewGuid().ToString("N") + ".png");
        var temp = path + ".tmp";
        try
        {
            using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                stream.Write(bytes);
            if (active != null && !active()) throw new InvalidOperationException("Capture session ended.");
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
