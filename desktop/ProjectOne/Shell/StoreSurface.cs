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
        var navigation = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 12 };
        navigation.Children.Add(BackButton);
        navigation.Children.Add(new TextBlock { Text = "Store", FontSize = 26,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center });
        navigation.Children.Add(query);
        navigation.Children.Add(category);
        navigation.Children.Add(access);
        navigation.Children.Add(order);
        var clear = new Button { Content = "Reset Store filters", VerticalAlignment = VerticalAlignment.Bottom };
        clear.Click += (_, _) => { query.Text = ""; category.SelectedIndex = access.SelectedIndex = order.SelectedIndex = 0; };
        navigation.Children.Add(clear);
        var heading = new StackPanel { Spacing = 6, VerticalAlignment = VerticalAlignment.Top };
        heading.Children.Add(new TextBlock { Text = "SYSONE AURA / STORE", FontSize = 13, Opacity = 0.75 });
        heading.Children.Add(new TextBlock { Text = "Discover games and apps", FontSize = 28,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold });
        heading.Children.Add(new TextBlock { Text = "Browse published products. Product Keys are redeemed in Library.",
            TextWrapping = TextWrapping.Wrap, Opacity = 0.82 });
        var navigationScroll = new ScrollViewer { Content = navigation, HorizontalScrollMode = ScrollMode.Enabled,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Auto, VerticalScrollMode = ScrollMode.Disabled,
            VerticalScrollBarVisibility = ScrollBarVisibility.Disabled };
        foreach (var element in new FrameworkElement[] { navigationScroll, heading, Products, status })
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
        Products.ContainerContentChanging += (_, e) =>
        {
            if (!e.InRecycleQueue && e.Item is Product product)
                Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(e.ItemContainer, product.Name);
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
        if (catalog is null) { Products.ItemsSource = null; status.Text = catalogState; return; }
        var selected = (Products.SelectedItem as Product)?.ProductId;
        var filtered = Catalog.Filter(catalog, 2, query.Text, access.SelectedIndex, order.SelectedIndex == 3 ? 0 : order.SelectedIndex)
            .Where(p => category.SelectedIndex <= 0 || p.Kind == (category.SelectedIndex == 1 ? "GAME" : "SOFTWARE"));
        var visible = (order.SelectedIndex == 3 ? filtered.OrderByDescending(p => p.Name, StringComparer.CurrentCultureIgnoreCase).ThenBy(p => p.ProductId, StringComparer.Ordinal) : order.SelectedIndex <= 0 ? filtered.OrderBy(p => p.Name, StringComparer.CurrentCultureIgnoreCase).ThenBy(p => p.ProductId, StringComparer.Ordinal) : filtered).ToArray();
        Products.ItemsSource = visible;
        Products.SelectedItem = visible.FirstOrDefault(p => p.ProductId == selected);
        var resultState = visible.Length == 0
            ? query.Text.Length > 0 || (catalog.Length > 0 && (access.SelectedIndex != 0 || category.SelectedIndex != 0))
                ? "No matching products." : "No published products."
            : $"{visible.Length} products";
        status.Text = catalogState.Length == 0 ? resultState : catalogState + " " + resultState;
    }
}
