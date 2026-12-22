// Footprints with attributes and bridge components from the downloaded tiles.  usage: <site>
// PLATEAU → footprints with attributes, bridge piers, bridge undersides
import fs from 'node:fs'; import {decodeFile,projector} from './plateau_decode.mjs'; const S=process.env.SURVEY_WORK,site=process.argv[2];
const C={hakozaki:[[35.6838,139.7870],750,650],ohashi:[[35.6516,139.6878],650,600]}[site],pr=projector(C[0]);const T=`${S}/plateau/tiles/${site}`;
const r2=v=>Math.round(v*100)/100; const seen=new Set(),B=[];
const area=p=>{let a=0;for(let i=0;i<p.length;i++){const q=p[(i+1)%p.length];a+=p[i][0]*q[1]-q[0]*p[i][1];}return a/2;};
function footprint(t){let y0=1e9,y1=-1e9;for(let k=1;k<t.length;k+=3){y0=Math.min(y0,t[k]);y1=Math.max(y1,t[k]);}const E=new Map(),V=new Map();const key=(x,z)=>{const s=Math.round(x*20)+','+Math.round(z*20);if(!V.has(s))V.set(s,[x,z]);return s;};
  for(let k=0;k<t.length;k+=9){if(t[k+1]>y0+.35||t[k+4]>y0+.35||t[k+7]>y0+.35)continue;const v=[0,3,6].map(o=>key(t[k+o],t[k+o+2]));for(let i=0;i<3;i++){const a=v[i],b=v[(i+1)%3];if(a===b)continue;if(E.has(b+'|'+a))E.delete(b+'|'+a);else E.set(a+'|'+b,[a,b]);}}
  const nx=new Map();for(const[a,b]of E.values()){if(!nx.has(a))nx.set(a,[]);nx.get(a).push(b);}let best=null,ba=0;for(const st of [...nx.keys()]){while(nx.get(st)?.length){const lp=[];let c=st;for(let g=0;g<2000;g++){const n=nx.get(c);if(!n||!n.length)break;lp.push(V.get(c));c=n.pop();if(c===st)break;}if(lp.length>2){const A=Math.abs(area(lp));if(A>ba){ba=A;best=lp;}}else break;}}
  if(!best)return null; // drop collinear vertices
  const o=[];for(let i=0;i<best.length;i++){const a=best[(i+best.length-1)%best.length],b=best[i],c=best[(i+1)%best.length];const L=Math.hypot(c[0]-a[0],c[1]-a[1])||1;if(Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/L>.12)o.push([r2(b[0]),r2(b[1])]);}
  return o.length>2?{pts:o,y0,y1,area:ba}:null;}
let bad=0;const uses={};
for(const d of fs.readdirSync(T).filter(x=>x.endsWith('bldg_lod1')))for(const e of JSON.parse(fs.readFileSync(`${T}/${d}/list.json`)))for(const f of decodeFile(e.f,e.T,pr)){const p=f.props;if(seen.has(p.gml_id))continue;seen.add(p.gml_id);if(!f.t.some((v,i)=>i%3===0&&Math.abs(v)<C[1]&&Math.abs(f.t[i+2])<C[2]))continue;const q=footprint(f.t);if(!q){bad++;continue;}
  const mh=p['bldg:measuredHeight'],lv=p['bldg:storeysAboveGround'];const u=p['bldg:usage']||'';uses[u]=(uses[u]||0)+1;
  B.push({id:p['uro:BuildingIDAttribute_uro:buildingID']||p.gml_id.slice(5,13),h:mh>0&&mh<400?r2(mh):r2(q.y1-q.y0),lv:lv>0&&lv<80?lv:0,use:u,st:p['uro:BuildingDetailAttribute_uro:fireproofStructureType']||'',name:p['gml:name']||'',y0:r2(q.y0),a:q.area,pts:q.pts});}
console.log(site,'buildings',B.length,'bad',bad,'with storeys',B.filter(b=>b.lv).length,'named',B.filter(b=>b.name).length,'verts',B.reduce((s,b)=>s+b.pts.length,0),uses);
// ---- bridges: connected components of the LOD2 mesh
const P=[],M=[],ids=new Set();
for(const d of fs.readdirSync(T).filter(x=>x.endsWith('brid_lod2')))for(const e of JSON.parse(fs.readFileSync(`${T}/${d}/list.json`)))for(const f of decodeFile(e.f,e.T,pr)){const id=f.props.gml_id;if(ids.has(id))continue;ids.add(id);const t=f.t,n=t.length/9;
  const par=new Map();const fd=a=>{while(par.get(a)!==a){par.set(a,par.get(par.get(a)));a=par.get(a);}return a;};const K=[];for(let i=0;i<n*3;i++){const s=Math.round(t[i*3]*20)+','+Math.round(t[i*3+1]*20)+','+Math.round(t[i*3+2]*20);K.push(s);if(!par.has(s))par.set(s,s);}for(let i=0;i<n;i++){par.set(fd(K[i*3]),fd(K[i*3+1]));par.set(fd(K[i*3+1]),fd(K[i*3+2]));}
  const G=new Map();for(let i=0;i<n;i++){const r=fd(K[i*3]);if(!G.has(r))G.set(r,[]);G.get(r).push(i);}
  for(const g of G.values()){let b=[1e9,1e9,1e9,-1e9,-1e9,-1e9];const xz=new Map();for(const i of g)for(let c=0;c<3;c++){const q=[t[i*9+c*3],t[i*9+c*3+1],t[i*9+c*3+2]];for(let m=0;m<3;m++){b[m]=Math.min(b[m],q[m]);b[m+3]=Math.max(b[m+3],q[m]);}xz.set(Math.round(q[0]*10)+','+Math.round(q[2]*10),[q[0],q[2]]);}
    M.push({fn:f.props['brid:function']||f.props.brid_function,nt:g.length,b:b.map(r2),sides:xz.size,xz:[...xz.values()],t:g.flatMap(i=>[...t.subarray(i*9,i*9+9)].map(r2))});}}
const inC=m=>m.b[3]>-C[1]&&m.b[0]<C[1]&&m.b[5]>-C[2]&&m.b[2]<C[2];const Mi=M.filter(inC);
console.log('bridge comps',M.length,'in crop',Mi.length);const col=Mi.filter(m=>Math.max(m.b[3]-m.b[0],m.b[5]-m.b[2])<9&&m.b[4]-m.b[1]>2.5);console.log('column-like',col.length,col.slice(0,6).map(m=>[m.b.join(' '),m.sides,m.nt].join(' | ')));
fs.writeFileSync(`${S}/plateau/${site}_b.json`,JSON.stringify(B));fs.writeFileSync(`${S}/plateau/${site}_m.json`,JSON.stringify(Mi));
