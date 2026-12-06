using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace SysOne.ProjectOne
{
    [DataContract] internal sealed class SdkRequest {
        [DataMember] public int v;
        [DataMember] public string id,nonce,method,achievement;
        [DataMember] public long progress;
    }
    [DataContract] internal sealed class SdkContext {
        [DataMember] public string product,version,player,saveDirectory,runtime;
    }
    [DataContract] internal sealed class SdkReply {
        [DataMember] public int v=1;
        [DataMember] public string id;
        [DataMember] public bool ok;
        [DataMember(EmitDefaultValue=false)] public string error;
        [DataMember(EmitDefaultValue=false)] public string[] methods;
        [DataMember(EmitDefaultValue=false)] public SdkContext context;
    }
    // A cooperative, per-launch capability. Not a process-authentication or OS sandbox boundary.
    internal sealed class ProductSdk : IDisposable
    {
        const int MaxRequest=4096,MaxResponse=8192,DeadlineMs=3000;
        readonly TcpListener listener;
        readonly object gate=new object();
        readonly SdkContext context;
        readonly Func<bool> active;
        readonly Func<string,long,Task<bool>> report;
        Task<bool> pendingReport;
        readonly string nonce;
        TcpClient current;
        volatile bool disposed;
        internal int Port {get;}
        internal string Nonce=>nonce;
        internal ProductSdk(string product,string version,string account,string saveDirectory,Func<bool> active,Func<string,long,Task<bool>> report=null)
        {
            if(!PackageFormat.Id(product)||string.IsNullOrWhiteSpace(version)||string.IsNullOrWhiteSpace(account)||active==null)throw new ArgumentException("SDK context invalid.");
            this.active=active;this.report=report;
            context=new SdkContext{product=product,version=version,player=PackageFormat.Digest(Encoding.UTF8.GetBytes("sysone-player-v1\0"+product+"\0"+account)),saveDirectory=Path.GetFullPath(saveDirectory),runtime="windows.exe/1"};
            var secret=new byte[32];using(var rng=RandomNumberGenerator.Create())rng.GetBytes(secret);
            nonce=PackageFormat.Hex(secret);Array.Clear(secret,0,secret.Length);
            listener=new TcpListener(IPAddress.Loopback,0);
            listener.Server.ExclusiveAddressUse=true;
            listener.Start(4);Port=((IPEndPoint)listener.LocalEndpoint).Port;
            Task.Run((Action)Serve);
        }
        static bool SameNonce(string supplied,string expected){
            if(supplied==null||supplied.Length!=expected.Length)return false;
            int diff=0;for(int i=0;i<expected.Length;i++)diff|=supplied[i]^expected[i];return diff==0;
        }
        internal static SdkReply Dispatch(SdkRequest request,string nonce,SdkContext context,bool active,Func<string,long,Task<bool>> report=null)
        {
            var reply=new SdkReply{id=request?.id};
            if(request==null||request.v!=1||request.id==null||!Regex.IsMatch(request.id,@"\A[A-Za-z0-9_-]{1,64}\z")){reply.id=null;reply.error="invalid_request";return reply;}
            if(!SameNonce(request.nonce,nonce)){reply.error="unauthorized";return reply;}
            if(!active){reply.error="session_closed";return reply;}
            switch(request.method){
                case "hello":reply.ok=true;reply.methods=report==null?new[]{"hello","ping","context"}:new[]{"hello","ping","context","achievement.report"};break;
                case "ping":reply.ok=true;break;
                case "context":reply.ok=true;reply.context=context;break;
                case "achievement.report":
                    if(report==null){reply.error="unsupported_method";break;}
                    if(!PackageFormat.Id(request.achievement)||request.progress<1||request.progress>1000000000){reply.error="invalid_progress";break;}
                    try{var task=report(request.achievement,request.progress);reply.ok=task.Wait(2800)&&task.Result;if(!reply.ok)reply.error="report_unconfirmed";}
                    catch(Exception){reply.error="report_unconfirmed";}
                    break;
                default:reply.error="unsupported_method";break;
            }
            return reply;
        }
        static byte[] ReadFrame(TcpClient client,NetworkStream stream){
            var timer=Stopwatch.StartNew();
            using(var data=new MemoryStream()){
                while(data.Length<MaxRequest){
                    int left=DeadlineMs-(int)timer.ElapsedMilliseconds;
                    if(left<=0)throw new IOException("SDK timeout");
                    stream.ReadTimeout=Math.Max(1,left);
                    int ch=stream.ReadByte();
                    if(ch<0)throw new IOException("SDK incomplete frame");
                    if(ch==10){if(data.Length==0)throw new IOException("SDK empty frame");return data.ToArray();}
                    data.WriteByte((byte)ch);
                }
            }
            throw new IOException("SDK frame too large");
        }
        Task<bool> BeginReport(string achievement,long progress){
            if(disposed||report==null||pendingReport!=null&&!pendingReport.IsCompleted)return Task.FromResult(false);
            pendingReport=report(achievement,progress);
            return pendingReport;
        }
        void Serve(){
            while(!disposed){
                TcpClient client=null;
                try{
                    client=listener.AcceptTcpClient();
                    lock(gate){if(disposed){client.Close();return;}current=client;}
                    client.NoDelay=true;client.SendTimeout=DeadlineMs;
                    using(var stream=client.GetStream()){
                        var request=PackageFormat.Parse<SdkRequest>(ReadFrame(client,stream));
                        bool live=!disposed&&active();
                        var reply=Dispatch(request,nonce,context,live,report==null?(Func<string,long,Task<bool>>)null:BeginReport);
                        var bytes=PackageFormat.Serialize(reply);
                        if(bytes.Length>MaxResponse)throw new IOException("SDK response too large");
                        stream.Write(bytes,0,bytes.Length);stream.WriteByte(10);
                    }
                }catch(IOException){}catch(SocketException){}catch(ObjectDisposedException){}catch(SerializationException){}catch(InvalidOperationException){}catch(ArgumentException){}catch(System.Xml.XmlException){}
                finally{lock(gate){if(current==client)current=null;}client?.Close();}
                // Bound work per runtime, including invalid local connections.
                if(!disposed)System.Threading.Thread.Sleep(40);
            }
        }
        public void Dispose(){
            lock(gate){
                if(disposed)return;disposed=true;
                listener.Stop();current?.Close();current=null;
            }
        }
    }
}
