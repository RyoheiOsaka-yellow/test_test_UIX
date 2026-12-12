// 定尺の拾い（鋼材の段取り）: 鋼材ごとに、定尺を何本買えば足りるかと、1 本ごとの切り方を出す。カット幅（のこ刃の厚み）を込みで数える。
// ここは計算だけ（画面に依存しない）。長さは mm、1 mm 単位に切り上げて扱う。
//   1 本の定尺に入る条件:  Σ(部材の長さ) + カット幅 ×（切る回数） ≤ 定尺 − 捨て代。最後の 1 本が定尺の端でちょうど終わるなら、その切断は要らない
//   → Σ(長さ + カット幅) ≤ 定尺 − 捨て代 + カット幅 と同じ
import { parseSpec, sectionProps } from '../geo/profiles.js';
import { fastenerWeight, effMaterial } from './weight.js';
import { steelName } from '../core/naming.js';
import { STEEL_KIND } from './partlist.js';

export const STOCK_LENGTHS = [1000, 2000, 3000, 4000, 5000, 5500, 6000, 7000, 8000, 9000, 10000, 12000];
// 初期値はサンプル。定尺は仕入先によって違うので、画面で直す（docs/OPEN_ITEMS.md）
export const STOCK_DEFAULTS = { kerf: 3, trim: 0, sets: 1, minRemnant: 300, lens: { L: 5500, C: 5500, H: 6000, LC: 6000, FB: 5500, SQ: 6000, PIPE: 5500, RB: 5500, ROD: 2000 }, bySpec: {} };
export function stockSettings(project) { const s = project?.stock || {}; return { ...STOCK_DEFAULTS, ...s, lens: { ...STOCK_DEFAULTS.lens, ...(s.lens || {}) }, bySpec: { ...(s.bySpec || {}) } }; }
const num = (v, d) => { const n = +v; return isFinite(n) ? n : d; };
const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;

// 金具ごとの部品から、定尺から切り出す部材を集める。板（PL）は板取りなので入れない。配管（支持する相手）も入れない
// entries: [{ inst, parts }]  →  [{ key, kind, name, spec, material, len, mark, part, unitW }]
export function stockPieces(entries, { rules = {}, sets = 1 } = {}) {
  const out = []; const n = Math.max(1, Math.round(num(sets, 1)));
  for (const { inst, parts } of entries) for (const pt of parts || []) { if (pt.ref) continue; const q = (pt.qty || 1) * n;
    if (pt.kind === 'member' || pt.kind === 'pipe') { const p = parseSpec(pt.spec); if (!p || p.kind === 'PL' || !(pt.length > 0)) continue; const material = effMaterial(pt); const sp = sectionProps(p); const k = material === 'SUS304' ? 7.93 / 7.85 : 1;
      for (let i = 0; i < q; i++) out.push({ key: `${p.kind}|${p.key}|${material}`, kind: p.kind, kindName: (STEEL_KIND[p.kind] || (() => '鋼材'))(p), name: steelName(pt.spec, { ...rules, prefix: false }), spec: pt.spec, material, len: Math.ceil(pt.length - 1e-6), mark: inst.mark, part: pt.name || '', unitW: r3((sp?.w || 0) * k), cut: !!pt.cuts }); }
    else if (pt.kind === 'rod' && pt.L > 0) { const M = pt.M || 'M10'; const w = fastenerWeight('rod', M, 1000, 1).mass - fastenerWeight('rod', M, 0, 1).mass; /* 全ねじ 1 m の重さ。ナット 2 個の分は入れない */ for (let i = 0; i < q; i++) out.push({ key: `ROD|${M}|`, kind: 'ROD', kindName: '吊ボルト（全ねじ）', name: `全ねじ ${M}`, spec: M, material: '', len: Math.ceil(pt.L - 1e-6), mark: inst.mark, part: pt.name || '吊ボルト', unitW: r3(w), cut: false }); } }
  return out;
}

// ---- 1 種類の鋼材の詰め込み ----
// lens: 部材の長さの配列。戻り値: 定尺ごとの添字の配列（bars）と、定尺に入らない部材の添字（over）
const pack = (order, size, K, pick) => { const bars = []; for (const i of order) { const b = pick(bars, size[i]); if (b) { b.items.push(i); b.sum += size[i]; } else bars.push({ items: [i], sum: size[i] }); } return bars; };
const firstFit = K => (bars, s) => bars.find(b => b.sum + s <= K);
const bestFit = K => (bars, s) => { let best = null; for (const b of bars) if (b.sum + s <= K && (!best || b.sum > best.sum)) best = b; return best; };
// いちばん長い部材を入れ、残りの長さをできるだけ使い切る組合せを選ぶ（部分和。長さは整数 mm）
function fillGreedy(order, size, K) {
  const left = [...order]; const bars = [];
  while (left.length) { const first = left.shift(); const cap = K - size[first]; const items = [first]; let sum = size[first];
    if (cap > 0 && left.length) { const reach = new Uint8Array(cap + 1); const via = new Int32Array(cap + 1).fill(-1); reach[0] = 1; let best = 0;
      for (let j = 0; j < left.length && best < cap; j++) { const s = size[left[j]]; if (s > cap) continue; for (let c = cap; c >= s; c--) if (!reach[c] && reach[c - s]) { reach[c] = 1; via[c] = j; if (c > best) best = c; } }
      const take = []; for (let c = best; c > 0;) { const j = via[c]; if (j < 0) break; take.push(j); c -= size[left[j]]; }
      take.sort((a, b) => b - a); for (const j of take) { items.push(left[j]); sum += size[left[j]]; left.splice(j, 1); } }
    bars.push({ items, sum }); }
  return bars;
}
export function packGroup(lens, { stock, kerf = 3, trim = 0 } = {}) {
  const usable = Math.max(0, Math.round(stock - trim)); const kf = Math.max(0, Math.round(kerf * 10) / 10); const idx = lens.map((_, i) => i); const over = idx.filter(i => lens[i] > usable); const ok = idx.filter(i => lens[i] <= usable);
  // 部分和を整数で解くため、カット幅が小数のときは 0.1 mm 単位にそろえる
  const u = Number.isInteger(kf) ? 1 : 10; const size = lens.map(l => Math.round((l + kf) * u)); const K = Math.round((usable + kf) * u);
  const order = [...ok].sort((a, b) => lens[b] - lens[a] || a - b); if (!order.length) return { bars: [], over, lower: 0, optimal: true, usable, method: '' };
  const cands = [['長い順に前から', pack(order, size, K, firstFit(K))], ['長い順にすき間の小さい所へ', pack(order, size, K, bestFit(K))]]; if (order.length <= 400 && K <= 200000) cands.push(['残りを使い切る組合せ', fillGreedy(order, size, K)]);
  const total = order.reduce((s, i) => s + size[i], 0); const big = order.filter(i => size[i] * 2 > K).length; const lower = Math.max(Math.ceil(total / K - 1e-9), big);
  const remOf = b => Math.max(0, usable - b.items.reduce((s, i) => s + lens[i], 0) - kf * b.items.length); const score = bars => [bars.length, -Math.max(...bars.map(remOf))];
  let best = cands[0]; for (const c of cands.slice(1)) { const a = score(c[1]), b = score(best[1]); if (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])) best = c; }
  const bars = best[1].map(b => ({ items: [...b.items].sort((p, q) => lens[q] - lens[p] || p - q), used: b.items.reduce((s, i) => s + lens[i], 0), cuts: b.items.length, remnant: r1(remOf(b)) })).sort((a, b) => a.remnant - b.remnant);
  return { bars, over, lower, optimal: bars.length === lower, usable, method: best[0] };
}

// ---- 全体 ----
export function stockLenOf(settings, piece) { const v = settings.bySpec?.[piece.key]; return Math.round(num(v, 0)) > 0 ? Math.round(+v) : Math.round(num(settings.lens?.[piece.kind], 5500)); }
export function stockPlan(pieces, settings = STOCK_DEFAULTS) {
  const groups = new Map(); for (const p of pieces) { let g = groups.get(p.key); if (!g) { g = { key: p.key, kind: p.kind, kindName: p.kindName, name: p.name, spec: p.spec, material: p.material, unitW: p.unitW, pieces: [] }; groups.set(p.key, g); } g.pieces.push(p); }
  const kerf = Math.max(0, num(settings.kerf, 3)), trim = Math.max(0, num(settings.trim, 0)), minRem = Math.max(0, num(settings.minRemnant, 300)); const out = [];
  for (const g of groups.values()) { const stock = stockLenOf(settings, g); const lens = g.pieces.map(p => p.len); const r = packGroup(lens, { stock, kerf, trim });
    const bars = r.bars.map((b, i) => ({ no: i + 1, cuts: b.items.map(k => ({ len: lens[k], mark: g.pieces[k].mark, part: g.pieces[k].part })), used: b.used, kerfTotal: r1(Math.min(kerf * b.cuts, Math.max(0, r.usable - b.used))), remnant: b.remnant, reusable: b.remnant >= minRem }));
    const cutTotal = lens.reduce((s, l, i) => s + (r.over.includes(i) ? 0 : l), 0); const remnantTotal = r1(bars.reduce((s, b) => s + b.remnant, 0)); const bought = bars.length * stock;
    // 同じ切り方をまとめる（表示と指示用）
    const pat = new Map(); for (const b of bars) { const k = b.cuts.map(c => c.len).join('+'); const o = pat.get(k) || { lens: b.cuts.map(c => c.len), count: 0, remnant: b.remnant, bars: [] }; o.count++; o.bars.push(b.no); pat.set(k, o); }
    out.push({ ...g, stock, usable: r.usable, count: lens.length - r.over.length, cutTotal, bars, barCount: bars.length, lower: r.lower, optimal: r.optimal, method: r.method, remnantTotal, reusable: bars.filter(b => b.reusable).map(b => b.remnant), yield: bought > 0 ? Math.round(cutTotal / bought * 1000) / 10 : 0, buyMass: r3(bought / 1000 * g.unitW), netMass: r3(cutTotal / 1000 * g.unitW), patterns: [...pat.values()], over: r.over.map(k => ({ len: lens[k], mark: g.pieces[k].mark, part: g.pieces[k].part })) }); }
  const ord = ['H', 'C', 'LC', 'L', 'SQ', 'PIPE', 'FB', 'RB', 'ROD']; out.sort((a, b) => ord.indexOf(a.kind) - ord.indexOf(b.kind) || a.name.localeCompare(b.name, 'ja', { numeric: true }) || a.material.localeCompare(b.material));
  const tot = { groups: out.length, pieces: out.reduce((s, g) => s + g.count, 0), bars: out.reduce((s, g) => s + g.barCount, 0), buyMass: r3(out.reduce((s, g) => s + g.buyMass, 0)), netMass: r3(out.reduce((s, g) => s + g.netMass, 0)), over: out.reduce((s, g) => s + g.over.length, 0), cutTotal: out.reduce((s, g) => s + g.cutTotal, 0), bought: out.reduce((s, g) => s + g.barCount * g.stock, 0) };
  tot.yield = tot.bought > 0 ? Math.round(tot.cutTotal / tot.bought * 1000) / 10 : 0;
  return { groups: out, totals: tot, kerf, trim, minRemnant: minRem, sets: Math.max(1, Math.round(num(settings.sets, 1))) };
}
// 帳票用の行
export const STOCK_HEAD = ['鋼材', 'サイズ', '材質', '定尺 mm', '部材数', '切る長さの合計 mm', '必要な定尺 本', '歩留まり %', '残り合計 mm', '使える残材 mm', '買う重さ kg', '備考'];
export function stockTable(plan) { return plan.groups.map(g => [g.kindName, g.name, g.material, g.stock, g.count, g.cutTotal, g.barCount, g.yield, g.remnantTotal, g.reusable.join(' / '), g.buyMass, [g.optimal ? 'これ以上は減らせない本数' : `計算上の下限は ${g.lower} 本`, g.over.length ? `定尺に入らない部材 ${g.over.length} 本` : ''].filter(Boolean).join('。')]); }
export const CUT_HEAD = ['鋼材', 'サイズ', '材質', '定尺 mm', '定尺の番号', '切る順', '長さ mm', '金具', '部材', '残り mm'];
export function cutTable(plan) { const rows = []; for (const g of plan.groups) { for (const b of g.bars) b.cuts.forEach((c, i) => rows.push([g.kindName, g.name, g.material, g.stock, b.no, i + 1, c.len, c.mark, c.part, i === b.cuts.length - 1 ? b.remnant : ''])); for (const o of g.over) rows.push([g.kindName, g.name, g.material, g.stock, '入らない', '', o.len, o.mark, o.part, '']); } return rows; }
