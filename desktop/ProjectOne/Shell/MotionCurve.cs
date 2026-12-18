using System;

namespace SysOne.ProjectOne;

// Cubic Bezier with linear x (1/3, 2/3) and y control points (0, 1).
// Keep the CPU progress estimate and compositor curve identical.
internal static class MotionCurve
{
    // Master Concept v3 p.17. Mirror public/project-one/platform/motion-engine.mjs.
    internal const int FluidOpen = 420, FluidClose = 360, Balanced = 180, Performance = 90,
        Focus = 200, Rail = 250, Wallpaper = 450, GlassMax = 220, GlassBalanced = 170,
        Soft = 160, Drawer = 200, Profile = 200;
    internal static float Ease(double fraction)
    {
        var t = Math.Clamp(fraction, 0.0, 1.0);
        return (float)(t * t * (3 - 2 * t));
    }

    internal static float Progress(float from, float to, double fraction) =>
        from + (to - from) * Ease(fraction);
}
