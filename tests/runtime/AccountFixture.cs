using System;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using SysOne.ProjectOne;

internal sealed class AccountFixture : HttpMessageHandler
{
    private static readonly Uri Endpoint = new("https://sysone-launcher-staging.sysoneoff.workers.dev/api/v1/");
    private bool signedIn;

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
    {
        var origin = Endpoint.GetLeftPart(UriPartial.Authority);
        if (request.RequestUri == null || !Endpoint.IsBaseOf(request.RequestUri) ||
            string.Join("", request.Headers.GetValues("Origin")) != origin ||
            request.RequestUri.Query.Length != 0) throw new Exception("Invalid staging request");
        var body = request.Content == null ? "" : await request.Content.ReadAsStringAsync(token);
        var digest = PackageFormat.Digest(Encoding.ASCII.GetBytes("test"));
        if (signedIn && request.Method == HttpMethod.Get &&
            request.RequestUri.AbsolutePath == "/api/v1/packages/one/objects/" + digest)
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Encoding.ASCII.GetBytes("test")) };
        var response = (request.Method.Method, request.RequestUri.AbsolutePath) switch
        {
            ("GET", "/api/v1/me") => """{"profile":null,"mail":false,"password":true}""",
            ("POST", "/api/v1/auth/login") when body.Contains("user@example.invalid") => Login(),
            ("GET", "/api/v1/library") when signedIn => """{"items":[{"product":"one","name":"One","runtime":null}]}""",
            ("POST", "/api/v1/purchases") when signedIn && body.Contains("free-item") =>
                """{"product":"free-item","revision":1,"price":0}""",
            ("POST", "/api/v1/redeem") when signedIn && body.Contains("test-code") =>
                """{"effect":"discount","product":"one","kind":"percent","value":12}""",
            ("POST", "/api/v1/auth/logout") when signedIn => Logout(),
            _ => null
        };
        return response == null ? new HttpResponseMessage(HttpStatusCode.Unauthorized)
            : new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(response, Encoding.UTF8, "application/json") };
    }

    private string Login() { signedIn = true; return """{"authenticated":true}"""; }
    private string Logout() { signedIn = false; return """{"signedOut":true}"""; }

    internal static async Task Run()
    {
        try
        {
            using var invalid = new Account(new Uri("https://sysone.top/api/v1/"), new AccountFixture());
            throw new Exception("Production origin accepted in staging");
        }
        catch (ArgumentException) { }
        using var api = new Account(Endpoint, new AccountFixture());
        var me = await api.Me(default);
        if (me.Profile != null || me.Mail || !me.Password) throw new Exception("Unexpected guest capabilities");
        await api.SignIn("user@example.invalid", "fixture-only", default);
        var items = await api.Library(default);
        if (items.Length != 1 || items[0].Name != "One") throw new Exception("Library projection failed");
        var paced = 0;
        var bytes = await api.PackageObject("one", PackageFormat.Digest(Encoding.ASCII.GetBytes("test")), default,
            (count, token) => { paced += count; return Task.CompletedTask; });
        if (paced != 4 || Encoding.ASCII.GetString(bytes) != "test")
            throw new Exception("Account object body bypassed the download budget");
        var product = new Product("free-item", "Free", "GAME", "", "Browser", 1, true);
        await api.ClaimFree(product, default);
        try
        {
            await api.ClaimFree(product with { Free = false }, default);
            throw new Exception("Paid claim accepted");
        }
        catch (ArgumentException) { }
        var offer = await api.Redeem("test-code", default);
        if (offer.Effect != "discount" || offer.Value != 12) throw new Exception("Unexpected discount result");
        await api.SignOut(default);
        try
        {
            await api.Library(default);
            throw new Exception("Signed-out library request accepted");
        }
        catch (HttpRequestException e) when (e.StatusCode == HttpStatusCode.Unauthorized) { }
    }
}
