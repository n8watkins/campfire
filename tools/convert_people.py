"""Rocketbox FBX -> compact .bin characters + shared motion clips.
usage: python -I convert_people.py <rocketbox root> <out dir> people|clips [names...]
Engine space: Y up, metres, characters face +Z."""
import bpy, sys, os, json, struct, gzip, math
import numpy as np
from mathutils import Matrix, Quaternion, Vector
root, out, mode = sys.argv[sys.argv.index('--')+1:][:3] if '--' in sys.argv else sys.argv[1:4]
names = sys.argv[(sys.argv.index('--')+4) if '--' in sys.argv else 4:]
C = Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)))
KEEP = ['Pelvis','Spine','Spine1','Spine2','Neck','Head','LEye','REye']
for s in 'LR':
    KEEP += [f'{s} Clavicle',f'{s} UpperArm',f'{s} Forearm',f'{s} Hand']
    for f in range(5): KEEP += [f'{s} Finger{f}',f'{s} Finger{f}1',f'{s} Finger{f}2']
    KEEP += [f'{s} Thigh',f'{s} Calf',f'{s} Foot',f'{s} Toe0']
KEEP = ['Bip01 '+k for k in KEEP]
VIS = ['PP','FF','TH','DD','KK','CH','SS','nn','RR','aa','E','I','O','U']

def rigid(m):
    l,r,s = m.decompose()
    return Matrix.Translation(l) @ r.to_matrix().to_4x4()

def clear(): bpy.ops.wm.read_factory_settings(use_empty=True)

def arm_and_bones():
    arm = next(o for o in bpy.data.objects if o.type=='ARMATURE')
    return arm

def kept_parent(b):
    p=b.parent
    while p and p.name not in KEEP: p=p.parent
    return p

def person(name):
    clear()
    base=f'{root}/Assets/Avatars/Adults/{name}'
    bpy.ops.import_scene.fbx(filepath=f'{base}/Export/{name}_facial.fbx')
    arm=arm_and_bones(); mesh=next(o for o in bpy.data.objects if o.type=='MESH')
    order=[k for k in KEEP if k in arm.data.bones]
    missing=[k for k in KEEP if k not in order]
    assert not missing,(name,missing)
    W={}
    for b in arm.data.bones: W[b.name]=rigid(C@arm.matrix_world@b.matrix_local)
    bones=[]
    for k in order:
        b=arm.data.bones[k]; p=kept_parent(b)
        loc=(W[p.name].inverted()@W[k]) if p else W[k]
        t=loc.to_translation(); q=loc.to_quaternion()
        inv=W[k].inverted()
        bones.append(dict(n=k[6:],p=order.index(p.name) if p else -1,t=[round(x,6) for x in t],q=[round(x,6) for x in (q.x,q.y,q.z,q.w)],
                          ib=[round(inv[r][c],6) for r in range(3) for c in range(4)]))
    me=mesh.data
    MW=C@mesh.matrix_world
    nv=len(me.vertices)
    co=np.empty(nv*3,np.float32); me.vertices.foreach_get('co',co); co=co.reshape(-1,3)
    M=np.array(MW); R=M[:3,:3]
    P=(co@R.T)+M[:3,3]
    # weights
    gi={}
    for g in mesh.vertex_groups:
        b=arm.data.bones.get(g.name)
        while b and b.name not in KEEP: b=b.parent
        gi[g.index]=order.index(b.name) if b else 0
    J=np.zeros((nv,4),np.uint8); Wt=np.zeros((nv,4),np.float32)
    for v in me.vertices:
        acc={}
        for g in v.groups:
            if g.weight>0: acc[gi[g.group]]=acc.get(gi[g.group],0)+g.weight
        top=sorted(acc.items(),key=lambda x:-x[1])[:4]
        s=sum(w for _,w in top) or 1
        for i,(j,w) in enumerate(top): J[v.index,i]=j; Wt[v.index,i]=w/s
    me.calc_loop_triangles()
    try: me.calc_tangents(uvmap=me.uv_layers[0].name)
    except Exception as e: print('tangent',e)
    nl=len(me.loops)
    vi=np.empty(nl,np.int32); me.loops.foreach_get('vertex_index',vi)
    nr=np.empty(nl*3,np.float32); me.loops.foreach_get('normal',nr); nr=nr.reshape(-1,3)
    tn=np.empty(nl*3,np.float32); me.loops.foreach_get('tangent',tn); tn=tn.reshape(-1,3)
    bs=np.empty(nl,np.float32); me.loops.foreach_get('bitangent_sign',bs)
    uv=np.empty(nl*2,np.float32); me.uv_layers[0].data.foreach_get('uv',uv); uv=uv.reshape(-1,2)
    Rn=R/np.linalg.norm(R,axis=0)
    nr=nr@Rn.T; tn=tn@Rn.T
    nr/=np.maximum(np.linalg.norm(nr,axis=1,keepdims=True),1e-8); tn/=np.maximum(np.linalg.norm(tn,axis=1,keepdims=True),1e-8)
    nt=len(me.loop_triangles)
    tl=np.empty(nt*3,np.int32); me.loop_triangles.foreach_get('loops',tl)
    tm=np.empty(nt,np.int32); me.loop_triangles.foreach_get('material_index',tm)
    mats=[m.name.split('_')[-1] for m in me.materials]
    tl=tl.reshape(-1,3)
    ordm=[mats.index(x) for x in ('head','body','opacity') if x in mats]
    keymap={}; verts=[]; idx=[]; subs=[]
    for mi in ordm:
        st=len(idx)
        for t in tl[tm==mi]:
            for l in t:
                k=(vi[l],mi,tuple(np.round(nr[l]*64).astype(int)),tuple(np.round(uv[l]*4096).astype(int)),bs[l]>0)
                if k not in keymap: keymap[k]=len(verts); verts.append(l)
                idx.append(keymap[k])
        subs.append(dict(m=mats[mi],s=st,c=len(idx)-st))
    L=np.array(verts); V=vi[L]; n=len(L)
    pos=P[V]; lo=pos.min(0); hi=pos.max(0); ext=float((hi-lo).max())
    qp=np.round((pos-lo)/ext*65535).astype(np.uint16)
    qn=np.round(np.clip(nr[L],-1,1)*127).astype(np.int8)
    qt=np.round(np.clip(tn[L],-1,1)*127).astype(np.int8)
    sg=np.where(bs[L]>0,127,-127).astype(np.int8)
    u=uv[L].copy(); u[:,1]=1-u[:,1]
    uvlo=u.min(0); uvext=np.maximum(u.max(0)-uvlo,1e-6)
    qu=np.round((u-uvlo)/uvext*65535).astype(np.uint16)
    qw=np.round(Wt[V]*255).astype(np.int32); qw[:,0]+=255-qw.sum(1); qw=qw.astype(np.uint8)
    # morphs
    kb=me.shape_keys.key_blocks
    basis=np.empty(nv*3,np.float32); kb[0].data.foreach_get('co',basis); basis=basis.reshape(-1,3)
    tris=vi[tl]
    def vnorm(X):
        f=np.cross(X[tris[:,1]]-X[tris[:,0]],X[tris[:,2]]-X[tris[:,0]])
        N=np.zeros_like(X)
        for i in range(3): np.add.at(N,tris[:,i],f)
        return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
    N0=vnorm(basis@R.T)
    morphs=[]; mblob=b''
    want=[k for k in kb if k.name.startswith('AA_VI_') and k.name.split('_')[-1] in VIS]+[k for k in kb if k.name.startswith('AK_')]
    for k in want:
        x=np.empty(nv*3,np.float32); k.data.foreach_get('co',x); x=x.reshape(-1,3)
        d=(x-basis)@R.T
        dn=vnorm(x@R.T)-N0
        dv=d[V]; dnv=dn[V]
        sel=np.nonzero(np.abs(dv).max(1)>8e-5)[0]
        nm=k.name.split('_',3)[-1] if k.name.startswith('AK') else k.name.split('_')[-1]
        nm=k.name[6:] if k.name.startswith('AK_') else k.name.split('_')[-1]
        if len(sel)==0: morphs.append(dict(n=nm,c=0,s=0)); continue
        s=float(np.abs(dv[sel]).max())
        a=np.zeros(len(sel),dtype=[('i','<u2'),('d','<i2',3),('n','i1',3),('z','i1')])
        a['i']=sel; a['d']=np.round(dv[sel]/s*32767); a['n']=np.clip(np.round(dnv[sel]*63),-127,127)
        morphs.append(dict(n=nm,c=int(len(sel)),s=round(s,7)))
        mblob+=a.tobytes()
    vb=np.zeros(n,dtype=[('p','<u2',3),('j0','<u2'),('n','i1',3),('s','i1'),('t','i1',3),('m','u1'),('uv','<u2',2),('j','u1',4),('w','u1',4)])
    vb['p']=qp; vb['n']=qn; vb['s']=sg; vb['t']=qt; vb['uv']=qu; vb['j']=J[V]; vb['w']=qw
    assert n<65536
    ib=np.array(idx,np.uint16).tobytes()
    hdr=dict(name=name,nv=n,ni=len(idx),lo=[float(x) for x in lo],ext=ext,uvlo=[float(x) for x in uvlo],uvext=[float(x) for x in uvext],subs=subs,bones=bones,morphs=morphs,stride=vb.dtype.itemsize,height=float(hi[1]))
    h=json.dumps(hdr,separators=(',',':')).encode(); h+=b' '*((4-len(h)%4)%4)
    blob=struct.pack('<4sI',b'CPL1',len(h))+h+vb.tobytes()
    blob+=ib+b'\0'*((4-len(ib)%4)%4)+mblob
    os.makedirs(out,exist_ok=True)
    fn=name.replace('Female_Adult_','f').replace('Male_Adult_','m')
    open(f'{out}/{fn}.bin','wb').write(blob)
    eye=np.isin(J[V][:,0],[order.index('Bip01 LEye'),order.index('Bip01 REye')]).sum()
    print(fn,'verts',n,'tris',len(idx)//3,'subs',[(s['m'],s['c']//3) for s in subs],'morph',len(mblob)//1024,'KB total',len(blob)//1024,'KB gz',len(gzip.compress(blob,6))//1024,'KB height',round(float(hi[1]),3),'eyeverts',int(eye))

def clip(path):
    clear()
    bpy.ops.import_scene.fbx(filepath=path)
    arm=next(o for o in bpy.data.objects if o.type=='ARMATURE')
    helper=bpy.data.objects.get('MotionExtractionHelper')
    act=arm.animation_data.action; f0,f1=[int(round(x)) for x in act.frame_range]
    order=[k for k in KEEP if k in arm.data.bones]
    miss=[k for k in KEEP if k not in order]
    bpar={k:kept_parent(arm.data.bones[k]) for k in order}
    sc=bpy.context.scene
    n=f1-f0+1
    Q=np.zeros((n,len(KEEP),4),np.float32); Q[...,3]=1
    T=np.zeros((n,3),np.float32); H=np.zeros((n,4),np.float32)
    prev=None
    for i,f in enumerate(range(f0,f1+1)):
        sc.frame_set(f)
        AM=C@arm.matrix_world
        W={k:rigid(AM@arm.pose.bones[k].matrix) for k in order}
        for k in order:
            p=bpar[k]; loc=(W[p.name].inverted()@W[k]) if p else W[k]
            q=loc.to_quaternion(); Q[i,KEEP.index(k)]=(q.x,q.y,q.z,q.w)
            if not p: T[i]=loc.to_translation()
        if helper:
            m=C@helper.matrix_world; t=m.to_translation(); e=(m@C.inverted()).to_euler('YXZ'); H[i]=(*t,e.y)
    # hemisphere
    for i in range(1,n):
        d=(Q[i]*Q[i-1]).sum(-1); Q[i][d<0]*=-1
    return Q,T,H,miss,n

if mode=='people':
    for nme in names: person(nme)
elif mode=='clips':
    import re
    lst=[l.strip() for l in open(names[0]) if '/Animations/' in l and l.strip()]
    part,parts=int(names[1]),int(names[2])
    os.makedirs(out,exist_ok=True)
    for k,l in enumerate(lst):
        if k%parts!=part: continue
        nm=os.path.basename(l).replace('.max.fbx','')
        try:
            Q,T,H,miss,n=clip(f'{root}/{l}')
        except Exception as e: print('FAIL',nm,e); continue
        np.savez(f'{out}/{nm}.npz',Q=Q,T=T,H=H)
        print(nm,'frames',n,'pelvis',np.round(T.min(0),3),np.round(T.max(0),3),'helper',np.round(H[-1]-H[0],3),'miss',len(miss))
