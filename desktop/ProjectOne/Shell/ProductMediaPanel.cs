using System;
using System.Linq;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace SysOne.ProjectOne;

// Public, display-only media and publisher requirements. Nothing here authorizes launch.
internal sealed class ProductMediaPanel : Grid
{
    private readonly Image image = new() { Height = 260, Stretch = Stretch.Uniform, IsHitTestVisible = false };
    private readonly TextBlock caption = new() { TextWrapping = TextWrapping.Wrap, Opacity = 0.8 };
    private readonly TextBlock requirements = new() { TextWrapping = TextWrapping.Wrap, FontSize = 14 };
    private readonly Button previous = new() { Content = "← Previous" };
    private readonly Button next = new() { Content = "Next →" };
    private string[] pictures = Array.Empty<string>();
    private int index;
    public ProductMediaPanel()
    {
        MaxWidth = 850;
        HorizontalAlignment = HorizontalAlignment.Stretch;
        var body = new StackPanel { Spacing = 12 };
        Children.Add(body);
        body.Children.Add(new TextBlock { Text = "Media", FontSize = 24, FontWeight = Microsoft.UI.Text.FontWeights.SemiBold });
        var frame = new Grid();
        frame.Children.Add(new TextBlock { Text = "Artwork unavailable", Opacity = 0.7,
            HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center });
        frame.Children.Add(image);
        body.Children.Add(new Border { Child = frame, CornerRadius = new CornerRadius(12),
            Background = new SolidColorBrush(Windows.UI.Color.FromArgb(100, 36, 62, 86)) });
        var controls = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
        controls.Children.Add(previous); controls.Children.Add(next);
        body.Children.Add(controls); body.Children.Add(caption);
        body.Children.Add(new TextBlock { Text = "System requirements", FontSize = 24, FontWeight = Microsoft.UI.Text.FontWeights.SemiBold });
        body.Children.Add(requirements);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(image, "Product artwork");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(requirements, "Published system requirements");
        previous.Click += (_, _) => { if (index > 0) { index--; Display(); } };
        next.Click += (_, _) => { if (index + 1 < pictures.Length) { index++; Display(); } };
    }

    public void Show(Product product)
    {
        pictures = new[] { product.WallpaperUrl, product.CoverUrl }
            .Concat(product.Media?.Screenshots ?? Array.Empty<string>())
            .Where(Catalog.ValidArtwork).Select(url => url!).Distinct(StringComparer.Ordinal).Take(10).ToArray();
        index = 0;
        Display();
        static string Group(string[]? values) => values is { Length: > 0 } ? string.Join(Environment.NewLine, values) : "Not published";
        requirements.Text = "Minimum" + Environment.NewLine + Group(product.Media?.Minimum) +
            Environment.NewLine + Environment.NewLine + "Recommended" + Environment.NewLine + Group(product.Media?.Recommended) +
            Environment.NewLine + Environment.NewLine + "Publisher specifications, not a device compatibility test." +
            (product.Media?.TrailerPublished == true ? Environment.NewLine + "Trailer published; native playback not available yet." : "");
    }

    private void Display()
    {
        previous.IsEnabled = index > 0;
        next.IsEnabled = index + 1 < pictures.Length;
        previous.Visibility = next.Visibility = pictures.Length > 1 ? Visibility.Visible : Visibility.Collapsed;
        caption.Text = pictures.Length == 0 ? "No verified artwork listed." : $"Artwork {index + 1} / {pictures.Length}";
        NativeArtwork.SetUrl(image, pictures.Length == 0 ? null : pictures[index]);
    }

    public void Clear()
    {
        NativeArtwork.SetUrl(image, null);
        pictures = Array.Empty<string>(); index = 0;
        caption.Text = requirements.Text = "";
    }
}
