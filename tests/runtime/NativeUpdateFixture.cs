using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using SysOne.ProjectOne;

internal static class NativeUpdateFixture
{
    public static async Task Run()
    {
        const long now = 1800000000;
        using var key = RSA.Create(3072);
        using var other = RSA.Create(3072);
        using var weak = RSA.Create(2048);
        PublicKey Public(RSA rsa)
        {
            var p = rsa.ExportParameters(false);
            return new PublicKey { modulus = Convert.ToBase64String(p.Modulus), exponent = Convert.ToBase64String(p.Exponent) };
        }
        var trust = Public(key);
        NativeRelease Release(string version = "1.1.200", long issued = now - 60, long expires = now + 600) =>
            new NativeRelease { schema = 1, channel = "stable", version = version, repository = "sysoneoff/sysone-platform",
                bytes = 123456, sha256 = new string('a', 64), issued = issued, expires = expires };
        byte[] Sign(NativeRelease release, RSA rsa)
        {
            var raw = PackageFormat.Serialize(release);
            return PackageFormat.Serialize(new Envelope { manifest = Convert.ToBase64String(raw),
                signature = Convert.ToBase64String(rsa.SignData(raw, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1)) });
        }
        var installed = new Version(1, 1, 199, 0);
        NativeRelease Verify(byte[] bytes, PublicKey publicKey = null) =>
            NativeUpdate.VerifyMetadata(bytes, publicKey ?? trust, installed, now);
        void Check(bool condition) { if (!condition) throw new InvalidOperationException("Update fixture assertion failed."); }
        void Reject(Action body)
        {
            try { body(); }
            catch (Exception e) when (e is InvalidDataException or CryptographicException or FormatException or System.Runtime.Serialization.SerializationException) { return; }
            throw new InvalidOperationException("Unsafe signed update accepted.");
        }
        Check(Verify(Sign(Release(), key))?.version == "1.1.200");
        Check(Verify(Sign(Release("1.1.199"), key)) == null);
        Check(Verify(Sign(Release("1.1.198"), key)) == null);
        Reject(() => Verify(Sign(Release(), other)));
        Reject(() => Verify(Sign(Release(), weak), Public(weak)));
        Reject(() => Verify(Sign(Release(expires: now), key)));
        Reject(() => Verify(Sign(Release(issued: now + 301, expires: now + 600), key)));
        Reject(() => Verify(Sign(Release(expires: now + 31 * 86400), key)));
        Reject(() => Verify(Sign(Release("01.1.200"), key)));
        var invalid = Release(); invalid.bytes = 512L * 1024 * 1024 + 1;
        Reject(() => Verify(Sign(invalid, key)));
        invalid = Release(); invalid.channel = "beta"; Reject(() => Verify(Sign(invalid, key)));
        invalid = Release(); invalid.sha256 = "bad"; Reject(() => Verify(Sign(invalid, key)));
        var altered = PackageFormat.Parse<Envelope>(Sign(Release(), key));
        altered.manifest = Convert.ToBase64String(PackageFormat.Serialize(Release("1.1.201")));
        Reject(() => Verify(PackageFormat.Serialize(altered)));
        Reject(() => Verify(new byte[16385]));
        using var goodContent = new ByteArrayContent(Sign(Release(), key));
        Check(Verify(await NativeUpdate.ReadMetadata(goodContent, CancellationToken.None))?.version == "1.1.200");
        using var oversized = new StreamContent(new MemoryStream(new byte[16385]));
        try { await NativeUpdate.ReadMetadata(oversized, CancellationToken.None); throw new InvalidOperationException("Oversized response accepted."); }
        catch (InvalidDataException) { }
        using var cancelled = new CancellationTokenSource(); cancelled.Cancel();
        using var cancelledContent = new StreamContent(new MemoryStream(new byte[4096]));
        try { await NativeUpdate.ReadMetadata(cancelledContent, cancelled.Token); throw new InvalidOperationException("Cancelled response accepted."); }
        catch (OperationCanceledException) { }

        var payload = Encoding.UTF8.GetBytes("installer fixture, never executed");
        var offer = Release(); offer.bytes = payload.Length; offer.sha256 = PackageFormat.Digest(payload);
        var signed = Verify(Sign(offer, key));
        Check(signed != null);
        var root = Directory.CreateTempSubdirectory("sysone-update-download-");
        try
        {
            async Task<string> Download(string name, HttpMessageHandler handler) =>
                await NativeUpdate.DownloadVerified(signed, Path.Combine(root.FullName, name),
                    installed, CancellationToken.None, handler, () => now);
            async Task Refuse(string name, HttpMessageHandler handler)
            {
                try { await Download(name, handler); throw new InvalidOperationException("Unsafe installer accepted."); }
                catch (Exception e) when (e is InvalidDataException or IOException) { }
                var folder = Path.Combine(root.FullName, name);
                Check(!File.Exists(Path.Combine(folder, "SysOneSetup.exe")) &&
                    !File.Exists(Path.Combine(folder, "SysOneSetup.exe.part")));
            }
            var prepared = await Download("valid", new AssetHandler(payload, "https://release-assets.githubusercontent.com/test"));
            Check(File.ReadAllBytes(prepared).AsSpan().SequenceEqual(payload));
            await Refuse("wrong-digest", new AssetHandler(new byte[payload.Length]));
            await Refuse("wrong-length", new AssetHandler(new byte[payload.Length + 1]));
            await Refuse("unsafe-redirect", new AssetHandler(payload, "https://example.invalid/test"));
            try { await Download("valid", new AssetHandler(payload)); throw new InvalidOperationException("Existing workspace accepted."); }
            catch (IOException) { }
            try
            {
                await NativeUpdate.DownloadVerified(signed, Path.Combine(root.FullName, "expired"),
                    installed, CancellationToken.None, new AssetHandler(payload), () => now + 601);
                throw new InvalidOperationException("Expired installer accepted.");
            }
            catch (InvalidDataException) { }
        }
        finally { root.Delete(true); }
    }

    private sealed class AssetHandler(byte[] bytes, string redirect = null) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            if (request.RequestUri.Host == "github.com" && redirect != null)
            {
                var response = new HttpResponseMessage(HttpStatusCode.Redirect);
                response.Headers.Location = new Uri(redirect);
                return Task.FromResult(response);
            }
            if (request.RequestUri.Host is not ("github.com" or "release-assets.githubusercontent.com"))
                throw new InvalidOperationException("Unexpected outbound test host.");
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) });
        }
    }
}
