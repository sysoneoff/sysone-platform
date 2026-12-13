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
    public bool Running => window != null;

    public async Task Start(InstalledLaunch prepared, CancellationToken token)
    {
        if (window != null) throw new InvalidOperationException("A web product is already running.");
        var web = new WebView2();
        var panel = new Grid();
        panel.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        panel.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
        var bar = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 12, Padding = new Thickness(12) };
        bar.Children.Add(new TextBlock { Text = prepared.Product + " · SysOne", VerticalAlignment = VerticalAlignment.Center });
        var close = new Button { Content = "Close product" };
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
            var origin = "https://product.sysone.invalid";
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.SetVirtualHostNameToFolderMapping("product.sysone.invalid", prepared.Payload,
                CoreWebView2HostResourceAccessKind.DenyCors);
            static bool Local(string value) => Uri.TryCreate(value, UriKind.Absolute, out var uri) &&
                uri.GetLeftPart(UriPartial.Authority) == "https://product.sysone.invalid";
            core.NavigationStarting += (_, e) => { if (!Local(e.Uri)) e.Cancel = true; };
            core.FrameNavigationStarting += (_, e) => { if (!Local(e.Uri)) e.Cancel = true; };
            core.NewWindowRequested += (_, e) => e.Handled = true;
            core.DownloadStarting += (_, e) => e.Cancel = true;
            core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (_, e) =>
            {
                if (!Local(e.Request.Uri))
                    e.Response = environment.CreateWebResourceResponse(null, 403, "Denied", "");
            };
            core.ProcessFailed += (_, _) => candidate.DispatcherQueue.TryEnqueue(() => candidate.Close());
            var relative = Path.GetRelativePath(prepared.Payload, prepared.Entry).Replace('\\', '/');
            if (relative.StartsWith("../", StringComparison.Ordinal) || relative == ".." || Path.IsPathRooted(relative))
                throw new InvalidDataException("Invalid web entry.");
            var path = string.Join("/", relative.Split('/').Select(Uri.EscapeDataString));
            candidate.AppWindow.Closing += (sender, e) =>
            {
                if (closing) return;
                e.Cancel = true;
                _ = ConfirmClose();
            };
            async Task ConfirmClose()
            {
                if (closing) return;
                closing = true;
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
                    if (await dialog.ShowAsync() == ContentDialogResult.Primary) candidate.Close();
                }
                finally { closing = false; }
            }
            close.Click += (_, _) => candidate.Close();
            candidate.Closed += (_, _) =>
            {
                window = null;
                launch?.Dispose();
                launch = null;
            };
            window = candidate;
            launch = prepared;
            ownershipTransferred = true;
            candidate.Activate();
            core.Navigate(origin + "/" + path);
        }
        catch
        {
            if (ownershipTransferred) Dispose();
            else prepared.Dispose();
            throw;
        }
    }

    public void Dispose()
    {
        closing = true;
        window?.Close();
        window = null;
        launch?.Dispose();
        launch = null;
    }
}
