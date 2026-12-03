"""Render the original Project One ident. Needs Pillow, numpy, FFmpeg and Inkscape."""
from pathlib import Path
import math, subprocess, tempfile, wave
from PIL import Image, ImageDraw, ImageFont
import numpy as np

root = Path(__file__).resolve().parents[2] / 'public/project-one/assets'
duration, fps = 3.6, 30
white, blue = (246, 248, 249), (0, 116, 227)
def ease(x):
    t = max(0, min(1, x))
    return t*t*(3-2*t)
def track(t, start, length):
    return ease((t-start)/length)
def lerp(a,b,t):
    return tuple(round(x+(y-x)*t) for x,y in zip(a,b))
def sound(target):
    sr=48000; time=np.arange(round(sr*duration))/sr; out=np.zeros((len(time),2))
    for start,note,volume,pan in [(0.27,164.81,.14,-.16),(.69,246.94,.13,.18),(1.11,369.99,.12,-.06),(1.24,493.88,.06,.12)]:
        t=np.maximum(time-start,0.)
        env=(1-np.exp(-t*15))*np.exp(-t*2.3)*(time>=start)
        wavelet=(np.sin(2*np.pi*note*t)+.24*np.sin(2*np.pi*note*2*t)*np.exp(-t*2)+.09*np.sin(2*np.pi*note*3.001*t))*env*volume
        out[:,0]+=wavelet*(1-pan);out[:,1]+=wavelet*(1+pan)
    fade=np.clip((duration-time)/.45,0,1)
    with wave.open(str(target),'wb') as f:
        f.setparams((2,2,sr,0,'NONE','')); f.writeframes(np.int16(np.clip(out*fade[:,None],-1,1)*32767).tobytes())
with tempfile.TemporaryDirectory() as tmp:
    tmp=Path(tmp)
    subprocess.run(['inkscape',str(root/'brand/symbol.svg'),'-w','440','--export-filename='+str(tmp/'symbol.png')],check=True,stderr=subprocess.DEVNULL)
    mark=Image.open(tmp/'symbol.png').convert('RGBA')
    wav=root/'startup/arrival.wav'; sound(wav)
    font=ImageFont.truetype('DejaVuSans-Bold.ttf',72)
    small=ImageFont.truetype('DejaVuSans.ttf',17)
    bg=(4,8,14);W,H=1920,1080
    video=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(fps),'-i','-','-i',str(wav),'-c:v','libx264','-preset','fast','-crf','19','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart',str(root/'startup/arc.mp4')],stdin=subprocess.PIPE)
    for k in range(round(duration*fps)):
        t=k/fps; frame=Image.new('RGB',(W,H),bg); pen=ImageDraw.Draw(frame); cx,cy=W//2,466
        reveal=track(t,.35,1.12); travel=track(t,.12,1.36)
        guide=(1-track(t,1.1,.8))*track(t,0,.28)
        for r,angle,col,sign in [(216,-90,blue,1),(225,88,(114,164,204),-1)]:
            a=angle+sign*110*travel; b=a+sign*max(1,193*(1-travel)+8)
            bounds=(cx-r,cy-r,cx+r,cy+r)
            pen.arc(bounds,min(a,b),max(a,b),fill=lerp(bg,col,guide),width=2)
        mw=round(282+34*(1-reveal)); im=mark.resize((mw,round(mark.height*mw/mark.width)),Image.Resampling.LANCZOS)
        arr=np.asarray(im.getchannel('A'),dtype=float); sweep=(reveal*1.45-(np.arange(im.width)/im.width)*.42)*4
        mask=Image.fromarray(np.uint8(arr*np.clip(sweep,0,1)[None,:]))
        frame.paste(im,(cx-im.width//2,round(cy-im.height//2+12*(1-reveal))),mask)
        word=track(t,1.02,.7); pen.text((cx,round(658+8*(1-word))),'S Y S O N E',font=font,anchor='mm',fill=lerp(bg,white,word))
        sub=track(t,1.38,.65); pen.text((cx,725),'P R O J E C T   O N E',font=small,anchor='mm',fill=lerp(bg,(162,184,206),sub))
        fade=track(t,3.14,.46)
        if fade: frame=Image.blend(frame,Image.new('RGB',(W,H),bg),fade)
        video.stdin.write(frame.tobytes())
    video.stdin.close()
    if video.wait(): raise RuntimeError('FFmpeg encoding failed')
