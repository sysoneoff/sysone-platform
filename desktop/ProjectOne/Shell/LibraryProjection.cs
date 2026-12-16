#nullable enable
using System;
using System.Linq;

namespace SysOne.ProjectOne;

// Filter only server-returned ownership. A disk package is not a license.
internal static class LibraryProjection
{
    internal static OwnedProduct[] Filter(OwnedProduct[] owned, string[] installed, string query, int state, int order)
    {
        var present = installed.ToHashSet(StringComparer.Ordinal);
        var visible = owned.Where(p => p.Name.Contains(query.Trim(), StringComparison.CurrentCultureIgnoreCase) &&
            (state == 0 || state == 1 && present.Contains(p.Product) || state == 2 && !present.Contains(p.Product)));
        return (order == 1 ? visible.OrderByDescending(p => p.Name, StringComparer.CurrentCultureIgnoreCase) :
            visible.OrderBy(p => p.Name, StringComparer.CurrentCultureIgnoreCase))
            .ThenBy(p => p.Product, StringComparer.Ordinal).ToArray();
    }
}
