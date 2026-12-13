using System;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

// Keeps one signed, account-authorized standalone EXE and its package lock alive.
internal sealed class NativeRuntime(NativePackages packages, Account account) : IDisposable
{
    private WindowsExeHost? host;
    private InstalledLaunch? launch;
    private NativeWebRuntime? web;
    private string? webProduct;
    private NativeCanvasRuntime? canvas;
    private string? canvasProduct;
    private CancellationTokenSource? sessionCancel;
    public bool Running => host?.Running == true || web?.Running == true || canvas?.Running == true;
    public string? Product => launch?.Product ?? webProduct ?? canvasProduct;
    public string? Metrics => host?.Running == true ? host.Metrics() : null;

    public async Task Start(OwnedProduct product, string accountId, CancellationToken token)
    {
        if (host != null || web != null || canvas != null) throw new InvalidOperationException("A product is already running.");
        if (product.Runtime == "native.canvas/1")
        {
            var preparedCanvas = await packages.PrepareLaunch(product, accountId, "native.canvas/1", token);
            var candidateCanvas = new NativeCanvasRuntime();
            try
            {
                candidateCanvas.Start(preparedCanvas);
                canvas = candidateCanvas;
                canvasProduct = preparedCanvas.Product;
                return;
            }
            catch { candidateCanvas.Dispose(); throw; }
        }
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
        var requests = new CancellationTokenSource();
        try
        {
            sessionCancel = requests;
            await Task.Run(() => candidate.Start(prepared.Entry, prepared.Product, prepared.SaveDirectory,
                prepared.Version, prepared.Account,
                report: async (achievement, progress) =>
                {
                    if (!candidate.Running || requests.IsCancellationRequested) return false;
                    var accepted = await account.ReportAchievement(prepared.Product, prepared.Account,
                        achievement, progress, requests.Token);
                    return candidate.Running && !requests.IsCancellationRequested && accepted;
                },
                saveTicket: async request =>
                {
                    if (!candidate.Running || requests.IsCancellationRequested) return null!;
                    var ticket = await account.SaveTicket(prepared.Product, prepared.Account, request, requests.Token);
                    return candidate.Running && !requests.IsCancellationRequested ? ticket! : null!;
                },
                gameIntegration: async () =>
                {
                    if (!candidate.Running || requests.IsCancellationRequested) return null!;
                    var integration = await account.GameIntegration(prepared.Product, prepared.Account, requests.Token);
                    return candidate.Running && !requests.IsCancellationRequested ? integration! : null!;
                }, cancellation: token), token);
            token.ThrowIfCancellationRequested();
            if (!candidate.Running) throw new InvalidOperationException("Product exited during startup.");
            host = candidate;
            launch = prepared;
        }
        catch
        {
            requests.Cancel();
            requests.Dispose();
            sessionCancel = null;
            candidate.Dispose();
            prepared.Dispose();
            throw;
        }
    }

    public async Task<bool> RequestClose()
    {
        if (canvas != null) return canvas.RequestClose();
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
        if (canvas != null && !canvas.Running) { Dispose(); return true; }
        if (web != null && !web.Running) { Dispose(); return true; }
        if (host == null || host.Running) return false;
        Dispose();
        return true;
    }

    public void Dispose()
    {
        sessionCancel?.Cancel();
        sessionCancel?.Dispose();
        sessionCancel = null;
        host?.Dispose();
        host = null;
        launch?.Dispose();
        launch = null;
        web?.Dispose();
        web = null;
        webProduct = null;
        canvas?.Dispose();
        canvas = null;
        canvasProduct = null;
    }
}
