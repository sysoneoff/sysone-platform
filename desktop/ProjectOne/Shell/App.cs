using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using System;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Threading;

namespace SysOne.ProjectOne;

public partial class App : Application
{
    private Window? window;
    public App() => InitializeComponent();

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        var http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
        {
            BaseAddress = new Uri("https://sysone-launcher-staging.sysoneoff.workers.dev/api/v1/"),
            Timeout = TimeSpan.FromSeconds(12),
            MaxResponseContentBufferSize = 4 * 1024 * 1024
        };
        var home = new Home(new Catalog(http));
        window = new Window { Title = "SysOne · Staging", Content = home.View };
        window.Closed += (_, _) => { home.Close(); http.Dispose(); };
        window.Activate();
        home.Refresh();
    }
}

internal sealed class Home
{
    private readonly Catalog catalog;
    private readonly CancellationTokenSource lifetime = new();
    private readonly ComboBox section = new() { ItemsSource = new[] { "Gaming", "Programming" }, SelectedIndex = 0, Header = "Section" };
    private readonly Button reload = new() { Content = "Refresh", VerticalAlignment = VerticalAlignment.Bottom };
    private readonly TextBlock status = new();
    private readonly ListView products = new() { SelectionMode = ListViewSelectionMode.Single };
    private readonly TextBlock details = new() { TextWrapping = TextWrapping.Wrap, MaxLines = 4, TextTrimming = TextTrimming.CharacterEllipsis };
    private Product[]? items;
    private readonly System.Collections.Generic.Dictionary<string, string> selection = new();
    public Grid View { get; } = new() { Padding = new Thickness(32), RowSpacing = 16 };

    public Home(Catalog catalog)
    {
        this.catalog = catalog;
        var controls = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 16 };
        controls.Children.Add(new Image
        {
            Source = new Microsoft.UI.Xaml.Media.Imaging.BitmapImage(new Uri("ms-appx:///brand.png")),
            Width = 48, Height = 48
        });
        controls.Children.Add(section);
        controls.Children.Add(reload);
        foreach (var element in new FrameworkElement[] { controls, status, products, details })
        {
            Grid.SetRow(element, View.RowDefinitions.Count);
            View.RowDefinitions.Add(new RowDefinition { Height = element == products ? new GridLength(1, GridUnitType.Star) : GridLength.Auto });
            View.Children.Add(element);
        }
        products.ItemsPanel = (ItemsPanelTemplate)Application.Current.Resources["RailPanel"];
        products.ItemTemplate = (DataTemplate)Application.Current.Resources["ProductTile"];
        products.VerticalAlignment = VerticalAlignment.Center;
        ScrollViewer.SetHorizontalScrollMode(products, ScrollMode.Enabled);
        ScrollViewer.SetHorizontalScrollBarVisibility(products, ScrollBarVisibility.Auto);
        ScrollViewer.SetVerticalScrollMode(products, ScrollMode.Disabled);
        ScrollViewer.SetVerticalScrollBarVisibility(products, ScrollBarVisibility.Disabled);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(products, "Catalog");
        section.SelectionChanged += (_, _) => ShowSection();
        products.SelectionChanged += (_, _) =>
        {
            if (products.SelectedItem is not Product current)
            {
                details.Text = "";
                return;
            }
            selection[current.Kind] = current.ProductId;
            details.Text = current.Name + Environment.NewLine + current.About;
            products.ScrollIntoView(current);
        };
        reload.Click += (_, _) => Refresh();
    }

    private void ShowSection()
    {
        if (items is null) return;
        var kind = section.SelectedIndex == 0 ? "GAME" : "SOFTWARE";
        var visible = items.Where(p => p.Kind == kind).ToArray();
        selection.TryGetValue(kind, out var previous);
        products.ItemsSource = visible;
        status.Text = visible.Length == 0 ? "No published products in this section." : $"{visible.Length} products";
        products.SelectedItem = visible.FirstOrDefault(p => p.ProductId == previous) ?? visible.FirstOrDefault();
    }

    public async void Refresh()
    {
        if (!reload.IsEnabled) return;
        reload.IsEnabled = false;
        status.Text = "Loading catalog…";
        try
        {
            var result = await catalog.LoadAsync(lifetime.Token);
            if (lifetime.IsCancellationRequested) return;
            items = result;
            ShowSection();
        }
        catch (Exception error) when (error is HttpRequestException or OperationCanceledException or JsonException)
        {
            if (!lifetime.IsCancellationRequested) status.Text = "Catalog unavailable. Select Refresh to retry.";
        }
        finally
        {
            if (!lifetime.IsCancellationRequested) reload.IsEnabled = true;
        }
    }

    public void Close() => lifetime.Cancel();
}
