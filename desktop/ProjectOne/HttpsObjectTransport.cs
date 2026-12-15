using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Net.Security;
using System.Security.Authentication;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Globalization;

namespace SysOne.ProjectOne
{
    // The signed wire hash names the immutable object on every approved origin.
    // A prefix is only a retry hint. No bytes leave this buffer until the full
    // object has the expected length and hash.
    internal sealed class ObjectTransfer
    {
        readonly byte[] data;
        readonly string hash;
        readonly string prefixPath;
        int saved;
        bool verified;
        public int Offset { get; private set; }
        public int Size => data.Length;

        public ObjectTransfer(int size, string hash, string prefixFolder = null)
        {
            if (size < 1 || size > PackageFormat.EncryptedSize(16777216) || hash == null ||
                !Regex.IsMatch(hash, @"\A[0-9a-f]{64}\z"))
                throw new InvalidDataException("Invalid object identity.");
            data = new byte[size];
            this.hash = hash;
            if (prefixFolder == null) return;
            prefixPath = Path.Combine(prefixFolder, hash + ".partial");
            try
            {
                CheckPrefixPath();
                using (var input = new FileStream(prefixPath, FileMode.Open, FileAccess.Read, FileShare.Read))
                {
                    if (input.Length <= 0 || input.Length >= Size) return;
                    int bytes = (int)input.Length, read = 0;
                    while (read < bytes)
                    {
                        int count = input.Read(data, read, bytes - read);
                        if (count == 0) return;
                        read += count;
                    }
                    saved = Offset = read;
                }
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }

        public void Reset()
        {
            Offset = 0;
            if (saved != 0) SavePrefix();
        }

        public void ValidateRange(string range, long? length)
        {
            var expected = FormattableString.Invariant($"bytes {Offset}-{Size - 1}/{Size}");
            if (Offset == 0 || range != expected || length != Size - Offset)
            {
                Reset();
                throw new InvalidDataException("Invalid object range.");
            }
        }

        public async Task<byte[]> Read(Stream stream, Action<int> received, CancellationToken token,
            Func<int, CancellationToken, Task> pace, bool exactFraming)
        {
            while (Offset < Size)
            {
                int count = await stream.ReadAsync(data, Offset, Math.Min(65536, Size - Offset), token);
                if (count == 0) throw new InvalidDataException("Incomplete object.");
                Offset += count;
                if (pace != null) await pace(count, token);
                received?.Invoke(count);
                if (Offset < Size && Offset - saved >= 4 * 1024 * 1024) SavePrefix();
            }
            if ((!exactFraming && await stream.ReadAsync(new byte[1], 0, 1, token) != 0) ||
                PackageFormat.Digest(data) != hash)
            {
                Reset();
                throw new InvalidDataException("Object length or checksum mismatch.");
            }
            verified = true;
            return data;
        }

        public void SavePrefix()
        {
            if (prefixPath == null) return;
            string pending = null;
            try
            {
                CheckPrefixPath();
                if (verified || Offset == 0 || Offset == Size)
                {
                    File.Delete(prefixPath);
                    saved = 0;
                }
                else if (Offset != saved)
                {
                    pending = prefixPath + "." + Guid.NewGuid().ToString("N") + ".tmp";
                    using (var output = new FileStream(pending, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                        output.Write(data, 0, Offset);
                    if (File.Exists(prefixPath)) File.Replace(pending, prefixPath, null);
                    else File.Move(pending, prefixPath);
                    saved = Offset;
                }
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            finally
            {
                if (pending != null)
                    try { File.Delete(pending); }
                    catch (IOException) { }
                    catch (UnauthorizedAccessException) { }
            }
        }

        private void CheckPrefixPath()
        {
            for (var directory = new DirectoryInfo(Path.GetDirectoryName(prefixPath)); directory != null; directory = directory.Parent)
                if ((directory.Attributes & FileAttributes.ReparsePoint) != 0)
                    throw new IOException("Object prefix directory is redirected.");
            if (File.Exists(prefixPath) && (File.GetAttributes(prefixPath) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("Object prefix is redirected.");
        }
    }

    // Explicit IPv4 TCP endpoint pinning for .NET Framework 4.8. DNS is not
    // resolved again by an HTTP stack. TLS still validates the signed DNS name.
    // Static object contract: HTTP/1.1, exact Content-Length, no redirect,
    // chunked transfer, compression, proxy, cookies or authorization.
    public static class HttpsObjectTransport
    {
        public static bool ValidOrigin(string value)
        {
            if(value==null||value.Length>261||!Regex.IsMatch(value,@"\Ahttps://[a-z][a-z0-9.-]+\z"))return false;
            string h=value.Substring(8);
            var labels=h.Split('.');
            if(labels.Length<2||labels.Any(x=>!Regex.IsMatch(x,@"\A[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\z"))||!Regex.IsMatch(labels.Last(),@"\A[a-z]{2,63}\z"))return false;
            if(new[]{"localhost","local","internal","lan","home","test","invalid","example","onion"}.Contains(labels.Last()))return false;
            if(h=="sysone.top"||h=="www.sysone.top"||h.EndsWith(".workers.dev",StringComparison.Ordinal)||h=="github.com"||h.EndsWith(".githubusercontent.com",StringComparison.Ordinal))return false;
            return Uri.TryCreate(value,UriKind.Absolute,out var uri)&&uri.Scheme=="https"&&uri.IsDefaultPort&&uri.Host==h;
        }
        public static bool PublicIPv4(IPAddress address)
        {
            if(address==null||address.AddressFamily!=AddressFamily.InterNetwork)return false;
            byte[] b=address.GetAddressBytes();int a=b[0],c=b[1],d=b[2];
            return !(a==0||a==10||a==127||a>=224||
                (a==100&&c>=64&&c<=127)||(a==169&&c==254)||
                (a==172&&c>=16&&c<=31)||(a==192&&c==168)||
                (a==192&&c==0&&(d==0||d==2))||(a==192&&c==88&&d==99)||
                (a==198&&(c==18||c==19||(c==51&&d==100)))||
                (a==203&&c==0&&d==113));
        }
        public static async Task<byte[]> ReadObject(Stream stream,int size,string hash,Action<int> received,CancellationToken token,Func<int,CancellationToken,Task> pace=null)
            => await ReadResponse(stream,new ObjectTransfer(size,hash),received,token,pace);

        internal static async Task<byte[]> ReadResponse(Stream stream,ObjectTransfer transfer,Action<int> received,
            CancellationToken token,Func<int,CancellationToken,Task> pace=null)
        {
            // BufferedStream is provided by the caller; tests use an in-memory stream.
            byte[] one=new byte[1];int state=0;
            using(var headers=new MemoryStream()){
                while(state<4){
                    if(headers.Length>=16384||await stream.ReadAsync(one,0,1,token)!=1)throw new InvalidDataException("Invalid response header.");
                    int b=one[0];if(b!=13&&b!=10&&(b<32||b>126))throw new InvalidDataException("Invalid response header.");
                    headers.WriteByte((byte)b);
                    state=(state==0||state==2)?(b==13?state+1:0):(b==10?state+1:0);
                }
                var lines=Encoding.ASCII.GetString(headers.ToArray()).Split(new[]{"\r\n"},StringSplitOptions.None);
                var status = Regex.Match(lines[0],@"\AHTTP/1\.[01] (200|206|416)(?: [ -~]*)?\z");
                if (!status.Success || status.Groups[1].Value == "416")
                {
                    transfer.Reset();
                    throw new InvalidDataException("Object server did not return a usable response.");
                }
                int? length = null;
                string range = null;
                foreach(var line in lines.Skip(1).Take(lines.Length-3)){
                    int colon=line.IndexOf(':');if(colon<1||!Regex.IsMatch(line.Substring(0,colon),@"\A[A-Za-z0-9!#$%&'*+.^_~-]+\z"))throw new InvalidDataException("Invalid response header.");
                    string name=line.Substring(0,colon).ToLowerInvariant(),value=line.Substring(colon+1).Trim();
                    if(name=="transfer-encoding"||name=="content-encoding")throw new InvalidDataException("Unsupported object encoding.");
                    if(name=="content-length"){
                        if(length.HasValue||!int.TryParse(value,NumberStyles.None,CultureInfo.InvariantCulture,out int n))throw new InvalidDataException("Invalid object length.");
                        length=n;
                    }
                    if (name == "content-range")
                    {
                        if (range != null) throw new InvalidDataException("Duplicate object range.");
                        range = value;
                    }
                }
                if (status.Groups[1].Value == "206") transfer.ValidateRange(range, length);
                else
                {
                    transfer.Reset();
                    if (length != transfer.Size || range != null) throw new InvalidDataException("Invalid full object response.");
                }
            }
            return await transfer.Read(stream,received,token,pace,exactFraming:true);
        }
        public static async Task<byte[]> Get(string origin,string hash,int size,Action<int> received,CancellationToken token,Func<int,CancellationToken,Task> pace=null)
            => await Get(origin,hash,new ObjectTransfer(size,hash),received,token,pace);

        internal static async Task<byte[]> Get(string origin,string hash,ObjectTransfer transfer,Action<int> received,
            CancellationToken token,Func<int,CancellationToken,Task> pace)
        {
            if(!ValidOrigin(origin)||hash==null||!Regex.IsMatch(hash,@"\A[0-9a-f]{64}\z"))throw new InvalidDataException("Invalid HTTPS target.");
            string host=origin.Substring(8);
            var lookup=Dns.GetHostAddressesAsync(host);
            if(await Task.WhenAny(lookup,Task.Delay(Timeout.Infinite,token))!=lookup)token.ThrowIfCancellationRequested();
            var ips=(await lookup).Where(x=>x.AddressFamily==AddressFamily.InterNetwork).Distinct().ToArray();
            if(ips.Length==0||ips.Any(x=>!PublicIPv4(x)))throw new InvalidDataException("Public IPv4 address required.");
            // DNS result is pinned for the socket. Try at most four addresses.
            foreach(var ip in ips.Take(4)){
                token.ThrowIfCancellationRequested();
                using(var tcp=new TcpClient(AddressFamily.InterNetwork))
                using(var cancel=token.Register(()=>tcp.Close()))
                try{
                    await tcp.ConnectAsync(ip,443);
                    using(var tls=new SslStream(tcp.GetStream(),false)){
                        await tls.AuthenticateAsClientAsync(host,null,SslProtocols.Tls12,true);
                        if (transfer.Offset == transfer.Size) transfer.Reset();
                        var range = transfer.Offset == 0 ? "" : FormattableString.Invariant($"Range: bytes={transfer.Offset}-\r\n");
                        byte[] request=Encoding.ASCII.GetBytes("GET /objects/"+hash+" HTTP/1.1\r\nHost: "+host+"\r\nConnection: close\r\nAccept-Encoding: identity\r\n"+range+"\r\n");
                        await tls.WriteAsync(request,0,request.Length,token);
                        await tls.FlushAsync(token);
                        using(var buffer=new BufferedStream(tls,65536))
                            return await ReadResponse(buffer,transfer,received,token,pace);
                    }
                }catch(SocketException){token.ThrowIfCancellationRequested();}
                 catch(AuthenticationException){token.ThrowIfCancellationRequested();}
                 catch(ObjectDisposedException){token.ThrowIfCancellationRequested();}
                 catch(IOException){token.ThrowIfCancellationRequested();}
            }
            throw new IOException("HTTPS object unavailable or invalid.");
        }
    }
}
