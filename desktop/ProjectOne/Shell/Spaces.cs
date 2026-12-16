using System;
using System.Linq;
using System.Collections.Generic;

namespace SysOne.ProjectOne;

// Presentation only. A collection never grants ownership or permits a launch.
internal sealed record HomeSpace(string Name, string Filter, string[] Pins);
internal sealed record SpaceLayout(string Active, HomeSpace[] Spaces)
{
    public const int MaxSpaces = 12;
    public const int MaxPins = 16;
    public const int MaxProfiles = 8;
    public static SpaceLayout Default() => new("All", new HomeSpace[]
    {
        new("All", "all", Array.Empty<string>()),
        new("Gaming", "games", Array.Empty<string>()),
        new("Work", "apps", Array.Empty<string>()),
        new("Education", "pins", Array.Empty<string>()),
        new("Creative", "pins", Array.Empty<string>()),
        new("Personal", "pins", Array.Empty<string>())
    });

    public static bool ValidName(string? name) => name is { Length: > 0 and <= 32 } &&
        name == name.Trim() && !name.Any(char.IsControl);
    public static bool ValidId(string? id) => id is { Length: > 0 and <= 96 } &&
        !id.Any(c => char.IsControl(c) || char.IsWhiteSpace(c));
    public static bool Valid(SpaceLayout? value) => value != null && value.Spaces is { Length: > 0 and <= MaxSpaces } &&
        value.Spaces.All(space => space != null && ValidName(space.Name) &&
            space.Filter is ("all" or "games" or "apps" or "pins") &&
            space.Pins is { Length: <= MaxPins } && space.Pins.All(ValidId) &&
            space.Pins.Distinct(StringComparer.Ordinal).Count() == space.Pins.Length) &&
        value.Spaces.Select(space => space.Name).Distinct(StringComparer.OrdinalIgnoreCase).Count() == value.Spaces.Length &&
        value.Spaces.Any(space => space.Name == value.Active) &&
        value.Spaces.Any(space => space.Name == "All" && space.Filter == "all");

    public HomeSpace Selected => Spaces.First(s => s.Name == Active);
    public static Product[] Apply(Product[] catalog, HomeSpace? space)
    {
        if (space == null) return catalog;
        var index = space.Pins.Select((id, i) => (id, i)).ToDictionary(p => p.id, p => p.i, StringComparer.Ordinal);
        return catalog.Where(p => space.Filter switch
        {
            "games" => p.Kind == "GAME",
            "apps" => p.Kind == "SOFTWARE",
            "pins" => index.ContainsKey(p.ProductId),
            _ => true
        }).OrderBy(p => index.TryGetValue(p.ProductId, out var order) ? order : int.MaxValue).ToArray();
    }
}
