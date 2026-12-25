"""Conifer boughs, ferns and grass modelled in 3D, shot front-on into an atlas (colour+alpha, normal+thickness). usage: branches.py <out> [res]"""
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from blib import *
from PIL import Image
out=sys.argv[1]; RES=int(sys.argv[2]) if len(sys.argv)>2 else 2048
s=reset(); R=np.random.default_rng(4)
# atlas cells in a 4x4 unit square (x,y,w,h). boughs are 2x1.
sp=Soup()
BR=lin('4a3526'); 
def rot(v,ax,a):
    ax=ax/np.linalg.norm(ax); return v*np.cos(a)+np.cross(ax,v)*np.sin(a)+ax*np.dot(ax,v)*(1-np.cos(a))
class Sheet:
    def __init__(s,ox,oy,sc): s.o=np.array([ox,oy,0]); s.s=sc
    def add(s,V,F,C): sp.add(np.asarray(V)*s.s+s.o,F,C)
def needles_on(sh,P,T,L,n,col,w=.0011,droop=.0,flat=.55):
    """needles around a twig polyline"""
    seg=len(P)-1
    for i in range(n):
        u=(i+R.random())/n*seg; j=min(int(u),seg-1); f=u-j; p=P[j]*(1-f)+P[j+1]*f; t=T[j]; 
        a=R.uniform(0,2*np.pi); up=np.array([0,0,1.]); b=np.cross(t,up); b/=np.linalg.norm(b)+1e-9; c=np.cross(b,t)
        side=np.cos(a)*b+np.sin(a)*c*flat; side/=np.linalg.norm(side)+1e-9; d=t*R.uniform(.35,.85)+side; d/=np.linalg.norm(d); l=L*R.uniform(.7,1.1)*(1-.35*u/seg); 
        q=np.cross(d,up+R.normal(0,.35,3)); q/=np.linalg.norm(q)+1e-9; mid=p+d*l*.55+np.array([0,-droop*l*.2,0]); tip=p+d*l+np.array([0,-droop*l*.6,0]); ww=w*R.uniform(.8,1.2); nrm=np.cross(d,q)*ww*.7
        cc=col[R.integers(len(col))]*R.uniform(.65,1.3); V=np.array([p-q*ww*.6,p+q*ww*.6,mid-q*ww,mid+q*ww,tip,p+nrm,mid+nrm]); sh.add(V,[(0,5,6),(0,6,2),(5,1,3),(5,3,6),(2,6,4),(6,3,4)],cc*np.array([.7,.7,1,1,1.25,.7,1])[:,None])
def poly(p0,d,L,k,bend,wob):
    P=[np.array(p0,float)]; d=np.array(d,float); d/=np.linalg.norm(d); st=L/(k-1)
    for i in range(k-1): d=d+np.array(bend)*st+R.normal(0,wob,3)*st; d/=np.linalg.norm(d); P.append(P[-1]+d*st)
    P=np.array(P); T=np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1,keepdims=True); return P,T
GR=[[lin(x) for x in('2f4a22','3d5a2a','27401f','4b6630')],[lin(x) for x in('2c4631','375540','223a2a','466a4a')],[lin(x) for x in('54582a','6b5a2e','3e4a24','7a5a30')]]
def bough(sh,L=1.9,cols=GR[0],n2=15,needle=.05,dens=1.0,hang=.25,spread=.8,dead=False):
    """a bough: main stem along +x with alternating side twigs, gently drooping"""
    P,T=poly((-.95,.06,0),(1,.10,0),L,26,(0,-.34*hang*2,0),.35); V,F=tube(P,np.linspace(.013,.002,26),6); sh.add(V,F,BR*np.linspace(.8,1.1,26).repeat(6)[:,None])
    if not dead: needles_on(sh,P[6:],T[6:],needle,int(260*dens),cols)
    for i in range(n2):
        u=.10+.86*i/n2+R.uniform(-.015,.015); j=int(u*25)
        for sd in(-1,1):
            if R.random()<.08: continue
            l=(1-u)**.62*spread*R.uniform(.38,.56)+.05; ang=R.uniform(.72,1.05); d=T[j]*np.cos(ang)+np.array([0,sd,0])*np.sin(ang)+np.array([0,0,R.uniform(-.35,.35)])
            p,t=poly(P[j],d,l,12,(.5,-.5*hang,0),.5); V,F=tube(p,np.linspace(.005,.0012,12),5); sh.add(V,F,BR)
            if not dead: needles_on(sh,p,t,needle,int(l*430*dens),cols)
            m=int(l*(9 if not dead else 5))
            for k in range(m):
                v=(k+.6)/(m+.4); jj=int(v*11); l2=l*(1-v)*.52*R.uniform(.7,1.1)+.02; sg=1 if k%2 else -1
                d2=t[jj]*.75+np.array([-t[jj][1],t[jj][0],0])*sg*.75+np.array([0,0,R.uniform(-.4,.4)]); p2,t2=poly(p[jj],d2,l2,7,(.3,-.4*hang,0),.6); V,F=tube(p2,np.linspace(.0022,.0008,7),4); sh.add(V,F,BR*1.1)
                if not dead: needles_on(sh,p2,t2,needle*.92,int(l2*430*dens)+4,cols)
def fern(sh,col):
    for f in range(1):
        P,T=poly((0,-.92,0),(.05,1,0),1.8,24,(.12,-.05,0),.12); V,F=tube(P,np.linspace(.008,.0015,24),5); sh.add(V,F,lin('5a5a2a'))
        for i in range(2,46):
            u=i/46; j=min(int(u*23),22); fr=u*23-j; b=P[j]*(1-fr)+P[j+1]*fr
            for sd in(-1,1):
                l=.78*np.sin(np.pi*(u*.86+.14)**.9)**.8*(1.02-u*.6)*R.uniform(.9,1.06); d=np.array([sd,.42,R.uniform(-.2,.2)]); p,t=poly(b,d,l,9,(0,-.55,0),.25)
                for k in range(1,17):
                    v=k/17; jj=min(int(v*8),7); c=p[jj]+(p[jj+1]-p[jj])*(v*8-jj); w=.036*(1-v)**.7+.006; n=np.array([-t[jj][1],t[jj][0],0])
                    for s2 in(-1,1):
                        tip=c+n*s2*w+t[jj]*w*.55; h=t[jj]*.0085; z=np.array([0,0,R.uniform(-.004,.006)]); q=(c+tip)/2
                        cc=col[R.integers(len(col))]*R.uniform(.7,1.25)*(.8+.4*v); sh.add([c-h*.7,c+h*.7,q+h*1.05+z,q-h*.9+z,tip],[(0,3,2),(0,2,1),(3,4,2)],cc*np.array([.75,.75,1,1,1.2])[:,None])
def grass(sh,col,n=70,wid=.0085,ht=1.75):
    for i in range(n):
        x=np.clip(R.normal(0,.20),-.4,.4); lean=np.clip(x*1.0+R.normal(0,.24),-.62,.62); P,T=poly((x*.5,-.96,R.uniform(-.05,.05)),(lean*.5,1,0),ht*R.uniform(.45,1),12,(lean*.55,-abs(lean)*.45,R.normal(0,.4)),.18)
        w=wid*R.uniform(.6,1.2)*np.linspace(1,.05,12)**.6; q=np.stack([-T[:,1],T[:,0],np.zeros(12)],1); q/=np.linalg.norm(q,axis=1,keepdims=True)+1e-9; tw=np.cos(np.linspace(0,R.uniform(0,2),12)); 
        V=np.vstack([P-q*w[:,None],P+np.c_[np.zeros((12,2)),w*.55*tw],P+q*w[:,None]]); F=[]
        for a in range(11):
            for r in(0,12): F+=[(r+a,r+a+1,r+13+a),(r+a,r+13+a,r+12+a)]
        cc=col[R.integers(len(col))]*R.uniform(.6,1.2); sh.add(V,F,np.tile(cc*np.linspace(.45,1.25,12)[:,None],(3,1)))
t0=time.time()
# layout: 4 wide x 4 tall. rows from the top: boughs (2x1 each) then fern / grass (1x1... scaled to 1x1 cells of 2 units)
bough(Sheet(-1,1.5,.98),1.9,GR[0],n2=18,needle=.062,spread=1.35,dens=1.5); bough(Sheet(1,1.5,.98),1.85,GR[1],n2=17,hang=.5,needle=.055,spread=1.3,dens=1.6)
bough(Sheet(-1,.5,.98),1.85,GR[0],n2=15,hang=.15,needle=.066,spread=1.15,dens=1.4); bough(Sheet(1,.5,.98),1.9,GR[2],n2=13,dead=True,spread=1.2)
FE=[lin(x) for x in('4a6a2a','5b7a34','3b5722')]; fern(Sheet(-1.5,-.5,.49),FE); fern(Sheet(-.5,-.5,.49),[lin(x) for x in('7a7232','8a6a30','5d6a2c')])
G1=[lin(x) for x in('5a6a30','6f7440','44582a','8a7f4e')]; grass(Sheet(.5,-.5,.49),G1); grass(Sheet(1.5,-.5,.49),[lin(x) for x in('9a8450','8a7444','a8955e','6a6a3a')],60,.006)
grass(Sheet(-1.5,-1.5,.49),G1,46,.012,1.3)
# a leafy sapling / shrub
def shrub(sh,col):
    for b in range(9):
        a=np.pi/2+R.normal(0,.5); P,T=poly((R.normal(0,.05),-.95,0),(np.cos(a),np.sin(a),0),R.uniform(1.1,1.8),16,(0,-.2,0),.6); V,F=tube(P,np.linspace(.008,.002,16),5); sh.add(V,F,BR)
        for i in range(34):
            j=R.integers(4,15); an=R.uniform(0,6.28); d=np.array([np.cos(an),np.sin(an),R.uniform(-.6,.9)]); d/=np.linalg.norm(d); l=R.uniform(.05,.10); q=np.cross(d,[0,0,1]); q/=np.linalg.norm(q)+1e-9; c=P[j]+R.normal(0,.03,3); w=l*.32; m=c+d*l*.5; up=np.cross(q,d)*w*.4
            cc=col[R.integers(len(col))]*R.uniform(.6,1.25); sh.add([c,m-q*w+up,m,m+q*w+up,c+d*l],[(0,2,1),(0,3,2),(1,2,4),(2,3,4)],cc*np.array([.7,1,.8,1,1.1])[:,None])
shrub(Sheet(-.5,-1.5,.49),[lin(x) for x in('4f6b2c','3d5524','6a7a38')])
bough(Sheet(1,-1.5,.98),1.9,GR[1],n2=18,hang=.35,needle=.055,spread=1.2,dens=1.5)
sp.obj('all'); print('built',sp.n,'%.1fs'%(time.time()-t0),flush=True)
ortho(4); tmp=out+'/_br'
col=shoot(tmp+'c','col',RES,spp=24); nrm=shoot(tmp+'n','nrm',RES,spp=16); ao=shoot(tmp+'a','ao',RES,spp=6,ao_dist=.25,ao_samples=5); 
A=col[...,3]; al=np.maximum(A,1e-4)[...,None]
c=col[...,:3]/al; n=nrm[...,:3]/np.maximum(nrm[...,3:],1e-4)*2-1; n[...,2]=np.abs(n[...,2]); n/=np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1e-6); a=(ao[...,0]/np.maximum(ao[...,3],1e-4))
# bleed colour outward so mip levels don't darken at the edges
from PIL import ImageFilter
def bleed(img,mask):
    acc=img*mask[...,None]; w=mask.copy(); o=np.where(mask[...,None]>.02,img,0); have=mask>.02
    f=2
    while f<=64:
        h=RES//f; P=acc.reshape(h,f,h,f,-1).sum((1,3)); W=w.reshape(h,f,h,f).sum((1,3)); q=P/np.maximum(W,1e-5)[...,None]; up=q.repeat(f,0).repeat(f,1); wu=W.repeat(f,0).repeat(f,1)>1e-3
        fill=(~have)&wu; o[fill]=up[fill]; have|=fill; f*=2
    o[~have]=(acc.sum((0,1))/w.sum()); return o
c=bleed(c*(.45+.55*a[...,None]),A); nb=bleed(n,A)
Image.fromarray((np.dstack([srgb(c),np.clip(A,0,1)])*255+.5).astype(np.uint8),'RGBA').save(f'{out}/foliage_c.png')
Image.fromarray(np.dstack([nb[...,0]*.5+.5,nb[...,1]*.5+.5,np.where(A>.02,a,1)]).clip(0,1).__mul__(255).astype(np.uint8)).save(f'{out}/foliage_n.png')
bg=lin('0a0f16'); L=np.array([-.4,-.1,.7]); L/=np.linalg.norm(L); lit=np.clip(nb@L*.7+.3,0,1)[...,None]*[2.6,1.9,1.2]; pv=c*lit*A[...,None]+bg*(1-A[...,None]); Image.fromarray((srgb(pv)*255).astype(np.uint8)).resize((1200,1200),Image.LANCZOS).save(f'{out}/foliage_preview.jpg',quality=88)
for f in os.listdir(out):
    if f.startswith('_br'): os.remove(out+'/'+f)
