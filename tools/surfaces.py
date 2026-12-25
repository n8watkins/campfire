"""Tileable bark, cut wood, charred wood, rock and canvas. Pure numpy height fields -> colour + normal + height. usage: surfaces.py <out>"""
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import types
b=types.ModuleType('bpy'); sys.modules.setdefault('bpy',b)
from blib import tnoise,tworley,srgb,lin
out=sys.argv[1]; which=sys.argv[2:] or ['bark','rock','wood','char','cloth','endgrain','leather']
def nrm(h,k): 
    gx=(np.roll(h,-1,1)-np.roll(h,1,1))*k; gy=(np.roll(h,-1,0)-np.roll(h,1,0))*k; n=np.dstack([-gx,gy,np.ones_like(h)]); return n/np.linalg.norm(n,axis=-1,keepdims=True)
def warp(a,dx,dy):
    n=a.shape[0]; y,x=np.mgrid[0:n,0:a.shape[1]].astype(np.float32); x=(x+dx)%a.shape[1]; y=(y+dy)%n; x0=np.floor(x).astype(int);y0=np.floor(y).astype(int); fx=x-x0;fy=y-y0; x0%=a.shape[1]; y0%=n; x1=(x0+1)%a.shape[1];y1=(y0+1)%n
    return a[y0,x0]*(1-fx)*(1-fy)+a[y0,x1]*fx*(1-fy)+a[y1,x0]*(1-fx)*fy+a[y1,x1]*fx*fy
def blur(a,s):
    f=np.fft.rfft2(a); ky=np.fft.fftfreq(a.shape[0])[:,None]; kx=np.fft.rfftfreq(a.shape[1])[None]; return np.fft.irfft2(f*np.exp(-2*(np.pi*s)**2*(kx**2+ky**2)),a.shape).astype(np.float32)
def aniso(n,fx,fy,seed,oct=4,g=.55):
    r=np.random.default_rng(seed); o=np.zeros((n,n),np.float32); a=1;t=0
    for k in range(oct):
        w,h=int(fx*2**k),int(fy*2**k)
        if max(w,h)>=n: break
        G=r.random((h,w),np.float32); x=np.arange(n)*w/n;y=np.arange(n)*h/n; i=x.astype(int);j=y.astype(int); u=x-i;v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v)
        A=G[np.ix_(j%h,i%w)]*(1-u)+G[np.ix_(j%h,(i+1)%w)]*u; B=G[np.ix_((j+1)%h,i%w)]*(1-u)+G[np.ix_((j+1)%h,(i+1)%w)]*u; o+=a*(A*(1-v)[:,None]+B*v[:,None]); t+=a; a*=g
    return o/t
def cav(h,s): d=h-blur(h,s); return np.clip(.5+d/(d.std()*4+1e-6),0,1)
def save(nm,c,h,k,ao=None):
    n=nrm(h,k); Image.fromarray((srgb(c)*255+.5).clip(0,255).astype(np.uint8)).save(f'{out}/{nm}_c.png'); hh=(h-h.min())/(np.ptp(h)+1e-6)
    Image.fromarray((np.dstack([n[...,0]*.5+.5,n[...,1]*.5+.5,hh])*255+.5).clip(0,255).astype(np.uint8)).save(f'{out}/{nm}_n.png')
    L=np.array([.6,.35,.6]);L/=np.linalg.norm(L); pv=c*(np.clip(n@L,0,1)*2+.2)[...,None]*[1.2,.95,.7]; PV.append((nm,(srgb(pv)*255).clip(0,255).astype(np.uint8)))
PV=[]
def mix(a,b,t): t=t[...,None]; return a*(1-t)+b*t
for w in which:
    if w=='bark':   # old pine: long plates split by deep cracks, each plate flaking in thin layers
        n=1024; rx=(tnoise(n,5,3,5)-.5); ry=(tnoise(n,6,4,5)-.5); fx=(tnoise(n,26,11,4)-.5); fy=(tnoise(n,24,12,4)-.5); sm=lambda t:t*t*(3-2*t)
        def cells(cx,cy,sd,k):   # stretched, tileable cell pattern: gap between plates, and a number for each plate
            r=np.random.default_rng(sd); J=r.random((cy,cx,2))*.86+.07; I=r.random((cy,cx)).astype(np.float32); y,x=np.mgrid[0:n,0:n].astype(np.float32)/n; u=(x+rx*.10*k+fx*.030*k)*cx; v=(y+ry*.16*k+fy*.040*k)*cy; iu=np.floor(u).astype(int); iv=np.floor(v).astype(int); F1=np.full((n,n),9.,np.float32); F2=F1.copy(); ID=np.zeros((n,n),np.float32)
            for dy in(-1,0,1):
                for dx in(-1,0,1):
                    a=(iv+dy)%cy; c=(iu+dx)%cx; d=np.hypot(iu+dx+J[a,c,0]-u,(iv+dy+J[a,c,1]-v)*.92); F2=np.where(d<F1,F1,np.minimum(F2,d)); ID=np.where(d<F1,I[a,c],ID); F1=np.minimum(F1,d)
            return F2-F1,ID
        g1,id1=cells(15,3,21,1.15); g2,id2=cells(30,7,22,.9); g3,_=cells(58,14,23,.6); keep=np.clip((tnoise(n,5,41,4)-.34)*4,0,1); keep2=np.clip((tnoise(n,8,25,4)-.42)*5,0,1); wd=.10+.22*tnoise(n,9,42,3)
        plate=1-(1-sm(np.clip(g1/wd,0,1)))*(.35+.65*keep); crack=1-(1-sm(np.clip(g2/.17,0,1)))*keep2; fine=sm(np.clip(g3/.22,0,1)); fur=warp(aniso(n,38,5,33,4,.6),rx*60+fx*40,ry*60); furrow=sm(np.clip(np.abs(fur-.5)*2/.22,0,1))
        lay=tnoise(n,8,31,6,.6)*.45+aniso(n,24,6,32,5,.6)*.55; q=lay*10+id1*3; steps=(np.floor(q)+np.clip((q%1)*3,0,1))/10-id1*.3; fib=aniso(n,150,18,5,4,.65)
        h=(plate*(.60+.16*id1)+crack*.17*plate+furrow*.15*plate+plate*(steps-.4)*.80+(fine-1)*.05*plate+fib*.12+tnoise(n,190,7,2)*.05).astype(np.float32); c0=cav(h,10)
        base=mix(lin('54453a')[None,None],lin('76655a')[None,None],np.clip(id1*.45+lay*1.1-.35,0,1)); base=mix(base,lin('7d5b49')[None,None],np.clip((tnoise(n,7,29,5)-.52)*5,0,1)*.45); base=mix(base,lin('948b7f')[None,None],np.clip((steps-.42)*4,0,1)*.42); base=mix(base,lin('717a5c')[None,None],np.clip((tnoise(n,5,8,6)-.60)*8,0,1)*.45)
        c=base*(.36+.64*plate)[...,None]*(.72+.28*crack)[...,None]*(.80+.20*furrow)[...,None]*(.50+.68*c0)[...,None]*(.78+.44*fib)[...,None]; save('bark',c,h,12)
    if w=='rock':
        n=1024; h=np.zeros((n,n),np.float32); wx=(tnoise(n,5,31,5)-.5)*120; wy=(tnoise(n,5,32,5)-.5)*120
        F1,F2,_=tworley(n,6,33); cr=warp(np.clip((F2-F1)/.08,0,1),wx,wy); big=tnoise(n,3,34,7,.55); r=1-np.abs(tnoise(n,7,35,6,.55)*2-1); h=big*.9+r*.35-(1-cr)*.10*(tnoise(n,3,30,2)>.48)+tnoise(n,150,36,2,.6)*.035
        m1=tnoise(n,170,37,2); m2=tnoise(n,140,38,2); c=lin('6e6860')[None,None]*(.6+.8*big[...,None]); c=mix(c,lin('a39a8c')[None,None],np.clip((m1-.6)*7,0,1)*.65); c=mix(c,lin('2b2826')[None,None],np.clip((m2-.62)*8,0,1)*.7); c=mix(c,lin('6f7352')[None,None],np.clip((tnoise(n,5,39,6)-.60)*9,0,1)*.6); c=mix(c,lin('9ba08c')[None,None],np.clip((tnoise(n,9,40,6)-.66)*14,0,1)*.6)
        save('rock',c*(.55+.7*cav(h,8))[...,None],h,30)
    if w=='wood':   # sawn / split plank grain running along y
        n=1024; wx=(aniso(n,3,2,41,4)-.5)*150; x=np.arange(n)[None].repeat(n,0)/n; ring=.5+.5*np.sin(2*np.pi*(x*22+warp(aniso(n,2,1,42,3),wx*0,wx*0)*3.0)); fib=aniso(n,190,6,43,3,.6); ring=np.clip(ring,0,1)**1.6
        kn=np.zeros((n,n)); h=(.5*ring+.6*fib+aniso(n,40,3,44,3)*.5).astype(np.float32); crk=np.clip((aniso(n,26,2,45,4)-.70)*14,0,1)
        c=mix(lin('a47c50')[None,None],lin('6f4a2a')[None,None],ring*.28+.12); c=c*(.78+.36*fib)[...,None]*(.75+.45*aniso(n,8,2,46,3))[...,None]; c=c*(1-.75*crk)[...,None]; save('wood',c,h-crk*.7,10)
    if w=='char':   # burnt log: alligatored charcoal blocks, ash in the high spots; blue height drives the ember glow
        n=1024; wx=(tnoise(n,6,51,4)-.5)*70; wy=(tnoise(n,6,52,4)-.5)*50; F1,F2,_=tworley(n,1,53,sx=13,sy=9); e=warp(F2-F1,wx,wy); F1b,F2b,_=tworley(n,1,54,sx=34,sy=22); e2=warp(F2b-F1b,wx*.7,wy*.7)
        blk=np.clip(e/.22,0,1)**.6; sm=np.clip(e2/.2,0,1)**.6; h=blk*.8+sm*.22+tnoise(n,40,55,4)*.18; ash=np.clip((tnoise(n,7,56,6)+.25*blk-.72)*5,0,1)
        c=lin('15120f')[None,None]*(.5+1.0*sm[...,None])*(.7+.6*tnoise(n,60,57,3))[...,None]; c=mix(c,lin('9d958b')[None,None],ash*.75*blk); save('char',c,h.astype(np.float32),26)
    if w=='cloth':  # plain-weave canvas
        n=512; y,x=np.mgrid[0:n,0:n]/n; f=64; a=np.abs(np.sin(np.pi*x*f)); b_=np.abs(np.sin(np.pi*y*f)); ck=((np.floor(x*f)+np.floor(y*f))%2); h=np.where(ck>0,a**.6*(.75+.25*b_),b_**.6*(.75+.25*a)); th=aniso(n,64,4,61,2)*ck+aniso(n,4,64,62,2)*(1-ck); h=(h+th*.35).astype(np.float32)
        c=np.ones((n,n,3))*.72*(.62+.28*h[...,None]+.28*th[...,None])*(.86+.28*tnoise(n,5,63,4))[...,None]; save('cloth',c,h,3.2)
    if w=='endgrain':  # not tileable: one log end, rings plus radial checks
        n=512; y,x=(np.mgrid[0:n,0:n]/n-.5)*2; r=np.hypot(x,y); a=np.arctan2(y,x); wob=(tnoise(n,4,71,4)-.5)*.16; rr=r+wob; ring=.5+.5*np.sin(rr*2*np.pi*19+tnoise(n,3,72,3)*5); R=np.random.default_rng(3); ck=np.zeros((n,n))
        for _ in range(11): a0=R.uniform(-3.14,3.14); L=R.uniform(.3,.95); d=np.abs(np.angle(np.exp(1j*(a-a0-(tnoise(n,6,73,3)-.5)*.35)))); ck=np.maximum(ck,np.clip(1-d*r/.012,0,1)*np.clip((L-np.abs(r-.55))*6,0,1)*(r>.08))
        c=mix(lin('b98d5c')[None,None],lin('7d5532')[None,None],ring**2*.7); c=mix(c,lin('6b4526')[None,None],np.clip((.42-rr)*4,0,1)*.45); c*=(.7+.5*tnoise(n,120,74,2))[...,None]; c=c*(1-.8*ck)[...,None]; bk=np.clip((rr-.90)*18,0,1); c=mix(c,lin('3b281b')[None,None],bk); h=(.4*ring+.25*tnoise(n,130,75,2)-ck*1.4+bk*.6).astype(np.float32); save('endgrain',c,h,6)
S=Image.new('RGB',(560*4,560*2))
for i,(nm,p) in enumerate(PV): S.paste(Image.fromarray(p).resize((550,550),Image.LANCZOS),((i%4)*560,(i//4)*560))
S.save(f'{out}/surfaces_preview.jpg',quality=88); print([n for n,_ in PV])
