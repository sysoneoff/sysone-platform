using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace SysOne.ProjectOne;

internal sealed class NativeDownloadJob
{
    public string product { get; set; } = "";
    public string state { get; set; } = "paused";
    public string phase { get; set; } = "waiting";
    public string? version { get; set; }
    public string? error { get; set; }
    public long done { get; set; }
    public long total { get; set; }
    public long speed { get; set; }
    public long reused { get; set; }
    public bool deltaPlanned { get; set; }
    public string updated { get; set; } = "";
    public bool policyPaused { get; set; }
    public NativeDownloadJob Copy() => (NativeDownloadJob)MemberwiseClone();
}

// One account-scoped worker. Running jobs recover as paused; verified chunks survive cancellation.
internal sealed class NativeDownloadQueue : IDisposable
{
    private readonly Account account;
    private readonly NativePackages packages;
    private readonly string accountId;
    private readonly string file;
    private readonly object gate = new();
    private readonly List<NativeDownloadJob> jobs;
    private CancellationTokenSource? active;
    private NativeDownloadJob? activeJob;
    private string? stopState;
    private bool pumping, disposed;
    private Task? pumpTask;
    public event Action? Changed;
    public string AccountId => accountId;

    public NativeDownloadQueue(Account account, NativePackages packages, string accountId)
    {
        this.account = account;
        this.packages = packages;
        this.accountId = accountId;
        file = Path.Combine(NativePackages.AccountFolder(accountId), "downloads.json");
        jobs = Load();
    }

    private List<NativeDownloadJob> Load()
    {
        if (!File.Exists(file)) return new();
        var info = new FileInfo(file);
        if (info.Length > 262_144 || (info.Attributes & FileAttributes.ReparsePoint) != 0)
            throw new InvalidDataException("Unsafe download queue file.");
        var restored = JsonSerializer.Deserialize<List<NativeDownloadJob>>(File.ReadAllText(file)) ?? new();
        var valid = new HashSet<string>(StringComparer.Ordinal);
        var result = restored.Where(j => j != null && PackageFormat.Id(j.product) &&
            (j.state is "queued" or "running" or "paused" or "completed" or "failed" or "cancelled") &&
            valid.Add(j.product)).Take(100).ToList();
        foreach (var job in result)
        {
            if (job.state is "running" or "queued") job.state = "paused";
            job.speed = 0;
            job.done = Math.Max(0, job.done);
            job.total = Math.Max(0, job.total);
        }
        return result;
    }

    private void Save()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        var pending = file + "." + Guid.NewGuid().ToString("N") + ".part";
        try
        {
            File.WriteAllText(pending, JsonSerializer.Serialize(jobs));
            if (File.Exists(file)) File.Replace(pending, file, file + ".bak");
            else File.Move(pending, file);
        }
        finally { if (File.Exists(pending)) File.Delete(pending); }
    }

    public NativeDownloadJob[] Snapshot()
    {
        lock (gate) return jobs.Select(j => j.Copy()).ToArray();
    }

    private void Notify() => Changed?.Invoke();

    public Task Enqueue(OwnedProduct product) => Task.Run(() =>
    {
        if (!PackageFormat.Id(product.Product)) throw new InvalidDataException("Invalid product ID.");
        lock (gate)
        {
            if (disposed) return;
            var job = jobs.FirstOrDefault(j => j.product == product.Product);
            if (job == activeJob || job?.state == "queued") return;
            if (job == null)
            {
                if (jobs.Count >= 100) throw new InvalidOperationException("Download history is full.");
                job = new NativeDownloadJob { product = product.Product };
                jobs.Add(job);
            }
            job.state = "queued";
            job.policyPaused = false;
            job.phase = "waiting";
            job.error = null;
            job.updated = DateTime.UtcNow.ToString("o");
            Save();
            StartPump();
        }
        Notify();
    });

    public Task SetState(string product, string action) => Task.Run(() =>
    {
        lock (gate)
        {
            if (disposed) return;
            var job = jobs.FirstOrDefault(j => j.product == product)
                ?? throw new InvalidOperationException("Download not found.");
            if (action == "resume" && (job.state is "paused" or "failed"))
            {
                job.state = "queued";
                job.policyPaused = false;
                job.phase = "waiting";
                job.error = null;
                StartPump();
            }
            else if (action is "pause" or "cancel")
            {
                var target = action == "pause" ? "paused" : "cancelled";
                if (job == activeJob) { stopState = target; active?.Cancel(); }
                else job.state = target;
                job.policyPaused = false;
            }
            else throw new InvalidOperationException("Download action is unavailable.");
            job.updated = DateTime.UtcNow.ToString("o");
            Save();
        }
        Notify();
    });

    private void StartPump()
    {
        if (pumping || disposed) return;
        pumping = true;
        pumpTask = Task.Run(Pump);
    }

    public async Task PauseAll(CancellationToken token, bool policy = false)
    {
        Task? running = null;
        await Task.Run(() =>
        {
            lock (gate)
            {
                if (disposed) return;
                stopState = "paused";
                if (activeJob != null) activeJob.policyPaused = policy;
                active?.Cancel();
                foreach (var job in jobs.Where(j => j.state == "queued"))
                {
                    job.state = "paused";
                    job.policyPaused = policy;
                }
                running = pumpTask;
                Save();
            }
            Notify();
        }, token);
        if (running != null) await running.WaitAsync(token);
    }

    public Task ResumePolicyPaused() => Task.Run(() =>
    {
        lock (gate)
        {
            if (disposed) return;
            var changed = false;
            foreach (var job in jobs.Where(j => j.policyPaused && j.state == "paused"))
            {
                job.state = "queued";
                job.phase = "waiting";
                job.policyPaused = false;
                job.updated = DateTime.UtcNow.ToString("o");
                changed = true;
            }
            if (!changed) return;
            Save();
            StartPump();
        }
        Notify();
    });

    public Task ForgetCompleted(string product) => Task.Run(() =>
    {
        lock (gate)
        {
            if (disposed) return;
            var job = jobs.FirstOrDefault(j => j.product == product && j.state == "completed");
            if (job == null) return;
            jobs.Remove(job);
            Save();
        }
        Notify();
    });

    private async Task Pump()
    {
        try
        {
            while (true)
            {
                NativeDownloadJob job;
                CancellationToken token;
                lock (gate)
                {
                    if (disposed || (job = jobs.FirstOrDefault(j => j.state == "queued")!) == null) break;
                    activeJob = job;
                    active = new CancellationTokenSource();
                    token = active.Token;
                    stopState = null;
                    job.state = "running";
                    job.phase = "authorize";
                    job.done = job.total = 0;
                    job.speed = 0;
                    job.updated = DateTime.UtcNow.ToString("o");
                    Save();
                }
                Notify();
                string result;
                try
                {
                    var identity = await account.Me(token);
                    if (identity.Profile?.Id != accountId) throw new InvalidOperationException("Account changed.");
                    var owned = await account.Library(token);
                    var product = owned.FirstOrDefault(p => p.Product == job.product)
                        ?? throw new InvalidOperationException("Product is not owned.");
                    var progress = new Progress<PackageProgress>(value =>
                    {
                        lock (gate)
                        {
                            if (disposed || activeJob != job) return;
                            job.phase = value.Phase;
                            job.done = Math.Max(job.done, value.Done);
                            job.total = Math.Max(job.total, value.Total);
                        }
                        Notify();
                    });
                    await packages.Install(product, accountId, progress, token);
                    result = "completed";
                }
                catch (OperationCanceledException) when (token.IsCancellationRequested)
                {
                    result = stopState ?? "paused";
                }
                catch (Exception) { result = "failed"; }
                lock (gate)
                {
                    if (disposed) break;
                    job.state = result;
                    if (result != "paused") job.policyPaused = false;
                    job.phase = result == "completed" ? "complete" : "stopped";
                    if (result == "completed") job.done = job.total;
                    job.speed = 0;
                    job.updated = DateTime.UtcNow.ToString("o");
                    active?.Dispose();
                    active = null;
                    activeJob = null;
                    Save();
                }
                Notify();
            }
        }
        catch (Exception)
        {
            lock (gate)
            {
                if (!disposed && activeJob != null)
                {
                    activeJob.state = "failed";
                    activeJob.phase = "stopped";
                    try { Save(); } catch (IOException) { } catch (UnauthorizedAccessException) { }
                }
            }
            Notify();
        }
        finally
        {
            lock (gate)
            {
                active?.Dispose();
                active = null;
                activeJob = null;
                pumping = false;
                if (!disposed && jobs.Any(j => j.state == "queued")) StartPump();
            }
        }
    }

    public void Dispose()
    {
        lock (gate)
        {
            if (disposed) return;
            disposed = true;
            stopState = "paused";
            active?.Cancel();
            foreach (var job in jobs.Where(j => j.state is "running" or "queued"))
            {
                job.state = "paused";
                job.speed = 0;
            }
            try { Save(); } catch (IOException) { } catch (UnauthorizedAccessException) { }
        }
    }
}
