// ロフトエンジン: 回転体 + 非軸対称の切欠き（二面幅・スロット・径方向穴）を「リング列」で表現する。
// リング = 同じ点数の閉ポリライン（平面座標 (x, p)、CCW、高さ y）。隣り合うリングを四角形で結ぶと
// 法線は「周方向 × 進行方向」になるため、外周（下→上）→ 端面 → 内周（上→下）→ 端面 の順にたどれば
// 段差面・円錐・面取りも含めて水密なソリッドが得られる。
import * as THREE from 'three';
export const P3 = (x, p, y) => new THREE.Vector3(x, y, -p);
const TAU = Math.PI * 2;
function triSafe(T, a, b, c) { const ab = new THREE.Vector3().subVectors(b, a), ac = new THREE.Vector3().subVectors(c, a); if (ab.cross(ac).lengthSq() < 1e-14) return; T.tri(a, b, c); }
// rings: [{ y, pts: [[x, p], ...] }]。modeFn(k, i, flat) で UV モード、skip(k, i) で穴あけ用にセルを抜く
export function loft(T, rings, { modeFn = null, skip = null } = {}) {
  for (let k = 0; k < rings.length - 1; k++) { const A = rings[k], B = rings[k + 1]; const n = A.pts.length; const flat = Math.abs(A.y - B.y) < 1e-9;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (skip && skip(k, i)) continue; T.mode = modeFn ? modeFn(k, i, flat) : (flat ? { polar: [0, 0] } : { cyl: [0, 0] });
      const a = P3(A.pts[i][0], A.pts[i][1], A.y), b = P3(A.pts[j][0], A.pts[j][1], A.y), c = P3(B.pts[j][0], B.pts[j][1], B.y), d = P3(B.pts[i][0], B.pts[i][1], B.y); triSafe(T, a, b, c); triSafe(T, a, c, d); } }
}
// 点数の異なる 2 リング間の環状面（端面）。A → B が進行方向
export function stitch(T, A, B, { mode = { polar: [0, 0] } } = {}) {
  T.mode = mode; const ang = R => { const out = []; let prev = null, off = 0; for (const [x, p] of R.pts) { let a = Math.atan2(p, x); if (prev != null) { while (a + off < prev - Math.PI) off += TAU; while (a + off > prev + Math.PI) off -= TAU; } a += off; out.push(a); prev = a; } return out; };
  const aA = ang(A), aB = ang(B); const nA = A.pts.length, nB = B.pts.length; let sh = 0; while (aB[0] + sh - aA[0] > Math.PI) sh -= TAU; while (aB[0] + sh - aA[0] < -Math.PI) sh += TAU;
  const PA = i => P3(A.pts[i % nA][0], A.pts[i % nA][1], A.y), PB = j => P3(B.pts[j % nB][0], B.pts[j % nB][1], B.y); const angA = i => aA[i % nA] + (i >= nA ? TAU : 0), angB = j => aB[j % nB] + sh + (j >= nB ? TAU : 0);
  let i = 0, j = 0; while (i < nA || j < nB) { const advA = j >= nB || (i < nA && angA(i + 1) <= angB(j + 1)); if (advA) { triSafe(T, PA(i), PA(i + 1), PB(j)); i++; } else { triSafe(T, PA(i), PB(j + 1), PB(j)); j++; } }
}
export function circleRing(y, r, N = 240, a0 = 0) { const pts = []; for (let i = 0; i < N; i++) { const t = a0 + i / N * TAU; const rr = typeof r === 'function' ? r(t) : r; pts.push([rr * Math.cos(t), rr * Math.sin(t)]); } return { y, pts }; }
export function polarRing(y, thetas, rho) { return { y, pts: thetas.map(t => { const r = typeof rho === 'function' ? rho(t) : rho; return [r * Math.cos(t), r * Math.sin(t)]; }) }; }
// 二面幅（x = ±flatX の 2 平面で切った円）。R は数値 or R(θ)（ねじ山など）。角は二分法で厳密に求める。
// full=true は同じ点配置で切欠きのない円（切欠きの終端の段差面を作るため）
export function dcutRing(y, Rin, flatX, { nF = 10, nA = 110, full = false, corners = null } = {}) {
  const R = typeof Rin === 'function' ? Rin : () => Rin; const g = t => R(t) * Math.abs(Math.cos(t)) - flatX;
  const root = (lo, hi) => { let a = lo, b = hi, ga = g(a); for (let i = 0; i < 40; i++) { const m = (a + b) / 2, gm = g(m); if ((ga > 0) === (gm > 0)) { a = m; ga = gm; } else b = m; } return (a + b) / 2; };
  const c = corners || [g(0) > 0 ? root(0, Math.PI / 2) : 0, g(Math.PI) > 0 ? root(Math.PI / 2, Math.PI) : Math.PI, g(Math.PI) > 0 ? root(Math.PI, Math.PI * 1.5) : Math.PI, g(0) > 0 ? root(Math.PI * 1.5, TAU) : TAU];
  const pts = []; const push = (t, onFlat) => { let r = R(t); if (onFlat && !full) r = Math.min(r, flatX / Math.max(1e-9, Math.abs(Math.cos(t)))); pts.push([r * Math.cos(t), r * Math.sin(t)]); };
  for (let i = 0; i < nF; i++) push(c[3] - TAU + (c[0] - (c[3] - TAU)) * i / nF, true);
  for (let i = 0; i < nA; i++) push(c[0] + (c[1] - c[0]) * i / nA, false);
  for (let i = 0; i < nF; i++) push(c[1] + (c[2] - c[1]) * i / nF, true);
  for (let i = 0; i < nA; i++) push(c[2] + (c[3] - c[2]) * i / nA, false);
  return { y, pts, corners: c, isFlat: i => i < nF || (i >= nF + nA && i < 2 * nF + nA) };
}
// 円筒面（半径 R、軸 Y）に径方向の丸穴（半径 rh、中心高さ yc、平面角 th）をあけるパッチ。
// 外周は周囲のグリッド節点（thNodes × yRows）に一致させ、穴の縁は厳密な相貫線。全頂点が円筒面上に乗る O グリッド
export function holePatch(T, { R, th, yc, rh, thNodes, yRows, outward = true, n2 = 48 }) {
  const B = []; const nt = thNodes.length, ny = yRows.length; for (let i = 0; i < nt; i++) B.push([thNodes[i], yRows[0]]); for (let j = 1; j < ny; j++) B.push([thNodes[nt - 1], yRows[j]]); for (let i = nt - 2; i >= 0; i--) B.push([thNodes[i], yRows[ny - 1]]); for (let j = ny - 2; j >= 1; j--) B.push([thNodes[0], yRows[j]]);
  const ang = ([t, y]) => Math.atan2(y - yc, (t - th) * R); const hp = f => [th + Math.asin(rh * Math.cos(f) / R), yc + rh * Math.sin(f)];
  const fB = B.map(ang); const L1 = B.map((b, i) => { const h = hp(fB[i]); return [b[0] + (h[0] - b[0]) * 0.62, b[1] + (h[1] - b[1]) * 0.62]; }); const curve = []; for (let k = 0; k < n2; k++) curve.push(hp(k / n2 * TAU));
  const P = ([t, y]) => P3(R * Math.cos(t), R * Math.sin(t), y); const tri = (a, b, c) => { const A = P(a), Bq = P(b), C = P(c); const mid = new THREE.Vector3().add(A).add(Bq).add(C).multiplyScalar(1 / 3); T.tri(A, Bq, C, new THREE.Vector3(mid.x, 0, mid.z).multiplyScalar(outward ? 1 : -1)); };
  T.mode = { cyl: [0, 0] }; const nb = B.length; for (let i = 0; i < nb; i++) { const j = (i + 1) % nb; tri(B[i], B[j], L1[j]); tri(B[i], L1[j], L1[i]); }
  // L1（nb 点）→ 穴の縁（n2 点）: 角度の小さい方から進める
  const un = arr => { const o = []; let prev = null, off = 0; for (const a0 of arr) { let a = a0; if (prev != null) { while (a + off < prev - Math.PI) off += TAU; while (a + off > prev + Math.PI) off -= TAU; } a += off; o.push(a); prev = a; } return o; };
  const a1 = un(fB); /* 縁の始点を外周の始点と同じ角度にそろえる（ずれると穴の一部を膜が覆う） */ const j0 = Math.round(a1[0] / TAU * n2); const A1 = i => a1[i % nb] + (i >= nb ? TAU : 0), A2 = j => (j + j0) / n2 * TAU, cv = j => curve[(((j + j0) % n2) + n2) % n2];
  let i = 0, j = 0; while (i < nb || j < n2) { const adv = j >= n2 || (i < nb && A1(i + 1) <= A2(j + 1)); if (adv) { tri(L1[i % nb], L1[(i + 1) % nb], cv(j)); i++; } else { tri(L1[i % nb], cv(j + 1), cv(j)); j++; } }
  return curve;
}

// ---------- ISO メートルねじ（60°）の基準断面 ----------
// 位相 u（0..1、0 = 山頂の中心）→ 外径からの深さ [mm]。おねじは谷底を R = 0.1443P の円弧、めねじは内径側を P/4 の平坦にする
export const ISO_DEPTH_EXT = 0.6134, ISO_DEPTH_INT = 0.5413;
export function isoDepth(u, P, internal = false) { u = ((u % 1) + 1) % 1; const x = Math.min(u, 1 - u), t = Math.sqrt(3); if (internal) { const d = Math.max(0, (x - 1 / 16)) * t; return Math.min(ISO_DEPTH_INT, d) * P; } if (x <= 1 / 16) return 0; if (x <= 0.375) return (x - 1 / 16) * t * P; const rho = 0.14434, c = 0.75777 - 2 * rho, dx = 0.5 - x; return (c + Math.sqrt(Math.max(0, rho * rho - dx * dx))) * P; }
const PH_EXT = [-1 / 16, 1 / 16, 0.17, 0.27, 0.375, 0.42, 0.46, 0.5, 0.54, 0.58, 0.625, 0.73, 0.83], PH_INT = [-1 / 16, 1 / 16, 0.17, 0.27, 0.375, 0.5, 0.625, 0.73, 0.83];
// らせん面: 行（位相）をねじれに沿わせた格子なので、山頂・谷底の稜線が 1 本の滑らかな線になる。軸 = Y、範囲 y0..y1（端で切り揃える）
//  R(t, y) … 仕上がり半径、cols(v) … その行の角度の並び（既定は N 等分）、outward … 法線の向き、flatAt(i) … ねじ面でない列（二面幅など）
export function helixSheet(T, { R, y0, y1, pitch, hand = 'RH', N = 192, internal = false, cols = null, outward = true, flatAt = null, phase0 = 0 }) {
  const s = hand === 'LH' ? -1 : 1; const ph = internal ? PH_INT : PH_EXT; const rows = []; const k0 = Math.floor((y0 - phase0) / pitch) - 2, k1 = Math.ceil((y1 - phase0) / pitch) + 2; for (let k = k0; k <= k1; k++) for (const p of ph) rows.push(phase0 + (k + p) * pitch);
  const yAt = (v, t) => Math.max(y0, Math.min(y1, v + s * pitch * t / TAU)); const base = Array.from({ length: N + 1 }, (_, i) => i / N * TAU); const pt = (v, t) => { const y = yAt(v, t), r = R(t, y); return P3(r * Math.cos(t), r * Math.sin(t), y); };
  let prev = null; for (const v of rows) { const th = cols ? cols(v, t => yAt(v, t)) : base; const cur = th.map(t => pt(v, t)); if (prev) for (let i = 0; i < th.length - 1; i++) { T.mode = flatAt && flatAt(i) ? null : { thread: true }; const a = prev[i], b = prev[i + 1], c = cur[i + 1], d = cur[i]; if (outward) { triSafe(T, a, b, c); triSafe(T, a, c, d); } else { triSafe(T, a, c, b); triSafe(T, a, d, c); } } prev = cur; }
}
// ねじ山の位相（らせん面と同じ基準）
export const helixPhase = (t, y, { pitch, hand = 'RH', phase0 = 0 }) => (y - phase0) / pitch - (hand === 'LH' ? -1 : 1) * t / TAU;
// めねじの山: 下穴側（谷径 rMaj）の内側に入れる閉じたらせん体。断面表示でも山が切り口として現れる
export function internalThread(T, { rMaj, pitch, L, hand = 'RH', N = 72 }) {
  const k = y => Math.min(1, y / (0.7 * pitch), (L - y) / (0.7 * pitch)); const R = (t, y) => rMaj - Math.max(0, k(y)) * isoDepth(helixPhase(t, y, { pitch, hand }) , pitch, true); helixSheet(T, { R, y0: 0, y1: L, pitch, hand, N, internal: true, outward: false });
  const ring = (y, r) => circleRing(y, r, N); const e = 0.02; const A = ring(0, rMaj), B = ring(0, rMaj + e), C = ring(L, rMaj + e), D = ring(L, rMaj); T.mode = null; loft(T, [A, B, C, D], { modeFn: () => ({ cyl: [0, 0] }) });
}
