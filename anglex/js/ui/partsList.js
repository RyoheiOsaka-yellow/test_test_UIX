// 部材一覧表（価格を出さない画面）: 商品名・サイズ・数量・重量。金額の列は、どの役割で開いても出さない。
import { h, modal, table, csv, download, toast, fmt } from './common.js';
import { partListRows, partListTotals, partListTable, PARTLIST_HEAD } from '../bim/partlist.js';
import { namingOf } from '../core/naming.js';
import { downloadPdf, loadXLSX } from './pdfgen.js';
import { CATALOG } from '../data/catalog.js';
import { jointPartsOf } from '../bim/model.js';

let cssDone = false;
function ensureCss() { if (cssDone) return; cssDone = true; const st = document.createElement('style'); st.textContent = `
.plist-head{display:flex;gap:16px;align-items:center;flex-wrap:wrap;padding:8px 12px;background:#fff;border:1px solid var(--line-faint,#e5e2d8);border-radius:6px;margin-bottom:10px}
.plist-head .kv{display:flex;flex-direction:column;font-size:12px}.plist-head .kv b{font-size:15px}
.plist-head .spacer{flex:1}
.plist-note{font-size:12px;color:var(--mute,#6b6a63);margin:6px 0 8px}
.plist-wrap{max-height:56vh;overflow:auto;border:1px solid var(--line-faint,#e5e2d8);border-radius:6px;background:#fff}
.plist-wrap table{width:100%;border-collapse:collapse;font-size:12.5px}
.plist-wrap th{position:sticky;top:0;background:#f3f1ea;text-align:left;padding:5px 8px;white-space:nowrap}
.plist-wrap td{padding:4px 8px;border-top:1px solid var(--line-faint,#eceae2);white-space:nowrap}
.plist-wrap td.num,.plist-wrap th.num{text-align:right;font-variant-numeric:tabular-nums}
.plist-wrap tr.grp td{background:#faf8f1;font-weight:600}
.plist-wrap td.marks{white-space:normal;color:var(--mute,#6b6a63);max-width:260px}
.plist-seg{display:inline-flex;border:1px solid var(--line,#cfccc0);border-radius:6px;overflow:hidden}
.plist-seg button{border:0;background:#fff;padding:4px 10px;font-size:12px;cursor:pointer}.plist-seg button.on{background:#1f2937;color:#fff}
`; document.head.appendChild(st); }

// カタログから置いた金具は、製品 1 つを 1 行にする（商品名とサイズは製品の表から）
function productOf(type) { const pid = type?.params?.__pid; if (!pid) return null; const p = (CATALOG.products || []).find(x => x.pid === pid); const skuId = type.params.__sku; const sku = p?.skus?.find?.(s => s.sku === skuId) || null; const size = sku ? (sku.dims?.['サイズ'] || sku.dims?.['管径称'] || sku.dims?.['管径称(VP)'] || sku.dims?.['サイズ呼称'] || sku.sku || '') : ''; const nm = p?.name || String(type.name || '').replace(/\s+\S*$/, ''); return { name: nm, size: String(size || String(type.name || '').replace(nm, '').trim()), material: p?.material || '', finish: p?.finish || '' }; }

export function partsListData(app, { by = 'all' } = {}) {
  const entries = app.model.instances.map(inst => { const type = app.model.getType(inst.typeId); let parts = []; try { parts = app.instanceParts(inst); } catch (e) { console.warn('partsList', e); } return { inst, type, parts, product: productOf(type) }; });
  /* 金具どうしをつなぐ接合ボルトも手配に要る */ for (const pt of jointPartsOf(app.model)) entries.push({ inst: { mark: pt.mark || '接合' }, type: null, parts: [pt], product: null });
  const rows = partListRows(entries, { by, rules: namingOf(app.project) }); return { rows, totals: partListTotals(rows), by };
}
const fileBase = app => `${app.project?.name || 'ANGLEX'}_部材一覧表`;
const outRows = rows => partListTable(rows);
export function exportPartsListCSV(app, by = 'all') { const { rows, totals } = partsListData(app, { by }); download(fileBase(app) + '.csv', csv([PARTLIST_HEAD, ...outRows(rows), ['', '', '合計', '', '', '', totals.qty, '', '', totals.mass, '']]), 'text/csv'); toast('部材一覧表（CSV）を書き出しました', 'ok'); }
export async function exportPartsListXLSX(app, by = 'all') { try { const XLSX = await loadXLSX(); const { rows, totals } = partsListData(app, { by }); const n = rows.length + 1; const aoa = [PARTLIST_HEAD, ...outRows(rows).map((r, i) => { const k = i + 2; const c = [...r]; /* 数式は「数量 × 単重」が画面の重量とぴったり合う行だけ（単重は丸めた値なので、合わない行は重量の値をそのまま書く）。数式のセルは数値型 + 計算済みの値つき */ if (typeof r[9] === 'number' && typeof r[6] === 'number' && typeof r[8] === 'number' && Math.abs(r[6] * r[8] - r[9]) < 1e-9) c[9] = { t: 'n', f: `G${k}*I${k}`, v: r[9] }; return c; }), ['', '', '合計', '', '', '', { t: 'n', f: `SUM(G2:G${n})`, v: totals.qty }, '', '', { t: 'n', f: `SUM(J2:J${n})`, v: totals.mass }, '']]; const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = [5, 9, 20, 26, 9, 14, 7, 6, 10, 10, 30].map(w => ({ wch: w })); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '部材一覧表'); XLSX.writeFile(wb, fileBase(app) + '.xlsx'); toast('部材一覧表（Excel）を書き出しました', 'ok'); } catch (e) { console.warn(e); toast('Excel を書き出せませんでした。CSV をお使いください', 'bad'); } }
export function partsListDoc(app, by = 'all') { const { rows, totals } = partsListData(app, { by }); const f3 = v => (Math.round(v * 1000) / 1000).toFixed(3); const f2 = v => (Math.round(v * 100) / 100).toFixed(2);
  return { title: '部材一覧表', subtitle: app.project?.name || '', landscape: true, footer: 'ANGLEX 部材一覧表（金額は載せていません）', meta: [['作成', new Date().toLocaleDateString('ja-JP')], ['行数', `${rows.length} 行`], ['数量の合計', `${totals.qty}`], ['重量の合計', `${f2(totals.mass)} kg`]],
    sections: [{ heading: by === 'mark' ? '金具（符号）ごと' : '同じものをまとめた一覧', table: { cols: [{ label: 'No.', w: 5 }, { label: '区分', w: 8 }, { label: '商品名', w: 20 }, { label: 'サイズ', w: 28 }, { label: '材質', w: 9 }, { label: '仕上げ', w: 14 }, { label: '数量', w: 7, align: 'right' }, { label: '単位', w: 6 }, { label: '単重 kg', w: 10, align: 'right' }, { label: '重量 kg', w: 10, align: 'right' }, { label: '使う金具', w: 24 }], rows: rows.map(r => [r.no, r.cat, r.name, r.size, r.material, r.finish, r.qty, r.unit, f3(r.each), f3(r.mass), r.marks]), totals: [['鋼材', `${f2(totals.steel)} kg`], ['金具', `${f2(totals.goods)} kg`], ['ボルト類', `${f2(totals.fasteners)} kg`], ['重量の合計', `${f2(totals.mass)} kg`, true]] } },
      { text: '重量は、鋼材は単位質量 × 長さから穴と切欠きを引き、めっきの付着量を足した値。ボルト類は呼び寸法からの計算値。溶接の溶着金属は含めていません。' }] }; }
export async function exportPartsListPDF(app, by = 'all') { try { await downloadPdf(fileBase(app) + '.pdf', partsListDoc(app, by)); toast('部材一覧表（PDF）を書き出しました', 'ok'); } catch (e) { console.warn(e); toast('PDF を書き出せませんでした', 'bad'); } }

export function openPartsList(app) {
  ensureCss(); if (document.querySelector('.modal.partslist')) return null; let by = 'all';
  const body = h('div', { class: 'plist' }); const render = () => { body.innerHTML = ''; const { rows, totals } = partsListData(app, { by });
    const seg = h('span', { class: 'plist-seg' }, ...[['all', '同じものをまとめる'], ['mark', '金具ごと']].map(([k, l]) => h('button', { class: by === k ? 'on' : '', 'data-by': k, onClick: () => { by = k; render(); } }, l)));
    body.append(h('div', { class: 'plist-head' }, h('div', { class: 'kv' }, h('span', {}, '行数'), h('b', { 'data-pl': 'lines' }, `${rows.length}`)), h('div', { class: 'kv' }, h('span', {}, '数量の合計'), h('b', { 'data-pl': 'qty' }, `${totals.qty}`)), h('div', { class: 'kv' }, h('span', {}, '重量の合計'), h('b', { 'data-pl': 'mass' }, fmt.kg(totals.mass))), h('div', { class: 'kv' }, h('span', {}, '鋼材'), h('span', {}, fmt.kg(totals.steel))), h('div', { class: 'kv' }, h('span', {}, '金具'), h('span', {}, fmt.kg(totals.goods))), h('div', { class: 'kv' }, h('span', {}, 'ボルト類'), h('span', {}, fmt.kg(totals.fasteners))), h('div', { class: 'spacer' }), seg,
      h('button', { class: 'btn primary', 'data-act': 'pl-pdf', onClick: () => exportPartsListPDF(app, by) }, 'PDF'), h('button', { class: 'btn', 'data-act': 'pl-xlsx', onClick: () => exportPartsListXLSX(app, by) }, 'Excel'), h('button', { class: 'btn', 'data-act': 'pl-csv', onClick: () => exportPartsListCSV(app, by) }, 'CSV')));
    body.append(h('div', { class: 'plist-note' }, 'この表には金額を載せません。現場や加工の担当へ、そのまま渡せます。溶接は部材ではないので入れていません。'));
    if (!rows.length) { body.append(h('div', { class: 'plist-note' }, '部材がまだありません。3D に部材を置くと、ここに並びます。')); return; }
    const tb = h('tbody'); let last = null; for (const r of rows) { if (by === 'mark' && r.group !== last) { last = r.group; const sub = rows.filter(x => x.group === r.group); tb.append(h('tr', { class: 'grp' }, h('td', { colspan: 11 }, `${r.group}（${sub.length} 行・${fmt.kg(sub.reduce((a, x) => a + x.mass, 0))}）`))); }
      tb.append(h('tr', { 'data-cat': r.cat }, h('td', { class: 'num' }, r.no), h('td', {}, r.cat), h('td', {}, r.name), h('td', {}, r.size), h('td', {}, r.material), h('td', {}, r.finish), h('td', { class: 'num' }, r.qty), h('td', {}, r.unit), h('td', { class: 'num' }, r.each.toFixed(3)), h('td', { class: 'num' }, r.mass.toFixed(3)), h('td', { class: 'marks' }, r.marks))); }
    body.append(h('div', { class: 'plist-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ...PARTLIST_HEAD.map((x, i) => h('th', { class: [0, 6, 8, 9].includes(i) ? 'num' : '' }, x)))), tb))); };
  render(); return modal({ title: '部材一覧表（金額なし）', wide: true, body, cls: 'partslist' });
}
