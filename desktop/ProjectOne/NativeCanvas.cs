using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.Serialization;
using System.Windows.Forms;

namespace SysOne.ProjectOne
{
    // Each native adapter owns one child surface. It never receives shell cookies or a filesystem root.
    internal interface INativeProduct : IDisposable
    {
        Control Surface { get; }
        byte[] Save();
        void Suspend(bool value);
        Bitmap Capture();
    }

    [DataContract]
    internal sealed class CanvasDocument
    {
        [DataMember]
        public string title = "";

        [DataMember]
        public List<int[]> strokes;
    }

    internal sealed class NativeCanvas : Control, INativeProduct
    {
        readonly CanvasDocument document;
        List<int> line;
        bool paused;
        int count;

        public NativeCanvas(byte[] entry, byte[] save)
        {
            if (entry.Length > 2097152 || (save != null && save.Length > 2097152))
                throw new InvalidDataException("Canvas juda katta.");
            var original = PackageFormat.Parse<CanvasDocument>(entry);
            document = save == null ? original : PackageFormat.Parse<CanvasDocument>(save);
            if (document.strokes == null)
                document.strokes = new List<int[]>();
            foreach (var stroke in document.strokes)
            {
                if (stroke == null || stroke.Length % 2 != 0)
                    throw new InvalidDataException("Canvas nuqtalari yaroqsiz.");
                foreach (var v in stroke)
                    if (v < 0 || v > 10000)
                        throw new InvalidDataException("Canvas koordinatasi yaroqsiz.");
                count += stroke.Length;
            }
            if (count > 120000)
                throw new InvalidDataException("Canvas sig‘imi to‘lgan.");
            AccessibleName = string.IsNullOrEmpty(original.title)
                ? "SysOne Canvas"
                : original.title;
            AccessibleRole = AccessibleRole.Graphic;
            SetStyle(
                ControlStyles.Selectable
                    | ControlStyles.ResizeRedraw
                    | ControlStyles.OptimizedDoubleBuffer
                    | ControlStyles.AllPaintingInWmPaint
                    | ControlStyles.UserPaint,
                true
            );
            TabStop = true;
            Dock = DockStyle.Fill;
            BackColor = Color.FromArgb(13, 26, 43);
            ForeColor = Color.FromArgb(152, 199, 245);
        }

        public Control Surface
        {
            get { return this; }
        }

        int Coord(int n, int extent)
        {
            return Math.Max(0, Math.Min(10000, (int)(10000.0 * n / Math.Max(1, extent))));
        }

        void Append(MouseEventArgs e)
        {
            if (line == null || count + line.Count >= 119998)
                return;
            line.Add(Coord(e.X, Width));
            line.Add(Coord(e.Y, Height));
            Invalidate();
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (paused || e.Button != MouseButtons.Left)
                return;
            Focus();
            line = new List<int>();
            Capture = true;
            Append(e);
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            if (!paused)
                Append(e);
        }

        void Finish()
        {
            if (line != null && line.Count >= 2)
            {
                document.strokes.Add(line.ToArray());
                count += line.Count;
            }
            line = null;
            Capture = false;
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            Finish();
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (!paused && e.Control && e.KeyCode == Keys.Z && document.strokes.Count > 0)
            {
                int i = document.strokes.Count - 1;
                count -= document.strokes[i].Length;
                document.strokes.RemoveAt(i);
                Invalidate();
            }
        }

        void Render(Graphics g)
        {
            g.Clear(BackColor);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (var pen = new Pen(ForeColor, 3))
            {
                Action<IList<int>> draw = points =>
                {
                    if (points.Count < 2)
                        return;
                    var prev = new PointF(points[0] * Width / 10000f, points[1] * Height / 10000f);
                    if (points.Count == 2)
                        g.DrawEllipse(pen, prev.X, prev.Y, 1, 1);
                    for (int i = 2; i < points.Count; i += 2)
                    {
                        var next = new PointF(
                            points[i] * Width / 10000f,
                            points[i + 1] * Height / 10000f
                        );
                        g.DrawLine(pen, prev, next);
                        prev = next;
                    }
                };
                foreach (var stroke in document.strokes)
                    draw(stroke);
                if (line != null)
                    draw(line);
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            Render(e.Graphics);
        }

        public byte[] Save()
        {
            Finish();
            return PackageFormat.Serialize(document);
        }

        public void Suspend(bool value)
        {
            paused = value;
            Finish();
        }

        Bitmap INativeProduct.Capture()
        {
            var bitmap = new Bitmap(Math.Max(1, Width), Math.Max(1, Height));
            using (var g = Graphics.FromImage(bitmap))
                Render(g);
            return bitmap;
        }
    }
}
