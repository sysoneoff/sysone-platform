using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Security.Cryptography;
using SysOne.ProjectOne;

static class HttpsObjectFixture
{
    static void Check(bool ok){if(!ok)throw new Exception("HTTPS fixture assertion failed");}
    static async Task Reject(Func<Task> action){
        try{await action();}catch(InvalidDataException){return;}
        throw new Exception("Expected HTTPS rejection");
    }
    public static async Task Run(){
        foreach(string host in new[]{"https://game.example.com","https://mirror.example.com"})Check(HttpsObjectTransport.ValidOrigin(host));
        foreach(string host in new[]{"http://game.example.com","https://GAME.example.com","https://game.example.com/","https://game.example.com:443","https://a@game.example.com","https://127.0.0.1","https://[::1]","https://game.local","https://game.example.com?x=1","https://game.example.com#x","https://game.example.com/path","https://sysone.top","https://www.sysone.top","https://sysone-launcher-staging.sysoneoff.workers.dev","https://github.com","https://a..example.com","https://-a.example.com"})Check(!HttpsObjectTransport.ValidOrigin(host));
        foreach(string ip in new[]{"0.0.0.0","10.0.0.1","127.0.0.1","100.64.0.1","169.254.169.254","172.16.0.1","192.168.0.1","192.0.2.1","198.18.0.1","198.51.100.1","203.0.113.1","224.0.0.1","255.255.255.255","::1","::ffff:127.0.0.1"})Check(!HttpsObjectTransport.PublicIPv4(IPAddress.Parse(ip)));
        Check(HttpsObjectTransport.PublicIPv4(IPAddress.Parse("8.8.8.8")));
        byte[] body=Encoding.ASCII.GetBytes("test");
        string hash=PackageFormat.Digest(body);
        Task<byte[]> Read(string header,string data="test")=>HttpsObjectTransport.ReadObject(new MemoryStream(Encoding.ASCII.GetBytes(header+data)),4,hash,null,CancellationToken.None);
        Check((await Read("HTTP/1.1 200 OK\r\nContent-Length: 4\r\n\r\n")).SequenceEqual(body));
        var paced = 0;
        var wire = Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Length: 4\r\n\r\ntest");
        using (var stream = new MemoryStream(wire))
            Check((await HttpsObjectTransport.ReadObject(stream, 4, hash, null, CancellationToken.None,
                (count, token) => { paced += count; return Task.CompletedTask; })).SequenceEqual(body));
        Check(paced == body.Length);
        foreach(string header in new[]{"HTTP/1.1 302 Found\r\nContent-Length: 4\r\n\r\n","HTTP/1.1 200 OK\r\n\r\n","HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\n","HTTP/1.1 200 OK\r\nContent-Length: 4\r\nContent-Length: 4\r\n\r\n","HTTP/1.1 200 OK\r\nContent-Length: 4\r\nTransfer-Encoding: chunked\r\n\r\n","HTTP/1.1 200 OK\r\nContent-Length: 4\r\nContent-Encoding: gzip\r\n\r\n","HTTP/1.1 200 OK\r\nX-Large: "+new string('a',17000)+"\r\nContent-Length: 4\r\n\r\n"})await Reject(()=>Read(header));
        await Reject(()=>Read("HTTP/1.1 200 OK\r\nContent-Length: 4\r\n\r\n","bad!"));
        await Reject(()=>Read("HTTP/1.1 200 OK\r\nContent-Length: 4\r\n\r\n","te"));
        var transfer = new ObjectTransfer(body.Length, hash);
        Task<byte[]> Retry(string header, string data) => HttpsObjectTransport.ReadResponse(
            new MemoryStream(Encoding.ASCII.GetBytes(header + data)), transfer, null, CancellationToken.None);
        const string full = "HTTP/1.1 200 OK\r\nContent-Length: 4\r\n\r\n";
        const string tail = "HTTP/1.1 206 Partial Content\r\nContent-Length: 2\r\nContent-Range: bytes 2-3/4\r\n\r\n";
        await Reject(() => Retry(tail, "st"));
        await Reject(() => Retry(full, "te"));
        Check(transfer.Offset == 2);
        Check((await Retry(tail, "st")).SequenceEqual(body));
        await Reject(() => Retry(full, "te"));
        await Reject(() => Retry(tail.Replace("2-3/4", "1-2/4"), "st"));
        Check(transfer.Offset == 0);
        await Reject(() => Retry(full, "ba"));
        await Reject(() => Retry(tail, "st"));
        Check(transfer.Offset == 0);
        await Reject(() => Retry(full, "ba"));
        Check((await Retry(full, "test")).SequenceEqual(body));
        await Reject(() => Retry(full, "te"));
        await Reject(() => Retry("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Length: 0\r\n\r\n", ""));
        Check(transfer.Offset == 0 && (await Retry(full, "test")).SequenceEqual(body));
        var folder = Path.Combine(Path.GetTempPath(), "sysone-prefix-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        try
        {
            transfer = new ObjectTransfer(body.Length, hash, folder);
            await Reject(() => Retry(full, "te"));
            transfer.SavePrefix();
            transfer = new ObjectTransfer(body.Length, hash, folder);
            Check(transfer.Offset == 2);
            Check((await Retry(tail, "st")).SequenceEqual(body));
            transfer.SavePrefix();
            Check(!Directory.EnumerateFileSystemEntries(folder).Any());
            File.WriteAllText(Path.Combine(folder, hash + ".partial"), "ba");
            transfer = new ObjectTransfer(body.Length, hash, folder);
            await Reject(() => Retry(tail, "st"));
            Check(transfer.Offset == 0 && !Directory.EnumerateFileSystemEntries(folder).Any());
        }
        finally { Directory.Delete(folder, true); }
        using(var rsa=RSA.Create(2048)){
            var p=rsa.ExportParameters(false);var key=new PublicKey{modulus=Convert.ToBase64String(p.Modulus),exponent=Convert.ToBase64String(p.Exponent)};
            var m=new PackageManifest{schema=1,product="fixture",version="1.0",runtime="windows.exe/1",entry="Game.exe",files=new[]{new PackageFile{path="Game.exe",bytes=4,sha256=hash,chunks=new[]{new Chunk{sha256=hash,bytes=4}}}},distribution=new DistributionSpec{provider="https-objects",origins=new[]{"https://game.example.com"}}};
            Envelope Sign(){var raw=PackageFormat.Serialize(m);return new Envelope{manifest=Convert.ToBase64String(raw),signature=Convert.ToBase64String(rsa.SignData(raw,HashAlgorithmName.SHA256,RSASignaturePadding.Pkcs1))};}
            Check(PackageFormat.Verify(Sign(),"fixture",key).distribution.origins.Length==1);
            await Reject(()=>Task.Run(()=>NativeReleaseUploader.Plan(Sign(),key)));
            m.distribution.origins=new[]{"https://127.0.0.1"};await Reject(()=>Task.Run(()=>PackageFormat.Verify(Sign(),"fixture",key)));
        }
    }
}
