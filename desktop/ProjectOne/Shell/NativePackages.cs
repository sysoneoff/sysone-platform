using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

internal sealed record PackageProgress(long Done, long Total, string Phase);
internal sealed record InstalledLaunch(string Entry, string Payload, string SaveDirectory, string Product, string Version,
    string Account, IDisposable Lease) : IDisposable
{
    public void Dispose() => Lease.Dispose();
}

// Reuses the signed legacy package format and account-scoped storage, with no new trust key.
internal sealed class NativePackages(Account account)
{
    private static string KeyFile => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "SysOne", "ProjectOne", "Staging", "product-key.json");
    public bool TrustAvailable => File.Exists(KeyFile);

    internal static void NoReparse(string path)
    {
        for (var directory = new DirectoryInfo(Path.GetFullPath(path)); directory != null; directory = directory.Parent)
            if (directory.Exists && (directory.Attributes & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("Package storage contains a redirected directory.");
    }

    internal static string AccountFolder(string account)
    {
        if (string.IsNullOrWhiteSpace(account) || account.Length > 128)
            throw new InvalidDataException("Invalid account identity.");
        var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "SysOne", "ProjectOne", "StagingAccounts", PackageFormat.Digest(Encoding.UTF8.GetBytes(account)));
        NoReparse(folder);
        return folder;
    }

    private static string Root(string account)
    {
        var folder = AccountFolder(account);
        var pointer = Path.Combine(folder, "install-root.txt");
        if (!File.Exists(pointer))
        {
            var defaultRoot = Path.Combine(folder, "Library");
            NoReparse(defaultRoot);
            return defaultRoot;
        }
        if ((File.GetAttributes(pointer) & FileAttributes.ReparsePoint) != 0 || new FileInfo(pointer).Length > 1024)
            throw new InvalidDataException("Invalid library pointer.");
        var declared = File.ReadAllText(pointer);
        if (!Path.IsPathRooted(declared) || declared.StartsWith(@"\\", StringComparison.Ordinal) ||
            !File.Exists(Path.Combine(declared, ".sysone-owner")))
            throw new IOException("Selected library disk is unavailable.");
        NoReparse(declared);
        var drive = new DriveInfo(Path.GetPathRoot(declared)!);
        if (!drive.IsReady || drive.DriveType is not (DriveType.Fixed or DriveType.Removable) ||
            (File.GetAttributes(Path.Combine(declared, ".sysone-owner")) & FileAttributes.ReparsePoint) != 0)
            throw new InvalidDataException("Unsafe library disk or owner marker.");
        if (File.ReadAllText(Path.Combine(declared, ".sysone-owner")) != Path.GetFileName(folder))
            throw new InvalidDataException("Library belongs to another account.");
        return declared;
    }

    private static PublicKey TrustKey()
    {
        if (!File.Exists(KeyFile)) throw new InvalidOperationException("Signed package trust is unavailable on this device.");
        NoReparse(Path.GetDirectoryName(KeyFile)!);
        var trust = new FileInfo(KeyFile);
        if (trust.Length > 16_384 || (trust.Attributes & FileAttributes.ReparsePoint) != 0)
            throw new InvalidDataException("Package trust file is unsafe.");
        return PackageFormat.Parse<PublicKey>(File.ReadAllBytes(KeyFile));
    }

    private static PackageStore OpenStore(string account, PublicKey key) => new(Root(account), key);

    public Task<string[]> Installed(string account, CancellationToken token) => Task.Run(() =>
    {
        token.ThrowIfCancellationRequested();
        if (!TrustAvailable) return Array.Empty<string>();
        var root = Root(account);
        if (!Directory.Exists(root)) return Array.Empty<string>();
        var result = OpenStore(account, TrustKey()).InstalledIds(account).ToArray();
        token.ThrowIfCancellationRequested();
        return result;
    }, token);

    public async Task Install(OwnedProduct product, string accountId, IProgress<PackageProgress> progress,
        CancellationToken token)
    {
        if (!PackageFormat.Id(product.Product)) throw new InvalidDataException("Invalid product ID.");
        var envelope = await account.PackageEnvelope(product.Product, token);
        if (envelope.account != accountId) throw new InvalidDataException("Package account does not match the active session.");
        var key = await Task.Run(TrustKey, token);
        var store = await Task.Run(() => OpenStore(accountId, key), token);
        var manifest = PackageFormat.Verify(envelope, product.Product, key);
        byte[]? contentKey = null;
        try
        {
            if (manifest.encryption != null)
            {
                var digest = PackageFormat.Digest(Convert.FromBase64String(envelope.manifest));
                contentKey = await account.DistributionKey(product.Product, accountId, digest, token);
                if (PackageFormat.Digest(contentKey) != manifest.encryption.keyCommitment)
                    throw new InvalidDataException("Package key commitment mismatch.");
            }
            using var direct = manifest.runtime == "windows.exe/1"
                ? new DirectDownload(manifest, null, contentKey) : null;
            progress.Report(new PackageProgress(0, 0, "authorizing"));
            await Task.Run(async () =>
            {
                await store.Install(product.Product, envelope,
                    hash => direct != null ? direct.Get(hash, token) : account.PackageObject(product.Product, hash, token),
                    token,
                    (done, total) => progress.Report(new PackageProgress(done, total, "download")),
                    phase => progress.Report(new PackageProgress(0, 0, phase)));
            }, token);
            progress.Report(new PackageProgress(1, 1, "installed"));
        }
        finally
        {
            if (contentKey != null) Array.Clear(contentKey, 0, contentKey.Length);
        }
    }

    public async Task<InstalledLaunch> PrepareLaunch(OwnedProduct product, string accountId,
        string runtime, CancellationToken token)
    {
        if (!PackageFormat.Id(product.Product)) throw new InvalidDataException("Invalid product ID.");
        var envelope = await account.PackageEnvelope(product.Product, token);
        if (envelope.account != accountId) throw new InvalidDataException("Package account does not match the active session.");
        var key = await Task.Run(TrustKey, token);
        var authorized = PackageFormat.Verify(envelope, product.Product, key);
        if (authorized.runtime != runtime || runtime is not ("windows.exe/1" or "web/1" or "native.canvas/1"))
            throw new InvalidDataException("Installed runtime differs from current authorization.");
        var store = await Task.Run(() => OpenStore(accountId, key), token);
        return await Task.Run(() =>
        {
            IDisposable? lease = null;
            try
            {
                token.ThrowIfCancellationRequested();
                lease = store.AcquireRuntimeLock(product.Product);
                var installed = store.OpenForAccount(product.Product, accountId, out var payload);
                if (installed.runtime != authorized.runtime) throw new InvalidDataException("Installed runtime differs from current authorization.");
                token.ThrowIfCancellationRequested();
                var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "SysOne", "ProjectOne", "StagingAccounts", PackageFormat.Digest(Encoding.UTF8.GetBytes(accountId)));
                var result = new InstalledLaunch(Path.Combine(payload, installed.entry), payload,
                    Path.Combine(folder, "Saves", product.Product), product.Product, installed.version, accountId, lease);
                lease = null;
                return result;
            }
            finally { lease?.Dispose(); }
        }, token);
    }
}
