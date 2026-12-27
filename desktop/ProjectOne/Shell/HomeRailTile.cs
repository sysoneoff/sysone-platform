using System;
using System.Linq;

namespace SysOne.ProjectOne;

// System routes and catalog products share one rail, never one entitlement.
internal sealed record HomeRailTile(string Key, string Title, string Glyph, string Description, Product? Product = null, double Size = 176)
{
    public string? CoverUrl => Product?.CoverUrl;
    public double ImageWidth => Size - 2;
    public string Subtitle => Product == null ? Description : Product.Compatibility + " · " + Product.Access;
    public override string ToString() => Title;

    internal static HomeRailTile[] Build(Product[] catalog, string query, double size = 176, HomeSpace? space = null)
    {
        var system = new[]
        {
            new HomeRailTile("system:store", "Store", "\uE719", "Discover games and applications."),
            new HomeRailTile("system:help", "Help", "\uE897", "Find offline guides and troubleshooting."),
            new HomeRailTile("system:library", "Library", "\uE8F1", "Open your owned products and manage installations."),
            new HomeRailTile("system:hub", "Smart Hub", "\uE80A", "Review device storage, public catalog and current launcher state.")
        };
        var products = Catalog.Filter(SpaceLayout.Apply(catalog, space), 2, query, 0, 0)
            .GroupBy(p => p.ProductId, StringComparer.Ordinal).Select(group => group.First())
            .Select(p => new HomeRailTile("product:" + p.ProductId, p.Name, p.Kind == "GAME" ? "\uE7FC" : "\uE71D",
                p.Compatibility + " · " + p.Access + Environment.NewLine + p.About, p));
        return system.Concat(products).Select(t => t with { Size = size }).ToArray();
    }
}
