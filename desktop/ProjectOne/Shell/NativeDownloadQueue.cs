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
    public DateTimeOffset? notBefore { get; set; }
    public NativeDownloadJob Copy() => (NativeDownloadJob)MemberwiseClone();
}

// One account-scoped worker. Running jobs recover as paused; verified chunks survive cancellation.
internal sealed class NativeDownloadQueue : IDisposable
{
    private readonly Func<string, IProgress<PackageProgress>, CancellationToken, Task> install;
    private readonly string accountId;
    private readonly string file;
    private readonly FileStream queueLease;
    private readonly object gate = new();
    private List<NativeDownloadJob> jobs;
    private CancellationTokenSource? active;
    private NativeDownloadJob? activeJob;
    private string? stopState;
    private bool pumping, disposed;
    private Task? pumpTask;
    public event Action? Changed;
    public string AccountId => accountId;

    public NativeDownloadQueue(Account account, NativePackages packages, string accountId)
        : this(accountId, Path.Combine(NativePackages.AccountFolder(accountId), NativeDeployment.Current.QueueName),
            async (id, progress, token) =>
            {
                var identity = await account.Me(token);
                if (identity.Profile?.Id != accountId) throw new InvalidOperationException("Account changed.");
                var owned = await account.Library(token);
                var product = owned.FirstOrDefault(p => p.Product == id)
                    ?? throw new InvalidOperationException("Product is not owned.");
                await packages.Install(product, accountId, progress, token);
            })
    {
    }

    internal NativeDownloadQueue(string accountId, string file,
        Func<string, IProgress<PackageProgress>, CancellationToken, Task> install)
    {
        this.accountId = accountId;
        this.file = file;
        this.install = install;
        var folder = Path.GetDirectoryName(file)!;
        NativePackages.NoReparse(folder);
        Directory.CreateDirectory(folder);
        var leasePath = Path.Combine(folder, "downloads.lock");
        if (File.Exists(leasePath) && (File.GetAttributes(leasePath) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Download queue lock is redirected.");
        queueLease = new FileStream(leasePath, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
        try { jobs = Load(); }
        catch { queueLease.Dispose(); throw; }
    }

    private sealed class JobProgress(Action<PackageProgress> report) : IProgress<PackageProgress>
    {
        public void Report(PackageProgress value) => report(value);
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
            ((j.state is "queued" or "running" or "paused" or "completed" or "failed" or "cancelled") ||
                (j.state == "scheduled" && j.notBefore.HasValue)) &&
            valid.Add(j.product)).Take(100).ToList();
        foreach (var job in result)
        {
            if (job.state is "running" or "queued") job.state = "paused";
            job.speed = 0;
            job.total = Math.Max(0, job.total);
            job.done = Math.Clamp(job.done, 0, job.total);
        }
        return result;
    }

    private void Save(List<NativeDownloadJob>? updated = null)
    {
        NativePackages.NoReparse(Path.GetDirectoryName(file)!);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        foreach (var path in new[] { file, file + ".bak" })
            if (File.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("Download queue file is redirected.");
        var pending = file + "." + Guid.NewGuid().ToString("N") + ".part";
        try
        {
            var persisted = (updated ?? jobs).Select(job => job == activeJob && stopState != null
                ? Stopped(job, stopState, job.policyPaused) : job);
            File.WriteAllText(pending, JsonSerializer.Serialize(persisted));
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

    public Task Enqueue(OwnedProduct product, DateTimeOffset? notBefore = null) => Task.Run(() =>
    {
        if (!PackageFormat.Id(product.Product)) throw new InvalidDataException("Invalid product ID.");
        lock (gate)
        {
            if (disposed) return;
            var job = jobs.FirstOrDefault(j => j.product == product.Product);
            if (job != null && (job == activeJob || job.state == "queued")) return;
            var updated = jobs.Where(item => item != job).ToList();
            if (updated.Count >= 100)
            {
                var oldest = updated.Where(item => item.state is "completed" or "cancelled")
                    .OrderBy(item => item.updated, StringComparer.Ordinal).FirstOrDefault();
                if (oldest == null) throw new InvalidOperationException("Download queue is full.");
                updated.Remove(oldest);
            }
            var next = Ready(job ?? new NativeDownloadJob { product = product.Product });
            if (notBefore is { } time)
            {
                next.state = "scheduled";
                next.notBefore = time.ToUniversalTime();
            }
            updated.Add(next);
            Save(updated);
            jobs = updated;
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
            var updated = new List<NativeDownloadJob>(jobs);
            var index = updated.IndexOf(job);
            if (action == "resume" && job.state is ("paused" or "failed" or "scheduled"))
            {
                updated.RemoveAt(index);
                updated.Add(Ready(job));
                Save(updated);
                jobs = updated;
            }
            else if ((action == "pause" && job.state is ("queued" or "running")) ||
                     (action == "cancel" && job.state is ("queued" or "running" or "paused" or "failed" or "scheduled")))
            {
                var target = action == "pause" ? "paused" : "cancelled";
                if (job == activeJob && stopState == "cancelled") return;
                updated[index] = Stopped(job, target, policy: false);
                Save(updated);
                if (job == activeJob)
                {
                    stopState = target;
                    job.policyPaused = false;
                    active?.Cancel();
                }
                else jobs = updated;
            }
            else throw new InvalidOperationException("Download action is unavailable.");
            if (action == "resume") StartPump();
        }
        Notify();
    });

    // Move between queued positions only. The running worker and its lease never move.
    public Task Reorder(string product, int direction) => Task.Run(() =>
    {
        if (direction is not (-1 or 1)) throw new ArgumentOutOfRangeException(nameof(direction));
        lock (gate)
        {
            if (disposed) throw new InvalidOperationException("Download queue retired.");
            var positions = jobs.Select((job, index) => (job, index))
                .Where(entry => entry.job.state == "queued").ToArray();
            var current = Array.FindIndex(positions, entry => entry.job.product == product);
            if (current < 0) throw new InvalidOperationException("Only queued downloads can move.");
            var target = current + direction;
            if (target < 0 || target >= positions.Length) return;
            var updated = new List<NativeDownloadJob>(jobs);
            var first = positions[current].index;
            var second = positions[target].index;
            (updated[first], updated[second]) = (updated[second], updated[first]);
            Save(updated);
            jobs = updated;
        }
        Notify();
    });

    private static NativeDownloadJob Ready(NativeDownloadJob previous)
    {
        var job = previous.Copy();
        job.state = "queued";
        job.phase = "waiting";
        job.error = null;
        job.policyPaused = false;
        job.notBefore = null;
        job.updated = DateTime.UtcNow.ToString("o");
        return job;
    }

    private static NativeDownloadJob Stopped(NativeDownloadJob previous, string state, bool policy)
    {
        var job = previous.Copy();
        job.state = state;
        job.phase = "stopped";
        job.policyPaused = policy;
        job.notBefore = null;
        job.updated = DateTime.UtcNow.ToString("o");
        return job;
    }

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
                if (disposed || (activeJob == null && !jobs.Any(job => job.state == "queued"))) return;
                var updated = jobs.Select(job => job.state == "queued" || (job == activeJob && stopState == null)
                    ? Stopped(job, "paused", policy) : job).ToList();
                Save(updated);
                if (activeJob != null && stopState == null)
                {
                    stopState = "paused";
                    activeJob.policyPaused = policy;
                    updated[jobs.IndexOf(activeJob)] = activeJob;
                    active?.Cancel();
                }
                jobs = updated;
                running = pumpTask;
            }
            Notify();
        }, token);
        // Once paused, wait for cancellation to settle before callers restore tagged jobs.
        if (running != null) await running;
        token.ThrowIfCancellationRequested();
    }

    public Task ResumePolicyPaused() => Task.Run(() =>
    {
        lock (gate)
        {
            if (disposed) return;
            if (!jobs.Any(job => job.policyPaused && job.state == "paused")) return;
            var updated = jobs.Select(job => job.policyPaused && job.state == "paused" ? Ready(job) : job).ToList();
            Save(updated);
            jobs = updated;
            StartPump();
        }
        Notify();
    });

    public bool HasDueUpdates(DateTimeOffset now)
    {
        lock (gate) return !disposed && jobs.Any(job => IsDue(job, now));
    }

    public Task StartDueUpdates(DateTimeOffset now) => Task.Run(() =>
    {
        lock (gate)
        {
            if (disposed || !jobs.Any(job => IsDue(job, now))) return;
            var updated = jobs.Select(job => IsDue(job, now) ? Ready(job) : job).ToList();
            Save(updated);
            jobs = updated;
            StartPump();
        }
        Notify();
    });

    private static bool IsDue(NativeDownloadJob job, DateTimeOffset now) =>
        job.state == "scheduled" && job.notBefore <= now;

    public Task ForgetCompleted(string product) => Task.Run(() =>
    {
        lock (gate)
        {
            if (disposed) return;
            var job = jobs.FirstOrDefault(j => j.product == product && j.state == "completed");
            if (job == null) return;
            var updated = jobs.Where(item => item != job).ToList();
            Save(updated);
            jobs = updated;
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
                    job.reused = 0;
                    job.version = null;
                    job.updated = DateTime.UtcNow.ToString("o");
                    Save();
                }
                Notify();
                string result;
                string? error = null;
                try
                {
                    var progress = new JobProgress(value =>
                    {
                        lock (gate)
                        {
                            if (disposed || activeJob != job) return;
                            job.phase = value.Phase;
                            job.done = Math.Clamp(value.Done, job.done, Math.Max(job.done, value.Total));
                            job.total = Math.Max(job.total, value.Total);
                            job.version = value.Version ?? job.version;
                            if (value.Reused is long reused) job.reused = reused;
                        }
                        Notify();
                    });
                    await install(job.product, progress, token);
                    result = "completed";
                }
                catch (OperationCanceledException) when (token.IsCancellationRequested)
                {
                    result = "paused";
                }
                catch (Exception failure)
                {
                    result = "failed";
                    error = failure switch
                    {
                        System.Net.Http.HttpRequestException or OperationCanceledException => "Connection or authorization failed. Retry when online.",
                        UnauthorizedAccessException => "Windows denied access to package storage.",
                        InvalidDataException => "Package data could not be verified.",
                        IOException => "Check disk space, the library drive and your connection.",
                        _ => "Check your account and package availability."
                    };
                }
                lock (gate)
                {
                    if (disposed) break;
                    if (result != "completed" && stopState != null) result = stopState;
                    job.state = result;
                    job.error = result == "failed" ? error : null;
                    if (result != "paused") job.policyPaused = false;
                    job.phase = result == "completed" ? "complete" : "stopped";
                    if (result == "completed") job.done = job.total;
                    job.speed = 0;
                    job.updated = DateTime.UtcNow.ToString("o");
                    active?.Dispose();
                    active = null;
                    activeJob = null;
                    stopState = null;
                    try { Save(); } catch (IOException) { } catch (UnauthorizedAccessException) { }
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
                    activeJob.error = "Download queue could not be saved. Check storage permissions.";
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
                if (disposed) queueLease.Dispose();
                else if (jobs.Any(j => j.state == "queued")) StartPump();
            }
        }
    }

    public void Dispose()
    {
        lock (gate)
        {
            if (disposed) return;
            disposed = true;
            active?.Cancel();
            foreach (var job in jobs.Where(j => j.state is "running" or "queued"))
            {
                job.state = job == activeJob ? stopState ?? "paused" : "paused";
                job.speed = 0;
            }
            try { if (jobs.Count != 0) Save(); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            finally { if (!pumping) queueLease.Dispose(); }
        }
    }

    public Task Stop()
    {
        Dispose();
        lock (gate) return pumpTask ?? Task.CompletedTask;
    }
}
