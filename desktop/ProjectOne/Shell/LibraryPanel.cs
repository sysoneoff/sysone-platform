using System;
using System.Linq;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace SysOne.ProjectOne;

internal sealed class LibraryPanel(Account account, FrameworkElement root, CancellationToken token, SoundEngine sound, Func<Task<bool>> prepareSignOut)
{
    private async Task<ContentDialogResult> Prompt(string title, FrameworkElement content,
        string primary = "", string secondary = "")
    {
        token.ThrowIfCancellationRequested();
        var dialog = new ContentDialog
        {
            XamlRoot = root.XamlRoot,
            Title = title,
            Content = content,
            PrimaryButtonText = primary,
            SecondaryButtonText = secondary,
            CloseButtonText = "Close"
        };
        var result = await dialog.ShowAsync();
        token.ThrowIfCancellationRequested();
        return result;
    }

    private static TextBlock Message(string text) =>
        new() { Text = text, TextWrapping = TextWrapping.Wrap };

    private async Task<bool> BrowserLogin(string provider)
    {
        var verifier = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        var start = await account.StartBrowserSignIn(provider, verifier, token);
        var status = Message("Complete sign-in in your browser, then confirm this code: " + start.Code);
        var dialog = new ContentDialog { XamlRoot = root.XamlRoot, Title = "Sign in with " + (provider == "google" ? "Google" : "Epic Games"), Content = status, CloseButtonText = "Cancel" };
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
        deadline.CancelAfter(TimeSpan.FromSeconds(start.ExpiresIn));
        bool completed = false;
        try
        {
            Process.Start(new ProcessStartInfo("https://sysone.top/api/auth/" + provider + "?desktop=" + Uri.EscapeDataString(start.Request)) { UseShellExecute = true });
            var pendingDialog = dialog.ShowAsync();
            try
            {
                while (pendingDialog.Status == Windows.Foundation.AsyncStatus.Started && !deadline.IsCancellationRequested)
                {
                    await Task.Delay(TimeSpan.FromSeconds(5), deadline.Token);
                    if (pendingDialog.Status != Windows.Foundation.AsyncStatus.Started) break;
                    var result = await account.PollBrowserSignIn(start.Request, verifier, deadline.Token);
                    if (result.Authenticated) { completed = true; break; }
                    if (!result.Pending) throw new JsonException();
                }
            }
            finally
            {
                if (pendingDialog.Status == Windows.Foundation.AsyncStatus.Started) dialog.Hide();
                await pendingDialog;
            }
            return completed;
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested) { return false; }
        catch (System.ComponentModel.Win32Exception) { await Prompt("Sign in", Message("Could not open the system browser. Please check your default browser and retry.")); return false; }
        finally
        {
            if (!completed)
            {
                using var cancel = new CancellationTokenSource(TimeSpan.FromSeconds(5));
                try { await account.CancelBrowserSignIn(start.Request, verifier, cancel.Token); } catch (Exception) { }
            }
        }
    }

    private async Task<bool> Login(Identity methods)
    {
        bool stable = NativeDeployment.Current.IsStable;
        var providers = stable ? (methods.Oauth ?? Array.Empty<string>()).Where(p => p is "google" or "epic").Distinct().ToArray() : Array.Empty<string>();
        if (providers.Length > 0)
        {
            var options = new ComboBox { Header = "Sign-in method", HorizontalAlignment = HorizontalAlignment.Stretch };
            foreach (var provider in providers) options.Items.Add(provider == "google" ? "Google" : "Epic Games");
            if (methods.Mail || methods.Password) options.Items.Add("Email");
            options.SelectedIndex = 0;
            if (await Prompt("SysOne account", options, "Continue") != ContentDialogResult.Primary) return false;
            if (options.SelectedIndex >= 0 && options.SelectedIndex < providers.Length) return await BrowserLogin(providers[options.SelectedIndex]);
        }
        if (!methods.Mail && !methods.Password)
        {
            await Prompt(stable ? "SysOne account" : "Staging account", Message(stable ? "No supported sign-in method is available on this server." : "Email and password sign-in are unavailable on this server. Production credentials must not be entered in staging."));
            return false;
        }

        var email = new TextBox { Header = stable ? "Account email" : "Test account email", MaxLength = 254 };
        var password = new PasswordBox { Header = stable ? "Password" : "Staging password", MaxLength = 256 };
        var fields = new StackPanel { Spacing = 12 };
        fields.Children.Add(Message(stable ? "Use your SysOne account. Email verification may create a new account." : "Use a staging account only. Email verification can create a new test account."));
        fields.Children.Add(email);
        if (methods.Password) fields.Children.Add(password);
        var result = await Prompt(stable ? "Sign in to SysOne" : "Sign in to staging", fields,
            methods.Password ? "Sign in" : "Email code", methods.Password && methods.Mail ? "Email code" : "");
        if (result == ContentDialogResult.None || string.IsNullOrWhiteSpace(email.Text)) return false;
        if (methods.Password && result == ContentDialogResult.Primary)
        {
            try { await account.SignIn(email.Text.Trim(), password.Password, token); }
            finally { password.Password = ""; }
        }
        else
        {
            password.Password = "";
            await account.SendCode(email.Text.Trim(), token);
            var proof = new PasswordBox { Header = "Verification code from your email", MaxLength = 100 };
            if (await Prompt("Verify email", proof, "Verify") != ContentDialogResult.Primary) return false;
            try { await account.Verify(proof.Password.Trim(), token); }
            finally { proof.Password = ""; }
        }
        return true;
    }

    public Task<bool> AuthenticateAsync(Identity methods) => Login(methods);
    public Task<bool> AuthenticateProviderAsync(Identity methods, string provider) =>
        NativeDeployment.Current.IsStable && (provider is "google" or "epic") &&
        (methods.Oauth ?? Array.Empty<string>()).Contains(provider, StringComparer.Ordinal)
            ? BrowserLogin(provider) : Task.FromResult(false);

    public async Task Open(Product? claim = null)
    {
        var signingOut = false;
        try
        {
            var identity = await account.Me(token);
            if (identity.Profile == null)
            {
                if (!await Login(identity)) return;
                identity = await account.Me(token);
            }
            if (identity.Profile == null) throw new JsonException();
            if (claim != null)
            {
                var existing = await account.Library(token);
                if (!existing.Any(p => p.Product == claim.ProductId))
                {
                    if (await Prompt(claim.Name, Message(NativeDeployment.Current.IsStable ? "Add this free product to your library?" : "Add this free product to your staging library?"),
                        "Add to Library") != ContentDialogResult.Primary) return;
                    await account.ClaimFree(claim, token);
                    sound.Play(Cue.Notification);
                }
            }
            while (!token.IsCancellationRequested)
            {
                var items = await account.Library(token);
                FrameworkElement content = items.Length == 0
                    ? Message("Your library is empty.")
                    : new ListView
                    {
                        MaxHeight = 340,
                        SelectionMode = ListViewSelectionMode.None,
                        ItemsSource = items.Select(p => p.Name + " · " + (p.Runtime ?? "Unavailable")).ToArray()
                    };
                var result = await Prompt("Library · " + identity.Profile.Name, content, "Redeem Code", "Sign out");
                if (result == ContentDialogResult.None) return;
                if (result == ContentDialogResult.Secondary)
                {
                    if (!await prepareSignOut())
                    {
                        await Prompt("Switch account", Message("Close the active product or finish the library operation before signing out."));
                        return;
                    }
                    signingOut = true;
                    await account.SignOut(token);
                    return;
                }
                var field = new PasswordBox { Header = "Product Key or Discount Key", MaxLength = 80 };
                if (await Prompt("Redeem Code", field, "Redeem") != ContentDialogResult.Primary) continue;
                Redemption redemption;
                try { redemption = await account.Redeem(field.Password, token); }
                finally { field.Password = ""; }
                var message = redemption.Effect switch
                {
                    "entitlement" => "Added to your library.",
                    "discount" => "Discount reserved. Payments are disabled. No license was granted.",
                    _ => throw new JsonException()
                };
                if (redemption.Effect == "entitlement") sound.Play(Cue.Notification);
                await Prompt(redemption.Product, Message(message));
            }
        }
        catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException)
        {
            if (token.IsCancellationRequested) return;
            sound.Play(Cue.Error);
            var message = signingOut ? "Local session cleared. Server sign-out could not be confirmed."
                : (error as HttpRequestException)?.StatusCode switch
                {
                    HttpStatusCode.Unauthorized => "Sign-in failed or your session expired.",
                    HttpStatusCode.Conflict => "The request could not be completed. Check your code and library.",
                    HttpStatusCode.TooManyRequests => "Too many requests. Try again later.",
                    _ => "Request unavailable. Reopen Library to check your account before retrying."
                };
            await Prompt("Library", Message(message));
        }
    }
}
