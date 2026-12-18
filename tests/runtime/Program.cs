using System.Linq;
using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using SysOne.ProjectOne;

class Suite
{
    static int checks;

    static void Pass(string title)
    {
        checks++;
        Console.WriteLine("PASS " + title);
    }

    static void Check(bool value)
    {
        if (!value)
            throw new Exception("Assertion failed");
    }

    static async Task Reject(Func<Task> body)
    {
        try
        {
            await body();
        }
        catch (InvalidDataException)
        {
            return;
        }
        catch (IOException)
        {
            return;
        }
        throw new Exception("Expected rejection");
    }

    static async Task Main()
    {
        NativeDeploymentFixture.Run();
        Pass("Native build channel, pinned trust and account namespace isolation");
        await NativeUpdateFixture.Run();
        Pass("Native signed update manifest and installer bytes: signature, expiry, replay, downgrade, size, cancellation and redirects");
        await AccountFixture.Run();
        Pass("Staging origin, guest capabilities, private library, redemption and sign-out contract");
        await NativeQueueFixture.Run();
        Pass("Native queue first install, move pause and resume, durable schedules and lease drain");
        await CatalogFixture.Run();
        Pass("Guest catalog compatibility, hidden themes, malformed payload and cancellation");
        await HttpsObjectFixture.Run();
        Pass("HTTPS origin, public IPv4 policy, signed provider and bounded Range retry");
        // Native signing uses only an ephemeral test key; no game or GitHub publication.
        string pubRoot=Path.Combine(Path.GetTempPath(),"sysone-native-publisher-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(pubRoot);
        try{
            string src=Path.Combine(pubRoot,"export");Directory.CreateDirectory(src);
            string exe=Path.Combine(src,"Game.exe");var payload=new byte[16*1024*1024+19];payload[payload.Length-1]=12;
            File.WriteAllBytes(exe,payload);File.WriteAllBytes(Path.Combine(src,"Copy.bin"),payload);
            using(var rsa=RSA.Create(2048)){
                var p=rsa.ExportParameters(false);var trust=new PublicKey{modulus=Convert.ToBase64String(p.Modulus),exponent=Convert.ToBase64String(p.Exponent)};
                string output=Path.Combine(pubRoot,"out");
                var env=NativePackageBuilder.Prepare("fixture","1.0.0",exe,src,output,"org/repo",rsa,trust);
                var verified=PackageFormat.Verify(env,"fixture",trust);
                Check(verified.files.Length==2&&verified.files.All(f=>f.chunks.Length==2&&f.sha256==PackageFormat.Digest(payload)));
                Check(Directory.GetFiles(Path.Combine(output,"objects")).Length==2);
                Check(File.Exists(Path.Combine(output,"envelope.json")));
                var groups=NativeReleaseUploader.Plan(env,trust);
                Check(groups.Sum(g=>g.parts.Length)==2&&groups.All(g=>g.repository=="org/repo"&&g.tag.StartsWith("fixture-1.0.0-p")));
                var part=groups[0].parts[0];
                Check(NativeReleaseUploader.ReadPart(output,part).Length==part.bytes);
                await NativeUploadFixture.Run(groups,output);
                Pass("Native uploader: mocked GitHub drafts, SHA-256 asset verification, publication and collision rejection");
                var paidKey=new byte[64];RandomNumberGenerator.Fill(paidKey);
                string paidOutput=Path.Combine(pubRoot,"encrypted");
                var paidEnvelope=NativePackageBuilder.Prepare("fixture-paid","1.0.0",exe,src,paidOutput,"org/repo",rsa,trust,paidKey);
                var paidManifest=PackageFormat.Verify(paidEnvelope,"fixture-paid",trust);
                Check(paidManifest.encryption.keyCommitment==PackageFormat.Digest(paidKey));
                Check(Directory.GetFiles(Path.Combine(paidOutput,"objects")).Length==2);
                foreach(var ch in paidManifest.files[0].chunks){
                    var wire=File.ReadAllBytes(Path.Combine(paidOutput,"objects",ch.cipherSha256));
                    Check(PackageFormat.Digest(PackageFormat.DecryptPart(wire,ch,paidKey))==ch.sha256);
                    Check(!File.Exists(Path.Combine(paidOutput,"objects",ch.sha256)));
                }
                await Reject(()=>Task.Run(()=>NativeReleaseUploader.Plan(paidEnvelope,trust)));
                var paidGroups=NativeReleaseUploader.Plan(paidEnvelope,trust,true);
                Check(paidGroups.Sum(g=>g.parts.Length)==2&&paidGroups.All(g=>g.parts.All(x=>paidManifest.files.SelectMany(f=>f.chunks).Any(c=>c.cipherSha256==x.digest&&c.cipherBytes==x.bytes))));
                await NativeUploadFixture.Run(paidGroups,paidOutput);
                Array.Clear(paidKey,0,paidKey.Length);
                Pass("Native encrypted preparation and ciphertext-only mocked upload");
                var partFile=Path.Combine(output,"objects",part.digest);
                using(var stream=File.OpenWrite(partFile)){stream.WriteByte(255);}
                await Reject(()=>Task.Run(()=>NativeReleaseUploader.ReadPart(output,part)));
                Pass("Native uploader: verified release shard plan and corrupt block rejection");
                await Reject(()=>Task.Run(()=>NativePackageBuilder.Prepare("fixture","1.0.0",exe,src,output,"org/repo",rsa,trust)));
                await Reject(()=>Task.Run(()=>NativePackageBuilder.Prepare("fixture","1.0.0",exe,src,Path.Combine(src,"nested"),"org/repo",rsa,trust)));
                using(var wrong=RSA.Create(2048))await Reject(()=>Task.Run(()=>NativePackageBuilder.Prepare("fixture","1.0.0",exe,src,Path.Combine(pubRoot,"wrong"),"org/repo",wrong,trust)));
                File.WriteAllText(Path.Combine(src,"private.sysone-key"),"fixture");
                await Reject(()=>Task.Run(()=>NativePackageBuilder.Prepare("fixture","1.0.0",exe,src,Path.Combine(pubRoot,"protected"),"org/repo",rsa,trust)));
                File.Delete(Path.Combine(src,"private.sysone-key"));
                File.WriteAllText(Path.Combine(src,"private.pem"),"fixture");
                await Reject(()=>Task.Run(()=>NativePackageBuilder.Prepare("fixture","1.0.0",exe,src,Path.Combine(pubRoot,"secret"),"org/repo",rsa,trust)));
            }
            Pass("Native publisher: signed 16 MiB chunks, deduplication, trust and path/secret rejection");
        }finally{Directory.Delete(pubRoot,true);}
        // Public, non-secret fixture generated by the Node encrypted publisher.
        var vectorKey=Enumerable.Range(0,64).Select(i=>(byte)i).ToArray();
        var vectorWire=Convert.FromBase64String("SZNusv981unk9FN+gtYpRr4Zpv+bURdM/TC8a2PnnWEW5ZZaIGASytodaWJ4kILj9eXDahsVWWaO7ZgnrANDBlu95ztE36l5NY4WZMCp60M=");
        var vectorPart=new Chunk{bytes=29,sha256="0c817ce90921d18f3b7196407d51d077bfaa8c76a787cbf677116d2dcb03c8b1",cipherSha256="67f9221bf5ea24b37dd23b1147e1e09639a2b384a80a3fa712dec4f4e8fe2e83",cipherBytes=80};
        Check(Encoding.UTF8.GetString(PackageFormat.DecryptPart(vectorWire,vectorPart,vectorKey))=="SysOne encrypted test fixture");
        vectorWire[vectorWire.Length-1]^=1;vectorPart.cipherSha256=PackageFormat.Digest(vectorWire);
        await Reject(()=>Task.Run(()=>PackageFormat.DecryptPart(vectorWire,vectorPart,vectorKey)));
        Pass("Node-to-native authenticated encryption fixture and tamper rejection");
        // Native loopback protocol fixture; no Windows window or production account required.
        bool live=true;
        using(var sdk=new ProductSdk("sdk-fixture","1.0","fixture-account",Path.GetTempPath(),()=>live)){
            SdkReply Call(string method,string nonce){
                using(var client=new System.Net.Sockets.TcpClient()){
                    client.ReceiveTimeout=5000;client.SendTimeout=5000;client.Connect(System.Net.IPAddress.Loopback,sdk.Port);
                    using(var stream=client.GetStream()){
                        var raw=PackageFormat.Serialize(new SdkRequest{v=1,id="fixture",method=method,nonce=nonce});stream.Write(raw,0,raw.Length);stream.WriteByte(10);
                        using(var data=new MemoryStream()){
                            int n;while((n=stream.ReadByte())>=0&&n!=10){if(data.Length>=8192)throw new IOException("oversize reply");data.WriteByte((byte)n);}
                            return PackageFormat.Parse<SdkReply>(data.ToArray());
                        }
                    }
                }
            }
            Check(Call("hello",sdk.Nonce).methods.Contains("context"));
            var ctx=Call("context",sdk.Nonce);Check(ctx.ok&&ctx.context.product=="sdk-fixture"&&ctx.context.version=="1.0"&&ctx.context.player!="fixture-account");
            Check(Call("context",new string('0',64)).error=="unauthorized");
            Check(Call("owner/catalog",sdk.Nonce).error=="unsupported_method");
            live=false;Check(Call("context",sdk.Nonce).error=="session_closed");
        }
        Pass("Native SDK loopback context, capability validation, method allowlist and closed session");
        SdkWireFixture.Run();
        Pass("SDK wire conformance: framing, per-launch isolation, cooperative lifecycle and deadlines");
        int reportCalls=0;
        var reportContext=new SdkContext{product="fixture",version="1",player="test",saveDirectory=Path.GetTempPath(),runtime="windows.exe/1"};
        var reportRequest=new SdkRequest{v=1,id="fixture",nonce="nonce",method="achievement.report",achievement="first",progress=5};
        Func<string,long,Task<bool>> report=(name,value)=>{reportCalls++;return Task.FromResult(name=="first"&&value==5);};
        Check(ProductSdk.Dispatch(reportRequest,"nonce",reportContext,true,report).ok&&reportCalls==1);
        Check(!ProductSdk.Dispatch(reportRequest,"wrong",reportContext,true,report).ok&&reportCalls==1);
        Check(!ProductSdk.Dispatch(reportRequest,"nonce",reportContext,false,report).ok&&reportCalls==1);
        reportRequest.progress=-1;
        Check(!ProductSdk.Dispatch(reportRequest,"nonce",reportContext,true,report).ok&&reportCalls==1);
        Pass("SDK achievement report is capability scoped and bounds checked");
        int saveCalls=0;
        var saveRequest=new SdkRequest{v=1,id="fixture",nonce="nonce",method="cloud.ticket",operation="upload",slot="main",baseVersion="",size=4,digest=new string('a',64)};
        Func<SdkRequest,Task<SdkSaveTicket>> saveCallback=r=>{saveCalls++;return Task.FromResult(new SdkSaveTicket{version="fixture-version",size=r.size,digest=r.digest});};
        Check(ProductSdk.Dispatch(saveRequest,"nonce",reportContext,true,null,saveCallback).ok&&saveCalls==1);
        saveRequest.size=16777217;
        Check(!ProductSdk.Dispatch(saveRequest,"nonce",reportContext,true,null,saveCallback).ok&&saveCalls==1);
        saveRequest.size=4;
        Check(!ProductSdk.Dispatch(saveRequest,"wrong",reportContext,true,null,saveCallback).ok&&saveCalls==1);
        Pass("SDK cloud ticket input and capability bounds");
        var readyRequest=new SdkRequest{v=1,id="fixture",nonce="nonce",method="session.ready"};
        int readyCalls=0;
        Action ready=()=>readyCalls++;
        Check(ProductSdk.Dispatch(readyRequest,"nonce",reportContext,true,null,null,null,ready).ok&&readyCalls==1);
        Check(!ProductSdk.Dispatch(readyRequest,"wrong",reportContext,true,null,null,null,ready).ok&&readyCalls==1);
        Check(!ProductSdk.Dispatch(readyRequest,"nonce",reportContext,false,null,null,null,ready).ok&&readyCalls==1);
        Check(ProductSdk.Dispatch(readyRequest,"nonce",reportContext,true).error=="unsupported_method");
        Pass("SDK ready signal requires a live scoped session");
        var cooperative = new CooperativeSession("previous");
        var poll = new SdkRequest { v=1, id="fixture", nonce="nonce", method="session.poll", capability=CooperativeSession.Capability };
        SdkReply SessionCall(bool live=true) => ProductSdk.Dispatch(poll,"nonce",reportContext,live,session:cooperative);
        Check(!cooperative.BeginSave());
        Check(ProductSdk.Dispatch(poll,"nonce",reportContext,true).error=="unsupported_method");
        poll.nonce="wrong";
        Check(!SessionCall().ok && !cooperative.Registered);
        poll.nonce="nonce";
        Check(!SessionCall(false).ok && !cooperative.Registered);
        poll.capability="save-exit/2";
        Check(!SessionCall().ok && !cooperative.Registered);
        poll.capability=CooperativeSession.Capability;
        Check(SessionCall().session.resumeSlot=="previous" && !cooperative.BeginSave() && cooperative.SaveStatus=="Checkpoint restore unconfirmed");
        poll.method="session.restored";
        poll.slot="stale";
        Check(!SessionCall().ok && !cooperative.Restored && !cooperative.BeginSave());
        poll.method="session.poll";
        Check(SessionCall().session.resumeSlot=="previous" && SessionCall().session.saveRequest==null);
        poll.method="session.restored";
        poll.slot="previous";
        Check(SessionCall().ok && cooperative.Restored && SessionCall().ok);
        poll.method="session.poll";
        Check(SessionCall().session.resumeSlot==null && SessionCall().session.saveRequest==null);
        Check(cooperative.BeginSave() && !cooperative.BeginSave());
        var requestId=SessionCall().session.saveRequest;
        Check(requestId!=null);
        poll.method="session.saved";
        poll.saveRequest="stale";
        poll.slot="next";
        Check(!SessionCall().ok);
        poll.saveRequest=requestId;
        poll.slot="../next";
        Check(!SessionCall().ok);
        poll.slot="next";
        Check(SessionCall().ok && SessionCall().ok);
        poll.slot="different";
        Check(!SessionCall().ok && cooperative.FinishSave(false)==null);
        poll.slot="next";
        Check(!SessionCall().ok && cooperative.BeginSave());
        Check(!SessionCall().ok);
        poll.method="session.poll";
        poll.saveRequest=SessionCall().session.saveRequest;
        poll.method="session.saved";
        Check(SessionCall().ok && cooperative.FinishSave(true)=="next");
        var freshSession = new CooperativeSession(null);
        Check(!freshSession.BeginSave() && freshSession.Poll().resumeSlot==null);
        Check(!freshSession.ConfirmRestore("previous") && freshSession.BeginSave());
        Check(freshSession.FinishSave(false)==null);
        Pass("SDK cooperative checkpoint requires opt-in, confirmed restore when requested, current request, valid slot and clean exit");
        long pollClock = 0;
        var livePolling = new CooperativeSession(null, () => pollClock);
        Check(!livePolling.CanSave && !livePolling.BeginSave() && livePolling.SaveStatus=="Checkpoint handler not registered");
        livePolling.Poll();
        pollClock = CooperativeSession.PollFreshnessMs - 1;
        Check(livePolling.CanSave);
        pollClock++;
        Check(livePolling.Registered && !livePolling.CanSave && !livePolling.BeginSave() && livePolling.SaveStatus=="Checkpoint polling inactive");
        livePolling.Poll();
        Check(livePolling.CanSave && livePolling.SaveStatus=="Checkpoint handler ready" && livePolling.BeginSave() && !livePolling.CanSave && livePolling.SaveStatus=="Checkpoint request pending");
        pollClock += CooperativeSession.PollFreshnessMs;
        var outstanding = livePolling.Poll().saveRequest;
        Check(outstanding != null && livePolling.Acknowledge(outstanding, "fresh") && livePolling.FinishSave(true)=="fresh");
        Check(livePolling.CanSave);
        Pass("SDK save eligibility expires without fresh polling and recovers without losing an outstanding save");
        var gameRequest=new SdkRequest{v=1,id="fixture",nonce="nonce",method="game.integration"};
        int integrationCalls=0;
        var gameConfig=new SdkGameIntegration{product="fixture",revision=1,mode="both",provider="eos",enabled=true,status="configured",transport="game-managed",protocol="1",maxPlayers=6,eosOwnership="external",eosProductId="product-eos1",sandboxId="sandbox-eos1",deploymentId="deploy-eos1",clientId="client-eos1"};
        Func<Task<SdkGameIntegration>> integrationCallback=()=>{integrationCalls++;return Task.FromResult(gameConfig);};
        Check(ProductSdk.Dispatch(gameRequest,"nonce",reportContext,true).error=="unsupported_method");
        Check(!ProductSdk.Dispatch(gameRequest,"wrong",reportContext,true,null,null,integrationCallback).ok&&integrationCalls==0);
        Check(!ProductSdk.Dispatch(gameRequest,"nonce",reportContext,false,null,null,integrationCallback).ok&&integrationCalls==0);
        Check(ProductSdk.Dispatch(gameRequest,"nonce",reportContext,true,null,null,integrationCallback).integration.eosOwnership=="external"&&integrationCalls==1);
        gameConfig.product="other";Check(!ProductSdk.Dispatch(gameRequest,"nonce",reportContext,true,null,null,integrationCallback).ok);
        gameConfig.product="fixture";gameConfig.enabled=false;Check(!gameConfig.Valid("fixture"));
        gameConfig.eosOwnership=gameConfig.eosProductId=gameConfig.sandboxId=gameConfig.deploymentId=gameConfig.clientId=gameConfig.protocol=null;gameConfig.maxPlayers=0;
        Check(gameConfig.Valid("fixture"));gameConfig.runtimeVerified=true;Check(!gameConfig.Valid("fixture"));
        Pass("SDK game integration validates product identity, capability and disabled provider details");
        var codecSource = Environment.GetEnvironmentVariable("SYSONE_QA_JPEG");
        var codecTarget = Environment.GetEnvironmentVariable("SYSONE_QA_AVI");
        if (codecSource != null && codecTarget != null)
        {
            var frame = File.ReadAllBytes(codecSource);
            using (var avi = new MotionJpeg(codecTarget, 64, 48, 8))
            {
                for (int i = 0; i < 16; i++)
                    avi.Frame(frame);
            }
            var abandoned = codecTarget + ".discarded.avi";
            using (var avi = new MotionJpeg(abandoned, 64, 48, 8))
            {
                avi.Frame(frame);
                avi.Discard();
            }
            Check(File.Exists(codecTarget) && !File.Exists(abandoned) && !File.Exists(abandoned + ".partial"));
            Pass("MJPEG finalizes recorded frames and discards abandoned output");
        }
        string root = Path.Combine(
            Path.GetTempPath(),
            "sysone-physical-" + Guid.NewGuid().ToString("N")
        );
        try
        {
            using var rsa = RSA.Create(2048);
            var pub = rsa.ExportParameters(false);
            var key = new PublicKey
            {
                modulus = Convert.ToBase64String(pub.Modulus),
                exponent = Convert.ToBase64String(pub.Exponent),
            };
            var store = new PackageStore(root, key);
            var p = "private-fixture";
            Envelope Make(string version, string text, string name = "index.html")
            {
                byte[] a = Encoding.UTF8.GetBytes(text.Substring(0, 2)),
                    b = Encoding.UTF8.GetBytes(text.Substring(2));
                var file = new PackageFile
                {
                    path = name,
                    bytes = a.Length + b.Length,
                    sha256 = PackageFormat.Digest(Encoding.UTF8.GetBytes(text)),
                    chunks = new[]
                    {
                        new Chunk { bytes = a.Length, sha256 = PackageFormat.Digest(a) },
                        new Chunk { bytes = b.Length, sha256 = PackageFormat.Digest(b) },
                    },
                };
                var m = new PackageManifest
                {
                    schema = 1,
                    product = p,
                    version = version,
                    runtime = name.EndsWith(".exe")?"windows.exe/1":"web/1",
                    distribution=name.EndsWith(".exe")?new DistributionSpec{provider="github-releases",repositories=new[]{"sysoneoff/test"}}:null,
                    entry = name,
                    files = new[] { file },
                };
                var raw = PackageFormat.Serialize(m);
                return new Envelope
                {
                    manifest = Convert.ToBase64String(raw),
                    signature = Convert.ToBase64String(
                        rsa.SignData(raw, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1)
                    ),
                };
            }
            var first = Make("1", "abcdef");
            var second = Make("2", "abother");
            first.account = second.account = "vault-fixture";
            byte[] Part(string h)
            {
                foreach (var x in new[] { "ab", "cdef", "other" })
                    if (PackageFormat.Digest(Encoding.UTF8.GetBytes(x)) == h)
                        return Encoding.UTF8.GetBytes(x);
                throw new Exception();
            }
            int requests = 0;
            await Reject(() => store.Install(p, first, h =>
                {
                    if (++requests == 2)
                        throw new IOException("interrupted");
                    return Task.FromResult(Part(h));
                }));
            await Reject(() => Task.Run(() => store.Open(p, out _)));
            Pass("Interrupted install does not activate");
            requests = 0;
            await store.Install(p, first, h =>
            {
                requests++;
                return Task.FromResult(Part(h));
            });
            Check(requests == 1);
            Pass("Resume reuses verified chunks");
            Check(
                store.Open(p, out var files).version == "1"
                    && File.ReadAllText(Path.Combine(files, "index.html")) == "abcdef"
            );
            Pass("Physical install and manifest verification");
            await Reject(() => store.Install(p, second, h => Task.FromResult(new byte[] { 0 })));
            Check(store.Open(p, out _).version == "1");
            Pass("Corrupt update preserves active version");
            await store.Install(p, second, h => Task.FromResult(Part(h)));
            var vault = store.ReadVersionVault(p, "vault-fixture");
            Check(vault.Length == 2 && vault[0].version == "2" && vault[1].version == "1");
            await Reject(() => Task.Run(() => store.ReadVersionVault(p, "other-account")));
            await Reject(() => Task.Run(() => store.RollbackAuthorized(p, "vault-fixture", second, vault[0].digest, vault[1].digest)));
            await Reject(() => Task.Run(() => store.RollbackAuthorized(p, "vault-fixture", first, vault[1].digest, vault[0].digest)));
            Check(store.Open(p, out _).version == "2");
            store.RollbackAuthorized(p, "vault-fixture", first, vault[0].digest, vault[1].digest);
            Check(store.Open(p, out files).version == "1");
            Pass("Version vault account, exact authorization and stale pointer rejection");
            Pass("Atomic update and rollback");
            var abandoned = Path.Combine(root, p, "install-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(abandoned);
            File.WriteAllText(Path.Combine(abandoned, "partial"), "partial");
            var orphans = PackageStore.PreviewOrphans(root, CancellationToken.None);
            Check(orphans.Length == 1 && orphans[0].Name == Path.GetFileName(abandoned) && orphans[0].Bytes == 7);
            File.AppendAllText(Path.Combine(abandoned, "partial"), "!");
            await Reject(() => Task.Run(() => PackageStore.RemoveOrphans(root, orphans, CancellationToken.None)));
            Check(Directory.Exists(abandoned));
            PackageStore.RemoveOrphans(root, PackageStore.PreviewOrphans(root, CancellationToken.None), CancellationToken.None);
            Check(!Directory.Exists(abandoned) && store.Open(p, out _).version == "1");
            Pass("Orphan preview rechecks changes and preserves active and rollback packages");
            var moveFolder = Path.Combine(
                Path.GetTempPath(),
                "sysone-move-" + Guid.NewGuid().ToString("N")
            );
            try
            {
                var moved = new PackageStore(moveFolder, key);
                using (store.AcquireRuntimeLock(p))
                    await Reject(() => store.CopyInstalledTo(moved));
                Check(!File.Exists(Path.Combine(moveFolder, p, "active")) && store.Open(p, out _).version == "1");
                Pass("Storage copy refuses a running product and preserves the source");
                await store.CopyInstalledTo(moved);
                Check(moved.Open(p, out _).version == "1");
                moved.Rollback(p);
                Check(moved.Open(p, out _).version == "2");
                Pass("Relocated active and rollback versions to another directory");
            }
            finally
            {
                if (Directory.Exists(moveFolder))
                    Directory.Delete(moveFolder, true);
            }
            File.AppendAllText(Path.Combine(files, "index.html"), "x");
            await Reject(() => Task.Run(() => store.Open(p, out _)));
            Pass("Modified installed payload rejected");
            await store.Install(p, first, _ => throw new InvalidOperationException("Repair should reuse the verified cache"));
            Check(store.Open(p, out var repaired).version == "1" &&
                File.ReadAllText(Path.Combine(repaired, "index.html")) == "abcdef");
            Pass("Repair restores a damaged active payload from verified cached chunks");
            await Reject(() =>
                store.Install(p, Make("3", "abcdef", "../outside.html"), h =>
                    Task.FromResult(Part(h))
                )
            );
            Pass("Invalid signed path rejected");
            var bad = Make("4", "abcdef");
            bad.signature = Convert.ToBase64String(new byte[256]);
            await Reject(() => store.Install(p, bad, h => Task.FromResult(Part(h))));
            Pass("Unknown signature rejected");
            var saves = Path.Combine(root, "Saves");
            Directory.CreateDirectory(saves);
            File.WriteAllText(Path.Combine(saves, "state"), "kept");
            store.Uninstall(p);
            Check(File.ReadAllText(Path.Combine(saves, "state")) == "kept");
            Pass("Uninstall retains separate saves");
            await store.Install(p, first, h => Task.FromResult(Part(h)));
            Check(store.Open(p, out _).version == "1");
            Pass("Reinstall succeeds");
            // Signed direct fixture, with deleted cache and a single changed chunk.
            store.Uninstall(p);
            var direct1=Make("direct1","abcdef","game.exe");var direct2=Make("direct2","abother","game.exe");
            await store.Install(p,direct1,h=>Task.FromResult(Part(h)));
            Directory.Delete(Path.Combine(root,p,"chunks"),true);
            requests=0;long needed=-1,reused=-1;
            await store.Install(p,direct2,h=>{requests++;return Task.FromResult(Part(h));},deltaPlan:(n,r)=>{needed=n;reused=r;});
            Check(requests==1&&needed==5&&reused==2);
            Check(store.Open(p,out files).version=="direct2"&&File.ReadAllText(Path.Combine(files,"game.exe"))=="abother");
            Check(store.InstalledPackages(null).Single().version=="direct2");
            store.Rollback(p);Check(store.Open(p,out _).version=="direct1");
            Pass("Direct delta recovers old signed chunks after cache deletion and preserves rollback");
            // A storage move must work without the disposable source cache, for both versions.
            Directory.Delete(Path.Combine(root,p,"chunks"),true);
            var relocated=Path.Combine(Path.GetTempPath(),"sysone-cacheless-"+Guid.NewGuid().ToString("N"));
            try{
                var moved=new PackageStore(relocated,key);
                await store.CopyInstalledTo(moved);
                Check(moved.Open(p,out files).version=="direct1");
                Check(File.ReadAllText(Path.Combine(files,"game.exe"))=="abcdef");
                moved.Rollback(p);
                Check(moved.Open(p,out files).version=="direct2");
                Check(File.ReadAllText(Path.Combine(files,"game.exe"))=="abother");
                Check(store.Open(p,out _).version=="direct1");
                Pass("Cacheless storage migration preserves active and rollback payloads");
                await moved.Install(p, direct2, _ => throw new InvalidOperationException("Installed payload should be reused"),
                    retainedCacheBytes: 2);
                Check(Directory.EnumerateFiles(Path.Combine(relocated, p, "chunks")).Sum(path => new FileInfo(path).Length) <= 2);
                Check(moved.Open(p, out _).version == "direct2");
                moved.Rollback(p);
                Check(moved.Open(p, out _).version == "direct1");
                Pass("Retained chunk cache quota preserves active and rollback payloads");
            }finally{if(Directory.Exists(relocated))Directory.Delete(relocated,true);}
        }
        finally
        {
            if (Directory.Exists(root))
                Directory.Delete(root, true);
        }
        Console.WriteLine(checks + " checks passed on " + Environment.OSVersion);
    }
}
