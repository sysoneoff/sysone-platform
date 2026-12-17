#nullable enable
using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

namespace SysOne.ProjectOne;

internal static class GalleryDialog
{
    public static async Task Show(XamlRoot root, CaptureEntry[] entries, string message,
        Func<CaptureEntry, CancellationToken, Task<bool>> open,
        Func<CaptureEntry, CancellationToken, Task<byte[]?>> readScreenshot, Func<bool> current,
        CancellationToken lifetime)
    {
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(lifetime);
        var list = new ListView { MinHeight = 100, MaxHeight = 300, SelectionMode = ListViewSelectionMode.Single };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(list, "Gallery captures");
        var filter = new ComboBox { Header = "Media type", ItemsSource = new[] { "All", "Screenshots", "Videos" }, SelectedIndex = 0 };
        var status = new TextBlock { Text = message, TextWrapping = TextWrapping.Wrap };
        var details = new TextBlock { TextWrapping = TextWrapping.Wrap };
        var launch = new Button { Content = "Open selected media", IsEnabled = false };
        var preview = new Button { Content = "Preview screenshot", IsEnabled = false };
        var image = new Image { MaxHeight = 180, MaxWidth = 480, Stretch = Microsoft.UI.Xaml.Media.Stretch.Uniform,
            Visibility = Visibility.Collapsed };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(image, "Selected screenshot preview");
        var body = new StackPanel { Spacing = 10 };
        body.Children.Add(status);
        body.Children.Add(filter);
        body.Children.Add(list);
        body.Children.Add(details);
        var actions = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
        actions.Children.Add(launch);
        actions.Children.Add(preview);
        body.Children.Add(actions);
        body.Children.Add(image);
        body.Children.Add(new TextBlock { Text = "Local captures only. Preview screenshots here or open media in your Windows viewer. Hosted recordings are silent.",
            TextWrapping = TextWrapping.Wrap, Opacity = 0.85 });
        bool busy = false;
        void Selection()
        {
            var entry = list.SelectedItem as CaptureEntry;
            details.Text = entry?.ToString() ?? "";
            launch.IsEnabled = !busy && entry != null && current();
            preview.IsEnabled = !busy && entry is { IsVideo: false } && current();
            list.IsEnabled = !busy;
            filter.IsEnabled = !busy;
        }
        void ApplyFilter()
        {
            var selected = filter.SelectedIndex;
            list.ItemsSource = entries.Where(e => selected == 0 || (selected == 1 && !e.IsVideo) || (selected == 2 && e.IsVideo)).ToArray();
            list.SelectedIndex = -1;
            Selection();
        }
        filter.SelectionChanged += (_, _) => ApplyFilter();
        list.SelectionChanged += (_, _) =>
        {
            image.Source = null;
            image.Visibility = Visibility.Collapsed;
            Selection();
        };
        preview.Click += async (_, _) =>
        {
            if (busy || cancel.IsCancellationRequested || !current() ||
                list.SelectedItem is not CaptureEntry { IsVideo: false } entry) return;
            busy = true;
            image.Source = null;
            image.Visibility = Visibility.Collapsed;
            Selection();
            try
            {
                status.Text = "Loading screenshot…";
                var bytes = await readScreenshot(entry, cancel.Token);
                if (cancel.IsCancellationRequested || !current()) return;
                if (bytes == null) { status.Text = "Screenshot unavailable or changed."; return; }
                using var stream = new InMemoryRandomAccessStream();
                using (var writer = new DataWriter(stream))
                {
                    writer.WriteBytes(bytes);
                    await writer.StoreAsync();
                    writer.DetachStream();
                }
                stream.Seek(0);
                var decoder = await BitmapDecoder.CreateAsync(BitmapDecoder.PngDecoderId, stream);
                if (decoder.PixelWidth == 0 || decoder.PixelHeight == 0 || decoder.PixelWidth > 8192 ||
                    decoder.PixelHeight > 8192 || (ulong)decoder.PixelWidth * decoder.PixelHeight > 8_400_000)
                { status.Text = "Unsupported screenshot dimensions."; return; }
                var scale = Math.Min(1.0, 480.0 / Math.Max(decoder.PixelWidth, decoder.PixelHeight));
                stream.Seek(0);
                var bitmap = new BitmapImage { DecodePixelWidth = Math.Max(1, (int)(decoder.PixelWidth * scale)),
                    DecodePixelHeight = Math.Max(1, (int)(decoder.PixelHeight * scale)) };
                await bitmap.SetSourceAsync(stream);
                if (cancel.IsCancellationRequested || !current() || list.SelectedItem != entry) return;
                image.Source = bitmap;
                image.Visibility = Visibility.Visible;
                status.Text = "Screenshot preview · local only";
            }
            catch (OperationCanceledException) when (cancel.IsCancellationRequested) { }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or
                ArgumentException or InvalidOperationException or System.Net.Http.HttpRequestException or
                System.Text.Json.JsonException or System.Runtime.InteropServices.COMException or OperationCanceledException)
            { if (!cancel.IsCancellationRequested && current()) status.Text = "Screenshot preview unavailable."; }
            finally { busy = false; if (!cancel.IsCancellationRequested) Selection(); }
        };
        launch.Click += async (_, _) =>
        {
            if (busy || cancel.IsCancellationRequested || list.SelectedItem is not CaptureEntry entry) return;
            busy = true;
            Selection();
            try
            {
                status.Text = await open(entry, cancel.Token) ? "Opened in the Windows media viewer." :
                    "Media unavailable. It may have changed, or no compatible viewer is installed.";
            }
            catch (OperationCanceledException) when (cancel.IsCancellationRequested) { }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or
                InvalidOperationException or System.Net.Http.HttpRequestException or System.Text.Json.JsonException or
                System.Runtime.InteropServices.COMException or OperationCanceledException)
            { if (!cancel.IsCancellationRequested) status.Text = "Media could not be opened. Verify your account and storage."; }
            finally { busy = false; if (!cancel.IsCancellationRequested) Selection(); }
        };
        ApplyFilter();
        var dialog = new ContentDialog { XamlRoot = root, Title = "Gallery",
            Content = body, CloseButtonText = "Close gallery" };
        try { await dialog.ShowAsync(); }
        finally { cancel.Cancel(); image.Source = null; image.Visibility = Visibility.Collapsed; }
    }
}
