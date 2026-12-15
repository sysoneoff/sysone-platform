using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

// Owns one signed product session and keeps its package lease alive.
internal sealed class NativeRuntime(NativePackages packages, Account account) : IDisposable
{
    private WindowsExeHost? host;
    private InstalledLaunch? launch;
    private NativeWebRuntime? web;
    private string? webProduct;
    private NativeCanvasRuntime? canvas;
    private string? canvasProduct;
    private CancellationTokenSource? sessionCancel;
    private bool saving;
    public bool HasSession => host != null || web != null || canvas != null;
    public bool Running => host?.Running == true || web?.Running == true || canvas?.Running == true;
    public string? Product => launch?.Product ?? webProduct ?? canvasProduct;
    public string? Metrics
    {
        get
        {
            try { return host?.Running == true ? host.Metrics() : null; }
            catch (Exception error) when (error is InvalidOperationException or System.ComponentModel.Win32Exception) { return null; }
        }
    }
    public bool CanSaveAndExit => !saving && host?.CanSaveAndExit == true;
    public bool CanSwitch => web?.Running == true || canvas?.Running == true ||
        host is { } exe && exe.GameWindow != IntPtr.Zero;
    public bool IsExe => host != null;
    public System.Collections.Generic.IReadOnlyList<(IntPtr Handle, string Title)> ProductWindows =>
        host?.ProductWindows() ?? Array.Empty<(IntPtr, string)>();
    public string? ExitDiagnostic { get; private set; }

    public async Task Start(OwnedProduct product, string accountId, CancellationToken token,
        Func<Task<bool?>> chooseResume)
    {
        if (HasSession) throw new InvalidOperationException("A product is already running.");
        ExitDiagnostic = null;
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
        InstalledLaunch? prepared = await packages.PrepareLaunch(product, accountId, "windows.exe/1", token);
        var candidate = new WindowsExeHost();
        var requests = new CancellationTokenSource();
        try
        {
            string? resumeSlot = null;
            var checkpoint = RuntimeCheckpoint.Read(prepared);
            if (checkpoint != null)
            {
                var checkpointVersion = prepared.Version;
                prepared.Dispose();
                prepared = null;
                var resume = await chooseResume();
                if (resume == null) throw new OperationCanceledException(token);
                prepared = await packages.PrepareLaunch(product, accountId, "windows.exe/1", token);
                if (resume == true)
                {
                    if (prepared.Version != checkpointVersion || RuntimeCheckpoint.Read(prepared) != checkpoint)
                        throw new InvalidDataException("The resume checkpoint changed. Open the product again.");
                    resumeSlot = checkpoint;
                }
            }
            token.ThrowIfCancellationRequested();
            var sessionLaunch = prepared;
            sessionCancel = requests;
            await Task.Run(() => candidate.Start(sessionLaunch.Entry, sessionLaunch.Product, sessionLaunch.SaveDirectory,
                sessionLaunch.Version, sessionLaunch.Account,
                report: async (achievement, progress) =>
                {
                    if (!candidate.Running || requests.IsCancellationRequested) return false;
                    var accepted = await account.ReportAchievement(sessionLaunch.Product, sessionLaunch.Account,
                        achievement, progress, requests.Token);
                    return candidate.Running && !requests.IsCancellationRequested && accepted;
                },
                saveTicket: async request =>
                {
                    if (!candidate.Running || requests.IsCancellationRequested) return null!;
                    var ticket = await account.SaveTicket(sessionLaunch.Product, sessionLaunch.Account, request, requests.Token);
                    return candidate.Running && !requests.IsCancellationRequested ? ticket! : null!;
                },
                gameIntegration: async () =>
                {
                    if (!candidate.Running || requests.IsCancellationRequested) return null!;
                    var integration = await account.GameIntegration(sessionLaunch.Product, sessionLaunch.Account, requests.Token);
                    return candidate.Running && !requests.IsCancellationRequested ? integration! : null!;
                }, cancellation: token, cooperative: true, resumeSlot: resumeSlot), token);
            token.ThrowIfCancellationRequested();
            if (!candidate.Running) throw new InvalidOperationException("Product exited during startup.");
            host = candidate;
            launch = sessionLaunch;
        }
        catch
        {
            requests.Cancel();
            requests.Dispose();
            sessionCancel = null;
            candidate.Dispose();
            prepared?.Dispose();
            throw;
        }
    }

    public async Task<bool> RequestClose()
    {
        if (canvas != null) return canvas.RequestClose();
        if (web != null) return web.CloseConfirmed();
        if (host == null) return true;
        if (await host.RequestClose())
        {
            Dispose();
            return true;
        }
        return false;
    }

    public bool SwitchToProduct(IntPtr? selection = null)
    {
        if (host is { } exe) return exe.RestoreProductWindow(selection ?? exe.GameWindow);
        if (!CanSwitch) return false;
        web?.Activate();
        canvas?.Activate();
        return true;
    }

    public async Task<bool> SaveAndExit(CancellationToken token)
    {
        if (host is not { } current || launch is not { } prepared || !CanSaveAndExit) return false;
        saving = true;
        try
        {
            var slot = await current.SaveAndExit(token);
            if (slot == null) return false;
            RuntimeCheckpoint.Write(prepared, slot);
            Dispose();
            return true;
        }
        finally { saving = false; }
    }

    public bool CheckExited()
    {
        if (saving) return false;
        if (canvas != null && !canvas.Running) { Dispose(); return true; }
        if (web != null && !web.Running) { Dispose(); return true; }
        if (host == null || host.Running) return false;
        var code = host.ExitCodeDiagnostic;
        if (code != "0") ExitDiagnostic = "Product exited unexpectedly (code " + code + ").";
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

internal static class RuntimeCheckpoint
{
    private static string PathFor(InstalledLaunch launch) =>
        Path.Combine(NativePackages.AccountFolder(launch.Account), "Resume", launch.Product + ".json");

    private sealed record Entry(string Version, string Slot);

    public static string? Read(InstalledLaunch launch)
    {
        try
        {
            var path = PathFor(launch);
            NativePackages.NoReparse(path);
            var file = new FileInfo(path);
            if (!file.Exists || file.Length > 1024 || (file.Attributes & FileAttributes.ReparsePoint) != 0)
                return null;
            var entry = System.Text.Json.JsonSerializer.Deserialize<Entry>(File.ReadAllBytes(path));
            return entry?.Version == launch.Version && PackageFormat.Id(entry.Slot) ? entry.Slot : null;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or System.Text.Json.JsonException)
        {
            return null;
        }
    }

    public static void Write(InstalledLaunch launch, string slot)
    {
        var path = PathFor(launch);
        NativePackages.NoReparse(path);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        NativePackages.NoReparse(path);
        if (File.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            throw new InvalidDataException("Resume checkpoint path is redirected.");
        var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                System.Text.Json.JsonSerializer.Serialize(stream, new Entry(launch.Version, slot));
            File.Move(temp, path, true);
        }
        finally { if (File.Exists(temp)) File.Delete(temp); }
    }
}
