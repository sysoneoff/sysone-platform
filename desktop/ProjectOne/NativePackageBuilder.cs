using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace SysOne.ProjectOne
{
    // Local operator-only preparation. Does not upload, register or publish.
    internal static class NativePackageBuilder
    {
        const int Block = 16*1024*1024;
        const long MaxTotal=64L*1024*1024*1024;
        static readonly Regex Segment=new Regex(@"\A[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}\z");
        static readonly Regex Repo=new Regex(@"\A[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}\z");
        static readonly Regex Version=new Regex(@"\A[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\z");
        static readonly HashSet<string> SecretExtensions=new HashSet<string>(StringComparer.OrdinalIgnoreCase){".pem",".key",".pfx",".p12",".snk",".sysone-key"};
        internal static bool ValidIdentity(string product,string version)=>PackageFormat.Id(product)&&version!=null&&Version.IsMatch(version);
        static bool Inside(string path,string parent)=>path.Equals(parent,StringComparison.OrdinalIgnoreCase)||path.StartsWith(parent+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase);
        static void NoRedirect(string path)
        {
            for(var d=new DirectoryInfo(path);d!=null;d=d.Parent)
                if((d.Attributes&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("Reparse point qabul qilinmaydi.");
        }
        static string DirectoryPath(string path)
        {
            var full=Path.GetFullPath(path);
            if(full==Path.GetPathRoot(full))throw new InvalidDataException("Butun diskni tanlamang.");
            return full.TrimEnd(Path.DirectorySeparatorChar,Path.AltDirectorySeparatorChar);
        }
        internal static bool MatchesTrust(RSA rsa,PublicKey trust)
        {
            if(rsa==null||trust==null||rsa.KeySize<2048)return false;
            var p=rsa.ExportParameters(false);
            return Convert.ToBase64String(p.Modulus)==trust.modulus&&Convert.ToBase64String(p.Exponent)==trust.exponent;
        }
        static void WriteNew(string path,byte[] data,int length)
        {
            using(var stream=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None))stream.Write(data,0,length);
        }
        internal static byte[] EncryptPart(byte[] buffer,int used,byte[] key,Chunk chunk)
        {
            if(key==null||key.Length!=64||used<1||used>buffer.Length||used>Block)throw new InvalidDataException("Shifrlash parametri yaroqsiz.");
            var macKey=key.Take(32).ToArray();var encKey=key.Skip(32).ToArray();
            try{
                byte[] ciphertext,iv;
                using(var aes=Aes.Create()){
                    aes.Key=encKey;aes.Mode=CipherMode.CBC;aes.Padding=PaddingMode.PKCS7;aes.GenerateIV();iv=aes.IV;
                    using(var encrypt=aes.CreateEncryptor())ciphertext=encrypt.TransformFinalBlock(buffer,0,used);
                }
                var wire=new byte[PackageFormat.EncryptedSize(used)];
                Buffer.BlockCopy(iv,0,wire,0,16);Buffer.BlockCopy(ciphertext,0,wire,16,ciphertext.Length);
                var aad=Encoding.ASCII.GetBytes("sysone-distribution-v1:"+chunk.sha256);
                var al=BitConverter.GetBytes((ulong)aad.Length*8);if(BitConverter.IsLittleEndian)Array.Reverse(al);
                using(var mac=new HMACSHA512(macKey)){
                    mac.TransformBlock(aad,0,aad.Length,aad,0);
                    mac.TransformBlock(wire,0,wire.Length-32,wire,0);
                    mac.TransformFinalBlock(al,0,al.Length);
                    Buffer.BlockCopy(mac.Hash,0,wire,wire.Length-32,32);
                }
                chunk.cipherBytes=wire.Length;chunk.cipherSha256=PackageFormat.Digest(wire);
                return wire;
            }finally{Array.Clear(macKey,0,macKey.Length);Array.Clear(encKey,0,encKey.Length);}
        }
        internal static Envelope Prepare(string product,string version,string entry,string source,string output,string repository,RSA key,PublicKey trust,byte[] contentKey=null)
        {
            if(contentKey!=null&&contentKey.Length!=64)throw new InvalidDataException("Paket kaliti yaroqsiz.");
            if(!ValidIdentity(product,version)||repository==null||!Repo.IsMatch(repository)||repository.EndsWith(".")||!MatchesTrust(key,trust))
                throw new InvalidDataException("Mahsulot, server yoki imzolash kaliti mos emas.");
            source=DirectoryPath(source);output=DirectoryPath(output);
            var outputParent=Path.GetDirectoryName(output);
            if(Inside(output,source)||Inside(source,output)||Directory.Exists(output)||File.Exists(output)||!Directory.Exists(outputParent))
                throw new InvalidDataException("Eksportdan tashqarida yangi chiqish papkasi kerak.");
            NoRedirect(source);NoRedirect(outputParent);
            var fullEntry=Path.GetFullPath(entry);
            if(!Inside(fullEntry,source)||!fullEntry.EndsWith(".exe",StringComparison.Ordinal)||!File.Exists(fullEntry))
                throw new InvalidDataException("Asosiy .exe eksport ichida bo‘lishi kerak.");
            string relativeEntry=fullEntry.Substring(source.Length+1).Replace('\\','/');
            var inputs=new List<KeyValuePair<string,string>>();
            var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var stack=new Stack<string>();stack.Push(source);long total=0;int entries=0;
            while(stack.Count>0){
                var dir=stack.Pop();NoRedirect(dir);
                foreach(var file in Directory.EnumerateFileSystemEntries(dir)){
                    if(++entries>20000)throw new InvalidDataException("Eksport tarkibi juda katta.");
                    var attr=File.GetAttributes(file);var name=Path.GetFileName(file);
                    string relative=file.Substring(source.Length+1).Replace('\\','/');
                    if((attr&FileAttributes.ReparsePoint)!=0||!Segment.IsMatch(name)||name.EndsWith(".")||relative.Length>180||!names.Add(relative)
                        ||Regex.IsMatch(name.Split('.')[0],@"\A(CON|AUX|NUL|PRN|COM[0-9]|LPT[0-9])\z",RegexOptions.IgnoreCase)
                        ||SecretExtensions.Contains(Path.GetExtension(name))||name.EndsWith(".sysone-private.json",StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("Eksportda yaroqsiz yoki maxfiy fayl mavjud.");
                    if((attr&FileAttributes.Directory)!=0){stack.Push(file);continue;}
                    long n=new FileInfo(file).Length;
                    if(n>32L*1024*1024*1024||n>MaxTotal-total||inputs.Count>=4096)throw new InvalidDataException("Paket limiti oshdi.");
                    total+=n;inputs.Add(new KeyValuePair<string,string>(relative,file));
                }
            }
            if(total<=0||!inputs.Any(p=>p.Key==relativeEntry))throw new InvalidDataException("EXE yoki paket bo‘sh.");
            Directory.CreateDirectory(output);
            var objects=Path.Combine(output,"objects");Directory.CreateDirectory(objects);
            var files=new List<PackageFile>();var known=new Dictionary<string,Chunk>();var shards=new Dictionary<char,int>();
            byte[] buffer=new byte[Block];long packed=0;
            foreach(var item in inputs.OrderBy(p=>p.Key,StringComparer.Ordinal)){
                NoRedirect(Path.GetDirectoryName(item.Value));
                if((File.GetAttributes(item.Value)&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("Eksport o‘zgardi.");
                var chunks=new List<Chunk>();long count=0;string digest;
                using(var stream=new FileStream(item.Value,FileMode.Open,FileAccess.Read,FileShare.Read))
                using(var whole=SHA256.Create())
                using(var part=SHA256.Create()){
                    var expected=stream.Length;
                    while(true){
                        int used=0,n;
                        while(used<buffer.Length&&(n=stream.Read(buffer,used,buffer.Length-used))>0)used+=n;
                        if(used==0)break;
                        if(used>MaxTotal-packed||count+used>32L*1024*1024*1024||chunks.Count>=2048)throw new InvalidDataException("Paket limiti oshdi.");
                        string sha=PackageFormat.Hex(part.ComputeHash(buffer,0,used));
                        if(known.TryGetValue(sha,out var chunk)){
                            if(chunk.bytes!=used)throw new InvalidDataException("Bo‘lak hajmi mos emas.");
                        }else{
                            chunk=new Chunk{sha256=sha,bytes=used};
                            var wire=contentKey==null?buffer:EncryptPart(buffer,used,contentKey,chunk);
                            string transport=contentKey==null?sha:chunk.cipherSha256;
                            int size=contentKey==null?used:chunk.cipherBytes;
                            int shard=shards.TryGetValue(transport[0],out var prior)?prior+1:1;
                            if(shard>1000)throw new InvalidDataException("Reliz bloklari limiti oshdi.");
                            shards[transport[0]]=shard;known.Add(sha,chunk);WriteNew(Path.Combine(objects,transport),wire,size);
                        }
                        whole.TransformBlock(buffer,0,used,buffer,0);
                        count+=used;packed+=used;chunks.Add(chunk);
                    }
                    whole.TransformFinalBlock(new byte[0],0,0);digest=PackageFormat.Hex(whole.Hash);
                    if(count!=expected)throw new InvalidDataException("Eksport o‘zgardi.");
                }
                files.Add(new PackageFile{path=item.Key,bytes=count,sha256=digest,chunks=chunks.ToArray()});
            }
            if(packed!=total)throw new InvalidDataException("Eksport hajmi o‘zgardi.");
            var manifest=new PackageManifest{schema=1,product=product,version=version,runtime="windows.exe/1",entry=relativeEntry,files=files.ToArray(),distribution=new DistributionSpec{provider="github-releases",repositories=new[]{repository}}};
            if(contentKey!=null)manifest.encryption=new EncryptionSpec{algorithm="A256CBC-HS512",keyCommitment=PackageFormat.Digest(contentKey)};
            Array.Clear(buffer,0,buffer.Length);
            byte[] raw=PackageFormat.Serialize(manifest);
            if(raw.Length>1048576)throw new InvalidDataException("Manifest juda katta.");
            var envelope=new Envelope{manifest=Convert.ToBase64String(raw),signature=Convert.ToBase64String(key.SignData(raw,HashAlgorithmName.SHA256,RSASignaturePadding.Pkcs1))};
            PackageFormat.Verify(envelope,product,trust);
            // Only the two public fields accepted by the registry are written.
            var json="{\"manifest\":\""+envelope.manifest+"\",\"signature\":\""+envelope.signature+"\"}";
            WriteNew(Path.Combine(output,"product-key.json"),PackageFormat.Serialize(trust),PackageFormat.Serialize(trust).Length);
            var bytes=Encoding.UTF8.GetBytes(json);WriteNew(Path.Combine(output,"envelope.json"),bytes,bytes.Length);
            return envelope;
        }
    }
}
