using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.Web.WebView2.Core;
using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

// A separate product window and profile. Only files from the signed installed payload are reachable.
internal sealed class NativeWebRuntime : IDisposable
{
    private Window? window;
    private InstalledLaunch? launch;
    private bool closing;
    private bool confirming;
    public bool Running => window != null;
    public string? ExitDiagnostic { get; private set; }

    public async Task Start(InstalledLaunch prepared, CancellationToken token)
    {
        if (window != null) throw new InvalidOperationException("A web product is already running.");
        ExitDiagnostic = null;
        var web = new WebView2();
        var panel = new Grid();
        panel.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        panel.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
        var bar = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 12, Padding = new Thickness(12) };
        bar.Children.Add(new TextBlock { Text = prepared.Product + " · SysOne", VerticalAlignment = VerticalAlignment.Center });
        var close = new Button { Content = "Close product" };
        close.IsEnabled = false;
        bar.Children.Add(close);
        panel.Children.Add(bar);
        Grid.SetRow(web, 1);
        panel.Children.Add(web);
        var candidate = new Window { Title = prepared.Product + " · SysOne", Content = panel };
        var ownershipTransferred = false;
        try
        {
            var profile = Path.Combine(NativePackages.AccountFolder(prepared.Account), "WebProducts", prepared.Product);
            NativePackages.NoReparse(profile);
            var environment = await CoreWebView2Environment.CreateWithOptionsAsync(null, profile,
                new CoreWebView2EnvironmentOptions());
            token.ThrowIfCancellationRequested();
            await web.EnsureCoreWebView2Async(environment);
            token.ThrowIfCancellationRequested();
            var core = web.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            await core.AddScriptToExecuteOnDocumentCreatedAsync(WebProductContext.Script(
                prepared.Product, prepared.Version, Guid.NewGuid().ToString("N")));
            token.ThrowIfCancellationRequested();
            core.SetVirtualHostNameToFolderMapping("product.sysone.invalid", prepared.Payload,
                CoreWebView2HostResourceAccessKind.DenyCors);
            static bool Local(string value) => Uri.TryCreate(value, UriKind.Absolute, out var uri) &&
                uri.GetLeftPart(UriPartial.Authority) == WebProductContext.Origin;
            core.NavigationStarting += (_, e) => { if (!Local(e.Uri)) e.Cancel = true; };
            core.FrameNavigationStarting += (_, e) => { if (!Local(e.Uri)) e.Cancel = true; };
            core.NewWindowRequested += (_, e) => e.Handled = true;
            core.DownloadStarting += (_, e) => e.Cancel = true;
            core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All,
                CoreWebView2WebResourceRequestSourceKinds.All);
            core.WebResourceRequested += (_, e) =>
            {
                if (!Local(e.Request.Uri))
                    e.Response = environment.CreateWebResourceResponse(null, 403, "Denied", "");
            };
            var ready = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            core.ProcessFailed += (_, _) => candidate.DispatcherQueue.TryEnqueue(() =>
            {
                ready.TrySetResult(false);
                if (window == candidate)
                {
                    ExitDiagnostic = "Web runtime process failed. Reopen the product from Library; unsaved work may be lost.";
                    CloseConfirmed();
                }
            });
            var relative = Path.GetRelativePath(prepared.Payload, prepared.Entry).Replace('\\', '/');
            if (relative.StartsWith("../", StringComparison.Ordinal) || relative == ".." || Path.IsPathRooted(relative))
                throw new InvalidDataException("Invalid web entry.");
            var path = string.Join("/", relative.Split('/').Select(Uri.EscapeDataString));
            candidate.AppWindow.Closing += (sender, e) =>
            {
                if (closing) return;
                e.Cancel = true;
                if (close.IsEnabled) _ = ConfirmClose();
                else candidate.DispatcherQueue.TryEnqueue(() => CloseConfirmed());
            };
            async Task ConfirmClose()
            {
                if (closing || confirming) return;
                confirming = true;
                try
                {
                    var dialog = new ContentDialog
                    {
                        XamlRoot = panel.XamlRoot,
                        Title = "Close product?",
                        Content = "Unsaved work in this product may be lost.",
                        PrimaryButtonText = "Close",
                        CloseButtonText = "Keep running"
                    };
                    if (await dialog.ShowAsync() == ContentDialogResult.Primary) CloseConfirmed();
                }
                finally { confirming = false; }
            }
            close.Click += (_, _) => _ = ConfirmClose();
            candidate.Closed += (_, _) =>
            {
                ready.TrySetResult(false);
                window = null;
                try { web.Close(); }
                finally
                {
                    launch?.Dispose();
                    launch = null;
                }
            };
            window = candidate;
            launch = prepared;
            ownershipTransferred = true;
            candidate.Activate();
            void NavigationCompleted(CoreWebView2 _, CoreWebView2NavigationCompletedEventArgs e)
            {
                ready.TrySetResult(e.IsSuccess);
            }
            core.NavigationCompleted += NavigationCompleted;
            try
            {
                core.Navigate(WebProductContext.Origin + "/" + path);
                if (!await ready.Task.WaitAsync(TimeSpan.FromSeconds(25), token))
                    throw new InvalidOperationException("The installed web entry did not load.");
            }
            finally
            {
                if (window == candidate) core.NavigationCompleted -= NavigationCompleted;
            }
            if (window != candidate) throw new InvalidOperationException("The web runtime closed during startup.");
            close.IsEnabled = true;
            ProductTools.AddCaptureControls(candidate, bar, prepared, () => window == candidate, async () =>
            {
                if (web.ActualWidth * web.ActualHeight * Math.Pow(panel.XamlRoot.RasterizationScale, 2) > 8_400_000)
                    throw new InvalidOperationException("Reduce the window size before capturing.");
                using var stream = new Windows.Storage.Streams.InMemoryRandomAccessStream();
                await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
                return await ProductTools.ReadPng(stream);
            });
        }
        catch
        {
            if (ownershipTransferred) Dispose();
            else
            {
                try { web.Close(); candidate.Close(); }
                finally { prepared.Dispose(); }
            }
            throw;
        }
    }

    public void Activate() => ProductTools.Restore(window);

    public bool CloseConfirmed()
    {
        closing = true;
        window?.Close();
        return !Running;
    }

    public void Dispose()
    {
        CloseConfirmed();
        window = null;
        launch?.Dispose();
        launch = null;
    }
}
