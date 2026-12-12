// 単価表（自社工場・外注工場の 2 種類）。同じモデルを両方の単価で積算して、差を見ながら選べる。
import { h, modal, toast, fmt, holdFocus } from './common.js';
import { DEFAULT_RATES } from '../bim/cost.js';
import { RATE_SETS, ratesOf, activeSet, defaultSub, compareSets, SUB_DEFAULT } from '../core/ratesets.js';

const CSS = `
.rs-tabs{display:flex;gap:0;margin-bottom:10px}.rs-tabs button{flex:1;padding:8px 10px;border:1px solid var(--line,#d8d5cc);background:var(--panel,#fff);font:inherit;font-weight:600;cursor:pointer;color:inherit}
.rs-tabs button:first-child{border-radius:8px 0 0 8px}.rs-tabs button:last-child{border-radius:0 8px 8px 0;border-left:none}
.rs-tabs button.on{background:var(--accent,#c8642a);border-color:var(--accent,#c8642a);color:#fff}
.rs-cmp{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:8px 0 12px}
.rs-cmp div{border:1px solid var(--line,#d8d5cc);border-radius:8px;padding:6px 10px;font-size:12px}.rs-cmp b{display:block;font-size:17px}.rs-cmp .use{border-color:var(--accent,#c8642a);box-shadow:0 0 0 2px rgba(200,100,42,.18)}
.rs-note{font-size:12px;color:var(--muted,#777);margin:4px 0 10px;line-height:1.6}
.rs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:4px 14px}
.rs-grid label{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px}.rs-grid input{width:96px;text-align:right}
.rs-grid label.diff span{font-weight:700}.rs-grid label.diff input{border-color:var(--accent,#c8642a)}
.rs-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--line,#d8d5cc);border-radius:9px;background:var(--panel,#fff);margin:8px 0;font-size:12.5px}
.rs-bar .seg{display:inline-flex}.rs-bar .seg button{padding:5px 12px;border:1px solid var(--line,#d8d5cc);background:none;font:inherit;font-weight:600;cursor:pointer;color:inherit}
.rs-bar .seg button:first-child{border-radius:7px 0 0 7px}.rs-bar .seg button:last-child{border-radius:0 7px 7px 0;border-left:none}.rs-bar .seg button.on{background:var(--accent,#c8642a);border-color:var(--accent,#c8642a);color:#fff}
.rs-bar .sum{margin-left:auto;display:flex;gap:12px;flex-wrap:wrap}.rs-bar .sum b{font-variant-numeric:tabular-nums}
.rs-pick{display:inline-flex;gap:2px;margin-top:3px}.rs-pick button{font:inherit;font-size:11px;min-height:24px;padding:1px 6px;border:1px solid var(--line,#d8d5cc);background:none;border-radius:5px;cursor:pointer;color:inherit;white-space:nowrap}.rs-pick button.on{background:var(--accent,#c8642a);border-color:var(--accent,#c8642a);color:#fff}.rs-pick button:disabled{cursor:default;opacity:.75}
`;
let cssDone = false; const css = () => { if (cssDone) return; cssDone = true; document.head.appendChild(h('style', { id: 'rateSetsCss' }, CSS)); };
const FIELDS = [['steel.SS400', '鋼材 SS400 ¥/kg'], ['steel.SUS304', 'SUS304 ¥/kg'], ['steel.SGP', 'SGP ¥/kg'], ['scrapFactor', '歩留まり係数'], ['cut.small', '切断 小 ¥/回'], ['cut.medium', '切断 中'], ['cut.large', '切断 大'], ['hole.d13', '穴 φ≤13 ¥/個'], ['hole.d20', '穴 φ≤20'], ['hole.d30', '穴 φ≤30'], ['hole.slot', '長穴'], ['weldPer100mm.6', '隅肉 ▷6 ¥/100mm'], ['weldPer100mm.8', '隅肉 ▷8'], ['bend', '曲げ ¥/回'], ['assemblyPerPart', '組立 ¥/部品'], ['galvPerKg', '溶融亜鉛めっき ¥/kg'], ['galvMin', 'めっき最低料金'], ['paintPerM2', '塗装（錆止め）¥/m²'], ['outsourcePct', '外注の管理費 %'], ['overheadPct', '一般管理費 %'], ['profitPct', '利益 %'], ['minOrder', '最低受注金額']];
const get = (R, k) => k.split('.').reduce((o, x) => o?.[x], R); const set = (R, k, v) => { const ks = k.split('.'); const o = ks.slice(0, -1).reduce((o, x) => (o[x] ||= {}), R); o[ks[ks.length - 1]] = v; };
const clone = o => JSON.parse(JSON.stringify(o));
// 単価（原価のもと）を見られる・変えられるのは設計の役割だけ
const mayRates = (app, what) => app.mayEdit ? app.mayEdit(what) : app.role() === 'A';
export function setActive(app, kind) { if (!mayRates(app, '単価の種類の切り替え')) return false; app.project.rateSet = kind === 'sub' ? 'sub' : null; app.scheduleAutosave?.(); app.updateStatus?.(); app.refreshProps?.(); app.shell?.onModelChange?.(); return true; }

// 単価表の画面: 自社・外注のタブ、いま使う方、モデルの合計の比較
export function openRatesDialog(app) {
  if (!mayRates(app, '単価表を見る・直す操作')) return null; /* 単価は原価のもと。販売・加工工場の役割には見せない */
  css(); const canEdit = app.role() === 'A'; const R = { own: clone(ratesOf(app.project, 'own')), sub: clone(ratesOf(app.project, 'sub')) }; let tab = activeSet(app.project); let use = tab; const body = h('div', { id: 'rateSets' });
  // 値を入れるたびに作り直す。打っていた欄（Tab・クリックで移った先の欄）へフォーカスを戻す
  const render = () => { const back = holdFocus(body); try { renderNow(); } finally { back(); } };
  const renderNow = () => { body.innerHTML = ''; let cmp = null; try { if (app.model.instances.length) cmp = compareSets(app.model, { rates: R.own, ratesSub: R.sub }); } catch (e) { console.warn('compare', e); }
    body.append(h('div', { class: 'rs-tabs' }, ...['own', 'sub'].map(k => h('button', { class: tab === k ? 'on' : '', 'data-set': k, onClick: () => { tab = k; render(); } }, RATE_SETS[k].name + ' の単価'))),
      h('div', { class: 'rs-note' }, tab === 'own' ? '自社の工場で作るときの単価です。' : `外注の工場に出すときの単価です。初期値は、自社の表の加工の単価を ${Math.round((SUB_DEFAULT.processFactor - 1) * 100)}% 増し、外注の管理費 ${SUB_DEFAULT.outsourcePct}% を足したサンプルの値です。実際の値に直してください。`, ' 太字の欄は、もう一方の表と値が違うところです。'),
      cmp ? h('div', { class: 'rs-cmp' }, h('div', { class: use === 'own' ? 'use' : '' }, '自社工場で作ると', h('b', {}, fmt.yen(cmp.own.subtotal))), h('div', { class: use === 'sub' ? 'use' : '' }, '外注工場に出すと', h('b', {}, fmt.yen(cmp.sub.subtotal))), h('div', {}, '差（外注 − 自社）', h('b', {}, (cmp.diff >= 0 ? '+' : '−') + fmt.yen(Math.abs(cmp.diff)).replace('¥', '¥') + `（${cmp.pct >= 0 ? '+' : ''}${cmp.pct}%）`))) : h('div', { class: 'rs-note' }, '部材を置くと、ここに自社・外注それぞれの合計が出ます。'),
      h('div', { class: 'rs-grid' }, ...FIELDS.map(([k, l]) => { const other = get(R[tab === 'own' ? 'sub' : 'own'], k) ?? 0; const v = get(R[tab], k) ?? 0; return h('label', { class: other !== v ? 'diff' : '' }, h('span', {}, l), h('input', { type: 'number', step: 'any', value: v, disabled: !canEdit, 'data-k': k, min: 0, onChange: e => { const s = String(e.target.value).trim(); const n = +s; /* 空・数でない・マイナスは入れない（元の値へ戻す） */ if (s === '' || !Number.isFinite(n) || n < 0) { e.target.value = v; toast(`「${l}」は 0 以上の数で入れてください。元の値に戻しました`, 'warn'); return; } if (k === 'scrapFactor' && n < 1) { e.target.value = v; toast('歩留まり係数は 1 以上で入れてください（1 = 端材なし）。元の値に戻しました', 'warn'); return; } set(R[tab], k, n); render(); } })); })),
      h('div', { class: 'rs-bar', style: { marginTop: '12px' } }, h('span', {}, 'この案件で、いま使う単価:'), h('span', { class: 'seg' }, ...['own', 'sub'].map(k => h('button', { class: use === k ? 'on' : '', 'data-use': k, disabled: !canEdit, onClick: () => { use = k; render(); } }, RATE_SETS[k].name))), h('span', { class: 'muted small' }, '見積を作ると、どちらの単価で出したかが見積に残ります。明細ごとに切り替えることもできます。')));
  }; render();
  const m = modal({ title: '単価表（自社工場・外注工場）', wide: true, cls: 'ratesets', body, footer: [
    h('button', { class: 'btn', disabled: !canEdit, title: '外注の表を、いまの自社の表から作り直す', onClick: () => { R.sub = defaultSub(R.own); tab = 'sub'; render(); toast('外注の表を、自社の表から作り直しました（まだ保存していません）', 'info'); } }, '外注を自社から作り直す'),
    h('button', { class: 'btn', disabled: !canEdit, onClick: () => { app.project.rates = null; app.project.ratesSub = null; app.project.rateSet = null; m.close(); app.refreshProps?.(); app.scheduleAutosave?.(); app.shell?.onModelChange?.(); toast('既定の単価表に戻しました', 'ok'); } }, '既定に戻す'),
    h('button', { class: 'btn primary', disabled: !canEdit, 'data-act': 'apply', onClick: () => { const same = JSON.stringify(R.own) === JSON.stringify(DEFAULT_RATES); app.project.rates = same ? null : R.own; app.project.ratesSub = JSON.stringify(R.sub) === JSON.stringify(defaultSub(R.own)) ? null : R.sub; app.project.rateSet = use === 'sub' ? 'sub' : null; m.close(); app.refreshProps?.(); app.scheduleAutosave?.(); app.updateStatus?.(); app.shell?.onModelChange?.(); toast(`単価表を更新しました（いま使う単価: ${RATE_SETS[use].name}）`, 'ok'); } }, '適用')] });
  return m;
}
// 見積や積算の欄に置く切り替えの帯。モデルの合計を自社・外注の両方で出す
export function rateSetBar(app, { onChange = null, compact = false } = {}) {
  css(); const use = activeSet(app.project);
  // 設計以外の役割には、単価の切り替えも金額も出さない（空の入れ物だけ返す。呼び出し側の並びは変えない）
  if (app.role() !== 'A') return h('div', { class: 'rs-bar', id: 'rateSetBar', hidden: true, style: { display: 'none' } });
  let cmp = null; try { if (app.model.instances.length) cmp = compareSets(app.model, app.project); } catch (e) { console.warn('compare', e); }
  return h('div', { class: 'rs-bar', id: 'rateSetBar' }, h('span', {}, '単価:'), h('span', { class: 'seg' }, ...['own', 'sub'].map(k => h('button', { class: use === k ? 'on' : '', 'data-use': k, onClick: () => { if (setActive(app, k)) onChange?.(k); } }, RATE_SETS[k].name))),
    compact ? null : h('button', { class: 'btn sm', onClick: () => openRatesDialog(app) }, '単価表を開く'),
    cmp ? h('span', { class: 'sum' }, h('span', {}, '自社 ', h('b', { 'data-sum': 'own' }, fmt.yen(cmp.own.subtotal))), h('span', {}, '外注 ', h('b', { 'data-sum': 'sub' }, fmt.yen(cmp.sub.subtotal))), h('span', { class: cmp.diff > 0 ? 'warn' : 'ok' }, `差 ${cmp.diff >= 0 ? '+' : '−'}${fmt.yen(Math.abs(cmp.diff))}（${cmp.pct >= 0 ? '+' : ''}${cmp.pct}%）`)) : null);
}
// 見積の明細の「基準原価」の下に出す、自社・外注の切り替え
export function linePick(l, { canEdit, onPick }) { css(); if (l.costOwn == null || l.costSub == null) return null; const cur = l.rateSet || (l.baseCost === l.costSub && l.costSub !== l.costOwn ? 'sub' : l.baseCost === l.costOwn ? 'own' : null); return h('div', { class: 'rs-pick', 'data-line': l.id }, ...['own', 'sub'].map(k => h('button', { class: cur === k ? 'on' : '', disabled: !canEdit, 'data-pick': k, title: `${RATE_SETS[k].name}の単価で出す`, onClick: () => onPick(k, k === 'own' ? l.costOwn : l.costSub) }, `${RATE_SETS[k].short} ${fmt.yen(k === 'own' ? l.costOwn : l.costSub)}`))); }
