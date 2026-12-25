"""Shared Blender helpers: numpy meshes, tileable noise, top-down 'photo' passes."""
import bpy, numpy as np, math, os, time
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.use_denoising=False
    s.view_settings.view_transform='Raw'; s.render.film_transparent=True; s.render.dither_intensity=0
    s.cycles.max_bounces=0; s.cycles.use_adaptive_sampling=False; s.render.use_persistent_data=True
    w=bpy.data.worlds.new('w'); s.world=w
    return s
def mesh(name,V,F,col=None,mat=None,smooth=True,uv=None):
    """V (n,3), F (m,3|4) ints, col (n,3|4) vertex colours"""
    me=bpy.data.meshes.new(name); V=np.asarray(V,np.float32); F=np.asarray(F,np.int32)
    me.vertices.add(len(V)); me.vertices.foreach_set('co',V.ravel())
    k=F.shape[1]; me.loops.add(F.size); me.loops.foreach_set('vertex_index',F.ravel())
    me.polygons.add(len(F)); me.polygons.foreach_set('loop_start',np.arange(0,F.size,k,dtype=np.int32))
    try: me.polygons.foreach_set('loop_total',np.full(len(F),k,np.int32))
    except Exception: pass
    me.polygons.foreach_set('use_smooth',np.full(len(F),smooth,bool))
    if col is not None:
        col=np.asarray(col,np.float32); 
        if col.shape[1]==3: col=np.hstack([col,np.ones((len(col),1),np.float32)])
        a=me.color_attributes.new('Col','FLOAT_COLOR','POINT'); a.data.foreach_set('color',col.ravel())
    if uv is not None:
        l=me.uv_layers.new(name='UV'); l.data.foreach_set('uv',np.asarray(uv,np.float32)[F.ravel()].ravel())
    me.update(calc_edges=True); me.validate()
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o)
    if mat: me.materials.append(mat)
    return o
def passmat(kind,ao_dist=0.06,ao_samples=12):
    m=bpy.data.materials.new('P'+kind); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear()
    out=nt.nodes.new('ShaderNodeOutputMaterial'); em=nt.nodes.new('ShaderNodeEmission'); nt.links.new(em.outputs[0],out.inputs[0])
    if kind=='col':
        a=nt.nodes.new('ShaderNodeVertexColor'); a.layer_name='Col'; nt.links.new(a.outputs[0],em.inputs[0])
    elif kind=='nrm':
        g=nt.nodes.new('ShaderNodeNewGeometry'); mv=nt.nodes.new('ShaderNodeVectorMath'); mv.operation='MULTIPLY_ADD'; mv.inputs[1].default_value=(.5,.5,.5); mv.inputs[2].default_value=(.5,.5,.5)
        nt.links.new(g.outputs['Normal'],mv.inputs[0]); nt.links.new(mv.outputs[0],em.inputs[0])
    elif kind=='z':
        g=nt.nodes.new('ShaderNodeNewGeometry'); nt.links.new(g.outputs['Position'],em.inputs[0])
    elif kind=='ao':
        a=nt.nodes.new('ShaderNodeAmbientOcclusion'); a.samples=ao_samples; a.inputs['Distance'].default_value=ao_dist; nt.links.new(a.outputs['AO'],em.inputs[0])
    return m
def ortho(w,h=None,z=5,loc=(0,0),rx=None):
    s=bpy.context.scene; c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=max(w,h or w); c.clip_end=50
    o=bpy.data.objects.new('c',c); s.collection.objects.link(o); o.location=(loc[0],loc[1],z); s.camera=o; return o
def shoot(path,kind,resx,resy=None,spp=8,**k):
    s=bpy.context.scene; s.render.resolution_x=resx; s.render.resolution_y=resy or resx; s.render.resolution_percentage=100; s.cycles.samples=spp
    m=passmat(kind,**k)
    for o in s.objects:
        if o.type=='MESH':
            o.data.materials.clear(); o.data.materials.append(m)
    s.render.image_settings.file_format='OPEN_EXR'; s.render.image_settings.color_mode='RGBA'; s.render.image_settings.color_depth='32'
    s.render.filepath=path; t=time.time(); bpy.ops.render.render(write_still=True)
    im=bpy.data.images.load(path if path.endswith('.exr') else path+'.exr'); a=np.empty(im.size[0]*im.size[1]*4,np.float32); im.pixels.foreach_get(a)
    a=a.reshape(im.size[1],im.size[0],4)[::-1].copy(); bpy.data.images.remove(im); print(kind,resx,'%.1fs'%(time.time()-t),flush=True); return a
# --- tileable noise ---
def tnoise(n,freq,seed,oct=4,gain=.5):
    """tileable fbm on an n x n grid, 0..1-ish"""
    r=np.random.default_rng(seed); out=np.zeros((n,n),np.float32); amp=1; tot=0
    for o in range(oct):
        f=int(freq*2**o); 
        if f>=n: break
        g=r.random((f,f),np.float32); x=np.arange(n)*f/n; i=np.floor(x).astype(int); t=x-i; t=t*t*t*(t*(t*6-15)+10); j=(i+1)%f
        a=g[np.ix_(i,i)]*(1-t)[None]+g[np.ix_(i,j)]*t[None]; b=g[np.ix_(j,i)]*(1-t)[None]+g[np.ix_(j,j)]*t[None]
        out+=amp*(a*(1-t)[:,None]+b*t[:,None]); tot+=amp; amp*=gain
    return out/tot
def tworley(n,cells,seed,k=2,sx=1,sy=1):
    """tileable worley: returns F1,F2 distances and cell id"""
    r=np.random.default_rng(seed); cx,cy=cells*sx,cells*sy; P=r.random((cy,cx,2)); 
    y,x=np.mgrid[0:n,0:n]/n; gx=x*cx; gy=y*cy; ix=np.floor(gx).astype(int); iy=np.floor(gy).astype(int)
    F1=np.full((n,n),9e9); F2=F1.copy(); ID=np.zeros((n,n),int)
    for dy in(-1,0,1):
        for dx in(-1,0,1):
            jx=(ix+dx)%cx; jy=(iy+dy)%cy; p=P[jy,jx]; d=np.hypot(ix+dx+p[...,0]-gx,iy+dy+p[...,1]-gy)
            m=d<F1; F2=np.where(m,F1,np.minimum(F2,d)); ID=np.where(m,jy*cx+jx,ID); F1=np.where(m,d,F1)
    return F1.astype(np.float32),F2.astype(np.float32),ID
def srgb(a): a=np.clip(a,0,1); return np.where(a<=.0031308,a*12.92,1.055*a**(1/2.4)-.055)
def lin(h): h=h.lstrip('#'); c=np.array([int(h[i:i+2],16) for i in(0,2,4)])/255; return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
class Soup:
    """accumulates many small meshes into one"""
    def __init__(s): s.V=[];s.F=[];s.C=[];s.n=0
    def add(s,V,F,C):
        V=np.asarray(V,np.float32); C=np.asarray(C,np.float32); 
        if C.ndim==1: C=np.tile(C,(len(V),1))
        s.V.append(V); s.F.append(np.asarray(F,np.int32)+s.n); s.C.append(C); s.n+=len(V)
    def obj(s,name): return mesh(name,np.vstack(s.V),np.vstack(s.F),np.vstack(s.C))
def tube(P,R,k=5,cap=True):
    """polyline P (n,3), radii R -> quads as tris"""
    P=np.asarray(P,float); n=len(P); T=np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1,keepdims=True)+1e-9
    up=np.array([0,0,1.]) if abs(T[0,2])<.9 else np.array([1.,0,0]); V=[];
    A=np.cross(T,up); A/=np.linalg.norm(A,axis=1,keepdims=True)+1e-9; B=np.cross(T,A)
    th=np.arange(k)*2*np.pi/k
    for i in range(n): V.append(P[i]+R[i]*(np.cos(th)[:,None]*A[i]+np.sin(th)[:,None]*B[i]))
    V=np.vstack(V); F=[]
    for i in range(n-1):
        for j in range(k):
            a=i*k+j;b=i*k+(j+1)%k; F+= [(a,b,b+k),(a,b+k,a+k)]
    if cap:
        for j in range(1,k-1): F+=[(0,j+1,j),((n-1)*k,(n-1)*k+j,(n-1)*k+j+1)]
    return V,np.array(F)
