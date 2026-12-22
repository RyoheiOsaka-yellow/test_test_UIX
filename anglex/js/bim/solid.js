// 実際の形での当たり・接触・すき間: 部材を「凸の立体」の集まりにして測る。斜めに置いた金具、斜めに切った端、切欠き、丸い管を、箱でふくらませずに扱う
// 板 1 枚 = 直方体を端の斜め切りの面で切ったもの。丸い管・丸棒 = 32 角柱（面の位置は半径どおり、角は外へ 0.5 % まで出る）。切欠きは、重なりの体積から引く。穴と、曲げた後の姿は見ない
import * as THREE from 'three';
import { parseSpec, decompose, parseCuts, cutDepth, assignNotches } from '../geo/profiles.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const PARA = Math.cos(1 * Math.PI / 180); // 面が平行とみなす角度: 1°
const boxOf = faces => { const b = new THREE.Box3(); const v = new THREE.Vector3(); for (const f of faces) for (const p of f.pts) b.expandByPoint(v.set(...p)); return b; };
// 面の並び（反時計回り。外から見て）→ 凸の立体。n = 外向きの法線、d = n·x
const poly = raw => { const faces = []; for (const pts of raw) { let n = [0, 0, 0]; for (let i = 0; i < pts.length; i++) n = add(n, cross(pts[i], pts[(i + 1) % pts.length])); if (len(n) < 1e-6) continue; n = unit(n); faces.push({ n, d: dot(n, pts[0]), pts }); } return { faces }; };
// 平面 n·x ≤ d の側だけを残す
export function clip(P, n, d, eps = 1e-6) {
  const out = [], rim = []; let cut = false; for (const f of P.faces) { const s = f.pts.map(p => dot(n, p) - d); if (s.every(x => x <= eps)) { out.push(f); continue; } cut = true; const q = []; for (let i = 0; i < f.pts.length; i++) { const j = (i + 1) % f.pts.length, a = f.pts[i], b = f.pts[j], sa = s[i], sb = s[j]; if (sa <= eps) q.push(a); if ((sa > eps && sb < -eps) || (sa < -eps && sb > eps)) q.push(add(a, sub(b, a), sa / (sa - sb))); } if (q.length >= 3) { out.push({ ...f, pts: q }); } }
  if (!cut) return P; for (const f of out) for (const p of f.pts) if (Math.abs(dot(n, p) - d) <= 1e-4 && !rim.some(r => len(sub(r, p)) < 1e-4)) rim.push(p);
  if (rim.length >= 3) { const c = rim.reduce((a, b) => add(a, b), [0, 0, 0]).map(x => x / rim.length); const u = unit(sub(rim.reduce((a, b) => (len(sub(b, c)) > len(sub(a, c)) ? b : a)), c)), w = cross(n, u); rim.sort((a, b) => Math.atan2(dot(sub(a, c), w), dot(sub(a, c), u)) - Math.atan2(dot(sub(b, c), w), dot(sub(b, c), u))); if (!out.some(f => dot(f.n, n) > 1 - 1e-6 && Math.abs(f.d - d) < 1e-4)) out.push({ n: [...n], d, pts: rim }); }
  return { faces: out };
}
export const intersect = (A, B) => { let P = A; for (const f of B.faces) { P = clip(P, f.n, f.d); if (P.faces.length < 4) return null; } return P; };
// 体積・重心
export function volumeOf(P) { let V = 0, c = [0, 0, 0]; const o = P.faces[0].pts[0]; for (const f of P.faces) for (let i = 1; i + 1 < f.pts.length; i++) { const a = sub(f.pts[0], o), b = sub(f.pts[i], o), e = sub(f.pts[i + 1], o); const v = dot(a, cross(b, e)) / 6; V += v; c = add(c, add(add(a, b), e), v / 4); } return { V, c: V > 1e-9 ? add(o, c.map(x => x / V)) : o }; }
// いちばん薄い向きの厚さ（= 食い込みの深さ）。面の法線の向きで測る
export const thinnest = (P, dirs) => { let m = Infinity; for (const n of dirs) { let lo = Infinity, hi = -Infinity; for (const f of P.faces) for (const p of f.pts) { const x = dot(n, p); if (x < lo) lo = x; if (x > hi) hi = x; } if (hi - lo < m) m = hi - lo; } return m; };
const hexa = (w, h, t) => { const p = (u, v, z) => [u, v, z], a = p(0, 0, 0), b = p(w, 0, 0), c = p(w, h, 0), d = p(0, h, 0), e = p(0, 0, t), f = p(w, 0, t), g = p(w, h, t), i = p(0, h, t); return [[a, d, c, b], [e, f, g, i], [a, b, f, e], [b, c, g, f], [c, d, i, g], [d, a, e, i]]; };
const prism = (ring, z0, z1) => { const lo = ring.map(([x, y]) => [x, y, z0]), hi = ring.map(([x, y]) => [x, y, z1]); return [lo.slice().reverse(), hi, ...ring.map((_, i) => { const j = (i + 1) % ring.length; return [lo[i], lo[j], hi[j], hi[i]]; })]; };
const NG = 32; const RING = Array.from({ length: NG }, (_, k) => [Math.cos((k + 0.5) * 2 * Math.PI / NG), Math.sin((k + 0.5) * 2 * Math.PI / NG)]);
const mapPts = (M, raw) => { const v = new THREE.Vector3(), flip = M.determinant() < 0; return raw.map(f => { const q = f.map(p => { v.set(p[0], p[1], p[2]).applyMatrix4(M); return [v.x, v.y, v.z]; }); return flip ? q.reverse() : q; }); }; // 裏返しの向き（鏡像）では、面の並びも逆にする
const dirOf = (M, a) => { const v = new THREE.Vector3(...a).transformDirection(M); return [v.x, v.y, v.z]; };

// 締め付けの工具が入る場所など、軸に沿った円柱（z0〜z1、半径 r）
export const cylinder = (M, r, z0, z1) => { const k = 1 / Math.cos(Math.PI / NG); const P = poly(mapPts(M, prism(RING.map(([x, y]) => [x * r * k, y * r * k]), Math.min(z0, z1), Math.max(z0, z1)))); P.box = boxOf(P.faces); P.holes = []; return P; };
// 切欠きの折れ線（両端が板の縁の上）→ 切り取られる範囲の輪郭。途中の板の角も足す（隅を欠くときは、角が折れ線に入っていない）
const notchRing = (w, h, pts) => { const P = 2 * (w + h), e = 0.02; const par = ([u, v]) => (Math.abs(v) < e ? u : Math.abs(u - w) < e ? w + v : Math.abs(v - h) < e ? w + h + (w - u) : Math.abs(u) < e ? 2 * w + h + (h - v) : null); let a = par(pts[0]), b = par(pts[pts.length - 1]); if (a == null || b == null) return pts; let q = pts, fwd = ((b - a) % P + P) % P; if (fwd > P / 2) { q = pts.slice().reverse(); a = b; fwd = P - fwd; } const cs = [[0, [0, 0]], [w, [w, 0]], [w + h, [w, h]], [2 * w + h, [0, h]]].flatMap(([t, c]) => [[t, c], [t + P, c]]).filter(([t]) => t > a + e && t < a + fwd - e).sort((x, y) => y[0] - x[0]).map(x => x[1]); return [...q, ...cs]; };
// 部材 1 つ → 立体の集まり。PM = 部材の座標 → 測る座標。index は decompose の板の番号（管は 0）
export function solidsOf(pt, PM) {
  const sp = parseSpec(pt.spec); if (!sp) return []; const L = pt.length; const cuts = parseCuts(pt.cuts); const dep = cuts ? cutDepth(sp, cuts) : {}; const planes = []; // 始端: z ≥ M − (kx x + ky y)、終端: z ≤ L − M + (kx x + ky y)
  if (dep.s) planes.push([[-dep.s.kx, -dep.s.ky, -1], -dep.s.M]); if (dep.e) planes.push([[-dep.e.kx, -dep.e.ky, 1], (L || sp.h || 0) - dep.e.M]);
  const make = (raw, extra) => { let P = poly(raw); for (const [n, d] of planes) { const l = len(n); P = clip(P, n.map(x => x / l), d / l); } P = poly(mapPts(PM, P.faces.map(f => f.pts))); if (P.faces.length < 4) return null; P.box = boxOf(P.faces); return Object.assign(P, extra); };
  if (sp.kind === 'PIPE' || sp.kind === 'RB') { const r = (sp.od || sp.d) / 2, k = 1 / Math.cos(Math.PI / NG); const P = make(prism(RING.map(([x, y]) => [x * r * k, y * r * k]), 0, L), { part: pt, index: 0, holes: [] }); if (!P) return []; const o = new THREE.Vector3(0, 0, 0).applyMatrix4(PM); P.pipe = { r, L, o: [o.x, o.y, o.z], a: dirOf(PM, [0, 0, 1]) }; return [P]; }
  const plates = decompose(sp, L); if (pt.notches?.length) assignNotches(plates, pt.notches.filter(q => q.pts));
  return plates.map((pl, index) => { const raw = mapPts(pl.M, hexa(pl.w, pl.h, pl.t)); const P = make(raw, { part: pt, index, holes: [] }); if (!P) return null; const M = pl.M.clone().premultiply(PM);
    for (const pts of pl.notches || []) { const ring = notchRing(pl.w, pl.h, pts).map(([u, v]) => new THREE.Vector2(u, v)); if (ring.length < 3) continue; if (THREE.ShapeUtils.area(ring) < 0) ring.reverse(); for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(ring, [])) { const tri = [ring[a], ring[b], ring[c]]; if (Math.abs(THREE.ShapeUtils.area(tri)) < 0.5) continue; if (THREE.ShapeUtils.area(tri) < 0) tri.reverse(); P.holes.push(poly(mapPts(M, prism(tri.map(q => [q.x, q.y]), -1, pl.t + 1)))); } }
    return P; }).filter(Boolean);
}
// 2 つの立体の重なり: 深さ（いちばん薄い向き）が tol を超えるものだけ。切欠きで抜けている分は引く
export function overlapOf(A, B, tol = 1.5) {
  if (!A.box.intersectsBox(B.box)) return null; for (const [X, Y] of [[A, B], [B, A]]) for (const f of X.faces) { let lo = Infinity; for (const g of Y.faces) for (const p of g.pts) lo = Math.min(lo, dot(f.n, p)); if (lo > f.d - tol) return null; }
  const P = intersect(A, B); if (!P) return null; const depth = thinnest(P, [...A.faces, ...B.faces].map(f => f.n)); if (!(depth > tol)) return null; const { V, c } = volumeOf(P); let vol = V; const holes = [...A.holes, ...B.holes]; for (const H of holes) { const Q = intersect(P, H); if (Q) vol -= volumeOf(Q).V; } if (!(vol > Math.max(5, holes.length ? V * 0.02 : 0))) return null; return { vol, depth, c, solid: P };
}
// 管は、相手の面に向いた「幅 2r の帯」を面とみなす（丸い面には平らな面がないため）
const pipeFace = (P, n) => { const { r, L, o, a } = P.pipe; if (Math.abs(dot(n, a)) > 0.02) return null; const w = unit(cross(a, n)); const base = add(o, n, r), e = add(base, a, L); return { n, d: dot(n, base), pts: [add(base, w, -r), add(base, w, r), add(e, w, r), add(e, w, -r)] }; };
const facesFor = (P, Q) => { if (!P.pipe) return P.faces; const a = P.pipe.a; const out = P.faces.filter(f => Math.abs(dot(f.n, a)) > 0.9); const dirs = Q.pipe ? (() => { const x = cross(a, Q.pipe.a); if (len(x) > 0.05) { const u = unit(x); return [u, u.map(k => -k)]; } let v = sub(Q.pipe.o, P.pipe.o); v = sub(v, a.map(k => k * dot(v, a))); return len(v) > 1 ? [unit(v)] : []; })() : Q.faces.map(f => f.n.map(k => -k)); for (const n of dirs) { const f = pipeFace(P, n); if (f) out.push(f); } return out; };
const clip2 = (pts, a, b, n) => { const e = unit(cross(n, sub(b, a))), out = []; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; const s = dot(e, sub(p, a)), t = dot(e, sub(q, a)); if (s >= -1e-6) out.push(p); if ((s > 1e-6 && t < -1e-6) || (s < -1e-6 && t > 1e-6)) out.push(add(p, sub(q, p), s / (s - t))); } return out; };
const bounds = (pts, u, v) => { const us = pts.map(p => dot(p, u)), vs = pts.map(p => dot(p, v)); return { u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs) }; };
const polyArea = (pts, n) => { let s = [0, 0, 0]; for (let i = 0; i < pts.length; i++) s = add(s, cross(pts[i], pts[(i + 1) % pts.length])); return Math.abs(dot(s, n)) / 2; };
// 向かい合う平行な面の組: すき間 g が lo〜hi で、重なる幅が minW を超えるもの。n は A の面の外向き（A から B へ）
export function facingFaces(A, B, { lo = -1.5, hi = 1.5, minW = 2 } = {}) {
  if (!A.box.clone().expandByScalar(Math.max(0, hi) + 1).intersectsBox(B.box)) return []; const out = []; const FB = facesFor(B, A);
  for (const fa of facesFor(A, B)) for (const fb of FB) { if (dot(fa.n, fb.n) > -PARA) continue; const n = fa.n; const g = -fb.d * 1 - fa.d; const gap = Math.abs(dot(fa.n, fb.n) + 1) < 1e-9 ? g : dot(n, fb.pts.reduce((a, b) => add(a, b), [0, 0, 0])) / fb.pts.length - fa.d; if (gap < lo || gap > hi) continue;
    let q = fb.pts.map(p => add(p, n, fa.d - dot(n, p))); for (let i = 0; i < fa.pts.length && q.length >= 3; i++) q = clip2(q, fa.pts[i], fa.pts[(i + 1) % fa.pts.length], n); if (q.length < 3) continue; q = q.filter((p, i) => len(sub(p, q[(i + 1) % q.length])) > 1e-3); if (q.length < 3) continue;
    let best = null; for (const f of [fa, fb]) for (let i = 0; i < f.pts.length; i++) { let u = sub(f.pts[(i + 1) % f.pts.length], f.pts[i]); u = sub(u, n.map(k => k * dot(u, n))); if (len(u) < 1) continue; u = unit(u); const v = cross(n, u); const b = bounds(q, u, v); const ar = (b.u1 - b.u0) * (b.v1 - b.v0); if (!best || ar < best.ar - 1e-3) best = { ar, u, v, b, w: Math.min(b.u1 - b.u0, b.v1 - b.v0) }; }
    if (!best || !(best.w > minW)) continue; out.push({ gap, n, u: best.u, v: best.v, pts: q, area: polyArea(q, n), box: best.ar, d: fa.d }); }
  return out;
}
