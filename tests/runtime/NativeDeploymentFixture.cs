using System;
using System.IO;
using SysOne.ProjectOne;

internal static class NativeDeploymentFixture
{
    public static void Run()
    {
        var staging = NativeDeployment.Staging;
        var stable = NativeDeployment.Stable;
        void Check(bool condition) { if (!condition) throw new InvalidOperationException("Channel isolation failed."); }
        void Reject(Action body)
        {
            try { body(); }
            catch (Exception e) when (e is ArgumentException or InvalidDataException or IOException) { return; }
            throw new InvalidOperationException("Unsafe release channel accepted.");
        }
        Check(!NativeDeployment.Current.IsStable);
        staging.RequireEndpoint(staging.Api); stable.RequireEndpoint(stable.Api);
        Reject(() => staging.RequireEndpoint(stable.Api));
        Reject(() => stable.RequireEndpoint(staging.Api));
        Reject(() => stable.RequireEndpoint(new Uri("https://sysone.top/api/v1/?test=1")));
        Check(staging.AccountNamespace == "StagingAccounts" && stable.AccountNamespace == "Accounts");
        Check(stable.PreferencesName != staging.PreferencesName && stable.CatalogName != staging.CatalogName);
        Check(stable.QueueName != staging.QueueName);
        var dir = Directory.CreateTempSubdirectory("sysone-native-channel-");
        try
        {
            Reject(() => stable.RequireStableTrust(dir.FullName));
            var source = new DirectoryInfo(Environment.CurrentDirectory);
            while (source != null && !Directory.Exists(Path.Combine(source.FullName, "release-trust"))) source = source.Parent;
            if (source == null) throw new InvalidOperationException("Repository trust fixture not found.");
            var trust = Path.Combine(source.FullName, "release-trust");
            foreach (var name in new[] {"product-key.json", "update-key.json"})
                File.Copy(Path.Combine(trust, name), Path.Combine(dir.FullName, name));
            stable.RequireStableTrust(dir.FullName);
            File.WriteAllText(Path.Combine(dir.FullName, "staging.local"), "QA");
            Reject(() => stable.RequireStableTrust(dir.FullName));
            File.Delete(Path.Combine(dir.FullName, "staging.local"));
            File.AppendAllText(Path.Combine(dir.FullName, "update-key.json"), " ");
            Reject(() => stable.RequireStableTrust(dir.FullName));
        }
        finally { dir.Delete(true); }
    }
}
