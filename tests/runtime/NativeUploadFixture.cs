using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using SysOne.ProjectOne;

internal static class NativeUploadFixture
{
    sealed class Fake : HttpMessageHandler
    {
        internal bool collision,corrupt,revoked;
        internal int writes,published,verified;
        readonly Dictionary<long,NativeReleaseUploader.Release> releases=new Dictionary<long,NativeReleaseUploader.Release>();
        readonly Dictionary<long,List<NativeReleaseUploader.Asset>> assets=new Dictionary<long,List<NativeReleaseUploader.Asset>>();
        static HttpResponseMessage Reply<T>(T value)=>new HttpResponseMessage(HttpStatusCode.OK){Content=new ByteArrayContent(PackageFormat.Serialize(value))};
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r,CancellationToken cancellation)
        {
            var uri=r.RequestUri;var path=uri.AbsolutePath.Split(new[]{'/'},StringSplitOptions.RemoveEmptyEntries);
            if(uri.Scheme!="https"||!(uri.Host=="api.github.com"||uri.Host=="uploads.github.com"))throw new Exception("Unexpected endpoint");
            if(r.Method==HttpMethod.Get&&path.Length==3)return Reply(new NativeReleaseUploader.RepoInfo{visibility="public"});
            if(path.Length==4&&r.Method==HttpMethod.Get)return Reply(collision?new[]{new NativeReleaseUploader.Release{tag_name=CollisionTag,id=99,draft=false}}:Array.Empty<NativeReleaseUploader.Release>());
            if(path.Length==4&&r.Method==HttpMethod.Post){
                writes++;
                var text=Encoding.UTF8.GetString(await r.Content.ReadAsByteArrayAsync());
                using(var doc=System.Text.Json.JsonDocument.Parse(text)){
                    var id=releases.Count+1L;
                    var release=new NativeReleaseUploader.Release{id=id,tag_name=doc.RootElement.GetProperty("tag_name").GetString(),draft=true};
                    releases.Add(id,release);assets.Add(id,new List<NativeReleaseUploader.Asset>());return Reply(release);
                }
            }
            long key=long.Parse(path[4]);
            if(path.Length==6&&r.Method==HttpMethod.Post){
                writes++;
                var bytes=await r.Content.ReadAsByteArrayAsync();var digest=PackageFormat.Digest(bytes);
                var asset=new NativeReleaseUploader.Asset{id=assets[key].Count+1,name=digest,size=bytes.Length,digest="sha256:"+(corrupt?new string('0',64):digest),state="uploaded"};
                assets[key].Add(asset);return Reply(asset);
            }
            if(path.Length==6&&r.Method==HttpMethod.Get){verified++;return Reply(assets[key].ToArray());}
            if(path.Length==5&&r.Method==HttpMethod.Get)return Reply(releases[key]);
            if(path.Length==5&&r.Method.Method=="PATCH"){
                if(verified<releases.Count)throw new Exception("Publication before verification");
                writes++;published++;releases[key].draft=false;return Reply(releases[key]);
            }
            throw new Exception("Unexpected request "+r.Method+" "+uri);
        }
        internal string CollisionTag;
    }
    internal static async Task Run(NativeReleaseUploader.Group[] groups,string folder)
    {
        async Task Test(bool collision,bool corrupt,bool revoke){
            var fake=new Fake{collision=collision,corrupt=corrupt,CollisionTag=groups[0].tag};
            int checks=0;long done=0;
            using(var http=new HttpClient(fake)){
                try{
                    await NativeReleaseUploader.Upload(http,groups,folder,()=>{if(revoke&&++checks>2)throw new InvalidDataException("revoked");return Task.CompletedTask;},(n,total,phase)=>{if(n<done||n>total)throw new Exception("Invalid progress");done=n;});
                    if(collision||corrupt||revoke)throw new Exception("Expected failure");
                    if(fake.published!=groups.Length||done!=groups.Sum(g=>g.parts.Sum(p=>(long)p.bytes)))throw new Exception("Incomplete publish");
                }catch(InvalidDataException){
                    if(!collision&&!corrupt&&!revoke)throw;
                    if(fake.published!=0||(collision&&fake.writes!=0))throw new Exception("Unsafe publish");
                }
            }
        }
        await Test(false,false,false);await Test(true,false,false);await Test(false,true,false);await Test(false,false,true);
    }
}
