// 単品図（割図）: 鋼材 1 本・板 1 枚ごとの図面のもとになるデータ。同じ形の部材は 1 つにまとめて、部品番号と数量を付ける。
// ここは計算だけ。図（SVG・DXF）は、このデータから js/ui/pieceDrawing.js が描く。
//   面の図の座標: x = 長さ方向（始端が 0）、y = 幅方向（面の手前の縁が 0）
import * as THREE from 'three';
import { parseSpec, decompose, assignHoles, assignNotches, plateOutline, faceInfo, cutDepth, cutsDSL, cutsLabel, sectionOutline, sectionBox, FACE_LABEL } from '../geo/profiles.js';
import { memberWeight, KG, effMaterial } from './weight.js';
import { steelName, finishName } from '../core/naming.js';
import { STEEL_KIND } from './partlist.js';
import { FAB_KINDS, fxText } from './fab.js';
import { listOps } from './workinst.js';

const r1 = v => Math.round(v * 10) / 10;
const KIND_ORDER = ['H', 'C', 'LC', 'L', 'SQ', 'PIPE', 'RB', 'FB', 'PL'];
// 同じ形かどうかを決める文字列（鋼材・材質・仕上げ・長さ・穴・斜め切り・切欠き・加工の指示）
export function pieceSignature(pt) { const p = parseSpec(pt.spec); if (!p) return null;
  const holes = (pt.holes || []).map(h => [h.face, r1(h.z), r1(h.s), r1(h.d), h.slot ? r1(h.slot.len) + (h.slot.dir || 'z') : '', h.rect ? r1(h.rect.w) + 'x' + r1(h.rect.h) : '', ['tap', 'csink', 'cbore', 'vent'].includes(h.kind) ? h.kind + (h.M || '') + (h.cd ? 'c' + r1(h.cd) : '') + (h.dep ? 'd' + r1(h.dep) : '') : '', ...(h.fx ? [JSON.stringify(h.fx)] : [])].join(',')).sort();
  const notches = (pt.notches || []).map(n => n.face + ':' + n.pts.map(q => r1(q[0]) + ',' + r1(q[1])).join(' ') + (n.fx ? JSON.stringify(n.fx) : '')).sort();
  const marks = (pt.marks || []).map(m => [m.kind, m.face, r1(+m.z || 0), r1(+m.s || 0), m.end || '', m.edge || '', r1(+m.ang || 0), m.text || '', m.note || '', ...(m.M ? ['M:' + m.M] : []), ...(m.tol || m.how || m.memo || m.yen ? [m.tol || '', m.how || '', m.memo || '', m.yen || ''] : [])].join(',')).sort();
  return JSON.stringify([p.kind, p.key, effMaterial(pt), pt.finish || '', r1(pt.length || 0), holes, cutsDSL(pt.cuts), notches, marks, ...(pt.lenEdit && Object.values(pt.lenEdit).some(e => e.tol || e.memo || e.how) ? [JSON.stringify(pt.lenEdit, ['s', 'e', 'tol', 'memo', 'how'])] : [])]); }

// entries: [{ inst, parts }] → 部品（同じ形をまとめたもの）の配列。番号は P-01 から
export function collectPieces(entries, { rules = {} } = {}) {
  const map = new Map();
  for (const { inst, parts } of entries) (parts || []).forEach((pt, pi) => { if (pt.ref || !['member', 'plate', 'pipe'].includes(pt.kind)) return; const sig = pieceSignature(pt); if (!sig) return; let o = map.get(sig); if (!o) { o = { sig, pt, qty: 0, uses: [] }; map.set(sig, o); } const q = pt.qty || 1; o.qty += q; o.uses.push({ mark: inst.mark, instId: inst.id, partIndex: pi, name: pt.name || '', qty: q }); });
  const list = [...map.values()].map(o => { const p = parseSpec(o.pt.spec); const w = memberWeight(o.pt); return { ...o, p, kind: p.kind, kindName: (STEEL_KIND[p.kind] || (() => '鋼材'))(p), spec: p.kind === 'PL' ? `PL-${p.t}×${Math.round(p.w || 0)}×${Math.round(p.h || o.pt.length || 0)}` : steelName(o.pt.spec, { ...rules, prefix: false }), material: effMaterial(o.pt), finish: finishName(o.pt.finish || '', rules), finishCode: o.pt.finish || '', length: r1(p.kind === 'PL' ? (p.h || o.pt.length || 0) : (o.pt.length || 0)), each: w ? w.total : 0, total: w ? KG(w.total * o.qty) : 0, holeCount: w ? w.holeCount + w.slotCount : 0 }; });
  list.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.spec.localeCompare(b.spec, 'ja', { numeric: true }) || b.length - a.length || a.sig.localeCompare(b.sig));
  const pad = String(list.length).length < 2 ? 2 : String(list.length).length; list.forEach((o, i) => { o.no = 'P-' + String(i + 1).padStart(pad, '0'); o.names = [...new Set(o.uses.map(u => u.name).filter(Boolean))]; o.marks = [...new Set(o.uses.map(u => u.mark))]; });
  return list;
}

// 等しい間隔が 3 つ以上続く所を「n@p=合計」にまとめる。pts: 小さい順の位置（両端を含む）
export function chainDims(pts) { const out = []; let i = 0; const eq = (a, b) => Math.abs(a - b) < 0.06; while (i < pts.length - 1) { const d = pts[i + 1] - pts[i]; let j = i + 1; while (j < pts.length - 1 && eq(pts[j + 1] - pts[j], d)) j++; const n = j - i; if (n >= 3) { out.push({ a: pts[i], b: pts[j], n, pitch: r1(d), text: `${n}@${r1(d)}=${r1(pts[j] - pts[i])}`, ticks: pts.slice(i, j + 1) }); i = j; } else { out.push({ a: pts[i], b: pts[i + 1], n: 1, pitch: r1(d), text: `${r1(d)}`, ticks: [pts[i], pts[i + 1]] }); i++; } } return out; }
const uniq = a => { const s = [...a].sort((x, y) => x - y); return s.filter((v, i) => i === 0 || Math.abs(v - s[i - 1]) > 0.05); };
const holeLabel = h => h.kind === 'tap' ? `${h.M || 'M'} タップ` : h.rect ? `角穴 ${r1(h.rect.wx)}×${r1(h.rect.hy)}` : h.slot ? `長穴 ${r1(h.d)}×${r1(h.slot.len)}` : `φ${r1(h.d)}` + (h.kind === 'csink' ? ' 皿もみ' : h.kind === 'cbore' ? ' ザグリ' : h.kind === 'vent' ? '（めっき抜き）' : '');

// 部品 1 つ → 面ごとの図のデータ
export function pieceModel(piece) {
  const pt = piece.pt, p = piece.p, L = pt.length || 0; const views = []; const notes = [];
  if (p.kind === 'PIPE' || p.kind === 'RB') { const d = p.od || p.d; views.push({ key: 'side', label: '側面', L, W: d, t: p.t || d, s0: 0, outline: [[0, 0], [L, 0], [L, d], [0, d]], holes: [], xDims: chainDims([0, L]), yDims: [], plain: true, round: true }); }
  else { const plates = decompose(p, L); assignHoles(plates, pt.holes || []); if (pt.notches?.length) assignNotches(plates, pt.notches); const fi = faceInfo(p, L); const cd = pt.cuts ? cutDepth(p, pt.cuts) : null; const v3 = new THREE.Vector3();
    for (const pl of plates) { const f = fi[pl.name]; if (!f) continue; const m0 = pl.map(0, 0), mz = pl.map(1, 0); const zIsU = Math.abs(mz[0] - m0[0]) > 0.5; const xy = (u, v) => zIsU ? [u - m0[0], v - m0[1] - f.s0] : [v - m0[1], u - m0[0] - f.s0]; const VL = f.L, VW = f.s1 - f.s0;
      const src = pl.notches?.length ? plateOutline(pl.w, pl.h, pl.notches) : [[0, 0], [pl.w, 0], [pl.w, pl.h], [0, pl.h]];
      const bev = { s: [], e: [] }; const depthAt = (u, v, w) => { v3.set(u, v, w).applyMatrix4(pl.M); const end = v3.z > L / 2 ? 'e' : 's'; return [end, cd[end] ? cd[end](v3.x, v3.y) : 0]; };
      let outline = src.map(([u, v]) => { let [x, y] = xy(u, v); if (cd && (x < 0.05 || x > VL - 0.05)) { const [end, d0] = depthAt(u, v, 0), d1 = depthAt(u, v, pl.t)[1]; const sg = end === 'e' ? -1 : 1; const lo = Math.min(d0, d1), hi = Math.max(d0, d1); bev[end].push([r1(x + sg * hi), r1(y), hi - lo]); x += sg * lo; } return [r1(x), r1(y)]; });
      const bevels = ['s', 'e'].filter(k => bev[k].length >= 2 && bev[k].some(q => q[2] > 0.3)).map(k => ({ end: k, depth: r1(Math.max(...bev[k].map(q => q[2]))), pts: bev[k].map(q => [q[0], q[1]]) }));
      if (!zIsU) outline = outline.reverse(); /* 向きをそろえる（反時計回り） */
      const holes = pl.holes.map(h => { const [x, y] = xy(h.u, h.v); const alongU = h.slot ? Math.abs(h.slot.ang) < 0.01 : true; return { x: r1(x), y: r1(y), d: h.d, kind: h.kind, M: h.M || null, slot: h.slot && h.slot.len > h.d ? { len: h.slot.len, alongX: alongU === zIsU } : null, rect: h.rect ? { wx: zIsU ? h.rect.w : h.rect.h, hy: zIsU ? h.rect.h : h.rect.w } : null, id: h.id || null }; });
      const groups = new Map(); for (const h of holes) { const k = holeLabel(h); groups.set(k, (groups.get(k) || 0) + 1); }
      views.push({ key: pl.name, label: FACE_LABEL[pl.name] || pl.name, L: r1(VL), W: r1(VW), t: pl.t, s0: f.s0, outline, holes, callouts: [...groups].map(([k, n]) => `${n}-${k}`), notches: (pl.notches || []).length, xDims: chainDims(uniq([0, VL, ...holes.map(h => h.x)])), yDims: holes.length ? chainDims(uniq([0, VW, ...holes.map(h => h.y)])) : [], plain: !holes.length && !(pl.notches || []).length && !bevels.length && !outline.some(q => q[0] > 0.5 && q[0] < VL - 0.5), slanted: outline.some(q => q[0] > 0.5 && q[0] < VL - 0.5), bevels }); } }
  if (pt.cuts) notes.push(cutsLabel(pt.cuts)); if (views.some(v => v.bevels?.length)) notes.push('破線は、裏側の切り口（板厚方向の斜め切り）');
  for (const n of pt.notches || []) notes.push(`${FACE_LABEL[n.face] || n.face}: ${n.label || '切欠き'}`);
  for (const m of pt.marks || []) { const K = FAB_KINDS[m.kind]; if (!K || K.geo === 'cut') continue; notes.push(`${FACE_LABEL[m.face] || m.face}: ${K.label}${m.z != null ? `（始端から ${r1(+m.z)} mm）` : ''}${m.text ? ' ' + m.text : ''}`); }
  /* 細かい指示（公差・加工の方法・メモ）と、長さの調整・あけない穴 */ for (const o of listOps(pt)) { const t = fxText(o.fx); if (t) notes.push(`${o.label}${o.faceName ? '（' + o.faceName + (o.pos ? '、' + o.pos : '') + '）' : ''}: ${t}`); if (o.type === 'off') notes.push(`${o.faceName}: ${o.label}（${o.pos}）`); }
  const shown = views.filter(v => !v.plain); const main = shown.length ? shown : views.slice(0, 1); const plainFaces = views.filter(v => v.plain && !main.includes(v)).map(v => v.label);
  if (plainFaces.length && !views[0]?.round) notes.push(`加工のない面: ${plainFaces.join('・')}`);
  const so = sectionOutline(p), sb = sectionBox(p);
  return { no: piece.no, kindName: piece.kindName, spec: piece.spec, material: piece.material, finish: piece.finish, length: piece.length, qty: piece.qty, each: piece.each, total: piece.total, names: piece.names, marks: piece.marks, uses: piece.uses, views: main, allViews: views, section: { outline: so, box: sb, kind: p.kind }, notes: [...new Set(notes)], holeCount: views.reduce((s, v) => s + v.holes.length, 0), hasCuts: !!pt.cuts };
}
// 一覧表（部品番号の表）
export const PIECE_HEAD = ['部品番号', '鋼材', 'サイズ', '長さ mm', '材質', '仕上げ', '数量', '単重 kg', '重量 kg', '穴', '斜め切り・切欠き', '部材の名前', '使う金具'];
export function pieceTable(pieces) { return pieces.map(o => [o.no, o.kindName, o.spec, o.length, o.material, o.finish, o.qty, o.each, o.total, o.holeCount, [o.pt.cuts ? '斜め切り' : '', (o.pt.notches || []).length ? `切欠き ${o.pt.notches.length}` : ''].filter(Boolean).join('・'), o.names.join('／'), o.marks.join(' ')]); }
