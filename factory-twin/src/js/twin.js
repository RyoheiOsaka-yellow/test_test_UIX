// ================= 分析基盤パネル（3Dビューアと連動） =================
// データ: src/data/analytics.json（pipeline/build_analytics.py が生成）。
// 敷地全景 → 工場全体KPI / 建屋内部 → ラインKPI・レイアウト比較 / 設備選択 → 台帳＋稼働実績。
const twinState={open:false,diff:false,compare:null,tab:'main'};   // ファーストビューは工場だけ。分析基盤はボタン・右端のタブ・設備クリックで開く
const twinEl=document.getElementById('twinPanel'), twinBody=document.getElementById('twinBody');
const twinOverlay=new THREE.Group(); scene.add(twinOverlay);
const te=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tn=(v,d=0)=>v==null||!Number.isFinite(+v)?'—':(+v).toLocaleString('ja-JP',{maximumFractionDigits:d,minimumFractionDigits:d});
const TWIN_LINE={paint1:'1B',paint2:'2B',varnish:'ワニス'};
const TWIN_BLD={'1B':'paint1','2B':'paint2','ワニス':'varnish'};
const twinTable=(head,rows,cls='')=>`<table class="tw-t ${cls}"><thead><tr>${head.map((h,i)=>`<th${i?' class="n"':''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')||'<tr><td colspan="9" class="tw-mute">該当データなし</td></tr>'}</tbody></table>`;
const twinRow=(cells,attr='')=>`<tr ${attr}>${cells.map((c,i)=>`<td${i?' class="n"':''}>${c}</td>`).join('')}</tr>`;
const twinKpi=(label,value,note='')=>`<div class="tw-kpi"><small>${label}</small><b>${value}</b><span>${note}</span></div>`;

// ---- レイアウト（現状／変更案）の切替と比較 ----
function setLayoutScenario(id,scen){
  if(!layoutCtxs[id]||layoutState[id]===scen) return;
  layoutState[id]=scen; const c=layoutCtxs[id][scen]; interiorCtxs.set(id,c);
  if(currentBuilding&&currentBuilding.id===id){ select(null); ctx=c; buildInteriorScene(currentBuilding); buildSnapGrid(); recomputeActive(); }
  else computeData(c);
  toast(DRAWING_LAYOUTS[id].scenarios[scen]+' を表示');
}
function twinCompare(id){
  const out={};
  for(const scen of ['current','plan']){
    const c=layoutCtxs[id][scen]; v4Compute(c);
    const by={}, keyed={};
    for(const r of c.routes){ const k=r.line||'—'; if(!r.blocked) keyed[k+'|'+r.fromId+'>'+r.toId]=r.len*r.reps*2; const e=by[k]||(by[k]={dist:0,reps:0,blocked:0,routes:0}); e.routes++; if(r.blocked) e.blocked+=r.reps; else { e.dist+=r.len*r.reps*2; e.reps+=r.reps; } }
    const un={}; for(const f of c.drawing.unassigned){ (un[f.line]=un[f.line]||{n:0,list:[]}).n+=f.per_day; un[f.line].list.push(f); }
    out[scen]={by,un,keyed,items:c.items.length};
  }
  // 両案で経路化できた共通フローだけの合計（行き先不明の工程を除いた公平な比較）
  out.common={};
  for(const [k,v] of Object.entries(out.current.keyed)){ if(!(k in out.plan.keyed)) continue; const ln=k.split('|')[0]; const e=out.common[ln]||(out.common[ln]={current:0,plan:0,n:0}); e.current+=v; e.plan+=out.plan.keyed[k]; e.n++; }
  return out;
}
function twinDrawOverlay(){
  clearGroup(twinOverlay);
  if(!twinState.diff||ctx.kind!=='interior'||!ctx.drawing) return;
  const id=ctx.id, mine=ctx, other=layoutCtxs[id][ctx.drawing.scen==='current'?'plan':'current'];
  const has=(c,a)=>c.items.some(i=>i.assetId===a);
  const mark=(it,col,label)=>{
    const g=new THREE.BoxGeometry(it.w+.3,.06,it.d+.3), m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.42,depthWrite:false}));
    m.position.set(it.x,.05,it.z); twinOverlay.add(m);
    const e=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(it.w+.3,it.h,it.d+.3)),new THREE.LineBasicMaterial({color:col}));
    e.position.set(it.x,it.h/2,it.z); twinOverlay.add(e);
    if(label){ const l=makeLabel(label,.11,'#'+col.toString(16).padStart(6,'0')); l.position.set(it.x,it.h+1.2,it.z); twinOverlay.add(l); }
  };
  const otherName=ctx.drawing.scen==='current'?'変更案で追加':'変更案で撤去';
  for(const it of other.items) if(!has(mine,it.assetId)) mark(it, ctx.drawing.scen==='current'?0x4fd18b:0xff8f6b, null);
  for(const it of mine.items) if(!has(other,it.assetId)) mark(it, ctx.drawing.scen==='current'?0xff8f6b:0x4fd18b, null);
  const lg=makeLabel(ctx.drawing.scen==='current'?'橙=変更案で図面から消える設備 / 緑=変更案で追加される設備（輪郭のみ）':'緑=変更案で追加された設備 / 橙=現状にあり変更案で消える設備（輪郭のみ）',.2,'#ffe2b0');
  lg.position.set(0,6.5,-ctx.D/2-1); twinOverlay.add(lg);
}


// ---- グラフ部品（配色は検証済みの2系列: 青=実績/現状、橙=比較対象。文字は本文色のみ） ----
const TW_C1='#338ced', TW_C2='#e76624';
const twinLegend=items=>`<div class="tw-legend">${items.map(([c,t,kind])=>`<span><i class="${kind||''}" style="background:${c}"></i>${te(t)}</span>`).join('')}</div>`;
function twinCols(data,{unit='',h=120,refName='計画',name='実績'}={}){
  // 縦棒（実績）＋横線マーカー（計画）。data:[{label,value,ref}]
  const W=372,padL=30,padB=18,padT=8,max=Math.max(...data.map(d=>Math.max(d.value||0,d.ref||0)))*1.08||1,bw=(W-padL-6)/data.length,y=v=>padT+(h-padT-padB)*(1-v/max);
  const ticks=[0,.5,1].map(f=>Math.round(max/1.08*f));
  return twinLegend([[TW_C1,name],['var(--sub)',refName,'line']])+`<svg class="tw-chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="${te(name)}と${te(refName)}">
  ${ticks.map(t=>`<line x1="${padL}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="tw-grid"/><text x="${padL-4}" y="${y(t)+3}" text-anchor="end" class="tw-ax">${tn(t)}</text>`).join('')}
  ${data.map((d,i)=>{const x=padL+i*bw+bw*.2,w=bw*.6,yy=y(d.value||0),r=Math.min(4,w/2,(h-padB-yy));
    return `<g data-tip="${te(d.label)}｜${te(name)} ${tn(d.value)}${unit}${d.ref!=null?' / '+te(refName)+' '+tn(d.ref)+unit+'（'+tn(d.value/d.ref*100,0)+'%）':''}"><rect x="${padL+i*bw}" y="${padT}" width="${bw}" height="${h-padT-padB}" fill="transparent"/>
    <path d="M${x},${h-padB}V${yy+r}q0,${-r} ${r},${-r}h${w-2*r}q${r},0 ${r},${r}V${h-padB}z" fill="${TW_C1}"/>
    ${d.ref!=null?`<line x1="${x-3}" x2="${x+w+3}" y1="${y(d.ref)}" y2="${y(d.ref)}" stroke="var(--txt)" stroke-width="2"/>`:''}
    <text x="${x+w/2}" y="${h-5}" text-anchor="middle" class="tw-ax">${te(d.label)}</text></g>`;}).join('')}</svg>`;
}
function twinHBars(rows,{unit='',aName='現状',bName=null,dec=0}={}){
  // 横棒。rows:[{label,a,b}]。bName があれば2系列。
  const W=372,padL=92,rowH=bName?30:20,H=rows.length*rowH+4,max=Math.max(...rows.flatMap(r=>[r.a||0,r.b||0]))||1,sc=v=>(W-padL-46)*v/max;
  const bar=(x,y,w,hh,c)=>{const r=Math.min(4,hh/2,w);return `<path d="M${x},${y}h${Math.max(0,w-r)}q${r},0 ${r},${r}v${hh-2*r}q0,${r} ${-r},${r}h${-Math.max(0,w-r)}z" fill="${c}"/>`;};
  return (bName?twinLegend([[TW_C1,aName],[TW_C2,bName]]):'')+`<svg class="tw-chart" viewBox="0 0 ${W} ${H}" role="img">
  ${rows.map((r,i)=>{const y=i*rowH+3,hh=bName?10:12;
    return `<g data-tip="${te(r.label)}｜${te(aName)} ${tn(r.a,dec)}${unit}${bName?' / '+te(bName)+' '+tn(r.b,dec)+unit:''}"><rect x="0" y="${y-3}" width="${W}" height="${rowH}" fill="transparent"/>
    <text x="${padL-6}" y="${y+(bName?14:10)}" text-anchor="end" class="tw-lb">${te(r.label)}</text>
    ${bar(padL,y,sc(r.a||0),hh,TW_C1)}<text x="${padL+sc(r.a||0)+4}" y="${y+hh-1}" class="tw-ax">${tn(r.a,dec)}</text>
    ${bName?bar(padL,y+hh+2,sc(r.b||0),hh,TW_C2)+`<text x="${padL+sc(r.b||0)+4}" y="${y+2*hh+1}" class="tw-ax">${tn(r.b,dec)}</text>`:''}</g>`;}).join('')}</svg>`;
}
// ---- 建屋間の移動（位置トラッキング実測 × 工程人員）と、ワニス・調色を第二工場へ移した場合 ----
function twinInterBuilding(){
  const r=simCore.evaluate(simCfg), A=simCore.A, nm=id=>({paint1:'第一',paint2:'第二',varnish:'ワニス',tint:'調色',lab:'研究棟',office:'事務所',whGen:'一般倉庫',whNew:'新一般倉庫',hazNew:'新危険物',hazA:'危険物A',hazB:'危険物B',parking:'駐車場',waste:'廃材'}[id]||id);
  const pairs=new Map();
  for(const e of r.edges){ const a=A[e.from].building,b=A[e.to].building; if(a===b) continue; const k=[a,b].sort().join('|')+'|'+e.group; const p=pairs.get(k)||{a:[a,b].sort()[0],b:[a,b].sort()[1],group:e.group,n:0,before:0,after:0}; p.n+=e.beforeCount; p.before+=e.beforeMinutes; p.after+=e.afterMinutes; pairs.set(k,p); }
  const top=[...pairs.values()].sort((x,y)=>Math.abs(y.after-y.before)-Math.abs(x.after-x.before)).slice(0,8);
  const need=(r.current-r.goal)*simCfg.hours*60;
  return `<h4>建屋間の移動と移設の影響（実測 × 人員${r.current}名）</h4>
  <div class="tw-kpis">${twinKpi('移動時間 現状',tn(r.beforeMinutes)+' 分/日','6工程の合計')}${twinKpi('ワニス・調色を第二へ',tn(r.afterMinutes)+' 分/日',(r.gain>=0?'−':'＋')+tn(Math.abs(r.gain))+' 分/日')}${twinKpi(`${r.current-r.goal}名削減に必要`,tn(need)+' 分/日','= '+(r.current-r.goal)+'名×'+simCfg.hours+'h')}</div>
  ${twinHBars(r.rows.map(x=>({label:x.group,a:x.beforeMinutes,b:x.afterMinutes})),{unit:'分/日',aName:'現状',bName:'移設後'})}
  <div class="tw-warn"><b>移設だけでは移動時間は${r.gain>=0?'減りますが':'減らず、むしろ増えます'}</b>（${r.gain>=0?'−':'＋'}${tn(Math.abs(r.gain))}分/日）。主因は下表の上位の組合せです。${r.current-r.goal}名削減（${tn(need)}分/日）の原資は、移動時間ではなく、応援の解消・工程の兼務・段取りの共通化で作る必要があります。</div>
  <h4>調色⇄研究棟（資材の取りに行き）を減らせた場合</h4>
  ${twinTable(['資材の置き方','移設後 分/日','現状との差','人員換算'],[[0,'今のまま研究棟へ取りに行く'],[.5,'往復を半分に（まとめ取り）'],[1,'資材を移設先に置く（往復なし）']].map(([k,l])=>{const x=simCore.evaluate({...simCfg,researchReduction:k});return twinRow([l,tn(x.afterMinutes),`<span class="${x.gain>=0?'tw-good':'tw-bad'}">${x.gain>=0?'−':'＋'}${tn(Math.abs(x.gain))}</span>`,(x.gain>=0?'−':'＋')+tn(Math.abs(x.gain)/(simCfg.hours*60),2)+'名'])}))}
  <p class="tw-note">調色と研究棟の往復は資材を取りに行くため（確認済み）。移設と同時に資材の置場を調色の近くへ移せば、移動時間は現状より減ります。それでも2名分（${tn(need)}分/日）には届きません。</p>
  <h4>影響の大きい建屋の組合せ</h4>
  ${twinTable(['建屋の組合せ','工程','回/日','現状 分/日','移設後 分/日'],top.map(p=>twinRow([te(nm(p.a)+' ⇄ '+nm(p.b)),te(p.group),tn(p.n),tn(p.before),`<span class="${p.after<=p.before?'tw-good':'tw-bad'}">${tn(p.after)}</span>`])))}
  <p class="tw-note">回数は位置トラッキング（2026/7〜8、工程ごと4〜7 ID日）の建屋間移動を人員数に換算。距離は建屋代表点間の直線×迂回係数${simCfg.detour}、歩行${simCfg.speed}m/分。移設先の代表点は実測再生画面でドラッグして変更できます。</p>`;
}

// ---- 2名削減の原資（日別の直接工数 × 日別の出勤人数） ----
function twinStaffing(){
  const S=TWIN.staffing, P=TWIN.pooled, sur=S.reduce((a,x)=>a+x.surplus_at_p75,0), all=P.find(x=>x.depts.length===4), p2=P[0], p1=P[1];
  const roster=S.reduce((a,x)=>a+x.roster,0)+(TWIN.dept_labor.find(d=>d.dept==='調色')?.roster||0);
  const swap=S.reduce((a,x)=>a+x.swap_days,0), days=Math.max(...S.map(x=>x.days));
  const pc=(v,warn=20)=>`<span class="${v<=10?'tw-good':v>=warn?'tw-bad':''}">${tn(v)}%</span>`;
  return `<h4>2名削減の原資（試算）</h4>
  <div class="tw-kpis">${twinKpi('平準化で出る余力',tn(sur,1)+' 名分','繁忙日並みの密度なら')}${twinKpi('工程別に1名ずつ減らす','不足日 '+tn(Math.min(...S.map(x=>x.over_p90_minus1)))+'〜'+tn(Math.max(...S.map(x=>x.over_p90_minus1)))+'%','単独では厳しい')}${twinKpi('4工程を兼務で−2名','不足日 '+tn(all.short_minus2)+'%','残業で吸収できる水準')}</div>
  ${twinHBars(S.map(x=>({label:x.dept,a:x.avg_headcount,b:x.need_at_p75})),{unit:'名',aName:'平均出勤',bName:'必要人数（繁忙日ペース換算）',dec:1})}
  <div class="tw-warn"><b>原資は移動時間ではなく、日ごとの仕事量のばらつきにあります。</b>直接工数は日によって大きく振れ、忙しい日のペースで均せば合計 約${tn(sur,1)}名分の余力があります。ただし工程ごとに1名減らすと、忙しい日に足りなくなります。<b>工程をまたいで人を融通（兼務）できる範囲を広げるほど、同じ2名削減でも不足日が減ります。</b></div>
  <h5>工程ごとに単独で1名減らした場合</h5>
  ${twinTable(['工程','平均出勤','直接工数/人 中央値','繁忙日ペース','今の不足日','−1名の不足日'],S.map(x=>twinRow([te(x.dept),tn(x.avg_headcount,1),tn(x.direct_pp_median)+'分',tn(x.direct_pp_p90)+'分',pc(x.over_p90_now),pc(x.over_p90_minus1)])))}
  <h5>工程をまとめて持った場合（兼務）</h5>
  ${twinTable(['まとめ方','平均出勤','必要人数 平均','−1名の不足日','−2名の不足日'],P.map(x=>twinRow([te(x.name),tn(x.avg_head,1),tn(x.avg_need,1),pc(x.short_minus1),pc(x.short_minus2,30)])))}
  <p class="tw-note">不足日 = その日の直接工数を、各工程の繁忙日ペース（1人あたり直接工数の上位10%日）でこなしても人数が足りない日の割合。2Bとワニスは忙しい日がほぼ重ならない（相関 ${tn(p2.correlation,2)}）ため、第二工場への集約で融通が効きます。仕込み・調合と充填は連動（相関 ${tn(p1.correlation,2)}）するので効果は小さめです。</p>
  <p class="tw-note"><b>応援の実態</b>: 同じ日に「応援に出す」と「応援を受ける」が両方ある入れ替わりが ${tn(swap)} 人日（${tn(days)}稼働日で1日あたり約${tn(swap/days,1)}人）。ワニスは在籍${tn(S.find(x=>x.dept==='ワニス').roster)}名のうち約1名がほぼ毎日ほかの工程へ出ており、兼務はすでに一部で行われています。移設はこれを同じ建屋内の動きに変える効果があります。</p>
  <p class="tw-note"><b>前提と限界</b>: 記録されている直接工数（就業時間の31〜76%）に、記録外の作業が比例すると仮定。調色は日別の工数記録がないため未算入。日報の在籍は合計${tn(roster)}名（仕込み・調合6、充填6、2B 3、ワニス2、調色5）で、共有コメントの24名（充填10、調色3）と内訳が合いません。</p>`;
}

// ---- 移設シナリオ（ワニス・調色 → 第二工場）: 操作と効果 ----
function twinRelocBlock(){
  const e=relocEffects(), any=e.V||e.T, S=TWIN.staffing, P=TWIN.pooled[0], s2=S.find(x=>x.dept==='2B'), sv=S.find(x=>x.dept==='ワニス');
  const b0=e.ev.beforeMinutes, b1=e.ev.afterMinutes, dm=b1-b0, sg=(v,d=0)=>(v>0?'＋':v<0?'−':'±')+tn(Math.abs(v),d), cls=v=>v<0?'tw-good':v>0?'tw-bad':'';
  const row=(k,a,b,c='')=>twinRow([k,a,b,c]);
  const st=Object.fromEntries(simData.staff.map(x=>[x.group,x.current])), n0=st['2B'], n1=n0+(e.V?st['ワニス']:0)+(e.T?st['調色']:0), fa=layoutCtxs.paint2.current.W*layoutCtxs.paint2.current.D;
  return `<h4>移設シナリオ：ワニス・調色の設備を第二工場へ</h4>
  <div class="tw-reloc">
   <label class="tw-check"><input type="checkbox" data-reloc="varnish" ${e.V?'checked':''}> ワニス工場の設備を第二工場へ移す${e.nV?`（${e.nV}点を移設中）`:''}</label>
   <label class="tw-check"><input type="checkbox" data-reloc="tint" ${e.T?'checked':''}> 調色工場の設備を第二工場へ移す${e.nT?`（${e.nT}点を移設中）`:''}</label>
   <label class="tw-check"><input type="checkbox" data-reloc="store" ${RELOC.store?'checked':''} ${e.T?'':'disabled'}> 調色の資材置場も第二工場へ移す（研究棟への往復をなくす）</label>
   <div class="tw-seg"><button class="btn ${any?'on':''}" id="twRelocGo">第二工場で配置を確認</button><button class="btn" id="twRelocReset" ${any?'':'disabled'}>すべて元に戻す</button></div>
  </div>
  <h5>効果（現段階の情報による試算）</h5>
  ${twinTable(['項目','現状','移設後','差'],[
    row('建屋間を歩く時間（分/日）',tn(b0),any?tn(b1):'—',any?`<span class="${cls(dm)}">${sg(dm)}</span>`:''),
    row('　人員に換算',`—`,any?sg(dm/(simCfg.hours*60),2)+' 名分':'—',''),
    row('1名減らすと人が足りない日',`2B ${tn(s2.over_p90_minus1)}%／ワニス ${tn(sv.over_p90_minus1)}%<br><span class="tw-mute">別々の職場</span>`,e.V?`${tn(P.short_minus1)}%<br><span class="tw-mute">2B＋ワニスで融通</span>`:'—',e.V?`<span class="tw-good">改善</span>`:''),
    row('第二工場の床の使用率',tn(e.use0,0)+'%',any?tn(e.use1,0)+'%':'—',any?sg(e.use1-e.use0,0)+'pt':''),
    row('第二工場で働く生産人員',`${n0} 名`,any?`${n1} 名`:'—',any?sg(n1-n0)+' 名':''),
    row('　1人あたりの床面積',tn(fa/n0)+' ㎡',any?tn(fa/n1)+' ㎡':'—',''),
    row('通れない経路（通路幅の不足）',tn(e.d0.blocked)+' 本',any?tn(e.d1.blocked)+' 本':'—',any&&e.d1.blocked>e.d0.blocked?'<span class="tw-bad">要調整</span>':''),
    row('空く建屋の床面積',`0 ㎡`,any?tn(e.freed)+' ㎡':'—',e.freed?'<span class="tw-good">転用可</span>':''),
  ])}
  <div class="tw-warn">${!any?'上のチェックを入れると、設備が第二工場へ移り、効果を計算します。設備を1台ずつ移すこともできます（ワニス工場・調色工場の中で設備を選び「→ 第二工場へ移す」）。':
    `<b>${dm>0?'建屋間を歩く時間は増えます':'建屋間を歩く時間は減ります'}（${sg(dm)}分/日）。</b>${e.T&&!RELOC.store?'調色の方が研究棟へ資材を取りに行く往復が遠くなるためです。資材置場も移すと改善します。':''}${e.V?'ワニスは2Bと忙しい日が重ならないので、同じ建屋にまとめると人のやりくりが楽になります。':''}`}</div>
  <p class="tw-note">移した設備は、第二工場の空いている場所（ワニス＝北東、調色＝南側）に仮置きします。上部の「ツール」→「移動モード」でドラッグして置き直すと、使用率と通れない経路を計算し直します。ワニス工場・調色工場の内部は図面をいただいていないため、設備の数と大きさは仮定です。いただいた変更レイアウト図面どおりの配置は「図面 変更案」でご覧いただけます。D-108 とタンク T-101〜104 の行き先は未定のため、ここでは元の位置のままです。</p>`;
}

// ---- データ診断: いまのデータで分かること／必要な取得期間／追加でお願いしたいデータ／工場内部との連動 ----
// 期間の目安は、いま持っているデータの日ごとのばらつき（変動係数）から計算している（pipeline の data_needs）。
function twinDataView(){
  const N=TWIN.data_needs, L=N.labor, T=N.tracking, mo=d=>d<=7?'約1週間':d<=12?'約2週間':d<=17?'約3週間':d<=24?'約1か月':'約'+tn(Math.ceil(d/20*2)/2,1).replace('.0','')+'か月';
  const l20=Math.max(...L.map(x=>x.n20)), l10=Math.max(...L.map(x=>x.n10)), l10min=Math.min(...L.map(x=>x.n10)), worst=L.reduce((a,b)=>b.month_ratio>a.month_ratio?b:a);
  const ok=(have,need)=>have>=need?'<span class="tw-good">足りている</span>':`<span class="tw-bad">不足</span>`;
  const B=id=>siteCtx.items.find(b=>b.id===id);
  const link=[['paint2','第二ペイント工場','あり（現状・変更案）','設備番号で台帳・生産実績と連動。設備を動かすと距離を再計算。移設の受け入れ先','搬入出口と置場の位置、設備の高さ'],
    ['paint1','第一ペイント工場','なし','人数（16名）と工程順だけ連動。設備は仮配置','レイアウト図面（設備番号入り）'],
    ['varnish','ワニス工場','なし','人数（2名）だけ連動。設備は仮配置。移設で移す設備の数と大きさも仮定','レイアウト図面、設備の一覧と寸法'],
    ['tint','調色工場','なし','人数（3名）だけ連動。設備は仮配置','レイアウト図面、日ごとの作業記録'],
    ['whGen','出荷倉庫・原料倉庫','なし','連動なし（リフトの行き先として表示）','リフトの運搬記録、置場の区画']];
  return `<div class="tw-eyebrow">データ診断 / 移設のシミュレーションに向けて</div><h3>いまのデータで分かること・足りないこと</h3>
  <div class="tw-kpis">${twinKpi('日報・生産記録','7か月分','移設の検討には足りている')}${twinKpi('位置データ','各工程 2名','人数・日数とも不足')}${twinKpi('図面','第二ペイントのみ','他の建屋は仮配置')}</div>
  <div class="tw-warn"><b>お尋ねの「日報は1か月でよいか」について。</b>平均的な1日の仕事量を知るだけなら${mo(l20)}で足ります。ただし移設と人員削減の判断には、忙しい日がどのくらいあるかを見る必要があり、それには約5か月（100稼働日）と、忙しい月を含むことが必要です。${te(worst.name)}は、忙しい月と暇な月で1日の仕事量が${tn(worst.month_ratio,1)}倍違います。<b>すでに7か月分をいただいているので、日報と生産記録の追加は不要です。</b>足りないのは位置データ、調色の作業記録、リフトの運搬記録、図面です。</div>

  <h4>1. いまのデータで分かること</h4>
  ${twinTable(['分かること','使っているデータ','工場内部との連動'],[
    ['月ごとの生産・出荷・在庫と計画との差','生産出荷在庫トン数（7か月）','—'],
    ['ラインごとの生産性・収率・月次の推移','生産データ 1,935バッチ、日報','建屋に入るとそのラインの実績を表示'],
    ['設備ごとの使用回数・通過量・主な製品','生産データ、設備台帳','<b>第二ペイント</b>：設備クリックで表示'],
    ['設備の間を人が歩く距離（現状・変更案）','レイアウト図面、生産データ','<b>第二ペイント</b>：設備を動かすと再計算'],
    ['建屋間を歩く時間と、移設による変化','位置データ（各工程2名・4〜7日）','全景：移設シナリオの効果表、人の動き'],
    ['2名削減が成り立つ条件（不足する日の割合）','日報×生産データ（日別）','移設シナリオの効果表'],
    ['調色の補正回数と作業時間','色補正回数（7日・234件）','—'],
    ['移設後の第二工場の床の使用率・通れない経路','図面、移した設備の配置','<b>第二ペイント</b>：移設検討の配置と連動'],
  ].map(r=>twinRow(r)),'tw-text')}

  <h4>2. データの取得期間の目安（いまのデータのばらつきから計算）</h4>
  <h5>日報・生産記録（工程ごとの1日の作業時間）</h5>
  ${twinTable(['工程','いまある日数','日ごとのばらつき','平均を±20%で','平均を±10%で','月による差'],L.map(x=>twinRow([te(x.name),tn(x.have_days)+'日',tn(x.cv*100,0)+'%',tn(x.n20)+'日',tn(x.n10)+'日',x.month_ratio?tn(x.month_ratio,1)+'倍':'—'])))}
  <p class="tw-note">読み方：ばらつきが大きい工程ほど、長い期間が必要です。平均を±20%の精度で知るなら${tn(Math.min(...L.map(x=>x.n20)))}〜${tn(l20)}稼働日（${mo(l20)}以内）、±10%なら${tn(l10min)}〜${tn(l10)}稼働日（${mo(l10min)}〜${mo(l10)}）。忙しい日（上位10%）の頻度を見るには、忙しい日を10日ほど観測できる約100稼働日が目安です。月間の生産量も${tn(N.month_min)}〜${tn(N.month_max)}トンと幅があるため、忙しい月と暇な月の両方を含めてください。</p>
  <h5>位置データ（トラッキングNavi）</h5>
  ${twinTable(['工程','人員','計測した人','いまある人日','建屋間移動のばらつき','必要な人日（±20%）','判定'],T.map(x=>twinRow([te(x.name),tn(x.staff)+'名',tn(x.ids)+'名',tn(x.have_id_days),tn(x.cv_trips*100,0)+'%',tn(x.n20_trips),ok(x.have_id_days,x.n20_trips)])))}
  <p class="tw-note">建屋の間を1日に何回行き来するかは、人と日によって大きく違います。いまは各工程2名・4〜7人日しかなく、調色を除いて不足しています。<b>おすすめは「全員に、連続2週間（10稼働日）」</b>です。充填は10名中2名しか計測していないので、人による違いが分かりません。全員が難しい場合は、各工程の半数以上を2〜3週間お願いします。</p>
  <h5>そのほか</h5>
  ${twinTable(['データ','いまある量','必要な量の目安','理由'],[
    twinRow(['調色の日ごとの作業記録',`${tn(N.color.days)}日（色補正の記録のみ）`,'1か月（20稼働日）。できれば忙しい月を含む',`件数は日による差が小さい（ばらつき${tn(N.color.cv_jobs*100,0)}%）が、製品別・設備別の記録がない`]),
    twinRow(['フォークリフトの運搬記録','なし',`${mo(N.output.n20)}（${tn(N.output.n20)}稼働日）。精度を上げるなら${mo(N.output.n10)}`,`運ぶ量は生産量に連動し、日ごとの生産量のばらつきは${tn(N.output.cv*100,0)}%`]),
    twinRow(['記録外の時間の内訳（段取り・運搬・待ち・洗浄）','なし','各工程2〜3名を、1週間（5稼働日）','作業の種類ごとの割合が分かればよく、長期間は不要']),
    twinRow(['図面・設備の寸法・置場の位置','第二ペイントのみ','1回（期間なし）','一度いただければ足ります']),
  ],'tw-text')}

  <h4>3. 追加でお願いしたいデータ（優先順）</h4>
  ${twinTable(['優先','お願いしたいもの','期間・量','できるようになること'],[
    ['高','位置データの追加計測（全工程・全員）','連続2週間','建屋間の移動時間と、移設による増減を確かな数字にする。人の動きを実測どおりに再生'],
    ['高','第一ペイント・ワニス・調色のレイアウト図面と設備一覧','1回','全建屋で設備ごとの分析。移す設備を実物の数と大きさで第二工場に置ける'],
    ['高','調色工場の日ごとの作業記録（製品・数量・作業時間）','1か月','調色を人員の試算に入れる。移設後の調色エリアの動きを実績で再現'],
    ['高','生産人員の内訳、どなたがどの工程を担当できるか','1回','2名削減が実際に組めるかを確認'],
    ['高','D-108 とタンク T-101〜104 の移設後の置き場所','1回','2Bで最も多い生産の動線を移設後も引ける'],
    ['中','フォークリフトの運搬記録（どこからどこへ・何回）','2〜3週間','リフトの動きを実績で再現。必要な台数・人数を検証'],
    ['中','第二ペイントの搬入出口・原料置場・製品置場の位置','1回（図面に書き込み）','人とリフトの動線を実際の位置で評価'],
    ['中','記録外の時間の内訳','1週間','どの作業を減らせば何分浮くかを示す'],
    ['低','設備の高さ・架台の高さ、人件費・移設費用','1回','高さ方向の干渉確認、投資回収の試算'],
  ].map(r=>twinRow([`<b class="${r[0]==='高'?'tw-bad':''}">${r[0]}</b>`,r[1],r[2],r[3]])),'tw-text')}
  <p class="tw-note">日報・生産記録・月次トン数・設備台帳は、いまの7か月分で足りています。移設の後に効果を確かめるときは、移設後の3か月分を同じ形式でいただければ、前後を比べられます。</p>

  <h4>4. 工場内部（3D）との連動の状況</h4>
  ${twinTable(['建屋','図面','いま連動しているもの','これがあれば連動が進む'],link.map(([id,name,dw,now,need])=>twinRow([`<b>${te(name)}</b>`,dw,now,need],`class="tw-click" data-tw-enter="${id}"`)),'tw-text')}
  <p class="tw-note">行をクリックすると、その建屋の内部に入ります。図面をいただいた建屋から順に、第二ペイント工場と同じ「設備クリックで実績表示」「設備を動かすと再計算」が使えるようになります。</p>`;
}
// ---- 各ビューの中身 ----
function twinSiteView(){
  const A=TWIN, prod=A.monthly.filter(m=>m.metric==='生産トン数'&&m.category==='合計');
  const ship=Object.fromEntries(A.monthly.filter(m=>m.metric==='出荷トン数'&&m.category==='合計').map(m=>[m.month,m]));
  const stock=Object.fromEntries(A.monthly.filter(m=>m.metric==='在庫トン数'&&m.category==='合計').map(m=>[m.month,m]));
  const tp=prod.reduce((a,m)=>a+m.plan,0), ta=prod.reduce((a,m)=>a+m.actual,0);
  const lt=A.line_total, labor=lt.reduce((a,l)=>a+l.labor_hours,0), out=lt.reduce((a,l)=>a+l.output_t,0);
  return `<div class="tw-eyebrow">工場全体 / ${A.period.production[0]}〜${A.period.production[1]}</div><h3>加須工場 生産実績</h3>
  <div class="tw-kpis">${twinKpi('生産トン数（7か月）',tn(ta)+' t','計画比 '+tn(ta/tp*100,1)+'%')}${twinKpi('製造バッチ',tn(A.counts.batches)+' 件','1B・2B・ワニス')}${twinKpi('出来高 / 人時',tn(out*1000/labor,0)+' kg','3ライン合計')}</div>
  <p class="tw-note">前提（共有コメント）: 生産人員24名 = ワニス2・仕込み3・調合3・充填10・2B 3・調色3。ワニスと調色を第二工場へ移し2名削減する計画。フォークリフト担当2名は別枠。</p>
  ${twinRelocBlock()}
  <h4>ライン別（行をクリックで建屋内部へ）</h4>
  ${twinTable(['ライン','バッチ/日','出来高 t','kg/人時','記録直接工数/就業','収率%'],lt.map(l=>twinRow([`<b>${te(l.line)}</b>`,tn(l.batches_per_day,1),tn(l.output_t),tn(l.kg_per_labor_hour),tn(l.direct_min_day/(l.avg_headcount*480)*100,0)+'%',tn(l.yield_pct,1)],`class="tw-click" data-tw-enter="${TWIN_BLD[l.line]}"`)))}
  <p class="tw-note">「記録直接工数/就業」= 生産データの工程別合計分 ÷（平均人数×8h）。残りは記録外（段取り・搬送・待ち・洗浄など）で、動線改善の余地を測る母数になります。</p>
  ${twinStaffing()}
  ${twinInterBuilding()}
  <h4>月次 計画と実績（トン）</h4>
  ${twinCols(prod.map(m=>({label:m.month.slice(5).replace(/^0/,'')+'月',value:m.actual,ref:m.plan})),{unit:'t',name:'生産実績',refName:'計画'})}
  ${twinTable(['月','生産 計画','生産 実績','達成率','出荷 実績','在庫 実績'],prod.map(m=>twinRow([m.month.slice(2),tn(m.plan),tn(m.actual),`<span class="${m.actual>=m.plan?'tw-good':'tw-bad'}">${tn(m.actual/m.plan*100,0)}%</span>`,tn(ship[m.month]?.actual),tn(stock[m.month]?.actual)])))}
  <h4>部門別の人員（日報）</h4>
  ${twinTable(['部門','在籍','平均出勤','残業 h','応援受 人日','応援出 人日'],A.dept_labor.map(d=>twinRow([te(d.dept),tn(d.roster),tn(d.avg_headcount,1),tn(d.overtime_hours),tn(d.support_in_days),tn(d.support_out_days)])))}
  <p class="tw-note">応援の出入りが常態化しています（例: ワニスは在籍2名に対し応援出 ${tn(A.dept_labor.find(d=>d.dept==='ワニス')?.support_out_days)} 人日）。移設で工程を集約すると、この応援移動が建屋内移動に変わる点が評価対象です。</p>
  <h4>調色 色補正（${A.color.period[0]}〜${A.color.period[1].slice(5)}・${A.color.days}日）</h4>
  <div class="tw-kpis">${twinKpi('調色件数',tn(A.color.jobs_per_day,1)+' 件/日','')}${twinKpi('平均補正回数',tn(A.color.avg_corrections,2)+' 回','')}${twinKpi('平均調色時間',tn(A.color.avg_tint_min,0)+' 分','経過時間')}</div>
  ${twinTable(['補正回数','件数','平均調色時間 分'],Object.keys(A.color.corr_hist).map(k=>twinRow([k+' 回',tn(A.color.corr_hist[k]),tn(A.color.tint_min_by_corr[k],0)])))}
  <p class="tw-note">補正1回ごとに調色時間が約25〜30分延びています。調色を第二工場へ寄せる場合、測色・補正の往復距離が効きます。</p>`;
}
function twinLayoutBlock(id){
  const L=DRAWING_LAYOUTS[id], cur=layoutState[id], cmp=twinState.compare=twinCompare(id), isDraw=!!ctx.drawing;
  const mins=d=>d/SPEED.interior*60;
  const lines=[...new Set([...Object.keys(cmp.current.by),...Object.keys(cmp.plan.by)])];
  const rows=lines.map(k=>{const a=cmp.current.by[k],b=cmp.plan.by[k];
    const d=a&&b?b.dist-a.dist:null;
    return twinRow([te(k)+'（経路化できた分）',a?tn(a.dist):'建屋外',b?tn(b.dist):'—',d==null?'—':`<span class="${d<=0?'tw-good':'tw-bad'}">${d>0?'+':''}${tn(d)}</span>`,a?tn(mins(a.dist),1):'—',b?tn(mins(b.dist),1):'—']);});
  for(const [k,e] of Object.entries(cmp.common)){const d=e.plan-e.current;rows.push(twinRow([te(k)+' 共通'+e.n+'経路',tn(e.current),tn(e.plan),`<span class="${d<=0?'tw-good':'tw-bad'}">${d>0?'+':''}${tn(d)}</span>`,tn(mins(e.current),1),tn(mins(e.plan),1)]));}
  const un=s=>Object.entries(cmp[s].un).map(([k,v])=>`${te(k)} ${tn(v.n,2)}回/日`).join('、')||'なし';
  const lost=(cmp.plan.un['2B']?.list||[]).filter(f=>!(cmp.current.un['2B']?.list||[]).includes(f)).sort((a,b)=>b.batches-a.batches).slice(0,6);
  return `<h4>内部の配置（切替）</h4>
  <div class="tw-seg">${Object.entries(L.scenarios).map(([k,v])=>`<button class="btn ${cur===k?'on':''}" data-tw-scen="${k}">${te(v)}</button>`).join('')}</div>
  <p class="tw-note">${isDraw?'図面どおりの設備位置です。設備番号で台帳・生産実績と連動します。':'初期イメージは検討用の仮配置です。図面どおりの位置と設備番号連動は「図面 現状／変更案」で見られます。'}</p>
  <label class="tw-check"><input type="checkbox" id="twLook" ${twinLook==='photo'?'checked':''}> 写真調の質感（緑の床・明るい照明・写真ベースの設備形状）</label>
  ${isDraw?`<label class="tw-check"><input type="checkbox" id="twDiff" ${twinState.diff?'checked':''}> 現状と変更案の差分を3Dに重ねる（追加=緑 / 撤去=橙）</label>`:''}
  <h4>図面 現状と変更案の比較（${te(L.source)}）</h4>
  ${twinTable(['対象ライン','現状 m/日','変更案 m/日','差','現状 分/日','変更案 分/日'],rows)}
  <p class="tw-note">距離 = 設備間の歩行経路長 × 実バッチ頻度（生産データ ${TWIN.period.production[0]}〜${TWIN.period.production[1]}）× 往復。設備を動かすと即時に再計算します。「共通」行は両案で両端の設備が図面にある経路だけの比較です。ワニスの現状はワニス工場内のため、この建屋では比較対象外です。</p>
  <div class="tw-warn"><b>経路化できないフロー</b><br>現状: ${un('current')}<br>変更案: ${un('plan')}
  ${lost.length?`<br><b>変更案で行き先が図面から読めない主な工程</b><ul>${lost.map(f=>`<li>${te(f.source)} → ${te(f.target)}：${f.batches}バッチ（${tn(f.per_day,2)}回/日）</li>`).join('')}</ul>`:''}</div>`;
}
function twinBuildingView(b){
  const line=TWIN_LINE[b.id], A=TWIN;
  if(b.id==='tint') return `<div class="tw-eyebrow">建屋内部</div><h3>${te(b.name)}</h3>
    <div class="tw-kpis">${twinKpi('調色件数',tn(A.color.jobs_per_day,1)+' 件/日','')}${twinKpi('平均補正',tn(A.color.avg_corrections,2)+' 回','')}${twinKpi('充填',tn(A.color.fill_min_day)+' 分/日','経過時間の合計')}</div>
    ${twinRelocBlock()}
    <p class="tw-note">調色工場は図面未入手のため、内部は仮配置です。設備単位の連動は図面のある第二ペイント工場から対応しています。</p>`;
  if(!line) return `<div class="tw-eyebrow">建屋内部</div><h3>${te(b.name)}</h3><p class="tw-note">この建屋に紐づく生産データはまだありません（倉庫・研究棟など）。内部は仮配置です。</p>`;
  const T=A.line_total.find(l=>l.line===line), M=A.line_month.filter(l=>l.line===line);
  const used=A.equipment_usage.filter(u=>u.line===line).slice(0,14);
  const linked=!!ctx.drawing;
  return `<div class="tw-eyebrow">建屋内部 / ライン ${te(line)}</div><h3>${te(b.name)}</h3>
  <div class="tw-kpis">${twinKpi('バッチ',tn(T.batches_per_day,1)+' 件/日',tn(T.batches)+' 件')}${twinKpi('出来高/人時',tn(T.kg_per_labor_hour)+' kg','平均 '+tn(T.avg_headcount,1)+' 名')}${twinKpi('直接工数',tn(T.direct_min_day)+' 分/日','仕'+tn(T.prep_min_day)+' 調'+tn(T.mix_min_day)+' 充'+tn(T.fill_min_day))}</div>
  ${['paint2','varnish'].includes(b.id)?twinRelocBlock():''}
  ${layoutCtxs[b.id]?twinLayoutBlock(b.id):'<p class="tw-note">この建屋は図面未入手のため内部は仮配置です。KPIはライン単位で表示し、設備単位の連動は行いません。</p><label class="tw-check"><input type="checkbox" id="twLook" '+(twinLook==="photo"?"checked":"")+'> 写真調の質感（緑の床・明るい照明）</label>'}
  <h4>月次推移（出来高 t）</h4>
  ${twinCols(M.map(m=>({label:m.month.slice(5).replace(/^0/,'')+'月',value:m.output_t,ref:null})),{unit:'t',name:'出来高',refName:'—'}).replace(/<span><i class="line".*?<\/span>/,'')}
  ${twinTable(['月','バッチ','出来高 t','kg/人時','充填 実績/標準','残業 h'],M.map(m=>twinRow([m.month.slice(2),tn(m.batches),tn(m.output_t),tn(m.kg_per_labor_hour),m.fill_actual_vs_std==null?'—':tn(m.fill_actual_vs_std,0)+'%',tn(m.overtime_hours)])))}
  <h4>稼働の多い設備（${linked?'表の行クリックで3D上の設備へ':'設備番号'}）</h4>
  ${twinHBars(used.slice(0,8).map(u=>({label:u.tag+(u.kind==='fill'?'（充填）':''),a:u.batches})),{unit:'バッチ',aName:'使用バッチ'})}
  ${twinTable(['設備番号','役割','バッチ','出来高 t','台帳'],used.map(u=>twinRow([`<b>${te(u.tag)}</b>`,te(Object.keys(u.roles).join('・')),tn(u.batches),tn(u.output_t),u.in_ledger?'あり':'<span class="tw-mute">未照合</span>'],linked?`class="tw-click" data-tw-tag="${te(u.tag)}" data-tw-kind="${u.kind}"`:'')))}`;
}
function twinEquipmentView(it){
  const A=TWIN, line=it.sys||TWIN_LINE[ctx.id];
  const tags=it.tags||[];
  const usage=A.equipment_usage.filter(u=>tags.includes(u.tag)&&(u.kind==='fill')===(it.proc==='FIL')&&(u.line===line||it.proc==='FIL'));
  const ledger=A.ledger.filter(e=>tags.includes(e.tag)&&(e.category==='充填機')===(it.proc==='FIL')&&(it.proc==='FIL'||e.building===(TWIN_BLD[line]||ctx.id)));
  const routes=ctx.routes.filter(r=>r.fromId===it.assetId||r.toId===it.assetId);
  const b=usage.reduce((a,u)=>a+u.batches,0), t=usage.reduce((a,u)=>a+u.output_t,0), mn=usage.reduce((a,u)=>a+u.minutes,0);
  if(!tags.length) return `<div class="tw-eyebrow">設備</div><h3>${te(it.name)}</h3><p class="tw-note">${layoutCtxs[ctx.id]?'初期イメージ（仮配置）の設備には設備番号がありません。分析基盤の「内部の配置」で「図面 現状」または「図面 変更案」に切り替えると、設備番号で台帳・生産実績と連動します。':'この設備は仮配置（図面未入手の建屋）で、設備番号が未設定です。台帳・生産データとの連動は図面入手後に対応します。'}</p><button class="btn" id="twBack">建屋の分析へ戻る</button>`;
  return `<div class="tw-eyebrow">設備 / ${te(line)} / 設備番号 ${te(tags.join('・'))}</div><h3>${te(it.name)}</h3>
  <div class="tw-kpis">${twinKpi('使用バッチ',tn(b)+' 件',A.period.production.join('〜'))}${twinKpi('通過量',tn(t,1)+' t','')}${twinKpi('工程時間',tn(mn/60,0)+' h','記録分の合計')}</div>
  ${usage.length?`<p class="tw-note">役割: ${te(usage.flatMap(u=>Object.entries(u.roles).map(([k,v])=>k+' '+v+'件')).join('、'))}<br>主な製品: ${te([...new Set(usage.flatMap(u=>u.top_products))].slice(0,4).join(' / '))}</p>`:'<p class="tw-note">生産データ上の使用記録はありません（期間内に未使用、または記録が設備番号で残っていない設備）。</p>'}
  <h4>設備台帳</h4>
  ${ledger.length?ledger.map(e=>`<div class="tw-card"><b>${te(e.name)}</b> <span class="tw-mute">${te(e.category)}${e.purchase_year?' / '+e.purchase_year+'年導入':''}</span><br>${e.model?'型式 '+te(e.model)+'　':''}${e.maker?te(e.maker):''}<div class="tw-mute">${te(e.specs)}</div></div>`).join(''):'<p class="tw-note">台帳に該当する設備番号がありません（未照合）。</p>'}
  <h4>この設備を通る動線（現在の配置）</h4>
  ${twinTable(['相手','方向','回/日','経路 m'],routes.sort((a,b)=>b.reps-a.reps).map(r=>twinRow([te(r.fromId===it.assetId?r.toName:r.fromName),r.fromId===it.assetId?'→ 出':'← 入',tn(r.reps,2),r.blocked?'<span class="tw-bad">到達不可</span>':tn(r.len,1)])))}
  <p class="tw-note">${te(it.notes||'')}</p><button class="btn" id="twBack">建屋の分析へ戻る</button>`;
}
function twinRender(){
  if(!twinEl) return;
  twinEl.classList.toggle('closed',!twinState.open); document.body.classList.toggle('twin-open',twinState.open); document.getElementById('twinBtn').classList.toggle('on',twinState.open);
  if(!twinState.open) return;
  const keep=twinBody.scrollTop, key=(ctx.kind)+'|'+(currentBuilding?.id||'')+'|'+(selected?.assetId||'')+'|'+twinState.tab;
  const tabs=`<div class="tw-tabs"><button class="btn ${twinState.tab==='main'?'on':''}" data-tw-tab="main">分析・移設</button><button class="btn ${twinState.tab==='data'?'on':''}" data-tw-tab="data">データ診断（何が分かるか・何が必要か）</button></div>`;
  twinBody.innerHTML = tabs + (twinState.tab==='data'&&!(selected&&ctx.kind==='interior') ? twinDataView() : (ctx.kind==='site' ? twinSiteView() : (selected&&ctx.kind==='interior' ? twinEquipmentView(selected) : twinBuildingView(currentBuilding))))
    + `<div class="tw-foot"><button class="btn" id="twSim">実測再生（位置トラッキング）</button><button class="btn" id="twDash">実測動線ダッシュボード</button></div>
       <p class="tw-note">${TWIN.notes.map(te).join('<br>')}</p>`;
  twinBody.scrollTop = twinBody.dataset.key===key ? keep : 0; twinBody.dataset.key=key;
  twinBody.querySelectorAll('[data-tw-tab]').forEach(b=>b.onclick=()=>{ twinState.tab=b.dataset.twTab; twinRender(); });
  twinBody.querySelectorAll('[data-tw-enter]').forEach(r=>r.onclick=()=>{const b=siteCtx.items.find(i=>i.id===r.dataset.twEnter); if(!b) return; twinState.tab='main'; if(currentBuilding&&currentBuilding.id===b.id){ twinRender(); return; } if(ctx.kind!=='site') exitBuilding(); enterBuilding(b);});
  twinBody.querySelectorAll('[data-tw-scen]').forEach(b=>b.onclick=()=>setLayoutScenario(currentBuilding.id,b.dataset.twScen));
  twinBody.querySelectorAll('[data-tw-tag]').forEach(r=>r.onclick=()=>{const it=ctx.items.find(i=>i.tags?.includes(r.dataset.twTag)&&(r.dataset.twKind==='fill')===(i.proc==='FIL')); if(it){ select(it); camGoal.target.set(it.x,1.2,it.z); camGoal.dist=Math.min(camGoal.dist,16); } else toast(r.dataset.twTag+' はこのレイアウト図面に記載がありません');});
  const d=document.getElementById('twDiff'); if(d) d.onchange=()=>{twinState.diff=d.checked; twinDrawOverlay();};
  twinBody.querySelectorAll('[data-reloc]').forEach(el=>el.onchange=()=>{ const k=el.dataset.reloc; if(k==='store'){ RELOC.store=el.checked; twinSync(); } else relocSet(k,el.checked); });
  const rg=document.getElementById('twRelocGo'); if(rg) rg.onclick=()=>{ const b=siteCtx.items.find(i=>i.id==='paint2'); if(!RELOC.moved.size){ toast('先に、移す工場にチェックを入れてください'); return; } if(!currentBuilding||currentBuilding.id!=='paint2'){ if(ctx.kind!=='site') exitBuilding(); enterBuilding(b); } if(layoutState.paint2!=='relocate') setLayoutScenario('paint2','relocate'); document.body.classList.remove('clean'); document.getElementById('toolsBtn').classList.add('on'); toast('左上の「移動モード」を押すと、設備をドラッグして置き直せます'); };
  const rr=document.getElementById('twRelocReset'); if(rr) rr.onclick=()=>{ for(const n of [...RELOC.moved.values()]) relocBackItem(n); RELOC.store=false; relocRefresh('移設をすべて元に戻しました'); };
  const lk=document.getElementById('twLook'); if(lk) lk.onchange=()=>{ twinLook=lk.checked?'photo':'classic'; v3.layers.walls=twinLook==='photo'; if(currentBuilding){ select(null); buildInteriorScene(currentBuilding); recomputeActive(); } };
  const bk=document.getElementById('twBack'); if(bk) bk.onclick=()=>select(null);
  document.getElementById('twSim').onclick=()=>simOpen();
  document.getElementById('twDash').onclick=()=>document.getElementById('pdOpen').click();
}
function twinSync(){ if(!window.__twinReady) return; relocSelUI(); relocSiteOverlay(); twinDrawOverlay(); twinRender(); }
document.getElementById('twinBtn').onclick=()=>{twinState.open=!twinState.open; twinRender();};
document.getElementById('twinClose').onclick=()=>{twinState.open=false; twinRender();};

// ---- FLOW LAB 6.0 の「直接工数」を生産データの実績で初期化（分/人日） ----
{
  const direct={}; for(const g of simCore.groups){ const v=TWIN.direct_min_day[g], n=simCfg.current[g]; direct[g]=(v&&n)?Math.min(960,Math.round(v/n)):null; }
  simCore.defaults.direct={...direct}; simCfg.direct={...direct};
  try{ simResult=simCore.evaluate(simCfg); }catch(e){ console.warn('direct labour init',e); }
}
const twinTip=document.createElement('div'); twinTip.id='twinTip'; document.body.appendChild(twinTip);
twinBody.addEventListener('mousemove',e=>{const g=e.target.closest('[data-tip]'); if(!g){twinTip.style.display='none';return;} twinTip.textContent=g.dataset.tip; twinTip.style.display='block'; twinTip.style.left=Math.min(innerWidth-270,e.clientX+12)+'px'; twinTip.style.top=(e.clientY+14)+'px';});
twinBody.addEventListener('mouseleave',()=>twinTip.style.display='none');
window.__twinMovers=()=>movers.map(m=>({x:m.mesh.position.x,z:m.mesh.position.z,li:m.li,s:m.s,len:m.len,n:m.legs?.length,st:m.state,sp:m.speed,a:m.curve&&m.curve.getPointAt(0).toArray().map(v=>Math.round(v)),b:m.curve&&m.curve.getPointAt(1).toArray().map(v=>Math.round(v))}));
window.__twin={data:TWIN,state:twinState,setScenario:setLayoutScenario,compare:twinCompare,layouts:layoutCtxs,render:twinRender};
// ---- ファーストビューを工場だけにする: 詳細ツール類は「ツール」ボタンで出す ----
document.body.classList.add('clean');
{ const tb=[...document.querySelectorAll('#bimTools button,#tools button')].find(b=>b.textContent.includes('ガイドツアー')); if(tb) tb.style.display='none'; }   // 旧ガイドツアーは「▶ 自動説明」に置き換え
{ const pb=document.getElementById('precisionBtn'), pp=document.getElementById('precision'); if(pp&&!pp.hidden) pb.click(); }
document.getElementById('toolsBtn').onclick=e=>{ const on=document.body.classList.toggle('clean'); e.currentTarget.classList.toggle('on',!on); };
document.getElementById('twinTab').onclick=()=>{ twinState.open=true; twinRender(); };
window.__twinReady=true; twinSync();
document.body.classList.add('ready');
