#nullable enable
using System;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

internal sealed record Profile(string Name);
internal sealed record Identity(Profile? Profile, bool Mail, bool Password);
internal sealed record OwnedProduct(string Product, string Name, string? Runtime);
internal sealed record LibraryResponse(OwnedProduct[] Items);
internal sealed record Receipt(string Product, int Revision, long? Price);
internal sealed record Redemption(string Effect, string Product, string Kind, long? Value);

internal sealed class Account : IDisposable
{
    private readonly Uri endpoint;
    private readonly CookieContainer cookies = new();
    private readonly HttpClient http;

    internal Account(Uri endpoint, HttpMessageHandler? transport = null)
    {
        if (endpoint.Scheme != Uri.UriSchemeHttps || endpoint.UserInfo.Length != 0 ||
            !endpoint.IsDefaultPort || endpoint.PathAndQuery != "/api/v1/" ||
            endpoint.Fragment.Length != 0 || endpoint.Host != "sysone-launcher-staging.sysoneoff.workers.dev")
            throw new ArgumentException("Expected the isolated staging API.", nameof(endpoint));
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
