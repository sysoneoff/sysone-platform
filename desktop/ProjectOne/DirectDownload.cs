using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
namespace SysOne.ProjectOne
{
    // A separate HTTP client: no SysOne session, no cookies, no default credentials.
    public sealed class DirectDownload : IDisposable
    {
        readonly HttpClient client = new HttpClient(new HttpClientHandler { AllowAutoRedirect=false, UseCookies=false, UseDefaultCredentials=false }) { Timeout=TimeSpan.FromMinutes(5) };
        readonly PackageManifest manifest;
        readonly Action<int> received;
        readonly byte[] contentKey;
        readonly Func<int,CancellationToken,Task> pace;
        readonly string prefixFolder;
        public DirectDownload(PackageManifest manifest, Action<int> received = null, byte[] contentKey = null,
            Func<int,CancellationToken,Task> pace = null, string prefixFolder = null)
        {
            this.manifest = manifest;
            this.received = received;
            this.pace = pace;
            this.prefixFolder = prefixFolder;
            if (manifest.encryption != null && (contentKey == null || contentKey.Length != 64 ||
                PackageFormat.Digest(contentKey) != manifest.encryption.keyCommitment))
                throw new InvalidDataException("Paket kaliti tasdiqlanmadi.");
            this.contentKey = contentKey;
        }

        public async Task<byte[]> Get(string hash,CancellationToken token)
        {
            var expected=manifest.files.SelectMany(f=>f.chunks).FirstOrDefault(c=>c.sha256==hash);
            if(expected==null)throw new InvalidDataException("Bo‘lak manifestda mavjud emas.");
            bool encrypted=manifest.encryption!=null;string wireHash=encrypted?expected.cipherSha256:hash;int wireSize=encrypted?expected.cipherBytes:expected.bytes;
            bool https=manifest.distribution.provider=="https-objects";
            var transfer = new ObjectTransfer(wireSize, wireHash, prefixFolder);
            try { return await Download(transfer, expected, wireHash, encrypted, https, token); }
            finally { transfer.SavePrefix(); }
        }

        private async Task<byte[]> Download(ObjectTransfer transfer, Chunk expected, string wireHash,
            bool encrypted, bool https, CancellationToken token)
        {
            var jitter=new Random(Guid.NewGuid().GetHashCode());
            foreach(var repo in https?manifest.distribution.origins:manifest.distribution.repositories)
                for(int retry=0;retry<3;retry++)
                {
                    token.ThrowIfCancellationRequested();
                    using(var attempt=CancellationTokenSource.CreateLinkedTokenSource(token))
                    try {
                        attempt.CancelAfter(TimeSpan.FromMinutes(5));
                        if(https){
                            var wire=await HttpsObjectTransport.Get(repo,wireHash,transfer,received,attempt.Token,pace);
                            return encrypted?PackageFormat.DecryptPart(wire,expected,contentKey):wire;
                        }
                        var uri=new Uri("https://github.com/"+repo+"/releases/download/"+manifest.product+"-"+manifest.version+"-p"+wireHash[0]+"/"+wireHash);
                        for(int redirects=0;redirects<5;redirects++){
                            using var request = new HttpRequestMessage(HttpMethod.Get, uri);
                            if (transfer.Offset == transfer.Size) transfer.Reset();
                            if (transfer.Offset > 0)
                                request.Headers.Range = new System.Net.Http.Headers.RangeHeaderValue(transfer.Offset, null);
                            request.Headers.AcceptEncoding.ParseAdd("identity");
                            using(var response=await client.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,attempt.Token)){
                                int status=(int)response.StatusCode;
                                if(status>=300&&status<400){
                                    var next=response.Headers.Location;
                                    if(next==null)throw new InvalidDataException("Noto‘g‘ri redirect.");
                                    uri=new Uri(uri,next);
                                    if(uri.Scheme!="https"||!uri.IsDefaultPort||uri.UserInfo.Length!=0||!(uri.Host=="github.com"||uri.Host=="release-assets.githubusercontent.com"||uri.Host=="objects.githubusercontent.com"||uri.Host=="github-releases.githubusercontent.com"))throw new InvalidDataException("Tasdiqlanmagan download manzili.");
                                    continue;
                                }
                                if (status is 400 or 412 or 416 or 501) transfer.Reset();
                                response.EnsureSuccessStatusCode();
                                var headers = response.Content.Headers;
                                if (headers.ContentEncoding.Count != 0)
                                    throw new InvalidDataException("Unsupported object encoding.");
                                if (status == 206) transfer.ValidateRange(headers.ContentRange?.ToString(), headers.ContentLength);
                                else
                                {
                                    transfer.Reset();
                                    if (status != 200 || headers.ContentRange != null ||
                                        (headers.ContentLength is long length && length != transfer.Size))
                                        throw new InvalidDataException("Invalid full object response.");
                                }
                                using(var stream=await response.Content.ReadAsStreamAsync()){
                                    var bytes = await transfer.Read(stream, received, attempt.Token, pace, headers.ContentLength.HasValue);
                                    return encrypted?PackageFormat.DecryptPart(bytes,expected,contentKey):bytes;
                                }
                            }
                        }
                    }catch(OperationCanceledException){token.ThrowIfCancellationRequested();}
                     catch(HttpRequestException){} catch(System.Net.Sockets.SocketException){} catch(InvalidDataException){} catch(IOException){}
                    if(retry<2)await Task.Delay((1<<retry)*300+jitter.Next(0,201),token);
                }
            throw new IOException("Yuklash serverlari javob bermadi yoki fayl buzilgan. Davom ettirishni qayta bosing.");
        }
        public void Dispose(){client.Dispose();}
    }
}
