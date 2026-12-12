// 部材一覧表（価格を出さない一覧）: 商品名・サイズ・数量・重量。現場や工場に、金額を見せずに渡す表。
// ここは計算だけ（画面に依存しない）。入力は金具ごとの部品の配列、出力は行の配列。
import { parseSpec } from '../geo/profiles.js';
import { memberWeight, fastenerWeight, summarize, KG, effMaterial, customZinc } from './weight.js';
import { steelName, finishName } from '../core/naming.js';

export const STEEL_KIND = { L: p => p.A === p.B ? '等辺山形鋼' : '不等辺山形鋼', C: () => '溝形鋼', H: () => 'H 形鋼', LC: () => 'リップ溝形鋼', FB: () => '平鋼', PL: () => '鋼板', SQ: () => '角形鋼管', PIPE: () => '鋼管', RB: () => '丸鋼' };
const FAST_KIND = { bolt: '六角ボルト', ubolt: 'U ボルト', anchor: 'アンカーボルト', rod: '吊ボルト（全ねじ）', nut: 'ナット', washer: '座金' };
const CAT_ORDER = { 鋼材: 0, 金具: 1, ボルト類: 2 };
const r0 = v => Math.round(v), r1 = v => Math.round(v * 10) / 10;

// 鋼材 1 本の「サイズ」の書き方。板は 厚さ×幅×長さ、ほかは 断面 × 長さ
export function steelSize(pt, rules) { const p = parseSpec(pt.spec); if (!p) return String(pt.spec || ''); const sym = steelName(pt.spec, { ...rules, prefix: false }); if (p.kind === 'PL') return `PL-${p.t}×${r0(p.w || pt.width || 0)}×${r0(p.h || pt.length || 0)}`; return `${sym} × ${r1(pt.length || 0)}`; }
// ボルト類の「サイズ」
export function fastenerSize(pt) { const nm = String(pt.name || ''); if (pt.kind === 'bolt') return `${pt.M || ''}${pt.L ? '×' + pt.L : ''}`; if (pt.kind === 'rod') return `${pt.M || ''}${pt.L ? ' × ' + r0(pt.L) : ''}`; if (pt.kind === 'ubolt') { const m = nm.match(/（([^）]+)）/); return `${pt.M || ''}${m ? '（' + m[1] + '）' : pt.nominal ? '（' + pt.nominal + '）' : ''}`; } return String(pt.M || ''); }

// entries: [{ inst, type, parts, product }]（product はカタログの製品。あれば 1 つの金具を 1 行にする）
// opts.by: 'all' = 同じものをまとめる / 'mark' = 金具（符号）ごとに分ける。opts.rules: 表記の決まり
export function partListRows(entries, { by = 'all', rules = {} } = {}) {
  const map = new Map(); const put = (inst, r) => { const key = [by === 'mark' ? inst.mark : '', r.cat, r.name, r.size, r.material, r.finish].join('|'); let o = map.get(key); if (!o) { o = { ...r, qty: 0, mass: 0, marks: new Set(), group: by === 'mark' ? inst.mark : '' }; map.set(key, o); } o.qty += r.qty; o.mass += r.each * r.qty; o.marks.add(inst.mark); };
  for (const { inst, type, parts, product } of entries) {
    const live = (parts || []).filter(p => !p.ref && p.kind !== 'weld');
    if (product) { const s = summarize(live); put(inst, { cat: '金具', name: product.name || type?.name || inst.mark, size: product.size || '', material: product.material || '', finish: finishName(product.finish || live[0]?.finish || '', rules), unit: '個', each: s.total, qty: 1 }); continue; }
    for (const pt of live) { const q = pt.qty || 1;
      if (pt.kind === 'member' || pt.kind === 'plate' || pt.kind === 'pipe') { const p = parseSpec(pt.spec); const w = memberWeight(pt); if (!p || !w) continue; put(inst, { cat: '鋼材', name: (STEEL_KIND[p.kind] || (() => '鋼材'))(p), size: steelSize(pt, rules), material: effMaterial(pt), finish: finishName(pt.finish || '', rules), unit: p.kind === 'PL' ? '枚' : '本', each: w.total, qty: q, length: pt.length || 0 }); }
      else if (FAST_KIND[pt.kind]) { const w = fastenerWeight(pt.kind, pt.M || 'M12', pt.L || pt.od || 40, 1); put(inst, { cat: 'ボルト類', name: FAST_KIND[pt.kind], size: fastenerSize(pt), material: pt.finish === 'SUS304' ? 'SUS304' : '', finish: finishName(pt.finish || '', rules), unit: pt.kind === 'ubolt' ? '組' : '本', each: w.mass, qty: q }); }
      else if (pt.mass != null) { const nm = String(pt.name || '部品'); const k = nm.indexOf(' '); put(inst, { cat: '金具', name: k > 0 ? nm.slice(0, k) : nm, size: k > 0 ? nm.slice(k + 1) : '', material: '', finish: finishName(pt.finish || '', rules), unit: '個', each: pt.mass + customZinc(pt) /* めっきの重さも入れる（集計と同じ） */, qty: q }); } } }
  const rows = [...map.values()].map(o => ({ ...o, each: KG(o.mass / Math.max(1, o.qty)), mass: KG(o.mass), marks: [...o.marks].join(' ') }));
  rows.sort((a, b) => (a.group || '').localeCompare(b.group || '', 'ja', { numeric: true }) || (CAT_ORDER[a.cat] ?? 9) - (CAT_ORDER[b.cat] ?? 9) || a.name.localeCompare(b.name, 'ja') || a.size.localeCompare(b.size, 'ja', { numeric: true }));
  rows.forEach((r, i) => { r.no = i + 1; });
  return rows;
}
export function partListTotals(rows) { const t = { qty: 0, mass: 0, steel: 0, fasteners: 0, goods: 0, lines: rows.length }; for (const r of rows) { t.qty += r.qty; t.mass += r.mass; if (r.cat === '鋼材') t.steel += r.mass; else if (r.cat === 'ボルト類') t.fasteners += r.mass; else t.goods += r.mass; } for (const k of ['mass', 'steel', 'fasteners', 'goods']) t[k] = KG(t[k]); return t; }
// 表の見出しと中身（画面・CSV・Excel・PDF で同じ並び）。金額の列は持たない
export const PARTLIST_HEAD = ['No.', '区分', '商品名', 'サイズ', '材質', '仕上げ', '数量', '単位', '単重 kg', '重量 kg', '使う金具'];
export function partListTable(rows) { return rows.map(r => [r.no, r.cat, r.name, r.size, r.material, r.finish, r.qty, r.unit, r.each, r.mass, r.marks]); }
