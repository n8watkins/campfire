"""npz clips -> one packed file per body type. usage: python -I pack_clips.py <raw dir> <out dir>"""
import numpy as np, json, struct, sys, os, gzip
raw,out=sys.argv[1:3]
# name: (source, loop?, fps, min seconds, max seconds)
L={ 'idle':('idle_neutral_01',1,15,6,11),'idle2':('idle_neutral_03',1,15,6,12),
 'walk':('walk_neutral',2,30,0,0),'stroll':('walk_slow_01',2,30,0,0),'jog':('run_slow_01',2,30,0,0),'run':('run_neutral',2,30,0,0),
 'sit':('sit_chair_idle_neutral_01',1,15,7,12),'sit2':('sit_chair_idle_relaxed_01',1,15,7,12),'sitlook':('sit_chair_idle_look_around',0,15,0,0),
 'sitshrug':('sit_chair_gestic_shrug_01',0,15,0,0),'sitthink':('sit_chair_gestic_thoughtful',0,15,0,0),'sitface':('sit_chair_idle_touch_face',0,15,0,0),
 'sitdown':('sit_down_chair_01',0,20,0,0),'standup':('sit_stand_up_chair_01',0,20,0,0),
 'crouch':('crouch_idle',1,15,4,9),'crouchuse':('crouch_gestic',1,15,4,9),'crouchin':('crouch_in',0,20,0,0),'crouchout':('crouch_out',0,20,0,0),
 'talk1':('gestic_talk_neutral_01',1,15,8,14),'talk2':('gestic_talk_neutral_02',1,15,8,14),'talk3':('gestic_talk_relaxed_01',1,15,8,14),'talk4':('gestic_talk_excited_01',1,20,7,12),
 'listen':('gestic_listen_neutral_01',1,15,6,11),'laugh':('gestic_laugh_loud',0,20,0,9),'chuckle':('gestic_laugh_low',0,15,0,9),'shrug':('gestic_shrug_01',0,20,0,0),
 'wave':('wave_01',0,20,0,0),'wave2':('wave_02',0,20,0,0),'cheer':('cheer_03',0,20,0,0),'cheer2':('cheer_01',0,20,0,10),
 'clap':('claphands_01',1,30,3,7),'dance1':('dancing_cool',1,20,8,16),'dance2':('dancing_silly',1,20,8,16),'dance3':('dancing_neutral',1,20,8,16),
 'drink':('drink_drinking',0,15,0,12),'look':('idle_look_around_01',0,15,0,0),'look2':('idle_look_around_02',0,15,0,0),'scratch':('idle_scratch_head_01',0,15,0,0),
 'stretch':('idle_stretch_arms_01',0,15,0,0),'yawn':('idle_yawn_01',0,15,0,0)}
def nl(a,b,t):
    d=(a*b).sum(-1,keepdims=True); b=np.where(d<0,-b,b); q=a*(1-t)+b*t
    return q/np.linalg.norm(q,axis=-1,keepdims=True)
def samp(Q,T,H,f):
    i=np.clip(np.floor(f).astype(int),0,len(Q)-1); j=np.minimum(i+1,len(Q)-1); t=(f-i)
    return nl(Q[i],Q[j],t[:,None,None].astype(np.float32)), T[i]*(1-t[:,None])+T[j]*t[:,None], H[i]*(1-t[:,None])+H[j]*t[:,None]
for g in 'mf':
    clips=[];blob=b''
    for nm,(src,mode,fps,lo,hi) in L.items():
        p=f'{raw}/{g}_{src}.npz'
        if not os.path.exists(p): print('missing',p); continue
        z=np.load(p); Q,T,H=z['Q'],z['T'].copy(),z['H'].copy()
        H=H-H[0]; T[:,0]-=H[:,0]; T[:,2]-=H[:,2]
        n=len(Q); speed=0.
        if mode==2:
            # locomotion: last frame == first frame of next cycle
            dur=(n-1)/30; speed=float(H[-1,2]/dur); k=int(round(dur*fps)); f=np.arange(k)*(n-1)/k
            q,t,h=samp(Q,T,H,f)
            H2=np.zeros((k,2),np.float32)
        elif mode==1:
            lo_,hi_=int(lo*30),min(int(hi*30),n-1)
            sel=[i for i in range(Q.shape[1])]
            best=(9e9,0,n-1); xf=12
            st=3
            A=Q[::st].reshape(len(Q[::st]),-1)
            D=1-np.abs(np.einsum('aij,bij->abi',Q[::st],Q[::st])).mean(-1)
            for a in range(0,D.shape[0]):
                for b in range(a+lo_//st,min(a+hi_//st+1,D.shape[1])):
                    c=D[a,b]+0.4*np.abs(T[a*st]-T[b*st]).sum()-0.00002*(b-a)
                    if a*st>=xf and c<best[0]: best=(c,a*st,b*st)
            _,a,b=best
            k=int(round((b-a)/30*fps)); f=a+np.arange(k)*(b-a)/k
            q,t,h=samp(Q,T,H,f)
            # crossfade tail toward the frames just before the loop start
            m=max(2,int(xf/30*fps))
            for i in range(m):
                w=(i+1)/(m+1); fi=np.array([a-(m-i)*30/fps]); q2,t2,_=samp(Q,T,H,np.maximum(fi,0))
                idx=k-m+i; q[idx]=nl(q[idx],q2[0],np.float32(w)); t[idx]=t[idx]*(1-w)+t2[0]*w
            H2=np.zeros((k,2),np.float32)
        else:
            e=n-1 if not hi else min(n-1,int(hi*30)); k=int(round(e/30*fps))+1; f=np.arange(k)*e/(k-1)
            q,t,h=samp(Q,T,H,f); H2=h[:,[0,2]].astype(np.float32)
        q=np.where(q[...,3:]<0,-q,q)
        ang=[2*np.degrees(np.arccos(np.clip(np.abs((q[:,j]*q[0,j]).sum(-1)).min(),0,1))) for j in range(q.shape[1])]
        dyn=[j for j in range(q.shape[1]) if ang[j]>0.7]
        const=np.round(q.mean(0)/np.linalg.norm(q.mean(0),axis=-1,keepdims=True)*32767).astype(np.int16)
        off=len(blob)
        blob+=const.tobytes()
        blob+=np.round(q[:,dyn,:3]*32767).astype(np.int16).tobytes()
        blob+=np.round(np.concatenate([t,H2],1)*8000).astype(np.int16).tobytes()
        blob+=b'\0'*((4-len(blob)%4)%4)
        clips.append(dict(n=nm,k=int(q.shape[0]),fps=fps,loop=1 if mode else 0,speed=round(speed,4),dyn=dyn,o=off))
    rest=float(np.load(f'{raw}/{g}_idle_breathe_01.npz')['T'][0,1])
    h=json.dumps(dict(hip=round(rest,4),nb=int(q.shape[1]),clips=clips),separators=(',',':')).encode(); h+=b' '*((4-len(h)%4)%4)
    d=struct.pack('<4sI',b'CPC1',len(h))+h+blob
    os.makedirs(out,exist_ok=True); open(f'{out}/clips_{g}.bin','wb').write(d)
    print(g,len(clips),'clips',len(d)//1024,'KB gz',len(gzip.compress(d,6))//1024,'KB','hip',rest)
    print(' '.join(f"{c['n']}:{c['k']/c['fps']:.1f}s/{len(c['dyn'])}b" for c in clips), {c['n']:c['speed'] for c in clips if c['speed']})
