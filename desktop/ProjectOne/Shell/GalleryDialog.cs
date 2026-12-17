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
using Windows.Media.Core;
using Windows.Media.Playback;

namespace SysOne.ProjectOne;

internal static class GalleryDialog
{
    public static async Task Show(XamlRoot root, CaptureEntry[] entries, string message,
        Func<CaptureEntry, CancellationToken, Task<bool>> open,
        Func<CaptureEntry, CancellationToken, Task<byte[]?>> readScreenshot,
        Func<CaptureEntry, CancellationToken, Task<byte[]?>> readVideo,
        Func<CaptureEntry, CancellationToken, Task<bool>> export,
        Func<CaptureEntry, CancellationToken, Task<bool>> delete, Func<bool> current,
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
        var play = new Button { Content = "Play video", IsEnabled = false };
        var stop = new Button { Content = "Stop video", Visibility = Visibility.Collapsed };
        var exportButton = new Button { Content = "Export copy", IsEnabled = false };
        var deleteButton = new Button { Content = "Delete selected media", IsEnabled = false };
        var confirm = new CheckBox { Content = "Permanently delete this selected capture", Visibility = Visibility.Collapsed };
        var confirmDelete = new Button { Content = "Confirm deletion", IsEnabled = false, Visibility = Visibility.Collapsed };
        var videoPanel = new StackPanel { MaxHeight = 220, Visibility = Visibility.Collapsed };
        MediaPlayer? player = null;
        MediaSource? source = null;
        InMemoryRandomAccessStream? videoStream = null;
        var scopeTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(500) };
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
        actions.Children.Add(play);
        actions.Children.Add(stop);
        body.Children.Add(actions);
        var management = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
        management.Children.Add(exportButton);
        management.Children.Add(deleteButton);
        body.Children.Add(management);
        body.Children.Add(confirm);
        body.Children.Add(confirmDelete);
        body.Children.Add(image);
        body.Children.Add(videoPanel);
        body.Children.Add(new TextBlock { Text = "Local captures only. Preview screenshots and play hosted videos here, or use your Windows viewer. Hosted recordings are silent.",
            TextWrapping = TextWrapping.Wrap, Opacity = 0.85 });
        bool busy = false;
        void Selection()
        {
            var entry = list.SelectedItem as CaptureEntry;
            details.Text = entry?.ToString() ?? "";
            launch.IsEnabled = !busy && entry != null && current();
            preview.IsEnabled = !busy && entry is { IsVideo: false } && current();
            preview.Visibility = entry is { IsVideo: true } ? Visibility.Collapsed : Visibility.Visible;
            play.Visibility = entry is { IsVideo: true } ? Visibility.Visible : Visibility.Collapsed;
            play.IsEnabled = !busy && entry is { IsVideo: true } && current() && player == null;
            exportButton.IsEnabled = !busy && entry != null && current();
            deleteButton.IsEnabled = !busy && entry != null && current();
            confirm.IsEnabled = !busy && entry != null && current();
            confirmDelete.IsEnabled = confirm.IsEnabled && confirm.IsChecked == true &&
                confirm.Visibility == Visibility.Visible;
            list.IsEnabled = !busy;
            filter.IsEnabled = !busy;
        }
        void StopVideo()
        {
            scopeTimer.Stop();
            var old = player;
            player = null;
            videoPanel.Children.Clear();
            videoPanel.Visibility = Visibility.Collapsed;
            stop.Visibility = Visibility.Collapsed;
            try { old?.Dispose(); }
            finally
            {
                try { source?.Dispose(); }
                finally { source = null; videoStream?.Dispose(); videoStream = null; }
            }
        }
        scopeTimer.Tick += (_, _) =>
        {
            if (current() && !cancel.IsCancellationRequested) return;
            StopVideo();
            image.Source = null;
            image.Visibility = Visibility.Collapsed;
            Selection();
        };
        stop.Click += (_, _) =>
        {
            StopVideo();
            status.Text = "Video stopped.";
            Selection();
        };
        void ResetConfirmation()
        {
            confirm.Visibility = Visibility.Collapsed;
            confirmDelete.Visibility = Visibility.Collapsed;
            confirm.IsChecked = false;
        }
        confirm.Checked += (_, _) => Selection();
        confirm.Unchecked += (_, _) => Selection();
        deleteButton.Click += (_, _) =>
        {
            if (busy || !current() || list.SelectedItem is not CaptureEntry) return;
            StopVideo();
            confirm.IsChecked = false;
            confirm.Visibility = Visibility.Visible;
            confirmDelete.Visibility = Visibility.Visible;
            status.Text = "This removes only the selected local capture. It cannot be undone here.";
            Selection();
        };
        exportButton.Click += async (_, _) =>
        {
            if (busy || cancel.IsCancellationRequested || !current() || list.SelectedItem is not CaptureEntry entry) return;
            StopVideo();
            ResetConfirmation();
            busy = true;
            Selection();
            try
            {
                var copied = await export(entry, cancel.Token);
                if (!cancel.IsCancellationRequested && current())
                    status.Text = copied ? "Original-quality copy exported." : "Export cancelled or unavailable. Existing files were not overwritten.";
            }
            catch (OperationCanceledException) when (cancel.IsCancellationRequested) { }
            catch (Exception error) when (error is System.IO.IOException or System.IO.InvalidDataException or UnauthorizedAccessException or
                ArgumentException or InvalidOperationException or System.Net.Http.HttpRequestException or
                System.Text.Json.JsonException or System.Runtime.InteropServices.COMException or OperationCanceledException)
            { if (!cancel.IsCancellationRequested && current()) status.Text = "Export unavailable. Select a writable local folder."; }
            finally { busy = false; if (!cancel.IsCancellationRequested) Selection(); }
        };
        confirmDelete.Click += async (_, _) =>
        {
            if (busy || cancel.IsCancellationRequested || !current() || confirm.Visibility != Visibility.Visible ||
                confirm.IsChecked != true || list.SelectedItem is not CaptureEntry entry) return;
            StopVideo();
            busy = true;
            ResetConfirmation();
            Selection();
            try
            {
                var removed = await delete(entry, cancel.Token);
                if (!cancel.IsCancellationRequested && current())
                {
                    if (removed)
                    {
                        entries = entries.Where(e => e != entry).ToArray();
                        ApplyFilter();
                        status.Text = "Selected local capture deleted.";
                    }
                    else status.Text = "Capture not deleted. It may have changed or be in use.";
                }
            }
            catch (OperationCanceledException) when (cancel.IsCancellationRequested) { }
            catch (Exception error) when (error is System.IO.IOException or System.IO.InvalidDataException or UnauthorizedAccessException or
                ArgumentException or InvalidOperationException or System.Net.Http.HttpRequestException or
                System.Text.Json.JsonException or System.Runtime.InteropServices.COMException or OperationCanceledException)
            { if (!cancel.IsCancellationRequested && current()) status.Text = "Capture deletion unavailable."; }
            finally { busy = false; if (!cancel.IsCancellationRequested) Selection(); }
        };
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
            ResetConfirmation();
            StopVideo();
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
        play.Click += async (_, _) =>
        {
            if (busy || cancel.IsCancellationRequested || !current() || player != null ||
                list.SelectedItem is not CaptureEntry { IsVideo: true } entry) return;
            busy = true;
            Selection();
            try
            {
                status.Text = "Loading local video…";
                var bytes = await readVideo(entry, cancel.Token);
                if (cancel.IsCancellationRequested || !current() || list.SelectedItem != entry) return;
                if (bytes == null) { status.Text = "Video unavailable or changed."; return; }
                // Keep only one bounded local media stream. No network source or casting controls.
                var stream = new InMemoryRandomAccessStream();
                videoStream = stream;
                using (var writer = new DataWriter(stream))
                {
                    writer.WriteBytes(bytes);
                    await writer.StoreAsync();
                    writer.DetachStream();
                }
                if (cancel.IsCancellationRequested || !current() || list.SelectedItem != entry)
                { StopVideo(); return; }
                stream.Seek(0);
                source = MediaSource.CreateFromStream(stream, "video/x-msvideo");
                var media = new MediaPlayer { AutoPlay = false, IsLoopingEnabled = false, Volume = 0 };
                player = media;
                media.CommandManager.IsEnabled = false;
                var element = new MediaPlayerElement { Height = 200, MaxWidth = 480,
                    AreTransportControlsEnabled = false, AutoPlay = false };
                element.SetMediaPlayer(media);
                element.Source = source;
                var dispatcher = videoPanel.DispatcherQueue;
                media.MediaFailed += (_, _) => dispatcher.TryEnqueue(() =>
                {
                    if (!ReferenceEquals(player, media) || cancel.IsCancellationRequested) return;
                    StopVideo();
                    status.Text = "Video playback unavailable. Try the Windows media viewer.";
                    Selection();
                });
                media.MediaEnded += (_, _) => dispatcher.TryEnqueue(() =>
                {
                    if (!ReferenceEquals(player, media) || cancel.IsCancellationRequested) return;
                    StopVideo();
                    status.Text = "Video ended.";
                    Selection();
                });
                videoPanel.Children.Add(element);
                videoPanel.Visibility = Visibility.Visible;
                stop.Visibility = Visibility.Visible;
                scopeTimer.Start();
                status.Text = "Playing local silent video.";
                media.Play();
            }
            catch (OperationCanceledException) when (cancel.IsCancellationRequested) { StopVideo(); }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or
                ArgumentException or InvalidOperationException or System.Net.Http.HttpRequestException or
                System.Text.Json.JsonException or System.Runtime.InteropServices.COMException or OperationCanceledException)
            {
                StopVideo();
                if (!cancel.IsCancellationRequested && current()) status.Text = "Video playback unavailable. Try the Windows media viewer.";
            }
            finally { busy = false; if (!cancel.IsCancellationRequested) Selection(); }
        };
        launch.Click += async (_, _) =>
        {
            if (busy || cancel.IsCancellationRequested || list.SelectedItem is not CaptureEntry entry) return;
            StopVideo();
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
            Content = new ScrollViewer { Content = body, VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                HorizontalScrollMode = ScrollMode.Disabled }, CloseButtonText = "Close gallery" };
        try { await dialog.ShowAsync(); }
        finally { cancel.Cancel(); StopVideo(); image.Source = null; image.Visibility = Visibility.Collapsed; }
    }
}
