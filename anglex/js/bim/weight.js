// 重量・表面積・めっき付着量・溶接金属量の計算（JIS 単位質量優先、穴控除、めっき質量加算）
import { parseSpec, sectionProps, decompose, assignHoles, holeArea, holePerimeter, cutDepth, sectionCentroid, assignNotches, plateOutline } from '../geo/profiles.js';
import { boltMass } from '../geo/fasteners.js';
import { GALV, DENSITY, UBOLTS, BOLTS } from '../data/sections.js';

export const KG = v => Math.round(v * 1000) / 1000;
// 材質の決め方は 1 か所: 材質が SUS304、または仕上げが「ステンレス SUS304」なら SUS304。重さ・金額・部品表で同じものを使う
export function effMaterial(pt) { const m = pt?.material; return m === 'SUS304' || pt?.finish === 'SUS304' ? 'SUS304' : (m || 'SS400'); }
// 形鋼ではない鋼の部品（質量を直接持つもの）のめっきの重さ kg
export function customZinc(pt) { if (!pt || pt.nonSteel || pt.kind !== 'custom' || pt.custom === 'can') return 0; return (pt.areaM2 || 0) * ((GALV[pt.finish] ?? (pt.finish && pt.finish.startsWith('HDZ') ? GALV.HDZ55 : 0)) / 1000); }

// 部材（形鋼・板・管）: 生材質量、穴控除、表面積、めっき質量
export function memberWeight({ spec, length, holes = [], finish = 'HDZ', material: material0 = 'SS400', cuts = null, notches = null }) {
  const p = typeof spec === 'string' ? parseSpec(spec) : spec; if (!p) return null;
  const material = effMaterial({ material: material0, finish });
  const sp = sectionProps(p); const L = length || (p.kind === 'PL' ? (p.h || 0) : 0);
  // 長さが数でない・0 以下のときは、重さも面積も 0 にして印を付ける（負の重さや NaN を合計に入れない）
  { const Lc = p.kind === 'PL' ? (p.h || length) : length; if (!(Number.isFinite(+Lc) && +Lc > 0)) return { profile: p, props: sp, length: 0, gross: 0, holeDeduct: 0, net: 0, areaM2: 0, paintM2: 0, zinc: 0, total: 0, holeCount: 0, slotCount: 0, notchCount: 0, notchDeduct: 0, finish, source: sp.source, cutLen: 0, badLength: true }; }
  const rho = DENSITY[material] || DENSITY.SS400;
  let gross = sp.w * (L / 1000) * (material === 'SUS304' ? DENSITY.SUS304 / DENSITY.SS400 : 1); // kg
  if (p.kind === 'PL') gross = p.t * (p.w || 0) * (p.h || L) / 1e6 * rho / 1000 * 1000 / 1000; // t*w*h [mm3] → cm3 /1000 → kg: mm3*1e-3 = cm3; cm3*rho = g; /1000 = kg
  if (p.kind === 'PL') gross = p.t * (p.w || 0) * (p.h || L) * rho / 1e6;
  // 斜め切り: 落とす体積 = 断面積 × 図心での深さ（始端 + 終端）。深さは断面内で直線的に変わるので、図心での値が平均になる
  let cutLen = 0; if (cuts && L > 0) { const d = cutDepth(p, cuts); const [cx, cy] = sectionCentroid(p); cutLen = (d.s ? d.s(cx, cy) : 0) + (d.e ? d.e(cx, cy) : 0); if (cutLen > 0) gross *= Math.max(0, 1 - cutLen / L); }
  // 表面積（mm2）: 板構成から 2×面積 + 周長×厚（端面）、管は内外周×L
  let area = 0, holeVol = 0, holeCount = 0, slotCount = 0, notchCount = 0, notchVol = 0, notchLen = 0, openA = 0;
  if (p.kind === 'PIPE' || p.kind === 'RB') {
    area = p.kind === 'RB' ? Math.PI * p.d * L + 2 * Math.PI * p.d * p.d / 4 : Math.PI * p.od * L + Math.PI * (p.od - 2 * p.t) * L + 2 * Math.PI * (p.od * p.od - Math.pow(p.od - 2 * p.t, 2)) / 4;
  } else {
    const plates = decompose(p, L); assignHoles(plates, holes); if (notches?.length) assignNotches(plates, notches);
    for (const pl of plates) {
      area += 2 * pl.w * pl.h + 2 * (pl.w + pl.h) * pl.t;
      // 切欠き・面取り: 板の外形から減った面積 × 板厚を引く。切り口の長さは加工費の目安に使う
      if (pl.notches?.length) { const ol = plateOutline(pl.w, pl.h, pl.notches); let a2 = 0, per = 0; for (let i = 0; i < ol.length; i++) { const [x1, y1] = ol[i], [x2, y2] = ol[(i + 1) % ol.length]; a2 += x1 * y2 - x2 * y1; per += Math.hypot(x2 - x1, y2 - y1); } const cut = Math.max(0, pl.w * pl.h - Math.abs(a2) / 2); notchVol += cut * pl.t; area -= 2 * cut; openA += cut; notchCount += pl.notches.length; notchLen += Math.max(0, per - 2 * (pl.w + pl.h) + pl.notches.length * 0) + 0; }
      for (const h of pl.holes) { const a = holeArea(h); holeVol += a * pl.t; openA += a; area += -2 * a + holePerimeter(h) * pl.t; if (h.slot && h.slot.len > h.d) slotCount++; else holeCount++; }
    }
  }
  const holeDeduct = holeVol * rho / 1e6; // kg
  const notchDeduct = notchVol * rho / 1e6; /* 切欠きで減る重さ kg */
  const net = Math.max(0, gross - holeDeduct - notchDeduct);
  const gpm2 = GALV[finish] ?? (finish && finish.startsWith('HDZ') ? GALV.HDZ55 : 0);
  const zinc = area / 1e6 * gpm2 / 1000; // m2 × g/m2 → g → kg
  // 塗装の面積: 閉じた断面（角パイプ・鋼管）は外側の面だけ。ほかは表面積と同じ
  const paint = p.kind === 'SQ' ? Math.max(0, 2 * (p.A + p.B) * L - openA) : p.kind === 'PIPE' ? Math.PI * p.od * L : area;
  return { profile: p, props: sp, length: L, gross: KG(gross), holeDeduct: KG(holeDeduct), net: KG(net), areaM2: Math.round(area / 1e6 * 10000) / 10000, paintM2: Math.round(paint / 1e6 * 10000) / 10000, zinc: KG(zinc), total: KG(net + zinc), holeCount, slotCount, notchCount, notchDeduct: KG(notchDeduct), finish, source: sp.source, cutLen: Math.round(cutLen * 10) / 10 };
}
// 溶接: 隅肉 脚長 s, 長さ L（mm）, 両側なら ×2。余盛り 10%
export function weldWeight({ type = 'fillet', size = 6, length = 0, sides = 1 }) {
  let vol; if (type === 'butt') vol = (size * size * Math.tan(Math.PI / 6) + (size * 1.6 + 2) * Math.max(1.2, size * 0.18) * 0.66) * length; else if (type === 'plug') vol = Math.PI * size * size / 4 * 6; else vol = size * size / 2 * 1.1 * length * sides;
  return { mass: KG(vol * DENSITY.SS400 / 1e6), length: length * (type === 'fillet' ? sides : 1), vol };
}
export function fastenerWeight(kind, M, L = 40, qty = 1) {
  const b = BOLTS[M] || BOLTS.M12;
  if (kind === 'ubolt') { const R = (L / 2); const rodLen = Math.PI * R + 2 * (R + 60); return { mass: KG(qty * (Math.PI * b.d * b.d / 4 * rodLen * 7.85e-6 + 2 * boltMass(M, 0, { washer: 1, nut: 1 }))) }; }
  if (kind === 'anchor') return { mass: KG(qty * boltMass(M, 90, { washer: 1, nut: 1, springWasher: 1 })) };
  if (kind === 'rod') return { mass: KG(qty * (Math.PI * b.d * b.d / 4 * L * 7.85e-6 * 0.94 + 2 * boltMass(M, 0, { washer: 0, nut: 1 }))) };
  if (kind === 'nut') return { mass: KG(qty * boltMass(M, 0, { washer: 0, nut: 1 })) };
  if (kind === 'washer') return { mass: KG(qty * boltMass(M, 0, { washer: 1, nut: 0 })) };
  return { mass: KG(qty * boltMass(M, L, { washer: 2, nut: 1 })) };
}
// 部品配列の集計（parts: {kind, spec, length, holes, finish, qty, M, L, weldType, size, sides}）
export function summarize(parts) {
  const out = { steelGross: 0, steelNet: 0, zinc: 0, fasteners: 0, welds: 0, other: 0, total: 0, areaM2: 0, weldLength: 0, holeCount: 0, slotCount: 0, items: [], warn: [] /* 重さを 0 にした部品（サイズが読めない・長さが正しくない） */ };
  for (const pt of parts) {
    const q = pt.qty || 1; let row = { ...pt, qty: q };
    if (pt.kind === 'member' || pt.kind === 'plate' || pt.kind === 'pipe') { const w = memberWeight(pt); if (!w) { out.warn.push({ name: pt.name || '', spec: String(pt.spec ?? ''), reason: 'spec' }); continue; } if (w.badLength) out.warn.push({ name: pt.name || '', spec: String(pt.spec ?? ''), reason: 'length' }); row.each = w.total; row.mass = KG(w.total * q); out.steelGross += w.gross * q; out.steelNet += w.net * q; out.zinc += w.zinc * q; out.areaM2 += w.areaM2 * q; out.holeCount += w.holeCount * q; out.slotCount += w.slotCount * q; row.detail = w; }
    else if (pt.kind === 'weld') { const w = weldWeight({ type: pt.weldType || 'fillet', size: pt.size, length: pt.length, sides: pt.sides || 1 }); row.each = w.mass; row.mass = KG(w.mass * q); out.welds += w.mass * q; out.weldLength += w.length * q; }
    else if (['bolt', 'ubolt', 'anchor', 'rod', 'nut', 'washer'].includes(pt.kind)) { const w = fastenerWeight(pt.kind, pt.M || 'M12', pt.L || pt.od || 40, 1); row.each = w.mass; row.mass = KG(w.mass * q); out.fasteners += w.mass * q; }
    else if (pt.mass != null) { row.each = pt.mass; row.mass = KG(pt.mass * q); if (pt.nonSteel) { out.other += pt.mass * q; } else if (pt.kind === 'custom' && pt.custom !== 'can') { const z = customZinc(pt); out.steelGross += pt.mass * q; out.steelNet += pt.mass * q; out.zinc += z * q; out.areaM2 += (pt.areaM2 || 0) * q; row.mass = KG((pt.mass + z) * q); row.each = KG(pt.mass + z); } else out.fasteners += pt.mass * q; }
    out.items.push(row);
  }
  out.total = KG(out.steelNet + out.zinc + out.fasteners + out.welds + out.other); for (const k of ['steelGross', 'steelNet', 'zinc', 'fasteners', 'welds', 'other']) out[k] = KG(out[k]); out.areaM2 = Math.round(out.areaM2 * 1000) / 1000;
  return out;
}
