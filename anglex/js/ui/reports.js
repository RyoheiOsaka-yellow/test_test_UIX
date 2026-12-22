// 帳票: 見積書 / 重量計算書 / 加工指示書 / 集計表 を CSV・XLSX（数式入り）・PDF（日本語埋込）で書き出す
import { toast, download, csv, fmt } from './common.js';
import { fabSections } from './fab.js';
import { downloadPdf, loadXLSX } from './pdfgen.js';
import * as WF from '../core/workflow.js';
import { lineSpec, namingOf } from '../core/naming.js';
import { summarize, memberWeight, effMaterial } from '../bim/weight.js';
import { partsOfInstance } from '../bim/model.js';
import { parseSpec, sectionProps, cutsLabel } from '../geo/profiles.js';
import { buildSchedules } from './schedules.js';
import { GALV } from '../data/sections.js';
import { partLabel } from './labels.js';
import { jointPartsOf } from '../bim/model.js';
import { holeShort } from '../bim/workinst.js';
const r2 = v => Math.round((v || 0) * 100) / 100, r3 = v => Math.round((v || 0) * 1000) / 1000;

// ---------- 重量計算書（部品単位の根拠つき） ----------
export function weightRows(app) {
  const rows = []; const groups = app.model.instances.map(inst => { const t = app.model.getType(inst.typeId); return { inst, t, parts: app.instanceParts ? app.instanceParts(inst) : app.model.familyOf(inst).parts(app.model.resolved(inst), { inst, model: app.model }) }; });
  /* 金具どうしの接合（接合ボルト・溶接）も、総質量と同じように入れる */ for (const pt of jointPartsOf(app.model)) groups.push({ inst: { mark: pt.mark || '接合' }, t: { name: '接合' }, parts: [pt] });
  for (const { inst, t, parts } of groups) {
    for (const pt of parts) { if (pt.ref) continue; const q = pt.qty || 1;
      if (['member', 'plate', 'pipe'].includes(pt.kind)) { const w = memberWeight(pt); if (!w) continue; const sp = sectionProps(w.profile); rows.push({ mark: inst.mark, type: t.name, part: pt.name + (pt.cuts ? `（${cutsLabel(pt.cuts)}）` : ''), kind: '鋼材', spec: w.profile.label, material: effMaterial(pt), finish: pt.finish, unitMass: r3(sp.w), length: Math.round(w.length), qty: q, gross: r3(w.gross), holes: w.holeCount + w.slotCount, holeDeduct: r3(w.holeDeduct), areaM2: r3(w.areaM2), gpm2: GALV[pt.finish] ?? (pt.finish?.startsWith('HDZ') ? 550 : 0), zinc: r3(w.zinc), each: r3(w.total), total: r3(w.total * q), source: w.source }); }
      else if (pt.kind === 'weld') { const s = summarize([pt]); rows.push({ mark: inst.mark, type: t.name, part: (pt.group || '溶接') + ' ' + (pt.weldType === 'butt' ? '突合せ' : '隅肉'), kind: '溶接', spec: `▷${pt.size}`, material: '溶着金属', finish: '', unitMass: r3(s.welds / Math.max(1, pt.length) * 1000), length: Math.round(pt.length), qty: q, gross: r3(s.welds), holes: 0, holeDeduct: 0, areaM2: 0, gpm2: 0, zinc: 0, each: r3(s.welds), total: r3(s.welds * q), source: 's²/2×L×1.1×ρ' }); }
      else if (['bolt', 'ubolt', 'anchor', 'rod', 'nut', 'washer', 'custom'].includes(pt.kind)) { const s = summarize([{ ...pt, qty: 1 }]); const e = s.total; rows.push({ mark: inst.mark, type: t.name, part: pt.name, kind: pt.kind === 'custom' ? '加工品' : 'ボルト類', spec: pt.M || pt.spec || '', material: pt.finish === 'SUS304' ? 'SUS304' : 'SS400', finish: pt.finish || 'EZ', unitMass: r3(e), length: pt.L || '', qty: q, gross: r3(e), holes: 0, holeDeduct: 0, areaM2: r3(pt.areaM2 || 0), gpm2: 0, zinc: 0, each: r3(e), total: r3(e * q), source: 'JIS B 1180 寸法から算出' }); } } }
  return rows;
}
const WCOLS = [['mark', '符号'], ['type', 'タイプ'], ['part', '部品'], ['kind', '区分'], ['spec', '仕様'], ['material', '材質'], ['finish', '仕上げ'], ['unitMass', '単位質量 kg/m(個)'], ['length', '長さ mm'], ['qty', '数量'], ['gross', '生材 kg'], ['holes', '穴数'], ['holeDeduct', '穴控除 kg'], ['areaM2', '表面積 m²'], ['gpm2', 'めっき g/m²'], ['zinc', 'めっき kg'], ['each', '単品質量 kg'], ['total', '合計 kg'], ['source', '根拠']];
export function exportWeightCSV(app) { const rows = weightRows(app); download(`${app.project.name}_重量計算書.csv`, csv([WCOLS.map(c => c[1]), ...rows.map(r => WCOLS.map(c => r[c[0]]))]), 'text/csv'); toast('重量計算書 CSV を書き出しました', 'ok'); }
export async function exportWeightXLSX(app) {
  const XLSX = await loadXLSX(); const rows = weightRows(app); const wb = XLSX.utils.book_new();
  // 数式入り: 生材 = 単位質量×長さ/1000（鋼材）、合計 = 単品×数量、末尾に SUM。
  // 数式は「画面と同じ数になる行」だけに置く（斜め切り・切欠き・材質違い・端数の丸めで合わない行は、計算済みの値をそのまま書く）。数式のセルは数値型 + 計算済みの値つき
  const nearHalf = x => Math.abs((Math.abs(x) * 1000) % 1 - 0.5) < 1e-3; const fx3 = (expr, calc, v) => (fin(v) != null && fin(calc) != null && !nearHalf(calc) && r3(calc) === v ? { t: 'n', f: `ROUND(${expr},3)`, v } : v); const sumCol = (L, k) => ({ t: 'n', f: `SUM(${L}2:${L}${rows.length + 1})`, v: r3(rows.reduce((a, r) => a + (fin(r[k]) ?? 0), 0)) });
  const aoa = [WCOLS.map(c => c[1])]; rows.forEach((r, i) => { const n = i + 2; aoa.push([r.mark, r.type, r.part, r.kind, r.spec, r.material, r.finish, r.unitMass, r.length, r.qty, r.kind === '鋼材' && String(r.spec).indexOf('PL') !== 0 ? fx3(`H${n}*I${n}/1000`, r.unitMass * r.length / 1000, r.gross) : r.gross, r.holes, r.holeDeduct, r.areaM2, r.gpm2, fx3(`N${n}*O${n}/1000`, r.areaM2 * r.gpm2 / 1000, r.zinc), fx3(`K${n}-M${n}+P${n}`, r.gross - r.holeDeduct + r.zinc, r.each), fx3(`Q${n}*J${n}`, r.each * r.qty, r.total), r.source]); });
  if (rows.length) aoa.push(['合計', '', '', '', '', '', '', '', '', sumCol('J', 'qty'), sumCol('K', 'gross'), sumCol('L', 'holes'), sumCol('M', 'holeDeduct'), sumCol('N', 'areaM2'), '', sumCol('P', 'zinc'), '', sumCol('R', 'total'), '']);
  const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = WCOLS.map(c => ({ wch: ['part', 'type', 'source'].includes(c[0]) ? 26 : 12 })); XLSX.utils.book_append_sheet(wb, ws, '重量計算書');
  const S = buildSchedules(app); const sheets = { '部材集計': [['鋼材仕様', '材質', '仕上げ', '本数', '総長 mm', '質量 kg', '穴数', '符号'], ...S.members.map(m => [m.spec, m.material, m.finish, m.count, Math.round(m.length), r3(m.mass), m.holes, m.marks])], 'ボルト類集計': [['種類', 'サイズ', '長さ/呼び', '数量', '質量 kg', '工場/現場'], ...S.bolts.map(b => [b.kind, b.size, b.len, b.count, r3(b.mass), b.site])], '溶接集計': [['種類', '脚長', '溶接長 mm', '溶着金属 kg', '箇所'], ...S.welds.map(w => [w.type, w.size, Math.round(w.length), r3(w.mass), w.count])], '穴集計': [['穴', '用途', '数量'], ...S.holes.map(o => [o.hole, o.use, o.count])], '仕上げ面積': [['仕上げ', '表面積 m²', '質量 kg'], ...S.finishes.map(f => [f.finish, r3(f.areaM2), r3(f.mass)])], 'インスタンス一覧': [['符号', 'タイプ', 'ファミリ', 'レベル', '状態', '質量 kg', '位置'], ...S.insts.map(i => [i.mark, i.type, i.family, i.level, i.status, r3(i.mass), i.pos])] };
  for (const [n, a] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a), n);
  XLSX.writeFile(wb, `${app.project.name}_重量計算書.xlsx`); toast('重量計算書 XLSX（数式入り）を書き出しました', 'ok');
}
export async function exportWeightPDF(app) {
  const rows = weightRows(app); const S = buildSchedules(app); const sum = S.sum; const t = toast('PDF 生成中（日本語フォント読込）…', 'info', 20000);
  try { await downloadPdf(`${app.project.name}_重量計算書.pdf`, { title: '重量計算書', subtitle: app.project.name, landscape: true, meta: [['プロジェクト', app.project.name], ['作成', new Date().toLocaleDateString('ja-JP')], ['作成者', app.user().name + '（' + app.user().company + '）'], ['計算根拠', 'JIS G 3192/3452 単位質量、穴控除、JIS H 8641 めっき付着量、溶着金属 s²/2×L×1.1']],
      sections: [{ heading: '総括', kv: [['総質量', fmt.kg(sum.total)], ['鋼材（生材）', fmt.kg(sum.steelGross)], ['鋼材（穴控除後）', fmt.kg(sum.steelNet)], ['めっき付着', fmt.kg(sum.zinc)], ['ボルト類', fmt.kg(sum.fasteners)], ['溶着金属', fmt.kg(sum.welds)], ['表面積', fmt.m2(sum.areaM2)], ['溶接長', Math.round(sum.weldLength) + ' mm'], ['穴 / 長穴', `${sum.holeCount} / ${sum.slotCount}`]] },
        { heading: '部材集計', table: { cols: [{ label: '鋼材仕様', w: 30 }, { label: '材質', w: 12 }, { label: '仕上げ', w: 12 }, { label: '本数', w: 8, align: 'right' }, { label: '総長 mm', w: 12, align: 'right' }, { label: '質量 kg', w: 12, align: 'right' }, { label: '穴', w: 7, align: 'right' }, { label: '符号', w: 30 }], rows: S.members.map(m => [m.spec, m.material, m.finish, m.count, Math.round(m.length), r3(m.mass), m.holes, m.marks]) } },
        { heading: '部品別 重量計算', table: { cols: [{ label: '符号', w: 9 }, { label: '部品', w: 20 }, { label: '仕様', w: 20 }, { label: '仕上げ', w: 9 }, { label: '単位質量', w: 10, align: 'right' }, { label: '長さ', w: 9, align: 'right' }, { label: '数', w: 5, align: 'right' }, { label: '生材', w: 9, align: 'right' }, { label: '穴控除', w: 9, align: 'right' }, { label: '面積m²', w: 9, align: 'right' }, { label: 'めっき', w: 9, align: 'right' }, { label: '単品kg', w: 9, align: 'right' }, { label: '合計kg', w: 9, align: 'right' }, { label: '根拠', w: 16 }], rows: rows.map(r => [r.mark, r.part, r.spec, r.finish, r.unitMass, r.length, r.qty, r.gross, r.holeDeduct, r.areaM2, r.zinc, r.each, r.total, r.source]), totals: [['総質量', fmt.kg(sum.total), true]] } },
        { heading: 'ボルト類・溶接', table: { cols: [{ label: '種類', w: 20 }, { label: 'サイズ', w: 12 }, { label: '長さ/呼び', w: 14 }, { label: '数量', w: 8, align: 'right' }, { label: '質量 kg', w: 10, align: 'right' }, { label: '工場/現場', w: 10 }], rows: [...S.bolts.map(b => [b.kind, b.size, b.len, b.count, r3(b.mass), b.site]), ...S.welds.map(w => [w.type + '溶接', '▷' + w.size, Math.round(w.length) + ' mm', w.count, r3(w.mass), '工場'])] } }], footer: 'ANGLEX 重量計算書' }); t.remove(); toast('重量計算書 PDF を書き出しました', 'ok'); } catch (e) { t.remove(); console.error(e); toast('PDF を作れませんでした: ' + e.message, 'bad', 6000); }
}
// ---------- 見積書 ----------
// 金額は役割ごとに出す: A=全部 / B=A社提示単価から先 / C=自分が答えた工場単価だけ（未回答は空欄。A社の基準原価で埋めない）。
// 数でない値（伏せた見積・未回答）は null にして、帳票には空欄か「未回答」で出す（NaN を出さない）
const fin = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export function rolePrices(l, role) {
  const qty = fin(l.qty) ?? 0;
  if (role === 'C') { const f = fin(l.factoryCost); return { factory: f, aPrice: null, bPrice: null, unitPrice: f, amount: f == null ? null : f * qty }; }
  let p = null; try { p = WF.linePrices(l); } catch { } p = p || {};
  const aPrice = fin(p.aPrice) ?? fin(l.aPrice); /* 伏せた見積（B社へ渡った写し）は l.aPrice だけが残る */
  const bPrice = fin(p.bPrice) ?? (aPrice == null ? null : Math.round(aPrice * (1 + (fin(l.bMarginPct) || 0) / 100)));
  return { factory: role === 'A' ? fin(p.factory) : null, aPrice, bPrice, unitPrice: bPrice, amount: bPrice == null ? null : bPrice * qty };
}
export function estimateRows(app, est, role = app.role()) { const A = role === 'A', C = role === 'C'; return (est.lines || []).map(l => { const p = rolePrices(l, role); const mass = fin(l.mass), qty = fin(l.qty) ?? 0; return { no: l.no, desc: l.desc, spec: lineSpec(l, namingOf(app.project)), marks: (l.marks || []).join(' '), qty: l.qty, unit: l.unit, mass: mass == null ? null : r2(mass), massTotal: mass == null ? null : r2(mass * qty), baseCost: A ? fin(l.baseCost) : null, factoryCost: A || C ? fin(l.factoryCost) : null, adopted: A ? p.factory : null, aMarginPct: A ? fin(l.aMarginPct) : null, aPrice: C ? null : p.aPrice, bMarginPct: C ? null : fin(l.bMarginPct), bPrice: C ? null : p.bPrice, unitPrice: p.unitPrice, amount: p.amount, leadDays: A || C ? l.leadDays : null, breakdown: A ? l.breakdown : null }; }); }
// 明細の合計（税別）・消費税・未回答の行数。画面の合計と同じ丸め（消費税 = 四捨五入）
function rowsTotal(rows) { const sub = rows.reduce((s, r) => s + (r.amount ?? 0), 0); const tax = Math.round(sub * 0.1); return { sub, tax, total: sub + tax, open: rows.filter(r => r.amount == null).length, mass: r2(rows.reduce((s, r) => s + (r.massTotal ?? 0), 0)) }; }
// 監査ログは役割が見てよい行だけ: 金額の編集は自分が見てよい項目だけ、他社どうしの受け渡しは経路だけ（本文は出さない）
const AUDIT_SEE = { B: ['lines.bMarginPct', 'lines.bNote', 'lines.qty', 'lines.desc'], C: ['lines.factoryCost', 'lines.leadDays', 'lines.cNote', 'lines.accepted', 'lines.qty', 'lines.desc'] };
export function auditForRole(est, role) {
  const list = est.audit || []; if (role === 'A') return list; const ok = AUDIT_SEE[role] || []; const me = WF.ROLES[role]?.name || '\u0000';
  return list.filter(a => a.action !== 'edit' || ok.includes(a.field) || (role === 'B' && String(a.field || '').startsWith('meta')))
    .map(a => { if (a.action === 'edit' || a.org === role) return a; const note = String(a.note || ''); if (a.action === 'handoff') { const [route] = note.split('：'); return route.includes(me) ? a : { ...a, note: route }; } if (a.action === 'reject') return { ...a, note: '差戻し' }; return a; });
}
export function exportEstimateCSV(app, est) { const role = app.role(); const rows = estimateRows(app, est, role); const cols = role === 'A' ? ['no', 'desc', 'spec', 'marks', 'qty', 'unit', 'mass', 'massTotal', 'baseCost', 'factoryCost', 'aPrice', 'bMarginPct', 'bPrice', 'amount'] : role === 'B' ? ['no', 'desc', 'spec', 'marks', 'qty', 'unit', 'mass', 'aPrice', 'bMarginPct', 'bPrice', 'amount'] : ['no', 'desc', 'spec', 'marks', 'qty', 'unit', 'mass', 'factoryCost', 'leadDays', 'amount']; const L = { no: 'No', desc: '品名', spec: '仕様', marks: '符号', qty: '数量', unit: '単位', mass: '単品質量kg', massTotal: '質量計kg', baseCost: 'A社基準原価', factoryCost: 'C社工場単価', aPrice: 'A社提示単価', bMarginPct: 'B社利益率%', bPrice: '販売単価', amount: '金額', leadDays: '納期日' }; download(`${est.no}_見積.csv`, csv([cols.map(c => L[c]), ...rows.map(r => cols.map(c => r[c]))]), 'text/csv'); toast('見積 CSV を書き出しました', 'ok'); }
export async function exportEstimateXLSX(app, est) {
  const XLSX = await loadXLSX(); const role = app.role(); const rows = estimateRows(app, est, role); const wb = XLSX.utils.book_new();
  const head = role === 'A' ? ['No', '品名', '仕様', '符号', '数量', '単位', '単品質量kg', 'A社基準原価', 'C社工場単価', '採用原価', 'A社マージン%', 'A社提示単価', 'B社利益率%', '販売単価', '金額'] : role === 'B' ? ['No', '品名', '仕様', '符号', '数量', '単位', '単品質量kg', 'A社提示単価', 'B社利益率%', '販売単価', '金額'] : ['No', '品名', '仕様', '符号', '数量', '単位', '単品質量kg', 'C社工場単価', '納期日', '金額'];
  // 数式のセルは「数値型 + 計算済みの値」を必ず持たせる（値なし・文字型だと、開いた直後や別ソフトで空欄や文字になる）。値が出せない行は数式を置かず空欄
  const fx = (f, v) => (fin(v) == null ? '' : { t: 'n', f, v }); const nv = v => fin(v) ?? '';
  const aoa = [head]; rows.forEach((r, i) => { const n = i + 2;
    if (role === 'A') aoa.push([r.no, r.desc, r.spec, r.marks, r.qty, r.unit, nv(r.mass), nv(r.baseCost), nv(r.factoryCost), fx(`IF(I${n}="",H${n},I${n})`, r.adopted), nv(r.aMarginPct), fx(`ROUND(J${n}*(1+K${n}/100),0)`, r.aPrice), nv(r.bMarginPct), fx(`ROUND(L${n}*(1+M${n}/100),0)`, r.bPrice), fx(`N${n}*E${n}`, r.amount)]);
    else if (role === 'B') aoa.push([r.no, r.desc, r.spec, r.marks, r.qty, r.unit, nv(r.mass), nv(r.aPrice), nv(r.bMarginPct), fx(`ROUND(H${n}*(1+I${n}/100),0)`, r.bPrice), fx(`J${n}*E${n}`, r.amount)]);
    else aoa.push([r.no, r.desc, r.spec, r.marks, r.qty, r.unit, nv(r.mass), nv(r.factoryCost), r.leadDays ?? '', fx(`H${n}*E${n}`, r.amount)]); });
  const RT = rowsTotal(rows); const blanks = Array(head.length - 2).fill('');
  const last = rows.length + 1; const amtCol = String.fromCharCode(64 + head.length); aoa.push([]); aoa.push(['小計（税別）', ...blanks, fx(`SUM(${amtCol}2:${amtCol}${last})`, RT.sub)]); aoa.push(['消費税 10%', ...blanks, fx(`ROUND(${amtCol}${last + 2}*0.1,0)`, RT.tax)]); aoa.push(['合計（税込）', ...blanks, fx(`${amtCol}${last + 2}+${amtCol}${last + 3}`, RT.total)]);
  if (role === 'C' && RT.open) aoa.push([`未回答 ${RT.open} 行（工場単価が空欄の行は合計に入っていません）`]);
  const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = head.map(h => ({ wch: h === '品名' || h === '仕様' ? 30 : 13 })); XLSX.utils.book_append_sheet(wb, ws, '見積明細');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['項目', '値'], ['見積No', est.no], ['改訂', est.revision], ['件名', est.projectName], ['状態', WF.STATUS[est.status]], ['担当段階', WF.ROLES[est.currentOrg].name], ['顧客', est.meta.customer || ''], ['納入', est.meta.site || ''], ['条件', est.meta.terms || ''], ['有効期限', est.meta.validity || ''], ['総質量 kg', RT.mass]]), '表紙');
  /* 原価内訳（材料・加工・管理費・利益）は A社だけ。B社・C社のファイルには入れない */
  if (role === 'A') XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['No', '品名', '材料', '切断', '穴', '溶接', '曲げ', '組立', '表面処理', 'ボルト類', '外注管理費', '管理費', '利益', '計（基準原価）'], ...est.lines.map(l => [l.no, l.desc, ...(l.breakdown ? [...['material', 'cut', 'hole', 'weld', 'bend', 'assembly', 'finish', 'fasteners', 'outsource', 'overhead', 'profit'].map(k => l.breakdown[k] ?? 0), ['material', 'cut', 'hole', 'weld', 'bend', 'assembly', 'finish', 'fasteners', 'outsource', 'overhead', 'profit'].reduce((s, k) => s + (+l.breakdown[k] || 0), 0)] : [])])]), '原価内訳');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['日時', '会社', '担当', '操作', '項目', '前', '後', '備考'], ...auditForRole(est, role).map(a => [a.at, a.org, a.who, a.action, a.field || '', a.before ?? '', a.after ?? '', a.note || ''])]), '監査ログ');
  XLSX.writeFile(wb, `${est.no}_見積.xlsx`); toast('見積 XLSX（数式入り）を書き出しました', 'ok');
}
export async function exportEstimatePDF(app, est) {
  const role = app.role(); const rows = estimateRows(app, est, role); const RT = rowsTotal(rows); const total = RT.sub; const tax = RT.tax; const T = { mass: RT.mass };
  /* 金額が出せない行: C社は「未回答」、ほかは「—」。全行が未回答なら合計も「未回答」（¥0 と書かない） */
  const blank = role === 'C' ? '未回答' : '—'; const money = v => (fin(v) == null ? blank : Math.round(v).toLocaleString('ja-JP')); const sum = v => (rows.length && RT.open === rows.length ? blank : fmt.yen(v));
  const t = toast('PDF 生成中（日本語フォント読込）…', 'info', 20000);
  try { await downloadPdf(`${est.no}_御見積書.pdf`, { title: role === 'C' ? '加工見積依頼書' : '御 見 積 書', subtitle: `${est.no}  Rev.${est.revision}`, meta: [['件名', est.projectName], ['御中', est.meta.customer || '　'], ['納入場所', est.meta.site || '—'], ['納期', est.meta.deliveryDate || '別途打合せ'], ['条件', est.meta.terms || ''], ['有効期限', est.meta.validity || ''], ['発行', app.user().company + '　' + app.user().name], ['発行日', new Date().toLocaleDateString('ja-JP')]],
      sections: [{ kv: [['御見積金額（税込）', sum(total + tax)], ['税抜', sum(total)], ['消費税 10%', sum(tax)], ['総質量', fmt.kg(T.mass)], ...(RT.open && RT.open < rows.length ? [[role === 'C' ? '未回答の行' : '金額のない行', `${RT.open} 行（合計に入っていません）`]] : [])] },
        { heading: '明細', table: { cols: [{ label: 'No', w: 5, align: 'right' }, { label: '品名 / 仕様', w: 40 }, { label: '符号', w: 16 }, { label: '数量', w: 8, align: 'right' }, { label: '単位', w: 6 }, { label: '質量 kg', w: 10, align: 'right' }, { label: '単価', w: 12, align: 'right' }, { label: '金額', w: 14, align: 'right' }], rows: rows.map(r => [r.no, (r.desc ?? '') + '\n' + (r.spec ?? ''), r.marks, r.qty, r.unit, r.massTotal ?? '', money(r.unitPrice), money(r.amount)]), totals: [['小計（税別）', sum(total)], ['消費税', sum(tax)], ['合計（税込）', sum(total + tax), true]] } },
        { heading: '備考', text: est.meta.notes || '溶融亜鉛めっき仕上げ。アンカー・現場溶接は別途。図面に記載のない加工指示は ANGLEX による推論値（要判断項目は打合せにて確定）。' },
        est.snapshot3d ? { heading: '3D モデル', image: { dataUrl: est.snapshot3d, w: 320 } } : null, ...reviewSections(app, est)].filter(Boolean), footer: 'ANGLEX 見積書' }); t.remove(); toast('見積書 PDF を書き出しました', 'ok'); } catch (e) { t.remove(); console.error(e); toast('PDF を作れませんでした: ' + e.message, 'bad', 6000); }
}
// 確認リストのセクション（見積書・加工指示書）: 受け渡し時の要約（reviewSummary）か、A社なら今の状態
export function reviewSections(app, est) { const rs = est?.reviewSummary || (app.role() === 'A' && app.reviewSummary ? { ...app.reviewSummary(), at: new Date().toISOString(), by: app.user().name } : null); const pinSec = pl => pl && pl.length ? [{ heading: `コメント　未解決 ${pl.filter(p => p.status !== 'done').length} / 解決 ${pl.filter(p => p.status === 'done').length}`, text: '図面と 3D の位置に付けたやり取り。未解決のものは加工前に確認してください', table: { cols: [{ label: '番号', w: 6 }, { label: '状態', w: 8 }, { label: '場所', w: 18 }, { label: '内容', w: 36 }, { label: '作成者', w: 14 }, { label: '最後の返信', w: 28 }], rows: pl.map(p => [p.n, p.status === 'done' ? '解決' : '未解決', p.where, p.text, `${p.by}${p.org ? '（' + p.org + '）' : ''}`, p.last || '—']) } }] : []; if (!rs) return []; if (!rs.items.length) return pinSec(rs.pinList); const ST = { ok: '✓ 確認済', fixed: '対応済', open: '未確認' }; const KIND = { weld: '溶接', hole: '穴', anchor: 'アンカー', ubolt: 'Uボルト', rod: '吊ボルト', finish: '仕上げ', origin: '図面根拠', risk: 'リスク' };
  return [{ heading: `確認リスト（A社）　確認済 ✓ ${rs.ok} / 対応済 ${rs.fixed} / 未確認 ${rs.open}`, text: `${rs.by || ''} ${rs.at ? new Date(rs.at).toLocaleString('ja-JP') : ''}。人が確認すべき箇所（溶接・穴・アンカー・図面根拠）の状態。未確認の項目は加工前に要確認`, table: { cols: [{ label: '部材', w: 10 }, { label: '種類', w: 10 }, { label: '項目', w: 44 }, { label: '状態', w: 10 }, { label: '確認者', w: 12 }, { label: '日時', w: 14 }], rows: rs.items.map(it => [it.mark, KIND[it.kind] || it.kind, it.label, ST[it.status] || it.status, it.by || '—', it.at ? new Date(it.at).toLocaleDateString('ja-JP') : '—']) } }, ...pinSec(rs.pinList)]; }
// ---------- 加工指示書 PDF ----------
// 分解図セクション（画像＋バルーン＋部品表）: 加工指示書・単体 PDF で共用
// 組立順: ベース → 柱 → 梁・腕 → ブレース → 配管・U ボルト → ボルト類 → アンカー（現場）
const SEQ = [['base', /ベース|base/i], ['column', /柱|column|縦材|ポール/], ['beam', /梁|beam|腕|横材|アーム|arm/], ['brace', /方杖|ブレース|斜材|brace/], ['ubolt', /U ?ボルト|ubolt|配管/], ['bolt', /ボルト|ナット|座金|bolt|nut|washer/], ['anchor', /アンカー|anchor/]];
export function assemblySeq(pt) { const txt = `${pt.group || ''} ${pt.name || ''} ${pt.role || ''} ${pt.kind}`; if (pt.kind === 'anchor') return 7; if (pt.kind === 'ubolt') return 5; if (['bolt', 'nut', 'washer', 'rod'].includes(pt.kind)) return 6; for (let i = 0; i < SEQ.length; i++) if (SEQ[i][1].test(txt)) return i + 1; return 4; }
export function explodedSections(app, inst, { heading = null } = {}) {
  const parts = app.instanceParts(inst); const real = parts.filter(x => !x.ref && x.kind !== 'weld'); const many = real.length > 40;
  const secs = []; let ex = null; try { ex = app.screenshotExploded ? (many ? app.screenshotExploded(inst.id, 0.55, 1200, 800) : app.screenshotExploded(inst.id)) : null; } catch (e) { console.warn('exploded shot', e); }
  const welds = parts.filter(x => x.kind === 'weld'); const sum = summarize(real);
  if (heading) secs.push({ heading });
  secs.push({ text: `分解図 — 番号は部品表の No に対応。溶接 ${welds.length} 本（総長 ${Math.round(welds.reduce((a, w) => a + w.length, 0))} mm）は分解図では非表示。` });
  if (ex) secs.push({ image: { dataUrl: ex.url, w: many ? 800 : 360, iw: ex.w, ih: ex.h, balloons: ex.balloons } });
  const rows = real.map((pt, i) => { const w = sum.items.find(x => x.name === pt.name && x.kind === pt.kind && x.spec === pt.spec && x.pl?.pos?.join() === pt.pl?.pos?.join()) || sum.items.find(x => x.name === pt.name && x.kind === pt.kind); return [String(i + 1), partLabel(pt),pt.spec ? (parseSpec(pt.spec)?.label || pt.spec) : (pt.M || pt.custom || ''), pt.length ? String(Math.round(pt.length)) : '', w?.mass != null ? w.mass.toFixed(2) : '', (pt.holes || []).map(hh => `${hh.face}: z${Math.round(hh.z * 10) / 10} s${Math.round(hh.s * 10) / 10} ${holeShort(hh)}`).join('\n') || '—', pt.finish || '']; });
  rows.forEach((r, i) => r.push(String(assemblySeq(real[i]))));
  secs.push({ table: { cols: [{ label: 'No', w: 4, align: 'right' }, { label: '部品', w: 15 }, { label: '仕様', w: 15 }, { label: '長さ', w: 7, align: 'right' }, { label: '質量 kg', w: 8, align: 'right' }, { label: '穴（面: 長さ方向 z / 幅方向 s / 径）', w: 33 }, { label: '仕上げ', w: 8 }, { label: '組立順', w: 6, align: 'right' }], rows } });
  return secs;
}
// 現場向け組立図: 分解図 + 組立順（工程）表 + 現場作業（現場溶接・アンカー・U ボルト）の注記
export function assemblySections(app, inst) {
  const parts = app.instanceParts(inst); const real = parts.filter(x => !x.ref && x.kind !== 'weld'); const welds = parts.filter(x => x.kind === 'weld'); const secs = explodedSections(app, inst).filter(sc => !sc.table);
  const steps = [[1, 'ベースを据える', 'ベースプレートをレベル・通り芯に合わせて仮置き'], [2, '柱を立てる', '柱をベースに溶接（工場溶接済みなら省略）'], [3, '梁・腕を取り付ける', '梁（腕）を柱に合わせ、レベルを確認'], [4, 'ブレースを付ける', '方杖・斜材で振れ止め'], [5, '配管を載せ U ボルトで固定', 'U ボルトは保温厚を見込んだ径。ナットは仮締め → 本締め'], [6, 'ボルト類を本締め', 'トルク管理。座金・ばね座金の向き'], [7, 'アンカーで固定', '現場施工。埋込深さ・母材を確認']];
  const used = new Set(real.map(assemblySeq)); const rows = steps.filter(st => used.has(st[0])).map(st => [String(st[0]), st[1], real.filter(x => assemblySeq(x) === st[0]).map(x => `${partLabel(x)}${x.M ? ' ' + x.M : ''}`).filter((v, i, a) => a.indexOf(v) === i).join('、'), st[2]]);
  secs.push({ heading: '組立順（工程）' }, { table: { cols: [{ label: '順', w: 4, align: 'right' }, { label: '工程', w: 18 }, { label: '部品', w: 42 }, { label: '要点', w: 36 }], rows } });
  const site = [...welds.filter(w => w.site).map(w => `現場溶接 ${w.weldType === 'butt' ? '突合せ' : '隅肉'} ▷${w.size} L=${Math.round(w.length)} mm（${w.group || ''}）`), ...real.filter(x => x.kind === 'anchor').map(x => `アンカー ${x.M}（${x.group || ''}）現場施工`), ...real.filter(x => x.site).map(x => `現場: ${partLabel(x)}`)];
  secs.push({ heading: '現場作業' }, { text: site.length ? site.map(x => '・' + x).join('\n') : '現場作業はありません（全て工場組立）' });
  return secs;
}
export async function exportAssemblyPDF(app, inst) {
  const t = toast('組立図 PDF 生成中…', 'info', 20000); try { const type = app.model.getType(inst.typeId); const p = app.model.resolved(inst);
    await downloadPdf(`${inst.mark}_組立図.pdf`, { title: `組立図（現場向け）  ${inst.mark}  ${type.name}`, subtitle: app.project.name, meta: [['作成', new Date().toLocaleDateString('ja-JP')], ['ファミリ', app.model.familyOf(inst).name], ['仕様', [p.spec || p.colSpec || '', p.L ? 'L=' + p.L : '', p.W ? 'W=' + p.W : '', p.H ? 'H=' + p.H : '', p.finish || ''].filter(Boolean).join(' ')], ['保温厚', p.insul ? p.insul + ' mm' : 'なし']], sections: assemblySections(app, inst), footer: 'ANGLEX 組立図' });
    t.remove(); toast('組立図 PDF を書き出しました', 'ok'); } catch (e) { t.remove(); console.error(e); toast('PDF を作れませんでした: ' + e.message, 'bad', 6000); }
}
export async function exportExplodedPDF(app, inst) {
  const t = toast('分解図 PDF 生成中…', 'info', 20000); try { const type = app.model.getType(inst.typeId); const p = app.model.resolved(inst);
    await downloadPdf(`${inst.mark}_分解図.pdf`, { title: `分解図  ${inst.mark}  ${type.name}`, subtitle: app.project.name, meta: [['作成', new Date().toLocaleDateString('ja-JP')], ['ファミリ', app.model.familyOf(inst).name], ['状態', { confirmed: '確定', inferred: '推論', review: '要判断' }[inst.status] || inst.status], ['仕様', [p.spec || p.colSpec || '', p.L ? 'L=' + p.L : '', p.W ? 'W=' + p.W : '', p.H ? 'H=' + p.H : '', p.finish || ''].filter(Boolean).join(' ')]], sections: explodedSections(app, inst), footer: 'ANGLEX 分解図' });
    t.remove(); toast('分解図 PDF を書き出しました', 'ok'); } catch (e) { t.remove(); console.error(e); toast('PDF を作れませんでした: ' + e.message, 'bad', 6000); }
}
export async function exportWorkOrderPDF(app, est) {
  const t = toast('加工指示書 PDF 生成中…', 'info', 30000); const sections = [];
  try { for (const l of est.lines) { if (l.id === 'ln_joints') continue; /* 行の符号から金具を選ぶ（同じタイプでも加工が違えば別の行。古い見積には typeId がない） */ const inst = app.model.instances.find(i => (l.marks || []).includes(i.mark) && (!l.typeId || i.typeId === l.typeId)) || (l.typeId ? app.model.instances.find(i => i.typeId === l.typeId) : null); if (!inst) continue; const fam = app.model.familyOf(inst); const p = app.model.resolved(inst); const parts = partsOfInstance(app.model, inst).filter(x => !x.ref); const s = summarize(parts); const shot = app.screenshotInstance ? app.screenshotInstance(inst.id) : null;
      const welds = {}; for (const x of parts.filter(x => x.kind === 'weld')) { const k = `${x.group || ''}|${x.weldType}|${x.size}`; (welds[k] ||= { g: x.group, t: x.weldType, s: x.size, L: 0, n: 0 }); welds[k].L += x.length; welds[k].n++; } const fast = {}; for (const x of parts.filter(x => ['bolt', 'ubolt', 'anchor', 'rod', 'nut'].includes(x.kind))) { (fast[x.name] ||= { n: 0, site: x.site }); fast[x.name].n += x.qty || 1; }
      sections.push({ heading: `${l.desc}　${l.marks.join(' ')}　数量 ${l.qty} ${l.unit}`, kv: [['ファミリ', fam.name], ['パラメータ', Object.entries(p).filter(([k]) => !k.startsWith('__')).map(([k, v]) => `${k}=${v}`).join('  ')], ['質量', `${s.total} kg（鋼材 ${s.steelNet} / めっき ${s.zinc} / ボルト ${s.fasteners} / 溶接 ${s.welds}）`], ['穴', `丸穴 ${s.holeCount} / 長穴 ${s.slotCount}`], ['溶接', Object.values(welds).map(x => `${x.g || ''} ${x.t === 'butt' ? '突合せ' : '隅肉'} ▷${x.s} L=${Math.round(x.L)}（${x.n}箇所）`).join(' / ') || '—'], ['ボルト類', Object.entries(fast).map(([k, v]) => `${k} ×${v.n}${v.site ? '（現場）' : ''}`).join(' / ') || '—']] });
      if (shot) sections.push({ image: { dataUrl: shot, w: 300 } });
      sections.push(...explodedSections(app, inst)); }
    for (const inst of app.model.instances) sections.push(...await fabSections(app, inst)); /* 部材ごとに足した加工（穴・切欠き・面取りなど）の展開図と一覧 */
    sections.push(...reviewSections(app, est));
    await downloadPdf(`${est.no}_加工指示書.pdf`, { title: '加工指示書', subtitle: `${est.no}  ${est.projectName}`, meta: [['作成', new Date().toLocaleDateString('ja-JP')], ['溶接記号', 'JIS Z 3021'], ['穴位置', '各面の端部基準（z: 長さ方向, s: 幅方向）'], ['仕上げ', '記載の通り']], sections, footer: 'ANGLEX 加工指示書' }); t.remove(); toast('加工指示書 PDF を書き出しました', 'ok'); } catch (e) { t.remove(); console.error(e); toast('PDF を作れませんでした: ' + e.message, 'bad', 6000); }
}
