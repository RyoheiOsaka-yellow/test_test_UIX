// 部材ごとの加工指示: 鋼材 1 本・板 1 枚ごとに、加工を 1 つずつ並べる（切断・穴・切欠き・指示）。
// ここは計算だけ。画面は js/ui/workInst.js、金額は js/bim/cost.js の costOps が付ける。
//   - 元の形の修正（金具ごとの params.partEdits に JSON で持つ）:
//       { id, pi, kind: 'len', end: 's'|'e', d: ＋で伸ばす／−で短くする mm, tol, memo }
//       { id, pi, kind: 'hole', at: [面, z, s, 径]（修正する前の穴）, dz, ds, dia, off: あけない, tol, how, memo }
//   - 確認の記録（params.fabCheck に JSON で持つ）: { 部品の番号: { k: [確かめた加工の鍵…], by, at } }。
//     加工の中身が変わると鍵が変わるので、変えた加工だけが「未確認」に戻る。
import { parseSpec, faceInfo, FACE_LABEL } from '../geo/profiles.js';
import { FAB_KINDS, FAB_HOWS, fxText } from './fab.js';

const r1 = v => Math.round(v * 10) / 10; const num = (v, d = 0) => Number.isFinite(+v) ? +v : d;
export const editId = () => 'E' + Math.random().toString(36).slice(2, 8);
export function parsePartEdits(v) { try { const a = JSON.parse((typeof v === 'string' ? v : v?.params?.partEdits) || '[]'); return Array.isArray(a) ? a.filter(e => e && Number.isInteger(e.pi) && (e.kind === 'len' ? (e.end === 's' || e.end === 'e') : e.kind === 'hole' && Array.isArray(e.at) && e.at.length === 4)) : []; } catch { return []; } }
const fxOfEdit = e => { const o = {}; if (+e.tol > 0) o.tol = +e.tol; if (e.how && FAB_HOWS[e.how]) o.how = e.how; if (e.memo) o.memo = String(e.memo).slice(0, 80); if (e.zRef === 'end') o.zRef = 'end'; if (e.sRef === 's1' || e.sRef === 'mid') o.sRef = e.sRef; return Object.keys(o).length ? o : null; };
const sameHole = (h, at) => h.face === at[0] && Math.abs(h.z - at[1]) < 0.06 && Math.abs(h.s - at[2]) < 0.06 && Math.abs((h.d || 0) - at[3]) < 0.06;

// 元の穴の修正（位置をずらす・径を変える・あけない）。加工の詳細（fab）を足す前に呼ぶ。当てはまる穴が無い修正は pt.staleEdits に残す
export function applyHoleEdits(parts, edits) {
  for (const e of edits || []) { if (e.kind !== 'hole') continue; const pt = parts[e.pi]; if (!pt || pt.ref || !['member', 'plate'].includes(pt.kind)) continue;
    const i = (pt.holes || []).findIndex(h => !h.fab && !h.edit && sameHole(h, e.at)); if (i < 0) { (pt.staleEdits ||= []).push({ ...e }); continue; }
    const h0 = pt.holes[i]; const was = { z: h0.z, s: h0.s, d: h0.d };
    if (e.off) { pt.holes = pt.holes.filter((_, k) => k !== i); (pt.offHoles ||= []).push({ face: h0.face, z: h0.z, s: h0.s, d: h0.d, edit: e.id, memo: e.memo || '' }); continue; }
    const h = { ...h0, z: h0.z + num(e.dz), s: h0.s + num(e.ds), edit: e.id, was }; if (+e.dia > 0) h.d = +e.dia; const fx = fxOfEdit(e); if (fx) h.fx = fx; pt.holes = pt.holes.map((q, k) => k === i ? h : q); }
  return parts;
}
// 端の長さの調整（＋で伸ばす、−で短くする）。穴・切欠きは、今ある位置のまま動かさない（始端を切ると、始端からの寸法がその分だけ変わる）。
// 加工の詳細（fab）を足した後、つなぎ目の処理の前に呼ぶ
export function applyLenEdits(parts, edits) {
  for (const e of edits || []) { if (e.kind !== 'len') continue; const pt = parts[e.pi]; if (!pt || pt.ref || pt.kind !== 'member') continue; const L0 = pt.length || 0; let d = r1(num(e.d)); if (L0 + d < 5) d = r1(5 - L0);
    if (Math.abs(d) > 1e-6) { if (e.end === 's') { if (pt.pl) { const ez = pt.pl.basis[2]; pt.pl = { pos: [pt.pl.pos[0] - ez[0] * d, pt.pl.pos[1] - ez[1] * d, pt.pl.pos[2] - ez[2] * d], basis: pt.pl.basis }; }
        for (const hh of pt.holes || []) hh.z += d; if (pt.notches) pt.notches = pt.notches.map(nn => ({ ...nn, pts: nn.pts.map(([z, s]) => [z + d, s]), ...(nn.closed ? { closed: nn.closed.map(([z, s]) => [z + d, s]) } : {}) })); if (pt.marks) pt.marks = pt.marks.map(m => m.z != null ? { ...m, z: +m.z + d } : m); if (pt.offHoles) pt.offHoles = pt.offHoles.map(o => ({ ...o, z: o.z + d })); if (pt.bends) pt.bends = pt.bends.map(b => ({ ...b, z: b.z + d })); }
      pt.length = r1(L0 + d); }
    (pt.lenEdit ||= {})[e.end] = { id: e.id, d: r1(d), ...(+e.tol > 0 ? { tol: +e.tol } : {}), ...(e.memo ? { memo: String(e.memo).slice(0, 80) } : {}), ...(e.how && FAB_HOWS[e.how] ? { how: e.how } : {}) }; }
  return parts;
}

// 加工の詳細（fab）の z は「長さを直す前の始端」から測って持つ。長さを直した後の部品に入れる前に、始端が動いた分だけ足す。
// 長さの調整 → 加工の詳細 の順に入れるので、伸ばした先にも加工を置け、端に付く加工（面取り・スカラップなど）は新しい端に付く
export function fabForParts(parts, feats) { return (feats || []).map(f => { const d = parts[f.pi]?.lenEdit?.s?.d || 0; return d && 'z' in f ? { ...f, z: (+f.z || 0) + d } : f; }); }

// ---- 加工の一覧（1 本ぶん）----
const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 33) ^ c; } return ((a >>> 0) * 4096 + (b >>> 0)).toString(36); };
// 表の穴の欄に書く短い文。角穴・タップ・皿もみ・ザグリは形が分かる言い方で、丸穴と長穴はこれまでどおり φ と寸法だけ
export const holeShort = h => h.rect || ['tap', 'csink', 'cbore', 'vent'].includes(h.kind) ? holeText(h) : h.slot ? `長穴${r1(h.d)}×${r1(h.slot.len)}` : `φ${r1(h.d)}`;
// 穴のほかの加工（切欠き・斜めの切断・指示）を 1 行ずつの文にする
export const otherWork = pt => { try { return listOps(pt).filter(o => ['notch', 'mark'].includes(o.type) || (o.type === 'cut' && (/斜め/.test(o.text || '') || o.lenD))).map(o => [o.label, o.face ? o.face + '面' : '', o.type === 'cut' ? '' : o.pos, o.text].filter(Boolean).join(' ') + (o.qty > 1 && o.type !== 'cut' ? ` ×${o.qty}` : '')); } catch { return []; } };
export const holeText = h => h.kind === 'tap' ? `タップ穴 ${h.M || ''}（下穴 φ${r1(h.d)}）` : h.rect ? `角穴 ${r1(h.rect.w)}×${r1(h.rect.h)}` : h.slot && h.slot.len > h.d ? `長穴 ${r1(h.d)}×${r1(h.slot.len)}（${h.slot.dir === 's' ? '幅方向' : '長さ方向'}）` : (h.kind === 'csink' ? `皿もみ 穴 φ${r1(h.d)}、皿径 φ${r1(h.cd || h.d * 2)}` : h.kind === 'cbore' ? `ザグリ 穴 φ${r1(h.d)}、ザグリ φ${r1(h.cd || h.d * 2)} 深さ ${r1(h.dep || 0)}` : h.kind === 'vent' ? `めっき抜き穴 φ${r1(h.d)}` : `丸穴 φ${r1(h.d)}`);
const cutText = c => { if (!c || (!c.kx && !c.ky)) return '直角'; const a = k => r1(Math.atan(Math.abs(k)) * 180 / Math.PI); return '斜め ' + [c.kx ? `${a(c.kx)}°（断面の横方向）` : '', c.ky ? `${a(c.ky)}°（断面の縦方向）` : ''].filter(Boolean).join('・'); };
export const SRC_LABEL = { base: '元の形', joint: '接合', fab: '足した加工', edit: '元の形を修正', jointop: 'つなぎ目の処理' };
// 位置の文（選んだ基準から測った値）
export function posText(op, fi, L) { const a = []; const f = fi?.[op.face]; if (op.z != null) a.push(op.fx?.zRef === 'end' ? `終端から ${r1(L - op.z)}` : `始端から ${r1(op.z)}`); if (op.s != null && f) a.push(op.fx?.sRef === 's1' ? `先の縁から ${r1(f.s1 - op.s)}` : op.fx?.sRef === 'mid' ? `中心から ${r1(op.s - (f.s0 + f.s1) / 2)}` : `手前の縁から ${r1(op.s - f.s0)}`); return a.join('、'); }
// pt（加工を全部入れた後の部品）→ 加工の一覧。金額はここでは付けない
export function listOps(pt) {
  const ops = []; const L = pt.length || 0; const p = parseSpec(pt.spec); let fi = null; try { fi = p ? faceInfo(p, L) : null; } catch { fi = null; }
  const add = o => { const x = { qty: 1, face: null, z: null, s: null, fx: null, ...o }; ops.push(x); return x; };
  if (pt.kind === 'plate') add({ type: 'cut', kind: 'outline', label: '外形の切断', text: '4 辺', qty: 4, src: 'base' });
  else for (const end of ['s', 'e']) { const le = pt.lenEdit?.[end]; add({ type: 'cut', kind: 'end', end, label: end === 's' ? '始端の切断' : '終端の切断', text: cutText(pt.cuts?.[end]) + (le && le.d ? `、長さの調整 ${le.d > 0 ? '+' : ''}${le.d} mm` : ''), z: end === 's' ? 0 : L, src: le ? 'edit' : 'base', editId: le?.id || null, lenD: le?.d || 0, fx: le && (le.tol || le.memo || le.how) ? { ...(le.tol ? { tol: le.tol } : {}), ...(le.memo ? { memo: le.memo } : {}), ...(le.how ? { how: le.how } : {}) } : null }); }
  const byFab = new Map(); const holes = [...(pt.holes || [])].sort((a, b) => String(a.face).localeCompare(String(b.face)) || a.z - b.z || a.s - b.s);
  for (const h of holes) { if (h.fab && byFab.has(h.fab)) { const o = byFab.get(h.fab); o.qty++; o.all.push(h); continue; } const o = { type: 'hole', kind: h.kind || 'round', label: holeText(h), face: h.face, z: h.z, s: h.s, d: h.d, hole: h, all: [h], src: h.fab ? 'fab' : h.edit ? 'edit' : h.id ? 'joint' : 'base', fabId: h.fab || null, editId: h.edit || null, was: h.was || null, fx: h.fx || null }; const x = add(o); if (h.fab) byFab.set(h.fab, x); }
  for (const o of ops) if (o.type === 'hole' && o.qty > 1) { const a = o.all[0], b = o.all[1]; o.pitch = r1(Math.hypot(b.z - a.z, b.s - a.s)); o.pdir = Math.abs(b.s - a.s) > Math.abs(b.z - a.z) ? 's' : 'z'; const far = o.pdir === 'z' && o.fx?.zRef === 'end' ? o.all.reduce((m, q) => q.z > m.z ? q : m) : o.pdir === 's' && o.fx?.sRef === 's1' ? o.all.reduce((m, q) => q.s > m.s ? q : m) : null; if (far) { o.z = far.z; o.s = far.s; o.hole = far; } }
  const byN = new Map(); for (const nn of pt.notches || []) { const zs = nn.pts.map(q => q[0]), ss = nn.pts.map(q => q[1]); const z0 = Math.min(...zs), z1 = Math.max(...zs), s0 = Math.min(...ss), s1 = Math.max(...ss); if (nn.fab && byN.has(nn.fab)) { const g = byN.get(nn.fab); g.qty++; g.boxes.push([r1(z0), r1(s0), r1(z1), r1(s1)]); continue; } const o = { type: 'notch', kind: nn.kind || 'notch', label: nn.label || FAB_KINDS[nn.kind]?.label || '切欠き', face: nn.face, z: r1((z0 + z1) / 2), s: null, text: `長さ方向 ${r1(z1 - z0)} × 幅方向 ${r1(s1 - s0)} mm`, box: [r1(z0), r1(s0), r1(z1), r1(s1)], boxes: [[r1(z0), r1(s0), r1(z1), r1(s1)]], src: nn.fab ? 'fab' : 'jointop', fabId: nn.fab || null, fx: nn.fx || null }; const x = add(o); if (nn.fab) byN.set(nn.fab, x); }
  for (const m of pt.marks || []) { const K = FAB_KINDS[m.kind]; const isFab = !!(K && m.id && Number.isInteger(m.pi)); add({ type: 'mark', kind: m.kind || 'note', label: K?.label || 'けがき・指示', face: m.face || null, z: m.z != null ? +m.z : (m.end ? (m.end === 'end' ? L : 0) : null), s: m.s != null ? +m.s : null, text: [m.ang != null && K?.fields.includes('ang') ? `${m.ang}°` : '', m.M && K?.fields.includes('M') ? m.M : '', m.note || m.text || ''].filter(Boolean).join(' '), src: isFab ? 'fab' : 'base', fabId: isFab ? m.id : null, fx: isFab ? ({ ...(+m.tol > 0 ? { tol: +m.tol } : {}), ...(m.how && FAB_HOWS[m.how] ? { how: m.how } : {}), ...(m.memo ? { memo: m.memo } : {}), ...(m.zRef === 'end' ? { zRef: 'end' } : {}), ...(+m.yen > 0 ? { yen: Math.round(+m.yen) } : {}) }) : null }); }
  for (const o of pt.offHoles || []) add({ type: 'off', kind: 'off', label: `あけない穴（元の形の φ${r1(o.d)}）`, face: o.face, z: o.z, s: o.s, d: o.d, text: o.memo || '', src: 'edit', editId: o.edit, qty: 1 });
  for (const e of pt.staleEdits || []) add({ type: 'stale', kind: 'stale', label: '当てはまらない修正', face: e.at[0], z: e.at[1], s: e.at[2], text: `元の形に、この位置の φ${r1(e.at[3])} の穴がありません（寸法を変えた後かもしれません）`, src: 'edit', editId: e.id });
  ops.forEach((o, i) => { if (o.fx && !Object.keys(o.fx).length) o.fx = null; o.no = i + 1; o.faceName = o.face ? (FACE_LABEL[o.face] || o.face) : ''; o.pos = posText(o, fi, L); o.tol = o.fx?.tol || 0; o.yen = o.fx?.yen || 0;
    o.key = hash(JSON.stringify([o.type, o.kind, o.end || '', o.face || '', o.z != null ? r1(o.z) : '', o.s != null ? r1(o.s) : '', o.d != null ? r1(o.d) : '', o.label, o.text || '', o.qty, o.pitch || '', o.pdir || '', o.lenD || '', o.fx ? [o.fx.tol || '', o.fx.how || '', o.fx.memo || '', o.fx.zRef || '', o.fx.sRef || '', o.fx.yen || ''] : '', o.type === 'cut' ? r1(L) : '', pt.spec || '', o.pos || '', o.boxes || ''])); });
  return ops;
}

// ---- 確認の記録 ----
export function parseChecks(inst) { try { const v = JSON.parse(inst?.params?.fabCheck || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
// state: none = まだ何も確かめていない / part = 一部だけ / changed = 確認した後に変わった加工がある / ok = 全部確認済み
export function checkState(ops, chk) { const real = ops.filter(o => o.type !== 'stale'); const keys = new Set(chk?.k || []); const done = real.filter(o => keys.has(o.key)).length; const total = real.length; const gone = [...keys].filter(k => !real.some(o => o.key === k)).length; /* 確認した後で、消えた・変わった加工 */ const state = done === total ? (total && chk?.full && gone ? 'changed' : 'ok') : !chk || !keys.size ? 'none' : chk.full ? 'changed' : 'part'; return { done, total, state, by: chk?.by || '', at: chk?.at || '' }; }
export const CHECK_LABEL = { none: '未確認', part: '確認の途中', changed: '変更あり（再確認）', ok: '確認済み' };

// ---- 気を付ける点（目安。最後は加工する人が判断する）----
export function opWarnings(pt, ops, { feats = [] } = {}) {
  const out = []; const p = parseSpec(pt.spec); if (!p) return out; let fi; try { fi = faceInfo(p, pt.length || 0); } catch { return out; } const L = pt.length || 0;
  const hs = ops.filter(o => o.type === 'hole');
  for (const o of hs) for (const h of o.all) { const f = fi[h.face]; if (!f) continue; const d = h.rect ? Math.min(h.rect.w, h.rect.h) : (h.d || 0); const half = h.rect ? h.rect.h / 2 : h.slot?.dir === 's' ? Math.max(d, h.slot.len) / 2 : d / 2; const zh = h.rect ? h.rect.w / 2 : h.slot && h.slot.dir !== 's' ? Math.max(d, h.slot.len) / 2 : d / 2;
    if (h.s - half < f.s0 - 0.01 || h.s + half > f.s1 + 0.01 || h.z - zh < -0.01 || h.z + zh > f.L + 0.01) { out.push({ no: o.no, level: 'bad', text: `${o.label}: 部材の外にはみ出します` }); break; }
    const lo = p.kind === 'L' ? (p.t || 0) + 0.6 * d : 1.2 * d; const e0 = h.s - f.s0, e1 = f.s1 - h.s; if (o.src !== 'base' && o.src !== 'joint' && (e0 < lo - 0.01 || e1 < 1.2 * d - 0.01)) { out.push({ no: o.no, level: 'warn', text: `${o.label}: 縁に近い（縁まで ${r1(Math.min(e0, e1))} mm。目安は 穴径 × 1.2 = ${r1(1.2 * d)} mm 以上）` }); break; }
    if (o.src !== 'base' && o.src !== 'joint' && (h.z < 1.2 * d - 0.01 || f.L - h.z < 1.2 * d - 0.01)) { out.push({ no: o.no, level: 'warn', text: `${o.label}: 端に近い（端まで ${r1(Math.min(h.z, f.L - h.z))} mm。目安は 穴径 × 1.2 = ${r1(1.2 * d)} mm 以上）` }); break; } }
  const flat = hs.flatMap(o => o.all.map(h => ({ o, h }))); const seen = new Set();
  for (let i = 0; i < flat.length; i++) for (let j = i + 1; j < flat.length; j++) { const a = flat[i], b = flat[j]; if (a.h.face !== b.h.face) continue; if ((a.o.src === 'base' || a.o.src === 'joint') && (b.o.src === 'base' || b.o.src === 'joint')) continue; const c = Math.hypot(a.h.z - b.h.z, a.h.s - b.h.s); const need = 2.5 * Math.max(a.h.d || 0, b.h.d || 0); if (c < need - 0.01) { const k = Math.min(a.o.no, b.o.no) + '|' + Math.max(a.o.no, b.o.no); if (seen.has(k)) continue; seen.add(k); out.push({ no: Math.max(a.o.no, b.o.no), level: c < (a.h.d + b.h.d) / 2 ? 'bad' : 'warn', text: c < (a.h.d + b.h.d) / 2 ? `加工 ${a.o.no} と ${b.o.no}: 穴が重なっています（中心の間 ${r1(c)} mm）` : `加工 ${a.o.no} と ${b.o.no}: 穴どうしが近い（中心の間 ${r1(c)} mm。目安は 穴径 × 2.5 = ${r1(need)} mm 以上）` }); } }
  for (const f of feats) { const n = Math.round(+f.n || 1); if (n > 1 && +f.pitch > 0) { const o = ops.find(q => q.fabId === f.id); if (o && o.qty < n) out.push({ no: o.no, level: 'warn', text: `${o.label}: ${n} 個の指示のうち、部材に入るのは ${o.qty} 個だけです（ピッチの先が部材から出ます）` }); } }
  for (const o of ops) { if (o.type === 'stale') out.push({ no: o.no, level: 'bad', text: `加工 ${o.no}: ${o.text}` }); if (o.type === 'cut' && o.lenD && L < 20) out.push({ no: o.no, level: 'warn', text: '長さがとても短くなっています' }); }
  return out;
}

// ---- 書き出し用の表 ----
export const OPS_HEAD = ['部品番号', '部材の名前', 'サイズ', '長さ mm', '数量', 'No', '加工', '面', '位置', '寸法・内容', '個数', '公差', '加工の方法', 'メモ', '元', '確認'];
export function opsRows(piece, ops, chk) { const keys = new Set(chk?.k || []); return ops.map(o => [piece.no, piece.names?.join('／') || '', piece.spec, piece.length, piece.qty, o.no, o.label, o.faceName, o.pos, [o.text || '', o.pitch ? `ピッチ ${o.pitch}（${o.pdir === 's' ? '幅方向' : '長さ方向'}）` : ''].filter(Boolean).join('、'), o.qty, o.fx?.tol ? '±' + o.fx.tol : '一般', o.fx?.how ? FAB_HOWS[o.fx.how] : '', o.fx?.memo || '', SRC_LABEL[o.src] || '', o.type === 'stale' ? '' : keys.has(o.key) ? '済' : '未']); }
export { fxText };
