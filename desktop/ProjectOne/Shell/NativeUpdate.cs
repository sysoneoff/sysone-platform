using System;
using System.IO;
using System.Net.Http;
using System.Reflection;
using System.Runtime.Serialization;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

[DataContract]
internal sealed class NativeRelease
{
    [DataMember] public int schema;
    [DataMember] public string? channel, version, repository, sha256;
    [DataMember] public long bytes, issued, expires;
}

// Shares the signed stable feed and release trust root with the compatibility updater.
// Staging previews contain no update key, so they cannot activate this channel.
internal static class NativeUpdate
{
    private const long Maximum = 512L * 1024 * 1024;
    private static string KeyPath => Path.Combine(AppContext.BaseDirectory, "update-key.json");
    public static bool Available => NativeDeployment.Current.IsStable && File.Exists(KeyPath) && !File.Exists(Path.Combine(AppContext.BaseDirectory, "staging.local"));

    private static Version ParseVersion(string? value)
    {
        if (value == null || !Regex.IsMatch(value, @"\A(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\z"))
            throw new InvalidDataException("Invalid update version.");
        return Version.Parse(value);
    }

    public static async Task<NativeRelease?> Check(CancellationToken token)
    {
        if (!Available) return null;
        NativeDeployment.Current.RequireStableTrust(AppContext.BaseDirectory);
        NativePackages.NoReparse(AppContext.BaseDirectory);
        if ((File.GetAttributes(KeyPath) & FileAttributes.ReparsePoint) != 0 || new FileInfo(KeyPath).Length > 16384)
            throw new InvalidDataException("Unsafe update trust root.");
        var key = PackageFormat.Parse<PublicKey>(await File.ReadAllBytesAsync(KeyPath, token));
        if (key?.modulus == null || key.exponent == null) throw new InvalidDataException("Invalid update trust root.");
        using var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false,
            UseDefaultCredentials = false }) { Timeout = TimeSpan.FromSeconds(20) };
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
        deadline.CancelAfter(TimeSpan.FromSeconds(20));
        using var response = await client.GetAsync("https://sysone.top/project-one/updates/stable.json",
            HttpCompletionOption.ResponseHeadersRead, deadline.Token);
        response.EnsureSuccessStatusCode();
        var envelopeBytes = await ReadMetadata(response.Content, deadline.Token);
        var installed = Assembly.GetExecutingAssembly().GetName().Version ?? new Version(0, 0, 0);
        return VerifyMetadata(envelopeBytes, key, installed, DateTimeOffset.UtcNow.ToUnixTimeSeconds());
    }

    internal static async Task<byte[]> ReadMetadata(HttpContent content, CancellationToken token)
    {
        const int limit = 16384;
        if (content.Headers.ContentLength > limit) throw new InvalidDataException("Update metadata too large.");
        using var stream = await content.ReadAsStreamAsync(token);
        using var buffer = new MemoryStream();
        var chunk = new byte[4096];
        int n;
        while ((n = await stream.ReadAsync(chunk.AsMemory(), token)) > 0)
        {
            if (buffer.Length + n > limit) throw new InvalidDataException("Update metadata too large.");
            buffer.Write(chunk, 0, n);
        }
        return buffer.ToArray();
    }

    // Pure signed-manifest gate; the caller supplies trusted public key, installed version and clock.
    // No installer is launched by this method and no downgrade is offered.
    internal static NativeRelease? VerifyMetadata(byte[] envelopeBytes, PublicKey key, Version installed, long now)
    {
        if (envelopeBytes.Length > 16384 || key?.modulus == null || key.exponent == null)
            throw new InvalidDataException("Invalid update trust or metadata.");
        var envelope = PackageFormat.Parse<Envelope>(envelopeBytes);
        if (envelope?.manifest == null || envelope.manifest.Length > 8192 || envelope.signature == null ||
            envelope.signature.Length > 2048) throw new InvalidDataException("Invalid update envelope.");
        var raw = Convert.FromBase64String(envelope.manifest);
        using (var rsa = RSA.Create())
        {
            rsa.ImportParameters(new RSAParameters { Modulus = Convert.FromBase64String(key.modulus),
                Exponent = Convert.FromBase64String(key.exponent) });
            if (rsa.KeySize < 3072 || !rsa.VerifyData(raw, Convert.FromBase64String(envelope.signature),
                HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1))
                throw new InvalidDataException("Update signature failed.");
        }
        var release = PackageFormat.Parse<NativeRelease>(raw);
        if (release == null) throw new InvalidDataException("Invalid update metadata.");
        if (release.schema != 1 || release.channel != "stable" || release.bytes is < 1 or > Maximum ||
            release.issued < 1 || release.issued > now + 300 || release.expires <= now ||
            release.expires <= release.issued || release.expires - release.issued > 30L * 86400 ||
            release.repository == null || !Regex.IsMatch(release.repository,
                @"\A[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}\z") ||
            release.repository.EndsWith('.') || release.sha256 == null ||
            !Regex.IsMatch(release.sha256, @"\A[a-f0-9]{64}\z"))
            throw new InvalidDataException("Invalid signed update metadata.");
        var current = new Version(installed.Major, installed.Minor, Math.Max(0, installed.Build));
        return ParseVersion(release.version) > current ? release : null;
    }

    // A release preparer only; intentionally does not start any installer.
    // The caller must obtain the offer from VerifyMetadata/Check using the pinned release key.
    internal static async Task<string> DownloadVerified(NativeRelease release, string directory,
        Version installed, CancellationToken token, HttpMessageHandler? transport = null, Func<long>? clock = null)
    {
        clock ??= () => DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (release.repository != "sysoneoff/sysone-platform" || release.channel != "stable" ||
            release.schema != 1 || release.bytes is < 1 or > Maximum ||
            release.sha256 == null || !Regex.IsMatch(release.sha256, @"\A[a-f0-9]{64}\z") ||
            release.expires <= clock() || ParseVersion(release.version) <=
                new Version(installed.Major, installed.Minor, Math.Max(0, installed.Build)))
            throw new InvalidDataException("Not a current, newer SysOne stable offer.");
        if (transport == null)
        {
            if (!Available) throw new InvalidOperationException("Stable installer preparation is disabled.");
            NativeDeployment.Current.RequireStableTrust(AppContext.BaseDirectory);
        }
        directory = Path.GetFullPath(directory);
        NativePackages.NoReparse(directory);
        if (Directory.Exists(directory) || File.Exists(directory))
            throw new IOException("Update workspace must be new.");
        var partial = Path.Combine(directory, "SysOneSetup.exe.part");
        var result = Path.Combine(directory, "SysOneSetup.exe");
        Directory.CreateDirectory(directory);
        NativePackages.NoReparse(directory);
        var uri = new Uri("https://github.com/" + release.repository + "/releases/download/launcher-v" + release.version + "/SysOneSetup.exe");
        var initial = uri;
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
        deadline.CancelAfter(TimeSpan.FromMinutes(15));
        var ct = deadline.Token;
        using var client = new HttpClient(transport ?? new HttpClientHandler
        {
            AllowAutoRedirect = false, UseCookies = false, UseDefaultCredentials = false
        });
        try
        {
            for (var hop = 0; hop < 5; hop++)
            {
                if (uri.Scheme != Uri.UriSchemeHttps || !uri.IsDefaultPort || uri.UserInfo.Length != 0 ||
                    uri.Fragment.Length != 0 || !(uri == initial || uri.Host is "release-assets.githubusercontent.com"
                        or "objects.githubusercontent.com" or "github-releases.githubusercontent.com"))
                    throw new InvalidDataException("Installer redirect is not authorized.");
                using var response = await client.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, ct);
                if ((int)response.StatusCode is >= 300 and < 400)
                {
                    var redirect = response.Headers.Location ?? throw new InvalidDataException("Missing installer redirect.");
                    uri = new Uri(uri, redirect);
                    continue;
                }
                response.EnsureSuccessStatusCode();
                if (response.Content.Headers.ContentLength is long declared && declared != release.bytes)
                    throw new InvalidDataException("Installer length differs from signed metadata.");
                using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
                long total = 0;
                using (var output = new FileStream(partial, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, true))
                using (var input = await response.Content.ReadAsStreamAsync(ct))
                {
                    var buffer = new byte[65536];
                    int n;
                    while ((n = await input.ReadAsync(buffer.AsMemory(), ct)) > 0)
                    {
                        total += n;
                        if (total > release.bytes) throw new InvalidDataException("Installer exceeds signed length.");
                        hash.AppendData(buffer, 0, n);
                        await output.WriteAsync(buffer.AsMemory(0, n), ct);
                    }
                    if (total != release.bytes || PackageFormat.Hex(hash.GetHashAndReset()) != release.sha256)
                        throw new InvalidDataException("Installer SHA-256 or length verification failed.");
                    await output.FlushAsync(ct);
                }
                ct.ThrowIfCancellationRequested();
                if (release.expires <= clock()) throw new InvalidDataException("Installer offer expired during download.");
                NativePackages.NoReparse(directory);
                File.Move(partial, result);
                return result;
            }
            throw new InvalidDataException("Installer redirect limit exceeded.");
        }
        finally
        {
            if (File.Exists(partial)) File.Delete(partial);
        }
    }
}
