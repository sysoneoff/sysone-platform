using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

public partial class App : Application
{
    private Window? window;
    public App() => InitializeComponent();

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        try
        {
            NativeDeployment.Current.RequireStableTrust(AppContext.BaseDirectory);
            NativeDeployment.Current.RequireSingleLauncher();
        }
        catch (Exception error) when (error is System.IO.IOException or System.IO.InvalidDataException or UnauthorizedAccessException or InvalidOperationException)
        {
            // Fail closed without opening the public API or touching account storage.
            window = new Window { Title = "SysOne · Early Access", Content = new TextBlock
            { Text = "Launcher could not start safely. Close other SysOne windows or reinstall the verified release.",
                TextWrapping = TextWrapping.Wrap, Margin = new Thickness(24) } };
            window.Activate();
            return;
        }
        var http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
        {
            BaseAddress = NativeDeployment.Current.Api,
            Timeout = TimeSpan.FromSeconds(12),
            MaxResponseContentBufferSize = 4 * 1024 * 1024
        };
        var account = new Account(http.BaseAddress!);
        var home = new Home(new Catalog(http), account, () => window, () => window?.Close(), () =>
        {
            if (window?.AppWindow.Presenter is Microsoft.UI.Windowing.OverlappedPresenter presenter) presenter.Minimize();
        }, () =>
        {
            if (window?.AppWindow.Presenter is Microsoft.UI.Windowing.OverlappedPresenter presenter) presenter.Restore();
            window?.Activate();
        });
        window = new Window { Title = NativeDeployment.Current.WindowTitle, Content = home.View };
        var allowClose = false;
        var closePromptOpen = false;
        window.AppWindow.Closing += (appWindow, e) =>
        {
            if (home.LibraryMutationActive) { e.Cancel = true; return; }
            if (allowClose || !home.HasRunningProduct) return;
            e.Cancel = true;
            if (closePromptOpen) return;
            closePromptOpen = true;
            _ = ConfirmClose();
        };
        async System.Threading.Tasks.Task ConfirmClose()
        {
            try
            {
                if (await home.ConfirmProductExit())
                {
                    allowClose = true;
                    window?.Close();
                }
            }
            finally { closePromptOpen = false; }
        }
        window.Activated += (_, state) => home.SetForeground(state.WindowActivationState != WindowActivationState.Deactivated);
        window.Closed += (_, _) => { home.Close(); account.Dispose(); http.Dispose(); };
        if (Microsoft.UI.Windowing.AppWindowTitleBar.IsCustomizationSupported() &&
            !new Windows.UI.ViewManagement.AccessibilitySettings().HighContrast)
        {
            var caption = window.AppWindow.TitleBar;
            var dark = Windows.UI.Color.FromArgb(255, 17, 20, 29);
            var white = Windows.UI.Color.FromArgb(255, 240, 245, 255);
            caption.BackgroundColor = caption.InactiveBackgroundColor = dark;
            caption.ForegroundColor = caption.InactiveForegroundColor = white;
            caption.ButtonBackgroundColor = caption.ButtonInactiveBackgroundColor = dark;
            caption.ButtonForegroundColor = caption.ButtonInactiveForegroundColor = white;
            caption.ButtonHoverBackgroundColor = Windows.UI.Color.FromArgb(255, 48, 42, 65);
            caption.ButtonHoverForegroundColor = white;
        }
        window.Activate();
        home.Refresh();
    }
}

internal sealed class Home
{
    private readonly long shellStarted = Stopwatch.GetTimestamp();
    private readonly Catalog catalog;
    private readonly Account account;
    private readonly NativePackages nativePackages;
    private readonly NativeRuntime nativeRuntime;
    private readonly Func<Window?> windowProvider;
    private readonly Action minimizeWindow;
    private readonly Action restoreWindow;
    private readonly Transition transition = new();
    private readonly StartupGate boot = new();
    private TimeSpan? bootDuration;
    private readonly SoundEngine sound = new();
    private readonly StoreSurface storeSurface = new();
    private readonly SettingsSurface settingsSurface = new();
    private readonly LibrarySurface librarySurface = new();
    private ScrollViewer? detailPage;
    private Windows.Foundation.Rect? settingsOrigin;
    private bool settingsClosing;
    private readonly DispatcherTimer clockTimer = new();
    private readonly TextBlock clock = new() { VerticalAlignment = VerticalAlignment.Center, Opacity = 0.78 };
    private Preferences preferences = new();
    private readonly SemaphoreSlim preferencesWrite = new(1, 1);
    private bool preferencesLoaded;
    private bool shellForeground = true;
    private bool libraryOpen;
    private bool libraryMutationActive;
    private readonly Button settings = new() { IsEnabled = false };
    private Border? headerSurface;
    private Border? shellFooter;
    private Product[] homeEligible = Array.Empty<Product>();
    private string? homeAccount;
    private Action? updateRouteSelection;
    private Border? sidebarSurface;
    private Border? sidebarFade;
    private Border? sidebarGlass;
    private Border? featureSurface;
    private Grid? quickActions;
    private readonly List<Button> auraQuickButtons = new();
    private Border? auraFeatureOutline;
    private readonly AuraMark auraMark = new(42);
    private readonly AuraMark heroMark = new(200);
    private ColumnDefinition? artworkColumn;
    private TextBlock? overviewHeading;
    private readonly List<TextBlock> sidebarSectionTitles = new();
    private readonly List<Button> sidebarButtons = new();
    private ColumnDefinition? sidebarColumn;
    private Button? dockToggle;
    private readonly DispatcherTimer dockCueTimer = new() { Interval = TimeSpan.FromMilliseconds(40) };
    private readonly TranslateTransform dockCueMotion = new();
    private double dockCuePhase;
    private bool dockOpen;
    private Border? entryPanel;
    private bool entryChecked;
    private readonly AuraMark startupMark = new(290);
    private readonly WallpaperSurface routeWallpaper = new();
    private readonly AuraMark routeMark = new(420);
    private bool backdropNear = true;
    private TextBlock? brandWordmark;
    private readonly List<TextBlock> sidebarLabels = new();
    private readonly CancellationTokenSource lifetime = new();
    private CancellationTokenSource? libraryLoad;
    private NativeDownloadQueue? downloadQueue;
    private readonly ActiveTaskCapsule activeTask = new();
    private readonly DispatcherTimer taskCapsuleTimer = new() { Interval = TimeSpan.FromMilliseconds(750) };
    private string? taskCapsuleAccount;
    private OwnedProduct[] taskCapsuleOwned = Array.Empty<OwnedProduct>();
    private Task downloadQueueDrain = Task.CompletedTask;
    private readonly SemaphoreSlim downloadQueueOpening = new(1);
    private readonly HashSet<string> seenCompleted = new(StringComparer.Ordinal);
    private CancellationTokenSource? runtimeStartCancel;
    private System.Threading.Tasks.Task? runtimeStartTask;
    private readonly DispatcherTimer runtimeTimer = new() { Interval = TimeSpan.FromSeconds(1) };
    private bool runtimeExitPending;
    private int sectionIndex;
    private readonly Button reload = new() { Content = new SymbolIcon(Symbol.Refresh), Width = 36, Height = 36, Padding = new Thickness(0),
        VerticalAlignment = VerticalAlignment.Center };
    private readonly TextBlock status = new() { TextWrapping = TextWrapping.Wrap };
    private readonly TextBlock heroKicker = new() { Text = "SYSONE / WORKSPACE", FontSize = 12, Opacity = 0.8 };
    private readonly TextBlock heroHeading = new() { Text = "", FontSize = 27,
        FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, MaxLines = 2, TextTrimming = TextTrimming.CharacterEllipsis };
    private readonly TextBox search = new() { PlaceholderText = "Search", MaxLength = 120, Width = 176, VerticalAlignment = VerticalAlignment.Center };
    private readonly Button back = new() { Content = "← Back" };
    private readonly Button homeButton = new() { Content = new SymbolIcon(Symbol.Home) };
    private readonly TextBlock title = new() { FontSize = 28, TextWrapping = TextWrapping.Wrap };
    private readonly TextBlock description = new() { TextWrapping = TextWrapping.Wrap };
    private readonly StackPanel hub = new() { Spacing = 20, Padding = new Thickness(32) };
    private readonly Grid home = new() { Padding = new Thickness(24, 18, 24, 14), RowSpacing = 12 };
    private readonly WallpaperSurface wallpaper = new();
    private readonly Border wallpaperShade = new() { IsHitTestVisible = false };
    private readonly Button productDetails = new() { Content = "Product details  →", MinHeight = 40,
        Padding = new Thickness(18, 8, 18, 8), CornerRadius = new CornerRadius(10),
        HorizontalAlignment = HorizontalAlignment.Left, Visibility = Visibility.Collapsed };
    private bool unavailable;
    private DateTimeOffset? cachedAt;
    private TimeSpan? lastCatalogRequest;
    private readonly CatalogCache cache = new(System.IO.Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "SysOne", "ProjectOne", "Cache"));
    private readonly ListView products = new() { SelectionMode = ListViewSelectionMode.Single };
    private readonly TextBlock details = new() { Text = "Gaming and Programming in one place.", TextWrapping = TextWrapping.Wrap,
        MaxLines = 3, TextTrimming = TextTrimming.CharacterEllipsis, Opacity = 0.84 };
    private Product[]? items;
    private Windows.Foundation.Rect? detailOrigin;
    private SpaceLayout homeSpaces = SpaceLayout.Default();
    private string? spacesAccount;
    private readonly TextBlock spaceLabel = new() { FontSize = 12, Opacity = 0.8, VerticalAlignment = VerticalAlignment.Center };
    private double railTileSize = 148;
    private Action? leaveFullscreen;
    private readonly HelpSurface helpSurface = new();
    private readonly Grid controlOverlay = new() { Visibility = Visibility.Collapsed,
        Background = new SolidColorBrush(Windows.UI.Color.FromArgb(110, 0, 0, 0)) };
    private Border? controlPanel;
    private StackPanel? miniSettings;
    public Grid View { get; } = new() { RequestedTheme = ElementTheme.Dark,
        Background = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 7, 13, 27)) };

    public Home(Catalog catalog, Account account, Func<Window?> windowProvider, Action exit, Action minimize, Action restore)
    {
        this.catalog = catalog;
        this.account = account;
        nativePackages = new NativePackages(account, () => preferences.DownloadLimitMiB,
            () => preferences.RetainedChunkCacheMiB);
        nativeRuntime = new NativeRuntime(nativePackages, account);
        this.windowProvider = windowProvider;
        minimizeWindow = () => { leaveFullscreen?.Invoke(); minimize(); };
        restoreWindow = restore;
        boot.Completed += () =>
        {
            if (lifetime.IsCancellationRequested) return;
            bootDuration = Stopwatch.GetElapsedTime(shellStarted);
            startupMark.Stop();
            sound.StartMusic();
            RefreshTaskCapsule();
        };
        transition.QualityChanged += UpdateMaterials;
        var navigation = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 10, VerticalAlignment = VerticalAlignment.Center };
        var controls = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 6 };
        overviewHeading = new TextBlock { Text = "SYSONE", FontSize = 20,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center };
        navigation.Children.Add(new AuraMark(34));
        navigation.Children.Add(overviewHeading);
        controls.VerticalAlignment = VerticalAlignment.Center;
        void UpdateClock() => clock.Text = DateTimeOffset.Now.ToString("HH:mm");
        UpdateClock();
        clockTimer.Interval = TimeSpan.FromMinutes(1);
        clockTimer.Tick += async (_, _) =>
        {
            UpdateClock();
            await StartScheduledUpdates();
        };
        clockTimer.Start();
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(reload, "Refresh");
        ToolTipService.SetToolTip(reload, "Refresh catalog");
        var library = new Button();
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(library, "Library");
        ToolTipService.SetToolTip(library, "Library");
        var action = new Button();
        OwnedProduct? detailOwned = null;
        var detailInstalled = false;
        string? detailAccountId = null;
        string? pendingDetailInstall = null;
        string? pendingDetailAccountId = null;
        Action<string, string?>? navigateOwnedInstall = null;
        Action<OwnedProduct>? beginNative = null;
        int accountEpoch = 0;
        var panel = new LibraryPanel(account, View, lifetime.Token, sound, PrepareSignOut);
        async Task<bool> PrepareSignOut()
        {
            if (HasRunningProduct || libraryMutationActive) return false;
            libraryMutationActive = true;
            accountEpoch++;
            ClearTaskCapsule();
            SetSpacesIdentity(null);
            try
            {
                libraryLoad?.Cancel();
                await downloadQueueOpening.WaitAsync(lifetime.Token);
                try { RetireDownloadQueue(); await downloadQueueDrain; }
                finally { downloadQueueOpening.Release(); }
                pendingDetailInstall = pendingDetailAccountId = null;
                detailOwned = null; detailInstalled = false; detailAccountId = null;
                if (action.Tag is Product current)
                {
                    action.Content = current.Free == true ? "Get free" : "Open Library to redeem a code";
                    action.Visibility = current.Free.HasValue && current.Revision > 0 && cachedAt == null && !unavailable
                        ? Visibility.Visible : Visibility.Collapsed;
                }
                seenCompleted.Clear();
                librarySurface.Guest();
                return true;
            }
            catch (Exception e) when (e is System.IO.IOException or UnauthorizedAccessException or InvalidOperationException)
            { return false; }
            finally { libraryMutationActive = false; }
        }
        async System.Threading.Tasks.Task OpenLibrary(Product? claim = null)
        {
            if (libraryOpen || libraryMutationActive) return;
            action.IsEnabled = false;
            libraryOpen = true;
            library.IsEnabled = settings.IsEnabled = false;
            try
            {
                await panel.Open(claim);
                var identity = await account.Me(lifetime.Token);
                if (!lifetime.IsCancellationRequested) SetSpacesIdentity(identity.Profile?.Id);
            }
            catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
            catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException)
            { if (!lifetime.IsCancellationRequested) SetSpacesIdentity(null); }
            finally
            {
                libraryOpen = false;
                if (!lifetime.IsCancellationRequested)
                {
                    action.IsEnabled = true;
                    library.IsEnabled = true;
                    settings.IsEnabled = reload.IsEnabled;
                }
            }
        }
        action.Click += async (_, _) =>
        {
            if (action.Tag is Product current && detailOwned is { } owned && owned.Product == current.ProductId)
            {
                if (detailInstalled) beginNative?.Invoke(owned);
                else navigateOwnedInstall?.Invoke(owned.Product, detailAccountId);
                return;
            }
            if (action.Tag is Product product && cachedAt == null && !unavailable &&
                items?.Any(p => p.ProductId == product.ProductId && p.Revision == product.Revision &&
                    p.Free == product.Free) == true)
                await OpenLibrary(product.Free == true ? product : null);
        };
        var profile = new Button { Content = new SymbolIcon(Symbol.Contact), Width = 36, Height = 36, Padding = new Thickness(0),
            VerticalAlignment = VerticalAlignment.Center };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(profile, "Profile");
        ToolTipService.SetToolTip(profile, "Profile");
        profile.Click += async (_, _) => await ShowProfile();
        async Task ShowProfile()
        {
            if (!profile.IsEnabled || entryPanel != null) return;
            profile.IsEnabled = false;
            try
            {
                var identity = await account.Me(lifetime.Token);
                if (lifetime.IsCancellationRequested) return;
                SetSpacesIdentity(identity.Profile?.Id);
                var name = identity.Profile?.Name;
                var panelText = new StackPanel { Spacing = 14, MinWidth = 260 };
                var profileHeader = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 14 };
                var initials = name?.Trim() is { Length: > 0 } accountName
                    ? string.Concat(accountName.Split(' ', StringSplitOptions.RemoveEmptyEntries).Take(2).Select(part => char.ToUpperInvariant(part[0])))
                    : "G";
                var avatar = new Border { Width = 58, Height = 58, CornerRadius = new CornerRadius(29),
                    Background = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 67, 53, 112)),
                    Child = new TextBlock { Text = initials, FontSize = 22, HorizontalAlignment = HorizontalAlignment.Center,
                        VerticalAlignment = VerticalAlignment.Center, Foreground = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 250, 248, 255)) } };
                profileHeader.Children.Add(avatar);
                var identityText = new StackPanel { VerticalAlignment = VerticalAlignment.Center, Spacing = 4 };
                identityText.Children.Add(new TextBlock { Text = name ?? "Guest", MaxWidth = 220, TextWrapping = TextWrapping.Wrap,
                    FontSize = 20, FontWeight = Microsoft.UI.Text.FontWeights.SemiBold });
                identityText.Children.Add(new TextBlock { Text = name is null ? "Public catalog access" :
                    (NativeDeployment.Current.IsStable ? "SysOne account" : "Staging account"), Opacity = .75 });
                profileHeader.Children.Add(identityText);
                panelText.Children.Add(profileHeader);
                panelText.Children.Add(new Border { Height = 1, Background = new SolidColorBrush(Windows.UI.Color.FromArgb(75, 180, 160, 243)) });
                panelText.Children.Add(new TextBlock { Text = name is null ? "Sign in to access your library, purchases and account settings." :
                    "Manage your library, account and product access.", TextWrapping = TextWrapping.Wrap });
                var dialog = new ContentDialog
                {
                    XamlRoot = View.XamlRoot,
                    Title = "Your profile",
                    Content = panelText,
                    PrimaryButtonText = name is null ? "Sign in" : "Manage account",
                    CloseButtonText = name is null ? "Continue as guest" : "Back"
                };
                if (await dialog.ShowAsync() == ContentDialogResult.Primary && !lifetime.IsCancellationRequested)
                    await OpenLibrary();
            }
            catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException)
            {
                if (!lifetime.IsCancellationRequested) { SetSpacesIdentity(null); status.Text = "Profile unavailable. Public catalog remains available."; }
            }
            finally { if (!lifetime.IsCancellationRequested) profile.IsEnabled = true; }
        }
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(settings, "Settings");
        ToolTipService.SetToolTip(settings, "Settings");
        var center = new Button { Content = new SymbolIcon(Symbol.More), Width = 36, Height = 36, Padding = new Thickness(0),
            VerticalAlignment = VerticalAlignment.Center };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(center, "Control Center");
        ToolTipService.SetToolTip(center, "Control Center");
        var power = new Button();
        async Task PowerMenu()
        {
            var confirm = new ContentDialog
            {
                XamlRoot = View.XamlRoot, Title = "Exit SysOne?",
                Content = new TextBlock { Text = "The application will close. Windows will continue running.", TextWrapping = TextWrapping.Wrap },
                PrimaryButtonText = "Exit application", SecondaryButtonText = "Minimize", CloseButtonText = "Cancel"
            };
            var choice = await confirm.ShowAsync();
            if (lifetime.IsCancellationRequested) return;
            if (choice == ContentDialogResult.Primary && (!HasRunningProduct || await ConfirmProductExit())) exit();
            if (choice == ContentDialogResult.Secondary) minimizeWindow();
        }
        power.Click += async (_, _) => await PowerMenu();
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(search, "Search this section");
        search.TextChanged += (_, _) => ShowSection();
        var detailNavigation = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 12 };
        detailNavigation.Children.Add(back);
        detailNavigation.Children.Add(homeButton);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(homeButton, "Home");
        hub.Children.Add(detailNavigation);
        hub.Children.Add(title);
        hub.Children.Add(description);
        hub.Children.Add(action);
        var productMedia = new ProductMediaPanel();
        hub.Children.Add(productMedia);
        var page = new ScrollViewer { Content = hub, Visibility = Visibility.Collapsed,
            Background = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 13, 21, 40)) };
        detailPage = page;
        // Route surfaces share a persistent desktop navigation column.
        sidebarColumn = new ColumnDefinition { Width = new GridLength(0) };
        View.ColumnDefinitions.Add(sidebarColumn);
        View.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        Grid.SetColumnSpan(routeWallpaper, 2);
        Grid.SetColumnSpan(routeMark, 2);
        routeMark.HorizontalAlignment = HorizontalAlignment.Right;
        routeMark.Margin = new Thickness(0, 0, 48, 0);
        routeMark.Loaded += (_, _) => SetBackdropNear(backdropNear);
        View.Children.Add(routeMark);
        View.Children.Add(routeWallpaper);
        home.RegisterPropertyChangedCallback(UIElement.VisibilityProperty, (_, _) =>
        {
            RefreshTaskCapsule();
            ApplyHeroMark((products.SelectedItem as HomeRailTile)?.Product);
        });
        controlOverlay.RegisterPropertyChangedCallback(UIElement.VisibilityProperty, (_, _) => RefreshTaskCapsule());
        foreach (var surface in new FrameworkElement[] { home, storeSurface, settingsSurface, librarySurface, page, helpSurface })
        {
            Grid.SetColumn(surface, 1);
            surface.Margin = new Thickness(0, 64, 0, 46);
            View.Children.Add(surface);
        }
        Grid.SetColumnSpan(controlOverlay, 2);
        View.Children.Add(controlOverlay);
        FrameworkElement detailBackground = home;
        ListView detailList = products;
        FrameworkElement? detailSource = null;
        bool storeClosing = false;
        FrameworkElement? storeSource = null;
        Windows.Foundation.Rect? storeOrigin = null;
        FrameworkElement? librarySource = null;
        FrameworkElement? helpSource = null;
        Windows.Foundation.Rect? helpOrigin = null;
        bool helpClosing = false;
        string informationKey = "system:help";
        Action hubLibrary = () => { };
        Action hubSettings = () => { };
        FrameworkElement? RailSource(string key) =>
            (products.ItemsSource as HomeRailTile[])?.FirstOrDefault(t => t.Key == key) is { } tile
                ? products.ContainerFromItem(tile) as FrameworkElement : null;
        void FocusTile(string key)
        {
            if ((products.ItemsSource as HomeRailTile[])?.FirstOrDefault(t => t.Key == key) is not { } tile) return;
            products.SelectedItem = tile;
            products.ScrollIntoView(tile);
            products.DispatcherQueue.TryEnqueue(() =>
            {
                if (lifetime.IsCancellationRequested || home.Visibility != Visibility.Visible) return;
                if (products.ContainerFromItem(tile) is ListViewItem container) container.Focus(FocusState.Keyboard);
                else products.Focus(FocusState.Keyboard);
            });
        }
        bool libraryClosing = false;
        Windows.Foundation.Rect? libraryOrigin = null;
        Windows.Foundation.Rect? Bounds(FrameworkElement? source) => source != null && source.ActualWidth > 0 && source.ActualHeight > 0
            ? source.TransformToVisual(View).TransformBounds(new Windows.Foundation.Rect(0, 0, source.ActualWidth, source.ActualHeight))
            : null;
        void OpenStore()
        {
            if (page.Visibility == Visibility.Visible || settingsSurface.Visibility == Visibility.Visible ||
                librarySurface.Visibility == Visibility.Visible || helpSurface.Visibility == Visibility.Visible ||
                (storeSurface.Visibility == Visibility.Visible && !storeClosing)) return;
            storeClosing = false;
            sound.Play(Cue.Confirm);
            if (storeSurface.Visibility != Visibility.Visible)
            {
                storeSource = RailSource("system:store");
                storeOrigin = Bounds(storeSource);
                storeSurface.Show(items, unavailable, cachedAt != null);
            }
            storeSurface.Visibility = Visibility.Visible;
            sound.SetSection(2);
            transition.Page(storeSurface, storeSurface.Body, home, View, storeOrigin, true, preferences.Motion,
                () => home.Visibility = Visibility.Collapsed, storeSource);
            storeSurface.BackButton.Focus(FocusState.Keyboard);
        }
        void CloseStore(Action? after = null)
        {
            if (storeSurface.Visibility != Visibility.Visible) { after?.Invoke(); return; }
            if (storeClosing) return;
            storeClosing = true;
            sound.Play(Cue.Back);
            home.Visibility = Visibility.Visible;
            var validSource = storeOrigin != null && ReferenceEquals(storeSource, RailSource("system:store"));
            transition.Page(storeSurface, storeSurface.Body, home, View, validSource ? Bounds(storeSource) : null, false, preferences.Motion, () =>
            {
                storeClosing = false;
                storeSurface.Visibility = Visibility.Collapsed;
                storeOrigin = null;
                if (after == null) FocusTile("system:store");
                after?.Invoke();
                sound.SetSection(sectionIndex);
            }, validSource ? storeSource : null);
        }
        storeSurface.BackButton.Click += (_, _) => CloseStore();
        void OpenHelp() => OpenInformation("system:help");
        void OpenSmartHub() => OpenInformation("system:hub");
        void OpenInformation(string key)
        {
            if (page.Visibility == Visibility.Visible || settingsSurface.Visibility == Visibility.Visible ||
                storeSurface.Visibility == Visibility.Visible || librarySurface.Visibility == Visibility.Visible ||
                (helpSurface.Visibility == Visibility.Visible && !helpClosing)) return;
            helpClosing = false;
            informationKey = key;
            helpSource = RailSource(key);
            if (key == "system:hub")
            {
                var catalogText = unavailable ? "Offline or unavailable" : cachedAt is DateTimeOffset saved
                    ? $"Saved catalog · {saved.LocalDateTime:g}" : items == null ? "Loading" : $"{items.Length} published products";
                helpSurface.ShowHub(catalogText, HasRunningProduct, nativePackages.TrustAvailable, preferences.Motion.ToString(), hubLibrary, hubSettings);
            }
            else helpSurface.ShowGuides();
            helpOrigin = Bounds(helpSource);
            sound.Play(Cue.Confirm);
            helpSurface.Visibility = Visibility.Visible;
            transition.Page(helpSurface, helpSurface.Body, home, View, helpOrigin, true, preferences.Motion,
                () => home.Visibility = Visibility.Collapsed, helpSource);
            helpSurface.BackButton.Focus(FocusState.Keyboard);
        }
        void CloseHelp(Action? after = null)
        {
            if (helpSurface.Visibility != Visibility.Visible) { after?.Invoke(); return; }
            if (helpClosing) return;
            helpClosing = true;
            sound.Play(Cue.Back);
            home.Visibility = Visibility.Visible;
            var valid = helpOrigin != null && ReferenceEquals(helpSource, RailSource(informationKey));
            transition.Page(helpSurface, helpSurface.Body, home, View, valid ? Bounds(helpSource) : null, false, preferences.Motion, () =>
            {
                helpClosing = false;
                helpSurface.Visibility = Visibility.Collapsed;
                helpSurface.ClearHub();
                if (after == null) FocusTile(informationKey);
                after?.Invoke();
            }, valid ? helpSource : null);
        }
        helpSurface.BackButton.Click += (_, _) => CloseHelp();
        async System.Threading.Tasks.Task RefreshLibrarySurface()
        {
            if (libraryOpen) return;
            libraryLoad?.Cancel();
            libraryLoad?.Dispose();
            libraryLoad = CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
            var token = libraryLoad.Token;
            librarySurface.Loading();
            try
            {
                var identity = await account.Me(token);
                if (token.IsCancellationRequested || librarySurface.Visibility != Visibility.Visible) return;
                SetSpacesIdentity(identity.Profile?.Id);
                if (identity.Profile is null)
                {
                    pendingDetailInstall = null;
                    pendingDetailAccountId = null;
                    RetireDownloadQueue();
                    seenCompleted.Clear();
                    librarySurface.Guest();
                    return;
                }
                if (downloadQueue?.AccountId != identity.Profile.Id)
                {
                    await downloadQueueOpening.WaitAsync(token);
                    NativeDownloadQueue next;
                    try
                    {
                        token.ThrowIfCancellationRequested();
                        RetireDownloadQueue();
                        await downloadQueueDrain.WaitAsync(token);
                        next = await Task.Run(() =>
                            new NativeDownloadQueue(account, nativePackages, identity.Profile.Id), token);
                        if (token.IsCancellationRequested)
                        {
                            await next.Stop();
                            return;
                        }
                        downloadQueue = next;
                    }
                    finally { downloadQueueOpening.Release(); }
                    seenCompleted.Clear();
                    foreach (var job in next.Snapshot().Where(j => j.state == "completed")) seenCompleted.Add(job.product);
                    if (!nativeRuntime.Running && runtimeStartTask == null)
                        await next.ResumePolicyPaused();
                    next.Changed += () => View.DispatcherQueue.TryEnqueue(() =>
                    {
                        if (lifetime.IsCancellationRequested || !ReferenceEquals(downloadQueue, next)) return;
                        var snapshot = next.Snapshot();
                        if (!taskCapsuleTimer.IsEnabled) RefreshTaskCapsule();
                        if (librarySurface.Visibility == Visibility.Visible) librarySurface.ApplyQueue(snapshot);
                        foreach (var job in snapshot.Where(j => j.state != "completed")) seenCompleted.Remove(job.product);
                        var completed = false;
                        foreach (var job in snapshot.Where(j => j.state == "completed"))
                            completed |= seenCompleted.Add(job.product);
                        if (completed)
                        {
                            sound.Play(Cue.Notification);
                            if (librarySurface.Visibility == Visibility.Visible) _ = RefreshLibrarySurface();
                        }
                    });
                }
                var ownedTask = account.Library(token);
                var installedTask = nativePackages.Installed(identity.Profile.Id, token);
                var storageTask = nativePackages.Storage(identity.Profile.Id, token);
                string[] installed = Array.Empty<string>();
                LibraryStorage? storage = null;
                try { await System.Threading.Tasks.Task.WhenAll(installedTask, storageTask); }
                catch (Exception error) when (error is System.IO.IOException or System.IO.InvalidDataException or UnauthorizedAccessException)
                {
                    // Keep ownership visible while the selected disk is disconnected.
                }
                if (installedTask.IsCompletedSuccessfully) installed = installedTask.Result;
                if (storageTask.IsCompletedSuccessfully) storage = storageTask.Result;
                var owned = await ownedTask;
                if (token.IsCancellationRequested || librarySurface.Visibility != Visibility.Visible) return;
                taskCapsuleAccount = identity.Profile.Id;
                taskCapsuleOwned = owned;
                _ = RefreshHomeEligibility();
                RefreshTaskCapsule();
                librarySurface.Show(identity.Profile.Id, identity.Profile.Name, owned,
                    installed, nativePackages.TrustAvailable, storage, preferences);
                if (downloadQueue != null) librarySurface.ApplyQueue(downloadQueue.Snapshot());
                if (nativeRuntime.Running) librarySurface.SetRuntime(true, nativeRuntime.Product);
                var requested = pendingDetailInstall;
                var expectedAccount = pendingDetailAccountId;
                pendingDetailInstall = pendingDetailAccountId = null;
                if (storage != null && !libraryMutationActive && requested != null && expectedAccount == identity.Profile.Id &&
                    downloadQueue is { } queue &&
                    owned.FirstOrDefault(item => item.Product == requested) is { } pending)
                {
                    try { await queue.Enqueue(pending); }
                    catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or InvalidOperationException)
                    { librarySurface.InstallFailed(); }
                }
                await StartScheduledUpdates();
            }
            catch (OperationCanceledException) when (token.IsCancellationRequested) { }
            catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException or
                System.IO.IOException or System.IO.InvalidDataException or UnauthorizedAccessException or System.Runtime.Serialization.SerializationException)
            {
                if (!token.IsCancellationRequested && librarySurface.Visibility == Visibility.Visible)
                {
                    ClearTaskCapsule();
                    librarySurface.Failure();
                }
            }
        }
        void RetireDownloadQueue()
        {
            ClearTaskCapsule();
            if (downloadQueue is not { } previous) return;
            downloadQueue = null;
            downloadQueueDrain = previous.Stop();
        }
        async Task StartScheduledUpdates()
        {
            var now = DateTimeOffset.UtcNow;
            if (lifetime.IsCancellationRequested || libraryMutationActive || HasRunningProduct ||
                downloadQueue is not { } queue || !queue.HasDueUpdates(now)) return;
            libraryMutationActive = true;
            try { await queue.StartDueUpdates(now); }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException)
            {
                if (librarySurface.Visibility == Visibility.Visible)
                    librarySurface.CleanupStatus("The scheduled update could not be queued. Check library storage permissions.");
            }
            finally { libraryMutationActive = false; }
        }
        void OpenLibrarySurface()
        {
            if (page.Visibility == Visibility.Visible || storeSurface.Visibility == Visibility.Visible ||
                settingsSurface.Visibility == Visibility.Visible || helpSurface.Visibility == Visibility.Visible ||
                (librarySurface.Visibility == Visibility.Visible && !libraryClosing)) return;
            var reversing = libraryClosing;
            libraryClosing = false;
            sound.Play(Cue.Confirm);
            if (librarySurface.Visibility != Visibility.Visible)
            {
                librarySource = RailSource("system:library");
                libraryOrigin = Bounds(librarySource);
            }
            if (librarySurface.Visibility != Visibility.Visible || reversing) _ = RefreshLibrarySurface();
            librarySurface.Visibility = Visibility.Visible;
            transition.Page(librarySurface, librarySurface.Body, home, View, libraryOrigin, true, preferences.Motion,
                () => home.Visibility = Visibility.Collapsed, librarySource);
            librarySurface.BackButton.Focus(FocusState.Keyboard);
        }
        void CloseLibrarySurface(Action? after = null)
        {
            if (librarySurface.Visibility != Visibility.Visible) { after?.Invoke(); return; }
            if (libraryClosing || libraryMutationActive) return;
            libraryClosing = true;
            libraryLoad?.Cancel();
            sound.Play(Cue.Back);
            home.Visibility = Visibility.Visible;
            var validSource = libraryOrigin != null && ReferenceEquals(librarySource, RailSource("system:library"));
            transition.Page(librarySurface, librarySurface.Body, home, View, validSource ? Bounds(librarySource) : null, false, preferences.Motion, () =>
            {
                libraryClosing = false;
                librarySurface.Visibility = Visibility.Collapsed;
                libraryOrigin = null;
                if (after == null) FocusTile("system:library");
                after?.Invoke();
            }, validSource ? librarySource : null);
        }
        librarySurface.BackButton.Click += (_, _) => CloseLibrarySurface();
        librarySurface.ActionButton.Click += async (_, _) =>
        {
            librarySurface.ActionButton.IsEnabled = false;
            try { await OpenLibrary(); }
            finally { if (!lifetime.IsCancellationRequested && librarySurface.Visibility == Visibility.Visible)
                    await RefreshLibrarySurface(); }
        };
        librarySurface.InstallRequested += async product =>
        {
            var queue = downloadQueue;
            if (lifetime.IsCancellationRequested || queue == null || libraryMutationActive || HasRunningProduct) return;
            try
            {
                await queue.Enqueue(product);
                if (ReferenceEquals(downloadQueue, queue) && librarySurface.Visibility == Visibility.Visible)
                    librarySurface.ApplyQueue(queue.Snapshot());
            }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or
                InvalidOperationException or ArgumentException)
            {
                sound.Play(Cue.Error);
                if (librarySurface.Visibility == Visibility.Visible) librarySurface.InstallFailed();
            }
        };
        librarySurface.VersionsRequested += async product =>
        {
            var queue = downloadQueue;
            if (queue == null || libraryMutationActive || HasRunningProduct || lifetime.IsCancellationRequested) return;
            bool Pending() => queue.Snapshot().Any(j => j.state is "running" or "queued" ||
                (j.product == product.Product && j.state is ("paused" or "failed" or "scheduled")));
            if (Pending()) { librarySurface.CleanupStatus("Finish or cancel pending downloads before reviewing versions."); return; }
            libraryMutationActive = true;
            try
            {
                var token = lifetime.Token;
                var vault = await nativePackages.Versions(product.Product, queue.AccountId, token);
                if (token.IsCancellationRequested || !ReferenceEquals(queue, downloadQueue)) return;
                var previous = vault.Previous;
                var content = new StackPanel { Spacing = 12 };
                content.Children.Add(new TextBlock { Text = "Active · " + vault.Active.version, FontSize = 20, TextWrapping = TextWrapping.Wrap });
                content.Children.Add(new TextBlock { Text = previous == null ? "No distinct previous version retained." :
                    "Retained previous · " + previous.version, TextWrapping = TextWrapping.Wrap });
                content.Children.Add(new TextBlock { Text = vault.CanRollback ?
                    "The server authorizes the retained version. Restoring verifies its files before activation. Your saves are kept but may not be compatible." :
                    "Rollback unavailable: the server does not currently authorize a distinct retained previous version. Signed metadata was checked, not all payload files.",
                    TextWrapping = TextWrapping.Wrap });
                var dialog = new ContentDialog { XamlRoot = View.XamlRoot, Title = "Version Vault · " + product.Name,
                    Content = content, PrimaryButtonText = "Restore previous", IsPrimaryButtonEnabled = vault.CanRollback,
                    CloseButtonText = "Keep current" };
                if (await dialog.ShowAsync() != ContentDialogResult.Primary || !vault.CanRollback ||
                    token.IsCancellationRequested || !ReferenceEquals(queue, downloadQueue) || HasRunningProduct || Pending()) return;
                await nativePackages.RestoreVersion(product.Product, queue.AccountId, vault, token);
                await queue.ForgetCompleted(product.Product);
                seenCompleted.Remove(product.Product);
                if (!token.IsCancellationRequested)
                {
                    await RefreshLibrarySurface();
                    librarySurface.CleanupStatus("Previous authorized version restored. Saves were kept.");
                }
            }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or
                InvalidOperationException or HttpRequestException or JsonException or OperationCanceledException or
                System.Security.Cryptography.CryptographicException or FormatException)
            {
                if (!lifetime.IsCancellationRequested)
                    librarySurface.CleanupStatus("Version review or restore failed. Reopen Library and verify package trust.");
            }
            finally { libraryMutationActive = false; }
        };
        librarySurface.ScheduleRequested += async product =>
        {
            var queue = downloadQueue;
            if (queue == null || libraryMutationActive || HasRunningProduct || lifetime.IsCancellationRequested) return;
            var time = new TimePicker { Header = "Start after this local time", Time = DateTime.Now.AddHours(1).TimeOfDay };
            var content = new StackPanel { Spacing = 12 };
            content.Children.Add(time);
            content.Children.Add(new TextBlock
            {
                Text = "The update will start after the next occurrence while your signed-in Library is loaded and no product is open.",
                TextWrapping = TextWrapping.Wrap
            });
            var dialog = new ContentDialog
            {
                XamlRoot = View.XamlRoot,
                Title = "Schedule update for " + product.Name,
                Content = content,
                PrimaryButtonText = "Schedule",
                CloseButtonText = "Cancel"
            };
            try
            {
                if (await dialog.ShowAsync() != ContentDialogResult.Primary ||
                    lifetime.IsCancellationRequested || !ReferenceEquals(queue, downloadQueue) ||
                    libraryMutationActive || HasRunningProduct) return;
                var now = DateTime.Now;
                var scheduled = now.Date.Add(time.Time);
                if (scheduled <= now) scheduled = scheduled.AddDays(1);
                if (TimeZoneInfo.Local.IsInvalidTime(scheduled))
                {
                    librarySurface.CleanupStatus("Choose a time outside the daylight saving change.");
                    return;
                }
                await queue.Enqueue(product, new DateTimeOffset(scheduled));
            }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or
                InvalidOperationException or System.Runtime.InteropServices.COMException)
            {
                librarySurface.CleanupStatus("The update schedule could not be saved.");
            }
        };
        librarySurface.UninstallRequested += async product =>
        {
            var queue = downloadQueue;
            if (queue == null || libraryMutationActive || HasRunningProduct) return;
            bool HasPendingWork() => queue.Snapshot().Any(j => j.state is "running" or "queued" ||
                (j.product == product.Product && j.state is ("paused" or "failed" or "scheduled")));
            if (HasPendingWork()) { librarySurface.UninstallBusy(); return; }
            var confirm = new ContentDialog
            {
                XamlRoot = View.XamlRoot,
                Title = "Uninstall " + product.Name + "?",
                Content = "Installed package files will be removed. Local saves will be kept.",
                PrimaryButtonText = "Uninstall",
                CloseButtonText = "Cancel"
            };
            if (await confirm.ShowAsync() != ContentDialogResult.Primary || lifetime.IsCancellationRequested ||
                libraryMutationActive || HasRunningProduct || !ReferenceEquals(downloadQueue, queue)) return;
            if (HasPendingWork()) { librarySurface.UninstallBusy(); return; }
            libraryMutationActive = true;
            librarySurface.SetRemoving(true, product.Name);
            try
            {
                var identity = await account.Me(lifetime.Token);
                if (identity.Profile?.Id != queue.AccountId || !ReferenceEquals(downloadQueue, queue))
                    throw new InvalidOperationException("Account changed. Reopen Library.");
                await nativePackages.Uninstall(product.Product, queue.AccountId, lifetime.Token);
                await queue.ForgetCompleted(product.Product);
                seenCompleted.Remove(product.Product);
                if (!lifetime.IsCancellationRequested)
                {
                    await RefreshLibrarySurface();
                    if (!lifetime.IsCancellationRequested) librarySurface.SetRemoving(false, product.Name);
                }
            }
            catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or
                InvalidOperationException or HttpRequestException or JsonException or OperationCanceledException or
                System.IO.InvalidDataException or System.Runtime.Serialization.SerializationException)
            {
                sound.Play(Cue.Error);
                if (!lifetime.IsCancellationRequested)
                {
                    await RefreshLibrarySurface();
                    if (!lifetime.IsCancellationRequested) librarySurface.RemoveFailed();
                }
            }
            finally
            {
                libraryMutationActive = false;
                if (!lifetime.IsCancellationRequested) librarySurface.ApplyQueue(queue.Snapshot());
            }
        };
        librarySurface.DownloadActionRequested += async (product, command) =>
        {
            var queue = downloadQueue;
            if (queue == null || lifetime.IsCancellationRequested || libraryMutationActive || HasRunningProduct) return;
            try { await queue.SetState(product, command); }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or InvalidOperationException)
            {
                sound.Play(Cue.Error);
                if (librarySurface.Visibility == Visibility.Visible) librarySurface.InstallFailed();
            }
        };
        librarySurface.ProfileRequested += async (accountId, productId, selected) =>
        {
            if (!SireProfile.Valid(selected) || lifetime.IsCancellationRequested || !preferencesLoaded) return;
            try
            {
                await preferencesWrite.WaitAsync(lifetime.Token);
                try
                {
                    var identity = await account.Me(lifetime.Token);
                    if (identity.Profile?.Id != accountId || downloadQueue?.AccountId != accountId ||
                        nativeRuntime.Running || runtimeStartTask != null)
                        throw new InvalidOperationException("Account or session changed.");
                    var profiles = preferences.ProductProfiles == null
                        ? new Dictionary<string, string>(StringComparer.Ordinal)
                        : new Dictionary<string, string>(preferences.ProductProfiles, StringComparer.Ordinal);
                    profiles[accountId + "/" + productId] = selected;
                    if (profiles.Count > 256) throw new InvalidOperationException("Too many saved product profiles.");
                    var next = preferences with { ProductProfiles = profiles };
                    await next.SaveAsync(lifetime.Token);
                    preferences = next;
                }
                finally { preferencesWrite.Release(); }
            }
            catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
            catch (Exception error) when (error is HttpRequestException or JsonException or
                System.IO.IOException or UnauthorizedAccessException or InvalidOperationException)
            {
                sound.Play(Cue.Error);
                if (librarySurface.Visibility == Visibility.Visible) await RefreshLibrarySurface();
            }
        };
        CancellationTokenSource? moveCancel = null;
        librarySurface.CancelMoveButton.Click += (_, _) =>
        {
            librarySurface.CancelMoveButton.IsEnabled = false;
            moveCancel?.Cancel();
        };
        librarySurface.CleanupButton.Click += async (_, _) =>
        {
            var queue = downloadQueue;
            if (queue == null || libraryMutationActive || HasRunningProduct) return;
            if (queue.Snapshot().Any(job => job.state is "queued" or "running"))
            {
                librarySurface.CleanupStatus("Pause or finish active downloads before reviewing unused files.");
                return;
            }
            libraryMutationActive = true;
            librarySurface.SetStorageMoving(true);
            librarySurface.CleanupStatus("Checking for unused package files…");
            var message = "Unused package files were kept.";
            try
            {
                var token = lifetime.Token;
                var preview = await nativePackages.PreviewCleanup(queue.AccountId, token);
                if (preview.Items.Length == 0)
                {
                    message = "No unused package folders found.";
                    return;
                }
                if (!ReferenceEquals(queue, downloadQueue) || token.IsCancellationRequested) return;
                var rows = preview.Items.Select(item =>
                    $"{item.Product} / {item.Name} · {item.Bytes / 1048576.0:F1} MiB");
                var confirm = new ContentDialog
                {
                    XamlRoot = View.XamlRoot,
                    Title = $"Remove {preview.Items.Length} unused package folders?",
                    Content = new ScrollViewer
                    {
                        MaxHeight = 280,
                        Content = new TextBlock { Text = string.Join("\n", rows), TextWrapping = TextWrapping.Wrap }
                    },
                    PrimaryButtonText = "Remove listed folders",
                    CloseButtonText = "Keep files"
                };
                if (await confirm.ShowAsync() != ContentDialogResult.Primary ||
                    token.IsCancellationRequested || !ReferenceEquals(queue, downloadQueue)) return;
                await nativePackages.CleanOrphans(queue.AccountId, preview, token);
                message = "Removed the listed unused package folders.";
                librarySurface.ShowStorage(await nativePackages.Storage(queue.AccountId, token));
            }
            catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
            catch (Exception error) when (error is System.IO.IOException or System.IO.InvalidDataException or
                UnauthorizedAccessException or InvalidOperationException or HttpRequestException or JsonException or
                OperationCanceledException or System.Runtime.InteropServices.COMException)
            {
                message = "Cleanup stopped. Reopen Library to review the remaining folders.";
            }
            finally
            {
                libraryMutationActive = false;
                if (!lifetime.IsCancellationRequested)
                {
                    librarySurface.SetStorageMoving(false);
                    librarySurface.CleanupStatus(message);
                    librarySurface.ApplyQueue(downloadQueue?.Snapshot() ?? Array.Empty<NativeDownloadJob>());
                }
            }
        };
        librarySurface.MoveStorageRequested += async () =>
        {
            if (libraryMutationActive || nativeRuntime.Running || runtimeStartTask != null || lifetime.IsCancellationRequested)
                return;
            var owner = windowProvider();
            if (owner == null) return;
            libraryMutationActive = true;
            moveCancel = CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
            var moveToken = moveCancel.Token;
            librarySurface.CancelMoveButton.IsEnabled = true;
            librarySurface.SetStorageMoving(true, allowCancel: true);
            NativeDownloadQueue? pausedQueue = null;
            try
            {
                var picker = new Windows.Storage.Pickers.FolderPicker();
                picker.FileTypeFilter.Add("*");
                WinRT.Interop.InitializeWithWindow.Initialize(picker, WinRT.Interop.WindowNative.GetWindowHandle(owner));
                var selected = await picker.PickSingleFolderAsync();
                moveToken.ThrowIfCancellationRequested();
                if (selected == null) { librarySurface.CancelStorageMove(); return; }
                var identity = await account.Me(moveToken);
                if (identity.Profile is null) throw new InvalidOperationException("Sign in required.");
                if (downloadQueue?.AccountId != identity.Profile.Id)
                    throw new InvalidOperationException("Account changed. Reopen Library.");
                pausedQueue = downloadQueue;
                if (pausedQueue != null) await pausedQueue.PauseAll(moveToken, policy: true);
                if (nativeRuntime.Running || runtimeStartTask != null)
                    throw new InvalidOperationException("Close the product before moving its library.");
                var target = await nativePackages.MoveLibrary(identity.Profile.Id, selected.Path, moveToken);
                if (!lifetime.IsCancellationRequested)
                {
                    librarySurface.SetStorageMoving(false, target);
                    LibraryStorage? storage = null;
                    try { storage = await nativePackages.Storage(identity.Profile.Id, lifetime.Token); }
                    catch (Exception error) when (error is System.IO.IOException or System.IO.InvalidDataException or UnauthorizedAccessException) { }
                    if (!lifetime.IsCancellationRequested) librarySurface.ShowStorage(storage);
                }
            }
            catch (OperationCanceledException) when (moveToken.IsCancellationRequested || lifetime.IsCancellationRequested)
            {
                if (!lifetime.IsCancellationRequested) librarySurface.CancelStorageMove();
            }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or
                InvalidOperationException or System.IO.InvalidDataException or ArgumentException or HttpRequestException or JsonException or OperationCanceledException or
                System.Runtime.Serialization.SerializationException or System.Runtime.InteropServices.COMException)
            {
                sound.Play(Cue.Error);
                if (!lifetime.IsCancellationRequested) librarySurface.SetStorageMoving(false);
            }
            finally
            {
                if (!lifetime.IsCancellationRequested && pausedQueue != null &&
                    ReferenceEquals(downloadQueue, pausedQueue)) await ResumeOwnDownloads();
                moveCancel?.Dispose();
                moveCancel = null;
                libraryMutationActive = false;
                if (!lifetime.IsCancellationRequested && downloadQueue is { } queue)
                    librarySurface.ApplyQueue(queue.Snapshot());
            }
        };
        void BeginNative(OwnedProduct product)
        {
            if (libraryMutationActive) return;
            var profile = preferences.ProfileFor(downloadQueue?.AccountId ?? "", product.Product);
            if (downloadQueue?.Snapshot().Any(j => j.state is "running" or "queued") == true &&
                !SireProfile.PauseDownloads(profile, preferences))
            {
                if (page.Visibility == Visibility.Visible) status.Text = "Pause or finish downloads before opening this product.";
                else librarySurface.DownloadsBusy();
                return;
            }
            if (runtimeStartTask != null || nativeRuntime.HasSession || runtimeExitPending || lifetime.IsCancellationRequested) return;
            runtimeStartCancel = CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
            runtimeStartTask = LaunchNative(product, runtimeStartCancel.Token);
        }
        beginNative = BeginNative;
        librarySurface.OpenRequested += BeginNative;
        async System.Threading.Tasks.Task LaunchNative(OwnedProduct product, CancellationToken token)
        {
            await Task.Yield();
            librarySurface.SetRuntime(true, product.Name, starting: true);
            try
            {
                var profile = preferences.ProfileFor(downloadQueue?.AccountId ?? "", product.Product);
                if (SireProfile.PauseDownloads(profile, preferences) && downloadQueue is { } queue)
                {
                    await queue.PauseAll(token, policy: true);
                    if (queue.Snapshot().Any(j => j.state is "running" or "queued"))
                        throw new InvalidOperationException("Downloads are still active.");
                }
                var identity = await account.Me(token);
                if (identity.Profile is null) throw new InvalidOperationException("Sign in required.");
                var owned = await account.Library(token);
                var current = owned.FirstOrDefault(item => item.Product == product.Product)
                    ?? throw new InvalidOperationException("Product is no longer in this library.");
                await nativeRuntime.Start(current, identity.Profile.Id, token, async checkpoint =>
                {
                    var choice = new ContentDialog
                    {
                        XamlRoot = View.XamlRoot,
                        Title = "Open " + current.Name,
                        Content = "Acknowledged checkpoint · installed version " + checkpoint.Version +
                            (checkpoint.SavedAt is DateTimeOffset saved ? "\nSaved " + saved.ToLocalTime().ToString("g") : "\nSave time unavailable (older checkpoint)") +
                            "\nQuick Resume asks the product to restore its own saved state.",
                        PrimaryButtonText = "Quick Resume",
                        SecondaryButtonText = "Open normally",
                        CloseButtonText = "Cancel"
                    };
                    using var cancel = token.Register(() => View.DispatcherQueue.TryEnqueue(() => choice.Hide()));
                    token.ThrowIfCancellationRequested();
                    var result = await choice.ShowAsync();
                    if (result == ContentDialogResult.None) runtimeStartCancel?.Cancel();
                    return result == ContentDialogResult.None ? null : result == ContentDialogResult.Primary;
                });
                sound.Play(Cue.Confirm);
                sound.SetForeground(false);
                librarySurface.SetRuntime(true, current.Name);
                librarySurface.ShowSession(nativeRuntime.SessionSummary + (nativeRuntime.Metrics is string metrics ? " · " + metrics : ""), nativeRuntime.CanSwitch);
                runtimeTimer.Start();
                minimizeWindow();
            }
            catch (OperationCanceledException) when (token.IsCancellationRequested)
            {
                librarySurface.SetRuntime(false);
            }
            catch (Exception error) when (error is HttpRequestException or JsonException or
                System.IO.IOException or System.Runtime.Serialization.SerializationException or
                System.Security.Cryptography.CryptographicException or UnauthorizedAccessException or
                InvalidOperationException or ArgumentException or TimeoutException or System.ComponentModel.Win32Exception or
                System.Runtime.InteropServices.COMException or OperationCanceledException)
            {
                sound.Play(Cue.Error);
                librarySurface.SetRuntime(false);
                if (librarySurface.Visibility == Visibility.Visible) librarySurface.LaunchFailed();
                else if (page.Visibility == Visibility.Visible) status.Text = "Product could not start. Check its package and license.";
            }
            finally
            {
                if (!nativeRuntime.Running && !lifetime.IsCancellationRequested) await ResumeOwnDownloads();
                runtimeStartCancel?.Dispose();
                runtimeStartCancel = null;
                runtimeStartTask = null;
            }
        }
        runtimeTimer.Tick += async (_, _) =>
        {
            if (runtimeExitPending) return;
            var product = nativeRuntime.Product;
            if (!nativeRuntime.CheckExited())
            {
                if (librarySurface.Visibility == Visibility.Visible)
                    librarySurface.ShowSession(nativeRuntime.SessionSummary + (nativeRuntime.Metrics is string metrics ? " · " + metrics : ""), nativeRuntime.CanSwitch);
                return;
            }
            runtimeTimer.Stop();
            restoreWindow();
            librarySurface.SetRuntime(false);
            librarySurface.RuntimeExited(nativeRuntime.ExitDiagnostic);
            librarySurface.RestoreProductFocus(product);
            if (page.Visibility == Visibility.Visible && action.Tag is Product selected && selected.ProductId == product)
                action.Focus(FocusState.Programmatic);
            sound.Play(Cue.Notification);
            sound.SetForeground(shellForeground);
            await ResumeOwnDownloads();
        };
        bool switcherOpen = false;
        async Task SwitchProduct()
        {
            if (switcherOpen || lifetime.IsCancellationRequested || libraryOpen || libraryMutationActive || runtimeExitPending) return;
            switcherOpen = true;
            try
            {
                if (nativeRuntime.SessionId is not Guid sessionId || !nativeRuntime.Running)
                {
                    var message = new ContentDialog
                    {
                        XamlRoot = View.XamlRoot, Title = "Switcher",
                        Content = new TextBlock { Text = HasRunningProduct ? "No switchable product window is available." :
                            "No active product session.", TextWrapping = TextWrapping.Wrap },
                        CloseButtonText = "Close switcher"
                    };
                    await message.ShowAsync();
                    return;
                }
                var windows = nativeRuntime.ProductWindows;
                var body = new StackPanel { Spacing = 10 };
                var displayName = items?.FirstOrDefault(p => p.ProductId == nativeRuntime.Product)?.Name ?? "Current product";
                body.Children.Add(new TextBlock { Text = displayName, FontSize = 22, TextWrapping = TextWrapping.Wrap,
                    FontWeight = Microsoft.UI.Text.FontWeights.SemiBold });
                body.Children.Add(new TextBlock { Text = nativeRuntime.SessionSummary, TextWrapping = TextWrapping.Wrap });
                if (nativeRuntime.Metrics is string metrics)
                    body.Children.Add(new TextBlock { Text = metrics, TextWrapping = TextWrapping.Wrap });
                body.Children.Add(new TextBlock { Text = nativeRuntime.CheckpointStatus + (nativeRuntime.CanSaveAndExit ?
                    ". Save and exit is available through Close product." :
                    ". Process suspension is not supported."),
                    TextWrapping = TextWrapping.Wrap });
                var choices = new ListView { MaxHeight = 200, SelectionMode = ListViewSelectionMode.Single };
                for (var i = 0; i < windows.Count; i++)
                    choices.Items.Add(string.IsNullOrWhiteSpace(windows[i].Title) ? $"Product window {i + 1}" : windows[i].Title);
                if (windows.Count > 0)
                {
                    choices.SelectedIndex = 0;
                    Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(choices, "Product windows");
                    body.Children.Add(choices);
                }
                var picker = new ContentDialog
                {
                    XamlRoot = View.XamlRoot, Title = "Active session", Content = body,
                    PrimaryButtonText = "Return to product", IsPrimaryButtonEnabled = nativeRuntime.CanSwitch,
                    SecondaryButtonText = "Close product", CloseButtonText = "Close switcher"
                };
                using var captureCancel = CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
                if (nativeRuntime.IsExe && windows.Count > 0)
                {
                    var capture = new Button { Content = "Save selected window screenshot" };
                    var captureStatus = new TextBlock { TextWrapping = TextWrapping.Wrap,
                        Text = "Captures only the selected product window; minimized or unsupported windows may be unavailable." };
                    body.Children.Add(capture);
                    body.Children.Add(captureStatus);
                    capture.Click += async (_, _) =>
                    {
                        if (!capture.IsEnabled || captureCancel.IsCancellationRequested || runtimeExitPending ||
                            libraryMutationActive || nativeRuntime.SessionId != sessionId ||
                            choices.SelectedIndex < 0 || choices.SelectedIndex >= windows.Count) return;
                        var selectedWindow = windows[choices.SelectedIndex].Handle;
                        capture.IsEnabled = false;
                        choices.IsEnabled = false;
                        picker.IsPrimaryButtonEnabled = false;
                        picker.IsSecondaryButtonEnabled = false;
                        try
                        {
                            captureStatus.Text = "Capturing product window…";
                            var saved = await nativeRuntime.CaptureWindow(sessionId, selectedWindow, captureCancel.Token);
                            if (!captureCancel.IsCancellationRequested)
                                captureStatus.Text = saved ? "Screenshot saved in Gallery." :
                                    "Screenshot unavailable for this window.";
                        }
                        catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or
                            ArgumentException or InvalidOperationException or HttpRequestException or JsonException or
                            System.Runtime.InteropServices.COMException or System.ComponentModel.Win32Exception or OperationCanceledException)
                        {
                            if (!captureCancel.IsCancellationRequested) captureStatus.Text = "Capture unavailable or timed out.";
                        }
                        finally
                        {
                            if (!captureCancel.IsCancellationRequested && nativeRuntime.SessionId == sessionId)
                            {
                                capture.IsEnabled = true;
                                choices.IsEnabled = true;
                                picker.IsPrimaryButtonEnabled = nativeRuntime.CanSwitch;
                                picker.IsSecondaryButtonEnabled = true;
                            }
                        }
                    };
                }
                ContentDialogResult result;
                try { result = await picker.ShowAsync(); }
                finally { captureCancel.Cancel(); }
                if (lifetime.IsCancellationRequested || runtimeExitPending || libraryMutationActive ||
                    nativeRuntime.SessionId != sessionId || !nativeRuntime.Running) return;
                if (result == ContentDialogResult.Secondary)
                {
                    var product = nativeRuntime.Product;
                    if (await ConfirmProductExit())
                    {
                        restoreWindow();
                        librarySurface.RestoreProductFocus(product);
                    }
                    return;
                }
                if (result != ContentDialogResult.Primary) return;
                IntPtr? selected = choices.SelectedIndex >= 0 && choices.SelectedIndex < windows.Count
                    ? windows[choices.SelectedIndex].Handle : null;
                if (!nativeRuntime.SwitchToProduct(selected))
                {
                    librarySurface.ReportSwitchUnavailable();
                    status.Text = "Product window unavailable. Use Alt+Tab or the taskbar.";
                }
            }
            finally { switcherOpen = false; }
        }
        librarySurface.SwitchButton.Click += async (_, _) => await SwitchProduct();
        bool galleryOpen = false;
        bool achievementsOpen = false;
        async Task OpenAchievements()
        {
            if (achievementsOpen || HasRunningProduct || libraryOpen || libraryMutationActive || lifetime.IsCancellationRequested) return;
            achievementsOpen = true;
            librarySurface.AchievementsButton.IsEnabled = false;
            try
            {
                var identity = await account.Me(lifetime.Token);
                if (lifetime.IsCancellationRequested) return;
                if (identity.Profile == null)
                {
                    var guest = new ContentDialog { XamlRoot = View.XamlRoot, Title = "Achievements",
                        Content = "Sign in through Profile or Library to see your achievements.", CloseButtonText = "Close" };
                    await guest.ShowAsync();
                    return;
                }
                await AchievementView.Show(account, View.XamlRoot, lifetime.Token);
            }
            catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException)
            {
                if (!lifetime.IsCancellationRequested) status.Text = "Achievements are unavailable. Try again when online.";
            }
            finally
            {
                achievementsOpen = false;
                librarySurface.AchievementsButton.IsEnabled = !HasRunningProduct;
            }
        }
        librarySurface.AchievementsButton.Click += async (_, _) => await OpenAchievements();
        async Task OpenGallery()
        {
            if (galleryOpen || HasRunningProduct || libraryOpen || libraryMutationActive || lifetime.IsCancellationRequested) return;
            galleryOpen = true;
            var epoch = accountEpoch;
            var token = lifetime.Token;
            try
            {
                string? owner = null;
                CaptureEntry[] entries = Array.Empty<CaptureEntry>();
                string message = "Sign in through Profile to view your local captures.";
                try
                {
                    var identity = await account.Me(token);
                    if (identity.Profile is { } profile)
                    {
                        var owned = await account.Library(token);
                        owner = profile.Id;
                        var folder = CaptureIndex.Root(owner);
                        entries = await Task.Run(() => CaptureIndex.Scan(folder, owned, token), token);
                        message = entries.Length == 0 ? "No saved captures for your verified library." :
                            $"{entries.Length} recent captures (up to 200 shown).";
                    }
                }
                catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException or
                    System.IO.IOException or UnauthorizedAccessException or InvalidOperationException)
                {
                    owner = null;
                    entries = Array.Empty<CaptureEntry>();
                    message = "Gallery unavailable. Verify your account and capture storage.";
                }
                if (token.IsCancellationRequested || epoch != accountEpoch) return;
                async Task<bool> OpenCapture(CaptureEntry entry, CancellationToken actionToken)
                {
                    if (owner == null || epoch != accountEpoch || HasRunningProduct || libraryMutationActive) return false;
                    var identity = await account.Me(actionToken);
                    if (identity.Profile?.Id != owner) return false;
                    var owned = await account.Library(actionToken);
                    var path = await Task.Run(() => CaptureIndex.Resolve(CaptureIndex.Root(owner), entry, owned), actionToken);
                    if (path == null || epoch != accountEpoch || actionToken.IsCancellationRequested || HasRunningProduct) return false;
                    var file = await Windows.Storage.StorageFile.GetFileFromPathAsync(path);
                    if (epoch != accountEpoch || actionToken.IsCancellationRequested || HasRunningProduct) return false;
                    return await Windows.System.Launcher.LaunchFileAsync(file);
                }
                bool CurrentGallery() => owner != null && epoch == accountEpoch && !token.IsCancellationRequested &&
                    !HasRunningProduct && !libraryMutationActive;
                async Task<byte[]?> ReadScreenshot(CaptureEntry entry, CancellationToken actionToken)
                {
                    if (!CurrentGallery()) return null;
                    var identity = await account.Me(actionToken);
                    if (identity.Profile?.Id != owner || !CurrentGallery()) return null;
                    var owned = await account.Library(actionToken);
                    var bytes = await Task.Run(() => CaptureIndex.ReadScreenshot(CaptureIndex.Root(owner!), entry, owned, actionToken), actionToken);
                    return CurrentGallery() && !actionToken.IsCancellationRequested ? bytes : null;
                }
                async Task<byte[]?> ReadVideo(CaptureEntry entry, CancellationToken actionToken)
                {
                    if (!CurrentGallery()) return null;
                    var identity = await account.Me(actionToken);
                    if (identity.Profile?.Id != owner || !CurrentGallery()) return null;
                    var owned = await account.Library(actionToken);
                    var bytes = await Task.Run(() => CaptureIndex.ReadVideo(CaptureIndex.Root(owner!), entry, owned, actionToken), actionToken);
                    return CurrentGallery() && !actionToken.IsCancellationRequested ? bytes : null;
                }
                async Task<bool> ExportCapture(CaptureEntry entry, CancellationToken actionToken)
                {
                    if (!CurrentGallery()) return false;
                    var window = windowProvider();
                    if (window == null) return false;
                    var picker = new Windows.Storage.Pickers.FolderPicker();
                    picker.FileTypeFilter.Add("*");
                    WinRT.Interop.InitializeWithWindow.Initialize(picker, WinRT.Interop.WindowNative.GetWindowHandle(window));
                    var selected = await picker.PickSingleFolderAsync();
                    if (selected == null || !CurrentGallery() || actionToken.IsCancellationRequested) return false;
                    var identity = await account.Me(actionToken);
                    if (identity.Profile?.Id != owner || !CurrentGallery()) return false;
                    var owned = await account.Library(actionToken);
                    if (!CurrentGallery() || actionToken.IsCancellationRequested) return false;
                    var destination = selected.Path;
                    return await Task.Run(() => CaptureIndex.Export(CaptureIndex.Root(owner!), entry, owned, destination, actionToken), actionToken);
                }
                async Task<bool> DeleteCapture(CaptureEntry entry, CancellationToken actionToken)
                {
                    if (!CurrentGallery()) return false;
                    var identity = await account.Me(actionToken);
                    if (identity.Profile?.Id != owner || !CurrentGallery()) return false;
                    var owned = await account.Library(actionToken);
                    if (!CurrentGallery() || actionToken.IsCancellationRequested) return false;
                    return await Task.Run(() => CaptureIndex.Delete(CaptureIndex.Root(owner!), entry, owned, actionToken), actionToken);
                }
                await GalleryDialog.Show(View.XamlRoot, entries, message, OpenCapture, ReadScreenshot, ReadVideo,
                    ExportCapture, DeleteCapture, CurrentGallery, token);
            }
            finally { galleryOpen = false; }
        }
        librarySurface.StopButton.Click += async (_, _) =>
        {
            librarySurface.StopButton.IsEnabled = false;
            try
            {
                var product = nativeRuntime.Product;
                if (await ConfirmProductExit())
                {
                    restoreWindow();
                    librarySurface.RestoreProductFocus(product);
                    if (page.Visibility == Visibility.Visible && action.Tag is Product selected && selected.ProductId == product)
                        action.Focus(FocusState.Programmatic);
                }
            }
            finally { librarySurface.StopButton.IsEnabled = true; }
        };
        void EditSettings()
        {
            if (!preferencesLoaded) { status.Text = "Settings are loading. Try again shortly."; return; }
            if (detailPage?.Visibility == Visibility.Visible || storeSurface.Visibility == Visibility.Visible ||
                librarySurface.Visibility == Visibility.Visible || helpSurface.Visibility == Visibility.Visible ||
                (settingsSurface.Visibility == Visibility.Visible && !settingsClosing)) return;
            settingsClosing = false;
            sound.Play(Cue.Confirm);
            if (settingsSurface.Visibility != Visibility.Visible)
            {
                settingsOrigin = Bounds(settings);
                settingsSurface.Load(preferences);
            }
            settingsSurface.Visibility = Visibility.Visible;
            transition.Page(settingsSurface, settingsSurface.Body, home, View, settingsOrigin, true, preferences.Motion,
                () => home.Visibility = Visibility.Collapsed, settings);
            settingsSurface.BackButton.Focus(FocusState.Keyboard);
        }
        void OpenAudioSettings()
        {
            EditSettings();
            if (settingsSurface.Visibility == Visibility.Visible) settingsSurface.SelectSection(1);
        }
        CancellationTokenSource? updateCheck = null;
        void CloseSettings(Action? after = null)
        {
            if (settingsSurface.Visibility != Visibility.Visible) { after?.Invoke(); return; }
            if (settingsClosing) return;
            settingsClosing = true;
            updateCheck?.Cancel();
            sound.Play(Cue.Back);
            home.Visibility = Visibility.Visible;
            transition.Page(settingsSurface, settingsSurface.Body, home, View, settingsOrigin is null ? null : Bounds(settings), false, preferences.Motion, () =>
            {
                settingsClosing = false;
                settingsSurface.Visibility = Visibility.Collapsed;
                settingsOrigin = null;
                if (after == null) settings.Focus(FocusState.Keyboard);
                after?.Invoke();
            }, settingsOrigin is null ? null : settings);
        }
        settingsSurface.BackButton.Click += (_, _) => CloseSettings();
        settingsSurface.SaveButton.Click += async (_, _) => await SaveSettings();
        settingsSurface.CancelUpdateButton.Click += (_, _) => updateCheck?.Cancel();
        settingsSurface.UpdateButton.Click += async (_, _) =>
        {
            if (updateCheck != null) return;
            if (!NativeUpdate.Available)
            {
                settingsSurface.UpdateStatus.Text = "Signed updates are unavailable in this build.";
                settingsSurface.UpdateButton.IsEnabled = false;
                return;
            }
            using var check = CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
            updateCheck = check;
            settingsSurface.UpdateButton.IsEnabled = false;
            settingsSurface.CancelUpdateButton.Visibility = Visibility.Visible;
            settingsSurface.UpdateStatus.Text = "Checking the stable update channel…";
            try
            {
                var offer = await NativeUpdate.Check(check.Token);
                if (!check.IsCancellationRequested)
                    settingsSurface.UpdateStatus.Text = offer == null ? "No newer signed stable release." :
                        $"Signed stable release {offer.version} is available ({offer.bytes / (1024.0 * 1024):F1} MiB). " +
                        "Installation will be available after release acceptance.";
            }
            catch (OperationCanceledException) when (check.IsCancellationRequested) { }
            catch (Exception error) when (error is HttpRequestException or OperationCanceledException)
            { settingsSurface.UpdateStatus.Text = "The update service is unreachable. Check your connection and try again."; }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or
                System.Security.Cryptography.CryptographicException or FormatException or System.IO.InvalidDataException or
                System.Runtime.Serialization.SerializationException or ArgumentException)
            { settingsSurface.UpdateStatus.Text = "The signed update could not be verified."; }
            finally
            {
                updateCheck = null;
                if (!lifetime.IsCancellationRequested)
                {
                    if (check.IsCancellationRequested) settingsSurface.UpdateStatus.Text = "Update check cancelled.";
                    if (settingsSurface.CancelUpdateButton.FocusState != FocusState.Unfocused && !settingsClosing)
                    {
                        settingsSurface.UpdateButton.IsEnabled = NativeUpdate.Available;
                        settingsSurface.UpdateButton.Focus(FocusState.Keyboard);
                    }
                    settingsSurface.CancelUpdateButton.Visibility = Visibility.Collapsed;
                    settingsSurface.UpdateButton.IsEnabled = NativeUpdate.Available;
                }
            }
        };
        async System.Threading.Tasks.Task SaveSettings()
        {
            if (settingsSurface.Visibility != Visibility.Visible || !settingsSurface.SaveButton.IsEnabled) return;
            var token = lifetime.Token;
            reload.IsEnabled = settings.IsEnabled = settingsSurface.SaveButton.IsEnabled = false;
            try
            {
                await preferencesWrite.WaitAsync(token);
                try
                {
                    var next = settingsSurface.Read(preferences);
                    await System.Threading.Tasks.Task.Run(async () =>
                    {
                        if (!next.RememberCatalog) cache.Clear();
                        await next.SaveAsync(token);
                    }, token);
                    if (token.IsCancellationRequested) return;
                    preferences = next;
                    sound.Apply(next.Sound);
                    UpdateMaterials();
                    ApplyHomeLayout();
                    if (!next.RememberCatalog && cachedAt != null)
                    {
                        cachedAt = null;
                        items = null;
                        ShowSection();
                    }
                    status.Text = "Settings saved.";
                    CloseSettings();
                }
                finally { preferencesWrite.Release(); }
            }
            catch (OperationCanceledException) when (token.IsCancellationRequested) { }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException)
            {
                if (!token.IsCancellationRequested)
                {
                    sound.Play(Cue.Error);
                    settingsSurface.Status.Text = "Settings could not be saved. Check storage permissions.";
                }
            }
            finally
            {
                if (!token.IsCancellationRequested)
                    reload.IsEnabled = settings.IsEnabled = settingsSurface.SaveButton.IsEnabled = true;
            }
        }
        void CloseControl(bool restoreFocus = false)
        {
            if (controlOverlay.Visibility != Visibility.Visible) return;
            controlOverlay.Visibility = Visibility.Collapsed;
            UpdateDockCue();
            if (miniSettings != null) miniSettings.Visibility = Visibility.Collapsed;
            home.IsHitTestVisible = true;
            if (restoreFocus && home.Visibility == Visibility.Visible) dockToggle?.Focus(FocusState.Keyboard);
        }
        void CloseOverlay(Action? after = null)
        {
            CloseControl();
            CloseHelp(() => CloseSettings(() => CloseStore(() => CloseLibrarySurface(after))));
        }
        var commands = new Button { Content = new SymbolIcon(Symbol.Keyboard), Width = 36, Height = 36, Padding = new Thickness(0),
            VerticalAlignment = VerticalAlignment.Center };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(commands, "Commands");
        ToolTipService.SetToolTip(commands, "Ctrl+K");
        bool wasMaximized = false;
        Windows.Graphics.RectInt32? windowedRect = null;
        Action openControl = () => { };
        var commandNames = new[] { "Home", "Store", "Help", "Library", "Smart Hub", "Gallery", "Settings", "Search", "Refresh", "Fullscreen", "Power" };
        bool commandOpen = false;
        async System.Threading.Tasks.Task OpenCommands()
        {
            if (commandOpen || lifetime.IsCancellationRequested) return;
            commandOpen = true;
            var query = new TextBox { PlaceholderText = "Find an action", MaxLength = 80 };
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(query, "Find an action");
            var choices = new ListView { ItemsSource = commandNames, SelectedIndex = 0,
                SelectionMode = ListViewSelectionMode.Single, MaxHeight = 280 };
            query.TextChanged += (_, _) =>
            {
                var matches = commandNames.Where(name => name.Contains(query.Text.Trim(), StringComparison.OrdinalIgnoreCase)).ToArray();
                choices.ItemsSource = matches;
                choices.SelectedIndex = matches.Length > 0 ? 0 : -1;
            };
            var content = new StackPanel { Spacing = 12 };
            content.Children.Add(query);
            content.Children.Add(choices);
            var dialog = new ContentDialog { XamlRoot = View.XamlRoot, Title = "Command Center", Content = content,
                PrimaryButtonText = "Open", CloseButtonText = "Cancel" };
            try
            {
                var result = await dialog.ShowAsync();
                if (result != ContentDialogResult.Primary || lifetime.IsCancellationRequested ||
                    choices.SelectedItem is not string selected) return;
                sound.Play(Cue.Confirm);
                switch (selected)
                {
                    case "Home": NavigateHomeAction(() => products.Focus(FocusState.Keyboard)); break;
                    case "Help": NavigateHomeAction(OpenHelp); break;
                    case "Smart Hub": NavigateHomeAction(OpenSmartHub); break;
                    case "Spaces": NavigateHomeAction(() => _ = EditSpaces()); break;
                    case "Gallery": NavigateHomeAction(() => _ = OpenGallery()); break;
                    case "Store": if (page.Visibility == Visibility.Visible) ReturnHome(() => CloseOverlay(OpenStore));
                        else if (storeSurface.Visibility == Visibility.Visible) OpenStore();
                        else CloseOverlay(OpenStore); break;
                    case "Library": NavigateHomeAction(OpenLibrarySurface); break;
                    case "Settings": NavigateHomeAction(EditSettings); break;
                    case "Search": NavigateHomeAction(openControl); break;
                    case "Refresh": NavigateHomeAction(Refresh); break;
                    case "Fullscreen": ToggleFullscreen(); break;
                    case "Power": await PowerMenu(); break;
                }
            }
            finally { commandOpen = false; }
        }
        void ToggleFullscreen()
        {
            var app = windowProvider()?.AppWindow;
            if (app == null) return;
            if (app.Presenter.Kind == Microsoft.UI.Windowing.AppWindowPresenterKind.FullScreen)
            {
                app.SetPresenter(Microsoft.UI.Windowing.AppWindowPresenterKind.Overlapped);
                if (windowedRect is { } rect) app.MoveAndResize(rect);
                if (wasMaximized && app.Presenter is Microsoft.UI.Windowing.OverlappedPresenter overlapped) overlapped.Maximize();
            }
            else
            {
                wasMaximized = app.Presenter is Microsoft.UI.Windowing.OverlappedPresenter presenter &&
                    presenter.State == Microsoft.UI.Windowing.OverlappedPresenterState.Maximized;
                windowedRect = new Windows.Graphics.RectInt32(app.Position.X, app.Position.Y, app.Size.Width, app.Size.Height);
                app.SetPresenter(Microsoft.UI.Windowing.AppWindowPresenterKind.FullScreen);
            }
        }
        leaveFullscreen = () =>
        {
            if (windowProvider()?.AppWindow.Presenter.Kind == Microsoft.UI.Windowing.AppWindowPresenterKind.FullScreen)
                ToggleFullscreen();
        };
        var fullKey = new KeyboardAccelerator { Key = Windows.System.VirtualKey.F11 };
        fullKey.Invoked += (_, e) => { e.Handled = true; ToggleFullscreen(); };
        View.KeyboardAccelerators.Add(fullKey);
        commands.Click += async (_, _) => await OpenCommands();
        var commandKey = new KeyboardAccelerator { Key = Windows.System.VirtualKey.K,
            Modifiers = Windows.System.VirtualKeyModifiers.Control };
        commandKey.Invoked += async (_, e) => { e.Handled = true; await OpenCommands(); };
        View.KeyboardAccelerators.Add(commandKey);
        foreach (var (key, index) in new[]
        {
            (Windows.System.VirtualKey.Number1, 0),
            (Windows.System.VirtualKey.Number2, 1),
            (Windows.System.VirtualKey.Number3, 2)
        })
        {
            var destination = index;
            var shortcut = new KeyboardAccelerator { Key = key,
                Modifiers = Windows.System.VirtualKeyModifiers.Control };
            shortcut.Invoked += (_, e) =>
            {
                e.Handled = true;
                if (destination == 2)
                {
                    if (page.Visibility == Visibility.Visible) ReturnHome(() => CloseOverlay(OpenStore));
                    else if (storeSurface.Visibility == Visibility.Visible) OpenStore();
                    else CloseOverlay(OpenStore);
                }
                else if (destination == 1) NavigateHomeAction(OpenLibrarySurface);
                else NavigateHomeAction(() => products.Focus(FocusState.Keyboard));
            };
            View.KeyboardAccelerators.Add(shortcut);
        }
        View.SizeChanged += (_, _) =>
        {
            if (transition.IsRunning) transition.Finish();
            detailOrigin = null;
            detailSource = null;
            storeOrigin = null;
            settingsOrigin = null;
            libraryOrigin = null;
            helpOrigin = null;
            ApplyHomeLayout();
        };
        void NavigateHomeAction(Action action)
        {
            if (libraryMutationActive || libraryOpen || lifetime.IsCancellationRequested || !boot.IsFinished) return;
            if (transition.IsRunning) transition.Finish();
            if (page.Visibility == Visibility.Visible) ReturnHome(() => CloseOverlay(action));
            else CloseOverlay(action);
        }
        void ReturnHome(Action? after = null)
        {
            if (page.Visibility != Visibility.Visible) return;
            sound.Play(Cue.Back);
            detailBackground.Visibility = Visibility.Visible;
            var source = action.Tag is Product shown &&
                CurrentDetailProduct(detailList.SelectedItem) is Product selected &&
                selected.ProductId == shown.ProductId && selected.Revision == shown.Revision &&
                ReferenceEquals(detailSource, detailList.ContainerFromItem(detailList.SelectedItem)) &&
                items?.Any(p => p.ProductId == shown.ProductId && p.Revision == shown.Revision) == true
                    ? (detailOrigin is null ? null : Bounds(detailSource)) : null;
            transition.Page(page, hub, detailBackground, View, source, false, preferences.Motion, () =>
            {
                page.Visibility = Visibility.Collapsed;
                productMedia.Clear();
                if (after != null) { after(); return; }
                if (detailList.SelectedItem is object current)
                {
                    detailList.ScrollIntoView(current);
                    detailList.DispatcherQueue.TryEnqueue(() =>
                    {
                        if (detailBackground.Visibility != Visibility.Visible || lifetime.IsCancellationRequested) return;
                        if (detailList.ContainerFromItem(current) is ListViewItem tile) tile.Focus(FocusState.Keyboard);
                        else detailList.Focus(FocusState.Keyboard);
                    });
                }
                else detailList.Focus(FocusState.Keyboard);
            }, source is null ? null : detailSource);
        }
        navigateOwnedInstall = (productId, accountId) => ReturnHome(() =>
        {
            pendingDetailInstall = productId;
            pendingDetailAccountId = accountId;
            CloseOverlay(OpenLibrarySurface);
        });
        back.Click += (_, _) => ReturnHome();
        homeButton.Click += (_, _) =>
        {
            search.Text = "";
            ReturnHome(() => CloseOverlay(() => products.Focus(FocusState.Keyboard)));
        };
        var keyboardBack = new KeyboardAccelerator
        {
            Key = Windows.System.VirtualKey.Left,
            Modifiers = Windows.System.VirtualKeyModifiers.Menu
        };
        keyboardBack.Invoked += (_, e) =>
        {
            if (controlOverlay.Visibility == Visibility.Visible || helpSurface.Visibility == Visibility.Visible ||
                page.Visibility == Visibility.Visible || storeSurface.Visibility == Visibility.Visible ||
                settingsSurface.Visibility == Visibility.Visible || librarySurface.Visibility == Visibility.Visible)
            {
                if (controlOverlay.Visibility == Visibility.Visible) CloseControl(true);
                else if (helpSurface.Visibility == Visibility.Visible) CloseHelp();
                else if (page.Visibility == Visibility.Visible) ReturnHome();
                else if (settingsSurface.Visibility == Visibility.Visible) CloseSettings();
                else if (librarySurface.Visibility == Visibility.Visible) CloseLibrarySurface();
                else CloseStore();
                e.Handled = true;
            }
        };
        View.KeyboardAccelerators.Add(keyboardBack);
        View.KeyDown += (_, e) =>
        {
            if (e.Key == Windows.System.VirtualKey.Back &&
                (preferences.DisableBackspaceNavigation ||
                 FocusManager.GetFocusedElement(View.XamlRoot) is TextBox or PasswordBox or RichEditBox)) return;
            if (e.Handled || !boot.IsFinished || !shellForeground) return;
            if (dockOpen && e.Key == Windows.System.VirtualKey.Escape) { ShowDock(false); dockToggle?.Focus(FocusState.Keyboard); e.Handled = true; return; }
            if (e.Key == Windows.System.VirtualKey.GamepadMenu &&
                home.Visibility == Visibility.Visible && !libraryOpen && !spacesOpen && !commandOpen &&
                !transition.IsRunning && !HasRunningProduct)
            {
                if (controlOverlay.Visibility == Visibility.Visible) CloseControl(true);
                else openControl();
                e.Handled = true;
                return;
            }
            if (e.Key != Windows.System.VirtualKey.Escape && e.Key != Windows.System.VirtualKey.GamepadB &&
                !((controlOverlay.Visibility == Visibility.Visible || helpSurface.Visibility == Visibility.Visible ||
                    page.Visibility == Visibility.Visible || storeSurface.Visibility == Visibility.Visible ||
                    settingsSurface.Visibility == Visibility.Visible || librarySurface.Visibility == Visibility.Visible) &&
                    e.Key == Windows.System.VirtualKey.Back)) return;
            if (controlOverlay.Visibility == Visibility.Visible) CloseControl(true);
            else if (helpSurface.Visibility == Visibility.Visible) CloseHelp();
            else if (page.Visibility == Visibility.Visible) ReturnHome();
            else if (settingsSurface.Visibility == Visibility.Visible) CloseSettings();
            else if (librarySurface.Visibility == Visibility.Visible) CloseLibrarySurface();
            else if (storeSurface.Visibility == Visibility.Visible) CloseStore();
            else if (search.Text.Length > 0) search.Text = "";
            else return;
            e.Handled = true;
        };
        static Product? CurrentDetailProduct(object? item) => item is HomeRailTile tile ? tile.Product : item as Product;
        void OpenProduct(Product current, ListView sourceList, FrameworkElement background)
        {
            if (libraryOpen || page.Visibility == Visibility.Visible) return;
            if (transition.IsRunning) transition.Finish();
            sound.Play(Cue.Confirm);
            var sourceItem = sourceList == products
                ? (object?)((products.ItemsSource as HomeRailTile[])?.FirstOrDefault(t => t.Product?.ProductId == current.ProductId))
                : current;
            if (sourceItem == null) return;
            sourceList.SelectedItem = sourceItem;
            detailBackground = background;
            detailList = sourceList;
            title.Text = current.Name;
            productMedia.Show(current);
            action.Visibility = current.Free.HasValue && current.Revision > 0 && cachedAt == null && !unavailable
                ? Visibility.Visible : Visibility.Collapsed;
            action.Tag = current;
            detailOwned = null;
            detailInstalled = false;
            detailAccountId = null;
            action.Content = current.Free == true ? "Get free" : "Open Library to redeem a code";
            description.Text = current.Compatibility + " · " + current.Access + Environment.NewLine + Environment.NewLine + current.About;
            detailSource = sourceList.ContainerFromItem(sourceItem) as FrameworkElement;
            detailOrigin = detailSource is null ? null : Bounds(detailSource);
            page.Visibility = Visibility.Visible;
            page.ChangeView(null, 0, null, true);
            transition.Page(page, hub, background, View, detailOrigin, true, preferences.Motion,
                () => background.Visibility = Visibility.Collapsed, detailSource);
            back.Focus(FocusState.Keyboard);
            _ = RefreshDetailOwnership(current);
        }
        async System.Threading.Tasks.Task RefreshDetailOwnership(Product current)
        {
            var epoch = accountEpoch;
            try
            {
                var identity = await account.Me(lifetime.Token);
                if (identity.Profile == null) return;
                var owned = (await account.Library(lifetime.Token))
                    .FirstOrDefault(item => item.Product == current.ProductId);
                if (owned == null) return;
                var installed = (await nativePackages.Installed(identity.Profile.Id, lifetime.Token))
                    .Contains(current.ProductId, StringComparer.Ordinal);
                if (lifetime.IsCancellationRequested || epoch != accountEpoch || libraryOpen || page.Visibility != Visibility.Visible ||
                    !ReferenceEquals(action.Tag, current)) return;
                detailOwned = owned;
                detailInstalled = installed;
                detailAccountId = identity.Profile.Id;
                action.Content = installed ? "Open" : "Install";
                action.Visibility = Visibility.Visible;
                action.IsEnabled = true;
            }
            catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException or
                System.IO.IOException or UnauthorizedAccessException or System.Runtime.Serialization.SerializationException)
            { /* Keep the public catalog action; launch still rechecks entitlement. */ }
        }
        void OpenTile(HomeRailTile tile)
        {
            products.SelectedItem = tile;
            switch (tile.Key)
            {
                case "system:store": OpenStore(); break;
                case "system:help": OpenHelp(); break;
                case "system:hub": OpenSmartHub(); break;
                case "system:library": if (!libraryOpen) OpenLibrarySurface(); break;
                default: if (tile.Product is Product product) OpenProduct(product, products, home); break;
            }
        }
        products.IsItemClickEnabled = true;
        products.ItemClick += (_, e) => { if (e.ClickedItem is HomeRailTile tile) OpenTile(tile); };
        storeSurface.ProductOpened += current => OpenProduct(current, storeSurface.Products, storeSurface);
        var homeSearch = new TextBox { PlaceholderText = "Search products", MaxLength = 120,
            MinWidth = 120, MaxWidth = 260, HorizontalAlignment = HorizontalAlignment.Right,
            VerticalAlignment = VerticalAlignment.Center };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(homeSearch, "Search workspace products");
        homeSearch.TextChanged += (_, _) => { if (search.Text != homeSearch.Text) search.Text = homeSearch.Text; };
        search.TextChanged += (_, _) => { if (homeSearch.Text != search.Text) homeSearch.Text = search.Text; };
        var headerContent = new Grid { ColumnSpacing = 12 };
        headerContent.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        headerContent.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        headerContent.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        headerContent.Children.Add(navigation);
        Grid.SetColumn(homeSearch, 1);
        headerContent.Children.Add(homeSearch);
        Grid.SetColumn(controls, 2);
        headerContent.Children.Add(controls);
        var header = new Border { Child = headerContent, Height = 64, Padding = new Thickness(30, 0, 30, 0), VerticalAlignment = VerticalAlignment.Top };
        Grid.SetColumnSpan(header, 2);
        View.Children.Remove(controlOverlay); View.Children.Add(header); View.Children.Add(controlOverlay);
        headerSurface = header;
        var hero = new StackPanel { Spacing = 8, Padding = new Thickness(5, 8, 5, 12),
            VerticalAlignment = VerticalAlignment.Top, HorizontalAlignment = HorizontalAlignment.Stretch };
        hero.Children.Add(heroKicker);
        hero.Children.Add(heroHeading);
        hero.Children.Add(details);
        hero.Children.Add(productDetails);
        productDetails.Click += (_, _) =>
        {
            if (products.SelectedItem is HomeRailTile tile) OpenTile(tile);
        };
        status.FontSize = 12;
        status.Opacity = 0.9;
        var bottom = new StackPanel { Spacing = 8, HorizontalAlignment = HorizontalAlignment.Stretch, VerticalAlignment = VerticalAlignment.Bottom };

        Button IconButton(Button button, string glyph, string name)
        {
            var label = new TextBlock { Text = name, VerticalAlignment = VerticalAlignment.Center,
                FontSize = 13, TextTrimming = TextTrimming.CharacterEllipsis };
            sidebarLabels.Add(label);
            sidebarButtons.Add(button);
            var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 12 };
            row.Children.Add(new TextBlock { Text = glyph, FontFamily = new FontFamily("Segoe MDL2 Assets"),
                FontSize = 16, Width = 20, VerticalAlignment = VerticalAlignment.Center });
            row.Children.Add(label);
            button.Content = row;
            button.Width = double.NaN;
            button.Height = 46;
            button.MinWidth = 0;
            button.Padding = new Thickness(10, 6, 10, 6);
            button.CornerRadius = new CornerRadius(7);
            button.BorderThickness = new Thickness(0);
            button.Background = new SolidColorBrush(Windows.UI.Color.FromArgb(0, 0, 0, 0));
            button.HorizontalAlignment = HorizontalAlignment.Stretch;
            button.HorizontalContentAlignment = HorizontalAlignment.Left;
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(button, name);
            ToolTipService.SetToolTip(button, name);
            return button;
        }
        settings.Click += (_, _) => { if (settingsSurface.Visibility != Visibility.Visible) NavigateHomeAction(EditSettings); };
        library.Click += (_, _) => { if (librarySurface.Visibility != Visibility.Visible) NavigateHomeAction(OpenLibrarySurface); };
        var goHome = IconButton(new Button(), "\uE80F", "Home");
        goHome.Click += (_, _) => NavigateHomeAction(() => products.Focus(FocusState.Keyboard));
        var searchButton = IconButton(new Button(), "\uE721", "Search");
        searchButton.Click += (_, _) => NavigateHomeAction(() => homeSearch.Focus(FocusState.Keyboard));
        var searchKey = new KeyboardAccelerator { Key = Windows.System.VirtualKey.F,
            Modifiers = Windows.System.VirtualKeyModifiers.Control };
        searchKey.Invoked += (_, e) =>
        {
            if (home.Visibility != Visibility.Visible || controlOverlay.Visibility == Visibility.Visible) return;
            e.Handled = true; homeSearch.Focus(FocusState.Keyboard);
        };
        View.KeyboardAccelerators.Add(searchKey);
        var fullscreen = IconButton(new Button(), "\uE740", "Fullscreen (F11)");
        fullscreen.Click += (_, _) => ToggleFullscreen();
        var switcher = IconButton(new Button(), "\uE7C4", "Switcher");
        switcher.Click += async (_, _) => await SwitchProduct();
        var gallery = IconButton(new Button(), "\uEB9F", "Gallery");
        gallery.Click += (_, _) => NavigateHomeAction(() => _ = OpenGallery());
        var achievements = IconButton(new Button(), "\uECA7", "Achievements");
        achievements.Click += async (_, _) => await OpenAchievements();
        var downloads = IconButton(new Button(), "\uE896", "Downloads");
        bool downloadsOpen = false;
        async Task OpenDownloads()
        {
            if (downloadsOpen || libraryOpen || libraryMutationActive || lifetime.IsCancellationRequested) return;
            downloadsOpen = true;
            try
            {
                var queue = downloadQueue;
                var epoch = accountEpoch;
                OwnedProduct[] owned = Array.Empty<OwnedProduct>();
                string? verified = null;
                if (queue != null)
                {
                    try
                    {
                        var identity = await account.Me(lifetime.Token);
                        if (identity.Profile?.Id == queue.AccountId)
                        {
                            owned = await account.Library(lifetime.Token);
                            verified = identity.Profile.Id;
                        }
                    }
                    catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException) { }
                }
                bool Current() => !lifetime.IsCancellationRequested && epoch == accountEpoch &&
                    verified != null && queue != null && ReferenceEquals(queue, downloadQueue) && queue.AccountId == verified;
                DownloadRow[]? Read() => Current() ? DownloadOverview.Build(queue!.Snapshot(), owned) : null;
                async Task Act(string product, string command, CancellationToken token)
                {
                    if (!Current() || libraryMutationActive || HasRunningProduct) throw new InvalidOperationException("Queue unavailable.");
                    libraryMutationActive = true;
                    try
                    {
                        var identity = await account.Me(token);
                        if (identity.Profile?.Id != verified) throw new InvalidOperationException("Account changed.");
                        owned = await account.Library(token);
                        token.ThrowIfCancellationRequested();
                        if (!Current() || HasRunningProduct || !owned.Any(p => p.Product == product))
                            throw new InvalidOperationException("Product unavailable.");
                        if (command is "earlier" or "later") await queue!.Reorder(product, command == "earlier" ? -1 : 1);
                        else await queue!.SetState(product, command);
                    }
                    finally { libraryMutationActive = false; }
                }
                if (!lifetime.IsCancellationRequested &&
                    await DownloadsDialog.Show(View.XamlRoot, Read, Act, Current(), lifetime.Token))
                    OpenLibrarySurface();
            }
            finally { downloadsOpen = false; }
        }
        downloads.Click += (_, _) => NavigateHomeAction(() => _ = OpenDownloads());
        var audio = IconButton(new Button(), "\uE767", "Audio settings");
        audio.Click += (_, _) => NavigateHomeAction(OpenAudioSettings);
        var sidebar = new StackPanel { Spacing = 5, Padding = new Thickness(6, 66, 0, 38) };
        var brand = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 10, Margin = new Thickness(8, 8, 4, 12) };
        brand.Children.Add(auraMark);
        brandWordmark = new TextBlock { Text = "SYSONE", FontSize = 14,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center };
        brand.Children.Add(brandWordmark);
        // Branding is already visible in the persistent top bar.
        void AddGroup(string label, params Button[] buttons)
        {
            var group = new TextBlock { Text = label, FontSize = 11, Opacity = 0.8, Margin = new Thickness(9, 9, 0, 3) };
            sidebarSectionTitles.Add(group);
            // No repeated headings in the compact web-style dock.
            foreach (var button in buttons) sidebar.Children.Add(button);
        }
        var storeNav = IconButton(new Button(), "\uE719", "Browse Store");
        storeNav.Click += (_, _) => { if (storeSurface.Visibility != Visibility.Visible) NavigateHomeAction(OpenStore); };
        var libraryNav = IconButton(library, "\uE8F1", "Your Library");
        var helpNav = IconButton(new Button(), "\uE897", "Help and support");
        helpNav.Click += (_, _) => { if (helpSurface.Visibility != Visibility.Visible || informationKey != "system:help") NavigateHomeAction(OpenHelp); };
        AddGroup("NAVIGATION", goHome, storeNav, libraryNav, downloads);
        AddGroup("ACCOUNT & DEVICE", IconButton(profile, "\uE77B", "Profile"), IconButton(settings, "\uE713", "Settings"),
            helpNav, gallery, achievements, switcher);
        AddGroup("TOOLS", searchButton, IconButton(reload, "\uE72C", "Refresh"), audio,
            IconButton(commands, "\uE92E", "Commands"), fullscreen, IconButton(center, "\uE712", "Control Center"),
            IconButton(power, "\uE7E8", "Power"));
        var sidebarFrame = new Grid();
        sidebarFrame.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        sidebarFrame.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(70) });
        sidebarGlass = new Border { Child = new ScrollViewer { Content = sidebar, Padding = new Thickness(10),
            VerticalScrollBarVisibility = ScrollBarVisibility.Hidden, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled } };
        sidebarFrame.Children.Add(sidebarGlass);
        sidebarFade = new Border { IsHitTestVisible = false };
        Grid.SetColumn(sidebarFade, 1); sidebarFrame.Children.Add(sidebarFade);
        sidebarSurface = new Border { Child = sidebarFrame, VerticalAlignment = VerticalAlignment.Stretch };
        // Insert before full-window overlays; the persistent column sits underneath the control overlay.
        sidebarSurface.Width = 270;
        sidebarSurface.HorizontalAlignment = HorizontalAlignment.Left;
        sidebarSurface.Visibility = Visibility.Collapsed;
        Grid.SetColumnSpan(sidebarSurface, 2);
        View.Children.Remove(controlOverlay); View.Children.Add(sidebarSurface); View.Children.Add(controlOverlay);
        dockToggle = new Button { Content = new TextBlock { Text = "›", FontSize = 32, RenderTransform = dockCueMotion }, Width = 42, Height = 64, Padding = new Thickness(0),
            Background = new SolidColorBrush(Windows.UI.Color.FromArgb(0, 0, 0, 0)), BorderThickness = new Thickness(0),
            HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Center };
        dockCueTimer.Tick += (_, _) => { dockCuePhase += 0.134; dockCueMotion.X = Math.Sin(dockCuePhase) * 5; };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(dockToggle, "Show workspace navigation");
        ToolTipService.SetToolTip(dockToggle, "Workspace navigation · Alt+D");
        View.Children.Remove(sidebarSurface); View.Children.Remove(controlOverlay);
        Grid.SetColumnSpan(dockToggle, 2); View.Children.Add(dockToggle); View.Children.Add(sidebarSurface); View.Children.Add(controlOverlay);
        View.PointerMoved += (_, e) => { if (e.Pointer.PointerDeviceType == Microsoft.UI.Input.PointerDeviceType.Mouse)
            { var x = e.GetCurrentPoint(View).Position.X; if (x <= 12) ShowDock(true); else if (dockOpen && x >= (sidebarSurface?.ActualWidth ?? 270)) ShowDock(false); } };
        dockToggle.Click += (_, _) => { ShowDock(!dockOpen); if (dockOpen) goHome.Focus(FocusState.Programmatic); };
        sidebarSurface.PointerExited += (_, e) => { if (e.Pointer.PointerDeviceType == Microsoft.UI.Input.PointerDeviceType.Mouse)
            { var point = e.GetCurrentPoint(sidebarSurface).Position;
              if (point.X < 0 || point.Y < 0 || point.X >= sidebarSurface.ActualWidth || point.Y >= sidebarSurface.ActualHeight) ShowDock(false); } };
        var dockShortcut = new KeyboardAccelerator { Key = Windows.System.VirtualKey.D, Modifiers = Windows.System.VirtualKeyModifiers.Menu };
        dockShortcut.Invoked += (_, e) => { ShowDock(!dockOpen); if (dockOpen) goHome.Focus(FocusState.Keyboard); else dockToggle.Focus(FocusState.Keyboard); e.Handled = true; };
        View.KeyboardAccelerators.Add(dockShortcut);
        foreach (var b in sidebarButtons) b.Click += (_, _) => ShowDock(false);

        // Use a quiet accent marker for the visible route. Keep Windows' own focus visual.
        void UpdateRouteSelection()
        {
            var route = page.Visibility == Visibility.Visible ? ReferenceEquals(detailBackground, storeSurface) ? storeNav : goHome
                : storeSurface.Visibility == Visibility.Visible ? storeNav
                : librarySurface.Visibility == Visibility.Visible ? libraryNav
                : settingsSurface.Visibility == Visibility.Visible ? settings
                : helpSurface.Visibility == Visibility.Visible ? helpNav : goHome;
            var routes = new[] { goHome, storeNav, libraryNav, settings, helpNav };
            foreach (var button in routes)
            {
                button.FontWeight = ReferenceEquals(route, button) ? Microsoft.UI.Text.FontWeights.SemiBold : Microsoft.UI.Text.FontWeights.Normal;
                if (button.Content is StackPanel row && row.Children.Last() is TextBlock label)
                    label.FontWeight = button.FontWeight;
                var highContrast = new Windows.UI.ViewManagement.AccessibilitySettings().HighContrast;
                button.Background = new SolidColorBrush(Windows.UI.Color.FromArgb(0, 0, 0, 0));
                if (!highContrast && ReferenceEquals(route, button))
                    button.Foreground = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 197, 180, 255));
                else button.ClearValue(Control.ForegroundProperty);
                Microsoft.UI.Xaml.Automation.AutomationProperties.SetHelpText(button, ReferenceEquals(route, button) ? "Current page" : "Open page");
            }
        }
        foreach (var surface in new FrameworkElement[] { home, storeSurface, settingsSurface, librarySurface, page, helpSurface })
            surface.RegisterPropertyChangedCallback(UIElement.VisibilityProperty, (_, _) => updateRouteSelection?.Invoke());
        updateRouteSelection = () =>
        {
            UpdateRouteSelection();

            var routeProduct = page.Visibility == Visibility.Visible ? action.Tag as Product :
                storeSurface.Visibility == Visibility.Visible ? storeSurface.PreviewProduct :
                home.Visibility == Visibility.Visible ? (products.SelectedItem as HomeRailTile)?.Product : null;
            routeWallpaper.Show(HomeArtwork(routeProduct), storeSurface.Visibility == Visibility.Visible && page.Visibility != Visibility.Visible);
            routeMark.Visibility = HomeArtwork(routeProduct) == null && !preferences.HideHomeWallpaper &&
                !new Windows.UI.ViewManagement.AccessibilitySettings().HighContrast ? Visibility.Visible : Visibility.Collapsed;
            routeMark.SetMotion(routeMark.Visibility == Visibility.Visible && shellForeground && (transition.Effective(preferences.Motion) is MotionMode.Balanced or MotionMode.Max));
        };
        storeSurface.PreviewChanged += product =>
        {
            if (storeSurface.Visibility != Visibility.Visible || page.Visibility == Visibility.Visible) return;
            routeWallpaper.Show(HomeArtwork(product), blurred: true);
            routeMark.Visibility = HomeArtwork(product) == null && !preferences.HideHomeWallpaper && !new Windows.UI.ViewManagement.AccessibilitySettings().HighContrast ? Visibility.Visible : Visibility.Collapsed;
        };
        UpdateRouteSelection();
        status.HorizontalAlignment = HorizontalAlignment.Left;
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetLiveSetting(status,
            Microsoft.UI.Xaml.Automation.Peers.AutomationLiveSetting.Polite);
        var footer = new Grid { ColumnSpacing = 10 };
        footer.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        footer.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var buildLabel = new TextBlock { Text = "v" + typeof(Home).Assembly.GetName().Version?.ToString(3),
            FontSize = 11, Opacity = 0.8, VerticalAlignment = VerticalAlignment.Center };
        Grid.SetColumn(buildLabel, 1); footer.Children.Add(buildLabel);
        // Keep the same top and bottom bars on every route.
        var footerContent = new Grid { ColumnSpacing = 10 };
        footerContent.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        footerContent.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var footerLeft = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 10, VerticalAlignment = VerticalAlignment.Center };
        var footerBack = new Button { Content = "‹  Back", Background = null, BorderThickness = new Thickness(0) };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(footerBack, "Return to previous page");
        var footerHome = new Button { Content = new SymbolIcon(Symbol.Home), Background = null, BorderThickness = new Thickness(0) };
        footerBack.Click += (_, _) =>
        {
            if (controlOverlay.Visibility == Visibility.Visible) CloseControl(true);
            else if (page.Visibility == Visibility.Visible) ReturnHome();
            else if (settingsSurface.Visibility == Visibility.Visible) CloseSettings();
            else if (librarySurface.Visibility == Visibility.Visible) CloseLibrarySurface();
            else if (storeSurface.Visibility == Visibility.Visible) CloseStore();
            else if (helpSurface.Visibility == Visibility.Visible) CloseHelp();
        };
        footerHome.Click += (_, _) => NavigateHomeAction(() => products.Focus(FocusState.Keyboard));
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(footerHome, "Return to Home");
        footerLeft.Children.Add(footerBack); footerLeft.Children.Add(footerHome);
        footerContent.Children.Add(footerLeft);
        var footerRight = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 10, VerticalAlignment = VerticalAlignment.Center };
        var footerControl = new Button { Content = "Control Center   F8", Background = null, BorderThickness = new Thickness(0) };
        footerControl.Click += (_, _) => openControl();
        status.MaxWidth = 180; status.MaxLines = 1; status.TextTrimming = TextTrimming.CharacterEllipsis; status.VerticalAlignment = VerticalAlignment.Center;
        footerRight.Children.Add(status); footerRight.Children.Add(footerControl);
        footerRight.Children.Add(new TextBlock { Text = buildLabel.Text, FontSize = 11, Opacity = .6, VerticalAlignment = VerticalAlignment.Center });
        Grid.SetColumn(footerRight, 1); footerContent.Children.Add(footerRight);
        shellFooter = new Border { Child = footerContent, Height = 46, Padding = new Thickness(30, 0, 30, 0), VerticalAlignment = VerticalAlignment.Bottom };
        Grid.SetColumnSpan(shellFooter, 2);
        View.Children.Remove(dockToggle); View.Children.Remove(sidebarSurface); View.Children.Remove(controlOverlay);
        View.Children.Add(shellFooter); View.Children.Add(dockToggle); View.Children.Add(sidebarSurface); View.Children.Add(controlOverlay);
        var topControl = new Button { Content = new SymbolIcon(Symbol.More), Background = null, BorderThickness = new Thickness(0), Width = 40 };
        topControl.Click += (_, _) => openControl();
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(topControl, "Open Control Center");
        ToolTipService.SetToolTip(topControl, "Control Center · F8");
        controls.Children.Add(topControl);
        var topProfile = new Button { Content = new SymbolIcon(Symbol.Contact), Background = null, BorderThickness = new Thickness(0), Width = 40 };
        topProfile.Click += async (_, _) => await ShowProfile();
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(topProfile, "Account profile");
        ToolTipService.SetToolTip(topProfile, "Profile");
        controls.Children.Add(topProfile);
        controls.Children.Add(clock);
        // Build version is already visible in the fixed footer.
        activeTask.Click += (_, _) => NavigateHomeAction(() => _ = OpenDownloads());
        bottom.Children.Insert(0, activeTask);
        taskCapsuleTimer.Tick += (_, _) => RefreshTaskCapsule();
        // Native utility panel; no fabricated activity or notification data.
        var centerText = new TextBlock { TextWrapping = TextWrapping.Wrap, Opacity = 0.85 };
        var centerBody = new StackPanel { Spacing = 12, TabFocusNavigation = Microsoft.UI.Xaml.Input.KeyboardNavigationMode.Cycle,
            XYFocusKeyboardNavigation = XYFocusKeyboardNavigationMode.Enabled };
        centerBody.Children.Add(new TextBlock { Text = "Control Center", FontSize = 24, FontWeight = Microsoft.UI.Text.FontWeights.SemiBold });
        centerBody.Children.Add(centerText);
        var cardGrid = new Grid { ColumnSpacing = 12, RowSpacing = 8 };
        cardGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        cardGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        cardGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        cardGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        TextBlock ContextCard(string label, int row, int column, Action open)
        {
            var content = new StackPanel { Spacing = 6 };
            content.Children.Add(new TextBlock { Text = label, FontSize = 12, Opacity = 0.8 });
            var value = new TextBlock { FontSize = 15, TextWrapping = TextWrapping.Wrap, MaxLines = 3 };
            content.Children.Add(value);
            var button = new Button { Content = content, Padding = new Thickness(12, 6, 8, 6), MinHeight = 54,
                HorizontalAlignment = HorizontalAlignment.Stretch, HorizontalContentAlignment = HorizontalAlignment.Stretch,
                CornerRadius = new CornerRadius(0), Background = new SolidColorBrush(Windows.UI.Color.FromArgb(0, 0, 0, 0)), BorderThickness = new Thickness(2, 0, 0, 0) };
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(button, label);
            button.Click += (_, _) => { CloseControl(true); NavigateHomeAction(open); };
            Grid.SetRow(button, row);
            Grid.SetColumn(button, column);
            cardGrid.Children.Add(button);
            return value;
        }
        var sessionCard = ContextCard("Current session", 0, 0, () => _ = SwitchProduct());
        var queueCard = ContextCard("Download queue", 0, 1, () => _ = OpenDownloads());
        var audioCard = ContextCard("Sound preferences", 1, 0, OpenAudioSettings);
        var catalogCard = ContextCard("Catalog state", 1, 1, OpenSmartHub);
        centerBody.Children.Add(cardGrid);
        search.Width = double.NaN;
        search.PlaceholderText = "Search products";
        centerBody.Children.Add(search);
        var miniButton = new Button { Content = "Quick settings ▾", HorizontalAlignment = HorizontalAlignment.Stretch,
            HorizontalContentAlignment = HorizontalAlignment.Left };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(miniButton, "Quick settings");
        miniSettings = new StackPanel { Spacing = 6, Visibility = Visibility.Collapsed };
        var compactActionRow = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
        void MiniAction(string label, Action action)
        {
            var button = new Button { Content = label, MinHeight = 36 };
            button.Click += (_, _) => { CloseControl(true); NavigateHomeAction(action); };
            compactActionRow.Children.Add(button);
        }
        MiniAction("Audio", OpenAudioSettings);
        MiniAction("Display & motion", EditSettings);
        MiniAction("Fullscreen", ToggleFullscreen);
        miniSettings.Children.Add(compactActionRow);
        miniButton.PointerEntered += (_, e) => { if (e.Pointer.PointerDeviceType == Microsoft.UI.Input.PointerDeviceType.Mouse) miniSettings.Visibility = Visibility.Visible; };
        // Explicit invocation also exposes controls for touch, keyboard, or assistive tech.
        miniButton.Click += (_, _) => { miniSettings.Visibility = Visibility.Visible; if (compactActionRow.Children[0] is Button first) first.Focus(FocusState.Programmatic); };
        centerBody.Children.Add(miniButton); centerBody.Children.Add(miniSettings);
        var centerActions = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 10 };
        void CenterAction(string name, Action action)
        {
            var glyph = name switch { "Gallery" => "\uEB9F", "Library" => "\uE8F1", "Settings" => "\uE713", "Help" => "\uE897", "Smart Hub" => "\uE9F5", "Power" => "\uE7E8", "Store" => "\uE719", "Home" => "\uE80F", _ => "\uE72B" };
            var label = new TextBlock { Text = name, FontSize = 11, Opacity = 0, HorizontalAlignment = HorizontalAlignment.Center };
            var icon = new TextBlock { Text = glyph, FontFamily = new FontFamily("Segoe MDL2 Assets"),
                FontSize = 26, HorizontalAlignment = HorizontalAlignment.Center };
            var row = new StackPanel { Spacing = 7 }; row.Children.Add(icon); row.Children.Add(label);
            var button = new Button { Content = row, MinWidth = 74, Height = 76, BorderThickness = new Thickness(0), Background = null };
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(button, name);
            ToolTipService.SetToolTip(button, name);
            button.PointerEntered += (_, _) => label.Opacity = 1;
            button.PointerExited += (_, _) => label.Opacity = 0;
            button.GotFocus += (_, _) => label.Opacity = 1;
            button.LostFocus += (_, _) => label.Opacity = 0;
            button.Click += (_, _) => { CloseControl(); NavigateHomeAction(action); };
            centerActions.Children.Add(button);
        }
        CenterAction("Home page", () => products.Focus(FocusState.Keyboard));
        CenterAction("Store", OpenStore);
        CenterAction("Gallery", () => _ = OpenGallery());
        CenterAction("Library", OpenLibrarySurface);
        CenterAction("Settings", EditSettings);
        CenterAction("Help", OpenHelp);
        CenterAction("Smart Hub", OpenSmartHub);
        CenterAction("Power", () => _ = PowerMenu());
        CenterAction("Back", () => center.Focus(FocusState.Keyboard));
        centerBody.Children.Add(new ScrollViewer { Content = centerActions, HorizontalScrollMode = ScrollMode.Enabled,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Auto, VerticalScrollMode = ScrollMode.Disabled,
            VerticalScrollBarVisibility = ScrollBarVisibility.Disabled });
        controlPanel = new Border { Child = new ScrollViewer { Content = centerBody, VerticalScrollBarVisibility = ScrollBarVisibility.Auto },
            Padding = new Thickness(24), CornerRadius = new CornerRadius(0), MaxWidth = 1100, MaxHeight = 530,
            Margin = new Thickness(20, 12, 20, 24), VerticalAlignment = VerticalAlignment.Bottom,
            HorizontalAlignment = HorizontalAlignment.Stretch,
            Background = new SolidColorBrush(Windows.UI.Color.FromArgb(0, 0, 0, 0)) };
        controlOverlay.Children.Add(controlPanel);
        void OpenControl()
        {
            if (!boot.IsFinished || transition.IsRunning || !shellForeground || entryPanel != null || libraryOpen || spacesOpen) return;
            centerText.Text = "Quick access · F8 / Esc to close";
            sessionCard.Text = nativeRuntime.Running ? nativeRuntime.SessionSummary : HasRunningProduct ? "Session starting or closing" : "No active session";
            var jobs = downloadQueue?.Snapshot();
            queueCard.Text = jobs == null ? "Open Library to connect your queue" :
                $"{jobs.Count(j => j.state == "running")} active · {jobs.Count(j => j.state == "queued" || j.state == "scheduled")} waiting · {jobs.Count(j => j.state == "paused")} paused";
            var audioPreferences = preferences.Sound ?? new SoundPreferences();
            audioCard.Text = audioPreferences.Muted ? "Muted" : $"Master {audioPreferences.Master:P0} · Music {audioPreferences.Music:P0}";
            catalogCard.Text = unavailable ? "Offline / unavailable" : items == null ? "Loading" :
                cachedAt != null ? "Saved catalog" : $"{items.Length} published products";
            home.IsHitTestVisible = false;
            ShowDock(false);
            controlOverlay.Visibility = Visibility.Visible;
            UpdateDockCue();
            transition.GlassRise(controlPanel, preferences.Motion);
            search.Focus(FocusState.Keyboard);
        }
        hubLibrary = () => CloseHelp(OpenLibrarySurface);
        hubSettings = () => CloseHelp(EditSettings);
        openControl = OpenControl;
        center.Click += (_, _) => openControl();
        var controlKey = new KeyboardAccelerator { Key = Windows.System.VirtualKey.F8 };
        controlKey.Invoked += (_, e) =>
        {
            e.Handled = true;
            if (controlOverlay.Visibility == Visibility.Visible) CloseControl(true);
            else openControl();
        };
        View.KeyboardAccelerators.Add(controlKey);
        var feature = new Grid();
        feature.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(3, GridUnitType.Star) });
        artworkColumn = new ColumnDefinition { Width = new GridLength(2, GridUnitType.Star) };
        feature.ColumnDefinitions.Add(artworkColumn);
        // Keep compatibility controls mounted but visually quiet; the persistent backdrop spans all routes.
        var legacyArtwork = new Grid { Opacity = 0, IsHitTestVisible = false };
        legacyArtwork.Children.Add(heroMark); legacyArtwork.Children.Add(wallpaper); legacyArtwork.Children.Add(wallpaperShade);
        Grid.SetColumn(legacyArtwork, 1); feature.Children.Add(legacyArtwork);
        feature.Children.Add(hero);
        auraFeatureOutline = new Border { CornerRadius = new CornerRadius(18), BorderThickness = new Thickness(1),
            IsHitTestVisible = false };
        Grid.SetColumnSpan(auraFeatureOutline, 2);
        feature.Children.Add(auraFeatureOutline);
        featureSurface = new Border { CornerRadius = new CornerRadius(18), Child = feature };
        quickActions = new Grid { ColumnSpacing = 10 };
        void QuickAction(string name, string glyph, string caption, Action open)
        {
            var row = new StackPanel { Spacing = 5 };
            row.Children.Add(new TextBlock { Text = glyph, FontFamily = new FontFamily("Segoe MDL2 Assets"),
                FontSize = 22, Opacity = .9 });
            row.Children.Add(new TextBlock { Text = name, FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
                TextTrimming = TextTrimming.CharacterEllipsis });
            row.Children.Add(new TextBlock { Text = caption, FontSize = 11, Opacity = .8,
                TextWrapping = TextWrapping.Wrap, MaxLines = 2 });
            var button = new Button { Content = row, Padding = new Thickness(14, 10, 14, 10),
                HorizontalAlignment = HorizontalAlignment.Stretch, HorizontalContentAlignment = HorizontalAlignment.Left,
                CornerRadius = new CornerRadius(12), MinHeight = 80 };
            auraQuickButtons.Add(button);
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(button, "Quick " + name);
            button.Click += (_, _) => NavigateHomeAction(open);
            Grid.SetColumn(button, quickActions.ColumnDefinitions.Count);
            quickActions.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            quickActions.Children.Add(button);
        }
        QuickAction("Library", "\uE8F1", "Your owned products", OpenLibrarySurface);
        QuickAction("Store", "\uE719", "Browse published products", OpenStore);
        QuickAction("Downloads", "\uE896", "Manage download queue", () => _ = OpenDownloads());
        foreach (var element in new FrameworkElement[] { featureSurface, products, quickActions, bottom })
        {
            Grid.SetRow(element, home.RowDefinitions.Count);
            home.RowDefinitions.Add(new RowDefinition { Height = element == bottom ? new GridLength(1, GridUnitType.Star) : GridLength.Auto });
            home.Children.Add(element);
        }
        products.ItemsPanel = (ItemsPanelTemplate)Application.Current.Resources["RailPanel"];
        products.ItemTemplate = (DataTemplate)Application.Current.Resources["HomeProductTile"];
        products.ItemContainerStyle = (Style)Application.Current.Resources["HomeRailContainer"];
        products.HorizontalAlignment = HorizontalAlignment.Stretch;
        products.VerticalAlignment = VerticalAlignment.Top;
        products.MinWidth = 0;
        ScrollViewer.SetHorizontalScrollMode(products, ScrollMode.Disabled);
        ScrollViewer.SetHorizontalScrollBarVisibility(products, ScrollBarVisibility.Disabled);
        ScrollViewer.SetVerticalScrollMode(products, ScrollMode.Enabled);
        ScrollViewer.SetVerticalScrollBarVisibility(products, ScrollBarVisibility.Auto);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(products, "Home carousel");
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(heroHeading, "Selected Home destination");
        void SelectHoveredTile(object sender, Microsoft.UI.Xaml.Input.PointerRoutedEventArgs e)
        {
            if (e.Pointer.PointerDeviceType == Microsoft.UI.Input.PointerDeviceType.Mouse &&
                !dockOpen && controlOverlay.Visibility != Visibility.Visible && !transition.IsRunning &&
                sender is ListViewItem item && item.Content is HomeRailTile tile)
                products.SelectedItem = tile;
        }
        products.ContainerContentChanging += (_, e) =>
        {
            e.ItemContainer.PointerEntered -= SelectHoveredTile;
            if (!e.InRecycleQueue && e.Item is HomeRailTile tile)
            {
                Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(e.ItemContainer, tile.Title);
                e.ItemContainer.PointerEntered += SelectHoveredTile;
            }
        };
        products.SelectionChanged += (_, _) =>
        {
            if (products.SelectedItem is not HomeRailTile current)
            {
                heroKicker.Text = "SYSONE";
                heroHeading.Text = "";
                details.Text = "";
                productDetails.Visibility = Visibility.Collapsed;
                wallpaper.Show(null);
                updateRouteSelection?.Invoke();
                wallpaperShade.Visibility = Visibility.Collapsed;
                ApplyHeroMark(null);
                return;
            }
            var product = current.Product;
            productDetails.Visibility = Visibility.Visible;
            productDetails.Content = product == null ? "Open " + current.Title + "  →" : "Product details  →";
            wallpaper.Show(HomeArtwork(product));
            wallpaperShade.Visibility = HomeArtwork(product) is null ? Visibility.Collapsed : Visibility.Visible;
            ApplyHeroMark(product);
            heroKicker.Text = product == null ? "SYSONE / " + current.Title.ToUpperInvariant() : (product.Kind == "GAME" ? "GAME" : "APP");
            heroHeading.Text = current.Title;
            details.Text = current.Product?.About ?? current.Description;
            updateRouteSelection?.Invoke();
            if (product != null)
            {
                var next = product.Kind == "SOFTWARE" ? 1 : 0;
                if (next != sectionIndex)
                {
                    sectionIndex = next;
                    if (preferencesLoaded && storeSurface.Visibility != Visibility.Visible) sound.SetSection(sectionIndex);
                }
            }
            CenterSelection(animate: true);

        };
        products.Loaded += (_, _) => SizeRail();
        products.SizeChanged += (_, _) => CenterSelection();
        products.KeyDown += (_, e) =>
        {
            if (e.Key is Windows.System.VirtualKey.Up or Windows.System.VirtualKey.Down or Windows.System.VirtualKey.Left or Windows.System.VirtualKey.Right) sound.Play(Cue.Focus);
            if (e.Key is (Windows.System.VirtualKey.Enter or Windows.System.VirtualKey.GamepadA) &&
                products.SelectedItem is HomeRailTile tile)
            {
                e.Handled = true;
                OpenTile(tile);
            }

        };
        reload.Click += (_, _) => Refresh();
        // Real local loading only; no timer, forced intro, credential placeholder or startup sound.
        var initialLoading = new Grid { Background = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 7, 13, 27)) };
        Grid.SetColumnSpan(initialLoading, 2);
        var loadingBody = new StackPanel { HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center, Spacing = 12 };
        loadingBody.Children.Add(startupMark);
        loadingBody.Children.Add(new ProgressRing { IsActive = true, Width = 28, Height = 28 });
        loadingBody.Children.Add(new TextBlock { Text = "Loading SysOne", HorizontalAlignment = HorizontalAlignment.Center });
        initialLoading.Children.Add(loadingBody);
        View.Children.Add(initialLoading);
        boot.Completed += () => { View.Children.Remove(initialLoading); transition.Reveal(home, preferences.Motion); _ = ShowAccountEntry(); };
        async Task ShowAccountEntry()
        {
            if (entryChecked || lifetime.IsCancellationRequested) return;
            entryChecked = true;
            Identity identity;
            try { identity = await account.Me(lifetime.Token); }
            catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException) { SetBackdropNear(false); return; }
            if (lifetime.IsCancellationRequested) return;
            if (!shellForeground || libraryOpen || transition.IsRunning || home.Visibility != Visibility.Visible) { SetBackdropNear(false); return; }
            if (identity.Profile != null) { SetSpacesIdentity(identity.Profile.Id); SetBackdropNear(false); await OfferDockGuide(); return; }
            if (!identity.Mail && !identity.Password && (identity.Oauth?.Length ?? 0) == 0) { SetBackdropNear(false); return; }
            var entry = new StackPanel { Spacing = 12 };
            entry.Children.Add(new AuraMark(48));
            var authHeading = new TextBlock { Text = "Sign in", FontSize = 24, TextWrapping = TextWrapping.Wrap, HorizontalAlignment = HorizontalAlignment.Center };
            var authIntro = new TextBlock { Text = "Return to your games, apps and personal library.", TextWrapping = TextWrapping.Wrap, TextAlignment = TextAlignment.Center, Opacity = .82 };
            entry.Children.Add(authHeading); entry.Children.Add(authIntro);
            var methodButtons = new List<Button>();
            bool registering = false, authenticating = false;
            async Task Authenticate(string? provider)
            {
                if (authenticating) return;
                authenticating = true;
                foreach (var button in methodButtons) button.IsEnabled = false;
                try {
                    var ok = provider != null ? await panel.AuthenticateProviderAsync(identity, provider) : await panel.AuthenticateAsync(identity);
                    if (ok)
                    { var confirmed = await account.Me(lifetime.Token); if (confirmed.Profile != null) { SetSpacesIdentity(confirmed.Profile.Id); CloseEntry(); await OfferDockGuide(); } }
                }
                catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException)
                { if (!lifetime.IsCancellationRequested) authIntro.Text = "Sign in failed. Please try again."; }
                finally { authenticating = false; foreach (var button in methodButtons) button.IsEnabled = true; }
            }
            Button Method(string name, string? provider)
            {
                var button = new Button { Content = name, HorizontalAlignment = HorizontalAlignment.Stretch, MinHeight = 43 };
                button.Click += async (_, _) => await Authenticate(provider); methodButtons.Add(button); entry.Children.Add(button); return button;
            }
            var providers = NativeDeployment.Current.IsStable ? (identity.Oauth ?? Array.Empty<string>()) : Array.Empty<string>();
            Button? epic = providers.Contains("epic") ? Method("Continue with Epic Games", "epic") : null;
            Button? google = providers.Contains("google") ? Method("Continue with Google", "google") : null;
            if (identity.Mail || identity.Password) Method("Continue with email", null);
            if (methodButtons.Count == 0) Method("Sign in / Register", null);
            entry.Children.Add(new TextBlock { Text = "Your first successful sign-in creates a SysOne account.", FontSize = 12, Opacity = .7, TextWrapping = TextWrapping.Wrap, TextAlignment = TextAlignment.Center });
            entry.Children.Add(new TextBlock { Text = "OR", FontSize = 11, Opacity = .6, HorizontalAlignment = HorizontalAlignment.Center });
            var browse = new Button { Content = "Continue as guest", HorizontalAlignment = HorizontalAlignment.Stretch };
            entry.Children.Add(browse);
            var tabs = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 12, HorizontalAlignment = HorizontalAlignment.Center };
            var login = new Button { Content = "Sign in", Background = null, BorderThickness = new Thickness(0) };
            var register = new Button { Content = "Create account", Background = null, BorderThickness = new Thickness(0) };
            void SetEntryMode(bool create)
            {
                registering = create;
                authHeading.Text = registering ? "Create account" : "Sign in";
                authIntro.Text = registering ? "One account for your games, apps and library." : "Return to your games, apps and personal library.";
                if (epic != null) epic.Content = registering ? "Register with Epic Games" : "Continue with Epic Games";
                if (google != null) google.Content = registering ? "Register with Google" : "Continue with Google";
                SetBackdropNear(true);
            }
            login.Click += (_, _) => SetEntryMode(false); register.Click += (_, _) => SetEntryMode(true);
            tabs.Children.Add(login); tabs.Children.Add(register); entry.Children.Add(tabs);
            entryPanel = new Border { Child = entry, Background = new SolidColorBrush(Windows.UI.Color.FromArgb(245, 17, 20, 29)),
                Padding = new Thickness(24), CornerRadius = new CornerRadius(18), MaxWidth = 420,
                Width = 420, Margin = new Thickness(Math.Clamp(View.ActualWidth * .07, 28, 110), 0, 0, 0), HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Center };
            home.Opacity = 0; home.IsHitTestVisible = false; header.Visibility = Visibility.Collapsed; if (shellFooter != null) shellFooter.Visibility = Visibility.Collapsed;
            Grid.SetColumnSpan(entryPanel, 2); View.Children.Add(entryPanel);
            transition.GlassRise(entryPanel, preferences.Motion);
            browse.Click += (_, _) => CloseEntry();
            void CloseEntry() { if (entryPanel != null) View.Children.Remove(entryPanel); entryPanel = null; home.Opacity = 1; home.IsHitTestVisible = true; header.Visibility = Visibility.Visible; if (shellFooter != null) shellFooter.Visibility = Visibility.Visible; SetBackdropNear(false); transition.Reveal(home, preferences.Motion); products.Focus(FocusState.Programmatic); }
        }
        async Task OfferDockGuide()
        {
            if (preferences.DockGuideSeen || lifetime.IsCancellationRequested) return;
            // WinUI's modal layout keeps tutorial text out of the home greeting.
            var tutorial = new StackPanel { Spacing = 10, MaxWidth = 360 };
            tutorial.Children.Add(new TextBlock { Text = "Navigation stays out of your way.", FontSize = 17, TextWrapping = TextWrapping.Wrap });
            tutorial.Children.Add(new TextBlock { Text = "Move your mouse to the left edge or tap ☰.", TextWrapping = TextWrapping.Wrap });
            tutorial.Children.Add(new TextBlock { Text = "Alt+D opens the dock. Escape closes it. F8 opens Control Center.", TextWrapping = TextWrapping.Wrap, Opacity = .8 });
            var guide = new ContentDialog { XamlRoot = View.XamlRoot, Title = "Find your workspace", Content = tutorial,
                PrimaryButtonText = "Got it", CloseButtonText = "Skip" };
            await guide.ShowAsync();
            await preferencesWrite.WaitAsync(lifetime.Token);
            try { var next = preferences with { DockGuideSeen = true }; await next.SaveAsync(lifetime.Token); preferences = next; }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or OperationCanceledException) { }
            finally { preferencesWrite.Release(); }
        }
        ShowSection();
        UpdateMaterials();
    }

    private void SetBackdropNear(bool near)
    {
        backdropNear = near;
        var visual = Microsoft.UI.Xaml.Hosting.ElementCompositionPreview.GetElementVisual(routeMark);
        visual.StopAnimation("Scale");
        visual.CenterPoint = new System.Numerics.Vector3((float)(routeMark.Width / 2), (float)(routeMark.Height / 2), 0);
        var target = near ? 1.72f : 1f;
        var from = visual.Scale;
        visual.Scale = new System.Numerics.Vector3(target, target, 1);
        if (transition.Effective(preferences.Motion) is MotionMode.Off or MotionMode.Performance) return;
        var animation = visual.Compositor.CreateVector3KeyFrameAnimation();
        animation.InsertKeyFrame(0, from);
        animation.InsertKeyFrame(1, visual.Scale);
        animation.Duration = TimeSpan.FromMilliseconds(360);
        visual.StartAnimation("Scale", animation);
    }
    private void ShowDock(bool open)
    {
        if (sidebarSurface == null || dockToggle == null || dockOpen == open || (open && (!boot.IsFinished || entryPanel != null || controlOverlay.Visibility == Visibility.Visible))) return;
        dockOpen = open;
        sidebarSurface.Visibility = open ? Visibility.Visible : Visibility.Collapsed;
        dockToggle.Visibility = open ? Visibility.Collapsed : Visibility.Visible;
        if (open) transition.GlassRise(sidebarSurface, preferences.Motion);

        UpdateDockCue();
    }

    private void UpdateDockCue()
    {
        bool animate = dockToggle != null && !dockOpen && shellForeground && controlOverlay.Visibility != Visibility.Visible &&
            !new Windows.UI.ViewManagement.AccessibilitySettings().HighContrast &&
            (transition.Effective(preferences.Motion) is MotionMode.Balanced or MotionMode.Max);
        if (animate) dockCueTimer.Start();
        else { dockCueTimer.Stop(); dockCueMotion.X = 0; }
    }

    private void CenterSelection(bool animate = false)
    {
        var current = products.SelectedItem;
        if (current is null) return;
        products.DispatcherQueue.TryEnqueue(() =>
        {
            if (lifetime.IsCancellationRequested || !ReferenceEquals(products.SelectedItem, current) ||
                products.ContainerFromItem(current) is not ListViewItem tile) return;
            tile.StartBringIntoView(new BringIntoViewOptions
            {
                VerticalAlignmentRatio = double.NaN,
                AnimationDesired = animate && (transition.Effective(preferences.Motion) is MotionMode.Balanced or MotionMode.Max)
            });
        });
    }

    private void ShowSection()
    {
        if (storeSurface.Visibility == Visibility.Visible) storeSurface.Show(items, unavailable, cachedAt != null);
        var query = search.Text.Trim();
        var previous = (products.SelectedItem as HomeRailTile)?.Key;
        var rail = HomeRailTile.Build(homeEligible, query, railTileSize);
        var selected = rail.FirstOrDefault(t => t.Key == previous) ?? rail[0];
        products.ItemsSource = rail;
        products.SelectedItem = selected;
        SizeRail();
        var count = rail.Count(t => t.Product != null);
        status.Text = cachedAt is DateTimeOffset saved
            ? $"Saved catalog · {saved.LocalDateTime:g} · " + (unavailable ? "Refresh failed. Retry available." : "Refreshing…")
            : unavailable ? "Catalog unavailable · Refresh to retry"
            : items == null ? "Loading catalog…"
            : count > 0 ? $"{count} " + (count == 1 ? "product" : "products")
            : query.Length > 0 ? "No matching installed products" : "Ready";
    }

    private void SetSpacesIdentity(string? id)
    {
        if (!SpaceLayout.ValidId(id)) id = null;
        if (spacesAccount == id) return;
        homeAccount = id; homeEligible = Array.Empty<Product>();
        ClearTaskCapsule();
        spacesAccount = id;
        homeSpaces = id != null && preferences.HomeSpaces != null &&
            preferences.HomeSpaces.TryGetValue(id, out var saved) && SpaceLayout.Valid(saved)
                ? saved : SpaceLayout.Default();
        ShowSection();
        if (id != null) _ = RefreshHomeEligibility();
    }

    private async Task RefreshHomeEligibility()
    {
        var id = homeAccount;
        if (id == null || lifetime.IsCancellationRequested) return;
        try
        {
            var identity = await account.Me(lifetime.Token);
            if (identity.Profile?.Id != id || homeAccount != id) return;
            var owned = await account.Library(lifetime.Token);
            var installed = await nativePackages.Installed(id, lifetime.Token);
            if (homeAccount != id || lifetime.IsCancellationRequested) return;
            var allowed = owned.Where(p => installed.Contains(p.Product, StringComparer.Ordinal)).Select(p => p.Product).ToHashSet(StringComparer.Ordinal);
            homeEligible = (items ?? Array.Empty<Product>()).Where(p => allowed.Contains(p.ProductId)).ToArray();
            ShowSection();
        }
        catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException or System.IO.IOException or UnauthorizedAccessException) { }
    }

    private bool spacesOpen;
    private async Task EditSpaces()
    {
        if (spacesOpen || !preferencesLoaded || libraryOpen || libraryMutationActive || lifetime.IsCancellationRequested) return;
        spacesOpen = true;
        var token = lifetime.Token;
        try
        {
            // Never load a saved profile collection on the strength of a local account hint.
            string? id;
            try { id = (await account.Me(token)).Profile?.Id; }
            catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException)
            { if (token.IsCancellationRequested) return; id = null; }
            SetSpacesIdentity(id);
            id = spacesAccount;
            var selected = (products.SelectedItem as HomeRailTile)?.Product?.ProductId;
            var edited = await SpacesDialog.Edit(View.XamlRoot, homeSpaces, items ?? Array.Empty<Product>(), selected, id != null);
            if (edited == null || token.IsCancellationRequested) return;
            if (id != null)
            {
                var confirmed = (await account.Me(token)).Profile?.Id;
                if (confirmed != id || spacesAccount != id) { SetSpacesIdentity(null); return; }
                await preferencesWrite.WaitAsync(token);
                try
                {
                    var layouts = preferences.HomeSpaces == null
                        ? new Dictionary<string, SpaceLayout>(StringComparer.Ordinal)
                        : new Dictionary<string, SpaceLayout>(preferences.HomeSpaces, StringComparer.Ordinal);
                    layouts[id] = edited;
                    if (layouts.Count > SpaceLayout.MaxProfiles) throw new InvalidOperationException("Profile space limit.");
                    var next = preferences with { HomeSpaces = layouts };
                    await next.SaveAsync(token);
                    preferences = next;
                }
                finally { preferencesWrite.Release(); }
            }
            if (token.IsCancellationRequested || spacesAccount != id) return;
            homeSpaces = edited;
            ShowSection();
            products.Focus(FocusState.Keyboard);
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested) { }
        catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or InvalidOperationException or
            HttpRequestException or JsonException or OperationCanceledException)
        { if (!token.IsCancellationRequested) { sound.Play(Cue.Error); status.Text = "Space could not be saved or verified."; } }
        finally { spacesOpen = false; }
    }

    private void ClearTaskCapsule()
    {
        taskCapsuleAccount = null;
        taskCapsuleOwned = Array.Empty<OwnedProduct>();
        taskCapsuleTimer.Stop();
        activeTask.Show(null);
    }

    private void RefreshTaskCapsule()
    {
        if (lifetime.IsCancellationRequested || !shellForeground || !boot.IsFinished ||
            home.Visibility != Visibility.Visible || controlOverlay.Visibility == Visibility.Visible ||
            taskCapsuleAccount == null || taskCapsuleAccount != spacesAccount ||
            downloadQueue is not { } queue || queue.AccountId != taskCapsuleAccount)
        {
            taskCapsuleTimer.Stop();
            activeTask.Show(null);
            return;
        }
        var row = DownloadOverview.Active(queue.Snapshot(), taskCapsuleOwned);
        var wasVisible = activeTask.Visibility == Visibility.Visible;
        activeTask.Show(row);
        if (row != null && !wasVisible) transition.Reveal(activeTask, preferences.Motion);
        if (row == null) taskCapsuleTimer.Stop();
        else if (!taskCapsuleTimer.IsEnabled) taskCapsuleTimer.Start();
    }

    private void SizeRail()
    {
        // AURA cards wrap with the viewport without changing route bounds.
        if (View.ActualWidth <= 0 || sidebarColumn == null) return;
        var compact = View.ActualWidth < 850;
        sidebarColumn.Width = new GridLength(0); // dock overlays the fixed route viewport
        foreach (var label in sidebarLabels) label.Visibility = Visibility.Visible;
        if (brandWordmark != null) brandWordmark.Visibility = Visibility.Visible;
        foreach (var group in sidebarSectionTitles) group.Visibility = Visibility.Visible;
        foreach (var button in sidebarButtons)
        {
            button.Padding = new Thickness(10, 6, 10, 6);
            button.HorizontalContentAlignment = HorizontalAlignment.Left;
        }
        if (sidebarSurface != null) sidebarSurface.Width = Math.Min(270, Math.Max(160, View.ActualWidth * .84));
        if (overviewHeading != null) overviewHeading.FontSize = compact ? 17 : 20;
        var inset = Math.Clamp(View.ActualWidth * .042, 22.0, 72.0);
        var available = Math.Max(120, View.ActualWidth - 2 * inset);
        var gap = compact ? 12.0 : 18.0;
        var minimum = compact ? 130.0 : 165.0;
        var columns = Math.Max(1, (int)Math.Floor((available + gap) / (minimum + gap)));
        var crystalSize = Math.Clamp(View.ActualWidth * .67, 300.0, 900.0);
        if (Math.Abs(routeMark.Width - crystalSize) > 1)
        {
            routeMark.Width = routeMark.Height = crystalSize;
            SetBackdropNear(backdropNear);
        }
        routeMark.Margin = new Thickness(0, 0, -View.ActualWidth * .04, 0);
        if (products.ItemsPanelRoot is ItemsWrapGrid grid)
        {
            grid.ItemWidth = Math.Max(100, Math.Floor((available - 8) / columns));
            grid.ItemHeight = railTileSize;
            grid.MaximumRowsOrColumns = columns;
        }
        var rows = Math.Max(1, (int)Math.Ceiling((products.ItemsSource as HomeRailTile[] ?? Array.Empty<HomeRailTile>()).Length / (double)columns));
        products.MaxHeight = Math.Max(railTileSize, Math.Min(rows * railTileSize + 4, View.ActualHeight * .53));
        if (featureSurface != null) featureSurface.MaxHeight = View.ActualHeight < 460 ? 118 : View.ActualHeight < 590 ? 158 : 240;
        if (artworkColumn != null) artworkColumn.Width = compact ? new GridLength(0) : new GridLength(2, GridUnitType.Star);
        wallpaper.Show(HomeArtwork((products.SelectedItem as HomeRailTile)?.Product));
        home.Padding = new Thickness(inset, Math.Clamp(View.ActualWidth * .023, 16, 34), inset, 12);
    }

    private void ApplyHomeLayout()
    {
        if (View.ActualHeight <= 0) return;
        var compact = View.ActualWidth < 850;
        var next = preferences.CompactHomeTiles || compact ? 129.0 :
            Math.Clamp(View.ActualWidth * .12, 125.0, 170.0) + 10;
        heroHeading.FontSize = (compact ? 28 : Math.Clamp(View.ActualWidth * .042, 34, 55)) + (preferences.LargeHomeText ? 3 : 0);
        details.FontSize = preferences.LargeHomeText ? 16 : 13;
        details.MaxLines = 2;
        if (featureSurface != null) featureSurface.Visibility = Visibility.Visible;
        if (quickActions != null) quickActions.Visibility = Visibility.Collapsed;
        ApplyHeroMark((products.SelectedItem as HomeRailTile)?.Product);
        if (next != railTileSize) { railTileSize = next; ShowSection(); }
        else SizeRail();
    }

    // A single visibility/motion decision prevents stale artwork or a compositor
    // animation from carrying over after a route, preference or window change.
    private void ApplyHeroMark(Product? product)
    {
        var highContrast = new Windows.UI.ViewManagement.AccessibilitySettings().HighContrast;
        var visible = !preferences.HideHomeWallpaper && !highContrast &&
            !(View.ActualWidth is > 0 and < 840) && HomeArtwork(product) == null;
        heroMark.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
        heroMark.SetMotion(visible && shellForeground && home.Visibility == Visibility.Visible &&
            (transition.Effective(preferences.Motion) is MotionMode.Balanced or MotionMode.Max));
    }

    private string? HomeArtwork(Product? product) =>
        preferences.HideHomeWallpaper || View.ActualWidth is > 0 and < 840 || new Windows.UI.ViewManagement.AccessibilitySettings().HighContrast
            ? null : product?.WallpaperUrl ?? product?.CoverUrl;

    private void UpdateMaterials()
    {
        if (headerSurface == null) return;
        var highContrast = new Windows.UI.ViewManagement.AccessibilitySettings().HighContrast;
        View.RequestedTheme = highContrast ? ElementTheme.Default : ElementTheme.Dark;
        var background = highContrast
            ? new Windows.UI.ViewManagement.UISettings().GetColorValue(Windows.UI.ViewManagement.UIColorType.Background)
            : Windows.UI.Color.FromArgb(255, 7, 13, 27);
        var surface = highContrast ? background : Windows.UI.Color.FromArgb(255, 17, 20, 29);
        View.Background = new SolidColorBrush(background);
        home.Background = new SolidColorBrush(highContrast ? background : Windows.UI.Color.FromArgb(18, 7, 13, 27));
        routeWallpaper.SetMotion(highContrast ? MotionMode.Off : transition.Effective(preferences.Motion));
        storeSurface.PreviewMotion = highContrast ? MotionMode.Off : transition.Effective(preferences.Motion);
        routeWallpaper.Visibility = highContrast || preferences.HideHomeWallpaper ? Visibility.Collapsed : Visibility.Visible;
        wallpaper.SetMotion(highContrast ? MotionMode.Off : transition.Effective(preferences.Motion));
        wallpaper.Visibility = wallpaperShade.Visibility = highContrast || preferences.HideHomeWallpaper
            ? Visibility.Collapsed : Visibility.Visible;
        wallpaper.Show(HomeArtwork((products.SelectedItem as HomeRailTile)?.Product));
        ApplyHeroMark((products.SelectedItem as HomeRailTile)?.Product);
        if (sidebarGlass != null)
            sidebarGlass.Background = highContrast ? new SolidColorBrush(background) :
                new AcrylicBrush { TintColor = Windows.UI.Color.FromArgb(255, 17, 20, 29), TintOpacity = .58, TintLuminosityOpacity = .39,
                    FallbackColor = Windows.UI.Color.FromArgb(255, 17, 20, 29) };
        if (sidebarFade != null)
        {
            var edge = new LinearGradientBrush { StartPoint = new Windows.Foundation.Point(0, .5), EndPoint = new Windows.Foundation.Point(1, .5) };
            edge.GradientStops.Add(new GradientStop { Color = highContrast ? background : Windows.UI.Color.FromArgb(177, 17, 20, 29), Offset = 0 });
            edge.GradientStops.Add(new GradientStop { Color = highContrast ? background : Windows.UI.Color.FromArgb(0, 17, 20, 29), Offset = 1 });
            sidebarFade.Background = edge;
        }
        if (featureSurface != null) featureSurface.Background = null;
        var effective = transition.Effective(preferences.Motion);
        bool glow = shellForeground && (effective is MotionMode.Balanced or MotionMode.Max) && !highContrast;
        auraMark.SetMotion(glow);
        if (auraFeatureOutline != null) auraFeatureOutline.BorderBrush = null;
        // Distinct destination accents complement the AURA crystal instead of
        // painting every action with the same gradient.
        var quickColors = new[] {
            Windows.UI.Color.FromArgb(255, 53, 41, 75), // Library: lavender
            Windows.UI.Color.FromArgb(255, 23, 55, 46), // Store: mint
            Windows.UI.Color.FromArgb(255, 67, 46, 32)  // Downloads: amber
        };
        var quickEdges = new[] {
            Windows.UI.Color.FromArgb(190, 207, 185, 255),
            Windows.UI.Color.FromArgb(190, 130, 226, 187),
            Windows.UI.Color.FromArgb(190, 255, 208, 154)
        };
        for (int i = 0; i < auraQuickButtons.Count; i++)
        {
            var button = auraQuickButtons[i];
            if (highContrast) { button.ClearValue(Control.BackgroundProperty); button.ClearValue(Control.BorderBrushProperty); }
            else
            {
                var tileGradient = new LinearGradientBrush { StartPoint = new Windows.Foundation.Point(0, 0),
                    EndPoint = new Windows.Foundation.Point(1, 1) };
                tileGradient.GradientStops.Add(new GradientStop { Color = quickColors[i % quickColors.Length], Offset = 0 });
                tileGradient.GradientStops.Add(new GradientStop { Color = Windows.UI.Color.FromArgb(255, 23, 27, 36), Offset = 1 });
                button.Background = tileGradient;
                button.BorderBrush = new SolidColorBrush(quickEdges[i % quickEdges.Length]);
            }
        }
        if (!highContrast)
        {
            var shade = new LinearGradientBrush { StartPoint = new Windows.Foundation.Point(0, 0.5),
                EndPoint = new Windows.Foundation.Point(1, 0.5) };
            shade.GradientStops.Add(new GradientStop { Color = surface, Offset = 0 });
            shade.GradientStops.Add(new GradientStop { Color = Windows.UI.Color.FromArgb(10, 20, 24, 31), Offset = 1 });
            wallpaperShade.Background = shade;
            wallpaperShade.Visibility = HomeArtwork((products.SelectedItem as HomeRailTile)?.Product) is null ? Visibility.Collapsed : Visibility.Visible;
            var aura = new LinearGradientBrush { StartPoint = new Windows.Foundation.Point(0, 0),
                EndPoint = new Windows.Foundation.Point(1, 1) };
            aura.GradientStops.Add(new GradientStop { Color = Windows.UI.Color.FromArgb(255, 10, 16, 32), Offset = 0 });
            aura.GradientStops.Add(new GradientStop { Color = Windows.UI.Color.FromArgb(255, 18, 29, 58), Offset = .58 });
            aura.GradientStops.Add(new GradientStop { Color = Windows.UI.Color.FromArgb(255, 30, 24, 63), Offset = 1 });
            home.Background = new SolidColorBrush(Windows.UI.Color.FromArgb(18, 7, 13, 27));
            if (featureSurface != null) featureSurface.Background = null;
            productDetails.Background = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 157, 213, 255));
            productDetails.Foreground = new SolidColorBrush(Windows.UI.Color.FromArgb(255, 7, 13, 27));
        }
        else { productDetails.ClearValue(Control.BackgroundProperty); productDetails.ClearValue(Control.ForegroundProperty); }
        var routeTint = highContrast ? surface : Windows.UI.Color.FromArgb(104, 8, 15, 30);
        storeSurface.Background = new SolidColorBrush(routeTint);
        settingsSurface.Background = new SolidColorBrush(routeTint);
        librarySurface.Background = new SolidColorBrush(routeTint);
        if (detailPage != null) detailPage.Background = new SolidColorBrush(routeTint);
        routeMark.SetMotion(glow && !preferences.HideHomeWallpaper && routeMark.Visibility == Visibility.Visible);
        var tint = Windows.UI.Color.FromArgb(255, 28, 34, 43);
        headerSurface.Background = new SolidColorBrush(highContrast ? surface : Windows.UI.Color.FromArgb(232, 18, 23, 38));
        if (shellFooter != null) shellFooter.Background = new SolidColorBrush(highContrast ? surface : Windows.UI.Color.FromArgb(232, 18, 23, 38));
        updateRouteSelection?.Invoke();
        helpSurface.Background = new SolidColorBrush(routeTint);
        // Full-viewport in-app acrylic, not a translucent card pretending to blur.
        controlOverlay.Background = highContrast ? new SolidColorBrush(background) :
            new AcrylicBrush { TintColor = Windows.UI.Color.FromArgb(255, 11, 15, 28), TintOpacity = .62,
                TintLuminosityOpacity = .40, FallbackColor = Windows.UI.Color.FromArgb(255, 17, 20, 29) };
        if (controlPanel != null)
            controlPanel.Background = highContrast ? new SolidColorBrush(background) :
                new SolidColorBrush(Windows.UI.Color.FromArgb(0, 0, 0, 0));
        UpdateDockCue();
    }

    public async void Refresh()
    {
        if (!reload.IsEnabled) return;
        reload.IsEnabled = settings.IsEnabled = false;
        unavailable = false;
        status.Text = "Connecting to SysOne catalog…";
        try
        {
            var token = lifetime.Token;
            if (!preferencesLoaded)
            {
                preferences = await System.Threading.Tasks.Task.Run(() => Preferences.ReadAsync(token), token);
                if (token.IsCancellationRequested) return;
                preferencesLoaded = true;
                sound.Apply(preferences.Sound);
                sound.SetSection(sectionIndex);
                UpdateMaterials();
                // Direct entry: finish as soon as local preferences are loaded.
                // Catalog/account requests continue independently; no startup audio.
                boot.Stop();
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
            _ = RefreshHomeEligibility();
            if (preferences.RememberCatalog) await System.Threading.Tasks.Task.Run(() => cache.SaveAsync(result, token), token);
        }
        catch (Exception error) when (error is HttpRequestException or OperationCanceledException or JsonException)
        {
            if (lifetime.IsCancellationRequested) return;
            sound.Play(Cue.Error);
            lastCatalogRequest = null;
            unavailable = true;
            if (items is null) status.Text = "Catalog unavailable. Select Refresh to retry.";
            ShowSection();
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
        ClearTaskCapsule();
        runtimeStartCancel?.Cancel();
        runtimeTimer.Stop();
        nativeRuntime.Dispose();
        libraryLoad?.Cancel();
        libraryLoad?.Dispose();
        downloadQueue?.Dispose();
        clockTimer.Stop();
        boot.Stop();
        wallpaper.Close();
        routeWallpaper.Close();
        routeMark.Stop();
        startupMark.Stop();
        auraMark.Stop();
        heroMark.Stop();
        transition.Dispose();
        sound.Dispose();
    }

    public bool HasRunningProduct => runtimeStartTask != null || nativeRuntime.HasSession || runtimeExitPending;
    public bool LibraryMutationActive => libraryMutationActive;

    private async System.Threading.Tasks.Task ResumeOwnDownloads()
    {
        try { if (downloadQueue != null) await downloadQueue.ResumePolicyPaused(); }
        catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or InvalidOperationException)
        {
            if (!lifetime.IsCancellationRequested && librarySurface.Visibility == Visibility.Visible)
                librarySurface.DownloadsBusy();
        }
    }

    public async System.Threading.Tasks.Task<bool> ConfirmProductExit()
    {
        if (runtimeExitPending) return false;
        runtimeExitPending = true;
        try { return await CloseProductSession(); }
        finally { runtimeExitPending = false; }
    }

    private async Task<bool> CloseProductSession()
    {
        if (runtimeStartTask is { } starting)
        {
            runtimeStartCancel?.Cancel();
            try { await starting; } catch (OperationCanceledException) { }
        }
        if (!nativeRuntime.Running)
        {
            nativeRuntime.CheckExited();
            runtimeTimer.Stop();
            librarySurface.SetRuntime(false);
            sound.SetForeground(shellForeground);
            await ResumeOwnDownloads();
            return true;
        }
        var saveSupported = nativeRuntime.CanSaveAndExit;
        var close = new ContentDialog
        {
            XamlRoot = View.XamlRoot,
            Title = "Close this product?",
            Content = saveSupported ? "Save and exit asks the product to write a checkpoint." :
                "The product handles its own unsaved work.",
            PrimaryButtonText = saveSupported ? "Save and exit" : "Close product",
            SecondaryButtonText = saveSupported ? "Close product" : "",
            CloseButtonText = "Keep running"
        };
        var choice = await close.ShowAsync();
        if (choice == ContentDialogResult.None) return false;
        if (saveSupported && choice == ContentDialogResult.Primary)
        {
            librarySurface.ShowSession("Waiting for the product to save and exit…", false);
            bool confirmed;
            try { confirmed = await nativeRuntime.SaveAndExit(lifetime.Token); }
            catch (Exception error) when (error is System.IO.IOException or UnauthorizedAccessException or OperationCanceledException)
            {
                confirmed = false;
            }
            if (nativeRuntime.Running)
            {
                librarySurface.RuntimeExited("Save and exit was unconfirmed. The product is still running.");
                return false;
            }
            nativeRuntime.CheckExited();
            runtimeTimer.Stop();
            librarySurface.SetRuntime(false);
            librarySurface.RuntimeExited(confirmed ? "Product saved and exited. Quick Resume is available." :
                "Product exited. A new Quick Resume checkpoint could not be confirmed.");
            sound.SetForeground(shellForeground);
            await ResumeOwnDownloads();
            return true;
        }
        if (await nativeRuntime.RequestClose())
        {
            nativeRuntime.CheckExited();
            runtimeTimer.Stop();
            librarySurface.SetRuntime(false);
            librarySurface.RuntimeExited(nativeRuntime.ExitDiagnostic);
            sound.SetForeground(shellForeground);
            await ResumeOwnDownloads();
            return true;
        }
        var dialog = new ContentDialog
        {
            XamlRoot = View.XamlRoot,
            Title = "Force stop this product?",
            Content = new TextBlock { Text = "The product is still running. Force stop may lose unsaved work.",
                TextWrapping = TextWrapping.Wrap },
            PrimaryButtonText = "Force stop",
            CloseButtonText = "Keep running"
        };
        if (await dialog.ShowAsync() != ContentDialogResult.Primary) return false;
        nativeRuntime.Dispose();
        runtimeTimer.Stop();
        librarySurface.SetRuntime(false);
        librarySurface.RuntimeExited("Product was stopped.");
        sound.SetForeground(shellForeground);
        await ResumeOwnDownloads();
        return true;
    }

    public void SetForeground(bool foreground)
    {
        shellForeground = foreground;
        RefreshTaskCapsule();
        sound.SetForeground(foreground && !nativeRuntime.Running);
        if (foreground)
        {
            clock.Text = DateTimeOffset.Now.ToString("HH:mm");
            clockTimer.Start();
            UpdateMaterials();
        }
        else
        {
            clockTimer.Stop();
            UpdateDockCue();
            auraMark.SetMotion(false);
            heroMark.SetMotion(false);
            routeMark.SetMotion(false);
            if (transition.IsRunning) transition.Finish();
        }
    }
}
