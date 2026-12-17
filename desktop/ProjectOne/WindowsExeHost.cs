using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;

namespace SysOne.ProjectOne
{
    // Managed standalone process lifecycle, not an OS security sandbox.
    internal sealed class WindowsExeHost : IDisposable
    {
        [StructLayout(LayoutKind.Sequential)]
        struct BasicLimits {
            public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize,MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass,SchedulingClass;
        }
        [StructLayout(LayoutKind.Sequential)]
        struct IoCounters {public ulong ReadOperationCount,WriteOperationCount,OtherOperationCount,ReadTransferCount,WriteTransferCount,OtherTransferCount;}
        [StructLayout(LayoutKind.Sequential)]
        struct ExtendedLimits {public BasicLimits Basic;public IoCounters Io;public UIntPtr ProcessMemoryLimit,JobMemoryLimit,PeakProcessMemoryUsed,PeakJobMemoryUsed;}
        [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
        struct StartupInfo {
            public uint cb;public IntPtr reserved,desktop,title;
            public uint x,y,xSize,ySize,xCountChars,yCountChars,fillAttribute,flags;
            public ushort showWindow,reserved2Size;public IntPtr reserved2,stdin,stdout,stderr;
        }
        [StructLayout(LayoutKind.Sequential)]
        struct ProcessInfo {public IntPtr process,thread;public uint processId,threadId;}
        delegate bool EnumProc(IntPtr hwnd,IntPtr parameter);
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr attrs,string name);
        [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job,int infoClass,ref ExtendedLimits info,uint length);
        [DllImport("kernel32.dll",SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
        [DllImport("kernel32.dll",SetLastError=true)] static extern bool TerminateProcess(IntPtr process,uint code);
        [DllImport("kernel32.dll",SetLastError=true)] static extern uint ResumeThread(IntPtr thread);
        [DllImport("kernel32.dll",SetLastError=true)] static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true,EntryPoint="CreateProcessW")]
        static extern bool CreateProcess(string app,StringBuilder command,IntPtr processAttrs,IntPtr threadAttrs,bool inherit,uint flags,IntPtr environment,string currentDirectory,ref StartupInfo startup,out ProcessInfo info);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback,IntPtr param);
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
        [DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
        [StructLayout(LayoutKind.Sequential)] struct Rect {public int Left,Top,Right,Bottom;}
        [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd,out Rect rect);
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd,int command);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
        [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd,StringBuilder text,int capacity);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd,uint cmd);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
        [DllImport("user32.dll",EntryPoint="GetWindowLongW")] static extern int GetWindowLong(IntPtr hwnd,int index);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd,uint msg,IntPtr w,IntPtr l);
        const uint KillOnJobClose=0x2000,CreateSuspended=4,UnicodeEnvironment=0x400;
        IntPtr job;
        Process process;
        ProductSdk sdk;
        CooperativeSession session;
        bool disposed,closing;
        volatile bool sdkReady;
        readonly string sessionId=Guid.NewGuid().ToString("N");
        DateTime launchedAt;
        TimeSpan cpuSample;
        DateTime sampleTime;
        public bool Running=>!disposed&&process!=null&&!process.HasExited;
        const int WsChild=0x40000000;
        const uint GaParent=1;
        internal IntPtr GameWindow=>FindGameWindow();
        internal IReadOnlyList<(IntPtr Handle, string Title)> ProductWindows()
        {
            var windows = new List<(IntPtr, string)>();
            if (!Running) return windows;
            EnumWindows((hwnd, _) =>
            {
                if (!Eligible(hwnd)) return true;
                var title = new StringBuilder(161);
                GetWindowText(hwnd, title, title.Capacity);
                windows.Add((hwnd, title.ToString()));
                return windows.Count < 16;
            }, IntPtr.Zero);
            return windows;
        }

        internal bool CanCaptureWindow(IntPtr window) =>
            Running && !closing && Eligible(window) && !IsIconic(window);

        internal bool RestoreProductWindow(IntPtr window)
        {
            if (!Running || !Eligible(window)) return false;
            if (IsIconic(window)) ShowWindowAsync(window, 9); // SW_RESTORE
            return Running && Eligible(window) && SetForegroundWindow(window);
        }
        bool OwnWindow(IntPtr hwnd){
            if(hwnd==IntPtr.Zero||!IsWindow(hwnd)||process==null)return false;
            GetWindowThreadProcessId(hwnd,out uint owner);return owner==(uint)process.Id;
        }
        public string ExitCodeDiagnostic {
            get { try { return process!=null&&process.HasExited?process.ExitCode.ToString(System.Globalization.CultureInfo.InvariantCulture):"unknown"; } catch(InvalidOperationException){return "unknown";} catch(Win32Exception){return "unknown";} }
        }
        static Exception LastError(string message)=>new Win32Exception(Marshal.GetLastWin32Error(),message);
        static IntPtr EnvironmentBlock(string product,string save,ProductSdk sdk)
        {
            var env=new SortedDictionary<string,string>(StringComparer.OrdinalIgnoreCase);
            foreach(var name in new[]{"SystemRoot","WINDIR","SystemDrive","ProgramFiles","ProgramFiles(x86)","CommonProgramFiles","USERPROFILE","APPDATA","LOCALAPPDATA","TEMP","TMP","COMSPEC","OS","PROCESSOR_ARCHITECTURE","NUMBER_OF_PROCESSORS","HOMEDRIVE","HOMEPATH","USERNAME"})
            {var value=Environment.GetEnvironmentVariable(name);if(!string.IsNullOrEmpty(value))env[name]=value;}
            var system=Environment.GetFolderPath(Environment.SpecialFolder.System);
            env["PATH"]=system+";"+Environment.GetFolderPath(Environment.SpecialFolder.Windows);
            env["SYSONE_RUNTIME"]="windows.exe/1";env["SYSONE_PRODUCT"]=product;env["SYSONE_SAVE_DIR"]=save;
            env["SYSONE_SDK_VERSION"]="1";env["SYSONE_SDK_PORT"]=sdk.Port.ToString(System.Globalization.CultureInfo.InvariantCulture);env["SYSONE_SDK_NONCE"]=sdk.Nonce;
            var block=new StringBuilder();foreach(var pair in env)block.Append(pair.Key).Append('=').Append(pair.Value).Append('\0');block.Append('\0');
            return Marshal.StringToHGlobalUni(block.ToString());
        }
        internal async Task Start(string exe,string product,string save,string version,string account,Func<string,long,Task<bool>> report=null,Func<SdkRequest,Task<SdkSaveTicket>> saveTicket=null,Func<Task<SdkGameIntegration>> gameIntegration=null,System.Threading.CancellationToken cancellation=default(System.Threading.CancellationToken),bool cooperative=false,string resumeSlot=null,Func<SdkRequest,bool> capture=null)
        {
            if(disposed||process!=null)throw new InvalidOperationException("Runtime band.");
            cancellation.ThrowIfCancellationRequested();
            exe=Path.GetFullPath(exe);Directory.CreateDirectory(save);
            job=CreateJobObject(IntPtr.Zero,null);
            if(job==IntPtr.Zero)throw LastError("Windows Job Object yaratilmadi.");
            var limits=new ExtendedLimits{Basic=new BasicLimits{LimitFlags=KillOnJobClose}};
            if(!SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(typeof(ExtendedLimits))))throw LastError("Jarayon nazorati sozlanmadi.");
            var si=new StartupInfo{cb=(uint)Marshal.SizeOf(typeof(StartupInfo))};
            sdkReady=false;
            session=cooperative?new CooperativeSession(resumeSlot):null;
            sdk=new ProductSdk(product,version,account,save,()=>Running,report,saveTicket,gameIntegration,()=>sdkReady=true,session,sessionId,capture);
            ProcessInfo pi=default(ProcessInfo);IntPtr env=EnvironmentBlock(product,save,sdk);
            try{
                if(!CreateProcess(exe,new StringBuilder("\""+exe+"\""),IntPtr.Zero,IntPtr.Zero,false,CreateSuspended|UnicodeEnvironment,env,Path.GetDirectoryName(exe),ref si,out pi))throw LastError("EXE ishga tushmadi.");
                if(!AssignProcessToJobObject(job,pi.process)){var error=LastError("Jarayonni boshqaruvga biriktirib bo‘lmadi.");TerminateProcess(pi.process,1);throw error;}
                process=Process.GetProcessById((int)pi.processId);
                // Retain the process handle until disposal so
                // cooperative exit can verify its actual exit code.
                if(process.Handle==IntPtr.Zero)
                    throw new InvalidOperationException("Process handle unavailable.");

                if(ResumeThread(pi.thread)==uint.MaxValue)throw LastError("Jarayonni davom ettirib bo‘lmadi.");
                launchedAt=DateTime.UtcNow;
            }finally{Marshal.FreeHGlobal(env);if(pi.thread!=IntPtr.Zero)CloseHandle(pi.thread);if(pi.process!=IntPtr.Zero)CloseHandle(pi.process);}
            var startup=Stopwatch.StartNew();
            while(startup.ElapsedMilliseconds<25000){
                cancellation.ThrowIfCancellationRequested();
                if(!Running)throw new InvalidOperationException("O‘yin oynasi ochilmasdan jarayon yakunlandi.");
                if(resumeSlot!=null ? sdkReady&&session.Restored : sdkReady||FindGameWindow()!=IntPtr.Zero){
                    cpuSample=process.TotalProcessorTime;sampleTime=DateTime.UtcNow;return;
                }
                await Task.Delay(150,cancellation);
            }
            throw new InvalidOperationException("Mahsulot oynasi yoki SDK tayyorlik signali topilmadi. EXE va Runtime mosligini tekshiring.");
        }
        internal bool CanSaveAndExit => Running && !closing && session?.CanSave == true;
        internal string CheckpointStatus => !Running ? "Product exited" : closing ? "Product closing" :
            session?.SaveStatus ?? "Cooperative checkpoints unavailable";
        internal async Task<string> SaveAndExit(System.Threading.CancellationToken token)
        {
            if (!CanSaveAndExit || !session.BeginSave()) return null;
            var timer = Stopwatch.StartNew();
            bool clean = false;
            string slot;
            try
            {
                while (Running && timer.ElapsedMilliseconds < 15000) await Task.Delay(100, token);
                clean = !disposed && ExitCodeDiagnostic == "0";
            }
            finally { slot = session.FinishSave(clean); }
            return slot;
        }
        bool Eligible(IntPtr hwnd){
            if(!OwnWindow(hwnd)||!IsWindowVisible(hwnd)||(GetWindowLong(hwnd,-16)&WsChild)!=0)return false;
            var parent=GetAncestor(hwnd,GaParent);
            return (parent==IntPtr.Zero||parent==GetDesktopWindow())&&GetWindow(hwnd,4)==IntPtr.Zero;
        }
        IntPtr FindGameWindow(){
            if(!Running)return IntPtr.Zero;
            IntPtr candidate=IntPtr.Zero;long largest=-1;
            EnumProc inspect=(hwnd,param)=>{
                if(!Eligible(hwnd))return true;
                long area=0;if(GetClientRect(hwnd,out Rect rect))area=(long)Math.Max(0,rect.Right-rect.Left)*Math.Max(0,rect.Bottom-rect.Top);
                if(area>largest){largest=area;candidate=hwnd;}return true;
            };
            EnumWindows(inspect,IntPtr.Zero);
            return candidate;
        }
        public string Metrics()
        {
            if(!Running)return "Jarayon tugadi";
            process.Refresh();var now=DateTime.UtcNow;var cpu=process.TotalProcessorTime;
            double seconds=(now-sampleTime).TotalSeconds;
            double usage=seconds>0?Math.Max(0,Math.Min(100,(cpu-cpuSample).TotalSeconds/seconds/Math.Max(1,Environment.ProcessorCount)*100)):0;
            sampleTime=now;cpuSample=cpu;
            var elapsed=now-launchedAt;
            return "Session "+sessionId.Substring(0,8)+"  |  "+elapsed.ToString(@"hh\:mm\:ss")+"  |  CPU "+usage.ToString("0.0")+"%  |  RAM "+(process.WorkingSet64/1048576L)+" MiB";
        }
        public async Task<bool> RequestClose()
        {
            if(disposed)return true;
            if(closing)return !Running;
            closing=true;
            try{
                var current=FindGameWindow();if(Eligible(current))PostMessage(current,0x0010,IntPtr.Zero,IntPtr.Zero);
                var until=DateTime.UtcNow.AddSeconds(4);
                while(Running&&DateTime.UtcNow<until)await Task.Delay(100);
                return !Running;
            }finally{closing=false;}
        }
        public void Dispose()
        {
            if(disposed)return;disposed=true;
            sdk?.Dispose();sdk=null;
            if(job!=IntPtr.Zero){CloseHandle(job);job=IntPtr.Zero;}
            process?.Dispose();process=null;
        }
    }
}
