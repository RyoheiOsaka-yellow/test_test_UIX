// 形の納まりの点検（開発用と、テストから使う）: 溶接の線が 2 つの部材に触れているか、ボルトが穴の芯を通っているかを、作った部品から測る
import { parseSpec, decompose } from '../geo/profiles.js';
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const box = (M, w, h, t) => { const e = M.elements; return p => { const d = [p[0] - e[12], p[1] - e[13], p[2] - e[14]]; const u = d[0] * e[0] + d[1] * e[1] + d[2] * e[2], v = d[0] * e[4] + d[1] * e[5] + d[2] * e[6], n = d[0] * e[8] + d[1] * e[9] + d[2] * e[10]; return Math.hypot(Math.max(0, -u, u - w), Math.max(0, -v, v - h), Math.max(0, -n, n - t)); }; };
// 部品 → 点からの距離を返す関数（板の集まり・円柱・輪）
export function distOf(pt) {
  const toLocal = p => { const d = sub(p, pt.pl.pos), [x, y, z] = pt.pl.basis; return [dot(d, x), dot(d, y), dot(d, z)]; };
  if (pt.kind === 'custom') { if (pt.custom !== 'ring') return null; return p => { const [x, y, z] = toLocal(p); const r = Math.hypot(x, y); return Math.hypot(Math.max(0, pt.ri - r, r - pt.ro), Math.max(0, -z, z - pt.t)); }; }
  if (!['member', 'plate', 'pipe'].includes(pt.kind)) return null; const sp = parseSpec(pt.spec); if (!sp) return null;
  if (sp.kind === 'PIPE' || sp.kind === 'RB') { const R = (sp.od || sp.d) / 2; return p => { const [x, y, z] = toLocal(p); return Math.hypot(Math.max(0, Math.hypot(x, y) - R), Math.max(0, -z, z - (pt.length || 0))); }; }
  const bs = decompose(sp, pt.length).map(q => box(q.M, q.w, q.h, q.t)); return p => { const l = toLocal(p); return Math.min(...bs.map(f => f(l))); };
}
// 溶接の線 1 本ごとに、いちばん近い部材と 2 番目に近い部材までの距離。2 番目が tol より遠ければ、相手のいない線（浮いた溶接）
export function floatingWelds(parts, { tol = 3 } = {}) {
  const ds = parts.map((pt, i) => ({ i, f: pt.ref ? null : distOf(pt) })).filter(q => q.f); const out = [];
  parts.forEach((w, i) => { if (w.kind !== 'weld' || !w.from || !w.to) return; const m = [0, 1, 2].map(k => (w.from[k] + w.to[k]) / 2); const near = ds.map(q => q.f(m)).sort((a, b) => a - b); const gap = near[1] ?? Infinity; if (gap > tol) out.push({ i, group: w.group || '', gap: Math.round(gap * 10) / 10, at: m.map(Math.round) }); }); return out;
}
// 部材どうしがくっついているか: 面の点を細かく取って、ほかの部材までの距離を測り、tol 以内を「触れている」としてつなぐ。いちばん大きいかたまりから離れた部材を返す
export function looseParts(parts, { tol = 1.5 } = {}) {
  const S = parts.map((pt, i) => ({ pt, i, f: pt.ref || pt.nonSteel ? null : distOf(pt) })).filter(q => q.f); const n = S.length; if (n < 2) return [];
  for (const q of S) { q.pts = []; const sp = parseSpec(q.pt.spec); const W = p => { const [x, y, z] = q.pt.pl.basis; return [0, 1, 2].map(k => q.pt.pl.pos[k] + x[k] * p[0] + y[k] * p[1] + z[k] * p[2]); }; const steps = d => { const m = Math.max(1, Math.min(40, Math.ceil(d / 8))); return Array.from({ length: m + 1 }, (_, i) => d * i / m); };
    if (q.pt.kind === 'custom' || sp?.kind === 'PIPE' || sp?.kind === 'RB') { const R = q.pt.ro || (sp.od || sp.d) / 2, r = q.pt.ri || R, L = q.pt.kind === 'custom' ? q.pt.t : q.pt.length; for (const z of steps(L)) for (let k = 0; k < 24; k++) for (const rr of [R, r]) q.pts.push(W([Math.cos(k * Math.PI / 12) * rr, Math.sin(k * Math.PI / 12) * rr, z])); }
    else for (const b of decompose(sp, q.pt.length)) { const e = b.M.elements; for (const u of steps(b.w)) for (const v of steps(b.h)) for (const t of [0, b.t]) q.pts.push(W([0, 1, 2].map(k => e[k] * u + e[k + 4] * v + e[k + 8] * t + e[k + 12]))); }
    q.lo = [0, 1, 2].map(k => Math.min(...q.pts.map(p => p[k]))); q.hi = [0, 1, 2].map(k => Math.max(...q.pts.map(p => p[k]))); }
  const g = S.map((_, i) => i); const find = i => g[i] === i ? i : (g[i] = find(g[i]));
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { const A = S[a], B = S[b]; if (find(a) === find(b) || [0, 1, 2].some(k => A.lo[k] > B.hi[k] + tol || B.lo[k] > A.hi[k] + tol)) continue; if (A.pts.some(p => B.f(p) <= tol) || B.pts.some(p => A.f(p) <= tol)) g[find(a)] = find(b); }
  const size = new Map(); S.forEach((_, i) => size.set(find(i), (size.get(find(i)) || 0) + 1)); const main = [...size].sort((x, y) => y[1] - x[1])[0][0]; return S.filter((_, i) => find(i) !== main).map(q => ({ i: q.i, name: q.pt.name || q.pt.spec }));
}
