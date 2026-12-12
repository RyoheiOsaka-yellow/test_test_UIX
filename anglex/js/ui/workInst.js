// 部材ごとの加工指示（ミリ単位）: 鋼材 1 本・板 1 枚ごとに、切断・穴・切欠き・指示を 1 つずつ並べて、数字で直し、確かめて、金額まで見る。
//   - 数字は 0.1 mm 刻み。位置は「始端から／終端から」「手前の縁から／先の縁から／中心から」を選んで入れる
//   - 足した加工だけでなく、元の形の穴（位置・径・あけない）と、両端の長さも直せる
//   - 公差・加工の方法・メモ・個数とピッチ・追加の金額を付けられる。すべて見積（切断・穴・加工の詳細）に入る
//   - 加工 1 つずつに「確認」を付ける。確認した後で中身を変えると、その加工だけ未確認に戻る
// 計算は js/bim/workinst.js と js/bim/cost.js（costOps）。ここは操作と見せ方だけ。
import { h, modal, toast, csv, download, confirmDialog } from './common.js';
import { ymd, errText } from './labels.js';
import { piecesOf, svgToPng } from './pieceDrawing.js';
import { pieceModel } from '../bim/piece.js';
import { parseSpec, faceInfo, holeFaces, FACE_LABEL } from '../geo/profiles.js';
import { FAB_KINDS, FIELD_LABEL, FAB_TOLS, FAB_HOWS, Z_REFS, S_REFS, TAP_DRILL, parseFab, fabId, newFeature, canPattern, zFrom, zTo, sFrom, sTo } from '../bim/fab.js';
import { parsePartEdits, parseChecks, checkState, CHECK_LABEL, opWarnings, OPS_HEAD, opsRows, SRC_LABEL, editId } from '../bim/workinst.js';
import { costOps, yen } from '../bim/cost.js';
import { downloadPdf } from './pdfgen.js';
import { zShifts } from './fab.js';

const CSS = `
.modal.workinst{width:min(1500px,98vw);max-width:98vw;height:min(940px,94vh)}
.modal.workinst .modal-body{display:flex;flex-direction:column}
.wi-root{display:flex;flex-direction:column;flex:1;min-height:0;font-size:12px}
.wi-root button:focus-visible,.wi-root select:focus-visible,.wi-root input:focus-visible,.wi-root [tabindex]:focus-visible{outline:2px solid #1f6f5c;outline-offset:1px}
.wi-cards{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 10px;align-items:stretch}
.wi-card{border:1px solid #d9d5c8;border-radius:8px;padding:6px 12px;background:#fbfaf5;min-width:104px;cursor:pointer;text-align:left;font:inherit;color:inherit}
.wi-card:hover:not(:disabled):not(.flat){border-color:#a8a392}
.wi-card.on{border-color:#1f6f5c;box-shadow:0 0 0 2px #1f6f5c33}
.wi-card:disabled{cursor:default;opacity:.7}
.wi-card.flat{cursor:default;background:transparent;border-style:dashed}
.wi-card b{display:block;font-size:18px;line-height:1.2}.wi-card span{font-size:11px;color:#6b675c}
.wi-card.warn b{color:#b45309}.wi-card.bad b{color:#b42318}.wi-card.ok b{color:#1f6f5c}
.wi-tools{margin-left:auto;display:flex;gap:6px;align-items:center;flex-wrap:wrap}.wi-tools .sep{width:1px;height:20px;background:#d9d5c8;margin:0 2px}
.wi-wrap{display:grid;grid-template-columns:250px minmax(0,1fr) 340px;gap:12px;flex:1;min-height:400px}
.wi-list{overflow:auto;border:1px solid #d9d5c8;border-radius:8px;background:#fff}
.wi-item{padding:7px 9px;border-bottom:1px solid #eeeadf;cursor:pointer;font-size:12px;line-height:1.45}
.wi-item:hover{background:#f6f4ec}.wi-item.on{background:#e6f1ee;box-shadow:inset 3px 0 0 #1f6f5c}.wi-item.out{opacity:.6}
.wi-item .t{display:flex;gap:6px;align-items:baseline}.wi-item .t b{font-size:13px}.wi-item .t span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wi-item .t .q{margin-left:auto;color:#6b675c;flex:none}
.wi-item .s{color:#55554d;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wi-chip{display:inline-block;font-size:11px;border-radius:9px;padding:0 7px;line-height:17px;border:1px solid #d9d5c8;background:#f1eee4;color:#55554d;margin-right:4px;white-space:nowrap}
.wi-chip.ok{background:#e6f1ee;border-color:#9cc7bb;color:#1f6f5c}.wi-chip.none{background:#fff}.wi-chip.changed,.wi-chip.warn{background:#fdf1dc;border-color:#e8c27a;color:#8a5a00}.wi-chip.bad{background:#fde7e4;border-color:#eea69c;color:#b42318}.wi-chip.part{background:#eef3fb;border-color:#b6c8e6;color:#2b4f8a}
.wi-chip.fab{background:#e6f1ee;border-color:#9cc7bb;color:#1f6f5c}.wi-chip.edit{background:#fdf1dc;border-color:#e8c27a;color:#8a5a00}
.wi-center{display:flex;flex-direction:column;min-width:0;min-height:0}
.wi-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px}.wi-head h4{margin:0;font-size:15px}.wi-head .sp{flex:1}.wi-head select{max-width:230px;text-overflow:ellipsis}
.wi-root select{font:inherit;padding:3px 5px;border:1px solid #c9c4b4;border-radius:5px;background:#fff;color:inherit;max-width:100%}
.wi-view{position:relative;border:1px solid #d9d5c8;border-radius:8px;background:#fff;padding:4px;margin-bottom:8px;flex:none}.wi-view svg{display:block;width:100%;height:auto}
.wi-view [data-no]{cursor:pointer}.wi-view [data-no]:hover .bal,.wi-view [data-no].hot .bal{stroke:#e07a00;stroke-width:2.2px;vector-effect:non-scaling-stroke}
.wi-add{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:0 0 8px;font-size:12px;flex:none}.wi-add .sp{flex:1}.wi-add select{max-width:150px}
.wi-scroll{flex:1;min-height:96px;overflow:auto;border:1px solid #d9d5c8;border-radius:8px;background:#fff}
.wi-ops{width:100%;border-collapse:collapse;font-size:12px}.wi-ops th{position:sticky;top:0;background:#f1eee4;text-align:left;padding:5px 6px;font-weight:600;white-space:nowrap;z-index:1}.wi-ops th.r{text-align:right}
.wi-ops td{padding:5px 6px;border-bottom:1px solid #eeeadf;vertical-align:top}.wi-ops tbody tr{cursor:pointer}.wi-ops tbody tr:hover td{background:#f6f4ec}.wi-ops tbody tr.on td{background:#fdf1dc}.wi-ops tbody tr.on td.no{box-shadow:inset 3px 0 0 #e07a00}
.wi-ops tbody tr:focus-visible{outline:2px solid #1f6f5c;outline-offset:-2px}
.wi-ops td.no{font-weight:700;text-align:center;width:30px}.wi-ops td.r{text-align:right;white-space:nowrap}.wi-ops td.c{text-align:center;width:34px}.wi-ops td.c input{width:16px;height:16px;cursor:pointer}
.wi-ops tr[data-done="1"] td.no{color:#1f6f5c}
.wi-ops .l{display:flex;gap:6px;align-items:baseline;flex-wrap:wrap}.wi-ops .l b{font-weight:600}.wi-ops .d{color:#6b675c;font-size:11.5px;margin-top:1px}
.wi-ops .w{color:#b45309;font-size:11px;margin-top:2px}.wi-ops .w.bad{color:#b42318}
.wi-ops tfoot td{position:sticky;bottom:0;background:#fbfaf5;border-top:1px solid #d9d5c8;font-weight:700}
.wi-foot{display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding-top:8px;flex:none}.wi-foot .sp{flex:1}
.wi-side{overflow:auto;border:1px solid #d9d5c8;border-radius:8px;background:#fffdf7;padding:10px 12px;min-height:0}
.wi-side.sel{border-color:#e8c27a;background:#fffaf0}
.wi-form{display:flex;flex-direction:column;gap:9px;font-size:12px}
.wi-form .t{font-weight:700;font-size:14px;line-height:1.35}.wi-form .t span{display:block;font-weight:400;font-size:11.5px;color:#55554d;margin-top:2px}
.wi-nav{display:flex;gap:4px;align-items:center}.wi-nav .n{color:#6b675c;min-width:44px;text-align:center}.wi-nav .sp{flex:1}
.wi-sec{display:grid;grid-template-columns:1fr 1fr;gap:6px 10px;align-items:end}
.wi-sec>.cap{grid-column:1/-1;font-size:11px;font-weight:700;color:#6b675c;border-bottom:1px solid #eeeadf;padding-bottom:2px}
.wi-form label{display:flex;flex-direction:column;gap:2px;color:#55554d;min-width:0}.wi-form .wide{grid-column:1/-1}
.wi-form input,.wi-form select{font:inherit;padding:4px 6px;border:1px solid #c9c4b4;border-radius:5px;background:#fff;min-width:0;width:100%;box-sizing:border-box}
.wi-form input:disabled,.wi-form select:disabled{background:#f1eee4;color:#6b675c}
.wi-form .pair{display:flex;gap:4px}.wi-form .pair select{flex:0 0 112px;width:112px}.wi-form .pair input{flex:1}
.wi-form .acts{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.wi-form .hint{color:#6b675c;font-size:11.5px;line-height:1.5}
.wi-form .price{background:#f6f4ec;border-radius:6px;padding:6px 8px;color:#33332d;line-height:1.5}
.wi-warn{border:1px solid #e8c27a;background:#fdf1dc;color:#8a5a00;border-radius:6px;padding:5px 8px;line-height:1.5}.wi-warn.bad{border-color:#eea69c;background:#fde7e4;color:#b42318}
.wi-warn.link{cursor:pointer;text-align:left;font:inherit;width:100%;display:block}
.wi-okrow{display:flex;gap:6px;flex-wrap:wrap;align-items:center;border-top:1px solid #eeeadf;padding-top:9px}
.wi-okrow label{flex-direction:row;align-items:center;gap:6px;color:#33332d;font-weight:600;cursor:pointer}.wi-okrow label input{width:16px;height:16px}
.wi-bar{height:6px;border-radius:3px;background:#eeeadf;overflow:hidden}.wi-bar i{display:block;height:100%;background:#1f6f5c}
.wi-kv{display:grid;grid-template-columns:1fr auto;gap:3px 10px}.wi-kv span{color:#55554d}.wi-kv b{text-align:right;font-weight:600}
.wi-note{font-size:11.5px;color:#6b675c;margin:0;line-height:1.55}
.wi-peek{position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:120;font:inherit;font-size:13px;font-weight:600;padding:9px 18px;border-radius:22px;border:1px solid #1f6f5c;background:#1f6f5c;color:#fff;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.28)}
@media (max-width:1400px){.wi-wrap{grid-template-columns:220px minmax(0,1fr) 310px;gap:10px}.wi-head h4{font-size:14px}.wi-head h4 .kn{display:none}.wi-head select{max-width:190px}}
@media (max-width:1180px){.wi-wrap{grid-template-columns:190px minmax(0,1fr) 290px}.wi-form .pair select{flex-basis:98px;width:98px}}
@media (max-width:920px){.modal.workinst{height:auto;max-height:96vh}.wi-wrap{display:flex;flex-direction:column;min-height:0;flex:none}.wi-list{display:flex;overflow-x:auto;flex:none}.wi-item{flex:0 0 170px;border-bottom:0;border-right:1px solid #eeeadf}.wi-item.on{box-shadow:inset 0 -3px 0 #1f6f5c}.wi-scroll{flex:none;max-height:46vh}.wi-side{flex:none}}
`;
let cssDone = false; const css = () => { if (cssDone) return; cssDone = true; document.head.append(h('style', {}, CSS)); };
const r1 = v => Math.round(v * 10) / 10; const r2 = v => Math.round(v * 100) / 100; const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const canEdit = app => !app.role || app.role() === 'A'; const canCheck = app => !app.role || ['A', 'C'].includes(app.role()); const seeMoney = app => !app.role || app.role() === 'A';
const featKey = f => { const { id, pi, ...rest } = f; return JSON.stringify(Object.keys(rest).sort().map(k => [k, typeof rest[k] === 'number' ? r1(rest[k]) : rest[k]])); };
const sameAt = (a, b) => a[0] === b[0] && Math.abs(a[1] - b[1]) < 0.06 && Math.abs(a[2] - b[2]) < 0.06 && Math.abs(a[3] - b[3]) < 0.06;

// ---- データ: 部品番号ごとに、加工の一覧・確認の状態・気を付ける点・金額 ----
export function workInstData(app) {
  const R = app.rates ? app.rates() : undefined; const pieces = piecesOf(app);
  return pieces.map(piece => { const u = piece.uses[0]; const inst = app.model.getInstance(u.instId); const ops = costOps(piece.pt, R); const feats = parseFab(inst).filter(f => f.pi === u.partIndex);
    const all = piece.uses.map(x => parseChecks(app.model.getInstance(x.instId))[x.partIndex] || null); let chk = null; if (all.every(Boolean)) { let keys = new Set(all[0].k || []); for (const c of all.slice(1)) { const b = new Set(c.k || []); keys = new Set([...keys].filter(k => b.has(k))); } chk = { k: [...keys], by: all[0].by || '', at: all[0].at || '', full: all.every(c => c.full) }; }
    const st = checkState(ops, chk); const warns = opWarnings(piece.pt, ops, { feats }); const amount = ops.reduce((s, o) => s + o.amount, 0);
    return { piece, no: piece.no, ops, feats, chk, st, warns, amount, total: amount * piece.qty, editable: ['member', 'plate'].includes(piece.pt.kind) }; });
}
export function workInstSummary(rows) { const ops = rows.reduce((s, r) => s + r.ops.filter(o => o.type !== 'stale').length, 0); const done = rows.reduce((s, r) => s + r.st.done, 0); return { pieces: rows.length, qty: rows.reduce((s, r) => s + r.piece.qty, 0), ops, done, open: ops - done, okPieces: rows.filter(r => r.st.state === 'ok').length, changed: rows.filter(r => r.st.state === 'changed').length, warn: rows.reduce((s, r) => s + r.warns.length, 0), bad: rows.reduce((s, r) => s + r.warns.filter(w => w.level === 'bad').length, 0), total: rows.reduce((s, r) => s + r.total, 0) }; }
// 始端が動いた分（長さの調整・つなぎ目の処理）。足した加工の z は、動く前の始端から測って持っているので、画面の数字との差になる
export function zShiftOf(app, use) { return zShifts(app, app.model.getInstance(use.instId))[use.partIndex] || 0; }

// ---- 書き換え（同じ形の部材すべて、または 1 本だけ）。1 回の操作は、元に戻す 1 回ぶん ----
const oneUse = (row, opt) => row.piece.uses[Math.min(opt?.useIdx || 0, row.piece.uses.length - 1)];
const usesOf = (row, opt) => opt?.scope === 'one' ? [oneUse(row, opt)] : row.piece.uses;
function mutate(app, uses, fn) { const m = app.model; const by = new Map(); for (const u of uses) { if (!by.has(u.instId)) by.set(u.instId, new Set()); by.get(u.instId).add(u.partIndex); }
  const plan = []; for (const [id, pis] of by) { const inst = m.getInstance(id); if (!inst) continue; const st = { feats: parseFab(inst), edits: parsePartEdits(inst), checks: parseChecks(inst) }; const j0 = JSON.stringify(st); for (const pi of pis) fn(st, pi, inst); if (JSON.stringify(st) !== j0) plan.push([id, st]); }
  if (!plan.length) return 0; /* 何も変わらないときは、元に戻す 1 回ぶんを積まない */
  const was = m._silent; m._snapshot(); m._silent = true;
  try { for (const [id, st] of plan) m.updateInstance(id, { params: { fab: st.feats.length ? JSON.stringify(st.feats) : '', partEdits: st.edits.length ? JSON.stringify(st.edits) : '', fabCheck: Object.keys(st.checks).length ? JSON.stringify(st.checks) : '' } }); } finally { m._silent = was; }
  for (const [id] of plan) { const inst = m.getInstance(id); if (inst) app.rebuildInstance?.(inst); } app.scheduleAutosave?.(); return plan.length; }
const refUse = (row, opt) => opt?.scope === 'one' ? oneUse(row, opt) : row.piece.uses[0];
// 加工を足す。位置は面のまん中（後から数字で直す）。戻り値は、足した加工の id（先頭の 1 本ぶん）
export function wiAddFeature(app, row, kind, face, opt = {}, init = {}) { const pt = row.piece.pt; const p = parseSpec(pt.spec); if (!p || !FAB_KINDS[kind]) return null; const info = faceInfo(p, pt.length); const fi = info[face]; if (!fi) return null; const ref = refUse(row, opt); const zs = zShiftOf(app, ref); let first = null;
  mutate(app, usesOf(row, opt), (st, pi, inst) => { const f = { ...newFeature(kind, pi, face, info, fi.L / 2, (fi.s0 + fi.s1) / 2), ...init, id: fabId(), pi }; if ('z' in f) f.z = r2(f.z - zs); st.feats.push(f); if (inst.id === ref.instId && pi === ref.partIndex) first = f.id; }); return first; }
// 足した加工を直す。patch の z は、画面の数字（今の始端から測った位置）
export function wiFeatureIdAt(app, row, id, use) { const f0 = row.feats.find(f => f.id === id); if (!f0 || !use) return id; const key = featKey(f0); return parseFab(app.model.getInstance(use.instId)).find(f => f.pi === use.partIndex && (f.id === id || featKey(f) === key))?.id || id; }
export function wiPatchFeature(app, row, id, patch, opt = {}) { const ref = refUse(row, opt); const zs = zShiftOf(app, ref); const f0 = row.feats.find(f => f.id === id) || parseFab(app.model.getInstance(ref.instId)).find(f => f.id === id); if (!f0) return 0; const key = featKey(f0); const p = { ...patch }; if ('z' in p) p.z = r2(p.z - zs);
  const clean = f => { for (const k of ['tol', 'how', 'memo', 'zRef', 'sRef', 'yen', 'n', 'pitch', 'pdir']) if (f[k] === '' || f[k] == null || f[k] === 0 || (k === 'n' && f[k] <= 1) || (k === 'zRef' && f[k] === 'start') || (k === 'sRef' && f[k] === 's0') || (k === 'pdir' && f[k] === 'z')) delete f[k]; return f; };
  return mutate(app, usesOf(row, opt), (st, pi) => { const i = st.feats.findIndex(f => f.pi === pi && (f.id === id || featKey(f) === key)); if (i >= 0) st.feats[i] = clean({ ...st.feats[i], ...p }); }); }
export function wiRemoveFeature(app, row, id, opt = {}) { const f0 = row.feats.find(f => f.id === id); if (!f0) return 0; const key = featKey(f0); return mutate(app, usesOf(row, opt), (st, pi) => { const i = st.feats.findIndex(f => f.pi === pi && (f.id === id || featKey(f) === key)); if (i >= 0) st.feats.splice(i, 1); }); }
export function wiDuplicateFeature(app, row, id, opt = {}) { const f0 = row.feats.find(f => f.id === id); if (!f0) return null; const key = featKey(f0); const ref = refUse(row, opt); let first = null; const L = row.piece.pt.length || 0;
  mutate(app, usesOf(row, opt), (st, pi, inst) => { const src = st.feats.find(f => f.pi === pi && (f.id === id || featKey(f) === key)); if (!src) return; const c = { ...src, id: fabId() }; if ('z' in c) c.z = r2(Math.min(L, (+c.z || 0) + Math.max(40, (+c.w || +c.dia || 20) * 2))); else if ('end' in c) c.end = c.end === 'end' ? 'start' : 'end'; st.feats.push(c); if (inst.id === ref.instId && pi === ref.partIndex) first = c.id; }); return first; }
// 元の形の穴を直す。patch: { z, s（画面の数字）, dia, off, tol, how, memo, zRef, sRef }
export function wiEditHole(app, row, op, patch, opt = {}) { const zs = zShiftOf(app, refUse(row, opt)); const at = op.was ? [op.face, op.was.z, op.was.s, op.was.d] : [op.face, r2(op.z - zs), op.s, op.d];
  return mutate(app, usesOf(row, opt), (st, pi) => { let e = st.edits.find(x => x.kind === 'hole' && x.pi === pi && sameAt(x.at, at)); if (!e) { e = { id: editId(), pi, kind: 'hole', at }; st.edits.push(e); }
    if ('z' in patch) e.dz = r2(patch.z - zs - at[1]); if ('s' in patch) e.ds = r2(patch.s - at[2]); if ('dia' in patch) e.dia = patch.dia; for (const k of ['off', 'tol', 'how', 'memo', 'zRef', 'sRef']) if (k in patch) e[k] = patch[k];
    if (!e.dz) delete e.dz; if (!e.ds) delete e.ds; if (!(e.dia > 0) || Math.abs(e.dia - at[3]) < 1e-6) delete e.dia; for (const k of ['off', 'tol', 'how', 'memo']) if (!e[k]) delete e[k]; if (e.zRef !== 'end') delete e.zRef; if (e.sRef !== 's1' && e.sRef !== 'mid') delete e.sRef;
    if (Object.keys(e).length <= 4) st.edits = st.edits.filter(x => x !== e); }); }
// 元の形の修正を消す（穴の修正・あけない・当てはまらない修正）
export function wiResetEdit(app, row, editIdOrAt, opt = {}) { const ref = refUse(row, opt); const e0 = [row.piece.uses[0], ref].map(u => parsePartEdits(app.model.getInstance(u.instId)).find(e => e.id === editIdOrAt)).find(Boolean); if (!e0) return 0; return mutate(app, usesOf(row, opt), (st, pi) => { st.edits = st.edits.filter(e => !(e.pi === pi && e.kind === e0.kind && (e.id === e0.id || (e.kind === 'hole' ? sameAt(e.at, e0.at) : e.end === e0.end)))); }); }
// 端の長さの調整。patch: { d: ＋で伸ばす／−で短くする, tol, how, memo }
export function wiSetLen(app, row, end, patch, opt = {}) { return mutate(app, usesOf(row, opt), (st, pi) => { let e = st.edits.find(x => x.kind === 'len' && x.pi === pi && x.end === end); if (!e) { e = { id: editId(), pi, kind: 'len', end, d: 0 }; st.edits.push(e); } for (const k of ['d', 'tol', 'how', 'memo']) if (k in patch) e[k] = patch[k]; e.d = r1(+e.d || 0); for (const k of ['tol', 'how', 'memo']) if (!e[k]) delete e[k]; if (!e.d && !e.tol && !e.how && !e.memo) st.edits = st.edits.filter(x => x !== e); }); }
// 確認を付ける・外す。keys: 鍵の配列（その加工だけ）／ true（全部）／ false（全部外す）。同じ形の部材すべてに付ける
export function wiConfirm(app, row, keys, on = true) { const all = row.ops.filter(o => o.type !== 'stale').map(o => o.key); const who = app.user?.()?.name || ''; const at = new Date().toISOString();
  return mutate(app, row.piece.uses, (st, pi) => { const cur = new Set((st.checks[pi]?.k || []).filter(k => all.includes(k))); if (keys === true) all.forEach(k => cur.add(k)); else if (keys === false) cur.clear(); else for (const k of keys) { if (on) cur.add(k); else cur.delete(k); }
    if (!cur.size) { delete st.checks[pi]; return; } const full = all.every(k => cur.has(k)); const unticked = Array.isArray(keys) && !on; st.checks[pi] = { k: [...cur], by: who, at, ...(full || (st.checks[pi]?.full && !unticked) ? { full: true } : {}) }; }); }

// ---- 番号つきの図（面ごと。番号は、表の No）----
// sel: 選んでいる加工の No（その加工を橙で強調し、測る基準からの寸法線を引く）。win: [z0, z1] を渡すと、その範囲だけを拡大して描く
const HOT = '#e07a00';
const shapeOf = hh => hh.rect ? { wx: hh.rect.w, hy: hh.rect.h, rx: 0 } : hh.slot && hh.slot.len > hh.d ? (hh.slot.dir === 's' ? { wx: hh.d, hy: hh.slot.len, rx: hh.d / 2 } : { wx: hh.slot.len, hy: hh.d, rx: hh.d / 2 }) : { wx: hh.d || 0, hy: hh.d || 0, rx: (hh.d || 0) / 2 };
export function opsSvg(pm, ops, sel = null, { win = null } = {}) {
  const used = new Set(ops.map(o => o.face).filter(Boolean)); let views = pm.allViews.filter(v => used.has(v.key) || !v.plain); if (!views.length) views = pm.allViews.slice(0, 1);
  if (!views.length) return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>';
  const Lall = Math.max(...views.map(v => v.L), 1); const x0 = win ? Math.max(0, Math.min(win[0], Lall - 1)) : 0, x1 = win ? Math.max(x0 + 1, Math.min(Lall, win[1])) : Lall; const Lw = x1 - x0; const cutS = x0 > 0.01, cutE = x1 < Lall - 0.01;
  // 文字と番号の大きさ（u）は、画面に出たときに同じ大きさになるように、図の幅と高さの両方から決める
  const n = views.length, sumW = views.reduce((s, v) => s + v.W, 0), maxH = 150 + 70 * n; let u = 1; for (let i = 0; i < 30; i++) u = Math.max((Lw + 150 * u) / 900, (sumW + (56 * n + 26) * u) / maxH);
  const mL = 112 * u, mR = 38 * u, fs = 11 * u, R = 9 * u; const out = [], top = []; let y0 = 40 * u; const inWin = x => x >= x0 - 0.01 && x <= x1 + 0.01;
  const txt = (x, y, t, o = {}) => `<text x="${r1(x)}" y="${r1(y)}" font-size="${r2(o.size || fs)}" fill="${o.fill || '#55554d'}" text-anchor="${o.anchor || 'middle'}" font-family="system-ui,sans-serif"${o.bold ? ' font-weight="700"' : ''}${o.halo ? ` stroke="#fff" stroke-width="${r2(3 * u)}" paint-order="stroke" stroke-linejoin="round"` : ''}>${esc(t)}</text>`;
  const bal = (x, y, o) => { const on = sel === o.no; const col = on ? HOT : o.src === 'base' || o.src === 'joint' ? '#55554d' : '#1f6f5c'; return `<circle class="bal" cx="${r1(x)}" cy="${r1(y)}" r="${r2(on ? R * 1.15 : R)}" fill="${on ? '#fdf1dc' : '#fff'}" stroke="${col}" stroke-width="${r2((on ? 2 : 1.2) * u)}"/>${txt(x, y + 3.7 * u, o.no, { fill: col, bold: true, size: 10 * u })}`; };
  const grp = (o, inner) => `<g data-no="${o.no}">${inner}</g>`;
  const clipId = 'wic' + Math.random().toString(36).slice(2, 8);
  views.forEach((v, vi) => { const W = v.W, Y = y => y0 + (W - y); const body = [];
    out.push(txt(x0 - 32 * u, y0 + W / 2 + 3.5 * u, v.label, { anchor: 'end', size: 10 * u }));
    if (W >= 40 * u) out.push(txt(x0 - 32 * u, y0 + 8 * u, '先の縁', { anchor: 'end', size: 8 * u, fill: '#8a857a' }) + txt(x0 - 32 * u, y0 + W - 1.5 * u, '手前の縁', { anchor: 'end', size: 8 * u, fill: '#8a857a' }));
    body.push(`<path d="M${v.outline.map(([x, y]) => `${r1(x)},${r1(Y(y))}`).join('L')}Z" fill="#fbfaf5" stroke="#33332d" stroke-width="${r2(1.3 * u)}" stroke-linejoin="round"/>`);
    for (const hh of v.holes) { const cx = hh.x, cy = Y(hh.y), r = hh.d / 2; body.push(hh.rect ? `<rect x="${r1(cx - hh.rect.wx / 2)}" y="${r1(cy - hh.rect.hy / 2)}" width="${r1(hh.rect.wx)}" height="${r1(hh.rect.hy)}" fill="#fff" stroke="#33332d" stroke-width="${r2(u)}"/>` : hh.slot ? `<rect x="${r1(cx - (hh.slot.alongX ? hh.slot.len / 2 : r))}" y="${r1(cy - (hh.slot.alongX ? r : hh.slot.len / 2))}" width="${r1(hh.slot.alongX ? hh.slot.len : hh.d)}" height="${r1(hh.slot.alongX ? hh.d : hh.slot.len)}" rx="${r1(r)}" fill="#fff" stroke="#33332d" stroke-width="${r2(u)}"/>` : `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(Math.max(r, 1.2 * u))}" fill="#fff" stroke="#33332d" stroke-width="${r2(u)}"/>`); }
    if (cutS) body.push(`<line x1="${r1(x0)}" y1="${r1(y0 - 4 * u)}" x2="${r1(x0)}" y2="${r1(y0 + W + 4 * u)}" stroke="#8a857a" stroke-width="${r2(u)}" stroke-dasharray="${r2(4 * u)} ${r2(3 * u)}"/>`);
    if (cutE) body.push(`<line x1="${r1(x1)}" y1="${r1(y0 - 4 * u)}" x2="${r1(x1)}" y2="${r1(y0 + W + 4 * u)}" stroke="#8a857a" stroke-width="${r2(u)}" stroke-dasharray="${r2(4 * u)} ${r2(3 * u)}"/>`);
    // 番号を置く場所: 穴が面の上半分なら上、下半分なら下。まん中のときは交互。近い番号どうしは、横にずらして重ならないようにする
    const items = []; let alt = 0;
    for (const o of ops) { if (o.face !== v.key || o.z == null || o.type === 'cut' || !inWin(o.z)) continue; const sv = Math.min(W, Math.max(0, o.s != null ? o.s - v.s0 : o.box ? (o.box[1] + o.box[3]) / 2 - v.s0 : W / 2)); const up = sv > W / 2 + 0.5 ? true : sv < W / 2 - 0.5 ? false : (alt++ % 2) === 0; items.push({ o, x: Math.min(x1, Math.max(x0, o.z)), sv, up, bx: 0 }); }
    for (const side of [true, false]) { const a = items.filter(q => q.up === side).sort((p, q) => p.x - q.x); const g = 2 * R + 3 * u; a.forEach((q, i) => { q.bx = i ? Math.max(q.x, a[i - 1].bx + g) : q.x; }); const lim = x1 + 14 * u; for (let i = a.length - 1; i >= 0; i--) { const cap = i === a.length - 1 ? lim : a[i + 1].bx - g; if (a[i].bx > cap) a[i].bx = cap; } }
    const marksOf = (o, x, sv) => o.type === 'hole' && o.all ? o.all.filter(hh => hh.face === v.key).map(hh => ({ cx: hh.z, cy: Y(hh.s - v.s0), ...shapeOf(hh) })) : o.box ? [{ cx: (o.box[0] + o.box[2]) / 2, cy: Y((o.box[1] + o.box[3]) / 2 - v.s0), wx: o.box[2] - o.box[0], hy: o.box[3] - o.box[1], rx: 0 }] : [{ cx: x, cy: Y(sv), wx: o.d || 0, hy: o.d || 0, rx: (o.d || 0) / 2 }];
    // 寸法の数字を置く前に、ほかの印（穴・切欠き）と重ならないかを見る
    const obst = items.flatMap(q => marksOf(q.o, q.x, q.sv).map(m => ({ a: m.cx - m.wx / 2 - u, b: m.cx + m.wx / 2 + u, c: m.cy - m.hy / 2 - u, d: m.cy + m.hy / 2 + u })));
    const free = (a, b, c, d) => !obst.some(k => a < k.b && b > k.a && c < k.d && d > k.c);
    for (const q of items) { const { o, x, sv } = q; const on = sel === o.no; const yb = q.up ? y0 - 14 * u : y0 + W + 14 * u; const g = [];
      const lead = `<line x1="${r1(x)}" y1="${r1(Y(sv))}" x2="${r1(q.bx)}" y2="${r1(yb)}" stroke="${on ? HOT : '#8a857a'}" stroke-width="${r2((on ? 1.1 : 0.7) * u)}" stroke-dasharray="${r2(2.5 * u)} ${r2(2 * u)}"/>`;
      if (o.type === 'off') g.push(`<path d="M${r1(x - 5 * u)},${r1(Y(sv) - 5 * u)}L${r1(x + 5 * u)},${r1(Y(sv) + 5 * u)}M${r1(x + 5 * u)},${r1(Y(sv) - 5 * u)}L${r1(x - 5 * u)},${r1(Y(sv) + 5 * u)}" stroke="#b42318" stroke-width="${r2(1.2 * u)}"/>`);
      // 押せる範囲と、選んだときの強調（穴そのもの・切欠きの範囲）
      const marks = marksOf(o, x, sv);
      for (const m of marks) { const pad = on ? 2.5 * u : 0; const wx = Math.max(m.wx, 12 * u) + 2 * pad, hy = Math.max(m.hy, 12 * u) + 2 * pad; const rx = m.rx ? Math.min(wx, hy) / 2 : 2 * u; g.push(`<rect x="${r1(m.cx - wx / 2)}" y="${r1(m.cy - hy / 2)}" width="${r1(wx)}" height="${r1(hy)}" rx="${r1(rx)}" fill="${on ? '#e07a0022' : 'transparent'}" stroke="${on ? HOT : 'none'}" stroke-width="${r2(1.6 * u)}"/>`); }
      body.push(grp(o, g.join(''))); top.push(grp(o, lead + bal(q.bx, yb, o)));
      // 寸法線: 選んだ加工だけ。測る基準（始端・終端、手前の縁・先の縁・中心）から引く
      if (on && o.type !== 'off' && o.type !== 'stale') { const fromEnd = o.fx?.zRef === 'end'; const zd = fromEnd ? Lall : 0; const dz = Math.abs(o.z - zd); const yy = Y(sv); const tk = 3 * u;
        if (dz > 0.05) { const xa = Math.max(x0, Math.min(x1, zd)), xm = (Math.max(x0, Math.min(x1, Math.min(zd, o.z))) + Math.max(x0, Math.min(x1, Math.max(zd, o.z)))) / 2; body.push(`<path d="M${r1(xa)},${r1(yy)}L${r1(x)},${r1(yy)}M${r1(xa)},${r1(yy - tk)}L${r1(xa)},${r1(yy + tk)}" stroke="${HOT}" stroke-width="${r2(u)}" fill="none"/>`); const lab = String(r1(dz)), hw = lab.length * 3 * u + 1.5 * u, lo = Math.min(xa, x) + hw, hi = Math.max(xa, x) - hw; const okAt = t => free(t - hw, t + hw, yy - 12 * u, yy - 1.5 * u); let tx = null;
          if (hi >= lo) { const n = Math.max(1, Math.ceil((hi - lo) / (2 * u))); const cand = Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * i / n).sort((p, q2) => Math.abs(p - xm) - Math.abs(q2 - xm)); tx = okAt(xm) && xm >= lo && xm <= hi ? xm : cand.find(okAt) ?? null; }
          if (tx != null) top.push(txt(tx, yy - 3 * u, lab, { fill: HOT, bold: true, size: 10 * u, halo: true }));
          else { const own = marks.reduce((p, m) => Math.abs(m.cx - x) < Math.abs(p.cx - x) ? m : p, marks[0]); const dy = Math.max(own?.hy || 0, 12 * u) / 2 + 5 * u; top.push(txt(fromEnd ? x + 3 * u : x - 3 * u, yy - dy, lab, { fill: HOT, bold: true, size: 10 * u, anchor: fromEnd ? 'start' : 'end', halo: true })); } }
        if (o.s != null) { const sd = o.fx?.sRef === 's1' ? W : o.fx?.sRef === 'mid' ? W / 2 : 0; const ds = Math.abs(sv - sd); if (ds > 0.05) { body.push(`<path d="M${r1(x)},${r1(Y(sd))}L${r1(x)},${r1(yy)}M${r1(x - tk)},${r1(Y(sd))}L${r1(x + tk)},${r1(Y(sd))}" stroke="${HOT}" stroke-width="${r2(u)}" fill="none"/>`); const lab = String(r1(ds)), w2 = lab.length * 6 * u + 3 * u, ym = (Y(sd) + yy) / 2; const right = free(x + 3 * u, x + 3 * u + w2, ym - 6 * u, ym + 5 * u) || !free(x - 3 * u - w2, x - 3 * u, ym - 6 * u, ym + 5 * u); top.push(txt(right ? x + 4 * u : x - 4 * u, ym + 3.5 * u, lab, { fill: HOT, bold: true, size: 10 * u, anchor: right ? 'start' : 'end', halo: true })); } } } }
    out.push(`<g clip-path="url(#${clipId})">${body.join('')}</g>`);
    for (const o of ops) { if (o.type !== 'cut' || o.kind !== 'end') continue; const xe = o.end === 's' ? 0 : v.L; if (!inWin(xe)) continue; if (sel === o.no) out.push(`<line x1="${r1(xe)}" y1="${r1(y0 - 3 * u)}" x2="${r1(xe)}" y2="${r1(y0 + W + 3 * u)}" stroke="${HOT}" stroke-width="${r2(3 * u)}" stroke-linecap="round"/>`); if (vi === 0) top.push(grp(o, bal(o.end === 's' ? xe - 16 * u : xe + 16 * u, y0 + W / 2, o))); }
    if (vi === 0) out.push(txt(x0, y0 - 28 * u, cutS ? `始端から ${r1(x0)}` : '始端', { anchor: 'start', size: 10 * u }) + txt(x1, y0 - 28 * u, cutE ? `始端から ${r1(x1)}` : '終端', { anchor: 'end', size: 10 * u }));
    y0 += W + 56 * u; });
  const H = y0 - 56 * u + 42 * u; out.push(txt(x0 + Lw / 2, H - 8 * u, `L = ${r1(pm.length)}${win ? `（${r1(x0)} 〜 ${r1(x1)} を拡大）` : ''}`));
  const vb = `${r1(x0 - mL)} 0 ${r1(Lw + mL + mR)} ${r1(H)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" preserveAspectRatio="xMidYMid meet" style="max-height:${maxH}px"><defs><clipPath id="${clipId}"><rect x="${r1(x0 - 0.8 * u)}" y="0" width="${r1(Lw + 1.6 * u)}" height="${r1(H)}"/></clipPath></defs><rect x="${r1(x0 - mL)}" y="0" width="${r1(Lw + mL + mR)}" height="${r1(H)}" fill="#fff"/>${out.join('')}${top.join('')}</svg>`;
}
// 図の縦横の比（PDF に入れるとき、ゆがませない）
export function svgRatio(svg) { const m = /viewBox="([-\d. ]+)"/.exec(svg); if (!m) return 0.25; const a = m[1].trim().split(/\s+/).map(Number); return a[2] > 0 && a[3] > 0 ? a[3] / a[2] : 0.25; }
// 選んだ加工のまわりを拡大する範囲。数が多い並び（ピッチ）は、全部が入るように広げる
export function zoomWin(o, L) { if (!o || o.z == null || !(L > 0)) return null; const zs = o.all?.length ? o.all.map(hh => hh.z) : o.box ? [o.box[0], o.box[2]] : [o.z]; let a = Math.min(...zs, o.z), b = Math.max(...zs, o.z); const w = Math.max(400, b - a + 240); const c = (a + b) / 2; a = c - w / 2; b = c + w / 2; if (a < 0) { b -= a; a = 0; } if (b > L) { a = Math.max(0, a - (b - L)); b = L; } return b - a >= L - 0.5 ? null : [r1(a), r1(b)]; }

// ---- 書き出し ----
const moneyCols = o => [Math.round(o.unit), Math.round(o.amount)];
const safeCell = v => typeof v === 'string' && /^[=+\-@\t\r]/.test(v) && !/^[-+]?\d+(\.\d+)?$/.test(v) ? "'" + v : v; /* メモなどが = や @ で始まるとき、表計算ソフトで式として動かないようにする */
export function workInstTable(app, rows) { const money = seeMoney(app); return [[...OPS_HEAD, ...(money ? ['単価 ¥', '金額 ¥（1 本ぶん）'] : [])], ...rows.flatMap(r => opsRows(r.piece, r.ops, r.chk).map((line, i) => [...line.map(safeCell), ...(money ? moneyCols(r.ops[i]) : [])]))]; }
export function exportWorkInstCSV(app, rows = workInstData(app)) { download(`${app.project?.name || 'ANGLEX'}_加工指示（部材ごと）.csv`, csv(workInstTable(app, rows)), 'text/csv'); toast('加工指示（CSV）を書き出しました', 'ok'); }
// 長い鋼材は、図を何段かに分ける（1 段がおよそ 1800 mm。穴が見える大きさにする）
const figWins = (r) => { const L = r.piece.pt.length || 0; if (r.piece.pt.kind !== 'member' || !(L > 2400) || !r.ops.some(o => o.type !== 'cut' && o.z != null)) return [null]; const n = Math.ceil(L / 1800); return Array.from({ length: n }, (_, i) => [Math.round(i * L / n), Math.round((i + 1) * L / n)]); };
export async function workInstDoc(app, rows, { only = null } = {}) { const money = seeMoney(app); const list = only ? rows.filter(r => only.includes(r.no)) : rows; const sum = workInstSummary(rows); const secs = [];
  if (!only) secs.push({ heading: '部品の一覧', table: { cols: [{ label: '部品番号', w: 8 }, { label: 'サイズ', w: 22 }, { label: '長さ mm', w: 8, align: 'right' }, { label: '数量', w: 6, align: 'right' }, { label: '加工の数', w: 8, align: 'right' }, { label: '確認', w: 16 }, { label: '気を付ける点', w: 10, align: 'right' }, ...(money ? [{ label: '加工費（1 本）', w: 11, align: 'right' }, { label: '加工費（計）', w: 11, align: 'right' }] : [])], rows: rows.map(r => [r.no, r.piece.spec, r.piece.length, r.piece.qty, r.ops.length, `${CHECK_LABEL[r.st.state]}（${r.st.done}/${r.st.total}）`, r.warns.length || '', ...(money ? [yen(r.amount), yen(r.total)] : [])]), totals: [['部品の種類', `${sum.pieces}`], ['加工の数', `${sum.ops}`], ['確認済み', `${sum.done} / ${sum.ops}`], ...(money ? [['加工費の合計（切断・穴・加工の詳細）', yen(sum.total), true]] : [])] } });
  for (const r of list) { const pm = pieceModel(r.piece); const keys = new Set(r.chk?.k || []); const imgs = [];
    for (const win of figWins(r)) { try { const svg = opsSvg(pm, r.ops, null, { win }); const ratio = svgRatio(svg); const png = await svgToPng(svg, 1800, Math.round(1800 * ratio)); const w = Math.min(700, 230 / ratio); imgs.push({ dataUrl: png.dataUrl, w, hgt: w * ratio }); } catch (e) { console.warn(e); } }
    // 見出しと図と表の先頭は、同じページに置く（見出しだけがページの下に残らないようにする）
    secs.push({ need: 44 + (imgs[0] ? imgs[0].hgt + 10 : 0) + 60, heading: `${r.no}　${r.piece.kindName} ${r.piece.spec}　L = ${r.piece.length} mm　数量 ${r.piece.qty}　［${CHECK_LABEL[r.st.state]} ${r.st.done}/${r.st.total}${r.st.state === 'ok' && r.st.by ? '、' + r.st.by : ''}］`, text: [r.piece.names.join('／'), '使う金具: ' + r.piece.marks.join(' ')].filter(Boolean).join('　') });
    for (const im of imgs) secs.push({ image: { dataUrl: im.dataUrl, w: im.w } });
    secs.push({ table: { cols: [{ label: 'No', w: 4, align: 'right' }, { label: '加工', w: 20 }, { label: '面', w: 9 }, { label: '位置 mm', w: 22 }, { label: '内容', w: 20 }, { label: '個数', w: 5, align: 'right' }, { label: '公差', w: 7 }, { label: '方法', w: 8 }, { label: 'メモ', w: 14 }, { label: '確認', w: 5 }, ...(money ? [{ label: '金額', w: 8, align: 'right' }] : [])], rows: r.ops.map(o => [o.no, o.label, o.faceName, o.pos, [o.text || '', o.pitch ? `ピッチ ${o.pitch}` : ''].filter(Boolean).join('、'), o.qty, o.fx?.tol ? '±' + o.fx.tol : '一般', o.fx?.how ? FAB_HOWS[o.fx.how] : '', o.fx?.memo || '', o.type === 'stale' ? '' : keys.has(o.key) ? '済' : '未', ...(money ? [yen(o.amount)] : [])]) } });
    if (r.warns.length) secs.push({ text: '気を付ける点: ' + r.warns.map(w => w.text).join(' ／ ') }); }
  secs.push({ heading: '読み方', text: ['・位置は、書いてある基準（始端・終端、手前の縁・先の縁・中心）から測った値。単位は mm。', '・公差が「一般」の所は、工場の一般公差。± の指定がある所は、その値で仕上げる。', '・「確認」は、この画面で加工 1 つずつを確かめた記録。確かめた後で中身を変えると「未」に戻る。', ...(money ? ['・金額は、単価 × 公差の割増 + 追加の金額。割増と単価は見本の値で、案件の単価に合わせて変える。'] : [])].join('\n') });
  return { title: only && list.length === 1 ? `加工指示 ${list[0].no}` : '加工指示（部材ごと）', subtitle: app.project?.name || '', landscape: true, footer: 'ANGLEX 加工指示', meta: [['作成', new Date().toLocaleDateString('ja-JP')], ['部品の種類', `${rows.length}`], ['確認済み', `${sum.done} / ${sum.ops}`]], sections: secs }; }
export async function exportWorkInstPDF(app, rows = workInstData(app), opt = {}) { if (!rows.length) { toast('加工を指示できる鋼材がありません。先に金具を置いてください', 'warn'); return; } let t = null; try { t = toast('加工指示を作っています…', 'info', 60000); const doc = await workInstDoc(app, rows, opt); await downloadPdf(`${app.project?.name || 'ANGLEX'}_加工指示（部材ごと）${opt.only?.length === 1 ? '_' + opt.only[0] : ''}.pdf`, doc); toast('加工指示（PDF）を書き出しました', 'ok'); } catch (e) { console.warn(e); toast('書き出せませんでした: ' + errText(e), 'bad'); } finally { t?.remove?.(); } }

// ---- 画面 ----
// 3 列: 左 = 部品の一覧 / 中 = 図と加工の表（図は動かない。表だけが流れる）/ 右 = 選んだ加工の数字（位置・寸法・公差…）
// 入力は change で確定して描き直す。描き直しても、次に入れる欄・押したボタンが効くように、フォーカスとクリックを引き継ぐ。
const GROUPS = [['穴', ['hole', 'slot', 'tap', 'window', 'csink', 'cbore', 'vent']], ['切欠き', ['v', 'rect', 'u', 'arc', 'slit', 'cope']], ['角・端', ['chamfer', 'scallop', 'round', 'miter']], ['曲げ・指示', ['bend', 'nut', 'bevel', 'mark', 'grind']]];
const SRC_CHIP = { fab: ['足した', 'fab'], edit: ['直した', 'edit'], joint: ['接合', ''], jointop: ['つなぎ目', ''] };
const priceLine = o => `単価 ${yen(o.rate)}${o.factor > 1 ? ` × 公差の割増 ${o.factor}` : ''}${o.yen ? ` + 追加 ${yen(o.yen)}` : ''}${o.qty > 1 ? ` = ${yen(o.unit)}／か所 × ${o.qty} か所` : ''} = ${yen(o.amount)}`;
export function openWorkInst(app, { instId = null, no = null } = {}) {
  css(); const edit = canEdit(app), check = canCheck(app), money = seeMoney(app);
  const S = { ref: null, sel: null, scope: 'all', useIdx: 0, filter: 'all', addKind: 'hole', addFace: null, zoom: false, next: null, down: null, lastK: null, focusRow: null, reveal: false };
  const body = h('div', { class: 'wi-root' }); let rows = [], gen = 0, peek = null;
  const endPeek = () => { if (!peek) return; peek.chip.remove(); document.removeEventListener('keydown', peek.key, true); peek = null; dlg.back.style.display = ''; };
  const dlg = modal({ title: '加工指示（部材ごと・ミリ単位）', wide: true, body, cls: 'workinst', onClose: () => { endPeek(); try { app.isolatePart?.(null); } catch { } } });
  const opt = () => ({ scope: S.scope, useIdx: S.useIdx });
  const rowOf = () => rows.find(r => S.ref && r.piece.uses.some(u => u.instId === S.ref.instId && u.partIndex === S.ref.partIndex)) || null;
  const pick = r => { const i = S.scope === 'one' ? Math.min(S.useIdx, r.piece.uses.length - 1) : 0; S.useIdx = S.scope === 'one' ? i : 0; S.ref = { ...r.piece.uses[i] }; };
  const selOp = r => { if (!S.sel || !r) return null; const s = S.sel; return r.ops.find(o => (s.fabId && o.fabId === s.fabId) || (s.editId && o.editId === s.editId) || (s.cut && o.type === 'cut' && o.end === s.cut)) || r.ops.find(o => s.at && o.face === s.at[0] && o.type === s.type && Math.abs((o.z ?? 0) - s.at[1]) < 0.06 && Math.abs((o.s ?? 0) - s.at[2]) < 0.06) || (!s.fabId && !s.editId && !s.at ? r.ops.find(o => o.no === s.no && o.type === s.type) : null) || null; };
  const remember = o => { S.sel = o ? { no: o.no, type: o.type, fabId: o.fabId || null, editId: o.editId || null, cut: o.type === 'cut' ? (o.end || null) : null, at: o.z != null && o.s != null ? [o.face, o.z, o.s] : null } : null; };
  const select = o => { remember(o); S.reveal = !!o; draw(); };
  const after = msg => { draw(); if (msg) toast(msg, 'ok', 1500); };
  const filtered = () => rows.filter(x => S.filter === 'open' ? x.st.state !== 'ok' : S.filter === 'changed' ? x.st.state === 'changed' : S.filter === 'warn' ? x.warns.length : true);
  const undo = redo => { const m = app.model; const ok = redo ? m.redo?.() : m.undo?.(); if (!ok) { toast(redo ? 'やり直す操作がありません' : '元に戻す操作がありません', 'info', 1200); return; } app.afterReload?.(); draw(); toast(redo ? 'やり直しました' : '元に戻しました', 'info', 1200); };
  // 3D で見る: この画面をいったん隠して、3D でその部材だけを見せる。下の「加工指示に戻る」か Esc で戻る
  const show3D = r => { try { const u = S.ref || r.piece.uses[0]; app.select?.(u.instId); app.isolatePart?.({ instId: u.instId, index: u.partIndex }); } catch { } if (peek) return;
    const chip = h('button', { class: 'wi-peek', 'data-act': 'wi-back', onClick: () => endPeek() }, `加工指示に戻る（${r.no}）`); const key = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); endPeek(); } };
    peek = { chip, key }; dlg.back.style.display = 'none'; document.body.append(chip); document.addEventListener('keydown', key, true); };

  // ---- フォーカスとクリックの引き継ぎ ----
  const ident = t => { if (!t?.closest) return null; let e;
    if ((e = t.closest('.wi-side [data-k]'))) return `.wi-side [data-k="${e.dataset.k}"]`;
    if ((e = t.closest('[data-k=chk]'))) { const tr = e.closest('tr[data-key]'); return tr ? `tr[data-key="${tr.dataset.key}"] [data-k=chk]` : null; }
    if ((e = t.closest('[data-act]'))) return `[data-act="${e.dataset.act}"]`;
    if ((e = t.closest('tr[data-key]'))) return `tr[data-key="${e.dataset.key}"]`;
    if ((e = t.closest('.wi-item[data-use]'))) return `.wi-item[data-use="${e.dataset.use}"]`;
    if ((e = t.closest('.wi-card[data-card]'))) return `.wi-card[data-card="${e.dataset.card}"]`;
    return null; };
  body.addEventListener('change', e => { const k = e.target?.dataset?.k; if (k && e.target.closest('.wi-side')) S.lastK = k; }, true);
  body.addEventListener('mousedown', e => { S.down = e.button === 0 ? { sel: ident(e.target), gen, at: performance.now() } : null; }, true);
  body.addEventListener('mouseup', e => { const d = S.down; S.down = null; if (!d || d.gen === gen || !d.sel || d.sel.startsWith('.wi-side [data-k')) return; const el = body.querySelector(d.sel); const at = document.elementFromPoint(e.clientX, e.clientY); if (el && !el.disabled && at && el.contains(at)) el.click(); }, true);
  body.addEventListener('keydown', e => { const t = e.target; if (!t?.closest) return;
    if (t.closest('.wi-side') && (e.key === 'Tab' || e.key === 'Enter') && t.matches('input,select')) { let nx = t; if (e.key === 'Tab') { const all = [...body.querySelectorAll('.wi-side input, .wi-side select, .wi-side button')].filter(x => !x.disabled); nx = all[all.indexOf(t) + (e.shiftKey ? -1 : 1)] || null; } S.next = { sel: nx ? ident(nx) : null, at: performance.now() }; return; }
    if (t.matches('tr[data-key]')) { const r = rowOf(); if (!r) return; const i = r.ops.findIndex(o => o.key === t.dataset.key); if (i < 0) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const nx = r.ops[i + (e.key === 'ArrowDown' ? 1 : -1)]; if (nx) { S.focusRow = nx.key; select(nx); } }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); S.focusRow = t.dataset.key; select(selOp(r) === r.ops[i] ? null : r.ops[i]); } }
    else if ((e.key === 'Enter' || e.key === ' ') && t.matches('.wi-item')) { e.preventDefault(); t.click(); } });
  body.addEventListener('focusin', e => { if (S.next?.sel && e.target?.matches?.(S.next.sel)) S.next = null; /* 何も変えずに次の欄へ移ったとき */ });
  dlg.box.addEventListener('keydown', e => { const inField = e.target?.matches?.('input,textarea,select');
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y') && !inField && edit) { e.preventDefault(); e.stopPropagation(); undo(e.shiftKey || e.key === 'y' || e.key === 'Y'); }
    else if (e.key === 'Escape' && !inField && S.sel && selOp(rowOf())) { e.preventDefault(); e.stopPropagation(); select(null); } });

  // ---- 右の欄: 選んだ加工の数字 ----
  const form = (r, o) => { const pt = r.piece.pt; const L = pt.length || 0; const p = parseSpec(pt.spec); const info = p ? faceInfo(p, L) : {}; const fi = o.face ? info[o.face] : null; const f = o.fabId ? r.feats.find(x => x.id === o.fabId) : null; const zs = f || o.was ? zShiftOf(app, S.ref) : 0; const dis = !edit;
    const sel = (k, cur, list, on, d = dis) => h('select', { 'data-k': k, disabled: d, onChange: e => on(e.target.value) }, list.map(([v, t]) => h('option', { value: v, selected: String(cur ?? '') === String(v) }, t)));
    // 数字の欄。空や数字でない値は、元の値に戻す。範囲の外は、範囲の端に直す
    const numIn = (k, v, on, { step = 0.1, d = dis, min = null, max = null, dec = 2 } = {}) => { const shown = v == null || v === '' ? '' : String(dec === 1 ? r1(v) : r2(v)); return h('input', { type: 'number', inputmode: 'decimal', step, 'data-k': k, value: shown, disabled: d, min, max, onChange: e => { const raw = e.target.value; const x = +raw; if (raw === '' || !Number.isFinite(x)) { e.target.value = shown; return; } on(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, x))); } }); };
    const txtIn = (k, v, on, d = dis) => h('input', { type: 'text', 'data-k': k, value: v || '', maxlength: 80, disabled: d, onChange: e => on(e.target.value.trim()) });
    const lab = (t, ...c) => h('label', {}, t, ...c); const wide = (t, ...c) => h('label', { class: 'wide' }, t, ...c);
    const sec = (cap, items) => { const a = items.flat().filter(Boolean); return a.length ? h('div', { class: 'wi-sec' }, h('div', { class: 'cap' }, cap), a) : null; };
    const finish = (cur, set) => sec('仕上げ', [lab(FIELD_LABEL.tol, sel('tol', cur.tol || 0, FAB_TOLS.map(([v, t]) => [v, t]), v => set({ tol: +v }))), lab(FIELD_LABEL.how, sel('how', cur.how || '', Object.entries(FAB_HOWS), v => set({ how: v }))), wide(FIELD_LABEL.memo, txtIn('memo', cur.memo, v => set({ memo: v })))]);
    const idx = r.ops.indexOf(o); const go = d => { const nx = r.ops[idx + d]; if (nx) select(nx); };
    const warns = r.warns.filter(w => w.no === o.no); const keys = new Set(r.chk?.k || []); const done = keys.has(o.key);
    const out = [h('div', { class: 'wi-nav' }, h('button', { class: 'btn sm', 'data-act': 'wi-prev', disabled: idx <= 0, title: '前の加工', 'aria-label': '前の加工', onClick: () => go(-1) }, '◀'), h('span', { class: 'n' }, `${idx + 1} / ${r.ops.length}`), h('button', { class: 'btn sm', 'data-act': 'wi-next', disabled: idx >= r.ops.length - 1, title: '次の加工', 'aria-label': '次の加工', onClick: () => go(1) }, '▶'), h('span', { class: 'sp' }), h('button', { class: 'btn sm', 'data-act': 'wi-desel', title: '選ぶのをやめて、部材のまとめに戻る（Esc）', onClick: () => select(null) }, '選択を外す')),
      h('div', { class: 't' }, `${o.no}　${o.label}`, h('span', {}, [o.faceName, o.pos, o.text].filter(Boolean).join('　'))),
      warns.map(w => h('div', { class: 'wi-warn ' + w.level }, '⚠ ' + w.text))];
    const price = () => money && o.type !== 'stale' ? h('div', { class: 'price', 'data-wi': 'price' }, priceLine(o)) : null;
    if (f) { const K = FAB_KINDS[f.kind]; const set = patch => { const mine = wiFeatureIdAt(app, r, f.id, S.ref); const n = wiPatchFeature(app, r, f.id, patch, opt()); S.sel = { fabId: mine, type: o.type }; const want = S.scope === 'one' ? 1 : new Set(r.piece.uses.map(u => u.instId)).size; after(); if (n && n < want) toast(`同じ形の金具 ${want} 台のうち、${n} 台だけ直しました（残りは、加工の中身が少し違います）`, 'warn', 4000); }; const pos = [], dim = [];
      for (const key of K.fields) {
        if (key === 'z') pos.push(wide('長さ方向の位置 mm', h('div', { class: 'pair' }, sel('zRef', f.zRef || 'start', Object.entries(Z_REFS), v => set({ zRef: v })), numIn('z', zFrom((+f.z || 0) + zs, L, f.zRef), v => set({ z: zTo(v, L, f.zRef) }), { dec: 1 }))));
        else if (key === 's') { if (fi) pos.push(wide('幅方向の位置 mm', h('div', { class: 'pair' }, sel('sRef', f.sRef || 's0', Object.entries(S_REFS), v => set({ sRef: v })), numIn('s', sFrom(+f.s || 0, fi, f.sRef), v => set({ s: r2(sTo(v, fi, f.sRef)) }), { dec: 1 })))); }
        else if (key === 'edge') pos.push(lab(FIELD_LABEL.edge, sel('edge', f.edge, [['s0', '手前の縁'], ['s1', '先の縁']], v => set({ edge: v }))));
        else if (key === 'end') pos.push(lab(FIELD_LABEL.end, sel('end', f.end, [['start', '始端'], ['end', '終端']], v => set({ end: v }))));
        else if (key === 'dir') dim.push(lab(FIELD_LABEL.dir, sel('dir', f.dir, [['z', '長さ方向'], ['s', '幅方向']], v => set({ dir: v }))));
        else if (key === 'M') dim.push(lab(FIELD_LABEL.M, sel('M', f.M, Object.keys(TAP_DRILL).map(v => [v, `${v}（下穴 φ${TAP_DRILL[v]}）`]), v => set({ M: v }))));
        else if (key === 'note') dim.push(wide(FIELD_LABEL.note, txtIn('note', f.note, v => set({ note: v }))));
        else dim.push(lab(FIELD_LABEL[key], numIn(key, f[key], v => set({ [key]: v }), { step: key === 'ang' ? 0.5 : 0.1, min: key === 'ang' ? null : 0 }))); }
      out.push(sec('位置', pos), sec('寸法', dim));
      if (canPattern(f.kind)) out.push(sec('並べる（同じ加工をくり返す）', [lab('個数', numIn('n', f.n || 1, v => set({ n: Math.round(v), ...(v > 1 && !(+f.pitch > 0) ? { pitch: 50 } : {}) }), { step: 1, min: 1, max: 60 })), lab(FIELD_LABEL.pitch, numIn('pitch', f.pitch || '', v => set({ pitch: v }), { d: dis || !(+f.n > 1), min: 0 })), K.geo === 'hole' ? lab(FIELD_LABEL.pdir, sel('pdir', f.pdir || 'z', [['z', '長さ方向'], ['s', '幅方向']], v => set({ pdir: v }), dis || !(+f.n > 1))) : null]));
      out.push(finish(f, set)); if (money) out.push(sec('金額', [lab(FIELD_LABEL.yen, numIn('yen', f.yen || 0, v => set({ yen: Math.round(v) }), { step: 10, min: 0, max: 9999999 })), h('div', { class: 'wide' }, price())]));
      if (edit) out.push(h('div', { class: 'acts' }, h('button', { class: 'btn sm', 'data-act': 'wi-dup', onClick: () => { const id = wiDuplicateFeature(app, r, f.id, opt()); S.sel = { fabId: id }; S.reveal = true; after('複製しました。位置を直してください'); } }, '複製'), h('button', { class: 'btn sm danger', 'data-act': 'wi-del', onClick: () => { wiRemoveFeature(app, r, f.id, opt()); S.sel = null; after('消しました（「元に戻す」で戻せます）'); } }, 'この加工を消す'))); }
    else if (o.type === 'hole' && (o.src === 'base' || o.src === 'edit')) { const e = { tol: o.fx?.tol, how: o.fx?.how, memo: o.fx?.memo, zRef: o.fx?.zRef, sRef: o.fx?.sRef }; const set = patch => { wiEditHole(app, r, o, patch, opt()); if ('z' in patch || 's' in patch) S.sel = { ...S.sel, at: [o.face, patch.z ?? o.z, patch.s ?? o.s], editId: o.editId }; after(); };
      out.push(sec('位置', [wide('長さ方向の位置 mm', h('div', { class: 'pair' }, sel('zRef', e.zRef || 'start', Object.entries(Z_REFS), v => set({ zRef: v })), numIn('z', zFrom(o.z, L, e.zRef), v => set({ z: r2(zTo(v, L, e.zRef)) }), { dec: 1 }))), fi ? wide('幅方向の位置 mm', h('div', { class: 'pair' }, sel('sRef', e.sRef || 's0', Object.entries(S_REFS), v => set({ sRef: v })), numIn('s', sFrom(o.s, fi, e.sRef), v => set({ s: r2(sTo(v, fi, e.sRef)) }), { dec: 1 }))) : null]),
        sec('寸法', [lab(o.hole.slot || o.hole.rect ? '穴の幅 mm' : '穴径 mm', numIn('dia', o.d, v => set({ dia: v }), { d: dis || !!o.hole.rect || o.hole.kind === 'tap', min: 1 })), o.hole.slot && o.hole.slot.len > o.d ? lab('長穴の長さ mm', h('input', { type: 'text', value: String(r1(o.hole.slot.len)), disabled: true, title: '長穴の長さは、金具の寸法で決まります' })) : null]), finish(e, set), money ? sec('金額', [h('div', { class: 'wide' }, price())]) : null);
      out.push(h('div', { class: 'acts' }, edit ? h('button', { class: 'btn sm danger', 'data-act': 'wi-off', onClick: () => { wiEditHole(app, r, o, { off: true }, opt()); S.sel = null; after('この穴は、あけない指示にしました（「元に戻す」で戻せます）'); } }, 'この穴をあけない') : null, edit && o.src === 'edit' ? h('button', { class: 'btn sm', 'data-act': 'wi-reset', onClick: () => { const n = wiResetEdit(app, r, o.editId, opt()); S.sel = null; if (n) after('元の形に戻しました'); else { draw(); toast('戻せませんでした（この金具には、この修正がありません）', 'warn'); } } }, '元の形に戻す') : null), o.was ? h('div', { class: 'hint', 'data-wi': 'was' }, `元の形: 始端から ${r1(o.was.z + zs)}、手前の縁から ${r1(o.was.s - (fi?.s0 || 0))}、φ${r1(o.was.d)}`) : null, h('div', { class: 'hint' }, 'ボルトで留める相手の部材の穴は、いっしょには動きません。相手の側も同じだけ直してください。')); }
    else if (o.type === 'cut' && o.kind === 'end' && pt.kind === 'member') { const le = pt.lenEdit?.[o.end] || {}; const set = patch => { wiSetLen(app, r, o.end, patch, opt()); S.sel = { cut: o.end, type: 'cut' }; after(); };
      out.push(sec('長さ', [lab(`${o.end === 's' ? '始端' : '終端'}を伸ばす（＋）・切る（−）mm`, numIn('d', le.d || 0, v => set({ d: v }), { min: 5 - (L - (le.d || 0)) })), lab('今の全長 mm', h('input', { type: 'text', value: String(r1(L)), disabled: true, 'data-k': 'L' }))]), finish(le, set), money ? sec('金額', [h('div', { class: 'wide' }, price())]) : null, h('div', { class: 'hint' }, '穴や切欠きは、今ある位置のまま動きません（始端を切ると、始端からの寸法がその分だけ変わります）。公差は、この端の切断の公差です。')); }
    else if (o.type === 'off' || o.type === 'stale') out.push(h('div', { class: 'hint' }, o.text || (o.type === 'off' ? '元の形の穴を、あけない指示にしています。' : '')), edit ? h('div', { class: 'acts' }, h('button', { class: 'btn sm', 'data-act': 'wi-reset', onClick: () => { const n = wiResetEdit(app, r, o.editId, opt()); S.sel = null; if (n) after(o.type === 'off' ? '穴を元に戻しました' : '修正を消しました'); else { draw(); toast('戻せませんでした（この金具には、この修正がありません）', 'warn'); } } }, o.type === 'off' ? 'この穴を元に戻す（あける）' : 'この修正を消す')) : null);
    else out.push(money ? price() : null, h('div', { class: 'hint' }, o.src === 'joint' ? 'この穴は、金具どうしの接合（ボルト）で決まります。接合の設定を変えると動きます。' : o.src === 'jointop' ? 'この切欠きは「つなぎ目の処理」で決まります。つなぎ目の処理の画面で変えます。' : o.type === 'cut' ? 'この切断は、鋼材の種類と寸法で決まります。' : 'この加工は、金具の形で決まります。寸法を変えるときは、金具の寸法を変えます。'));
    // 確認: この加工を確かめた／確認して、次の未確認の加工へ
    if (o.type !== 'stale') { const nextOpen = () => { const rest = [...r.ops.slice(idx + 1), ...r.ops.slice(0, idx)].filter(x => x.type !== 'stale' && !keys.has(x.key)); return rest[0] || null; };
      out.push(h('div', { class: 'wi-okrow' }, h('label', {}, h('input', { type: 'checkbox', 'data-act': 'wi-ok1', checked: done, disabled: !check, onChange: ev => { wiConfirm(app, r, [o.key], ev.target.checked); draw(); } }), 'この加工を確かめた'), check ? h('button', { class: 'btn sm primary', 'data-act': 'wi-oknext', onClick: () => { const nx = nextOpen(); if (!done) wiConfirm(app, r, [o.key], true); if (nx) { remember(nx); S.reveal = true; after(); } else { S.sel = null; after(`${r.no} の加工は、すべて確認済みです`); } } }, done ? '次の未確認へ ▶' : '確認して次へ ▶') : null)); }
    if (!edit) out.push(h('div', { class: 'hint' }, check ? '加工の中身を変えられるのは設計の役割です。工場の役割は、確認を付けられます。' : '見るだけの役割です。'));
    return h('div', { class: 'wi-form', 'data-wi': 'form' }, out.flat().filter(Boolean)); };
  // 右の欄（何も選んでいないとき）: この部材のまとめ
  const overview = r => { const g = { cut: 0, hole: 0, fab: 0 }; for (const o of r.ops) g[o.group] = (g[o.group] || 0) + o.amount; const pct = r.st.total ? Math.round(r.st.done / r.st.total * 100) : 100;
    return h('div', { class: 'wi-form', 'data-wi': 'overview' }, h('div', { class: 't' }, `${r.no} のまとめ`, h('span', {}, `${r.piece.kindName} ${r.piece.spec}　L = ${r.piece.length} mm　× ${r.piece.qty}`)),
      h('p', { class: 'wi-note', 'data-wi': 'pickhint' }, '表の行か、図の番号・穴を押すと、ここに数字の入力欄が出ます（位置・寸法・公差・加工の方法・メモ）。'),
      h('div', { class: 'wi-sec' }, h('div', { class: 'cap' }, `確認　${r.st.done} / ${r.st.total}`), h('div', { class: 'wide wi-bar' }, h('i', { style: { width: pct + '%' } }))),
      r.warns.length ? h('div', { class: 'wi-sec' }, h('div', { class: 'cap' }, `気を付ける点　${r.warns.length}`), r.warns.map(w => h('button', { class: 'wide wi-warn link ' + w.level, onClick: () => { const q = r.ops.find(x => x.no === w.no); if (q) select(q); } }, '⚠ ' + w.text))) : null,
      money ? h('div', { class: 'wi-sec' }, h('div', { class: 'cap' }, '加工費（1 本ぶん）'), h('div', { class: 'wide wi-kv' }, h('span', {}, '切断'), h('b', {}, yen(g.cut || 0)), h('span', {}, '穴'), h('b', {}, yen(g.hole || 0)), h('span', {}, '加工の詳細'), h('b', {}, yen(g.fab || 0)), h('span', {}, '合計'), h('b', {}, yen(r.amount)), r.piece.qty > 1 ? [h('span', {}, `× ${r.piece.qty} 本`), h('b', {}, yen(r.total))] : null)) : null,
      h('p', { class: 'wi-note' }, edit ? '数字は 0.1 mm 刻みで入れられます。入れた指示は、3D・重量・単品図・定尺の拾い・見積（切断・穴・加工の詳細）にそのまま入ります。' : check ? '加工の中身を変えられるのは設計の役割です。工場の役割は、確認を付けられます。' : '見るだけの役割です。'),
      money ? h('p', { class: 'wi-note' }, '金額 = 単価 × 公差の割増（±0.5 以下 1.2、±0.3 以下 1.35、±0.2 以下 1.5、±0.1 以下 2）+ 追加の金額。割増と単価は見本の値です。') : null); };

  const draw = () => { gen++; const q = s => body.querySelector(s); const keep = { l: q('.wi-list')?.scrollTop || 0, lx: q('.wi-list')?.scrollLeft || 0, c: q('.wi-scroll')?.scrollTop || 0, s: q('.wi-side')?.scrollTop || 0, selNo: q('.wi-ops tr.on')?.dataset.key || null };
    rows = workInstData(app); const sum = workInstSummary(rows);
    if (!S.ref && rows.length) { const want = no ? rows.find(r => r.no === no) : instId ? rows.find(r => r.piece.uses.some(u => u.instId === instId)) : null; pick(want || rows[0]); }
    let r = rowOf(); if (!r && rows.length) { pick(rows[0]); r = rowOf(); S.sel = null; } if (r && S.scope === 'one') S.useIdx = Math.max(0, r.piece.uses.findIndex(u => u.instId === S.ref.instId && u.partIndex === S.ref.partIndex)); body.innerHTML = '';
    if (!rows.length) { body.append(h('p', {}, '加工を指示できる鋼材がありません。先に金具を置いてください。')); return; }
    const card = (key, n, t, cls = '') => h('button', { class: `wi-card ${cls}` + (S.filter === key ? ' on' : ''), 'data-card': key, 'aria-pressed': S.filter === key ? 'true' : 'false', disabled: key !== 'all' && !n && S.filter !== key, title: key === 'all' ? 'すべての部品を出す' : '押すと、当てはまる部品だけに絞ります。もう一度押すと戻ります', onClick: () => { S.filter = S.filter === key ? 'all' : key; const sh = filtered(); if (sh.length && !sh.includes(rowOf())) { S.scope = 'all'; S.useIdx = 0; pick(sh[0]); S.sel = null; } draw(); } }, h('b', {}, String(n)), h('span', {}, t));
    const m = app.model;
    body.append(h('div', { class: 'wi-cards' }, card('all', sum.pieces, `部品の種類（${sum.qty} 本）`), card('open', sum.open, `未確認の加工（全 ${sum.ops}）`, sum.open ? 'warn' : 'ok'), card('changed', sum.changed, '確認後に変更あり', sum.changed ? 'warn' : ''), card('warn', sum.warn, '気を付ける点', sum.bad ? 'bad' : sum.warn ? 'warn' : 'ok'), money ? h('div', { class: 'wi-card flat', 'data-card': 'money' }, h('b', {}, yen(sum.total)), h('span', {}, '加工費の合計（切断・穴・加工の詳細）')) : null,
      h('div', { class: 'wi-tools' }, edit ? [h('button', { class: 'btn sm', 'data-act': 'wi-undo', disabled: !m.undoStack?.length, title: '元に戻す（Ctrl+Z）', onClick: () => undo(false) }, '↶ 元に戻す'), h('button', { class: 'btn sm', 'data-act': 'wi-redo', disabled: !m.redoStack?.length, title: 'やり直す（Ctrl+Y）', onClick: () => undo(true) }, '↷ やり直す'), h('span', { class: 'sep' })] : null, h('button', { class: 'btn sm', 'data-act': 'wi-csv', onClick: () => exportWorkInstCSV(app, rows) }, 'CSV'), h('button', { class: 'btn sm primary', 'data-act': 'wi-pdf', onClick: () => exportWorkInstPDF(app, rows) }, '加工指示を書き出す（PDF）'))));
    const shown = filtered(); const listed = r && !shown.includes(r) ? rows.filter(x => x === r || shown.includes(x)) : shown;
    const list = h('div', { class: 'wi-list' }, listed.map(x => h('div', { class: 'wi-item' + (x === r ? ' on' : '') + (shown.includes(x) ? '' : ' out'), role: 'button', tabindex: '0', 'data-piece': x.no, 'data-use': `${x.piece.uses[0].instId}:${x.piece.uses[0].partIndex}`, 'data-state': x.st.state, title: shown.includes(x) ? '' : '今の絞り込みには当てはまりません（開いている部品なので、残しています）', onClick: () => { S.scope = 'all'; S.useIdx = 0; pick(x); S.sel = null; draw(); } }, h('div', { class: 't' }, h('b', {}, x.no), h('span', {}, x.piece.spec), h('span', { class: 'q' }, `×${x.piece.qty}`)), h('div', { class: 's' }, `L ${x.piece.length}　${x.piece.names.slice(0, 2).join('／')}`), h('div', {}, h('span', { class: 'wi-chip ' + x.st.state }, `${CHECK_LABEL[x.st.state]} ${x.st.done}/${x.st.total}`), x.warns.length ? h('span', { class: 'wi-chip ' + (x.warns.some(w => w.level === 'bad') ? 'bad' : 'warn') }, `注意 ${x.warns.length}`) : null, money ? h('span', { class: 'wi-chip' }, yen(x.amount)) : null))), shown.length ? null : h('p', { class: 'wi-note', style: { padding: '8px' } }, 'この条件に当てはまる部品はありません'));
    const center = h('div', { class: 'wi-center' }); let side = h('div', { class: 'wi-side', 'data-wi': 'side' });
    if (r) { const pt = r.piece.pt; const pm = pieceModel(r.piece); const o = selOp(r); const p = parseSpec(pt.spec); const faces = p ? holeFaces(p) : []; if (!faces.includes(S.addFace)) S.addFace = faces[0] || null; const keys = new Set(r.chk?.k || []); const warnBy = new Map(); for (const w of r.warns) { if (!warnBy.has(w.no)) warnBy.set(w.no, []); warnBy.get(w.no).push(w); }
      center.append(h('div', { class: 'wi-head' }, h('h4', {}, `${r.no}　`, h('span', { class: 'kn' }, `${r.piece.kindName} `), `${r.piece.spec}　L = ${r.piece.length} mm`), h('span', { class: 'wi-chip ' + r.st.state, 'data-wi': 'state' }, `${CHECK_LABEL[r.st.state]} ${r.st.done}/${r.st.total}`), r.st.state === 'ok' && r.st.by ? h('span', { class: 'wi-note' }, `${r.st.by}　${ymd(r.st.at)}`) : null, h('span', { class: 'sp' }),
        r.piece.uses.length > 1 ? [h('select', { 'data-wi': 'scope', 'aria-label': '直す範囲', title: '直す範囲: 同じ形の部材をまとめて直すか、1 本だけ直すか', disabled: !edit, onChange: e => { const v = e.target.value; if (v === 'all') { S.scope = 'all'; S.useIdx = 0; } else { S.scope = 'one'; S.useIdx = +v; } S.ref = { ...r.piece.uses[S.useIdx] }; S.sel = null; draw(); } }, h('option', { value: 'all', selected: S.scope === 'all' }, `同じ形の ${r.piece.uses.length} 本すべてを直す`), r.piece.uses.map((u, i) => h('option', { value: i, selected: S.scope === 'one' && S.useIdx === i }, `この 1 本だけ: ${u.mark} ${u.name || ''}`)))] : h('span', { class: 'wi-note' }, `使う金具: ${r.piece.marks.join(' ')}`),
        h('button', { class: 'btn sm', 'data-act': 'wi-3d', title: 'この画面をいったん隠して、3D でこの部材だけを見ます', onClick: () => show3D(r) }, '3D で見る')));
      const canZoom = pt.kind === 'member' && (pt.length || 0) > 500; const win = S.zoom && canZoom && o ? zoomWin(o, pt.length || 0) : null;
      const view = h('div', { class: 'wi-view', 'data-wi': 'view' }); view.innerHTML = opsSvg(pm, r.ops, o?.no ?? null, { win }); view.addEventListener('click', ev => { const g = ev.target.closest?.('[data-no]'); if (!g) return; const x = r.ops.find(y => y.no === +g.getAttribute('data-no')); if (x) select(x); });
      center.append(view); const zoomBtn = canZoom ? [h('span', { class: 'sp' }), S.zoom && !win ? h('span', { class: 'wi-note' }, o ? 'この加工は、全体が入っています' : '加工を選ぶと、そのまわりを拡大します') : null, h('button', { class: 'btn sm' + (S.zoom ? ' on' : ''), 'data-act': 'wi-zoom', 'aria-pressed': S.zoom ? 'true' : 'false', title: '選んだ加工のまわり（およそ 400 mm）を大きく見せます。長い鋼材の穴を確かめるときに', onClick: () => { S.zoom = !S.zoom; draw(); } }, S.zoom ? '拡大をやめる' : '選んだ所を拡大')] : null; const canAdd = edit && r.editable && faces.length;
      if (canAdd || zoomBtn) center.append(h('div', { class: 'wi-add' }, !canAdd ? zoomBtn : [h('b', {}, '加工を足す'), h('select', { 'data-wi': 'addkind', 'aria-label': '足す加工の種類', onChange: e => { S.addKind = e.target.value; } }, GROUPS.map(([g, ks]) => h('optgroup', { label: g }, ks.map(k => h('option', { value: k, selected: S.addKind === k }, FAB_KINDS[k].label))))), h('select', { 'data-wi': 'addface', 'aria-label': '足す面', onChange: e => { S.addFace = e.target.value; } }, faces.map(fc => h('option', { value: fc, selected: S.addFace === fc }, FACE_LABEL[fc] || fc))), h('button', { class: 'btn sm primary', 'data-act': 'wi-add', title: '面のまん中に置きます。右の欄で、位置と寸法を数字で直します', onClick: () => { const id = wiAddFeature(app, r, S.addKind, S.addFace, opt()); if (!id) { toast('この面には足せません', 'warn'); return; } S.sel = { fabId: id }; S.reveal = true; S.next = { sel: '.wi-side [data-k="z"]', at: performance.now() }; after(`${FAB_KINDS[S.addKind].label}を足しました。右の欄で、位置と寸法を数字で直してください`); } }, '＋ 足す'), h('button', { class: 'btn sm', 'data-act': 'wi-fab', title: '図の上で、押して置く・引いて動かす画面を開きます', onClick: () => { const u = S.ref; dlg.close(); import('./fab.js').then(x => x.openFabEditor(app, { instId: u.instId, partIndex: u.partIndex })); } }, '図の上で足す'), zoomBtn]));
      const chips = x => { const a = []; const sc = SRC_CHIP[x.src]; if (sc) a.push(h('span', { class: 'wi-chip ' + sc[1], title: SRC_LABEL[x.src] || '' }, sc[0])); if (x.fx?.how) a.push(h('span', { class: 'wi-chip' }, FAB_HOWS[x.fx.how])); return a; };
      const detail = x => [x.faceName, x.text || '', x.pitch ? `ピッチ ${x.pitch}（${x.pdir === 's' ? '幅方向' : '長さ方向'}）` : '', x.fx?.memo ? `メモ: ${x.fx.memo}` : ''].filter(Boolean).join('　');
      const hot = (noX, on) => view.querySelectorAll(`[data-no="${noX}"]`).forEach(g => g.classList.toggle('hot', on));
      const table = h('table', { class: 'wi-ops', 'data-wi': 'ops' }, h('thead', {}, h('tr', {}, h('th', { title: 'この加工を確かめたら、印を付けます' }, '確認'), h('th', {}, 'No'), h('th', {}, '加工'), h('th', {}, '位置 mm'), h('th', { class: 'r' }, '個数'), h('th', {}, '公差'), money ? h('th', { class: 'r' }, '金額') : null)), h('tbody', {}, r.ops.map(x => h('tr', { class: x === o ? 'on' : '', tabindex: '0', 'aria-selected': x === o ? 'true' : 'false', 'data-op': x.no, 'data-type': x.type, 'data-src': x.src, 'data-key': x.key, 'data-done': keys.has(x.key) ? '1' : '0', onMouseenter: () => hot(x.no, true), onMouseleave: () => hot(x.no, false), onClick: ev => { if (ev.target.closest('input')) return; select(x === o ? null : x); } },
        h('td', { class: 'c' }, x.type === 'stale' ? '' : h('input', { type: 'checkbox', 'data-k': 'chk', checked: keys.has(x.key), disabled: !check, title: 'この加工を確かめた', 'aria-label': `加工 ${x.no} を確かめた`, onChange: ev => { wiConfirm(app, r, [x.key], ev.target.checked); draw(); } })), h('td', { class: 'no' }, String(x.no)), h('td', {}, h('div', { class: 'l' }, h('b', {}, x.label), chips(x)), detail(x) ? h('div', { class: 'd' }, detail(x)) : null, (warnBy.get(x.no) || []).map(w => h('div', { class: 'w ' + w.level }, '⚠ ' + w.text))), h('td', {}, x.pos), h('td', { class: 'r' }, String(x.qty)), h('td', {}, x.fx?.tol ? '±' + x.fx.tol : '一般'), money ? h('td', { class: 'r', title: priceLine(x) }, yen(x.amount)) : null))),
        money ? h('tfoot', {}, h('tr', {}, h('td', { colSpan: 6, style: { textAlign: 'right' } }, `この部材の加工費（1 本ぶん）${r.piece.qty > 1 ? `　× ${r.piece.qty} 本 = ${yen(r.total)}` : ''}`), h('td', { class: 'r', 'data-wi': 'amount' }, yen(r.amount)))) : null);
      center.append(h('div', { class: 'wi-scroll' }, table));
      const nextPiece = () => { const i = rows.indexOf(r); return [...rows.slice(i + 1), ...rows.slice(0, i)].find(x => x.st.state !== 'ok') || null; }; const np = nextPiece(); const bad = r.warns.filter(w => w.level === 'bad').length;
      center.append(h('div', { class: 'wi-foot' }, check ? h('button', { class: 'btn sm primary', 'data-act': 'wi-confirm', disabled: r.st.state === 'ok', title: `${r.no} の加工を、すべて確かめたことにします`, onClick: async () => { if (bad && !(await confirmDialog(`気を付ける点（赤）が ${bad} 件残っています。それでも、${r.no} の加工をすべて確認済みにしますか？`, { ok: '確認済みにする', cancel: 'やめる' }))) return; wiConfirm(app, r, true); after(`${r.no} を確認済みにしました`); } }, 'すべて確認済みにする') : null, check && r.st.done ? h('button', { class: 'btn sm', 'data-act': 'wi-unconfirm', onClick: () => { wiConfirm(app, r, false); after('確認を外しました'); } }, '確認を外す') : null, np ? h('button', { class: 'btn sm', 'data-act': 'wi-nextpiece', title: `${np.no} ${np.piece.spec}`, onClick: () => { S.scope = 'all'; S.useIdx = 0; pick(np); S.sel = null; draw(); body.querySelector('.wi-item.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } }, '次の未確認の部材 ▶') : null, h('span', { class: 'sp' }), h('button', { class: 'btn sm', 'data-act': 'wi-pdf1', title: 'この部材の加工指示だけを PDF に書き出します', onClick: () => exportWorkInstPDF(app, rows, { only: [r.no] }) }, 'この部材の PDF'), h('button', { class: 'btn sm', 'data-act': 'wi-piece', title: 'この部材の単品図（割図）を開きます', onClick: async () => { const P = await import('./pieceDrawing.js'); P.openPieceDrawings(app, { no: r.no }); } }, '単品図')));
      if (o) side.classList.add('sel'); side.append(o ? form(r, o) : overview(r)); }
    body.append(h('div', { class: 'wi-wrap' }, list, center, side));
    // 描き直した後: 流した位置、選んだ行、次に入れる欄を元に戻す
    const nl = q('.wi-list'), nc = q('.wi-scroll'), ns = q('.wi-side'); if (nl) { nl.scrollTop = keep.l; nl.scrollLeft = keep.lx; } if (nc) nc.scrollTop = keep.c; const onRow = q('.wi-ops tr.on'); if (ns) ns.scrollTop = onRow && onRow.dataset.key === keep.selNo ? keep.s : 0;
    if (S.reveal && onRow) { onRow.scrollIntoView?.({ block: 'nearest' }); if (ns && getComputedStyle(q('.wi-wrap')).display === 'flex') ns.scrollIntoView?.({ block: 'nearest' }); /* 幅のせまい画面（縦に並ぶ）では、数字の欄が見える所まで流す */ } S.reveal = false;
    const now = performance.now(); let fsel = null; if (S.focusRow) fsel = `tr[data-key="${S.focusRow}"]`; else if (S.next && now - S.next.at < 800) fsel = S.next.sel; else if (S.down && S.down.gen !== gen && now - S.down.at < 1500) fsel = S.down.sel?.startsWith('.wi-side [data-k') ? S.down.sel : null; else if (S.lastK) fsel = `.wi-side [data-k="${S.lastK}"]`;
    S.next = null; S.lastK = null; S.focusRow = null;
    if (fsel) { const el = q(fsel); if (el && !el.disabled) { el.focus(); if (el.tagName === 'INPUT' && el.type !== 'checkbox') { try { el.select(); } catch { } } } } };
  draw();
  return { close: dlg.close, redraw: draw, state: S, rows: () => rows };
}
