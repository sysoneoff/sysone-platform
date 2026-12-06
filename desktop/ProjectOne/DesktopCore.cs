using System;
using System.Drawing;
using System.IO;
using System.Security.Principal;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace SysOne.ProjectOne
{
    // One process per Windows user/session and application mode.
    internal sealed class InstanceGate : IDisposable
    {
        readonly Mutex mutex;
        internal readonly EventWaitHandle Activation;
        internal bool IsPrimary { get; private set; }
        internal InstanceGate(string[] args)
        {
            var mode=args.Length>0?args[0]:"";
            if(mode=="--local-staging"||(mode==""&&File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"staging.local"))))mode="local-staging";
            else if(mode=="--staging")mode="remote-staging";
            else if(mode=="--studio")mode="workshop";
            else if(mode=="--design-preview")mode="preview";
            else mode="online";
            string sid;
            using(var identity=WindowsIdentity.GetCurrent())sid=identity.User.Value;
            var name=@"Local\SysOne.ProjectOne."+sid+"."+mode;
            Activation=new EventWaitHandle(false,EventResetMode.AutoReset,name+".activate");
            mutex=new Mutex(false,name+".instance");
            try{IsPrimary=mutex.WaitOne(0);}catch(AbandonedMutexException){IsPrimary=true;}
            if(!IsPrimary)Activation.Set();
        }
        public void Dispose()
        {
            if(IsPrimary){mutex.ReleaseMutex();IsPrimary=false;}
            mutex.Dispose();Activation.Dispose();
        }
    }
    internal sealed partial class Launcher
    {
        readonly InstanceGate instanceGate;
        readonly System.Windows.Forms.Timer activationTimer=new System.Windows.Forms.Timer{Interval=250};
        NotifyIcon tray;
        ContextMenuStrip trayMenu;
        ToolStripMenuItem trayStatus;
        Panel recoveryPanel;
        Label recoveryText;
        Button recoveryRetry;
        bool desktopExiting,desktopReady,hiddenToTray,recovering;
        int rendererRetries;
        DateTime retryWindow;
        Icon trayIcon;
        bool DesktopClosing=>desktopExiting||IsDisposed||Disposing;

        void ConfigureDesktopCore()
        {
            activationTimer.Tick+=(_,e)=>{if(instanceGate.Activation.WaitOne(0))RestoreDesktop();};
            activationTimer.Start();
            // Staging and workshop remain separate; normal online mode has the tray.
            if(arguments.Length>0&&arguments[0]!="--online")return;
            if(arguments.Length==0&&File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"staging.local")))return;
            trayIcon=(Icon)Icon.Clone();
            trayMenu=new ContextMenuStrip();
            trayStatus=new ToolStripMenuItem("SysOne · tayyor"){Enabled=false};
            trayMenu.Items.Add(trayStatus);
            trayMenu.Items.Add(new ToolStripMenuItem("Launcherni ochish",null,(_,e)=>RestoreDesktop()));
            trayMenu.Items.Add(new ToolStripMenuItem("Fonda ishlatish",null,(_,e)=>HideDesktop()));
            trayMenu.Items.Add(new ToolStripSeparator());
            trayMenu.Items.Add(new ToolStripMenuItem("SysOne’dan chiqish",null,(_,e)=>Close()));
            tray=new NotifyIcon{Icon=trayIcon,Text="SysOne Project One",ContextMenuStrip=trayMenu,Visible=true};
            tray.DoubleClick+=(_,e)=>RestoreDesktop();
            trayMenu.Opening+=(_,e)=>trayStatus.Text=activeJob!=null?"Yuklama faol":productPanel!=null?"Mahsulot faol":"SysOne · tayyor";
            Resize+=(_,e)=>{if(WindowState==FormWindowState.Minimized&&tray!=null&&!DesktopClosing)HideDesktop();};
        }
        void HideDesktop()
        {
            if(tray==null||DesktopClosing)return;
            hiddenToTray=true;Hide();
        }
        void RestoreDesktop()
        {
            if(DesktopClosing)return;
            hiddenToTray=false;
            Show();WindowState=fullScreen?FormWindowState.Maximized:FormWindowState.Normal;
            Activate();BringToFront();
        }
        void NotifyDesktopDownload()
        {
            if(tray==null||!hiddenToTray||DesktopClosing)return;
            // No game name, account ID, file path, or credentials in OS notifications.
            tray.ShowBalloonTip(3000,"SysOne","Mahsulot o‘rnatildi.",ToolTipIcon.Info);
        }
        void RecordDesktopEvent(string eventName)
        {
            try{
                var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SysOne","ProjectOne","Diagnostics");
                Directory.CreateDirectory(folder);
                var file=Path.Combine(folder,"desktop.log");
                if(File.Exists(file)&&new FileInfo(file).Length>131072)File.Delete(file);
                File.AppendAllText(file,DateTime.UtcNow.ToString("o")+" "+eventName+Environment.NewLine);
            }catch(IOException){}catch(UnauthorizedAccessException){}
        }
        void ConfigureRendererRecovery(CoreWebView2 core)
        {
            desktopReady=true;
            core.ProcessFailed+=(_,e)=>{
                if(DesktopClosing)return;
                var kind=e.ProcessFailedKind;
                // Do not reload the whole shell for a crashed subframe, GPU or utility process.
                if(kind!=CoreWebView2ProcessFailedKind.RenderProcessExited&&kind!=CoreWebView2ProcessFailedKind.BrowserProcessExited&&kind!=CoreWebView2ProcessFailedKind.RenderProcessUnresponsive)return;
                RecordDesktopEvent("renderer-"+kind);
                if(recovering)return;
                recovering=true;
                try{StopQueue("paused");}catch(Exception){RecordDesktopEvent("queue-pause-failed");}
                if(productPanel!=null||runtimeLease!=null)try{CloseProduct();}catch(Exception){RecordDesktopEvent("runtime-close-failed");}
                if(DateTime.UtcNow-retryWindow>TimeSpan.FromMinutes(5)){retryWindow=DateTime.UtcNow;rendererRetries=0;}
                bool canReload=kind!=CoreWebView2ProcessFailedKind.BrowserProcessExited;
                ShowRecovery(canReload?"Interfeys javob bermadi. Qayta tiklash mumkin.":"WebView2 jarayoni yopildi. Launcherni qayta oching.",canReload);
                if(canReload&&kind==CoreWebView2ProcessFailedKind.RenderProcessExited&&rendererRetries<2){
                    rendererRetries++;
                    try{core.Reload();}catch(Exception){ShowRecovery("Avtomatik tiklash bajarilmadi.",true);}
                }
            };
        }
        void ShowRecovery(string message,bool canReload)
        {
            if(DesktopClosing)return;
            if(recoveryPanel==null){
                recoveryPanel=new Panel{Dock=DockStyle.Fill,BackColor=Color.FromArgb(15,15,18)};
                var layout=new FlowLayoutPanel{Dock=DockStyle.Fill,FlowDirection=FlowDirection.TopDown,WrapContents=false,Padding=new Padding(32)};
                layout.Controls.Add(new Label{Text="SYSONE · Recovery",ForeColor=Color.White,AutoSize=true,Font=new Font(Font.FontFamily,20,FontStyle.Bold)});
                recoveryText=new Label{ForeColor=Color.WhiteSmoke,AutoSize=true,MaximumSize=new Size(650,0)};
                recoveryRetry=new Button{Text="Interfeysni tiklash",AutoSize=true,Height=40};
                recoveryRetry.Click+=(_,e)=>{try{view.CoreWebView2.Reload();recoveryText.Text="Tiklanmoqda…";}catch(Exception){recoveryText.Text="Tiklanmadi. Launcherni qayta oching.";recoveryRetry.Enabled=false;}};
                var exit=new Button{Text="Launcherni yopish",AutoSize=true,Height=40};exit.Click+=(_,e)=>Close();
                layout.Controls.Add(recoveryText);layout.Controls.Add(recoveryRetry);layout.Controls.Add(exit);recoveryPanel.Controls.Add(layout);Controls.Add(recoveryPanel);
            }
            recoveryText.Text=message;recoveryRetry.Enabled=canReload;recoveryPanel.Visible=true;recoveryPanel.BringToFront();
        }
        void RendererNavigationFinished(bool success)
        {
            if(!recovering)return;
            // A successful navigation is not a proof of JS or API readiness.
            if(success){recovering=false;if(recoveryPanel!=null)recoveryPanel.Visible=false;RecordDesktopEvent("renderer-navigation-recovered");}
            else ShowRecovery("Interfeys tiklanmadi. Qayta urining yoki Launcherni yoping.",true);
        }
        void DisposeDesktopCore()
        {
            activationTimer.Stop();activationTimer.Dispose();
            if(tray!=null){tray.Visible=false;tray.Dispose();tray=null;}
            trayMenu?.Dispose();trayIcon?.Dispose();
        }
    }
}
