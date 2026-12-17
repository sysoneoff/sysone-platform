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
        [DataMember] public string operation,slot,baseVersion,version,digest;
        [DataMember] public string capability,saveRequest;
        [DataMember] public int size;
    }
    [DataContract] internal sealed class SdkContext {
        [DataMember] public string product,version,player,saveDirectory,runtime;
        [DataMember(EmitDefaultValue=false)] public string session;
    }
    [DataContract] internal sealed class SdkSaveTicket {
        [DataMember] public bool missing;
        [DataMember] public string url,ticket,version,digest;
        [DataMember(Name="base")] public string baseVersion;
        [DataMember] public int size;
        [DataMember] public long expires;
    }
    [DataContract] internal sealed class SdkGameIntegration {
        [DataMember(IsRequired=true)] public string product,mode,provider,status,transport;
        [DataMember(IsRequired=true)] public int revision;
        [DataMember(IsRequired=true)] public bool enabled,runtimeVerified;
        [DataMember(EmitDefaultValue=false)] public string protocol,eosOwnership,eosProductId,sandboxId,deploymentId,clientId;
        [DataMember(EmitDefaultValue=false)] public int maxPlayers;
        internal bool Valid(string expected){
            if(product!=expected||revision<0||runtimeVerified||transport!="game-managed")return false;
            bool noEos=eosOwnership==null&&eosProductId==null&&sandboxId==null&&deploymentId==null&&clientId==null;
            bool noDetails=noEos&&protocol==null&&maxPlayers==0;
            if(status=="default")return revision==0&&mode=="singleplayer"&&provider=="none"&&!enabled&&noDetails;
            if(status=="not_applicable")return revision==0&&mode=="not_applicable"&&provider=="none"&&!enabled&&noDetails;
            if(status=="legacy")return revision==0&&mode=="multiplayer"&&provider=="eos"&&!enabled&&noDetails;
            if(status!="configured"||revision<1)return false;
            if(mode=="singleplayer")return provider=="none"&&!enabled&&noDetails;
            if((mode!="multiplayer"&&mode!="both")||(provider!="eos"&&provider!="custom"))return false;
            if(!enabled)return noDetails;
            if(!Regex.IsMatch(protocol??"", @"\A[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\z")||maxPlayers<2||maxPlayers>64)return false;
            if(provider=="custom")return noEos;
            if(eosOwnership!="sysone"&&eosOwnership!="external")return false;
            foreach(var v in new[]{eosProductId,sandboxId,deploymentId,clientId})
                if(!Regex.IsMatch(v??"", @"\A[A-Za-z0-9][A-Za-z0-9_-]{7,127}\z"))return false;
            return true;
        }
    }
    [DataContract] internal sealed class SdkReply {
        [DataMember] public int v=1;
        [DataMember] public string id;
        [DataMember] public bool ok;
        [DataMember(EmitDefaultValue=false)] public string error;
        [DataMember(EmitDefaultValue=false)] public string[] methods;
        [DataMember(EmitDefaultValue=false)] public SdkContext context;
        [DataMember(EmitDefaultValue=false)] public SdkSaveTicket save;
        [DataMember(EmitDefaultValue=false)] public SdkGameIntegration integration;
        [DataMember(EmitDefaultValue=false)] public SdkSessionState session;
    }
    [DataContract] internal sealed class SdkSessionState {
        [DataMember(EmitDefaultValue=false)] public string saveRequest,resumeSlot;
    }
    internal sealed class CooperativeSession
    {
        internal const string Capability = "save-exit/1";
        readonly object gate = new object();
        readonly string resumeSlot;
        readonly Func<long> monotonicMilliseconds;
        internal const long PollFreshnessMs = 8000;
        long lastPoll;
        bool registered, restored;
        string pending, savedSlot;
        long saveStarted;
        internal const long SaveDeadlineMs = 15000;
        internal CooperativeSession(string resumeSlot, Func<long> monotonicMilliseconds = null)
        {
            this.resumeSlot = resumeSlot;
            var clock = Stopwatch.StartNew();
            this.monotonicMilliseconds = monotonicMilliseconds ?? (() => clock.ElapsedMilliseconds);
        }
        bool CanBeginSave => registered && pending == null && (resumeSlot == null || restored) &&
            monotonicMilliseconds() - lastPoll < PollFreshnessMs;
        internal bool CanSave { get { lock (gate) return CanBeginSave; } }
        internal string SaveStatus
        {
            get
            {
                lock (gate)
                {
                    if (pending != null) return "Checkpoint request pending";
                    if (!registered) return "Checkpoint handler not registered";
                    if (resumeSlot != null && !restored) return "Checkpoint restore unconfirmed";
                    return CanBeginSave ? "Checkpoint handler ready" : "Checkpoint polling inactive";
                }
            }
        }
        internal bool Registered { get { lock (gate) return registered; } }
        internal bool Restored { get { lock (gate) return restored; } }

        internal SdkSessionState Poll()
        {
            lock (gate)
            {
                registered = true;
                lastPoll = monotonicMilliseconds();
                return new SdkSessionState
                {
                    resumeSlot = restored ? null : resumeSlot,
                    saveRequest = savedSlot == null && IsPending ? pending : null
                };
            }
        }

        internal bool BeginSave()
        {
            lock (gate)
            {
                if (!CanBeginSave) return false;
                pending = Guid.NewGuid().ToString("N");
                saveStarted = monotonicMilliseconds();
                return true;
            }
        }

        internal bool ConfirmRestore(string slot)
        {
            lock (gate)
            {
                if (!registered || resumeSlot == null || resumeSlot != slot) return false;
                restored = true;
                return true;
            }
        }
        bool IsPending => pending != null && monotonicMilliseconds() - saveStarted < SaveDeadlineMs;
        internal bool Acknowledge(string request, string slot)
        {
            lock (gate)
            {
                if (!IsPending || request != pending || !PackageFormat.Id(slot)) return false;
                if (savedSlot == null) savedSlot = slot;
                return savedSlot == slot;
            }
        }
        internal string FinishSave(bool exitedCleanly)
        {
            lock (gate)
            {
                var result = exitedCleanly && IsPending ? savedSlot : null;
                pending = savedSlot = null;
                saveStarted = 0;
                return result;
            }
        }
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
        readonly Func<SdkRequest,Task<SdkSaveTicket>> saveTicket;
        Task<SdkSaveTicket> pendingSave;
        readonly Func<Task<SdkGameIntegration>> gameIntegration;
        readonly Action ready;
        readonly CooperativeSession session;
        readonly Func<SdkRequest,bool> capture;
        readonly Stopwatch captureClock=Stopwatch.StartNew();
        long lastCapture=-2000;
        Task<SdkGameIntegration> pendingIntegration;
        readonly string nonce;
        TcpClient current;
        volatile bool disposed;
        internal int Port {get;}
        internal string Nonce=>nonce;
        internal ProductSdk(string product,string version,string account,string saveDirectory,Func<bool> active,Func<string,long,Task<bool>> report=null,Func<SdkRequest,Task<SdkSaveTicket>> saveTicket=null,Func<Task<SdkGameIntegration>> gameIntegration=null,Action ready=null,CooperativeSession session=null,string sessionId=null,Func<SdkRequest,bool> capture=null)
        {
            if(!PackageFormat.Id(product)||string.IsNullOrWhiteSpace(version)||string.IsNullOrWhiteSpace(account)||active==null)throw new ArgumentException("SDK context invalid.");
            this.active=active;this.report=report;this.saveTicket=saveTicket;this.gameIntegration=gameIntegration;this.ready=ready;
            this.session=session;this.capture=capture;
            context=new SdkContext{product=product,version=version,player=PackageFormat.Digest(Encoding.UTF8.GetBytes("sysone-player-v1\0"+product+"\0"+account)),saveDirectory=Path.GetFullPath(saveDirectory),runtime="windows.exe/1"};
            context.session=sessionId;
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
        internal static SdkReply Dispatch(SdkRequest request,string nonce,SdkContext context,bool active,Func<string,long,Task<bool>> report=null,Func<SdkRequest,Task<SdkSaveTicket>> saveTicket=null,Func<Task<SdkGameIntegration>> gameIntegration=null,Action ready=null,CooperativeSession session=null,Func<SdkRequest,bool> capture=null)
        {
            var reply=new SdkReply{id=request?.id};
            if(request==null||request.v!=1||request.id==null||!Regex.IsMatch(request.id,@"\A[A-Za-z0-9_-]{1,64}\z")){reply.id=null;reply.error="invalid_request";return reply;}
            if(!SameNonce(request.nonce,nonce)){reply.error="unauthorized";return reply;}
            if(!active){reply.error="session_closed";return reply;}
            switch(request.method){
                case "hello":
                    reply.ok=true;
                    var methods=new System.Collections.Generic.List<string>{"hello","ping","context"};
                    if(report!=null)methods.Add("achievement.report");
                    if(saveTicket!=null)methods.Add("cloud.ticket");
                    if(gameIntegration!=null)methods.Add("game.integration");
                    if(ready!=null)methods.Add("session.ready");
                    if(session!=null){methods.Add("session.poll");methods.Add("session.saved");methods.Add("session.restored");}
                    if(capture!=null)methods.Add("capture.submit");
                    reply.methods=methods.ToArray();break;
                case "ping":reply.ok=true;break;
                case "context":reply.ok=true;reply.context=context;break;
                case "session.ready":
                    if(ready==null){reply.error="unsupported_method";break;}
                    ready();reply.ok=true;break;
                case "session.poll":
                case "session.saved":
                case "session.restored":
                    if(session==null||request.capability!=CooperativeSession.Capability){reply.error="unsupported_method";break;}
                    if(request.method=="session.poll"){reply.session=session.Poll();reply.ok=true;break;}
                    if(request.method=="session.restored"){
                        reply.ok=session.ConfirmRestore(request.slot);
                        if(!reply.ok)reply.error="restore_unconfirmed";
                        break;
                    }
                    reply.ok=session.Acknowledge(request.saveRequest,request.slot);
                    if(!reply.ok)reply.error="save_unconfirmed";
                    break;
                case "capture.submit":
                    if(capture==null||request.capability!="capture-png/1"){reply.error="unsupported_method";break;}
                    if(!Regex.IsMatch(request.slot??"", @"\A[a-f0-9]{32}\z")||
                        !Regex.IsMatch(request.digest??"", @"\A[a-f0-9]{64}\z")||
                        request.size<24||request.size>8*1024*1024){reply.error="invalid_capture";break;}
                    try{reply.ok=capture(request);}catch(Exception){reply.ok=false;}
                    if(!reply.ok)reply.error="capture_unconfirmed";
                    break;
                case "achievement.report":
                    if(report==null){reply.error="unsupported_method";break;}
                    if(!PackageFormat.Id(request.achievement)||request.progress<1||request.progress>1000000000){reply.error="invalid_progress";break;}
                    try{var task=report(request.achievement,request.progress);reply.ok=task.Wait(2800)&&task.Result;if(!reply.ok)reply.error="report_unconfirmed";}
                    catch(Exception){reply.error="report_unconfirmed";}
                    break;
                case "cloud.ticket":
                    if(saveTicket==null){reply.error="unsupported_method";break;}
                    if(!PackageFormat.Id(request.slot)||!(request.operation=="upload"||request.operation=="download")){reply.error="invalid_save_request";break;}
                    if(request.operation=="upload"&&(!(request.baseVersion==""||PackageFormat.Id(request.baseVersion))||request.size<1||request.size>16777216||!Regex.IsMatch(request.digest??"",@"\A[a-f0-9]{64}\z"))){reply.error="invalid_save_request";break;}
                    if(request.operation=="download"&&!string.IsNullOrEmpty(request.version)&&!PackageFormat.Id(request.version)){reply.error="invalid_save_request";break;}
                    try{
                        var task=saveTicket(request);
                        if(task.Wait(2800)&&task.Result!=null){reply.save=task.Result;reply.ok=true;}
                        else reply.error="save_unconfirmed";
                    }catch(Exception){reply.error="save_unconfirmed";}
                    break;
                case "game.integration":
                    if(gameIntegration==null){reply.error="unsupported_method";break;}
                    try{
                        var task=gameIntegration();
                        if(task.Wait(2800)&&task.Result!=null&&task.Result.Valid(context.product)){reply.integration=task.Result;reply.ok=true;}
                        else reply.error="integration_unconfirmed";
                    }catch(Exception){reply.error="integration_unconfirmed";}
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
            if(disposed||report==null||pendingIntegration!=null&&!pendingIntegration.IsCompleted||pendingSave!=null&&!pendingSave.IsCompleted||pendingReport!=null&&!pendingReport.IsCompleted)return Task.FromResult(false);
            pendingReport=report(achievement,progress);
            return pendingReport;
        }
        Task<SdkSaveTicket> BeginSave(SdkRequest request){
            if(disposed||saveTicket==null||pendingIntegration!=null&&!pendingIntegration.IsCompleted||pendingReport!=null&&!pendingReport.IsCompleted||pendingSave!=null&&!pendingSave.IsCompleted)return Task.FromResult<SdkSaveTicket>(null);
            pendingSave=saveTicket(request);return pendingSave;
        }
        Task<SdkGameIntegration> BeginIntegration(){
            if(disposed||gameIntegration==null||pendingReport!=null&&!pendingReport.IsCompleted||pendingSave!=null&&!pendingSave.IsCompleted||pendingIntegration!=null&&!pendingIntegration.IsCompleted)return Task.FromResult<SdkGameIntegration>(null);
            pendingIntegration=gameIntegration();return pendingIntegration;
        }
        bool SubmitCapture(SdkRequest request){
            if(disposed||capture==null||!active()||captureClock.ElapsedMilliseconds-lastCapture<2000||
                pendingReport!=null&&!pendingReport.IsCompleted||pendingSave!=null&&!pendingSave.IsCompleted||
                pendingIntegration!=null&&!pendingIntegration.IsCompleted)return false;
            lastCapture=captureClock.ElapsedMilliseconds;
            return capture(request);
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
                        var reply=Dispatch(request,nonce,context,live,report==null?(Func<string,long,Task<bool>>)null:BeginReport,saveTicket==null?(Func<SdkRequest,Task<SdkSaveTicket>>)null:BeginSave,gameIntegration==null?(Func<Task<SdkGameIntegration>>)null:BeginIntegration,ready,session,capture==null?(Func<SdkRequest,bool>)null:SubmitCapture);
                        if(reply.ok&&(disposed||!active()))reply=new SdkReply{id=reply.id,error="session_closed"};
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
