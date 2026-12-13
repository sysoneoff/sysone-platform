using System;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

// Keeps one signed, account-authorized standalone EXE and its package lock alive.
internal sealed class NativeRuntime(NativePackages packages) : IDisposable
{
    private WindowsExeHost? host;
    private InstalledLaunch? launch;
    private NativeWebRuntime? web;
    private string? webProduct;
    public bool Running => host?.Running == true || web?.Running == true;
    public string? Product => launch?.Product ?? webProduct;
    public string? Metrics => host?.Running == true ? host.Metrics() : null;

    public async Task Start(OwnedProduct product, string accountId, CancellationToken token)
    {
        if (host != null || web != null) throw new InvalidOperationException("A product is already running.");
        if (product.Runtime == "web/1")
        {
            var preparedWeb = await packages.PrepareLaunch(product, accountId, "web/1", token);
            var candidateWeb = new NativeWebRuntime();
            try
            {
                await candidateWeb.Start(preparedWeb, token);
                web = candidateWeb;
                webProduct = preparedWeb.Product;
                return;
            }
            catch { candidateWeb.Dispose(); throw; }
        }
        if (product.Runtime != "windows.exe/1") throw new InvalidOperationException("Runtime is not supported yet.");
        var prepared = await packages.PrepareLaunch(product, accountId, "windows.exe/1", token);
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
        if (web != null) return false;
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
        if (web != null && !web.Running) { Dispose(); return true; }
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
        web?.Dispose();
        web = null;
        webProduct = null;
    }
}
