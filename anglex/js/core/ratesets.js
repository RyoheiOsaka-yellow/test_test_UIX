// 単価の種類: 自社工場と外注工場の 2 つの単価表を案件ごとに持ち、同じモデルから両方の金額を出す。
// 自社 = project.rates（これまでの単価表）。外注 = project.ratesSub（無ければ、自社の表から作る初期値）。
import { DEFAULT_RATES, estimateModel, costParts } from '../bim/cost.js';

export const RATE_SETS = { own: { id: 'own', name: '自社工場', short: '自社' }, sub: { id: 'sub', name: '外注工場', short: '外注' } };
// 外注の初期値（サンプル）: 加工の単価を 15% 増し、外注の管理費 8% を足す。材料と仕上げは同じ。実際の値は単価表で直す
export const SUB_DEFAULT = { processFactor: 1.15, outsourcePct: 8 };
const clone = o => JSON.parse(JSON.stringify(o));
const scale = (o, f) => { for (const k of Object.keys(o)) o[k] = typeof o[k] === 'number' ? Math.round(o[k] * f) : o[k]; return o; };
export function defaultSub(own = DEFAULT_RATES) { const R = clone(own); const f = SUB_DEFAULT.processFactor; scale(R.cut, f); scale(R.hole, f); scale(R.weldPer100mm, f); R.bend = Math.round(R.bend * f); R.assemblyPerPart = Math.round(R.assemblyPerPart * f); if (R.fab) scale(R.fab, f); R.outsourcePct = SUB_DEFAULT.outsourcePct; R.set = 'sub'; return R; }
export function activeSet(project) { return project?.rateSet === 'sub' ? 'sub' : 'own'; }
export function ratesOf(project, kind = activeSet(project)) { const own = project?.rates || DEFAULT_RATES; if (kind === 'sub') return project?.ratesSub || defaultSub(own); return own; }
// 同じモデルを 2 つの単価で積算する
export function compareSets(model, project) { const own = estimateModel(model, ratesOf(project, 'own')); const sub = estimateModel(model, ratesOf(project, 'sub')); return { own, sub, diff: sub.subtotal - own.subtotal, pct: own.subtotal ? Math.round((sub.subtotal - own.subtotal) / own.subtotal * 1000) / 10 : 0 }; }
export function comparePartsCost(parts, project) { const own = costParts(parts, ratesOf(project, 'own')); const sub = costParts(parts, ratesOf(project, 'sub')); return { own, sub, diff: sub.factoryPrice - own.factoryPrice }; }
// 見積の明細に、自社・外注の両方の単価を持たせる（どちらを使ったかも残す）
export function attachBoth(est, model, project) { const cmp = compareSets(model, project); const by = (em, id) => em.lines.find(l => l.id === id); const use = activeSet(project); est.rateSet = use; for (const l of est.lines) { const o = by(cmp.own, l.id), s = by(cmp.sub, l.id); if (!o || !s) continue; l.costOwn = o.unitCost; l.costSub = s.unitCost; l.rateSet = use; } return cmp; }
export function setTotals(est) { const t = { own: 0, sub: 0, n: 0 }; for (const l of est.lines) { if (l.costOwn == null || l.costSub == null) continue; t.own += l.costOwn * l.qty; t.sub += l.costSub * l.qty; t.n++; } return t; }
