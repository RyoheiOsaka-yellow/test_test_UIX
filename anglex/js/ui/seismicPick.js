// 耐震クラスから鋼材を選ぶ（画面と書き出し）。探し方は js/bim/seismicPick.js。
// 金具ごとに、耐震クラス S・A・B で強度計算が通るいちばん軽い断面を並べる。選ぶと、その金具の鋼材が変わる（元に戻せる）。
import { h, modal, toast, csv, download } from './common.js';
import { analyzeParts, khOf, settingsOf } from '../bim/strength.js';
import { strengthCtx, setStrengthCond } from './strength.js';
import { costParts } from '../bim/cost.js';
import { downloadPdf } from './pdfgen.js';
import { SEIS_CLASSES, FLOOR_LABEL, SEIS_SOURCE, floorClassOf, upperStoreys, ksOf, pickPlan, PICK_HEAD, pickTable, pickStatusText } from '../bim/seismicPick.js';

const CSS = `
.modal.seispick .modal-body{min-width:min(1120px,94vw)}
.sp-top{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:flex-end;margin-bottom:8px}.sp-top label{display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:#55554d}
.sp-top select,.sp-top input[type=number]{height:30px;border:1px solid #cfcabd;border-radius:6px;padding:0 8px;font:inherit;background:#fff;min-width:0}.sp-top input[type=number]{width:74px}
.sp-top .chk{flex-direction:row;align-items:center;gap:6px;height:30px;font-size:12px;color:#33332d}
.sp-help{border:1px dashed #cfcabd;border-radius:8px;padding:6px 10px;display:flex;flex-wrap:wrap;gap:6px 10px;align-items:flex-end;background:#fbfaf5}.sp-help b{font-size:11.5px;align-self:center}.sp-help .res{font-size:12px;align-self:center;color:#33332d}
.sp-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:8px 0}.sp-card{border:1px solid var(--line-soft,#e5e2d8);border-radius:10px;padding:8px 10px;background:#fff}.sp-card.cur{border-color:#b3562d;box-shadow:0 0 0 1px #b3562d inset}
.sp-card .k{font-size:11px;color:#6b6b63}.sp-card .v{font-size:18px;font-weight:700;font-variant-numeric:tabular-nums}.sp-card .s{font-size:11.5px;color:#55554d;line-height:1.6}.sp-card .btn{margin-top:6px}
.sp-wrap{max-height:52vh;overflow:auto;border:1px solid var(--line-soft,#e5e2d8);border-radius:8px}table.sp-t{border-collapse:collapse;width:100%;font-size:12px}table.sp-t th{position:sticky;top:0;background:#f3f1e9;text-align:left;padding:6px 8px;font-size:11.5px;z-index:1}table.sp-t td{padding:7px 8px;border-top:1px solid #ecebe4;vertical-align:top}
table.sp-t td.cur,table.sp-t th.cur{background:#fff8ee}.sp-now{font-size:11px;color:#6b6b63}.sp-chg{margin:2px 0}.sp-chg b{font-variant-numeric:tabular-nums}.sp-same{color:#6b6b63}
.sp-b{display:inline-block;min-width:30px;text-align:center;font-size:11px;font-weight:700;padding:1px 7px;border-radius:999px;color:#fff}.sp-b.ok{background:#1f7a45}.sp-b.warn{background:#8f6400}.sp-b.ng{background:#b3261e}.sp-b.wait{background:#6b665c}
.sp-note{font-size:11.5px;color:#6b6b63;line-height:1.7;margin-top:8px}.sp-prog{font-size:12px;color:#55554d;margin-left:auto;align-self:center}
@media (max-width:820px){.sp-cards{grid-template-columns:1fr}}`;
let cssDone = false; const css = () => { if (cssDone) return; cssDone = true; document.head.append(h('style', {}, CSS)); };
const rr = v => v == null ? '—' : (Math.round(v * 100) / 100).toFixed(2); const lvl = r => r > 1 ? 'ng' : r >= 0.8 ? 'warn' : 'ok';
const sgn = (v, d = 2) => (v > 0.004 ? '+' : v < -0.004 ? '−' : '±') + Math.abs(v).toFixed(d);
const canEdit = app => !app.role || app.role() === 'A';
let last = null; // この画面で最後に使った条件（開き直しても残す）

export function seisPickOptions(app) { const s = settingsOf(app.project); return { floor: s.floor || 'mid', zone: +s.zone > 0 ? +s.zone : 1, target: 1, allowLighter: false, ...(last || {}) }; }
const condOf = (s, cls, opt) => ({ ...s, seismic: true, seismicClass: cls, floor: opt.floor, zone: opt.zone, khManual: null });

// 1 つの金具の 3 クラス分。荷重のない金具は null
export async function seisPickRow(app, inst, opt, { tick = null } = {}) {
  const fam = app.model.familyOf(inst); const defs = fam.params || []; const base = app.model.resolved(inst); const { s, up, extra, ends } = strengthCtx(app, inst);
  let parts0; try { parts0 = app.instanceParts(inst); } catch { return null; }
  const cost = parts => { try { const c = costParts(parts, app.rates()); return { mass: c.weight.total, price: c.factoryPrice }; } catch { return { mass: 0, price: 0 }; } }; const c0 = cost(parts0);
  const specDefs = defs.filter(d => d.type === 'spec' && base[d.key]); const type = app.model.getType(inst.typeId);
  const row = { inst, instId: inst.id, mark: inst.mark, name: type?.name || fam.label || fam.id, specs: specDefs.map(d => [d.label, base[d.key]]), adjustable: specDefs.length > 0, cells: {} };
  for (const cls of SEIS_CLASSES) { const sc = condOf(s, cls, opt); const an = parts => analyzeParts(parts, sc, { up, extra, ends });
    const t0 = performance.now(); let now; try { now = an(parts0); } catch (e) { now = { error: e.message, ratio: 0, items: [] }; } const dt = performance.now() - t0; if (now.empty) return null;
    const pick = await pickPlan({ defs, base, build: ov => app.instanceParts(inst, ov), analyze: an, target: opt.target, allowLighter: opt.allowLighter, maxEval: dt > 150 ? 30 : 60, tick });
    const k = pick.parts && pick.status !== 'error' ? cost(pick.parts) : c0;
    row.cells[cls] = { kh: khOf(sc), ks: ksOf(cls, opt.floor), now: { ratio: now.ratio, worst: now.worst ? `${now.worst.part} ${now.worst.label}` : '' }, pick, final: specDefs.map(d => [d.label, pick.override[d.key] ?? base[d.key]]), dMass: k.mass - c0.mass, dPrice: k.price - c0.price }; const c = row.cells[cls]; c.usable = pick.changes.length > 0 && pick.status !== 'error' && pick.ratio != null && (pick.ok || pick.ratio < now.ratio - 0.005); /* OK にならなくても、検定比が下がるなら「ここまで直す」を選べる */ }
  return row;
}
export async function seisPickRows(app, opt, { onRow = null, alive = () => true } = {}) {
  const rows = []; let n = 0; const tick = async e => { if (!alive()) throw new Error('cancel'); if (e % 2 === 0) await new Promise(r => setTimeout(r)); };
  for (const inst of app.model.instances) { if (!alive()) break; await new Promise(r => setTimeout(r)); let row = null; try { row = await seisPickRow(app, inst, opt, { tick }); } catch (e) { if (e.message === 'cancel') break; console.warn('seismic pick', inst.mark, e); } n++; if (row) rows.push(row); onRow?.(row, n, app.model.instances.length); }
  return rows;
}
export function seisPickSummary(rows) { const out = {}; for (const cls of SEIS_CLASSES) { const cs = rows.map(r => r.cells[cls]).filter(Boolean); out[cls] = { n: cs.length, nowNg: cs.filter(c => c.now.ratio > 1).length, ng: cs.filter(c => !c.pick.ok).length, changed: cs.filter(c => c.usable).length, dMass: cs.filter(c => c.usable).reduce((a, c) => a + c.dMass, 0), dPrice: cs.filter(c => c.usable).reduce((a, c) => a + c.dPrice, 0), kh: cs[0]?.kh ?? null }; } return out; }

// 選んだ断面にする（1 つの金具）
export function applyPick(app, row, cls) { const c = row.cells[cls]; if (!c?.usable) return false; app.model.updateInstance(row.instId, { params: c.pick.override }); app.rebuildInstance?.(app.model.getInstance(row.instId)); return true; }
// 全部の金具を、そのクラスで選んだ断面にする。案件の強度計算の条件も、そのクラス・設置階にそろえる。元に戻すは 1 回で全部戻る（条件は戻らない）
export function applyAllPicks(app, rows, cls, opt) {
  const m = app.model; const list = rows.filter(r => r.cells[cls]?.usable); const was = m._silent;
  if (list.length) { m._snapshot(); m._silent = true; try { for (const r of list) m.updateInstance(r.instId, { params: r.cells[cls].pick.override }); } finally { m._silent = was; } for (const r of list) app.rebuildInstance?.(m.getInstance(r.instId)); }
  setStrengthCond(app, { seismic: true, seismicClass: cls, floor: opt.floor, zone: opt.zone, khManual: null }); app.drawLevels?.(); return list.length;
}

// 書き出し
const NOTES = ['この表は、ANGLEX の強度計算（部材・接合・アンカー）で、検定比が目標以下になる軽い断面を鋼材の系列から探した参考値です。採用の前に、構造の担当者が確認してください。', `設計用水平震度 KH = 設計用標準震度 KS × 地域係数 Z。KS は${SEIS_SOURCE}（耐震クラス S・A・B と設置階で決まる値）。`, '上層階は、2〜6 階建ては最上階、7〜9 階建ては上層 2 層、10〜12 階建ては上層 3 層、13 階建て以上は上層 4 層。中間階は、地階・1 階を除き上層階にあたらない階。', '指針にある「配管の重さから支持材を選ぶ表」は、この版には入っていません。', '鋼材は、同じ種類の系列の中で軽い順に探します。穴が面に入らない断面は選びません。鋼材だけで通らないときは、アンカーの径・本数、ベースプレートの板厚、溶接の脚長、吊ボルトの径も 1 段ずつ上げます。'];
export function exportSeisPickCSV(app, rows, opt) { download(`${app.project?.name || 'ANGLEX'}_耐震クラス別の鋼材選定表.csv`, csv([PICK_HEAD, ...pickTable(rows, opt)]), 'text/csv'); toast('鋼材選定表（CSV）を書き出しました', 'ok'); }
export function seisPickDoc(app, rows, opt) { const sum = seisPickSummary(rows); const body = pickTable(rows, opt);
  return { title: '耐震クラス別の鋼材選定表', subtitle: app.project?.name || '', landscape: true, footer: 'ANGLEX 鋼材選定表（参考値）', meta: [['作成', new Date().toLocaleDateString('ja-JP')], ['金具の数', `${rows.length}`]],
    sections: [{ heading: '条件', kv: [['設置階', FLOOR_LABEL[opt.floor]], ['地域係数 Z', String(opt.zone)], ['目標の検定比', `${rr(opt.target)} 以下`], ['軽い断面', opt.allowLighter ? '軽くできる所は軽くする（強度だけで判断）' : '今の断面より軽くしない'], ...SEIS_CLASSES.map(c => [`耐震クラス ${c}`, `KH = ${rr(sum[c].kh)}　今のまま NG ${sum[c].nowNg} 件 → 選んだあと NG ${sum[c].ng} 件　重さ ${sgn(sum[c].dMass)} kg`])] },
      { heading: '選定表', table: { cols: [{ label: '金具', w: 7 }, { label: 'クラス', w: 5 }, { label: 'KH', w: 5, align: 'right' }, { label: '今の鋼材', w: 22 }, { label: '今の検定比', w: 8, align: 'right' }, { label: '選んだ鋼材・変える所', w: 30 }, { label: '検定比', w: 7, align: 'right' }, { label: '判定', w: 14 }, { label: '決め手', w: 16 }, { label: '重さ kg', w: 8, align: 'right' }], rows: body.map(r => [r[0], r[2], r[4], r[5], `${r[6]} ${r[7]}`, r[9] === '変更なし' ? `変更なし（${r[8]}）` : r[9], r[10], r[11], r[12], r[13]]) } },
      { heading: '前提と出典', text: NOTES.map(t => '・' + t).join('\n') }] }; }
export async function exportSeisPickPDF(app, rows, opt) { try { await downloadPdf(`${app.project?.name || 'ANGLEX'}_耐震クラス別の鋼材選定表.pdf`, seisPickDoc(app, rows, opt)); toast('鋼材選定表（PDF）を書き出しました', 'ok'); } catch (e) { console.warn(e); toast('書き出せませんでした: ' + e.message, 'bad'); } }

// 画面
export function openSeismicPick(app, { onDone = null } = {}) {
  css(); const opt = seisPickOptions(app); const edit = canEdit(app); const showPrice = !app.role || app.role() === 'A'; let rows = []; let token = 0; let busy = false; let closed = false;
  const s0 = () => settingsOf(app.project);
  const floorSel = h('select', { 'data-sp': 'floor' }, ...Object.entries(FLOOR_LABEL).map(([k, v]) => h('option', { value: k, selected: k === opt.floor }, v)));
  const zoneIn = h('input', { type: 'number', 'data-sp': 'zone', min: 0.7, max: 1.2, step: 0.1, value: opt.zone });
  const targetSel = h('select', { 'data-sp': 'target' }, ...[[1, '1.00 以下（OK になればよい）'], [0.9, '0.90 以下（1 割の余裕）'], [0.8, '0.80 以下（2 割の余裕）']].map(([v, t]) => h('option', { value: v, selected: +v === +opt.target }, t)));
  const lightChk = h('input', { type: 'checkbox', 'data-sp': 'lighter', checked: opt.allowLighter });
  const stIn = h('input', { type: 'number', 'data-sp': 'storeys', min: 1, max: 60, step: 1, placeholder: '例 8' }); const lvSel = h('select', { 'data-sp': 'level' }); const helpRes = h('span', { class: 'res', 'data-sp': 'helpres' }, '階数を入れると、設置階の区分を決めます');
  const fillLv = () => { const n = Math.max(1, Math.min(60, Math.floor(+stIn.value) || 0)); const keep = lvSel.value; lvSel.innerHTML = ''; const o = [['PH', '塔屋'], ['R', '屋上']]; for (let f = n; f >= 1; f--) o.push([String(f), `${f} 階`]); o.push(['B', '地階']); for (const [v, t] of o) lvSel.append(h('option', { value: v, selected: v === keep }, t)); };
  const fromHelp = () => { if (!(+stIn.value >= 1)) { helpRes.textContent = '階数を入れると、設置階の区分を決めます'; return; } const fc = floorClassOf(+stIn.value, lvSel.value); const up = upperStoreys(+stIn.value); helpRes.textContent = `→ ${FLOOR_LABEL[fc]}（${Math.floor(+stIn.value)} 階建ての上層階は、上から ${up} 層）`; if (fc !== opt.floor) { opt.floor = fc; floorSel.value = fc; recalc(); } };
  const prog = h('span', { class: 'sp-prog', 'data-sp': 'prog' }); const cards = h('div', { class: 'sp-cards' }); const tb = h('tbody'); const thead = h('thead');
  const curCls = () => { const s = s0(); return s.seismic && (s.khManual == null || s.khManual === '') && s.floor === opt.floor ? s.seismicClass : null; };
  const cellEl = (row, cls) => { const c = row.cells[cls]; if (!c) return h('td', {}, h('span', { class: 'sp-b wait' }, '計算中')); const p = c.pick; const td = h('td', { 'data-cls': cls, 'data-status': p.status, class: curCls() === cls ? 'cur' : '' });
    td.append(h('div', { class: 'sp-now' }, `今のまま: ${rr(c.now.ratio)} `, h('span', { class: 'sp-b ' + (c.now.ratio > 1 ? 'ng' : 'ok') }, c.now.ratio > 1 ? 'NG' : 'OK')));
    if (p.status === 'ok' && !p.changes.length) td.append(h('div', { class: 'sp-chg sp-same' }, '今の断面のままで足ります'));
    else if (p.status === 'error') td.append(h('div', { class: 'sp-chg st-ng' }, `選べませんでした: ${p.error || ''}`));
    else { for (const x of p.changes) td.append(h('div', { class: 'sp-chg', 'data-key': x.key }, `${x.label}: `, h('span', { class: 'sp-same' }, `${x.from} → `), h('b', {}, String(x.to)))); }
    if (p.status !== 'error') td.append(h('div', {}, '検定比 ', h('b', { 'data-sp': 'ratio' }, rr(p.ratio)), ' ', h('span', { class: 'sp-b ' + (p.ok ? lvl(p.ratio) : 'ng') }, p.ok ? 'OK' : 'NG'), p.changes.length ? h('span', { class: 'sp-now' }, `　重さ ${sgn(c.dMass)} kg${showPrice ? `、金額 ${c.dPrice >= 0 ? '+' : '−'}¥${Math.abs(Math.round(c.dPrice)).toLocaleString()}` : ''}`) : null));
    if (!p.ok && p.status !== 'error') td.append(h('div', { class: 'sp-now st-ng' }, p.status === 'other' ? `鋼材を上げても通りません。決め手: ${p.worst}` : `系列のいちばん大きい断面でも足りません。決め手: ${p.worst}`)); else if (p.worst && p.status === 'ok') td.append(h('div', { class: 'sp-now' }, `決め手: ${p.worst}`));
    if (edit && c.usable) td.append(h('button', { class: 'btn sm', 'data-act': 'sp-apply', style: { marginTop: '4px' }, onClick: () => { if (applyPick(app, row, cls)) { toast(`${row.mark}: 耐震クラス ${cls} の断面にしました（元に戻すで取り消せます）`, 'ok'); onDone?.(); recalc(); } } }, p.ok ? 'この断面にする' : 'ここまで直す（まだ NG）'));
    return td; };
  const draw = () => { const cc = curCls(); thead.innerHTML = ''; thead.append(h('tr', {}, h('th', {}, '金具'), h('th', {}, '今の鋼材'), ...SEIS_CLASSES.map(c => h('th', { class: cc === c ? 'cur' : '' }, `耐震クラス ${c}（KS ${rr(ksOf(c, opt.floor))}）${cc === c ? '　いまの条件' : ''}`))));
    tb.innerHTML = ''; for (const row of rows) tb.append(h('tr', { 'data-mark': row.mark }, h('td', {}, h('b', {}, row.mark), h('div', { class: 'sp-now' }, row.name)), h('td', {}, row.specs.length ? row.specs.map(s => h('div', {}, h('span', { class: 'sp-now' }, s[0] + ' '), s[1])) : h('span', { class: 'sp-now' }, '変えられる鋼材なし')), ...SEIS_CLASSES.map(c => cellEl(row, c))));
    if (!rows.length && !busy) tb.append(h('tr', {}, h('td', { colSpan: 5, class: 'sp-now' }, '計算できる支持金具がありません。配管を受ける金具を置くと、ここに並びます。')));
    const sum = seisPickSummary(rows); cards.innerHTML = ''; for (const c of SEIS_CLASSES) { const q = sum[c]; cards.append(h('div', { class: 'sp-card' + (cc === c ? ' cur' : ''), 'data-card': c }, h('div', { class: 'k' }, `耐震クラス ${c}${cc === c ? '（いまの条件）' : ''}`), h('div', { class: 'v' }, `KH ${rr(ksOf(c, opt.floor) * opt.zone)}`),
      h('div', { class: 's', 'data-sp': 'sum' }, busy && !q.n ? '計算中…' : `今のまま NG ${q.nowNg} 件 → 選んだあと NG ${q.ng} 件、変える金具 ${q.changed} 個、重さ ${sgn(q.dMass)} kg${showPrice ? `、金額 ${q.dPrice >= 0 ? '+' : '−'}¥${Math.abs(Math.round(q.dPrice)).toLocaleString()}` : ''}`),
      edit ? h('button', { class: 'btn sm' + (cc === c ? '' : ' primary'), 'data-act': 'sp-all-' + c, disabled: busy || !q.n, title: '全部の金具をこのクラスで選んだ断面にして、強度計算の条件もこのクラス・設置階にします', onClick: () => { const n = applyAllPicks(app, rows, c, opt); toast(`耐震クラス ${c}・${FLOOR_LABEL[opt.floor]}にしました（鋼材を変えた金具 ${n} 個）`, 'ok'); onDone?.(); recalc(); } }, `全部をクラス ${c} の断面にする`) : null)); } };
  const recalc = async () => { const my = ++token; busy = true; rows = []; last = { floor: opt.floor, zone: opt.zone, target: opt.target, allowLighter: opt.allowLighter }; prog.textContent = '計算しています…'; draw();
    const got = await seisPickRows(app, { ...opt }, { alive: () => my === token && !closed, onRow: (row, n, all) => { if (my !== token) return; if (row) rows.push(row); prog.textContent = `計算しています… ${n} / ${all}`; draw(); } });
    if (my !== token) return; rows = got; busy = false; prog.textContent = `${rows.length} 個の金具を計算しました`; draw(); };
  floorSel.addEventListener('change', () => { opt.floor = floorSel.value; recalc(); }); zoneIn.addEventListener('change', () => { const z = +zoneIn.value; opt.zone = z >= 0.5 && z <= 1.5 ? z : 1; zoneIn.value = opt.zone; recalc(); }); targetSel.addEventListener('change', () => { opt.target = +targetSel.value; recalc(); }); lightChk.addEventListener('change', () => { opt.allowLighter = lightChk.checked; recalc(); });
  stIn.addEventListener('change', () => { fillLv(); fromHelp(); }); lvSel.addEventListener('change', fromHelp); fillLv();
  const body = h('div', {},
    h('div', { class: 'sp-top' }, h('label', {}, h('span', {}, '設置する階'), floorSel), h('label', {}, h('span', {}, '地域係数 Z'), zoneIn), h('label', {}, h('span', {}, '目標の検定比'), targetSel), h('label', { class: 'chk', title: '強度計算だけで判断します。穴の取り合い・細長比・納まりは、選んだあとで確認してください' }, lightChk, '軽くできる所は軽くする（強度だけで判断）'),
      h('div', { class: 'sp-help' }, h('b', {}, '階数から決める'), h('label', {}, h('span', {}, '建物の階数（地上）'), stIn), h('label', {}, h('span', {}, '設置する階'), lvSel), helpRes)),
    h('div', { class: 'sp-top', style: { marginBottom: '0' } }, h('button', { class: 'btn', 'data-act': 'sp-pdf', onClick: () => rows.length && !busy ? exportSeisPickPDF(app, rows, opt) : toast('計算が終わってから書き出してください', 'warn') }, '選定表を PDF'), h('button', { class: 'btn', 'data-act': 'sp-csv', onClick: () => rows.length && !busy ? exportSeisPickCSV(app, rows, opt) : toast('計算が終わってから書き出してください', 'warn') }, '選定表を CSV'), prog),
    cards, h('div', { class: 'sp-wrap' }, h('table', { class: 'sp-t' }, thead, tb)),
    h('div', { class: 'sp-note' }, NOTES[0], h('br'), NOTES[1], h('br'), NOTES[3], ' ', NOTES[4], h('br'), '「全部をクラス ○ の断面にする」は、案件の強度計算の条件（耐震クラス・設置階・地域係数）も合わせて変えます。鋼材の変更は「元に戻す」1 回で戻せます（条件は強度計算の画面で戻します）。'));
  const m = modal({ title: '耐震クラスから鋼材を選ぶ', wide: true, body, cls: 'seispick' });
  const obs = new MutationObserver(() => { if (!document.body.contains(body)) { closed = true; token++; obs.disconnect(); } }); obs.observe(document.body, { childList: true, subtree: true });
  recalc(); return m;
}
