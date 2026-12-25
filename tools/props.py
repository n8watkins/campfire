"""Every camp prop and tree, built from code. usage: props.py <out file> [preview dir]
vertex: pos f32x3, nrm i8x3 + material u8, uv f16x2, tint u8x3 + occlusion u8  (24 bytes)"""
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from blib import *
import bmesh, json, struct, gzip
from mathutils import Vector
from mathutils.bvhtree import BVHTree
BARK,WOOD,END,ROCK,CHAR,CANVAS,PAINT,METAL,IRON,ROPE,VARN,GLOW,RUBBER,HIDE,MALLOW,TENT=range(16); LEAF=16
R=np.random.default_rng(12)
def L_(h): return lin(h)
class M:
    def __init__(s): s.p=[];s.n=[];s.uv=[];s.c=[];s.m=[];s.f=[];s.k=0
    def add(s,P,F,UV,mat,col=(1,1,1),N=None,ao=None,xf=None):
        P=np.asarray(P,float); F=np.asarray(F,int).reshape(-1,3); UV=np.asarray(UV,float) if UV is not None else P[:,[0,2]]
        if xf is not None:
            A,t=xf; P=P@np.asarray(A).T+np.asarray(t); 
            if N is not None: N=N@np.linalg.inv(np.asarray(A))
        if N is None: N=normals(P,F)
        N=N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9); col=np.asarray(col,float); col=np.tile(col,(len(P),1)) if col.ndim==1 else col
        s.p.append(P);s.n.append(N);s.uv.append(UV);s.c.append(np.c_[col,np.ones(len(P)) if ao is None else ao]);s.m.append(np.full(len(P),mat));s.f.append(F+s.k);s.k+=len(P); return s
    def join(s,o,xf=None):
        A,t=xf if xf else (np.eye(3),np.zeros(3)); A=np.asarray(A)
        for P,N,U,C,m,F in zip(o.p,o.n,o.uv,o.c,o.m,o._fl()): s.p.append(P@A.T+t); n=N@np.linalg.inv(A); s.n.append(n/np.linalg.norm(n,axis=1,keepdims=True)); s.uv.append(U); s.c.append(C.copy()); s.m.append(m); s.f.append(F+s.k); s.k+=len(P)
        return s
    def _fl(s):
        b=0;o=[]
        for P,F in zip(s.p,s.f): o.append(F-b); b+=len(P)
        return o
    def arrays(s):
        for i,n in enumerate(s.n): b=~np.isfinite(n).all(1)|(np.abs(n).sum(1)<1e-6); s.n[i]=np.where(b[:,None],[0,1.,0],n)
        return np.vstack(s.p),np.vstack(s.n),np.vstack(s.uv),np.vstack(s.c),np.concatenate(s.m),np.vstack(s.f)
def normals(P,F,weld=1e-5):
    f=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]); key=np.round(P/weld).astype(np.int64); _,inv=np.unique(key,axis=0,return_inverse=True); inv=inv.ravel(); N=np.zeros((inv.max()+1,3))
    for i in range(3): np.add.at(N,inv[F[:,i]],f)
    return N[inv]
def flat(P,F,UV=None): return P[F].reshape(-1,3),np.arange(F.size).reshape(-1,3),(UV[F].reshape(-1,2) if UV is not None else None)
def rx(a): c,s=np.cos(a),np.sin(a); return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def ry(a): c,s=np.cos(a),np.sin(a); return np.array([[c,0,s],[0,1,0],[-s,0,c]])
def rz(a): c,s=np.cos(a),np.sin(a); return np.array([[c,-s,0],[s,c,0],[0,0,1]])
def grid(nu,nv,wrap=False):
    F=[]
    for i in range(nv-1):
        for j in range(nu-1): a=i*nu+j; F+=[(a,a+1,a+nu+1),(a,a+nu+1,a+nu)]
    return np.array(F)
# --- engine axes: x right, y up, z toward viewer ---
def lathe(prof,k=20,uvs=(1,1),close=False):
    """profile [(r,y)] around y"""
    prof=np.array(prof,float); n=len(prof); th=np.linspace(0,2*np.pi,k+1); P=np.stack([np.outer(prof[:,0],np.cos(th)),np.repeat(prof[:,1][:,None],k+1,1),-np.outer(prof[:,0],np.sin(th))],-1).reshape(-1,3)
    ln=np.r_[0,np.cumsum(np.hypot(*np.diff(prof,axis=0).T))]; UV=np.stack([np.tile(th/(2*np.pi)*uvs[0],(n,1)),np.repeat(ln[:,None]*uvs[1],k+1,1)],-1).reshape(-1,2); return P,grid(k+1,n),UV
def pipe(P,Rr,k=8,uv=(1,1),caps=True):
    """tube along points with parallel-transported frames, seam-duplicated for uv"""
    P=np.asarray(P,float); n=len(P); Rr=np.broadcast_to(np.asarray(Rr,float),(n,)); T=np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1,keepdims=True)+1e-9
    a=np.cross(T[0],[0,1,0] if abs(T[0,1])<.9 else [1,0,0]); a/=np.linalg.norm(a); A=[a]
    for i in range(1,n): a=A[-1]-T[i]*np.dot(A[-1],T[i]); a/=np.linalg.norm(a)+1e-9; A.append(a)
    A=np.array(A); B=np.cross(T,A); th=np.linspace(0,2*np.pi,k+1); V=P[:,None]+Rr[:,None,None]*(np.cos(th)[None,:,None]*A[:,None]+np.sin(th)[None,:,None]*B[:,None]); ln=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]
    UV=np.stack([np.tile(th/(2*np.pi)*uv[0],(n,1)),np.repeat(ln[:,None]*uv[1],k+1,1)],-1); V=V.reshape(-1,3); UV=UV.reshape(-1,2); F=grid(k+1,n)
    if caps:
        for i,sg in((0,1),(n-1,-1)): b=len(V); V=np.vstack([V,P[i],V[i*(k+1):(i+1)*(k+1)]]); UV=np.vstack([UV,[.5,.5],np.c_[.5+.5*np.cos(th),.5+.5*np.sin(th)]]); F=np.vstack([F,[(b,b+1+j,b+2+j) if sg<0 else (b,b+2+j,b+1+j) for j in range(k)]])
    # make sure faces look outward
    f0=F[0]; c=np.cross(V[f0[1]]-V[f0[0]],V[f0[2]]-V[f0[0]]); m=(V[f0[0]]+V[f0[1]]+V[f0[2]])/3-P[0]; 
    if np.dot(c,m-T[0]*np.dot(m,T[0]))<0: F=F[:,::-1]
    return V,F,UV
def box(w,h,d,b=.004,seg=2,c=(0,0,0),uvs=1.):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); 
    for v in bm.verts: v.co=Vector((v.co.x*w,v.co.y*h,v.co.z*d))
    if b>0: bmesh.ops.bevel(bm,geom=bm.edges[:],offset=b,segments=seg,affect='EDGES',profile=.5)
    bmesh.ops.triangulate(bm,faces=bm.faces[:]); bm.verts.index_update(); P=np.array([v.co[:] for v in bm.verts]); F=np.array([[v.index for v in f.verts] for f in bm.faces]); bm.free()
    N=normals(P,F); P2,F2,_=flat(P,F); N2=N[F].reshape(-1,3); fn=np.cross(P2[1::3]-P2[0::3],P2[2::3]-P2[0::3]).repeat(3,0); ax=np.abs(fn).argmax(1); uv=np.where((ax==0)[:,None],P2[:,[2,1]],np.where((ax==1)[:,None],P2[:,[0,2]],P2[:,[0,1]]))*uvs
    return P2+np.array(c),F2,uv,N2
def bx(m,w,h,d,mat,col,b=.004,c=(0,0,0),xf=None,uvs=1.,seg=2): P,F,U,N=box(w,h,d,b,seg,c,uvs); m.add(P,F,U,mat,col,N,xf=xf)
def tb(m,P,r,mat,col,k=8,uv=(1,1),xf=None,caps=True): V,F,U=pipe(P,r,k,uv,caps); m.add(V,F,U,mat,col,xf=xf)
def lt(m,prof,mat,col,k=20,uvs=(1,1),xf=None): P,F,U=lathe(prof,k,uvs); m.add(P,F,U,mat,col,xf=xf)
def ico(sub):
    bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=sub,radius=1); P=np.array([v.co[:] for v in bm.verts]); F=np.array([[v.index for v in f.verts] for f in bm.faces]); bm.free(); return P,F
def wob(P,seed,amp,f0=1.3,oc=5):
    r=np.random.default_rng(seed); D=np.zeros(len(P)); a=1
    for o in range(oc):
        for _ in range(3): d=r.normal(size=3); d/=np.linalg.norm(d); D+=a*np.sin(P@d*f0*2**o+r.uniform(0,6.28))/3
        a*=.52
    return D*amp
def rock(seed,sub=4,facet=9,flatb=True):
    P,F=ico(sub); r=np.random.default_rng(seed); 
    for _ in range(facet): a=r.normal(size=3); a/=np.linalg.norm(a); d=r.uniform(.55,.9); e=P@a; P-=np.outer(np.maximum(e-d,0)*.93,a)
    N=P/np.linalg.norm(P,axis=1,keepdims=True); P=P+N*wob(P,seed+1,.07,2.2,5)[:,None]; P*=np.array([1,r.uniform(.62,.85),r.uniform(.75,1.)])
    if flatb: P[:,1]=np.maximum(P[:,1],-.42)
    m=M(); n=normals(P,F); a=np.abs(n); a/=a.sum(1,keepdims=True); uv=np.where((a.argmax(1)==1)[:,None],P[:,[0,2]],np.where((a.argmax(1)==0)[:,None],P[:,[2,1]],P[:,[0,1]]))*.55+r.random(2); m.add(P,F,uv,ROCK,L_('ffffff')*r.uniform(.75,1.1),n); return m
def logm(L,r,seed,k=26,seg=22,taper=.08,bend=.04,stubs=3,uvs=None,top=0,charred=False):
    """bark log lying along x with sawn ends"""
    rg=np.random.default_rng(seed); t=np.linspace(-.5,.5,seg); ax=np.c_[t*L,np.sin(t*3+rg.uniform(0,6))*bend*r*4,np.cos(t*2.3+rg.uniform(0,6))*bend*r*4]; ax-=ax.mean(0); th=np.linspace(0,2*np.pi,k+1); lob=[(rg.integers(2,6),rg.uniform(0,6.28),rg.uniform(.01,.035)) for _ in range(4)]
    P=[];U=[]
    for i in range(seg):
        rr=r*(1-taper*t[i])*(1+sum(a*np.sin(f*th+p+t[i]*2) for f,p,a in lob)); y=np.cos(th)*rr; z=np.sin(th)*rr
        if top: y=np.minimum(y,r*top+.004*np.sin(t[i]*40))
        P.append(np.c_[np.full(k+1,ax[i,0]),ax[i,1]+y,ax[i,2]+z]); U.append(np.c_[th/(2*np.pi)*max(1,round(2*np.pi*r/.72)),np.full(k+1,t[i]*L/.72+seed*.37)])
    P=np.vstack(P);U=np.vstack(U); m=M(); worn=np.clip((P[:,1]-ax[:,1].mean()-r*.80)/(r*.12),0,1)[:,None] if top else 0; m.add(P,grid(k+1,seg),U,CHAR if charred else BARK,(1-.25*worn)*np.ones((len(P),3)))
    for e,sg in((0,-1),(seg-1,1)):
        rim=P[e*(k+1):(e+1)*(k+1)]; c=rim[:-1].mean(0); Q=np.vstack([c,rim*1.0]); Q[1:]=c+(rim-c)*.995; rel=(Q-c)/r; F=[(0,1+j,2+j) if sg<0 else (0,2+j,1+j) for j in range(k)]; m.add(Q,F,np.c_[rel[:,2]*.47+.5,rel[:,1]*.47+.5],CHAR if charred else END,L_('ffffff')*.9,np.tile([sg,0,0.],(len(Q),1)))
    for _ in range(stubs):
        x=rg.uniform(-.38,.38)*L; a=rg.uniform(-1.1,1.1)+(np.pi if rg.random()<.3 else 0); d=np.array([rg.uniform(-.4,.4),np.cos(a)*(.4 if top else 1),np.sin(a)+.2]); d/=np.linalg.norm(d); l=rg.uniform(.05,.11)*r/.2+r; tb(m,[np.array([x,0,0])+d*r*.6,np.array([x,0,0])+d*(r+l*.35),np.array([x,0,0])+d*(r+l*.6)],[r*.18,r*.14,r*.12],BARK,(.85,.85,.85),9,(1,2))
    return m
def split(L,r,seed,ang=2.1):
    """split firewood: bark arc on the outside, two raw faces meeting at the heart"""
    rg=np.random.default_rng(seed); n=10; k=9; t=np.linspace(-.5,.5,n); th=np.linspace(-ang/2,ang/2,k); w=rg.uniform(0,6,4); P=[];U=[]
    jag=lambda i:.05*r*np.sin(t[i]*9+w[0])+.03*r*np.sin(t[i]*23+w[1])
    for i in range(n): rr=r*(1+.04*np.sin(3*th+w[2])+.03*np.sin(t[i]*7+w[3])); P.append(np.c_[np.full(k,t[i]*L),np.cos(th)*rr,np.sin(th)*rr]); U.append(np.c_[th/ang*.30+seed*.21,np.full(k,t[i]*L/.9+seed*.37)])
    P=np.vstack(P); m=M(); cy=r*.42; P[:,1]-=cy; m.add(P,grid(k,n),np.vstack(U),BARK,(1,1,1)); heart=np.array([[t[i]*L,jag(i)-cy,jag(i)*.6] for i in range(n)])
    for s,j in((1,k-1),(-1,0)):
        rim=P[j::k]; mid=(rim+heart)/2+np.c_[np.zeros(n),rg.normal(0,.03*r,n),rg.normal(0,.03*r,n)]; Q=np.stack([rim,mid,heart],1).reshape(-1,3); F=grid(3,n); F=F if s>0 else F[:,::-1]; m.add(Q,F,np.stack([np.tile([0,.25,.5],(n,1))*r*5+j,np.repeat(t[:,None]*L*2.2,3,1)],-1).reshape(-1,2),WOOD,L_('e8d2b0'))
    for e,sg in((0,-1),(n-1,1)): rim=np.vstack([P[e*k:(e+1)*k],heart[e]]); c=rim.mean(0); Q=np.vstack([c,rim]); F=[(0,1+a,1+(a+1)%(k+1)) for a in range(k+1)]; F=[f if sg<0 else f[::-1] for f in F]; m.add(Q,F,np.c_[Q[:,2]/r*.45+.5,(Q[:,1]+cy)/r*.45+.5],END,L_('ffffff')*.95,np.tile([sg,0,0.],(len(Q),1)))
    return m
def fixwind(m):
    """flip any part whose winding disagrees with its normals"""
    for i,(P,N,F) in enumerate(zip(m.p,m.n,m._fl())):
        fn=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]); s=(fn*N[F].mean(1)).sum(1); base=m.f[i].min()-F.min(); m.f[i]=np.where((s<0)[:,None],F[:,::-1],F)+base
    return m
# ---------------- guitar / banjo ----------------
def outline(pts,n=72):
    """closed symmetric outline from half-width control points (y along the body, x half width)"""
    pts=np.array(pts,float); t=np.r_[0,np.cumsum(np.hypot(*np.diff(pts,axis=0).T))]; t/=t[-1]; s=np.linspace(0,1,n//2+1)
    m=np.gradient(pts,t,axis=0); i=np.clip(np.searchsorted(t,s)-1,0,len(t)-2); h=t[i+1]-t[i]; u=((s-t[i])/h)[:,None]; h=h[:,None]; q=(2*u**3-3*u**2+1)*pts[i]+(u**3-2*u**2+u)*h*m[i]+(-2*u**3+3*u**2)*pts[i+1]+(u**3-u**2)*h*m[i+1]
    return np.vstack([q,np.c_[-q[1:-1][::-1,0],q[1:-1][::-1,1]]])
def slab(m,O,z0,z1,mat,col,uvs=2.4,bev=.004,side=None,sidecol=None):
    n=len(O); c=O.mean(0)
    for z,sg in((z1,1),(z0,-1)):
        In=c+(O-c)*(1-bev/.15); Q=np.vstack([[*c,z],np.c_[In,np.full(n,z)]]); F=[(0,1+i,1+(i+1)%n) for i in range(n)]; m.add(Q,F,Q[:,:2]*uvs,mat,col,np.tile([0,0,float(sg)],(n+1,1)))
        E=np.vstack([np.c_[In,np.full(n,z)],np.c_[O,np.full(n,z-sg*bev)]]); F=[]
        for i in range(n): j=(i+1)%n; F+=[(i,i+n,j+n),(i,j+n,j)]
        no=np.c_[O-c,np.zeros(n)]; no/=np.linalg.norm(no,axis=1,keepdims=True); m.add(E,F,E[:,:2]*uvs,side or mat,sidecol if sidecol is not None else col,np.vstack([np.tile([0,0,float(sg)],(n,1)),no]))
    ln=np.r_[0,np.cumsum(np.hypot(*(np.roll(O,-1,0)-O).T))]; O2=np.vstack([O,O[:1]]); Q=np.vstack([np.c_[O2,np.full(n+1,z0+bev)],np.c_[O2,np.full(n+1,z1-bev)]]); F=[]
    for i in range(n): F+=[(i,i+1,i+n+2),(i,i+n+2,i+n+1)]
    no=np.gradient(O2,axis=0); no=np.c_[no[:,1],-no[:,0],np.zeros(n+1)]; no=np.where(((no[:,:2]*(O2-c)).sum(1)<0)[:,None],-no,no); m.add(Q,F,np.c_[np.r_[Q[:n+1,2],Q[n+1:,2]]*uvs,np.r_[ln,ln]*uvs],side or mat,sidecol if sidecol is not None else col,np.vstack([no,no]))
def disc(m,x,y,z,r,mat,col,k=28,r0=0,sg=1):
    th=np.linspace(0,2*np.pi,k+1); a=np.c_[x+np.cos(th)*r,y+np.sin(th)*r,np.full(k+1,z)]
    b=np.c_[x+np.cos(th)*r0,y+np.sin(th)*r0,np.full(k+1,z)]; Q=np.vstack([b,a]); F=[]
    for i in range(k): F+=[(i,i+k+1,i+k+2),(i,i+k+2,i+1)]
    m.add(Q,F,Q[:,:2]*2,mat,col,np.tile([0,0,float(sg)],(len(Q),1)))
def neck(m,y0,y1,z,w0,w1,frets,scale,bridge,col,dark):
    """fretboard, frets, dots, back of the neck"""
    Y=np.linspace(y0,y1,2); P=[];
    k=9; th=np.linspace(np.pi,2*np.pi,k); prof=lambda y:np.c_[np.cos(th)*(w0+(w1-w0)*(y-y0)/(y1-y0)),np.full(k,y),z-.006+np.sin(th)*.020]; Q=np.vstack([prof(y) for y in np.linspace(y0,y1,6)]); m.add(Q,grid(k,6),Q[:,[0,1]]*2.4,VARN,col)
    q=np.array([[-w0,y0,z],[w0,y0,z],[w1,y1,z],[-w1,y1,z]]); m.add(q,[(0,1,2),(0,2,3)],q[:,:2]*2,VARN,dark,np.tile([0,0,1.],(4,1)))
    for s in(-1,1): q=np.array([[s*w0,y0,z-.007],[s*w0,y0,z],[s*w1,y1,z],[s*w1,y1,z-.007]]); m.add(q,[(0,1,2),(0,2,3)],q[:,:2],VARN,dark,np.tile([float(s),0,0],(4,1)))
    for i in range(1,frets+1):
        y=y1-(scale-scale/2**(i/12)); 
        if y<y0: break
        w=w0+(w1-w0)*(y-y0)/(y1-y0); bx(m,w*2,.0018,.0016,METAL,L_('c9c2b0'),0,(0,y,z+.0008))
        if i in(3,5,7,9,15): yy=y+scale/2**(i/12)*.029; disc(m,0,yy,z+.0004,.0028,PAINT,L_('e9e4d6'),10)
        if i==12: yy=y+scale/2**(i/12)*.029; disc(m,-.011,yy,z+.0004,.0028,PAINT,L_('e9e4d6'),10); disc(m,.011,yy,z+.0004,.0028,PAINT,L_('e9e4d6'),10)
def strings(m,xs0,y0,z0,xs1,y1,z1,rad):
    for a,b,r in zip(xs0,xs1,rad): tb(m,[[a,y0,z0],[(a+b)/2,(y0+y1)/2,(z0+z1)/2],[b,y1,z1]],r,METAL,L_('d9c9a0') if r>.0005 else L_('e6e6e2'),4,caps=False)
def guitar(scale=1.):
    """dreadnought. origin at the sound hole, +y to the headstock, +z out of the top"""
    m=M(); top=L_('d69a52'); side=L_('5e2f1b'); dk=L_('221512'); O=outline([(0,-.312),(.075,-.309),(.152,-.275),(.196,-.205),(.193,-.128),(.158,-.055),(.133,.005),(.130,.045),(.143,.095),(.146,.135),(.128,.172),(.075,.186),(0,.187)])
    slab(m,O,-.112,0,VARN,top,2.2,.0045,VARN,side); m.c[1*2]=m.c[1*2]; 
    bO=O*.995; q=np.vstack([[0,-.05,-.1125],np.c_[bO,np.full(len(O),-.1125)]]); m.add(q,[(0,1+(i+1)%len(O),1+i) for i in range(len(O))],q[:,:2]*2.2,VARN,side,np.tile([0,0,-1.],(len(q),1)))
    disc(m,0,0,.0006,.050,PAINT,L_('050403')); disc(m,0,0,.0009,.0545,PAINT,L_('1c120c'),32,.0502); disc(m,0,0,.0009,.0595,PAINT,L_('e7dcc0'),32,.0565); disc(m,0,0,.0009,.063,PAINT,L_('2a1a10'),32,.0605)
    pg=outline([(0,-.10),(.03,-.105),(.052,-.07),(.055,-.02),(.036,.03),(0,.036)],30); pg=pg*[1,1]; q=np.c_[pg+[.072,-.028],np.full(len(pg),.0011)]; c=q.mean(0); m.add(np.vstack([c,q]),[(0,1+i,1+(i+1)%len(pg)) for i in range(len(pg))],np.vstack([c,q])[:,:2],PAINT,L_('1a0d08'),np.tile([0,0,1.],(len(q)+1,1)))
    bx(m,.150,.030,.010,VARN,dk,.003,(0,-.155,.005)); bx(m,.075,.003,.006,PAINT,L_('efe9da'),.0008,(0,-.149,.0125)); [disc(m,x,-.163,.0104,.0028,PAINT,L_('efe9da'),8) for x in np.linspace(-.0275,.0275,6)]
    neck(m,.052,.500,.0095,.0285,.0215,20,.645,0,L_('6d3b20'),dk); bx(m,.056,.10,.030,VARN,L_('6d3b20'),.006,(0,.17,-.014)); bx(m,.043,.004,.010,PAINT,L_('efe9da'),.001,(0,.502,.010))
    A=rx(-.24); t=np.array([0,.503,.004]); hO=outline([(0,0),(.022,0),(.026,.03),(.036,.055),(.037,.17),(.030,.186),(0,.178)],40); hm=M(); slab(hm,hO,-.016,0,VARN,L_('3a1d10'),2.2,.0025,VARN,L_('5b301b'))
    for s in(-1,1):
        for i in range(3): y=.062+i*.043; lt(hm,[(.0001,.013),(.003,.013),(.003,0),(.006,0),(.0062,-.001)],METAL,L_('d8d2c4'),10,xf=(rx(np.pi/2),(s*.0235,y,0))); tb(hm,[[s*.030,y,-.008],[s*.047,y,-.008]],.0028,METAL,L_('d8d2c4'),8); bx(hm,.014,.017,.007,PAINT,L_('e8e0cc'),.003,(s*.053,y,-.008))
    m.join(hm,(A,t)); xs0=np.linspace(-.0275,.0275,6); xs1=np.linspace(-.0175,.0175,6); strings(m,xs0,-.151,.0155,xs1,.502,.0148,[.00068,.0006,.0005,.00042,.0003,.00026]); return fixwind(m)
def banjo():
    m=M(); wood=L_('7a4322'); lt(m,[(.138,0),(.146,0),(.148,-.004),(.148,-.056),(.143,-.062),(.120,-.066),(.0001,-.068)],VARN,wood,40,(4,8),(rx(np.pi/2),(0,0,0)))
    P,F,U=lathe([(.0001,.003),(.10,.003),(.136,.001),(.139,-.004)],40); m.add(P,F,P[:,[0,2]]*3,HIDE,L_('e9e0c8'),xf=(rx(np.pi/2),(0,0,0))); lt(m,[(.137,.0),(.139,.006),(.1435,.006),(.1445,-.003),(.1435,-.012)],METAL,L_('d9d3c4'),40,xf=(rx(np.pi/2),(0,0,0)))
    for i in range(20): a=i/20*2*np.pi; c=np.array([np.cos(a),np.sin(a),0])*.1495; tb(m,[c+[0,0,.004],c+[0,0,-.034]],.0019,METAL,L_('cfc9ba'),6); bx(m,.008,.008,.012,METAL,L_('cfc9ba'),.0015,(0,0,0),(rz(a),c+[0,0,-.034]))
    bx(m,.062,.006,.016,VARN,L_('caa06a'),.001,(0,-.052,.011)); neck(m,.137,.560,.0125,.0245,.0165,19,.66,0,wood,L_('1d120d')); bx(m,.046,.06,.028,VARN,wood,.005,(0,.155,-.008)); bx(m,.033,.004,.008,PAINT,L_('efe9da'),.001,(0,.562,.0135))
    hO=outline([(0,0),(.018,0),(.030,.03),(.024,.065),(.031,.115),(.014,.135),(0,.128)],36); hm=M(); slab(hm,hO,-.014,0,VARN,L_('20130d'),2.2,.0025,VARN,wood)
    for s in(-1,1):
        for y in(.04,.095): bx(hm,.013,.016,.007,PAINT,L_('e8e0cc'),.003,(s*.041,y,-.007)); tb(hm,[[s*.022,y,-.007],[s*.036,y,-.007]],.0026,METAL,L_('d8d2c4'),8)
    m.join(hm,(rx(-.2),(0,.563,.006))); strings(m,np.linspace(-.021,.021,5),-.052,.0195,np.linspace(-.0125,.0125,5),.562,.0178,[.00035,.0006,.00045,.00036,.00028]); return fixwind(m)
def drum():
    m=M(); lt(m,[(.105,0),(.112,.004),(.108,.05),(.088,.16),(.074,.24),(.084,.30),(.120,.38),(.158,.47),(.168,.53),(.166,.575)],VARN,L_('6a3418'),40,(3,2.4)); P,F,U=lathe([(.169,.545),(.171,.575),(.166,.585),(.12,.588),(.0001,.588)],40); m.add(P,F,P[:,[0,2]]*3,HIDE,L_('d9c7a0'))
    for y,r in((.545,.172),(.533,.171),(.262,.081),(.250,.079)): th=np.linspace(0,2*np.pi,33); tb(m,np.c_[np.cos(th)*r,np.full(33,y),np.sin(th)*r],.0045,ROPE,L_('cbb892'),6,(1,30),caps=False)
    for i in range(24): a=i/24*2*np.pi; b=a+(.13 if i%2 else -.13); tb(m,[[np.cos(a)*.173,.54,np.sin(a)*.173],[np.cos((a+b)/2)*.139,.41,np.sin((a+b)/2)*.139],[np.cos(b)*.083,.256,np.sin(b)*.083]],.0028,ROPE,L_('d3c29c'),5,(1,30),caps=False)
    return fixwind(m)
def harmonica():
    m=M(); bx(m,.105,.008,.026,VARN,L_('3a2012'),.001); bx(m,.104,.009,.027,METAL,L_('d5d3cc'),.0035,(0,.0085,0),seg=3); bx(m,.104,.009,.027,METAL,L_('d5d3cc'),.0035,(0,-.0085,0),seg=3); [bx(m,.0055,.0058,.002,PAINT,L_('0a0807'),0,(x,0,.0125)) for x in np.linspace(-.043,.043,10)]; return fixwind(m)
# ---------------- tents ----------------
def cloth(m,P,nu,nv,mat,col,uvs,thick=0):
    P=np.asarray(P).reshape(-1,3); F=grid(nu,nv); m.add(P,F,uvs,mat,col); return m
def tentA():
    """canvas ridge tent, door to +z, one flap tied back"""
    m=M(); W=1.15;H=1.62;L=1.35; nu,nv=22,26; col=L_('d9c7a0')
    for s in(-1,1):
        u=np.linspace(0,1,nu); v=np.linspace(-1,1,nv); P=np.zeros((nv,nu,3)); 
        for i,vv in enumerate(v):
            sag=.055*(1-vv**2); ridge=H-sag
            for j,uu in enumerate(u): x=uu*W; y=ridge*(1-uu); bow=.06*np.sin(np.pi*uu)*(.55+.45*np.cos(vv*np.pi*2)); y-=bow*.9; x-=bow*.55; P[i,j]=(s*x,max(y,.015+.02*(1+np.sin(vv*14))*(uu>.97)),vv*L*(1+.03*uu))
        cloth(m,P,nu,nv,TENT,col,np.c_[np.tile(u*1.98,nv),np.repeat(v*L,nu)]*1.6)
        # wall skirt line and seam
        tb(m,P[:,0]+[0,.004,0],.006,ROPE,L_('8b7a58'),5,(1,20),caps=False)
    n=18; q=[]; # back wall
    for i in range(12):
        t=i/11
        for j in range(n): s=j/(n-1)*2-1; q.append((s*W*(1-t)*.985,H*t*.985+.01,-L*.985-.05*np.sin(np.pi*t)*(1-s*s)))
    cloth(m,q,n,12,TENT,col*.97,np.array(q)[:,:2]*1.6)
    for s,op in((-1,.92),(1,.30)): # front flaps: one rolled open, one mostly closed
        q=[]
        for i in range(14):
            t=i/13; wd=W*(1-t)
            for j in range(12): a=j/11; x=s*wd*(1-a*(1-op)) if s<0 else s*wd*(1-a*.96); fold=.035*np.sin(a*9+t*3)*(1-t)*(1 if s<0 else .5); z=L*1.0+.02+fold+(.10*a*(1-t) if s<0 else .03*np.sin(np.pi*a)); q.append((x,H*t*.985+.012,z))
        cloth(m,q,12,14,TENT,col*.98,np.array(q)[:,:2]*1.6)
    for z in(-L-.02,L+.03): tb(m,[[0,0,z],[0,.9,z],[0,H+.10,z]],[.019,.018,.016],WOOD,L_('c7a878'),9,(1,3)); lt(m,[(.0001,.03),(.012,.026),(.016,.012),(.012,0)],METAL,L_('b9a878'),10,xf=(np.eye(3),(0,H+.09,z)))
    for z,d in((-L,-1),(L,1)): tb(m,[[0,H,z],[0,H*.5,z+d*.75],[0,.03,z+d*1.5]],.0038,ROPE,L_('d8caa4'),5,(1,40)); tb(m,[[0,-.05,z+d*1.46],[0,.12,z+d*1.56]],.011,WOOD,L_('a98a5c'),6)
    for s in(-1,1):
        for z in(-L*.95,0,L*.95): tb(m,[[s*W*1.0,.03,z],[s*W*1.26,.02,z]],.0035,ROPE,L_('d8caa4'),5,(1,40)); tb(m,[[s*W*1.22,-.05,z],[s*W*1.31,.10,z]],.010,WOOD,L_('a98a5c'),6)
    q=np.array([[x*W*.93,.012,z*L*.95] for z in np.linspace(-1,1,5) for x in np.linspace(-1,1,5)]); m.add(q,grid(5,5)[:,::-1],q[:,[0,2]]*1.6,CANVAS,L_('6b5d44')); r=M(); P,F,U,N=box(.62,.09,1.75,.044,3); P[:,1]+=.02*np.sin(P[:,2]*9); r.add(P,F,U*2,CANVAS,L_('8a3a24'),N); bx(r,.42,.11,.28,CANVAS,L_('d8cdb6'),.05,(0,.05,-.72),seg=3); m.join(r,(np.eye(3),(-.42,.065,-.15))); return m
def dome():
    """three-season dome tent"""
    m=M(); R0=1.25;H=1.28; nu,nv=49,15; U_=np.linspace(0,2*np.pi,nu); col=L_('c4552a'); col2=L_('e2b55a'); q=[];c=[]
    for i in range(nv):
        t=i/(nv-1)*np.pi/2
        for a in U_: k=np.abs(np.cos(3*a)); r=R0*np.cos(t)**.82*(1-.075*(1-k)*np.sin(2*t)*1.2-.03*(1-k)); q.append((np.cos(a)*r,H*np.sin(t)*(1-.02*(1-k)),np.sin(a)*r)); c.append(col if t<1.02 else col2)
    q=np.array(q); door=lambda p:(abs(p[0])<.46*(1-(p[1]/1.02)**2*.6))&(p[1]<1.0)&(p[2]>0); F=grid(nu,nv); cen=q[F].mean(1); keep=np.array([not door(p) for p in cen]); m.add(q,F[keep],np.c_[np.tile(U_*R0,nv),q[:,1]]*1.6,TENT,np.array(c)); dF=F[~keep]; m.add(q*np.array([.985,1,.985]),dF,q[:,:2]*1.6,TENT,L_('3a342c'))
    for a in np.arange(3)*np.pi/3: t=np.linspace(0,np.pi,30); P=np.c_[np.cos(a)*np.cos(t)*np.abs(np.cos(t))**-.18*R0*1.012,np.sin(t)*H*1.012,np.sin(a)*np.cos(t)*np.abs(np.cos(t))**-.18*R0*1.012]; P[np.isnan(P)|np.isinf(P)]=0; P[:,1]=np.maximum(P[:,1],0); tb(m,P,.0065,PAINT,L_('2b2d30'),6)
    dz=[p for p in q[F[~keep]].reshape(-1,3)]; return m
def lantern():
    m=M(); red=L_('8e1f14'); lt(m,[(.0001,0),(.070,0),(.074,.006),(.074,.034),(.066,.046),(.030,.054),(.026,.064)],PAINT,red,28); lt(m,[(.026,.062),(.034,.068),(.034,.078),(.028,.082)],METAL,L_('c9a45a'),20); lt(m,[(.030,.080),(.046,.098),(.052,.125),(.046,.155),(.033,.178),(.030,.182)],GLOW,L_('ffd9a0')*.16,24); lt(m,[(.008,.082),(.012,.10),(.0085,.128),(.0001,.150)],GLOW,L_('ffb45a')*1.0,12)
    lt(m,[(.034,.180),(.040,.186),(.040,.198),(.050,.204),(.046,.216),(.026,.226),(.022,.246),(.0001,.250)],PAINT,red,24)
    for s in(-1,1): tb(m,[[s*.060,.040,0],[s*.078,.07,0],[s*.080,.15,0],[s*.062,.20,0],[s*.038,.206,0]],.0055,PAINT,red,8)
    t=np.linspace(0,np.pi,18); tb(m,np.c_[np.cos(t)*.076,.17+np.sin(t)*.15,np.zeros(18)],.0022,METAL,L_('b8b4a8'),6); th=np.linspace(0,2*np.pi,25)
    for y in(.105,.150): tb(m,np.c_[np.cos(th)*.056,np.full(25,y),np.sin(th)*.056],.0014,METAL,L_('b8b4a8'),5,caps=False)
    return fixwind(m)
def axe():
    m=M(); y=np.linspace(0,.74,16); P=np.c_[.018*np.sin(y*6)*(1-y)+.03*(y<.05)*(.05-y)*8,y,np.zeros(16)]; V,F,U=pipe(P,np.r_[.020,.018,np.full(12,.0145),.015,.015],12,(1,3)); V[:,2]*=.62; m.add(V,F,U,VARN,L_('c99a5e')); 
    prof=np.array([[-.045,.030],[-.047,-.030],[.02,-.024],[.075,-.045],[.125,-.066],[.137,0],[.125,.060],[.075,.030],[.02,.024]]); th=np.array([.017,.017,.017,.008,.0006,.0006,.0006,.008,.017]); n=len(prof)
    for s in(-1,1): Q=np.vstack([[.02,0,s*.017],np.c_[prof,th*s]]); m.add(Q,[(0,1+i,1+(i+1)%n) if s>0 else (0,1+(i+1)%n,1+i) for i in range(n)],Q[:,:2],METAL,np.vstack([[.3,.3,.3]]+[[.75,.75,.74] if p[0]>.1 else [.22,.21,.2] for p in prof]),xf=(np.eye(3),(0,.70,0)))
    Q=np.vstack([np.c_[prof,th],np.c_[prof,-th]]); P2,F2,_=flat(Q,np.array([f for i in range(n) for f in((i,i+n,(i+1)%n+n),(i,(i+1)%n+n,(i+1)%n))])); m.add(P2,F2,P2[:,:2],METAL,L_('6a6864'),np.cross(P2[1::3]-P2[0::3],P2[2::3]-P2[0::3]).repeat(3,0),xf=(np.eye(3),(0,.70,0))); return fixwind(m)
def stump():
    k=40; seg=12; rg=np.random.default_rng(8); th=np.linspace(0,2*np.pi,k+1); P=[];U=[]; lob=[(5,.4,.05),(3,2.,.03),(8,1,.02)]
    for i in range(seg): t=i/(seg-1); y=t*.46-.04; r=.27*(1+.62*np.exp(-t*7)*(1+.55*np.sin(5*th+.4)))*(1+sum(a*np.sin(f*th+p) for f,p,a in lob)); P.append(np.c_[np.cos(th)*r,np.full(k+1,y),-np.sin(th)*r]); U.append(np.c_[th/(2*np.pi)*3,np.full(k+1,y/.55)])
    P=np.vstack(P); m=M(); m.add(P,grid(k+1,seg),np.vstack(U),BARK); rim=P[-(k+1):]; Q=np.vstack([rim.mean(0),rim]); m.add(Q,[(0,1+j,2+j) for j in range(k)],np.c_[Q[:,0]/.58+.5,Q[:,2]/.58+.5],END,(.95,.95,.95),np.tile([0,1.,0],(len(Q),1))); return fixwind(m)
def cooler():
    m=M(); bx(m,.62,.30,.36,PAINT,L_('2f5d73'),.022,(0,.16,0),seg=3); bx(m,.64,.085,.38,PAINT,L_('e4ded0'),.02,(0,.35,0),seg=3); bx(m,.60,.012,.34,PAINT,L_('20343e'),.004,(0,.309,0)); [bx(m,.022,.08,.13,PAINT,L_('e4ded0'),.008,(s*.325,.255,0)) for s in(-1,1)]; bx(m,.075,.055,.014,METAL,L_('cfcabd'),.004,(0,.315,.193)); return fixwind(m)
def crate():
    m=M(); c=L_('d8b585')
    for s in(-1,1):
        for i in range(3): bx(m,.58,.085,.014,WOOD,c*R.uniform(.8,1.1),.002,(0,.055+i*.098,s*.20),uvs=2.2,xf=(np.eye(3),(0,0,0))); bx(m,.014,.085,.386,WOOD,c*R.uniform(.8,1.1),.002,(s*.283,.055+i*.098,0),uvs=2.2)
        for z in(-1,1): bx(m,.035,.30,.035,WOOD,c*.85,.002,(s*.262,.152,z*.178),uvs=2.2)
    for i in range(4): bx(m,.56,.012,.088,WOOD,c*.8,.002,(0,.012,-.145+i*.097),uvs=2.2)
    return fixwind(m)
def chair():
    m=M(); fr=L_('3b3d3f'); cl=L_('3d5a3a'); 
    for s in(-1,1): tb(m,[[s*.27,.01,.25],[s*-.0+s*.27,.42,-.20]],.011,IRON,fr,8); tb(m,[[s*.27,.01,-.25],[s*.27,.60,.22]],.011,IRON,fr,8); tb(m,[[s*.27,.40,-.20],[s*.26,.92,-.34]],.011,IRON,fr,8); bx(m,.055,.014,.46,CANVAS,cl*.8,.005,(s*.27,.612,-.02)); 
    for z,y in((.24,.02),(-.24,.02)): tb(m,[[-.27,y,z],[.27,y+.001,z]],.009,IRON,fr,8)
    q=[];
    for i in range(12):
        v=i/11
        for j in range(12): u=j/11*2-1; q.append((u*.26,.43-.055*(1-u*u)*np.sin(np.pi*min(1,v*1.0+.05))-.02*v,.24-v*.46))
    for i in range(12):
        v=i/11
        for j in range(12): u=j/11*2-1; q.append((u*.255,.40+v*.52,-.215-v*.13-.05*(1-u*u)*np.sin(np.pi*v)-.01))
    q=np.array(q); m.add(q[:144],grid(12,12),q[:144][:,[0,2]]*2.5,CANVAS,cl); m.add(q[144:],grid(12,12),q[144:][:,[0,1]]*2.5,CANVAS,cl); return m
def pack():
    m=M(); c=L_('7a4a25'); P,F,U,N=box(.34,.50,.20,.075,4,(0,.27,0)); P[:,0]*=1+.10*np.sin((P[:,1])*5); m.add(P,F,U*2.5,CANVAS,c,N); P,F,U,N=box(.33,.13,.23,.05,4,(0,.50,.01)); m.add(P,F,U*2.5,CANVAS,c*.8,N); bx(m,.22,.20,.07,CANVAS,c*.9,.03,(0,.17,.12),seg=3); lt(m,[(.0001,-.20),(.062,-.20),(.07,-.19),(.07,.19),(.062,.20),(.0001,.20)],CANVAS,L_('42586b'),18,(3,3),(rz(np.pi/2),(0,.635,.0)))
    for s in(-1,1): tb(m,[[s*.10,.45,.115],[s*.10,.30,.162],[s*.10,.12,.158]],.008,ROPE,L_('2d1b10'),5); tb(m,[[s*.10,.50,-.09],[s*.13,.36,-.17],[s*.12,.14,-.10]],.014,CANVAS,c*.6,6)
    return fixwind(m)
def kettle():
    m=M(); en=L_('2a4a63'); lt(m,[(.0001,0),(.088,0),(.094,.008),(.090,.06),(.068,.115),(.052,.135),(.052,.142)],PAINT,en,28); lt(m,[(.054,.140),(.052,.150),(.022,.162),(.010,.166),(.010,.176),(.014,.182),(.0001,.188)],PAINT,en,22); tb(m,[[.075,.045,0],[.115,.075,0],[.135,.125,0],[.150,.140,0]],[.017,.014,.010,.010],PAINT,en,10); t=np.linspace(.15,np.pi-.15,14); tb(m,np.c_[np.cos(t)*.066,.125+np.sin(t)*.095,np.zeros(14)],.004,IRON,L_('55514a'),7); return fixwind(m)
def mug():
    m=M(); lt(m,[(.0001,.002),(.036,.002),(.038,.006),(.039,.082),(.0405,.084),(.037,.084),(.036,.012),(.0001,.010)],PAINT,L_('dfe3e2'),24); lt(m,[(.0388,.0815),(.0412,.0835),(.0405,.086),(.0368,.0845)],PAINT,L_('1d3a5c'),24); t=np.linspace(-1.35,1.35,12); tb(m,np.c_[.038+np.cos(t)*.026,.043+np.sin(t)*.027,np.zeros(12)],.0042,PAINT,L_('dfe3e2'),7); return fixwind(m)
def stick():
    m=M(); y=np.linspace(0,1.05,14); tb(m,np.c_[.012*np.sin(y*4),np.zeros(14),y],np.linspace(.0075,.0028,14),BARK,(1.1,.95,.8),7,(1,2)); return fixwind(m)
def mallow():
    m=M(); lt(m,[(.0001,-.019),(.014,-.019),(.0185,-.0155),(.0195,0),(.0185,.0155),(.014,.019),(.0001,.019)],MALLOW,(1,1,1),20,(2,20),(rx(np.pi/2),(0,0,0))); return fixwind(m)
def torch():
    m=M(); lt(m,[(.0001,0),(.016,0),(.018,.004),(.018,.115),(.022,.128),(.029,.145),(.029,.165),(.026,.168)],PAINT,L_('2a2d2b'),18,xf=(rx(np.pi/2),(0,0,0))); lt(m,[(.026,.166),(.0001,.164)],GLOW,L_('fff4dd')*1.0,18,xf=(rx(np.pi/2),(0,0,0))); return fixwind(m)
def dock():
    m=M(); n=26
    for i in range(n): P,F,U,N=box(1.5+R.uniform(-.03,.03),.035,.150,.005,2,(R.uniform(-.015,.015),R.uniform(-.004,.004),i*.165),.9); m.add(P,F,U[:,::-1]*[1,.6]+R.uniform(0,3,2),WOOD,L_('a89a86')*R.uniform(.55,1.0),N,xf=(ry(R.normal(0,.006)),(0,.0,0)))
    for s in(-1,1):
        bx(m,.10,.12,n*.165,WOOD,L_('8b7c68'),.006,(s*.58,-.08,n*.165/2-.08),uvs=.9)
        for z in(.15,1.5,2.85,4.1): tb(m,[[s*.66,-1.6,z],[s*.66,.28+R.uniform(0,.08),z]],.062,BARK,(.62,.6,.58),12,(1,2))
    return fixwind(m)
def canoe():
    m=M(); L=4.4; ns=34; nr=17; col=L_('7d2418'); q=[];qi=[]
    for i in range(ns):
        t=i/(ns-1)*2-1; w=.44*(1-abs(t)**2.6)**.72; sheer=.36+.20*abs(t)**3.2; keel=.02+.10*max(0,abs(t)-.82)**1.2*4; 
        for j in range(nr): a=(j/(nr-1)-.5)*np.pi; x=np.sin(a)*(np.abs(np.sin(a))**-.28 if abs(np.sin(a))>1e-6 else 0)*w; y=sheer-(sheer-keel)*np.cos(a)**.62; q.append((x,y,t*L/2)); qi.append((x*.955,y+.012*np.cos(a),t*L/2*.99))
    q=np.array(q);qi=np.array(qi); F=grid(nr,ns); m.add(q,F,np.c_[q[:,0],q[:,2]],PAINT,col); m.add(qi,F[:,::-1],np.c_[qi[:,0]*3,qi[:,2]],VARN,L_('c79257'))
    for j in(0,nr-1): tb(m,q[j::nr]+[0,.006,0],.014,VARN,L_('a87440'),7,(1,2))
    for z in(-.85,.85): bx(m,.72,.022,.20,VARN,L_('b98550'),.004,(0,.335,z)); bx(m,.80,.03,.045,VARN,L_('b98550'),.004,(0,.372,0))
    for z in np.linspace(-1.7,1.7,17): t=z/(L/2); w=.44*(1-abs(t)**2.6)**.72*.94; a=np.linspace(-1.35,1.35,11); sh=.36+.20*abs(t)**3.2; P=np.c_[np.sin(a)*np.abs(np.sin(a)+1e-6)**-.28*w,sh-(sh-.045)*np.cos(a)**.62,np.full(11,z)]; tb(m,P,.008,VARN,L_('d0a068'),5)
    return m
def signpost():
    m=M(); [tb(m,[[s*.78,-.3,0],[s*.78,.7,0],[s*.78,1.62,0]],[.062,.058,.052],BARK,(1,.95,.9),12,(1,2)) for s in(-1,1)]; bx(m,1.42,.52,.055,WOOD,L_('caa273'),.012,(0,1.18,.045),uvs=.8,xf=None); [lt(m,[(.0001,.012),(.012,.010),(.016,0)],IRON,L_('3a3835'),10,xf=(rx(np.pi/2),(s*.64,1.18+t*.17,.074))) for s in(-1,1) for t in(-1,1)]; return fixwind(m)
def woodpile():
    m=M(); y=.075; n=0
    for row in range(5):
        for i in range(9-row): sp=split(.42,R.uniform(.075,.10),100+n,R.uniform(1.6,2.6)) if R.random()<.75 else logm(.42,R.uniform(.045,.062),200+n,14,6,.02,.02,0); m.join(sp,(ry(np.pi/2+R.normal(0,.04))@rx(R.uniform(0,6.28)),((i-4+row*.5)*.150+R.normal(0,.008),y+row*.118,R.normal(0,.02)))); n+=1
    return m
# ---------------- trees ----------------
CELLS={'g':(0,0,.5,.25),'b':(.5,0,.5,.25),'g2':(0,.25,.5,.25),'dead':(.5,.25,.5,.25),'b2':(.5,.75,.5,.25)}
def tree(seed,H,r0,live,wide,cells,nb,cards=2,seg=4,k=16,dead=8,lean=.02,droop=.35,trunkseg=14):
    rg=np.random.default_rng(seed); m=M(); t=np.linspace(0,1,trunkseg)**1.35; ax=np.c_[np.sin(t*3+rg.uniform(0,6))*lean*H*.25*t,t*H,np.cos(t*2.4+rg.uniform(0,6))*lean*H*.25*t]; th=np.linspace(0,2*np.pi,k+1); P=[];U=[]
    rad=lambda s:r0*(1-s)**.85+.012
    for i,s in enumerate(t): fl=1+.75*np.exp(-s*H/.28)*(1+.5*np.sin(5*th+seed)); rr=rad(s)*fl*(1+.03*np.sin(3*th+s*9)); P.append(np.c_[ax[i,0]+np.cos(th)*rr,np.full(k+1,ax[i,1]-(.25 if i==0 else 0)),ax[i,2]-np.sin(th)*rr]); U.append(np.c_[th/(2*np.pi)*max(1,round(2*np.pi*r0/.5)),np.full(k+1,s*H/.85)])
    m.add(np.vstack(P),grid(k+1,trunkseg),np.vstack(U),BARK,(1,1,1),ao=np.repeat(np.clip(.55+t*3,0,1),k+1)); at=lambda s:np.array([np.interp(s,t,ax[:,a]) for a in range(3)])
    def card(p,d,L,w,cell,rollv,dr,tint,occ):
        x0,y0,cw,ch=CELLS[cell]; d=d/np.linalg.norm(d); side=np.cross(d,[0,1,0]); side/=np.linalg.norm(side)+1e-9; up=np.cross(side,d); s2=side*np.cos(rollv)+up*np.sin(rollv); Q=[];UV=[];C=[]
        for a in range(seg+1): f=a/seg; c=p+d*L*f+np.array([0,-dr*L*f*f,0]); 
        for a in range(seg+1):
            f=a/seg; c=p+d*L*f+np.array([0,-dr*L*f*f,0])
            for sg in(-1,1): Q.append(c+s2*sg*w*.5); UV.append((x0+cw*(.015+.97*f),y0+ch*(.5-sg*.49))); C.append([*tint,1])
        Q=np.array(Q); F=[]; 
        for a in range(seg): b=a*2; F+=[(b,b+1,b+3),(b,b+3,b+2)]
        cen=at(min(1,p[1]/H)); n=Q-cen; n[:,1]=n[:,1]*.4+L*.30; m.add(Q,F,UV,LEAF,np.array(C)[:,:3],n,ao=np.linspace(occ,1,seg+1).repeat(2))
    for i in range(nb):
        u=(i+.5)/nb; s=live+(1-live)*u**.92*.985; p=at(s); a=i*2.39996+rg.normal(0,.25); L=wide*(1-(s-live)/(1-live))**.78*rg.uniform(.78,1.12)+.25; el=np.interp(s,[live,1],[-.10,.75])+rg.normal(0,.08); d=np.array([np.cos(a)*np.cos(el),np.sin(el),np.sin(a)*np.cos(el)]); cell=cells[rg.integers(len(cells))]; tint=np.ones(3)*rg.uniform(.75,1.15)*np.array([rg.uniform(.92,1.08),1,rg.uniform(.9,1.05)]); w=L*.62+.1
        for c in range(cards): card(p,d,L,w,cell,[.0,1.15,-1.15][c]+rg.normal(0,.15),droop*rg.uniform(.7,1.3),tint,.42)
    for i in range(dead): s=rg.uniform(.05,max(live,.08)); a=rg.uniform(0,6.28); d=np.array([np.cos(a),rg.uniform(-.25,.15),np.sin(a)]); card(at(s)+d*rad(s)*.7,d,rg.uniform(.6,1.5),rg.uniform(.4,.8),'dead',rg.uniform(-1.2,1.2),.12,np.ones(3)*.9,.6)
    return m
out=sys.argv[1]; t0=time.time(); reset()
I={}
for i in range(3): I[f'log{i}']=logm([1.95,1.75,2.1][i],[.215,.20,.225][i],20+i,30,24,.06,.05,3,top=.86)
for i in range(3): I[f'split{i}']=split(.44,[.092,.082,.098][i],40+i,[2.2,1.7,2.6][i])
I['round0']=logm(.60,.052,50,16,10,.08,.06,1); I['round1']=logm(.52,.044,51,16,10,.1,.08,1); I['char0']=logm(.58,.055,52,16,10,.15,.05,0,charred=True)
for i in range(5): I[f'stone{i}']=rock(60+i,3,8)
for i in range(3): I[f'boulder{i}']=rock(70+i,4,12)
P,F=ico(2); P=P+P*wob(P,5,.22,2.5,3)[:,None]; m=M(); m.add(P,F,P[:,[0,2]]*.4,CHAR); I['coal']=m
I.update(guitar=guitar(),banjo=banjo(),drum=drum(),harmonica=harmonica(),tentA=tentA(),dome=dome(),lantern=lantern(),axe=axe(),stump=stump(),cooler=cooler(),crate=crate(),chair=chair(),pack=pack(),kettle=kettle(),mug=mug(),stick=stick(),mallow=mallow(),torch=torch(),dock=dock(),canoe=canoe(),sign=signpost(),woodpile=woodpile())
TR=[('spruce',81,17,.23,.13,2.9,['g','g2'],96,9),('pine',82,20,.27,.34,3.1,['b','b2','g2'],74,14),('fir',83,14,.18,.075,2.5,['b','b2'],92,4),('young',84,3.6,.045,.045,1.15,['g','b2'],46,0)]
for n,sd,H,r0,live,wide,ce,nb,dd in TR: I[n]=tree(sd,H,r0,live,wide,ce,nb,2,4 if n!='young' else 3,16 if n!='young' else 8,dd); I[n+'_lo']=tree(sd,H,r0,live,wide*1.08,ce,int(nb*.42),2,2,7,0,trunkseg=6)
DOUBLE={'tentA','dome','chair','canoe'}
# ---- occlusion ----
def occl(m,name,ground=True,n=36,dist=.45):
    P,N,U,C,Mt,F=m.arrays(); lo=P.min(0); hi=P.max(0); size=(hi-lo).max(); d=min(dist,size*.45); V=[Vector(p) for p in P]; T=BVHTree.FromPolygons(V,F.tolist(),epsilon=0); g=np.arange(n)+.5; ph=g*2.39996; z=1-g/n; S=np.c_[np.cos(ph)*np.sqrt(1-z*z),np.sin(ph)*np.sqrt(1-z*z),z]; key,inv=np.unique(np.round(np.c_[P,N*4],3),axis=0,return_inverse=True); inv=inv.ravel(); first=np.full(len(key),-1); first[inv[::-1]]=np.arange(len(P))[::-1]; ao=np.ones(len(key)); gy=lo[1]
    for q,i in enumerate(first):
        nn=N[i]; a=np.array([0,0,1.]) if abs(nn[2])<.9 else np.array([1.,0,0]); t=np.cross(a,nn); t/=np.linalg.norm(t); b=np.cross(nn,t); W=S[:,:1]*t+S[:,1:2]*b+S[:,2:]*nn; o=Vector(P[i]+nn*.004*max(1,size)); h=0
        for w in W:
            r=T.ray_cast(o,Vector(w),d)
            if r[0] is not None: h+=1-(r[3]/d)*.6
            elif ground and w[1]<-.05 and (o[1]-gy)/-w[1]<d: h+=1-((o[1]-gy)/-w[1]/d)*.6
        ao[q]=1-h/n
    return np.clip(ao[inv],0,1)**1.15
hdr=[];blob=b'';tot=0
GND={'log0','log1','log2','tentA','dome','cooler','crate','chair','pack','stump','woodpile','boulder0','boulder1','boulder2','drum'}|{f'stone{i}' for i in range(5)}
for n,m in I.items():
    P,N,U,C,Mt,F=m.arrays(); isT=n.split('_')[0] in('spruce','pine','fir','young')
    if not isT and n not in('mallow','coal'): C[:,3]*=occl(m,n,n in GND)
    v=np.zeros(len(P),dtype=[('p','<f4',3),('n','i1',3),('m','u1'),('uv','<f2',2),('c','u1',4)]); v['p']=P; v['n']=np.round(np.clip(N,-1,1)*127); v['m']=Mt; v['uv']=U; c=np.clip(C,0,1); c[:,:3]=srgb(c[:,:3]); v['c']=np.round(c*255); big=len(P)>65535
    F=F.astype('<u4' if big else '<u2'); o=len(blob); blob+=v.tobytes(); io=len(blob); blob+=F.tobytes(); blob+=b'\0'*((4-len(blob)%4)%4); lo,hi=P.min(0),P.max(0); hdr.append(dict(n=n,vo=o,nv=len(P),io=io,ni=int(F.size),i32=int(big),lo=[round(float(x),4) for x in lo],hi=[round(float(x),4) for x in hi],two=int(n in DOUBLE))); tot+=len(F)
h=json.dumps(hdr,separators=(',',':')).encode(); h+=b' '*((4-len(h)%4)%4); d=struct.pack('<4sI',b'CPM1',len(h))+h+blob; os.makedirs(os.path.dirname(out),exist_ok=True); open(out,'wb').write(d); print('%d meshes, %d tris, %d KB, gz %d KB, %.1fs'%(len(hdr),tot,len(d)//1024,len(gzip.compress(d,6))//1024,time.time()-t0)); print(' '.join(f"{x['n']}:{x['ni']//3}" for x in hdr))
