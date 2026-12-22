// Bakes the returns on every elevated road and arterial into a strip atlas (reflectance) plus a surface
// profile (measured cross-fall), so close views show continuous lane markings instead of single splats.
import { resample, framePath, pathLength } from './geom.js';

export const ATLAS_W = 2048, TEX_S = 0.2, TEX_V = 0.1, LAT_N = 7;

/** baked: optional full-resolution strips from tools/bake_roads.mjs (same layout, 0 = no measurement). */
export function bakeRoads(cloud, data, baked = null) {
  const strips = [];
  data.roads.forEach((road, ri) => {
    if (!road.elevated && road.kind !== 'arterial') return;
    const path = framePath(resample(road.pts, 2)), L = pathLength(path);
    if (L < 4) return;
    const half = road.width / 2 + (road.elevated ? 0.3 : 0.2), rows = Math.ceil((2 * half) / TEX_V) + 2, maxS = (ATLAS_W - 4) * TEX_S;
    for (let s0 = 0; s0 < L; s0 += maxS) strips.push({ ri, elevated: road.elevated, path, s0, s1: Math.min(L, s0 + maxS), half, rows, cols: Math.ceil((Math.min(L, s0 + maxS) - s0) / TEX_S) + 2 });
  });
  // shelf packing, tallest first
  strips.sort((a, b) => b.rows - a.rows || b.cols - a.cols);
  let x = 0, y = 0, sh = 0;
  for (const s of strips) { if (x + s.cols > ATLAS_W) { x = 0; y += sh; sh = 0; } s.x = x; s.y = y; x += s.cols; sh = Math.max(sh, s.rows); }
  const H = Math.max(4, y + sh), acc = new Float32Array(ATLAS_W * H), wgt = new Float32Array(ATLAS_W * H);
  // station lookup on a 4 m grid
  const M = 1200, C = 4, gw = (2 * M) / C, cells = new Map();
  for (const s of strips) {
    s.k0 = s.path.findIndex((p) => p.s >= s.s0 - 0.01); s.k1 = s.path.length - 1; while (s.k1 > 0 && s.path[s.k1].s > s.s1 + 0.01) s.k1--;
    s.ys = new Float32Array((s.k1 - s.k0 + 1) * LAT_N); s.yn = new Float32Array(s.ys.length);
    const r = s.half + 1.2;
    for (let k = s.k0; k <= s.k1; k++) {
      const p = s.path[k];
      for (let j = Math.floor((p.z - r + M) / C); j <= Math.floor((p.z + r + M) / C); j++) for (let i = Math.floor((p.x - r + M) / C); i <= Math.floor((p.x + r + M) / C); i++) {
        if (i < 0 || j < 0 || i >= gw || j >= gw) continue;
        const q = j * gw + i; let l = cells.get(q); if (!l) cells.set(q, l = []); l.push(s, k);
      }
    }
  }
  const { pos, inten, cls, sp } = cloud;
  for (let i = 0; i < cloud.n; i++) {
    const c = cls[i]; if (c !== 17 && c !== 20 && c !== 11) continue;
    const px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2], l = cells.get(Math.floor((pz + M) / C) * gw + Math.floor((px + M) / C));
    if (!l) continue;
    const real = sp && sp[i], sig = (cloud.coverage ? 0.075 : c === 20 ? 0.09 : real ? Math.min(0.5, sp[i] * 0.02 * 0.45) : 0.2), W = cloud.coverage ? 1 : c === 20 ? (real ? 5 : 2) : real ? 1 : 0.25;
    let last = null;
    for (let q = 0; q < l.length; q += 2) {
      const s = l[q], p = s.path[l[q + 1]]; if (s === last) continue;
      if (c === 17 && !s.elevated || c === 11 && s.elevated) continue;
      const dx = px - p.x, dz = pz - p.z, u = dx * p.tx + dz * p.tz; if (Math.abs(u) > 1.02) continue;
      const v = dx * p.nx + dz * p.nz, dy = py - p.y; if (Math.abs(v) > s.half || Math.abs(dy) > 0.9) continue;
      last = s;
      if (real && c !== 20) { const a = (l[q + 1] - s.k0) * LAT_N + Math.min(LAT_N - 1, Math.max(0, Math.round(((v / s.half) * 0.5 + 0.5) * (LAT_N - 1)))); s.ys[a] += dy; s.yn[a]++; }
      const tu = (p.s + u - s.s0) / TEX_S + 1, tv = (v + s.half) / TEX_V + 1, ru = Math.max(1, Math.ceil((sig * 2) / TEX_S)), rv = Math.max(1, Math.ceil((sig * 2) / TEX_V)), k = 1 / (2 * sig * sig);
      for (let b = Math.max(0, Math.floor(tv) - rv); b <= Math.min(s.rows - 1, Math.floor(tv) + rv); b++) for (let a = Math.max(0, Math.floor(tu) - ru); a <= Math.min(s.cols - 1, Math.floor(tu) + ru); a++) {
        const du = (a + 0.5 - tu) * TEX_S, dv = (b + 0.5 - tv) * TEX_V, w = W * Math.exp(-(du * du + dv * dv) * k), o = (s.y + b) * ATLAS_W + s.x + a;
        acc[o] += w * inten[i]; wgt[o] += w;
      }
    }
  }
  const tex = new Uint8Array(ATLAS_W * H);
  for (let i = 0; i < tex.length; i++) { const e = 0.02; tex[i] = cloud.coverage && wgt[i] < 0.05 ? 0 : Math.max(1, (acc[i] + e * 38) / (wgt[i] + e)); }
  if (baked && baked.length === tex.length) for (let i = 0; i < tex.length; i++) if (baked[i]) tex[i] = baked[i];
  // profile: fill gaps from a straight cross-fall fit, then smooth along the road
  for (const s of strips) {
    const n = s.k1 - s.k0 + 1, o = new Float32Array(s.ys.length); let slope = 0, mean = 0;
    for (let k = 0; k < n; k++) {
      let c = 0, sv = 0, sy = 0, svv = 0, svy = 0;
      for (let a = 0; a < LAT_N; a++) { const i = k * LAT_N + a; if (s.yn[i] < 2) continue; const v = a / (LAT_N - 1) - 0.5, y = s.ys[i] / s.yn[i]; c++; sv += v; sy += y; svv += v * v; svy += v * y; }
      if (c >= 3) { const d = c * svv - sv * sv; slope += (Math.max(-1.2, Math.min(1.2, (c * svy - sv * sy) / d)) - slope) * 0.5; mean += ((sy - slope * sv) / c - mean) * 0.5; } else { slope *= 0.9; mean *= 0.9; }
      for (let a = 0; a < LAT_N; a++) { const i = k * LAT_N + a, fit = mean + slope * (a / (LAT_N - 1) - 0.5); o[i] = s.yn[i] >= 2 ? fit + Math.max(-0.12, Math.min(0.12, s.ys[i] / s.yn[i] - fit)) : fit; }
    }
    for (let k = 0; k < n; k++) for (let a = 0; a < LAT_N; a++) { const f = (j) => o[Math.min(n - 1, Math.max(0, j)) * LAT_N + a]; s.ys[k * LAT_N + a] = (f(k - 1) + 2 * f(k) + f(k + 1)) / 4; }
  }
  return { w: ATLAS_W, h: H, tex, strips: strips.map((s) => ({ ri: s.ri, elevated: s.elevated, x: s.x, y: s.y, s0: s.s0, half: s.half, k0: s.k0, k1: s.k1, ys: s.ys })) };
}
