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
    private long sessionStarted;
    public Guid? SessionId { get; private set; }
    public string SessionSummary
    {
        get
        {
            if (!HasSession || SessionId == null) return "No active product session.";
            var elapsed = System.Diagnostics.Stopwatch.GetElapsedTime(sessionStarted);
            var kind = host != null ? "Windows EXE" : web != null ? "Web runtime" : "Native canvas";
            var state = saving ? "Saving" : Running ? "Running" : "Exited";
            return $"{kind} · {state} · {(long)elapsed.TotalHours:00}:{elapsed.Minutes:00}:{elapsed.Seconds:00}";
        }
    }
    private void MarkStarted()
    {
        SessionId = Guid.NewGuid();
        sessionStarted = System.Diagnostics.Stopwatch.GetTimestamp();
    }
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
    public string CheckpointStatus => host?.CheckpointStatus ?? "The product manages its own saves.";
    public bool CanSwitch => web?.Running == true || canvas?.Running == true ||
        host is { } exe && exe.GameWindow != IntPtr.Zero;
    public bool IsExe => host != null;
    public System.Collections.Generic.IReadOnlyList<(IntPtr Handle, string Title)> ProductWindows =>
        host?.ProductWindows() ?? Array.Empty<(IntPtr, string)>();
    public string? ExitDiagnostic { get; private set; }

    public async Task Start(OwnedProduct product, string accountId, CancellationToken token,
        Func<ResumeTicket, Task<bool?>> chooseResume)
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
                MarkStarted();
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
                MarkStarted();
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
                var resume = await chooseResume(checkpoint);
                if (resume == null) throw new OperationCanceledException(token);
                prepared = await packages.PrepareLaunch(product, accountId, "windows.exe/1", token);
                if (resume == true)
                {
                    if (prepared.Version != checkpointVersion || RuntimeCheckpoint.Read(prepared) != checkpoint)
                        throw new InvalidDataException("The resume checkpoint changed. Open the product again.");
                    resumeSlot = checkpoint.Slot;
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
                }, cancellation: token, cooperative: true, resumeSlot: resumeSlot,
                capture: request =>
                {
                    bool Active() => candidate.Running && !requests.IsCancellationRequested;
                    if (!Active()) return false;
                    var bytes = CaptureIndex.ReadSubmittedScreenshot(sessionLaunch.SaveDirectory, request);
                    if (bytes == null || !Active()) return false;
                    ProductTools.WriteCapture(sessionLaunch, bytes, Active);
                    return true;
                }), token);
            token.ThrowIfCancellationRequested();
            if (!candidate.Running) throw new InvalidOperationException("Product exited during startup.");
            host = candidate;
            launch = sessionLaunch;
            MarkStarted();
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
        if (host is not { } current) return true;
        if (await current.RequestClose())
        {
            if (!ReferenceEquals(host, current)) return !HasSession;
            RecordExeExit(current);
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

    public async Task<bool> CaptureWindow(Guid sessionId, IntPtr window, CancellationToken token)
    {
        if (host is not { } current || launch is not { } prepared || sessionCancel == null ||
            SessionId != sessionId || saving || !current.CanCaptureWindow(window)) return false;
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(token, sessionCancel.Token);
        cancel.CancelAfter(TimeSpan.FromSeconds(8));
        var ct = cancel.Token;
        bool Active() => !ct.IsCancellationRequested && SessionId == sessionId &&
            ReferenceEquals(host, current) && ReferenceEquals(launch, prepared) && !saving &&
            current.CanCaptureWindow(window);
        var identity = await account.Me(ct);
        if (!Active() || identity.Profile?.Id != prepared.Account) return false;
        var owned = await account.Library(ct);
        if (!Active() || !System.Linq.Enumerable.Any(owned, product => product.Product == prepared.Product)) return false;
        var png = await ExeWindowCapture.Take(window, Active, ct);
        if (png == null || !Active()) return false;
        // Keep final session validation on the shell dispatcher.
        ProductTools.WriteCapture(prepared, png, Active);
        return true;
    }

    public async Task<bool> SaveAndExit(CancellationToken token)
    {
        if (host is not { } current || launch is not { } prepared || !CanSaveAndExit) return false;
        saving = true;
        try
        {
            var slot = await current.SaveAndExit(token);
            if (slot == null || !ReferenceEquals(host, current) || !ReferenceEquals(launch, prepared)) return false;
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
        if (web != null && !web.Running) { ExitDiagnostic = web.ExitDiagnostic; Dispose(); return true; }
        if (host == null || host.Running) return false;
        RecordExeExit(host);
        Dispose();
        return true;
    }

    private void RecordExeExit(WindowsExeHost current)
    {
        var code = current.ExitCodeDiagnostic;
        ExitDiagnostic = code == "0" ? null : code == "unknown" ? "Product exited; its exit code could not be read." :
            "Product exited with code " + code + ".";
    }

    public void Dispose()
    {
        SessionId = null;
        sessionStarted = 0;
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

    public static ResumeTicket? Read(InstalledLaunch launch)
    {
        try
        {
            var path = PathFor(launch);
            NativePackages.NoReparse(path);
            var file = new FileInfo(path);
            if (!file.Exists || file.Length > 1024 || (file.Attributes & FileAttributes.ReparsePoint) != 0)
                return null;
            return ResumeTicket.Parse(File.ReadAllBytes(path), launch.Version);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or System.Text.Json.JsonException)
        {
            return null;
        }
    }

    public static void Write(InstalledLaunch launch, string slot)
    {
        var ticket = ResumeTicket.Create(launch.Version, slot);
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
                System.Text.Json.JsonSerializer.Serialize(stream, ticket);
            File.Move(temp, path, true);
        }
        finally { if (File.Exists(temp)) File.Delete(temp); }
    }
}
