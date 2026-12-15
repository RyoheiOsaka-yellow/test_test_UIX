// 自動説明（v1・v2・v3）: 画面を自動で動かしながら、ひととおりの流れを説明する。v3 は「今回の修正」の 2 つのコースだけ。
// 場面ごとに、カーソルが押す場所へ動く → 実際にその機能が開く → 説明の札に文が出る → 時間が来たら次へ。
// 途中で止める・戻す・速さを変える・読み上げる、ができる。始める前のモデルと案件は覚えておき、終わると元に戻す（その間は保存しない）。
import { h, modal, toast, fmt } from './common.js';
import { LocalStore, DEMO_USERS } from '../core/store.js';
import { instanceCost, estimateModel } from '../bim/cost.js';
import { jointPrepData, jointPrepSummary, setJointOpsBulk, clearJointOps } from './jointPrep.js';

const CSS = `
.at-panel{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:420;width:min(760px,calc(100vw - 24px));background:#14181f;color:#f4f1ea;border-radius:14px;box-shadow:0 10px 34px rgba(0,0,0,.38);padding:12px 14px 10px;font-size:14px;line-height:1.65}
.at-panel.top{bottom:auto;top:14px}
.at-head{display:flex;gap:10px;align-items:center;margin-bottom:4px}.at-chip{font-size:11px;letter-spacing:.08em;background:#a8521f;color:#fff;border-radius:999px;padding:2px 9px;white-space:nowrap}
.at-pos{font-size:12px;color:#b9c0c9;white-space:nowrap}.at-title{font-weight:700;font-size:15.5px;flex:1;min-width:0}
.at-text{margin:2px 0 8px;min-height:3.2em;font-size:14.5px}
.at-bar{height:4px;border-radius:2px;background:rgba(255,255,255,.16);overflow:hidden;margin-bottom:8px}.at-bar i{display:block;height:100%;width:0;background:#ffcf8a}
.at-ctl{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.at-ctl .sp{flex:1}
.at-ctl button,.at-ctl select{font:inherit;font-size:13px;min-height:34px;padding:4px 11px;border-radius:8px;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.07);color:#fff;cursor:pointer}
.at-ctl button:hover{background:rgba(255,255,255,.18)}.at-ctl button.on{background:#ffcf8a;color:#14181f;border-color:#ffcf8a}.at-ctl button.at-main{background:#c8642a;border-color:#c8642a;min-width:104px}
.at-ctl select option{color:#14181f}
.at-ring{position:fixed;z-index:410;pointer-events:none;border:3px solid #ff8a3d;border-radius:10px;box-shadow:0 0 0 4px rgba(255,138,61,.28);transition:left .25s ease,top .25s ease,width .25s ease,height .25s ease,opacity .2s;opacity:0}
.at-ring.on{opacity:1;animation:at-pulse 1.3s ease-in-out infinite}.at-ring.dim{box-shadow:0 0 0 4px rgba(255,138,61,.28),0 0 0 9999px rgba(10,12,16,.34)}
@keyframes at-pulse{0%,100%{border-color:#ff8a3d}50%{border-color:#ffd08f}}
.at-cursor{position:fixed;z-index:430;pointer-events:none;width:26px;height:26px;left:50%;top:50%;transition:left .7s cubic-bezier(.3,.7,.2,1),top .7s cubic-bezier(.3,.7,.2,1),opacity .2s;opacity:0;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}
.at-cursor.on{opacity:1}.at-cursor.click::after{content:'';position:absolute;left:-13px;top:-13px;width:30px;height:30px;border-radius:50%;border:3px solid #ff8a3d;animation:at-rip .5s ease-out}
@keyframes at-rip{from{transform:scale(.3);opacity:1}to{transform:scale(1.8);opacity:0}}
.at-start label{display:flex;gap:8px;align-items:flex-start;padding:8px 10px;border:1px solid var(--line,#ddd);border-radius:10px;margin:6px 0;cursor:pointer}
.at-start label b{display:block}.at-start label span{font-size:12.5px;color:var(--muted,#666)}
.at-start .row{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-top:10px;font-size:13px}.at-start .row select{font:inherit;padding:4px 6px}
@media (prefers-reduced-motion:reduce){.at-cursor{transition:opacity .2s}.at-ring.on{animation:none}}
`;
let cssDone = false; const css = () => { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); };

const SPEEDS = [['slow', 'ゆっくり', 1.5], ['normal', 'ふつう', 1], ['fast', 'はやい', 0.6]];
const COURSES = [
  ['all', 'ひととおり', 'サンプル → 3D → 寸法 → 強度計算 → 計算書と比べる → 集計表 → 見積 → 書き出し → 図面の読み込み'],
  ['pump', 'ポンプユニット架台と強度計算', 'サンプルの場所、3D、寸法の変更、強度計算、手計算の計算書との突き合わせ'],
  ['est', '集計表・見積・書き出し', '重さの集計、自社・外注の 2 つの単価、書き出せる形式、図面の読み込み'],
  ['pumpfix', '今回の修正（ポンプユニット架台）', 'つなぎ目（溶接する所）の食い込みを直す、原価と見積、強度計算、単品図、定尺の拾い、部材一覧表、加工指示、耐震クラス'],
  ['fix', '今回の修正（全体レビュー）', '見積と同じ原価、めっきの最低料金、役割ごとの金額、消す前の確認、キーボード、読み込み、言葉と見た目'],
];
// v3 は「今回の修正」の 2 つだけ（ポンプユニット架台の修正と、v3 の画面で見える修正）
const COURSES_V3 = [COURSES.find(c => c[0] === 'pumpfix'), ['fix', '今回の修正（全体レビュー）', '札の金額、見積のシート、利益のつまみ、役割ごとの見え方、役割ごとの入口']];
const versionOf = app => app.v3 ? 'v3' : app.shell ? 'v2' : 'v1'; const coursesFor = v => v === 'v3' ? COURSES_V3 : COURSES;
const q = s => document.querySelector(s); const visible = e => !!e && e.getClientRects().length > 0;
const clone = o => { try { return structuredClone(o); } catch { return JSON.parse(JSON.stringify(o)); } };
// 説明の間だけ使う、仮の保存先。中身は本物の写しで、書き込みはメモリの中だけ。終わると捨てる（見積を作って見せても、本物には残らない）
function sandboxStore(real) { const noSave = () => true; /* 「保存できた」と返す（案件の保存は、失敗を返すと元へ戻す作りのため） */
  if (real instanceof LocalStore) { const sb = Object.create(real); sb.d = clone(real.d); sb.save = noSave; return sb; }
  const sb = Object.create(LocalStore.prototype); const ses = real.session?.() || null; sb.mode = 'local'; sb.d = { projects: {}, estimates: {}, users: ses?.user ? [ses.user, ...DEMO_USERS.filter(u => u.email !== ses.user.email)] : DEMO_USERS, session: ses, rates: null, branches: null }; sb.save = noSave; return sb; }

// 場面の一覧。v は 'v1'（リボンの画面）か 'v2'（5 段の画面）
export function tourScenes(v) {
  if (v === 'v3') return [...pumpFixScenes(v), ...fixScenesV3()];
  const v2 = v === 'v2';
  return [
    { id: 'intro', ch: ['pump', 'est'], t: 'はじめに', dur: 9000, text: 'ANGLEX は、配管の支持金具を 3D で組み立て、重さ・見積・強度・加工の指示までを 1 つのデータから作ります。これから画面を自動で動かしながら説明します。止める・戻すは、この札のボタンでできます。' },
    { id: 'sample', ch: ['pump'], t: 'サンプルの場所', dur: 11000,
      text: v2 ? 'ポンプユニット架台のサンプルは、1 つ目の画面「CAD取込」にあります。「冷却水ポンプユニット架台」を押すと、架台 1 台が 3D に置かれます。' : 'ポンプユニット架台のサンプルは、上の帯の「読込」にあります。「ポンプユニット」を押すと、架台 1 台が 3D に置かれます。',
      run: async c => { c.emptyIfPump(); await c.point('#btnDemoPump'); await c.wait(500); c.loadPump(); await c.wait(300); c.spot(null); } },
    { id: 'look', ch: ['pump'], t: '3D で見る', dur: 11000, text: 'これがポンプユニット架台です。柱・桁・小梁・アンカー板まで、製作図と同じ部材でできています。左ドラッグで回す、ホイールで寄る、部材をクリックで選ぶ、ができます。',
      run: async c => { c.ensurePump(); c.to3d(); c.app.viewer.fit(); await c.wait(500); c.spot('#viewport', { dim: false }); c.rotate(true); }, leave: c => c.rotate(false) },
    { id: 'props', ch: ['pump'], t: '寸法を変える', dur: 12000, pre: `部材を選ぶと、寸法や鋼材が${v2 ? '下' : '右'}の欄に出ます。これから、上段の高さを 1,500 から 1,800 mm に変えます。`, text: c => `部材を選ぶと、寸法や鋼材が${v2 ? '下' : '右'}の欄に出ます。いま、上段の高さを 1,500 から 1,800 mm に変えました。3D・重さ・見積が、同じデータからすぐに変わります（この場面が終わると 1,500 に戻します）。`,
      run: async c => { c.ensurePump(); c.to3d(); const inst = c.pump(); c.app.select(inst.id); await c.wait(600); const H = '.pp-row[data-key="H1"]'; c.spot(v2 ? '#cardSpec' : '#props', { dim: false }); await c.wait(1400); c.spot(H); await c.wait(1100); c.setH1(1800); c.spot(H); await c.wait(v2 ? 1500 : 300); if (v2) c.spot('#viewport', { dim: false }); c.app.viewer.fit(); }, leave: c => c.setH1(1500) },
    { id: 'strength', ch: ['pump'], t: '強度計算', dur: 12000, pre: '「強度」を押すと、配管の重さと地震の力で、部材・アンカー・ボルト・溶接までを計算します。', text: c => `「強度」を押すと、配管の重さと地震の力で、部材・アンカー・ボルト・溶接までを計算します。このサンプルは、いちばん厳しいところで検定比 ${c.maxRatio()}（1.00 以下なら OK）です。`,
      run: async c => { c.ensurePump(); c.to3d(); await c.point('#btnStrength'); c.click('#btnStrength'); await c.waitFor('#stCmp'); c.spot('#stVerdict'); } },
    { id: 'cmp', ch: ['pump'], keep: true, t: '計算書と比べる（条件）', dur: 12000, text: '「計算書と比べる」では、手計算の構造計算書（PDF）を読み込み、まず計算の条件を並べます。水平震度や割増が違っていれば、ボタン 1 つで計算書にそろえられます。',
      run: async c => { await c.ensureCompare(true); c.spot('#ccCond'); } },
    { id: 'cmp-loads', ch: ['pump'], keep: true, t: '計算書と比べる（配管の重さ）', dur: 9000, pre: '配管の重さを 1 行ずつ比べます。', text: c => `配管の重さを 1 行ずつ比べます。このサンプルでは、${c.count('#ccLoads tbody tr')} 行のうち ${c.count('#ccLoads tbody tr[data-status="same"]')} 行が計算書と合っています。`,
      run: async c => { await c.ensureCompare(); c.spot('#ccLoads'); } },
    { id: 'cmp-checks', ch: ['pump'], keep: true, t: '計算書と比べる（部材の検定）', dur: 13000, pre: '部材の検定は、小梁・大梁・柱ごとに、計算書の値と ANGLEX のいちばん厳しい値を並べます。', text: c => `部材の検定は、小梁・大梁・柱ごとに、計算書の値と ANGLEX のいちばん厳しい値を並べます。${c.count('#ccChecks tbody tr')} 行のうち、合う ${c.count('#ccChecks tbody tr[data-status="same"]')}・近い ${c.count('#ccChecks tbody tr[data-status="near"]')}・要確認 ${c.count('#ccChecks tbody tr[data-status="check"]')}。差が大きい行には、理由が書かれます。`,
      run: async c => { await c.ensureCompare(); c.spot('#ccChecks'); } },
    { id: 'cmp-others', ch: ['pump'], keep: true, t: '計算書にない照査', dur: 9000, text: 'アンカー板の曲げ、アンカーの引抜、コンクリートのコーン状破壊など、計算書にない照査も ANGLEX は計算しています。結果は参考値で、設計者の確認が必要です。',
      run: async c => { await c.ensureCompare(); c.spot('#ccOthers'); } },
    { id: 'sched', ch: ['est'], t: '集計表', dur: 10000, text: '集計表には、部材ごとの鋼材・長さ・重さと、ボルト・溶接の数量が出ます。3D を直すと、ここも同時に変わります。',
      run: async c => { c.ensureModel(); c.to3d(); await c.point('#btnSchedules'); c.click('#btnSchedules'); await c.waitFor('.modal'); c.spot('.modal', { dim: false }); } },
    { id: 'est', ch: ['est'], t: '見積', dur: 13000, text: '「モデルから見積を作成」を押すと、材料・切断・穴・溶接・塗装を積み上げた見積ができます。単価は「自社工場」と「外注工場」の 2 種類を持ち、同じモデルで差を見ながら選べます（ここで作った見積は、説明が終わると消えます）。',
      run: async c => { c.ensureModel(); if (v2) { c.toApp(); await c.point('.wf-step[data-step="5"]'); c.app.shell.goStep(5); } else { await c.point('#btnEstimate'); c.click('#btnEstimate'); } await c.waitFor('.est-side'); const mk = '.est-side .btn.primary'; if (!q('.est-table') && q(mk)) { await c.point(mk); c.click(mk); await c.waitFor('.est-table', 20000); await c.wait(400); } c.spot(q('#estSetBar') ? '#estSetBar' : q('.est-main') ? '.est-main' : (v2 ? '#estHost' : '.modal'), { dim: false }); } },
    { id: 'formats', ch: ['est'], t: '書き出し・読み込みの形式', dur: 10000, text: '図面やデータは、IFC・STEP・DXF・NC データ・PDF・Excel などで書き出せます。読み込める形式も、ここで確かめられます。',
      run: async c => { c.ensureModel(); c.toApp(); await c.point('#btnFormats'); c.click('#btnFormats'); await c.waitFor('.modal'); c.spot('.modal', { dim: false }); } },
    { id: 'import', ch: ['est'], t: '図面から読む', dur: 11000, text: '手元の図面（PDF・DXF）は、ここから読み込みます。ポンプユニット架台の図面なら、全長・スパン・奥行・高さ・鋼材・記号表を読み取り、架台 1 台として組み立てます。',
      run: async c => { c.toApp(); const s = v2 ? '#uploadZone' : '#btnImport'; await c.point(s); c.spot(s); } },
    { id: 'end', ch: ['pump', 'est'], t: 'おわり', dur: 8000, text: '説明は以上です。終わると、始める前の状態に戻ります。もう一度見るときは「自動説明」を押してください。', run: async c => { c.to3d(); c.spot(null); } },
    ...pumpFixScenes(v),
    ...fixScenes(v),
  ];
}

// ----- 「今回の修正（ポンプユニット架台）」: つなぎ目（溶接する所）の処理と、その先の資料への入り方を、架台 1 台で見せる -----
const kg = v => fmt.kg(v); const mm = a => a.map(x => x.toLocaleString()).join('・');
// つなぎ目の処理を、全部外す／食い込みを全部突き付けにする（説明の間のモデルの中だけ）
const pfClear = c => { const r = jointPrepData(c.app); if (r.some(x => x.op)) clearJointOps(c.app, r); };
const pfButt = c => { const r = jointPrepData(c.app); if (jointPrepSummary(r).clash) setJointOpsBulk(c.app, r, 'butt', 0); };
// 処理の前と後の数字を、実際のモデルから 1 回だけ取る（説明の文はこの数字で書く）
async function pfFacts(c) {
  const f = c.st.fx; c.ensurePump(); if (f.pf && f.pfModel === c.app.model) return f.pf; const app = c.app; const { strengthOf } = await import('./strength.js');
  const snap = () => { const inst = c.pump(); const parts = app.instanceParts(inst); const est = estimateModel(app.model, app.rates()); const line = est.lines.find(l => l.instIds?.includes(inst.id)); const st = strengthOf(app, inst); const w = parts.filter(p => p.kind === 'weld'); const recv = parts.filter(p => p.kind === 'member' && /配管受け (脚|横材)/.test(p.name || ''));
    return { sum: jointPrepSummary(jointPrepData(app)), mass: est.totalMass, price: line?.cost?.factoryPrice ?? null, weldYen: line?.cost?.weld ?? null, lens: [...new Set(recv.map(p => Math.round(p.length)))].sort((a, b) => a - b), recvSpec: recv[0]?.spec || '', members: parts.filter(p => p.kind === 'member').length, welds: w.length, weldM: w.reduce((a, p) => a + (+p.length || 0), 0) / 1000, ratio: st?.ratio ?? null, worst: st?.worst || null, conn: st?.connections?.length || 0, weldChk: (st?.connections || []).filter(x => x.kind === 'weld').length, weldTop: (st?.connections || []).filter(x => x.kind === 'weld').sort((x, y) => y.ratio - x.ratio)[0] || null }; };
  pfClear(c); const before = snap(); const depth = Math.max(0, ...jointPrepData(app).filter(r => r.state === 'clash').map(r => +r.depth || 0)); pfButt(c); const after = snap();
  f.pfModel = app.model; f.pf = { before, after, depth }; return f.pf;
}
// 場面が要る状態（処理の前・後）にそろえる。つなぎ目の処理の画面が開いていて状態が違うときは、閉じてから直す
async function pfState(c, want) { await pfFacts(c); const clash = jointPrepSummary(jointPrepData(c.app)).clash; if (want === 'before' ? clash > 0 && !jointPrepData(c.app).some(x => x.op) : clash === 0) return; if (q('.modal.jointprep')) c.closeModals(); if (want === 'before') pfClear(c); else pfButt(c); c.app.viewer.invalidate?.(2); }
// 「製作の資料」から画面を開く（ボタンが見えない画面では、カーソルは出さずに開く）
async function pfMake(c, id, modalSel, { quick = false } = {}) {
  const have = [...document.querySelectorAll(modalSel)].find(visible); if (have) return have; c.closeModals(); c.toApp();
  if (!quick) { await c.point('#btnMake', { soft: true }); if (q('#btnMake')) c.click('#btnMake'); const card = await c.waitFor(`.modal.makehub [data-make="${id}"]`, 3000); if (card) { await c.point(card); card.click(); c.hideCursor(); return c.waitFor(modalSel, 15000); } c.closeModals(); }
  c.app.runMake(id); return c.waitFor(modalSel, 15000);
}
// 配管受けの角に寄る（脚と横材が当たる所）
const pfCorner = c => { const g = c.app.groups.get(c.pump()?.id); if (!g) return; let t = null; g.traverse(o => { if (!t && /配管受け 横材/.test(o.userData?.part?.name || '')) t = o; }); c.app.select(null); if (t) c.app.viewer.focusOn(t, { animate: false, zoom: true, fill: 0.75 }); else c.st.log.push('見つからない: 配管受け 横材'); c.app.viewer.invalidate?.(2); };
// 突き付けで短くなった部品（単品図・加工指示の部品番号）
async function pfCutPiece(c) { const { piecesOf } = await import('./pieceDrawing.js'); const f = c.st.fx.pf; const L = f?.after.lens[0]; const all = piecesOf(c.app); const p = all.find(x => Math.abs(x.length - L) < 0.6 && /配管受け/.test((x.names || []).join(' '))) || null; c.st.fx.piece = p ? { no: p.no, spec: p.spec, length: Math.round(p.length), qty: p.qty } : null; c.st.fx.pieces = { kinds: all.length, total: all.reduce((s, x) => s + x.qty, 0) }; return c.st.fx.piece; }
const txt = sel => (q(sel)?.textContent || '').trim();

function pumpFixScenes(v) {
  const v2 = v === 'v2', v3 = v === 'v3'; const costSel = v3 ? '#v3Halo' : v2 ? '#costHost' : '#props .kv.total'; const P = c => c.st.fx.pf;
  return [
    { id: 'pf-intro', ch: ['pumpfix'], role: 'A', t: '今回の修正（ポンプユニット架台）', dur: 12000, pre: 'ポンプユニット架台のサンプルを開きます。',
      text: c => { const f = P(c); return `今回の修正のうち、ポンプユニット架台にかかわるものを、この架台 1 台で順に見せます。${f ? `形鋼 ${f.before.members} 本を、溶接の線 ${f.before.welds} 本（のべ ${f.before.weldM.toFixed(1)} m）でつないだ架台です。` : ''}溶接する所のつなぎ目の処理から始めて、見積、強度計算、単品図、定尺の拾い、部材一覧表、加工指示、耐震クラスの順です。`; },
      run: async c => { await pfState(c, 'before'); c.to3d(); c.app.select(null); c.app.viewer.fit(); await c.wait(400); c.spot(v3 ? null : '#viewport', { dim: false }); } },
    { id: 'pf-clash', ch: ['pumpfix'], role: 'A', t: '溶接する角で、鋼材が食い込んでいる', dur: 13000, pre: '配管受けの角に寄ります。',
      text: c => { const f = P(c); return f ? `配管受け（${f.before.recvSpec.replace(/x/gi, '×')}）の脚と横材の角です。溶接でつなぐ所ですが、もとの長さ（${mm(f.before.lens)} mm）のままだと、鋼材どうしが最大 ${f.depth} mm 食い込みます。この架台には、こういう食い込みが ${f.before.sum.clash} か所あります。前は、これを見つける画面も、直す方法もありませんでした。` : '配管受けの脚と横材の角です。溶接でつなぐ所で、鋼材どうしが食い込んでいます。'; },
      run: async c => { await pfState(c, 'before'); c.to3d(); pfCorner(c); await c.wait(500); c.spot(v3 ? null : '#viewport', { dim: false }); } },
    { id: 'pf-joint', ch: ['pumpfix'], role: 'A', t: 'つなぎ目の処理を開く', dur: 12000, pre: '「製作の資料」から「つなぎ目の処理」を開きます。',
      text: c => { const s = P(c)?.before.sum; return s ? `「製作の資料」の「つなぎ目の処理」です。鋼材の端がほかの鋼材に当たる所を、金具の中から全部探します。この架台は ${s.all} か所で、食い込み ${s.clash} か所、すき間 ${s.gap} か所、当たっているだけの突き付け ${s.butt} か所です。表には、食い込みとすき間の行が並びます。` : '「製作の資料」の「つなぎ目の処理」です。鋼材の端がほかの鋼材に当たる所を、金具の中から全部探します。'; },
      run: async c => { await pfState(c, 'before'); c.to3d(); c.app.select(null); await pfMake(c, 'joint', '.modal.jointprep'); await c.wait(300); c.spot('.modal.jointprep .jp-cards'); } },
    { id: 'pf-mode', ch: ['pumpfix'], role: 'A', keep: true, t: '直し方は、行ごとに選べる', dur: 13000,
      text: '直し方は、行ごとに選べます。突き付け（相手の面で切る。長さが変わる）、切欠き（長さはそのままで、相手が通る所を欠く）、相手を欠く、そのまま（確認済みにする）の 4 つです。溶接のためのすき間は、0.5 mm 刻みで付けられます。処理を選ぶと、その端の溶接の線も引き直して、何 mm 溶接できるかを「結果」に出します。行を押すと、その部材が 3D で光ります。',
      run: async c => { await pfState(c, 'before'); c.to3d(); await pfMake(c, 'joint', '.modal.jointprep', { quick: true }); const tr = q('.modal.jointprep tr[data-key]'); if (!tr) { c.st.log.push('見つからない: つなぎ目の行'); return; } c.spot(tr); await c.wait(1500); c.spot(tr.querySelector('select[data-jp="mode"]') || tr); } },
    { id: 'pf-butt', ch: ['pumpfix'], role: 'A', keep: true, t: 'まとめて突き付けにする', dur: 13000, pre: '「食い込みをすべて突き付けにする」を押します。',
      text: c => { const f = c.st.fx; return `「食い込みをすべて突き付けにする」を押しました。${f.jpDone ?? '—'} か所に処理が入り、未処理の食い込みは ${f.jpClash0 ?? '—'} から ${f.jpClash1 ?? '—'} か所になりました。同じ角で両方が食い込んでいる所は、溶接できる長さが長く残るほうだけを切ります。${f.jpWeld && f.jpWeld !== '—' ? `処理を入れた所の溶接の線は、のべ ${f.jpWeld} です。` : ''}「元に戻す」1 回で、全部戻せます。`; },
      run: async c => { await pfState(c, 'before'); c.to3d(); await pfMake(c, 'joint', '.modal.jointprep', { quick: true }); const card = k => txt(`.modal.jointprep .jp-card[data-card="${k}"] .v`); const f = c.st.fx; f.jpClash0 = card('clash'); const b = '.modal.jointprep [data-act="jp-all-butt"]'; await c.point(b); c.click(b); await c.wait(500); f.jpClash1 = card('clash'); f.jpDone = card('done'); f.jpWeld = card('weld'); c.spot('.modal.jointprep .jp-cards'); } },
    { id: 'pf-after', ch: ['pumpfix'], role: 'A', t: '3D・長さ・重さに、すぐ入る', dur: 13000, pre: '同じ角を、3D で見ます。',
      text: c => { const f = P(c); return f ? `同じ角です。配管受けの部材は ${mm(f.before.lens)} mm でしたが、いまは ${mm(f.after.lens)} mm で、食い込みがなくなりました。架台の重さは ${kg(f.before.mass)} から ${kg(f.after.mass)} になります。${f.after.sum.weldN ? `溶接の線も、切った端に引き直しました。相手に当たっている線だけを数えるので、この ${f.after.sum.weldN} か所の溶接は、のべ ${f.after.sum.weldFrom.toLocaleString('ja-JP')} mm から ${f.after.sum.weldTo.toLocaleString('ja-JP')} mm になります。` : ''}` : '同じ角です。突き付けにした部材が短くなり、食い込みがなくなりました。'; },
      run: async c => { await pfState(c, 'after'); c.closeModals(); c.to3d(); pfCorner(c); await c.wait(500); c.spot(v3 ? null : '#viewport', { dim: false }); } },
    { id: 'pf-cost', ch: ['pumpfix'], role: 'A', t: '原価と見積にも、同じ形で入る', dur: 13000, pre: '架台を選びます。',
      text: c => { const f = P(c); if (!f) return '架台 1 台の工場原価は、見積のその行の単価と同じ計算から出します。'; const a = f.after, b = f.before; const same = c.has(costSel, yen(a.price)); return `架台 1 台の工場原価は ${yen(a.price)} です${a.price !== b.price ? `（処理の前は ${yen(b.price)}）` : ''}。うち溶接は ${yen(a.weldYen)}${a.weldYen !== b.weldYen ? `（処理の前は ${yen(b.weldYen)}）` : ''}で、溶接の線 ${a.welds} 本・のべ ${a.weldM.toFixed(1)} m を数えています。引き直した溶接の長さも、ここに入ります。${same ? 'この値は、見積のこの架台の単価と同じです。' : ''}前は、足した加工が入らず、画面によって値が違いました。`; },
      run: async c => { await pfState(c, 'after'); c.to3d(); c.app.viewer.fit(); c.app.select(c.pump().id); if (v3) await c.waitFor('#v3Halo'); await c.wait(700); c.spot((!v2 && !v3 && q(costSel)?.closest('.pp-card')) || costSel, { dim: v2 || v3 }); } },
    { id: 'pf-strength', ch: ['pumpfix'], role: 'A', t: '強度計算は、溶接も検定する', dur: 13000, pre: '「強度」を押します。',
      text: c => { const f = P(c); if (!f) return '強度計算は、部材のほかに、アンカー・ボルト・溶接を検定します。'; const a = f.after, r = v => v == null ? '—' : v.toFixed(2); return `強度計算は、部材のほかに、接合 ${a.conn} か所（うち溶接 ${a.weldChk} か所）を検定しています。つなぎ目の処理を入れても、骨組みのつながりは同じなので、検定比は ${r(f.before.ratio)} から ${r(a.ratio)} で${Math.abs((a.ratio || 0) - (f.before.ratio || 0)) < 0.005 ? '変わりません' : 'ほぼ変わりません'}。溶接の検定は、引き直したあとの線の長さで計算します。${a.weldTop ? `溶接でいちばん厳しい所は「${a.weldTop.part}」で、検定比 ${r(a.weldTop.ratio)} です。` : ''}結果は参考値です。`; },
      run: async c => { await pfState(c, 'after'); c.to3d(); c.app.select(null); await c.point('#btnStrength', { soft: true }); if (q('#btnStrength')) c.click('#btnStrength'); else (await import('./strength.js')).openStrength(c.app); await c.waitFor('#stVerdict'); const tab = c.byText('.modal.st-modal .tab', /^接合・アンカー/); if (tab) { await c.point(tab); tab.click(); c.hideCursor(); await c.wait(300); } else c.st.log.push('見つからない: 接合・アンカーのタブ'); const w = P(c)?.after.weldTop; const tr = w && [...document.querySelectorAll('#stDetail .st-chk tbody tr')].find(r => visible(r) && r.cells[0]?.textContent.trim() === w.part && (r.cells[1]?.textContent || '').startsWith(w.label)); if (tr) c.spot(tr); else { if (w) c.st.log.push('見つからない: 溶接の検定の行'); c.spot('#stDetail', { dim: false }); } } },
    { id: 'pf-piece', ch: ['pumpfix'], role: 'A', t: '単品図に、切ったあとの長さが出る', dur: 13000, pre: '「製作の資料」から「単品図」を開きます。',
      text: c => { const p = c.st.fx.piece, n = c.st.fx.pieces; return `単品図は、鋼材 1 本ごとの図面です。同じ形の部材は 1 つの部品番号にまとめます${n ? `（この架台は ${n.kinds} 種類・${n.total} 本）` : ''}。${p ? `突き付けにした部材は ${p.no}（${p.spec.replace(/x/gi, '×')}、${p.length} mm、${p.qty} 本）で、切ったあとの長さで描かれます。` : ''}面ごとの外形・穴・寸法が入り、PDF と DXF に書き出せます。`; },
      run: async c => { await pfState(c, 'after'); const p = await pfCutPiece(c); const m = await pfMake(c, 'piece', '.modal.piecedwg'); if (!m) return; const tr = p && m.querySelector(`tr[data-no="${p.no}"]`); if (tr) { await c.point(tr); tr.click(); c.hideCursor(); await c.wait(300); } else c.st.log.push('見つからない: 突き付けにした部品の行'); c.spot('.modal.piecedwg .pd-view', { dim: false }); } },
    { id: 'pf-stock', ch: ['pumpfix'], role: 'A', t: '定尺の拾いも、その長さで数える', dur: 13000, pre: '「製作の資料」から「定尺の拾い」を開きます。',
      text: c => { const f = c.st.fx; return `定尺の拾いは、鋼材ごとに、定尺が何本要るかと切り方を出します。切るたびにカット幅 ${f.kerf || 3} mm を足して数えます。この架台は、定尺 ${f.bars || '—'}、歩留まり ${f.yield || '—'} です。${f.stkCut ? `配管受けの鋼材の切り方には、切ったあとの ${f.stkCut} mm が並びます。` : ''}`; },
      run: async c => { await pfState(c, 'after'); const m = await pfMake(c, 'stock', '.modal.stockplan'); if (!m) return; const f = c.st.fx; f.kerf = m.querySelector('input[data-stk="kerf"]')?.value || ''; f.bars = txt('.modal.stockplan [data-stk="bars"]'); f.yield = txt('.modal.stockplan [data-stk="yield"]'); const spec = (P(c)?.after.recvSpec || '').toLowerCase(); const g = [...m.querySelectorAll('.stk-g')].find(e => (e.querySelector('.nm')?.textContent || '').toLowerCase().replace(/×/g, 'x').includes(spec)); const L = P(c)?.after.lens || []; f.stkCut = g ? L.filter(l => l < Math.max(...L) && [...g.querySelectorAll('.stk-bar span')].some(s => +s.textContent === l)).join('・') : ''; if (g) { try { g.scrollIntoView({ block: 'center' }); } catch { } await c.wait(300); c.spot(g, { dim: false }); } else { c.st.log.push('見つからない: 配管受けの鋼材の切り方'); c.spot('.modal.stockplan .stk-head'); } } },
    { id: 'pf-parts', ch: ['pumpfix'], role: 'A', t: '部材一覧表には、金額を載せない', dur: 12000, pre: '「製作の資料」から「部材一覧表」を開きます。',
      text: c => { const f = c.st.fx; return `部材一覧表は、商品名・サイズ・数量・重量だけの表です。金額の列は、どの役割の人にも出しません。この架台は ${f.plLines || '—'} 行、合計 ${f.plMass || '—'} です。溶接は部材ではないので、この表には入れません（溶接の数と長さは集計表に、費用は見積に出ます）。`; },
      run: async c => { await pfState(c, 'after'); const m = await pfMake(c, 'partslist', '.modal.partslist'); if (!m) return; const f = c.st.fx; f.plLines = txt('.modal.partslist [data-pl="lines"]'); f.plMass = txt('.modal.partslist [data-pl="mass"]'); c.spot('.modal.partslist .plist-head'); } },
    { id: 'pf-work', ch: ['pumpfix'], role: 'A', t: '加工指示は、部材ごと・ミリ単位', dur: 14000, pre: '「製作の資料」から「加工指示」を開きます。',
      text: c => { const f = c.st.fx, p = f.piece, w = f.wi; return `加工指示は、部品番号ごとに、切断・穴・切欠きを 1 行ずつ数字で直して、確認の印を付ける画面です。${w ? `この架台は ${w.pieces} 種類・${w.qty} 本で、加工は ${w.ops} 個あります。` : ''}${p ? `突き付けにした ${p.no} の切断も、${p.length} mm で出ます。` : ''}位置は 0.1 mm 刻みで、公差と加工の方法も決められます。ここの金額の合計は、見積の「切断・穴」と同じ値です。`; },
      run: async c => { await pfState(c, 'after'); const p = await pfCutPiece(c); c.app.select(null); const m = await pfMake(c, 'workinst', '.modal.workinst'); if (!m) return; try { const W = await import('./workInst.js'); c.st.fx.wi = W.workInstSummary(W.workInstData(c.app)); } catch { } const it = p && m.querySelector(`.wi-item[data-piece="${p.no}"]`); if (it) { await c.point(it); it.click(); c.hideCursor(); await c.wait(400); } else c.st.log.push('見つからない: 突き付けにした部品（加工指示）'); c.spot('.modal.workinst [data-wi="ops"]', { dim: false }); } },
    { id: 'pf-seismic', ch: ['pumpfix'], role: 'A', t: '耐震クラスから、鋼材を選ぶ', dur: 14000, pre: '「製作の資料」から「耐震クラスから鋼材を選ぶ」を開きます。計算に少し時間がかかります。',
      text: c => { const s = c.st.fx.seis; return `耐震クラス S・A・B ごとに、強度計算が通る鋼材を探して、表にします。鋼材だけで通らないときは、アンカー・板厚・溶接の脚長も 1 段ずつ上げます。${s ? `この架台は、${s}。` : ''}「この断面にする」で、選んだ鋼材が 3D・見積・単品図に入ります。結果は参考値です。`; },
      run: async c => { await pfState(c, 'after'); c.app.select(null); const m = await pfMake(c, 'seismic', '.modal.seispick'); if (!m) return; c.spot('.modal.seispick .sp-cards', { dim: false }); const t0 = performance.now(); while (performance.now() - t0 < 60000 && !/計算しました/.test(txt('.modal.seispick [data-sp="prog"]'))) await c.wait(200); if (!/計算しました/.test(txt('.modal.seispick [data-sp="prog"]'))) c.st.log.push('終わらない: 耐震クラスの計算'); { const cells = ['S', 'A', 'B'].map(k => { const td = m.querySelector(`td[data-cls="${k}"]`); return td ? { k, r: td.querySelector('[data-sp="ratio"]')?.textContent || '—', same: !!td.querySelector('.sp-chg.sp-same'), n: td.querySelectorAll('.sp-chg[data-key]').length } : null; }).filter(Boolean); c.st.fx.seis = !cells.length ? '' : cells.every(x => x.same) ? `今の断面のままで足りて、検定比は${cells.map(x => `クラス ${x.k} で ${x.r}`).join('、')} です` : cells.map(x => `クラス ${x.k} は${x.same ? '今の断面のまま' : x.n ? `${x.n} か所を変えて` : ''}検定比 ${x.r}`).join('、') + ' です'; } c.spot(m.querySelector('tr[data-mark]') || '.modal.seispick .sp-cards', { dim: false }); } },
    { id: 'pf-end', ch: ['pumpfix'], role: 'A', t: 'おわり', dur: 10000, text: 'ポンプユニット架台にかかわる修正の説明は以上です。ここで入れたつなぎ目の処理は、説明が終わると消えます。役割ごとの金額や、消す前の確認など、画面全体の修正は「今回の修正（全体レビュー）」のコースで見られます。終わると、始める前の状態に戻ります。',
      run: async c => { c.to3d(); c.app.select(null); c.app.viewer.fit(); c.spot(null); } },
  ];
}

// ----- 「今回の修正」: 全体レビューで直した点を、実際の画面で見せる -----
const yen = v => fmt.yen(v);
// 工場の原価の合計（利益を乗せる前）と、1 台目の金具の見積の単価。画面の値と同じ計算から出す
const sumOf = c => { try { return estimateModel(c.app.model, c.app.rates()).lines.reduce((s, l) => s + (+l.amount || 0), 0); } catch { return null; } };
const lineUnitOf = c => { try { const i = c.first(); const l = estimateModel(c.app.model, c.app.rates()).lines.find(x => x.instIds?.includes(i.id)); return l ? l.cost.factoryPrice : null; } catch { return null; } };
const unitOf = c => { try { return instanceCost(c.app.model, c.first(), c.app.rates()).factoryPrice; } catch { return null; } };
// 見積の画面を開いて、見積を実際に作る（「見積」の場面と同じ手順）
async function openEst(c) { const v2 = c.v === 'v2'; if (v2) { c.toApp(); await c.point('.wf-step[data-step="5"]'); c.app.shell.goStep(5); } else { await c.point('#btnEstimate'); c.click('#btnEstimate'); } await c.waitFor('.est-side'); const mk = '.est-side .btn.primary'; if (!q('.est-table') && q(mk)) { await c.point(mk); c.click(mk); await c.waitFor('.est-table', 20000); await c.wait(400); } c.hideCursor(); }
const PARTS_JSON = () => new File([JSON.stringify({ schema: 'anglex.parts/1.0', parts: [{ name: 'L-50x50x6', length: 600, qty: 2 }] })], '部品の一覧.json', { type: 'application/json' });

function fixScenes(v) {
  const v2 = v === 'v2'; const costSel = v2 ? '#costHost' : '#props .kv.total';
  return [
    { id: 'fx-intro', ch: ['fix'], role: 'A', t: '今回の修正', dur: 10000, text: '全体レビューで直した点を、実際の画面で順に見せます。金額、役割ごとの見え方、消す前の確認、キーボード、読み込み、言葉と見た目の順です。サンプルの配管サポート一式を使います。',
      run: async c => { c.ensureDemo(); c.to3d(); c.app.select(null); c.app.viewer.fit(); await c.wait(400); c.spot('#viewport', { dim: false }); } },
    { id: 'fx-cost', ch: ['fix'], role: 'A', t: '1 台の原価は、見積と同じ値', dur: 12000, pre: '門型架台を 1 台選びます。',
      text: c => { const u = lineUnitOf(c); const tail = '前は、接合の穴や足した加工が入らず、画面によって値が違いました。'; return u != null && c.has(costSel, yen(u)) ? `門型架台 1 台の工場原価は ${yen(u)} です。見積のこの金具の単価と同じ計算から出すので、同じ値になります。${tail}` : `部材 1 台の工場原価は、見積のその行の単価と同じ計算から出します。${tail}`; },
      run: async c => { c.ensureDemo(); c.to3d(); c.app.select(c.first().id); await c.wait(700); c.spot(costSel); } },
    { id: 'fx-plating', ch: ['fix'], role: 'A', t: 'めっきの最低料金は、見積 1 件で 1 回', dur: 13000, pre: '見積を作ります。',
      text: c => `見積を作りました。めっきの最低料金は、前は金具の行ごとに足していましたが、見積 1 件で 1 回だけにしました。このサンプルの工場の原価の合計（利益を乗せる前）は ${yen(sumOf(c))} です。ここで作った見積は、説明が終わると消えます。`,
      run: async c => { c.ensureDemo(); await openEst(c); c.spot(q('.est-table') ? '.est-table' : (v2 ? '#estHost' : '.modal'), { dim: false }); } },
    { id: 'fx-work', ch: ['fix'], role: 'A', keep: true, t: '加工指示書に、金具ごとの部材表が入る', dur: 10000, text: '「加工指示書」の印刷と PDF には、金具ごとの部材表（鋼材・長さ・穴・溶接）が入ります。前は、見積の行から金具を引けず、この表が 1 つも入っていませんでした。',
      run: async c => { c.ensureDemo(); if (!q('.est-table')) await openEst(c); const b = c.byText('.btn', /^加工指示書 PDF/); if (!b) c.st.log.push('見つからない: 加工指示書 PDF'); c.spot(b || '.est-table'); } },
    { id: 'fx-role', ch: ['fix'], t: '加工工場には、金額を見せない', dur: 13000, pre: '役割を、加工工場に切り替えます。',
      text: () => `役割を加工工場に切り替えました。${v2 ? '原価の欄' : 'プロパティ'}には重さと数だけが出て、工場原価は出ません。見せない金額は「¥0」ではなく「—」と書きます。Excel・CSV・PDF・プロジェクトの書き出しも、役割ごとに見せてよい列だけで作ります。`,
      run: async c => { c.ensureDemo(); c.to3d(); await c.point('#userPill', { soft: true }); c.hideCursor(); await c.role('C'); c.app.select(c.first().id); await c.wait(700); c.spot(v2 ? '#cardCost' : '#props .pp-card'); } },
    { id: 'fx-guard', ch: ['fix'], t: '設計以外の役割では、消す操作を止める', dur: 11000, pre: '加工工場の役割のまま、部材を消してみます。',
      text: c => `加工工場の役割のまま「削除」を押しました。部材は消えず（${c.app.model.instances.length} 点のまま）、理由と切り替え方を知らせます。分解・名前の変更・サンプルの読み込み・元に戻すも同じです。前は、設計以外の役割でも消せました。`,
      run: async c => { c.ensureDemo(); c.to3d(); await c.role('C'); const i = c.first(); c.app.select(i.id); await c.point('#btnDelete', { soft: true }); c.hideCursor(); c.st.fx.guard = c.app.removeInstances([i.id]); await c.wait(350); c.spot(c.toast()); } },
    { id: 'fx-confirm', ch: ['fix'], role: 'A', t: '消す前の確認は、することを書く', dur: 12000, pre: '保存した案件の一覧を開いて、「削除」を押してみます。',
      text: '消す前の確認のボタンは「削除する／やめる」のように、押すと何が起きるかを書きます。戻せないものは「元に戻せません」、戻せるものは「Ctrl+Z で戻せます」と書きます。最初に選ばれているのは「やめる」です（ここでは消しません）。',
      run: async c => { c.ensureDemo(); const name = await c.seedProject(); c.toApp(); await c.point('#btnOpen'); c.click('#btnOpen'); await c.waitFor('.modal .est-item'); const row = [...document.querySelectorAll('.modal .est-item')].find(r => r.textContent.includes(name)) || q('.modal .est-item'); const del = row?.querySelector('.btn.danger'); if (!del) { c.st.log.push('見つからない: 案件の削除ボタン'); return; } await c.point(del); del.click(); c.hideCursor(); await c.waitFor('.modal [data-ok]'); await c.wait(300); c.spot([...document.querySelectorAll('.modal')].pop()); } },
    v2
      ? { id: 'fx-key', ch: ['fix'], role: 'A', t: '段やカードは、キーボードでも押せる', dur: 12000, pre: '上の 5 つの段に、キーボードで移ります。',
        text: c => `上の 5 つの段・カード・上の帯の案件名は、Tab で移れて、Enter か Space で押せます。いま、キーボードだけで ${c.st.fx.keyStep || 3} つ目の段「${c.st.fx.keyName || ''}」へ移りました。前は、マウスでしか押せませんでした。`,
        run: async c => { c.ensureDemo(); c.to3d(); await c.wait(300); const a = q('.wf-step[data-step="3"]'); if (!a || !visible(a)) { c.st.log.push('見つからない: 3 つ目の段'); return; } c.spot(a); a.focus(); await c.wait(1300); a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await c.wait(500); c.st.fx.keyStep = c.app.shell.step; c.st.fx.keyName = (a.querySelector('.wf-title')?.textContent || '').trim(); c.spot(a); } }
      : { id: 'fx-key', ch: ['fix'], role: 'A', t: '行やカードは、キーボードでも押せる', dur: 12000, pre: '部材の一覧の行に、キーボードで移ります。',
        text: c => `部材の一覧の行・カード・上の帯の案件名は、Tab で移れて、Enter か Space で押せます。一覧の中は上下の矢印で動けます。いま、矢印で 1 行下へ移り、Enter で ${c.selMark() || '部材'} を選びました。前は、マウスでしか押せませんでした。`,
        run: async c => { c.ensureDemo(); c.to3d(); c.app.select(null); await c.wait(300); const leaf = m => [...document.querySelectorAll('#browser .tn.leaf')].find(r => visible(r) && (r.querySelector('.tn-label')?.textContent || r.textContent).trim() === m); const a = leaf(c.first().mark); if (!a) { c.st.log.push('見つからない: 部材の一覧の行'); return; } c.spot(a); a.focus(); await c.wait(1100); a.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); const b = document.activeElement; c.spot(b); await c.wait(900); b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await c.wait(400); c.spot(leaf(c.selMark()) || b); } },
    { id: 'fx-json', ch: ['fix'], role: 'A', t: 'ちがう種類のファイルを読んでも、案件は消えない', dur: 13000, pre: '部品の一覧の JSON を、まちがえて読み込ませてみます。',
      text: c => `部品の一覧の JSON を、プロジェクトのつもりで読み込ませました。前はここで今の案件が空になりましたが、いまは断って、部材 ${c.app.model.instances.length} 点はそのままです。失敗の知らせは 9 秒（前は 3 秒）出て、押すと消えます。`,
      run: async c => { c.ensureDemo(); c.toApp(); await c.point(v2 ? '#uploadZone' : '#btnImport'); c.hideCursor(); const { importFile } = await import('./importer.js'); await importFile(c.app, PARTS_JSON()); await c.wait(350); c.spot(c.toast()); } },
    { id: 'fx-look', ch: ['fix'], role: 'A', t: '言葉と見た目をそろえた', dur: 12000, pre: '「案件進行」を開きます。',
      text: '「案件進行」を開きました。入力欄の見た目（枠・余白・高さ）をそろえ、薄い文字は濃く、小さい文字は 11 px 以上にしました。英語や内部の名前は日本語に直し、失敗の知らせは「…できませんでした: 理由」の形にそろえました。',
      run: async c => { c.ensureDemo(); c.toApp(); await c.point('#btnOrder'); c.click('#btnOrder'); await c.waitFor('.modal'); c.spot('.modal', { dim: false }); } },
    { id: 'fx-end', ch: ['fix'], role: 'A', t: 'おわり', dur: 9000, text: '直した点の説明は以上です。金額が変わるのは、めっきの最低料金の数え方だけで、元の数え方にも戻せます。v3 だけの修正は、v3 の画面の自動説明で見られます。終わると、始める前の状態に戻ります。', run: async c => { c.to3d(); c.spot(null); } },
  ];
}

// v3 の画面で見える修正
function fixScenesV3() {
  const openSheet = async c => { if (!q('#v3Sheet')) { await c.point('#v3Num'); c.click('#v3Num'); } await c.waitFor('#v3Sheet.in'); await c.wait(450); };
  return [
    { id: 'fx-intro', ch: ['fix'], role: 'A', t: '今回の修正（v3）', dur: 10000, text: '全体レビューで直した点のうち、この画面（v3）で見えるものを順に見せます。札の金額、見積のシート、利益のつまみ、役割ごとの見え方、役割ごとの入口の順です。サンプルの配管サポート一式を使います。',
      run: async c => { c.ensureDemo(); c.to3d(); c.app.select(null); c.app.viewer.fit(); await c.wait(400); c.spot(null); } },
    { id: 'fx-halo', ch: ['fix'], role: 'A', t: '札の金額は、見積の単価と同じ値', dur: 11000, pre: '門型架台を 1 台選びます。',
      text: c => { const u = lineUnitOf(c); const tail = '前は、接合の穴や足した加工が入らず、見積と違う値でした。'; return u != null && c.has('#v3Halo', yen(u)) ? `部材を選ぶと出る札の金額 ${yen(u)} は、見積のこの金具の単価と同じ値です。${tail}` : `部材を選ぶと出る札の金額は、見積のその行の単価と同じ計算から出します。${tail}`; },
      run: async c => { c.ensureDemo(); c.to3d(); c.app.select(c.first().id); await c.waitFor('#v3Halo'); await c.wait(400); c.spot('#v3Halo'); } },
    { id: 'fx-sheet', ch: ['fix'], role: 'A', t: 'シートを開いても、3D が抜けない', dur: 12000, pre: '右下の金額を押して、見積のシートを開きます。',
      text: c => `見積のシートを開きました。前は、シートの上の 3D が四角く抜けて灰色になることがありました。いまは 3D がそのまま見えます。めっきの最低料金は 1 回分で、利益 ${c.app.v3.margin} % を乗せた合計は ${q('#v3EstTotal')?.textContent || '—'} です。右上の「閉じる」の説明も、切れずに出ます。`,
      run: async c => { c.ensureDemo(); c.to3d(); await openSheet(c); c.hideCursor(); c.spot('#v3Sheet', { dim: false, top: true }); } },
    { id: 'fx-margin', ch: ['fix'], role: 'A', keep: true, t: '利益のつまみを、続けて動かせる', dur: 12000, pre: '利益のつまみを動かします。',
      text: c => { const f = c.st.fx; return `利益を ${f.m0} % から ${f.m1} % へ動かし、合計は ${q('#v3EstTotal')?.textContent || '—'} になりました。前は、動かすたびにシートが描き直されて、つまみが手から離れました。いまは、つまみを残したまま数字だけを書き換えます（この場面が終わると、${f.m0} % に戻します）。`; },
      run: async c => { c.ensureDemo(); c.to3d(); await openSheet(c); c.hideCursor(); const s = q('#v3Sheet input[data-k="margin"]'); if (!s) { c.st.log.push('見つからない: 利益のつまみ'); return; } const f = c.st.fx; f.m0 = c.st.saved.margin; c.setMargin(f.m0); c.spot(s, { top: true }); await c.wait(700); f.m1 = Math.min(40, f.m0 + 10); for (let m = f.m0 + 2; m <= f.m1; m += 2) { s.value = m; s.dispatchEvent(new Event('input', { bubbles: true })); await c.wait(260); } f.kept = s.isConnected && q('#v3Sheet input[data-k="margin"]') === s; }, leave: c => c.setMargin(c.st.saved.margin) },
    { id: 'fx-role', ch: ['fix'], t: '加工工場には、重さと数だけ', dur: 13000, pre: '役割を、加工工場に切り替えます。',
      text: '役割を加工工場に切り替えました。部材を選ぶと出る札は、重さだけです（前は、出さない項目の所に「null」の文字が並びました）。右下を押すと、見積のかわりに「重さと数」のシートが開き、金額は出ません。',
      run: async c => { c.ensureDemo(); c.to3d(); await c.role('C'); c.app.select(c.first().id); await c.waitFor('#v3Halo'); c.spot('#v3Halo'); c.st.fx.halo = q('#v3Halo')?.textContent || ''; await c.wait(1900); await openSheet(c); c.hideCursor(); c.spot('#v3Sheet', { dim: false, top: true }); } },
    { id: 'fx-home', ch: ['fix'], t: '入口は、役割でできることだけ', dur: 11000, pre: '加工工場の役割のまま、入口の画面に戻ります。',
      text: '加工工場・販売の役割の入口には、「届いた案件を見る」「案件を開く」だけを出します。前は、押しても止められる「新しく作る」「サンプルで試す」が並んでいました。部材を置く・直すのは、設計の役割です。',
      run: async c => { c.ensureDemo(); await c.role('C'); c.app.v3.showEntry('home'); await c.waitFor('.v3-starts'); await c.wait(450); c.spot('.v3-starts', { top: false }); }, leave: c => c.v3in() },
    { id: 'fx-end', ch: ['fix'], role: 'A', t: 'おわり', dur: 9000, text: 'v3 の画面で見える修正の説明は以上です。消す前の確認・キーボード・読み込みなどの修正は、v1・v2 の画面の自動説明「今回の修正」で見られます。終わると、始める前の状態に戻ります。', run: async c => { c.to3d(); c.app.select(null); c.spot(null); } },
  ];
}

// v1・v2 は上の帯のボタンがある画面。v3 はボタンを置かず、コマンド検索・「使い方」・入口の画面から始める
export function autoTourAvailable(app = globalThis.app) { return !!document.getElementById('btnAutoTour') || !!app?.v3; }

// 始める前の画面: コース・速さ・読み上げ・くり返し
export function openAutoTour(app, { course: want = null } = {}) {
  if (!autoTourAvailable(app)) return null; if (app.autoTour) return null; css();
  let pref = {}; try { pref = JSON.parse(localStorage.getItem('anglex.autoTour') || '{}'); } catch { }
  const COURSES = coursesFor(versionOf(app)); if (want) pref = { ...pref, course: want }; if (!COURSES.some(c => c[0] === pref.course)) pref = { ...pref, course: COURSES[0][0] }; /* 入口から名指しで開いたときは、そのコースを選んでおく。この画面にないコースを覚えていたら、最初のコースにする */
  const canSpeak = 'speechSynthesis' in globalThis; const name = 'atCourse' + Date.now();
  const radios = COURSES.map(([k, t, s], i) => h('label', {}, h('input', { type: 'radio', name, value: k, checked: (pref.course || 'all') === k || (!pref.course && i === 0) }), h('div', {}, h('b', {}, t), h('span', {}, s))));
  const sp = h('select', { id: 'atSpeed' }, SPEEDS.map(([k, t]) => h('option', { value: k, selected: (pref.speed || 'normal') === k }, t)));
  const voice = h('input', { type: 'checkbox', id: 'atVoice', checked: !!pref.voice && canSpeak, disabled: !canSpeak }); const loop = h('input', { type: 'checkbox', id: 'atLoop', checked: !!pref.loop });
  const body = h('div', { class: 'at-start' }, h('p', {}, '画面を自動で動かしながら説明します。途中で止める・前へ戻る・速さを変える、ができます。'), ...radios,
    h('div', { class: 'row' }, h('span', {}, '速さ ', sp), h('span', { style: { display: 'inline-flex', gap: '6px', alignItems: 'center' } }, voice, h('span', {}, canSpeak ? '説明を読み上げる' : '説明を読み上げる（このブラウザでは使えません）')), h('span', { style: { display: 'inline-flex', gap: '6px', alignItems: 'center' } }, loop, h('span', {}, 'くり返す（展示用）'))),
    h('p', { class: 'muted small', style: { marginTop: '10px' } }, '説明の間は、サンプルに入れ替えます（コースによっては、役割も切り替えます）。いまのモデルと案件は覚えておき、終わると元に戻します。説明の間は保存しません。'));
  const m = modal({ title: '自動説明', body, cls: 'autotour-start', footer: [h('button', { class: 'btn', onClick: () => m.close() }, 'やめる'), h('button', { class: 'btn primary', id: 'atGo', onClick: () => { const course = body.querySelector(`input[name="${name}"]:checked`)?.value || COURSES[0][0]; const o = { course, speed: sp.value, voice: voice.checked, loop: loop.checked }; try { localStorage.setItem('anglex.autoTour', JSON.stringify(o)); } catch { } m.close(); startAutoTour(app, o); } }, '▶ はじめる')] });
  return m;
}

export function startAutoTour(app, { course = 'all', speed = 'normal', voice = false, loop = false, from = 0, timeScale = 1 } = {}) {
  if (app.autoTour) return app.autoTour; if (!autoTourAvailable(app)) return null; css();
  const v = versionOf(app); if (!coursesFor(v).some(c => c[0] === course)) course = coursesFor(v)[0][0];
  // 「ひととおり」には、「今回の修正」の場面を入れない（別のコース）
  const scenes = tourScenes(v).filter(s => course === 'all' ? !s.ch.some(k => k === 'fix' || k === 'pumpfix') : s.ch.includes(course));
  const st = { v, course, scenes, i: -1, token: 0, paused: false, busy: false, elapsed: 0, total: 1, speed, voice, loop, timeScale, done: false, speaking: false, saved: null, log: [], fx: {} };
  // 始める前の状態を覚える（モデルはそのまま取っておき、説明の間は別のモデルを使う）
  st.saved = { store: app.store, estimateId: app.currentEstimateId ?? null, refs: app.refObjects, model: app.model, project: clone(app.project), selection: app.selection, view: app.shell?.view, step: app.shell?.step, maxStep: app.shell?.maxStep, tab: q('.rtab.on')?.dataset.tab || null, turntable: app.viewer.controls.autoRotate, role: app.role(), entryView: q('#v3Entry')?.dataset.view || null, margin: app.v3 ? +app.v3.margin || 0 : null };
  if (app._asPending) { try { app.save(true); } catch (e) { console.warn('autoTour save', e); } }
  app.store = sandboxStore(st.saved.store); app.autoTour = st; document.body.classList.add('at-on');
  // --- 画面の部品 ---
  const elPos = h('span', { class: 'at-pos' }), elTitle = h('div', { class: 'at-title' }), elText = h('div', { class: 'at-text', id: 'atText' }), elBar = h('i');
  const bPause = h('button', { class: 'at-main', id: 'atPause', onClick: () => setPaused(!st.paused) }, '⏸ 一時停止');
  const bVoice = h('button', { id: 'atVoiceBtn', title: '説明を読み上げる', class: st.voice ? 'on' : '', onClick: () => { st.voice = !st.voice; bVoice.classList.toggle('on', st.voice); if (st.voice) speak(elText.textContent); else stopSpeak(); } }, '🔊 読み上げ');
  const selSpeed = h('select', { id: 'atSpeedSel', title: '速さ', onChange: e => { st.speed = e.target.value; } }, SPEEDS.map(([k, t]) => h('option', { value: k, selected: k === st.speed }, t)));
  const panel = h('div', { class: 'at-panel', id: 'atPanel', role: 'status', 'aria-live': 'polite' }, h('div', { class: 'at-head' }, h('span', { class: 'at-chip' }, '自動説明'), elPos, elTitle), elText, h('div', { class: 'at-bar' }, elBar),
    h('div', { class: 'at-ctl' }, h('button', { id: 'atPrev', title: '前の場面へ（←）', onClick: () => go(st.i - 1) }, '‹ 前'), bPause, h('button', { id: 'atNext', title: '次の場面へ（→）', onClick: () => go(st.i + 1) }, '次 ›'), h('span', { class: 'sp' }), selSpeed, 'speechSynthesis' in globalThis ? bVoice : null, h('button', { id: 'atStop', title: '終わって、元の状態に戻す（Esc）', onClick: () => stop() }, '✕ 終わる')));
  const ring = h('div', { class: 'at-ring', id: 'atRing' }); const cursor = h('div', { class: 'at-cursor', id: 'atCursor', html: '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 2l7.5 18 2.4-7.2L20 10.5z" fill="#fff" stroke="#14181f" stroke-width="1.6" stroke-linejoin="round"/></svg>' });
  panel.addEventListener('click', e => e.target.closest?.('button')?.blur());
  document.body.append(ring, cursor, panel); st.panel = panel;
  const factor = () => (SPEEDS.find(s => s[0] === st.speed)?.[2] ?? 1) * st.timeScale;
  // --- 読み上げ ---
  const stopSpeak = () => { st.speaking = false; try { globalThis.speechSynthesis?.cancel(); } catch { } };
  const speak = text => { stopSpeak(); if (!st.voice || !('speechSynthesis' in globalThis) || !text) return; try { const u = new SpeechSynthesisUtterance(text); u.lang = 'ja-JP'; u.rate = st.speed === 'fast' ? 1.25 : st.speed === 'slow' ? 0.9 : 1.05; st.speaking = true; const tk = st.token; u.onend = u.onerror = () => { if (tk === st.token) st.speaking = false; }; globalThis.speechSynthesis.speak(u); } catch { st.speaking = false; } };
  // --- 枠とカーソル ---
  let spotEl = null, spotDim = true, spotTop = null;
  const placeRing = () => { const e = spotEl; if (!e || !visible(e)) { ring.classList.remove('on'); return; } const r = e.getBoundingClientRect(); const pad = 6; let x = Math.max(2, r.left - pad), y = Math.max(2, r.top - pad), x2 = Math.min(innerWidth - 2, r.right + pad), y2 = Math.min(innerHeight - 2, r.bottom + pad); const mb = e.closest('.modal-body'); if (mb) { const b = mb.getBoundingClientRect(); x = Math.max(x, b.left + 2); y = Math.max(y, b.top + 2); x2 = Math.min(x2, b.right - 2); y2 = Math.min(y2, b.bottom - 2); } const w = x2 - x, hh = y2 - y; if (w < 8 || hh < 8) { ring.classList.remove('on'); return; }
    Object.assign(ring.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px' }); ring.classList.add('on'); ring.classList.toggle('dim', spotDim && w * hh < innerWidth * innerHeight * 0.3);
    // 札が、いま示している場所に重ならないようにする（下にあるものを示すときは、札を上へ）
    const ph = panel.offsetHeight + 28; panel.classList.toggle('top', spotTop ?? (r.bottom > innerHeight - ph && r.top > ph * 0.6 && r.height < innerHeight * 0.5)); };
  const reveal = el => { if (!el) return; const tab = el.closest?.('.rpanel')?.dataset.panel; if (tab) { const b = q(`.rtab[data-tab="${tab}"]`); if (b && !b.classList.contains('on')) b.click(); } const pane = el.closest?.('[id^="pane"]'); const sh = app.shell; if (sh && pane && /^pane[1-5]$/.test(pane.id)) { c.toApp(); const n = +pane.id.slice(4); if (sh.step !== n) { sh.unlockFor(); sh.maxStep = Math.max(sh.maxStep, n); sh.goStep(n); } }
    const body = el.closest?.('.modal-body'); if (body) { const br = body.getBoundingClientRect(), er = el.getBoundingClientRect(); const low = Math.min(br.bottom, innerHeight - panel.offsetHeight - 30) - 4; if (er.top >= br.top + 4 && er.bottom <= low) return; const top = Math.max(0, Math.min(body.scrollHeight - body.clientHeight, body.scrollTop + er.top - br.top - 44)); try { body.scrollTo({ top, behavior: factor() < 0.3 ? 'instant' : 'smooth' }); } catch { body.scrollTop = top; } } else if (!el.closest?.('.modal')) { try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { } } };
  // --- 場面から使う道具 ---
  const alive = tk => tk === st.token && app.autoTour === st; const Stop = Symbol('stop');
  const c = { app, v, st,
    // 場面の準備の中の待ち。一時停止の間も進める（止まるのは「次の場面へ移る時計」だけ。止めたまま「次」を押しても、その場面の画面は開く）
    wait: ms => new Promise((res, rej) => { const tk = st.token; const end = performance.now() + ms * factor(); const tick = () => { if (!alive(tk)) return rej(Stop); if (performance.now() >= end) res(); else setTimeout(tick, 40); }; tick(); }),
    waitFor: async (sel, ms = 8000) => { const tk = st.token; const t0 = performance.now(); while (performance.now() - t0 < ms) { if (!alive(tk)) throw Stop; const e = [...document.querySelectorAll(sel)].find(visible); if (e) return e; await new Promise(r => setTimeout(r, 60)); } st.log.push('見つからない: ' + sel); return null; },
    // top: 札を上に出すかどうかを場面が決める（v3 のシートは画面の下に出るので、札は上）。決めなければ、示す場所から自動で決める
    spot: (sel, { dim = true, top = null } = {}) => { spotEl = typeof sel === 'string' ? [...document.querySelectorAll(sel)].reverse().find(visible) || q(sel) : sel; spotDim = dim; spotTop = spotEl ? top : null; if (spotEl) reveal(spotEl); else panel.classList.remove('top'); placeRing(); },
    // soft: 見えていなくても記録に残さない（役割や画面によって出ないボタンを、あれば指す）
    point: async (sel, { soft = false } = {}) => { const el = typeof sel === 'string' ? q(sel) : sel; const nm = typeof sel === 'string' ? sel : (sel?.textContent || '').trim().slice(0, 20); if (!el) { if (!soft) st.log.push('見つからない: ' + nm); return null; } reveal(el); await new Promise(r => requestAnimationFrame(r)); if (!visible(el)) { if (!soft) st.log.push('見えない: ' + nm); return null; } c.spot(sel); const r = el.getBoundingClientRect(); cursor.classList.add('on'); cursor.style.left = (r.left + r.width / 2) + 'px'; cursor.style.top = (r.top + r.height / 2) + 'px'; await c.wait(950); cursor.classList.add('click'); await c.wait(450); cursor.classList.remove('click'); return el; },
    click: sel => { const el = q(sel); if (el) el.click(); else st.log.push('押せない: ' + sel); cursor.classList.remove('on'); },
    count: sel => document.querySelectorAll(sel).length,
    hideCursor: () => cursor.classList.remove('on', 'click'),
    has: (sel, text) => [...document.querySelectorAll(sel)].some(e => visible(e) && e.textContent.includes(text)),
    byText: (sel, re) => [...document.querySelectorAll(sel)].reverse().find(e => visible(e) && re.test(e.textContent.trim())) || null,
    toast: () => [...document.querySelectorAll('.toast-host .toast')].filter(visible).pop() || null,
    first: () => app.model.instances[0] || null,
    selMark: () => app.model.getInstance?.(app.selection)?.mark || '',
    // 役割を切り替える（説明の間の仮の保存先の中だけ。終わると元の利用者に戻る）
    role: async org => { if (app.role() === org) return true; const u = (app.store.d?.users || DEMO_USERS).find(x => x.org === org); if (!u) { st.log.push('役割を切り替えられない: ' + org); return false; } try { await app.switchUser(u); } catch (e) { st.log.push('役割: ' + (e?.message || e)); } return app.role() === org; },
    // サンプルの配管サポート一式（門型架台 2 台・ブラケット・吊り金具）
    loadDemo: () => { app.freshModel(); app.loadDemo(); app.selection = null; app.refreshAll(); app.viewer.fit(); const sh = app.shell; if (sh) { sh.unlockFor(); sh.goStep(4); } },
    ensureDemo: () => { if (app.model === st.saved.model || !app.model.instances.some(i => app.model.familyOf(i)?.id === 'portal_frame')) c.loadDemo(); },
    // 消す前の確認を見せるための案件を、仮の保存先に 1 件入れる（本物の保存先には入らない）
    seedProject: async () => { const name = '説明用の案件（サンプル）'; try { await app.store.saveProject({ ...clone(app.projectData()), id: 'P_autotour', name }); } catch (e) { st.log.push('説明用の案件: ' + (e?.message || e)); } return name; },
    // v3: 入口の画面が出ていたら 3D へ。利益のつまみを決まった値にする
    v3in: () => { if (app.v3 && q('.v3-entry')) app.v3.hideEntry?.(); },
    setMargin: m => { if (!app.v3 || m == null) return; const s = q('#v3Sheet input[data-k="margin"]'); if (s) { if (+s.value !== m) { s.value = m; s.dispatchEvent(new Event('input', { bubbles: true })); } } else if (app.v3.margin !== m) { app.v3.margin = m; try { localStorage.setItem('anglex.v3.margin', m); } catch { } } },
    closeModals: () => { app.v3?.closeSheet?.(true); document.querySelectorAll('.v3-pop').forEach(e => e.remove()); for (let k = 0; k < 6; k++) { const b = [...document.querySelectorAll('.modal-back')].pop(); if (!b) break; const x = b.querySelector('.modal-head .icon-btn'); if (x) x.click(); if (b.isConnected) b.remove(); } },
    toApp: () => { const sh = app.shell; if (sh && sh.view !== 'app') sh.showView('app'); },
    to3d: () => { if (app.v3) { c.v3in(); return; } const sh = app.shell; if (sh) { c.toApp(); sh.unlockFor(); if (sh.step !== 4 && app.model.instances.length) sh.goStep(4); } else { const b = q('.rtab[data-tab="home"]'); if (b && !b.classList.contains('on')) b.click(); if (q('#stage')?.classList.contains('show-2d')) app.setView('3d'); } },
    pump: () => app.model.instances.find(i => app.model.familyOf(i)?.id === 'pump_unit') || null,
    loadPump: () => { app.freshModel(); app.loadPumpUnit(); app.selection = null; app.refreshAll(); app.viewer.fit(); const sh = app.shell; if (sh) { sh.unlockFor(); sh.goStep(4); } },
    ensurePump: () => { if (!c.pump() || app.model === st.saved.model) c.loadPump(); },
    ensureModel: () => { if (!app.model.instances.length || app.model === st.saved.model) c.loadPump(); },
    emptyIfPump: () => { if (app.model !== st.saved.model) { app.freshModel(); app.selection = null; app.refreshAll(); } const sh = app.shell; if (sh) { c.toApp(); sh.goStep(1); } },
    setH1: v => { const inst = c.pump(); if (!inst || app.model === st.saved.model) return; const fam = app.model.familyOf(inst); const cur = inst.params?.H1 ?? app.model.getType?.(inst.typeId)?.params?.H1 ?? fam?.params?.find(p => p.key === 'H1')?.default; if (cur === v) return; app.model.updateInstance(inst.id, { params: { H1: v } }); app.rebuildInstance(inst); app.refreshProps(); app.viewer.invalidate(2); },
    rotate: on => { const ctl = app.viewer.controls; clearTimeout(app.viewer._ttT); ctl.autoRotate = !!on; if (on) ctl.autoRotateSpeed = ctl.autoRotateSpeed || 1.2; clearInterval(st.rot); if (on) st.rot = setInterval(() => { if (!st.paused) app.viewer.invalidate(2); }, 60); else st.rot = null; },
    maxRatio: () => { const t = q('#stMax')?.textContent?.trim(); return t && /\d/.test(t) ? t : '—'; },
    ensureCompare: async (withPoint = false) => { c.ensurePump(); c.to3d(); if (q('#ccBox')) return; c.closeModals(); c.click('#btnStrength'); await c.waitFor('#stCmp'); if (withPoint) await c.point('#stCmp'); c.click('#stCmp'); await c.waitFor('#ccChecks'); },
  };
  // --- 進行 ---
  // before が真のときは、場面の準備（カーソルが動いて機能が開く）の前に出す文。pre があればそれを使う
  const render = (sc, before = false) => { elPos.textContent = `${st.i + 1} / ${st.scenes.length}`; elTitle.textContent = sc.t; const src = before && sc.pre ? sc.pre : sc.text; let tx = ''; try { tx = typeof src === 'function' ? src(c) : src; } catch { tx = ''; } elText.textContent = tx; panel.dataset.scene = sc.id; return tx; };
  const setPaused = p => { st.paused = !!p; bPause.textContent = st.paused ? '▶ 再開' : '⏸ 一時停止'; bPause.classList.toggle('on', st.paused); panel.dataset.paused = st.paused ? '1' : '0'; try { if (st.paused) globalThis.speechSynthesis?.pause(); else globalThis.speechSynthesis?.resume(); } catch { } };
  const leave = () => { const sc = st.scenes[st.i]; if (sc?.leave) { try { sc.leave(c); } catch (e) { console.warn('autoTour leave', e); } } };
  async function go(i) {
    if (st.done) return; if (i < 0) i = 0; if (i >= st.scenes.length) { if (st.loop) i = 0; else return stop(); }
    leave(); const tk = ++st.token; st.i = i; const sc = st.scenes[i]; st.elapsed = 0; st.total = sc.dur; st.busy = true; stopSpeak(); cursor.classList.remove('on', 'click'); if (!sc.keep) c.closeModals(); spotEl = null; placeRing(); panel.classList.remove('top'); render(sc, true); elBar.style.width = '0%';
    document.querySelectorAll('.toast-host .toast').forEach(x => x.remove()); /* 前の場面の知らせを残さない（この場面で出る知らせだけを見せる） */
    try { if (sc.role && app.role() !== sc.role) await c.role(sc.role); /* 設計の役割で見せる場面は、先に役割を戻す */ if (sc.run) await sc.run(c); } catch (e) { if (e !== Stop) { console.warn('autoTour', sc.id, e); st.log.push(`${sc.id}: ${e?.message || e}`); } }
    if (!alive(tk)) return; const tx = render(sc); st.busy = false; st.elapsed = 0; speak(tx); st.onScene?.(sc);
  }
  let last = performance.now();
  const frame = () => { if (app.autoTour !== st) return; const now = performance.now(); const dt = Math.min(200, now - last); last = now; placeRing();
    if (!st.paused && !st.busy && st.i >= 0) { st.elapsed += dt; const total = st.total * factor(); elBar.style.width = Math.min(100, st.elapsed / total * 100) + '%'; if (st.elapsed >= total && !(st.voice && st.speaking && st.elapsed < total * 3)) go(st.i + 1); }
    st.raf = requestAnimationFrame(frame); };
  // 見えていないタブでは requestAnimationFrame が止まるので、タイマーでも進める
  st.iv = setInterval(() => { if (document.hidden) { cancelAnimationFrame(st.raf); frame(); } }, 500);
  const onKey = e => { if (app.autoTour !== st) return; if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); } else if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); setPaused(!st.paused); } else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); go(st.i + 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); go(st.i - 1); } };
  document.addEventListener('keydown', onKey, true);
  // --- 終わる: 画面の部品を外し、始める前のモデルと案件に戻す ---
  async function stop() {
    if (st.done) return; st.done = true; leave(); st.token++; stopSpeak(); clearInterval(st.iv); clearInterval(st.rot); cancelAnimationFrame(st.raf); document.removeEventListener('keydown', onKey, true); c.closeModals(); panel.remove(); ring.remove(); cursor.remove(); document.body.classList.remove('at-on');
    const s = st.saved; try { c.setMargin(s.margin); app.v3?.closeSheet?.(true); app.viewer.controls.autoRotate = !!s.turntable; app.store = s.store; /* 利用者と役割も、本物の保存先のものに戻る */ app.renderUser?.(); if (app.v3) document.body.dataset.v3role = app.role(); app.resetTransient?.(); if (s.refs) app.refObjects = s.refs; app.model = s.model; app.project = s.project; app.selection = null; app.currentEstimateId = s.estimateId; app.refreshAll(); app.viewer.fit();
      const sh = app.shell; if (sh) { sh.maxStep = s.maxStep || 1; sh.unlockFor(); if (s.view && s.view !== 'app') sh.showView(s.view); else { sh.showView('app'); sh.goStep(Math.min(s.step || 1, sh.maxStep)); } } else if (s.tab) { const b = q(`.rtab[data-tab="${s.tab}"]`); if (b && !b.classList.contains('on')) b.click(); }
      if (s.selection && app.model.getInstance(s.selection)) app.select(s.selection); if (app.v3) { if (s.entryView) app.v3.showEntry?.(s.entryView); else c.v3in(); } } catch (e) { console.warn('autoTour restore', e); }
    app.autoTour = null; toast('自動説明を終わりました。始める前の状態に戻しました', 'ok'); st.onStop?.();
  }
  st.go = go; st.stop = stop; st.setPaused = setPaused; st.ctx = c;
  c.closeModals(); if (app.shell && app.shell.view !== 'app') app.shell.showView('app');
  st.raf = requestAnimationFrame(frame); go(Math.max(0, Math.min(from, scenes.length - 1)));
  return st;
}
export function stopAutoTour(app) { return app.autoTour?.stop(); }
