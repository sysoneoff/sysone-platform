using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using System;
using System.Diagnostics;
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
        var account = new Account(http.BaseAddress!);
        var home = new Home(new Catalog(http), account, () => window?.Close());
        window = new Window { Title = "SysOne · Staging", Content = home.View };
        window.Closed += (_, _) => { home.Close(); account.Dispose(); http.Dispose(); };
        window.Activate();
        home.Refresh();
    }
}

internal sealed class Home
{
    private readonly Catalog catalog;
    private readonly Account account;
    private readonly Transition transition = new();
    private readonly BootOverlay boot = new();
    private Preferences preferences = new();
    private bool preferencesLoaded;
    private bool libraryOpen;
    private readonly Button settings = new() { Content = "Settings", IsEnabled = false, VerticalAlignment = VerticalAlignment.Bottom };
    private readonly CancellationTokenSource lifetime = new();
    private readonly ComboBox section = new() { ItemsSource = new[] { "Gaming", "Programming", "Store" }, SelectedIndex = 0, Header = "Section" };
    private readonly ComboBox access = new() { Header = "Access", ItemsSource = new[] { "All", "Free", "Product Key" }, SelectedIndex = 0 };
    private readonly ComboBox order = new() { Header = "Order", ItemsSource = new[] { "Name", "Price ↑", "Price ↓" }, SelectedIndex = 0 };
    private readonly Button reload = new() { Content = "Refresh", VerticalAlignment = VerticalAlignment.Bottom };
    private readonly TextBlock status = new() { TextWrapping = TextWrapping.Wrap };
    private readonly TextBox search = new() { PlaceholderText = "Search", MaxLength = 120, Width = 184, VerticalAlignment = VerticalAlignment.Bottom };
    private readonly Button back = new() { Content = "← Back" };
    private readonly TextBlock title = new() { FontSize = 28, TextWrapping = TextWrapping.Wrap };
    private readonly TextBlock description = new() { TextWrapping = TextWrapping.Wrap };
    private readonly StackPanel hub = new() { Spacing = 20, Padding = new Thickness(32) };
    private readonly Grid home = new() { Padding = new Thickness(32), RowSpacing = 16 };
    private bool unavailable;
    private DateTimeOffset? cachedAt;
    private TimeSpan? lastCatalogRequest;
    private readonly CatalogCache cache = new(System.IO.Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "SysOne", "ProjectOne", "Cache"));
    private readonly ListView products = new() { SelectionMode = ListViewSelectionMode.Single };
    private readonly TextBlock details = new() { TextWrapping = TextWrapping.Wrap, MaxLines = 4, TextTrimming = TextTrimming.CharacterEllipsis };
    private Product[]? items;
    private readonly System.Collections.Generic.Dictionary<string, string> selection = new();
    public Grid View { get; } = new();

    public Home(Catalog catalog, Account account, Action exit)
    {
        this.catalog = catalog;
        this.account = account;
        var controls = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 16 };
        controls.Children.Add(new Image
        {
            Source = new Microsoft.UI.Xaml.Media.Imaging.BitmapImage(new Uri("ms-appx:///brand.png")),
            Width = 48, Height = 48
        });
        controls.Children.Add(section);
        controls.Children.Add(search);
        controls.Children.Add(reload);
        var library = new Button { Content = "Library", VerticalAlignment = VerticalAlignment.Bottom };
        var panel = new LibraryPanel(account, View, lifetime.Token);
        var action = new Button();
        async System.Threading.Tasks.Task OpenLibrary(Product? claim = null)
        {
            if (libraryOpen) return;
            action.IsEnabled = false;
            libraryOpen = true;
            library.IsEnabled = settings.IsEnabled = false;
            library.Content = "Loading…";
            try { await panel.Open(claim); }
            catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
            finally
            {
                libraryOpen = false;
                if (!lifetime.IsCancellationRequested)
                {
                    action.IsEnabled = true;
                    library.Content = "Library";
                    library.IsEnabled = true;
                    settings.IsEnabled = reload.IsEnabled;
                }
            }
        }
        library.Click += async (_, _) => await OpenLibrary();
        action.Click += async (_, _) =>
        {
            if (action.Tag is Product product && cachedAt == null && !unavailable &&
                items?.Any(p => p.ProductId == product.ProductId && p.Revision == product.Revision &&
                    p.Free == product.Free) == true)
                await OpenLibrary(product.Free == true ? product : null);
        };
        var profile = new Button { Content = "Profile", VerticalAlignment = VerticalAlignment.Bottom };
        profile.Click += async (_, _) =>
        {
            profile.IsEnabled = false;
            try
            {
                var identity = await account.Me(lifetime.Token);
                if (lifetime.IsCancellationRequested) return;
                var name = identity.Profile?.Name;
                var panelText = new TextBlock
                {
                    Text = name is null ? "Guest · public catalog only" : name + " · staging account",
                    TextWrapping = TextWrapping.Wrap
                };
                var dialog = new ContentDialog
                {
                    XamlRoot = View.XamlRoot,
                    Title = "Choose profile",
                    Content = panelText,
                    PrimaryButtonText = name is null ? "Sign in" : "Library",
                    CloseButtonText = "Continue as guest"
                };
                if (await dialog.ShowAsync() == ContentDialogResult.Primary && !lifetime.IsCancellationRequested)
                    await OpenLibrary();
            }
            catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException)
            {
                if (!lifetime.IsCancellationRequested) status.Text = "Profile unavailable. Public catalog remains available.";
            }
            finally { if (!lifetime.IsCancellationRequested) profile.IsEnabled = true; }
        };
        controls.Children.Add(profile);
        controls.Children.Add(library);
        controls.Children.Add(settings);
        var center = new Button { Content = "Control Center", VerticalAlignment = VerticalAlignment.Bottom };
        center.Click += async (_, _) =>
        {
            center.IsEnabled = false;
            try
            {
                var message = new TextBlock
                {
                    Text = "Catalog " + (unavailable ? "offline" : "online") + " · Motion " + preferences.Motion +
                        " · " + (preferences.RememberCatalog ? "Public cache enabled" : "Public cache disabled") +
                        (lastCatalogRequest is TimeSpan elapsed ? $" · Last catalog request {elapsed.TotalMilliseconds:N0} ms" : ""),
                    TextWrapping = TextWrapping.Wrap
                };
                var dialog = new ContentDialog
                {
                    XamlRoot = View.XamlRoot, Title = "Control Center", Content = message,
                    PrimaryButtonText = "Settings", SecondaryButtonText = "Power", CloseButtonText = "Back"
                };
                var result = await dialog.ShowAsync();
                if (lifetime.IsCancellationRequested) return;
                if (result == ContentDialogResult.Primary) EditSettings();
                if (result == ContentDialogResult.Secondary)
                {
                    var confirm = new ContentDialog
                    {
                        XamlRoot = View.XamlRoot, Title = "Exit SysOne?",
                        Content = new TextBlock { Text = "The application will close. Windows will continue running." },
                        PrimaryButtonText = "Exit application", CloseButtonText = "Cancel"
                    };
                    if (await confirm.ShowAsync() == ContentDialogResult.Primary && !lifetime.IsCancellationRequested) exit();
                }
            }
            finally { if (!lifetime.IsCancellationRequested) center.IsEnabled = true; }
        };
        controls.Children.Add(center);
        settings.Click += (_, _) => EditSettings();
        View.SizeChanged += (_, e) =>
        {
            controls.Orientation = e.NewSize.Width < 780 ? Orientation.Vertical : Orientation.Horizontal;
        };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(search, "Search this section");
        search.TextChanged += (_, _) => ShowSection();
        hub.Children.Add(back);
        hub.Children.Add(title);
        hub.Children.Add(description);
        hub.Children.Add(action);
        var filters = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 16, Visibility = Visibility.Collapsed };
        filters.Children.Add(access);
        filters.Children.Add(order);
        access.SelectionChanged += (_, _) => ShowSection();
        order.SelectionChanged += (_, _) => ShowSection();
        var page = new ScrollViewer { Content = hub, Visibility = Visibility.Collapsed };
        View.Children.Add(home);
        View.Children.Add(page);
        View.Children.Add(boot);
        void ReturnHome()
        {
            page.Visibility = Visibility.Collapsed;
            home.Visibility = Visibility.Visible;
            transition.Reveal(home, preferences.Motion);
            if (products.SelectedItem is Product current)
            {
                products.ScrollIntoView(current);
                products.DispatcherQueue.TryEnqueue(() =>
                {
                    if (home.Visibility != Visibility.Visible || lifetime.IsCancellationRequested) return;
                    if (products.ContainerFromItem(current) is ListViewItem tile) tile.Focus(FocusState.Keyboard);
                    else products.Focus(FocusState.Keyboard);
                });
            }
            else search.Focus(FocusState.Keyboard);
        }
        back.Click += (_, _) => ReturnHome();
        var keyboardBack = new KeyboardAccelerator
        {
            Key = Windows.System.VirtualKey.Left,
            Modifiers = Windows.System.VirtualKeyModifiers.Menu
        };
        keyboardBack.Invoked += (_, e) =>
        {
            if (page.Visibility == Visibility.Visible)
            {
                ReturnHome();
                e.Handled = true;
            }
        };
        View.KeyboardAccelerators.Add(keyboardBack);
        View.KeyDown += (_, e) =>
        {
            if (e.Key != Windows.System.VirtualKey.Escape &&
                !(page.Visibility == Visibility.Visible && e.Key == Windows.System.VirtualKey.Back)) return;
            if (page.Visibility == Visibility.Visible) ReturnHome();
            else if (search.Text.Length > 0) search.Text = "";
            else return;
            e.Handled = true;
        };
        products.IsItemClickEnabled = true;
        products.ItemClick += (_, e) =>
        {
            if (libraryOpen || e.ClickedItem is not Product current) return;
            products.SelectedItem = current;
            title.Text = current.Name;
            action.Visibility = current.Free.HasValue && current.Revision > 0 && cachedAt == null && !unavailable
                ? Visibility.Visible : Visibility.Collapsed;
            action.Tag = current;
            action.Content = current.Free == true ? "Get free" : "Open Library to redeem a code";
            description.Text = current.Compatibility + " · " + current.Access + Environment.NewLine + Environment.NewLine + current.About;
            home.Visibility = Visibility.Collapsed;
            page.Visibility = Visibility.Visible;
            transition.Reveal(page, preferences.Motion);
            page.ChangeView(null, 0, null, true);
            back.Focus(FocusState.Keyboard);
        };
        foreach (var element in new FrameworkElement[] { controls, filters, status, products, details })
        {
            Grid.SetRow(element, home.RowDefinitions.Count);
            home.RowDefinitions.Add(new RowDefinition { Height = element == products ? new GridLength(1, GridUnitType.Star) : GridLength.Auto });
            home.Children.Add(element);
        }
        products.ItemsPanel = (ItemsPanelTemplate)Application.Current.Resources["RailPanel"];
        products.ItemTemplate = (DataTemplate)Application.Current.Resources["ProductTile"];
        products.VerticalAlignment = VerticalAlignment.Center;
        ScrollViewer.SetHorizontalScrollMode(products, ScrollMode.Enabled);
        ScrollViewer.SetHorizontalScrollBarVisibility(products, ScrollBarVisibility.Auto);
        ScrollViewer.SetVerticalScrollMode(products, ScrollMode.Disabled);
        ScrollViewer.SetVerticalScrollBarVisibility(products, ScrollBarVisibility.Disabled);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(products, "Catalog");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(section, "Catalog section");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(access, "Store access");
        section.SelectionChanged += (_, _) =>
        {
            filters.Visibility = section.SelectedIndex == 2 ? Visibility.Visible : Visibility.Collapsed;
            ShowSection();
        };
        products.SelectionChanged += (_, _) =>
        {
            if (products.SelectedItem is not Product current)
            {
                details.Text = "";
                return;
            }
            if (search.Text.Length == 0) selection[section.SelectedIndex == 2 ? "STORE" : current.Kind] = current.ProductId;
            details.Text = current.Name + " · " + current.Access + Environment.NewLine + current.About;
            products.ScrollIntoView(current);
            CenterSelection();
        };
        products.SizeChanged += (_, _) => CenterSelection();
        reload.Click += (_, _) => Refresh();
    }

    private void CenterSelection()
    {
        var current = products.SelectedItem;
        if (current is null) return;
        products.DispatcherQueue.TryEnqueue(() =>
        {
            if (lifetime.IsCancellationRequested || products.SelectedItem != current ||
                products.ContainerFromItem(current) is not ListViewItem tile) return;
            tile.StartBringIntoView(new BringIntoViewOptions
            {
                HorizontalAlignmentRatio = 0.5,
                AnimationDesired = false
            });
        });
    }

    private void ShowSection()
    {
        if (items is null) return;
        var kind = section.SelectedIndex == 2 ? "STORE" : section.SelectedIndex == 0 ? "GAME" : "SOFTWARE";
        var query = search.Text.Trim();
        var visible = Catalog.Filter(items, section.SelectedIndex, query, access.SelectedIndex, order.SelectedIndex);
        selection.TryGetValue(kind, out var previous);
        products.ItemsSource = visible;
        status.Text = cachedAt is DateTimeOffset saved
            ? $"Saved catalog · {saved.LocalDateTime:g} · " + (unavailable ? "Refresh failed. Retry available." : "Refreshing…")
            : unavailable ? "Catalog unavailable. Showing previous results. Select Refresh to retry."
            : visible.Length > 0 ? $"{visible.Length} products"
            : query.Length > 0 ? "No matching products." : "No published products in this section.";
        products.SelectedItem = visible.FirstOrDefault(p => p.ProductId == previous) ?? visible.FirstOrDefault();
    }

    private async void EditSettings()
    {
        var token = lifetime.Token;
        var modes = new[] { MotionMode.Off, MotionMode.Performance, MotionMode.Balanced, MotionMode.Max };
        var motion = new ComboBox
        {
            Header = "Motion",
            ItemsSource = modes.Select(m => m.ToString()).ToArray(),
            SelectedIndex = Array.IndexOf(modes, preferences.Motion)
        };
        var remember = new CheckBox { Content = "Keep a public catalog copy for seven days", IsChecked = preferences.RememberCatalog };
        var form = new StackPanel { Spacing = 12 };
        form.Children.Add(motion);
        form.Children.Add(new TextBlock { Text = "Windows reduced motion takes priority.", TextWrapping = TextWrapping.Wrap });
        form.Children.Add(remember);
        var dialog = new ContentDialog
        {
            XamlRoot = View.XamlRoot, Title = "Settings", Content = form,
            PrimaryButtonText = "Save", CloseButtonText = "Cancel"
        };
        reload.IsEnabled = settings.IsEnabled = false;
        try
        {
            if (await dialog.ShowAsync() != ContentDialogResult.Primary || token.IsCancellationRequested || motion.SelectedIndex < 0) return;
            var next = new Preferences(modes[motion.SelectedIndex], remember.IsChecked == true);
            await System.Threading.Tasks.Task.Run(async () =>
            {
                if (!next.RememberCatalog) cache.Clear();
                await next.SaveAsync(token);
            }, token);
            if (token.IsCancellationRequested) return;
            preferences = next;
            if (!next.RememberCatalog && cachedAt != null)
            {
                cachedAt = null;
                items = null;
                products.ItemsSource = null;
                details.Text = "";
            }
            status.Text = "Settings saved.";
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested) { }
        catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException)
        {
            if (!token.IsCancellationRequested) status.Text = "Settings could not be saved. Check storage permissions.";
        }
        finally
        {
            if (!token.IsCancellationRequested) reload.IsEnabled = settings.IsEnabled = true;
        }
    }

    public async void Refresh()
    {
        if (!reload.IsEnabled) return;
        reload.IsEnabled = settings.IsEnabled = false;
        unavailable = false;
        status.Text = "Instant Boot · loading public catalog…";
        try
        {
            var token = lifetime.Token;
            if (!preferencesLoaded)
            {
                preferences = await System.Threading.Tasks.Task.Run(() => Preferences.ReadAsync(token), token);
                if (token.IsCancellationRequested) return;
                preferencesLoaded = true;
                boot.Start(preferences.Motion);
            }
            if (preferences.RememberCatalog && items is null)
            {
                var snapshot = await System.Threading.Tasks.Task.Run(() => cache.ReadAsync(token), token);
                if (token.IsCancellationRequested) return;
                if (snapshot != null)
                {
                    items = snapshot.Items;
                    cachedAt = snapshot.SavedUtc;
                    ShowSection();
                }
            }
            var started = Stopwatch.GetTimestamp();
            var result = await catalog.LoadAsync(token);
            if (lifetime.IsCancellationRequested) return;
            lastCatalogRequest = Stopwatch.GetElapsedTime(started);
            unavailable = false;
            cachedAt = null;
            items = result;
            ShowSection();
            if (preferences.RememberCatalog) await System.Threading.Tasks.Task.Run(() => cache.SaveAsync(result, token), token);
        }
        catch (Exception error) when (error is HttpRequestException or OperationCanceledException or JsonException)
        {
            if (lifetime.IsCancellationRequested) return;
            lastCatalogRequest = null;
            unavailable = true;
            if (items is null) status.Text = "Catalog unavailable. Select Refresh to retry.";
            else ShowSection();
        }
        finally
        {
            if (!lifetime.IsCancellationRequested)
            {
                reload.IsEnabled = true;
                settings.IsEnabled = !libraryOpen;
            }
        }
    }

    public void Close()
    {
        lifetime.Cancel();
        boot.Stop();
    }
}
