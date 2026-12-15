using System;
using System.Linq;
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

    private async Task<bool> Login(Identity methods)
    {
        if (!methods.Mail && !methods.Password)
        {
            await Prompt("Staging account", Message("Email and password sign-in are unavailable on this server."));
            return false;
        }

        var email = new TextBox { Header = "Test account email", MaxLength = 254 };
        var password = new PasswordBox { Header = "Staging password", MaxLength = 256 };
        var fields = new StackPanel { Spacing = 12 };
        fields.Children.Add(Message("Use a staging account only. Email verification can create a new test account."));
        fields.Children.Add(email);
        if (methods.Password) fields.Children.Add(password);
        var result = await Prompt("Sign in to staging", fields,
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
                    if (await Prompt(claim.Name, Message("Add this free product to your staging library?"),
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
                    _ => "Staging request unavailable. Reopen Library to check your account before retrying."
                };
            await Prompt("Library", Message(message));
        }
    }
}
