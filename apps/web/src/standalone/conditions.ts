/**
 * Loading conditions — named tank fills + cargo, with presets, persistence
 * and a comparison runner that evaluates every condition against the same
 * full battery: equilibrium, IMO criteria, the weather criterion, still-water
 * strength against the class envelopes, and the summer-draft margin.
 */

import {
  checkEnvelope,
  type L1Result,
  type StrengthResult,
  type WeatherResult,
} from '@dock/shared';
import {
  cargoWeightsOf,
  holdsOf,
  runStability,
  runStrengthCalc,
  runWeather,
  withTank,
  type CargoLoads,
  type Model,
} from './store.js';

export interface LoadingCondition {
  id: string;
  name: string;
  /** tank semantic id → fill percent */
  fills: Record<string, number>;
  /** hold id → mass and stowage factor */
  cargo: CargoLoads;
  /** presets ship with the app; user conditions can be deleted */
  preset?: boolean;
  /** not a sailing condition: judged for reference only */
  reference?: boolean;
}

export const cargoMass = (c: CargoLoads): number => Object.values(c).reduce((s, h) => s + h.mass, 0);

const H1 = 'comp:CH1';
const H2 = 'comp:CH2';
const load = (a: number, b: number, sf = 1.3): CargoLoads => ({ [H1]: { mass: a, sf }, [H2]: { mass: b, sf } });

export function presetConditions(model: Model): LoadingCondition[] {
  const fills = (f: Record<string, number>): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const t of model.tanks) out[t.id] = f[t.id.replace('tank:', '')] ?? 0;
    return out;
  };
  const wb = (v: number) => ({ 'WB1.P': v, 'WB1.S': v, 'WB2.P': v, 'WB2.S': v, 'WB3.P': v, 'WB3.S': v });
  return [
    {
      id: 'preset:full-departure', name: '満載出港', preset: true,
      fills: fills({ 'FO1.P': 98, 'FO1.S': 98, 'FW1.C': 100 }), cargo: load(5600, 4300),
    },
    {
      id: 'preset:full-arrival', name: '満載入港(消耗品10%)', preset: true,
      fills: fills({ 'FO1.P': 10, 'FO1.S': 10, 'FW1.C': 10, 'APT.C': 50 }), cargo: load(5600, 4300),
    },
    {
      id: 'preset:part', name: '途中寄港(第1倉のみ)', preset: true,
      fills: fills({ 'FO1.P': 60, 'FO1.S': 60, 'FW1.C': 60, 'WB3.P': 100, 'WB3.S': 100, 'FDT.C': 100 }),
      cargo: load(4000, 0),
    },
    {
      id: 'preset:ballast-departure', name: 'バラスト出港', preset: true,
      fills: fills({ 'FO1.P': 95, 'FO1.S': 95, 'FW1.C': 100, 'FDT.C': 50, ...wb(100) }), cargo: load(0, 0),
    },
    {
      id: 'preset:lightship', name: '軽荷状態(参考)', preset: true, reference: true,
      fills: fills({}), cargo: load(0, 0),
    },
  ];
}

/** Apply a condition's fills to the model (unknown tank ids are ignored). */
export function applyCondition(model: Model, cond: LoadingCondition): Model {
  let next = model;
  for (const t of model.tanks) {
    const fill = cond.fills[t.id];
    if (fill !== undefined && fill !== t.data.fillPercent) {
      next = withTank(next, t.id, { fillPercent: fill });
    }
  }
  return next;
}

export function snapshotCondition(
  model: Model,
  cargo: CargoLoads,
  name: string,
): LoadingCondition {
  const fills: Record<string, number> = {};
  for (const t of model.tanks) fills[t.id] = t.data.fillPercent;
  return { id: `user:${Date.now().toString(36)}`, name, fills, cargo };
}

// ---- persistence (sandbox-safe) -------------------------------------------

const STORAGE_KEY = 'digital-dock.conditions.v1';

/**
 * Conditions saved before cargo was assigned per hold carry one mass with a
 * centre. Split it between the holds so the total and the LCG are kept.
 */
function migrate(model: Model, c: LoadingCondition): LoadingCondition {
  const old = c.cargo as unknown as { mass?: number; x?: number };
  if (typeof old?.mass !== 'number') return c.cargo ? c : { ...c, cargo: {} };
  const h = holdsOf(model);
  const mid = h.map((q) => (q.box.x0 + q.box.x1) / 2);
  const share =
    h.length === 2 ? Math.min(1, Math.max(0, ((old.x ?? mid[0]) - mid[0]) / (mid[1] - mid[0]))) : 0;
  const cargo: CargoLoads = {};
  h.forEach((q, i) => (cargo[q.id] = { mass: Math.round(old.mass! * (i ? share : 1 - share)), sf: 1.3 }));
  return { ...c, cargo };
}

export function loadSavedConditions(model: Model): LoadingCondition[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LoadingCondition[];
    return Array.isArray(parsed) ? parsed.filter((c) => c && c.id && c.fills).map((c) => migrate(model, c)) : [];
  } catch {
    return []; // storage unavailable in this host — conditions stay in memory
  }
}

export function persistConditions(conds: LoadingCondition[]): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(conds.filter((c) => !c.preset)));
    return true;
  } catch {
    return false;
  }
}

// ---- comparison ------------------------------------------------------------

export interface ConditionRow {
  condition: LoadingCondition;
  stability: L1Result;
  weather: WeatherResult;
  strength: StrengthResult;
  envelope: ReturnType<typeof checkEnvelope>;
  /** margin to the summer load line [m]; negative = overloaded */
  summerMargin: number | null;
  allPassed: boolean;
}

export function evaluateCondition(
  baseModel: Model,
  cond: LoadingCondition,
  perms: { permHog: number; permSag: number; permShear: number },
  summerDraft: number | null,
): ConditionRow {
  const model = applyCondition(baseModel, cond);
  const cargoWeights = cargoWeightsOf(model, cond.cargo);
  const stability = runStability(model, cargoWeights, 5);
  const weather = runWeather(model, stability);
  const strength = runStrengthCalc(model, cargoWeights);
  const envelope = checkEnvelope(
    strength.stations,
    model.vessel.principal.lpp,
    perms.permHog,
    perms.permSag,
    perms.permShear,
  );
  const summerMargin =
    summerDraft === null ? null : summerDraft - stability.equilibrium.draftMean;
  const allPassed =
    stability.allCriteriaPassed &&
    (!weather.applicable || weather.passed) &&
    envelope.passed &&
    (summerMargin === null || summerMargin >= 0);
  return { condition: cond, stability, weather, strength, envelope, summerMargin, allPassed };
}
