import { describe, expect, it } from 'vitest';
import {
  DEMO_BULKHEADS, DEMO_FORM, bSeries, boxBelowPlane, buoyancyAt, computeHydrostatics, computeStrength,
  demoEntities, fluidInSpace, formY, generateBox, generateShipForm, holtrop, holtropInputOf,
  optimumPropeller, powering, rollPeriod, simulateRoll, solveFreeEquilibrium, spaceGeometry,
  stationPolygonsOf, stowHold, surfaceInertia, tankState, wettedSurfaceOf, defaultHeelAngles, runL1,
  type GzPoint, type HoltropInput, type HullEntityData, type TankEntityData, type VesselEntityData,
} from '../src/index.js';

const close = (a: number, b: number, tol: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);
const rel = (a: number, b: number, tol: number) => close(a / b, 1, tol);

describe('ship-form generator', () => {
  const hull = generateShipForm(DEMO_FORM, DEMO_BULKHEADS);
  const dims = { lpp: 120, beam: 20 };

  it('gives cargo-ship coefficients', () => {
    const h = computeHydrostatics(hull, { draft: 7, rhoWater: 1.025, kg: 7 }, dims);
    expect(h.cb).toBeGreaterThan(0.68);
    expect(h.cb).toBeLessThan(0.76);
    expect(Math.abs(h.lcb - 60)).toBeLessThan(0.02 * 120);
  });

  it('integrates to the analytic form within 0.2 % volume and 5 cm LCB', () => {
    const a = hull.stations[0].x;
    const b = hull.stations[hull.stations.length - 1].x;
    const N = 1500;
    const dx = (b - a) / N;
    let V = 0;
    let M = 0;
    for (let i = 0; i < N; i++) {
      const x = a + (i + 0.5) * dx;
      let A = 0;
      for (let k = 0; k < 400; k++) A += (2 * formY(DEMO_FORM, x, (7 * (k + 0.5)) / 400) * 7) / 400;
      V += A * dx;
      M += A * x * dx;
    }
    const h = computeHydrostatics(hull, { draft: 7, rhoWater: 1.025, kg: 7 }, dims);
    rel(h.volume, V, 2e-3);
    close(h.lcb, M / V, 0.05);
  });

  it('keeps offsets inside the moulded beam, with a station on every bulkhead', () => {
    for (const s of hull.stations) {
      for (const o of s.offsets) {
        expect(o.y).toBeGreaterThanOrEqual(0);
        expect(o.y).toBeLessThanOrEqual(10 + 1e-6);
      }
      for (let i = 1; i < s.offsets.length; i++) {
        expect(s.offsets[i].z).toBeGreaterThan(s.offsets[i - 1].z);
      }
    }
    for (const x of DEMO_BULKHEADS) expect(hull.stations.some((s) => Math.abs(s.x - x) < 1e-6)).toBe(true);
  });

  it('protrudes a bulb ahead of the FP only when asked to', () => {
    const none = generateShipForm({ ...DEMO_FORM, bulbLength: 0 });
    const fwd = (h: typeof hull) =>
      Math.max(...h.stations.filter((s) => s.offsets.some((o) => o.z < 5 && o.y > 0.05)).map((s) => s.x));
    expect(fwd(hull)).toBeGreaterThan(122);
    expect(fwd(none)).toBeLessThanOrEqual(120);
  });
});

describe('conformal tanks', () => {
  const box = generateBox(100, 20, 10, 41, 11);
  const b = { x0: 20, x1: 40, y0: -6, y1: -2, z0: 1, z1: 5 };

  it('reduces to the exact box solution inside a box hull, at any attitude', () => {
    const g = spaceGeometry(box, b);
    rel(g.capacity, 20 * 4 * 4, 1e-9);
    const u = { x: 0.02, y: -0.3, z: Math.sqrt(1 - 0.02 ** 2 - 0.09) };
    const f = fluidInSpace(g, 130, u);
    const e = boxBelowPlane(b, u, f.level);
    rel(e.volume, 130, 2e-3);
    close(f.cx, e.cx, 0.02);
    close(f.cy, e.cy, 0.01);
    close(f.cz, e.cz, 0.01);
    rel(surfaceInertia(g, 3), (20 * 4 ** 3) / 12, 1e-6);
  });

  it('ends at the shell: capacity is less than the box and port equals starboard', () => {
    const hull = generateShipForm(DEMO_FORM, DEMO_BULKHEADS);
    const make = (y0: number, y1: number): TankEntityData => ({
      kind: 'tank', name: 't', x0: 78, x1: 102, y0, y1, z0: 0, z1: 1.8,
      fluid: { name: 'SW', density: 1.025 }, fillPercent: 50, conformal: true,
    });
    const p = tankState(make(-10, -0.6), hull);
    const s = tankState(make(0.6, 10), hull);
    rel(p.capacity, s.capacity, 1e-9);
    close(p.cy, -s.cy, 1e-9);
    expect(p.capacity).toBeLessThan(24 * 9.4 * 1.8);
    expect(p.capacity).toBeGreaterThan(0.5 * 24 * 9.4 * 1.8);
  });

  it('a double-bottom breach loses only the double-bottom buoyancy', () => {
    const polys = stationPolygonsOf(box);
    const xs = box.stations.map((s) => s.x);
    const att = { phi: 0, theta: 0, c: 6 };
    const intact = buoyancyAt(polys, xs, att).volume;
    const z = { x0: 21, x1: 39, y0: -10, y1: 0, permeability: 1 };
    close(intact - buoyancyAt(polys, xs, att, { ...z, z0: 0, z1: 2 }).volume, 18 * 10 * 2, 1e-6);
    // off-station bulkheads are honoured exactly
    close(intact - buoyancyAt(polys, xs, att, z).volume, 18 * 10 * 6, 1e-6);
  });
});

describe('cargo and strength', () => {
  const E = demoEntities();
  const vessel = E[0].data as VesselEntityData;
  const hull = (E[1].data as HullEntityData).geometry;

  it('places hold cargo by volume and flags an overfull hold', () => {
    const h = { x0: 30, x1: 66, y0: -10, y1: 10, z0: 1.8, z1: 12 };
    const s = stowHold(hull, h, 'c', 'cargo', 3000, 1.3);
    rel(s.volume, 3900, 1e-9);
    expect(s.level).toBeGreaterThan(1.8);
    expect(s.weight.z).toBeLessThan(s.level);
    rel(s.weight.slices!.reduce((a, q) => a + q.mass, 0), 3000, 1e-9);
    const lcg = s.weight.slices!.reduce((a, q) => a + (q.mass * (q.x0 + q.x1)) / 2, 0) / 3000;
    close(lcg, s.weight.x, 0.02);
    expect(stowHold(hull, h, 'c', 'cargo', 9000, 1.3).overflow).toBe(true);
  });

  it('closes SF and BM at both ends with a small raw residual', () => {
    const cargo = [
      stowHold(hull, { x0: 30, x1: 66, y0: -10, y1: 10, z0: 1.8, z1: 12 }, 'a', 'a', 4100, 1.3).weight,
      stowHold(hull, { x0: 66, x1: 102, y0: -10, y1: 10, z0: 1.8, z1: 12 }, 'b', 'b', 3700, 1.3).weight,
    ];
    const r = computeStrength(hull, {
      rhoWater: 1.025, lightship: vessel.lightship!, tanks: [], extraWeights: cargo, lpp: 120, beam: 20,
    });
    expect(r.closure.momentResidual).toBeLessThan(0.05);
    const last = r.stations[r.stations.length - 1];
    close(last.shear, 0, 1e-3);
    close(last.moment, 0, 1e-2);
  });
});

describe('Holtrop–Mennen 1982', () => {
  // numerical example of the paper: 25 kn, L = 205 m
  const ex: HoltropInput = {
    lwl: 205, beam: 32, draftF: 10, draftA: 10, volume: 37500, lcbPct: -0.75, cm: 0.98, cwp: 0.75,
    bulbArea: 20, bulbCentre: 4, transomArea: 16, appendageArea: 50, appendageFactor: 1.5, cStern: 10,
    propellerDiameter: 8, blades: 4, keelClearance: 0.2,
  };

  it('reproduces the published resistance and propulsion factors', () => {
    const r = holtrop(ex, 25);
    const published: [number, number, number][] = [
      [r.froude, 0.2868, 1e-3], [r.formFactor, 1.156, 1e-3], [r.wettedSurface, 7381.45, 1e-4],
      [r.friction, 869.63, 1e-3], [r.appendage, 8.83, 2e-3], [r.wave, 557.11, 2e-3],
      [r.bulb, 0.049, 1e-2], [r.correlation, 221.98, 1e-2], [r.total, 1793.26, 2e-3],
      [r.effectivePower, 23063, 2e-3], [r.wake, 0.2584, 3e-3], [r.thrustDeduction, 0.1747, 2e-3],
      [r.thrust, 2172.75, 2e-3], [r.bladeAreaRatio, 0.7393, 2e-3], [r.relativeRotative, 0.9931, 1e-3],
    ];
    for (const [a, b, tol] of published) rel(a, b, tol);
    expect(r.transom).toBe(0);
  });

  it('finds the published optimum propeller within 2 %', () => {
    const r = powering(ex, 25);
    rel(r.propeller!.efficiency, 0.6461, 0.02);
    rel(r.propeller!.rpm / 60, 1.6594, 0.02);
    rel(r.shaftPower, 32621, 0.02);
    // B-series at the published advance: KT falls with J, KQ stays positive
    const lo = bSeries(0.6, 1, 0.7393, 4, 8);
    const hi = bSeries(0.8, 1, 0.7393, 4, 8);
    expect(lo.kt).toBeGreaterThan(hi.kt);
    expect(hi.kq).toBeGreaterThan(0);
    expect(optimumPropeller(100, 6, 4, 4, 0.5)!.efficiency).toBeLessThan(0.8);
  });

  it('measures the wetted surface of a box exactly and stays near the regression', () => {
    const box = generateBox(100, 20, 10, 41, 11);
    close(wettedSurfaceOf(box, 5), 100 * (20 + 10), 1e-6);
    const hull = generateShipForm(DEMO_FORM, DEMO_BULKHEADS);
    const i = holtropInputOf(hull, { lpp: 120, beam: 20 }, DEMO_FORM, 7);
    rel(i.wettedSurface!, holtrop({ ...i, wettedSurface: undefined }, 14).wettedSurface, 0.06);
  });
});

describe('time-domain roll', () => {
  const gm = 1.2;
  const gz: GzPoint[] = defaultHeelAngles(80, 2).map((a) => ({
    heelDeg: a, gz: gm * Math.sin((a * Math.PI) / 180), trimDeg: 0, draftMean: 7, converged: true,
  }));
  const base = {
    gz, gm, beam: 20, draft: 7, lwl: 120, waveHeight: 0, wavePeriod: 10, slopeCoefficient: 0.75,
    damping: 0, windLever: 0, gmVariation: 0, gmPeriod: 8, initialHeelDeg: 3, duration: 80,
  };

  it('free roll oscillates at the natural period without gaining amplitude', () => {
    const r = simulateRoll(base);
    const T = rollPeriod(gm, 20, 7, 120);
    close(r.naturalPeriod, T, 1e-9);
    const zero: number[] = [];
    for (let i = 1; i < r.series.length; i++) {
      const [a, b] = [r.series[i - 1], r.series[i]];
      if (a.heelDeg > 0 && b.heelDeg <= 0) zero.push(a.t + (0.1 * a.heelDeg) / (a.heelDeg - b.heelDeg));
    }
    rel(zero[1] - zero[0], T, 0.01);
    close(r.maxHeelDeg, 3, 0.01);
  });

  it('damping decays the motion; resonance exceeds off-resonance response', () => {
    const d = simulateRoll({ ...base, damping: 0.08, duration: 120 });
    expect(Math.abs(d.series[d.series.length - 1].heelDeg)).toBeLessThan(0.3);
    const T = d.naturalPeriod;
    const at = (wavePeriod: number) =>
      simulateRoll({ ...base, initialHeelDeg: 0, damping: 0.06, waveHeight: 1, wavePeriod, duration: 200 }).maxHeelDeg;
    expect(at(T)).toBeGreaterThan(1.5 * at(0.5 * T));
  });

  it('a steady wind lever settles where GZ equals the lever', () => {
    const r = simulateRoll({ ...base, initialHeelDeg: 0, damping: 0.2, windLever: 0.2, duration: 200 });
    const expected = (Math.asin(0.2 / gm) * 180) / Math.PI;
    close(r.series[r.series.length - 1].heelDeg, expected, 0.05);
  });

  it('GM variation at half the natural period grows into parametric roll', () => {
    const quiet = simulateRoll({ ...base, initialHeelDeg: 1, damping: 0.02, duration: 300 });
    const T = quiet.naturalPeriod;
    const p = simulateRoll({
      ...base, initialHeelDeg: 1, damping: 0.02, gmVariation: 0.35, gmPeriod: T / 2, duration: 300,
    });
    expect(p.maxHeelDeg).toBeGreaterThan(8);
    expect(quiet.maxHeelDeg).toBeLessThan(1.01);
  });
});

it('demo vessel floats upright and passes the IS Code criteria when loaded', () => {
  const E = demoEntities();
  const hull = (E[1].data as HullEntityData).geometry;
  const v = E[0].data as VesselEntityData;
  const cargo = stowHold(hull, { x0: 30, x1: 66, y0: -10, y1: 10, z0: 1.8, z1: 12 }, 'a', 'a', 5400, 1.3).weight;
  const fwd = stowHold(hull, { x0: 66, x1: 102, y0: -10, y1: 10, z0: 1.8, z1: 12 }, 'b', 'b', 5000, 1.3).weight;
  const input = { rhoWater: 1.025, lightship: v.lightship!, tanks: [], extraWeights: [cargo, fwd], lpp: 120, beam: 20 };
  const e = solveFreeEquilibrium(hull, input);
  expect(e.converged).toBe(true);
  close(e.heelDeg, 0, 1e-3);
  expect(runL1(hull, input, { heelAngles: defaultHeelAngles(75, 5) }).allCriteriaPassed).toBe(true);
});
