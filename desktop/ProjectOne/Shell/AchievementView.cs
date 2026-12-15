using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using System;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

internal static class AchievementView
{
    public static async Task Show(Account account, XamlRoot root, CancellationToken lifetime)
    {
        using var request = CancellationTokenSource.CreateLinkedTokenSource(lifetime);
        var summary = new TextBlock { TextWrapping = TextWrapping.Wrap };
        var items = new StackPanel { Spacing = 10 };
        var status = new TextBlock { TextWrapping = TextWrapping.Wrap };
        var previous = new Button { Content = "Previous", IsEnabled = false };
        var next = new Button { Content = "Next", IsEnabled = false };
        var retry = new Button { Content = "Retry", Visibility = Visibility.Collapsed };
        var navigation = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
        navigation.Children.Add(previous);
        navigation.Children.Add(next);
        navigation.Children.Add(retry);
        var body = new StackPanel { Spacing = 12 };
        body.Children.Add(summary);
        body.Children.Add(new ScrollViewer { Content = items, MaxHeight = 320 });
        body.Children.Add(status);
        body.Children.Add(navigation);
        var dialog = new ContentDialog
        {
            XamlRoot = root, Title = "Achievements", Content = body, CloseButtonText = "Close"
        };
        var token = request.Token;
        var offset = 0;
        int? nextOffset = null;
        var requestedOffset = 0;
        async Task Load(int requested)
        {
            requestedOffset = requested;
            previous.IsEnabled = next.IsEnabled = false;
            retry.Visibility = Visibility.Collapsed;
            status.Text = "Loading achievements…";
            try
            {
                var page = await account.Achievements(requested, token);
                if (token.IsCancellationRequested) return;
                offset = requested;
                nextOffset = page.Next;
                summary.Text = $"{page.Summary.Unlocked:N0} of {page.Summary.Total:N0} unlocked · {page.Summary.Xp:N0} XP";
                items.Children.Clear();
                foreach (var item in page.Items)
                {
                    var text = item.Hidden && item.Unlocked == null ? item.ProductName + " · Hidden achievement" :
                        item.ProductName + " · " + item.Title + "\n" + item.Description + "\n" +
                        (item.Unlocked != null ? $"Unlocked · {item.Xp} XP" : $"{item.Progress:N0} of {item.Target:N0}");
                    items.Children.Add(new TextBlock { Text = text, TextWrapping = TextWrapping.Wrap });
                }
                status.Text = page.Items.Length == 0 ? "No achievements on this page." : "";
            }
            catch (OperationCanceledException) when (token.IsCancellationRequested) { }
            catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException)
            {
                if (token.IsCancellationRequested) return;
                status.Text = "Achievements could not load.";
                retry.Visibility = Visibility.Visible;
            }
            finally
            {
                previous.IsEnabled = offset > 0;
                next.IsEnabled = nextOffset.HasValue;
            }
        }
        previous.Click += async (_, _) => await Load(Math.Max(0, offset - 40));
        next.Click += async (_, _) => { if (nextOffset is int page) await Load(page); };
        retry.Click += async (_, _) => await Load(requestedOffset);
        dialog.Opened += async (_, _) => await Load(0);
        try { await dialog.ShowAsync(); }
        finally { request.Cancel(); }
    }
}
