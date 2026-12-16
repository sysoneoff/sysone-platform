using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace SysOne.ProjectOne
{
    [DataContract]
    public sealed class PackageManifest
    {
        [DataMember]
        public int schema;

        [DataMember]
        public string product,
            version,
            runtime,
            entry;

        [DataMember]
        public PackageFile[] files;
        [DataMember(EmitDefaultValue=false)] public DistributionSpec distribution;
        [DataMember(EmitDefaultValue=false)] public EncryptionSpec encryption;
    }

    [DataContract]
    public sealed class EncryptionSpec {
        [DataMember] public string algorithm,keyCommitment;
    }
    [DataContract]
    public sealed class DistributionSpec
    {
        [DataMember] public string provider;
        [DataMember(EmitDefaultValue=false)] public string[] repositories;
        [DataMember(EmitDefaultValue=false)] public string[] origins;
    }

    [DataContract]
    public sealed class PackageFile
    {
        [DataMember]
        public string path,
            sha256;

        [DataMember]
        public long bytes;

        [DataMember]
        public Chunk[] chunks;
    }

    [DataContract]
    public sealed class Chunk
    {
        [DataMember]
        public string sha256;

        [DataMember]
        public int bytes;
        [DataMember(EmitDefaultValue=false)] public string cipherSha256;
        [DataMember(EmitDefaultValue=false)] public int cipherBytes;
    }

    [DataContract]
    public sealed class Envelope
    {
        [DataMember]
        public string manifest,
            signature,
            account;
    }

    [DataContract]
    public sealed class PublicKey
    {
        [DataMember]
        public string modulus,
            exponent;
    }

    public static class PackageFormat
    {
        public static T Parse<T>(byte[] bytes)
        {
            using (var stream = new MemoryStream(bytes))
                return (T)new DataContractJsonSerializer(typeof(T)).ReadObject(stream);
        }

        public static byte[] Serialize<T>(T value)
        {
            using (var stream = new MemoryStream())
            {
                new DataContractJsonSerializer(typeof(T)).WriteObject(stream, value);
                return stream.ToArray();
            }
        }

        public static string Hex(byte[] bytes)
        {
            return BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
        }

        public static string Digest(byte[] bytes)
        {
            using (var hash = SHA256.Create())
                return Hex(hash.ComputeHash(bytes));
        }

        public static bool Id(string value)
        {
            return value != null && Regex.IsMatch(value, @"\A[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}\z");
        }

        static bool Hash(string value)
        {
            return value != null && Regex.IsMatch(value, @"\A[0-9a-f]{64}\z");
        }

        public static int EncryptedSize(int n)=>16+16*(n/16+1)+32;
        public static byte[] DecryptPart(byte[] wire,Chunk part,byte[] key){
            if(key==null||key.Length!=64||wire==null||wire.Length!=EncryptedSize(part.bytes)||wire.Length!=part.cipherBytes||Digest(wire)!=part.cipherSha256)throw new InvalidDataException("Shifrlangan bo‘lak yaroqsiz.");
            byte[] aad=Encoding.ASCII.GetBytes("sysone-distribution-v1:"+part.sha256),al=BitConverter.GetBytes((ulong)aad.Length*8);
            if(BitConverter.IsLittleEndian)Array.Reverse(al);
            byte[] macKey=key.Take(32).ToArray(),encKey=key.Skip(32).ToArray();
            try{
                using(var mac=new HMACSHA512(macKey)){
                    mac.TransformBlock(aad,0,aad.Length,aad,0);mac.TransformBlock(wire,0,wire.Length-32,wire,0);mac.TransformFinalBlock(al,0,al.Length);
                    int diff=0;for(int i=0;i<32;i++)diff|=mac.Hash[i]^wire[wire.Length-32+i];
                    if(diff!=0)throw new InvalidDataException("Bo‘lak autentifikatsiyasi xato.");
                }
                using(var aes=Aes.Create()){
                    aes.Key=encKey;aes.IV=wire.Take(16).ToArray();aes.Mode=CipherMode.CBC;aes.Padding=PaddingMode.PKCS7;
                    using(var decrypt=aes.CreateDecryptor()){
                        var plain=decrypt.TransformFinalBlock(wire,16,wire.Length-48);
                        if(plain.Length!=part.bytes||Digest(plain)!=part.sha256)throw new InvalidDataException("Ochilgan bo‘lak nazorat summasi xato.");return plain;
                    }
                }
            }finally{Array.Clear(macKey,0,macKey.Length);Array.Clear(encKey,0,encKey.Length);}
        }
        public static PackageManifest Verify(Envelope envelope, string product, PublicKey key)
        {
            if (
                !Id(product)
                || envelope == null
                || envelope.manifest == null
                || envelope.manifest.Length > 1400000
            )
                throw new InvalidDataException(
                    "Manifest hajmi yoki mahsulot identifikatori yaroqsiz."
                );
            byte[] raw = Convert.FromBase64String(envelope.manifest);
            using (var rsa = RSA.Create())
            {
                rsa.ImportParameters(
                    new RSAParameters
                    {
                        Modulus = Convert.FromBase64String(key.modulus),
                        Exponent = Convert.FromBase64String(key.exponent),
                    }
                );
                if (
                    rsa.KeySize < 2048
                    || !rsa.VerifyData(
                        raw,
                        Convert.FromBase64String(envelope.signature),
                        HashAlgorithmName.SHA256,
                        RSASignaturePadding.Pkcs1
                    )
                )
                    throw new InvalidDataException("Paket imzosi tasdiqlanmadi.");
            }
            var m = Parse<PackageManifest>(raw);
            bool direct = m.runtime == "windows.exe/1";
            if(direct){
                var d=m.distribution;
                if(d==null)throw new InvalidDataException("Tarqatish manzili yaroqsiz.");
                if(d.provider=="https-objects"){
                    if(d.repositories!=null||d.origins==null||d.origins.Length<1||d.origins.Length>4||d.origins.Any(x=>!HttpsObjectTransport.ValidOrigin(x))||d.origins.Distinct(StringComparer.Ordinal).Count()!=d.origins.Length)throw new InvalidDataException("HTTPS tarqatish manzili yaroqsiz.");
                }else{
            if ((m.distribution.origins != null || m.distribution.provider != "github-releases" || m.distribution.repositories == null || m.distribution.repositories.Length < 1 || m.distribution.repositories.Length > 4 || m.distribution.repositories.Any(r => r == null || !Regex.IsMatch(r, @"\A[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}\z") || r.EndsWith(".")) || m.distribution.repositories.Distinct(StringComparer.OrdinalIgnoreCase).Count()!=m.distribution.repositories.Length)) throw new InvalidDataException("Tarqatish manzili yaroqsiz.");
                }
            }
            if (!direct && m.distribution != null) throw new InvalidDataException("Tarqatish formati mos emas.");
            if (
                m.schema != 1
                || m.product != product
                || m.version == null
                || !Regex.IsMatch(m.version, @"\A[0-9A-Za-z][0-9A-Za-z._-]{0,63}\z")
                || !(m.runtime == "web/1" || m.runtime == "native.canvas/1" || direct)
                || m.files == null
                || m.files.Length < 1
                || m.files.Length > 4096
            )
                throw new InvalidDataException("Paket SDK bilan mos kelmaydi.");
            bool encrypted=m.encryption!=null;
            if(encrypted&&(!direct||m.encryption.algorithm!="A256CBC-HS512"||!Hash(m.encryption.keyCommitment)))throw new InvalidDataException("Shifrlash formati mos emas.");
            var cipherMap=new Dictionary<string,string>();var reverseMap=new Dictionary<string,string>();
            var paths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            long total = 0;
            foreach (var f in m.files)
            {
                if (
                    f == null
                    || f.path == null
                    || f.path.Length > 180
                    || f.path.Split('/')
                        .Any(part =>
                            !Regex.IsMatch(part, @"\A[a-zA-Z0-9_][a-zA-Z0-9._-]{0,63}\z")
                            || part.EndsWith(".")
                            || Regex.IsMatch(
                                part.Split('.')[0],
                                @"\A(CON|AUX|NUL|PRN|COM[0-9]|LPT[0-9])\z",
                                RegexOptions.IgnoreCase
                            )
                        )
                    || !paths.Add(f.path)
                    || !Hash(f.sha256)
                    || f.bytes < 0
                    || f.bytes > (direct ? 34359738368L : 2147483648L)
                    || f.chunks == null
                    || f.chunks.Length > 2048
                    || f.chunks.Any(ch =>
                        ch == null || !Hash(ch.sha256) || ch.bytes < 1 || ch.bytes > (direct ? 16777216 : 1048576)
                    )
                    || f.chunks.Sum(ch => (long)ch.bytes) != f.bytes
                )
                    throw new InvalidDataException("Paket fayl jadvali yaroqsiz.");
                foreach(var ch in f.chunks){
                    if(encrypted){if(!Hash(ch.cipherSha256)||ch.cipherSha256==ch.sha256||ch.cipherBytes!=EncryptedSize(ch.bytes)||(cipherMap.TryGetValue(ch.sha256,out var old)&&old!=ch.cipherSha256)||(reverseMap.TryGetValue(ch.cipherSha256,out var prior)&&prior!=ch.sha256))throw new InvalidDataException("Shifrlangan bo‘lak jadvali yaroqsiz.");cipherMap[ch.sha256]=ch.cipherSha256;reverseMap[ch.cipherSha256]=ch.sha256;}
                    else if(ch.cipherSha256!=null||ch.cipherBytes!=0)throw new InvalidDataException("Kutilmagan shifrlash.");
                }
                total += f.bytes;
            }
            if (
                total > (direct ? 68719476736L : 8589934592L)
                || !m.files.Any(f => f.path == m.entry)
                || !m.entry.EndsWith(
                    direct ? ".exe" : m.runtime == "web/1" ? ".html" : ".json",
                    StringComparison.OrdinalIgnoreCase
                )
            )
                throw new InvalidDataException("Kirish fayli yoki umumiy hajm yaroqsiz.");
            return m;
        }
    }

    public sealed class InstalledPackageInfo
    {
        public string product { get; set; }
        public string version { get; set; }
        public string digest { get; set; }
    }

    public sealed class PackageStore
    {
        readonly string root;
        readonly PublicKey key;

        public PackageStore(string root, PublicKey key)
        {
            this.root = Path.GetFullPath(root);
            this.key = key;
            Directory.CreateDirectory(root);
        }

        string Folder(string product)
        {
            if (!PackageFormat.Id(product))
                throw new InvalidDataException("Mahsulot ID yaroqsiz.");
            return Path.Combine(root, product);
        }

        internal string ChunkCacheFolder(string product) => Path.Combine(Folder(product), "chunks");

        static void CheckFile(string file, PackageFile expected)
        {
            using (var stream = File.OpenRead(file))
            using (var hash = SHA256.Create())
                if (
                    stream.Length != expected.bytes
                    || PackageFormat.Hex(hash.ComputeHash(stream)) != expected.sha256
                )
                    throw new InvalidDataException("Fayl nazorat summasi mos kelmadi.");
        }

        static FileStream Lock(string path)
        {
            return new FileStream(
                Path.Combine(path, "operation.lock"),
                FileMode.OpenOrCreate,
                FileAccess.ReadWrite,
                FileShare.None
            );
        }

        static void Activate(string folder, string digest)
        {
            var pointer = Path.Combine(folder, "active");
            string next = Path.Combine(folder, Guid.NewGuid().ToString("N") + ".next");
            File.WriteAllText(next, digest);
            if (File.Exists(pointer))
                File.Replace(next, pointer, Path.Combine(folder, "previous"));
            else
                File.Move(next, pointer);
        }

        static void NoReparse(string path)
        {
            for(var d=new DirectoryInfo(path);d!=null;d=d.Parent)
                if((File.GetAttributes(d.FullName)&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("Paket yo‘li xavfsiz emas.");
        }
        static byte[] CachedPart(string folder,Chunk part)
        {
            var path=Path.Combine(folder,part.sha256);
            if(!File.Exists(path))return null;
            var info=new FileInfo(path);
            if((info.Attributes&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("Kesh yo‘li xavfsiz emas.");
            if(info.Length!=part.bytes)return null;
            var bytes=File.ReadAllBytes(path);
            return bytes.Length==part.bytes&&PackageFormat.Digest(bytes)==part.sha256?bytes:null;
        }
        static void StorePart(string folder,Chunk part,byte[] bytes)
        {
            if(bytes==null||bytes.Length!=part.bytes||PackageFormat.Digest(bytes)!=part.sha256)throw new InvalidDataException("Bo‘lak SHA-256 mos emas.");
            var path=Path.Combine(folder,part.sha256);
            var temp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
            try{File.WriteAllBytes(temp,bytes);if(File.Exists(path))File.Replace(temp,path,null);else File.Move(temp,path);}
            finally{if(File.Exists(temp))File.Delete(temp);}
        }
        // Reconstruct only wanted chunks from signed active/previous versions of this account.
        // Every recovered chunk is verified against the new signed manifest before reuse.
        void RecoverParts(string product,Envelope requested,string chunks,Dictionary<string,Chunk> missing,System.Threading.CancellationToken ct)
        {
            foreach(var pointer in new[]{"active","previous"}){
                if(missing.Count==0)return;
                ct.ThrowIfCancellationRequested();
                try{
                    var version=VersionFolder(product,pointer);NoReparse(version);
                    var oldPath=Path.Combine(version,"envelope.json");
                    if((File.GetAttributes(oldPath)&FileAttributes.ReparsePoint)!=0||new FileInfo(oldPath).Length>2000000)continue;
                    var old=PackageFormat.Parse<Envelope>(File.ReadAllBytes(oldPath));
                    if(old.account!=requested.account||Path.GetFileName(version)!=PackageFormat.Digest(Convert.FromBase64String(old.manifest)))continue;
                    var m=PackageFormat.Verify(old,product,key);
                    if(m.runtime!="windows.exe/1")continue;
                    foreach(var file in m.files){
                        if(missing.Count==0)return;
                        ct.ThrowIfCancellationRequested();
                        if(!file.chunks.Any(ch=>missing.ContainsKey(ch.sha256)))continue;
                        var path=Path.Combine(version,"payload",file.path.Replace('/',Path.DirectorySeparatorChar));
                        try{
                            NoReparse(Path.GetDirectoryName(path));
                            var info=new FileInfo(path);
                            if(!info.Exists||(info.Attributes&FileAttributes.ReparsePoint)!=0||info.Length!=file.bytes)continue;
                            using(var input=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)){
                                long offset=0;
                                foreach(var part in file.chunks){
                                    ct.ThrowIfCancellationRequested();
                                    if(missing.TryGetValue(part.sha256,out var wanted)&&wanted.bytes==part.bytes){
                                        input.Position=offset;var bytes=new byte[part.bytes];int read=0,n;
                                        while(read<bytes.Length&&(n=input.Read(bytes,read,bytes.Length-read))>0)read+=n;
                                        if(read==bytes.Length&&PackageFormat.Digest(bytes)==wanted.sha256){StorePart(chunks,wanted,bytes);missing.Remove(wanted.sha256);}
                                    }
                                    offset+=part.bytes;
                                }
                            }
                        }catch(IOException){}catch(UnauthorizedAccessException){}catch(InvalidDataException){}
                    }
                }catch(IOException){}catch(UnauthorizedAccessException){}catch(InvalidDataException){}catch(FormatException){}catch(System.Runtime.Serialization.SerializationException){}
            }
        }

        public async Task Install(
            string product,
            Envelope envelope,
            Func<string, Task<byte[]>> download,
            System.Threading.CancellationToken cancellation = default(System.Threading.CancellationToken),
            Action<long,long> progress = null,
            Action<string> phase = null,
            Action<long,long> deltaPlan = null,
            long? retainedCacheBytes = null
        )
        {
            var manifest = PackageFormat.Verify(envelope, product, key);
            var digest = PackageFormat.Digest(Convert.FromBase64String(envelope.manifest));
            var folder = Folder(product);
            Directory.CreateDirectory(folder);
            NoReparse(folder);
            using (Lock(folder))
            {
                var ready = Path.Combine(folder, digest);
                var chunks = ChunkCacheFolder(product);
                Directory.CreateDirectory(chunks);
                NoReparse(chunks);
                bool rebuild = !Directory.Exists(ready);
                if(!rebuild){try{VerifyInstalled(ready, product);}catch(InvalidDataException){rebuild=true;}catch(IOException){rebuild=true;}}
                if (rebuild)
                {
                    long total=manifest.files.Sum(f=>f.bytes), done=0;
                    bool direct=manifest.runtime=="windows.exe/1";
                    phase?.Invoke("planning");
                    var unique = manifest.files.SelectMany(f => f.chunks).GroupBy(ch => ch.sha256)
                        .Select(group => group.First()).ToArray();
                    var missing = new Dictionary<string, Chunk>(StringComparer.Ordinal);
                    foreach (var part in unique)
                    {
                        cancellation.ThrowIfCancellationRequested();
                        if (CachedPart(chunks, part) == null) missing.Add(part.sha256, part);
                    }
                    var drive = new DriveInfo(Path.GetPathRoot(folder));
                    var initiallyMissing = missing.Values.Sum(ch => (long)ch.bytes);
                    if (drive.AvailableFreeSpace < total + initiallyMissing + 64L * 1024 * 1024)
                        throw new IOException("Diskda o‘rnatish va yuklash keshi uchun yetarli joy yo‘q.");
                    if(direct){
                        RecoverParts(product,envelope,chunks,missing,cancellation);
                        var needed=missing.Values.ToArray();
                        long available=0,downloadTotal=needed.Sum(ch=>(long)ch.bytes);
                        deltaPlan?.Invoke(downloadTotal,unique.Sum(ch=>(long)ch.bytes)-downloadTotal);
                        progress?.Invoke(0,downloadTotal);
                        phase?.Invoke("download");
                        // Only missing verified content is downloaded, at most three chunks in parallel.
                        for(int i=0;i<needed.Length;i+=3){
                            cancellation.ThrowIfCancellationRequested();
                            await Task.WhenAll(needed.Skip(i).Take(3).Select(async part=>{
                                cancellation.ThrowIfCancellationRequested();
                                var bytes=await download(part.sha256);
                                cancellation.ThrowIfCancellationRequested();
                                StorePart(chunks,part,bytes);
                                long count=System.Threading.Interlocked.Add(ref available,part.bytes);
                                progress?.Invoke(count,downloadTotal);
                            }));
                        }
                    }
                    phase?.Invoke("installing");
                    var stage = Path.Combine(folder, "install-" + Guid.NewGuid().ToString("N"));
                    Directory.CreateDirectory(stage);
                    try
                    {
                        foreach (var file in manifest.files)
                        {
                            var name = Path.Combine(
                                stage,
                                "payload",
                                file.path.Replace('/', Path.DirectorySeparatorChar)
                            );
                            Directory.CreateDirectory(Path.GetDirectoryName(name));
                            using (var output = File.Create(name))
                                foreach (var part in file.chunks)
                                {
                                    cancellation.ThrowIfCancellationRequested();
                                    byte[] bytes = CachedPart(chunks,part);
                                    if (bytes == null)
                                    {
                                        if(direct)throw new InvalidDataException("Tekshirilgan bo‘lak o‘zgargan. Repair bajaring.");
                                        bytes = await download(part.sha256);
                                        if (
                                            bytes == null
                                            || bytes.Length != part.bytes
                                            || PackageFormat.Digest(bytes) != part.sha256
                                        )
                                            throw new InvalidDataException(
                                                "Yuklangan bo‘lak buzilgan."
                                            );
                                        StorePart(chunks,part,bytes);
                                    }
                                    output.Write(bytes, 0, bytes.Length);
                                    done+=bytes.Length; if(!direct)progress?.Invoke(done,total);
                                }
                            CheckFile(name, file);
                        }
                        File.WriteAllBytes(
                            Path.Combine(stage, "envelope.json"),
                            PackageFormat.Serialize(envelope)
                        );
                        cancellation.ThrowIfCancellationRequested();
                        if(Directory.Exists(ready)){
                            var damaged=Path.Combine(folder,"damaged-"+Guid.NewGuid().ToString("N"));
                            Directory.Move(ready,damaged);
                            try{Directory.Move(stage,ready);}catch{Directory.Move(damaged,ready);throw;}
                            try{Directory.Delete(damaged,true);}catch(IOException){}
                        }else Directory.Move(stage, ready);
                    }
                    finally
                    {
                        if (Directory.Exists(stage))
                            Directory.Delete(stage, true);
                    }
                }
                if(!rebuild&&manifest.runtime=="windows.exe/1"){
                    deltaPlan?.Invoke(0,manifest.files.SelectMany(f=>f.chunks).GroupBy(ch=>ch.sha256).Sum(g=>(long)g.First().bytes));progress?.Invoke(0,0);
                }
                cancellation.ThrowIfCancellationRequested();
                phase?.Invoke("verifying");
                VerifyInstalled(ready, product);
                cancellation.ThrowIfCancellationRequested();
                var pointer = Path.Combine(folder, "active");
                if (!File.Exists(pointer) || File.ReadAllText(pointer) != digest)
                    Activate(folder, digest);
                if (retainedCacheBytes is long limit && !cancellation.IsCancellationRequested)
                    TrimChunkCache(chunks, Math.Max(0, limit));
            }
        }

        // Run only after verification and activation, under the product operation lock.
        // A failed cache eviction must leave the completed install usable.
        static void TrimChunkCache(string chunks, long limit)
        {
            try
            {
                NoReparse(chunks);
                var parts = new DirectoryInfo(chunks).EnumerateFiles()
                    .Where(file => Regex.IsMatch(file.Name, @"\A[0-9a-f]{64}(?:\.partial(?:\.[0-9a-f]{32}\.tmp)?)?\z") &&
                        (file.Attributes & FileAttributes.ReparsePoint) == 0)
                    .OrderBy(file => file.LastWriteTimeUtc).ThenBy(file => file.Name, StringComparer.Ordinal)
                    .Select(file => new { File = file, Bytes = file.Length }).ToArray();
                var total = parts.Sum(part => part.Bytes);
                foreach (var part in parts)
                {
                    if (total <= limit) break;
                    try
                    {
                        part.File.Delete();
                        total -= part.Bytes;
                    }
                    catch (IOException) { }
                    catch (UnauthorizedAccessException) { }
                }
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (InvalidDataException) { }
        }

        PackageManifest VerifyInstalled(string folder, string product)
        {
            var envelope = PackageFormat.Parse<Envelope>(
                File.ReadAllBytes(Path.Combine(folder, "envelope.json"))
            );
            var m = PackageFormat.Verify(envelope, product, key);
            if (
                Path.GetFileName(folder)
                != PackageFormat.Digest(Convert.FromBase64String(envelope.manifest))
            )
                throw new InvalidDataException("Manifest identifikatori mos emas.");
            if(m.runtime=="windows.exe/1")VerifyWindowsTree(Path.Combine(folder,"payload"),m);
            foreach (var file in m.files)
                CheckFile(Path.Combine(folder, "payload", file.path), file);
            return m;
        }

        string VersionFolder(string product, string pointer)
        {
            string folder = Folder(product),
                digest = File.ReadAllText(Path.Combine(folder, pointer));
            if (!Regex.IsMatch(digest, @"\A[0-9a-f]{64}\z"))
                throw new InvalidDataException("Mahalliy versiya yaroqsiz.");
            return Path.Combine(folder, digest);
        }

        // Inventory checks signed metadata and the active entry only; Open still
        // verifies every payload hash and server authorization before execution.
        public List<string> InstalledIds(string account)=>InstalledPackages(account).Select(p=>p.product).ToList();
        public List<InstalledPackageInfo> InstalledPackages(string account)
        {
            var result = new List<InstalledPackageInfo>();
            foreach (var folder in Directory.EnumerateDirectories(root).Take(4096))
            {
                var product = Path.GetFileName(folder);
                if (!PackageFormat.Id(product)) continue;
                try
                {
                    var version = VersionFolder(product, "active");
                    var envelope = PackageFormat.Parse<Envelope>(
                        File.ReadAllBytes(Path.Combine(version, "envelope.json")));
                    if (envelope.account != account) continue;
                    var manifest = PackageFormat.Verify(envelope, product, key);
                    if (Path.GetFileName(version) != PackageFormat.Digest(Convert.FromBase64String(envelope.manifest)))
                        continue;
                    if (File.Exists(Path.Combine(version, "payload", manifest.entry)))
                        result.Add(new InstalledPackageInfo{product=product,version=manifest.version,digest=Path.GetFileName(version)});
                }
                catch (Exception) { /* Invalid or incomplete local package is not listed. */ }
            }
            return result;
        }

        static void VerifyWindowsTree(string payload,PackageManifest manifest)
        {
            // Reject unmanifested payload and filesystem redirection (DLL side-loading risk).
            var expected=new HashSet<string>(manifest.files.Select(f=>Path.GetFullPath(Path.Combine(payload,f.path))),StringComparer.OrdinalIgnoreCase);
            for(var d=new DirectoryInfo(payload);d!=null;d=d.Parent)
                if((d.Attributes&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("Runtime yo‘lida reparse point mavjud.");
            var stack=new Stack<string>();stack.Push(payload);int entries=0;
            while(stack.Count>0){
                foreach(var path in Directory.EnumerateFileSystemEntries(stack.Pop())){
                    if(++entries>100000)throw new InvalidDataException("Paket tarkibi limitdan oshdi.");
                    var attr=File.GetAttributes(path);
                    if((attr&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("Paket ichida reparse point mavjud.");
                    if((attr&FileAttributes.Directory)!=0)stack.Push(path);
                    else if(!expected.Remove(Path.GetFullPath(path)))throw new InvalidDataException("Imzolanmagan qo‘shimcha fayl topildi. Repair bajaring.");
                }
            }
            if(expected.Count!=0)throw new InvalidDataException("Paket fayllari yetishmayapti.");
        }

        public IDisposable AcquireRuntimeLock(string product)=>Lock(Folder(product));

        public PackageManifest OpenForAccount(string product,string account,out string files)
        {
            var path=VersionFolder(product,"active");
            var envelope=PackageFormat.Parse<Envelope>(File.ReadAllBytes(Path.Combine(path,"envelope.json")));
            if(envelope.account!=account)throw new InvalidDataException("Mahalliy paket boshqa akkauntga tegishli.");
            var manifest=VerifyInstalled(path,product);files=Path.Combine(path,"payload");return manifest;
        }

        public PackageManifest Open(string product, out string files)
        {
            var path = VersionFolder(product, "active");
            var m = VerifyInstalled(path, product);
            files = Path.Combine(path, "payload");
            return m;
        }

        // Inspect only signed, account-matching retained metadata. Payload hashes are
        // checked again before activation; inventory is not proof of executable integrity.
        private InstalledPackageInfo RetainedVersion(string product, string account, string pointer)
        {
            var folder = Folder(product);
            NoReparse(folder);
            var pointerFile = new FileInfo(Path.Combine(folder, pointer));
            if (!pointerFile.Exists || pointerFile.Length != 64 ||
                (pointerFile.Attributes & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("Unsafe retained version pointer.");
            var path = VersionFolder(product, pointer);
            NoReparse(path);
            var info = new FileInfo(Path.Combine(path, "envelope.json"));
            if (!info.Exists || info.Length > 2000000 || (info.Attributes & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("Unsafe retained package metadata.");
            var envelope = PackageFormat.Parse<Envelope>(File.ReadAllBytes(info.FullName));
            if (envelope.account != account || string.IsNullOrEmpty(account))
                throw new InvalidDataException("Retained package belongs to another account.");
            var manifest = PackageFormat.Verify(envelope, product, key);
            var digest = PackageFormat.Digest(Convert.FromBase64String(envelope.manifest));
            if (Path.GetFileName(path) != digest)
                throw new InvalidDataException("Retained package digest mismatch.");
            return new InstalledPackageInfo { product = product, version = manifest.version, digest = digest };
        }

        internal InstalledPackageInfo[] ReadVersionVault(string product, string account)
        {
            var folder = Folder(product);
            NoReparse(folder);
            var lockPath = Path.Combine(folder, "operation.lock");
            if (File.Exists(lockPath) && (File.GetAttributes(lockPath) & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("Unsafe package lock.");
            using (Lock(folder))
            {
                var current = RetainedVersion(product, account, "active");
                if (!File.Exists(Path.Combine(folder, "previous"))) return new[] { current };
                var previous = RetainedVersion(product, account, "previous");
                return previous.digest == current.digest ? new[] { current } : new[] { current, previous };
            }
        }

        // The native vault may activate the previous pointer only when the server
        // currently authorizes that exact signed manifest and both pointers match
        // the user's reviewed snapshot. Legacy Rollback is not used by this path.
        internal void RollbackAuthorized(string product, string account, Envelope authorization,
            string expectedActive, string expectedPrevious)
        {
            if (authorization == null || authorization.account != account || string.IsNullOrEmpty(account))
                throw new InvalidDataException("Rollback authorization account mismatch.");
            var authorized = PackageFormat.Verify(authorization, product, key);
            var digest = PackageFormat.Digest(Convert.FromBase64String(authorization.manifest));
            var folder = Folder(product);
            NoReparse(folder);
            var lockPath = Path.Combine(folder, "operation.lock");
            if (File.Exists(lockPath) && (File.GetAttributes(lockPath) & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("Unsafe package lock.");
            using (Lock(folder))
            {
                var current = RetainedVersion(product, account, "active");
                var previous = RetainedVersion(product, account, "previous");
                if (current.digest != expectedActive || previous.digest != expectedPrevious ||
                    previous.digest != digest || current.digest == previous.digest)
                    throw new InvalidDataException("Rollback is not authorized or versions changed.");
                var target = VersionFolder(product, "previous");
                var payload = Path.Combine(target, "payload");
                foreach (var file in authorized.files)
                {
                    var path = Path.Combine(payload, file.path);
                    NoReparse(Path.GetDirectoryName(path));
                    if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                        throw new InvalidDataException("Unsafe rollback payload.");
                }
                VerifyInstalled(target, product);
                Activate(folder, previous.digest);
            }
        }

        public void Rollback(string product)
        {
            var folder = Folder(product);
            using (Lock(folder))
            {
                var old = VersionFolder(product, "previous");
                VerifyInstalled(old, product);
                Activate(folder, Path.GetFileName(old));
            }
        }

        public async Task CopyInstalledTo(PackageStore target,
            System.Threading.CancellationToken cancellation = default(System.Threading.CancellationToken))
        {
            foreach (var folder in Directory.GetDirectories(root))
            {
                cancellation.ThrowIfCancellationRequested();
                var product = Path.GetFileName(folder);
                if (!PackageFormat.Id(product) || !File.Exists(Path.Combine(folder, "active")))
                    continue;
                using (Lock(folder))
                {
                    foreach (var pointer in new[] { "previous", "active" })
                    {
                        cancellation.ThrowIfCancellationRequested();
                        if (!File.Exists(Path.Combine(folder, pointer)))
                            continue;
                        var version = VersionFolder(product, pointer);
                        var m = VerifyInstalled(version, product);
                        var envelope = PackageFormat.Parse<Envelope>(
                            File.ReadAllBytes(Path.Combine(version, "envelope.json"))
                        );
                        // The cache is disposable. Copy from the verified installed payload,
                        // not from cache files that may be absent or damaged.
                        var parts = new Dictionary<string,Tuple<string,long,Chunk>>(StringComparer.Ordinal);
                        foreach(var file in m.files){
                            var source=Path.Combine(version,"payload",file.path.Replace('/',Path.DirectorySeparatorChar));
                            long offset=0;
                            foreach(var part in file.chunks){
                                if(!parts.ContainsKey(part.sha256))parts.Add(part.sha256,Tuple.Create(source,offset,part));
                                offset+=part.bytes;
                            }
                        }
                        await target.Install(product,envelope,h=>{
                            cancellation.ThrowIfCancellationRequested();
                            if(!parts.TryGetValue(h,out var part))throw new InvalidDataException("Manifest bo‘lagi topilmadi.");
                            NoReparse(Path.GetDirectoryName(part.Item1));
                            if((File.GetAttributes(part.Item1)&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("Paket yo‘li xavfsiz emas.");
                            var bytes=new byte[part.Item3.bytes];
                            using(var input=new FileStream(part.Item1,FileMode.Open,FileAccess.Read,FileShare.Read)){
                                input.Position=part.Item2;int read=0;
                                while(read<bytes.Length){
                                    int n=input.Read(bytes,read,bytes.Length-read);
                                    if(n==0)throw new InvalidDataException("Paket fayli to‘liq emas.");
                                    read+=n;
                                }
                            }
                            if(PackageFormat.Digest(bytes)!=h)throw new InvalidDataException("Ko‘chirishda bo‘lak SHA-256 mos emas.");
                            return Task.FromResult(bytes);
                        },cancellation);
                    }
                }
            }
        }

        public void Uninstall(string product)
        {
            UninstallAt(root, product);
        }

        internal sealed class Orphan
        {
            public readonly string Product, Name;
            public readonly long Bytes;
            public readonly DateTime Modified;

            public Orphan(string product, string name, long bytes, DateTime modified)
            {
                Product = product;
                Name = name;
                Bytes = bytes;
                Modified = modified;
            }
        }

        internal static Orphan[] PreviewOrphans(string root, System.Threading.CancellationToken token)
        {
            var items = new List<Orphan>();
            if (!Directory.Exists(root)) return items.ToArray();
            NoReparse(root);
            foreach (var folder in Directory.EnumerateDirectories(root).Take(4096))
            {
                token.ThrowIfCancellationRequested();
                if (!PackageFormat.Id(Path.GetFileName(folder))) continue;
                NoReparse(folder);
                if (!File.Exists(Path.Combine(folder, "operation.lock"))) continue;
                using (OpenCleanupLock(folder))
                {
                    var retained = RetainedVersions(folder);
                    foreach (var path in Directory.EnumerateDirectories(folder).Take(4096))
                    {
                        if (!IsOrphan(Path.GetFileName(path), retained)) continue;
                        items.Add(InspectOrphan(path, token));
                        if (items.Count == 100) return items.ToArray();
                    }
                }
            }
            return items.ToArray();
        }

        internal static void RemoveOrphans(string root, Orphan[] items, System.Threading.CancellationToken token)
        {
            NoReparse(root);
            foreach (var group in items.GroupBy(item => item.Product))
            {
                token.ThrowIfCancellationRequested();
                if (!PackageFormat.Id(group.Key)) throw new InvalidDataException("Invalid cleanup product.");
                var folder = Path.Combine(root, group.Key);
                using (OpenCleanupLock(folder))
                {
                    var retained = RetainedVersions(folder);
                    foreach (var item in group)
                    {
                        token.ThrowIfCancellationRequested();
                        if (!IsOrphan(item.Name, retained)) throw new IOException("Package changed after cleanup preview.");
                        var path = Path.Combine(folder, item.Name);
                        var current = InspectOrphan(path, token);
                        if (current.Bytes != item.Bytes || current.Modified != item.Modified)
                            throw new IOException("Package changed after cleanup preview.");
                        SafeDeleteTree(path);
                    }
                }
            }
        }

        static FileStream OpenCleanupLock(string folder)
        {
            NoReparse(folder);
            var path = Path.Combine(folder, "operation.lock");
            if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("Package lock is redirected.");
            return new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None);
        }

        static HashSet<string> RetainedVersions(string folder)
        {
            var retained = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var name in new[] { "active", "previous" })
            {
                var pointer = new FileInfo(Path.Combine(folder, name));
                if (Directory.Exists(pointer.FullName))
                    throw new InvalidDataException("Package pointer is invalid.");
                if (!pointer.Exists) continue;
                if (pointer.Length != 64 || (pointer.Attributes & FileAttributes.ReparsePoint) != 0)
                    throw new InvalidDataException("Package pointer is invalid.");
                var digest = File.ReadAllText(pointer.FullName);
                if (!Regex.IsMatch(digest, @"\A[0-9a-f]{64}\z") ||
                    !Directory.Exists(Path.Combine(folder, digest)))
                    throw new InvalidDataException("Package pointer is invalid.");
                retained.Add(digest);
            }
            return retained;
        }

        static bool IsOrphan(string name, HashSet<string> retained) => !retained.Contains(name) &&
            Regex.IsMatch(name, @"\A(?:[0-9a-f]{64}|(?:install|damaged)-[0-9a-f]{32})\z");

        static Orphan InspectOrphan(string path, System.Threading.CancellationToken token)
        {
            NoReparse(path);
            var stack = new Stack<string>();
            stack.Push(path);
            long bytes = 0;
            int entries = 0;
            while (stack.Count > 0)
            {
                foreach (var entry in Directory.EnumerateFileSystemEntries(stack.Pop()))
                {
                    token.ThrowIfCancellationRequested();
                    var attributes = File.GetAttributes(entry);
                    if (++entries > 100000 || (attributes & FileAttributes.ReparsePoint) != 0)
                        throw new InvalidDataException("Package cleanup inventory is unsafe.");
                    if ((attributes & FileAttributes.Directory) != 0) stack.Push(entry);
                    else bytes = checked(bytes + new FileInfo(entry).Length);
                }
            }
            return new Orphan(Path.GetFileName(Path.GetDirectoryName(path)), Path.GetFileName(path),
                bytes, Directory.GetLastWriteTimeUtc(path));
        }

        public static void UninstallAt(string root, string product)
        {
            if (!PackageFormat.Id(product)) throw new InvalidDataException("Mahsulot ID yaroqsiz.");
            var folder = Path.Combine(Path.GetFullPath(root), product);
            if (!Directory.Exists(folder))
                return;
            NoReparse(folder);
            using (Lock(folder))
            {
                var subdirs = Directory.GetDirectories(folder);
                foreach (var sub in subdirs) ValidateTree(sub);
                foreach (var name in new[] { "active", "previous" })
                {
                    var pointer = Path.Combine(folder, name);
                    if (File.Exists(pointer) && (File.GetAttributes(pointer) & FileAttributes.ReparsePoint) != 0)
                        throw new InvalidDataException("Paket ko‘rsatkichi xavfsiz emas.");
                }
                foreach (var name in new[] { "active", "previous" })
                {
                    var pointer = Path.Combine(folder, name);
                    File.Delete(pointer);
                }
                foreach (var sub in subdirs)
                    SafeDeleteTree(sub);
            }
        }

        static void ValidateTree(string path)
        {
            var attributes = File.GetAttributes(path);
            if ((attributes & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("Paket yo‘li yo‘naltirilgan.");
            if ((attributes & FileAttributes.Directory) != 0)
                foreach (var entry in Directory.GetFileSystemEntries(path)) ValidateTree(entry);
        }

        static void SafeDeleteTree(string directory)
        {
            if ((File.GetAttributes(directory) & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("Paket papkasi yo‘naltirilgan.");
            foreach (var entry in Directory.GetFileSystemEntries(directory))
            {
                var attributes = File.GetAttributes(entry);
                if ((attributes & FileAttributes.ReparsePoint) != 0)
                    throw new InvalidDataException("Paket fayli yo‘naltirilgan.");
                if ((attributes & FileAttributes.Directory) != 0) SafeDeleteTree(entry);
                else File.Delete(entry);
            }
            Directory.Delete(directory);
        }
    }
}
