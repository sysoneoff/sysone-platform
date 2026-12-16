#nullable enable
using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace SysOne.ProjectOne;

internal static class GalleryDialog
{
    public static async Task Show(XamlRoot root, CaptureEntry[] entries, string message,
        Func<CaptureEntry, CancellationToken, Task<bool>> open, CancellationToken lifetime)
    {
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(lifetime);
        var list = new ListView { MinHeight = 100, MaxHeight = 300, SelectionMode = ListViewSelectionMode.Single };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(list, "Gallery captures");
        var filter = new ComboBox { Header = "Media type", ItemsSource = new[] { "All", "Screenshots", "Videos" }, SelectedIndex = 0 };
        var status = new TextBlock { Text = message, TextWrapping = TextWrapping.Wrap };
        var details = new TextBlock { TextWrapping = TextWrapping.Wrap };
        var launch = new Button { Content = "Open selected media", IsEnabled = false };
        var body = new StackPanel { Spacing = 10 };
        body.Children.Add(status);
        body.Children.Add(filter);
        body.Children.Add(list);
        body.Children.Add(details);
        body.Children.Add(launch);
        body.Children.Add(new TextBlock { Text = "Local captures only. Open media in your Windows viewer. Recordings from supported hosted products are silent.",
            TextWrapping = TextWrapping.Wrap, Opacity = 0.85 });
        bool busy = false;
        void Selection()
        {
            var entry = list.SelectedItem as CaptureEntry;
            details.Text = entry?.ToString() ?? "";
            launch.IsEnabled = !busy && entry != null;
        }
        void ApplyFilter()
        {
            var selected = filter.SelectedIndex;
            list.ItemsSource = entries.Where(e => selected == 0 || (selected == 1 && !e.IsVideo) || (selected == 2 && e.IsVideo)).ToArray();
            list.SelectedIndex = -1;
            Selection();
        }
        filter.SelectionChanged += (_, _) => ApplyFilter();
        list.SelectionChanged += (_, _) => Selection();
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
        finally { cancel.Cancel(); }
    }
}
