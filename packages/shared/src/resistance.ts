/**
 * Resistance and propulsion — Holtrop & Mennen, "An approximate power
 * prediction method", International Shipbuilding Progress 29 (1982), with
 * Wageningen B-series open-water characteristics for the propeller.
 *
 * The formulas are those of the 1982 paper and reproduce its worked example
 * (25 kn, 205 m ship). The method is a regression over model tests: it gives
 * calm-water trial power for conventional forms, not a sea-going prediction.
 */

import { computeHydrostatics, halfBreadthAt } from './hydro.js';
import { integrateBand } from './hydroL1.js';
import { bulbShape, bulbY, formLandmarks, type ShipFormParams } from './shipform.js';
import type { HullGeometry } from './types.js';

const G = 9.81;
/** kinematic viscosity of sea water at 15 °C [m²/s] */
const NU = 1.18831e-6;
export const KNOT = 0.514444;

export interface HoltropInput {
  /** waterline length [m] */
  lwl: number;
  beam: number;
  draftF: number;
  draftA: number;
  /** displacement volume [m³] */
  volume: number;
  /** LCB forward of ½·Lwl, % of Lwl */
  lcbPct: number;
  cm: number;
  cwp: number;
  /** transverse bulb area at the FP [m²] and its centre above the keel [m] */
  bulbArea: number;
  bulbCentre: number;
  /** immersed transom area at rest [m²] */
  transomArea: number;
  appendageArea: number;
  /** 1 + k2 */
  appendageFactor: number;
  /** −10 V-shaped, 0 normal, +10 U-shaped sections */
  cStern: number;
  propellerDiameter: number;
  blades: number;
  /** clearance between propeller tip and keel line [m] */
  keelClearance: number;
  /** wetted surface [m²]; estimated by the regression when omitted */
  wettedSurface?: number;
  /** water density [kg/m³] */
  rho?: number;
}

export interface ResistanceResult {
  speedKn: number;
  froude: number;
  /** all resistances in kN */
  friction: number;
  formFactor: number;
  viscous: number;
  appendage: number;
  wave: number;
  bulb: number;
  transom: number;
  correlation: number;
  total: number;
  /** effective power [kW] */
  effectivePower: number;
  wettedSurface: number;
  wake: number;
  thrustDeduction: number;
  relativeRotative: number;
  /** required thrust [kN] */
  thrust: number;
  bladeAreaRatio: number;
}

export function holtrop(p: HoltropInput, speedKn: number): ResistanceResult {
  const V = speedKn * KNOT;
  const rho = (p.rho ?? 1025) / 1000; // t/m³ → forces in kN
  const L = p.lwl;
  const B = p.beam;
  const T = (p.draftA + p.draftF) / 2;
  const TF = p.draftF;
  const TA = p.draftA;
  const Vol = p.volume;
  const cb = Vol / (L * B * T);
  const cp = cb / p.cm;
  const lcb = p.lcbPct;
  const fn = V / Math.sqrt(G * L);
  const q = 0.5 * rho * V * V;

  const lr = L * (1 - cp + (0.06 * cp * lcb) / (4 * cp - 1));
  const tl = T / L;
  const c12 =
    tl > 0.05
      ? Math.pow(tl, 0.2228446)
      : tl > 0.02
        ? 48.2 * Math.pow(tl - 0.02, 2.078) + 0.479948
        : 0.479948;
  const c13 = 1 + 0.003 * p.cStern;
  const k1 =
    c13 *
    (0.93 +
      c12 *
        Math.pow(B / lr, 0.92497) *
        Math.pow(0.95 - cp, -0.521448) *
        Math.pow(1 - cp + 0.0225 * lcb, 0.6906));

  const S =
    p.wettedSurface ??
    L *
      (2 * T + B) *
      Math.sqrt(p.cm) *
      (0.453 + 0.4425 * cb - 0.2862 * p.cm - (0.003467 * B) / T + 0.3696 * p.cwp) +
      (2.38 * p.bulbArea) / cb;

  const cf = 0.075 / Math.pow(Math.log10((V * L) / NU) - 2, 2);
  const friction = q * S * cf;
  const appendage = q * p.appendageArea * p.appendageFactor * cf;

  // wave-making
  const bl = B / L;
  const c7 = bl < 0.11 ? 0.229577 * Math.pow(bl, 1 / 3) : bl < 0.25 ? bl : 0.5 - (0.0625 * L) / B;
  const iE =
    1 +
    89 *
      Math.exp(
        -Math.pow(L / B, 0.80856) *
          Math.pow(1 - p.cwp, 0.30484) *
          Math.pow(Math.max(0.01, 1 - cp - 0.0225 * lcb), 0.6367) *
          Math.pow(lr / B, 0.34574) *
          Math.pow((100 * Vol) / L ** 3, 0.16302),
      );
  const c1 =
    2223105 * Math.pow(c7, 3.78613) * Math.pow(T / B, 1.07961) * Math.pow(90 - iE, -1.37565);
  const abt = p.bulbArea;
  const c3 =
    abt > 0
      ? (0.56 * Math.pow(abt, 1.5)) / (B * T * (0.31 * Math.sqrt(abt) + TF - p.bulbCentre))
      : 0;
  const c2 = Math.exp(-1.89 * Math.sqrt(c3));
  const c5 = 1 - (0.8 * p.transomArea) / (B * T * p.cm);
  const lambda = L / B < 12 ? 1.446 * cp - (0.03 * L) / B : 1.446 * cp - 0.36;
  const c16 =
    cp < 0.8 ? 8.07981 * cp - 13.8673 * cp ** 2 + 6.984388 * cp ** 3 : 1.73014 - 0.7067 * cp;
  const m1 = (0.0140407 * L) / T - (1.75254 * Math.cbrt(Vol)) / L - 4.79323 * bl - c16;
  const slender = L ** 3 / Vol;
  const c15 =
    slender < 512 ? -1.69385 : slender > 1727 ? 0 : -1.69385 + (L / Math.cbrt(Vol) - 8) / 2.36;
  const m2 = c15 * cp * cp * Math.exp(-0.1 / (fn * fn));
  const wave =
    c1 * c2 * c5 * Vol * rho * G *
    Math.exp(m1 * Math.pow(fn, -0.9) + m2 * Math.cos(lambda / (fn * fn)));

  // bulb near the surface
  let bulb = 0;
  const emerge = TF - 1.5 * p.bulbCentre;
  if (abt > 0) {
    const pb = (0.56 * Math.sqrt(abt)) / emerge;
    const fni = V / Math.sqrt(G * (TF - p.bulbCentre - 0.25 * Math.sqrt(abt)) + 0.15 * V * V);
    bulb =
      (0.11 * Math.exp(-3 / (pb * pb)) * fni ** 3 * Math.pow(abt, 1.5) * rho * G) /
      (1 + fni * fni);
  }
  let transom = 0;
  if (p.transomArea > 0) {
    const fnt = V / Math.sqrt((2 * G * p.transomArea) / (B + B * p.cwp));
    transom = q * p.transomArea * (fnt < 5 ? 0.2 * (1 - 0.2 * fnt) : 0);
  }

  const c4 = Math.min(TF / L, 0.04);
  const ca =
    0.006 * Math.pow(L + 100, -0.16) -
    0.00205 +
    0.003 * Math.sqrt(L / 7.5) * cb ** 4 * c2 * (0.04 - c4);
  const correlation = q * S * ca;
  const viscous = friction * k1;
  const total = viscous + appendage + wave + bulb + transom + correlation;

  // propulsion factors, single screw with a conventional stern
  const D = p.propellerDiameter;
  const cv = k1 * cf + ca;
  const bt = B / TA;
  const c8 =
    bt < 5 ? (B * S) / (L * D * TA) : (S * (7 * bt - 25)) / (L * D * (bt - 3));
  const c9 = c8 < 28 ? c8 : 32 - 16 / (c8 - 24);
  const td = TA / D;
  const c11 = td < 2 ? td : 0.0833333 * td ** 3 + 1.33333;
  const cp1 = 1.45 * cp - 0.315 - 0.0225 * lcb;
  const wake =
    c9 * cv * (L / TA) * (0.0661875 + (1.21756 * c11 * cv) / (1 - cp1)) +
    0.24558 * Math.sqrt(B / (L * (1 - cp1))) -
    0.09726 / (0.95 - cp) +
    0.11434 / (0.95 - cb) +
    0.75 * p.cStern * cv +
    0.002 * p.cStern;
  const c10 = L / B > 5.2 ? bl : 0.25 - 0.003328402 / (bl - 0.134615385);
  const thrustDeduction =
    (0.001979 * L) / (B - B * cp1) +
    1.0585 * c10 -
    0.00524 -
    (0.1418 * D * D) / (B * T) +
    0.0015 * p.cStern;
  const thrust = total / (1 - thrustDeduction);
  // Keller: static pressure at the shaft, po − pv = 99.047 kPa
  const shaftDepth = TA - p.keelClearance - D / 2;
  const bladeAreaRatio =
    0.2 +
    ((1.3 + 0.3 * p.blades) * thrust) / (D * D * (99.047 + rho * G * shaftDepth));
  const relativeRotative =
    0.9922 - 0.05908 * bladeAreaRatio + 0.07424 * (cp - 0.0225 * lcb);

  return {
    speedKn,
    froude: fn,
    friction,
    formFactor: k1,
    viscous,
    appendage,
    wave,
    bulb,
    transom,
    correlation,
    total,
    effectivePower: total * V,
    wettedSurface: S,
    wake,
    thrustDeduction,
    relativeRotative,
    thrust,
    bladeAreaRatio,
  };
}

// ---------------------------------------------------------------------------
// Wageningen B-series (Oosterveld & van Oossanen polynomials, Rn = 2·10⁶)
// rows: [coefficient, J, P/D, AE/AO, Z exponents]
// ---------------------------------------------------------------------------

type Term = [number, number, number, number, number];
// prettier-ignore
const KT: Term[] = [
  [0.00880496,0,0,0,0],[-0.204554,1,0,0,0],[0.166351,0,1,0,0],[0.158114,0,2,0,0],[-0.147581,2,0,1,0],
  [-0.481497,1,1,1,0],[0.415437,0,2,1,0],[0.0144043,0,0,0,1],[-0.0530054,2,0,0,1],[0.0143481,0,1,0,1],
  [0.0606826,1,1,0,1],[-0.0125894,0,0,1,1],[0.0109689,1,0,1,1],[-0.133698,0,3,0,0],[0.00638407,0,6,0,0],
  [-0.00132718,2,6,0,0],[0.168496,3,0,1,0],[-0.0507214,0,0,2,0],[0.0854559,2,0,2,0],[-0.0504475,3,0,2,0],
  [0.010465,1,6,2,0],[-0.00648272,2,6,2,0],[-0.00841728,0,3,0,1],[0.0168424,1,3,0,1],[-0.00102296,3,3,0,1],
  [-0.0317791,0,3,1,1],[0.018604,1,0,2,1],[-0.00410798,0,2,2,1],[-0.000606848,0,0,0,2],[-0.0049819,1,0,0,2],
  [0.0025983,2,0,0,2],[-0.000560528,3,0,0,2],[-0.00163652,1,2,0,2],[-0.000328787,1,6,0,2],[0.000116502,2,6,0,2],
  [0.000690904,0,0,1,2],[0.00421749,0,3,1,2],[0.0000565229,3,6,1,2],[-0.00146564,0,3,2,2],
];
// prettier-ignore
const KQ: Term[] = [
  [0.00379368,0,0,0,0],[0.00886523,2,0,0,0],[-0.032241,1,1,0,0],[0.00344778,0,2,0,0],[-0.0408811,0,1,1,0],
  [-0.108009,1,1,1,0],[-0.0885381,2,1,1,0],[0.188561,0,2,1,0],[-0.00370871,1,0,0,1],[0.00513696,0,1,0,1],
  [0.0209449,1,1,0,1],[0.00474319,2,1,0,1],[-0.00723408,2,0,1,1],[0.00438388,1,1,1,1],[-0.0269403,0,2,1,1],
  [0.0558082,3,0,1,0],[0.0161886,0,3,1,0],[0.00318086,1,3,1,0],[0.015896,0,0,2,0],[0.0471729,1,0,2,0],
  [0.0196283,3,0,2,0],[-0.0502782,0,1,2,0],[-0.030055,3,1,2,0],[0.0417122,2,2,2,0],[-0.0397722,0,3,2,0],
  [-0.00350024,0,6,2,0],[-0.0106854,3,0,0,1],[0.00110903,3,3,0,1],[-0.000313912,0,6,0,1],[0.0035985,3,0,1,1],
  [-0.00142121,0,6,1,1],[-0.00383637,1,0,2,1],[0.0126803,0,2,2,1],[-0.00318278,2,3,2,1],[0.00334268,0,6,2,1],
  [-0.00183491,1,1,0,2],[0.000112451,3,2,0,2],[-0.0000297228,3,6,0,2],[0.000269551,1,0,1,2],[0.00083265,2,0,1,2],
  [0.00155334,0,2,1,2],[0.000302683,0,6,1,2],[-0.0001843,0,0,2,2],[-0.000425399,0,3,2,2],[0.0000869243,3,3,2,2],
  [-0.0004689,0,6,2,2],[0.0000554194,1,6,2,2],
];
const poly = (terms: Term[], j: number, pd: number, ae: number, z: number) =>
  terms.reduce((s, [c, a, b, e, f]) => s + c * j ** a * pd ** b * ae ** e * z ** f, 0);

export interface PropellerPoint {
  j: number;
  pitchRatio: number;
  kt: number;
  kq: number;
  /** open-water efficiency */
  efficiency: number;
  rpm: number;
}

/** B-series KT and KQ with the ITTC-78 drag correction used in the paper. */
export function bSeries(j: number, pd: number, aeao: number, z: number, d: number) {
  const chord = (2.073 * aeao * d) / z;
  const tc = ((0.0185 - 0.00125 * z) * d) / chord;
  const dcd =
    (2 + 4 * tc) * (0.003605 - Math.pow(1.89 + 1.62 * Math.log10(chord / 3e-5), -2.5));
  return {
    kt: poly(KT, j, pd, aeao, z) + (dcd * 0.3 * pd * chord * z) / d,
    kq: poly(KQ, j, pd, aeao, z) - (dcd * 0.25 * chord * z) / d,
  };
}

/**
 * Propeller of given diameter delivering the thrust at the best open-water
 * efficiency: for each pitch ratio the revolutions follow from the thrust
 * loading KT/J², and the pitch with the highest efficiency is kept.
 */
export function optimumPropeller(
  thrustKN: number,
  advance: number,
  d: number,
  z: number,
  aeao: number,
  rho = 1.025,
): PropellerPoint | null {
  const ae = Math.min(1.05, Math.max(0.3, aeao));
  const loading = thrustKN / (rho * d * d * advance * advance); // = KT/J²
  let best: PropellerPoint | null = null;
  for (let pd = 0.5; pd <= 1.4001; pd += 0.01) {
    let lo = 0.05;
    let hi = 1.6;
    // KT − loading·J² decreases with J
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      if (bSeries(m, pd, ae, z, d).kt > loading * m * m) lo = m;
      else hi = m;
    }
    const j = (lo + hi) / 2;
    const { kt, kq } = bSeries(j, pd, ae, z, d);
    if (kt <= 0 || kq <= 0) continue;
    const efficiency = (j * kt) / (2 * Math.PI * kq);
    if (!best || efficiency > best.efficiency) {
      best = { j, pitchRatio: pd, kt, kq, efficiency, rpm: (60 * advance) / (j * d) };
    }
  }
  return best;
}

export interface PoweringPoint extends ResistanceResult {
  propeller: PropellerPoint | null;
  hullEfficiency: number;
  /** quasi-propulsive coefficient PE/PD */
  qpc: number;
  /** delivered and shaft power [kW] */
  deliveredPower: number;
  shaftPower: number;
}

export function powering(p: HoltropInput, speedKn: number): PoweringPoint {
  const r = holtrop(p, speedKn);
  const hullEfficiency = (1 - r.thrustDeduction) / (1 - r.wake);
  const propeller = optimumPropeller(
    r.thrust,
    speedKn * KNOT * (1 - r.wake),
    p.propellerDiameter,
    p.blades,
    r.bladeAreaRatio,
    (p.rho ?? 1025) / 1000,
  );
  const qpc = propeller ? hullEfficiency * propeller.efficiency * r.relativeRotative : NaN;
  const deliveredPower = r.effectivePower / qpc;
  return {
    ...r,
    propeller,
    hullEfficiency,
    qpc,
    deliveredPower,
    shaftPower: deliveredPower / 0.99,
  };
}

/** Wetted surface of the hull at a level draft, from the section girths [m²]. */
export function wettedSurfaceOf(hull: HullGeometry, draft: number): number {
  const st = hull.stations;
  const girth = st.map((s) => {
    const o = s.offsets.filter((q) => q.z < draft);
    if (!o.length) return 0;
    const pts = [...o, { z: draft, y: halfBreadthAt(s, draft) }];
    let g = pts[0].y; // flat of keel
    for (let i = 1; i < pts.length; i++) {
      g += Math.hypot(pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
    }
    return 2 * g;
  });
  const xs = st.map((s) => s.x);
  return integrateBand(xs, girth, xs[0], xs[xs.length - 1]);
}

/** Holtrop particulars measured from the hull itself at a level draft. */
export function holtropInputOf(
  hull: HullGeometry,
  dims: { lpp: number; beam: number },
  form: ShipFormParams,
  draft: number,
  rhoWater = 1.025,
): HoltropInput {
  const h = computeHydrostatics(hull, { draft, rhoWater, kg: draft }, dims);
  const wet = hull.stations.filter((s) => halfBreadthAt(s, draft) > 0.02);
  const x0 = wet[0].x;
  // the waterline ends at the stem, not at a bulb that reaches the surface
  const x1 = Math.max(...wet.filter((s) => s.x <= dims.lpp + form.stemRake).map((s) => s.x));
  const lwl = x1 - x0;
  const mid = hull.stations.reduce((a, b) =>
    Math.abs(b.x - dims.lpp / 2) < Math.abs(a.x - dims.lpp / 2) ? b : a,
  );
  let am = 0;
  let abt = 0;
  const area = (y: (z: number) => number) => {
    let s = 0;
    const n = 200;
    for (let i = 0; i < n; i++) s += (2 * y((draft * (i + 0.5)) / n) * draft) / n;
    return s;
  };
  am = area((z) => halfBreadthAt(mid, z));
  abt = area((z) => bulbY(form, dims.lpp, z));
  const transom = area((z) => halfBreadthAt(hull.stations[0], z));
  const m = formLandmarks(form);
  const bulb = bulbShape(form);
  return {
    lwl,
    beam: dims.beam,
    draftF: draft,
    draftA: draft,
    volume: h.volume,
    lcbPct: (100 * (h.lcb - (x0 + x1) / 2)) / lwl,
    cm: am / (dims.beam * draft),
    cwp: h.awp / (lwl * dims.beam),
    bulbArea: abt,
    // the regression is only defined for a centre below 0.6·TF
    bulbCentre: bulb ? Math.min(bulb.cz, 0.58 * draft) : 0,
    transomArea: transom,
    appendageArea: 0.018 * dims.lpp * draft * 2,
    appendageFactor: 1.5,
    cStern: 0,
    propellerDiameter: m.propD,
    blades: 4,
    keelClearance: Math.max(0.05, m.shaftZ - m.propD / 2),
    wettedSurface: wettedSurfaceOf(hull, draft),
    rho: rhoWater * 1000,
  };
}
