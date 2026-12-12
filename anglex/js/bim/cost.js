// 原価・見積エンジン: 材料費（kg単価）+ 加工費（切断・穴・溶接・曲げ・組立）+ 表面処理（めっき kg単価 / 塗装 m2）+ 副資材 + 管理費・利益
import { summarize, effMaterial } from './weight.js';
import { parseSpec } from '../geo/profiles.js';
import { listOps } from './workinst.js';
import { partsOfInstance, instanceShapeKey, jointPartsOf } from './model.js';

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
  for (const o of ops) { let rate = 0; if (o.type === 'cut') rate = R.cut[cutClass(it.spec)]; else if (o.type === 'hole') rate = holeRate(o.hole, R) + (['tap', 'csink', 'cbore'].includes(o.hole.kind) ? (FR[o.hole.kind] ?? FAB_RATE[o.hole.kind]) : 0); /* タップ・皿・座ぐりの上乗せも、単価マスタにあればそちら */ else if (o.type === 'notch') rate = FR[o.kind] ?? FAB_RATE[o.kind] ?? FAB_RATE.notch; else if (o.type === 'mark') rate = FR[o.kind] ?? FAB_RATE[o.kind] ?? 0;
    o.rate = rate; o.factor = tolFactor(o.tol, R); o.unit = rate * o.factor + (o.yen || 0); o.amount = o.unit * o.qty; o.group = o.type === 'cut' ? 'cut' : o.type === 'hole' ? 'hole' : 'fab'; }
  return ops; }
function weldRate(size, type, R) { if (type === 'butt') return R.weldPer100mm.butt; const keys = Object.keys(R.weldPer100mm).filter(k => !isNaN(+k)).map(Number).sort((a, b) => a - b); let k = keys[keys.length - 1]; for (const s of keys) if (size <= s) { k = s; break; } return R.weldPer100mm[k]; }

// 材料の単価の鍵。材質（SUS304 は仕上げで選んだ場合も）→ 管の種類 → 高耐食めっき鋼板 → SS400。単価表に無い鍵は SS400 の単価になる
export function steelRateKey(it, R = DEFAULT_RATES) { const m = effMaterial(it); const s = String(it?.spec || ''); const has = k => R.steel?.[k] != null; if (m === 'SUS304') return 'SUS304'; if (m === 'PVC' || /^(VP|VU)/i.test(s)) return 'PVC'; if ((m === 'STK400' || /^STK/i.test(s)) && has('STK400')) return 'STK400'; if (/^(SGP|STPG|PIPE)/i.test(s)) return 'SGP'; if (it?.finish === 'ZAM' && has('ZAM')) return 'ZAM'; return 'SS400'; }
// parts → 原価内訳
// opts.finishMin: false にすると、めっきの最低料金を入れない（見積で、めっき 1 回分としてまとめて入れるとき）。opts.finishAdd: 仕上げに足す金額（最低料金の割り当て分）
export function costParts(parts, R = DEFAULT_RATES, opts = {}) {
  const sum = summarize(parts.filter(p => !p.ref));
  const c = { material: 0, cut: 0, hole: 0, weld: 0, bend: 0, assembly: 0, finish: 0, fasteners: 0, pipe: 0, lines: [], weight: sum };
  let galvKg = 0, ezKg = 0, paintM2 = 0; let steelParts = 0;
  for (const it of sum.items) {
    const q = it.qty || 1;
    if (it.kind === 'member' || it.kind === 'plate' || it.kind === 'pipe') {
      if (it.ref) continue; const w = it.detail; const matKey = steelRateKey(it, R);
      const mat = w.net * (R.steel[matKey] || R.steel.SS400) * R.scrapFactor * q; c.material += mat;
      const ops = costOps(it, R); const sumOf = g => ops.reduce((s, o) => s + (o.group === g ? o.amount : 0), 0); const cutC = sumOf('cut') * q; c.cut += cutC;
      const holeC = sumOf('hole') * q; c.hole += holeC;
      // 加工の詳細: 切欠き・面取りは 1 か所ごと、開先・曲げ・溶接ナットなどは指示ごとの目安（単価マスタに無い場合の初期値）
      const fabC = sumOf('fab') * q; c.cut += fabC; c.fab = (c.fab || 0) + fabC;
      const bends = (it.pattern === 'drainpan' ? 4 : 0) * q; c.bend += bends * R.bend;
      if (it.finish && it.finish.startsWith('HDZ')) galvKg += w.net * q; else if (it.finish === 'EZ') ezKg += w.net * q; else if (it.finish === 'PAINT' || it.finish === 'PAINT_G') paintM2 += (w.paintM2 ?? w.areaM2) * q; /* 角パイプ・鋼管は外側の面だけ */
      steelParts += q; c.lines.push({ name: it.name, kind: it.kind, qty: q, mass: it.mass, material: r1(mat), cut: cutC, hole: holeC, fab: fabC, finish: it.finish });
    } else if (it.kind === 'weld') { const len = (it.length || 0) * (it.sides || 1) * q; const wc = len / 100 * weldRate(it.size, it.weldType, R) * (it.site ? (R.siteWeldFactor || 1.8) : 1); c.weld += wc; if (it.site) c.siteWeld = (c.siteWeld || 0) + wc; }
    else if (it.kind === 'bolt') { c.fasteners += (R.fasteners.bolt[it.M] || 60) * q; }
    else if (it.kind === 'ubolt') { c.fasteners += (R.fasteners.ubolt[it.M] || 300) * q; }
    else if (it.kind === 'anchor') { c.fasteners += (R.fasteners.anchor[it.M] || 240) * q; }
    else if (it.kind === 'rod') { c.fasteners += (R.fasteners.rodPerM[it.M] || 200) * (it.L || 1000) / 1000 * q + 2 * R.fasteners.nut * q; }
    else if (it.kind === 'nut') c.fasteners += R.fasteners.nut * q; else if (it.kind === 'washer') c.fasteners += R.fasteners.washer * q;
    else if (it.kind === 'custom' && it.nonSteel) { const u = it.unitPrice || 0; c.fasteners += u * q; c.lines.push({ name: it.name, kind: 'custom', qty: q, mass: (it.mass || 0) * q, material: u * q, note: u ? '' : '購入品（単価未設定）' }); }
    else if (it.kind === 'custom') { if (it.mass) { const mat = it.mass * (R.steel[steelRateKey(it, R)] || R.steel.SS400) * R.scrapFactor * q; /* 明細の材料費・切断も、合計と同じ式 */ c.material += mat; if (it.finish && it.finish.startsWith('HDZ')) galvKg += it.mass * q; steelParts += q; c.cut += R.cut.small * q; c.lines.push({ name: it.name, kind: 'custom', qty: q, mass: it.mass * q, material: r1(mat), cut: R.cut.small * q, hole: 0, fab: 0, finish: it.finish }); } }
  }
  // めっきの最低料金は、めっきに出す 1 回分にかかる。部品の一覧をそのまま渡したときは、この一覧を 1 回分として入れる
  const useMin = opts.finishMin !== false;
  if (galvKg > 0) c.finish += useMin ? Math.max(R.galvMin, galvKg * R.galvPerKg) : galvKg * R.galvPerKg; if (ezKg > 0) c.finish += useMin ? Math.max(R.ezMin, ezKg * R.ezPerKg) : ezKg * R.ezPerKg; if (paintM2 > 0) c.finish += paintM2 * R.paintPerM2;
  if (opts.finishAdd > 0) { c.finish += opts.finishAdd; c.finishShare = r1(opts.finishAdd); /* 最低料金に届かない分の割り当て */ }
  c.lot = { galvKg, ezKg }; if (sum.warn?.length) c.warn = sum.warn;
  c.assembly = steelParts * R.assemblyPerPart;
  c.direct = c.material + c.cut + c.hole + c.weld + c.bend + c.assembly + c.finish + c.fasteners;
  c.outsource = r1(c.direct * (R.outsourcePct || 0) / 100); /* 外注工場の単価のときだけ乗る管理費 */ c.overhead = (c.direct + c.outsource) * R.overheadPct / 100; c.profit = (c.direct + c.outsource + c.overhead) * R.profitPct / 100;
  c.factoryPrice = r1(c.direct + c.outsource + c.overhead + c.profit);
  for (const k of ['material', 'cut', 'hole', 'weld', 'bend', 'assembly', 'finish', 'fasteners', 'direct', 'overhead', 'profit']) c[k] = r1(c[k]);
  // 丸めの端数（数円）は利益に寄せる。内訳（材料〜利益・外注の管理費）の合計が、単価とちょうど合う
  c.profit = c.factoryPrice - (c.material + c.cut + c.hole + c.weld + c.bend + c.assembly + c.finish + c.fasteners + c.outsource + c.overhead);
  c.galvKg = Math.round(galvKg * 100) / 100; c.paintM2 = Math.round(paintM2 * 1000) / 1000;
  return c;
}
// モデル全体 → 見積明細（インスタンス単位）。同一タイプ・同一パラメータは数量まとめ
/* 金具 1 台の金額を、見積の行と同じ値で返す（画面の「1 台の原価」と見積の単価が食い違わないように）。
   めっきの最低料金は、モデル全体で 1 回分を重さの割合で割り当てた後の値。モデルにない金具は、その 1 台だけを注文したときの金額 */
export function instanceCost(model, inst, R = DEFAULT_RATES) { try { const l = estimateModel(model, R).lines.find(x => x.instIds?.includes(inst.id)); if (l) return l.cost; } catch (e) { /* 下の 1 台だけの計算に回す */ } return costParts(partsOfInstance(model, inst), R); }
export function estimateModel(model, R = DEFAULT_RATES) {
  const lines = []; const groups = new Map();
  for (const inst of model.instances) { const t = model.getType(inst.typeId); const fam = model.familyOf(inst); const p = model.resolved(inst); /* 同じ形の金具だけをまとめる。足した加工・つなぎ目の処理・長さと穴の修正・追加の穴と斜め切り・接合の穴が違えば別の行 */ const key = t.id + JSON.stringify(p) + instanceShapeKey(model, inst); if (!groups.has(key)) groups.set(key, { typeId: t.id, typeName: t.name, family: fam.name, familyId: fam.id, params: p, first: inst, marks: [], insts: [] }); /* まとめる鍵は id を除いて作る。部品は最初の金具から作る（公差・追加の金額・修正の印は id の付いたまま） */ const g = groups.get(key); g.marks.push(inst.mark); g.insts.push(inst.id); }
  // 接合（金具どうしの溶接・接合ボルト）
  const jointParts = jointPartsOf(model);
  // 部品は 3D・集計と同じ作り方（partsOfInstance）。まず、めっきの最低料金を入れずに金額を出す
  const work = [...groups.values()].map(g => { const parts = partsOfInstance(model, g.first); return { g, parts, c: costParts(parts, R, { finishMin: false }) }; });
  // めっきの最低料金は、この見積の 1 回分（溶融亜鉛めっき・電気亜鉛めっきそれぞれ）に 1 回だけ。届かない分を、めっきする重さの割合で各行に割り当てる
  const lotKg = k => work.reduce((s, w) => s + (w.c.lot?.[k] || 0) * w.g.insts.length, 0); const G = lotKg('galvKg'), E = lotKg('ezKg');
  const shortG = G > 0 ? Math.max(0, R.galvMin - G * R.galvPerKg) : 0, shortE = E > 0 ? Math.max(0, R.ezMin - E * R.ezPerKg) : 0;
  for (const w of work) { const g = w.g; const fam = model.familyOf(g.first); const add = (shortG > 0 ? shortG * (w.c.lot.galvKg || 0) / G : 0) + (shortE > 0 ? shortE * (w.c.lot.ezKg || 0) / E : 0); /* 1 台あたりの割り当て */ const c = add > 0 ? costParts(w.parts, R, { finishMin: false, finishAdd: add }) : w.c; lines.push({ id: 'ln_' + g.typeId + '_' + g.marks[0], typeId: g.typeId, desc: g.typeName, family: g.family, familyId: g.familyId, marks: g.marks, instIds: g.insts, qty: g.insts.length, unit: '台', spec: specSummary(fam, g.params), params: g.params, mass: c.weight.total, unitCost: c.factoryPrice, cost: c, amount: c.factoryPrice * g.insts.length }); }
  if (jointParts.length) { const c = costParts(jointParts, R, { finishMin: false }); lines.push({ id: 'ln_joints', desc: '現場/工場 接合（溶接・ボルト）', family: '接合', marks: model.joints.map(j => j.label || j.type), qty: 1, unit: '式', spec: `${model.joints.length} 箇所`, mass: c.weight.total, unitCost: c.factoryPrice, cost: c, amount: c.factoryPrice }); }
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  return { lines, subtotal: Math.max(subtotal, lines.length ? R.minOrder : 0), rates: R, totalMass: Math.round(lines.reduce((s, l) => s + l.mass * l.qty, 0) * 100) / 100 };
}
function specSummary(fam, p) { const keys = ['spec', 'colSpec', 'beamSpec', 'W', 'H', 'L', 'A', 'D', 'pipes', 'finish']; return keys.filter(k => p[k] !== undefined && p[k] !== '').map(k => `${k}=${p[k]}`).join(' '); }
export const yen = n => '¥' + Math.round(n || 0).toLocaleString('ja-JP');
