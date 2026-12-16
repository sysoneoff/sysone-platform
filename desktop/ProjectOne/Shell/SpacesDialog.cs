using System;
using System.Linq;
using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace SysOne.ProjectOne;

internal static class SpacesDialog
{
    public static async Task<SpaceLayout?> Edit(XamlRoot root, SpaceLayout source, Product[] catalog, string? selectedId, bool signedIn)
    {
        // Copies isolate cancel from the live preference record.
        var spaces = source.Spaces.Select(s => s with { Pins = s.Pins.ToArray() }).ToList();
        var active = source.Active;
        var chooser = new ComboBox { Header = "Space", MinWidth = 240 };
        var name = new TextBox { Header = "New space name", MaxLength = 32 };
        var message = new TextBlock { TextWrapping = TextWrapping.Wrap };
        var list = new ListView { MaxHeight = 180, SelectionMode = ListViewSelectionMode.Single };
        var available = new ComboBox { Header = "Add published product", MinWidth = 240, MaxWidth = 360,
            ItemsSource = catalog.GroupBy(p => p.ProductId, StringComparer.Ordinal).Select(g => g.First())
                .OrderBy(p => p.Name, StringComparer.CurrentCultureIgnoreCase).ToArray() };
        available.SelectedItem = ((Product[])available.ItemsSource).FirstOrDefault(p => p.ProductId == selectedId);
        var add = new Button { Content = "Pin product" };
        var remove = new Button { Content = "Unpin" };
        var up = new Button { Content = "Move up" };
        var down = new Button { Content = "Move down" };
        var create = new Button { Content = "New space" };
        var reset = new Button { Content = "Reset space" };
        var delete = new Button { Content = "Delete custom space" };
        var defaults = SpaceLayout.Default();
        bool updating = false;
        var labels = catalog.GroupBy(p => p.ProductId, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First().Name, StringComparer.Ordinal);
        HomeSpace Selected() => spaces.First(s => s.Name == active);
        void Draw(int selected = -1)
        {
            updating = true;
            chooser.ItemsSource = spaces.Select(s => s.Name).ToArray();
            chooser.SelectedItem = active;
            var space = Selected();
            list.ItemsSource = space.Pins.Select(id => labels.TryGetValue(id, out var label) ? label : "Unavailable product").ToArray();
            list.SelectedIndex = selected >= 0 && selected < space.Pins.Length ? selected : -1;
            delete.IsEnabled = !defaults.Spaces.Any(s => s.Name == active);
            message.Text = space.Filter switch
            {
                "all" => "All published products; pins appear first.",
                "games" => "Games; pins appear first.",
                "apps" => "Applications; pins appear first.",
                _ => "Only pinned products that are still published."
            };
            updating = false;
        }
        void Replace(string[] pins, int selected = -1)
        {
            var index = spaces.FindIndex(s => s.Name == active);
            spaces[index] = spaces[index] with { Pins = pins };
            Draw(selected);
        }
        chooser.SelectionChanged += (_, _) =>
        {
            if (!updating && chooser.SelectedItem is string chosen) { active = chosen; Draw(); }
        };
        create.Click += (_, _) =>
        {
            var label = name.Text.Trim();
            if (!SpaceLayout.ValidName(label) || spaces.Count >= SpaceLayout.MaxSpaces ||
                spaces.Any(s => string.Equals(s.Name, label, StringComparison.OrdinalIgnoreCase)))
            { message.Text = "Use a unique name, up to 32 characters. Space limit: 12."; return; }
            spaces.Add(new HomeSpace(label, "pins", Array.Empty<string>()));
            active = label;
            name.Text = "";
            Draw();
        };
        add.Click += (_, _) =>
        {
            if (available.SelectedItem is not Product p || !SpaceLayout.ValidId(p.ProductId)) return;
            var space = Selected();
            if ((space.Filter == "games" && p.Kind != "GAME") || (space.Filter == "apps" && p.Kind != "SOFTWARE"))
            { message.Text = "Choose a product matching this space."; return; }
            if (space.Pins.Contains(p.ProductId, StringComparer.Ordinal)) { message.Text = "Already pinned."; return; }
            if (space.Pins.Length >= SpaceLayout.MaxPins) { message.Text = "This space holds up to 16 pins."; return; }
            Replace(space.Pins.Append(p.ProductId).ToArray(), space.Pins.Length);
        };
        remove.Click += (_, _) =>
        {
            var i = list.SelectedIndex;
            if (i >= 0) Replace(Selected().Pins.Where((_, index) => index != i).ToArray());
        };
        void Move(int direction)
        {
            var i = list.SelectedIndex;
            var pins = Selected().Pins.ToArray();
            var target = i + direction;
            if (i < 0 || target < 0 || target >= pins.Length) return;
            (pins[i], pins[target]) = (pins[target], pins[i]);
            Replace(pins, target);
        }
        up.Click += (_, _) => Move(-1);
        down.Click += (_, _) => Move(1);
        reset.Click += (_, _) => Replace(Array.Empty<string>());
        delete.Click += (_, _) =>
        {
            if (defaults.Spaces.Any(s => s.Name == active)) return;
            spaces.RemoveAll(s => s.Name == active);
            active = "All";
            Draw();
        };
        StackPanel Row(params FrameworkElement[] elements)
        {
            var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
            foreach (var element in elements) row.Children.Add(element);
            return row;
        }
        var body = new StackPanel { Spacing = 10 };
        body.Children.Add(new TextBlock { Text = signedIn ? "Saved for your verified staging profile on this device." :
            "Guest: changes last for this session only.", TextWrapping = TextWrapping.Wrap });
        body.Children.Add(chooser);
        body.Children.Add(message);
        body.Children.Add(name);
        body.Children.Add(Row(create, delete));
        body.Children.Add(available);
        body.Children.Add(add);
        body.Children.Add(list);
        body.Children.Add(new ScrollViewer { Content = Row(remove, up, down, reset), HorizontalScrollMode = ScrollMode.Enabled,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Auto, VerticalScrollMode = ScrollMode.Disabled });
        Draw();
        var dialog = new ContentDialog { XamlRoot = root, Title = "Spaces",
            Content = new ScrollViewer { Content = body, MaxHeight = 480, VerticalScrollBarVisibility = ScrollBarVisibility.Auto },
            PrimaryButtonText = "Apply space", CloseButtonText = "Cancel spaces" };
        if (await dialog.ShowAsync() != ContentDialogResult.Primary) return null;
        var result = new SpaceLayout(active, spaces.ToArray());
        return SpaceLayout.Valid(result) ? result : null;
    }
}
