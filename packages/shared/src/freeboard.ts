/**
 * Freeboard calculation — International Convention on Load Lines, 1966 as
 * modified by the 1988 Protocol (Type B ship).
 *
 * Every step is reported: tabular freeboard (reg. 28), block-coefficient
 * (reg. 30) and depth (reg. 31) corrections, the forecastle deduction
 * (reg. 37), the sheer correction (reg. 38), the minimum bow height (reg. 39)
 * and the seasonal marks with the fresh-water allowance (reg. 40).
 * Formulas and tables were checked against the consolidated text in MCA
 * MSIS41 (Rev 05.23).
 *
 * Simplifications: L is taken as Lpp, the freeboard deck is flat, and the
 * reserve-buoyancy requirement of reg. 39(5) is not evaluated.
 */

import { halfBreadthAt } from './hydro.js';
import { integrateBand } from './hydroL1.js';
import type { HullGeometry } from './types.js';

/**
 * Table 28.2, freeboard for Type B ships [mm], one value per metre of length
 * from 24 m to 365 m. Transcribed from the consolidated Convention text in
 * MCA MSIS41 (Rev 05.23), pp. 94–96.
 */
const TABLE_B_FROM = 24;
// prettier-ignore
const TABLE_B: number[] = [
  200, 208, 217, 225, 233, 242, 250, 258, 267, 275, 283, 292, 300, 308,
  316, 325, 334, 344, 354, 364, 374, 385, 396, 408, 420, 432, 443, 455,
  467, 478, 490, 503, 516, 530, 544, 559, 573, 587, 601, 615, 629, 644,
  659, 674, 689, 705, 721, 738, 754, 769, 784, 800, 816, 833, 850, 868,
  887, 905, 923, 942, 960, 978, 996, 1015, 1034, 1054, 1075, 1096, 1116, 1135,
  1154, 1172, 1190, 1209, 1229, 1250, 1271, 1293, 1315, 1337, 1359, 1380, 1401, 1421,
  1440, 1459, 1479, 1500, 1521, 1543, 1565, 1587, 1609, 1630, 1651, 1671, 1690, 1709,
  1729, 1750, 1771, 1793, 1815, 1837, 1859, 1880, 1901, 1921, 1940, 1959, 1979, 2000,
  2021, 2043, 2065, 2087, 2109, 2130, 2151, 2171, 2190, 2209, 2229, 2250, 2271, 2293,
  2315, 2334, 2354, 2375, 2396, 2418, 2440, 2460, 2480, 2500, 2520, 2540, 2560, 2580,
  2600, 2620, 2640, 2660, 2680, 2698, 2716, 2735, 2754, 2774, 2795, 2815, 2835, 2855,
  2875, 2895, 2915, 2933, 2952, 2970, 2988, 3007, 3025, 3044, 3062, 3080, 3098, 3116,
  3134, 3151, 3167, 3185, 3202, 3219, 3235, 3249, 3264, 3280, 3296, 3313, 3330, 3347,
  3363, 3380, 3397, 3413, 3430, 3445, 3460, 3475, 3490, 3505, 3520, 3537, 3554, 3570,
  3586, 3601, 3615, 3630, 3645, 3660, 3675, 3690, 3705, 3720, 3735, 3750, 3765, 3780,
  3795, 3808, 3821, 3835, 3849, 3864, 3880, 3893, 3906, 3920, 3934, 3949, 3965, 3978,
  3992, 4005, 4018, 4032, 4045, 4058, 4072, 4085, 4098, 4112, 4125, 4139, 4152, 4165,
  4177, 4189, 4201, 4214, 4227, 4240, 4252, 4264, 4276, 4289, 4302, 4315, 4327, 4339,
  4350, 4362, 4372, 4385, 4397, 4408, 4420, 4432, 4443, 4455, 4467, 4478, 4490, 4502,
  4513, 4525, 4537, 4548, 4560, 4572, 4583, 4595, 4607, 4618, 4630, 4642, 4654, 4665,
  4676, 4686, 4695, 4704, 4714, 4725, 4736, 4748, 4757, 4768, 4779, 4790, 4801, 4812,
  4823, 4834, 4844, 4855, 4866, 4878, 4890, 4899, 4909, 4920, 4931, 4943, 4955, 4965,
  4975, 4985, 4995, 5005, 5015, 5025, 5035, 5045, 5055, 5065, 5075, 5086, 5097, 5108,
  5119, 5130, 5140, 5150, 5160, 5170, 5180, 5190, 5200, 5210, 5220, 5230, 5240, 5240,
  5260, 5268, 5276, 5285, 5294, 5303,
];

export function tabularFreeboardTypeB(lpp: number): number {
  const last = TABLE_B_FROM + TABLE_B.length - 1;
  if (!(lpp >= TABLE_B_FROM && lpp <= last)) {
    throw new Error(`Type B table covers ${TABLE_B_FROM}–${last} m (got ${lpp})`);
  }
  const i = Math.min(TABLE_B.length - 2, Math.floor(lpp) - TABLE_B_FROM);
  const t = lpp - (TABLE_B_FROM + i);
  return TABLE_B[i] + (TABLE_B[i + 1] - TABLE_B[i]) * t;
}

const interp = (table: [number, number][], x: number): number => {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [x0, y0] = table[i - 1];
    const [x1, y1] = table[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return table[table.length - 1][1];
};

/** Regulation 33: standard height of a superstructure other than a raised quarterdeck. */
export function standardSuperstructureHeight(lpp: number): number {
  return interp([[75, 1.8], [125, 2.3]], lpp);
}

/**
 * Regulation 37 deduction for a Type B ship whose only superstructure is an
 * enclosed forecastle of effective length E (line I of the Type B table).
 */
export function forecastleDeduction(lpp: number, effectiveLength: number): number {
  if (effectiveLength < 0.07 * lpp) return 0;
  const full = interp([[24, 350], [85, 860], [122, 1070]], lpp);
  const percent = interp(
    [[0, 0], [0.1, 5], [0.2, 10], [0.3, 15], [0.4, 23.5], [0.5, 32], [0.6, 46], [0.7, 63], [0.8, 75.3], [0.9, 87.7], [1, 100]],
    effectiveLength / lpp,
  );
  return (full * percent) / 100;
}

/** Standard sheer profile mean ordinate [mm] (reg. 38): each half, weights 1-3-3-1. */
export function standardSheerMean(lpp: number): number {
  const k = lpp / 3 + 10;
  const aft = (25 * k * 1 + 11.1 * k * 3 + 2.8 * k * 3 + 0 * 1) / 8;
  const fwd = (0 * 1 + 5.6 * k * 3 + 22.2 * k * 3 + 50 * k * 1) / 8;
  return (aft + fwd) / 2;
}

export interface FreeboardInput {
  lpp: number;
  beam: number;
  depth: number;
  /** block coefficient at 0.85·D (the convention's Cb reference) */
  cb85: number;
  /** actual mean sheer of the freeboard deck [mm] (0 for a flat deck) */
  actualSheerMean?: number;
  /** water density for the FWA [t/m³] */
  rhoWater: number;
  /** waterplane coefficient forward of L/2 at 0.85·D (reg. 39) */
  cwf?: number;
  /** enclosed forecastle on the freeboard deck */
  forecastle?: { length: number; height: number };
  /** displacement and TPC at the summer draft, for the FWA */
  summerDisplacement?: number;
  summerTpc?: number;
}

export interface FreeboardStep {
  label: string;
  value: number;
  unit: 'mm';
  note?: string;
}

export interface FreeboardResult {
  steps: FreeboardStep[];
  /** assigned summer freeboard [m] */
  summerFreeboard: number;
  /** summer load-line draft [m] */
  summerDraft: number;
  tropicalDraft: number;
  winterDraft: number;
  /** fresh water allowance [mm], when displacement/TPC were supplied */
  fwa: number | null;
  /** minimum bow height required / actual [m] */
  bowHeightRequired: number;
  bowHeightActual: number;
  bowHeightPassed: boolean;
}

export function computeFreeboard(input: FreeboardInput): FreeboardResult {
  const { lpp, depth } = input;
  const steps: FreeboardStep[] = [];

  const tabular = tabularFreeboardTypeB(lpp);
  steps.push({ label: '基本乾舷(Type B 表)', value: Math.round(tabular), unit: 'mm' });

  // Cb correction (reg. 30): only when Cb > 0.68
  let f = tabular;
  if (input.cb85 > 0.68) {
    const factor = (input.cb85 + 0.68) / 1.36;
    f *= factor;
    steps.push({
      label: '方形係数修正',
      value: Math.round(f - tabular),
      unit: 'mm',
      note: `Cb=${input.cb85.toFixed(3)} > 0.68 → ×${factor.toFixed(4)}`,
    });
  } else {
    steps.push({
      label: '方形係数修正',
      value: 0,
      unit: 'mm',
      note: `Cb=${input.cb85.toFixed(3)} ≤ 0.68 → 修正なし`,
    });
  }

  // depth correction (reg. 31): +R(D − L/15) when D > L/15
  const l15 = lpp / 15;
  if (depth > l15) {
    const r = lpp < 120 ? lpp / 0.48 : 250;
    const add = r * (depth - l15);
    f += add;
    steps.push({
      label: '深さ修正',
      value: Math.round(add),
      unit: 'mm',
      note: `D=${depth} m > L/15=${l15.toFixed(2)} m, R=${lpp < 120 ? (lpp / 0.48).toFixed(0) + ' mm/m' : '250 mm/m'}`,
    });
  } else {
    steps.push({ label: '深さ修正', value: 0, unit: 'mm', note: `D ≤ L/15` });
  }

  const stdHeight = standardSuperstructureHeight(lpp);
  const fc = input.forecastle;
  // reg. 35: a superstructure lower than standard counts pro rata
  const fcEffective = fc ? fc.length * Math.min(1, fc.height / stdHeight) : 0;
  const deduction = forecastleDeduction(lpp, fcEffective);
  f -= deduction;
  steps.push({
    label: '船楼控除',
    value: -Math.round(deduction),
    unit: 'mm',
    note: !fc
      ? '閉囲船楼なし'
      : `船首楼 有効長 ${fcEffective.toFixed(1)} m = ${(fcEffective / lpp).toFixed(3)}L${
          deduction > 0 ? '' : ' < 0.07L のため控除なし'
        }(標準高さ ${stdHeight.toFixed(2)} m)`,
  });

  // sheer correction (reg. 38): deficiency × (0.75 − S1/2L)
  const stdSheer = standardSheerMean(lpp);
  const actSheer = input.actualSheerMean ?? 0;
  // reg. 38(12): credit for a forecastle higher than standard
  const y = fc ? Math.max(0, fc.height - stdHeight) * 1000 : 0;
  const credit = fc ? (y * Math.min(fc.length, 0.5 * lpp)) / (3 * lpp) : 0;
  const deficiency = Math.max(0, stdSheer - actSheer - credit);
  const sheerFactor = 0.75 - (fc ? fc.length : 0) / (2 * lpp);
  const sheerAdd = deficiency * sheerFactor;
  f += sheerAdd;
  steps.push({
    label: 'シアー不足加算',
    value: Math.round(sheerAdd),
    unit: 'mm',
    note: `標準シアー平均 ${Math.round(stdSheer)} mm − 実シアー ${Math.round(actSheer)} mm${
      credit >= 0.5 ? ` − 船首楼高さ分 ${Math.round(credit)} mm` : ''
    }, 係数 ${sheerFactor.toFixed(3)}`,
  });

  const summerFreeboard = f / 1000;
  const summerDraft = depth - summerFreeboard;
  const tropicalDraft = summerDraft + summerDraft / 48;
  const winterDraft = summerDraft - summerDraft / 48;

  const fwa =
    input.summerDisplacement && input.summerTpc
      ? Math.round(input.summerDisplacement / (4 * input.summerTpc))
      : null;

  // minimum bow height (reg. 39 as amended), measured at the FP
  const k = lpp / 100;
  const d1 = 0.85 * depth;
  const cwf = input.cwf ?? input.cb85 + 0.05;
  const bowHeightRequired =
    ((6075 * k - 1875 * k * k + 200 * k ** 3) *
      (2.08 + 0.609 * input.cb85 - 1.603 * cwf - 0.0129 * (lpp / d1))) /
    1000;
  // reg. 39(2): a forecastle counts when it reaches at least 0.07L abaft the FP
  const fcCounts = fc !== undefined && fc.length >= 0.07 * lpp;
  const bowHeightActual = depth - summerDraft + (fcCounts ? fc.height : 0);
  const round3 = (v: number) => Math.round(v * 1e3) / 1e3;

  return {
    steps,
    summerFreeboard: round3(summerFreeboard),
    summerDraft: round3(summerDraft),
    tropicalDraft: round3(tropicalDraft),
    winterDraft: round3(winterDraft),
    fwa,
    bowHeightRequired: round3(bowHeightRequired),
    bowHeightActual: round3(bowHeightActual),
    bowHeightPassed: bowHeightActual >= bowHeightRequired,
  };
}

/** Forward waterplane coefficient Cwf = Awf / ((L/2)·B) at a draft (reg. 39). */
export function forwardWaterplaneCoefficient(
  hull: HullGeometry,
  lpp: number,
  beam: number,
  draft: number,
): number {
  const xs = hull.stations.map((s) => s.x);
  const b = hull.stations.map((s) => 2 * halfBreadthAt(s, draft));
  return integrateBand(xs, b, lpp / 2, lpp) / ((lpp / 2) * beam);
}
