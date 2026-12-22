// 溶接ビード: 隅肉（fillet）・全周・突合せ（開先）・プラグ。 JIS Z 3021 記号も生成
import * as THREE from 'three';
import { finishMaterial, WELD_RIPPLES } from './materials.js';
import { DENSITY } from '../data/sections.js';

// ---- ビードの形: 断面（弧の点列）を、枠（原点 o・断面の x 方向 a・y 方向 b・大きさ k・長さ u）に沿って並べて張る ----
//   弧の面 + 裏側の 2 面（母材に付く面）+ 両端のふた。波目は法線マップ（u = 長さ方向）で付ける
const lerp3 = (a, b, t) => a + (b - a) * t;
function beadGeometry(arc, corner, frames, flip, pitch, tintAt) {
  const K = arc.length, pos = [], uv = [], col = [], idx = []; const V = new THREE.Vector3(); const put = (f, x, y, v) => { V.copy(f.o).addScaledVector(f.a, x * f.k * (f.kx || 1)).addScaledVector(f.b, y * f.k * (f.ky || 1)); pos.push(V.x, V.y, V.z); uv.push(f.u / (pitch * WELD_RIPPLES), v); const c = tintAt(v); col.push(c[0], c[1], c[2]); };
  const strip = pts => { const s0 = pos.length / 3, n = pts.length; for (const f of frames) for (const [x, y, v] of pts) put(f, x, y, v); for (let r = 0; r < frames.length - 1; r++) for (let q = 0; q < n - 1; q++) { const a = s0 + r * n + q, b = a + 1, c = a + n, d = c + 1; if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); } };
  const A = arc.map(([x, y], q) => [x, y, q / (K - 1)]); strip(A); const O = [corner[0], corner[1], 0.5]; strip([A[K - 1], O]); strip([O, A[0]]);
  for (const [f, rev] of [[frames[0], !flip], [frames[frames.length - 1], flip]]) { const s0 = pos.length / 3; put(f, O[0], O[1], 0.5); for (const [x, y, v] of A) put(f, x, y, v); for (let q = 1; q < K; q++) if (rev) idx.push(s0, s0 + q + 1, s0 + q); else idx.push(s0, s0 + q, s0 + q + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); g.userData.noEdges = true; return g;
}
// 熱影響の焼け色: ビードの縁（母材との境）へ、わら色 → 薄い青。中央は地の色
const heatTint = v => { const e = Math.abs(v - 0.5) * 2; const w = Math.min(1, Math.max(0, (e - 0.55) / 0.45)); const k = w * w * 0.7, q = Math.min(1, w * 1.3); const t = [lerp3(0.86, 0.60, q), lerp3(0.74, 0.62, q), lerp3(0.56, 0.72, q)]; return [lerp3(0.95, t[0], k), lerp3(0.95, t[1], k), lerp3(0.95, t[2], k)]; };
const hash1 = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
// 手の動きのむら: 長さ方向にゆっくり変わる ±3 %（置いた場所から決まるので、描き直しても同じ形になる）
const wobble = (z, seed) => { const f = z / 11 + seed; const i = Math.floor(f), t = f - i; const q = t * t * (3 - 2 * t); return 1 + ((hash1(i) * (1 - q) + hash1(i + 1) * q) - 0.5) * 0.065; };
// 長さ方向の枠の位置: 絞る端は細かく、途中は粗く
function stations(L, T, t0, t1, step) { const z = [0]; const q = [0.06, 0.2, 0.42, 0.7, 1]; if (t0) for (const v of q) z.push(T * v); const a = t0 ? T : 0, b = t1 ? L - T : L; const n = Math.min(60, Math.max(1, Math.round((b - a) / step))); for (let i = 1; i < n; i++) z.push(a + (b - a) * i / n); if (t1) for (const v of [...q].reverse()) z.push(L - T * v); z.push(L); return z.filter((v, i) => i === 0 || v - z[i - 1] > 1e-4); }
const taperK = d => d >= 1 ? 1 : 0.16 + 0.84 * Math.sqrt(Math.max(0, 1 - (1 - d) * (1 - d)));

// 直線ビード。 from/to: Vector3, n1/n2: 2面の外向き法線（ビードはこの2法線の作る象限側に乗る）
// ends: [始端, 終端]。'taper' = 丸く絞って終わる（既定）、'flat' = 隣のビードや壁に突き当たる（絞らない）、{ wrap: Vector3 } = 角を回り込んで、その向きの面のビードへつながる
export function filletBead({ from, to, n1, n2, size = 6, lod = 300, ends = null }) {
  const dir = new THREE.Vector3().subVectors(to, from); const L = dir.length(); if (L < 1e-3) return null; dir.normalize();
  const a = n1.clone().normalize(), b = n2.clone().normalize(); const flip = new THREE.Vector3().crossVectors(a, b).dot(dir) < 0; const E = ends || ['taper', 'taper']; const hi = lod >= 400;
  const K = hi ? 9 : 6, c = size * 0.665; const arc = Array.from({ length: K }, (_, i) => { const t = i / (K - 1), q = 1 - t; return [q * q * size + 2 * q * t * c, 2 * q * t * c + t * t * size]; });
  const T = Math.min(size * 1.05, L * 0.35), pitch = Math.min(3, Math.max(1.1, size * 0.28)); const seed = Math.abs(from.x * 0.37 + from.y * 0.73 + from.z * 1.31) % 97; const t0 = E[0] === 'taper', t1 = E[1] === 'taper'; const frames = [];
  const wrapF = (P, d, w, atEnd) => { // 角の回り込み: 2 面に共通する法線（nb）を軸に、もう一方の法線を隣の面の法線まで回す
    const useB = Math.abs(b.dot(w)) < Math.abs(a.dot(d)) + 1e-6 && Math.abs(b.dot(w)) < 0.3 && Math.abs(a.dot(w)) < 0.95; const nb = useB ? b : a, nw = useB ? a : b; const ang = nw.angleTo(w); const n = hi ? 7 : 5; const out = []; const ax = new THREE.Vector3().crossVectors(nw, w).normalize(); if (!(ang > 0.05) || Math.abs(ax.dot(nb)) < 0.9) return out;
    for (let i = 1; i <= n; i++) { const r = nw.clone().applyAxisAngle(ax, ang * i / n); out.push({ o: P, a: useB ? r : a, b: useB ? b : r, k: 1, u: (atEnd ? L : 0) + (atEnd ? 1 : -1) * ang * size * 0.45 * i / n }); } return out; };
  if (E[0]?.wrap) frames.push(...wrapF(from, dir.clone().negate(), E[0].wrap, false).reverse());
  for (const z of stations(L, T, t0, t1, hi ? 7 : 16)) { const k = Math.min(t0 ? taperK(z / T) : 1, t1 ? taperK((L - z) / T) : 1); const edge = Math.min(1, Math.min(z, L - z) / (size * 0.8)); const w = q => 1 + (wobble(z, seed + q) - 1) * edge; frames.push({ o: from.clone().addScaledVector(dir, z), a, b, k, kx: w(0), ky: w(31.7), u: z }); }
  if (E[1]?.wrap) frames.push(...wrapF(to, dir, E[1].wrap, true));
  const m = new THREE.Mesh(beadGeometry(arc, [0, 0], frames, flip, pitch, heatTint), finishMaterial('WELD')); m.castShadow = true; m.receiveShadow = true;
  const vol = size * size / 2 * 1.1 * L; // mm3（凸余盛り考慮 10%）
  m.userData = { kind: 'weld', type: 'fillet', size, length: L, mass: vol * DENSITY.SS400 / 1e6, symbol: `▷${size}` };
  return m;
}
// 隅肉どうしのつながりを調べ、端ごとの形を決める。welds: [{ from, to, n1, n2 }]（配列の座標）→ [[始端, 終端], …]
export function beadEnds(welds) {
  const V = a => new THREE.Vector3(...a); const W = welds.map(w => { const f = V(w.from), t = V(w.to); return { p: [f, t], d: t.clone().sub(f).normalize(), n: [V(w.n1).normalize(), V(w.n2).normalize()] }; }); const cell = p => `${Math.round(p.x / 3)},${Math.round(p.y / 3)},${Math.round(p.z / 3)}`; const at = new Map();
  W.forEach((w, i) => w.p.forEach((p, e) => { const k = cell(p); (at.get(k) || at.set(k, []).get(k)).push([i, e]); }));
  const near = p => { const out = []; const x = Math.round(p.x / 3), y = Math.round(p.y / 3), z = Math.round(p.z / 3); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const l = at.get(`${x + a},${y + b},${z + c}`); if (l) out.push(...l); } return out; };
  return W.map((w, i) => w.p.map((P, e) => { const d = e ? w.d.clone() : w.d.clone().negate(); let res = 'taper';
    for (const [j, ej] of near(P)) { if (j === i) continue; const o = W[j]; if (o.p[ej].distanceTo(P) > 1.2) continue;
      for (let q = 0; q < 2; q++) for (let r = 0; r < 2; r++) { if (w.n[q].dot(o.n[r]) < 0.985) continue; const mine = w.n[1 - q], his = o.n[1 - r]; if (mine.dot(his) > 0.985) { res = 'flat'; continue; } /* 一直線の続き */ const c = his.dot(d); if (c > 0.6) { if (res === 'taper') res = i < j ? { wrap: his.clone() } : 'flat'; } else if (c < -0.6 && res === 'taper') res = 'flat'; } }
    return res; }));
}
// 折れ線に沿う隅肉（全周など）: 各セグメントごとに法線ペアを指定
export function filletPath({ points, normals, size = 6, lod = 300, closed = false }) {
  const g = new THREE.Group(); g.name = '溶接ビード'; let total = 0, mass = 0;
  const n = points.length; const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) { const a = points[i], b = points[(i + 1) % n]; const nn = normals[i] || normals[0]; const m = filletBead({ from: a, to: b, n1: nn[0], n2: nn[1], size, lod }); if (m) { g.add(m); total += m.userData.length; mass += m.userData.mass; } }
  g.userData = { kind: 'weld', type: closed ? 'all-around' : 'fillet', size, length: total, mass, symbol: (closed ? '○' : '') + `▷${size}` };
  return g;
}
// 突合せ溶接（余盛り）: 面法線 n、線方向 from→to、板厚 t
export function buttBead({ from, to, n, t = 6, lod = 300 }) {
  const dir = new THREE.Vector3().subVectors(to, from); const L = dir.length(); dir.normalize();
  const w = t * 1.6 + 2, h = Math.max(1.2, t * 0.18);
  const y = n.clone().normalize(); const x = new THREE.Vector3().crossVectors(y, dir).normalize(); // x×y = dir となり右手系
  const K = 9; const arc = Array.from({ length: K }, (_, i) => { const q = Math.PI * i / (K - 1); return [Math.cos(q) * w / 2, Math.sin(q) * h]; }); const T = Math.min(w * 0.7, L * 0.35), seed = Math.abs(from.x * 0.37 + from.y * 0.73 + from.z * 1.31) % 97;
  const frames = stations(L, T, true, true, lod >= 400 ? 7 : 16).map(z => ({ o: from.clone().addScaledVector(dir, z), a: x, b: y, k: Math.min(taperK(z / T), taperK((L - z) / T)), kx: wobble(z, seed), ky: 1, u: z }));
  const m = new THREE.Mesh(beadGeometry(arc, [0, 0], frames, false, Math.min(3, Math.max(1.1, w * 0.16)), heatTint), finishMaterial('WELD')); m.castShadow = true; m.receiveShadow = true;
  const vol = (t * t * Math.tan(Math.PI / 6) + w * h * 0.66) * L; // V開先充填 + 余盛り
  m.userData = { kind: 'weld', type: 'butt', size: t, length: L, mass: vol * DENSITY.SS400 / 1e6, symbol: 'V' };
  return m;
}
// プラグ（栓）溶接: 穴を埋める円板状ビード
export function plugWeld({ center, n, d = 15, t = 6 }) {
  const geo = new THREE.CylinderGeometry(d / 2 * 1.15, d / 2, t * 0.3 + 1, 20); geo.rotateX(Math.PI / 2); geo.translate(0, 0, (t * 0.3 + 1) / 2);
  const m = new THREE.Mesh(geo, finishMaterial('WELD')); m.lookAt(n); m.position.copy(center);
  m.userData = { kind: 'weld', type: 'plug', size: d, length: Math.PI * d, mass: Math.PI * d * d / 4 * t * DENSITY.SS400 / 1e6, symbol: '⌂' };
  return m;
}
// JIS Z 3021 溶接記号テキスト（図面注記用）
export function weldSymbolText(w) {
  const s = w.size || 6; const both = w.side === 'both';
  if (w.type === 'fillet') return `${both ? '両側' : '片側'} 隅肉 ▷${s}` + (w.allAround ? ' ○全周' : '') + (w.field ? ' ▶現場' : '');
  if (w.type === 'all-around') return `全周隅肉 ○▷${s}`;
  if (w.type === 'butt') return `突合せ V開先 t${s}`;
  if (w.type === 'plug') return `プラグ溶接 φ${s}`;
  return `溶接 ${s}`;
}
