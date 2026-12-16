using System;

namespace SysOne.ProjectOne;

// Cubic Bezier with linear x (1/3, 2/3) and y control points (0, 1).
// Keep the CPU progress estimate and compositor curve identical.
internal static class MotionCurve
{
    internal static float Ease(double fraction)
    {
        var t = Math.Clamp(fraction, 0.0, 1.0);
        return (float)(t * t * (3 - 2 * t));
    }

    internal static float Progress(float from, float to, double fraction) =>
        from + (to - from) * Ease(fraction);
}
