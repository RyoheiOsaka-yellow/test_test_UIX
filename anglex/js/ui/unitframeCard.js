// 読み込み結果の画面に出す「ユニット架台として組み立てる」の欄。
// 読んだ値（全長・スパン・奥行・高さ・鋼材）を見せ、仮の値には印を付け、その場で直してから 1 台の架台として 3D に置く。
import { h, toast } from './common.js';
import { familyById } from '../bim/families.js';
import { resolveParams } from '../bim/params.js';
import { viewSvg } from './miniDrawing.js';
import { steelName, namingOf, mergeAlias, aliasDiff } from '../core/naming.js';
import { settingsOf } from '../bim/strength.js';
import { weldNoteMessage, weldNoteMark } from '../import/weldnote.js';

let cssDone = false;
function css() { if (cssDone) return; cssDone = true; const st = document.createElement('style'); st.textContent = `
.uf-card{border:1.5px solid var(--accent,#2f6f5e);border-radius:10px;padding:12px 14px;margin:0 0 14px;background:var(--panel,#fff)}
.uf-card h3{margin:0 0 4px;font-size:15px}.uf-lead{margin:0 0 8px;font-size:13px;color:var(--muted,#5b6470)}
.uf-warn{background:#fff6e0;border:1px solid #e2b54a;border-radius:8px;padding:8px 10px;margin:0 0 10px;font-size:13px;line-height:1.6;color:#5a4300}
.uf-warn b{display:block;margin-bottom:2px}.uf-warn ul{margin:2px 0 0 18px;padding:0}
.uf-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:12px;align-items:start}
@media (max-width:900px){.uf-grid{grid-template-columns:1fr}}
.uf-fields{display:grid;grid-template-columns:auto minmax(70px,110px) auto;gap:6px 8px;align-items:center;font-size:13px}
.uf-fields input{width:100%;font-size:14px;padding:4px 6px;border:1px solid var(--line,#cfd5dc);border-radius:6px;text-align:right}
.uf-src{font-size:11px;padding:1px 7px;border-radius:999px;white-space:nowrap;background:#e6f2ec;color:#1f5a48}.uf-src.t{background:#fde9c8;color:#7a4a00;font-weight:600}
.uf-steel{margin:10px 0 0;font-size:12.5px;line-height:1.7}.uf-steel ul{margin:2px 0 6px 18px;padding:0}
.uf-views{display:grid;grid-template-columns:1fr 1fr;gap:8px}.uf-views>div{border:1px solid var(--line,#dfe3e8);border-radius:8px;background:#fff;min-width:0}.uf-views svg{display:block;width:100%;height:auto}
.uf-views .wide{grid-column:1 / -1}
.uf-marks{margin:8px 0 0;font-size:12.5px;line-height:1.7;border-top:1px dashed var(--line,#dfe3e8);padding-top:8px}.uf-marks table{border-collapse:collapse;margin:4px 0}.uf-marks td{padding:1px 10px 1px 0}.uf-marks label{display:flex;gap:6px;align-items:center;margin-top:2px}
.uf-foot{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:10px}.uf-foot .muted{font-size:12px}
`; document.head.append(st); }

// 架台としては読めなかった図面でも、記号表（記号 | 鋼材名）があれば、この案件の読み替えに足せるようにする
const MARK_LABEL = { new: ['読み替えに足します', ''], same: ['今の読み替えと同じ', ''], conflict: ['今の読み替えと違います', ' t'] };
export function markCard(app, table) { css(); const nm = namingOf(app.project); const marks = aliasDiff(table || [], nm); if (!marks.length) return null; const need = marks.filter(m => m.status !== 'same');
  const btn = need.length ? h('button', { class: 'btn primary', id: 'mkAdd', onClick: () => { const n = mergeAlias(app.project, marks); app.scheduleAutosave?.(); toast(`記号 ${n} 件を、この案件の読み替えに足しました`, 'ok'); btn.disabled = true; btn.textContent = '足しました'; card.querySelectorAll('tr[data-status]').forEach(tr => { if (tr.dataset.status !== 'same') { tr.dataset.status = 'same'; const sp = tr.querySelector('.uf-src'); sp.className = 'uf-src'; sp.textContent = '足しました'; } }); } }, `この案件の読み替えに ${need.length} 件を足す`) : null;
  const card = h('div', { class: 'uf-card', id: 'markCard' }, h('h3', {}, `図面の記号表が読めました（${marks.length} 行）`), h('p', { class: 'uf-lead' }, '図面の「記号 | 鋼材名」の表です。読み替えに足すと、チャットや部材の指定で、この記号をそのまま使えます（「表記の決まり」でいつでも直せます）。'),
    h('div', { class: 'uf-marks', style: { borderTop: 'none', paddingTop: 0, marginTop: 0 } }, h('table', {}, marks.map(m => h('tr', { 'data-mark': m.mark, 'data-status': m.status }, h('td', {}, h('b', {}, m.mark)), h('td', {}, '= ' + steelName(m.spec, nm)), h('td', {}, h('span', { class: 'uf-src' + MARK_LABEL[m.status][1] }, MARK_LABEL[m.status][0]), m.status === 'conflict' && m.cur ? ` 今は ${steelName(m.cur, nm)}` : ''))))),
    h('div', { class: 'uf-foot' }, btn || h('span', { class: 'muted' }, '記号はすべて、今の読み替えと同じです'))); return card; }

const FIELDS = [['L', '全長 L（柱の芯々）'], ['bays', 'スパンの数'], ['D1', '奥の奥行 D1（上段）'], ['D2', '手前の奥行 D2（中段。0 = 1 段）'], ['H1', '上段の高さ H1'], ['H2', '中段の高さ H2']];
const STEEL = [['colSpec', '柱・土台'], ['beamSpec', '桁'], ['subSpec', '小梁・ポンプ受け'], ['supSpec', '配管受け']];

export function unitPartsOf(params) { const fam = familyById('pump_unit'); return fam.parts(resolveParams(fam.params, params)); }

// 架台 1 台を 3D に置く。仮の値があれば「要判断」にして、何が仮かを金具に残す
export function placeUnit(app, unit, params, name) {
  const nm = namingOf(app.project); const t = app.model.addType('pump_unit', `ポンプユニット架台 ${Math.round(params.L)}×${Math.round(params.D1 + params.D2)}×${Math.round(params.H1)}`, { ...params });
  const x = app.model.instances.reduce((mx, i) => Math.max(mx, (i.pos?.[0] || 0) + 1200), 0); const inst = app.model.addInstance(t.id, { pos: [x ? x + params.L / 2 : 0, 0, 0], level: 'L0' });
  // 図面の記号表を、この案件の読み替えに足す。アンカーが接着系（ケミカル）なら、強度計算の条件にも入れる
  let added = 0; if (unit?.marks?.length && unit.addMarks !== false) { try { added = mergeAlias(app.project, unit.marks); } catch (e) { console.warn('alias', e); } }
  let anchorSet = false; if (unit?.anchor?.type === 'chemical') { const s = settingsOf(app.project); const key = params.anchorM || unit.anchor.M; const emb = unit.anchor.embed; if (s.anchorType !== 'chemical' || (emb && key && s.anchorEmbedChem?.[key] !== emb)) { app.project.strength = { ...(app.project.strength || {}), anchorType: 'chemical', ...(emb && key ? { anchorEmbedChem: { ...(app.project.strength?.anchorEmbedChem || {}), [key]: emb } } : {}) }; anchorSet = true; } }
  const tentAll = (unit?.tentative || []).filter(k => unit.src[k] === '仮の値'); const tent = tentAll.filter(k => !/^pipes/.test(k)); /* 配管は参考。段の割り当てが仮なだけなら「推論」のまま */ inst.status = tent.length ? 'review' : 'inferred'; inst.name = `読込: ${name || 'ユニット架台'}`; inst.source = 'import'; inst.importRef = 'UNIT';
  const label = { H1: '上段の高さ', H2: '中段の高さ', D1: '奥の奥行', D2: '手前の奥行', bays: 'スパンの数', pipesTop: '上段の配管', pipesMid: '中段の配管', finish: '仕上げ', colSpec: '柱の鋼材', beamSpec: '桁の鋼材', subSpec: '小梁の鋼材', supSpec: '配管受けの鋼材' };
  inst.reviewReasons = [...tent.map(k => `${label[k] || k} は仮の値（図面から読めなかった）→ 確かめる`), ...(unit?.reasons || [])].slice(0, 8); void nm; void label.pipesTop; { const wk = weldNoteMark(unit?.weldNote, name); if (wk) inst.weldNote = wk; } /* 図面に溶接の指示がない → 確認リストに 1 行 */ inst._added = { alias: added, anchor: anchorSet, weld: !!inst.weldNote }; if (added || anchorSet) app.scheduleAutosave?.(); return inst;
}

export function unitCard(app, unit, { name, onPlaced } = {}) {
  css(); const nm = namingOf(app.project); const p = { ...unit.params }; const src = { ...unit.src };
  const views = h('div', { class: 'uf-views' }); const draw = () => { let parts; try { parts = unitPartsOf(p); } catch (e) { views.textContent = '形を作れません: ' + e.message; return; } views.innerHTML = `<div class="wide" data-view="front">${viewSvg(parts, { view: 'front', width: 560, height: 250, title: '正面（長手）', pipes: false })}</div><div data-view="plan">${viewSvg(parts, { view: 'plan', width: 300, height: 220, title: '平面', pipes: false, dims: true })}</div><div data-view="side">${viewSvg(parts, { view: 'side', width: 300, height: 220, title: '側面', pipes: false, dims: true })}</div>`; };
  const fields = h('div', { class: 'uf-fields', id: 'ufFields' }); const tags = {};
  for (const [k, label] of FIELDS) { const inp = h('input', { type: 'number', inputmode: 'decimal', value: p[k], 'data-k': k, step: k === 'bays' ? 1 : 10, min: k === 'bays' ? 1 : k === 'D2' ? 0 : 100 }); const tag = h('span', { class: 'uf-src' + (src[k] === '仮の値' ? ' t' : ''), 'data-src': k }, src[k] || '図面から'); tags[k] = tag;
    inp.addEventListener('change', () => { const v = parseFloat(inp.value); if (!isFinite(v) || v < 0 || (v === 0 && k !== 'D2')) { inp.value = p[k]; return; } p[k] = k === 'bays' ? Math.max(1, Math.round(v)) : v; src[k] = '手で入力'; tag.textContent = '手で入力'; tag.classList.remove('t'); warn(); draw(); });
    fields.append(h('label', {}, label), inp, tag); }
  const steel = h('div', { class: 'uf-steel' }, h('b', {}, '鋼材'), h('ul', {}, STEEL.map(([k, label]) => h('li', { 'data-steel': k }, `${label}: ${steelName(p[k], nm)} `, h('span', { class: 'uf-src' + (src[k] === '仮の値' ? ' t' : '') }, src[k] === '仮の値' ? '仮の値' : /鋼材表/.test(src[k] || '') ? '鋼材表から' : '記号を読み替え')))),
    p.pipesTop || p.pipesMid ? h('div', { 'data-k': 'pipes' }, h('b', {}, '配管: '), `上段 ${p.pipesTop || '—'}　/　中段 ${p.pipesMid || '—'} `, h('span', { class: 'uf-src t' }, '段の割り当ては仮')) : h('div', { 'data-k': 'pipes' }, h('b', {}, '配管: '), '載せていません（置いたあとで足せます）'));
  const warnBox = h('div', { id: 'ufWarn' }); const warn = () => { const tent = Object.keys(src).filter(k => src[k] === '仮の値'); const hT = tent.includes('H1') || tent.includes('H2'); const hard = tent.filter(k => !/^pipes/.test(k)); warnBox.innerHTML = ''; if (!tent.length) return;
    warnBox.append(h('div', { class: 'uf-warn', 'data-plan-only': unit.planOnly ? '1' : '0' }, h('b', {}, unit.planOnly && hT ? '平面図だけの図面です。高さは仮の値で組み立てます' : hard.length ? '図面から読めなかった値があります（仮の値で組み立てます）' : '寸法と鋼材は図面から読めました。配管の段の割り当てだけ、仮に決めています'),
      unit.planOnly && hT ? '平面図からは、全長・スパン・奥行・鋼材までは読めます。高さ（上段・中段）は平面図に書いていないので、仮の値を入れています。高さを直すか、立面（矢視・側面図）の図面もいっしょに読み込むと、高さも図面の値になります。' : null,
      h('ul', {}, (unit.reasons || []).map(r => h('li', {}, r))), hard.length ? '仮の値のまま置いた架台は「要判断」の印が付き、見積に進む前に確かめる一覧に出ます。' : '配管そのものは参考の形で、重さ・金額には入りません（U ボルトは入ります）。置いたあとで直せます。')); };
  // 図面の記号表と、アンカーの種類
  const marks = aliasDiff(unit.marks || [], nm); const need = marks.filter(m => m.status !== 'same'); const addChk = h('input', { type: 'checkbox', id: 'ufAddMarks', checked: true });
  const ML = { new: ['読み替えに足します', ''], same: ['今の読み替えと同じ', ''], conflict: ['今の読み替えと違います', ' t'] };
  const marksBox = marks.length ? h('div', { class: 'uf-marks', id: 'ufMarks' }, h('b', {}, `図面の記号表（${marks.length} 行）`), h('table', {}, marks.map(m => h('tr', { 'data-mark': m.mark, 'data-status': m.status }, h('td', {}, h('b', {}, m.mark)), h('td', {}, '= ' + steelName(m.spec, nm)), h('td', {}, h('span', { class: 'uf-src' + ML[m.status][1] }, ML[m.status][0]), m.status === 'conflict' && m.cur ? ` 今は ${steelName(m.cur, nm)}。この図面は表の値で読みました` : '')))),
    need.length ? h('label', {}, addChk, `置くときに、この案件の「表記の決まり」の読み替えに ${need.length} 件を足す`) : h('div', { class: 'muted' }, '記号はすべて、今の読み替えと同じです')) : null;
  const anchorBox = unit.anchor?.type === 'chemical' ? h('div', { class: 'uf-marks', id: 'ufAnchor' }, h('b', {}, 'アンカー: '), `${p.anchorM || unit.anchor.M || ''} 接着系（ケミカル）${unit.anchor.embed ? `、埋込み ${unit.anchor.embed} mm` : ''}。置くときに、強度計算の条件（アンカーの種類${unit.anchor.embed ? '・埋込み長さ' : ''}）にも入れます`) : null;
  // 溶接: 図面に脚長が 1 つだけ読めたら、その脚長で組む。指示がなければ標準の値（仮）で組み、確認リストに入れる
  const wn = unit.weldNote || null; const wm = wn ? weldNoteMessage(wn, { def: p.weldSize || 6 }) : null; if (wn?.status === 'found' && wn.size) { p.weldSize = wn.size; src.weldSize = '図面から'; }
  const weldBox = !wm ? null : h('div', { class: 'uf-marks', id: 'ufWeld', 'data-weld': wn.status }, h('b', {}, '溶接: '), wn.status === 'found' ? (wn.size ? `図面の指示から、脚長 ${wn.size} mm で組みます（溶接ごとの違いは、置いたあとで直せます）` : wn.sizes.length ? `図面に指示があります（脚長 ${wn.sizes.join('・')} mm）。脚長が 1 つに決まらないので、標準の ${p.weldSize || 6} mm で組みます。置いたあとで、溶接ごとに直してください` : `図面に指示があります（脚長は読めませんでした）。標準の ${p.weldSize || 6} mm で組みます`) : h('span', {}, h('span', { class: 'uf-src t' }, wm.short), ` 脚長 ${p.weldSize || 6} mm（標準の値）で仮に組みます。置いた架台の確認リストに「溶接の指示」が入ります`));
  const btn = h('button', { class: 'btn primary', id: 'ufPlace', onClick: () => { const u = { ...unit, src, tentative: Object.keys(src).filter(k => src[k] === '仮の値'), addMarks: addChk.checked }; const inst = placeUnit(app, u, p, name); const ad = inst._added || {}; toast(`架台 1 台を 3D に置きました${inst.status === 'review' ? '（仮の値あり: 要判断）' : ''}${ad.alias ? `。記号 ${ad.alias} 件を読み替えに足しました` : ''}${ad.anchor ? '。アンカーを接着系にしました' : ''}${ad.weld ? '。溶接の指示は確認リストに入れました' : ''}`, 'ok', 5000); onPlaced?.(inst); } }, '架台 1 台として 3D に組み立てる');
  const card = h('div', { class: 'uf-card', id: 'unitCard', 'data-status': unit.status }, h('h3', {}, unit.single ? 'この図面は、ユニット架台（1 段）として読めました' : 'この図面は、ユニット架台として読めました'),
    h('p', { class: 'uf-lead' }, `読んだ図: ${[...unit.views.plans, ...unit.views.elevs].join('・') || '—'}。部材をばらで並べるのではなく、1 台の架台として組み立てます。値は置く前に直せます。`), warnBox,
    h('div', { class: 'uf-grid' }, h('div', {}, fields, steel, marksBox, anchorBox, weldBox), views),
    h('div', { class: 'uf-foot' }, btn, h('span', { class: 'muted' }, '下の「部材ごとの一覧」は、部材をばらで置きたいときだけ使います。')));
  warn(); draw(); return card;
}
