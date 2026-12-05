{
// ---------- math ----------
const M4={
 id:()=>{const m=new Float32Array(16);m[0]=m[5]=m[10]=m[15]=1;return m},
 mul(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+r]*b[c*4+k];o[c*4+r]=s}return o},
 T(x,y,z){const m=M4.id();m[12]=x;m[13]=y;m[14]=z;return m},
 S(x,y,z){const m=M4.id();m[0]=x;m[5]=y;m[10]=z;return m},
 RY(a){const m=M4.id(),c=Math.cos(a),s=Math.sin(a);m[0]=c;m[2]=-s;m[8]=s;m[10]=c;return m},
 RX(a){const m=M4.id(),c=Math.cos(a),s=Math.sin(a);m[5]=c;m[6]=s;m[9]=-s;m[10]=c;return m},
 RZ(a){const m=M4.id(),c=Math.cos(a),s=Math.sin(a);m[0]=c;m[1]=s;m[4]=-s;m[5]=c;return m},
 persp(f,asp,n,fa){const t=1/Math.tan(f/2),m=new Float32Array(16);m[0]=t/asp;m[5]=t;m[10]=(fa+n)/(n-fa);m[11]=-1;m[14]=2*fa*n/(n-fa);return m},
 look(e,t,u){let z=[e[0]-t[0],e[1]-t[1],e[2]-t[2]];let l=Math.hypot(...z);z=z.map(v=>v/l);
  let x=[u[1]*z[2]-u[2]*z[1],u[2]*z[0]-u[0]*z[2],u[0]*z[1]-u[1]*z[0]];l=Math.hypot(...x);x=x.map(v=>v/l);
  const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];
  const m=M4.id();m[0]=x[0];m[4]=x[1];m[8]=x[2];m[1]=y[0];m[5]=y[1];m[9]=y[2];m[2]=z[0];m[6]=z[1];m[10]=z[2];
  m[12]=-(x[0]*e[0]+x[1]*e[1]+x[2]*e[2]);m[13]=-(y[0]*e[0]+y[1]*e[1]+y[2]*e[2]);m[14]=-(z[0]*e[0]+z[1]*e[1]+z[2]*e[2]);return m},
 ch(...ms){return ms.reduce((a,b)=>M4.mul(a,b))}
};
const tp=(m,p)=>[m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12],m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13],m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]];
let seed=12345;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;

// ---------- geometry ----------
class Geo{constructor(){this.d=[]}
 tri(a,b,c,col,n,uv){if(!n){const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
   let x=u[1]*v[2]-u[2]*v[1],y=u[2]*v[0]-u[0]*v[2],z=u[0]*v[1]-u[1]*v[0];const l=Math.hypot(x,y,z)||1;n=[[x/l,y/l,z/l]];}
  const P=[a,b,c];for(let i=0;i<3;i++){const nn=n[i]||n[0],t=uv?uv[i]:[0,0];this.d.push(P[i][0],P[i][1],P[i][2],nn[0],nn[1],nn[2],col[0],col[1],col[2],t[0],t[1])}}
 quad(a,b,c,d,col){this.tri(a,b,c,col);this.tri(a,c,d,col)}
 box(m,sx,sy,sz,col){const x=sx/2,y=sy/2,z=sz/2,P=[[-x,-y,-z],[x,-y,-z],[x,y,-z],[-x,y,-z],[-x,-y,z],[x,-y,z],[x,y,z],[-x,y,z]].map(p=>tp(m,p));
  [[4,5,6,7],[1,0,3,2],[5,1,2,6],[0,4,7,3],[7,6,2,3],[0,1,5,4]].forEach(f=>this.quad(P[f[0]],P[f[1]],P[f[2]],P[f[3]],col))}
 cyl(m,r1,r2,h,seg,col,cap=true){for(let i=0;i<seg;i++){const a=i/seg*6.283,b=(i+1)/seg*6.283;
   const p=(r,a,y)=>tp(m,[Math.cos(a)*r,y,Math.sin(a)*r]);
   const A=p(r1,a,0),B=p(r1,b,0),C=p(r2,b,h),D=p(r2,a,h);
   if(r2>0.001)this.quad(A,D,C,B,col);else this.tri(A,D,B,col);
   if(cap&&r2>0.001)this.tri(tp(m,[0,h,0]),C,D,col)}}
 sph(m,r,seg,ring,col){const p=(i,j)=>{const t=j/ring*Math.PI,a=i/seg*6.283;return tp(m,[Math.sin(t)*Math.cos(a)*r,Math.cos(t)*r,Math.sin(t)*Math.sin(a)*r])};
  for(let j=0;j<ring;j++)for(let i=0;i<seg;i++){const A=p(i,j),B=p(i+1,j),C=p(i+1,j+1),D=p(i,j+1);if(j>0)this.tri(A,B,D,col);if(j<ring-1)this.tri(B,C,D,col)}}
 roof(m,w,d,h,col){const x=w/2,z=d/2,P=[[-x,0,-z],[x,0,-z],[x,0,z],[-x,0,z],[-x,h,0],[x,h,0]].map(p=>tp(m,p));
  this.quad(P[3],P[2],P[5],P[4],col);this.quad(P[1],P[0],P[4],P[5],col);this.tri(P[0],P[3],P[4],col);this.tri(P[2],P[1],P[5],col);
  this.quad(P[0],P[1],P[2],P[3],col.map(c=>c*0.5))}
}

// ---------- GL ----------
const cv=document.getElementById('c');
const gl=cv.getContext('webgl2',{antialias:true,powerPreference:'high-performance'});
if(!gl){const g=document.getElementById('go');g.textContent='This browser can\'t run 3D (WebGL2 is off)';document.getElementById('err').dataset.nogl=1;throw 0}
const VS=`#version 300 es
layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec3 aC;layout(location=3)in vec2 aU;
layout(location=4)in vec4 iP;layout(location=5)in vec3 iT;
uniform mat4 uVP,uM;uniform float uT,uSw;uniform vec3 uCam;uniform vec3 uEl;out vec3 vC,vN,vW;out vec2 vU;
void main(){vec3 p=aP*iP.w;float a=iP.x*12.9+iP.z*7.3;float c=cos(a),s=sin(a);mat2 r=mat2(c,-s,s,c);p.xz=r*p.xz;vec3 n=aN;n.xz=r*n.xz;
p.xz+=uSw*vec2(sin(uT*1.3+iP.x*.3),cos(uT*1.1+iP.z*.3))*max(aP.y-2.,0.)*.02;
if(uSw>.5){vec2 cp=iP.xz-uCam.xz,ce=uEl.xz-uCam.xz;float t=clamp(dot(cp,ce)/max(dot(ce,ce),.01),0.,1.);float dl=length(cp-ce*t);if(length(cp)<6.||(dl<2.2+iP.w&&t<.97))p*=0.;}
vec4 w=uM*vec4(p+iP.xyz,1.);vW=w.xyz;vN=mat3(uM)*n;vC=aC*iT;vU=aU;gl_Position=uVP*w;}`;
const FS=`#version 300 es
precision highp float;in vec3 vC,vN,vW;in vec2 vU;uniform sampler2D uTx;uniform int uMd;uniform float uA,uT;uniform vec3 uL,uFC,uCam;uniform vec2 uF;out vec4 o;
void main(){vec3 n=normalize(vN);float l=max(dot(n,uL),0.);vec3 col;float al=uA;
if(uMd==1){vec3 t=texture(uTx,vU).rgb;t=pow(t,vec3(.92))*1.45*vec3(1.06,1.,.74);col=t*(.6+.1*n.y+.38*l)*vC;}
else if(uMd==2){vec3 v=normalize(uCam-vW);float w=sin(vW.x*.9+uT*1.7)*sin(vW.z*1.1-uT*1.3)+.5*sin(vW.x*2.3-vW.z*1.7+uT*2.6);
 vec3 nn=normalize(vec3(w*.06,1.,w*.05));float fr=pow(1.-max(dot(v,nn),0.),3.);
 vec3 h=normalize(v+uL);float sp=pow(max(dot(nn,h),0.),90.)*.9;col=mix(vec3(.07,.15,.2),vec3(.62,.74,.82),fr*.9+.08)+sp;al=mix(.72,.95,fr);}
else if(uMd==3){col=vC;}
else if(uMd==4){float d=length(vU-.5)*2.;col=vec3(0);al=uA*(1.-smoothstep(.3,1.,d));}
else{col=vC*(.5+.2*n.y+.62*l);}
if(uMd!=3){float f=smoothstep(uF.x,uF.y,length(vW-uCam));col=mix(col,uFC,f);}
o=vec4(col,al);}`;
function sh(t,s){const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw gl.getShaderInfoLog(x);return x}
const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(pr);
if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw gl.getProgramInfoLog(pr);gl.useProgram(pr);
const U={};['uVP','uM','uT','uSw','uTx','uMd','uA','uL','uFC','uCam','uF','uEl'].forEach(k=>U[k]=gl.getUniformLocation(pr,k));
function mesh(g){const vao=gl.createVertexArray();gl.bindVertexArray(vao);const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(g.d),gl.STATIC_DRAW);const st=44;
 [[0,3,0],[1,3,12],[2,3,24],[3,2,36]].forEach(([l,n,o])=>{gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,n,gl.FLOAT,false,st,o)});
 gl.bindVertexArray(null);return{vao,n:g.d.length/11}}
function draw(ms,M,md=0,a=1){gl.bindVertexArray(ms.vao);gl.vertexAttrib4f(4,0,0,0,1);gl.vertexAttrib3f(5,1,1,1);
 gl.uniformMatrix4fv(U.uM,false,M||I);gl.uniform1i(U.uMd,md);gl.uniform1f(U.uA,a);gl.drawArrays(gl.TRIANGLES,0,ms.n)}
const I=M4.id();

// ---------- world ----------
const Wd=WORLD,ox=Wd.ox,oz=Wd.oz,cell=Wd.cell,GW=Wd.gw,GH=Wd.gh;
const hraw=Uint8Array.from(atob(Wd.hgt),c=>c.charCodeAt(0));const HG=new Float32Array(GW*GH);
for(let i=0;i<HG.length;i++){let v=hraw[i];if(v>127)v-=256;HG[i]=v/20}
for(let j=0;j<GH;j++)for(let i=0;i<GW;i++){const e=Math.min(i,j,GW-1-i,GH-1-j);if(e<3&&HG[j*GW+i]>0){const t=e/3;HG[j*GW+i]=HG[j*GW+i]*t+.6*(1-t)}}
const hg=(i,j)=>HG[Math.max(0,Math.min(GH-1,j))*GW+Math.max(0,Math.min(GW-1,i))];
function hAt(x,z){const gx=(x-ox)/cell,gz=(z-oz)/cell,i=Math.floor(gx),j=Math.floor(gz),fx=gx-i,fz=gz-j;
 if(gx<0||gz<0||gx>GW-1||gz>GH-1)return (x<ox+5&&z<oz+250)||(z<oz+5&&x<-30)?-3:.6;
 return hg(i,j)*(1-fx)*(1-fz)+hg(i+1,j)*fx*(1-fz)+hg(i,j+1)*(1-fx)*fz+hg(i+1,j+1)*fx*fz}
const WM=Wd.W,HM=Wd.H;
// terrain
const tg=new Geo();{const nrm=(i,j)=>{const dx=hg(i+1,j)-hg(i-1,j),dz=hg(i,j+1)-hg(i,j-1);const l=Math.hypot(dx,2*cell,dz);return[-dx/l,2*cell/l,-dz/l]};
 const P=(i,j)=>[ox+i*cell,hg(i,j),oz+j*cell],UV=(i,j)=>[i*cell/WM,j*cell/HM];
 for(let j=0;j<GH-1;j++)for(let i=0;i<GW-1;i++){
  tg.tri(P(i,j),P(i,j+1),P(i+1,j+1),[1,1,1],[nrm(i,j),nrm(i,j+1),nrm(i+1,j+1)],[UV(i,j),UV(i,j+1),UV(i+1,j+1)]);
  tg.tri(P(i,j),P(i+1,j+1),P(i+1,j),[1,1,1],[nrm(i,j),nrm(i+1,j+1),nrm(i+1,j)],[UV(i,j),UV(i+1,j+1),UV(i+1,j)])}}
const terrain=mesh(tg);
// outer land strips
const og=new Geo(),OL=[.16,.27,.13];{const x0=ox,x1=ox+(GW-1)*cell,z0=oz,z1=oz+(GH-1)*cell,F=900,y=.6;
 const r=(a,b,c,d)=>og.quad([a,y,d],[b,y,d],[b,y,c],[a,y,c],OL);
 r(x1,x1+F,z0-F,z1+F);r(x0,x1,z1,z1+F);r(-30,x1,z0-F,z0);r(x0-F,x0,oz+250,z1+F);}
const outer=mesh(og);
// water
const wg=new Geo();wg.quad([-1500,0,1500],[1500,0,1500],[1500,0,-1500],[-1500,0,-1500],[1,1,1]);const water=mesh(wg);
// sky
const sg=new Geo();{const top=[.36,.58,.85],hor=[.78,.86,.92];for(let j=0;j<8;j++)for(let i=0;i<16;i++){
 const p=(i,j)=>{const t=j/8*Math.PI/2,a=i/16*6.283;return[Math.cos(t)*Math.cos(a)*800,Math.sin(t)*800-60,Math.cos(t)*Math.sin(a)*800]};
 const c=j<1?hor:top.map((v,k)=>hor[k]+(v-hor[k])*Math.min(1,j/4));sg.quad(p(i,j),p(i+1,j),p(i+1,j+1),p(i,j+1),c)}}
const sky=mesh(sg);
const FOGC=[.78,.86,.92];

// static stuff: buildings, roads, jetty, logs
const st=new Geo();const BLD=[];
Wd.bld.forEach(b=>{const[x,z]=b.p,c=Math.cos(b.r),s=Math.sin(b.r);
 const hs=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>hAt(x+c*u*b.w/2-s*v*b.d/2,z+s*u*b.w/2+c*v*b.d/2));
 const y0=Math.min(...hs),y1=Math.max(...hs);const ry=-b.r;const B=M4.ch(M4.T(x,y1,z),M4.RY(ry));
 st.box(M4.mul(B,M4.T(0,-(y1-y0+.6)/2+.15,0)),b.w+.2,y1-y0+.9,b.d+.2,[.45,.44,.42]);
 st.box(M4.mul(B,M4.T(0,.3+b.h/2,0)),b.w,b.h,b.d,b.wall);
 const tr=b.wall[0]>.85&&b.wall[1]>.85?[.35,.25,.2]:[.95,.94,.9];
 for(const[u,v]of[[-1,-1],[1,-1],[1,1],[-1,1]])st.box(M4.mul(B,M4.T(u*(b.w/2),.3+b.h/2,v*(b.d/2))),.22,b.h,.22,tr);
 st.roof(M4.mul(B,M4.T(0,.3+b.h,0)),b.w+.8,b.d+.8,Math.max(1.6,b.d*.42),b.roof);
 if(b.w>5){const nw=Math.max(1,Math.floor(b.w/3.2));for(let k=0;k<nw;k++){const u=(k+.5)/nw*b.w-b.w/2;
  for(const sd of[-1,1]){if(sd===1&&k===Math.floor(nw/2)&&b.w>7){st.box(M4.mul(B,M4.T(u,.3+1.05,sd*b.d/2)),1.0,2.1,.12,[.3,.2,.14]);continue}
   st.box(M4.mul(B,M4.T(u,.3+b.h*.55,sd*b.d/2)),1.15,1.25,.1,tr);st.box(M4.mul(B,M4.T(u,.3+b.h*.55,sd*(b.d/2+.03))),.85,.95,.1,[.16,.2,.24])}}
  st.box(M4.mul(B,M4.T(b.w*.25,.3+b.h+b.d*.3,0)),.6,1.6,.6,[.5,.2,.15])}
 BLD.push({x,z,c,s,hw:b.w/2+.7,hd:b.d/2+.7})});
const ROADS=Wd.roads;
ROADS.forEach(r=>{const col=r.n==='main'?[.34,.34,.35]:[.56,.52,.45];const pts=[];
 for(let k=0;k<r.p.length-1;k++){const[a,b]=[r.p[k],r.p[k+1]];const L=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.ceil(L/2));
  for(let t=0;t<n;t++)pts.push([a[0]+(b[0]-a[0])*t/n,a[1]+(b[1]-a[1])*t/n])}pts.push(r.p[r.p.length-1]);
 let prev=null;for(let k=0;k<pts.length;k++){const a=pts[Math.max(0,k-1)],b=pts[Math.min(pts.length-1,k+1)];let dx=b[0]-a[0],dz=b[1]-a[1];const l=Math.hypot(dx,dz)||1;
  const nx=-dz/l*r.w/2,nz=dx/l*r.w/2,p=pts[k];const y=Math.max(hAt(p[0]+nx,p[1]+nz),hAt(p[0]-nx,p[1]-nz),hAt(p[0],p[1]))+.07;
  const L=[p[0]+nx,y,p[1]+nz],R=[p[0]-nx,y,p[1]-nz];
  if(prev){st.tri(prev[0],prev[1],R,col,[[0,1,0]]);st.tri(prev[0],R,L,col,[[0,1,0]])}prev=[L,R]}});
{const jx=-72,jz=29;const B=M4.ch(M4.T(jx,.45,jz),M4.RY(Math.PI/2));for(let k=0;k<14;k++)st.box(M4.mul(B,M4.T(0,0,-k*.9)),2.2,.12,.8,k%2?[.55,.42,.3]:[.5,.38,.27]);
 for(let k=0;k<5;k++)for(const sd of[-1,1])st.box(M4.mul(B,M4.T(sd*1.0,-.9,-k*3)),.2,2,.2,[.3,.24,.2]);
 st.box(M4.ch(M4.T(jx-14,.15,jz+2.5),M4.RY(.4)),1.5,.5,4,[.85,.85,.82]);}
for(let k=0;k<4;k++){const x=1+k*9,z=267.5+k*.4,y=hAt(x,z);for(let r=0;r<3;r++)for(let q=0;q<4-r;q++)st.cyl(M4.ch(M4.T(x,y+.25+r*.42,z-1.2+q*.48+r*.24),M4.RX(Math.PI/2),M4.RZ(Math.PI/2),M4.T(0,-2.5,0)),.22,.22,5,6,[.62,.48,.32])}
// mailbox at home
{const y=hAt(1.5,6);st.box(M4.T(1.5,y+.6,6),.1,1.2,.1,[.3,.25,.2]);st.box(M4.T(1.5,y+1.3,6),.35,.3,.55,[.95,.85,.2])}
const stat=mesh(st);

// trees (instanced, chunked)
const trunkC=[.35,.25,.18];
const spr=new Geo();spr.cyl(M4.id(),.28,.2,2.2,5,trunkC);[[2.4,5.2,1.4],[1.9,4.4,4.2],[1.3,3.8,6.9],[.7,2.6,9.4]].forEach(([r,h,y])=>spr.cyl(M4.T(0,y,0),r,0,h,7,[.12,.26,.15]));
const dec=new Geo();dec.cyl(M4.id(),.2,.15,4.2,5,[.78,.76,.72]);dec.sph(M4.T(0,5.6,0),2.4,7,5,[.25,.44,.16]);dec.sph(M4.T(.9,4.6,.5),1.7,6,4,[.28,.47,.17]);dec.sph(M4.T(-.8,6.6,-.4),1.6,6,4,[.22,.4,.15]);
const TREES=Wd.trees.slice();
for(let k=0;k<2500;k++){const x=ox-90+rnd()*(WM+180),z=oz-90+rnd()*(HM+180);
 if(x>ox&&x<ox+WM&&z>oz&&z<oz+HM)continue;if(hAt(x,z)<.3)continue;TREES.push([x,z,rnd()<.65?1:0,.8+rnd()*.5])}
const CH=40;function buildInst(type,geo){const ms=mesh(geo);const chunks=new Map();
 TREES.forEach(t=>{if(t[2]!==type)return;const k=Math.floor(t[0]/CH)+','+Math.floor(t[1]/CH);if(!chunks.has(k))chunks.set(k,[]);chunks.get(k).push(t)});
 const data=[],list=[];let off=0;for(const[k,a]of chunks){let cx=0,cz=0;a.forEach(t=>{cx+=t[0];cz+=t[1];const v=.85+rnd()*.3,g=.9+rnd()*.25;data.push(t[0],hAt(t[0],t[1])-.15,t[1],t[3],v,v*g,v);});
  list.push({cx:cx/a.length,cz:cz/a.length,off,n:a.length});off+=a.length}
 const ib=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,ib);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
 gl.bindVertexArray(ms.vao);gl.enableVertexAttribArray(4);gl.enableVertexAttribArray(5);gl.vertexAttribDivisor(4,1);gl.vertexAttribDivisor(5,1);gl.bindVertexArray(null);
 return{ms,ib,list}}
const TS=[buildInst(1,spr),buildInst(0,dec)];
// tree collision hash
const TH=new Map();Wd.trees.forEach(t=>{const k=Math.floor(t[0]/6)+','+Math.floor(t[1]/6);if(!TH.has(k))TH.set(k,[]);TH.get(k).push(t)});

// apples & pin
const ag=new Geo();ag.sph(M4.id(),.38,8,6,[.85,.1,.08]);ag.cyl(M4.T(0,.3,0),.03,.03,.25,4,[.3,.2,.1]);ag.box(M4.ch(M4.T(.12,.5,0),M4.RZ(-.6)),.25,.04,.14,[.2,.6,.15]);
const apple=mesh(ag);const APPLES=Wd.apples.map(([x,z])=>({x,z,got:false}));
const bush=new Geo();bush.sph(M4.T(0,.35,0),.9,7,4,[.2,.4,.14]);const bushM=mesh(bush);
const pg=new Geo();pg.cyl(M4.ch(M4.T(0,0,0)),0,1.1,2.6,10,[.86,.2,.17]);pg.sph(M4.T(0,3.1,0),1.25,10,7,[.86,.2,.17]);pg.sph(M4.ch(M4.T(0,3.15,0)),.5,8,5,[.55,.08,.06]);const pin=mesh(pg);
const qg=new Geo();qg.quad([-1,0,1],[1,0,1],[1,0,-1],[-1,0,-1],[0,0,0]);qg.d=[];
[[-1,-1,0,0],[1,-1,1,0],[1,1,1,1],[-1,-1,0,0],[1,1,1,1],[-1,1,0,1]].forEach(([x,z,u,v])=>qg.d.push(x,0,z,0,1,0,0,0,0,u,v));const blob=mesh(qg);

// ---------- elk ----------
const BR=[.25,.17,.11],DK=[.17,.12,.08],LG=[.6,.55,.47],AN=[.86,.78,.6];
const eb=new Geo();eb.box(M4.T(0,1.6,0),.95,.95,2.2,BR);eb.box(M4.T(0,2.02,.55),.78,.5,1.0,DK);eb.box(M4.ch(M4.T(0,1.55,-1.0),M4.RX(.2)),.85,.8,.5,BR);
eb.box(M4.ch(M4.T(0,2.0,1.25),M4.RX(-.75)),.5,.62,1.0,DK);eb.box(M4.ch(M4.T(0,1.72,-1.27),M4.RX(.5)),.14,.3,.12,DK);
const body=mesh(eb);
const eh=new Geo();eh.box(M4.ch(M4.T(0,0,.45),M4.RX(.15)),.4,.46,.95,BR);eh.box(M4.T(0,-.12,.95),.44,.42,.38,DK);eh.box(M4.T(0,-.42,.15),.1,.5,.18,DK);
for(const s of[-1,1]){eh.box(M4.ch(M4.T(s*.28,.22,.05),M4.RZ(s*-.6)),.1,.38,.08,BR);eh.box(M4.T(s*.17,.05,.68),.06,.06,.06,[.05,.05,.05]);
 const A=M4.ch(M4.T(s*.22,.28,.1),M4.RZ(s*-1.05),M4.RX(-.25));eh.box(M4.mul(A,M4.T(0,.25,0)),.12,.5,.12,AN);
 eh.box(M4.ch(A,M4.T(0,.72,-.05),M4.RX(.2)),.08,.75,.6,AN);for(let k=0;k<4;k++)eh.box(M4.ch(A,M4.T(0,1.05+(k%2)*.05,-.28+k*.2),M4.RX(-.3+k*.2)),.06,.32,.06,AN);}
const head=mesh(eh);
const lu=new Geo();lu.box(M4.T(0,-.36,0),.24,.8,.3,BR);const legU=mesh(lu);
const ll=new Geo();ll.box(M4.T(0,-.38,0),.13,.8,.15,LG);ll.box(M4.T(0,-.8,.03),.16,.12,.22,[.12,.1,.09]);const legL=mesh(ll);
const elk={x:-5,z:9.5,y:hAt(-5,9.5),gy:hAt(-5,9.5),h:Math.PI*.55,vy:0,sp:0,ph:0,idle:0,swim:false};

// ---------- input ----------
const K={};addEventListener('keydown',e=>{K[e.code]=1;if(e.code==='Space')jump()});addEventListener('keyup',e=>K[e.code]=0);
let joy=null,jx=0,jz=0,drag=null,camYaw=elk.h+Math.PI,camPitch=.32,camDist=10,lastDrag=0;
const jb=document.getElementById('joy'),jk=document.getElementById('knob');
function jump(){if(elk.y<=elk.gy+.05&&!elk.swim)elk.vy=6.2}
cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);
 if(e.clientX<innerWidth*.45&&!joy){joy={id:e.pointerId,x:e.clientX,y:e.clientY};jb.style.display='block';jb.style.left=e.clientX+'px';jb.style.top=e.clientY+'px';jk.style.transform='translate(-50%,-50%)'}
 else if(!drag)drag={id:e.pointerId,x:e.clientX,y:e.clientY}});
cv.addEventListener('pointermove',e=>{if(joy&&e.pointerId===joy.id){let dx=e.clientX-joy.x,dy=e.clientY-joy.y;const l=Math.hypot(dx,dy),m=55;if(l>m){dx*=m/l;dy*=m/l}
  jx=dx/m;jz=-dy/m;jk.style.transform=`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`}
 else if(drag&&e.pointerId===drag.id){camYaw-=(e.clientX-drag.x)*.008;camPitch=Math.max(.05,Math.min(1.2,camPitch+(e.clientY-drag.y)*.005));drag.x=e.clientX;drag.y=e.clientY;lastDrag=performance.now()}});
const up=e=>{if(joy&&e.pointerId===joy.id){joy=null;jx=jz=0;jb.style.display='none'}if(drag&&e.pointerId===drag.id)drag=null};
cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
cv.addEventListener('wheel',e=>{camDist=Math.max(4,Math.min(30,camDist*(1+e.deltaY*.001)));e.preventDefault()},{passive:false});
document.getElementById('jump').addEventListener('pointerdown',e=>{e.stopPropagation();jump()});
document.getElementById('zoom').addEventListener('pointerdown',e=>{e.stopPropagation();camDist=camDist>12?7:camDist>8?16:10});

// ---------- minimap ----------
const mm=document.getElementById('mm'),mx=mm.getContext('2d');const gi=new Image();let mmBig=false;
mm.addEventListener('pointerdown',e=>{e.stopPropagation();mmBig=!mmBig;mm.classList.toggle('big',mmBig)});
// ---------- game ----------
let got=0,won=false,runT=0,lastSec=-1;const tmEl=document.getElementById('tm');

const fmt=t=>{const m=Math.floor(t/60),x=t-m*60;return m+':'+(x<10?'0':'')+x.toFixed(1)};
// Shared high scores: fill in your Supabase project URL and anon (public) key. Empty = scores stay on this device.
const SB_URL='',SB_KEY='';
const SBH={apikey:SB_KEY,Authorization:'Bearer '+SB_KEY,'Content-Type':'application/json'};
function loadLocal(){try{return JSON.parse(localStorage.getItem('elkHS')||'[]')}catch(e){return[]}}
const dstr=d=>d.getDate()+'/'+(d.getMonth()+1)+' '+d.getFullYear();
let online=false;
async function getScores(){if(SB_URL){try{const r=await fetch(SB_URL+'/rest/v1/scores?select=name,time_s,created_at&order=time_s.asc&limit=10',{headers:SBH});
  if(r.ok){online=true;return(await r.json()).map(x=>({n:x.name,t:x.time_s,d:dstr(new Date(x.created_at))}))}}catch(e){}}
 online=false;return loadLocal()}
async function renderHS(el,me){el.textContent='';const w=document.createElement('li');w.className='empty';w.textContent='Loading scores…';el.append(w);
 const L=await getScores();el.textContent='';const note=document.querySelectorAll('.where');note.forEach(n=>n.textContent=online?'Shared high scores for everyone.':'Scores are saved on this device.');
 if(!L.length){const li=document.createElement('li');li.className='empty';li.textContent='No runs yet. Be the first elk to eat all 25 apples.';el.append(li);return}
 let marked=false;L.slice(0,10).forEach((r,i)=>{const li=document.createElement('li');if(me&&!marked&&r.n===me.n&&Math.abs(r.t-me.t)<.05){li.className='me';marked=true}
  [['r',i+1],['n',r.n],['t',fmt(r.t)],['d',r.d]].forEach(([c,v])=>{const sp=document.createElement('span');sp.className=c;sp.textContent=v;li.append(sp)});el.append(li)})}
renderHS(document.getElementById('hs'));
function showWin(){const t=runT;document.getElementById('wt').textContent=fmt(t);const nm=document.getElementById('nm');try{nm.value=localStorage.getItem('elkName')||''}catch(e){}
 renderHS(document.getElementById('hs2'));document.getElementById('win').classList.add('on');let busy=false;
 const save=async()=>{if(busy)return;busy=true;const n=(nm.value.trim()||'Anonymous elk').slice(0,16);const rec={n,t:Math.round(t*10)/10,d:dstr(new Date())};
  const L=loadLocal();L.push(rec);L.sort((a,b)=>a.t-b.t);try{localStorage.setItem('elkHS',JSON.stringify(L.slice(0,10)));localStorage.setItem('elkName',n)}catch(e){}
  if(SB_URL){try{await fetch(SB_URL+'/rest/v1/scores',{method:'POST',headers:{...SBH,Prefer:'return=minimal'},body:JSON.stringify({name:n,time_s:rec.t})})}catch(e){}}
  document.getElementById('saveBox').style.display='none';renderHS(document.getElementById('hs2'),rec)};
 document.getElementById('save').onclick=save;nm.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')save()};nm.onkeyup=e=>e.stopPropagation()}
document.getElementById('again').addEventListener('click',()=>location.reload());
const cnt=document.getElementById('cnt'),msg=document.getElementById('msg');
function say(t,ms=2600){msg.textContent=t;msg.classList.add('on');clearTimeout(say.t);say.t=setTimeout(()=>msg.classList.remove('on'),ms)}
function move(dt){let ix=jx,iz=jz;if(K.KeyW||K.ArrowUp)iz=1;if(K.KeyS||K.ArrowDown)iz=-1;if(K.KeyA||K.ArrowLeft)ix=-1;if(K.KeyD||K.ArrowRight)ix=1;
 let mag=Math.min(1,Math.hypot(ix,iz));if((K.ShiftLeft||K.ShiftRight)&&mag>0)mag=1;else if(mag>0&&!joy)mag=.55;
 const fx=-Math.sin(camYaw),fz=-Math.cos(camYaw),rx=Math.cos(camYaw),rz=-Math.sin(camYaw);
 let mvx=fx*iz+rx*ix,mvz=fz*iz+rz*ix;const ml=Math.hypot(mvx,mvz);
 elk.gy=hAt(elk.x,elk.z);const depth=-elk.gy;elk.swim=depth>1.35;
 let target=mag<.08?0:mag<.6?mag/.6*4.5:4.5+(mag-.6)/.4*9.5;
 if(elk.swim)target*=.35;else if(depth>0)target*=1-depth*.35;
 elk.sp+=(target-elk.sp)*Math.min(1,dt*3);
 if(ml>.01){const want=Math.atan2(mvx,mvz);let d=want-elk.h;d=Math.atan2(Math.sin(d),Math.cos(d));elk.h+=d*Math.min(1,dt*(elk.sp>6?4:7))}
 let nx=elk.x+Math.sin(elk.h)*elk.sp*dt,nz=elk.z+Math.cos(elk.h)*elk.sp*dt;
 for(const b of BLD){const dx=nx-b.x,dz=nz-b.z,u=dx*b.c+dz*b.s,v=-dx*b.s+dz*b.c;if(Math.abs(u)<b.hw&&Math.abs(v)<b.hd){
   const pu=b.hw-Math.abs(u),pv=b.hd-Math.abs(v);let U=u,V=v;if(pu<pv)U=Math.sign(u)*b.hw;else V=Math.sign(v)*b.hd;nx=b.x+U*b.c-V*b.s;nz=b.z+U*b.s+V*b.c}}
 const kx=Math.floor(nx/6),kz=Math.floor(nz/6);for(let a=-1;a<=1;a++)for(let c=-1;c<=1;c++){const L=TH.get((kx+a)+','+(kz+c));if(!L)continue;
  for(const t of L){const dx=nx-t[0],dz=nz-t[1],r=.55+.3*t[3],d=Math.hypot(dx,dz);if(d<r&&d>.001){nx=t[0]+dx/d*r;nz=t[1]+dz/d*r}}}
 nx=Math.max(ox+2,Math.min(ox+WM-3,nx));nz=Math.max(oz+2,Math.min(oz+HM-3,nz));
 if(Math.hypot(nx-elk.x,nz-elk.z)<elk.sp*dt*.3)elk.sp*=.9;
 elk.x=nx;elk.z=nz;elk.gy=hAt(nx,nz);const base=elk.swim?-1.35:elk.gy;
 elk.vy-=16*dt;elk.y+=elk.vy*dt;if(elk.y<=base){elk.y=base;elk.vy=0}
 elk.ph+=dt*(elk.sp<5?elk.sp*2.1:6+elk.sp*.75);elk.idle=elk.sp<.3?elk.idle+dt:0;
 if(ml>.01&&!drag&&performance.now()-lastDrag>1500&&elk.sp>1){let d=elk.h+Math.PI-camYaw;d=Math.atan2(Math.sin(d),Math.cos(d));camYaw+=d*Math.min(1,dt*1.4)}
 for(const a of APPLES)if(!a.got&&Math.hypot(a.x-elk.x,a.z-elk.z)<2.4){a.got=true;got++;cnt.textContent=got;
  if(got===APPLES.length){won=true;say('All apples eaten! '+fmt(runT),3000);setTimeout(showWin,1600)}else say(['Mums!','Crunch!','Delicious apple','Another one!'][got%4]+'  '+got+' / '+APPLES.length,1400)}}
function drawElk(){const gallop=elk.sp>6,a=Math.min(1,elk.sp/4);const bob=gallop?Math.abs(Math.sin(elk.ph))*.12:Math.sin(elk.ph*2)*.03*a;
 const pitch=gallop?Math.sin(elk.ph)*.05:0;const E=M4.ch(M4.T(elk.x,elk.y+bob,elk.z),M4.RY(elk.h),M4.RX(pitch));
 draw(body,E);const graze=Math.min(1,Math.max(0,elk.idle-3)*.6);const hp=-.15+graze*1.15+Math.sin(elk.ph*2)*.05*a+Math.sin(performance.now()*.002)*.03;
 draw(head,M4.ch(E,M4.T(0,2.35,1.62),M4.RX(hp)));
 const L=[[.3,1.45,.82,0],[-.3,1.45,.82,Math.PI],[.3,1.45,-.82,gallop?.6:Math.PI],[-.3,1.45,-.82,gallop?.6+Math.PI*.3:0]];
 const amp=elk.swim?.7:gallop?.75:.42*a;
 for(const[x,y,z,o]of L){const p=elk.ph+o;const u=Math.sin(p)*amp;const k=Math.max(0,-Math.cos(p))*amp*1.3*(z>0?-1:1);
  const H=M4.ch(E,M4.T(x,y,z),M4.RX(-u));draw(legU,H);draw(legL,M4.ch(H,M4.T(0,-.72,0),M4.RX(k)))}}
let t0=performance.now(),T=0,fpsA=60;
function frame(now){const dt=Math.min(.05,(now-t0)/1000);t0=now;T+=dt;fpsA=fpsA*.95+.05/dt;
 if(started){move(dt);if(!won){runT+=dt;const sc=Math.floor(runT);if(sc!==lastSec){lastSec=sc;tmEl.textContent=Math.floor(sc/60)+':'+String(sc%60).padStart(2,'0')}}}
 const dpr=Math.min(devicePixelRatio||1,fpsA<35?1:1.5),w=Math.round(cv.clientWidth*dpr),h=Math.round(cv.clientHeight*dpr);if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
 gl.viewport(0,0,w,h);gl.clearColor(...FOGC,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.disable(gl.BLEND);
 const tgt=[elk.x,elk.y+2.2,elk.z];let eye=[tgt[0]+Math.sin(camYaw)*Math.cos(camPitch)*camDist,tgt[1]+Math.sin(camPitch)*camDist,tgt[2]+Math.cos(camYaw)*Math.cos(camPitch)*camDist];
 eye[1]=Math.max(eye[1],Math.max(hAt(eye[0],eye[2]),0)+.8);
 const VP=M4.mul(M4.persp(1.05,w/h,.3,1200),M4.look(eye,tgt,[0,1,0]));
 gl.uniformMatrix4fv(U.uVP,false,VP);gl.uniform3fv(U.uCam,eye);gl.uniform3fv(U.uFC,FOGC);gl.uniform2f(U.uF,90,250);gl.uniform1f(U.uT,T);gl.uniform1f(U.uSw,0);
 gl.uniform3fv(U.uL,[.45,.75,.35].map(v=>v/Math.hypot(.45,.75,.35)));
 gl.depthMask(false);gl.disable(gl.CULL_FACE);draw(sky,M4.T(eye[0],0,eye[2]),3);gl.depthMask(true);
 draw(terrain,I,1);draw(outer,I,0);draw(stat,I,0);
 gl.uniform3fv(U.uEl,tgt);gl.uniform1f(U.uSw,1);const fx=-Math.sin(camYaw),fz=-Math.cos(camYaw);
 for(const ts of TS){gl.bindVertexArray(ts.ms.vao);gl.uniformMatrix4fv(U.uM,false,I);gl.uniform1i(U.uMd,0);gl.uniform1f(U.uA,1);gl.bindBuffer(gl.ARRAY_BUFFER,ts.ib);
  for(const c of ts.list){const dx=c.cx-eye[0],dz=c.cz-eye[2],d=Math.hypot(dx,dz);if(d>260||(d>45&&(dx*fx+dz*fz)/d<.3))continue;
   gl.vertexAttribPointer(4,4,gl.FLOAT,false,28,c.off*28);gl.vertexAttribPointer(5,3,gl.FLOAT,false,28,c.off*28+16);gl.drawArraysInstanced(gl.TRIANGLES,0,ts.ms.n,c.n)}}
 gl.bindVertexArray(null);gl.uniform1f(U.uSw,0);
 drawElk();
 for(const a of APPLES){if(a.got)continue;const y=hAt(a.x,a.z);draw(bushM,M4.T(a.x,y,a.z));draw(apple,M4.ch(M4.T(a.x,y+1.6+Math.sin(T*2+a.x)*.2,a.z),M4.RY(T*1.5)))}
 const py=hAt(0,0)+16+Math.sin(T*1.5)*.6;draw(pin,M4.ch(M4.T(-1,py,-1),M4.RY(T)));
 gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
 if(!elk.swim)draw(blob,M4.ch(M4.T(elk.x,elk.gy+.12,elk.z),M4.RY(elk.h),M4.S(1.1,1,2)),4,.45);
 draw(water,I,2);gl.depthMask(true);
 drawMap();requestAnimationFrame(frame)}
function drawMap(){const W=mm.width,H=mm.height;if(!gi.complete)return;mx.drawImage(gi,0,0,W,H);
 const P=(x,z)=>[(x-ox)/WM*W,(z-oz)/HM*H];mx.fillStyle='#ffd23a';mx.strokeStyle='#5a1a00';mx.lineWidth=1;
 for(const a of APPLES)if(!a.got){const[x,y]=P(a.x,a.z);mx.beginPath();mx.arc(x,y,mmBig?4:2.6,0,7);mx.fill();mx.stroke()}
 const[hx,hy]=P(0,0);mx.fillStyle='#e0332a';mx.beginPath();mx.arc(hx,hy,mmBig?5:3.5,0,7);mx.fill();
 const[ex,ey]=P(elk.x,elk.z);mx.save();mx.translate(ex,ey);mx.rotate(-elk.h+Math.PI);mx.fillStyle='#fff';mx.strokeStyle='#000';mx.lineWidth=1.5;
 const s=mmBig?9:6;mx.beginPath();mx.moveTo(0,-s);mx.lineTo(s*.7,s*.7);mx.lineTo(0,s*.35);mx.lineTo(-s*.7,s*.7);mx.closePath();mx.stroke();mx.fill();mx.restore()}
// texture
let started=false;const tex=gl.createTexture();
gi.onload=()=>{gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,gi);gl.generateMipmap(gl.TEXTURE_2D);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 const ae=gl.getExtension('EXT_texture_filter_anisotropic');if(ae)gl.texParameterf(gl.TEXTURE_2D,ae.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(ae.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
 gl.uniform1i(U.uTx,0);document.getElementById('go').disabled=false;document.getElementById('go').textContent='Start running'};
gi.src=GROUND_IMG;
document.getElementById('tot').textContent=APPLES.length;
document.getElementById('go').addEventListener('click',()=>{started=true;document.getElementById('intro').style.display='none';
 try{const r=document.documentElement;if(matchMedia('(pointer:coarse)').matches&&r.requestFullscreen)r.requestFullscreen().catch(()=>{})}catch(e){}
 say('Find the 25 apples hidden around Bollstad',3000)});
window.__elk=elk;window.__apples=APPLES;window.__start=()=>{started=true;document.getElementById('intro').style.display='none'};window.__cam=v=>{camYaw=v.yaw??camYaw;camPitch=v.pitch??camPitch;camDist=v.dist??camDist};
requestAnimationFrame(frame);
}
