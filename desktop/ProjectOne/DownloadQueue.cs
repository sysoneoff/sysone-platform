using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace SysOne.ProjectOne
{
    internal sealed class DownloadJob
    {
        public string product { get; set; }
        public string state { get; set; }
        public string phase { get; set; }
        public string version { get; set; }
        public string error { get; set; }
        public long done { get; set; }
        public long total { get; set; }
        public long speed { get; set; }
        public long reused { get; set; }
        public bool deltaPlanned { get; set; }
        public string updated { get; set; }
        public string notBefore { get; set; }
        internal long NetworkBytes;
        internal long SampleBytes;
        internal DateTime SampleTime;
        internal string StopState;
    }

    internal sealed partial class Launcher
    {
        readonly JavaScriptSerializer queueJson = new JavaScriptSerializer();
        readonly SemaphoreSlim queueCommands = new SemaphoreSlim(1,1);
        readonly System.Windows.Forms.Timer queueTimer = new System.Windows.Forms.Timer { Interval=1000 };
        List<DownloadJob> jobs = new List<DownloadJob>();
        string queueAccount;
        DownloadJob activeJob;
        CancellationTokenSource queueCancel;
        bool queuePumping;
        bool closingQueue;
        bool accountChecking;
        DateTime nextAccountCheck;

        async Task<string> QueueAccount()
        {
            if(isLocalBundle || (start.IsLoopback&&!privateStaging))throw new InvalidOperationException("Onlayn Launcher kerak.");
            var me=queueJson.DeserializeObject(Encoding.UTF8.GetString(await PrivateGet("/api/v1/me",32768))) as Dictionary<string,object>;
            object profile;
            if(me!=null&&me.TryGetValue("profile",out profile)&&profile is Dictionary<string,object> person&&person.TryGetValue("id",out var id)&&id is string account&&!string.IsNullOrWhiteSpace(account))return account;
            throw new InvalidOperationException("Avval hisobga kiring.");
        }
        string QueueFile()=>Path.Combine(DataFolder(queueAccount),"downloads.json");
        void SaveQueue()
        {
            if(queueAccount!=null)WriteAtomic(QueueFile(),queueJson.Serialize(jobs));
        }
        void LoadQueue(string account)
        {
            if(account==queueAccount)return;
            if(queuePumping)throw new InvalidOperationException("Oldingi hisob yuklamasi to‘xtatilmoqda.");
            var restored=new List<DownloadJob>();
            var file=Path.Combine(DataFolder(account),"downloads.json");
            if(File.Exists(file)){
                if(new FileInfo(file).Length>262144)throw new InvalidDataException("Yuklama tarixi hajmi noto‘g‘ri.");
                restored=(queueJson.Deserialize<List<DownloadJob>>(File.ReadAllText(file))??new List<DownloadJob>())
                    .Where(j=>j!=null&&PackageFormat.Id(j.product)&&new[]{"queued","running","paused","completed","failed","cancelled","scheduled"}.Contains(j.state)).GroupBy(j=>j.product).Select(g=>g.First()).Take(100).ToList();
                foreach(var j in restored){if(j.state=="running"||j.state=="queued")j.state="paused";j.speed=0;}
            }
            jobs=restored;queueAccount=account;
        }
        bool QueueSurface()=>!closingQueue&&!IsDisposed&&view.Source!=null&&SameOrigin(view.Source.AbsoluteUri)&&view.Source.AbsolutePath.StartsWith("/project-one/platform/",StringComparison.Ordinal);
        void QueueMessage(object message)
        {
            try{if(!recovering&&QueueSurface()&&view.CoreWebView2!=null)view.CoreWebView2.PostWebMessageAsJson(queueJson.Serialize(message));}catch(InvalidOperationException){}catch(System.Runtime.InteropServices.COMException){}
        }
        void PublishQueue()
        {
            string root=null;long free=0,total=0;
            try{if(queueAccount!=null){root=InstallRoot(DataFolder(queueAccount));var drive=new DriveInfo(Path.GetPathRoot(root));free=drive.AvailableFreeSpace;total=drive.TotalSize;}}catch(IOException){}catch(UnauthorizedAccessException){}
            QueueMessage(new {kind="download-snapshot",account=queueAccount,items=jobs,root,free,total});
        }
        void StopQueue(string state)
        {
            foreach(var job in jobs.Where(j=>j.state=="queued")){job.state="paused";job.speed=0;}
            if(activeJob!=null){activeJob.StopState=state;queueCancel?.Cancel();}
            SaveQueue();PublishQueue();
        }
        async void QueueTick(object sender,EventArgs args)
        {
            if(activeJob==null||closingQueue)return;
            var now=DateTime.UtcNow;var count=Interlocked.Read(ref activeJob.NetworkBytes);
            var seconds=(now-activeJob.SampleTime).TotalSeconds;
            if(seconds>=0.5){activeJob.speed=(long)Math.Max(0,(count-activeJob.SampleBytes)/seconds);activeJob.SampleBytes=count;activeJob.SampleTime=now;}
            PublishQueue();
            if(!accountChecking&&now>=nextAccountCheck){
                accountChecking=true;nextAccountCheck=now.AddSeconds(15);
                var checkedAccount=queueAccount;
                try{var current=await QueueAccount();if(queueAccount==checkedAccount&&activeJob!=null&&current!=checkedAccount)StopQueue("paused");}
                catch{if(queueAccount==checkedAccount&&activeJob!=null)StopQueue("paused");}
                finally{accountChecking=false;}
            }
        }
        void QueueClosing()
        {
            closingQueue=true;queueTimer.Stop();
            try{StopQueue("paused");}catch(IOException){}catch(UnauthorizedAccessException){}
        }
        async Task QueueCommand(string action,string id)
        {
            await queueCommands.WaitAsync();
            try{
                var account=await QueueAccount();
                if(queuePumping&&account!=queueAccount){StopQueue("paused");throw new InvalidOperationException("Hisob o‘zgardi. Qayta urinib ko‘ring.");}
                LoadQueue(account);
                if(action=="snapshot"){PublishQueue();return;}
                if(action=="clear"){jobs.RemoveAll(j=>j.state=="completed"||j.state=="cancelled");}
                else if(action=="pause-all"){StopQueue("paused");return;}
                else{
                    if(!PackageFormat.Id(id))throw new InvalidDataException("Mahsulot ID yaroqsiz.");
                    var job=jobs.FirstOrDefault(j=>j.product==id);
                    if(action=="enqueue"||action=="resume"){
                        if(job!=null&&(job==activeJob||job.state=="queued")){PublishQueue();return;}
                        if(productPanel!=null)throw new InvalidOperationException("Avval faol mahsulotni yoping.");
                        if(productBusy&&!queuePumping)throw new InvalidOperationException("Boshqa amal davom etmoqda.");
                        if(job==null){if(action=="resume")throw new InvalidOperationException("Yuklama topilmadi.");if(jobs.Count>=100)throw new InvalidOperationException("Tarix to‘lgan. Yakunlangan yozuvlarni tozalang.");job=new DownloadJob{product=id};jobs.Add(job);}
                        job.state="queued";job.phase="waiting";job.error=null;job.speed=0;job.updated=DateTime.UtcNow.ToString("o");job.notBefore=null;jobs.Remove(job);jobs.Add(job);
                    }else if(action=="pause"||action=="cancel"){
                        if(job==null)throw new InvalidOperationException("Yuklama topilmadi.");
                        var target=action=="pause"?"paused":"cancelled";
                        if(job==activeJob){job.StopState=target;queueCancel?.Cancel();}
                        else if(job.state=="queued"||job.state=="paused"||job.state=="failed"||job.state=="scheduled"){job.state=target;job.speed=0;job.updated=DateTime.UtcNow.ToString("o");job.notBefore=null;}
                    }else if(action=="prioritize"){
                        if(job==null||job.state!="queued")throw new InvalidOperationException("Faqat navbatdagi mahsulotni oldinga surish mumkin.");
                        jobs.Remove(job);jobs.Insert(0,job);
                    }else throw new InvalidDataException("Yuklama amali yaroqsiz.");
                }
                SaveQueue();PublishQueue();
                if(!queuePumping&&jobs.Any(j=>j.state=="queued"))PumpQueue();
            }finally{queueCommands.Release();}
        }
        async void PumpQueue()
        {
            if(queuePumping||closingQueue)return;
            queuePumping=true;
            try{
                while(!closingQueue){
                    var job=jobs.FirstOrDefault(j=>j.state=="queued");if(job==null)break;
                    if(productBusy||productPanel!=null){StopQueue("paused");break;}
                    try{if(await QueueAccount()!=queueAccount){StopQueue("paused");break;}}
                    catch{StopQueue("paused");break;}
                    if(job.state!="queued")continue;
                    RecordDesktopEvent("download-start");
                    activeJob=job;queueCancel=new CancellationTokenSource();
                    job.state="running";job.phase="authorize";job.error=null;job.done=0;job.total=0;job.speed=0;job.reused=0;job.deltaPlanned=false;job.StopState=null;
                    job.NetworkBytes=job.SampleBytes=0;job.SampleTime=DateTime.UtcNow;nextAccountCheck=DateTime.UtcNow.AddSeconds(15);
                    try{
                        SaveQueue();PublishQueue();queueTimer.Start();
                        await ProductAction("install",job.product,job,queueCancel.Token,queueAccount);
                        job.state="completed";job.phase="complete";job.done=job.total;
                    }catch(OperationCanceledException){job.state=job.StopState??"paused";job.phase="stopped";}
                    catch(Exception error){job.state=queueCancel.IsCancellationRequested?(job.StopState??"paused"):"failed";job.error=job.state=="failed"?error.Message:null;}
                    finally{
                        RecordDesktopEvent("download-"+job.state);
                        queueTimer.Stop();job.speed=0;job.updated=DateTime.UtcNow.ToString("o");
                        queueCancel.Dispose();queueCancel=null;activeJob=null;SaveQueue();PublishQueue();
                        if(job.state=="completed"){QueueMessage(new {kind="download-finished",account=queueAccount,product=job.product});NotifyDesktopDownload();}
                    }
                }
            }catch(Exception error){QueueMessage(new {kind="download-error",error=error.Message});}
            finally{queuePumping=false;}
        }
    }
}
