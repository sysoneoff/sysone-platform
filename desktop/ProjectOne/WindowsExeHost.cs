using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace SysOne.ProjectOne
{
    // Managed lifecycle and window hosting, not an OS security sandbox.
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
        [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent,EnumProc callback,IntPtr param);
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
        [DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
        [StructLayout(LayoutKind.Sequential)] struct Rect {public int Left,Top,Right,Bottom;}
        [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd,out Rect rect);
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd,uint cmd);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
        [DllImport("user32.dll",SetLastError=true)] static extern IntPtr SetParent(IntPtr child,IntPtr parent);
        [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr hwnd);
        [DllImport("user32.dll",EntryPoint="GetWindowLongW")] static extern int GetWindowLong(IntPtr hwnd,int index);
        [DllImport("user32.dll",EntryPoint="SetWindowLongW",SetLastError=true)] static extern int SetWindowLong(IntPtr hwnd,int index,int value);
        [DllImport("user32.dll",SetLastError=true)] static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int w,int h,uint flags);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd,uint msg,IntPtr w,IntPtr l);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern IntPtr SetFocus(IntPtr hwnd);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
        const uint KillOnJobClose=0x2000,CreateSuspended=4,UnicodeEnvironment=0x400;
        readonly Panel surface;
        IntPtr job,window;
        Process process;
        ProductSdk sdk;
        bool disposed,closing,keyDown;
        TimeSpan cpuSample;
        DateTime sampleTime;
        public bool Running=>!disposed&&process!=null&&!process.HasExited;
        const int WsChild=0x40000000,WsVisible=0x10000000;
        const uint GaParent=1;
        public bool Attached=>Running&&!surface.IsDisposed&&OwnWindow(window)&&GetAncestor(window,GaParent)==surface.Handle&&(GetWindowLong(window,-16)&(WsChild|WsVisible))==(WsChild|WsVisible);
        internal IntPtr AttachedWindow=>Attached?window:IntPtr.Zero;
        internal string AttachDiagnostic {get;private set;}="not-attempted";
        bool OwnWindow(IntPtr hwnd){
            if(hwnd==IntPtr.Zero||!IsWindow(hwnd)||process==null)return false;
            GetWindowThreadProcessId(hwnd,out uint owner);return owner==(uint)process.Id;
        }
        public string ExitCodeDiagnostic {
            get { try { return process!=null&&process.HasExited?process.ExitCode.ToString(System.Globalization.CultureInfo.InvariantCulture):"unknown"; } catch(InvalidOperationException){return "unknown";} }
        }
        public WindowsExeHost(Panel surface){this.surface=surface;surface.Resize+=Resized;}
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
        internal async Task Start(string exe,string product,string save,string version,string account,Func<string,long,Task<bool>> report=null,Func<SdkRequest,Task<SdkSaveTicket>> saveTicket=null,Func<Task<SdkGameIntegration>> gameIntegration=null)
        {
            if(disposed||process!=null)throw new InvalidOperationException("Runtime band.");
            exe=Path.GetFullPath(exe);Directory.CreateDirectory(save);
            job=CreateJobObject(IntPtr.Zero,null);
            if(job==IntPtr.Zero)throw LastError("Windows Job Object yaratilmadi.");
            var limits=new ExtendedLimits{Basic=new BasicLimits{LimitFlags=KillOnJobClose}};
            if(!SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(typeof(ExtendedLimits))))throw LastError("Jarayon nazorati sozlanmadi.");
            var si=new StartupInfo{cb=(uint)Marshal.SizeOf(typeof(StartupInfo))};
            sdk=new ProductSdk(product,version,account,save,()=>Running,report,saveTicket,gameIntegration);
            ProcessInfo pi=default(ProcessInfo);IntPtr env=EnvironmentBlock(product,save,sdk);
            try{
                if(!CreateProcess(exe,new StringBuilder("\""+exe+"\""),IntPtr.Zero,IntPtr.Zero,false,CreateSuspended|UnicodeEnvironment,env,Path.GetDirectoryName(exe),ref si,out pi))throw LastError("EXE ishga tushmadi.");
                if(!AssignProcessToJobObject(job,pi.process)){var error=LastError("Jarayonni boshqaruvga biriktirib bo‘lmadi.");TerminateProcess(pi.process,1);throw error;}
                process=Process.GetProcessById((int)pi.processId);
                if(ResumeThread(pi.thread)==uint.MaxValue)throw LastError("Jarayonni davom ettirib bo‘lmadi.");
            }finally{Marshal.FreeHGlobal(env);if(pi.thread!=IntPtr.Zero)CloseHandle(pi.thread);if(pi.process!=IntPtr.Zero)CloseHandle(pi.process);}
            var until=DateTime.UtcNow.AddSeconds(25);
            IntPtr observed=IntPtr.Zero;var observedSince=DateTime.UtcNow;
            while(DateTime.UtcNow<until){
                if(!Running)throw new InvalidOperationException("O‘yin oynasi ochilmasdan jarayon yakunlandi.");
                var candidate=FindCandidate();
                if(candidate!=observed){observed=candidate;observedSince=DateTime.UtcNow;}
                // Avoid immediately embedding a short-lived bootstrap/splash HWND.
                if(candidate!=IntPtr.Zero&&DateTime.UtcNow-observedSince>=TimeSpan.FromMilliseconds(750)&&TryAttach()){
                    cpuSample=process.TotalProcessorTime;sampleTime=DateTime.UtcNow;return;
                }
                await Task.Delay(150);
            }
            throw new InvalidOperationException("O‘yin oynasi topilmadi. Windowed rejim va SysOne SDK mosligini tekshiring.");
        }
        // GetParent may report an owner instead of the actual parent when
        // a native engine restyles a child into a popup. GA_PARENT is structural.
        bool Eligible(IntPtr hwnd){
            if(!OwnWindow(hwnd)||(GetWindowLong(hwnd,-16)&WsVisible)==0)return false;
            var parent=GetAncestor(hwnd,GaParent);
            if(parent==surface.Handle)return true;
            return (parent==IntPtr.Zero||parent==GetDesktopWindow())&&GetWindow(hwnd,4)==IntPtr.Zero;
        }
        IntPtr FindCandidate(){
            if(!Running||closing||surface.IsDisposed)return IntPtr.Zero;
            IntPtr candidate=IntPtr.Zero;long largest=-1;
            EnumProc inspect=(hwnd,param)=>{
                if(!Eligible(hwnd))return true;
                long area=0;if(GetClientRect(hwnd,out Rect rect))area=(long)Math.Max(0,rect.Right-rect.Left)*Math.Max(0,rect.Bottom-rect.Top);
                if(area>largest){largest=area;candidate=hwnd;}return true;
            };
            // EnumWindows alone excludes existing child HWNDs; recover those
            // too, but never adopt a foreign PID or arbitrary nested controls.
            if(window!=IntPtr.Zero)inspect(window,IntPtr.Zero);
            EnumChildWindows(surface.Handle,inspect,IntPtr.Zero);
            EnumWindows(inspect,IntPtr.Zero);
            return candidate;
        }
        internal bool TryAttach(){
            if(!Running||closing||surface.IsDisposed){AttachDiagnostic="inactive";return false;}
            if(Attached){AttachDiagnostic="attached";return true;}
            var candidate=FindCandidate();
            if(candidate==IntPtr.Zero){AttachDiagnostic="no-visible-root-window";return false;}
            if(!Eligible(candidate)){AttachDiagnostic="candidate-lost";return false;}
            GetWindowThreadProcessId(candidate,out uint owner);
            if(owner!=(uint)process.Id){AttachDiagnostic="foreign-pid";return false;}
            int style=GetWindowLong(candidate,-16);
            int target=(style&~unchecked((int)0x80cf0000))|WsChild|WsVisible;
            if(style!=target)SetWindowLong(candidate,-16,target);
            if((GetWindowLong(candidate,-16)&WsChild)==0){AttachDiagnostic="child-style-rejected";return false;}
            if(GetAncestor(candidate,GaParent)!=surface.Handle)SetParent(candidate,surface.Handle);
            if(GetAncestor(candidate,GaParent)!=surface.Handle){
                int error=Marshal.GetLastWin32Error();
                if(OwnWindow(candidate))SetWindowLong(candidate,-16,style);
                AttachDiagnostic="parent-rejected-"+error;return false;
            }
            if(!OwnWindow(candidate)||(GetWindowLong(candidate,-16)&(WsChild|WsVisible))!=(WsChild|WsVisible)){
                AttachDiagnostic="window-changed-during-attach";return false;
            }
            window=candidate;ResizeWindow();AttachDiagnostic="attached";return Attached;
        }
        void Resized(object sender,EventArgs e){ResizeWindow();}
        void ResizeWindow(){if(Attached)SetWindowPos(window,IntPtr.Zero,0,0,Math.Max(1,surface.ClientSize.Width),Math.Max(1,surface.ClientSize.Height),0x34);}
        bool RuntimeForeground(IntPtr launcher){
            var foreground=GetForegroundWindow();
            return foreground!=IntPtr.Zero&&(foreground==launcher||(Attached&&foreground==window));
        }
        public bool OverlayPressed(IntPtr launcher)
        {
            bool pressed=(GetAsyncKeyState((int)Keys.F8)&0x8000)!=0;
            bool trigger=pressed&&!keyDown&&RuntimeForeground(launcher);
            keyDown=pressed;return trigger;
        }
        internal void RestoreInputFocus(IntPtr launcher){
            // Best effort; do not bring an inactive launcher to the foreground,
            // or manipulate the game's input thread or window attachment.
            if(Attached&&RuntimeForeground(launcher))SetFocus(window);
        }
        public string Metrics()
        {
            if(!Running)return "Jarayon tugadi";
            process.Refresh();var now=DateTime.UtcNow;var cpu=process.TotalProcessorTime;
            double seconds=(now-sampleTime).TotalSeconds;
            double usage=seconds>0?Math.Max(0,Math.Min(100,(cpu-cpuSample).TotalSeconds/seconds/Math.Max(1,Environment.ProcessorCount)*100)):0;
            sampleTime=now;cpuSample=cpu;
            return "CPU "+usage.ToString("0.0")+"%  |  RAM "+(process.WorkingSet64/1048576L)+" MiB";
        }
        public async Task RequestClose()
        {
            if(closing||disposed)return;closing=true;
            if(Attached)PostMessage(window,0x0010,IntPtr.Zero,IntPtr.Zero);
            var until=DateTime.UtcNow.AddSeconds(4);
            while(Running&&DateTime.UtcNow<until)await Task.Delay(100);
        }
        public void Dispose()
        {
            if(disposed)return;disposed=true;surface.Resize-=Resized;
            sdk?.Dispose();sdk=null;
            if(job!=IntPtr.Zero){CloseHandle(job);job=IntPtr.Zero;}
            process?.Dispose();process=null;window=IntPtr.Zero;
        }
    }
}
