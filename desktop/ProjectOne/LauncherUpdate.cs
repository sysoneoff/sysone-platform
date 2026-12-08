using System;
using System.IO;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Security.Cryptography;
using System.Runtime.Serialization;
using System.Text.RegularExpressions;
using System.Diagnostics;
using System.Windows.Forms;
using System.Reflection;
namespace SysOne.ProjectOne
{
    [DataContract]
    internal sealed class LauncherRelease {
        [DataMember] public int schema;
        [DataMember] public string channel,version,repository,sha256;
        [DataMember] public long bytes,issued,expires;
    }
    internal sealed class VerifiedLauncherUpdate {
        internal LauncherRelease Release;
        internal string File;
        internal void StartInstaller(){
            if(Release.expires<=DateTimeOffset.UtcNow.ToUnixTimeSeconds())throw new InvalidDataException("Yangilanish muddati tugadi.");
            using(var stream=new FileStream(File,FileMode.Open,FileAccess.Read,FileShare.Read))
            using(var sha=SHA256.Create()){
                if(stream.Length!=Release.bytes||PackageFormat.Hex(sha.ComputeHash(stream))!=Release.sha256)throw new InvalidDataException("Installer o‘zgargan.");
                Process.Start(new ProcessStartInfo(File){UseShellExecute=true});
            }
        }
    }
    internal sealed partial class Launcher {
        const long UpdateMax=512L*1024*1024;
        bool updateBusy,startupUpdateScheduled;
        string offeredUpdate;
        async void ScheduleLauncherUpdate(){
            if(startupUpdateScheduled||!localDesktopShell)return;
            startupUpdateScheduled=true;
            await Task.Delay(20000);
            while(!DesktopClosing){await CheckLauncherUpdate(false);await Task.Delay(TimeSpan.FromMinutes(15));}
        }
        internal VerifiedLauncherUpdate PendingInstaller;
        static Version ReleaseVersion(string value){
            if(value==null||!Regex.IsMatch(value,@"\A(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\z"))throw new InvalidDataException("Versiya yaroqsiz.");
            return new Version(value);
        }
        static Version InstalledVersion(){
            var v=Assembly.GetExecutingAssembly().GetName().Version;
            return new Version(v.Major,v.Minor,v.Build);
        }
        static LauncherRelease VerifyUpdate(byte[] bytes,PublicKey key){
            var envelope=PackageFormat.Parse<Envelope>(bytes);
            if(envelope?.manifest==null||envelope.manifest.Length>8192||envelope.signature==null||envelope.signature.Length>2048)throw new InvalidDataException("Manifest yaroqsiz.");
            byte[] raw=Convert.FromBase64String(envelope.manifest);
            using(var rsa=RSA.Create()){
                rsa.ImportParameters(new RSAParameters{Modulus=Convert.FromBase64String(key.modulus),Exponent=Convert.FromBase64String(key.exponent)});
                if(rsa.KeySize<3072||!rsa.VerifyData(raw,Convert.FromBase64String(envelope.signature),HashAlgorithmName.SHA256,RSASignaturePadding.Pkcs1))throw new InvalidDataException("Yangilanish imzosi tasdiqlanmadi.");
            }
            var m=PackageFormat.Parse<LauncherRelease>(raw);long now=DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            if(m==null||m.schema!=1||m.channel!="stable"||m.repository==null||!Regex.IsMatch(m.repository,@"\A[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}\z")||m.repository.EndsWith(".")||m.bytes<1||m.bytes>UpdateMax||m.sha256==null||!Regex.IsMatch(m.sha256,@"\A[a-f0-9]{64}\z")||m.issued<1||m.issued>now+300||m.expires<=now||m.expires<=m.issued||m.expires-m.issued>30L*86400)throw new InvalidDataException("Yangilanish metadata yaroqsiz.");
            ReleaseVersion(m.version);return m;
        }
        static async Task<HttpResponseMessage> UpdateResponse(HttpClient client,Uri uri,bool asset,CancellationToken ct){
            for(int i=0;i<5;i++){
                if(uri.Scheme!="https"||!uri.IsDefaultPort||uri.UserInfo.Length!=0||(!asset?uri.Host!="sysone.top":!(uri.Host=="github.com"||uri.Host=="release-assets.githubusercontent.com"||uri.Host=="objects.githubusercontent.com"||uri.Host=="github-releases.githubusercontent.com")))throw new InvalidDataException("Yangilanish manzili yaroqsiz.");
                var r=await client.GetAsync(uri,HttpCompletionOption.ResponseHeadersRead,ct);
                if(asset&&(int)r.StatusCode>=300&&(int)r.StatusCode<400){var loc=r.Headers.Location;r.Dispose();if(loc==null)throw new InvalidDataException("Redirect yaroqsiz.");uri=new Uri(uri,loc);continue;}
                try{r.EnsureSuccessStatusCode();return r;}catch{r.Dispose();throw;}
            }
            throw new InvalidDataException("Redirect limiti.");
        }
        static async Task CopyUpdate(HttpResponseMessage response,Stream dest,long maximum,CancellationToken ct){
            if(response.Content.Headers.ContentLength>maximum)throw new InvalidDataException("Yuklama hajmi limitdan oshdi.");
            using(var input=await response.Content.ReadAsStreamAsync()){
                var buffer=new byte[65536];long total=0;int n;
                while((n=await input.ReadAsync(buffer,0,buffer.Length,ct))>0){total+=n;if(total>maximum)throw new InvalidDataException("Yuklama hajmi limitdan oshdi.");await dest.WriteAsync(buffer,0,n,ct);}
            }
        }
        async Task CheckLauncherUpdate(bool interactive){
            if(updateBusy||!localDesktopShell||start.GetLeftPart(UriPartial.Authority)!="https://sysone.top"||File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"staging.local")))return;
            if(DesktopClosing)return;
            var keyPath=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"update-key.json");
            if(!File.Exists(keyPath)){if(interactive)MessageBox.Show("Bu Launcher paketida relizning ishonchli ochiq kaliti yo‘q. Yangilanish o‘chirilgan.","SysOne");return;}
            updateBusy=true;string partial=null;RecordDesktopEvent("launcher-update-check");
            try{
                var key=PackageFormat.Parse<PublicKey>(File.ReadAllBytes(keyPath));
                using(var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false,UseDefaultCredentials=false}){Timeout=TimeSpan.FromSeconds(30)})
                {
                    LauncherRelease release;
                    using(var ct=new CancellationTokenSource(TimeSpan.FromSeconds(20)))
                    using(var r=await UpdateResponse(client,new Uri("https://sysone.top/project-one/updates/stable.json"),false,ct.Token))
                    using(var data=new MemoryStream()){await CopyUpdate(r,data,16384,ct.Token);release=VerifyUpdate(data.ToArray(),key);}
                    if(ReleaseVersion(release.version)<=InstalledVersion()){if(interactive&&!DesktopClosing)MessageBox.Show("Joriy versiya: "+InstalledVersion()+". Yangi versiya yo‘q.","SysOne");return;}
                    if(DesktopClosing)return;
                    if(!interactive){
                        if(offeredUpdate==release.version)return;
                        offeredUpdate=release.version;RecordDesktopEvent("launcher-update-available");
                        if(tray!=null&&hiddenToTray)tray.ShowBalloonTip(5000,"SysOne","Yangilanish mavjud. Trey menyusidan Update ni tanlang.",ToolTipIcon.Info);
                        try{view.CoreWebView2.PostWebMessageAsJson(new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new {kind="launcher-update-available",version=release.version}));}catch(InvalidOperationException){}
                        return;
                    }
                    if(productPanel!=null||queuePumping||activeJob!=null){MessageBox.Show("Avval faol mahsulot yoki yuklamani yakunlang.","SysOne");return;}
                    if(MessageBox.Show("SysOne "+release.version+" mavjud ("+(release.bytes/1048576.0).ToString("0.0")+" MB). Imzolangan installerni yuklaysizmi?","SysOne · Update",MessageBoxButtons.YesNo,MessageBoxIcon.Information)!=DialogResult.Yes)return;
                    var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SysOne","ProjectOne","Updates",Guid.NewGuid().ToString("N"));
                    Directory.CreateDirectory(folder);partial=Path.Combine(folder,"SysOneSetup.exe.part");var target=Path.Combine(folder,"SysOneSetup.exe");
                    if(new DriveInfo(Path.GetPathRoot(folder)).AvailableFreeSpace<release.bytes+64L*1024*1024)throw new IOException("Diskda joy yetarli emas.");
                    using(var ct=new CancellationTokenSource(TimeSpan.FromMinutes(15)))
                    using(var r=await UpdateResponse(client,new Uri("https://github.com/"+release.repository+"/releases/download/launcher-v"+release.version+"/SysOneSetup.exe"),true,ct.Token))
                    using(var output=new FileStream(partial,FileMode.CreateNew,FileAccess.Write,FileShare.None,65536,true)){await CopyUpdate(r,output,release.bytes,ct.Token);}
                    using(var input=System.IO.File.OpenRead(partial))
                    using(var sha=SHA256.Create()){if(input.Length!=release.bytes||PackageFormat.Hex(await Task.Run(()=>sha.ComputeHash(input)))!=release.sha256)throw new InvalidDataException("Installer SHA-256 mos emas.");}
                    if(DesktopClosing)return;
                    File.Move(partial,target);partial=null;RecordDesktopEvent("launcher-update-verified");
                    if(productPanel!=null||queuePumping||activeJob!=null){MessageBox.Show("Installer tekshirildi. Faol mahsulot yoki yuklama tugagach qayta tekshiring.","SysOne");return;}
                    PendingInstaller=new VerifiedLauncherUpdate{Release=release,File=target};Close();
                    if(!DesktopClosing)PendingInstaller=null;
                }
            }catch(Exception){if(interactive&&!DesktopClosing)MessageBox.Show("Yangilanish olinmadi yoki tasdiqlanmadi. Joriy Launcher o‘zgartirilmadi.","SysOne");RecordDesktopEvent("launcher-update-failed");}
            finally{if(partial!=null)try{File.Delete(partial);}catch{}updateBusy=false;}
        }
    }
}
