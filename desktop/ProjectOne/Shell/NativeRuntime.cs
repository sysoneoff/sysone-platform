using System;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

// Keeps one signed, account-authorized standalone EXE and its package lock alive.
internal sealed class NativeRuntime(NativePackages packages) : IDisposable
{
    private WindowsExeHost? host;
    private InstalledLaunch? launch;
    public bool Running => host?.Running == true;
    public string? Product => launch?.Product;
    public string? Metrics => host?.Running == true ? host.Metrics() : null;

    public async Task Start(OwnedProduct product, string accountId, CancellationToken token)
    {
        if (host != null) throw new InvalidOperationException("A product is already running.");
        var prepared = await packages.PrepareWindowsLaunch(product, accountId, token);
        var candidate = new WindowsExeHost();
        try
        {
            await Task.Run(() => candidate.Start(prepared.Entry, prepared.Product, prepared.SaveDirectory,
                prepared.Version, prepared.Account, cancellation: token), token);
            token.ThrowIfCancellationRequested();
            if (!candidate.Running) throw new InvalidOperationException("Product exited during startup.");
            host = candidate;
            launch = prepared;
        }
        catch
        {
            candidate.Dispose();
            prepared.Dispose();
            throw;
        }
    }

    public async Task<bool> RequestClose()
    {
        if (host == null) return true;
        if (await host.RequestClose())
        {
            Dispose();
            return true;
        }
        return false;
    }

    public bool CheckExited()
    {
        if (host == null || host.Running) return false;
        Dispose();
        return true;
    }

    public void Dispose()
    {
        host?.Dispose();
        host = null;
        launch?.Dispose();
        launch = null;
    }
}
