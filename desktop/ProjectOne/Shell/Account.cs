#nullable enable
using System;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

internal sealed record Profile(string Id, string Name);
internal sealed record Identity(Profile? Profile, bool Mail, bool Password, string[]? Oauth = null);
internal sealed record DesktopAuthStart(string Request, string Code, int ExpiresIn);
internal sealed record DesktopAuthResult(bool Pending = false, bool Authenticated = false);
internal sealed record OwnedProduct(string Product, string Name, string? Runtime);
internal sealed record LibraryResponse(OwnedProduct[] Items);
internal sealed record Receipt(string Product, int Revision, long? Price);
internal sealed record Redemption(string Effect, string Product, string Kind, long? Value);
internal sealed record AchievementAccepted(bool Accepted);
internal sealed record AchievementItem(string ProductName, string Title, string? Description,
    bool Hidden, int Target, int Progress, int Xp, string? Unlocked);
internal sealed record AchievementSummary(long Total, long Unlocked, long Xp);
internal sealed record AchievementPage(AchievementItem[] Items, AchievementSummary Summary, int? Next);

internal sealed class Account : IDisposable
{
    private readonly Uri endpoint;
    private readonly CookieContainer cookies = new();
    private readonly HttpClient http;

    internal Account(Uri endpoint, HttpMessageHandler? transport = null)
    {
        NativeDeployment.Current.RequireEndpoint(endpoint);
        this.endpoint = endpoint;
        http = new HttpClient(transport ?? new HttpClientHandler
        {
            CookieContainer = cookies,
            AllowAutoRedirect = false
        })
        {
            BaseAddress = endpoint,
            MaxResponseContentBufferSize = 4 * 1024 * 1024,
            Timeout = TimeSpan.FromSeconds(15)
        };
        http.DefaultRequestHeaders.Add("Origin", endpoint.GetLeftPart(UriPartial.Authority));
    }

    private async Task<T> Request<T>(string route, object? payload, CancellationToken token) where T : class
    {
        using var request = new HttpRequestMessage(payload == null ? HttpMethod.Get : HttpMethod.Post, route);
        if (payload != null) request.Content = JsonContent.Create(payload);
        using var response = await http.SendAsync(request, token).ConfigureAwait(false);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<T>(cancellationToken: token).ConfigureAwait(false)
            ?? throw new JsonException();
    }

    public Task<Identity> Me(CancellationToken token) => Request<Identity>("me", null, token);

    public async Task<OwnedProduct[]> Library(CancellationToken token)
    {
        var library = await Request<LibraryResponse>("library", null, token).ConfigureAwait(false);
        if (library.Items == null || library.Items.Any(p => p == null || string.IsNullOrWhiteSpace(p.Name)))
            throw new JsonException();
        return library.Items;
    }

    public async Task<Envelope> PackageEnvelope(string product, CancellationToken token)
    {
        if (!PackageFormat.Id(product)) throw new ArgumentException("Invalid product ID.", nameof(product));
        async Task<byte[]?> Read(string route, bool optional)
        {
            using var response = await http.GetAsync(route, token).ConfigureAwait(false);
            if (optional && response.StatusCode == HttpStatusCode.NotFound) return null;
            response.EnsureSuccessStatusCode();
            if (response.Content.Headers.ContentLength > 2_000_000) throw new JsonException();
            var bytes = await response.Content.ReadAsByteArrayAsync(token).ConfigureAwait(false);
            if (bytes.Length > 2_000_000) throw new JsonException();
            return bytes;
        }
        var bytes = await Read("distribution/" + product, true).ConfigureAwait(false)
            ?? await Read("packages/" + product, false).ConfigureAwait(false);
        var envelope = PackageFormat.Parse<Envelope>(bytes!);
        if (string.IsNullOrWhiteSpace(envelope.account)) throw new JsonException();
        return envelope;
    }

    public async Task<byte[]> PackageObject(string product, string hash, CancellationToken token,
        Func<int, CancellationToken, Task>? pace = null)
    {
        if (!PackageFormat.Id(product) || hash.Length != 64 ||
            hash.Any(c => c is not (>= '0' and <= '9' or >= 'a' and <= 'f')))
            throw new ArgumentException("Invalid package object.");
        using var response = await http.GetAsync("packages/" + product + "/objects/" + hash,
            HttpCompletionOption.ResponseHeadersRead, token).ConfigureAwait(false);
        response.EnsureSuccessStatusCode();
        const int limit = 1_048_576;
        if (response.Content.Headers.ContentLength > limit) throw new JsonException();
        using var stream = await response.Content.ReadAsStreamAsync(token).ConfigureAwait(false);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(http.Timeout);
        using var output = new MemoryStream();
        var buffer = new byte[65536];
        int read;
        while ((read = await stream.ReadAsync(buffer, timeout.Token).ConfigureAwait(false)) > 0)
        {
            if (output.Length + read > limit) throw new JsonException();
            if (pace != null) await pace(read, timeout.Token).ConfigureAwait(false);
            output.Write(buffer, 0, read);
        }
        return output.ToArray();
    }

    public async Task<byte[]> DistributionKey(string product, string account, string digest, CancellationToken token)
    {
        if (!PackageFormat.Id(product) || digest.Length != 64 ||
            digest.Any(c => c is not (>= '0' and <= '9' or >= 'a' and <= 'f')))
            throw new ArgumentException("Invalid distribution request.");
        using var response = await http.PostAsJsonAsync("distribution-key/" + product, new { digest }, token).ConfigureAwait(false);
        response.EnsureSuccessStatusCode();
        if (response.Content.Headers.ContentLength > 4096) throw new JsonException();
        var bytes = await response.Content.ReadAsByteArrayAsync(token).ConfigureAwait(false);
        if (bytes.Length > 4096) throw new JsonException();
        using var document = JsonDocument.Parse(bytes);
        var root = document.RootElement;
        if (root.GetProperty("account").GetString() != account || root.GetProperty("digest").GetString() != digest)
            throw new JsonException();
        var hex = root.GetProperty("contentKey").GetString();
        if (hex is null || hex.Length != 128 || hex.Any(c => c is not (>= '0' and <= '9' or >= 'a' and <= 'f')))
            throw new JsonException();
        return Convert.FromHexString(hex);
    }

    private async Task<byte[]> SmallPost(string route, object payload, CancellationToken token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, route) { Content = JsonContent.Create(payload) };
        using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, token).ConfigureAwait(false);
        response.EnsureSuccessStatusCode();
        if (response.Content.Headers.ContentLength > 4096) throw new InvalidDataException("SDK response is too large.");
        await using var input = await response.Content.ReadAsStreamAsync(token).ConfigureAwait(false);
        using var buffer = new MemoryStream();
        var block = new byte[1024];
        int read;
        while ((read = await input.ReadAsync(block, token).ConfigureAwait(false)) > 0)
        {
            if (buffer.Length + read > 4096) throw new InvalidDataException("SDK response is too large.");
            buffer.Write(block, 0, read);
        }
        return buffer.ToArray();
    }

    public async Task<bool> ReportAchievement(string product, string accountId, string achievement,
        long progress, CancellationToken token)
    {
        var response = await SmallPost("game-achievements/report", new { product, account = accountId,
            achievement, progress }, token).ConfigureAwait(false);
        return JsonSerializer.Deserialize<AchievementAccepted>(response, new JsonSerializerOptions(JsonSerializerDefaults.Web))?.Accepted == true;
    }

    public async Task<AchievementPage> Achievements(int offset, CancellationToken token)
    {
        var page = await Request<AchievementPage>("game-achievements?offset=" +
            offset.ToString(System.Globalization.CultureInfo.InvariantCulture), null, token).ConfigureAwait(false);
        if (page.Items == null || page.Items.Length > 40 || page.Summary == null ||
            page.Summary.Total < 0 || page.Summary.Unlocked < 0 || page.Summary.Unlocked > page.Summary.Total ||
            page.Summary.Xp < 0 || (page.Next.HasValue && (page.Next != offset + 40 || page.Next > 1_000_000)) ||
            page.Items.Any(item => item == null || string.IsNullOrWhiteSpace(item.Title) ||
                string.IsNullOrWhiteSpace(item.ProductName) || item.Progress < 0 || item.Target < item.Progress || item.Xp < 0))
            throw new JsonException();
        return page;
    }

    public async Task<SdkGameIntegration?> GameIntegration(string product, string accountId, CancellationToken token)
    {
        var response = await SmallPost("multiplayer/integration", new { product, account = accountId }, token)
            .ConfigureAwait(false);
        var integration = PackageFormat.Parse<SdkGameIntegration>(response);
        return integration?.Valid(product) == true ? integration : null;
    }

    public async Task<SdkSaveTicket?> SaveTicket(string product, string accountId, SdkRequest sdk,
        CancellationToken token)
    {
        var response = await SmallPost("game-saves/ticket", new { product, account = accountId,
            operation = sdk.operation, slot = sdk.slot, @base = sdk.baseVersion, version = sdk.version,
            size = sdk.size, digest = sdk.digest }, token).ConfigureAwait(false);
        var ticket = PackageFormat.Parse<SdkSaveTicket>(response);
        if (ticket?.missing == true && sdk.operation == "download") return ticket;
        if (ticket == null) return null;
        if (ticket.size < 1 || ticket.size > 16_777_216 || !PackageFormat.Id(ticket.version) ||
            ticket.digest is null || ticket.digest.Length != 64 ||
            ticket.digest.Any(c => c is not (>= '0' and <= '9' or >= 'a' and <= 'f')) ||
            ticket.ticket is null || !System.Text.RegularExpressions.Regex.IsMatch(ticket.ticket, @"\A[A-Za-z0-9_-]{32}\z") ||
            !Uri.TryCreate(ticket.url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps ||
            !uri.IsDefaultPort || uri.AbsolutePath != "/v1/save" || uri.UserInfo.Length != 0 ||
            uri.Query.Length != 0 || uri.Fragment.Length != 0 || ticket.expires <= DateTimeOffset.UtcNow.ToUnixTimeSeconds())
            return null;
        if (sdk.operation == "upload" && (ticket.digest != sdk.digest || ticket.size != sdk.size ||
            ticket.baseVersion != sdk.baseVersion)) return null;
        if (sdk.operation == "download" && !string.IsNullOrEmpty(sdk.version) && ticket.version != sdk.version)
            return null;
        return ticket;
    }

    internal async Task<DesktopAuthStart> StartBrowserSignIn(string provider, string verifier, CancellationToken token)
    {
        if (!NativeDeployment.Current.IsStable || provider is not ("google" or "epic") || !Regex.IsMatch(verifier, @"\A[a-f0-9]{64}\z")) throw new InvalidOperationException("Browser sign-in is unavailable.");
        var challenge = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(verifier))).ToLowerInvariant();
        var result = await Request<DesktopAuthStart>("auth/desktop/start", new { provider, challenge }, token).ConfigureAwait(false);
        if (result.Request == null || !Regex.IsMatch(result.Request, @"\A[A-Za-z0-9_-]{32}\z") || result.Code == null || !Regex.IsMatch(result.Code, @"\A[A-F0-9]{8}\z") || result.ExpiresIn != 600) throw new JsonException();
        return result;
    }
    internal Task<DesktopAuthResult> PollBrowserSignIn(string request, string verifier, CancellationToken token) =>
        Request<DesktopAuthResult>("auth/desktop/redeem", new { request, verifier }, token);
    internal async Task CancelBrowserSignIn(string request, string verifier, CancellationToken token) =>
        _ = await Request<object>("auth/desktop/cancel", new { request, verifier }, token).ConfigureAwait(false);

    public async Task SendCode(string email, CancellationToken token) =>
        _ = await Request<object>("auth/email", new { email }, token).ConfigureAwait(false);

    public async Task SignIn(string email, string password, CancellationToken token) =>
        _ = await Request<object>("auth/login", new { email, password }, token).ConfigureAwait(false);

    public async Task Verify(string code, CancellationToken token) =>
        _ = await Request<object>("auth/verify", new { code }, token).ConfigureAwait(false);

    public async Task ClaimFree(Product product, CancellationToken token)
    {
        if (product.Free != true || product.Revision <= 0) throw new ArgumentException("Free revision required.");
        var receipt = await Request<Receipt>("purchases", new
        {
            product = product.ProductId, revision = product.Revision, key = Guid.NewGuid().ToString("N")
        }, token).ConfigureAwait(false);
        if (receipt.Product != product.ProductId || receipt.Revision != product.Revision || receipt.Price != 0)
            throw new JsonException();
    }

    public Task<Redemption> Redeem(string code, CancellationToken token) =>
        Request<Redemption>("redeem", new { code }, token);

    public async Task SignOut(CancellationToken token)
    {
        try { await Request<object>("auth/logout", new { }, token).ConfigureAwait(false); }
        finally { Forget(); }
    }

    private void Forget()
    {
        foreach (Cookie cookie in cookies.GetCookies(endpoint)) cookie.Expired = true;
    }

    public void Dispose()
    {
        http.Dispose();
        Forget();
    }
}
