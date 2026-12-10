// 定尺の拾い（鋼材の段取り）の画面: 鋼材ごとの必要な定尺の本数と、1 本ごとの切り方。カット幅・捨て代・定尺は、この画面で直して案件に残す。
import { h, modal, csv, download, toast, fmt } from './common.js';
import { stockSettings, stockPieces, stockPlan, stockTable, cutTable, STOCK_HEAD, CUT_HEAD, STOCK_LENGTHS, STOCK_DEFAULTS } from '../bim/stock.js';
import { namingOf } from '../core/naming.js';
import { downloadPdf, loadXLSX } from './pdfgen.js';

let cssDone = false;
function ensureCss() { if (cssDone) return; cssDone = true; const st = document.createElement('style'); st.textContent = `
.stk-head{display:flex;gap:16px;align-items:center;flex-wrap:wrap;padding:8px 12px;background:#fff;border:1px solid var(--line-faint,#e5e2d8);border-radius:6px;margin-bottom:8px}
.stk-head .kv{display:flex;flex-direction:column;font-size:12px}.stk-head .kv b{font-size:15px}.stk-head .spacer{flex:1}
.stk-set{display:flex;gap:14px;align-items:center;flex-wrap:wrap;font-size:12.5px;margin:0 0 8px;padding:6px 12px;background:#faf8f1;border:1px solid var(--line-faint,#e5e2d8);border-radius:6px}
.stk-set label{display:inline-flex;gap:6px;align-items:center}.stk-set input{width:74px;padding:3px 6px;border:1px solid var(--line,#cfccc0);border-radius:4px;font:inherit;text-align:right}
.stk-note{font-size:12px;color:var(--mute,#6b6a63);margin:4px 0 8px}
.stk-wrap{max-height:58vh;overflow:auto;border:1px solid var(--line-faint,#e5e2d8);border-radius:6px;background:#fff}
.stk-g{border-top:1px solid var(--line-faint,#eceae2);padding:8px 12px}.stk-g:first-child{border-top:0}
.stk-g-top{display:flex;gap:14px;align-items:center;flex-wrap:wrap;font-size:12.5px}
.stk-g-top .nm{font-weight:600;font-size:13.5px;min-width:200px}.stk-g-top .big{font-size:16px;font-weight:700}
.stk-g-top input{width:78px;padding:2px 6px;border:1px solid var(--line,#cfccc0);border-radius:4px;font:inherit;text-align:right}
.stk-tag{display:inline-block;padding:1px 7px;border-radius:10px;font-size:11px;background:#e8f5e9;color:#1b5e20}.stk-tag.warn{background:#fff3cd;color:#7a5b00}.stk-tag.bad{background:#fde2e1;color:#9b1c1c}
.stk-pat{display:flex;gap:8px;align-items:center;margin-top:6px;font-size:12px}
.stk-pat .n{width:52px;text-align:right;font-variant-numeric:tabular-nums;flex:none}
.stk-bar{flex:1;display:flex;height:22px;border:1px solid #9aa0a6;border-radius:3px;overflow:hidden;background:repeating-linear-gradient(45deg,#f1efe7,#f1efe7 4px,#e2dfd3 4px,#e2dfd3 8px);min-width:200px}
.stk-bar span{display:flex;align-items:center;justify-content:center;background:#cfe3f7;border-right:2px solid #1f2937;font-size:11px;white-space:nowrap;overflow:hidden;font-variant-numeric:tabular-nums}
.stk-bar span:nth-child(even){background:#dcebd4}
.stk-pat .rem{width:92px;flex:none;color:var(--mute,#6b6a63);font-variant-numeric:tabular-nums}
.stk-over{margin-top:6px;font-size:12px;color:#9b1c1c}
`; document.head.appendChild(st); }

export function stockData(app) { const settings = stockSettings(app.project); const entries = app.model.instances.map(inst => { let parts = []; try { parts = app.instanceParts(inst); } catch (e) { console.warn('stock', e); } return { inst, parts }; }); const pieces = stockPieces(entries, { rules: namingOf(app.project), sets: settings.sets }); return { settings, pieces, plan: stockPlan(pieces, settings) }; }
function saveSettings(app, patch) { const cur = app.project.stock || {}; app.project.stock = { ...cur, ...patch, lens: { ...(cur.lens || {}), ...(patch.lens || {}) }, bySpec: { ...(cur.bySpec || {}), ...(patch.bySpec || {}) } }; app.scheduleAutosave?.(); }
const fileBase = app => `${app.project?.name || 'ANGLEX'}_定尺の拾い`;
const condRows = plan => [['カット幅 mm', plan.kerf], ['定尺 1 本の捨て代 mm', plan.trim], ['製作セット数', plan.sets], ['残材として残す長さ mm 以上', plan.minRemnant]];
export function exportStockCSV(app) { const { plan } = stockData(app); download(fileBase(app) + '.csv', csv([STOCK_HEAD, ...stockTable(plan), [], ['条件'], ...condRows(plan), [], CUT_HEAD, ...cutTable(plan)]), 'text/csv'); toast('定尺の拾い（CSV）を書き出しました', 'ok'); }
export async function exportStockXLSX(app) { try { const XLSX = await loadXLSX(); const { plan } = stockData(app); const wb = XLSX.utils.book_new(); const t = plan.totals; const ws1 = XLSX.utils.aoa_to_sheet([STOCK_HEAD, ...stockTable(plan), ['合計', '', '', '', t.pieces, t.cutTotal, t.bars, t.yield, '', '', t.buyMass, '']]); ws1['!cols'] = [14, 22, 8, 9, 8, 14, 12, 10, 12, 18, 11, 34].map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, ws1, '必要な定尺'); const ws2 = XLSX.utils.aoa_to_sheet([CUT_HEAD, ...cutTable(plan)]); ws2['!cols'] = [14, 22, 8, 9, 10, 7, 9, 10, 20, 9].map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, ws2, '切断表'); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['条件', '値'], ...condRows(plan), ['注', '定尺は初期値がサンプルです。仕入先の定尺に合わせてください']]), '条件'); XLSX.writeFile(wb, fileBase(app) + '.xlsx'); toast('定尺の拾い（Excel）を書き出しました', 'ok'); } catch (e) { console.warn(e); toast('Excel を書き出せませんでした。CSV をお使いください', 'bad'); } }
export function stockDoc(app) { const { plan } = stockData(app); const t = plan.totals; const f1 = v => (Math.round(v * 10) / 10).toFixed(1);
  const secs = [{ heading: '必要な定尺の本数', table: { cols: [{ label: '鋼材', w: 13 }, { label: 'サイズ', w: 22 }, { label: '材質', w: 8 }, { label: '定尺 mm', w: 9, align: 'right' }, { label: '部材数', w: 7, align: 'right' }, { label: '切る長さ mm', w: 11, align: 'right' }, { label: '必要 本', w: 8, align: 'right' }, { label: '歩留まり %', w: 9, align: 'right' }, { label: '残り合計 mm', w: 10, align: 'right' }, { label: '買う重さ kg', w: 10, align: 'right' }, { label: '備考', w: 26 }], rows: plan.groups.map(g => [g.kindName, g.name, g.material, g.stock, g.count, g.cutTotal, g.barCount, f1(g.yield), Math.round(g.remnantTotal), f1(g.buyMass), [g.optimal ? '' : `下限 ${g.lower} 本`, g.over.length ? `入らない ${g.over.length} 本` : ''].filter(Boolean).join(' ')]), totals: [['定尺の合計', `${t.bars} 本`, true], ['買う重さ', `${f1(t.buyMass)} kg`], ['部材の正味', `${f1(t.netMass)} kg`], ['歩留まり', `${f1(t.yield)} %`]] } }];
  for (const g of plan.groups) { if (!g.bars.length && !g.over.length) continue; secs.push({ heading: `${g.kindName} ${g.name}${g.material ? '（' + g.material + '）' : ''}　定尺 ${g.stock} mm × ${g.barCount} 本`, table: { cols: [{ label: '本数', w: 7, align: 'right' }, { label: '切り方（長さ mm。左から順に切る）', w: 70 }, { label: '残り mm', w: 10, align: 'right' }, { label: '定尺の番号', w: 16 }], rows: [...g.patterns.map(p => [`${p.count}`, p.lens.join(' + '), `${Math.round(p.remnant)}`, p.bars.join(', ')]), ...g.over.map(o => ['—', `定尺に入らない: ${o.len}（${o.mark} ${o.part}）`, '', ''])] } }); }
  secs.push({ text: `条件: カット幅 ${plan.kerf} mm、定尺 1 本の捨て代 ${plan.trim} mm、製作セット数 ${plan.sets}。切るたびにカット幅を足して数えています（最後の 1 本が定尺の端で終わるときは、その切断を数えません）。斜め切りの部材は、長い側の長さで数えています。板（PL）は入れていません。定尺の初期値はサンプルです。` });
  return { title: '定尺の拾い（鋼材の段取り）', subtitle: app.project?.name || '', landscape: true, footer: 'ANGLEX 定尺の拾い', meta: [['作成', new Date().toLocaleDateString('ja-JP')], ['鋼材の種類', `${t.groups}`], ['部材数', `${t.pieces}`], ['定尺の合計', `${t.bars} 本`]], sections: secs }; }
export async function exportStockPDF(app) { try { await downloadPdf(fileBase(app) + '.pdf', stockDoc(app)); toast('定尺の拾い（PDF）を書き出しました', 'ok'); } catch (e) { console.warn(e); toast('PDF を書き出せませんでした', 'bad'); } }

export function openStock(app) {
  ensureCss(); if (document.querySelector('.modal.stockplan')) return null; const shut = new Set();
  const body = h('div', { class: 'stk' }); const dl = h('datalist', { id: 'stkLens' }, ...STOCK_LENGTHS.map(v => h('option', { value: v })));
  const numIn = (key, val, { min = 0, step = 1 } = {}) => h('input', { type: 'number', min, step, value: val, 'data-stk': key, onChange: e => { const v = Math.max(min, +e.target.value || 0); saveSettings(app, { [key]: v }); render(); } });
  const render = () => { const sc = body.querySelector('.stk-wrap')?.scrollTop || 0; body.innerHTML = ''; const { settings, plan } = stockData(app); const t = plan.totals;
    body.append(dl, h('div', { class: 'stk-head' }, h('div', { class: 'kv' }, h('span', {}, '必要な定尺'), h('b', { 'data-stk': 'bars' }, `${t.bars} 本`)), h('div', { class: 'kv' }, h('span', {}, '鋼材の種類'), h('b', {}, `${t.groups}`)), h('div', { class: 'kv' }, h('span', {}, '部材数'), h('b', { 'data-stk': 'pieces' }, `${t.pieces}`)), h('div', { class: 'kv' }, h('span', {}, '買う重さ'), h('span', {}, fmt.kg(t.buyMass))), h('div', { class: 'kv' }, h('span', {}, '部材の正味'), h('span', {}, fmt.kg(t.netMass))), h('div', { class: 'kv' }, h('span', {}, '歩留まり'), h('span', { 'data-stk': 'yield' }, `${t.yield.toFixed(1)} %`)), h('div', { class: 'spacer' }),
      h('button', { class: 'btn primary', 'data-act': 'stk-pdf', onClick: () => exportStockPDF(app) }, 'PDF'), h('button', { class: 'btn', 'data-act': 'stk-xlsx', onClick: () => exportStockXLSX(app) }, 'Excel'), h('button', { class: 'btn', 'data-act': 'stk-csv', onClick: () => exportStockCSV(app) }, 'CSV')));
    body.append(h('div', { class: 'stk-set' }, h('label', {}, 'カット幅 mm', numIn('kerf', settings.kerf, { step: 0.5 })), h('label', {}, '定尺 1 本の捨て代 mm', numIn('trim', settings.trim)), h('label', {}, '製作セット数', numIn('sets', settings.sets, { min: 1 })), h('label', {}, '残材として残す長さ mm 以上', numIn('minRemnant', settings.minRemnant, { step: 50 })), h('button', { class: 'btn sm', 'data-act': 'stk-reset', onClick: () => { app.project.stock = null; app.scheduleAutosave?.(); render(); toast('定尺の条件を初期値に戻しました', 'ok'); } }, '初期値に戻す')));
    body.append(h('div', { class: 'stk-note' }, '切るたびにカット幅を足して数えます。定尺の欄は、鋼材ごとに直せます（初期値はサンプル。仕入先の定尺に合わせてください）。板（PL）は入れていません。'));
    if (!plan.groups.length) { body.append(h('div', { class: 'stk-note' }, '定尺から切り出す鋼材がまだありません。形鋼・平鋼・角形鋼管・吊ボルトを使う金具を置くと、ここに並びます。')); return; }
    const wrap = h('div', { class: 'stk-wrap' });
    for (const g of plan.groups) { const isOpen = !shut.has(g.key);
      const top = h('div', { class: 'stk-g-top' }, h('span', { class: 'nm' }, `${g.kindName} ${g.name}`, g.material ? h('span', { class: 'muted' }, ` ${g.material}`) : null), h('label', {}, '定尺 ', h('input', { type: 'number', min: 100, step: 100, list: 'stkLens', value: g.stock, 'data-stk-len': g.key, onChange: e => { const v = Math.round(+e.target.value || 0); if (v >= 100) { saveSettings(app, { bySpec: { [g.key]: v } }); render(); } } }), ' mm'), h('span', {}, `部材 ${g.count} 本・合計 ${(g.cutTotal / 1000).toFixed(2)} m`), h('span', { class: 'big', 'data-stk-bars': g.key }, `${g.barCount} 本`), h('span', {}, `歩留まり ${g.yield.toFixed(1)} %`), h('span', {}, `買う重さ ${fmt.kg(g.buyMass)}`),
        g.optimal ? h('span', { class: 'stk-tag', title: '長さの合計から決まる下限の本数と同じです' }, 'これ以上は減らせない') : h('span', { class: 'stk-tag warn', title: '長さの合計だけで見た下限です。実際にこの本数で切れるとは限りません' }, `下限 ${g.lower} 本`), g.over.length ? h('span', { class: 'stk-tag bad' }, `定尺に入らない ${g.over.length} 本`) : null, h('span', { class: 'spacer', style: { flex: 1 } }), h('button', { class: 'btn sm', 'data-stk-toggle': g.key, onClick: () => { if (isOpen) shut.add(g.key); else shut.delete(g.key); render(); } }, isOpen ? '切り方を閉じる' : '切り方を見る'));
      const box = h('div', { class: 'stk-g', 'data-stk-group': g.key }, top);
      if (isOpen) { for (const p of g.patterns) box.append(h('div', { class: 'stk-pat' }, h('span', { class: 'n' }, `× ${p.count} 本`), h('div', { class: 'stk-bar', title: p.lens.join(' + ') + `　残り ${p.remnant}` }, ...p.lens.map(l => h('span', { style: { width: (l / g.stock * 100) + '%' } }, `${l}`))), h('span', { class: 'rem' }, `残り ${Math.round(p.remnant)} mm`))); }
      if (g.over.length) box.append(h('div', { class: 'stk-over' }, `この定尺に入らない部材: ${g.over.map(o => `${o.len} mm（${o.mark} ${o.part}）`).join('、')}。定尺を長くするか、継ぎ手を決めてください。`));
      wrap.append(box); }
    body.append(wrap); wrap.scrollTop = sc; };
  render(); return modal({ title: '定尺の拾い（鋼材の段取り）', wide: true, body, cls: 'stockplan' });
}
export { STOCK_DEFAULTS };
