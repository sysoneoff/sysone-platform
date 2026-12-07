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
    @Synchronized fun clear(){cookie=null}
    @Synchronized fun call(path:String,body:JSONObject?=null):JSONObject {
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
private data class Encryption(val size:Long,val hash:String,val commitment:String)
private data class Apk(val product:String,val pkg:String,val code:Long,val version:String,val min:Int,val size:Long,val hash:String,val cert:String,val url:String,val manifestDigest:String,val encryption:Encryption?){
    fun transport()=encryption?.let{copy(size=it.size,hash=it.hash,encryption=null)}?:this
}
private fun verifyEnvelope(envelope:JSONObject,pin:JSONObject,product:String,code:Long):Apk {
    require(envelope.keys().asSequence().toSet()==setOf("manifest","signature"))
    val manifest=envelope.getString("manifest");val signature=envelope.getString("signature")
    require(manifest.length<=8192&&signature.length<=2048)
    val bytes=un64(manifest)
    val pub=KeyFactory.getInstance("RSA").generatePublic(RSAPublicKeySpec(BigInteger(1,un64(pin.getString("modulus"))),BigInteger(1,un64(pin.getString("exponent")))))
    require((pub as java.security.interfaces.RSAPublicKey).modulus.bitLength()>=2048)
    require(Signature.getInstance("SHA256withRSA").run { initVerify(pub);update(bytes);verify(un64(signature)) })
    val m=JSONObject(String(bytes,Charsets.UTF_8))
    val fields=setOf("schema","runtime","product","packageName","versionCode","versionName","minSdk","bytes","sha256","certificateSha256","repository","tag","asset")
    require(m.keys().asSequence().toSet()==if(m.has("encryption"))fields+"encryption" else fields)
    val e=if(m.has("encryption")){
        val enc=m.getJSONObject("encryption")
        require(enc.keys().asSequence().toSet()==setOf("algorithm","cipherBytes","cipherSha256","keyCommitment")&&enc.getString("algorithm")=="A256CBC-HS512")
        Encryption(enc.getLong("cipherBytes"),enc.getString("cipherSha256"),enc.getString("keyCommitment"))
    }else null
    require(m.getInt("schema")==1&&m.getString("runtime")=="android.apk/1"&&m.getString("product")==product&&m.getLong("versionCode")==code)
    val repo=m.getString("repository");val tag=m.getString("tag");val asset=m.getString("asset")
    val safe=Regex("[A-Za-z0-9][A-Za-z0-9_.-]{0,95}")
    require(repo.matches(Regex("[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}"))&&!repo.endsWith("."))
    require(tag.matches(safe)&&!tag.endsWith(".")&&asset.matches(safe)&&asset.endsWith(if(e==null)".apk" else ".soapk"))
    val apk=Apk(product,m.getString("packageName"),code,m.getString("versionName"),m.getInt("minSdk"),m.getLong("bytes"),m.getString("sha256"),m.getString("certificateSha256"),"https://github.com/$repo/releases/download/$tag/$asset",hex(digest(bytes)),e)
    require(apk.pkg.matches(Regex("[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+"))&&apk.code in 1L..2100000000L&&apk.min in 28..Build.VERSION.SDK_INT&&apk.size in 1L..1073741824L&&apk.hash.matches(Regex("[a-f0-9]{64}"))&&apk.cert.matches(Regex("[a-f0-9]{64}")))
    if(e!=null)require(e.size==16L+16L*(apk.size/16+1)+32L&&e.hash.matches(Regex("[a-f0-9]{64}"))&&e.hash!=apk.hash&&e.commitment.matches(Regex("[a-f0-9]{64}")))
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

private data class Transfer(val id:String,val code:Long,val state:String)
private object Transfers {
    private val prefs="sysone-transfers-v1"
    @Volatile var account:String?=null
    @Volatile var running=false
    @Volatile var current:String?=null
    @Volatile var percent=0
    private fun key(account:String)=hex(digest(account.toByteArray(Charsets.UTF_8)))
    private fun preferences(c:android.content.Context)=c.getSharedPreferences(prefs,0)
    @Synchronized fun rows(c:android.content.Context,a:String):List<Transfer>{
        val raw=preferences(c).getString(key(a),"[]")?:"[]"
        return try{
            val arr=org.json.JSONArray(raw);require(arr.length()<=32)
            (0 until arr.length()).map{val r=arr.getJSONObject(it);val id=r.getString("id");val code=r.getLong("code");val state=r.getString("state")
                require(id.matches(Regex("[A-Za-z0-9][\\w-]{0,95}"))&&code in 1L..2100000000L&&state in setOf("queued","paused","ready","error","submitted"))
                Transfer(id,code,state)}
        }catch(e:Exception){emptyList()}
    }
    private fun write(c:android.content.Context,a:String,rows:List<Transfer>){
        val arr=org.json.JSONArray();rows.forEach{arr.put(obj("id" to it.id,"code" to it.code,"state" to it.state))}
        check(preferences(c).edit().putString(key(a),arr.toString()).commit())
    }
    @Synchronized fun enqueue(c:android.content.Context,a:String,id:String,code:Long){
        require(id.matches(Regex("[A-Za-z0-9][\\w-]{0,95}"))&&code in 1L..2100000000L)
        val rows=rows(c,a);val old=rows.find{it.id==id}
        if(old!=null&&old.code==code&&old.state in setOf("queued","ready"))return
        require(old==null||current!=id)
        require(old!=null||rows.size<32)
        write(c,a,rows.filter{it.id!=id}+Transfer(id,code,"queued"))
    }
    @Synchronized fun state(c:android.content.Context,a:String,t:Transfer,state:String){
        val rows=rows(c,a)
        if(rows.any{it.id==t.id&&it.code==t.code})write(c,a,rows.map{if(it.id==t.id&&it.code==t.code)it.copy(state=state) else it})
    }
    @Synchronized fun remove(c:android.content.Context,a:String,t:Transfer){
        require(!running);write(c,a,rows(c,a).filterNot{it.id==t.id&&it.code==t.code})
    }
    @Synchronized fun resume(c:android.content.Context,a:String){
        require(!running);write(c,a,rows(c,a).map{if(it.state in setOf("paused","error"))it.copy(state="queued") else it})
    }
    fun file(c:android.content.Context,a:String,apk:Apk):File {
        val dir=File(c.filesDir,"transfers/"+key(a));check(dir.isDirectory||dir.mkdirs())
        return File(dir,apk.transport().hash+if(apk.encryption==null)".apk" else ".soapk")
    }
    fun clearFiles(c:android.content.Context,a:String){
        require(!running)
        File(c.filesDir,"transfers/"+key(a)).listFiles()?.filter{it.name.matches(Regex("[a-f0-9]{64}\\.(apk|soapk)"))}?.forEach{it.delete()}
        write(c,a,rows(c,a).map{if(it.state=="ready")it.copy(state="paused") else it})
    }
    @Synchronized fun claim():Boolean {if(running)return false;running=true;return true}
    @Synchronized fun release(){current=null;percent=0;running=false}
}
private fun liveAccount():String=Api.call("me").getJSONObject("profile").getString("id")
private fun signedApk(c:android.content.Context,a:String,t:Transfer):Apk{
    require(liveAccount()==a&&Transfers.account==a)
    val pin=JSONObject(c.assets.open("product-key.json").bufferedReader().use{it.readText()})
    return verifyEnvelope(Api.call("mobile/distribution/"+t.id),pin,t.id,t.code)
}
private fun verifyArchive(c:android.content.Context,file:File,apk:Apk){
    val info=c.packageManager.getPackageArchiveInfo(file.absolutePath,PackageManager.GET_SIGNING_CERTIFICATES)?:error("APK invalid")
    val signers=info.signingInfo?.apkContentsSigners?:error("APK unsigned")
    require(info.packageName==apk.pkg&&info.longVersionCode==apk.code&&info.versionName==apk.version&&signers.size==1&&hex(digest(signers[0].toByteArray()))==apk.cert)
}
private fun verifyFile(file:File,apk:Apk){
    require(file.isFile&&file.length()==apk.size)
    val sha=MessageDigest.getInstance("SHA-256")
    file.inputStream().use{input->val b=ByteArray(65536);while(true){if(Thread.currentThread().isInterrupted)throw Paused();val n=input.read(b);if(n<0)break;sha.update(b,0,n)}}
    require(hex(sha.digest())==apk.hash)
}

// The wire object is authenticated before plaintext is emitted. Both passes are
// bounded; neither the full APK nor the full ciphertext is loaded in memory.
private fun decryptPaid(c:android.content.Context,a:String,t:Transfer,apk:Apk,wire:File,destination:File){
    val e=apk.encryption?:error("Encryption required")
    require(signedApk(c,a,t)==apk)
    val r=Api.call("mobile/distribution-key/"+t.id,obj("digest" to apk.manifestDigest))
    require(r.getString("account")==a&&r.getString("digest")==apk.manifestDigest)
    val keyText=r.getString("contentKey")
    require(keyText.matches(Regex("[a-f0-9]{128}")))
    val key=ByteArray(64){keyText.substring(it*2,it*2+2).toInt(16).toByte()}
    r.remove("contentKey")
    try{
        require(hex(digest(key))==e.commitment)
        verifyFile(wire,apk.transport())
        val aad=("sysone-distribution-v1:"+apk.hash).toByteArray(Charsets.US_ASCII)
        val al=java.nio.ByteBuffer.allocate(8).putLong(aad.size.toLong()*8).array()
        java.io.RandomAccessFile(wire,"r").use{input->
            require(input.length()==e.size)
            val iv=ByteArray(16);input.readFully(iv)
            val mac=javax.crypto.Mac.getInstance("HmacSHA512")
            mac.init(javax.crypto.spec.SecretKeySpec(key,0,32,"HmacSHA512"));mac.update(aad);mac.update(iv)
            val b=ByteArray(65536);var left=e.size-48
            while(left>0){if(Thread.currentThread().isInterrupted)throw Paused();val n=minOf(left,b.size.toLong()).toInt();input.readFully(b,0,n);mac.update(b,0,n);left-=n}
            val tag=ByteArray(32);input.readFully(tag)
            require(MessageDigest.isEqual(tag,mac.doFinal(al).copyOf(32)))
            input.seek(16);left=e.size-48
            val cipher=javax.crypto.Cipher.getInstance("AES/CBC/PKCS5Padding")
            cipher.init(javax.crypto.Cipher.DECRYPT_MODE,javax.crypto.spec.SecretKeySpec(key,32,32,"AES"),javax.crypto.spec.IvParameterSpec(iv))
            val sha=MessageDigest.getInstance("SHA-256");var count=0L
            FileOutputStream(destination).use{out->
                fun emit(data:ByteArray?){if(data!=null){count+=data.size;require(count<=apk.size);sha.update(data);out.write(data)}}
                while(left>0){if(Thread.currentThread().isInterrupted)throw Paused();val n=minOf(left,b.size.toLong()).toInt();input.readFully(b,0,n);emit(cipher.update(b,0,n));left-=n}
                emit(cipher.doFinal());out.fd.sync()
            }
            require(count==apk.size&&hex(sha.digest())==apk.hash)
        }
    }finally{key.fill(0)}
}

class TransferService:android.app.Service(){
    private val executor=Executors.newSingleThreadExecutor()
    @Volatile private var stopping=false
    private var claimed=false
    private val channel="sysone-downloads"
    private fun notification(title:String,value:Int):android.app.Notification {
        val open=PendingIntent.getActivity(this,11,Intent(this,MainActivity::class.java).putExtra("downloads",true).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val pause=PendingIntent.getService(this,12,Intent(this,TransferService::class.java).setAction("pause"),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        return android.app.Notification.Builder(this,channel).setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("SysOne · Downloads").setContentText(title).setContentIntent(open).setOnlyAlertOnce(true).setOngoing(true)
            .setVisibility(android.app.Notification.VISIBILITY_PRIVATE).setProgress(100,value,false)
            .addAction(android.app.Notification.Action.Builder(null,"Pauza",pause).build()).build()
    }
    override fun onBind(intent:Intent?) : android.os.IBinder?=null
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int{
        if(intent?.action=="pause"){stopping=true;if(!claimed)stopSelf();return START_NOT_STICKY}
        if(claimed)return START_NOT_STICKY
        val nm=getSystemService(android.app.NotificationManager::class.java)
        nm.createNotificationChannel(android.app.NotificationChannel(channel,"SysOne Downloads",android.app.NotificationManager.IMPORTANCE_LOW))
        startForeground(900,notification("Navbat tekshirilmoqda",0))
        val a=Transfers.account
        if(a==null||!Transfers.claim()){stopSelf();return START_NOT_STICKY}
        claimed=true
        executor.execute{
            try{
                while(!stopping&&Transfers.account==a){
                    val t=Transfers.rows(this,a).firstOrNull{it.state=="queued"}?:break
                    Transfers.current=t.id;Transfers.percent=0
                    try{
                        val apk=signedApk(this,a,t);val file=Transfers.file(this,a,apk)
                        val transport=apk.transport()
                        val remaining=maxOf(0L,transport.size-file.length())
                        val directory=file.parentFile!!
                        val retained=directory.listFiles()?.sumOf{it.length()}?:0L
                        require(retained+remaining<=4L*1024*1024*1024&&directory.usableSpace>remaining+64L*1024*1024)
                        var previous=-1
                        download(transport,file,{stopping||Transfers.account!=a}){n->
                            val p=(n*100/transport.size).toInt();Transfers.percent=p
                            if(p!=previous&&!stopping){previous=p;nm.notify(900,notification(t.id+" · "+p+"%",p))}
                        }
                        if(stopping||Transfers.account!=a)throw Paused()
                        if(apk.encryption==null)verifyArchive(this,file,apk)
                        require(signedApk(this,a,t)==apk)
                        if(stopping||Transfers.account!=a)throw Paused()
                        Transfers.state(this,a,t,"ready")
                    }catch(e:Exception){
                        Transfers.state(this,a,t,if(stopping||e is Paused)"paused" else "error")
                        if(stopping||e is ApiError&&e.status==401)break
                    }
                }
            }finally{
                Transfers.release()
                android.os.Handler(mainLooper).post{stopSelf()}
            }
        }
        return START_NOT_STICKY
    }
    override fun onTimeout(startId:Int,fgsType:Int){stopping=true;stopSelf()}
    override fun onDestroy(){stopping=true;executor.shutdownNow();super.onDestroy()}
}

class MainActivity:Activity(){
    private val jobs=Executors.newSingleThreadExecutor()
    private lateinit var list:LinearLayout;private lateinit var status:TextView
    private lateinit var heading:TextView;private lateinit var nav:LinearLayout
    private lateinit var progress:ProgressBar
    private var screen="home";private var busy=false;private var request:String?=null;private var verifier:String?=null
    @Volatile private var visible=false
    private val handler=android.os.Handler(android.os.Looper.getMainLooper())
    private var queueStamp=""
    private val ticker=object:Runnable{override fun run(){
        if(screen=="downloads"&&!busy){
            val a=Transfers.account
            val stamp=(a?.let{Transfers.rows(this@MainActivity,it).toString()}?:"guest")+Transfers.running+Transfers.current+Transfers.percent
            if(stamp!=queueStamp){queueStamp=stamp;renderDownloads()}
        }
        if(visible)handler.postDelayed(this,1000)
    }}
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
        cacheDir.listFiles()?.filter{it.name.startsWith("sysone-paid-install-")&&it.name.endsWith(".apk")}?.forEach{it.delete()}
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
        setContentView(root);root.requestApplyInsets();show(if(intent.getBooleanExtra("downloads",false))"downloads" else "home")
        work{val a=Api.call("me").optJSONObject("profile")?.optString("id");Transfers.account=a}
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
    override fun onResume(){super.onResume();visible=true;handler.removeCallbacks(ticker);handler.post(ticker)}
    override fun onPause(){visible=false;handler.removeCallbacks(ticker);super.onPause()}
    override fun onNewIntent(intent:Intent){super.onNewIntent(intent);if(intent.getBooleanExtra("downloads",false))show("downloads")}
    private fun beginQueue(){
        if(Transfers.running)return
        try{startForegroundService(Intent(this,TransferService::class.java).setAction("run"))}
        catch(e:Exception){message("Android fon yuklamasini boshlashga ruxsat bermadi. Qayta urinib ko‘ring.")}
    }
    private fun renderDownloads(){
        list.removeAllViews()
        val a=Transfers.account
        if(a==null){list.addView(text("Yuklamalar uchun hisobga kiring."));return}
        val rows=Transfers.rows(this,a)
        list.addView(text("Yuklamalar · "+rows.size+"/32",20f))
        if(rows.isEmpty())list.addView(text("Navbat bo‘sh.",16f,muted))
        list.addView(button("Navbatni boshlash / davom ettirish"){try{Transfers.resume(this,a);beginQueue()}catch(e:Exception){message("Navbatni saqlashda xato.")}}.apply{isEnabled=!Transfers.running&&rows.any{it.state in setOf("queued","paused","error")}})
        list.addView(button("Barchasini pauza qilish",true){startService(Intent(this,TransferService::class.java).setAction("pause"))}.apply{isEnabled=Transfers.running})
        for(t in rows){
            val active=Transfers.running&&Transfers.current==t.id
            list.addView(text(t.id,18f))
            val state=if(active)"Yuklanmoqda · "+Transfers.percent+"%" else when(t.state){"ready"->"O‘rnatishga tayyor";"paused"->"Pauzada";"error"->"Xato · qayta urinib ko‘ring";"submitted"->"Android o‘rnatishiga yuborilgan";else->"Navbatda"}
            list.addView(text(state,13f,muted))
            if(t.state=="ready")list.addView(primary("O‘rnatish →"){
                if(!packageManager.canRequestPackageInstalls()){startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:$packageName")));message("Ruxsat bergach, qayta bosing.")}
                else work{install(a,t)}
            }.apply{isEnabled=!Transfers.running})
            list.addView(button("Navbatdan olib tashlash"){try{Transfers.remove(this,a,t);renderDownloads()}catch(e:Exception){message("Navbatni saqlashda xato.")}}.apply{isEnabled=!Transfers.running})
        }
        list.addView(button("Saqlangan APK qoldiqlarini tozalash"){try{Transfers.clearFiles(this,a);renderDownloads()}catch(e:Exception){message("Qoldiqlarni tozalashda xato.")}}.apply{isEnabled=!Transfers.running})
        list.addView(text("Fon yuklamasi Android bildirishnomasi orqali ishlaydi. Har bir hisob uchun saqlash limiti 4 GiB. O‘rnatish alohida tasdiqlanadi.",13f,muted))
    }
    private fun renderProfile(){
        list.addView(button("Google orqali kirish"){login("google")})
        list.addView(button("Epic orqali kirish"){login("epic")})
        list.addView(button("Kirishni tasdiqlash"){redeem()})
        list.addView(button("Chiqish"){if(Transfers.running){message("Avval yuklamalarni pauza qiling.");return@button};work{try{Api.call("auth/logout",JSONObject())}finally{Api.clear();Transfers.account=null;request=null;verifier=null};message("Hisobdan chiqildi.")}})
        list.addView(button("SysOne Bucks"){work{
            val wallet=Api.call("wallet");val history=Api.call("topups");val offers=wallet.optJSONArray("offers")
            runOnUiThread{if(!isDestroyed&&screen=="profile"){
                val balance="SB · "+wallet.getLong("paid")+" asosiy + "+wallet.getLong("bonus")+" bonus"
                val choices=if(history.optString("mode")=="live"&&offers!=null)(0 until offers.length()).map{offers.getJSONObject(it)} else emptyList()
                val dialog=android.app.AlertDialog.Builder(this).setTitle(balance)
                if(choices.isEmpty())dialog.setMessage("Haqiqiy balans to‘ldirish hozircha mavjud emas.")
                else dialog.setItems(choices.map{it.getLong("sb").toString()+" SB · "+it.getLong("uzs")+" UZS"}.toTypedArray()){_,i->
                    val offer=choices[i]
                    android.app.AlertDialog.Builder(this).setTitle("CLICK to‘lovi").setMessage(offer.getLong("uzs").toString()+" UZS").setNegativeButton("Bekor qilish",null).setPositiveButton("Davom etish"){_,_->work{
                        val result=Api.call("topups",obj("offer" to offer.getString("id"),"key" to UUID.randomUUID().toString()))
                        val url=Uri.parse(result.getString("checkout"))
                        require(url.scheme=="https"&&url.host=="my.click.uz"&&url.port==-1&&url.userInfo==null&&url.path=="/services/pay")
                        runOnUiThread{if(!isDestroyed)startActivity(Intent(Intent.ACTION_VIEW,url))}
                    }}.show()
                }
                dialog.setNegativeButton("Yopish",null).show()
            }}
        }})
        list.addView(button("Sozlamalar"){android.app.AlertDialog.Builder(this).setTitle("Sozlamalar").setMessage("Android QA · 0.4.1\nBepul va himoyalangan mahsulotlar. O‘rnatish ruxsati Android orqali boshqariladi.").setPositiveButton("Yopish",null).setNeutralButton("O‘rnatish ruxsati"){_,_->startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:$packageName")))}.show()})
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
        require(!Transfers.running)
        val v=hex(ByteArray(32).also{SecureRandom().nextBytes(it)})
        val r=Api.call("auth/desktop/start",obj("provider" to provider,"challenge" to hex(digest(v.toByteArray(Charsets.UTF_8)))))
        val id=r.getString("request");require(id.matches(Regex("[A-Za-z0-9_-]{32}")))
        request=id;verifier=v;val code=r.getString("code");require(code.matches(Regex("[A-F0-9]{8}")))
        runOnUiThread{status.text="Tasdiqlash kodi: $code";startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("$ORIGIN/api/auth/$provider?desktop=$id")))}
    }
    private fun redeem()=work{
        require(!Transfers.running)
        val id=request?:error("Start login");val v=verifier?:error("Start login")
        val r=Api.call("auth/desktop/redeem",obj("request" to id,"verifier" to v,"platform" to "android"))
        if(r.optBoolean("pending")){message("Brauzerda kirishni tasdiqlang.");return@work}
        require(r.getBoolean("authenticated"));Transfers.account=liveAccount();request=null;verifier=null;message("Hisob ulandi.")
    }
    private fun refresh(offset:Int){
        val section=screen
        val me=Api.call("me").optJSONObject("profile")
        Transfers.account=me?.optString("id")
        val r=Api.call("mobile/"+(if(section=="library")"library" else "catalog")+"?offset=$offset");val items=r.getJSONArray("items")
        runOnUiThread{
            if(isDestroyed||screen!=section)return@runOnUiThread
            status.text=if(me==null)"Mehmon · Android QA" else me.optString("name")+" · Android QA"
            list.removeAllViews();if(items.length()==0)list.addView(text(if(section=="library")"Kutubxonangiz hozircha bo‘sh." else "Hozircha mobil mahsulotlar yo‘q.",20f))
            list.addView(button("Yangilash"){work{refresh(0)}})
            for(i in 0 until items.length()){
                val p=items.getJSONObject(i);val id=p.getString("product");val rev=p.getInt("revision");val code=p.getLong("versionCode")
                list.addView(text(p.getString("name"),23f));list.addView(text(p.getString("about"),14f,muted));val price=p.getLong("price");list.addView(text((if(price==0L)"Bepul" else "$price SB")+" · "+p.getString("versionName")+" · "+String.format(java.util.Locale.US,"%.1f MiB",p.getLong("bytes")/1048576.0),13f,muted))
                if(section=="store")list.addView(button(if(price==0L)"Bepul olish →" else "Sotib olish · $price SB"){
                    val acquire={work{Api.call("purchases",obj("product" to id,"revision" to rev,"key" to UUID.randomUUID().toString()));message("Kutubxonaga qo‘shildi.")}}
                    if(price==0L)acquire() else android.app.AlertDialog.Builder(this).setTitle("Xaridni tasdiqlash").setMessage(p.getString("name")+" · $price SB").setNegativeButton("Bekor qilish",null).setPositiveButton("Sotib olish"){_,_->acquire()}.show()
                })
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
                    if(installed==null||installed<code)list.addView(primary(if(installed==null)"Yuklash" else "Yangilanishni yuklash"){startInstall(id,code)})
                    if(installed==null)list.addView(text("Android paket ko‘rinishi cheklangan bo‘lishi mumkin.",11f,muted))
                }
                list.addView(android.view.View(this),LinearLayout.LayoutParams(-1,dp(18)))
            }
            val next=r.optInt("next",-1);if(next>=0)list.addView(button("Keyingi mahsulotlar"){work{refresh(next)}})
        }
    }
    private fun startInstall(id:String,code:Long){
        val a=Transfers.account?:run{message("Avval hisobingizga kiring.");return}
        try{
            Transfers.enqueue(this,a,id,code)
            show("downloads")
            if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
                requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),22)
                message("Yuklashni boshlash uchun navbat tugmasini bosing.")
            }else beginQueue()
        }catch(e:Exception){message("Navbat band yoki 32 ta yuklama limiti to‘lgan.")}
    }
    private fun install(a:String,t:Transfer){
        require(!Transfers.running&&visible&&packageManager.canRequestPackageInstalls())
        val apk=signedApk(this,a,t)
        val retained=Transfers.file(this,a,apk)
        // A decrypted paid APK exists only in app-private temporary storage
        // during an explicitly requested foreground install.
        val temporary=apk.encryption!=null
        if(temporary)require(cacheDir.usableSpace>apk.size+64L*1024*1024)
        val file=if(temporary)File.createTempFile("sysone-paid-install-", ".apk",cacheDir) else retained
        try{
        if(temporary)decryptPaid(this,a,t,apk,retained,file)
        try{verifyFile(file,apk);verifyArchive(this,file,apk)}catch(e:Exception){if(e !is Paused){retained.delete();Transfers.state(this,a,t,"error")};throw e}
        require(signedApk(this,a,t)==apk&&visible&&!Thread.currentThread().isInterrupted)
        val installer=packageManager.packageInstaller
        val params=PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply{setAppPackageName(apk.pkg);setSize(apk.size);if(Build.VERSION.SDK_INT>=31)setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED)}
        val sid=installer.createSession(params)
        try{
            installer.openSession(sid).use{session->
                session.openWrite("base.apk",0,apk.size).use{out->file.inputStream().use{it.copyTo(out)};session.fsync(out)}
                val flags=PendingIntent.FLAG_UPDATE_CURRENT or (if(Build.VERSION.SDK_INT>=31)PendingIntent.FLAG_MUTABLE else 0)
                val callback=PendingIntent.getActivity(this,sid,Intent(this,InstallResultActivity::class.java).setAction("top.sysone.store.INSTALL_RESULT"),flags)
                require(visible&&!Thread.currentThread().isInterrupted&&signedApk(this,a,t)==apk&&visible)
                session.commit(callback.intentSender)
            }
        }catch(e:Exception){installer.abandonSession(sid);throw e}
        Transfers.state(this,a,t,"submitted");retained.delete()
        message("Android tasdiqlashi kutilmoqda.")
        }finally{if(temporary)file.delete()}
    }
    override fun onDestroy(){handler.removeCallbacks(ticker);jobs.shutdownNow();super.onDestroy()}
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
