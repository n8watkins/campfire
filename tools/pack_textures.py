"""environment textures -> web sizes. usage: pack_textures.py <src> <out> [names]"""
from PIL import Image
import sys, os
src,out=sys.argv[1:3]; only=sys.argv[3:]; os.makedirs(out,exist_ok=True); tot={'hi':0,'lo':0}; rep=[]
def put(im,fn,tier,**k): p=f'{out}/{fn}_{tier}.{"webp" if k.pop("w",1) else "jpg"}'; im.save(p,**k); s=os.path.getsize(p)//1024; tot[tier]+=s; rep.append(f'{os.path.basename(p)}:{s}')
def tile(im,n): 
    o=Image.new(im.mode,(im.width*n,im.height*n)); [o.paste(im,(x*im.width,y*im.height)) for x in range(n) for y in range(n)]; return o
for n in ('floor','dirt','shore','bark','wood','endgrain','rock','char','cloth'):
    if only and n not in only: continue
    c=Image.open(f'{src}/{n}_c.png').convert('RGB'); m=Image.open(f'{src}/{n}_n.png').convert('RGB')
    if n=='cloth': c=tile(c,2); m=tile(m,2)
    g=n in('floor','dirt','shore')
    for tier,cs,ns,qc,qn in (('hi',2048 if n in('floor','dirt') else 1024,1024,74 if g else 82,84),('lo',1024 if g else 512,512,70 if g else 78,82)):
        put(c.resize((cs,cs),Image.LANCZOS),n+'_c',tier,quality=qc,method=6); put(m.resize((ns,ns),Image.LANCZOS),n+'_n',tier,w=0,quality=qn,subsampling=0,optimize=True)
if only: print(rep); sys.exit()
f=Image.open(f'{src}/foliage_c.png'); fn=Image.open(f'{src}/foliage_n.png')
for tier,s_,n_ in(('hi',2048,1024),('lo',1024,512)): put(f.resize((s_,s_),Image.LANCZOS),'foliage_c',tier,quality=80,alpha_quality=88,method=6,exact=True); put(fn.resize((n_,n_),Image.LANCZOS),'foliage_n',tier,w=0,quality=84,subsampling=0,optimize=True)
print(tot,' '.join(rep))
