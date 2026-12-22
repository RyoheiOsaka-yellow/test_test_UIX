/**
 * Ship-form generator — a single-screw cargo hull described by a handful of
 * design parameters, producing the offsets table every engine integrates.
 *
 * The form is the union of three parts, each an analytic half-breadth y(x, z):
 *
 *   body   flat bottom + circular bilge + parallel midbody, an entrance whose
 *          waterlines close on a raked stem, and a run that lifts to a transom
 *   skeg   the centreline deadwood ahead of the propeller, with a shaft bulge
 *   bulb   an ellipsoidal bulbous bow
 *
 * The parts are exposed separately because a renderer wants clean surfaces,
 * while the offsets table is their outer envelope. Both come from the same
 * functions, so the picture and the integrated hull are the same shape.
 */

import type { HullGeometry, Station, WaterlineOffset } from './types.js';

export interface ShipFormParams {
  lpp: number;
  beam: number;
  depth: number;
  /** design draft; sets the stem, bulb and transom heights */
  draft: number;
  /** bilge radius [m] */
  bilgeRadius: number;
  /** aft end of the parallel midbody, fraction of Lpp from AP */
  runEnd: number;
  /** forward end of the parallel midbody, fraction of Lpp from AP */
  entranceStart: number;
  /** waterline fullness of the entrance; higher is bluffer (1.4–4) */
  bowFullness: number;
  /** lift exponent of the run; higher keeps the stern fuller (1.1–2.4) */
  sternFullness: number;
  /** bulb protrusion ahead of the FP [m]; 0 removes the bulb */
  bulbLength: number;
  /** stem rake: overhang of the deck ahead of the FP [m] */
  stemRake: number;
}

export function defaultShipForm(
  p: Pick<ShipFormParams, 'lpp' | 'beam' | 'depth' | 'draft'>,
): ShipFormParams {
  return {
    ...p,
    bilgeRadius: Math.round(p.beam * 0.085 * 10) / 10,
    runEnd: 0.33,
    entranceStart: 0.66,
    bowFullness: 2.3,
    sternFullness: 1.55,
    bulbLength: Math.round(p.lpp * 0.03 * 10) / 10,
    stemRake: Math.round(p.lpp * 0.038 * 10) / 10,
  };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Longitudinal landmarks implied by the parameters. */
export function formLandmarks(p: ShipFormParams) {
  const transomX = -0.0375 * p.lpp;
  const sternPostX = 0.042 * p.lpp;
  const propD = 0.6 * p.draft;
  return {
    transomX,
    sternPostX,
    /** propeller plane */
    propX: 0.026 * p.lpp,
    propD,
    shaftZ: 0.335 * p.draft,
    transomZ: 0.94 * p.draft,
    transomHalfB: 0.42 * p.beam,
    deckFwdX: p.lpp + p.stemRake,
    bulbTipX: p.lpp + p.bulbLength,
  };
}

/** Lowest point of the body on the centreline at x (0 along the flat keel). */
export function bodyKeelZ(p: ShipFormParams, x: number): number {
  const m = formLandmarks(p);
  const xa = p.runEnd * p.lpp;
  if (x < xa) {
    const u = clamp01((xa - x) / (xa - m.transomX));
    return m.transomZ * Math.pow(u, p.sternFullness);
  }
  return stemZ(p, x);
}

/** x of the stem at height z: a rounded forefoot, then the raked stem. */
export function stemX(p: ShipFormParams, z: number): number {
  if (z <= p.draft) {
    const t = 1 - clamp01(z / p.draft);
    return p.lpp - 0.032 * p.lpp * t * t * t;
  }
  const t = (z - p.draft) / (p.depth - p.draft);
  return p.lpp + p.stemRake * Math.pow(t, 1.15);
}

/** Inverse of stemX: height at which the stem profile passes x. */
function stemZ(p: ShipFormParams, x: number): number {
  if (x <= stemX(p, 0)) return 0;
  let lo = 0;
  let hi = p.depth * 1.6;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (stemX(p, mid) < x) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function midshipY(p: ShipFormParams, z: number): number {
  const half = p.beam / 2;
  const r = p.bilgeRadius;
  if (z >= r) return half;
  if (z < 0) return 0;
  const d = r - z;
  return half - r + Math.sqrt(Math.max(0, r * r - d * d));
}

/** Half-breadth of the body. Valid above the deck too (forecastle flare). */
export function bodyY(p: ShipFormParams, x: number, z: number): number {
  const xa = p.runEnd * p.lpp;
  const xf = p.entranceStart * p.lpp;
  const half = p.beam / 2;
  if (z < 0) return 0;

  if (x < xa) {
    const m = formLandmarks(p);
    const u = clamp01((xa - x) / (xa - m.transomX));
    const zk = m.transomZ * Math.pow(u, p.sternFullness);
    if (z < zk - 1e-9) return 0;
    // the flat of bottom narrows, the turn of bilge opens out, the side pulls in
    const flat = (half - p.bilgeRadius) * Math.pow(1 - Math.pow(u, 1.5), 1.25);
    const side = half - (half - m.transomHalfB) * Math.pow(u, 2.6);
    const turn = p.bilgeRadius + 0.86 * p.draft * Math.pow(u, 1.35) * (1 - 0.5 * u);
    const s = clamp01((z - zk) / turn);
    const e = lerp(2, 1.75, u);
    return flat + (side - flat) * Math.pow(1 - Math.pow(1 - s, e), 1 / e);
  }

  if (x > xf) {
    const xs = stemX(p, z);
    if (x >= xs) return 0;
    // lower waterlines start closing earlier and run finer: V-shaped fore body
    const h = clamp01(z / p.depth);
    const start = xf - 0.05 * p.lpp * (1 - h) * (1 - h);
    const above = clamp01((z - p.draft) / (p.depth - p.draft));
    const n = p.bowFullness * lerp(0.8, 1.02, Math.min(1, z / p.draft)) + 0.95 * above;
    const t = clamp01((x - Math.max(xf, start)) / (xs - Math.max(xf, start)));
    const base = 1 - Math.pow(t, n);
    return midshipY(p, z) * Math.pow(base, lerp(1.16, 0.92, above));
  }

  return midshipY(p, z);
}

/** Half-breadth of the centreline skeg ahead of the propeller. */
export function skegY(p: ShipFormParams, x: number, z: number): number {
  const m = formLandmarks(p);
  const xa = p.runEnd * p.lpp;
  if (x < m.sternPostX || x >= xa || z < 0) return 0;
  const zk = m.transomZ * Math.pow((xa - x) / (xa - m.transomX), p.sternFullness);
  if (z > zk + 0.6) return 0;
  const v = (x - m.sternPostX) / (xa - m.sternPostX);
  const k = p.draft / 7;
  const bulge = Math.exp(-Math.pow((z - m.shaftZ) / (1.05 * k), 2));
  const slim = 0.22 * k + (0.62 * k + 1.5 * k * v) * bulge + 0.9 * k * v;
  const flat = p.beam / 2 - p.bilgeRadius;
  return lerp(slim, flat, Math.pow(v, 3.2));
}

export interface BulbShape {
  cx: number;
  cz: number;
  a: number;
  b: number;
  c: number;
}

export function bulbShape(p: ShipFormParams): BulbShape | null {
  if (p.bulbLength <= 0.05) return null;
  const aftX = p.lpp - 0.085 * p.lpp;
  const tip = p.lpp + p.bulbLength;
  return {
    cx: aftX,
    cz: 0.4 * p.draft,
    a: tip - aftX,
    b: 0.082 * p.beam,
    c: 0.355 * p.draft,
  };
}

export function bulbY(p: ShipFormParams, x: number, z: number): number {
  const b = bulbShape(p);
  if (!b || x < b.cx || x > b.cx + b.a) return 0;
  const ex = (x - b.cx) / b.a;
  const ez = (z - b.cz) / b.c;
  const r = 1 - Math.pow(ex, 2.6) - ez * ez;
  return r <= 0 ? 0 : b.b * Math.sqrt(r);
}

/** Outer half-breadth of the complete hull. */
export function formY(p: ShipFormParams, x: number, z: number): number {
  return Math.max(bodyY(p, x, z), skegY(p, x, z), bulbY(p, x, z));
}

/** Station positions: dense where the form changes, on every bulkhead given. */
export function formStations(p: ShipFormParams, extra: number[] = []): number[] {
  const m = formLandmarks(p);
  const L = p.lpp;
  const eps = 0.01;
  const xs: number[] = [];
  const run = (a: number, b: number, n: number) => {
    for (let i = 0; i <= n; i++) xs.push(a + ((b - a) * i) / n);
  };
  run(m.transomX, 0, 3);
  run(0, m.sternPostX - eps, 3);
  run(m.sternPostX, 0.15 * L, 7);
  run(0.15 * L, p.runEnd * L, 8);
  run(p.runEnd * L, p.entranceStart * L, 8);
  run(p.entranceStart * L, 0.9 * L, 12);
  run(0.9 * L, L, 10);
  const tip = p.bulbLength > 0.05 ? m.bulbTipX : L;
  const end = Math.max(tip, m.deckFwdX);
  run(L, end - 0.02, 6);
  if (p.bulbLength > 0.05 && tip < end - 0.1) xs.push(tip - eps, tip);
  xs.push(...extra.filter((x) => x > m.transomX && x < end));
  const sorted = xs.map((x) => Math.round(x * 1e4) / 1e4).sort((a, b) => a - b);
  return sorted.filter((x, i) => i === 0 || x - sorted[i - 1] > 0.004);
}

/** Offsets table of the form, with waterlines clustered at bilge and keel. */
export function generateShipForm(p: ShipFormParams, bulkheads: number[] = []): HullGeometry {
  const D = p.depth;
  const r = p.bilgeRadius;
  const zs = new Set<number>();
  for (const f of [0, 0.03, 0.09, 0.18, 0.32, 0.5, 0.72, 1]) zs.add(r * f);
  const n = 13;
  for (let i = 1; i <= n; i++) zs.add(r + ((D - r) * i) / n);
  zs.add(p.draft);
  const levels = [...zs].sort((a, b) => a - b);

  const stations: Station[] = [];
  for (const x of formStations(p, bulkheads)) {
    const pts = new Set(levels);
    // resolve the turn just above a rising keel, and the bulb/forefoot start
    const zk = bodyKeelZ(p, x);
    if (zk > 0.02 && zk < D) {
      for (const d of [-0.001, 0, 0.05, 0.18, 0.42, 0.8]) pts.add(zk + d);
    }
    const bulb = bulbShape(p);
    if (bulb && x > bulb.cx) {
      const h = bulb.c * Math.sqrt(Math.max(0, 1 - Math.pow((x - bulb.cx) / bulb.a, 2.6)));
      for (const d of [-1, -0.97, -0.8, -0.4, 0, 0.4, 0.8, 0.97, 1]) pts.add(bulb.cz + h * d);
    }
    let offsets: WaterlineOffset[] = [...pts]
      .filter((z) => z >= 0 && z <= D)
      .sort((a, b) => a - b)
      .map((z) => ({ z: round(z, 1e5), y: round(formY(p, x, z), 1e5) }));
    offsets = offsets.filter((o, i) => i === 0 || o.z - offsets[i - 1].z > 1e-5);
    // drop the empty part under a raised keel, keeping one closing point
    let first = offsets.findIndex((o) => o.y > 0);
    if (first < 0) first = offsets.length - 1;
    offsets = offsets.slice(first > 0 && offsets[first].y > 1e-3 ? first : Math.max(0, first - 1));
    if (offsets.length < 2) offsets = [{ z: D - 0.01, y: 0 }, { z: D, y: 0.005 }];
    stations.push({ x, offsets });
  }
  return { stations };
}

function round(v: number, k: number): number {
  return Math.round(v * k) / k;
}
