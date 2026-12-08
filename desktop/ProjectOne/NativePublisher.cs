using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Drawing;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Diagnostics;
using System.Collections;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace SysOne.ProjectOne
{
    internal sealed partial class Launcher
    {
        bool publisherBusy;
        const long PublisherMaxBytes = 64L*1024*1024*1024;
        static JavaScriptSerializer PublisherJson()=>new JavaScriptSerializer{MaxJsonLength=2000000,RecursionLimit=32};

        async Task RequirePublisher(string account)
        {
            if(DesktopClosing||isLocalBundle||(start.IsLoopback&&!privateStaging)||string.IsNullOrEmpty(account))
                throw new InvalidOperationException("Onlayn boshqaruv sessiyasi kerak.");
            var me=PublisherJson().Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(await PrivateGet("/api/v1/me",32768)));
            if(!me.TryGetValue("profile",out var profile)||!(profile is Dictionary<string,object> person)
                ||!person.TryGetValue("id",out var id)||!Equals(id,account))
                throw new InvalidOperationException("Hisob o‘zgardi.");
            // This endpoint applies the real catalog.write guard including Owner MFA.
            await PrivateGet("/api/v1/owner/distribution-targets",262144);
        }

        internal static long PublisherExportBytes(string root)
        {
            long bytes=0;int entries=0,files=0;bool executable=false;
            var dirs=new Stack<string>();dirs.Push(root);
            while(dirs.Count>0){
                var dir=dirs.Pop();
                if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)
                    throw new InvalidDataException("Symlink yoki junction qabul qilinmaydi.");
                foreach(var path in Directory.EnumerateFileSystemEntries(dir)){
                    if(++entries>20000)throw new InvalidDataException("Eksport tarkibi juda katta.");
                    var attr=File.GetAttributes(path);
                    if((attr&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("Symlink yoki junction qabul qilinmaydi.");
                    if((attr&FileAttributes.Directory)!=0){dirs.Push(path);continue;}
                    var size=new FileInfo(path).Length;
                    if(++files>4096||size>32L*1024*1024*1024||size>PublisherMaxBytes-bytes)
                        throw new InvalidDataException("Paket hajmi yoki fayllar soni limitdan oshdi.");
                    bytes+=size;
                    if(path.EndsWith(".exe",StringComparison.Ordinal))executable=true;
                }
            }
            if(!executable||bytes<1)throw new InvalidDataException("Windows EXE eksporti topilmadi.");
            return bytes;
        }

        bool NativeOperatorEnabled=>Environment.GetEnvironmentVariable("SYSONE_NATIVE_PUBLISHER")=="1"&&!privateStaging&&!isLocalBundle&&!start.IsLoopback&&start.Scheme=="https"&&start.Host=="sysone.top";
        PublicKey PublisherTrust()=>PackageFormat.Parse<PublicKey>(File.ReadAllBytes(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"product-key.json")));

        async Task RequirePaidPublisher(string account)
        {
            await RequirePublisher(account);
            var status=PublisherJson().Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(await PrivateGet("/api/v1/owner/distribution-readiness",4096)));
            foreach(var flag in new[]{"signingTrust","keySchema","wrappingKey"})
                if(!status.TryGetValue(flag,out var value)||!Equals(value,true))throw new InvalidDataException("Pullik tarqatish konfiguratsiyasi tayyor emas.");
        }
        // Current Windows user only; private recovery is never inside distribution output.
        static byte[] KeyEntropy(Envelope envelope)=>Convert.FromBase64String(envelope.signature);
        static void SavePaidKey(string output,Envelope envelope,byte[] key)
        {
            var encrypted=ProtectedData.Protect(key,KeyEntropy(envelope),DataProtectionScope.CurrentUser);
            using(var stream=new FileStream(output+".sysone-key",FileMode.CreateNew,FileAccess.Write,FileShare.None))stream.Write(encrypted,0,encrypted.Length);
        }
        static byte[] LoadPaidKey(string folder,Envelope envelope,PackageManifest manifest)
        {
            var path=folder+".sysone-key";
            if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("Kalit fayli yaroqsiz.");
            byte[] data;
            using(var stream=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)){
                if(stream.Length<1||stream.Length>16384)throw new InvalidDataException("Kalit fayli yaroqsiz.");
                data=new byte[(int)stream.Length];int offset=0;
                while(offset<data.Length){int n=stream.Read(data,offset,data.Length-offset);if(n==0)throw new EndOfStreamException();offset+=n;}
            }
            var key=ProtectedData.Unprotect(data,KeyEntropy(envelope),DataProtectionScope.CurrentUser);
            if(key.Length!=64||PackageFormat.Digest(key)!=manifest.encryption.keyCommitment){Array.Clear(key,0,key.Length);throw new InvalidDataException("Paket kaliti mos emas.");}
            return key;
        }
        async Task<Dictionary<string,object>> PaidDraft(string product)
        {
            var history=PublisherJson().Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(await PrivateGet("/api/v1/owner/catalog-history/"+product,2000000)));
            if(!history.TryGetValue("items",out var items)||!(items is IEnumerable rows))throw new InvalidDataException("Pullik qoralama topilmadi.");
            var latest=rows.Cast<object>().FirstOrDefault() as Dictionary<string,object>;
            if(latest==null||!Equals(latest["product"],product)||!Equals(latest["state"],"draft")||Convert.ToInt64(latest["price"])<=0)
                throw new InvalidDataException("Avval ushbu ID uchun pullik qoralama yarating.");
            return latest;
        }
        string ChoosePublisherKind()
        {
            using(var dialog=new Form{Text="SYSONE · Mahsulot turi",StartPosition=FormStartPosition.CenterParent,ClientSize=new Size(390,135),FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,MinimizeBox=false}){
                var kind=new ComboBox{Left=125,Top=20,Width=245,DropDownStyle=ComboBoxStyle.DropDownList};
                kind.Items.AddRange(new object[]{"GAME · O‘yin","SOFTWARE · Dastur","THEME · Mavzu"});kind.SelectedIndex=0;
                var ok=new Button{Text="Davom etish",Left=125,Top=78,Width=115,DialogResult=DialogResult.OK};
                var cancel=new Button{Text="Bekor qilish",Left=250,Top=78,Width=120,DialogResult=DialogResult.Cancel};
                dialog.Controls.AddRange(new Control[]{new Label{Text="Mahsulot turi",Left=15,Top=23,AutoSize=true},kind,ok,cancel});
                dialog.AcceptButton=ok;dialog.CancelButton=cancel;
                if(dialog.ShowDialog(this)!=DialogResult.OK)return null;
                return new[]{"GAME","SOFTWARE","THEME"}[kind.SelectedIndex];
            }
        }
        async Task<bool> PrepareNativePackage(string account,bool paid=false)
        {
            if(!NativeOperatorEnabled)throw new InvalidOperationException("Ishonchli operator rejimi yoqilmagan.");
            if(paid)await RequirePaidPublisher(account);
            string product,version;
            using(var dialog=new Form{Text="SYSONE · Native Publisher",StartPosition=FormStartPosition.CenterParent,ClientSize=new Size(420,170),FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,MinimizeBox=false}){
                var id=new TextBox{Left=130,Top=18,Width=265,MaxLength=96};
                var ver=new TextBox{Left=130,Top=54,Width=265,MaxLength=64,Text="1.0.0"};
                var ok=new Button{Text="Davom etish",Left=130,Top=105,Width=125,DialogResult=DialogResult.OK};
                var cancel=new Button{Text="Bekor qilish",Left=270,Top=105,Width=125,DialogResult=DialogResult.Cancel};
                dialog.Controls.AddRange(new Control[]{new Label{Text="Mahsulot ID",Left=15,Top=20,AutoSize=true},id,new Label{Text="Versiya",Left=15,Top=56,AutoSize=true},ver,ok,cancel});
                dialog.AcceptButton=ok;dialog.CancelButton=cancel;
                if(dialog.ShowDialog(this)!=DialogResult.OK)return false;
                product=id.Text.Trim();version=ver.Text.Trim();
            }
            if(!NativePackageBuilder.ValidIdentity(product,version))throw new InvalidDataException("ID yoki versiya yaroqsiz.");
            string kind=paid?Convert.ToString((await PaidDraft(product))["kind"]):ChoosePublisherKind();
            if(kind==null)return false;
            if(kind!="GAME"&&kind!="SOFTWARE"&&kind!="THEME")throw new InvalidDataException("Mahsulot turi yaroqsiz.");
            string source,entry,parent;
            using(var pick=new FolderBrowserDialog{Description="Windows eksport papkasi",ShowNewFolderButton=false}){
                if(pick.ShowDialog(this)!=DialogResult.OK)return false;source=pick.SelectedPath;
            }
            using(var pick=new OpenFileDialog{Title="Asosiy .exe",InitialDirectory=source,Filter="Windows EXE (*.exe)|*.exe",CheckFileExists=true,Multiselect=false}){
                if(pick.ShowDialog(this)!=DialogResult.OK)return false;entry=pick.FileName;
            }
            var bytes=await Task.Run(()=>PublisherExportBytes(source));
            await RequirePublisher(account);
            var plan=PublisherJson().Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(await PrivateGet("/api/v1/owner/distribution-targets/plan",16384,PublisherJson().Serialize(new{bytes,kind,product}))));
            if(!plan.TryGetValue("selection",out var selected)||!(selected is Dictionary<string,object> target)||!target.TryGetValue("repository",out var value)||!(value is string repository))throw new InvalidDataException("Mos Distribution Server topilmadi.");
            if(kind=="GAME"&&(!target.TryGetValue("dedicated",out var dedicated)||!Equals(dedicated,true)))throw new InvalidDataException("O‘yin uchun alohida server talab qilinadi.");
            using(var pick=new FolderBrowserDialog{Description="Eksportdan tashqaridagi chiqish papkasini tanlang"}){
                if(pick.ShowDialog(this)!=DialogResult.OK)return false;parent=pick.SelectedPath;
            }
            var output=Path.Combine(parent,product+"-"+version+"-"+Guid.NewGuid().ToString("N").Substring(0,8));
            if(MessageBox.Show(this,"Mahsulot: "+product+" / "+version+"\nTuri: "+kind+"\nServer: "+repository+"\nMahalliy chiqish: "+output+"\nFaqat tekshirilgan, tarqatishga ruxsat berilgan eksportni imzolaysizmi? Hozir internetga yuklanmaydi.","SysOne · Operator",MessageBoxButtons.YesNo,MessageBoxIcon.Warning)!=DialogResult.Yes)return false;
            if(paid)await RequirePaidPublisher(account);else await RequirePublisher(account);
            var trust=PublisherTrust();
            await Task.Run(()=>{
                using(var store=new X509Store(StoreName.My,StoreLocation.CurrentUser)){
                    store.Open(OpenFlags.ReadOnly|OpenFlags.OpenExistingOnly);
                    X509Certificate2 match=null;
                    var certificates=store.Certificates;
                    try{
                        foreach(var cert in certificates){
                            if(!cert.HasPrivateKey)continue;
                            using(var pub=cert.GetRSAPublicKey()){
                                if(!NativePackageBuilder.MatchesTrust(pub,trust))continue;
                            }
                            if(match!=null)throw new InvalidDataException("Bir nechta mos operator sertifikati mavjud.");
                            match=cert;
                        }
                        if(match==null)throw new InvalidDataException("Windows sertifikat omborida mos RSA kaliti topilmadi.");
                        using(var key=match.GetRSAPrivateKey()){
                            byte[] contentKey=null;
                            try{
                                if(paid){contentKey=new byte[64];using(var rng=RandomNumberGenerator.Create())rng.GetBytes(contentKey);}
                                var envelope=NativePackageBuilder.Prepare(product,version,entry,source,output,repository,key,trust,contentKey);
                                if(paid)SavePaidKey(output,envelope,contentKey);
                            }finally{if(contentKey!=null)Array.Clear(contentKey,0,contentKey.Length);}
                        }
                    }finally{foreach(var cert in certificates)cert.Dispose();}
                }
            });
            await RequirePublisher(account);
            MessageBox.Show(this,(paid?"Shifrlangan paket va tashqi DPAPI kalit fayli tayyor.\n":"")+"Mahalliy paket imzolandi:\n"+output+"\nHali GitHub’ga yuklanmagan. Qoralama yoki Store o‘zgarmadi.","SysOne");
            return true;
        }

        async Task<string> UploadNativePackage(string account,Action<long,long,string> progress,bool paid=false)
        {
            if(!NativeOperatorEnabled)throw new InvalidOperationException("Ishonchli operator rejimi yoqilmagan.");
            if(paid)await RequirePaidPublisher(account);
            string path;
            using(var picker=new OpenFileDialog{Title="Tayyor paket manifesti",Filter="SysOne manifest (envelope.json)|envelope.json",CheckFileExists=true,Multiselect=false}){
                if(picker.ShowDialog(this)!=DialogResult.OK)return null;
                path=picker.FileName;
            }
            var text=await Task.Run(()=>ReadPublicPublisherEnvelope(path,paid));
            var envelope=PackageFormat.Parse<Envelope>(Encoding.UTF8.GetBytes(text));
            var manifest=PackageFormat.Parse<PackageManifest>(Convert.FromBase64String(envelope.manifest));
            var groups=NativeReleaseUploader.Plan(envelope,PublisherTrust(),paid);
            var folder=Path.GetDirectoryName(path);
            var draft=paid?await PaidDraft(manifest.product):null;
            if(paid){var testKey=LoadPaidKey(folder,envelope,manifest);Array.Clear(testKey,0,testKey.Length);}
            var repositories=groups.Select(g=>g.repository).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
            async Task CheckTarget(){
                if(paid)await RequirePaidPublisher(account);else await RequirePublisher(account);
                var result=PublisherJson().Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(await PrivateGet("/api/v1/owner/distribution-targets",262144)));
                if(!result.TryGetValue("policy",out var policy)||!(policy is Dictionary<string,object> p)||!p.TryGetValue("targets",out var targets)||!(targets is IEnumerable rows))throw new InvalidDataException("Server siyosati mavjud emas.");
                var allowed=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach(var row in rows)if(row is Dictionary<string,object> d&&d.TryGetValue("repository",out var r)&&r is string name)allowed.Add(name);
                if(repositories.Any(r=>!allowed.Contains(r)))throw new InvalidDataException("Paketdagi server faol emas.");
            }
            await CheckTarget();
            if(MessageBox.Show(this,"Ochiq GitHub relizlari yaratilsinmi?\n"+string.Join("\n",repositories)+"\nMavjud relizlar ustiga yozilmaydi. Qisman xatoda qoralamalar qolishi mumkin.","SysOne · Distribution",MessageBoxButtons.YesNo,MessageBoxIcon.Warning)!=DialogResult.Yes)return null;
            string token;
            using(var dialog=new Form{Text="GitHub · Operator",StartPosition=FormStartPosition.CenterParent,ClientSize=new Size(460,150),FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,MinimizeBox=false}){
                var input=new TextBox{Left=20,Top=45,Width=420,UseSystemPasswordChar=true,MaxLength=512};
                var ok=new Button{Text="Yuklash",Left=220,Top=95,Width=100,DialogResult=DialogResult.OK};
                var cancel=new Button{Text="Bekor qilish",Left=330,Top=95,Width=110,DialogResult=DialogResult.Cancel};
                dialog.Controls.AddRange(new Control[]{new Label{Text="Repository Contents: Read and write tokeni (saqlanmaydi)",Left=20,Top=18,AutoSize=true},input,ok,cancel});
                dialog.AcceptButton=ok;dialog.CancelButton=cancel;
                if(dialog.ShowDialog(this)!=DialogResult.OK)return null;
                token=input.Text.Trim();input.Clear();
            }
            if(!Regex.IsMatch(token,@"\A[A-Za-z0-9_]{20,512}\z"))throw new InvalidDataException("GitHub tokeni yaroqsiz.");
            await CheckTarget();
            using(var handler=new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false})
            using(var client=new HttpClient(handler){Timeout=TimeSpan.FromMinutes(10)}){
                client.DefaultRequestHeaders.Authorization=new AuthenticationHeaderValue("Bearer",token);
                client.DefaultRequestHeaders.UserAgent.ParseAdd("SysOne-NativePublisher/1.0");
                client.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
                client.DefaultRequestHeaders.Add("X-GitHub-Api-Version","2022-11-28");
                token=null;
                await NativeReleaseUploader.Upload(client,groups,Path.GetDirectoryName(path),CheckTarget,progress);
            }
            await RequirePublisher(account);
            if(paid){
                await RequirePaidPublisher(account);
                var latest=await PaidDraft(manifest.product);
                if(!Equals(latest["revision"],draft["revision"]))throw new InvalidDataException("Qoralama o‘zgardi. GitHub relizlari tayyor, Owner qo‘lda qayta biriktirishi kerak.");
                var digest=PackageFormat.Digest(Convert.FromBase64String(envelope.manifest));
                var contentKey=LoadPaidKey(folder,envelope,manifest);
                try{
                    var result=PublisherJson().Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(await PrivateGet("/api/v1/owner/distribution",4096,PublisherJson().Serialize(new {manifest=envelope.manifest,signature=envelope.signature,contentKey=PackageFormat.Hex(contentKey)}))));
                    if(!Equals(result["product"],manifest.product)||!Equals(result["digest"],digest)||!Equals(result["encrypted"],true))throw new InvalidDataException("Kalit ro‘yxati tasdiqlanmadi.");
                }finally{Array.Clear(contentKey,0,contentKey.Length);}
                await RequirePaidPublisher(account);
                var revision=Convert.ToInt64(draft["revision"]);
                await PrivateGet("/api/v1/owner/catalog",4096,PublisherJson().Serialize(new {product=manifest.product,@base=revision,name=draft["name"],about=draft["about"],kind=draft["kind"],price=draft["price"],state="draft",package=digest}));
                // Never send the key or registration payload to WebView.
                return "{}";
            }
            return text;
        }

        string ReadPublicPublisherEnvelope(string path,bool paid=false)
        {
            byte[] bytes;
            using(var stream=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)){
                if(stream.Length<1||stream.Length>1500000)throw new InvalidDataException("Manifest hajmi yaroqsiz.");
                bytes=new byte[(int)stream.Length];int offset=0;
                while(offset<bytes.Length){int n=stream.Read(bytes,offset,bytes.Length-offset);if(n==0)throw new EndOfStreamException();offset+=n;}
            }
            var text=new UTF8Encoding(false,true).GetString(bytes);
            var serializer=PublisherJson();
            var value=serializer.Deserialize<Dictionary<string,string>>(text);
            if(value.Count!=2||!value.TryGetValue("manifest",out var raw)||!value.TryGetValue("signature",out var signature)||raw==null||signature==null||raw.Length>1400000||signature.Length>2048)
                throw new InvalidDataException("Faqat ochiq envelope.json qabul qilinadi.");
            var manifest=PackageFormat.Parse<PackageManifest>(Convert.FromBase64String(raw));
            var trust=privateStaging?Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SysOne","ProjectOne","Staging","product-key.json"):Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"product-key.json");
            var verified=PackageFormat.Verify(new Envelope{manifest=raw,signature=signature},manifest.product,PackageFormat.Parse<PublicKey>(File.ReadAllBytes(trust)));
            if(verified.runtime!="windows.exe/1"||(verified.encryption!=null)!=paid)throw new InvalidDataException("Windows manifestining tarqatish rejimi mos emas.");
            return serializer.Serialize(new {manifest=raw,signature});
        }

        async Task NativePublisher(Dictionary<string,string> data)
        {
            if(!data.TryGetValue("request",out var request)||request==null||!Regex.IsMatch(request,@"\A[a-f0-9]{32}\z")
                ||!data.TryGetValue("account",out var account)||account==null||account.Length>128
                ||!data.TryGetValue("action",out var action)||(action!="plan"&&action!="import"&&action!="prepare"&&action!="upload"&&action!="prepare-paid"&&action!="upload-paid"))return;
            Action<object> reply=value=>{
                if(!DesktopClosing&&view.CoreWebView2!=null&&SameOrigin(view.Source.AbsoluteUri)&&IsShellDocument(view.Source))
                    view.CoreWebView2.PostWebMessageAsJson(PublisherJson().Serialize(value));
            };
            if(publisherBusy){reply(new {kind="publisher-result",request,account,ok=false,error="Publisher amali faol."});return;}
            publisherBusy=true;
            try{
                await RequirePublisher(account);
                if(action=="upload"||action=="upload-paid"){
                    var clock=Stopwatch.StartNew();
                    var envelope=await UploadNativePackage(account,(done,total,phase)=>reply(new {kind="publisher-progress",request,account,done,total,phase,elapsedMs=Math.Max(1,clock.ElapsedMilliseconds)}),action=="upload-paid");
                    reply(new {kind="publisher-result",request,account,ok=true,cancelled=envelope==null,envelope});
                }else if(action=="prepare"||action=="prepare-paid"){
                    var prepared=await PrepareNativePackage(account,action=="prepare-paid");
                    reply(new {kind="publisher-result",request,account,ok=true,cancelled=!prepared,prepared});
                }else if(action=="plan"){
                    string kind=ChoosePublisherKind();
                    if(kind==null){reply(new {kind="publisher-result",request,account,ok=true,cancelled=true});return;}
                    string folder;
                    using(var picker=new FolderBrowserDialog{Description="Windows eksport papkasini tanlang",ShowNewFolderButton=false}){
                        if(picker.ShowDialog(this)!=DialogResult.OK){reply(new {kind="publisher-result",request,account,ok=true,cancelled=true});return;}
                        folder=picker.SelectedPath;
                    }
                    var bytes=await Task.Run(()=>PublisherExportBytes(folder));
                    await RequirePublisher(account);
                    var result=PublisherJson().DeserializeObject(Encoding.UTF8.GetString(await PrivateGet("/api/v1/owner/distribution-targets/plan",16384,PublisherJson().Serialize(new {bytes,kind}))));
                    await RequirePublisher(account);
                    reply(new {kind="publisher-result",request,account,ok=true,bytes,plan=result});
                }else{
                    string path;
                    using(var picker=new OpenFileDialog{Title="Imzolangan ochiq manifestni tanlang",Filter="SysOne manifest (envelope.json)|envelope.json|JSON (*.json)|*.json",CheckFileExists=true,Multiselect=false}){
                        if(picker.ShowDialog(this)!=DialogResult.OK){reply(new {kind="publisher-result",request,account,ok=true,cancelled=true});return;}
                        path=picker.FileName;
                    }
                    var envelope=await Task.Run(()=>ReadPublicPublisherEnvelope(path));
                    await RequirePublisher(account);
                    reply(new {kind="publisher-result",request,account,ok=true,envelope});
                }
            }catch(Exception ex){reply(new {kind="publisher-result",request,account,ok=false,error=ex is InvalidDataException||ex is InvalidOperationException?ex.Message:"Vakolat, fayl, imzo yoki server tekshiruvi bajarilmadi. Qisman relizlar qolgan bo‘lishi mumkin."});}
            finally{publisherBusy=false;}
        }
    }
}
