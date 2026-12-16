using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using SysOne.ProjectOne;

internal static class NativeQueueFixture
{
    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    public static async Task Run()
    {
        var folder = Path.Combine(Path.GetTempPath(), "sysone-queue-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        try
        {
            var file = Path.Combine(folder, "downloads.json");
            var first = new OwnedProduct("new-install", "First install", "web/1");
            var manual = new OwnedProduct("manual", "Manual pause", "web/1");
            File.WriteAllText(file, JsonSerializer.Serialize(new[]
            {
                new NativeDownloadJob { product = manual.Product, state = "running" }
            }));
            var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var stopping = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var drained = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var completed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            int attempts = 0;
            using var queue = new NativeDownloadQueue("fixture", file, async (product, progress, token) =>
            {
                Check(product == first.Product, "Manually paused job restarted");
                if (Interlocked.Increment(ref attempts) == 1)
                {
                    progress.Report(new PackageProgress(64, 128, "download", "1.2.3", 32));
                    started.SetResult();
                    try { await Task.Delay(Timeout.Infinite, token); }
                    finally
                    {
                        stopping.SetResult();
                        await drained.Task.WaitAsync(TimeSpan.FromSeconds(10));
                    }
                }
            });
            queue.Changed += () =>
            {
                if (queue.Snapshot().Any(job => job.product == first.Product && job.state == "completed"))
                    completed.TrySetResult();
            };

            Check(queue.Snapshot().Single().state == "paused", "Interrupted job was not restored paused");
            try
            {
                using var competing = new NativeDownloadQueue("fixture", file, (_, _, _) => Task.CompletedTask);
                throw new InvalidOperationException("Another queue can mutate the same account state");
            }
            catch (IOException) { }

            await queue.Enqueue(first);
            await started.Task.WaitAsync(TimeSpan.FromSeconds(10));
            await queue.Enqueue(first);
            Check(queue.Snapshot().Single(job => job.product == first.Product) is
                { state: "running", done: 64, total: 128, version: "1.2.3", reused: 32 },
                "First install or verified progress missing");

            using var cancelMove = new CancellationTokenSource();
            var pause = queue.PauseAll(cancelMove.Token, policy: true);
            await stopping.Task.WaitAsync(TimeSpan.FromSeconds(10));
            cancelMove.Cancel();
            Check(!pause.IsCompleted, "Move cancellation released the queue while installation was still stopping");
            drained.SetResult();
            try { await pause; throw new InvalidOperationException("Move cancellation was ignored"); }
            catch (OperationCanceledException) when (cancelMove.IsCancellationRequested) { }

            await queue.ResumePolicyPaused();
            await completed.Task.WaitAsync(TimeSpan.FromSeconds(10));
            Check(attempts == 2, "Tagged install did not resume exactly once");
            Check(queue.Snapshot().Single(job => job.product == manual.Product).state == "paused",
                "Storage move resumed the manual pause");
            await queue.ForgetCompleted(first.Product);
            Check(queue.Snapshot().All(job => job.product != first.Product), "Completed uninstall history remains");

            var blockedFile = Path.Combine(folder, "blocked-case", "blocked.json");
            Directory.CreateDirectory(blockedFile);
            using (var blocked = new NativeDownloadQueue("fixture", blockedFile,
                (_, _, _) => throw new InvalidOperationException("An unsaved job was installed")))
            {
                try
                {
                    await blocked.Enqueue(first);
                    throw new InvalidOperationException("Enqueue succeeded with an unwritable queue path");
                }
                catch (Exception error) when (error is IOException or UnauthorizedAccessException) { }
                Check(blocked.Snapshot().Length == 0, "Unsaved enqueue changed visible state");
            }

            var oldRoot = Path.Combine(folder, "source", "Library");
            var selected = Path.Combine(folder, "destination");
            var oldCopy = Path.Combine(selected, "SysOneLibrary", "fixture");
            Directory.CreateDirectory(oldCopy);
            var destination = NativePackages.MoveTarget(selected, oldRoot, "fixture");
            Check(Path.GetDirectoryName(destination) == Path.GetDirectoryName(oldCopy) &&
                destination != oldCopy && destination != NativePackages.MoveTarget(selected, oldRoot, "fixture"),
                "A move would reuse a stale recovery or cancelled destination");
            Check(NativePackages.MoveTarget(selected, destination, "fixture") == destination,
                "Selecting the current library location should be a no-op");
            var seekDescriptor = new byte[] { 12, 0, 0, 0, 12, 0, 0, 0, 1, 0, 0, 0 };
            Check(NativePackages.DecodeSeekPenalty(seekDescriptor) == true, "Reported disk seek penalty was ignored");
            seekDescriptor[8] = 0;
            Check(NativePackages.DecodeSeekPenalty(seekDescriptor) == false, "Reported absence of seek penalty was ignored");
            Check(NativePackages.DecodeSeekPenalty(seekDescriptor.AsSpan(0, 8)) == null,
                "Truncated disk descriptor produced a media classification");

            await queue.Stop();
            var reorderFile = Path.Combine(folder, "reorder", "downloads.json");
            var reorderStarted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var firstWait = new OwnedProduct("waiting-one", "Waiting one", "web/1");
            var secondWait = new OwnedProduct("waiting-two", "Waiting two", "web/1");
            using (var reorder = new NativeDownloadQueue("fixture", reorderFile, async (_, progress, token) =>
            {
                progress.Report(new PackageProgress(64, 128, "download", "1.0.0", 0));
                reorderStarted.TrySetResult();
                await Task.Delay(Timeout.Infinite, token);
            }))
            {
                await reorder.Enqueue(first);
                await reorderStarted.Task.WaitAsync(TimeSpan.FromSeconds(10));
                await reorder.Enqueue(firstWait);
                await reorder.Enqueue(secondWait);
                await reorder.Reorder(secondWait.Product, -1);
                Check(reorder.Snapshot().Where(j => j.state == "queued").Select(j => j.product)
                    .SequenceEqual(new[] { secondWait.Product, firstWait.Product }), "Queued reorder failed");
                Check(JsonSerializer.Deserialize<NativeDownloadJob[]>(File.ReadAllText(reorderFile))!
                    .Where(j => j.state == "queued").Select(j => j.product).SequenceEqual(new[] { secondWait.Product, firstWait.Product }),
                    "Queued reorder not persisted");
                try { await reorder.Reorder(first.Product, 1); throw new Exception("Running job moved"); }
                catch (InvalidOperationException) { }
                var overview = DownloadOverview.Build(reorder.Snapshot(), new[] { first, secondWait });
                Check(DownloadOverview.Active(reorder.Snapshot(), new[] { first })?.Percent == 50 &&
                    DownloadOverview.Active(reorder.Snapshot(), new[] { secondWait }) == null &&
                    DownloadOverview.Active(Array.Empty<NativeDownloadJob>(), new[] { first }) == null,
                    "Active capsule must show only running owned work");
                Check(overview.Length == 2 && overview.Single(r => r.Id == first.Product).Percent == 50 &&
                    overview.Single(r => r.Id == secondWait.Product).Percent == null, "Overview ownership/progress failed");
                Check(DownloadOverview.Build(new[] { new NativeDownloadJob { product = first.Product, state = "running", phase = "download" } },
                    new[] { first }).Single().Percent == null, "Unknown total guessed a percentage");
                await reorder.Stop().WaitAsync(TimeSpan.FromSeconds(10));
            }
            var due = DateTimeOffset.UtcNow.AddHours(1);
            using (var scheduling = new NativeDownloadQueue("fixture", file, (_, _, _) =>
                throw new InvalidOperationException("A future update started early")))
            {
                await scheduling.Enqueue(first, due);
                await scheduling.StartDueUpdates(due.AddSeconds(-1));
                Check(scheduling.Snapshot().Any(job => job.product == first.Product && job.state == "scheduled"),
                    "The future update did not remain scheduled");
                // Dispose requests retirement; Stop awaits the worker and exclusive account lease release.
                // Reopen only after retirement, including when a scheduled job has no active install.
                await scheduling.Stop().WaitAsync(TimeSpan.FromSeconds(10));
            }
            var updateStarted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var updateCancelled = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            using var scheduled = new NativeDownloadQueue("fixture", file, async (product, _, token) =>
            {
                Check(product == first.Product, "Scheduled worker installed the wrong product");
                updateStarted.SetResult();
                try { await Task.Delay(Timeout.Infinite, token); }
                finally
                {
                    updateCancelled.SetResult();
                    await release.Task.WaitAsync(TimeSpan.FromSeconds(10));
                }
            });
            Check(!scheduled.HasDueUpdates(due.AddSeconds(-1)) && scheduled.HasDueUpdates(due),
                "Update schedule did not survive restart");
            await scheduled.StartDueUpdates(due);
            await updateStarted.Task.WaitAsync(TimeSpan.FromSeconds(10));
            var stop = scheduled.Stop();
            try
            {
                await updateCancelled.Task.WaitAsync(TimeSpan.FromSeconds(10));
                Check(!stop.IsCompleted, "The retiring queue reported stopped before its worker drained");
                try
                {
                    using var competing = new NativeDownloadQueue("fixture", file, (_, _, _) => Task.CompletedTask);
                    throw new InvalidOperationException("Retiring queue released the account lease during install");
                }
                catch (IOException) { }
            }
            finally { release.TrySetResult(); }
            await stop.WaitAsync(TimeSpan.FromSeconds(10));
            using var recovered = new NativeDownloadQueue("fixture", file, (_, _, _) => Task.CompletedTask);
            Check(recovered.Snapshot().Single(job => job.product == first.Product).state == "paused",
                "Interrupted scheduled update did not recover as paused");
        }
        finally { Directory.Delete(folder, true); }
    }
}
