#nullable enable
using System;
using System.Linq;
using System.Collections.Generic;

namespace SysOne.ProjectOne;

internal sealed record DownloadRow(string Id, string Name, string State, string Detail, double? Percent)
{
    public override string ToString() => Name + " · " + Detail;
}

internal static class DownloadOverview
{
    public static DownloadRow[] Build(NativeDownloadJob[] snapshot, OwnedProduct[] owned)
    {
        var names = owned.GroupBy(p => p.Product, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First().Name, StringComparer.Ordinal);
        return snapshot.Where(j => names.ContainsKey(j.product)).Select(j =>
        {
            var measured = j.state == "running" && j.phase is ("download" or "assembling") && j.total > 0;
            var done = Math.Clamp(j.done, 0, Math.Max(0, j.total));
            double? percent = measured ? (double)done / j.total * 100 : null;
            var detail = j.state switch
            {
                "running" => j.phase switch
                {
                    "download" => measured ? $"Downloading {Size(done)} / {Size(j.total)}" : "Downloading · total unknown",
                    "assembling" => measured ? $"Preparing {Size(done)} / {Size(j.total)}" : "Preparing files",
                    "verifying" => "Verifying files",
                    "installing" => "Installing",
                    _ => "Checking authorization and package"
                },
                "scheduled" => j.notBefore is DateTimeOffset time ? $"Scheduled · {time.LocalDateTime:g}" : "Scheduled",
                "queued" => "Queued",
                "paused" => "Paused",
                "failed" => "Failed · retry available in Library",
                "cancelled" => "Cancelled",
                "completed" => "Completed",
                _ => "Unavailable"
            };
            return new DownloadRow(j.product, names[j.product], j.state, detail, percent);
        }).ToArray();
    }
    // Show only a currently running, owned job; never display idle or stale history.
    public static DownloadRow? Active(NativeDownloadJob[] snapshot, OwnedProduct[] owned) =>
        Build(snapshot, owned).FirstOrDefault(row => row.State == "running");

    private static string Size(long bytes) => bytes < 1048576 ? $"{bytes / 1024.0:F1} KiB" : $"{bytes / 1048576.0:F1} MiB";
}
