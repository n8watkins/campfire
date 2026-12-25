"""Forest-floor and packed-dirt ground, modelled in 3D and shot from above. usage: ground.py <out> <floor|dirt|shore> [res]"""
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from blib import *
from PIL import Image
out,kind=sys.argv[1:3]; RES=int(sys.argv[3]) if len(sys.argv)>3 else 2048
S=2.0; s=reset(); R=np.random.default_rng({'floor':5,'dirt':9,'shore':13}[kind])
N=640; g=tnoise(N,3,1,6,.55); g2=tnoise(N,24,2,4,.6); amp={'floor':.05,'dirt':.022,'shore':.03}[kind]
H=(g-.5)*amp+(g2-.5)*{'floor':.012,'dirt':.007,'shore':.008}[kind]
if kind=='dirt':
    F1,F2,_=tworley(N,26,3); H-=np.clip(.10-(F2-F1),0,1)*.02*(tnoise(N,4,8,2)>.52)
def hat(x,y):
    u=((x/S+.5)%1)*N; v=((y/S+.5)%1)*N; return H[(v.astype(int))%N,(u.astype(int))%N]
# soil sheet (one tile plus margin)
M=N+121; ii=np.arange(-60,N+61); X,Y=np.meshgrid(ii/N*S-S/2,ii/N*S-S/2); Z=H[np.ix_(ii%N,ii%N)]
c1=tnoise(N,5,21,5); c2=tnoise(N,60,22,3); c3=tnoise(N,2,23,3)
if kind=='floor': base=lin('2e2117')[None,None]*(.55+.9*c1[...,None])+lin('4a3a26')*(c2[...,None]**3)*.7; moss=np.clip((c3-.56)*7,0,1)[...,None]; base=base*(1-moss)+moss*lin('33421d')*(.5+c2[...,None])
elif kind=='dirt': base=lin('5a4632')[None,None]*(.55+.75*c1[...,None])*(.75+.5*c2[...,None]); ash=np.clip((c3-.6)*6,0,1)[...,None]*.35; base=base*(1-ash)+ash*lin('6d675f')
else: base=lin('453e34')[None,None]*(.6+.7*c1[...,None])*(.7+.6*c2[...,None])
C=base[np.ix_(ii%N,ii%N)].reshape(-1,3); q=np.arange(M*M).reshape(M,M); F=np.stack([q[:-1,:-1],q[:-1,1:],q[1:,1:],q[1:,:-1]],-1).reshape(-1,4)
mesh('soil',np.stack([X,Y,Z],-1).reshape(-1,3),F,C)
sp=Soup()
def wrap(V,F,C,r=.2):
    """add with wrapped copies so the tile is seamless"""
    c=V.mean(0); xs=[0]+([S] if c[0]<-S/2+r else [])+([-S] if c[0]>S/2-r else []); ys=[0]+([S] if c[1]<-S/2+r else [])+([-S] if c[1]>S/2-r else [])
    for dx in xs:
        for dy in ys: sp.add(V+np.array([dx,dy,0]),F,C)
def needle(L,w,k=6):
    t=np.linspace(0,1,k); a=R.uniform(0,2*np.pi); b=R.normal(0,.9); th=a+b*t; dx=np.cos(th);dy=np.sin(th)
    p=np.stack([np.cumsum(dx),np.cumsum(dy)],1)*L/k; p-=p[0]; return p,th
NEED=[lin(x) for x in ('8a5a2e','74481f','9c7242','5d3b20','a98455','6b5233','4b3524','b08d5e')]; GREEN=[lin('4d5f27'),lin('3c5024')]
def needles(n,dens,zmax,green=.03):
    for i in range(n):
        x,y=R.uniform(-S/2,S/2,2)
        if R.random()>dens(x,y): continue
        L=R.uniform(.035,.085); w=R.uniform(.0007,.0012); lift=R.uniform(0,zmax); tilt=R.normal(0,.09); cc=(GREEN if R.random()<green else NEED); col=cc[R.integers(len(cc))]*R.uniform(.55,1.25)
        p0,th0=needle(L,w)
        for f in range(2 if R.random()<.75 else 1):
            p,th=p0*R.uniform(.92,1),th0
            if f: a=R.choice([-1,1])*R.uniform(.05,.3); p=p@np.array([[np.cos(a),np.sin(a)],[-np.sin(a),np.cos(a)]]); th=th+a
            k=len(p); nx=np.stack([-np.sin(th),np.cos(th)],1); px=p+[x,y]; z=hat(px[:,0],px[:,1]).max()*.6+hat(px[:,0],px[:,1])*.4+lift+tilt*np.linspace(-.5,.5,k)*L+.001
            wv=(w*np.array([.6]+[1]*(k-2)+[.25]))[:,None]
            V=np.vstack([np.c_[px-nx*wv,z],np.c_[px,z+w*1.1],np.c_[px+nx*wv,z]]); 
            F=[(a_,a_+1,b_+1) for a_ in range(0)] if 0 else []
            for a_ in range(k-1):
                for r in (0,k): F+=[(r+a_,r+a_+1,r+k+a_+1),(r+a_,r+k+a_+1,r+k+a_)]
            shade=np.linspace(.8,1.15,k); wrap(V,F,np.tile(col*shade[:,None],(3,1)),.1)
def twig(L,r0,col):
    k=9; a=R.uniform(0,2*np.pi); d=np.array([np.cos(a),np.sin(a)]); t=np.linspace(-.5,.5,k); off=np.cumsum(R.normal(0,.05,k))*L*.35; off-=off.mean()
    p=np.outer(t*L,d)+np.outer(off,[-d[1],d[0]])+R.uniform(-S/2,S/2,2); z=hat(p[:,0],p[:,1]); z=np.maximum(z,np.linspace(z[0],z[-1],k))+r0*.7
    rr=r0*np.linspace(1,.45,k)*R.uniform(.85,1.15,k); V,F=tube(np.c_[p,z],rr,7); wrap(V,F,col*np.repeat(R.uniform(.7,1.2,k),7)[:,None],L)
    if L>.12:
        for _ in range(R.integers(1,4)):
            i=R.integers(1,k-2); a2=a+R.choice([-1,1])*R.uniform(.5,1.1); l=L*R.uniform(.12,.35); q_=p[i]+np.outer(np.linspace(0,l,5),[np.cos(a2),np.sin(a2)]); V,F=tube(np.c_[q_,z[i]+np.linspace(0,.01,5)],r0*.5*np.linspace(1,.4,5),5); wrap(V,F,col*.9,L)
import mathutils
def ico(sub):
    import bmesh; bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=sub,radius=1); V=np.array([v.co[:] for v in bm.verts]); F=np.array([[v.index for v in f.verts] for f in bm.faces]); bm.free(); return V,F
I2=ico(2); I3=ico(3)
def pebble(r,col,sink=.35):
    V,F=(I3 if r>.012 else I2); V=V.copy(); D=np.zeros(len(V))
    for _ in range(4): a=R.normal(size=3); a/=np.linalg.norm(a); D+=np.sin(V@a*R.uniform(1.2,3.2)+R.uniform(0,6))*.09
    for _ in range(5): a=R.normal(size=3); a/=np.linalg.norm(a); d=R.uniform(.62,.95); e=V@a; V-=np.outer(np.maximum(e-d,0),a)
    V*=(1+D)[:,None]; V*=np.array([1,R.uniform(.65,1),R.uniform(.45,.75)]); a=R.uniform(0,6.28); V[:,:2]=V[:,:2]@np.array([[np.cos(a),-np.sin(a)],[np.sin(a),np.cos(a)]])
    x,y=R.uniform(-S/2,S/2,2); V=V*r+[x,y,hat(np.array([x]),np.array([y]))[0]+r*(.5-sink)]
    sp_=col*(.8+.4*R.random((len(V),1)))*(1+.25*np.sin(V[:,:1]*900+R.uniform(0,6))); wrap(V,F,sp_,r*2)
def cone(L,col):
    # scales on a golden-angle spiral
    x,y=R.uniform(-S/2+.1,S/2-.1,2); A=R.normal(size=3)*[1,1,.25]; A/=np.linalg.norm(A); U=np.cross(A,[0,0,1]); U/=np.linalg.norm(U); W=np.cross(A,U); z=hat(np.array([x]),np.array([y]))[0]+L*.26
    for i in range(90):
        t=i/90; r=L*.30*np.sin(np.pi*(.12+.86*t)**.8)+.002; th=i*2.39996; d=np.cos(th)*U+np.sin(th)*W; c=np.array([x,y,z])+A*(t-.5)*L; e=np.cross(A,d); s_=L*.13*(1-.5*t)
        tip=c+d*(r+s_*.8)+A*s_*.5; root=c+d*r*.4; V=np.array([root-e*s_*.35,root+e*s_*.35,tip-e*s_*.55-A*.002,tip+e*s_*.55-A*.002,tip+d*s_*.18+A*s_*.12]); wrap(V,[(0,1,3),(0,3,2),(2,3,4)],col*np.array([.35,.35,.95,.95,1.35])[:,None]*R.uniform(.8,1.2),.1)
def leaf(col,L):
    x,y=R.uniform(-S/2,S/2,2); a=R.uniform(0,6.28); k=8; t=np.linspace(0,1,k); w=np.sin(np.pi*t**.75)*L*.36; curl=R.uniform(.1,.5); z0=hat(np.array([x]),np.array([y]))[0]+.006
    V=[];
    for i in range(k):
        for sd,h in((-1,1),(0,0),(1,1)): V.append([t[i]*L-L/2,sd*w[i],h*w[i]*curl+.012*np.sin(t[i]*5)*curl])
    V=np.array(V); ca,sa=np.cos(a),np.sin(a); V[:,:2]=V[:,:2]@np.array([[ca,sa],[-sa,ca]]); V+=[x,y,z0]; F=[]
    for i in range(k-1):
        for j in(0,1): b=i*3+j; F+=[(b,b+1,b+4),(b,b+4,b+3)]
    wrap(V,F,col*np.tile([.9,.55,.9],k)[:,None]*R.uniform(.7,1.2),.1)
d1=tnoise(N,4,31,3)
def dens(lo,hi,fl=.04): return lambda x,y: np.clip((d1[int((y/S+.5)*N)%N,int((x/S+.5)*N)%N]-lo)/(hi-lo),fl,1)
ST=[lin(x) for x in('6f6a62','8b8378','58534d','7c6a57','96897a','4a4744')]; TW=[lin(x) for x in('5b4633','7a6a58','3f3024','8c7d6b')]
t0=time.time()
def crumbs(n,col,a,b):
    for _ in range(n): pebble(R.uniform(a,b),col*R.uniform(.45,1.35),.25)
def mossy(n):
    # tiny curved blades wherever the moss mask is on
    for _ in range(n):
        x,y=R.uniform(-S/2,S/2,2); m=np.clip((c3[int((y/S+.5)*N)%N,int((x/S+.5)*N)%N]-.52)*6,0,1)
        if R.random()>m: continue
        z=hat(np.array([x]),np.array([y]))[0]; col=[lin('4f6628'),lin('3b4f1e'),lin('6b7a34'),lin('2f421a')][R.integers(4)]*R.uniform(.6,1.4)
        for _ in range(7):
            a=R.uniform(0,6.28); l=R.uniform(.006,.016); d=np.array([np.cos(a),np.sin(a)]); q=np.array([-d[1],d[0]])*.0011; b=np.array([x,y])+R.normal(0,.004,2)
            wrap(np.array([[*(b-q),z],[*(b+q),z],[*(b+d*l*.6-q*.8),z+l*.55],[*(b+d*l*.6+q*.8),z+l*.55],[*(b+d*l),z+l*.5]]),[(0,1,3),(0,3,2),(2,3,4)],col*np.array([.5,.5,1,1,1.3])[:,None],.03)
if kind=='floor':
    crumbs(4200,lin('3a2a1c'),.0012,.0042); mossy(14000); needles(17000,dens(.22,.5,.16),.012); [pebble(R.uniform(.004,.013),ST[R.integers(6)]) for _ in range(90)]; [pebble(R.uniform(.018,.035),ST[R.integers(6)],.55) for _ in range(7)]
    [twig(R.uniform(.04,.16),R.uniform(.0014,.0035),TW[R.integers(4)]) for _ in range(120)]; [twig(R.uniform(.2,.5),R.uniform(.004,.008),TW[R.integers(4)]) for _ in range(9)]
    [cone(R.uniform(.045,.07),lin('6a452a')) for _ in range(9)]; [leaf([lin('9a6b2c'),lin('7a4a22'),lin('b08a3e')][R.integers(3)],R.uniform(.03,.055)) for _ in range(34)]
    needles(5200,dens(.35,.65),.02,.02)
elif kind=='dirt':
    crumbs(5200,lin('57432f'),.0011,.0036)
    needles(1500,dens(.45,.8),.003,.01); [pebble(R.uniform(.002,.006),ST[R.integers(6)]*R.uniform(.6,1.1)) for _ in range(1500)]; [pebble(R.uniform(.008,.02),ST[R.integers(6)],.6) for _ in range(75)]
    [twig(R.uniform(.03,.1),R.uniform(.001,.0025),TW[R.integers(4)]) for _ in range(55)]; [pebble(R.uniform(.003,.009),lin('0f0d0c')) for _ in range(110)]
else:
    crumbs(2500,lin('4a4238'),.0012,.003)
    [pebble(R.uniform(.004,.012),ST[R.integers(6)]*R.uniform(.6,1.2),.3) for _ in range(4200)]; [pebble(R.uniform(.014,.04),ST[R.integers(6)]*R.uniform(.7,1.15),.45) for _ in range(420)]
    [twig(R.uniform(.05,.2),R.uniform(.002,.005),TW[R.integers(4)]*1.3) for _ in range(12)]
sp.obj('bits'); print('built',sp.n,'verts %.1fs'%(time.time()-t0),flush=True)
ortho(S); tmp=out+'/_'+kind
col=shoot(tmp+'c','col',RES,spp=8); nrm=shoot(tmp+'n','nrm',RES,spp=8); ao=shoot(tmp+'a','ao',RES//2,spp=6,ao_dist=.05,ao_samples=6); z=shoot(tmp+'z','z',RES,spp=4)
n=nrm[...,:3]*2-1; n/=np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1e-6)
a=np.repeat(np.repeat(ao[...,0],2,0),2,1); h=z[...,2]; h=np.clip((h-np.percentile(h,.5))/(np.percentile(h,99.7)-np.percentile(h,.5)),0,1)
Image.fromarray((srgb(col[...,:3]*(.35+.65*a[...,None]))*255+.5).astype(np.uint8)).save(f'{out}/{kind}_c.png')
Image.fromarray(np.dstack([(n[...,0]*.5+.5)*255+.5,(n[...,1]*.5+.5)*255+.5,h*255]).clip(0,255).astype(np.uint8)).save(f'{out}/{kind}_n.png')
Image.fromarray((a*255).clip(0,255).astype(np.uint8)).save(f'{out}/{kind}_a.png')
# quick lit preview, 2x2 to check the seams
L=np.array([.55,.25,.55]); L/=np.linalg.norm(L); lit=np.clip(n@L,0,1)*2.2+.25; pv=srgb(np.clip(col[...,:3]*a[...,None]*lit[...,None]*[1.25,.95,.65],0,1)); pv=np.tile(pv,(2,2,1))[RES//2:RES//2+RES,RES//2:RES//2+RES]
Image.fromarray((pv*255).astype(np.uint8)).resize((1100,1100),Image.LANCZOS).save(f'{out}/{kind}_preview.jpg',quality=88)
for f in os.listdir(out):
    if f.startswith('_'+kind): os.remove(out+'/'+f)
