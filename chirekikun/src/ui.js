/* ══════════ 画面 ══════════ */
const $=id=>document.getElementById(id);
const store={get(k){try{const v=localStorage.getItem(EDITION.store+k);return v==null?null:JSON.parse(v);}catch(e){return null;}},set(k,v){try{localStorage.setItem(EDITION.store+k,JSON.stringify(v));}catch(e){}},del(k){try{localStorage.removeItem(EDITION.store+k);}catch(e){}}};
let tt;function toast(m){const t=$('toast');t.textContent=m;t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),3800);}
const today=()=>new Date().toISOString().slice(0,10);
const clone=o=>JSON.parse(JSON.stringify(o));
function normalize(c){c.srcSubstances=c.srcSubstances||[];c.reviewed=c.reviewed||[];c.diffs=c.diffs||[];c.docs=c.docs||[];c.regs=c.regs||{};c.regs.ord=c.regs.ord||[];['land','lineage','buildings','corps','maps','mapNotes','hearing','concerns','substances','extraSubstances'].forEach(k=>c[k]=c[k]||[]);c.classification=c.classification||{none:[],low:[],high:[]};c.request=c.request||{purpose:'sale'};if(c.sample){if(c.verdictEdited==null)c.verdictEdited=true;if(c.substancesManual==null)c.substancesManual=c.substances.length>0;}return c;}
const ST={user:null,cases:[],route:'login',caseId:null,tab:'review',files:[],pdf:{}};
/* サンプルのうち、もとのデータだけを持つもの（needsFinalize）は、本番と同じ処理で懸念・所見・対象物質を組み立てる */
function freshSamples(){return clone(SAMPLES).map(c=>{if(!c.needsFinalize)return c;normalize(c);c.org=c.org||clone(store.get('org')||DEFAULT_ORG);const gw=c.gw;finalizeCase(c);c.gw=gw;delete c.needsFinalize;return c;});}
function loadCases(){const saved=store.get('cases');let cs=saved&&saved.length?saved:freshSamples();
  if(store.get('samplesVer')!==SAMPLES_VERSION){cs=freshSamples().concat(cs.filter(c=>!c.sample));store.set('samplesVer',SAMPLES_VERSION);store.set('cases',cs);}
  ST.cases=cs.map(normalize);}
function saveCases(){store.set('cases',ST.cases);}
const curCase=()=>ST.cases.find(c=>c.id===ST.caseId);
const DEFAULT_ORG=EDITION.org;

function go(route,id){if(route!=='preview'&&route!=='login')ST.shared=null;ST.route=route;if(id!==undefined)ST.caseId=id;render();window.scrollTo(0,0);}
function render(){
  if(!ST.user&&ST.route!=='login')ST.route='login';
  document.body.dataset.route=ST.route;
  $('top').hidden=ST.route==='login';
  document.querySelectorAll('#top .nav button').forEach(b=>b.classList.toggle('on',b.dataset.r===ST.route||(b.dataset.r==='cases'&&(ST.route==='case'||ST.route==='new'))));
  if(ST.user)$('who').textContent=ST.user.name;
  const v=$('view');
  ({login:viewLogin,cases:viewCases,new:viewNew,case:viewCase,preview:viewPreview,laws:viewLaws,settings:viewSettings})[ST.route](v);
}

/* ── ログイン ── */
function viewLogin(v){
  v.innerHTML=`<div class="login"><div class="login-brand"><div class="lb-in">
    <div class="brand big"><b>ちれきくん</b><span>地歴調査レポート</span></div>
    <h1>資料を渡すだけで、<br>報告書の下書きまで。</h1>
    <ul><li><b>登記簿・地図・聴取記録を共有</b>すると、地番ごとの履歴表と所見まで組み上げます。</li><li>本文のすべての記載に、<b>根拠の資料名とページ番号</b>が付きます。</li><li>法令・条例は<b>公式の出典だけ</b>を使い、地域ごとの条例も照合します。</li></ul>
    <div class="lb-foot">指定調査機関向け　地歴調査レポート作成</div></div></div>
   <div class="login-form"><form id="lf" novalidate>
    <h2>ログイン</h2>${ST.shared?`<p class="sub sharednote">共有されたプレビュー「${esc(ST.shared.title)}」を開くには、ログインしてください。</p>`:''}<p class="sub">登録済みのメールアドレスとパスワードを入力してください。</p>
    <div class="f"><label for="l-mail">メールアドレス</label><input id="l-mail" type="email" autocomplete="username" placeholder="name@example.co.jp" value="${esc(store.get('lastMail')||'')}"></div>
    <div class="f"><label for="l-pass">パスワード</label><input id="l-pass" type="password" autocomplete="current-password"></div>
    <div class="err" id="l-err" role="alert"></div>
    <button class="btn pri full lg" type="submit">ログイン</button>
    <button class="btn full" type="button" id="l-demo">デモ用アカウントで入る</button>
    <p class="or">入力せずに流れを見る</p><button class="btn full" type="button" id="l-play">デモ① 資料を共有してレポートを作る</button><button class="btn full" type="button" id="l-play2">デモ② 資料のない土地でレポートを作る</button>
    <p class="note">試作版のため、認証サーバーにはまだ接続していません。入力した内容はこの端末のブラウザにだけ保存されます。<br>使い方は <a href="manual.html" target="_blank" rel="noopener">操作マニュアル</a> をご覧ください。</p>
   </form></div></div>`;
  const login=(mail)=>{ST.user={mail,name:mail.split('@')[0]};store.set('lastMail',mail);loadCases();aiDetect().then(()=>go(ST.shared?'preview':'cases'));};
  $('lf').onsubmit=e=>{e.preventDefault();const m=$('l-mail').value.trim(),p=$('l-pass').value;
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)){$('l-err').textContent='メールアドレスの形式を確認してください。';$('l-mail').focus();return;}
    if(!p){$('l-err').textContent='パスワードを入力してください。';$('l-pass').focus();return;}login(m);};
  $('l-demo').onclick=()=>login('demo@chirekikun.example');
  $('l-play').onclick=()=>runDemo();$('l-play2').onclick=()=>runDemo('nofile');
}

/* ── 案件一覧 ── */
function viewCases(v){
  const rows=ST.cases.map(c=>{const R=reviewItems(c).filter(r=>!r.done&&r.sev!=='info');const ords=ordFor(c.site.pref,c.site.city).filter(o=>o.rules&&o.rules.length);const lv=c.verdict?c.verdict.level:'—';
    return `<button class="crow" data-id="${c.id}" type="button"><span class="ct"><b>${esc(c.title)}</b><small>${fmtArea(c.site.area)}㎡・${(c.site.parcels||[]).length}筆${c.sample?`・<i>${esc(EDITION.sampleNote)}</i>`:c.demo?'・<i>デモで作成</i>':''}</small></span>
     <span class="cj"><em>${esc(c.site.pref||'—')}${c.site.city?' '+esc(c.site.city.replace(/^(.+?市).+区$/,'$1')):''}</em>${ords.map(o=>`<small>${esc(o.name.replace(/（.*?）/g,''))}</small>`).join('')||'<small class="mute">条例の登録なし</small>'}</span>
     <span><span class="lvl ${lvlCls(lv)}">${esc(lv)}</span></span>
     <span class="cn ${R.length?'':'zero'}">${R.length?`確認 <b>${R.length}</b> 件`:'確認済み'}</span><span class="cd num">${esc(c.updated||'')}</span></button>`;}).join('');
  v.innerHTML=`<div class="wrap"><div class="pagehead"><div><h1>案件</h1><p>資料を共有した案件ごとに、報告書の下書きと確認が必要な点をまとめています。</p></div><div class="hbtns"><button class="btn lg" id="b-open" type="button">ファイルから開く</button><input type="file" id="b-file" accept=".json,application/json" hidden><button class="btn lg" id="b-demo" type="button">デモ① 資料あり</button><button class="btn lg" id="b-demo2" type="button">デモ② 資料なし</button><button class="btn pri lg" id="b-new" type="button">新しい調査を始める</button></div></div>
   <div class="clist"><div class="chead"><span>案件</span><span>自治体・照合する条例</span><span>所見</span><span>確認が必要な点</span><span>更新</span></div>${rows||'<div class="empty">案件はまだありません。「新しい調査を始める」から作成します。</div>'}</div>
   <p class="note">${esc(EDITION.sampleHelp)}</p></div>`;
  $('b-new').onclick=()=>{ST.files=[];ST.draft=null;go('new');};
  $('b-open').onclick=()=>$('b-file').click();
  $('b-file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const j=JSON.parse(await f.text());if(!j||!j.site||!j.title)throw new Error('案件のファイルではありません');const c=normalize(j);c.sample=false;c.demo=false;if(ST.cases.some(x=>x.id===c.id))c.id='c'+Date.now();ST.cases.unshift(c);saveCases();ST.tab='review';go('case',c.id);toast('ファイルから案件を開きました');}catch(err){toast('開けませんでした：'+err.message);}};
  $('b-demo').onclick=()=>runDemo();$('b-demo2').onclick=()=>runDemo('nofile');
  v.querySelectorAll('.crow').forEach(b=>b.onclick=()=>{ST.tab='review';go('case',b.dataset.id);});
}

/* ── 新しい調査 ── */
function kindByName(n){if(/報告書/.test(n))return ['既往報告書','本文'];if(/行政|回答|照会/.test(n))return ['行政回答','公的資料'];if(/閉鎖|謄本|登記/.test(n))return ['登記簿謄本','一般公表資料'];if(/公図/.test(n))return ['公図','一般公表資料'];if(/住宅地図|地形図|地図/.test(n))return ['地形図・住宅地図','一般公表資料'];if(/空中|航空/.test(n))return ['空中写真','一般公表資料'];if(/踏査/.test(n))return ['現地踏査写真','私的資料'];if(/ヒアリング|聴取/.test(n))return ['聴取調査票','私的資料'];return ['その他の資料','一般公表資料'];}
function viewNew(v){
  const d=ST.draft||(ST.draft={addr:'',chiban:'',area:'',purpose:'sale',changeArea:'',note:'',period:'',lat:null,lng:null,geoTitle:''});
  v.innerHTML=`<div class="wrap narrow"><div class="pagehead"><div><h1>新しい調査を始める</h1><p>対象地と目的を入れ、手元の資料を共有してください。種類の判別と読み取り、条例の照合までを自動で行います。</p></div><div class="hbtns"><button class="btn" id="n-fill" type="button">入力例を入れる</button><button class="btn" id="n-back" type="button">案件に戻る</button></div></div>
  <div class="step"><div class="sn">1</div><div class="sb"><h2>対象地</h2>
    <div class="addr"><div class="f"><label for="n-addr">所在（町丁目まで）</label><input id="n-addr" placeholder="例：東京都千代田区霞が関一丁目" value="${esc(d.addr)}"></div><button class="btn" id="n-geo" type="button">位置を確認</button></div>
    <div class="grid2"><div class="f"><label for="n-chiban">地番（複数は「、」区切り・後から追加可）</label><input id="n-chiban" placeholder="例：12番3、12番4" value="${esc(d.chiban)}"></div><div class="f"><label for="n-area">敷地面積（㎡・不明なら空欄）</label><input id="n-area" type="number" min="0" step="0.01" value="${esc(d.area)}"></div></div>
    <div id="n-juris" class="juris"></div>
    <div id="n-mapwrap" hidden><div id="n-map"></div><p class="note">ピンをドラッグすると番地の位置まで合わせられます。地図：国土地理院 地理院タイル。<span id="n-ll" class="num"></span></p></div></div></div>
  <div class="step"><div class="sn">2</div><div class="sb"><h2>目的と条件</h2>
    <div class="pcards" role="radiogroup" aria-label="調査の目的">${PURPOSES.map(p=>`<label class="pcard${d.purpose===p.id?' on':''}"><input type="radio" name="purpose" value="${p.id}" ${d.purpose===p.id?'checked':''}><b>${p.label}</b><small>${p.hint}</small></label>`).join('')}</div>
    <div class="grid2" id="n-chg" ${d.purpose==='develop'?'':'hidden'}><div class="f"><label for="n-change">形質変更を行う面積（㎡）</label><input id="n-change" type="number" min="0" value="${esc(d.changeArea)}"></div><div class="f"></div></div>
    <div class="f"><label for="n-note">要望・気になる点（自由に記入）</label><textarea id="n-note" rows="3" placeholder="例：昭和30年代に工場があったと聞いている。購入者への説明資料として使いたい。">${esc(d.note)}</textarea></div>
    <div class="f half"><label for="n-period">調査期間（任意）</label><input id="n-period" placeholder="例：令和8年11月21日～令和8年12月5日" value="${esc(d.period)}"></div></div></div>
  <div class="step"><div class="sn">3</div><div class="sb"><h2>資料を共有</h2>
    <label class="drop" id="n-drop"><b>PDF・画像をここにドロップ</b>、またはクリックして選択<br><small>登記簿謄本・閉鎖謄本・公図・住宅地図・地形図・空中写真・聴取記録・過去の報告書など。種類は自動で判別します。まとめて入れて構いません。</small><input type="file" id="n-file" multiple accept="application/pdf,image/*"></label>
    <div class="files" id="n-files"></div>
    <div class="aistate" id="n-ai"></div></div></div>
  <div class="cta"><button class="btn pri lg" id="n-run" type="button">レポートを作成する</button><span class="note" id="n-msg">資料がまだ無くても、公開データで分かる範囲を作成し、未取得の箇所は色つきの枠で示します。</span></div></div>`;
  const sync=()=>{d.addr=$('n-addr').value.trim();d.chiban=$('n-chiban').value.trim();d.area=$('n-area').value;d.note=$('n-note').value;d.period=$('n-period').value;d.changeArea=$('n-change').value;};
  const juris=()=>{sync();const pref=prefOf(d.addr),city=cityOf(d.addr);const os=ordFor(pref,city);
    $('n-juris').innerHTML=!pref?'':`<span class="jl">照合する法令・条例</span><span class="chip2">土壌汚染対策法</span>${os.filter(o=>o.rules&&o.rules.length).map(o=>`<span class="chip2 ord">${esc(o.name.replace(/（.*?）/g,''))}${ordVerified(o)?'':'<i>出典確認中</i>'}</span>`).join('')||`<span class="chip2 mute">${esc(pref)}${city?esc(city):''}：独自の調査義務を定める条例の登録なし</span>`}`;};
  $('n-addr').oninput=juris;juris();
  $('n-back').onclick=()=>go('cases');
  $('n-fill').onclick=()=>{Object.assign(d,DEMO_INPUT);ST.files=demoFiles();go('new');toast('入力例と資料9点を入れました。「レポートを作成する」を押すと、そのまま作成します');};
  v.querySelectorAll('input[name=purpose]').forEach(r=>r.onchange=()=>{d.purpose=r.value;v.querySelectorAll('.pcard').forEach(l=>l.classList.toggle('on',l.querySelector('input').checked));$('n-chg').hidden=d.purpose!=='develop';});
  let map,marker;
  const showMap=(lat,lng)=>{d.lat=lat;d.lng=lng;$('n-mapwrap').hidden=false;$('n-ll').textContent=` ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    if(typeof L==='undefined'){$('n-map').innerHTML='<div class="mapna">地図を読み込めませんでした（ネットワーク）。位置は座標で保持しています。</div>';return;}
    if(!map){map=L.map('n-map',{maxZoom:19}).setView([lat,lng],18);
      const tile=(t,ext,mx)=>L.tileLayer(`https://cyberjapandata.gsi.go.jp/xyz/${t}/{z}/{x}/{y}.${ext}`,{maxNativeZoom:mx,maxZoom:19,attribution:'<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>'});
      const std=tile('std','png',18).addTo(map),ph=tile('seamlessphoto','jpg',18);L.control.layers({'標準地図':std,'空中写真（最新）':ph},{}, {collapsed:false}).addTo(map);
      marker=L.marker([lat,lng],{draggable:true}).addTo(map);marker.on('dragend',()=>{const p=marker.getLatLng();d.lat=p.lat;d.lng=p.lng;d.pinned=true;$('n-ll').textContent=` ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;});
    }else{map.setView([lat,lng],18);marker.setLatLng([lat,lng]);}
    setTimeout(()=>map.invalidateSize(),60);};
  $('n-geo').onclick=async()=>{sync();if(!d.addr){toast('所在を入力してください');return;}$('n-geo').disabled=true;
    try{const r=await fetch('https://msearch.gsi.go.jp/address-search/AddressSearch?q='+encodeURIComponent(d.addr));const j=await r.json();if(!j.length){toast('該当する地名が見つかりません。町丁目までで入力してください');return;}
      const g=j[0];d.geoTitle=g.properties.title;showMap(g.geometry.coordinates[1],g.geometry.coordinates[0]);toast(`${g.properties.title} の代表点です。ピンを動かして番地に合わせてください`);}
    catch(e){toast('住所検索に接続できません。位置は後から設定できます');}finally{$('n-geo').disabled=false;}};
  if(d.lat)showMap(d.lat,d.lng);
  const drawFiles=()=>{$('n-files').innerHTML=ST.files.map((f,i)=>{const k=kindByName(f.name);return `<div class="file"><span class="fk">${k[0]}</span><span class="fn">${esc(f.name)}</span><span class="fs num">${(f.size/1048576).toFixed(1)}MB</span><button type="button" class="x" data-i="${i}" aria-label="削除">×</button></div>`;}).join('');
    $('n-files').querySelectorAll('.x').forEach(b=>b.onclick=()=>{ST.files.splice(+b.dataset.i,1);drawFiles();});
    $('n-ai').innerHTML=ST.files.length&&ST.files.every(f=>f.demo)?'デモ用の資料です。読み取り結果には記録済みのデータを使い、結合・判定・所見の組み立ては本番と同じ処理で行います。':ST.files.length?(AI.mode==='none'?`<b>AI読み取りが未接続です。</b>このまま作成すると、資料は添付資料として登録し、本文は章立てと法令判定のみになります。<button class="btn mini" type="button" id="n-set">接続を設定</button> <button class="btn mini" type="button" id="n-ex">読み取り済みの例を見る</button>`:`AI読み取り：接続済み（${AI.mode==='proxy'?'サーバー経由':'登録済みAPIキー'}）。${ST.files.length}点を順に読み取ります。`):'';
    if($('n-set'))$('n-set').onclick=()=>go('settings');if($('n-ex'))$('n-ex').onclick=()=>{ST.tab='review';go('case',SAMPLES[0].id);};};
  const addFiles=fl=>{[...fl].forEach(f=>ST.files.push(f));drawFiles();};
  const dz=$('n-drop');dz.addEventListener('dragover',e=>{e.preventDefault();dz.classList.add('over');});dz.addEventListener('dragleave',()=>dz.classList.remove('over'));dz.addEventListener('drop',e=>{e.preventDefault();dz.classList.remove('over');addFiles(e.dataTransfer.files);});
  $('n-file').onchange=e=>{addFiles(e.target.files);e.target.value='';};drawFiles();ST.newApi={addFiles,showMap};
  $('n-run').onclick=()=>{sync();if(!d.addr&&!ST.files.length){$('n-msg').textContent='所在を入力するか、資料を1点以上共有してください。';$('n-msg').classList.add('bad');$('n-addr').focus();return;}runCreate(d);};
}
function blankCase(d){
  const pref=prefOf(d.addr),city=cityOf(d.addr),town=townOf(d.addr);
  const parcels=(d.chiban||'').split(/[、,，]/).map(s=>s.trim()).filter(Boolean).map(ch=>({shozai:city+town,chiban:ch,chimoku:'',chiseki:0,owner:''}));if(parcels.length===1&&+d.area)parcels[0].chiseki=+d.area;
  return normalize({id:'c'+Date.now(),sample:false,status:'review',updated:today(),title:d.addr?d.addr+'地内':'（件名未設定）',reportDate:toWareki(new Date()),period:d.period||'',org:store.get('org')||DEFAULT_ORG,
    request:{purpose:d.purpose,note:d.note,formChange:d.purpose==='develop',changeArea:+d.changeArea||0},
    site:{pref,city,town,jusho:'',chibanLabel:parcels.length?`${d.addr} ${parcels[0].chiban}${parcels.length>1?' 他':''}`:'',area:+d.area||0,areaNote:'公簿面積による推定',lat:d.lat,lng:d.lng,pinned:!!d.pinned,parcels,geoText:'',gwText:'',gwDir:'',mapSrc:'地理院地図(電子国土web)'},
    regs:{ord:[],natural:''},verdict:null});
}
async function runCreate(d){
  const c=blankCase(d);const files=ST.files.slice();const canRead=f=>!!f.demo||AI.mode!=='none';const useAI=files.some(canRead);const allDemo=files.length>0&&files.every(f=>f.demo);
  const steps=[['docs','資料の種類を判別',files.length?`${files.length}点`:'資料なし'],['read','資料を読み取り',useAI?`0 / ${files.length}`:files.length?'未接続のため添付として登録':'—'],['land','地番ごとの履歴を整理',''],['law','法令・条例を照合',''],['gw','地下水流向を推定','']].concat(d.lat&&!files.length?[['old','旧版地形図を確認','']]:[],AI.mode!=='none'&&d.lat&&!files.length?[['photo','空中写真を下読み（AI）','']]:[],[['draft','所見の下書き','']]);
  $('view').innerHTML=`<div class="wrap narrow"><div class="proc"><h1>レポートを作成しています</h1><p class="sub">${esc(c.title)}</p><div class="psteps">${steps.map(s=>`<div class="ps" id="ps-${s[0]}"><i></i><b>${s[1]}</b><span>${s[2]}</span></div>`).join('')}</div><div class="err" id="p-err"></div></div></div>`;
  const mark=(id,state,txt)=>{const e=$('ps-'+id);if(!e)return;e.className='ps '+state;if(txt!=null)e.querySelector('span').textContent=txt;};
  const tick=ms=>new Promise(r=>setTimeout(r,ms));
  try{
    mark('docs','run');const letters={一般公表資料:'ABCDEFGH',公的資料:'ABCD',私的資料:'ABCD'};const cnt={一般公表資料:0,公的資料:0,私的資料:0};
    const ids=files.map(f=>{const k=kindByName(f.name);if(k[1]==='本文'){c.docs.push({id:'R',kind:k[0],name:f.name,cls:'本文',pages:''});return 'R';}const id=(k[1]==='私的資料'?'P':k[1]==='公的資料'?'K':'')+letters[k[1]][cnt[k[1]]++];c.docs.push({id,kind:k[0],name:f.name,cls:k[1],pages:''});return id;});
    await tick(250);mark('docs','ok');
    mark('read','run');
    if(useAI){for(let i=0;i<files.length;i++){mark('read','run',`${i+1} / ${files.length}　${files[i].name}`);
        if(!canRead(files[i]))continue;
        try{const part=files[i].demo?(await tick(520),clone(files[i].part)):await aiExtractFile(files[i]);const doc=c.docs.find(x=>x.id===ids[i]);if(doc&&part.kind)doc.kind=part.kind.replace(/（.*$/,'');if(part.kind==='既往報告書'){c.source={file:files[i].name,pages:null,bodyOffset:0,overviewP:(part.site&&+part.site.p)||null,lawsP:(part.meta&&+part.meta.lawsP)||null};}mergePart(c,part,ids[i]);}
        catch(e){c.diffs.push({sev:'bad',text:`「${files[i].name}」を読み取れませんでした：${e.message}`});}}
      mark('read','ok',`${files.length}点`);}
    else{await tick(200);mark('read',files.length?'skip':'ok');}
    files.forEach((f,i)=>{ST.pdf[c.id+':'+ids[i]]=f;});if(c.source){const i=ids.indexOf('R');if(i>=0)ST.pdf[c.id]=files[i];}
    mark('land','run');await tick(200);mark('land','ok',c.land.length?`${c.land.length}筆・${c.land.reduce((a,l)=>a+l.rows.length,0)}行`:'登記簿の共有待ち');
    mark('law','run');finalizeCase(c);await tick(200);const os=ordFor(c.site.pref,c.site.city).filter(o=>o.rules&&o.rules.length);mark('law','ok',`土壌汚染対策法${os.length?'＋'+os.map(o=>o.name.replace(/（.*?）/g,'')).join('、'):''}`);
    mark('gw','run');
    if(c.site.lat&&c.site.gwText){try{const g=await estimateGW(c.site.lat,c.site.lng);if(g)c.site.gwElev=g;}catch(e){}mark('gw','ok','資料の記載を採用（標高は到達距離の計算に使用）');}
    else if(c.site.lat){try{const g=await estimateGW(c.site.lat,c.site.lng);if(g){c.site.gwDir=g.dir||'';c.site.gwElev=g;
        c.site.gwText=g.dir?`調査対象地の標高は約${g.elev.toFixed(1)}mであり、周囲${g.r}mの標高と比較すると${g.dir}方向が約${g.drop.toFixed(1)}m低い。このことから調査対象地における地下水の流向は、概ね${g.dir}向きの流向が推定される。ただし、調査対象地における局所的な地下水の流れについては、調査対象地及び隣接地の地下構造物等にも影響されることに注意が必要となる。`
          :`調査対象地の標高は約${g.elev.toFixed(1)}mであり、周囲${g.r}mの標高差は${Math.max(0,g.drop).toFixed(1)}mとほぼ平坦である。地形からは流向を特定できないため、周辺の河川・海域の位置関係から判断する必要がある。`;mark('gw','ok',g.dir?`${g.dir}向き（標高差 ${g.drop.toFixed(1)}m）`:'平坦のため特定できず');}else mark('gw','skip','標高を取得できず');}catch(e){mark('gw','skip','標高APIに接続できず');}}
    else mark('gw',c.site.gwText?'ok':'skip',c.site.gwText?'資料の記載を採用':'位置が未設定');
    if($('ps-old')){mark('old','run');try{c.site.kj=await kjProbe(c.site.lat,c.site.lng);const n=c.site.kj?tsList(c).filter(t=>t.kind==='topo').length:0;mark('old',c.site.kj?'ok':'skip',c.site.kj?`${c.site.kj.name}　${n}時期（今昔マップ on the web）`:'収録範囲外');}catch(e){mark('old','skip','確認できず');}}
    if($('ps-photo')){mark('photo','run');try{await aiReadPhotos(c,s=>mark('photo','run',s));mark('photo','ok',`${c.photoRead.rows.length}年代の判読案`);}catch(e){mark('photo','skip','下読みできず：'+e.message);}}
    mark('draft','run');await tick(250);mark('draft','ok',c.verdict?`所見：${c.verdict.level}`:'');
    if(allDemo||(DEMO.on&&!files.length)){c.demo=true;c.demoKind=files.length?'files':'nofile';ST.cases=ST.cases.filter(x=>!x.demo||(x.demoKind||'files')!==c.demoKind);}
    ST.cases.unshift(c);saveCases();ST.files=[];ST.draft=null;await tick(350);ST.tab='review';go('case',c.id);toast('レポートを作成しました。右の「確認」に、人の目が必要な点だけを出しています');
  }catch(e){$('p-err').innerHTML=`作成に失敗しました：${esc(e.message)}　<button class="btn mini" type="button" onclick="go('new')">入力に戻る</button>`;}
}

/* ── 案件（レポート） ── */
function setPath(o,path,val){const ks=path.split('.');let cur=o;for(let i=0;i<ks.length-1;i++){const k=/^\d+$/.test(ks[i])?+ks[i]:ks[i];if(cur[k]==null)cur[k]={};cur=cur[k];}const last=/^\d+$/.test(ks[ks.length-1])?+ks[ks.length-1]:ks[ks.length-1];cur[last]=val;}
function viewCase(v){
  const c=curCase();if(!c){go('cases');return;}
  if(!c.verdict)c.verdict=verdictOf(c);
  const lv=c.verdict.level;
  v.innerHTML=`<div class="ws-head"><div class="wh-in"><button class="btn mini" id="c-back" type="button">案件一覧</button><div class="wt"><h1>${esc(c.title)}</h1><span class="lvl ${lvlCls(lv)}">${esc(lv)}</span>${c.sample?'<span class="tag">サンプル</span>':''}</div>
    <div class="wa"><span class="savest" id="c-savest"></span><button class="btn" id="c-save" type="button" title="いまの内容を版として保存します（直前5版まで戻せます）">保存</button><button class="btn" id="c-prev" type="button">プレビュー</button><div class="seg" id="c-mode" role="group" aria-label="出力の種類"><button type="button" data-m="check" title="色つきの枠（未取得の注記）と付録を付けて出力します">確認用</button><button type="button" data-m="submit" title="色つきの枠・下書きの札・付録を外して出力します">提出用</button></div><button class="btn" id="c-word" type="button">Wordで保存</button><button class="btn pri" id="c-pdf" type="button">PDFで出力</button></div></div></div>
   <div class="ws"><nav class="ws-toc" id="c-toc" aria-label="目次"></nav><div class="ws-paper"><div class="gapbar" id="c-gaps" hidden></div><article class="paper" id="paper"></article></div>
    <aside class="ws-side"><div class="tabs2" role="tablist">${[['review','確認'],['judge','判断'],['src','出典'],['docs','資料']].map(t=>`<button type="button" role="tab" data-t="${t[0]}" class="${ST.tab===t[0]?'on':''}">${t[1]}<i id="tb-${t[0]}"></i></button>`).join('')}</div><div class="side-body" id="side"></div></aside></div>`;
  $('c-back').onclick=()=>go('cases');
  const segDraw=()=>$('c-mode').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.m===(ST.outMode||'check')));segDraw();
  $('c-mode').querySelectorAll('button').forEach(b=>b.onclick=()=>{ST.outMode=b.dataset.m;segDraw();const n=gapsOf(c).length;toast(ST.outMode==='submit'?`提出用：色つきの枠と付録を外して出力します${n?`（未取得の項目が${n}件残っています）`:''}`:'確認用：色つきの枠と付録を付けて出力します');});
  $('c-pdf').onclick=()=>printPaper($('c-pdf'));
  const savest=()=>{$('c-savest').textContent=c.savedAt?'保存 '+fmtAt(c.savedAt):'自動保存中';};savest();
  $('c-save').onclick=()=>{c.savedAt=new Date().toISOString();c.updated=today();const n=saveVersion(c);savest();if(ST.tab==='docs')drawSide(true);toast(`保存しました。「資料」タブの「保存した版」から、直前${n}版まで戻せます`);};
  $('c-prev').onclick=()=>go('preview');
  $('c-word').onclick=()=>exportWord(c);
  v.querySelectorAll('.tabs2 button').forEach(b=>b.onclick=()=>{ST.tab=b.dataset.t;v.querySelectorAll('.tabs2 button').forEach(x=>x.classList.toggle('on',x===b));drawSide();});
  drawPaper();drawSide();
}
/* 紙面をA4の高さで区切り直す。収まらないページは後ろの要素を次のページへ送り、脚注・ページ番号・目次を振り直す */
function paginate(root){
  const cover=root.querySelector('.sheet.cover');if(!cover)return;
  const H=cover.offsetHeight;if(H<900||cover.offsetWidth<780)return;                       /* スマホ幅（流し込み表示）では区切らない */
  const over=sh=>sh.offsetHeight>H+2;
  const headish=el=>!!el&&(/^H[234]$/.test(el.tagName)||/(^|\s)(lb|tt|tcap|hb|kh)(\s|$)/.test(el.className||''));
  const notes={};root.querySelectorAll('.fnotes>div').forEach(d=>{notes[d.dataset.n]=d;});
  const fix=sh=>{const ns=[...sh.querySelectorAll('.sbody sup.fnr')].map(x=>x.textContent);let f=sh.querySelector('.fnotes');
    if(!ns.length){if(f)f.remove();return;}
    if(!f){f=document.createElement('div');f.className='fnotes';sh.insertBefore(f,sh.querySelector('.pno'));}
    ns.forEach(n=>{if(notes[n])f.appendChild(notes[n]);});};
  /* 行の結合がない表は、行の途中で次のページへ分ける（見出し行は繰り返す） */
  const splitRows=(tb,sh,nb)=>{const body=tb.tBodies[0];if(!body||body.rows.length<4||body.querySelector('[rowspan]'))return false;
    const cl=tb.cloneNode(false);if(tb.tHead)cl.appendChild(tb.tHead.cloneNode(true));const cb=document.createElement('tbody');cl.appendChild(cb);nb.prepend(cl);
    while(over(sh)&&body.rows.length)cb.prepend(body.rows[body.rows.length-1]);
    if(!body.rows.length)tb.remove();return true;};
  let sh=cover.nextElementSibling;
  for(let guard=0;sh&&guard<300;guard++,sh=sh.nextElementSibling){
    const body=sh.querySelector('.sbody');
    if(!body||sh.classList.contains('tocp')||!over(sh)||body.children.length<2)continue;
    const nx=sh.cloneNode(false);nx.innerHTML='<div class="sbody"></div>'+(sh.querySelector('.pno')?'<div class="pno"></div>':'');sh.after(nx);const nb=nx.firstChild;
    while(over(sh)&&body.children.length>1){const last=body.lastElementChild;
      if(!(last.tagName==='TABLE'&&splitRows(last,sh,nb)))nb.prepend(last);
      fix(nx);fix(sh);}
    while(body.children.length>1&&headish(body.lastElementChild))nb.prepend(body.lastElementChild);
    fix(nx);fix(sh);
  }
  let n=0;root.querySelectorAll('.sheet>.pno').forEach(e=>{e.textContent=++n;});
  root.querySelectorAll('.toc a').forEach(a=>{const t=root.querySelector('#'+a.dataset.go);const s=t&&t.closest('.sheet');const pn=s&&s.querySelector('.pno');const b=a.querySelector('b');if(b)b.textContent=pn?pn.textContent:'';});
}
/* 紙面の幅が欄に収まらないときは、縮小して全体を見せる */
function fitPaper(){const p=$('paper');if(!p)return;p.style.zoom='';const w=p.parentElement.clientWidth,full=p.offsetWidth;if(window.innerWidth>860&&w<full)p.style.zoom=(w/full).toFixed(3);}
function drawPaper(){
  const c=curCase();const p=$('paper');p.style.zoom='';p.innerHTML=renderReport(c);paginate(p);fitPaper();
  if(!ST.fontOK&&document.fonts&&document.fonts.load){ST.fontOK=true;document.fonts.load('10.5pt "BIZ UDGothic"','地歴調査A1').then(()=>{if(ST.route==='case'&&$('paper')&&!$('paper').contains(document.activeElement))drawPaper();}).catch(()=>{});}
  $('c-toc').innerHTML=`<div class="tl">目次</div>`+tocOf(c).map(t=>`<a href="#${t[0]}" data-go="${t[0]}" class="l${t[2]}">${t[1]}</a>`).join('');
  const gs=gapsOf(c);$('c-gaps').hidden=!gs.length;$('c-gaps').innerHTML=gs.length?`<b>未取得の項目が${gs.length}件あります。</b>${gapCount(gs).map(x=>`<span class="cnt ${x[0]}"><i></i>${GAPC[x[0]]} ${x[1]}件</span>`).join('')}<div>${gs.map(x=>`<a href="#${x.sec}" data-go="${x.sec}" class="${x.cls}">${esc(x.label.replace(/（.*$/,''))}</a>`).join('')}</div><div class="lg"><span class="paid"><i></i></span>青＝有料の資料　<span class="api"><i></i></span>緑＝APIで取得できる　<span class="human"><i></i></span>赤＝人の作業（聴取・踏査・行政への照会・確認）</div>`:'';
  document.querySelectorAll('[data-go]').forEach(a=>a.onclick=e=>{e.preventDefault();const el=document.getElementById(a.dataset.go);if(el)el.scrollIntoView({behavior:'smooth',block:'start'});});
  p.querySelectorAll('[data-path]').forEach(el=>el.addEventListener('blur',()=>{const val=el.innerText.replace(/ /g,' ').trim();if(el.dataset.ph!=null&&(!val||val===el.dataset.ph)){el.textContent=el.dataset.ph;return;}if(el.dataset.ph!=null){delete el.dataset.ph;el.classList.remove('ngp','human','api','paid');const w=el.parentElement;if(w&&w.classList.contains('ngv'))w.className='';}setPath(c,el.dataset.path,val);if(el.dataset.path.indexOf('verdict.')===0)c.verdictEdited=true;c.updated=today();saveCases();drawSide(true);}));
  p.querySelectorAll('.ev').forEach(el=>el.onclick=()=>openPage(c,+el.dataset.p||1,el.dataset.doc));
  p.querySelectorAll('[data-act=photo-read]').forEach(b=>b.onclick=async()=>{
    if(AI.mode==='none'){toast('AIが未接続です。「設定」でAPIキーを登録するか、サーバー経由の接続にすると下読みできます');return;}
    b.disabled=true;const t0=b.textContent;try{await aiReadPhotos(c,s=>{b.textContent=s+'…';});c.updated=today();saveCases();drawPaper();drawSide(true);toast('空中写真の判読案を入れました。内容を確認して、採用するかを決めてください');}
    catch(e){b.disabled=false;b.textContent=t0;toast('下読みに失敗しました：'+e.message);}});
  p.querySelectorAll('[data-act=photo-adopt]').forEach(b=>b.onclick=()=>{const n=adoptPhotoRead(c);finalizeCase(c,true);c.updated=today();saveCases();drawPaper();drawSide(true);toast(`判読案を${n}行、利用履歴表に採用しました。表の文言はその場で直せます`);});
}
function drawSide(keep){
  const c=curCase();const R=reviewItems(c);const open=R.filter(r=>!r.done&&r.sev!=='info');
  $('tb-review').textContent=open.length||'';
  const side=$('side');
  if(ST.tab==='review'){
    side.innerHTML=`<div class="sv-head"><b>${open.length?`人の確認が必要な点：${open.length}件`:'確認が必要な点はありません'}</b><p>読み取りに自信がない箇所、資料どうしの食い違い、未記入の項目だけを出しています。ほかの記載は根拠ページ付きで本文に入っています。</p></div>`+
     R.map(r=>`<div class="rv ${r.sev}${r.done?' done':''}"><div class="rh"><span class="pill ${r.sev==='bad'?'bad':r.sev==='warn'?'warn':'info'}">${r.sev==='bad'?'要修正':r.sev==='warn'?'要確認':'参考'}</span><em>${esc(r.area)}</em>${r.ref&&r.ref.p?`<button type="button" class="pg" data-p="${r.ref.p}" data-doc="${r.ref.doc&&r.ref.doc!=='R'?esc(r.ref.doc):''}">p.${r.ref.p}</button>`:''}</div><p>${esc(r.text)}</p>
       <div class="ra">${r.anchor?`<button type="button" class="lnk" data-a="${r.anchor}">該当箇所へ</button>`:''}<button type="button" class="lnk" data-k="${esc(r.key)}">${r.done?'未確認に戻す':'確認済みにする'}</button></div></div>`).join('');
    side.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{const el=document.getElementById(b.dataset.a);if(el){el.scrollIntoView({behavior:'smooth',block:'start'});el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),1600);}});
    side.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{const k=b.dataset.k;const i=c.reviewed.indexOf(k);if(i>=0)c.reviewed.splice(i,1);else c.reviewed.push(k);saveCases();drawSide();});
    side.querySelectorAll('.pg').forEach(b=>b.onclick=()=>openPage(c,+b.dataset.p,b.dataset.doc));
  }else if(ST.tab==='judge'){
    const rq=c.request;const all=(c.site.parcels||[]).map(p=>p.chiban);const cl=c.classification;const sel=new Set(c.substances);
    side.innerHTML=`<div class="jg"><h3>調査の目的</h3><select id="j-purpose">${PURPOSES.map(p=>`<option value="${p.id}" ${rq.purpose===p.id?'selected':''}>${p.label}</option>`).join('')}</select>
      <label class="ck"><input type="checkbox" id="j-chg" ${rq.formChange?'checked':''}> 土地の形質変更を行う</label><div class="f" ${rq.formChange?'':'hidden'} id="j-chgw"><label for="j-area">形質変更の面積（㎡）</label><input id="j-area" type="number" value="${rq.changeArea||''}"></div></div>
     <div class="jg"><h3>適用条項</h3>${judge(c).map(r=>`<div class="jr j-${r.st[0]}"><span><b>${esc(r.law.replace(/（.*?）/g,'').replace('土壌汚染対策法','法'))} ${esc(r.art)}</b><small>${esc(r.title)}</small></span><span class="pill ${{yes:'bad',maybe:'warn',no:'ok',info:'info',done:'ok',todo:'warn'}[r.st[0]]}">${esc(r.st[1])}</span></div>`).join('')}</div>
     <div class="jg"><h3>懸念となる利用履歴</h3>${c.concerns.length?c.concerns.map((x,i)=>`<div class="cc ${x.resolved?'res':''}"><b>${esc(x.use)}</b><small>${esc(x.period||'')}　${esc(INDBY[x.industry]?INDBY[x.industry].label:'')}<br>根拠：${esc(x.basis||'')}</small>
        ${x.pending?'<small class="pend">確認待ち：規模・設備を確かめて、扱うかどうかを決めてください。</small>':''}<label class="ck"><input type="checkbox" data-ci="${i}" ${x.resolved?'':'checked'}> 汚染のおそれとして扱う</label>${x.resolved?`<input class="rn" data-cn="${i}" placeholder="扱わない理由（所見に入ります）" value="${esc(x.resolveNote||'')}">`:''}</div>`).join(''):'<p class="mute">事業場としての利用履歴は見つかっていません。</p>'}
      <div class="cadd"><select id="j-ind" aria-label="業種">${IND.map(i=>`<option value="${i.id}">${esc(i.label)}</option>`).join('')}</select><input id="j-use" class="rn" placeholder="利用の内容（例：○○鍍金工業所、昭和40年頃）"><button class="btn mini" type="button" id="j-add">懸念を追加</button></div></div>
     <div class="jg"><h3>所見</h3><p class="vd"><span class="lvl ${lvlCls(c.verdict.level)}">${esc(c.verdict.level)}</span> 懸念の扱いを変えると所見・4～6章を組み直します。</p><button class="btn mini" type="button" id="j-redo">所見の文章を判定から書き直す</button></div>
     ${c.verdict.level==='否定できない'?`<div class="jg"><h3>試料採取等対象物質</h3>${[1,2,3].map(k=>`<div class="sk"><small>${KIND[k]}</small>${SUB.filter(s=>s.k===k).map(s=>`<button type="button" class="sb2 ${sel.has(s.id)?'on':''}" data-s="${s.id}">${s.name.replace(/及びその化合物|化合物/,'')}</button>`).join('')}</div>`).join('')}</div>
     <div class="jg"><h3>おそれの区分（筆ごと）</h3>${(all.length?all:['敷地全域']).map(p=>{const cur=cl.high.includes(p)?'high':cl.none.includes(p)?'none':'low';return `<div class="cp"><span>${esc(p)}</span><select data-p="${esc(p)}"><option value="none" ${cur==='none'?'selected':''}>おそれがない</option><option value="low" ${cur==='low'?'selected':''}>おそれが少ない</option><option value="high" ${cur==='high'?'selected':''}>比較的多い</option></select></div>`;}).join('')}</div>`:''}
     <div class="jg"><h3>条例に基づく確認結果</h3>${ordFor(c.site.pref,c.site.city).filter(o=>o.rules&&o.rules.some(r=>r.trigger==='ledger'||r.trigger==='zone')).map(o=>{const rec=c.regs.ord.find(x=>x.name===o.name||o.name.indexOf(x.name)===0);const r=o.rules.find(r=>r.trigger==='ledger'||r.trigger==='zone');return `<div class="cp"><span>${esc(o.name.replace(/（.*?）/g,''))}<small>${esc(r.heading||r.art)}</small></span><select data-o="${esc(o.name)}" data-item="${esc(r.heading||'台帳・区域')}"><option value="">未確認</option><option ${rec&&rec.v==='なし'?'selected':''}>なし</option><option ${rec&&rec.v==='あり'?'selected':''}>あり</option></select></div>`;}).join('')||'<p class="mute">この地域に、台帳・区域の確認を要する条例の登録はありません。</p>'}</div>
     <div class="jg"><h3>地下水の到達距離</h3>${(()=>{const st=gwSetup(c);const tb=gwTable(c);const mx=tb.rows.length?tb.rows.reduce((a,b)=>b.use>a.use?b:a):null;
       return `<p class="vd">環境省の計算ツールと同じ計算で、100年後に地下水汚染が到達し得る距離を付録に出します。</p><div class="gwf"><div><label for="g-soil">帯水層の土質</label><select id="g-soil"><option value="">不明（礫で計算）</option>${GW_SOILS.map(x=>`<option value="${x.id}" ${c.gw&&c.gw.soil===x.id?'selected':''}>${x.name}</option>`).join('')}</select></div><div><label for="g-i">動水勾配（m/m）</label><input id="g-i" inputmode="decimal" placeholder="${st.i&&!st.iManual?'自動：'+gwFrac(st.i):'例：0.005 または 1/200'}" value="${c.gw&&c.gw.i?esc(String(c.gw.iText||c.gw.i)):''}"></div></div>
       <p class="gwr">${st.i?`土質：${esc(st.soil.name)}（${esc(st.soil.ex)}）<br>動水勾配：<b>${gwFrac(st.i)}</b>　${esc(st.iSrc)}${mx?`<br>判断の目安が最も大きい物質：${esc(SUBBY[mx.s.sub].name)} <b>${gwFmt(mx.use)}m</b>`:''}`:'対象地の位置が未設定のため、動水勾配を入れると計算します。'}</p>${st.i?'<button type="button" class="lnk" id="g-go">付録の表を見る</button>':''}`;})()}</div>`;
    const redo=(full,force)=>{
      if(full){const v=verdictOf(c);const changed=!c.verdict||c.verdict.level!==v.level;
        /* 所見の文章：手で直してあれば、判定（低い／否定できない）が変わらない限り残す */
        if(force||changed||!c.verdictEdited){if(c.verdictEdited&&changed&&!force)toast(`判定が「${v.level}」に変わったため、所見の文章を書き直しました。直した文章は入れ直してください`);c.verdict=v;c.verdictEdited=false;}
        if(force||!c.substancesManual){const s=selectSubstances(c);c.substances=s.ids;c.extraSubstances=s.extra;c.substancesManual=false;}
        const cl=c.classification;if(c.verdict.level==='否定できない'&&!(cl.none.length+cl.low.length+cl.high.length)){cl.low=(c.site.parcels||[]).map(p=>p.chiban);if(!cl.low.length)cl.low=['敷地全域'];}}
      c.updated=today();saveCases();const y=window.scrollY;drawPaper();drawSide();window.scrollTo(0,y);
      const lv=c.verdict.level;const h=document.querySelector('.ws-head .lvl');if(h){h.textContent=lv;h.className='lvl '+lvlCls(lv);}};
    $('j-purpose').onchange=e=>{rq.purpose=e.target.value;redo();};$('j-chg').onchange=e=>{rq.formChange=e.target.checked;redo();};if($('j-area'))$('j-area').onchange=e=>{rq.changeArea=+e.target.value||0;redo();};
    side.querySelectorAll('[data-ci]').forEach(b=>b.onchange=()=>{const x=c.concerns[+b.dataset.ci];x.resolved=!b.checked;x.pending=false;redo(true);});
    side.querySelectorAll('[data-cn]').forEach(b=>b.onchange=()=>{const x=c.concerns[+b.dataset.cn];x.resolveNote=b.value;x.pending=false;redo(true);});
    $('j-redo').onclick=()=>{redo(true,true);toast('所見と対象物質を判定から組み直しました');};
    $('j-add').onclick=()=>{const use=$('j-use').value.trim();if(!use){$('j-use').focus();toast('利用の内容を入力してください');return;}
      c.concerns.push({period:'',use,industry:$('j-ind').value,parcels:(c.site.parcels||[]).map(p=>p.chiban),basis:'担当者の判断',manual:true});
      if(c.substancesManual){const i=INDBY[$('j-ind').value];c.substances=SUB.filter(s=>c.substances.includes(s.id)||i.subs.includes(s.id)).map(s=>s.id);}redo(true);};
    side.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{const id=b.dataset.s;const i=c.substances.indexOf(id);if(i>=0)c.substances.splice(i,1);else c.substances.push(id);c.substances=SUB.filter(s=>c.substances.includes(s.id)).map(s=>s.id);c.substancesManual=true;redo();});
    side.querySelectorAll('select[data-p]').forEach(sl=>sl.onchange=()=>{const p=sl.dataset.p;['none','low','high'].forEach(k=>{cl[k]=cl[k].filter(x=>x!==p);});cl[sl.value].push(p);redo();});
    const gwSave=()=>{const raw=$('g-i').value.trim();let v=0;const m=raw.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);if(m)v=+m[1]/+m[2];else if(raw)v=+raw;
      if(raw&&!(v>0&&v<=1)){toast('動水勾配は、0より大きく1以下の数値か、1/200 のような分数で入れてください');return;}
      c.gw={soil:$('g-soil').value,i:v||0,iText:v?raw:''};c.updated=today();saveCases();drawPaper();drawSide(true);};
    $('g-soil').onchange=gwSave;$('g-i').onchange=gwSave;if($('g-go'))$('g-go').onclick=()=>{const el=document.getElementById('sec-gw');if(el)el.scrollIntoView({behavior:'smooth',block:'start'});};
    side.querySelectorAll('select[data-o]').forEach(sl=>sl.onchange=()=>{const n=sl.dataset.o;c.regs.ord=c.regs.ord.filter(x=>!(x.name===n||n.indexOf(x.name)===0));if(sl.value)c.regs.ord.push({name:n.replace(/（.*?）/g,''),item:sl.dataset.item,v:sl.value});redo();});
  }else if(ST.tab==='src'){
    const S=sourcesOf(c);const J=judge(c).filter(r=>r.src==='条例');
    side.innerHTML=`<div class="sv-head"><b>このレポートで使っている出典</b><p>法令・条例は公式サイト（e-Gov法令検索、環境省、自治体の例規集・公式ページ）で確認したものだけを「公式出典で確認」と表示します。</p></div>`+
     S.map(x=>`<div class="so"><span class="n">[${x.n}]</span><div><b>${esc(x.title)}</b><small>${esc(x.kind)}　${esc(x.detail||'')}</small>${x.url?`<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.url.replace(/^https?:\/\//,'').slice(0,60))}</a>`:''}<span class="pill ${x.verified?'ok':x.own?'gray':'warn'}">${x.verified?(x.url?'公式出典で確認':'照会記録'):x.own?'社内の既往報告書':'出典未確認'}</span></div></div>`).join('')+
     (J.length?`<div class="sv-head"><b>条例の該当条文</b></div>`+J.map(r=>`<div class="so"><span class="n">条</span><div><b>${esc(r.law.replace(/（.*?）/g,''))} ${esc(r.art)}</b><small>${esc(r.title)}</small>${r.cite.quote?`<q>${esc(r.cite.quote)}</q>`:''}${r.cite.url?`<a href="${esc(r.cite.url)}" target="_blank" rel="noopener">${esc(r.cite.url.replace(/^https?:\/\//,'').slice(0,60))}</a>`:''}<span class="pill ${r.cite.verified?'ok':'warn'}">${r.cite.verified?'公式出典で確認':'出典未確認'}</span></div></div>`).join(''):'');
  }else{
    side.innerHTML=`<div class="sv-head"><b>資料</b><p>${c.source?`原本：${esc(c.source.file)}${c.source.pages?'（'+c.source.pages+'頁）':''}`:'共有された資料の一覧です。'}　本文の「p.」を押すと、該当ページを開きます。</p></div>`+
     (c.docs||[]).map(d=>`<div class="dc"><span class="fk">${esc(d.cls==='本文'?'本文':d.cls.replace('資料','')+d.id.replace('P','').replace('K',''))}</span><span><b>${esc(d.kind)}</b><small>${esc(d.name||'')}${d.pages?'　p.'+esc(d.pages):''}</small></span></div>`).join('')+
     `<label class="drop sm" id="d-drop">${c.source&&!ST.pdf[c.id]?'<b>原本PDFを入れる</b>と、根拠ページをその場で表示できます':'<b>資料を追加</b>（PDF・画像）'}<input type="file" id="d-file" accept="application/pdf,image/*" multiple></label><div class="note" id="d-msg">${ST.pdf[c.id]?'原本PDFを読み込み済み':''}</div>
     <button class="btn mini" type="button" id="d-json">この案件をファイルに保存</button> <button class="btn mini" type="button" id="d-del">この案件を削除</button>`;
    const add=async fl=>{const fs=[...fl];if(c.source&&!ST.pdf[c.id]&&fs[0]&&/pdf$/i.test(fs[0].name)){ST.pdf[c.id]=fs.shift();ST.pdfDoc=null;$('d-msg').textContent='原本PDFを読み込みました。本文の「p.」を押すとページを表示します';toast('原本PDFを読み込みました');if(!fs.length)return;}
      if(AI.mode==='none'){fs.forEach(f=>{const k=kindByName(f.name);const id='X'+(c.docs.length+1);c.docs.push({id,kind:k[0],name:f.name,cls:k[1],pages:''});ST.pdf[c.id+':'+id]=f;});saveCases();drawSide();toast('資料を添付として登録しました（AI読み取りは未接続）');return;}
      for(const f of fs){$('d-msg').textContent=`読み取り中：${f.name}`;try{const id='X'+(c.docs.length+1);const part=await aiExtractFile(f);c.docs.push({id,kind:(part.kind||kindByName(f.name)[0]).replace(/（.*$/,''),name:f.name,cls:kindByName(f.name)[1],pages:''});ST.pdf[c.id+':'+id]=f;mergePart(c,part,id);}catch(e){toast(`${f.name} を読み取れませんでした：${e.message}`);}}
      finalizeCase(c,true);c.updated=today();saveCases();drawPaper();drawSide();toast('資料を読み取り、レポートに追記しました。懸念の扱い・所見・物質・区分はそのままです');};
    const dz=$('d-drop');dz.addEventListener('dragover',e=>{e.preventDefault();dz.classList.add('over');});dz.addEventListener('dragleave',()=>dz.classList.remove('over'));dz.addEventListener('drop',e=>{e.preventDefault();dz.classList.remove('over');add(e.dataTransfer.files);});
    $('d-file').onchange=e=>add(e.target.files);
    $('d-json').onclick=()=>download(`chireki-${c.title}.json`,JSON.stringify(c,null,1),'application/json');
    const vs=store.get('ver.'+c.id)||[];const vb=document.createElement('div');vb.className='jg';vb.innerHTML=`<h3>保存した版</h3>${vs.length?vs.map((x,i)=>`<div class="ver"><span>${esc(fmtAt(x.at))}　所見：${esc((x.data.verdict||{}).level||'—')}</span><button type="button" class="btn mini" data-ver="${i}">この版に戻す</button></div>`).join(''):'<p class="mute">まだありません。右上の「保存」を押すと、その時点の内容を版として残します（直前5版まで）。</p>'}`;side.appendChild(vb);
    vb.querySelectorAll('[data-ver]').forEach(b=>b.onclick=()=>{const x=vs[+b.dataset.ver];if(!x)return;const i=ST.cases.findIndex(k=>k.id===c.id);ST.cases[i]=normalize(clone(x.data));saveCases();drawPaper();drawSide();toast(`${fmtAt(x.at)} の版に戻しました`);});
    $('d-del').onclick=()=>{const b=$('d-del');if(b.dataset.arm){ST.cases=ST.cases.filter(x=>x.id!==c.id);saveCases();go('cases');toast('案件を削除しました');}else{b.dataset.arm='1';b.textContent='もう一度押すと削除します';b.classList.add('danger');}};
  }
}
/* 出力の種類に合わせて紙面の写しを整える。提出用は、色つきの枠・下書きの札・仮の文言・付録を外す */
function forOutput(el){const sub=ST.outMode==='submit';el.classList.toggle('submit',sub);if(!sub)return;
  el.querySelectorAll('.miss,.draft,.ngp,.sheet.app,.scr').forEach(e=>e.remove());
  el.querySelectorAll('.toc a').forEach(a=>{if(/^sec-(app|src)/.test(a.dataset.go||''))a.remove();});
  el.querySelectorAll('.ngv').forEach(e=>{if(e.querySelector('[data-ph]'))e.remove();});}
/* ── 保存：いまの内容を版として残す（直前5版まで）。編集のたびの自動保存とは別 ── */
const fmtAt=iso=>{const d=new Date(iso);const p=n=>String(n).padStart(2,'0');return `${d.getMonth()+1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;};
function saveVersion(c){
  saveCases();const k=EDITION.store+'ver.'+c.id;const vs=store.get('ver.'+c.id)||[];vs.unshift({at:new Date().toISOString(),data:clone(c)});while(vs.length>5)vs.pop();
  for(;;){try{localStorage.setItem(k,JSON.stringify(vs));break;}catch(e){if(vs.length<=1)break;vs.pop();}}   /* 容量が足りなければ古い版から落とす */
  return vs.length;
}
/* ── 印刷：紙面の写しを印刷領域に置き、図の読み込みを待ってから印刷ダイアログを開く（PDFに保存を選べる） ── */
function printPaper(btn){
  const a=$('printarea');a.innerHTML=$('paper').innerHTML;forOutput(a);a.querySelectorAll('[contenteditable]').forEach(e=>e.removeAttribute('contenteditable'));
  const imgs=[...a.querySelectorAll('img')].filter(i=>!i.complete);
  if(!imgs.length){window.print();return;}
  const t0=btn.textContent;btn.disabled=true;btn.textContent='図を読み込み中…';
  Promise.race([Promise.all(imgs.map(i=>new Promise(r=>{i.addEventListener('load',r);i.addEventListener('error',r);}))),new Promise(r=>setTimeout(r,6000))]).then(()=>{btn.disabled=false;btn.textContent=t0;window.print();});
}
/* ── 共有リンク：案件の内容を圧縮してURLの「#」以降に入れる。サーバーには送らないので、リンクを知っている人だけが開ける ── */
async function packCase(c){
  const d=clone(c);if(d.photoRead)delete d.photoRead.usage;
  let u=new TextEncoder().encode(JSON.stringify({v:1,c:d})),z='0';
  if(typeof CompressionStream!=='undefined'){u=new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());z='1';}
  let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));
  return z+btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
async function unpackCase(h){
  const b=atob(h.slice(1).replace(/-/g,'+').replace(/_/g,'/'));let u=Uint8Array.from(b,ch=>ch.charCodeAt(0));
  if(h[0]==='1')u=new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const j=JSON.parse(new TextDecoder().decode(u));if(!j||!j.c||!j.c.site)throw new Error('bad link');return normalize(j.c);
}
/* ── プレビュー：紙面だけを閲覧用に表示する。共有リンクから開いたときは、ログインなしで見られる ── */
function viewPreview(v){
  const shared=!!ST.shared;const c=ST.shared||curCase();if(!c){go('cases');return;}
  if(!c.verdict)c.verdict=verdictOf(c);
  v.innerHTML=`<div class="ws-head pvh"><div class="wh-in">${shared?'<span class="tag">共有されたプレビュー（閲覧のみ）</span>':'<button class="btn mini" id="p-back" type="button">編集に戻る</button>'}<div class="wt"><h1>${esc(c.title)}</h1><span class="lvl ${lvlCls(c.verdict.level)}">${esc(c.verdict.level)}</span></div>
    <div class="wa"><div class="seg" id="p-mode" role="group" aria-label="出力の種類"><button type="button" data-m="check">確認用</button><button type="button" data-m="submit">提出用</button></div>${shared?'':'<button class="btn" id="p-share" type="button">共有リンクをコピー</button>'}<button class="btn pri" id="p-pdf" type="button">PDFとして印刷</button></div></div></div>
   <div class="pvw"><div class="urlbox" id="p-urlbox" hidden></div><article class="paper" id="paper"></article></div>`;
  const draw=()=>{const p=$('paper');p.style.zoom='';p.innerHTML=renderReport(c);paginate(p);forOutput(p);
    p.querySelectorAll('[contenteditable]').forEach(e=>e.removeAttribute('contenteditable'));p.querySelectorAll('.scr').forEach(e=>e.remove());
    p.querySelectorAll('.toc a').forEach(a=>a.onclick=e=>{e.preventDefault();const el=document.getElementById(a.dataset.go);if(el)el.scrollIntoView({behavior:'smooth',block:'start'});});
    fitPaper();$('p-mode').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.m===(ST.outMode||'check')));};
  $('p-mode').querySelectorAll('button').forEach(b=>b.onclick=()=>{ST.outMode=b.dataset.m;draw();});
  if($('p-back'))$('p-back').onclick=()=>go('case');
  $('p-pdf').onclick=()=>printPaper($('p-pdf'));
  if($('p-share'))$('p-share').onclick=async()=>{
    const url=location.href.split('#')[0]+'#p='+await packCase(c);const kb=Math.round(url.length/1024);
    const local=location.protocol==='file:';const box=$('p-urlbox');
    box.hidden=false;box.innerHTML=`<b>共有リンク（約${kb}KB）</b>　開いた人は、ログインのあとにこのプレビューを見て印刷できます。内容はリンクの中に入っており、サーバーには保存されません。${local?'<br><b>いまはこの端末のファイルとして開いているため、このリンクは他の人の端末では開けません。</b>Webに置いた版で作ると共有できます。':''}<textarea readonly id="p-url"></textarea>`;
    $('p-url').value=url;$('p-url').focus();$('p-url').select();
    try{await navigator.clipboard.writeText(url);toast('共有リンクをコピーしました');}catch(e){toast('リンクを表示しました。選択してコピーしてください');}};
  draw();
  if(!ST.fontOK&&document.fonts&&document.fonts.load){ST.fontOK=true;document.fonts.load('10.5pt "BIZ UDGothic"','地歴調査A1').then(()=>{if(ST.route==='preview')draw();}).catch(()=>{});}
}
function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);}
function exportWord(c){
  const body=$('paper').cloneNode(true);forOutput(body);body.querySelectorAll('[contenteditable]').forEach(e=>e.removeAttribute('contenteditable'));body.querySelectorAll('.evs,.ev,.unv,.tfig,.phg,.todo,.scr,.pno,.toc i,.toc b').forEach(e=>e.remove());
  const css='body{font-family:"ＭＳ ゴシック","MS Gothic","BIZ UDGothic",sans-serif;font-size:10.5pt;line-height:1.7}h2{font-size:11.5pt;font-weight:normal;margin:20pt 0 0}h3,h4{font-size:10.5pt;font-weight:normal;margin:16pt 0 0 7pt}p{margin:0}.in1{margin-left:10pt}.in2,.in3,.law{margin-left:33pt}.hang{margin-left:44pt;text-indent:-10pt}.ti{text-indent:10pt}.sp{margin-top:9pt}table{border-collapse:collapse;width:100%;margin:6pt 0 9pt}th,td{border:1px solid #000;padding:2pt 5pt;font-size:8pt;vertical-align:middle;font-weight:normal}th{background:#d9d9d9;text-align:center}td.c,td.v{text-align:center}.yn td{border:0;border-top:1px solid #000}.std td,.std th{font-size:7.5pt}.sheet{page-break-after:always}.cover{text-align:center;font-size:16pt}.ct{margin-top:90pt}.ct2{margin-top:180pt}.cd{margin-top:120pt}.co{margin-top:120pt}.tc,.fc,.tcap,.atth{text-align:center}.toc a{display:block;color:#000;text-decoration:none}.toc a.l1,.toc a.l2{margin-left:11pt;font-size:9.5pt}.shoken{border:1.5pt solid #000}.sh{background:#bfbfbf;text-align:center;font-weight:bold}.shh{text-align:center;font-weight:bold;padding:6pt}.sht{padding:6pt;font-size:9.5pt}.fnotes{font-size:8pt;border-top:1px solid #000;margin-top:12pt;padding-top:3pt}.fnotes sup{font-size:6pt}sup.fnr{font-size:6.5pt}.figbox{border:1px solid #000;padding:60pt 10pt;text-align:center;font-size:8.5pt;color:#777}.srcs,.sm{font-size:8pt}.miss{border:1.5pt solid #d0021b;color:#a30015;padding:6pt;font-size:8.5pt;margin:8pt 0}.miss b{background:#d0021b;color:#fff}.miss.paid{border-color:#1857b6;color:#123f85}.miss.paid b{background:#1857b6}.miss.api{border-color:#0a7d3b;color:#075c2b}.miss.api b{background:#0a7d3b}.ngv,.ngp{color:#d0021b}.paid{color:#1857b6}.api{color:#0a7d3b}.na{color:#666}svg{display:none}';
  download(`${c.title}_地歴調査報告書.doc`,`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>${css}</style></head><body>${body.innerHTML}</body></html>`,'application/msword');
  toast('Word形式で保存しました（体裁はWordで調整できます）');
}
/* 根拠ページの表示（pdf.js） */
async function openPage(c,p,doc){
  const d=doc?(c.docs||[]).find(x=>x.id===doc):null;const key=d?c.id+':'+doc:c.id;const f=ST.pdf[key];
  const name=d?(d.name||d.kind):(c.source?c.source.file:'資料');
  if(!f){toast(`${name} の p.${p}。「資料」タブでこのPDFを入れると、ここでページを表示します`);return;}
  if(f.demo){toast(`${name} の p.${p}。デモ用の資料のため、原本のページ表示はありません`);return;}
  if(!/pdf$/i.test(f.name)){toast(`${name} は画像のため、ページ表示の対象外です`);return;}
  if(typeof pdfjsLib==='undefined'){toast('PDF表示の部品を読み込めませんでした（ネットワーク）');return;}
  try{pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    if(!ST.pdfDoc||ST.pdfFor!==key){ST.pdfDoc=await pdfjsLib.getDocument({data:await f.arrayBuffer()}).promise;ST.pdfFor=key;}
    const show=async n=>{n=Math.max(1,Math.min(ST.pdfDoc.numPages,n));ST.pdfPage=n;const page=await ST.pdfDoc.getPage(n);const cv=$('pv-canvas');const w=Math.min(820,window.innerWidth-48);const v0=page.getViewport({scale:1});const vp=page.getViewport({scale:w/v0.width*2});cv.width=vp.width;cv.height=vp.height;cv.style.width=w+'px';await page.render({canvasContext:cv.getContext('2d'),viewport:vp}).promise;$('pv-n').textContent=`${name}　p.${n} / ${ST.pdfDoc.numPages}`;};
    $('pv').hidden=false;$('pv-prev').onclick=()=>show(ST.pdfPage-1);$('pv-next').onclick=()=>show(ST.pdfPage+1);$('pv-close').onclick=()=>{$('pv').hidden=true;};await show(p);
  }catch(e){toast('PDFを開けません：'+e.message);}
}

/* ── 法令・条例 ── */
function viewLaws(v){
  const prefs=[...new Set(ORD.map(o=>o.pref))];const nRule=ORD.reduce((a,o)=>a+(o.rules||[]).length,0),nOk=ORD.reduce((a,o)=>a+(o.rules||[]).filter(r=>r.verified&&r.url).length,0);
  const trig={area:'面積要件',facility:'施設の廃止等',ledger:'台帳',zone:'区域',other:'その他'};
  v.innerHTML=`<div class="wrap"><div class="pagehead"><div><h1>法令・条例</h1><p>レポートが参照する法令と、地域ごとの条例の登録内容です。公式サイトで条文を確認できたものだけを「公式出典で確認」と表示し、確認できていない条項は判定に使っても本文にその旨を明記します。</p></div>
    <div class="lawsum"><span><b>${ORD.length}</b>自治体</span><span><b>${nOk}</b> / ${nRule} 条項を公式出典で確認</span><span>確認日 <b>${esc(LAWS.checkedOn||'—')}</b></span></div></div>
   <div class="sec"><h2>国の法令・通知</h2><div class="tblwrap"><table class="gt"><thead><tr><th>名称</th><th>番号</th><th>最終改正</th><th>出典</th><th>状態</th></tr></thead><tbody>${LAWS.items.map(l=>`<tr><td class="wrapc"><b>${esc(l.name)}</b>${l.note?`<details><summary>補足</summary><small>${esc(l.note)}</small></details>`:''}</td><td>${esc(l.number)}</td><td class="wrapc">${esc(l.lastAmendedFull||l.lastAmended||'—')}</td><td>${l.url?`<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(new URL(l.url).hostname)}</a>`:'—'}</td><td>${l.verified?'<span class="pill ok">公式出典で確認</span>':'<span class="pill warn">出典未確認</span>'}</td></tr>`).join('')}</tbody></table></div>
    ${(LAWS.articles||[]).length?`<h3>調査の契機となる条文</h3><div class="arts">${LAWS.articles.map(a=>`<div class="art"><b>${esc(a.law||'土壌汚染対策法')} ${esc(a.art)}</b><p>${esc(a.summary||'')}</p>${a.quote?`<q>${esc(a.quote)}</q>`:''}${a.url?`<a href="${esc(a.url)}" target="_blank" rel="noopener">条文を開く</a>`:''}</div>`).join('')}</div>`:''}
    ${(LAWS.notes||[]).length?`<div class="note">${LAWS.notes.map(esc).join('<br>')}</div>`:''}</div>
   <div class="sec"><div class="sec-h"><h2>地域の条例</h2><select id="lw-pref" aria-label="都道府県で絞り込み"><option value="">すべての都道府県</option>${prefs.map(p=>`<option>${esc(p)}</option>`).join('')}</select></div><div id="lw-list"></div></div></div>`;
  const draw=()=>{const p=$('lw-pref').value;$('lw-list').innerHTML=ORD.filter(o=>!p||o.pref===p).map(o=>`<div class="ordc"><div class="oh"><span class="oj">${esc(o.pref)}${o.city?' '+esc(o.city):''}</span><b>${esc(o.name)}</b>${o.rules&&o.rules.length?(ordVerified(o)?'<span class="pill ok">公式出典で確認</span>':'<span class="pill warn">出典未確認</span>'):'<span class="pill gray">独自の調査義務の規定なし</span>'}</div>
     <div class="om">${o.instrument&&o.instrument!=='条例'?'<b>'+esc(o.instrument)+'</b>　':''}${o.number?esc(o.number):''}${o.lastAmended?'　最終改正：'+esc(o.lastAmended):''}${o.desk?'　窓口：'+esc(o.desk):''}</div>
     ${o.rules&&o.rules.length?`<div class="tblwrap"><table class="gt"><thead><tr><th>条</th><th>契機</th><th>内容・義務</th><th>条文（原文）</th><th>出典</th></tr></thead><tbody>${o.rules.map(r=>`<tr><td class="nw"><b>${esc(r.art)}</b></td><td class="nw">${trig[r.trigger]||'—'}${r.threshold?`<br><small>${Number(r.threshold).toLocaleString()}㎡${r.thresholdBasis?'（'+esc(r.thresholdBasis)+'）':''}</small>`:''}</td><td class="wrapc">${esc(r.heading||'')}${r.summary?`<small>${esc(r.summary)}</small>`:''}${r.duty?`<small>義務：${esc(r.duty)}</small>`:''}</td><td class="wrapc q">${r.quote?esc(r.quote):'—'}</td><td>${r.url?`<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc((()=>{try{return new URL(r.url).hostname;}catch(e){return '出典';}})())}</a>`:'—'}<br>${r.verified&&r.url?'<span class="pill ok">確認</span>':'<span class="pill warn">未確認</span>'}</td></tr>`).join('')}</tbody></table></div>`:''}
     ${(o.notes||[]).length?`<div class="om">${o.notes.map(n=>esc(n.text)).join('／')}</div>`:''}${(o.extraSubstances||[]).length?`<div class="om">法の26物質に加える物質：${o.extraSubstances.map(esc).join('、')}</div>`:''}${o.appliesNote?`<div class="om">${esc(o.appliesNote)}</div>`:''}
     ${(o.pages||[]).length?`<div class="opg">${o.pages.map(pg=>`<a href="${esc(pg.url)}" target="_blank" rel="noopener">${esc(pg.title||pg.what||'公式ページ')}</a>`).join('')}</div>`:''}</div>`).join('')||'<div class="empty">登録がありません。</div>';};
  $('lw-pref').onchange=draw;draw();
}

/* ── 設定 ── */
function viewSettings(v){
  const o=store.get('org')||DEFAULT_ORG;
  v.innerHTML=`<div class="wrap narrow"><div class="pagehead"><div><h1>設定</h1><p>新しく作る報告書に入る調査機関の情報と、資料の読み取りの接続を設定します。</p></div></div>
   <div class="sec"><h2>調査機関</h2><div class="grid2"><div class="f"><label for="s-name">名称</label><input id="s-name" value="${esc(o.name)}"></div><div class="f"><label for="s-no">指定調査機関指定番号</label><input id="s-no" value="${esc(o.no)}"></div><div class="f"><label for="s-addr">所在地</label><input id="s-addr" value="${esc(o.addr)}"></div><div class="f"><label for="s-tel">電話番号</label><input id="s-tel" value="${esc(o.tel)}"></div></div>
    <div class="f"><label for="s-logo">ロゴ（表紙の社名の左に入ります。PNG・JPEG・SVG、300KBまで）</label><input id="s-logo" type="file" accept="image/png,image/jpeg,image/svg+xml"><div class="logov" id="s-logov"></div></div><button class="btn pri" id="s-save" type="button">保存する</button></div>
   <div class="sec"><h2>資料の読み取り（AI）</h2><p class="st" id="s-ai"></p>
    <div class="grid2"><div class="f"><label for="s-key">Claude APIキー（試用向け。この端末のブラウザにだけ保存します）</label><input id="s-key" type="password" autocomplete="off" placeholder="sk-ant-…" value="${esc(store.get('apiKey')||'')}"></div><div class="f"><label for="s-model">モデル</label><select id="s-model"><option>claude-opus-5-5</option><option>claude-sonnet-5-5</option></select></div></div>
    <button class="btn" id="s-keysave" type="button">接続を保存する</button><p class="note">本番運用では、APIキーをサーバー側（同梱の netlify/functions/claude.mjs）に置く構成にします。その場合この欄は不要で、利用者の操作は増えません。</p></div>
   <div class="sec"><h2>データ</h2><p class="note" style="margin-top:0">案件はこの端末のブラウザに保存しています。</p><button class="btn" id="s-reset" type="button">サンプル案件を初期状態に戻す</button> <button class="btn" id="s-out" type="button">ログアウト</button></div></div>`;
  const st=()=>{$('s-ai').innerHTML=AI.mode==='proxy'?'<span class="pill ok">接続済み</span> サーバー経由（APIキーはサーバー側）':AI.mode==='key'?'<span class="pill ok">接続済み</span> 登録済みAPIキーで読み取ります':'<span class="pill warn">未接続</span> 資料の読み取りは行わず、章立て・法令判定・サンプルの表示のみ動きます。';};st();
  $('s-model').value=store.get('model')||'claude-opus-5-5';
  let logo=o.logo||'';const lg=()=>{$('s-logov').innerHTML=logo?`<img src="${logo}" alt="ロゴ"><button class="btn mini" type="button" id="s-logox">ロゴを外す</button>`:'<span class="mute">未登録（表紙は社名だけになります）</span>';if($('s-logox'))$('s-logox').onclick=()=>{logo='';lg();};};lg();
  $('s-logo').onchange=e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(f.size>300*1024){toast('ロゴの画像は300KB以下にしてください');return;}const fr=new FileReader();fr.onload=()=>{logo=String(fr.result);lg();};fr.readAsDataURL(f);};
  $('s-save').onclick=()=>{store.set('org',{name:$('s-name').value,no:$('s-no').value,addr:$('s-addr').value,tel:$('s-tel').value,logo});toast('調査機関の情報を保存しました。これから作る報告書に入ります');};
  $('s-keysave').onclick=async()=>{const k=$('s-key').value.trim();if(k)store.set('apiKey',k);else store.del('apiKey');store.set('model',$('s-model').value);await aiDetect();st();toast(AI.mode==='none'?'接続を解除しました':'接続を保存しました');};
  $('s-reset').onclick=()=>{const mine=ST.cases.filter(c=>!c.sample);ST.cases=freshSamples().map(normalize).concat(mine);saveCases();toast('サンプル案件を初期状態に戻しました');};
  $('s-out').onclick=logout;
}

/* ── 起動 ── */
document.querySelectorAll('#top .nav button').forEach(b=>b.onclick=()=>go(b.dataset.r));
function logout(){ST.user=null;ST.shared=null;ST.files=[];ST.draft=null;go('login');}
$('logo').onclick=()=>go('cases');
$('logout').onclick=logout;
$('demo-stop').onclick=()=>{if(DEMO.on)DEMO.abort=true;else demoEnd();};
store.del('user');
render();
if(location.hash.indexOf('#p=')===0)unpackCase(location.hash.slice(3)).then(c=>{ST.shared=c;if(ST.user)loadCases();ST.route=ST.user?'preview':'login';render();}).catch(()=>toast('共有リンクを開けませんでした（リンクが途中で切れている可能性があります）'));
if(/^https?:$/.test(location.protocol)&&!ZONES.rows.length)fetch('registry/zones.json').then(r=>r.ok?r.json():null).then(j=>{if(j&&j.rows)ZONES=j;}).catch(()=>{});
if(location.hash==='#demo')setTimeout(runDemo,500);
if(location.hash==='#demo2')setTimeout(()=>runDemo('nofile'),500);
window.addEventListener('resize',fitPaper);
