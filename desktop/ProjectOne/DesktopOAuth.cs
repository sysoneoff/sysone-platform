using System;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
namespace SysOne.ProjectOne
{
    internal sealed partial class Launcher
    {
        void OpenDesktopOAuth(string provider,string request)
        {
            if(!localDesktopShell||start.GetLeftPart(UriPartial.Authority)!="https://sysone.top"||!(provider=="google"||provider=="epic")||request==null||!Regex.IsMatch(request,@"\A[A-Za-z0-9_-]{32}\z"))return;
            bool ok=false;
            try{
                var url="https://sysone.top/api/auth/"+provider+"?desktop="+Uri.EscapeDataString(request);
                Process.Start(new ProcessStartInfo(url){UseShellExecute=true});
                ok=true;
            }catch(Exception){RecordDesktopEvent("desktop-auth-browser-failed");}
            try{view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new {kind="desktop-auth-browser",request,ok}));}catch(InvalidOperationException){}
        }
    }
}
