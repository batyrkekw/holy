import fs from 'fs';
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l)};
const P=[];// {pts,mat,ao}
const face=(pts,mat,ao=1,out=null)=>{let n=norm(cross(sub(pts[1],pts[0]),sub(pts[2],pts[0])));if(out&&dot(n,out)<0)n=n.map(v=>-v);P.push({pts,mat,ao,n})};
const ST=0,RF=1,RK=2,WN=3,BR=4,FL=5;
const mid=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
function box(cx,y,cz,w,h,d,rot=0,mat=ST,ao=1){const c=Math.cos(rot),s=Math.sin(rot),q=(x,yy,z)=>[cx+x*c-z*s,yy,cz+x*s+z*c],a=w/2,b=d/2;
 const V=[[-a,-b],[a,-b],[a,b],[-a,b]];for(let i=0;i<4;i++){const [x0,z0]=V[i],[x1,z1]=V[(i+1)%4];const o=q(x0+x1,0,z0+z1).map((v,k)=>k==1?0:v-[cx,0,cz][k]);face([q(x0,y,z0),q(x1,y,z1),q(x1,y+h,z1),q(x0,y+h,z0)],mat,ao,o)}
 face(V.map(([x,z])=>q(x,y+h,z)),mat,ao,[0,1,0])}
function windowOn(p0,p1,y,w,h){// on the face p0-p1 (ground points), centred
 const m=mid(p0,p1,.5),d=norm(sub(p1,p0)),n=norm([m[0]-0,0,m[2]-0]);return (o)=>{const e=o.map(v=>v*.12),q=(s,yy)=>[m[0]+d[0]*s+e[0],yy,m[2]+d[2]*s+e[2]];face([q(-w,y),q(w,y),q(w,y+h*.7),q(0,y+h),q(-w,y+h*.7)],WN,1,o)}}
function tower(cx,cz,r,y0,h,{n=6,roof=0,flare=1.32,win=[],segs=3,rot=.35,taper=.94,bricks=0,merl=true}={}){
 const ring=(R,y)=>Array.from({length:n},(_,i)=>{const a=rot+i/n*2*Math.PI;return [cx+R*Math.cos(a),y,cz+R*Math.sin(a)]});
 let A=ring(r*1.06,y0);for(let s=1;s<=segs;s++){const B=ring(r*(1.06-(1.06-taper)*s/segs),y0+h*s/segs);for(let i=0;i<n;i++){const j=(i+1)%n,o=[A[i][0]+A[j][0]-2*cx,0,A[i][2]+A[j][2]-2*cz];face([A[i],A[j],B[j],B[i]],ST,.35+.65*s/segs,o)
   for(let b=0;b<bricks;b++){const u=.12+rnd()*.6,v=.1+rnd()*.75,w=.2,hh=.55/(h/segs)*1.2,L=(uu,vv)=>mid(mid(A[i],A[j],uu),mid(B[i],B[j],uu),vv).map((c,k)=>c+norm(o)[k]*.05);face([L(u,v),L(u+w,v),L(u+w,v+hh),L(u,v+hh)],BR,.35+.65*s/segs,o)}}A=B}
 const yT=y0+h,cap=ring(r*1.2,yT),cap2=ring(r*1.2,yT+r*.5);for(let i=0;i<n;i++){const j=(i+1)%n,o=[cap[i][0]+cap[j][0]-2*cx,0,cap[i][2]+cap[j][2]-2*cz];face([A[i],A[j],cap[j],cap[i]].map((p,k)=>k<2?[p[0],p[1]-r*.35,p[2]]:p),ST,.45,[o[0],-1,o[2]]);face([cap[i],cap[j],cap2[j],cap2[i]],ST,1.1,o)
  if(!roof&&merl){const m0=mid(cap2[i],cap2[j],.18),m1=mid(cap2[i],cap2[j],.62),up=r*.42;face([m0,m1,[m1[0],m1[1]+up,m1[2]],[m0[0],m0[1]+up,m0[2]]],ST,1.15,o)}}
 if(!roof)face(cap2.map(p=>[p[0],p[1]-.1,p[2]]),ST,.8,[0,1,0]);
 else{const e=ring(r*flare,yT+r*.4),k=ring(r*.72,yT+r*.4+roof*.3),t=[cx,yT+r*.4+roof,cz];for(let i=0;i<n;i++){const j=(i+1)%n,o=[e[i][0]+e[j][0]-2*cx,1,e[i][2]+e[j][2]-2*cz];face([e[i],e[j],k[j],k[i]],RF,1.05,o);face([k[i],k[j],t],RF,.95,o)}}
 for(const [y,w,hh] of win)for(let i=0;i<n;i++){const j=(i+1)%n,p=ring(r*1.0,0),o=norm([p[i][0]+p[j][0]-2*cx,0,p[i][2]+p[j][2]-2*cz]);if(o[2]<-.45)windowOn(p[i],p[j],y0+y,w,hh)(o)}}
// ---- crag
const N=13,rows=[[14,5.2],[16.8,2.2],[17.6,-3],[20.5,-8],[22,-14],[27,-21]].map(([r,y],k)=>Array.from({length:N},(_,i)=>{const a=i/N*2*Math.PI+k*.21,j=1+(rnd()-.5)*(k?0.34:.08);return [r*j*Math.cos(a)*1.12,y+(k?(rnd()-.5)*4.2:0),r*j*Math.sin(a)*.8]}));
for(let k=0;k<rows.length-1;k++)for(let i=0;i<N;i++){const j=(i+1)%N,a=rows[k][i],b=rows[k][j],c=rows[k+1][j],d=rows[k+1][i],o=[a[0]+b[0],8,a[2]+b[2]],ao=[1.1,1,.85,.62,.4][k]*(.82+rnd()*.36);if((i+k)%2){face([a,b,c],RK,ao,o);face([a,c,d],RK,ao,o)}else{face([a,b,d],RK,ao,o);face([b,c,d],RK,ao,o)}}
for(let i=0;i<N;i++)face([[0,6,0],rows[0][i],rows[0][(i+1)%N]],RK,.8,[0,1,0]);
// ---- curtain wall
const W=[[-13.5,-5],[-5,-10],[5.5,-10],[14,-5],[12,5],[-11,5]];
for(let i=0;i<W.length;i++){const [x0,z0]=W[i],[x1,z1]=W[(i+1)%W.length],L=Math.hypot(x1-x0,z1-z0),o=[x0+x1,0,z0+z1+.1],a=[x0,3,z0],b=[x1,3,z1],up=(p,y)=>[p[0],y,p[2]];
 face([a,b,up(b,6.5),up(a,6.5)],ST,.5,o);face([up(a,6.5),up(b,6.5),up(b,10),up(a,10)],ST,.85,o);const m=Math.floor(L/1.9);for(let k=0;k<m;k++){const p=mid(a,b,(k+.25)/m),q=mid(a,b,(k+.75)/m);face([up(p,10),up(q,10),up(q,11.1),up(p,11.1)],ST,1.1,o)}}
// gate in the front wall
{const z=-10.15,q=(x,y,dz=0)=>[x,y,z-dz];face([q(-2.6,3),q(3.1,3),q(3.1,9),q(.25,11.8),q(-2.6,9)],ST,1.2,[0,0,-1]);face([q(-1.5,3,.1),q(2,3,.1),q(2,7),q(.25,9),q(-1.5,7)],WN,.8,[0,0,-1])}
// ---- towers
tower(-13.5,-5,2.5,1,12.5,{roof:9,win:[[8.6,.42,2]],bricks:1});
tower(14,-5,2.7,1,10.5,{win:[[7,.42,1.8]],bricks:1});
tower(-5,-10,1.7,2,11,{roof:6.5,win:[[7.8,.3,1.6]],segs:2});
tower(5.5,-10,1.7,2,10,{roof:6,win:[[7,.3,1.6]],segs:2});
tower(-11,5,2.2,4,16,{roof:9,segs:2});
tower(11.5,5,2.4,4,19,{roof:10.5,win:[[14.5,.4,2]],segs:3});
// keep: big block, chapel roof, great spire
tower(0,0,6.2,5,16,{n:4,rot:.62,win:[[6.5,.6,2.6],[11.5,.6,2.8]],bricks:4,segs:3,taper:.95});
tower(-1.2,1,3.7,21,11.5,{n:6,roof:17,win:[[4,.45,2.2],[7.8,.45,2.2]],bricks:1,flare:1.4});
tower(5,-1.5,1.6,16,11,{roof:8.5,win:[[7.5,.32,1.7]],segs:2});
tower(-5.6,-1.2,1.5,15,8,{roof:7.5,win:[[5,.3,1.6]],segs:2});
// ---- camera
const cam=[-14,1.5,-74],tgt=[1,13.5,0],fw=norm(sub(tgt,cam)),rt=norm(cross([0,1,0],fw)),upv=cross(fw,rt),F=1.0;
const proj=p=>{const d=sub(p,cam),z=dot(d,fw);return [dot(d,rt)/z*F,-dot(d,upv)/z*F,z]};
const key=norm([-.62,.62,-.5]),rim=norm([.95,.22,-.12]);
const polys=[];for(const f of P){if(dot(f.n,sub(f.pts[0],cam))>=0)continue;const s=f.pts.map(proj);const a=Math.max(0,dot(f.n,key))*f.ao,b=Math.max(0,dot(f.n,rim)**1)*Math.min(1,f.ao+.15);polys.push({s,mat:f.mat,a,b,up:f.n[1]>.42?1:0,ao:f.ao})}
// frame
let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const p of polys)for(const [x,y] of p.s){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
const SC=1000/(x1-x0),Hh=(y1-y0)*SC;for(const p of polys)p.s=p.s.map(([x,y,z])=>[Math.round((x-x0)*SC/3)*3,Math.round((y-y0)*SC/3)*3,z]);
console.log('polys',polys.length,'height',Hh);
// raster with depth lists
const RW=1003,RH=Math.ceil(Hh)+4,px=new Map();
polys.forEach((p,id)=>{const s=p.s;for(let k=1;k<s.length-1;k++){const [A,B,C]=[s[0],s[k],s[k+1]],ar=(B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0]);if(!ar)continue;for(let y=Math.max(0,Math.min(A[1],B[1],C[1]));y<=Math.max(A[1],B[1],C[1]);y+=2)for(let x=Math.min(A[0],B[0],C[0]);x<=Math.max(A[0],B[0],C[0]);x+=2){const w1=((x-A[0])*(C[1]-A[1])-(y-A[1])*(C[0]-A[0]))/ar,w2=((B[0]-A[0])*(y-A[1])-(B[1]-A[1])*(x-A[0]))/ar;if(w1<0||w2<0||w1+w2>1)continue;const iz=(1-w1-w2)/A[2]+w1/B[2]+w2/C[2],kk=y*2000+x;if(!px.has(kk))px.set(kk,[]);px.get(kk).push([id,iz])}}});
const vis=new Array(polys.length).fill(0),votes=new Map();for(const l of px.values()){l.sort((a,b)=>a[1]-b[1]);vis[l.at(-1)[0]]++;}
const keep=polys.map((_,i)=>vis[i]>=5);
for(const l0 of px.values()){const l=l0.filter(e=>keep[e[0]]);for(let i=0;i<l.length;i++)for(let j=i+1;j<l.length;j++)if(l[i][0]!==l[j][0]){const top=j===l.length-1?3:1;const [a,b]=[l[i][0],l[j][0]],k=a<b?a*4096+b:b*4096+a;votes.set(k,(votes.get(k)||0)+(a<b?top:-top))}}
const before=polys.map(()=>new Set());for(const [k,v] of votes){const a=Math.floor(k/4096),b=k%4096;if(v>0)before[b].add(a);else if(v<0)before[a].add(b)}
// topological order
const left=new Set(polys.map((_,i)=>i).filter(i=>keep[i])),order=[];const zc=i=>polys[i].s.reduce((t,p)=>t+p[2],0)/polys[i].s.length;while(left.size){let c=[...left].filter(i=>![...before[i]].some(j=>left.has(j)));if(!c.length){c=[[...left].sort((a,b)=>[...before[a]].filter(j=>left.has(j)).length-[...before[b]].filter(j=>left.has(j)).length)[0]];console.log('cycle')}for(const i of c){order.push(i);left.delete(i)}}
// quantise and group
const q=(v,n)=>Math.min(n,Math.max(0,Math.round(v*n)));const KEY=p=>p.mat===WN?'3000':[p.mat===BR?0:p.mat,q(p.a*(p.mat===BR?.72:1),p.mat===RK?7:5),q(p.b,3),p.up].join('');
const over=(a,b)=>{const A=polys[a].s,B=polys[b].s,m=(s,k,f)=>f(...s.map(p=>p[k]));return m(A,0,Math.min)<m(B,0,Math.max)&&m(B,0,Math.min)<m(A,0,Math.max)&&m(A,1,Math.min)<m(B,1,Math.max)&&m(B,1,Math.min)<m(A,1,Math.max)};
const dep=(a,b)=>before[a].has(b)||before[b].has(a);
const G=[];for(const i of order){const k=KEY(polys[i]),n=polys[i].s.length+1;let at=-1;for(let g=G.length-1;g>=0;g--){if(G[g].k===k&&G[g].n+n<=196){at=g;}if(G[g].ids.some(j=>dep(i,j))&&G[g].k!==k)break;if(G[g].ids.some(j=>dep(i,j)))break;}if(at>=0){G[at].ids.push(i);G[at].n+=n}else G.push({k,n,ids:[i]})}
const c36=v=>Math.round(v/3).toString(36).padStart(2,'0');
const out=G.map(g=>g.k+g.ids.map(i=>polys[i].s.map(p=>c36(p[0])+c36(p[1])).join('')).join(','));
const txt=out.join('|');console.log('kept',order.length,'groups',G.length,'steps',G.reduce((t,g)=>t+g.n,0),'chars',txt.length,'H',Math.ceil(Hh));
fs.writeFileSync('castle.txt',txt);fs.writeFileSync('castle.json',JSON.stringify({H:Math.ceil(Hh)}));
