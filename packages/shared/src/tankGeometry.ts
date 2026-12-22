/**
 * Hull-conformal tank geometry.
 *
 * A tank is defined by its box, but a real tank ends at the shell plating. A
 * tank flagged `conformal` is the box ∩ hull: every quantity (capacity, fluid
 * centroid at an attitude, free-surface inertia) is integrated over sections
 * cut from the same offsets table the buoyancy uses. Tanks without the flag
 * keep the exact box solution in `polyhedron.ts`.
 */

import { halfBreadthAt } from './hydro.js';
import { clipHalfPlane, polygonAreaCentroid, type P2 } from './section.js';
import type { HullGeometry, Station, TankEntityData } from './types.js';

export interface SpaceBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

export interface SpaceGeometry {
  xs: number[];
  /** section polygon (y, z) at each x; empty where the hull misses the box */
  polys: P2[][];
  /** full section areas, i.e. the volume distribution [m²] */
  areas: number[];
  capacity: number;
  /** centroid of the full space */
  cx: number;
  cy: number;
  cz: number;
}

/** Hull section at an arbitrary x, interpolated between stations. */
export function hullStationAt(hull: HullGeometry, x: number): Station {
  const st = hull.stations;
  if (x <= st[0].x) return st[0];
  if (x >= st[st.length - 1].x) return st[st.length - 1];
  let i = 0;
  while (i < st.length - 2 && st[i + 1].x < x) i++;
  const a = st[i];
  const b = st[i + 1];
  const t = (x - a.x) / (b.x - a.x);
  if (t < 1e-9) return { x, offsets: a.offsets };
  if (t > 1 - 1e-9) return { x, offsets: b.offsets };
  const zs = [...new Set([...a.offsets, ...b.offsets].map((o) => o.z))].sort((p, q) => p - q);
  return {
    x,
    offsets: zs.map((z) => ({
      z,
      y: halfBreadthAt(a, z) * (1 - t) + halfBreadthAt(b, z) * t,
    })),
  };
}

function hullPolygon(st: Station): P2[] {
  const o = st.offsets;
  const pts: P2[] = o.map((q) => ({ y: q.y, z: q.z }));
  for (let i = o.length - 1; i >= 0; i--) pts.push({ y: -o[i].y, z: o[i].z });
  return pts;
}

const cache = new WeakMap<HullGeometry, Map<string, SpaceGeometry>>();

/** Sections of box ∩ hull, memoised per hull. */
export function spaceGeometry(hull: HullGeometry, b: SpaceBox): SpaceGeometry {
  let per = cache.get(hull);
  if (!per) cache.set(hull, (per = new Map()));
  const key = `${b.x0}|${b.x1}|${b.y0}|${b.y1}|${b.z0}|${b.z1}`;
  const hit = per.get(key);
  if (hit) return hit;

  const xs = [b.x0, b.x1];
  for (const s of hull.stations) if (s.x > b.x0 + 0.02 && s.x < b.x1 - 0.02) xs.push(s.x);
  xs.sort((p, q) => p - q);
  // no gap longer than 3 m, so trim is resolved along a parallel midbody
  for (let i = xs.length - 1; i > 0; i--) {
    const n = Math.ceil((xs[i] - xs[i - 1]) / 3);
    for (let k = n - 1; k > 0; k--) xs.splice(i, 0, xs[i - 1] + ((xs[i] - xs[i - 1]) * k) / n);
  }

  const polys = xs.map((x) => {
    let p = hullPolygon(hullStationAt(hull, x));
    p = clipHalfPlane(p, -1, 0, -b.y0);
    p = clipHalfPlane(p, 1, 0, b.y1);
    p = clipHalfPlane(p, 0, -1, -b.z0);
    return clipHalfPlane(p, 0, 1, b.z1);
  });
  const ac = polys.map(polygonAreaCentroid);
  const areas = ac.map((s) => s.area);
  const capacity = trap(xs, areas);
  const inv = capacity > 1e-9 ? 1 / capacity : 0;
  const g: SpaceGeometry = {
    xs,
    polys,
    areas,
    capacity,
    cx: trap(xs, areas.map((a, i) => a * xs[i])) * inv || (b.x0 + b.x1) / 2,
    cy: trap(xs, ac.map((s) => s.area * s.cy)) * inv,
    cz: trap(xs, ac.map((s) => s.area * s.cz)) * inv,
  };
  if (per.size > 400) per.clear();
  per.set(key, g);
  return g;
}

export interface FluidState {
  volume: number;
  cx: number;
  cy: number;
  cz: number;
  /** surface plane constant: wet where u·p ≤ level */
  level: number;
  /** filled area of each section, parallel to `SpaceGeometry.xs` [m²] */
  areas: number[];
}

/** Fluid of a given volume settled in the space, surface normal to `u`. */
export function fluidInSpace(
  g: SpaceGeometry,
  volume: number,
  u: { x: number; y: number; z: number },
): FluidState {
  let lo = Infinity;
  let hi = -Infinity;
  g.polys.forEach((poly, i) => {
    for (const p of poly) {
      const v = u.x * g.xs[i] + u.y * p.y + u.z * p.z;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  });
  if (!Number.isFinite(lo) || volume <= 1e-9) {
    return { volume: 0, cx: g.cx, cy: g.cy, cz: g.cz, level: Number.isFinite(lo) ? lo : 0, areas: g.areas.map(() => 0) };
  }
  if (volume >= g.capacity - 1e-9) {
    return { volume: g.capacity, cx: g.cx, cy: g.cy, cz: g.cz, level: hi, areas: g.areas };
  }
  const n = g.xs.length;
  const eval_ = (c: number) => {
    const a = new Array<number>(n);
    const my = new Array<number>(n);
    const mz = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const s = g.areas[i] > 0
        ? polygonAreaCentroid(clipHalfPlane(g.polys[i], u.y, u.z, c - u.x * g.xs[i]))
        : { area: 0, cy: 0, cz: 0 };
      a[i] = s.area;
      my[i] = s.area * s.cy;
      mz[i] = s.area * s.cz;
    }
    return { v: trap(g.xs, a), a, my, mz };
  };
  const level = solveMonotone((c) => eval_(c).v - volume, lo, hi, 1e-9 * g.capacity);
  const e = eval_(level);
  const inv = e.v > 0 ? 1 / e.v : 0;
  return {
    volume: e.v,
    cx: trap(g.xs, e.a.map((a, i) => a * g.xs[i])) * inv,
    cy: trap(g.xs, e.my) * inv,
    cz: trap(g.xs, e.mz) * inv,
    level,
    areas: e.a,
  };
}

/** Lengthwise distribution of a filling, as uniform slices of volume. */
export function fluidSlices(
  g: SpaceGeometry,
  f: FluidState,
): { x0: number; x1: number; volume: number }[] {
  const out = [];
  for (let i = 1; i < g.xs.length; i++) {
    const h = g.xs[i] - g.xs[i - 1];
    const [a, b] = [f.areas[i - 1], f.areas[i]];
    if (a + b <= 0) continue;
    // two halves, so the slice keeps the trapezoid's own centroid closely
    const m = (a + b) / 2;
    out.push({ x0: g.xs[i - 1], x1: g.xs[i - 1] + h / 2, volume: ((a + m) / 2) * (h / 2) });
    out.push({ x0: g.xs[i - 1] + h / 2, x1: g.xs[i], volume: ((m + b) / 2) * (h / 2) });
  }
  return out;
}

/** Chord [y0, y1] of the horizontal upright surface at height z, per section. */
export function surfaceChords(g: SpaceGeometry, z: number): ([number, number] | null)[] {
  return g.polys.map((poly) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      if ((p.z - z) * (q.z - z) > 0) continue;
      const t = Math.abs(q.z - p.z) < 1e-12 ? 0 : (z - p.z) / (q.z - p.z);
      const y = p.y + t * (q.y - p.y);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
      if (Math.abs(q.z - p.z) < 1e-12) {
        lo = Math.min(lo, q.y);
        hi = Math.max(hi, q.y);
      }
    }
    return hi - lo > 1e-9 ? [lo, hi] : null;
  });
}

/** Transverse second moment of the upright free surface about its own axis. */
export function surfaceInertia(g: SpaceGeometry, z: number): number {
  const ch = surfaceChords(g, z);
  const A = trap(g.xs, ch.map((c) => (c ? c[1] - c[0] : 0)));
  if (A < 1e-9) return 0;
  const M = trap(g.xs, ch.map((c) => (c ? (c[1] ** 2 - c[0] ** 2) / 2 : 0)));
  const I = trap(g.xs, ch.map((c) => (c ? (c[1] ** 3 - c[0] ** 3) / 3 : 0)));
  return Math.max(0, I - (M * M) / A);
}

export const boxOf = (t: SpaceBox): SpaceBox => ({
  x0: t.x0, x1: t.x1, y0: t.y0, y1: t.y1, z0: t.z0, z1: t.z1,
});

/** Geometry of a tank when it follows the hull, or null for a plain box. */
export function tankShape(tank: TankEntityData, hull?: HullGeometry): SpaceGeometry | null {
  return tank.conformal && hull ? spaceGeometry(hull, boxOf(tank)) : null;
}

function trap(xs: number[], ys: number[]): number {
  let s = 0;
  for (let i = 1; i < xs.length; i++) s += ((ys[i] + ys[i - 1]) / 2) * (xs[i] - xs[i - 1]);
  return s;
}

/**
 * Root of an increasing function on [lo, hi]: Illinois false position, falling
 * back to bisection when a step stalls, so convergence never depends on shape.
 */
export function solveMonotone(
  f: (x: number) => number,
  lo: number,
  hi: number,
  tol: number,
): number {
  let flo = f(lo);
  let fhi = f(hi);
  if (flo >= 0) return lo;
  if (fhi <= 0) return hi;
  let side = 0;
  for (let i = 0; i < 90; i++) {
    const width = hi - lo;
    let x = (lo * fhi - hi * flo) / (fhi - flo);
    if (!(x > lo && x < hi) || i % 7 === 6) x = (lo + hi) / 2;
    const fx = f(x);
    if (Math.abs(fx) <= tol || width < 1e-13 * Math.max(1, Math.abs(x))) return x;
    if (fx < 0) {
      lo = x;
      flo = fx;
      if (side === -1) fhi /= 2;
      side = -1;
    } else {
      hi = x;
      fhi = fx;
      if (side === 1) flo /= 2;
      side = 1;
    }
  }
  return (lo + hi) / 2;
}
