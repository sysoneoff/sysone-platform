using System;
using System.Buffers.Binary;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32.SafeHandles;

namespace SysOne.ProjectOne;

internal sealed record PackageProgress(long Done, long Total, string Phase, string? Version = null, long? Reused = null);
internal sealed record LibraryStorage(string Path, long? FreeBytes, DriveType DriveType, bool? SeekPenalty);
internal sealed record LibraryCleanup(string Root, PackageStore.Orphan[] Items);
internal sealed record VersionVault(InstalledPackageInfo Active, InstalledPackageInfo? Previous, string AuthorizedDigest)
{
    public bool CanRollback => Previous != null && Active.digest != Previous.digest && AuthorizedDigest == Previous.digest;
}
internal sealed record InstalledLaunch(string Entry, string Payload, string SaveDirectory, string Product, string Version,
    string Account, IDisposable Lease) : IDisposable
{
    public void Dispose() => Lease.Dispose();
}

// Reuses the signed legacy package format and account-scoped storage, with no new trust key.
internal sealed class NativePackages(Account account, Func<int> downloadLimit, Func<int> retainedChunkCache)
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

    private static FileStream LockLibrary(string accountId)
    {
        var folder = AccountFolder(accountId);
        Directory.CreateDirectory(folder);
        var path = Path.Combine(folder, "library.lock");
        if (File.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Library lock is redirected.");
        return new FileStream(path, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
    }

    private sealed class LaunchLease(IDisposable library, IDisposable product) : IDisposable
    {
        public void Dispose()
        {
            try { product.Dispose(); }
            finally { library.Dispose(); }
        }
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

    public Task<string> LibraryRoot(string accountId, CancellationToken token) => Task.Run(() =>
    {
        token.ThrowIfCancellationRequested();
        return Root(accountId);
    }, token);

    public Task<LibraryStorage> Storage(string accountId, CancellationToken token) => Task.Run(() =>
    {
        token.ThrowIfCancellationRequested();
        var root = Root(accountId);
        var drive = new DriveInfo(Path.GetPathRoot(root)!);
        var ready = drive.IsReady;
        return new LibraryStorage(root, ready ? drive.AvailableFreeSpace : null, drive.DriveType,
            ready ? ReadSeekPenalty(drive) : null);
    }, token);

    private static bool? ReadSeekPenalty(DriveInfo drive)
    {
        if (!OperatingSystem.IsWindows() || drive.DriveType is not (DriveType.Fixed or DriveType.Removable) ||
            drive.Name.Length != 3 || drive.Name[1] != ':') return null;
        const uint shareReadWriteDelete = 7, openExisting = 3, queryStorageProperty = 0x002d1400;
        const int storageDeviceSeekPenaltyProperty = 7;
        using var volume = CreateFileW(@"\\.\" + drive.Name[..2], 0, shareReadWriteDelete, IntPtr.Zero,
            openExisting, 0, IntPtr.Zero);
        if (volume.IsInvalid) return null;
        var query = new byte[12]; // STORAGE_PROPERTY_QUERY, PropertyStandardQuery
        BinaryPrimitives.WriteInt32LittleEndian(query, storageDeviceSeekPenaltyProperty);
        var descriptor = new byte[12];
        return DeviceIoControl(volume, queryStorageProperty, query, query.Length, descriptor,
            descriptor.Length, out var returned, IntPtr.Zero) && returned <= descriptor.Length
            ? DecodeSeekPenalty(descriptor.AsSpan(0, returned)) : null;
    }

    internal static bool? DecodeSeekPenalty(ReadOnlySpan<byte> descriptor)
    {
        if (descriptor.Length < 9 || BinaryPrimitives.ReadUInt32LittleEndian(descriptor) < 9 ||
            BinaryPrimitives.ReadUInt32LittleEndian(descriptor[4..]) < 9) return null;
        return descriptor[8] switch { 0 => false, 1 => true, _ => null };
    }

    [DllImport("kernel32.dll", ExactSpelling = true, CharSet = CharSet.Unicode)]
    private static extern SafeFileHandle CreateFileW(string path, uint access, uint share, IntPtr security,
        uint disposition, uint flags, IntPtr template);

    [DllImport("kernel32.dll", ExactSpelling = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool DeviceIoControl(SafeFileHandle device, uint code, byte[] query, int querySize,
        [Out] byte[] output, int outputSize, out int returned, IntPtr overlapped);

    public Task<LibraryCleanup> PreviewCleanup(string accountId, CancellationToken token) => Task.Run(() =>
    {
        using var lease = LockLibrary(accountId);
        var root = Root(accountId);
        return new LibraryCleanup(root, PackageStore.PreviewOrphans(root, token));
    }, token);

    public async Task CleanOrphans(string accountId, LibraryCleanup preview, CancellationToken token)
    {
        if ((await account.Me(token)).Profile?.Id != accountId)
            throw new InvalidOperationException("Account changed.");
        await Task.Run(() =>
        {
            using var lease = LockLibrary(accountId);
            var root = Root(accountId);
            if (!string.Equals(root, preview.Root, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Library location changed.");
            PackageStore.RemoveOrphans(root, preview.Items, token);
        }, token);
    }

    internal static string MoveTarget(string selected, string oldRoot, string accountFolderName)
    {
        var parent = Path.Combine(selected, "SysOneLibrary");
        if (string.Equals(Path.GetDirectoryName(oldRoot), parent, StringComparison.OrdinalIgnoreCase))
            return oldRoot;
        // A fresh destination prevents an old recovery copy from resurrecting removed packages.
        return Path.Combine(parent, accountFolderName + "-" + Guid.NewGuid().ToString("N"));
    }

    // Copy through PackageStore's verified chunk path, then atomically switch the account pointer.
    // The old library is retained as a local recovery copy until physical migration acceptance.
    public Task<string> MoveLibrary(string accountId, string selectedFolder, CancellationToken token) => Task.Run(async () =>
    {
        token.ThrowIfCancellationRequested();
        using var lease = LockLibrary(accountId);
        var accountFolder = AccountFolder(accountId);
        var oldRoot = Root(accountId);
        var selected = Path.GetFullPath(selectedFolder);
        if (selected.StartsWith(@"\\", StringComparison.Ordinal)) throw new IOException("Select a local disk.");
        NoReparse(selected);
        var drive = new DriveInfo(Path.GetPathRoot(selected)!);
        if (!drive.IsReady || drive.DriveType is not (DriveType.Fixed or DriveType.Removable))
            throw new IOException("Select an available local disk.");
        var target = MoveTarget(Path.TrimEndingDirectorySeparator(selected), oldRoot, Path.GetFileName(accountFolder));
        NoReparse(target);
        if (string.Equals(oldRoot, target, StringComparison.OrdinalIgnoreCase)) return target;
        if (target.StartsWith(oldRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) ||
            oldRoot.StartsWith(target + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new IOException("Choose a library folder outside the current library.");
        if (Encoding.UTF8.GetByteCount(target) > 1024)
            throw new IOException("Select a shorter library path.");
        if (Directory.Exists(target)) throw new IOException("The destination already exists.");
        var marker = Path.Combine(target, ".sysone-owner");
        Directory.CreateDirectory(target);
        NoReparse(target);
        WriteAtomic(marker, Path.GetFileName(accountFolder));
        if (Directory.Exists(oldRoot))
        {
            var key = TrustKey();
            await new PackageStore(oldRoot, key).CopyInstalledTo(new PackageStore(target, key), token);
        }
        token.ThrowIfCancellationRequested();
        var identity = await account.Me(token);
        if (identity.Profile?.Id != accountId) throw new InvalidOperationException("Account changed.");
        token.ThrowIfCancellationRequested();
        WriteAtomic(Path.Combine(accountFolder, "install-root.txt"), target);
        return target;
    }, token);

    private static void WriteAtomic(string path, string content)
    {
        NoReparse(Path.GetDirectoryName(path)!);
        foreach (var destination in new[] { path, path + ".bak" })
            if (File.Exists(destination) && (File.GetAttributes(destination) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("Library pointer is redirected.");
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var pending = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllText(pending, content);
            if (File.Exists(path)) File.Replace(pending, path, path + ".bak");
            else File.Move(pending, path);
        }
        finally { if (File.Exists(pending)) File.Delete(pending); }
    }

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

    private async Task<Envelope> VersionAuthorization(string product, string accountId, CancellationToken token)
    {
        if ((await account.Me(token)).Profile?.Id != accountId ||
            !(await account.Library(token)).Any(item => item.Product == product))
            throw new InvalidOperationException("Product is not owned by the active account.");
        var envelope = await account.PackageEnvelope(product, token);
        if (envelope.account != accountId) throw new InvalidDataException("Package account changed.");
        return envelope;
    }

    public async Task<VersionVault> Versions(string product, string accountId, CancellationToken token)
    {
        var envelope = await VersionAuthorization(product, accountId, token);
        return await Task.Run(() =>
        {
            token.ThrowIfCancellationRequested();
            using var lease = LockLibrary(accountId);
            var key = TrustKey();
            PackageFormat.Verify(envelope, product, key);
            var rows = OpenStore(accountId, key).ReadVersionVault(product, accountId);
            return new VersionVault(rows[0], rows.Length > 1 ? rows[1] : null,
                PackageFormat.Digest(Convert.FromBase64String(envelope.manifest)));
        }, token);
    }

    public async Task RestoreVersion(string product, string accountId, VersionVault reviewed, CancellationToken token)
    {
        if (!reviewed.CanRollback || reviewed.Previous == null) throw new InvalidOperationException("Rollback is unavailable.");
        var envelope = await VersionAuthorization(product, accountId, token);
        await Task.Run(() =>
        {
            token.ThrowIfCancellationRequested();
            using var lease = LockLibrary(accountId);
            OpenStore(accountId, TrustKey()).RollbackAuthorized(product, accountId, envelope,
                reviewed.Active.digest, reviewed.Previous.digest);
        }, token);
    }

    public async Task Uninstall(string product, string accountId, CancellationToken token)
    {
        if (!PackageFormat.Id(product)) throw new InvalidDataException("Invalid product ID.");
        var identity = await account.Me(token);
        if (identity.Profile?.Id != accountId) throw new InvalidOperationException("Account changed.");
        await Task.Run(() =>
        {
            token.ThrowIfCancellationRequested();
            using var lease = LockLibrary(accountId);
            PackageStore.UninstallAt(Root(accountId), product);
        }, token);
    }

    // A single budget covers all parallel object responses for this job.
    private sealed class DownloadBudget(int mibPerSecond)
    {
        private readonly object gate = new();
        private readonly System.Diagnostics.Stopwatch clock = System.Diagnostics.Stopwatch.StartNew();
        private double next;

        public Task Pace(int bytes, CancellationToken token)
        {
            lock (gate)
            {
                var now = clock.Elapsed.TotalSeconds;
                next = Math.Max(now, next) + bytes / (mibPerSecond * 1024.0 * 1024);
                return Task.Delay(TimeSpan.FromSeconds(next - now), token);
            }
        }
    }

    public async Task Install(OwnedProduct product, string accountId, IProgress<PackageProgress> progress,
        CancellationToken token)
    {
        if (!PackageFormat.Id(product.Product)) throw new InvalidDataException("Invalid product ID.");
        var envelope = await account.PackageEnvelope(product.Product, token);
        if (envelope.account != accountId) throw new InvalidDataException("Package account does not match the active session.");
        var key = await Task.Run(TrustKey, token);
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
            var limit = downloadLimit();
            var cacheLimit = retainedChunkCache();
            Func<int, CancellationToken, Task>? pace = limit > 0 ? new DownloadBudget(limit).Pace : null;
            progress.Report(new PackageProgress(0, 0, "checking", manifest.version));
            await Task.Run(async () =>
            {
                using var lease = LockLibrary(accountId);
                var store = OpenStore(accountId, key);
                using var direct = manifest.runtime == "windows.exe/1"
                    ? new DirectDownload(manifest, null, contentKey, pace, store.ChunkCacheFolder(product.Product)) : null;
                await store.Install(product.Product, envelope,
                    hash => direct != null ? direct.Get(hash, token) : account.PackageObject(product.Product, hash, token, pace),
                    token,
                    (done, total) => progress.Report(new PackageProgress(done, total, direct != null ? "download" : "assembling")),
                    phase => progress.Report(new PackageProgress(0, 0, phase)),
                    (_, reused) => progress.Report(new PackageProgress(0, 0, "planning", Reused: reused)),
                    retainedCacheBytes: cacheLimit > 0 ? cacheLimit * 1048576L : null);
            }, token);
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
        return await Task.Run(() =>
        {
            IDisposable? libraryLease = null;
            IDisposable? lease = null;
            try
            {
                token.ThrowIfCancellationRequested();
                libraryLease = LockLibrary(accountId);
                var store = OpenStore(accountId, key);
                lease = store.AcquireRuntimeLock(product.Product);
                var installed = store.OpenForAccount(product.Product, accountId, out var payload);
                if (installed.runtime != authorized.runtime) throw new InvalidDataException("Installed runtime differs from current authorization.");
                token.ThrowIfCancellationRequested();
                var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "SysOne", "ProjectOne", "StagingAccounts", PackageFormat.Digest(Encoding.UTF8.GetBytes(accountId)));
                var result = new InstalledLaunch(Path.Combine(payload, installed.entry), payload,
                    Path.Combine(folder, "Saves", product.Product), product.Product, installed.version, accountId, new LaunchLease(libraryLease, lease));
                lease = libraryLease = null;
                return result;
            }
            finally { try { lease?.Dispose(); } finally { libraryLease?.Dispose(); } }
        }, token);
    }
}
