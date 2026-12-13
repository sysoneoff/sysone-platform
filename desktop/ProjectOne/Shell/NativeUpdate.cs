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
    public static bool Available => File.Exists(KeyPath) && !File.Exists(Path.Combine(AppContext.BaseDirectory, "staging.local"));

    private static Version ParseVersion(string? value)
    {
        if (value == null || !Regex.IsMatch(value, @"\A(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\z"))
            throw new InvalidDataException("Invalid update version.");
        return Version.Parse(value);
    }

    public static async Task<NativeRelease?> Check(CancellationToken token)
    {
        if (!Available) return null;
        NativePackages.NoReparse(AppContext.BaseDirectory);
        if ((File.GetAttributes(KeyPath) & FileAttributes.ReparsePoint) != 0 || new FileInfo(KeyPath).Length > 16384)
            throw new InvalidDataException("Unsafe update trust root.");
        var key = PackageFormat.Parse<PublicKey>(await File.ReadAllBytesAsync(KeyPath, token));
        if (key?.modulus == null || key.exponent == null) throw new InvalidDataException("Invalid update trust root.");
        using var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false,
            UseDefaultCredentials = false }) { Timeout = TimeSpan.FromSeconds(20) };
        using var response = await client.GetAsync("https://sysone.top/project-one/updates/stable.json", token);
        response.EnsureSuccessStatusCode();
        if (response.Content.Headers.ContentLength > 16384) throw new InvalidDataException("Update metadata too large.");
        var envelopeBytes = await response.Content.ReadAsByteArrayAsync(token);
        if (envelopeBytes.Length > 16384) throw new InvalidDataException("Update metadata too large.");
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
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (release.schema != 1 || release.channel != "stable" || release.bytes is < 1 or > Maximum ||
            release.issued < 1 || release.issued > now + 300 || release.expires <= now ||
            release.expires <= release.issued || release.expires - release.issued > 30L * 86400 ||
            release.repository == null || !Regex.IsMatch(release.repository,
                @"\A[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}\z") ||
            release.repository.EndsWith('.') || release.sha256 == null ||
            !Regex.IsMatch(release.sha256, @"\A[a-f0-9]{64}\z"))
            throw new InvalidDataException("Invalid signed update metadata.");
        var installed = Assembly.GetExecutingAssembly().GetName().Version ?? new Version(0, 0, 0);
        return ParseVersion(release.version) > installed ? release : null;
    }
}
