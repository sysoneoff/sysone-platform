using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace SysOne.ProjectOne
{
    // RIFF AVI with one MJPEG stream. Product frames only. Size and time are bounded.
    public sealed class MotionJpeg : IDisposable
    {
        readonly FileStream stream;
        readonly BinaryWriter writer;
        readonly string path,
            partial;
        readonly List<Tuple<int, int>> index = new List<Tuple<int, int>>();
        readonly long avihFrames,
            strhFrames,
            moviLength,
            moviBase;
        bool closed;

        static byte[] Four(string s)
        {
            return Encoding.ASCII.GetBytes(s);
        }

        void Code(string s)
        {
            writer.Write(Four(s));
        }

        long Begin(string tag)
        {
            Code(tag);
            var p = stream.Position;
            writer.Write(0);
            return p;
        }

        void Patch(long at, int value)
        {
            long end = stream.Position;
            stream.Position = at;
            writer.Write(value);
            stream.Position = end;
        }

        void End(long field)
        {
            long len = stream.Position - field - 4;
            Patch(field, (int)len);
            if ((len & 1) != 0)
                writer.Write((byte)0);
        }

        public MotionJpeg(string file, int width, int height, int fps)
        {
            if (width < 1 || height < 1 || width > 4096 || height > 2160 || fps < 1 || fps > 30)
                throw new ArgumentOutOfRangeException("codec");
            path = file;
            partial = file + ".partial";
            stream = new FileStream(
                partial,
                FileMode.CreateNew,
                FileAccess.ReadWrite,
                FileShare.Read
            );
            writer = new BinaryWriter(stream);
            Begin("RIFF");
            Code("AVI ");
            var header = Begin("LIST");
            Code("hdrl");
            var main = Begin("avih");
            writer.Write(1000000 / fps);
            writer.Write(0);
            writer.Write(0);
            writer.Write(0x10);
            avihFrames = stream.Position;
            writer.Write(0);
            writer.Write(0);
            writer.Write(1);
            writer.Write(width * height * 3);
            writer.Write(width);
            writer.Write(height);
            writer.Write(new byte[16]);
            End(main);
            var strlist = Begin("LIST");
            Code("strl");
            var sh = Begin("strh");
            Code("vids");
            Code("MJPG");
            writer.Write(0);
            writer.Write(0);
            writer.Write(0);
            writer.Write(1);
            writer.Write(fps);
            writer.Write(0);
            strhFrames = stream.Position;
            writer.Write(0);
            writer.Write(width * height * 3);
            writer.Write(-1);
            writer.Write(0);
            writer.Write((short)0);
            writer.Write((short)0);
            writer.Write((short)width);
            writer.Write((short)height);
            End(sh);
            var fmt = Begin("strf");
            writer.Write(40);
            writer.Write(width);
            writer.Write(height);
            writer.Write((short)1);
            writer.Write((short)24);
            Code("MJPG");
            writer.Write(width * height * 3);
            writer.Write(new byte[16]);
            End(fmt);
            End(strlist);
            End(header);
            moviLength = Begin("LIST");
            moviBase = stream.Position;
            Code("movi");
        }

        public void Frame(byte[] jpeg)
        {
            if (closed)
                throw new ObjectDisposedException("capture");
            if (jpeg == null || jpeg.Length < 4 || jpeg[0] != 255 || jpeg[1] != 216)
                throw new InvalidDataException("JPEG invalid");
            if (stream.Position + jpeg.Length > 512L * 1024 * 1024 || index.Count >= 21600)
                throw new IOException("Yozuv limiti tugadi.");
            var offset = (int)(stream.Position - moviBase);
            var f = Begin("00dc");
            writer.Write(jpeg);
            End(f);
            index.Add(Tuple.Create(offset, jpeg.Length));
        }

        public void Dispose()
        {
            if (closed)
                return;
            closed = true;
            try
            {
                End(moviLength);
                var idx = Begin("idx1");
                foreach (var e in index)
                {
                    Code("00dc");
                    writer.Write(0x10);
                    writer.Write(e.Item1);
                    writer.Write(e.Item2);
                }
                End(idx);
                Patch(avihFrames, index.Count);
                Patch(strhFrames, index.Count);
                Patch(4, (int)stream.Length - 8);
                writer.Flush();
                stream.Flush(true);
            }
            finally
            {
                writer.Dispose();
                stream.Dispose();
            }
            if (index.Count == 0)
                File.Delete(partial);
            else
                File.Move(partial, path);
        }

        internal void Discard()
        {
            if (closed)
                return;
            closed = true;
            try { writer.Dispose(); }
            finally
            {
                stream.Dispose();
                File.Delete(partial);
            }
        }
    }
}
