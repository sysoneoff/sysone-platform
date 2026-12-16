#nullable enable
using System;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Automation;

namespace SysOne.ProjectOne;

// Compact Home-only task entry. The queue owns the operation; this control only projects its state.
internal sealed class ActiveTaskCapsule : Button
{
    private readonly TextBlock label = new() { FontSize = 12, TextTrimming = TextTrimming.CharacterEllipsis, MaxLines = 1 };
    private readonly ProgressBar progress = new() { Minimum = 0, Maximum = 100, Height = 3 };
    public ActiveTaskCapsule()
    {
        HorizontalAlignment = HorizontalAlignment.Center;
        MaxWidth = 360;
        MinWidth = 200;
        CornerRadius = new CornerRadius(18);
        Padding = new Thickness(14, 5, 14, 5);
        var content = new StackPanel { Spacing = 3 };
        content.Children.Add(label);
        content.Children.Add(progress);
        Content = content;
        AutomationProperties.SetName(this, "Active download");
        Visibility = Visibility.Collapsed;
    }

    public void Show(DownloadRow? row)
    {
        if (row == null)
        {
            progress.IsIndeterminate = false;
            progress.Value = 0;
            label.Text = "";
            AutomationProperties.SetHelpText(this, "");
            Visibility = Visibility.Collapsed;
            return;
        }
        label.Text = row.Percent is double percent ? $"{row.Detail} · {percent:F0}%" : row.Detail;
        AutomationProperties.SetHelpText(this, label.Text);
        progress.IsIndeterminate = row.Percent == null;
        progress.Value = row.Percent ?? 0;
        Visibility = Visibility.Visible;
    }
}
