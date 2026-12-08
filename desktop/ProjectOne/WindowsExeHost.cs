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
        public bool Attached=>window!=IntPtr.Zero&&IsWindow(window)&&GetParent(window)==surface.Handle;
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
            while(DateTime.UtcNow<until){
                if(!Running)throw new InvalidOperationException("O‘yin oynasi ochilmasdan jarayon yakunlandi.");
                if(TryAttach()){
                    cpuSample=process.TotalProcessorTime;sampleTime=DateTime.UtcNow;return;
                }
                await Task.Delay(150);
            }
            throw new InvalidOperationException("O‘yin oynasi topilmadi. Windowed rejim va SysOne SDK mosligini tekshiring.");
        }
        // A game may recreate or restyle its main window during scene/settings
        // transitions. Only reattach a visible window belonging to our root PID.
        internal bool TryAttach()
        {
            if(!Running||closing||surface.IsDisposed)return false;
            if(Attached)return true;
            IntPtr candidate=IntPtr.Zero;
            EnumWindows((hwnd,param)=>{
                GetWindowThreadProcessId(hwnd,out uint id);
                if(id==(uint)process.Id&&IsWindowVisible(hwnd)&&GetWindow(hwnd,4)==IntPtr.Zero){candidate=hwnd;return false;}return true;
            },IntPtr.Zero);
            if(candidate==IntPtr.Zero)return false;
            GetWindowThreadProcessId(candidate,out uint owner);
            if(owner!=(uint)process.Id)return false;
            int style=GetWindowLong(candidate,-16);
            int target=(style&~unchecked((int)0x80cf0000))|0x40000000|0x10000000;
            SetWindowLong(candidate,-16,target);
            SetParent(candidate,surface.Handle);
            if(GetParent(candidate)!=surface.Handle||(GetWindowLong(candidate,-16)&0x40000000)==0)return false;
            window=candidate;ResizeWindow();return true;
        }
        void Resized(object sender,EventArgs e){ResizeWindow();}
        void ResizeWindow(){if(Attached)SetWindowPos(window,IntPtr.Zero,0,0,Math.Max(1,surface.ClientSize.Width),Math.Max(1,surface.ClientSize.Height),0x34);}
        public bool OverlayPressed(IntPtr launcher)
        {
            bool pressed=(GetAsyncKeyState((int)Keys.F8)&0x8000)!=0;
            bool trigger=pressed&&!keyDown&&GetForegroundWindow()==launcher;
            keyDown=pressed;return trigger;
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
