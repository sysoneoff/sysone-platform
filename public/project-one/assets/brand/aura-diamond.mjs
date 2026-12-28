// AURA: original emblem geometry, lightweight WebGL 1, no external dependencies.
// The ordinary image stays visible on unsupported devices, reduced motion or lost context.
const vertex=`
attribute vec3 aPosition;attribute vec3 aNormal;attribute float aBlue;
uniform vec2 uAngle;uniform vec2 uAspect;
varying vec3 vNormal;varying vec3 vPosition;varying float vBlue;
void main(){
 float cx=cos(uAngle.x),sx=sin(uAngle.x),cy=cos(uAngle.y),sy=sin(uAngle.y);
 mat3 rx=mat3(1.,0.,0.,0.,cx,sx,0.,-sx,cx);
 mat3 ry=mat3(cy,0.,-sy,0.,1.,0.,sy,0.,cy);
 vec3 p=ry*rx*aPosition;vPosition=p;vNormal=ry*rx*aNormal;vBlue=aBlue;
 float depth=4.8-p.z;
 gl_Position=vec4(p.xy*uAspect*2.85/depth, -p.z*.21,1.);
}`;
const fragment=`
precision mediump float;
varying vec3 vNormal;varying vec3 vPosition;varying float vBlue;
uniform float uTime;uniform vec2 uPointer;
void main(){
 vec3 n=normalize(vNormal),view=normalize(vec3(0.,0.,4.8)-vPosition);
 vec3 r=reflect(-view,n);
 float fres=pow(1.-abs(dot(n,view)),2.2);
 vec3 silver=vec3(.40,.54,.83),blue=vec3(.012,.10,.48);
 vec3 base=mix(silver,blue,vBlue);
 float key=max(0.,dot(n,normalize(vec3(-.65,.85,1.))));
 float rim=max(0.,dot(n,normalize(vec3(.9,-.5,.2))));
 float band=pow(max(0.,sin(8.*r.x+4.*r.y+uTime*.65)),12.);
 float sweep=pow(max(0.,cos(3.8*vPosition.x+2.7*vPosition.y-uTime*.8)),18.);
 float spectral=.5+.5*sin(6.*r.y+uTime*.3);
 vec3 tint=mix(vec3(.25,.82,1.),vec3(.73,.44,1.),spectral);
 float pointer=pow(max(0.,dot(n,normalize(vec3(uPointer.x,uPointer.y,1.)))),16.);
 float facet=abs(fract(vPosition.x*.88+vPosition.y*.71+.21)-.5);
 float plane=smoothstep(.12,.48,facet);
 float reflected=pow(max(0.,cos(vPosition.x*4.1-vPosition.y*2.15+uTime*.38)),4.);
 vec3 c=base*(.20+.22*key+.22*plane)+tint*(.38*rim+.85*fres+.32*band)+vec3(.87,.95,1.)*(.27*sweep+.14*pointer+.35*reflected);
 c+=tint*.22*(1.-plane);
 c+=vec3(.22,.45,.75)*pow(max(0.,r.y),3.);
 gl_FragColor=vec4(clamp(c,0.,1.),1.);
}`;
export async function mountDiamond(canvas,{signal}={}){
 const reduce=matchMedia('(prefers-reduced-motion: reduce)'),eco=matchMedia('(forced-colors: active)');
 if(reduce.matches||eco.matches||navigator.connection?.saveData)return ()=>{};
 let gl;
 try{gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false,powerPreference:'low-power'});}catch{return ()=>{};}
 if(!gl)return ()=>{};
 const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){gl.deleteShader(s);throw Error('shader unavailable');}return s;};
 let program,buffer,vs,fs,frame=0,active=true,visible=true,resize,intersection;
 let pointer=[0,0],angle=[-.025,.11],last=0;
 const remove=()=>{if(!active)return;active=false;cancelAnimationFrame(frame);resize?.disconnect();intersection?.disconnect();window.removeEventListener('pointermove',move);document.removeEventListener('visibilitychange',visibility);reduce.removeEventListener?.('change',preference);eco.removeEventListener?.('change',preference);canvas.removeEventListener('webglcontextlost',lost);signal?.removeEventListener('abort',remove);canvas.dataset.ready='false';if(buffer)gl.deleteBuffer(buffer);if(program)gl.deleteProgram(program);if(vs)gl.deleteShader(vs);if(fs)gl.deleteShader(fs);};
 const move=e=>{if(e.pointerType==='mouse'){pointer=[Math.max(-1,Math.min(1,2*e.clientX/innerWidth-1)),Math.max(-1,Math.min(1,1-2*e.clientY/innerHeight))];}};
 const visibility=()=>{if(document.hidden)cancelAnimationFrame(frame);else if(active&&visible){cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);}};
 const preference=()=>{if(reduce.matches||eco.matches)remove();};
 const lost=e=>{e.preventDefault();remove();};
 let count=0,uAngle,uAspect,uTime,uPointer;
 function draw(now){
   if(!active||!visible||document.hidden)return;
   frame=requestAnimationFrame(draw);
   if(now-last<32)return;last=now;
   const target=[-.03+pointer[1]*.11,.12+pointer[0]*.22+Math.sin(now*.00044)*.10];
   angle=angle.map((a,i)=>a+(target[i]-a)*.09);
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   gl.uniform2fv(uAngle,angle);gl.uniform2fv(uPointer,pointer);gl.uniform1f(uTime,now/1000);
   gl.uniform2f(uAspect,Math.min(1,canvas.height/canvas.width),Math.min(1,canvas.width/canvas.height));
   gl.drawArrays(gl.TRIANGLES,0,count);
   canvas.dataset.ready='true';
 }
 try{
   const response=await fetch(new URL('./aura-diamond.mesh.bin',import.meta.url),{signal,cache:'force-cache'});
   if(!response.ok)throw Error('mesh');const mesh=new Float32Array(await response.arrayBuffer());
   if(signal?.aborted||mesh.length<21||mesh.length%21||mesh.length>1000000)return remove;
   count=mesh.length/7;program=gl.createProgram();vs=compile(gl.VERTEX_SHADER,vertex);fs=compile(gl.FRAGMENT_SHADER,fragment);
   gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('link');
   gl.useProgram(program);buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);
   for(const [name,size,offset] of [['aPosition',3,0],['aNormal',3,12],['aBlue',1,24]]){const p=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,size,gl.FLOAT,false,28,offset);}
   uAngle=gl.getUniformLocation(program,'uAngle');uAspect=gl.getUniformLocation(program,'uAspect');uTime=gl.getUniformLocation(program,'uTime');uPointer=gl.getUniformLocation(program,'uPointer');
   gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
   const fit=()=>{const box=canvas.getBoundingClientRect();const d=Math.min(devicePixelRatio||1,1.6,1000/Math.max(box.width,box.height,1));canvas.width=Math.max(1,Math.round(box.width*d));canvas.height=Math.max(1,Math.round(box.height*d));gl.viewport(0,0,canvas.width,canvas.height);};
   resize=new ResizeObserver(fit);resize.observe(canvas);fit();
   intersection=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;cancelAnimationFrame(frame);if(visible&&!document.hidden&&active)frame=requestAnimationFrame(draw);});intersection.observe(canvas);
   canvas.addEventListener('webglcontextlost',lost);window.addEventListener('pointermove',move,{passive:true});document.addEventListener('visibilitychange',visibility);reduce.addEventListener?.('change',preference);eco.addEventListener?.('change',preference);signal?.addEventListener('abort',remove,{once:true});
   if(signal?.aborted)remove();else frame=requestAnimationFrame(draw);
 }catch{remove();}
 return remove;
}

if(typeof window!=='undefined')window.sysoneMountDiamond=mountDiamond;
