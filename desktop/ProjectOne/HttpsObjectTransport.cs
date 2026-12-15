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
        {
            if(size<1||size>PackageFormat.EncryptedSize(16777216)||hash==null||!Regex.IsMatch(hash,@"\A[0-9a-f]{64}\z"))throw new InvalidDataException("Invalid object identity.");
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
                if(!Regex.IsMatch(lines[0],@"\AHTTP/1\.[01] 200(?: [ -~]*)?\z"))throw new InvalidDataException("Object server must return HTTP 200.");
                bool length=false;
                foreach(var line in lines.Skip(1).Take(lines.Length-3)){
                    int colon=line.IndexOf(':');if(colon<1||!Regex.IsMatch(line.Substring(0,colon),@"\A[A-Za-z0-9!#$%&'*+.^_~-]+\z"))throw new InvalidDataException("Invalid response header.");
                    string name=line.Substring(0,colon).ToLowerInvariant(),value=line.Substring(colon+1).Trim();
                    if(name=="transfer-encoding"||name=="content-encoding")throw new InvalidDataException("Unsupported object encoding.");
                    if(name=="content-length"){
                        if(length||!int.TryParse(value,NumberStyles.None,CultureInfo.InvariantCulture,out int n)||n!=size)throw new InvalidDataException("Invalid object length.");
                        length=true;
                    }
                }
                if(!length)throw new InvalidDataException("Content-Length required.");
            }
            byte[] data=new byte[size];int offset=0;
            while(offset<size){
                int n=await stream.ReadAsync(data,offset,Math.Min(65536,size-offset),token);
                if(n==0)throw new InvalidDataException("Incomplete object.");
                if(pace!=null)await pace(n,token);
                offset+=n;received?.Invoke(n);
            }
            if(PackageFormat.Digest(data)!=hash)throw new InvalidDataException("Object checksum mismatch.");
            return data;
        }
        public static async Task<byte[]> Get(string origin,string hash,int size,Action<int> received,CancellationToken token,Func<int,CancellationToken,Task> pace=null)
        {
            if(!ValidOrigin(origin)||hash==null||!Regex.IsMatch(hash,@"\A[0-9a-f]{64}\z")||size<1||size>PackageFormat.EncryptedSize(16777216))throw new InvalidDataException("Invalid HTTPS target.");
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
                        byte[] request=Encoding.ASCII.GetBytes("GET /objects/"+hash+" HTTP/1.1\r\nHost: "+host+"\r\nConnection: close\r\nAccept-Encoding: identity\r\n\r\n");
                        await tls.WriteAsync(request,0,request.Length,token);
                        await tls.FlushAsync(token);
                        using(var buffer=new BufferedStream(tls,65536))
                            return await ReadObject(buffer,size,hash,received,token,pace);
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
