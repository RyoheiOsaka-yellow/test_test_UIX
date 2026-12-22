// Download the PLATEAU 3D Tiles leaves that intersect a site.  usage: <site> <kind>...
// download 3D Tiles leaves intersecting a site's crop box
import fs from 'node:fs'; import path from 'node:path'; import {execFileSync} from 'node:child_process';
const S=process.env.SURVEY_WORK; const ds=JSON.parse(fs.readFileSync(S+'/plateau/ds.json')); const L=ds.datasets||ds;
const byId=Object.fromEntries(L.map(x=>[x.id,x]));
export const SITES={hakozaki:{c:[35.6838,139.7870],crop:[1500,1300],wards:['13102','13108']},ohashi:{c:[35.6516,139.6878],crop:[1300,1200],wards:['13110','13113','13112']}};
const kinds=process.argv.slice(3), site=process.argv[2], st=SITES[site];
const get=(u,f)=>{ if(!fs.existsSync(f)||!fs.statSync(f).size){ fs.mkdirSync(path.dirname(f),{recursive:true}); execFileSync('curl',['-sS','-f','-m','120','--retry','3','-o',f,u]); } return f; };
const D=Math.PI/180, a=6378137, e2=0.00669437999014;
const half=st.crop.map(v=>v/2+80), dLat=half[1]/111000, dLon=half[0]/(111320*Math.cos(st.c[0]*D));
const bb=[(st.c[1]-dLon)*D,(st.c[0]-dLat)*D,(st.c[1]+dLon)*D,(st.c[0]+dLat)*D];
const ecef=(lat,lon,h)=>{const s=Math.sin(lat),N=a/Math.sqrt(1-e2*s*s);return[(N+h)*Math.cos(lat)*Math.cos(lon),(N+h)*Math.cos(lat)*Math.sin(lon),(N*(1-e2)+h)*s]};
const C=ecef(st.c[0]*D,st.c[1]*D,40);
function hit(bv,T){ if(bv.region){const r=bv.region;return r[0]<bb[2]&&r[2]>bb[0]&&r[1]<bb[3]&&r[3]>bb[1];}
 if(bv.sphere||bv.box){const c=bv.sphere||bv.box; let p=[c[0],c[1],c[2]]; if(T)p=[T[0]*p[0]+T[4]*p[1]+T[8]*p[2]+T[12],T[1]*p[0]+T[5]*p[1]+T[9]*p[2]+T[13],T[2]*p[0]+T[6]*p[1]+T[10]*p[2]+T[14]];
  const r=bv.sphere?bv.sphere[3]:Math.hypot(...c.slice(3)); return Math.hypot(p[0]-C[0],p[1]-C[1],p[2]-C[2])<r+Math.hypot(...half);} return true;}
for(const w of st.wards) for(const k of kinds){ const d=byId[w+'_'+k]; if(!d){continue;} const dir=`${S}/plateau/tiles/${site}/${w}_${k}`; const base=d.url.replace(/[^/]*$/,''); const list=[]; let n=0,bytes=0;
 const walk=(t,b,T)=>{ if(t.transform)T=t.transform; if(!hit(t.boundingVolume,T))return; const kids=t.children||[]; const cs=t.contents||(t.content?[t.content]:[]);
  for(const c of cs){const u=c.uri||c.url; const full=new URL(u,b).href; if(/\.json/.test(u)){const f=get(full,dir+'/'+u.replace(/\W/g,'_')+'.json'); walk(JSON.parse(fs.readFileSync(f)).root,full,T);} else if(!kids.length||t.refine==='ADD'){const f=get(full,dir+'/'+u.replace(/[/\\]/g,'_')); bytes+=fs.statSync(f).size; n++; list.push({f,T});}}
  for(const c of kids)walk(c,b,T); };
 try{ const f=get(d.url,dir+'/tileset.json'); const ts=JSON.parse(fs.readFileSync(f)); walk(ts.root,base,null); fs.writeFileSync(dir+'/list.json',JSON.stringify(list)); console.log(w,k,'tiles',n,(bytes/1e6).toFixed(1)+'MB','ver',ts.asset.version,'e.g.',list[0]&&path.basename(list[0].f)); }catch(e){console.log(w,k,'ERR',String(e.message).slice(0,200));} }
