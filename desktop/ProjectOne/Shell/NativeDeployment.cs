using System;
using System.IO;
using System.Diagnostics;
using System.Security.Cryptography;

namespace SysOne.ProjectOne;

// Build-time channel selection only. No environment variable, config download or runtime toggle
// can move an installed staging binary to the public account namespace.
internal sealed class NativeDeployment
{
    internal static readonly NativeDeployment Staging = new(false);
    internal static readonly NativeDeployment Stable = new(true);
#if SYSONE_NATIVE_STABLE
    internal static NativeDeployment Current => Stable;
#else
    internal static NativeDeployment Current => Staging;
#endif
    private NativeDeployment(bool stable) => IsStable = stable;
    internal bool IsStable { get; }
    internal Uri Api => new(IsStable ? "https://sysone.top/api/v1/" :
        "https://sysone-launcher-staging.sysoneoff.workers.dev/api/v1/");
    internal string WindowTitle => IsStable ? "SysOne · Project One" : "SysOne · Staging";
    internal string AccountNamespace => IsStable ? "Accounts" : "StagingAccounts";
    internal string PreferencesName => IsStable ? "native-stable-preferences-v1.json" : "staging-preferences-v1.json";
    internal string CatalogName => IsStable ? "catalog-native-stable-v1.json" : "catalog-staging-v1.json";
    // Keep the legacy download queue unchanged until an explicit migration is accepted.
    internal string QueueName => IsStable ? "downloads-native-v1.json" : "downloads.json";
    internal string ProductTrust(string data, string application) => IsStable
        ? Path.Combine(application, "product-key.json")
        : Path.Combine(data, "SysOne", "ProjectOne", "Staging", "product-key.json");

    internal void RequireEndpoint(Uri endpoint)
    {
        if (!endpoint.IsAbsoluteUri || endpoint.Scheme != Uri.UriSchemeHttps || endpoint.UserInfo.Length != 0 ||
            !endpoint.IsDefaultPort || endpoint.PathAndQuery != "/api/v1/" ||
            endpoint.Fragment.Length != 0 || endpoint.Host != Api.Host)
            throw new ArgumentException("API origin does not match the compiled native channel.", nameof(endpoint));
    }

    internal void RequireSingleLauncher()
    {
        if (!IsStable) return;
        using var current = Process.GetCurrentProcess();
        var others = Process.GetProcessesByName("SysOne");
        try
        {
            foreach (var process in others)
                if (process.Id != current.Id)
                    throw new InvalidOperationException("Close the other SysOne Launcher before starting Early Access.");
        }
        finally { foreach (var process in others) process.Dispose(); }
    }

    // The stable build refuses to access any public account/catalog if the exact existing
    // independent public trust roots are absent or a staging marker is present.
    internal void RequireStableTrust(string application)
    {
        if (!IsStable) return;
        NativePackages.NoReparse(application);
        if (File.Exists(Path.Combine(application, "staging.local")))
            throw new InvalidDataException("A staging build cannot activate the stable channel.");
        Check("product-key.json", "b3f12755324c5dea00982d06bbd260b8ec198a53b364d10a1fe94eebd750a015");
        Check("update-key.json", "ba3cfda96b477acaeeff7be20e5fc78e2b290639ef198c7d21752666966c8567");
        void Check(string name, string expected)
        {
            var path = Path.Combine(application, name);
            var file = new FileInfo(path);
            if (!file.Exists || file.Length is <= 0 or > 8192 || (file.Attributes & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("Stable release trust is not provisioned.");
            using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
            if (PackageFormat.Hex(SHA256.HashData(stream)) != expected)
                throw new InvalidDataException("Stable release trust does not match the pinned key.");
        }
    }
}
