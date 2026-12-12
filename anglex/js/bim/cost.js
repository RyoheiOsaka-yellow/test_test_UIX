// 原価・見積エンジン: 材料費（kg単価）+ 加工費（切断・穴・溶接・曲げ・組立）+ 表面処理（めっき kg単価 / 塗装 m2）+ 副資材 + 管理費・利益
import { summarize } from './weight.js';
import { parseSpec } from '../geo/profiles.js';
import { applyFab, parseFab } from './fab.js';
import { applyJointOps } from './jointprep.js';
import { listOps, parsePartEdits, applyHoleEdits, applyLenEdits, fabForParts } from './workinst.js';

// 加工の詳細の単価の初期値（¥/か所）。サンプルの値で、単価マスタに fab があればそちらを使う
export const FAB_RATE = { notch: 380, v: 420, rect: 450, u: 480, arc: 520, slit: 350, cope: 500, chamfer: 180, scallop: 260, round: 220, miter: 300, bevel: 350, bend: 600, nut: 280, mark: 80, grind: 150, tap: 150, csink: 90, cbore: 140 };
export const DEFAULT_RATES = {
  version: 1, currency: 'JPY',
  steel: { SS400: 145, SUS304: 680, SGP: 185, STK400: 170, PVC: 95, ZAM: 190 },           // ¥/kg（材料）
  scrapFactor: 1.08,                                                                       // 歩留まり（端材）
  cut: { small: 180, medium: 320, large: 520 },                                           // ¥/カット（断面高さ ≤50 / ≤100 / それ以上）
  hole: { d13: 120, d20: 180, d30: 260, slot: 300 },                                      // ¥/穴
  weldPer100mm: { 3: 180, 4: 210, 6: 300, 8: 380, 10: 460, butt: 520 },                   // ¥/100mm
  siteWeldFactor: 1.8,                                                                     // 現場溶接の単価倍率（出張・足場・検査）
  bend: 260,                                                                              // ¥/曲げ
  assemblyPerPart: 160,                                                                   // ¥/部品（組立・仮付け）
  galvPerKg: 98, galvMin: 3500,                                                           // 溶融亜鉛めっき ¥/kg・最低料金
  ezPerKg: 60, ezMin: 2500,                                                               // 電気亜鉛めっき
  paintPerM2: 1300,                                                                       // サビ止め塗装・グレー錆止め塗装 ¥/m2
  outsourcePct: 0,                                                                        // 外注の管理費 %（外注工場の単価表だけで使う）
  fasteners: { bolt: { M6: 25, M8: 35, M10: 48, M12: 65, M16: 120, M20: 190, M24: 300, 'W3/8': 48, 'W1/2': 65, 'W5/8': 120, 'W3/4': 190 }, ubolt: { 'W3/8': 180, 'W1/2': 260, 'W5/8': 420, 'W3/4': 650 }, anchor: { M10: 180, M12: 240, M16: 380 }, rodPerM: { 'W3/8': 160, 'W1/2': 260, M10: 160, M12: 260 }, nut: 18, washer: 8 },
  pipePerM: { SGP: 900 },
  overheadPct: 12, profitPct: 10,                                                         // 工場 一般管理費・利益（C社原価に乗せる）
  minOrder: 5000,
};
const r1 = v => Math.round(v);
function cutClass(spec) { const p = parseSpec(spec); if (!p) return 'small'; const h = p.kind === 'L' ? Math.max(p.A, p.B) : p.kind === 'C' || p.kind === 'H' || p.kind === 'LC' ? p.H : p.kind === 'SQ' ? Math.max(p.A, p.B) : p.kind === 'PIPE' ? p.od : p.kind === 'FB' ? p.w : p.kind === 'PL' ? Math.max(p.w || 0, p.h || 0) : 50; return h <= 50 ? 'small' : h <= 100 ? 'medium' : 'large'; }
function holeRate(h, R) { if (h.rect || (h.slot && h.slot.len > h.d)) return R.hole.slot; return h.d <= 13 ? R.hole.d13 : h.d <= 20 ? R.hole.d20 : R.hole.d30; }
// 公差の割増（見本の値）。指示した公差がこの値以下なら、その加工の単価に掛ける。単価マスタに fabTol があればそちらを使う
export const FAB_TOL = { 0.5: 1.2, 0.3: 1.35, 0.2: 1.5, 0.1: 2 };
export function tolFactor(tol, R = DEFAULT_RATES) { if (!(tol > 0)) return 1; let f = 1; for (const [k, v] of Object.entries(R.fabTol || FAB_TOL)) if (tol <= +k + 1e-9 && +v > f) f = +v; return f; }
// 部品 1 つの加工を 1 つずつ並べて、金額を付ける（見積の切断・穴・加工の詳細は、この合計）。unit = 単価 × 公差の割増 + 追加の金額
export function costOps(it, R = DEFAULT_RATES) { const ops = listOps(it); const FR = R.fab || FAB_RATE;
  for (const o of ops) { let rate = 0; if (o.type === 'cut') rate = R.cut[cutClass(it.spec)]; else if (o.type === 'hole') rate = holeRate(o.hole, R) + (o.hole.kind === 'tap' ? FAB_RATE.tap : o.hole.kind === 'csink' ? FAB_RATE.csink : o.hole.kind === 'cbore' ? FAB_RATE.cbore : 0); else if (o.type === 'notch') rate = FR[o.kind] ?? FAB_RATE[o.kind] ?? FAB_RATE.notch; else if (o.type === 'mark') rate = FR[o.kind] ?? FAB_RATE[o.kind] ?? 0;
    o.rate = rate; o.factor = tolFactor(o.tol, R); o.unit = rate * o.factor + (o.yen || 0); o.amount = o.unit * o.qty; o.group = o.type === 'cut' ? 'cut' : o.type === 'hole' ? 'hole' : 'fab'; }
  return ops; }
function weldRate(size, type, R) { if (type === 'butt') return R.weldPer100mm.butt; const keys = Object.keys(R.weldPer100mm).filter(k => !isNaN(+k)).map(Number).sort((a, b) => a - b); let k = keys[keys.length - 1]; for (const s of keys) if (size <= s) { k = s; break; } return R.weldPer100mm[k]; }

// parts → 原価内訳
export function costParts(parts, R = DEFAULT_RATES) {
  const sum = summarize(parts.filter(p => !p.ref));
  const c = { material: 0, cut: 0, hole: 0, weld: 0, bend: 0, assembly: 0, finish: 0, fasteners: 0, pipe: 0, lines: [], weight: sum };
  let galvKg = 0, ezKg = 0, paintM2 = 0; let steelParts = 0;
  for (const it of sum.items) {
    const q = it.qty || 1;
    if (it.kind === 'member' || it.kind === 'plate' || it.kind === 'pipe') {
      if (it.ref) continue; const w = it.detail; const matKey = it.material === 'SUS304' ? 'SUS304' : it.spec?.startsWith('SGP') || it.spec?.startsWith('PIPE') ? 'SGP' : it.spec?.startsWith('VP') ? 'PVC' : 'SS400';
      const mat = w.net * (R.steel[matKey] || R.steel.SS400) * R.scrapFactor * q; c.material += mat;
      const ops = costOps(it, R); const sumOf = g => ops.reduce((s, o) => s + (o.group === g ? o.amount : 0), 0); const cutC = sumOf('cut') * q; c.cut += cutC;
      const holeC = sumOf('hole') * q; c.hole += holeC;
      // 加工の詳細: 切欠き・面取りは 1 か所ごと、開先・曲げ・溶接ナットなどは指示ごとの目安（単価マスタに無い場合の初期値）
      const fabC = sumOf('fab') * q; c.cut += fabC; c.fab = (c.fab || 0) + fabC;
      const bends = (it.pattern === 'drainpan' ? 4 : 0) * q; c.bend += bends * R.bend;
      if (it.finish && it.finish.startsWith('HDZ')) galvKg += w.net * q; else if (it.finish === 'EZ') ezKg += w.net * q; else if (it.finish === 'PAINT' || it.finish === 'PAINT_G') paintM2 += w.areaM2 * q;
      steelParts += q; c.lines.push({ name: it.name, kind: it.kind, qty: q, mass: it.mass, material: r1(mat), cut: cutC, hole: holeC, fab: fabC, finish: it.finish });
    } else if (it.kind === 'weld') { const len = (it.length || 0) * (it.sides || 1) * q; const wc = len / 100 * weldRate(it.size, it.weldType, R) * (it.site ? (R.siteWeldFactor || 1.8) : 1); c.weld += wc; if (it.site) c.siteWeld = (c.siteWeld || 0) + wc; }
    else if (it.kind === 'bolt') { c.fasteners += (R.fasteners.bolt[it.M] || 60) * q; }
    else if (it.kind === 'ubolt') { c.fasteners += (R.fasteners.ubolt[it.M] || 300) * q; }
    else if (it.kind === 'anchor') { c.fasteners += (R.fasteners.anchor[it.M] || 240) * q; }
    else if (it.kind === 'rod') { c.fasteners += (R.fasteners.rodPerM[it.M] || 200) * (it.L || 1000) / 1000 * q + 2 * R.fasteners.nut * q; }
    else if (it.kind === 'nut') c.fasteners += R.fasteners.nut * q; else if (it.kind === 'washer') c.fasteners += R.fasteners.washer * q;
    else if (it.kind === 'custom' && it.nonSteel) { const u = it.unitPrice || 0; c.fasteners += u * q; c.lines.push({ name: it.name, kind: 'custom', qty: q, mass: (it.mass || 0) * q, material: u * q, note: u ? '' : '購入品（単価未設定）' }); }
    else if (it.kind === 'custom') { if (it.mass) { c.material += it.mass * R.steel.SS400 * R.scrapFactor * q; if (it.finish && it.finish.startsWith('HDZ')) galvKg += it.mass * q; steelParts += q; c.cut += R.cut.small * q; c.lines.push({ name: it.name, kind: 'custom', qty: q, mass: it.mass * q, material: r1(it.mass * R.steel.SS400 * q) }); } }
  }
  if (galvKg > 0) c.finish += Math.max(R.galvMin, galvKg * R.galvPerKg); if (ezKg > 0) c.finish += Math.max(R.ezMin, ezKg * R.ezPerKg); if (paintM2 > 0) c.finish += paintM2 * R.paintPerM2;
  c.assembly = steelParts * R.assemblyPerPart;
  c.direct = c.material + c.cut + c.hole + c.weld + c.bend + c.assembly + c.finish + c.fasteners;
  c.outsource = r1(c.direct * (R.outsourcePct || 0) / 100); /* 外注工場の単価のときだけ乗る管理費 */ c.overhead = (c.direct + c.outsource) * R.overheadPct / 100; c.profit = (c.direct + c.outsource + c.overhead) * R.profitPct / 100;
  c.factoryPrice = r1(c.direct + c.outsource + c.overhead + c.profit);
  for (const k of ['material', 'cut', 'hole', 'weld', 'bend', 'assembly', 'finish', 'fasteners', 'direct', 'overhead', 'profit']) c[k] = r1(c[k]);
  c.galvKg = Math.round(galvKg * 100) / 100; c.paintM2 = Math.round(paintM2 * 1000) / 1000;
  return c;
}
// モデル全体 → 見積明細（インスタンス単位）。同一タイプ・同一パラメータは数量まとめ
export function estimateModel(model, R = DEFAULT_RATES) {
  const lines = []; const groups = new Map();
  for (const inst of model.instances) { const t = model.getType(inst.typeId); const fam = model.familyOf(inst); const p = model.resolved(inst); const fab = parseFab(inst).map(({ id, ...f }) => f); /* 金具ごとに足した加工（穴・切欠きなど）。同じ加工の金具だけをまとめる */ const jo = inst.params?.jointOps || ''; /* つなぎ目の処理。同じ処理の金具だけをまとめる */ const pe = parsePartEdits(inst).map(({ id, ...e }) => e); /* 長さ・元の穴の修正 */ const key = t.id + JSON.stringify(p) + (fab.length ? '|fab:' + JSON.stringify(fab) : '') + (jo ? '|jo:' + jo : '') + (pe.length ? '|pe:' + JSON.stringify(pe) : ''); if (!groups.has(key)) groups.set(key, { typeId: t.id, typeName: t.name, family: fam.name, familyId: fam.id, params: p, fab: parseFab(inst), jointOps: jo, partEdits: parsePartEdits(inst), marks: [], insts: [] }); /* まとめる鍵は id を除いて作る。部品に入れるのは id の付いたまま（公差・追加の金額・修正の印が id で付く） */ const g = groups.get(key); g.marks.push(inst.mark); g.insts.push(inst.id); }
  // 接合（インスタンス間）
  const jointParts = model.joints.flatMap(j => j.parts || []);
  for (const g of groups.values()) { const fam = model.familyOf(model.getInstance(g.insts[0])); const parts = fam.parts(g.params, { model }); if (g.partEdits?.length) { try { applyHoleEdits(parts, g.partEdits); } catch (e) { console.warn('partEdits', e); } } if (g.partEdits?.length) { try { applyLenEdits(parts, g.partEdits); } catch (e) { console.warn('partEdits', e); } } if (g.fab?.length) { try { applyFab(parts, fabForParts(parts, g.fab)); } catch (e) { console.warn('fab', e); } } if (g.jointOps) { try { applyJointOps(parts, g.jointOps); } catch (e) { console.warn('jointOps', e); } } const c = costParts(parts, R); lines.push({ id: 'ln_' + g.typeId + '_' + g.marks[0], typeId: g.typeId, desc: g.typeName, family: g.family, familyId: g.familyId, marks: g.marks, qty: g.insts.length, unit: '台', spec: specSummary(fam, g.params), params: g.params, mass: c.weight.total, unitCost: c.factoryPrice, cost: c, amount: c.factoryPrice * g.insts.length }); }
  if (jointParts.length) { const c = costParts(jointParts, R); lines.push({ id: 'ln_joints', desc: '現場/工場 接合（溶接・ボルト）', family: '接合', marks: model.joints.map(j => j.label || j.type), qty: 1, unit: '式', spec: `${model.joints.length} 箇所`, mass: c.weight.total, unitCost: c.factoryPrice, cost: c, amount: c.factoryPrice }); }
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  return { lines, subtotal: Math.max(subtotal, lines.length ? R.minOrder : 0), rates: R, totalMass: Math.round(lines.reduce((s, l) => s + l.mass * l.qty, 0) * 100) / 100 };
}
function specSummary(fam, p) { const keys = ['spec', 'colSpec', 'beamSpec', 'W', 'H', 'L', 'A', 'D', 'pipes', 'finish']; return keys.filter(k => p[k] !== undefined && p[k] !== '').map(k => `${k}=${p[k]}`).join(' '); }
export const yen = n => '¥' + Math.round(n || 0).toLocaleString('ja-JP');
