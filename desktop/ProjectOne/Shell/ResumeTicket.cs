#nullable enable
using System;
using System.Text.Json;

namespace SysOne.ProjectOne;

// Metadata for an acknowledged cooperative checkpoint, not a process snapshot.
internal sealed record ResumeTicket(string Version, string Slot, DateTimeOffset? SavedAt = null, string? Generation = null)
{
    internal static ResumeTicket? Parse(byte[] bytes, string installedVersion)
    {
        if (bytes.Length == 0 || bytes.Length > 1024) return null;
        try
        {
            var ticket = JsonSerializer.Deserialize<ResumeTicket>(bytes);
            if (ticket == null || ticket.Version != installedVersion || !PackageFormat.Id(ticket.Slot)) return null;
            // Legacy Version/Slot files are supported. New files carry a complete generation pair.
            if (ticket.SavedAt.HasValue != (ticket.Generation != null)) return null;
            if (ticket.Generation != null && !Guid.TryParseExact(ticket.Generation, "N", out _)) return null;
            return ticket;
        }
        catch (JsonException) { return null; }
    }

    internal static ResumeTicket Create(string version, string slot)
    {
        if (!PackageFormat.Id(slot)) throw new System.IO.InvalidDataException("Invalid resume slot.");
        return new ResumeTicket(version, slot, DateTimeOffset.UtcNow, Guid.NewGuid().ToString("N"));
    }
}
