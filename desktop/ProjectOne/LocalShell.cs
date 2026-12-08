using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
namespace SysOne.ProjectOne
{
    internal sealed partial class Launcher
    {
        bool localDesktopShell;
        const string ShellPath="/project-one/platform/";
        static readonly Dictionary<string,string> ShellMime=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase){
            {".html","text/html; charset=utf-8"},{".mjs","text/javascript; charset=utf-8"},{".js","text/javascript; charset=utf-8"},
            {".css","text/css; charset=utf-8"},{".svg","image/svg+xml"},{".png","image/png"},{".jpg","image/jpeg"},{".jpeg","image/jpeg"},
            {".webp","image/webp"},{".gif","image/gif"},{".ico","image/x-icon"},{".ogg","audio/ogg"},{".wav","audio/wav"},{".mp3","audio/mpeg"},
            {".woff","font/woff"},{".woff2","font/woff2"},{".mp4","video/mp4"},{".webm","video/webm"}
        };
        static bool IsShellDocument(Uri uri)=>uri.AbsolutePath==ShellPath||uri.AbsolutePath==ShellPath+"index.html";
        static string LocalShellFile(string root,Uri uri)
        {
            string path=uri.AbsolutePath;
            if(path==ShellPath)path+="index.html";
            if(!(path.StartsWith(ShellPath,StringComparison.Ordinal)||path.StartsWith("/project-one/assets/",StringComparison.Ordinal)||path=="/project-one/icons.mjs"||path=="/project-one/model.mjs"))return null;
            string relative=Uri.UnescapeDataString(path.Substring("/project-one/".Length));
            foreach(var part in relative.Split('/'))
                if(string.IsNullOrEmpty(part)||part=="."||part==".."||part.Contains(":")||part.Contains("\\")||part.Contains("%")||part.IndexOfAny(Path.GetInvalidFileNameChars())>=0)return null;
            string file=Path.GetFullPath(Path.Combine(root,relative.Replace('/',Path.DirectorySeparatorChar)));
            if(!file.StartsWith(root+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||!ShellMime.ContainsKey(Path.GetExtension(file)))return null;
            if(Path.GetExtension(file).Equals(".html",StringComparison.OrdinalIgnoreCase)&&!IsShellDocument(uri))return null;
            return file;
        }
        async Task ConfigureLocalShell(CoreWebView2 core,CoreWebView2Environment env)
        {
            var root=Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"public","project-one"));
            if(!File.Exists(Path.Combine(root,"platform","index.html"))||!File.Exists(Path.Combine(root,"platform","app.mjs")))throw new FileNotFoundException("Mahalliy Launcher fayllari topilmadi. Installerni qayta o‘rnating.");
            localDesktopShell=true;
            await core.AddScriptToExecuteOnDocumentCreatedAsync(
                "if(window===window.top&&location.pathname.startsWith('/project-one/platform/')){"+
                "Object.defineProperty(window,'__SYSONE_DESKTOP_LOCAL__',{value:true,writable:false,configurable:false});"+
                "const install=()=>{const style=document.createElement('style');"+
                "style.textContent='html,body{user-select:none;-webkit-user-select:none} input,textarea,[contenteditable]:not([contenteditable=false]),[contenteditable]:not([contenteditable=false]) *{user-select:text;-webkit-user-select:text}';"+
                "document.head.appendChild(style);};"+
                "if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();"+
                "}");
            string origin=start.GetLeftPart(UriPartial.Authority);
            foreach(string pattern in new[]{ShellPath+"*","/project-one/assets/*","/project-one/icons.mjs*","/project-one/model.mjs*"})
                core.AddWebResourceRequestedFilter(origin+pattern,CoreWebView2WebResourceContext.All);
            core.WebResourceRequested+=(_,e)=>{
                if(!SameOrigin(e.Request.Uri))return;
                try{
                    string file=LocalShellFile(root,new Uri(e.Request.Uri));
                    if(e.Request.Method!="GET"||file==null||!File.Exists(file)){
                        e.Response=env.CreateWebResourceResponse(null,404,"Not Found","Content-Type: text/plain\r\nCache-Control: no-store");return;
                    }
                    var stream=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.Read);
                    e.Response=env.CreateWebResourceResponse(stream,200,"OK","Content-Type: "+ShellMime[Path.GetExtension(file)]+"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
                }catch(Exception){e.Response=env.CreateWebResourceResponse(null,503,"Unavailable","Cache-Control: no-store");}
            };
        }
    }
}
