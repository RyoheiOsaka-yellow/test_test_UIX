/**
 * Time-domain roll — one degree of freedom on the ship's real GZ curve.
 *
 *   φ̈ + 2ζω₀·φ̇ + (g/k²)·[GZ(φ)·(1 + μ·cos ωₘt) − l_w] = r·ω₀²·α₀·sin ωt
 *
 * k is the roll gyradius implied by the IS Code period formula T = 2CB/√GM,
 * α₀ = πH/λ the maximum slope of a regular beam wave in deep water, r the
 * effective slope coefficient. μ varies the restoring lever in time, which is
 * how a longitudinal wave drives parametric roll when it passes at about
 * twice the roll frequency.
 *
 * It shows how the nonlinear GZ curve behaves in motion. It is not a
 * seakeeping prediction: no radiation memory, no coupling with sway/heave.
 */

import type { GzPoint } from './hydroL1.js';

const G = 9.81;
const DEG = Math.PI / 180;

export interface RollInput {
  gz: GzPoint[];
  gm: number;
  beam: number;
  draft: number;
  lwl: number;
  /** wave height [m] and period [s] of the regular beam wave */
  waveHeight: number;
  wavePeriod: number;
  /** effective wave slope coefficient r */
  slopeCoefficient: number;
  /** linear damping ratio ζ */
  damping: number;
  /** steady wind heeling lever [m] */
  windLever: number;
  /** relative GZ variation μ and its period [s] */
  gmVariation: number;
  gmPeriod: number;
  initialHeelDeg: number;
  duration: number;
  dt?: number;
}

export interface RollResult {
  series: { t: number; heelDeg: number; waveSlopeDeg: number }[];
  naturalPeriod: number;
  maxHeelDeg: number;
  /** time at which the heel passes the last GZ sample, i.e. capsize */
  capsizedAt: number | null;
}

/** Natural roll period from the IS Code (A/2.3.4) formula. */
export function rollPeriod(gm: number, beam: number, draft: number, lwl: number): number {
  if (gm <= 0) return Infinity;
  const c = 0.373 + (0.023 * beam) / draft - (0.043 * lwl) / 100;
  return (2 * c * beam) / Math.sqrt(gm);
}

export function simulateRoll(p: RollInput): RollResult {
  const T = rollPeriod(p.gm, p.beam, p.draft, p.lwl);
  const w0 = Number.isFinite(T) ? (2 * Math.PI) / T : 0.3;
  const gk2 = p.gm > 0 ? (w0 * w0) / p.gm : 0.1; // g/k², from ω₀² = g·GM/k²
  const wave = (2 * Math.PI) / p.wavePeriod;
  const lambda = (G * p.wavePeriod ** 2) / (2 * Math.PI);
  const slope = p.waveHeight > 0 ? (Math.PI * p.waveHeight) / lambda : 0;
  const wm = (2 * Math.PI) / Math.max(0.5, p.gmPeriod);
  const last = p.gz[p.gz.length - 1].heelDeg;

  const lever = (rad: number) => {
    const a = Math.abs(rad) / DEG;
    const s = Math.sign(rad);
    if (a >= last) return s * p.gz[p.gz.length - 1].gz;
    let i = 1;
    while (p.gz[i].heelDeg < a) i++;
    const q = p.gz[i - 1];
    const r = p.gz[i];
    return s * (q.gz + ((r.gz - q.gz) * (a - q.heelDeg)) / (r.heelDeg - q.heelDeg));
  };
  const acc = (t: number, phi: number, v: number) =>
    -2 * p.damping * w0 * v -
    gk2 * (lever(phi) * (1 + p.gmVariation * Math.cos(wm * t)) - p.windLever) +
    p.slopeCoefficient * w0 * w0 * slope * Math.sin(wave * t);

  const dt = p.dt ?? 0.05;
  const every = Math.max(1, Math.round(0.1 / dt));
  let phi = p.initialHeelDeg * DEG;
  let v = 0;
  let max = Math.abs(p.initialHeelDeg);
  let capsizedAt: number | null = null;
  const series: RollResult['series'] = [];
  const n = Math.round(p.duration / dt);
  for (let i = 0; i <= n; i++) {
    const t = i * dt;
    if (i % every === 0) {
      series.push({
        t: Math.round(t * 1000) / 1000,
        heelDeg: phi / DEG,
        waveSlopeDeg: (slope * Math.sin(wave * t)) / DEG,
      });
    }
    max = Math.max(max, Math.abs(phi / DEG));
    if (Math.abs(phi / DEG) >= last) {
      capsizedAt = t;
      break;
    }
    // RK4
    const k1v = acc(t, phi, v);
    const k2p = v + (dt / 2) * k1v;
    const k2v = acc(t + dt / 2, phi + (dt / 2) * v, k2p);
    const k3p = v + (dt / 2) * k2v;
    const k3v = acc(t + dt / 2, phi + (dt / 2) * k2p, k3p);
    const k4p = v + dt * k3v;
    const k4v = acc(t + dt, phi + dt * k3p, k4p);
    phi += (dt / 6) * (v + 2 * k2p + 2 * k3p + k4p);
    v += (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
  }
  return { series, naturalPeriod: T, maxHeelDeg: max, capsizedAt };
}
