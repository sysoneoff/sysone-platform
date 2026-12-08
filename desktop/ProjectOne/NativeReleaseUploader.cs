using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Runtime.Serialization;
using System.Text;
using System.Threading.Tasks;

namespace SysOne.ProjectOne
{
    // Fixed GitHub API origins, new drafts only, no clobber, no Store mutations.
    internal static class NativeReleaseUploader
    {
        [DataContract] internal sealed class RepoInfo { [DataMember(Name="private")] public bool isPrivate; [DataMember] public string visibility; }
        [DataContract] internal sealed class Release { [DataMember] public long id; [DataMember] public string tag_name; [DataMember] public bool draft; }
        [DataContract] internal sealed class Asset { [DataMember] public long id; [DataMember] public string name,digest,state; [DataMember] public long size; }
        [DataContract] sealed class NewRelease { [DataMember] public string tag_name,name,body; [DataMember] public bool draft; }
        [DataContract] sealed class PublishRelease { [DataMember] public bool draft; }
        internal sealed class Part { public string digest; public int bytes; }
        internal sealed class Group { public string repository,tag; public Part[] parts; public long id; }
        internal static Group[] Plan(Envelope envelope,PublicKey trust,bool paid=false)
        {
            var raw=Convert.FromBase64String(envelope.manifest);
            var parsed=PackageFormat.Parse<PackageManifest>(raw);
            var m=PackageFormat.Verify(envelope,parsed.product,trust);
            if(m.runtime!="windows.exe/1"||m.distribution.provider!="github-releases"||(m.encryption!=null)!=paid||!m.entry.EndsWith(".exe",StringComparison.Ordinal))
                throw new InvalidDataException("Paket tarqatish rejimi mos emas.");
            var unique=new Dictionary<string,int>();
            foreach(var f in m.files)foreach(var p in f.chunks){
                string digest=paid?p.cipherSha256:p.sha256;int bytes=paid?p.cipherBytes:p.bytes;
                if(unique.TryGetValue(digest,out var prior)&&prior!=bytes)throw new InvalidDataException("Blok hajmi mos emas.");
                unique[digest]=bytes;
            }
            if(unique.Count==0)throw new InvalidDataException("Paket bo‘sh.");
            var shards=unique.OrderBy(p=>p.Key,StringComparer.Ordinal).GroupBy(p=>p.Key[0]).ToArray();
            if(shards.Any(g=>g.Count()>1000))throw new InvalidDataException("Reliz bloklari limiti oshdi.");
            return m.distribution.repositories.SelectMany(repo=>shards.Select(g=>new Group{
                repository=repo,tag=m.product+"-"+m.version+"-p"+g.Key,
                parts=g.Select(p=>new Part{digest=p.Key,bytes=p.Value}).ToArray()
            })).ToArray();
        }
        static void SafeDirectory(string path){
            for(var dir=new DirectoryInfo(path);dir!=null;dir=dir.Parent)
                if((dir.Attributes&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("Reparse point qabul qilinmaydi.");
        }
        internal static byte[] ReadPart(string root,Part part){
            var objects=Path.Combine(Path.GetFullPath(root),"objects");
            SafeDirectory(objects);
            var path=Path.Combine(objects,part.digest);
            if((File.GetAttributes(path)&(FileAttributes.ReparsePoint|FileAttributes.Directory))!=0)throw new InvalidDataException("Blok fayli yaroqsiz.");
            using(var stream=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)){
                if(stream.Length!=part.bytes||part.bytes<1||part.bytes>PackageFormat.EncryptedSize(16777216))throw new InvalidDataException("Blok hajmi mos emas.");
                var bytes=new byte[part.bytes];int offset=0;
                while(offset<bytes.Length){int n=stream.Read(bytes,offset,bytes.Length-offset);if(n==0)throw new EndOfStreamException();offset+=n;}
                if(PackageFormat.Digest(bytes)!=part.digest)throw new InvalidDataException("Blok SHA-256 mos emas.");
                return bytes;
            }
        }
        static string Api(string repo,string suffix)=>"https://api.github.com/repos/"+repo+(suffix.Length==0?"":"/"+suffix);
        static async Task<T> Request<T>(HttpClient client,HttpMethod method,string url,HttpContent body=null){
            using(var request=new HttpRequestMessage(method,url)){
                request.Content=body;
                using(var response=await client.SendAsync(request,HttpCompletionOption.ResponseHeadersRead).ConfigureAwait(false)){
                    if(!response.IsSuccessStatusCode)throw new IOException("GitHub API HTTP "+(int)response.StatusCode+". Qoralama relizlarni tekshiring.");
                    using(var stream=await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
                    using(var buffer=new MemoryStream()){
                        var block=new byte[16384];int n;
                        while((n=await stream.ReadAsync(block,0,block.Length).ConfigureAwait(false))>0){
                            if(buffer.Length+n>8*1024*1024)throw new InvalidDataException("GitHub javobi limitdan oshdi.");
                            buffer.Write(block,0,n);
                        }
                        return PackageFormat.Parse<T>(buffer.ToArray());
                    }
                }
            }
        }
        static HttpContent Json<T>(T value)=>new StringContent(Encoding.UTF8.GetString(PackageFormat.Serialize(value)),Encoding.UTF8,"application/json");
        static void CheckAsset(Asset asset,Part part){
            if(asset==null||asset.id<1||asset.name!=part.digest||asset.size!=part.bytes||asset.state!="uploaded"||asset.digest!="sha256:"+part.digest)
                throw new InvalidDataException("GitHub blok hajmi yoki SHA-256 tasdiqlanmadi.");
        }
        internal static async Task Upload(HttpClient client,Group[] groups,string folder,Func<Task> authorize,Action<long,long,string> progress){
            if(groups==null||groups.Length==0)throw new InvalidDataException("Paket bo‘sh.");
            long total=groups.Sum(g=>g.parts.Sum(p=>(long)p.bytes)),done=0;
            progress(0,total,"Tekshirilmoqda");
            // Validate every distinct local block before creating any remote draft.
            await Task.Run(()=>{foreach(var p in groups.SelectMany(g=>g.parts).GroupBy(p=>p.digest).Select(g=>g.First()))ReadPart(folder,p);});
            foreach(var batch in groups.GroupBy(g=>g.repository,StringComparer.OrdinalIgnoreCase)){
                await authorize();
                var info=await Request<RepoInfo>(client,HttpMethod.Get,Api(batch.Key,""));
                if(info.isPrivate||info.visibility!="public")throw new InvalidDataException("Faqat ochiq Distribution Server.");
                var tags=new HashSet<string>(batch.Select(g=>g.tag),StringComparer.Ordinal);
                bool end=false;
                for(int page=1;page<=100;page++){
                    var list=await Request<Release[]>(client,HttpMethod.Get,Api(batch.Key,"releases?per_page=100&page="+page));
                    if(list.Any(r=>tags.Contains(r.tag_name)))throw new InvalidDataException("Reliz avval mavjud. Yangi versiya tanlang; mavjud reliz o‘zgartirilmaydi.");
                    if(list.Length<100){end=true;break;}
                }
                if(!end)throw new InvalidDataException("Relizlar ro‘yxati tekshiruv limitidan oshdi.");
            }
            foreach(var group in groups){
                await authorize();
                var release=await Request<Release>(client,HttpMethod.Post,Api(group.repository,"releases"),Json(new NewRelease{tag_name=group.tag,name=group.tag,body="Signed SysOne distribution parts.",draft=true}));
                if(release.id<1||!release.draft||release.tag_name!=group.tag)throw new InvalidDataException("Qoralama reliz tasdiqlanmadi.");
                group.id=release.id;
                foreach(var part in group.parts){
                    await authorize();
                    var bytes=await Task.Run(()=>ReadPart(folder,part));
                    using(var content=new ByteArrayContent(bytes)){
                        content.Headers.ContentType=new MediaTypeHeaderValue("application/octet-stream");
                        var asset=await Request<Asset>(client,HttpMethod.Post,"https://uploads.github.com/repos/"+group.repository+"/releases/"+group.id+"/assets?name="+part.digest,content);
                        CheckAsset(asset,part);
                    }
                    done+=part.bytes;progress(done,total,"Yuklanmoqda");
                }
            }
            // Verify ALL drafts and their complete asset sets before any publication.
            foreach(var group in groups){
                await authorize();
                var release=await Request<Release>(client,HttpMethod.Get,Api(group.repository,"releases/"+group.id));
                if(release.id!=group.id||release.tag_name!=group.tag||!release.draft)throw new InvalidDataException("Qoralama holati o‘zgardi.");
                var remaining=group.parts.ToDictionary(p=>p.digest,StringComparer.Ordinal);
                bool end=false;
                for(int page=1;page<=11;page++){
                    var assets=await Request<Asset[]>(client,HttpMethod.Get,Api(group.repository,"releases/"+group.id+"/assets?per_page=100&page="+page));
                    foreach(var asset in assets){
                        if(!remaining.TryGetValue(asset.name,out var part))throw new InvalidDataException("Kutilmagan reliz fayli.");
                        CheckAsset(asset,part);remaining.Remove(asset.name);
                    }
                    if(assets.Length<100){end=true;break;}
                }
                if(!end||remaining.Count!=0)throw new InvalidDataException("Reliz fayllari to‘liq emas.");
            }
            progress(done,total,"Relizlar nashr qilinmoqda");
            foreach(var group in groups){
                await authorize();
                var published=await Request<Release>(client,new HttpMethod("PATCH"),Api(group.repository,"releases/"+group.id),Json(new PublishRelease{draft=false}));
                if(published.id!=group.id||published.tag_name!=group.tag||published.draft)throw new InvalidDataException("Reliz nashri tasdiqlanmadi.");
            }
            progress(done,total,"GitHub nashri tayyor");
        }
    }
}
