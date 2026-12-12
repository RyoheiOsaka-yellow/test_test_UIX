// ================= 移設シミュレーション（ワニス工場・調色工場の設備 → 第二ペイント工場） =================
// 設備を一括または1台ずつ第二工場の「移設検討」配置へ移す。移した設備は第二工場でドラッグして置き直せる。元にも戻せる。
// 受け入れ位置は空いている場所への自動仮置き（北東＝ワニス、南側＝調色）。図面の変更案とは別の、自由配置の検討用。
const RELOC={src:{varnish:'ワニス',tint:'調色'},procs:new Set(['TNK','KVT','FIL','DSP','PTK','MILL','SHL']),moved:new Map(),store:false,
  zone:{'ワニス':{x0:-1.2,x1:21.3,z0:-18.8,z1:-7.9},'調色':{x0:-8.4,x1:18.6,z0:7.9,z1:18.8}}};
const relocGroup=new THREE.Group(); scene.add(relocGroup);
const relocTarget=()=>layoutCtxs.paint2.relocate;
const relocAny=src=>[...RELOC.moved.values()].some(n=>n.origin.ctx===src);
const relocMovable=src=>interiorCtxs.get(src).items.filter(i=>RELOC.procs.has(i.proc));
function relocFree(c,w,d,zone){
  // 受け入れ場所（ワニス＝北東、調色＝南側）で、人が通れる間隔を空けて空き場所を探す。入りきらなければ建屋全体、さらに間隔を詰めて探す。
  const obs=[...c.items.filter(i=>!i.noOcc&&!['IN','OUT'].includes(i.proc)),...c.drawing.obstacles];
  const scan=(x0,x1,z0,z1,m)=>{ const ok=(x,z)=>Math.abs(x)+w/2<c.W/2-.3&&Math.abs(z)+d/2<c.D/2-.3&&!obs.some(o=>Math.abs(x-o.x)<(w+o.w)/2+m&&Math.abs(z-o.z)<(d+o.d)/2+m);
    for(let z=z0+d/2;z<=z1-d/2+1e-6;z+=.25) for(let x=x0+w/2;x<=x1-w/2+1e-6;x+=.25) if(ok(x,z)) return {x,z}; return null; };
  return scan(zone.x0,zone.x1,zone.z0,zone.z1,1.35)||scan(-c.W/2,c.W/2,-c.D/2,c.D/2,1.35)||scan(zone.x0,zone.x1,zone.z0,zone.z1,.6)||scan(-c.W/2,c.W/2,-c.D/2,c.D/2,.6);
}
function relocMoveItem(it,srcId){
  const c=relocTarget(), src=interiorCtxs.get(srcId), sys=RELOC.src[srcId], w=it.bw??it.w, d=it.bd??it.d, spot=relocFree(c,w,d,RELOC.zone[sys]);
  if(!spot) return false;
  const n={...it,mesh:null,assetId:'paint2-M-'+it.assetId,tag:null,tags:[],sys,evidence:'assumed',x:spot.x,z:spot.z,w,d,bw:w,bd:d,rot:0,fixed:false,moved:true,
    origin:{ctx:srcId,item:it},name:it.name+'（'+sys+'工場から移設）',notes:sys+'工場からの移設（検討）。位置は空き場所への仮置きです。ドラッグで置き直せます。寸法は仮定。'};
  src.items.splice(src.items.indexOf(it),1); c.items.push(n); RELOC.moved.set(n.assetId,n); return true;
}
function relocBackItem(n){
  const c=relocTarget(), src=interiorCtxs.get(n.origin.ctx), i=c.items.indexOf(n); if(i>=0) c.items.splice(i,1);
  n.origin.item.mesh=null; src.items.push(n.origin.item); RELOC.moved.delete(n.assetId);
}
function relocFlows(){
  // 移した設備どうしを元の工程順でつなぐ。回数は実績（ワニス=バッチ/日、調色=調色件数/日）を設備数で按分。
  const c=relocTarget(), flows=c.baseFlows.slice(), raws=c.items.filter(i=>/^RAW-/.test(i.tag||'')), fgs=c.items.filter(i=>/^FG-/.test(i.tag||''));
  const near=(list,it)=>list.reduce((b,x)=>Math.hypot(x.x-it.x,x.z-it.z)<Math.hypot(b.x-it.x,b.z-it.z)?x:b,list[0]);
  for(const [srcId,sys] of Object.entries(RELOC.src)){
    const mv=[...RELOC.moved.values()].filter(n=>n.origin.ctx===srcId); if(!mv.length) continue;
    const per=sys==='ワニス'?(TWIN.line_total.find(l=>l.line==='ワニス')?.batches_per_day||1):(TWIN.color.jobs_per_day||1);
    const pf=PRESETS[siteCtx.items.find(b=>b.id===srcId).proc].flows, heads=new Set(mv), tails=new Set(mv);
    for(const [fk,tk] of pf){ const A=mv.filter(n=>n.proc===fk), B=mv.filter(n=>n.proc===tk); if(!A.length||!B.length) continue; const k=Math.max(A.length,B.length);
      for(let j=0;j<k;j++){ const a=A[j%A.length], b=B[j%B.length]; flows.push(['#'+a.assetId,'#'+b.assetId,per/k,sys]); heads.delete(b); tails.delete(a); } }
    const H=[...heads].filter(n=>!tails.has(n)), T=[...tails].filter(n=>!heads.has(n));
    if(raws.length) H.forEach(n=>flows.push(['#'+near(raws,n).assetId,'#'+n.assetId,per/Math.max(1,H.length),sys]));
    if(fgs.length) T.forEach(n=>flows.push(['#'+n.assetId,'#'+near(fgs,n).assetId,per/Math.max(1,T.length),sys]));
  }
  c.flows=flows;
}
function relocRefresh(msg){
  relocFlows(); const c=relocTarget();
  if(RELOC.moved.size&&layoutState.paint2!=='relocate'){ layoutState.paint2='relocate'; interiorCtxs.set('paint2',c); }
  for(const id of Object.keys(RELOC.src)) computeData(interiorCtxs.get(id)); computeData(c);
  if(currentBuilding){ select(null); ctx=interiorCtxs.get(currentBuilding.id); buildInteriorScene(currentBuilding); buildSnapGrid(); }
  recomputeActive(); if(msg) toast(msg);
}
function relocSet(srcId,on){
  if(on){ let n=0,fail=0; for(const it of relocMovable(srcId)) relocMoveItem(it,srcId)?n++:fail++;
    relocRefresh(`${RELOC.src[srcId]}工場の設備 ${n}点を第二工場へ移しました${fail?'（'+fail+'点は置き場所が足りず残しています）':''}。第二工場の「移設検討」でドラッグして置き直せます`); }
  else { for(const n of [...RELOC.moved.values()].filter(n=>n.origin.ctx===srcId)) relocBackItem(n); relocRefresh(RELOC.src[srcId]+'工場の設備を元に戻しました'); }
}
function relocSelUI(){
  const b=document.getElementById('relocBtn'); if(!b) return;
  const canMove=selected&&ctx.kind==='interior'&&RELOC.src[ctx.id]&&RELOC.procs.has(selected.proc), canBack=selected&&selected.moved;
  b.style.display=(canMove||canBack)?'':'none'; b.textContent=canBack?'↩ 元の建屋へ戻す':'→ 第二工場へ移す';
}
document.getElementById('relocBtn').onclick=()=>{
  if(!selected) return;
  if(selected.moved){ const n=selected; relocBackItem(n); relocRefresh(n.origin.item.name+' を'+RELOC.src[n.origin.ctx]+'工場へ戻しました'); }
  else if(RELOC.src[ctx.id]){ const it=selected, ok=relocMoveItem(it,ctx.id); relocRefresh(ok?it.name+' を第二工場へ移しました':'第二工場に置き場所が見つかりませんでした'); }
};
// 敷地ビュー: 移した建屋に印を付け、第二工場への矢印を出す
function relocSiteOverlay(){
  clearGroup(relocGroup); relocGroup.visible=ctx.kind==='site'; if(ctx.kind!=='site') return;
  const p2=siteCtx.items.find(b=>b.id==='paint2');
  for(const [srcId,sys] of Object.entries(RELOC.src)){ if(!relocAny(srcId)) continue;
    const b=siteCtx.items.find(i=>i.id===srcId), left=relocMovable(srcId).length;
    const box=new THREE.Mesh(new THREE.BoxGeometry(b.w+1,b.h+1.2,b.d+1),new THREE.MeshBasicMaterial({color:0xf2a23a,transparent:true,opacity:.28,depthWrite:false})); box.position.set(b.x,(b.h+1.2)/2,b.z); relocGroup.add(box);
    const l=makeLabel(sys+'工場：設備を第二工場へ'+(left?'（一部）':'')+'移設',.9,'#ffd27a'); l.position.set(b.x,b.h+7,b.z); relocGroup.add(l);
    const a=new THREE.Vector3(b.x,b.h+2,b.z), z=new THREE.Vector3(p2.x,p2.h+2,p2.z), mid=a.clone().add(z).multiplyScalar(.5); mid.y+=28;
    const curve=new THREE.QuadraticBezierCurve3(a,mid,z); relocGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve,40,.55,8,false),new THREE.MeshBasicMaterial({color:0xf2a23a})));
    const tip=new THREE.Mesh(new THREE.ConeGeometry(2,5,12),new THREE.MeshBasicMaterial({color:0xf2a23a})); const t=curve.getTangentAt(.98); tip.position.copy(curve.getPointAt(.98)); tip.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),t); relocGroup.add(tip);
  }
  if(RELOC.moved.size){ const l=makeLabel('第二ペイント工場：'+Object.entries(RELOC.src).filter(([k])=>relocAny(k)).map(([,v])=>v).join('・')+'を受け入れ',.9,'#9fe3b4'); l.position.set(p2.x,p2.h+8,p2.z); relocGroup.add(l); }
}
// 効果の試算（現段階の情報による）
function relocEffects(){
  const V=relocAny('varnish'), T=relocAny('tint'), cfg={...simCfg,moveV:V,moveT:T,researchReduction:RELOC.store&&T?1:0};
  const ev=simCore.evaluate(cfg), cur=layoutCtxs.paint2.current, rel=relocTarget();
  const use=c=>([...c.items.filter(i=>!['IN','OUT'].includes(i.proc)),...c.drawing.props.map(q=>({w:q[4],d:q[5]}))].reduce((a,i)=>a+i.w*i.d,0)+c.drawing.layout.rooms.reduce((a,r)=>a+r[3]*r[4],0)*0)/(c.W*c.D)*100;
  const dist=c=>{ v4Compute(c); return {m:c.routes.filter(r=>!r.blocked).reduce((a,r)=>a+r.len*r.reps*2,0),blocked:c.routes.filter(r=>r.blocked).length}; };
  const B=id=>siteCtx.items.find(b=>b.id===id), area=id=>B(id).w*B(id).d;
  return {V,T,ev,use0:use(cur),use1:use(rel),d0:dist(cur),d1:dist(rel),freed:(V&&!relocMovable('varnish').length?area('varnish'):0)+(T&&!relocMovable('tint').length?area('tint'):0),
    nV:[...RELOC.moved.values()].filter(n=>n.origin.ctx==='varnish').length,nT:[...RELOC.moved.values()].filter(n=>n.origin.ctx==='tint').length};
}
