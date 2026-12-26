// GLSL library. Everything is lit by the same few functions so people, trees and ground sit in one picture.
export const FRAME = `
layout(std140) uniform Frame {
  mat4 uVP; mat4 uView; mat4 uIVP; mat4 uMoonM; mat4 uFireM[4];
  vec4 uCam;    // xyz, time
  vec4 uRes;    // w h 1/w 1/h
  vec4 uFire;   // xyz of the light centre, intensity
  vec4 uFireC;  // rgb, flame height
  vec4 uMoonD;  // to the moon, shadow strength
  vec4 uMoonC;  // rgb, moon texel
  vec4 uSkyA;   // ambient from above, exposure
  vec4 uGndA;   // ambient from below, water level
  vec4 uFog;    // density, fire scatter, height falloff, haze
  vec4 uWind;   // x z strength phase
  vec4 uShP;    // atlas texel, pcf radius, normal offset, on
  vec4 uN;      // lamps, occluders, quality, fire bed heat
  vec4 uLampP[8]; vec4 uLampC[8]; vec4 uLampD[8];
  vec4 uOcc[40];
};
#define TIME uCam.w
`;
export const UTIL = `
const float PI=3.14159265;
float sat(float x){return clamp(x,0.,1.);} vec3 sat3(vec3 x){return clamp(x,0.,1.);} float sq(float x){return x*x;}
float hash12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 hash22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+vec2(17.1,9.2);a*=.5;}return s;}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
/* black body, tuned the way a camera balanced a little cool of firelight sees it */
vec3 heat(float t){ t=max(t,0.); return vec3(t, pow(t,1.7)*.42, t*t*t*.055); }
`;
export const LIGHT = `
uniform highp sampler2DShadow uShF; uniform highp sampler2DShadow uShM;
struct Surf{vec3 p,N,G,alb,sss;float ro,f0,ao,metal,trans,cloth;};
float fireShadow(vec3 wp,vec3 G,float ndl){
  if(uShP.w<.5) return 1.;
  vec3 d=wp-uFire.xyz; float dist=length(d); wp+=G*uShP.z*(1.+dist*.35)*(1.5-sat(ndl)); d=wp-uFire.xyz;
  int f; if(abs(d.x)>abs(d.z)) f=d.x>0.?0:1; else f=d.z>0.?2:3;
  vec4 c=uFireM[f]*vec4(wp,1.); vec3 n=c.xyz/c.w; float ed=max(abs(n.y),0.); if(n.z>1.||ed>.985||c.w<.3) return 1.;
  vec2 uv=(n.xy*.5+.5)*.5+vec2(f&1,f>>1)*.5; float z=n.z*.5+.5-.0004; vec2 tx=vec2(uShP.x);
  float r=uShP.y*(1.+dist*.12); float s=0.;
#if QUALITY>1
  float a=ign(gl_FragCoord.xy)*1.2; vec2 cs=vec2(cos(a),sin(a))*r;
  const vec2 K[12]=vec2[12](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893),vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.092,.05));
  for(int i=0;i<12;i++){vec2 k=K[i];s+=texture(uShF,vec3(uv+vec2(k.x*cs.x-k.y*cs.y,k.x*cs.y+k.y*cs.x)*tx,z));} s/=12.;
#else
  s=texture(uShF,vec3(uv,z))*.28; for(int i=0;i<4;i++){vec2 k=vec2((i&1)*2-1,(i>>1)*2-1);s+=.18*texture(uShF,vec3(uv+k*tx*r*.7,z));}
#endif
  return mix(s,1.,smoothstep(.9,.985,ed));
}
float moonShadow(vec3 wp,vec3 G){
  if(uMoonD.w<.01) return 1.; wp+=G*.06; vec4 c=uMoonM*vec4(wp,1.); vec3 n=c.xyz*.5+.5; vec2 e=abs(c.xy); float ed=max(e.x,e.y); if(ed>.99||n.z>1.) return .55;
  float s=0.; for(int i=0;i<4;i++){vec2 k=vec2((i&1)*2-1,(i>>1)*2-1);s+=.25*texture(uShM,vec3(n.xy+k*uMoonC.w*.8,n.z-.0012));} return mix(1.-uMoonD.w*(1.-s),.55,smoothstep(.8,.99,ed));
}
/* people and logs darken the ground they touch */
float occl(vec3 p,vec3 N){ float o=1.; int n=int(uN.y); for(int i=0;i<n;i++){vec4 s=uOcc[i];vec3 d=s.xyz-p;float l2=dot(d,d);if(l2>s.w*s.w*22.)continue;float l=sqrt(l2);o*=1.-sat(dot(N,d)/l*.65+.35)*sat(s.w*s.w/l2)*(1.-smoothstep(12.,22.,l2/(s.w*s.w)));}return o; }
float D_GGX(float a,float nh){float a2=a*a,d=nh*nh*(a2-1.)+1.;return a2/(PI*d*d);}
float V_S(float a,float nv,float nl){float a2=a*a;return .5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2)+1e-5);}
vec3 specular(Surf s,vec3 V,vec3 L,float a,float norm){ vec3 H=normalize(V+L);float nl=sat(dot(s.N,L)),nv=abs(dot(s.N,V))+1e-4,nh=sat(dot(s.N,H)),vh=sat(dot(V,H));vec3 F0=mix(vec3(s.f0),s.alb,s.metal);vec3 F=F0+(1.-F0)*pow(1.-vh,5.);return F*(min(D_GGX(a,nh)*norm,40.)*V_S(a,nv,nl)*nl); }
vec3 diffuseTerm(Surf s,float ndl){ vec3 w=s.sss; return sat3((ndl+w)/((1.+w)*(1.+w))); }
vec3 shade(Surf s){
  vec3 V=normalize(uCam.xyz-s.p); float a=max(s.ro*s.ro,.003); vec3 dif=s.alb*(1.-s.metal); vec3 o=vec3(0.);
  // --- the fire: an upright glowing column, not a point
  { vec3 d=uFire.xyz-s.p; float r2=dot(d,d),r=sqrt(r2); vec3 L=d/r; float ndl=dot(s.N,L); float sh=fireShadow(s.p,s.G,dot(s.G,L));
    vec3 I=uFireC.rgb*uFire.w*(1.+r2*.016)/(r2+.85); vec3 e=diffuseTerm(s,ndl)*dif/PI;
    e+=s.trans*dif*sat(-ndl)*.55/PI;
    vec3 R=reflect(-V,s.N); vec3 b=uFire.xyz-vec3(0.,uFireC.w*.45,0.)-s.p, ax=vec3(0.,uFireC.w,0.); float RoA=dot(R,ax),t=sat((dot(b,R)*RoA-dot(b,ax))/(dot(ax,ax)-RoA*RoA+1e-4)); vec3 c=b+ax*t; vec3 cr=dot(c,R)*R-c; c+=cr*sat(.12/length(cr)); float cl=length(c); float a2=sat(a+.12/cl);
    e+=specular(s,V,c/cl,a,sq(a/a2)*step(-.2,ndl)*(.35+.65*s.ao));
    if(s.cloth>0.) e+=s.cloth*dif*pow(1.-sat(dot(V,s.N)),3.)*sat(ndl+.3)*.35;
    o+=e*I*sh*mix(1.,s.ao,.35);
    // warm light coming back up off the lit ground
    o+=dif*uFireC.rgb*vec3(1.,.72,.5)*uFire.w*s.ao*(.62-.38*s.N.y)*.016/(1.+r2*.16);
  }
  // --- moon
  { float ndl=dot(s.N,uMoonD.xyz); float sh=moonShadow(s.p,s.G); vec3 e=diffuseTerm(s,ndl)*dif/PI+s.trans*dif*sat(-ndl)*.4/PI+specular(s,V,uMoonD.xyz,max(a,.02),1.)*s.ao; o+=e*uMoonC.rgb*sh; }
  // --- lanterns and torches
  int n=int(uN.x); for(int i=0;i<n;i++){ vec3 d=uLampP[i].xyz-s.p; float r2=dot(d,d),rm=uLampP[i].w; if(r2>rm*rm) continue; float r=sqrt(r2); vec3 L=d/r; float at=sq(1.-sq(r2/(rm*rm)))/(r2+.03); if(uLampD[i].w>-1.){float c=dot(-L,uLampD[i].xyz);at*=smoothstep(uLampD[i].w,mix(uLampD[i].w,1.,.55),c)*(.75+.25*smoothstep(.985,.999,c));} float ndl=dot(s.N,L); o+=(diffuseTerm(s,ndl)*dif/PI+s.trans*dif*sat(-ndl)*.5/PI+specular(s,V,L,max(a,.02),1.))*uLampC[i].rgb*at*mix(1.,s.ao,.5); }
  // --- night sky
  float up=s.N.y*.5+.5; vec3 amb=mix(uGndA.rgb,uSkyA.rgb,up); o+=dif*amb*s.ao; vec3 R=reflect(-V,s.N); float fr=pow(1.-sat(dot(V,s.N)),5.); vec3 F0=mix(vec3(s.f0),s.alb,s.metal); o+=(F0+fr*.25*(1.-s.ro))*mix(uGndA.rgb,uSkyA.rgb*1.6,sat(R.y*1.5+.4))*s.ao*(1.-s.ro*.6);
  return o;
}
vec3 fogged(vec3 c,vec3 p){ float d=distance(p,uCam.xyz); float h=exp(-max(p.y,0.)*uFog.z); float f=1.-exp(-d*uFog.x*(.35+.65*h)); return mix(c,uGndA.rgb*uFog.w,f); }
mat3 tbn(vec3 N,vec3 p,vec2 uv){ vec3 a=dFdx(p),b=dFdy(p);vec2 u=dFdx(uv),v=dFdy(uv);vec3 q=cross(b,N),r=cross(N,a);vec3 T=q*u.x+r*v.x,B=q*u.y+r*v.y;float m=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20));return mat3(T*m,B*m,N); }
`;

// ---------------------------------------------------------------- props (instanced)
export const PROP_VS = `
in vec3 aPos; in vec4 aNrm; in vec2 aUV; in vec4 aCol; in vec4 iA,iB,iC,iD;
out vec3 vP; out vec3 vN; out vec2 vUV; out vec4 vC; flat out int vM; out vec4 vI;
void main(){ vec4 p=vec4(aPos,1.); vec3 wp=vec3(dot(iA,p),dot(iB,p),dot(iC,p)); vM=int(aNrm.w+.5);
#ifdef WIND
  { float ph=iA.w*.7+iC.w*1.3, h=max(0.,wp.y-iB.w); float leaf=step(15.5,aNrm.w); float gust=uWind.z*(.6+.4*sin(uWind.w*.5+iA.w*.12+iC.w*.09));
#ifdef PLANT
    float b=h*h*.20; 
#else
    float b=h*h*.00075;
#endif
    wp.xz+=uWind.xy*gust*b*(1.+.5*sin(uWind.w*1.3+ph)); wp+=vec3(sin(uWind.w*2.9+wp.x*2.1+wp.y*1.3),.6*sin(uWind.w*3.7+wp.z*2.3),cos(uWind.w*2.6+wp.z*1.9))*gust*leaf*min(h,1.)*.014; }
#endif
  vec3 n=aNrm.xyz; vP=wp; vN=vec3(dot(iA.xyz,n),dot(iB.xyz,n),dot(iC.xyz,n)); vUV=aUV; vC=vec4(pow(aCol.rgb,vec3(2.2)),aCol.a); vI=iD;
#ifdef SHADOW
  gl_Position=uSM*vec4(wp,1.);
#else
  gl_Position=uVP*vec4(wp,1.);
#endif
}`;
// material table: layer, roughness, f0, metal
export const MATS = `
const vec4 MT[17]=vec4[17](vec4(0,.92,.03,0),vec4(1,.74,.035,0),vec4(2,.85,.03,0),vec4(3,.82,.035,0),vec4(4,.95,.03,0),vec4(5,.93,.03,0),vec4(6,.40,.045,0),vec4(6,.26,.6,1),vec4(6,.55,.5,1),vec4(5,.95,.02,0),vec4(1,.24,.045,0),vec4(6,.12,.05,0),vec4(6,.8,.04,0),vec4(6,.62,.04,0),vec4(6,.72,.035,0),vec4(5,.88,.03,0),vec4(0,.8,.03,0));
const vec2 MN[17]=vec2[17](vec2(.95,1.0),vec2(.9,1.),vec2(1.,1.),vec2(1.15,1.),vec2(1.4,1.),vec2(.55,2.2),vec2(.0,1.),vec2(.0,1.),vec2(.0,1.),vec2(.8,1.),vec2(.10,1.),vec2(0.,1.),vec2(0.,1.),vec2(0.,1.),vec2(0.,1.),vec2(.45,2.),vec2(0.,1.));
`;
export const PROP_FS = `
in vec3 vP; in vec3 vN; in vec2 vUV; in vec4 vC; flat in int vM; in vec4 vI;
uniform sampler2DArray uMatC,uMatN; uniform float uTwo; out vec4 oC;
void main(){ int m=vM; vec4 T=MT[m]; vec2 k=MN[m]; vec2 uv=vUV*k.y; vec3 G=normalize(vN); if(!gl_FrontFacing&&uTwo>.5) G=-G; vec3 N=G; vec3 c=vC.rgb; float hgt=.5;
  if(T.x<5.5){ vec3 tc=texture(uMatC,vec3(uv,T.x)).rgb; vec3 tn=texture(uMatN,vec3(uv,T.x)).rgb; hgt=tn.b; if(m==0) tc=mix(tc,vec3(.060,.045,.036),.38); c*=m==10?mix(vec3(.62),tc*2.6,.62):tc*(m==5||m==9||m==15?2.1:1.); vec2 n=(tn.rg*2.-1.)*k.x; N=normalize(tbn(G,vP,uv)*vec3(n.x,-n.y,sqrt(max(.05,1.-dot(n,n))))); }
  Surf s; s.p=vP; s.N=N; s.G=G; s.alb=c*vI.rgb; s.ro=T.y; s.f0=T.z; s.metal=T.w; s.ao=vC.a; s.sss=vec3(0.); s.trans=0.; s.cloth=(m==5||m==9||m==15)?.6:0.;
  if(T.x>5.5&&T.w<.5) s.ro=clamp(s.ro+(vn(vUV*90.)-.5)*.12,.05,1.);
  if(m==0||m==3||m==4) s.ao*=mix(.55,1.,sat(hgt*1.4));
  vec3 em=vec3(0.);
  if(m==4){ // charcoal: vI.a is how hot this piece is
    float t=TIME; vec2 q=vP.xz*9.+vP.y*7.; float br=.55+.45*sin(t*1.3+vn(q*.7)*9.)*vn(q+vec2(t*.35,-t*.22)); float crack=pow(1.-hgt,2.2)*1.5+.10; float hot=vI.a*uN.w; float e=hot*(crack*.95+smoothstep(.62,.95,vn(q*2.1+t*.13))*.35)*br; em=heat(sat(e*.85)*1.25)*3.0*smoothstep(.02,.35,hot); s.alb*=mix(1.,.55,sat(hot)); }
  if(m<=2&&vI.a>0.){ float q=vn(vP.xz*21.+vP.y*17.)*.6+vn(vP.xz*55.-vP.y*37.)*.4; float ch=smoothstep(q-.22,q+.10,vI.a*1.25); s.alb=mix(s.alb,vec3(.013,.012,.012)*(1.+3.*hgt),ch); s.ro=mix(s.ro,.96,ch); float t=TIME; float br=.55+.45*sin(t*1.6+q*19.)*vn(vP.xz*6.+t*.4); float rim=smoothstep(.0,.35,ch)*smoothstep(1.,.45,ch); em=heat((rim*1.15+ch*pow(1.-hgt,2.)*1.5*vI.a)*br*uN.w)*4.5; }
  if(m==14){ // marshmallow, vI.a = toast
    float t=vI.a+(vn(vUV*vec2(5.,3.)+3.)-.5)*.35*sat(vI.a*3.); vec3 w=vec3(.90,.87,.80),g=vec3(.72,.40,.13),d=vec3(.16,.07,.03),b=vec3(.012,.010,.009); s.alb=t<.4?mix(w,g,sat(t/.4)):t<.8?mix(g,d,sat((t-.4)/.4)):mix(d,b,sat((t-.8)/.2)); s.sss=vec3(.5,.36,.22)*(1.-sat(vI.a)); s.ro=mix(.75,.35,sat(t*1.4)); if(vI.a>1.) em=heat(.8+.4*vn(vP.xy*60.-vec2(0.,TIME*4.)))*1.5; }
  if(m==11) em=vC.rgb*vI.a*7.;
  if(m==15){ s.trans=.55; em=s.alb*vec3(1.,.62,.30)*vI.a*(.55+.45*sat(1.-abs(vP.y-.55)))*(.75+.25*N.y); }
  s.ao*=occl(vP,G);
  vec3 o=shade(s)+em; oC=vec4(fogged(o,vP),1.);
}`;
// ---------------------------------------------------------------- foliage cards
export const LEAF_FS = `
in vec3 vP; in vec3 vN; in vec2 vUV; in vec4 vC; flat in int vM; in vec4 vI;
uniform sampler2D uFolC,uFolN; out vec4 oC;
void main(){ vec4 t=texture(uFolC,vUV); vec2 dx=dFdx(vUV)*2048.,dy=dFdy(vUV)*2048.; float lod=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))); float a=t.a*(1.+lod*.28);
#ifdef SHADOW
  if(a<.42) discard; }
#else
  
#ifdef A2C
  a=sat((a-.42)/max(fwidth(a),.02)+.5); if(a<.05) discard;
#else
  if(a<.45) discard; a=1.;
#endif

  
#ifndef PLANT
  if(ign(gl_FragCoord.xy)>smoothstep(.45,1.5,distance(vP,uCam.xyz))) discard;
#endif
  vec3 tn=texture(uFolN,vUV).rgb; vec3 G=normalize(vN); vec3 V=normalize(uCam.xyz-vP); vec3 N=normalize(G+vec3(tn.r*2.-1.,0.,tn.g*2.-1.)*.55);
  Surf s; s.p=vP; s.N=N; s.G=G; s.alb=t.rgb*vC.rgb*vI.rgb*1.05; s.ro=.82; s.f0=.016; s.metal=0.; s.ao=vC.a*mix(.6,1.,tn.b); s.sss=vec3(.35,.4,.2); s.trans=.42; s.cloth=0.; s.alb*=mix(vec3(1.),vec3(.62,.70,.62),smoothstep(6.,16.,length(vP.xz)));
  oC=vec4(fogged(shade(s),vP),a); }
#endif
`;
// ---------------------------------------------------------------- terrain
export const TERR_VS = `in vec3 aPos; in vec4 aNrm; out vec3 vP; out vec3 vN; out float vMac; void main(){ vP=aPos; vN=aNrm.xyz; vMac=fbm(aPos.xz*.13); gl_Position=uVP*vec4(aPos,1.); }`;
export const TERR_FS = `
in vec3 vP; in vec3 vN; in float vMac; uniform sampler2DArray uGC,uGN; uniform sampler2D uSplat; uniform vec4 uSplatR; out vec4 oC;
vec3 gc(vec2 uv,float l){ vec3 c=texture(uGC,vec3(uv,l)).rgb; return c; }
void main(){ vec3 G=normalize(vN); vec2 p=vP.xz; vec4 sp=texture(uSplat,(p-uSplatR.xy)*uSplatR.zw);
  vec2 u1=p*.5; vec2 u2=mat2(.8,.6,-.6,.8)*p*.31+.37;
  float nb=smoothstep(.35,.65,vn(p*.55+3.));
  vec3 c0=gc(u1,0.),n0=texture(uGN,vec3(u1,0.)).rgb;
#if QUALITY>1
  vec3 c0b=gc(u2,0.),n0b=texture(uGN,vec3(u2,0.)).rgb; n0b.rg=(mat2(.8,-.6,.6,.8)*(n0b.rg*2.-1.))*.5+.5; float hb=sat((n0b.b-n0.b)*2.5+nb*2.-.5); c0=mix(c0,c0b,hb); n0=mix(n0,n0b,hb);
#endif
  vec3 c1=gc(u1*1.07+.2,1.),n1=texture(uGN,vec3(u1*1.07+.2,1.)).rgb; vec3 c2=gc(u1*.9,2.),n2=texture(uGN,vec3(u1*.9,2.)).rgb;
  float w1=sat((sp.r*1.7-.35+(n1.b-n0.b)*.7-(1.-sp.r)*n0.b*.5)*3.), w2=sat((sp.g*1.6-.3+(n2.b-.5)*.6)*3.);
  vec3 c=mix(mix(c0,c1,w1),c2,w2),n=mix(mix(n0,n1,w1),n2,w2);
  c*=.72+.56*vMac; c=mix(c,c*vec3(.72,.95,.58),sat(sp.b*1.3-.15)*(1.-w1)*(1.-w2));
  float ash=smoothstep(.95,.45,length(p)+.25*vn(p*7.)); c=mix(c,vec3(.105,.095,.088)*(.35+1.1*n1.b),ash*.85); float scorch=smoothstep(1.7,.7,length(p)+.35*vn(p*4.)); c*=1.-.55*scorch*(1.-ash);
  float wet=smoothstep(.34,.03,vP.y-uGndA.w); c*=1.-.55*wet; 
  vec2 nn=(n.rg*2.-1.)*mix(1.15,.5,ash); vec3 T=normalize(vec3(1.,0.,0.)-G*G.x),B=normalize(vec3(0.,0.,-1.)+G*G.z); vec3 N=normalize(T*nn.x+B*nn.y+G*sqrt(max(.08,1.-dot(nn,nn))));
  Surf s; s.p=vP; s.N=N; s.G=G; s.alb=c; s.ro=mix(.93,.42,wet); s.f0=mix(.022,.02,wet); s.metal=0.; s.sss=vec3(0.); s.trans=0.; s.cloth=.25; s.ao=sp.a*mix(.55,1.,sat(n.b*1.5))*occl(vP,G);
  vec3 o=shade(s); float hot=uN.w*smoothstep(.62,.2,length(p)); if(hot>.0){ float e=smoothstep(.35,.9,vn(p*26.+TIME*.05)*.7+vn(p*61.)*.4)*(.6+.4*sin(TIME*1.1+vn(p*9.)*12.)); o+=heat(hot*e*1.1)*2.2*hot; }
  oC=vec4(fogged(o,vP),1.); }`;
// ---------------------------------------------------------------- people
export const SKIN_VS = `
layout(std140) uniform Bones { vec4 uB[162]; vec4 uTint; };
in vec3 aPos; in vec4 aNrm; in vec4 aTan; in vec2 aUV; in uvec4 aJ; in vec4 aW; in vec3 aMor; in vec3 aMorN;
uniform vec4 uQ0,uQ1; out vec3 vP; out vec3 vN; out vec4 vT; out vec2 vUV; out float vSk; out float vEye; out float vAO;
void main(){ vAO=max(aTan.w,0.); vec3 p=uQ0.xyz+aPos*uQ0.w+aMor*.1; vec3 n=normalize(aNrm.xyz+aMorN*2.); vec4 P=vec4(p,1.); vec4 r0=vec4(0.),r1=vec4(0.),r2=vec4(0.);
  for(int i=0;i<4;i++){ int j=int(aJ[i])*3; float w=aW[i]; r0+=uB[j]*w; r1+=uB[j+1]*w; r2+=uB[j+2]*w; }
  vP=vec3(dot(r0,P),dot(r1,P),dot(r2,P)); vN=vec3(dot(r0.xyz,n),dot(r1.xyz,n),dot(r2.xyz,n)); vT=vec4(dot(r0.xyz,aTan.xyz),dot(r1.xyz,aTan.xyz),dot(r2.xyz,aTan.xyz),aNrm.w);
  vUV=uQ1.xy+aUV*uQ1.zw; uint j=aJ.x; vEye=(j==6u||j==7u)?1.:0.; vSk=((j>=11u&&j<=26u)||(j>=34u&&j<=49u))?1.:0.; if(j==5u||j==4u) vSk=1.;
#ifdef SHADOW
  gl_Position=uSM*vec4(vP,1.);
#else
  gl_Position=uVP*vec4(vP,1.);
#endif
}`;
export const SKIN_FS = `
in vec3 vP; in vec3 vN; in vec4 vT; in vec2 vUV; in float vSk; in float vEye; in float vAO; uniform sampler2D uC,uNS; uniform float uPart; out vec4 oC;
#ifdef HAIR
#ifdef SHADOW
void main(){ if(texture(uC,vUV).a<.5) discard; }
#else
void main(){ vec4 t=texture(uC,vUV); vec2 sz=vec2(textureSize(uC,0)); vec2 dx=dFdx(vUV)*sz,dy=dFdy(vUV)*sz; float lod=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))); float a=t.a*(1.+lod*.2);
  // strands seen edge on are just bright slivers: let them go
  a*=smoothstep(.10,.34,abs(dot(normalize(cross(dFdx(vP),dFdy(vP))),normalize(uCam.xyz-vP))));
#ifdef A2C
  a=sat((a-.45)/max(fwidth(a),.04)+.5); if(a<.04) discard;
#else
  if(a<.45) discard; a=1.;
#endif

  vec3 G=normalize(vN); if(!gl_FrontFacing) G=-G; Surf s; s.p=vP; s.N=G; s.G=vec3(0.); s.alb=t.rgb; s.ro=.66; s.f0=.026; s.metal=0.; s.ao=1.5*mix(.30,1.,smoothstep(0.,.8,vAO)); s.sss=vec3(.25); s.trans=.12; s.cloth=0.; oC=vec4(fogged(shade(s),vP),a); }
#endif
#else
void main(){ vec3 c=texture(uC,vUV).rgb; vec3 ns=texture(uNS,vUV).rgb; vec3 G=normalize(vN); vec3 T=normalize(vT.xyz-G*dot(vT.xyz,G)); vec3 B=cross(G,T)*sign(vT.w); vec2 n=(ns.rg*2.-1.); vec3 N=normalize(T*n.x+B*n.y+G*sqrt(max(.1,1.-dot(n,n))));
  float sp=ns.b; Surf s; s.p=vP; s.N=N; s.G=G; s.alb=c; s.metal=0.; s.trans=0.; float skin=uPart<.5?1.:vSk; float lum=dot(c,vec3(.3,.6,.1)); 
  float isSkin=skin*smoothstep(.015,.10,lum)*smoothstep(1.02,1.18,c.r/max(c.g,.004)); s.sss=vec3(.42,.16,.09)*isSkin; s.ro=clamp(mix(.86,.30,sqrt(sp)*1.15),.28,.92); s.f0=mix(.022+sp*.10,.03,isSkin); if(isSkin>.5) s.ro=clamp(s.ro,.36,.62); s.cloth=(1.-skin)*.55;
  if(vEye>.5){ s.ro=.055; s.f0=.03; s.N=normalize(mix(N,G,.85)); s.sss=vec3(.2,.08,.06); }
  if(uPart>.5&&vSk<.5) s.alb*=uTint.rgb;
  // teeth and tongue: dark behind closed lips, and lit when the mouth opens. They were painted for daylight, too dark for a
  // fire, and the shadow map is too coarse to know that light gets in between the lips: they ask for theirs just outside
  // (the mouth's corner of the picture is used for some hair as well, but only the mouth hangs on the head's own bones)
  float gap=uPart<.5&&vSk>.99?uPart/.45*step(fract(vUV.x),.205)*step(.62,fract(vUV.y)):0.; if(gap>0.){ s.ro=mix(s.ro,.3,gap); s.alb=mix(s.alb,pow(s.alb,vec3(.5,.6,.62)),gap); s.sss=mix(s.sss,vec3(.8,.42,.3),gap); s.p+=normalize(uFire.xyz-vP)*.07; }
  float dn=sat(dot(G,vec3(0.,-1.,0.))); s.ao=(1.-.35*dn*smoothstep(1.6,.2,vP.y-uTint.w))*mix(.22,1.,smoothstep(.05,.85,vAO)); if(vEye<.5) s.alb*=mix(uPart<.5?.02+gap*.95*smoothstep(-.03,.05,vAO):.45,1.,smoothstep(.02,.34,vAO)); else s.ao=max(s.ao,.7);
  s.ao*=1.7; oC=vec4(fogged(shade(s),vP),1.); }
#endif`;
export const DEPTH_FS = `void main(){}`;
