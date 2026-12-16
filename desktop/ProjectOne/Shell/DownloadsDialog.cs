#nullable enable
using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace SysOne.ProjectOne;

internal static class DownloadsDialog
{
    public static async Task<bool> Show(XamlRoot root, Func<DownloadRow[]?> read, Func<string, string, CancellationToken, Task> act,
        bool connected, CancellationToken lifetime)
    {
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(lifetime);
        var list = new ListView { MaxHeight = 240, MinHeight = 100, SelectionMode = ListViewSelectionMode.Single };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(list, "Download jobs");
        var summary = new TextBlock { TextWrapping = TextWrapping.Wrap };
        var details = new TextBlock { TextWrapping = TextWrapping.Wrap };
        var progress = new ProgressBar { Minimum = 0, Maximum = 100, Visibility = Visibility.Collapsed };
        var notice = new TextBlock { TextWrapping = TextWrapping.Wrap };
        var pause = new Button { Content = "Pause" };
        var resume = new Button { Content = "Resume / retry" };
        var stop = new Button { Content = "Cancel download" };
        var earlier = new Button { Content = "Move earlier" };
        var later = new Button { Content = "Move later" };
        var buttons = new[] { pause, resume, stop, earlier, later };
        var actions = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
        foreach (var button in buttons) actions.Children.Add(button);
        var body = new StackPanel { Spacing = 10 };
        body.Children.Add(summary);
        body.Children.Add(list);
        body.Children.Add(details);
        body.Children.Add(progress);
        body.Children.Add(new ScrollViewer { Content = actions, HorizontalScrollMode = ScrollMode.Enabled,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Auto, VerticalScrollMode = ScrollMode.Disabled });
        body.Children.Add(notice);
        bool busy = false;
        DownloadRow[] rows = Array.Empty<DownloadRow>();
        void UpdateSelection()
        {
            var row = list.SelectedItem as DownloadRow;
            var queued = rows.Where(r => r.State == "queued").ToArray();
            var index = row == null ? -1 : Array.FindIndex(queued, r => r.Id == row.Id);
            pause.IsEnabled = !busy && row?.State is ("running" or "queued");
            resume.IsEnabled = !busy && row?.State is ("paused" or "failed" or "scheduled");
            stop.IsEnabled = !busy && row?.State is ("running" or "queued" or "paused" or "failed" or "scheduled");
            earlier.IsEnabled = !busy && index > 0;
            later.IsEnabled = !busy && index >= 0 && index < queued.Length - 1;
            details.Text = row?.Detail ?? "";
            progress.Visibility = row?.State == "running" ? Visibility.Visible : Visibility.Collapsed;
            progress.IsIndeterminate = row?.Percent == null && row?.State == "running";
            progress.Value = row?.Percent ?? 0;
        }
        void Refresh()
        {
            if (cancel.IsCancellationRequested) return;
            var snapshot = read();
            var selected = (list.SelectedItem as DownloadRow)?.Id;
            var next = snapshot ?? Array.Empty<DownloadRow>();
            if (!rows.SequenceEqual(next))
            {
                rows = next;
                list.ItemsSource = rows;
                list.SelectedItem = rows.FirstOrDefault(r => r.Id == selected) ?? rows.FirstOrDefault();
            }
            summary.Text = snapshot == null ? "Open Library to connect your account and download queue." :
                rows.Length == 0 ? "No downloads for your verified library." :
                $"{rows.Count(r => r.State == "running")} active · {rows.Count(r => r.State == "queued")} queued · {rows.Count(r => r.State == "paused")} paused";
            UpdateSelection();
        }
        list.SelectionChanged += (_, _) => UpdateSelection();
        async Task Action(string command)
        {
            if (busy || list.SelectedItem is not DownloadRow row || cancel.IsCancellationRequested) return;
            busy = true;
            UpdateSelection();
            notice.Text = "";
            try { await act(row.Id, command, cancel.Token); }
            catch (OperationCanceledException) when (cancel.IsCancellationRequested) { }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or InvalidOperationException or
                System.Net.Http.HttpRequestException or System.Text.Json.JsonException or OperationCanceledException)
            { if (!cancel.IsCancellationRequested) notice.Text = "Action unavailable. Verify your account and try again."; }
            finally { busy = false; Refresh(); }
        }
        pause.Click += async (_, _) => await Action("pause");
        resume.Click += async (_, _) => await Action("resume");
        stop.Click += async (_, _) => await Action("cancel");
        earlier.Click += async (_, _) => await Action("earlier");
        later.Click += async (_, _) => await Action("later");
        var dialog = new ContentDialog { XamlRoot = root, Title = "Downloads",
            Content = body, PrimaryButtonText = "Open Library", CloseButtonText = "Close downloads" };
        var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(750) };
        timer.Tick += (_, _) => Refresh();
        Refresh();
        if (connected) timer.Start();
        try { return await dialog.ShowAsync() == ContentDialogResult.Primary; }
        finally { timer.Stop(); cancel.Cancel(); progress.IsIndeterminate = false; }
    }
}
