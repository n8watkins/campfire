"""Rocketbox TGA -> web textures. usage: python -I convert_textures.py <rocketbox> <out> <name>"""
from PIL import Image, ImageChops, ImageDraw, ImageFilter
import numpy as np, sys, os, glob
root,out,name=sys.argv[1:4]
d=f'{root}/Assets/Avatars/Adults/{name}/Textures/'
short=name.replace('Female_Adult_','f').replace('Male_Adult_','m')
def find(s):
    g=glob.glob(d+'*_'+s+'.tga'); return Image.open(g[0]) if g else None
def plain(im,boxes):  # smooth these boxes over, with the weave taken from plain cloth lower down
    k=im.width/1536; G=lambda x,r: x.filter(ImageFilter.GaussianBlur(r*k)); m=Image.new('L',im.size); [ImageDraw.Draw(m).rectangle([v*k for v in x],fill=255) for x in boxes]
    o=ImageChops.offset(im,0,-int(230*k)); return Image.composite(ImageChops.add(G(im,9),ImageChops.subtract(o,G(o,4),1,128),1,-128),im,G(m,3))
tot={}
def save(im,fn,**k):
    p=f'{out}/{fn}'; im.save(p,**k); tot[fn]=os.path.getsize(p)//1024
for part in ('head','body'):
    c=find(part+'_color').convert('RGB'); n=find(part+'_normal').convert('RGB'); s=find(part+'_specular').convert('L')
    if short=='m20' and part=='body': c,n=[plain(x,((98,90,186,128),(1350,90,1454,128))) for x in (c,n)]  # no curved stitching on the back pockets
    for tier,cs,ns in (('hi',2048 if part=='head' else 1536,1024),('lo',1024 if part=='head' else 768,512)):
        save(c.resize((cs,cs),Image.LANCZOS),f'{short}_{part}_c_{tier}.webp',quality=82 if tier=='hi' else 78,method=6)
        a=np.asarray(n.resize((ns,ns),Image.LANCZOS)); b=np.asarray(s.resize((ns,ns),Image.LANCZOS))
        save(Image.fromarray(np.dstack([a[...,0],a[...,1],b])),f'{short}_{part}_n_{tier}.jpg',quality=86,subsampling=0,optimize=True)
o=find('opacity_color')
if o:
    o=o.convert('RGBA')
    for tier,cs in (('hi',1024),('lo',512)): save(o.resize((cs,cs),Image.LANCZOS),f'{short}_hair_c_{tier}.webp',quality=84,alpha_quality=90,method=6,exact=True)
print(short,'hi',sum(v for k,v in tot.items() if '_hi' in k),'KB lo',sum(v for k,v in tot.items() if '_lo' in k),'KB',tot if short in('m10',) else '')
