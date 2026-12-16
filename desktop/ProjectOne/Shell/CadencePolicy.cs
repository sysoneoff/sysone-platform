namespace SysOne.ProjectOne;

// Count consecutive informative windows only; ambiguous windows reset both streaks.
internal sealed class CadencePolicy
{
    private int slowWindows, healthyWindows;
    public bool Reduced { get; private set; }

    public bool Observe(int samples, int slow)
    {
        var before = Reduced;
        if (samples < 8 || slow < 0 || slow > samples)
        {
            slowWindows = healthyWindows = 0;
            return false;
        }
        if (slow >= 3 && slow * 4 >= samples)
        {
            slowWindows = System.Math.Min(2, slowWindows + 1);
            healthyWindows = 0;
            if (slowWindows >= 2) Reduced = true;
        }
        else if (slow == 0)
        {
            healthyWindows = System.Math.Min(4, healthyWindows + 1);
            slowWindows = 0;
            if (healthyWindows >= 4) Reduced = false;
        }
        else slowWindows = healthyWindows = 0;
        return before != Reduced;
    }
}
