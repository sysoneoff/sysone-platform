using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using Polyline = Microsoft.UI.Xaml.Shapes.Polyline;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Serialization;
using Windows.Foundation;
using Windows.UI;

namespace SysOne.ProjectOne;

internal sealed class CanvasState
{
    [JsonPropertyName("title")] public string Title { get; set; } = "";
    [JsonPropertyName("strokes")] public List<int[]> Strokes { get; set; } = new();
}

// Native WinUI adapter for the signed canvas/1 document and account-scoped save.
internal sealed class NativeCanvasRuntime : IDisposable
{
    private const int MaxFile = 2_097_152;
    private Window? window;
    private InstalledLaunch? launch;
    private CanvasState? state;
    private Canvas? canvas;
    private TextBlock? status;
    private List<int>? line;
    private Polyline? liveStroke;
    private int count;
    private bool dirty;
    private bool forceClose;
    public bool Running => window != null;

    private static CanvasState Read(string path)
    {
        NativePackages.NoReparse(path);
        var file = new FileInfo(path);
        if (!file.Exists || file.Length > MaxFile || (file.Attributes & FileAttributes.ReparsePoint) != 0)
            throw new InvalidDataException("Canvas document is unavailable or unsafe.");
        var data = JsonSerializer.Deserialize<CanvasState>(File.ReadAllBytes(path))
            ?? throw new InvalidDataException("Canvas document is invalid.");
        if (data.Strokes == null) data.Strokes = new();
        data.Title ??= "";
        if (data.Strokes.Count > 60_000 || data.Strokes.Any(s => s == null || s.Length % 2 != 0 ||
            s.Any(v => v < 0 || v > 10_000)) || data.Strokes.Sum(s => s.Length) > 120_000)
            throw new InvalidDataException("Canvas coordinates exceed the limit.");
        return data;
    }

    public void Start(InstalledLaunch prepared)
    {
        if (window != null) throw new InvalidOperationException("A canvas is already running.");
        launch = prepared;
        var original = Read(prepared.Entry);
        var save = Path.Combine(prepared.SaveDirectory, prepared.Product + ".json");
        state = File.Exists(save) ? Read(save) : original;
        count = state.Strokes.Sum(s => s.Length);
        canvas = new Canvas { Background = new SolidColorBrush(Color.FromArgb(255, 13, 26, 43)) };
        status = new TextBlock { Text = "Saved locally", VerticalAlignment = VerticalAlignment.Center };
        var saveButton = new Button { Content = "Save" };
        var undoButton = new Button { Content = "Undo" };
        var closeButton = new Button { Content = "Close product" };
        var bar = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 12, Padding = new Thickness(12) };
        bar.Children.Add(new TextBlock { Text = string.IsNullOrWhiteSpace(original.Title) ? "SysOne Canvas" : original.Title,
            VerticalAlignment = VerticalAlignment.Center });
        bar.Children.Add(undoButton);
        bar.Children.Add(saveButton);
        bar.Children.Add(closeButton);
        bar.Children.Add(status);
        var layout = new Grid();
        layout.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        layout.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
        layout.Children.Add(bar);
        Grid.SetRow(canvas, 1);
        layout.Children.Add(canvas);
        var candidate = new Window { Title = original.Title.Length == 0 ? "SysOne Canvas" : original.Title,
            Content = layout };
        try
        {
            canvas.SizeChanged += (_, _) => Draw();
            canvas.PointerPressed += (_, e) =>
            {
                if (!e.GetCurrentPoint(canvas).Properties.IsLeftButtonPressed || count >= 119_998) return;
                line = new List<int>();
                liveStroke = null;
                canvas.CapturePointer(e.Pointer);
                Add(e);
            };
            canvas.PointerMoved += (_, e) => { if (line != null) Add(e); };
            canvas.PointerReleased += (_, e) => Finish(e);
            canvas.PointerCanceled += (_, e) => Finish(e);
            undoButton.Click += (_, _) =>
            {
                if (state.Strokes.Count == 0) return;
                count -= state.Strokes[^1].Length;
                state.Strokes.RemoveAt(state.Strokes.Count - 1);
                dirty = true;
                status.Text = "Unsaved changes";
                Draw();
            };
            saveButton.Click += (_, _) => { try { Save(); } catch { status.Text = "Save failed. Check the disk and retry."; } };
            closeButton.Click += (_, _) => RequestClose();
            candidate.AppWindow.Closing += (_, e) =>
            {
                if (forceClose) return;
                e.Cancel = !SaveBeforeClose();
            };
            candidate.Closed += (_, _) =>
            {
                window = null;
                launch?.Dispose();
                launch = null;
                canvas = null;
                state = null;
            };
            window = candidate;
            candidate.Activate();
            Draw();
            ProductTools.AddCaptureControls(candidate, bar, prepared, () => window == candidate, Capture);
        }
        catch
        {
            if (window != null) Dispose();
            else prepared.Dispose();
            throw;
        }
    }

    private void Add(PointerRoutedEventArgs e)
    {
        if (canvas == null || line == null || count + line.Count >= 119_998) return;
        var point = e.GetCurrentPoint(canvas).Position;
        line.Add(Math.Clamp((int)(point.X * 10_000 / Math.Max(1, canvas.ActualWidth)), 0, 10_000));
        line.Add(Math.Clamp((int)(point.Y * 10_000 / Math.Max(1, canvas.ActualHeight)), 0, 10_000));
        if (liveStroke == null)
        {
            liveStroke = new Polyline { Stroke = new SolidColorBrush(Color.FromArgb(255, 152, 199, 245)),
                StrokeThickness = 3 };
            canvas.Children.Add(liveStroke);
        }
        liveStroke.Points.Add(point);
    }

    private void Finish(PointerRoutedEventArgs? e)
    {
        if (canvas != null && e != null) canvas.ReleasePointerCapture(e.Pointer);
        if (line == null) return;
        if (line.Count >= 2)
        {
            state!.Strokes.Add(line.ToArray());
            count += line.Count;
            dirty = true;
            if (status != null) status.Text = "Unsaved changes";
        }
        line = null;
        liveStroke = null;
        Draw();
    }

    private void Draw()
    {
        if (canvas == null || state == null) return;
        canvas.Children.Clear();
        liveStroke = null;
        Polyline? Stroke(IReadOnlyList<int> values)
        {
            if (values.Count < 2) return null;
            var shape = new Polyline { Stroke = new SolidColorBrush(Color.FromArgb(255, 152, 199, 245)),
                StrokeThickness = 3 };
            for (var i = 0; i + 1 < values.Count; i += 2)
                shape.Points.Add(new Point(values[i] * canvas.ActualWidth / 10_000,
                    values[i + 1] * canvas.ActualHeight / 10_000));
            canvas.Children.Add(shape);
            return shape;
        }
        foreach (var stroke in state.Strokes) Stroke(stroke);
        if (line != null) liveStroke = Stroke(line);
    }

    private void Save()
    {
        Finish(null);
        if (launch == null || state == null) return;
        var path = Path.Combine(launch.SaveDirectory, launch.Product + ".json");
        NativePackages.NoReparse(path);
        Directory.CreateDirectory(launch.SaveDirectory);
        NativePackages.NoReparse(path);
        if (File.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            throw new InvalidDataException("Canvas save path is redirected.");
        var bytes = JsonSerializer.SerializeToUtf8Bytes(state);
        if (bytes.Length > MaxFile) throw new InvalidDataException("Canvas save exceeds the limit.");
        var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllBytes(temp, bytes);
            File.Move(temp, path, true);
        }
        finally { if (File.Exists(temp)) File.Delete(temp); }
        dirty = false;
        if (status != null) status.Text = "Saved locally";
    }

    public bool RequestClose()
    {
        if (!SaveBeforeClose()) return false;
        window?.Close();
        return !Running;
    }

    private bool SaveBeforeClose()
    {
        Finish(null);
        if (!dirty) return true;
        try { Save(); return true; }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            if (status != null) status.Text = "Save failed. Fix the disk and retry, or force stop from Library.";
            return false;
        }
    }

    public void Activate() => ProductTools.Restore(window);

    private async System.Threading.Tasks.Task<byte[]> Capture()
    {
        var target = canvas ?? throw new InvalidOperationException("Canvas is closed.");
        var width = target.ActualWidth;
        var height = target.ActualHeight;
        if (width < 1 || height < 1) throw new InvalidOperationException("Canvas has no visible area.");
        var scale = Math.Min(1, 1920 / Math.Max(width, height));
        var bitmap = new Microsoft.UI.Xaml.Media.Imaging.RenderTargetBitmap();
        await bitmap.RenderAsync(target, Math.Max(1, (int)(width * scale)), Math.Max(1, (int)(height * scale)));
        var buffer = await bitmap.GetPixelsAsync();
        using var reader = Windows.Storage.Streams.DataReader.FromBuffer(buffer);
        var pixels = new byte[buffer.Length];
        reader.ReadBytes(pixels);
        using var png = new Windows.Storage.Streams.InMemoryRandomAccessStream();
        var encoder = await Windows.Graphics.Imaging.BitmapEncoder.CreateAsync(Windows.Graphics.Imaging.BitmapEncoder.PngEncoderId, png);
        encoder.SetPixelData(Windows.Graphics.Imaging.BitmapPixelFormat.Bgra8, Windows.Graphics.Imaging.BitmapAlphaMode.Ignore,
            (uint)bitmap.PixelWidth, (uint)bitmap.PixelHeight, 96, 96, pixels);
        await encoder.FlushAsync();
        return await ProductTools.ReadPng(png);
    }

    public void Dispose()
    {
        forceClose = true;
        window?.Close();
        window = null;
        launch?.Dispose();
        launch = null;
        canvas = null;
        state = null;
    }
}
