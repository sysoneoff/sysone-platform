using System;
using Microsoft.UI.Xaml.Data;
using Microsoft.UI.Xaml.Media;
using Windows.Foundation;
using Windows.UI;
using Windows.UI.ViewManagement;

namespace SysOne.ProjectOne;

// Native equivalent of the AURA web system-card role palette.
public sealed class AuraTileBrushConverter : IValueConverter
{
    public object Convert(object value, Type targetType, object parameter, string language)
    {
        if (new AccessibilitySettings().HighContrast)
            return new SolidColorBrush(new UISettings().GetColorValue(UIColorType.Background));
        var color = (value as string) switch
        {
            "system:store" => Color.FromArgb(255, 23, 55, 46),
            "system:help" => Color.FromArgb(255, 67, 46, 32),
            "system:library" => Color.FromArgb(255, 53, 41, 75),
            _ => Color.FromArgb(255, 38, 54, 91)
        };
        var brush = new LinearGradientBrush { StartPoint = new Point(0, 0), EndPoint = new Point(1, 1) };
        brush.GradientStops.Add(new GradientStop { Color = color, Offset = 0 });
        brush.GradientStops.Add(new GradientStop { Color = Color.FromArgb(255, 21, 26, 44), Offset = 1 });
        return brush;
    }
    public object ConvertBack(object value, Type targetType, object parameter, string language) =>
        throw new NotSupportedException();
}
