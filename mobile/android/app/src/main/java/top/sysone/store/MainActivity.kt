package top.sysone.store

import android.app.Activity
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.Base64
import android.view.ViewGroup
import android.widget.*
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.math.BigInteger
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.Signature
import java.security.spec.RSAPublicKeySpec
import java.util.UUID
import java.util.concurrent.Executors

private const val ORIGIN="https://sysone.top"
private fun digest(bytes:ByteArray)=MessageDigest.getInstance("SHA-256").digest(bytes)
private fun hex(bytes:ByteArray)=bytes.joinToString("") { "%02x".format(it.toInt() and 255) }
private fun un64(s:String)=Base64.decode(s,Base64.DEFAULT)
private fun obj(vararg args:Pair<String,Any>):JSONObject=JSONObject().apply { args.forEach { put(it.first,it.second) } }
private class ApiError(val status:Int):Exception("API $status")
private object Api {
    private var cookie:String?=null
    fun clear(){cookie=null}
    fun call(path:String,body:JSONObject?=null):JSONObject {
        require(path.matches(Regex("[A-Za-z0-9/_?=&.-]+")))
        val c=URL("$ORIGIN/api/v1/$path").openConnection() as HttpsURLConnection
        c.instanceFollowRedirects=false;c.connectTimeout=15000;c.readTimeout=20000
        c.setRequestProperty("Accept","application/json")
        cookie?.let { c.setRequestProperty("Cookie",it) }
        try {
            if(body!=null){
                c.requestMethod="POST";c.doOutput=true;c.setRequestProperty("Origin",ORIGIN)
                c.setRequestProperty("Content-Type","application/json")
                c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            val status=c.responseCode
            if(status !in 200..299)throw ApiError(status)
            val cookies=c.headerFields.entries.filter { it.key?.equals("Set-Cookie",true)==true }.flatMap { it.value }
            for(line in cookies){val v=line.substringBefore(';');if(v.matches(Regex("sysone_session=[A-Za-z0-9_-]{20,200}")))cookie=v}
            val out=java.io.ByteArrayOutputStream()
            c.inputStream.use { i->val b=ByteArray(8192);while(true){val n=i.read(b);if(n<0)break;require(out.size()+n<=2*1024*1024);out.write(b,0,n)} }
            return JSONObject(out.toString("UTF-8"))
        } finally { c.disconnect() }
    }
}
private data class Apk(val product:String,val pkg:String,val code:Long,val version:String,val min:Int,val size:Long,val hash:String,val cert:String,val url:String)
private fun verifyEnvelope(envelope:JSONObject,pin:JSONObject,product:String,code:Long):Apk {
    require(envelope.keys().asSequence().toSet()==setOf("manifest","signature"))
    val manifest=envelope.getString("manifest");val signature=envelope.getString("signature")
    require(manifest.length<=8192&&signature.length<=2048)
    val bytes=un64(manifest)
    val pub=KeyFactory.getInstance("RSA").generatePublic(RSAPublicKeySpec(BigInteger(1,un64(pin.getString("modulus"))),BigInteger(1,un64(pin.getString("exponent")))))
    require((pub as java.security.interfaces.RSAPublicKey).modulus.bitLength()>=2048)
    require(Signature.getInstance("SHA256withRSA").run { initVerify(pub);update(bytes);verify(un64(signature)) })
    val m=JSONObject(String(bytes,Charsets.UTF_8))
    require(m.keys().asSequence().toSet()==setOf("schema","runtime","product","packageName","versionCode","versionName","minSdk","bytes","sha256","certificateSha256","repository","tag","asset"))
    require(m.getInt("schema")==1&&m.getString("runtime")=="android.apk/1"&&m.getString("product")==product&&m.getLong("versionCode")==code)
    val repo=m.getString("repository");val tag=m.getString("tag");val asset=m.getString("asset")
    val safe=Regex("[A-Za-z0-9][A-Za-z0-9_.-]{0,95}")
    require(repo.matches(Regex("[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}"))&&!repo.endsWith("."))
    require(tag.matches(safe)&&!tag.endsWith(".")&&asset.matches(safe)&&asset.endsWith(".apk"))
    val apk=Apk(product,m.getString("packageName"),code,m.getString("versionName"),m.getInt("minSdk"),m.getLong("bytes"),m.getString("sha256"),m.getString("certificateSha256"),"https://github.com/$repo/releases/download/$tag/$asset")
    require(apk.pkg.matches(Regex("[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+"))&&apk.code in 1L..2100000000L&&apk.min in 28..Build.VERSION.SDK_INT&&apk.size in 1L..1073741824L&&apk.hash.matches(Regex("[a-f0-9]{64}"))&&apk.cert.matches(Regex("[a-f0-9]{64}")))
    return apk
}
private class Paused:Exception()
private fun download(apk:Apk,file:File,paused:()->Boolean,progress:(Long)->Unit){
    if(file.exists()&&file.length()>apk.size)file.delete()
    fun checkPause(){if(paused()||Thread.currentThread().isInterrupted)throw Paused()}
    fun hashPrefix(sha:MessageDigest){if(file.exists())file.inputStream().use{input->
        val b=ByteArray(65536);while(true){checkPause();val n=input.read(b);if(n<0)break;sha.update(b,0,n)}
    }}
    if(file.exists()&&file.length()==apk.size){
        val sha=MessageDigest.getInstance("SHA-256");hashPrefix(sha)
        if(hex(sha.digest())==apk.hash){progress(apk.size);return}
        file.delete()
    }
    var url=URL(apk.url)
    repeat(6){
        checkPause()
        require(url.protocol=="https"&&url.userInfo==null&&(url.port==-1||url.port==443)&&url.host in setOf("github.com","release-assets.githubusercontent.com","objects.githubusercontent.com"))
        val c=url.openConnection() as HttpsURLConnection
        c.instanceFollowRedirects=false;c.connectTimeout=15000;c.readTimeout=15000
        c.setRequestProperty("Accept-Encoding","identity")
        var total=if(file.exists())file.length() else 0L
        if(total>0)c.setRequestProperty("Range","bytes=$total-")
        try{
            val status=c.responseCode
            if(status in listOf(301,302,303,307,308)){url=URL(url,c.getHeaderField("Location")?:error("Redirect"));return@repeat}
            val sha=MessageDigest.getInstance("SHA-256")
            if(status==206){
                require(total>0&&c.getHeaderField("Content-Range")=="bytes $total-"+(apk.size-1)+"/"+apk.size)
                hashPrefix(sha)
            }else{require(status==200);total=0}
            require(c.getHeaderField("Content-Encoding")?.let{it.equals("identity",true)}!=false)
            var last=total
            progress(total)
            c.inputStream.use { input->FileOutputStream(file,total>0).use { output->
                val b=ByteArray(65536)
                while(true){checkPause();val n=input.read(b);if(n<0)break;require(total+n<=apk.size);sha.update(b,0,n);output.write(b,0,n);total+=n
                    if(total-last>=1024*1024||total==apk.size){progress(total);last=total}}
                output.fd.sync()
            }}
            require(total==apk.size)
            if(hex(sha.digest())!=apk.hash){file.delete();error("SHA-256 mismatch")}
            checkPause();return
        }finally{c.disconnect()}
    }
    error("Too many redirects")
}
class MainActivity:Activity(){
    private val jobs=Executors.newSingleThreadExecutor()
    private lateinit var list:LinearLayout;private lateinit var status:TextView
    private lateinit var heading:TextView;private lateinit var nav:LinearLayout
    private lateinit var progress:ProgressBar
    private var screen="home";private var busy=false;private var request:String?=null;private var verifier:String?=null
    @Volatile private var pauseRequested=false
    private var pending:Pair<String,Long>?=null
    private val ink=Color.rgb(234,237,242);private val muted=Color.rgb(160,169,183)
    private fun dp(n:Int)=(n*resources.displayMetrics.density+.5f).toInt()
    private fun text(value:String,size:Float=16f,color:Int=ink)=TextView(this).apply{this.text=value;textSize=size;setTextColor(color);setPadding(0,dp(6),0,dp(6))}
    private fun button(title:String,always:Boolean=false,action:()->Unit)=Button(this).apply{
        text=title;isAllCaps=false;setTextColor(ink);textSize=14f;minHeight=dp(48);minimumHeight=dp(48)
        val v=android.util.TypedValue();theme.resolveAttribute(android.R.attr.selectableItemBackground,v,true);setBackgroundResource(v.resourceId)
        setOnClickListener{if(always||!busy)action()}
    }
    private fun primary(title:String,action:()->Unit)=button(title,action=action).apply{
        background=android.graphics.drawable.GradientDrawable().apply{setColor(Color.rgb(41,47,57));cornerRadius=dp(12).toFloat();setStroke(dp(1),Color.rgb(85,94,110))}
    }
    override fun onCreate(savedInstanceState:Bundle?){super.onCreate(savedInstanceState)
        val root=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(20),dp(12),dp(20),dp(8));setBackgroundColor(Color.rgb(12,14,18))}
        root.setOnApplyWindowInsetsListener{v,i->
            if(Build.VERSION.SDK_INT>=30){val s=i.getInsets(android.view.WindowInsets.Type.systemBars());v.setPadding(dp(20)+s.left,dp(12)+s.top,dp(20)+s.right,dp(8)+s.bottom)}
            else {@Suppress("DEPRECATION") v.setPadding(dp(20)+i.systemWindowInsetLeft,dp(12)+i.systemWindowInsetTop,dp(20)+i.systemWindowInsetRight,dp(8)+i.systemWindowInsetBottom)}
            i
        }
        root.addView(text("S Y S O N E",12f,muted));heading=text("Home",32f);root.addView(heading)
        status=text("Android QA",12f,muted);status.accessibilityLiveRegion=android.view.View.ACCESSIBILITY_LIVE_REGION_POLITE;root.addView(status)
        progress=ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal).apply{max=100;visibility=android.view.View.GONE};root.addView(progress)
        val scroll=ScrollView(this).apply{isFillViewport=true};list=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL};scroll.addView(list)
        root.addView(scroll,LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,0,1f))
        nav=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL};root.addView(nav)
        setContentView(root);root.requestApplyInsets();show("home")
    }
    private fun show(which:String){
        if(busy&&which!="downloads")return
        screen=which;heading.text=mapOf("home" to "Home","store" to "Store","library" to "Library","downloads" to "Downloads","profile" to "Profile")[which]
        nav.removeAllViews()
        for((id,label) in listOf("home" to "Home","store" to "Store","library" to "Library","downloads" to "Files","profile" to "Profile")){
            val b=button(label,true){show(id)};b.textSize=12f;b.setTextColor(if(id==which)ink else muted);b.setTypeface(null,if(id==which)android.graphics.Typeface.BOLD else android.graphics.Typeface.NORMAL);b.contentDescription=label
            nav.addView(b,LinearLayout.LayoutParams(0,dp(52),1f))
        }
        list.removeAllViews()
        when(which){
            "home"->{list.addView(text("O‘yinlar va dasturlar.",28f));list.addView(text("SysOne · Android Store",16f,muted));list.addView(primary("Store’ni ochish →"){show("store")});list.addView(button("Kutubxonam"){show("library")})}
            "store","library"->work{refresh(0)}
            "downloads"->renderDownloads()
            "profile"->renderProfile()
        }
    }
    private fun renderDownloads(){
        list.removeAllViews()
        list.addView(text(if(pending==null)"Faol yuklama yo‘q." else "Mahsulot: "+pending!!.first,18f))
        list.addView(button("Pauza",true){if(busy&&pending!=null){pauseRequested=true;message("Pauza so‘raldi…")}}.apply{isEnabled=busy&&pending!=null})
        list.addView(button("Davom ettirish"){val p=pending?:return@button;startInstall(p.first,p.second)}.apply{isEnabled=!busy&&pending!=null})
        list.addView(button("Qoldiqni o‘chirish"){if(!busy){cacheDir.listFiles()?.filter{it.name.matches(Regex("sysone-[a-f0-9]{64}\\.part"))}?.forEach{it.delete()};pending=null;progress.visibility=android.view.View.GONE;renderDownloads()}})
        list.addView(text("Yuklamalar ilova ochiq bo‘lganda ishlaydi. Davom ettirishdan oldin egalik va imzo qayta tekshiriladi.",13f,muted))
    }
    private fun renderProfile(){
        list.addView(button("Google orqali kirish"){login("google")})
        list.addView(button("Epic orqali kirish"){login("epic")})
        list.addView(button("Kirishni tasdiqlash"){redeem()})
        list.addView(button("Chiqish"){work{try{Api.call("auth/logout",JSONObject())}finally{Api.clear();request=null;verifier=null};runOnUiThread{pending=null;message("Hisobdan chiqildi.")}}})
        list.addView(button("SysOne Bucks"){work{val r=Api.call("wallet");message("SB · "+r.getLong("paid")+" asosiy + "+r.getLong("bonus")+" bonus")}})
        list.addView(button("Sozlamalar"){android.app.AlertDialog.Builder(this).setTitle("Sozlamalar").setMessage("Android QA · 0.2.0\nBepul mahsulotlar. O‘rnatish ruxsati Android orqali boshqariladi.").setPositiveButton("Yopish",null).setNeutralButton("O‘rnatish ruxsati"){_,_->startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:$packageName")))}.show()})
        work{val me=Api.call("me").optJSONObject("profile");message(me?.optString("name")?: "Mehmon · hisobga kiring")}
    }
    private fun work(block:()->Unit){if(busy)return;busy=true;jobs.execute{
        try{block()}catch(e:Paused){message("Yuklama to‘xtatildi. Davom ettirishingiz mumkin.")}
        catch(e:ApiError){message(if(e.status==503)"Xizmat hozircha yoqilmagan." else if(e.status==401)"Avval hisobingizga kiring." else "Amal bajarilmadi (HTTP "+e.status+").")}
        catch(e:Exception){message("Amal bajarilmadi. Fayl, ulanish yoki ruxsatni tekshiring.")}
        finally{runOnUiThread{busy=false;if(!isDestroyed&&screen=="downloads")renderDownloads()}}
    }}
    private fun message(s:String){runOnUiThread{if(!isDestroyed)status.text=s}}
    private fun login(provider:String)=work{
        val v=hex(ByteArray(32).also{SecureRandom().nextBytes(it)})
        val r=Api.call("auth/desktop/start",obj("provider" to provider,"challenge" to hex(digest(v.toByteArray(Charsets.UTF_8)))))
        val id=r.getString("request");require(id.matches(Regex("[A-Za-z0-9_-]{32}")))
        request=id;verifier=v;val code=r.getString("code");require(code.matches(Regex("[A-F0-9]{8}")))
        runOnUiThread{status.text="Tasdiqlash kodi: $code";startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("$ORIGIN/api/auth/$provider?desktop=$id")))}
    }
    private fun redeem()=work{
        val id=request?:error("Start login");val v=verifier?:error("Start login")
        val r=Api.call("auth/desktop/redeem",obj("request" to id,"verifier" to v,"platform" to "android"))
        if(r.optBoolean("pending")){message("Brauzerda kirishni tasdiqlang.");return@work}
        require(r.getBoolean("authenticated"));request=null;verifier=null;message("Hisob ulandi.")
    }
    private fun refresh(offset:Int){
        val section=screen
        val me=Api.call("me").optJSONObject("profile")
        val r=Api.call("mobile/"+(if(section=="library")"library" else "catalog")+"?offset=$offset");val items=r.getJSONArray("items")
        runOnUiThread{
            if(isDestroyed||screen!=section)return@runOnUiThread
            status.text=if(me==null)"Mehmon · Android QA" else me.optString("name")+" · Android QA"
            list.removeAllViews();if(items.length()==0)list.addView(text(if(section=="library")"Kutubxonangiz hozircha bo‘sh." else "Hozircha mobil mahsulotlar yo‘q.",20f))
            list.addView(button("Yangilash"){work{refresh(0)}})
            for(i in 0 until items.length()){
                val p=items.getJSONObject(i);val id=p.getString("product");val rev=p.getInt("revision");val code=p.getLong("versionCode")
                list.addView(text(p.getString("name"),23f));list.addView(text(p.getString("about"),14f,muted));list.addView(text("Bepul · "+p.getString("versionName")+" · "+String.format(java.util.Locale.US,"%.1f MiB",p.getLong("bytes")/1048576.0),13f,muted))
                if(section=="store")list.addView(button("Bepul olish →"){work{Api.call("purchases",obj("product" to id,"revision" to rev,"key" to UUID.randomUUID().toString()));message("Kutubxonaga qo‘shildi.")}})
                else{
                    val pkg=p.getString("packageName")
                    val installed=try{packageManager.getPackageInfo(pkg,0).longVersionCode}catch(e:PackageManager.NameNotFoundException){null}
                    val launch=packageManager.getLaunchIntentForPackage(pkg)
                    if(installed!=null&&installed>=code&&launch!=null)list.addView(button("Ochish →"){work{
                        val pin=JSONObject(assets.open("product-key.json").bufferedReader().use{it.readText()})
                        val a=verifyEnvelope(Api.call("mobile/distribution/$id"),pin,id,code)
                        val actual=packageManager.getPackageInfo(pkg,PackageManager.GET_SIGNING_CERTIFICATES)
                        val signers=actual.signingInfo?.apkContentsSigners?:error("Missing signer")
                        require(a.pkg==pkg&&signers.size==1&&hex(digest(signers[0].toByteArray()))==a.cert&&actual.longVersionCode>=a.code)
                        runOnUiThread{if(!isDestroyed)startActivity(launch)}
                    }})
                    if(installed==null||installed<code)list.addView(primary(if(installed==null)"O‘rnatish / tekshirish" else "Yangilash"){startInstall(id,code)})
                    if(installed==null)list.addView(text("Android paket ko‘rinishi cheklangan bo‘lishi mumkin.",11f,muted))
                }
                list.addView(android.view.View(this),LinearLayout.LayoutParams(-1,dp(18)))
            }
            val next=r.optInt("next",-1);if(next>=0)list.addView(button("Keyingi mahsulotlar"){work{refresh(next)}})
        }
    }
    private fun startInstall(id:String,code:Long){
        if(!packageManager.canRequestPackageInstalls()){startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:$packageName")));message("Ruxsat bergach, o‘rnatishni qayta bosing.");return}
        pending=id to code;pauseRequested=false;progress.progress=0;progress.visibility=android.view.View.VISIBLE
        work{install(id,code)};show("downloads")
    }
    private fun install(id:String,code:Long){
        require(packageManager.canRequestPackageInstalls())
        val pin=JSONObject(assets.open("product-key.json").bufferedReader().use{it.readText()})
        val apk=verifyEnvelope(Api.call("mobile/distribution/$id"),pin,id,code)
        val file=File(cacheDir,"sysone-"+apk.hash+".part")
        require(cacheDir.usableSpace>maxOf(0L,apk.size-file.length())+64L*1024*1024)
        try{
            download(apk,file,{pauseRequested}){n->runOnUiThread{if(!isDestroyed){progress.progress=(n*100/apk.size).toInt();status.text="Yuklanmoqda: "+progress.progress+"%"}}}
            if(pauseRequested)throw Paused()
            val info=packageManager.getPackageArchiveInfo(file.absolutePath,PackageManager.GET_SIGNING_CERTIFICATES)?:error("APK invalid")
            val signers=info.signingInfo?.apkContentsSigners?:error("APK unsigned")
            require(info.packageName==apk.pkg&&info.longVersionCode==apk.code&&info.versionName==apk.version&&signers.size==1&&hex(digest(signers[0].toByteArray()))==apk.cert)
            // Recheck live entitlement and same signed release before handing off to the OS.
            val current=verifyEnvelope(Api.call("mobile/distribution/$id"),pin,id,code);require(current==apk)
            if(pauseRequested||Thread.currentThread().isInterrupted)throw Paused()
            val installer=packageManager.packageInstaller
            val params=PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply{setAppPackageName(apk.pkg);setSize(apk.size);if(Build.VERSION.SDK_INT>=31)setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED)}
            val sid=installer.createSession(params)
            try{
                installer.openSession(sid).use{session->
                    session.openWrite("base.apk",0,apk.size).use{out->file.inputStream().use{it.copyTo(out)};session.fsync(out)}
                    val flags=PendingIntent.FLAG_UPDATE_CURRENT or (if(Build.VERSION.SDK_INT>=31)PendingIntent.FLAG_MUTABLE else 0)
                    val callback=PendingIntent.getActivity(this,sid,Intent(this,InstallResultActivity::class.java).setAction("top.sysone.store.INSTALL_RESULT"),flags)
                    if(pauseRequested||Thread.currentThread().isInterrupted)throw Paused()
                    session.commit(callback.intentSender)
                }
                message("Android tasdiqlashi kutilmoqda.")
            }catch(e:Exception){installer.abandonSession(sid);throw e}
            file.delete();runOnUiThread{pending=null;progress.visibility=android.view.View.GONE}
        }catch(e:Paused){throw e}
    }
    override fun onDestroy(){pauseRequested=true;jobs.shutdownNow();super.onDestroy()}
}
class InstallResultActivity:Activity(){
    override fun onCreate(savedInstanceState:Bundle?){super.onCreate(savedInstanceState)
        when(intent.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE)){
            PackageInstaller.STATUS_PENDING_USER_ACTION->{
                @Suppress("DEPRECATION") val confirmation=if(Build.VERSION.SDK_INT>=33)intent.getParcelableExtra(Intent.EXTRA_INTENT,Intent::class.java) else intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                if(confirmation!=null)startActivity(confirmation)
            }
            PackageInstaller.STATUS_SUCCESS->Toast.makeText(this,"Ilova o‘rnatildi.",Toast.LENGTH_LONG).show()
            else->Toast.makeText(this,"O‘rnatish bekor qilindi yoki xato yuz berdi.",Toast.LENGTH_LONG).show()
        }
        finish()
    }
}
