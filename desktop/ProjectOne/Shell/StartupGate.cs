using System;

namespace SysOne.ProjectOne;

// Startup is an idempotent readiness gate, not a timed UI overlay. The home
// workspace is rendered immediately; only local preference loading gates actions.
internal sealed class StartupGate
{
    public bool IsFinished { get; private set; }
    public event Action? Completed;

    public void Stop()
    {
        if (IsFinished) return;
        IsFinished = true;
        Completed?.Invoke();
    }
}
