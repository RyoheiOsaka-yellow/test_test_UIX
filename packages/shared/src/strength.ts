/**
 * Longitudinal strength — still-water shear force and bending moment.
 *
 * The classical loading-computer calculation:
 *
 *   load  q(x) = b(x) − w(x)      [t/m]   (net upward positive)
 *   shear Q(x) = ∫₀ˣ q dξ         [t]
 *   moment M(x) = ∫₀ˣ Q dξ        [t·m]   (sagging positive)
 *
 * Weight model
 * ------------
 *  - lightship: a trapezoid over the full length whose total mass and LCG
 *    match the lightship figures exactly (the classical "coffin diagram"
 *    simplification, stated openly rather than hidden);
 *  - tank fluids: uniform over each tank's own extent;
 *  - discrete weights: uniform over a short footprint (Lpp/20) centred on
 *    their LCG, clipped to the hull.
 *
 * Buoyancy comes from the free-trim equilibrium the L1 engine solves, so the
 * two distributions genuinely balance: total load and end moment close to
 * numerical accuracy, and the small residual is reported instead of silently
 * smeared. A linear closure correction (standard loading-computer practice)
 * is then applied so Q and M vanish identically at both perpendiculars.
 */

import { integrateSamples } from './hydro.js';
import {
  buoyancyAt,
  solveFreeEquilibrium,
  stationPolygonsOf,
  verticalInShip,
  type EquilibriumState,
  type L1Input,
} from './hydroL1.js';
import { immersedSection } from './section.js';
import { fluidInSpace, fluidSlices, tankShape } from './tankGeometry.js';
import type { HullGeometry } from './types.js';

export interface StrengthStation {
  x: number;
  /** weight per length [t/m] */
  weight: number;
  /** buoyancy per length [t/m] */
  buoyancy: number;
  /** net load per length, upward positive [t/m] */
  load: number;
  /** shear force [t] */
  shear: number;
  /** bending moment, sagging positive [t·m] */
  moment: number;
}

export interface StrengthResult {
  equilibrium: EquilibriumState;
  stations: StrengthStation[];
  maxShear: { x: number; value: number };
  /** most positive moment (sagging) */
  maxSagging: { x: number; value: number };
  /** most negative moment (hogging) */
  maxHogging: { x: number; value: number };
  /** closure residuals BEFORE correction, as fractions of the maxima */
  closure: { shearResidual: number; momentResidual: number };
}

/** Trapezoid w(x) = a + s·x over [0, L] with given total mass and LCG. */
export function lightshipTrapezoid(
  mass: number,
  lcg: number,
  lpp: number,
  /** aft end of the hull, for forms that overhang the perpendiculars */
  x0 = 0,
): (x: number) => number {
  // ∫w = a·L + s·L²/2 = M ; ∫w·x = a·L²/2 + s·L³/3 = M·lcg
  const L = lpp;
  const s = (12 * mass * (lcg - x0 - L / 2)) / (L * L * L);
  const a = mass / L - (s * L) / 2;
  return (x: number) => a + s * (x - x0);
}

export function computeStrength(hull: HullGeometry, input: L1Input): StrengthResult {
  const equilibrium = solveFreeEquilibrium(hull, input);
  // Stations are too coarse for point-like loads: lumping a tank onto the
  // nearest station moves its centre and shows up as a false end moment. The
  // girder is therefore integrated on a grid no coarser than Lpp/240 that
  // keeps every station as a node.
  const hx = hull.stations.map((s) => s.x);
  const xs: number[] = [hx[0]];
  const node: { i: number; t: number }[] = [{ i: 0, t: 0 }];
  for (let i = 0; i < hx.length - 1; i++) {
    const k = Math.max(1, Math.ceil((hx[i + 1] - hx[i]) / (input.lpp / 240)));
    for (let j = 1; j <= k; j++) {
      xs.push(j === k ? hx[i + 1] : hx[i] + ((hx[i + 1] - hx[i]) * j) / k);
      node.push(j === k ? { i: i + 1, t: 0 } : { i, t: j / k });
    }
  }
  const n = xs.length;
  // the girder runs over the whole hull, overhangs included
  const xAft = xs[0];
  const xFwd = xs[n - 1];
  const L = xFwd - xAft;

  // ---- weight distribution -------------------------------------------------
  const lsw = lightshipTrapezoid(input.lightship.mass, input.lightship.lcg, L, xAft);
  const weight = xs.map(lsw);

  // Tributary cell of each station: half-way to its neighbours. A uniform
  // block is distributed by cell overlap, so the total mass is preserved
  // exactly regardless of how the block straddles the grid.
  const cellLo = xs.map((x, i) => (i === 0 ? x : (xs[i - 1] + x) / 2));
  const cellHi = xs.map((x, i) => (i === n - 1 ? x : (x + xs[i + 1]) / 2));
  const cellLen = xs.map((_, i) => Math.max(1e-9, cellHi[i] - cellLo[i]));

  const addUniform = (mass: number, x0: number, x1: number) => {
    const a = Math.max(xAft, Math.min(x0, x1));
    const b = Math.min(xFwd, Math.max(x0, x1));
    if (b - a < 1e-9) return;
    const perM = mass / (b - a);
    for (let i = 0; i < n; i++) {
      const overlap = Math.min(b, cellHi[i]) - Math.max(a, cellLo[i]);
      if (overlap > 0) weight[i] += (perM * overlap) / cellLen[i];
    }
  };

  for (const t of input.tanks) {
    const shape = tankShape(t.data, hull);
    if (shape) {
      const v = (shape.capacity * Math.min(100, Math.max(0, t.data.fillPercent))) / 100;
      const att = verticalInShip(
        (equilibrium.heelDeg * Math.PI) / 180,
        (equilibrium.trimDeg * Math.PI) / 180,
      );
      for (const q of fluidSlices(shape, fluidInSpace(shape, v, att))) {
        addUniform(q.volume * t.data.fluid.density, q.x0, q.x1);
      }
      continue;
    }
    const cap =
      (t.data.x1 - t.data.x0) * (t.data.y1 - t.data.y0) * (t.data.z1 - t.data.z0);
    const mass =
      cap * (Math.min(100, Math.max(0, t.data.fillPercent)) / 100) * t.data.fluid.density;
    if (mass > 0) addUniform(mass, t.data.x0, t.data.x1);
  }
  const footprint = input.lpp / 20;
  for (const w of input.extraWeights ?? []) {
    if (w.slices) {
      for (const q of w.slices) addUniform(q.mass, q.x0, q.x1);
      continue;
    }
    addUniform(w.mass, w.x0 ?? w.x - footprint / 2, w.x1 ?? w.x + footprint / 2);
  }

  // ---- buoyancy distribution at the solved attitude ------------------------
  const polys = stationPolygonsOf(hull);
  const phi = (equilibrium.heelDeg * Math.PI) / 180;
  const theta = (equilibrium.trimDeg * Math.PI) / 180;
  const u = verticalInShip(phi, theta);
  const c = equilibrium.waterlineConstant;
  const sectional = hx.map(
    (x, i) => immersedSection(polys[i], u.y, u.z, c - u.x * x).area * input.rhoWater,
  );
  const buoyancy = node.map(({ i, t }) =>
    t === 0 ? sectional[i] : sectional[i] * (1 - t) + sectional[i + 1] * t,
  );

  // ---- integrate -----------------------------------------------------------
  const load = xs.map((_, i) => buoyancy[i] - weight[i]);

  const cumulative = (ys: number[]): number[] => {
    const out = [0];
    for (let i = 1; i < n; i++) {
      out.push(out[i - 1] + ((ys[i - 1] + ys[i]) / 2) * (xs[i] - xs[i - 1]));
    }
    return out;
  };

  const shearRaw = cumulative(load);
  const shearResidual = Math.abs(shearRaw[n - 1]) / shearRaw.reduce((m, q) => Math.max(m, Math.abs(q)), 1e-9);

  const maxAbs = (v: number[]) => v.reduce((m, q) => Math.max(m, Math.abs(q)), 1e-9);
  const momentRaw = cumulative(shearRaw);
  const momentResidual = Math.abs(momentRaw[n - 1]) / maxAbs(momentRaw);

  // Closure: the small force and moment left by integrating buoyancy with a
  // different rule than the equilibrium solve are removed as a linear load
  // a + b·s, i.e. an infinitesimal change of sinkage and trim. Both SF and BM
  // then vanish at both ends without distorting their shape.
  const Q = shearRaw[n - 1];
  const M = momentRaw[n - 1];
  // ∫(a+bs) = Q ;  ∫∫(a+bs) = a·L²/2 + b·L³/6 = M
  const b = (6 * Q) / L ** 2 - (12 * M) / L ** 3;
  const a = Q / L - (b * L) / 2;
  const shear = shearRaw.map((q, i) => {
    const s = xs[i] - xAft;
    return q - (a * s + (b * s * s) / 2);
  });
  const moment = momentRaw.map((m, i) => {
    const s = xs[i] - xAft;
    return m - ((a * s * s) / 2 + (b * s * s * s) / 6);
  });

  const stations: StrengthStation[] = xs.map((x, i) => ({
    x,
    weight: round4(weight[i]),
    buoyancy: round4(buoyancy[i]),
    load: round4(load[i]),
    shear: round4(shear[i]),
    moment: round4(moment[i]),
  }));

  let iQ = 0;
  let iSag = 0;
  let iHog = 0;
  for (let i = 0; i < n; i++) {
    if (Math.abs(shear[i]) > Math.abs(shear[iQ])) iQ = i;
    if (moment[i] > moment[iSag]) iSag = i;
    if (moment[i] < moment[iHog]) iHog = i;
  }

  return {
    equilibrium,
    stations,
    maxShear: { x: xs[iQ], value: round4(shear[iQ]) },
    maxSagging: { x: xs[iSag], value: round4(moment[iSag]) },
    maxHogging: { x: xs[iHog], value: round4(moment[iHog]) },
    closure: {
      shearResidual: round6(shearResidual),
      momentResidual: round6(momentResidual),
    },
  };
}

const round4 = (v: number) => Math.round(v * 1e4) / 1e4;
const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

// re-exported for tests
export { buoyancyAt };
export const _integrate = integrateSamples;
