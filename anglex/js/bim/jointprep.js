// つなぎ目の処理（計算だけ。画面は js/ui/jointPrep.js）
// 1 つの金具の中で、鋼材の「端」がほかの鋼材に当たる所を見つけ（食い込み・すき間・突き付け）、処理を入れる。
//   突き付け: 相手の面で切る（長さが変わる。相手が斜めなら、面に沿った斜め切り）
//   切欠き  : 長さはそのまま。相手が通る所を、この部材から四角く欠く
//   相手を欠く: この部材はそのまま。相手の側を四角く欠く（中ほどなら角穴）
//   留め    : 2 本の端が出合う角で、両方を半分の角度で斜めに切る
// 処理は「どの部材のどの端が、どの部材に当たるか」と方法だけを持つ（金具の jointOps）。寸法は形から毎回計算するので、金具の寸法を変えても付いてくる。
// 溶接の線: ファミリーがその端に付けていた溶接は、処理のあとの形から引き直す（突き付け・留め = 切った端の外形のうち相手に当たっている所、切欠き = 欠いた縁）。位置・長さが変わり、見積と強度に入る。
import * as THREE from 'three';
import { parseSpec, decompose, cutDepth, parseCuts, sectionOutline, FACE_LABEL } from '../geo/profiles.js';

export const JOINT_MODES = { keep: 'そのまま', butt: '突き付け（相手の面で切る）', cope: '切欠き（この部材を欠く）', copeB: '相手を欠く', miter: '留め（両方を斜めに切る）' };
export const JOINT_STATE = { clash: '食い込み', gap: 'すき間', butt: '突き付け' };
const END_LABEL = { s: '始端', e: '終端' };
const V = a => new THREE.Vector3(a[0], a[1], a[2]); const arr = v => [v.x, v.y, v.z]; const r1 = v => Math.round(v * 10) / 10;
const partMatrix = pt => { const [x, y, z] = pt.pl.basis; return new THREE.Matrix4().makeBasis(V(x), V(y), V(z)).setPosition(V(pt.pl.pos)); };
const CORNERS = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];

// 鋼材（形鋼・平鋼）の部品だけ。板ごとの箱（部材の座標で、軸に平行）を持つ
function steelOf(parts) {
  const out = []; (parts || []).forEach((pt, i) => { if (pt.kind !== 'member' || pt.ref || !pt.pl || !(pt.length > 1)) return; const p = parseSpec(pt.spec); if (!p || p.kind === 'PIPE' || p.kind === 'RB') return; let plates; try { plates = decompose(p, pt.length); } catch { return; }
    const M = partMatrix(pt); const Minv = M.clone().invert(); const v = new THREE.Vector3();
    const ps = plates.map(pl => { const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9]; for (const c of CORNERS) { v.set(c[0] * pl.w, c[1] * pl.h, c[2] * pl.t).applyMatrix4(pl.M); const a = arr(v); for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], a[k]); max[k] = Math.max(max[k], a[k]); } } const m0 = pl.map(0, 0), mz = pl.map(1, 0); return { name: pl.name, pl, min, max, zIsU: Math.abs(mz[0] - m0[0]) > 0.5, m0 }; });
    const smin = [0, 1].map(k => Math.min(...ps.map(q => q.min[k]))), smax = [0, 1].map(k => Math.max(...ps.map(q => q.max[k])));
    out.push({ i, pt, p, L: pt.length, M, Minv, plates: ps, smin, smax, size: Math.max(smax[0] - smin[0], smax[1] - smin[1]) }); });
  return out;
}
// B の板を A の座標の箱（向きつき）にする
function obbIn(A, B, bp) { const T = A.Minv.clone().multiply(B.M).multiply(bp.pl.M); const e = T.elements; const ax = [[e[0], e[1], e[2]], [e[4], e[5], e[6]], [e[8], e[9], e[10]]]; const h = [bp.pl.w / 2, bp.pl.h / 2, bp.pl.t / 2]; const c = arr(new THREE.Vector3(h[0], h[1], h[2]).applyMatrix4(T)); const min = [0, 0, 0], max = [0, 0, 0]; for (let k = 0; k < 3; k++) { const r = Math.abs(ax[0][k]) * h[0] + Math.abs(ax[1][k]) * h[1] + Math.abs(ax[2][k]) * h[2]; min[k] = c[k] - r; max[k] = c[k] + r; } return { c, ax, h, min, max, bp }; }
// 軸に平行な箱 a と、向きつきの箱 b の重なりの深さ（分離軸の方法。0 以下なら離れている）
function satDepth(a, b) {
  const ca = [0, 1, 2].map(k => (a.min[k] + a.max[k]) / 2), ha = [0, 1, 2].map(k => (a.max[k] - a.min[k]) / 2); const d = [b.c[0] - ca[0], b.c[1] - ca[1], b.c[2] - ca[2]]; const I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; let best = 1e9;
  const test = L => { const n = Math.hypot(L[0], L[1], L[2]); if (n < 1e-6) return true; const ra = (Math.abs(L[0]) * ha[0] + Math.abs(L[1]) * ha[1] + Math.abs(L[2]) * ha[2]) / n; let rb = 0; for (let k = 0; k < 3; k++) rb += Math.abs(b.ax[k][0] * L[0] + b.ax[k][1] * L[1] + b.ax[k][2] * L[2]) * b.h[k]; rb /= n; const dist = Math.abs(d[0] * L[0] + d[1] * L[1] + d[2] * L[2]) / n; const pen = ra + rb - dist; if (pen < best) best = pen; return pen > 0; };
  for (const L of I) if (!test(L)) return best; for (const L of b.ax) if (!test(L)) return best;
  for (const u of I) for (const w of b.ax) if (!test([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]])) return best;
  return best;
}

// 端のつなぎ目を見つける。斜め切りがすでに入っている端は見ない（ファミリーが合わせて切っているため）
export function detectEndJoints(parts, { gapMax = 30, tol = 0.3 } = {}) {
  const S = steelOf(parts); const out = [];
  for (const A of S) for (const end of ['s', 'e']) { if (parseCuts(A.pt.cuts)?.[end]) continue; const zEnd = end === 'e' ? A.L : 0, sg = end === 'e' ? 1 : -1; const stick = Math.min(150, 0.3 * A.L);
    for (const B of S) { if (B === A) continue; const boxes = B.plates.map(bp => obbIn(A, B, bp)); const zmin = Math.min(...boxes.map(b => b.min[2])), zmax = Math.max(...boxes.map(b => b.max[2]));
      if (Math.min(zmax, A.L) - Math.max(zmin, 0) > 0.5 * A.L) continue; /* 並んで走る部材は対象外 */
      const qlo = sg > 0 ? zmin - A.L : -zmax, qhi = sg > 0 ? zmax - A.L : -zmin; if (qlo > gapMax || qhi < -stick) continue; if (Math.abs((zmin + zmax) / 2 - zEnd) > A.L / 2 + 1) continue; /* 反対の端に近い */
      const overlaps = []; let front = null, first = null;
      for (const b of boxes) { const bq = sg > 0 ? b.min[2] - A.L : -b.max[2];
        for (const ap of A.plates) { const dx = Math.min(ap.max[0], b.max[0]) - Math.max(ap.min[0], b.min[0]), dy = Math.min(ap.max[1], b.max[1]) - Math.max(ap.min[1], b.min[1]), dz = Math.min(ap.max[2], b.max[2]) - Math.max(ap.min[2], b.min[2]);
          if (dx > tol && dy > tol && dz > tol && satDepth(ap, b) > tol) { overlaps.push({ ap, b, min: [0, 1, 2].map(k => Math.max(ap.min[k], b.min[k])), max: [0, 1, 2].map(k => Math.min(ap.max[k], b.max[k])) }); if (!first || bq < first.q) first = { q: bq, b }; }
          else if (dx > 0.5 && dy > 0.5 && bq >= -tol && bq <= gapMax) { if (front == null || bq < front) front = bq; if (!first || bq < first.q) first = { q: bq, b }; } } }
      let state = null, depth = 0, gap = 0;
      if (overlaps.length) { state = 'clash'; depth = Math.max(0, ...overlaps.map(o => sg > 0 ? A.L - o.min[2] : o.max[2])); if (depth > stick + 1) continue; /* 端ではなく、中ほどで交わっている */ }
      else if (front != null) { gap = Math.max(0, front); state = gap <= tol ? 'butt' : 'gap'; }
      if (!state || !first) continue;
      // 相手の面（突き付けで切る面）。先に当たる板の、こちらを向いた面。板の縁に当たるときは、軸に直角の面
      const fb = first.b; const nz = fb.ax[2][2]; let pl;
      if (Math.abs(nz) >= 0.5) { const s = nz * sg < 0 ? 1 : -1; const n = fb.ax[2].map(x => x * s); pl = { p: fb.c.map((x, k) => x + n[k] * fb.h[2]), n }; } else pl = { p: [0, 0, zEnd + sg * first.q], n: [0, 0, -sg] };
      const plane = { p: arr(V(pl.p).applyMatrix4(A.M)), n: arr(V(pl.n).transformDirection(A.M)) };
      // 向きと、相手の端が近いか（留めにできるか）
      const uA = V([0, 0, 1]).transformDirection(A.M), uB = V([0, 0, 1]).transformDirection(B.M); const cos = Math.abs(uA.dot(uB)); const angle = Math.round(Math.acos(Math.min(1, cos)) * 1800 / Math.PI) / 10;
      const endPt = (X, e) => new THREE.Vector3((X.smin[0] + X.smax[0]) / 2, (X.smin[1] + X.smax[1]) / 2, e === 'e' ? X.L : 0).applyMatrix4(X.M); const pa = endPt(A, end); let bEnd = null, bd = 0.75 * Math.max(A.size, B.size) + 10; /* 相手の端がこの端のすぐそば = 角。T 字の当たりは留めにしない */ for (const e of ['s', 'e']) { const dd = endPt(B, e).distanceTo(pa); if (dd < bd) { bd = dd; bEnd = e; } }
      if (bEnd && parseCuts(B.pt.cuts)?.[bEnd]) bEnd = null;
      out.push({ key: `${A.i}${end}>${B.i}`, a: A.i, end, b: B.i, aName: A.pt.name, bName: B.pt.name, aSpec: A.pt.spec, bSpec: B.pt.spec, state, depth: r1(depth), gap: r1(gap), angle, bEnd, canMiter: !!bEnd && angle >= 20, plane, faces: [...new Set(overlaps.map(o => o.ap.name))] }); } }
  // 端がすでに別の部材に当たっているなら、その奥の部材との間は「すき間」ではない（詰めると、当たっている部材に食い込む）
  const touch = new Set(out.filter(x => x.state === 'butt').map(x => x.a + x.end)); return out.filter(x => x.state !== 'gap' || !touch.has(x.a + x.end));
}

// 部材の端を、面（点 p と法線 n。金具の座標）に沿って切る。長さと原点も合わせる。反対の端の斜め切りは残す
export function flushEnd(pt, end, plane) {
  const p = parseSpec(pt.spec); if (!p) return null; const [ex, ey, ez] = pt.pl.basis; const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; const n = plane.n; const nx = dot(n, ex), ny = dot(n, ey), nz = dot(n, ez); if (Math.abs(nz) < 0.17) return null;
  const t = dot([plane.p[0] - pt.pl.pos[0], plane.p[1] - pt.pl.pos[1], plane.p[2] - pt.pl.pos[2]], n) / nz; const sg = end === 's' ? 1 : -1; let kx = sg * nx / nz, ky = sg * ny / nz; if (Math.abs(kx) < 1e-4) kx = 0; if (Math.abs(ky) < 1e-4) ky = 0;
  const cd = cutDepth(p, { [end]: { kx, ky } }); const M = cd[end] ? cd[end].M : 0; const old = parseCuts(pt.cuts) || {}; const cuts = { ...old }; if (kx || ky) cuts[end] = { kx, ky }; else delete cuts[end]; const L0 = pt.length; let z0 = 0;
  if (end === 'e') pt.length = r1(t + M); else { z0 = t - M; pt.pl = { pos: [pt.pl.pos[0] + ez[0] * z0, pt.pl.pos[1] + ez[1] * z0, pt.pl.pos[2] + ez[2] * z0], basis: pt.pl.basis }; pt.length = r1(L0 - z0); shiftZ(pt, -z0); }
  if (!(pt.length > 1)) return null; if (cuts.s || cuts.e) pt.cuts = cuts; else delete pt.cuts; return { dL: r1(pt.length - L0), cut: !!(kx || ky) };
}
function shiftZ(pt, dz) { if (Math.abs(dz) < 1e-6) return; for (const hh of pt.holes || []) hh.z += dz; if (pt.notches) pt.notches = pt.notches.map(nn => ({ ...nn, pts: nn.pts.map(([z, s]) => [z + dz, s]), ...(nn.closed ? { closed: nn.closed.map(([z, s]) => [z + dz, s]) } : {}) })); for (const m of pt.marks || []) if (m.z != null) m.z = +m.z + dz; if (pt.offHoles) pt.offHoles = pt.offHoles.map(o => ({ ...o, z: o.z + dz })); /* あけない穴の印も、いっしょに動かす */ if (pt.bends) pt.bends = pt.bends.map(b => b.z != null ? { ...b, z: b.z + dz } : b); }

// 相手の箱（+ すき間）と重なる所を、部材 T の板から四角く欠く。T の座標で計算する
function carve(T, O, clear, label) {
  let n = 0; const warn = []; const e = 0.05; const edges = [];
  for (const bp of O.plates) { const b = obbIn(T, O, bp); const bmin = b.min.map(x => x - clear), bmax = b.max.map(x => x + clear);
    for (const tp of T.plates) { const lo = [0, 1, 2].map(k => Math.max(tp.min[k], bmin[k])), hi = [0, 1, 2].map(k => Math.min(tp.max[k], bmax[k])); if (!(hi[0] - lo[0] > 0.3 && hi[1] - lo[1] > 0.3 && hi[2] - lo[2] > 0.3)) continue; if (satDepth(tp, { ...b, h: b.h.map(x => x + clear) }) <= 0.3) continue;
      // 板の座標 → 面の座標（z = 長さ方向、s = 幅方向）
      const inv = tp.pl.M.clone().invert(); const v = new THREE.Vector3(); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const c of CORNERS) { v.set(c[0] ? hi[0] : lo[0], c[1] ? hi[1] : lo[1], c[2] ? hi[2] : lo[2]).applyMatrix4(inv); u0 = Math.min(u0, v.x); u1 = Math.max(u1, v.x); v0 = Math.min(v0, v.y); v1 = Math.max(v1, v.y); }
      u0 = Math.max(0, u0); u1 = Math.min(tp.pl.w, u1); v0 = Math.max(0, v0); v1 = Math.min(tp.pl.h, v1); if (u1 - u0 < 0.5 || v1 - v0 < 0.5) continue;
      const zs = tp.zIsU ? { z0: u0 - tp.m0[0], z1: u1 - tp.m0[0], s0: v0 - tp.m0[1], s1: v1 - tp.m0[1], zA: -tp.m0[0], zB: tp.pl.w - tp.m0[0], sA: -tp.m0[1], sB: tp.pl.h - tp.m0[1] } : { z0: v0 - tp.m0[1], z1: v1 - tp.m0[1], s0: u0 - tp.m0[0], s1: u1 - tp.m0[0], zA: -tp.m0[1], zB: tp.pl.h - tp.m0[1], sA: -tp.m0[0], sB: tp.pl.w - tp.m0[0] };
      const tz0 = zs.z0 <= zs.zA + e, tz1 = zs.z1 >= zs.zB - e, ts0 = zs.s0 <= zs.sA + e, ts1 = zs.s1 >= zs.sB - e; const z0 = r1(zs.z0), z1 = r1(zs.z1), s0 = r1(zs.s0), s1 = r1(zs.s1); let pts = null; const face = FACE_LABEL[tp.name] || tp.name;
      if (tz0 && tz1 && ts0 && ts1) { warn.push(`${face}がすべて無くなる切欠きは作れません`); continue; }
      if (ts0 && ts1) { if (tz0) pts = [[z1, zs.sA], [z1, zs.sB]]; else if (tz1) pts = [[z0, zs.sA], [z0, zs.sB]]; else { warn.push(`${face}が 2 つに分かれる切欠きは作れません`); continue; } }
      else if (tz0 && tz1) { if (ts0) pts = [[zs.zA, s1], [zs.zB, s1]]; else if (ts1) pts = [[zs.zA, s0], [zs.zB, s0]]; else { warn.push(`${face}が 2 つに分かれる切欠きは作れません`); continue; } }
      else if (tz0 && ts0) pts = [[zs.zA, s1], [z1, s1], [z1, zs.sA]]; else if (tz0 && ts1) pts = [[zs.zA, s0], [z1, s0], [z1, zs.sB]]; else if (tz1 && ts0) pts = [[zs.zB, s1], [z0, s1], [z0, zs.sA]]; else if (tz1 && ts1) pts = [[zs.zB, s0], [z0, s0], [z0, zs.sB]];
      else if (tz0) pts = [[zs.zA, s0], [z1, s0], [z1, s1], [zs.zA, s1]]; else if (tz1) pts = [[zs.zB, s0], [z0, s0], [z0, s1], [zs.zB, s1]]; else if (ts0) pts = [[z0, zs.sA], [z0, s1], [z1, s1], [z1, zs.sA]]; else if (ts1) pts = [[z0, zs.sB], [z0, s0], [z1, s0], [z1, zs.sB]];
      if (pts) (T.pt.notches ||= []).push({ face: tp.name, pts, label, joint: true, size: [r1(z1 - z0), r1(s1 - s0)] });
      else (T.pt.holes ||= []).push({ face: tp.name, z: r1((zs.z0 + zs.z1) / 2), s: r1((zs.s0 + zs.s1) / 2), d: r1(Math.min(zs.z1 - zs.z0, zs.s1 - zs.s0)), rect: { w: r1(zs.z1 - zs.z0), h: r1(zs.s1 - zs.s0) }, kind: 'window', joint: true });
      // 欠いた縁（板の縁に出ていない辺）。ここが相手に当たる線 = 溶接の線になる。金具の座標で持つ
      { const W = T.M.clone().multiply(tp.pl.M); const P = (u, v2) => arr(new THREE.Vector3(u, v2, tp.pl.t).applyMatrix4(W)); const D = d => arr(V(d).transformDirection(W)); const n1 = D([0, 0, 1]);
        if (u0 > e) edges.push({ from: P(u0, v0), to: P(u0, v1), n1, n2: D([-1, 0, 0]) }); if (u1 < tp.pl.w - e) edges.push({ from: P(u1, v0), to: P(u1, v1), n1, n2: D([1, 0, 0]) });
        if (v0 > e) edges.push({ from: P(u0, v0), to: P(u1, v0), n1, n2: D([0, -1, 0]) }); if (v1 < tp.pl.h - e) edges.push({ from: P(u0, v1), to: P(u1, v1), n1, n2: D([0, 1, 0]) }); }
      n++; } }
  return { n, warn, edges };
}

// ---- 溶接の線を、処理に合わせて引き直す ----
// 部材の端に付いている溶接（ファミリーが端の面に引いた線）を探す。鍵は「部品の番号 + 端」。処理を入れる前の形で見る
function weldsAtEnds(parts, S) {
  const at = new Map(); const ws = []; parts.forEach((w, wi) => { if (w && w.kind === 'weld' && Array.isArray(w.from) && Array.isArray(w.to)) ws.push(wi); }); if (!ws.length) return at; const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const X of S) { const inXY = q => q.x >= X.smin[0] - 1 && q.x <= X.smax[0] + 1 && q.y >= X.smin[1] - 1 && q.y <= X.smax[1] + 1;
    for (const wi of ws) { const w = parts[wi]; a.set(w.from[0], w.from[1], w.from[2]).applyMatrix4(X.Minv); if (!inXY(a)) continue; b.set(w.to[0], w.to[1], w.to[2]).applyMatrix4(X.Minv); if (!inXY(b)) continue;
      for (const [e, z] of [['s', 0], ['e', X.L]]) if (Math.abs(a.z - z) <= 1 && Math.abs(b.z - z) <= 1) { const k = X.i + e; if (!at.has(k)) at.set(k, []); at.get(k).push({ wi, a: [a.x, a.y], b: [b.x, b.y] }); } } }
  return at;
}
// 切った端の外形（切り口の面に沿う）。辺ごとに、金具の座標の点を返す関数と、外向きの法線
function endOutline(X, end) {
  const pts = sectionOutline(X.p); const cd = X.pt.cuts ? cutDepth(X.p, X.pt.cuts) : null; const L = X.L; const zAt = (x, y) => end === 'e' ? L - (cd?.e ? cd.e(x, y) : 0) : (cd?.s ? cd.s(x, y) : 0);
  const axis = V([0, 0, 1]).transformDirection(X.M); const out = end === 'e' ? axis.clone() : axis.clone().negate(); const edges = [];
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; const dx = q[0] - p[0], dy = q[1] - p[1]; const len = Math.hypot(dx, dy); if (len < 0.5) continue;
    edges.push({ len, at: t => { const x = p[0] + dx * t, y = p[1] + dy * t; return new THREE.Vector3(x, y, zAt(x, y)).applyMatrix4(X.M); }, n1: arr(V([dy / len, -dx / len, 0]).transformDirection(X.M)) }); }
  return { edges, out, n2: arr(out.clone().negate()) };
}
// 点が、相手の鋼材のどれかの板の中（面の上も含む）にあるか
function insideAny(Bs, p, tol) { const v = new THREE.Vector3(); for (const B of Bs) { v.copy(p).applyMatrix4(B.Minv); if (v.z < -tol || v.z > B.L + tol || v.x < B.smin[0] - tol || v.x > B.smax[0] + tol || v.y < B.smin[1] - tol || v.y > B.smax[1] + tol) continue; for (const q of B.plates) if (v.x >= q.min[0] - tol && v.x <= q.max[0] + tol && v.y >= q.min[1] - tol && v.y <= q.max[1] + tol && v.z >= q.min[2] - tol && v.z <= q.max[2] + tol) return true; } return false; }
// 端の外形のうち、相手に当たっている所（端のすぐ先に相手の鋼材がある所）を線にして返す。0.5 mm きざみで調べ、境目は二分法で詰める
function contactRuns(X, end, Bs, clear = 0) {
  const { edges, out, n2 } = endOutline(X, end); const eps = clear + 0.6, tol = 0.02; const runs = []; const hit = (ed, t) => insideAny(Bs, ed.at(t).addScaledVector(out, eps), tol);
  for (const ed of edges) { const N = Math.max(2, Math.ceil(ed.len / 0.5)); let t0 = null, prev = false;
    const edge = (ta, tb, wantA) => { let a = ta, b = tb; for (let k = 0; k < 14; k++) { const m = (a + b) / 2; if (hit(ed, m) === wantA) a = m; else b = m; } return (a + b) / 2; };
    for (let k = 0; k <= N; k++) { const t = k / N; const h = hit(ed, t); if (h && !prev) t0 = k === 0 ? 0 : edge((k - 1) / N, t, false); if (!h && prev) { const t1 = edge((k - 1) / N, t, true); runs.push({ ed, t0, t1 }); t0 = null; } prev = h; }
    if (prev && t0 != null) runs.push({ ed, t0, t1: 1 }); }
  return runs.map(r => { const a = r.ed.at(r.t0), b = r.ed.at(r.t1); return { from: arr(a), to: arr(b), n1: r.ed.n1, n2, length: a.distanceTo(b) }; }).filter(r => r.length >= 1);
}
// 目安: 隅肉溶接の長さは、脚長の 10 倍・40 mm 以上
export const weldMinLength = size => Math.max(40, 10 * (size || 6));
// 古い溶接の場所に、新しい線を入れる。部品の番号を変えないため、同じ場所に上書きし、足りない分は末尾に足す。新しい線のほうが少ないときは、長い線を分けて数を合わせる
function putWelds(parts, olds, lines) {
  const tpl = parts[olds[0]]; const size = tpl.size || 6; const list = lines.map(l => ({ ...l })); while (list.length < olds.length) { let k = 0; for (let i = 1; i < list.length; i++) if (list[i].length > list[k].length) k = i; const l = list[k]; const mid = l.from.map((x, i) => (x + l.to[i]) / 2); list.splice(k, 1, { ...l, to: mid, length: l.length / 2 }, { ...l, from: mid, length: l.length / 2 }); }
  const mk = l => ({ kind: 'weld', weldType: tpl.weldType || 'fillet', size, length: r1(l.length), from: l.from, to: l.to, n1: l.n1, n2: l.n2, group: tpl.group, ...(tpl.site ? { site: true } : {}), symbol: `${tpl.site ? '▶' : ''}▷${size}`, joint: true });
  list.forEach((l, i) => { if (i < olds.length) parts[olds[i]] = mk(l); else parts.push(mk(l)); });
  return { n: list.length, to: r1(list.reduce((s, l) => s + r1(l.length), 0)) };
}

// jointOps（金具のパラメータ。JSON の文字列）→ 配列
export function parseJointOps(src) { let v = src && typeof src === 'object' && !Array.isArray(src) ? src.params?.jointOps : src; if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } } if (!Array.isArray(v)) return []; return v.filter(o => o && Number.isInteger(o.a) && Number.isInteger(o.b) && (o.end === 's' || o.end === 'e') && JOINT_MODES[o.mode]).map(o => ({ a: o.a, end: o.end, b: o.b, mode: o.mode, clear: Math.max(0, Math.min(20, +o.clear || 0)) })); }
export const jointOpKey = o => `${o.a}${o.end}>${o.b}`;

// 処理を部品に入れる（parts を書き換える）。返り値: 処理ごとの結果 [{ key, mode, ok, text, dL, notches, warn }]
export function applyJointOps(parts, ops, { joints = null } = {}) {
  const list = parseJointOps(ops).filter(o => o.mode !== 'keep'); if (!list.length) return []; const J = joints || detectEndJoints(parts); const S = steelOf(parts); const byI = new Map(S.map(x => [x.i, x])); const rep = [];
  // このつなぎ目に付いている溶接（処理の前の形で見る）: 部材の端の溶接と、相手の端がこの部材だけに当たっているときは、その端の溶接も
  const at = weldsAtEnds(parts, S); const taken = new Set(); const jobs = [];
  const jointWelds = (o, both) => { const j = J.find(q => q.a === o.a && q.end === o.end && q.b === o.b); const own = (at.get(o.a + o.end) || []).filter(w => !taken.has(w.wi)); let other = []; if (j?.bEnd && (both || J.filter(q => q.a === o.b && q.end === j.bEnd).every(q => q.b === o.a))) other = (at.get(o.b + j.bEnd) || []).filter(w => !taken.has(w.wi) && !own.some(x => x.wi === w.wi)); for (const w of [...own, ...other]) taken.add(w.wi); return { own, other, bEnd: j?.bEnd || null }; };
  const done = (o, r) => { rep.push({ key: jointOpKey(o), mode: o.mode, ...r }); return rep[rep.length - 1]; };
  // 1) 切欠き（形を変える前の位置で計算する）
  for (const o of list) { if (o.mode !== 'cope' && o.mode !== 'copeB') continue; const A = byI.get(o.a), B = byI.get(o.b); if (!A || !B) { done(o, { ok: false, text: '部材が見つかりません' }); continue; }
    const T = o.mode === 'cope' ? A : B, O = o.mode === 'cope' ? B : A; const r = carve(T, O, o.clear, `${O.pt.name} との取り合い`); const d = done(o, { ok: r.n > 0, notches: r.n, warn: r.warn, text: r.n ? `${T.pt.name} に切欠き ${r.n} か所${o.clear ? `（すき間 ${o.clear} mm）` : ''}` : (r.warn[0] || '重なる所がありません') });
    if (r.n > 0) jobs.push({ o, d, w: jointWelds(o, false), lines: r.edges.map(e => ({ ...e, length: Math.hypot(e.to[0] - e.from[0], e.to[1] - e.from[1], e.to[2] - e.from[2]) })).filter(e => e.length >= 1) }); }
  // 2) 突き付け・留め（長さと切り口が変わる）
  for (const o of list) { if (o.mode !== 'butt' && o.mode !== 'miter') continue; const A = byI.get(o.a), B = byI.get(o.b); const j = J.find(q => q.a === o.a && q.end === o.end && q.b === o.b); if (!A || !B || !j) { done(o, { ok: false, text: 'つなぎ目が見つかりません（形が変わった可能性があります）' }); continue; }
    if (o.mode === 'butt') { const pl = { p: j.plane.p.map((x, k) => x + j.plane.n[k] * o.clear), n: j.plane.n }; const w = jointWelds(o, false); const r = flushEnd(A.pt, o.end, pl); const d = done(o, r ? { ok: true, dL: r.dL, text: `${A.pt.name} の${END_LABEL[o.end]}を相手の面で切る（長さ ${r.dL >= 0 ? '+' : '−'}${Math.abs(r.dL)} mm${r.cut ? '、斜め切り' : ''}${o.clear ? `、すき間 ${o.clear} mm` : ''}）` } : { ok: false, text: '相手の面が部材の軸とほぼ平行で、切れません' }); if (r) jobs.push({ o, d, w, end: true }); }
    else { if (!j.canMiter) { done(o, { ok: false, text: '相手の端が近くにないので、留めにできません' }); continue; }
      // 2 本の軸がいちばん近づく点を通り、2 本を入れ替える向きの面
      const ctr = X => new THREE.Vector3((X.smin[0] + X.smax[0]) / 2, (X.smin[1] + X.smax[1]) / 2, 0); const pA = ctr(A).applyMatrix4(A.M), pB = ctr(B).applyMatrix4(B.M); const uA = V([0, 0, 1]).transformDirection(A.M).multiplyScalar(o.end === 'e' ? 1 : -1), uB = V([0, 0, 1]).transformDirection(B.M).multiplyScalar(j.bEnd === 'e' ? 1 : -1);
      const w = pA.clone().sub(pB), a = 1, b = uA.dot(uB), c = 1, d = uA.dot(w), e2 = uB.dot(w), den = a * c - b * b; if (Math.abs(den) < 1e-6) { done(o, { ok: false, text: '2 本が平行なので、留めにできません' }); continue; }
      const sA = (b * e2 - c * d) / den, sB = (a * e2 - b * d) / den; const mid = pA.clone().addScaledVector(uA, sA).add(pB.clone().addScaledVector(uB, sB)).multiplyScalar(0.5); const n = uA.clone().sub(uB).normalize(); const pl = { p: arr(mid), n: arr(n) };
      const jw = jointWelds(o, true); const rA = flushEnd(A.pt, o.end, pl), rB = flushEnd(B.pt, j.bEnd, pl); const dn = done(o, rA && rB ? { ok: true, dL: rA.dL, dLb: rB.dL, text: `${A.pt.name} と ${B.pt.name} を留めにする（長さ ${rA.dL >= 0 ? '+' : '−'}${Math.abs(rA.dL)} mm と ${rB.dL >= 0 ? '+' : '−'}${Math.abs(rB.dL)} mm）` } : { ok: false, text: '留めの面で切れません' }); if (rA && rB) jobs.push({ o, d: dn, w: jw, end: true }); } }
  // 3) 溶接の線を引き直す（すべての処理が入ったあとの形で）。このつなぎ目に溶接が付いていなかった所には、足さない
  if (jobs.some(q => q.w.own.length + q.w.other.length)) { const S2 = steelOf(parts); const by2 = new Map(S2.map(x => [x.i, x]));
    for (const q of jobs) { const olds = [...q.w.own, ...q.w.other]; if (!olds.length) continue; const wlen = p => p.length || Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1], p.to[2] - p.from[2]); const from = r1(olds.reduce((s, w) => s + wlen(parts[w.wi]), 0)); const size = parts[olds[0].wi].size || 6; let lines = q.lines || [];
      if (q.end) { const A2 = by2.get(q.o.a), B2 = by2.get(q.o.b); /* 当たりは、この端が出合う鋼材すべてで見る（相手のほかにも当たっていることがある） */ const Bs = [...new Set([q.o.b, ...J.filter(x => x.a === q.o.a && x.end === q.o.end).map(x => x.b)])].map(i => by2.get(i)).filter(Boolean); lines = A2 && B2 ? contactRuns(A2, q.o.end, Bs, q.o.clear) : [];
        if (!lines.length) { /* 当たっている所が見つからない: 端の溶接を、切った端へ動かすだけにする（相手の端の溶接は、そのまま） */ if (A2 && q.w.own.length) { const o2 = endOutline(A2, q.o.end); const cd = A2.pt.cuts ? cutDepth(A2.p, A2.pt.cuts) : null; const zAt = (x, y) => q.o.end === 'e' ? A2.L - (cd?.e ? cd.e(x, y) : 0) : (cd?.s ? cd.s(x, y) : 0); const P = c => arr(new THREE.Vector3(c[0], c[1], zAt(c[0], c[1])).applyMatrix4(A2.M)); for (const w of q.w.own) { const old = parts[w.wi]; parts[w.wi] = { ...old, from: P(w.a), to: P(w.b), n2: o2.n2, joint: true }; } }
          q.d.weld = { from, to: from, n: olds.length, moved: true }; (q.d.warn ||= []).push('相手に当たっている線が見つからないので、溶接は切った端へ動かしただけです'); continue; } }
      if (!lines.length) continue; const r = putWelds(parts, olds.map(w => w.wi), lines); q.d.weld = { from, to: r.to, n: r.n }; q.d.text += `。溶接の線 ${from} → ${r.to} mm`; if (r.to < weldMinLength(size)) { q.d.weld.short = true; (q.d.warn ||= []).push(`溶接できる長さが ${r.to} mm と短い。目安は脚長の 10 倍・40 mm 以上`); } } }
  return rep;
}

// 一覧（画面・書き出し用）: つなぎ目ごとに、いまの状態と入れてある処理
export function jointRows(parts, ops) { const J = detectEndJoints(parts); const list = parseJointOps(ops); const by = new Map(list.map(o => [jointOpKey(o), o])); const mitered = new Set(); for (const o of list) if (o.mode === 'miter') { const j = J.find(q => q.a === o.a && q.end === o.end && q.b === o.b); if (j?.bEnd) mitered.add(`${o.b}${j.bEnd}>${o.a}`); }
  return J.map(j => ({ ...j, op: by.get(j.key) || null, byOther: mitered.has(j.key), endLabel: END_LABEL[j.end], stateText: j.state === 'clash' ? `食い込み ${j.depth} mm` : j.state === 'gap' ? `すき間 ${j.gap} mm` : '突き付け（当たっている）' })); }
export const JOINT_HEAD = ['金具', '部材', '端', '相手', '角度 °', 'いまの状態', '処理', 'すき間 mm', '結果'];
