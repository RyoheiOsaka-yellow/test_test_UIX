// つなぎ目の処理（画面）。計算は js/bim/jointprep.js。
// 鋼材の端がほかの鋼材に当たる所を一覧にして、処理（突き付け・切欠き・相手を欠く・留め・そのまま）を選ぶ。選ぶと 3D・重さ・単品図・定尺の拾いに入る。
// その端に付いていた溶接の線も、処理のあとの形から引き直す（長さが変わり、見積と強度に入る）。
import { h, modal, toast, csv, download } from './common.js';
import { detectEndJoints, applyJointOps, parseJointOps, jointRows, jointOpKey, JOINT_MODES, JOINT_HEAD } from '../bim/jointprep.js';

const CSS = `
.modal.jointprep .modal-body{min-width:min(1080px,94vw)}
.jp-top{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-bottom:8px}.jp-top label{font-size:12px;color:#33332d;display:flex;align-items:center;gap:6px}
.jp-top select,.jp-top input[type=number]{height:30px;border:1px solid #cfcabd;border-radius:6px;padding:0 8px;font:inherit;background:#fff}.jp-top input[type=number]{width:64px}
.jp-cards{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px}.jp-card{flex:1 1 130px;border:1px solid var(--line-soft,#e5e2d8);border-radius:10px;padding:7px 10px;background:#fff}.jp-card .k{font-size:11px;color:#6b6b63}.jp-card .v{font-size:20px;font-weight:700;font-variant-numeric:tabular-nums}.jp-card.bad .v{color:#b3261e}.jp-card.ok .v{color:#1f7a45}
.jp-wrap{max-height:50vh;overflow:auto;border:1px solid var(--line-soft,#e5e2d8);border-radius:8px}table.jp-t{border-collapse:collapse;width:100%;font-size:12px}table.jp-t th{position:sticky;top:0;background:#f3f1e9;text-align:left;padding:6px 8px;font-size:11.5px;z-index:1}table.jp-t td{padding:5px 8px;border-top:1px solid #ecebe4;vertical-align:middle}
table.jp-t td:nth-child(-n+4){white-space:nowrap}table.jp-t td[data-jp=result]{min-width:220px;line-height:1.6}table.jp-t tr.on{background:#fff4e2}table.jp-t tbody tr{cursor:pointer}table.jp-t select{height:28px;border:1px solid #cfcabd;border-radius:6px;padding:0 6px;font:inherit;font-size:12px;background:#fff;max-width:210px}table.jp-t input[type=number]{width:54px;height:28px;border:1px solid #cfcabd;border-radius:6px;padding:0 6px;font:inherit;font-size:12px}
.jp-b{display:inline-block;font-size:11px;font-weight:700;padding:1px 8px;border-radius:999px;color:#fff;white-space:nowrap}.jp-b.clash{background:#b3261e}.jp-b.gap{background:#8f6400}.jp-b.butt{background:#6b7280}.jp-b.done{background:#1f7a45}.jp-b.keep{background:#4b5563}
.jp-sub{font-size:11px;color:#6b6b63}.jp-note{font-size:11.5px;color:#6b6b63;line-height:1.7;margin-top:8px}`;
let cssDone = false; const css = () => { if (cssDone) return; cssDone = true; document.head.append(h('style', {}, CSS)); };
const canEdit = app => !app.role || app.role() === 'A';

// 金具ごとの一覧。処理を入れる前の形で見つけ、処理を入れたあとの形でもう一度見て「いま残っているか」を付ける
export function jointPrepData(app, { instId = null } = {}) {
  const rows = []; for (const inst of app.model.instances) { if (instId && inst.id !== instId) continue; let raw; try { raw = app.instanceParts(inst, { jointOps: '' }); } catch { continue; } let list; try { list = jointRows(raw, inst.params?.jointOps); } catch (e) { console.warn('joint', inst.mark, e); continue; } if (!list.length) continue;
    const ops = parseJointOps(inst.params?.jointOps); let rep = [], after = []; if (ops.length) { try { const tmp = app.instanceParts(inst, { jointOps: '' }); rep = applyJointOps(tmp, ops); after = detectEndJoints(tmp); } catch (e) { console.warn('joint apply', inst.mark, e); } }
    const repBy = new Map(rep.map(r => [r.key, r])); const afterBy = new Map(after.map(j => [j.key, j])); const coped = new Set(ops.filter(o => o.mode === 'cope' || o.mode === 'copeB').flatMap(o => [`${o.a}|${o.b}`, `${o.b}|${o.a}`]));
    for (const j of list) { const r = j.op ? repBy.get(j.key) : null; let status, text;
      if (j.byOther) { status = 'done'; text = '留め（相手の側で指定）'; }
      else if (j.op?.mode === 'keep') { status = 'keep'; text = 'そのまま（確認済み）'; }
      else if (j.op) { status = r?.ok ? 'done' : 'open'; text = r?.text || '処理を入れられませんでした'; if (r?.warn?.length) text += `（${r.warn.join('、')}）`; }
      else if (j.state === 'butt') { status = 'ok'; text = ''; }
      else if (ops.length && (!afterBy.has(j.key) || afterBy.get(j.key).state === 'butt')) { status = 'done'; text = '相手の側の処理で解消'; }
      else if (coped.has(`${j.a}|${j.b}`)) { status = 'done'; text = '切欠きで解消'; }
      else { status = 'open'; text = ''; }
      rows.push({ ...j, inst, instId: inst.id, mark: inst.mark, status, text, rep: r || null }); } }
  return rows;
}
export function jointPrepSummary(rows) { const open = rows.filter(r => r.status === 'open'); return { all: rows.length, clash: open.filter(r => r.state === 'clash').length, gap: open.filter(r => r.state === 'gap').length, done: rows.filter(r => r.status === 'done' && (r.op || r.byOther)).length, solved: rows.filter(r => r.status === 'done').length, keep: rows.filter(r => r.status === 'keep').length, butt: rows.filter(r => r.status === 'ok').length, ...weldSum(rows) }; }
// 処理を入れた所の溶接の線（引き直す前 → あと）。mm
function weldSum(rows) { let from = 0, to = 0, n = 0, short = 0; for (const r of rows) { const w = r.rep?.weld; if (!w) continue; from += w.from; to += w.to; n++; if (w.short) short++; } const r1 = v => Math.round(v * 10) / 10; return { weldN: n, weldFrom: r1(from), weldTo: r1(to), weldShort: short }; }

// 処理を入れる・外す（1 つの金具の jointOps を書き換える）
function writeOps(app, inst, ops) { const clean = ops.map(o => ({ a: o.a, end: o.end, b: o.b, mode: o.mode, ...(o.clear ? { clear: o.clear } : {}) })); app.model.updateInstance(inst.id, { params: { jointOps: clean.length ? JSON.stringify(clean) : '' } }); app.rebuildInstance?.(app.model.getInstance(inst.id)); app.scheduleAutosave?.(); }
export function setJointOp(app, row, mode, clear = 0) { const inst = app.model.getInstance(row.instId); if (!inst) return; const ops = parseJointOps(inst.params?.jointOps).filter(o => jointOpKey(o) !== row.key); if (mode) ops.push({ a: row.a, end: row.end, b: row.b, mode, clear: mode === 'keep' || mode === 'miter' ? 0 : clear }); writeOps(app, inst, ops); }
// まとめて入れる。同じ角で両方が食い込んでいるときは、片方だけに入れる。溶接できる長さが長く残るほうを選び、同じなら食い込みの浅いほう（切る量の少ないほう）。元に戻すは 1 回で全部戻る
export function setJointOpsBulk(app, rows, mode, clear = 0) {
  const byInst = new Map(); const pairs = new Map(); for (const r of rows.filter(r => r.status === 'open' && r.state === 'clash').sort((x, y) => x.depth - y.depth)) { const k = `${r.instId}|${Math.min(r.a, r.b)}|${Math.max(r.a, r.b)}`; if (!pairs.has(k)) pairs.set(k, []); pairs.get(k).push(r); }
  // その 1 つだけを入れてみて、処理が入るか・溶接の線が何 mm 残るかを見る
  const trial = r => { try { const inst = app.model.getInstance(r.instId); const tmp = app.instanceParts(inst, { jointOps: '' }); const rep = applyJointOps(tmp, [{ a: r.a, end: r.end, b: r.b, mode, clear }])[0]; return { ok: !rep?.ok ? 0 : (rep.warn || []).some(w => !w.startsWith('溶接できる長さ')) ? 1 : 2 /* 欠けない板が残るなどの注意が出るものは、あと回し */, weld: rep?.weld ? rep.weld.to : null }; } catch { return { ok: 0, weld: null }; } };
  const pick = []; for (const list of pairs.values()) { if (list.length < 2) { pick.push(list[0]); continue; } const sc = list.map(r => ({ r, ...trial(r) })); sc.sort((x, y) => (y.ok - x.ok) || (x.weld != null && y.weld != null && Math.abs(y.weld - x.weld) > 1 ? y.weld - x.weld : 0) || (x.r.depth - y.r.depth)); pick.push(sc[0].r); }
  for (const r of pick.sort((x, y) => x.depth - y.depth)) { if (!byInst.has(r.instId)) byInst.set(r.instId, []); byInst.get(r.instId).push(r); }
  if (!byInst.size) return 0; const m = app.model; const was = m._silent; m._snapshot(); m._silent = true; let n = 0;
  try { for (const [id, list] of byInst) { const inst = m.getInstance(id); const keys = new Set(list.map(r => r.key)); const ops = parseJointOps(inst.params?.jointOps).filter(o => !keys.has(jointOpKey(o))); for (const r of list) { ops.push({ a: r.a, end: r.end, b: r.b, mode, clear }); n++; } writeOps(app, inst, ops); } } finally { m._silent = was; }
  return n;
}
export function clearJointOps(app, rows) { const ids = [...new Set(rows.filter(r => r.op).map(r => r.instId))]; if (!ids.length) return 0; const m = app.model; const was = m._silent; m._snapshot(); m._silent = true; try { for (const id of ids) writeOps(app, m.getInstance(id), []); } finally { m._silent = was; } return ids.length; }

export function jointPrepTable(rows) { return rows.map(r => [r.mark, `${r.aName}（${r.aSpec}）`, r.endLabel, `${r.bName}（${r.bSpec}）`, r.angle, r.stateText, r.byOther ? '留め（相手の側）' : r.op ? JOINT_MODES[r.op.mode] : '', r.op?.clear || '', r.status === 'open' ? '未処理' : r.status === 'ok' ? 'そのままでよい' : r.text]); }
export function exportJointPrepCSV(app, rows) { download(`${app.project?.name || 'ANGLEX'}_つなぎ目の処理.csv`, csv([JOINT_HEAD, ...jointPrepTable(rows)]), 'text/csv'); toast('つなぎ目の一覧（CSV）を書き出しました', 'ok'); }

// 3D で、その部材を光らせる（名前と位置がいちばん近い部品）
function showIn3D(app, row) { try { const g = app.groups?.get(row.instId); if (!g) return; if (app.selection !== row.instId) app.select?.(row.instId); const parts = app.instanceParts(app.model.getInstance(row.instId)); const want = parts[row.a]; if (!want?.pl) return; let best = null, bd = 1e9; app.groups.get(row.instId).traverse(o => { const pt = o.userData?.part; if (!pt || pt.name !== want.name || !pt.pl) return; const d = Math.hypot(pt.pl.pos[0] - want.pl.pos[0], pt.pl.pos[1] - want.pl.pos[1], pt.pl.pos[2] - want.pl.pos[2]); if (d < bd) { bd = d; best = pt; } }); if (best) { app.highlightPart(row.instId, best); app.viewer?.invalidate?.(); } } catch (e) { console.warn('joint 3d', e); } }

export function openJointPrep(app, { instId = null } = {}) {
  css(); const edit = canEdit(app); let rows = []; let filter = 'open'; let scope = instId && app.model.getInstance(instId) ? instId : ''; let clear = 0; let cur = null;
  const cards = h('div', { class: 'jp-cards' }); const tb = h('tbody'); const info = h('span', { class: 'jp-sub', 'data-jp': 'info' });
  const scopeSel = h('select', { 'data-jp': 'scope' }); const filterSel = h('select', { 'data-jp': 'filter' }, h('option', { value: 'open' }, '食い込み・すき間と、処理を入れた所'), h('option', { value: 'all' }, 'すべて（突き付けも）')); const clearIn = h('input', { type: 'number', 'data-jp': 'clear', min: 0, max: 10, step: 0.5, value: 0, title: '突き付け・切欠きで空けるすき間（溶接のルート間隔など）' });
  const visible = () => rows.filter(r => filter === 'all' || r.status === 'open' || r.op || r.byOther || r.status === 'done');
  const draw = () => { rows = jointPrepData(app, { instId: scope || null }); const s = jointPrepSummary(rows);
    scopeSel.innerHTML = ''; scopeSel.append(h('option', { value: '' }, 'すべての金具'), ...app.model.instances.map(i => h('option', { value: i.id, selected: i.id === scope }, `${i.mark}`)));
    cards.innerHTML = ''; cards.append(h('div', { class: 'jp-card ' + (s.clash ? 'bad' : 'ok'), 'data-card': 'clash' }, h('div', { class: 'k' }, '食い込み（未処理）'), h('div', { class: 'v' }, String(s.clash))), h('div', { class: 'jp-card ' + (s.gap ? 'bad' : 'ok'), 'data-card': 'gap' }, h('div', { class: 'k' }, 'すき間（未処理）'), h('div', { class: 'v' }, String(s.gap))), h('div', { class: 'jp-card', 'data-card': 'done' }, h('div', { class: 'k' }, '処理を入れた所'), h('div', { class: 'v' }, String(s.done))), h('div', { class: 'jp-card', 'data-card': 'keep' }, h('div', { class: 'k' }, 'そのまま（確認済み）'), h('div', { class: 'v' }, String(s.keep))), h('div', { class: 'jp-card', 'data-card': 'butt' }, h('div', { class: 'k' }, '突き付け（当たっている）'), h('div', { class: 'v' }, String(s.butt))), h('div', { class: 'jp-card' + (s.weldShort ? ' bad' : ''), 'data-card': 'weld', title: '処理を入れた所に付いていた溶接の線を、処理のあとの形から引き直した長さ（前 → あと）' }, h('div', { class: 'k' }, '溶接の線（処理を入れた所）'), h('div', { class: 'v', style: { fontSize: '15px', lineHeight: '26px' } }, s.weldN ? `${s.weldFrom.toLocaleString('ja-JP')} → ${s.weldTo.toLocaleString('ja-JP')} mm` : '—')));
    const list = visible(); tb.innerHTML = '';
    for (const r of list) { const k = r.instId + '|' + r.key; const badge = r.status === 'done' ? h('span', { class: 'jp-b done' }, '処理済み') : r.status === 'keep' ? h('span', { class: 'jp-b keep' }, 'そのまま') : h('span', { class: 'jp-b ' + r.state }, r.state === 'clash' ? '食い込み' : r.state === 'gap' ? 'すき間' : '突き付け');
      const modes = [['', r.state === 'butt' ? '（処理なし）' : r.status === 'done' ? '（相手の側の処理で解消）' : '（未処理）'], ['butt', JOINT_MODES.butt], ['cope', JOINT_MODES.cope], ['copeB', JOINT_MODES.copeB], ...(r.canMiter ? [['miter', JOINT_MODES.miter]] : []), ['keep', JOINT_MODES.keep]];
      const sel = r.byOther ? h('span', { class: 'jp-sub' }, '留め（相手の側で指定）') : h('select', { 'data-jp': 'mode', disabled: !edit, onClick: e => e.stopPropagation(), onChange: e => { setJointOp(app, r, e.target.value || null, clear); draw(); } }, ...modes.map(([v, t]) => h('option', { value: v, selected: (r.op?.mode || '') === v }, t)));
      const cl = r.op && ['butt', 'cope', 'copeB'].includes(r.op.mode) ? h('input', { type: 'number', 'data-jp': 'rowclear', min: 0, max: 10, step: 0.5, value: r.op.clear || 0, disabled: !edit, onClick: e => e.stopPropagation(), onChange: e => { setJointOp(app, r, r.op.mode, Math.max(0, Math.min(10, +e.target.value || 0))); draw(); } }) : '';
      tb.append(h('tr', { 'data-key': k, 'data-state': r.state, 'data-status': r.status, class: cur === k ? 'on' : '', onClick: () => { cur = k; for (const tr of tb.children) tr.classList.toggle('on', tr.dataset.key === k); showIn3D(app, r); } }, h('td', {}, h('b', {}, r.mark)), h('td', {}, r.aName, h('div', { class: 'jp-sub' }, `${r.aSpec}　${r.endLabel}`)), h('td', {}, r.bName, h('div', { class: 'jp-sub' }, `${r.bSpec}　${r.angle}°`)), h('td', {}, badge, h('div', { class: 'jp-sub' }, r.stateText)), h('td', {}, sel), h('td', {}, cl), h('td', { class: 'jp-sub', 'data-jp': 'result' }, r.text))); }
    if (!list.length) tb.append(h('tr', {}, h('td', { colSpan: 7, class: 'jp-sub', style: { padding: '14px' } }, rows.length ? '食い込み・すき間はありません。「すべて（突き付けも）」にすると、当たっている所が全部見えます。' : '鋼材どうしが端で当たっている所がありません。')));
    info.textContent = `つなぎ目 ${rows.length} か所のうち ${list.length} か所を表示`; };
  scopeSel.addEventListener('change', () => { scope = scopeSel.value; draw(); }); filterSel.addEventListener('change', () => { filter = filterSel.value; draw(); }); clearIn.addEventListener('change', () => { clear = Math.max(0, Math.min(10, +clearIn.value || 0)); clearIn.value = clear; });
  const bulk = (mode, label) => { const n = setJointOpsBulk(app, rows, mode, clear); toast(n ? `食い込み ${n} か所を「${label}」にしました（元に戻すで取り消せます）` : '未処理の食い込みはありません', n ? 'ok' : 'info'); draw(); };
  const body = h('div', {},
    h('div', { class: 'jp-top' }, h('label', {}, '金具', scopeSel), h('label', {}, '表示', filterSel), h('label', {}, 'すき間', clearIn, 'mm'), h('span', { style: { flex: '1' } }), info),
    h('div', { class: 'jp-top' }, edit ? h('button', { class: 'btn primary', 'data-act': 'jp-all-butt', onClick: () => bulk('butt', '突き付け') }, '食い込みをすべて突き付けにする') : null, edit ? h('button', { class: 'btn', 'data-act': 'jp-all-cope', onClick: () => bulk('cope', '切欠き') }, '食い込みをすべて切欠きにする') : null, edit ? h('button', { class: 'btn', 'data-act': 'jp-clear', onClick: () => { const n = clearJointOps(app, rows); toast(n ? `処理を外しました（金具 ${n} 個）` : '外す処理がありません', n ? 'ok' : 'info'); draw(); } }, '処理をすべて外す') : null, h('button', { class: 'btn', 'data-act': 'jp-csv', onClick: () => exportJointPrepCSV(app, visible()) }, '一覧を CSV')),
    cards, h('div', { class: 'jp-wrap' }, h('table', { class: 'jp-t' }, h('thead', {}, h('tr', {}, ...['金具', '部材（端）', '相手', 'いまの状態', '処理', 'すき間 mm', '結果'].map(x => h('th', {}, x)))), tb)),
    h('div', { class: 'jp-note' }, '1 つの金具の中で、鋼材の端がほかの鋼材に当たる所を見ています。行を押すと、その部材が 3D で光ります。', h('br'), '突き付け: 相手の面で切ります（長さが変わります）。切欠き: 長さはそのままで、相手が通る所を四角く欠きます。相手を欠く: 相手の側を欠きます。留め: 角で 2 本とも斜めに切ります。', h('br'), '溶接の線: その端に付いていた溶接は、処理のあとの形から引き直します（突き付け・留め = 切った端が相手に当たっている所、切欠き = 欠いた縁）。長さが変わるので、見積と強度計算に入ります。まとめて入れるときは、溶接できる長さが長く残るほうに入れます。', h('br'), '入れた処理は、3D・重さ・見積・単品図・定尺の拾いに入ります。斜めに当たる相手の切欠きは、相手を囲む四角で欠くので、大きめになります。別々の金具どうしの当たりは、ここでは見ていません。'));
  draw(); return modal({ title: 'つなぎ目の処理（鋼材どうしの切り込み・食い込み）', wide: true, body, cls: 'jointprep' });
}
