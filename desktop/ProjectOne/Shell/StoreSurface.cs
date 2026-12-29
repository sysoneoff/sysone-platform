using System;
using System.Linq;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace SysOne.ProjectOne;

// Native Store projection of the shared public catalog; no checkout while payments are disabled.
internal sealed class StoreSurface : Grid
{
    private Product[]? catalog;
    private readonly Border showcase = new() { CornerRadius = new CornerRadius(18), Padding = new Thickness(18), Background = new SolidColorBrush(Windows.UI.Color.FromArgb(145, 26, 42, 65)) };
    private readonly TextBlock featuredName = new() { FontSize = 29, FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, TextWrapping = TextWrapping.Wrap, MaxLines = 2 };
    private readonly TextBlock featuredAbout = new() { TextWrapping = TextWrapping.Wrap, MaxLines = 2, Opacity = .88 };
    private readonly Image featuredArt = new() { Height = 160, Stretch = Stretch.UniformToFill };
    private Product? featured;
    public MotionMode PreviewMotion { get; set; } = MotionMode.Balanced;
    private bool featureAllowed;
    public Product? PreviewProduct => featured;
    public event Action<Product?>? PreviewChanged;
    private readonly ComboBox platform = new() { Header = "Platform", ItemsSource = new[] { "All platforms", "Windows", "Browser" }, SelectedIndex = 0, MinWidth = 126 };
    private readonly TextBox query = new() { PlaceholderText = "Search Store", MaxLength = 120, Width = 240,
        MinWidth = 160 };
    private readonly ComboBox category = new() { Header = "Category", ItemsSource = new[] { "All", "Games", "Apps" }, SelectedIndex = 0, MinWidth = 118 };
    private readonly ComboBox access = new() { Header = "Access", ItemsSource = new[] { "All", "Free", "Product Key" }, SelectedIndex = 0,
        MinWidth = 132 };
    private readonly ComboBox order = new() { Header = "Order", ItemsSource = new[] { "Name A–Z", "Price ↑", "Price ↓", "Name Z–A" }, SelectedIndex = 0,
        MinWidth = 132 };
    private readonly TextBlock status = new() { TextWrapping = TextWrapping.Wrap, Opacity = 0.8 };
    private string catalogState = "";
    public Grid Body { get; } = new() { Padding = new Thickness(24, 20, 24, 20), RowSpacing = 14 };
    public Button BackButton { get; } = new() { Content = "← Back" };
    public ListView Products { get; } = new() { SelectionMode = ListViewSelectionMode.Single, IsItemClickEnabled = true,
        VerticalAlignment = VerticalAlignment.Stretch };
    public event Action<Product>? ProductOpened;

    public StoreSurface()
    {
        Visibility = Visibility.Collapsed;
        Background = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 13, 21, 40));
        Children.Add(Body);
        SizeChanged += (_, _) => showcase.Visibility = featureAllowed && ActualHeight >= 540 ? Visibility.Visible : Visibility.Collapsed;
        var navigation = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 12 };
        navigation.Children.Add(BackButton);

        navigation.Children.Add(query);
        navigation.Children.Add(category);
        navigation.Children.Add(access);
        navigation.Children.Add(platform);
        navigation.Children.Add(order);
        var clear = new Button { Content = "Reset Store filters", VerticalAlignment = VerticalAlignment.Bottom };
        clear.Click += (_, _) => { query.Text = ""; category.SelectedIndex = access.SelectedIndex = order.SelectedIndex = platform.SelectedIndex = 0; };
        navigation.Children.Add(clear);
        var heading = new StackPanel { Spacing = 6, VerticalAlignment = VerticalAlignment.Top };
        heading.Children.Add(new TextBlock { Text = "SYSONE AURA / STORE", FontSize = 13, Opacity = 0.75 });
        heading.Children.Add(new TextBlock { Text = "Store", FontSize = 40,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold });
        var featuredLayout = new Grid { ColumnSpacing = 18 };
        featuredLayout.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        featuredLayout.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        var featuredCopy = new StackPanel { Spacing = 8, VerticalAlignment = VerticalAlignment.Center };
        featuredCopy.Children.Add(new TextBlock { Text = "FEATURED RELEASE", FontSize = 11, Opacity = .7 });
        featuredCopy.Children.Add(featuredName); featuredCopy.Children.Add(featuredAbout);
        var viewFeatured = new Button { Content = "View product  →" };
        viewFeatured.Click += (_, _) => { if (featured != null) { Products.SelectedItem = featured; ProductOpened?.Invoke(featured); } };
        featuredCopy.Children.Add(viewFeatured); featuredLayout.Children.Add(featuredCopy);
        Grid.SetColumn(featuredArt, 1); featuredLayout.Children.Add(featuredArt); showcase.Child = featuredLayout;
        showcase.Visibility = Visibility.Collapsed;
        var navigationScroll = new ScrollViewer { Content = navigation, HorizontalScrollMode = ScrollMode.Enabled,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Auto, VerticalScrollMode = ScrollMode.Disabled,
            VerticalScrollBarVisibility = ScrollBarVisibility.Disabled };
        foreach (var element in new FrameworkElement[] { heading, navigationScroll, showcase, Products, status })
        {
            Grid.SetRow(element, Body.RowDefinitions.Count);
            Body.RowDefinitions.Add(new RowDefinition { Height = element == Products ? new GridLength(1, GridUnitType.Star) : GridLength.Auto });
            Body.Children.Add(element);
        }
        Products.ItemsPanel = (ItemsPanelTemplate)Application.Current.Resources["StoreGridPanel"];
        Products.ItemTemplate = (DataTemplate)Application.Current.Resources["ProductTile"];
        ScrollViewer.SetHorizontalScrollMode(Products, ScrollMode.Disabled);
        ScrollViewer.SetHorizontalScrollBarVisibility(Products, ScrollBarVisibility.Disabled);
        ScrollViewer.SetVerticalScrollMode(Products, ScrollMode.Enabled);
        ScrollViewer.SetVerticalScrollBarVisibility(Products, ScrollBarVisibility.Auto);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(Products, "Store products");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(BackButton, "Store Back");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(access, "Store access");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(order, "Store order");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(query, "Search Store");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(status, "Store status");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetLiveSetting(status,
            Microsoft.UI.Xaml.Automation.Peers.AutomationLiveSetting.Polite);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(heading, "Store catalog");
        query.TextChanged += (_, _) => Filter();
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(category, "Store category");
        category.SelectionChanged += (_, _) => Filter();
        access.SelectionChanged += (_, _) => Filter();
        order.SelectionChanged += (_, _) => Filter();
        platform.SelectionChanged += (_, _) => Filter();
        Products.ContainerContentChanging += (_, e) =>
        {
            e.ItemContainer.PointerEntered -= PreviewEnter;
            var oldVisual = Microsoft.UI.Xaml.Hosting.ElementCompositionPreview.GetElementVisual(e.ItemContainer);
            oldVisual.StopAnimation("Scale"); oldVisual.Scale = System.Numerics.Vector3.One;
            e.ItemContainer.PointerExited -= PreviewExit;
            e.ItemContainer.GotFocus -= PreviewFocus;
            e.ItemContainer.LostFocus -= PreviewLostFocus;
            oldVisual.StopAnimation("RotationAngleInDegrees"); oldVisual.RotationAngleInDegrees = 0;
            if (!e.InRecycleQueue && e.Item is Product product)
            {
                Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(e.ItemContainer, product.Name);
                e.ItemContainer.PointerEntered += PreviewEnter;
                e.ItemContainer.PointerExited += PreviewExit;
                e.ItemContainer.GotFocus += PreviewFocus;
                e.ItemContainer.LostFocus += PreviewLostFocus;
            }
        };
        Products.KeyDown += (_, e) =>
        {
            if (e.Key == Windows.System.VirtualKey.Enter && Products.SelectedItem is Product selected)
            { e.Handled = true; ProductOpened?.Invoke(selected); }
        };
        Products.ItemClick += (_, e) =>
        {
            if (e.ClickedItem is Product product)
            {
                Products.SelectedItem = product;
                ProductOpened?.Invoke(product);
            }
        };
    }

    private void PreviewEnter(object sender, Microsoft.UI.Xaml.Input.PointerRoutedEventArgs e)
    {
        if (e.Pointer.PointerDeviceType == Microsoft.UI.Input.PointerDeviceType.Mouse && sender is ListViewItem item && item.Content is Product product)
        { PreviewChanged?.Invoke(product); Lift(item, true); }
    }
    private void PreviewExit(object sender, Microsoft.UI.Xaml.Input.PointerRoutedEventArgs e)
    {
        if (sender is ListViewItem item) Lift(item, false);
    }
    private void PreviewFocus(object sender, RoutedEventArgs e)
    {
        if (sender is ListViewItem item && item.Content is Product product) { PreviewChanged?.Invoke(product); Lift(item, true); }
    }
    private void PreviewLostFocus(object sender, RoutedEventArgs e)
    { if (sender is ListViewItem item) Lift(item, false); }
    private void Lift(ListViewItem item, bool hover)
    {
        if (PreviewMotion is MotionMode.Off or MotionMode.Performance || !new Windows.UI.ViewManagement.UISettings().AnimationsEnabled || new Windows.UI.ViewManagement.AccessibilitySettings().HighContrast) return;
        var visual = Microsoft.UI.Xaml.Hosting.ElementCompositionPreview.GetElementVisual(item);
        visual.CenterPoint = new System.Numerics.Vector3((float)(item.ActualWidth / 2), (float)(item.ActualHeight / 2), 0);
        visual.StopAnimation("Scale");
        var target = new System.Numerics.Vector3(hover ? 1.045f : 1f, hover ? 1.045f : 1f, 1);
        var anim = visual.Compositor.CreateVector3KeyFrameAnimation();
        anim.InsertKeyFrame(1, target); anim.Duration = TimeSpan.FromMilliseconds(180);
        visual.StartAnimation("Scale", anim);
        // Match the web card: subtle perspective rotation and a distinct publisher foreground.
        visual.CenterPoint = new System.Numerics.Vector3((float)(item.ActualWidth / 2), (float)(item.ActualHeight / 2), 0);
        visual.RotationAxis = System.Numerics.Vector3.UnitX;
        var tilt = visual.Compositor.CreateScalarKeyFrameAnimation();
        tilt.InsertKeyFrame(1, hover ? 3f : 0f); tilt.Duration = TimeSpan.FromMilliseconds(240);
        visual.StartAnimation("RotationAngleInDegrees", tilt);
        FrameworkElement? Find(DependencyObject root)
        {
            if (root is FrameworkElement element && element.Name == "PosterForeground") return element;
            for (int i = 0; i < VisualTreeHelper.GetChildrenCount(root); i++)
            {
                var result = Find(VisualTreeHelper.GetChild(root, i)); if (result != null) return result;
            }
            return null;
        }
        if (Find(item) is FrameworkElement foreground)
        {
            var layer = Microsoft.UI.Xaml.Hosting.ElementCompositionPreview.GetElementVisual(foreground);
            layer.CenterPoint = new System.Numerics.Vector3((float)(foreground.ActualWidth / 2), (float)(foreground.ActualHeight * .85), 0);
            var depth = layer.Compositor.CreateVector3KeyFrameAnimation();
            depth.InsertKeyFrame(1, new System.Numerics.Vector3(hover ? 1.14f : 1f, hover ? 1.14f : 1f, 1));
            depth.Duration = TimeSpan.FromMilliseconds(280); layer.StartAnimation("Scale", depth);
        }
    }

    public void Show(Product[]? items, bool offline, bool cached)
    {
        catalog = items;
        catalogState = items is null ? offline ? "Store unavailable. Retry from Home." : "Loading public catalog…"
            : offline ? "Offline catalog. Product actions require a connection."
            : cached ? "Saved public catalog. Refresh from Home for the latest products." : "";
        Filter();
    }

    private void Filter()
    {
        if (catalog is null) { Products.ItemsSource = null; status.Text = catalogState; showcase.Visibility = Visibility.Collapsed; featureAllowed = false; featured = null; PreviewChanged?.Invoke(null); return; }
        var selected = (Products.SelectedItem as Product)?.ProductId;
        var filtered = Catalog.Filter(catalog, 2, query.Text, access.SelectedIndex, order.SelectedIndex == 3 ? 0 : order.SelectedIndex)
            .Where(p => category.SelectedIndex <= 0 || p.Kind == (category.SelectedIndex == 1 ? "GAME" : "SOFTWARE"))
            .Where(p => platform.SelectedIndex <= 0 || (platform.SelectedIndex == 1 ? p.Compatibility is "Windows EXE" or "SysOne Canvas" or "Browser" : p.Compatibility == "Browser"));
        var visible = (order.SelectedIndex == 3 ? filtered.OrderByDescending(p => p.Name, StringComparer.CurrentCultureIgnoreCase).ThenBy(p => p.ProductId, StringComparer.Ordinal) : order.SelectedIndex <= 0 ? filtered.OrderBy(p => p.Name, StringComparer.CurrentCultureIgnoreCase).ThenBy(p => p.ProductId, StringComparer.Ordinal) : filtered).ToArray();
        Products.ItemsSource = visible;
        featured = visible.FirstOrDefault();
        featureAllowed = featured != null && category.SelectedIndex == 0 && access.SelectedIndex == 0 && platform.SelectedIndex == 0 && query.Text.Trim().Length == 0;
        showcase.Visibility = featureAllowed && ActualHeight >= 540 ? Visibility.Visible : Visibility.Collapsed;
        featuredName.Text = featured?.Name ?? ""; featuredAbout.Text = featured?.About ?? "";
        NativeArtwork.SetUrl(featuredArt, featured?.WallpaperUrl ?? featured?.CoverUrl);
        PreviewChanged?.Invoke(featured);
        Products.SelectedItem = visible.FirstOrDefault(p => p.ProductId == selected);
        var resultState = visible.Length == 0
            ? query.Text.Length > 0 || (catalog.Length > 0 && (access.SelectedIndex != 0 || category.SelectedIndex != 0))
                ? "No matching products." : "No published products."
            : $"{visible.Length} products";
        status.Text = catalogState.Length == 0 ? resultState : catalogState + " " + resultState;
    }
}
