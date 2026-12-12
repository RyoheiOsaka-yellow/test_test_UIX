// 表記の決まりの画面: 見積・部品表での鋼材の書き方（品名 + 記号 / 記号だけ / 略号）、掛け算の記号、
// 図面の略号の読み替え表、仕上げの呼び方。その場で「図面の書き方 → そろえた書き方」を試せる。
import { h, modal, toast } from './common.js';
import { NAMING_STYLES, DEFAULT_ALIAS, namingOf, steelName, canonSpec, specLine, saveMyNaming } from '../core/naming.js';
import { FINISH_LABEL } from '../data/sections.js';

const CSS = `
.nm-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:6px 0}.nm-row>span:first-child{min-width:120px;font-size:12.5px;color:var(--muted,#777)}
.nm-styles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:6px 0 10px}
.nm-style{border:1px solid var(--line,#d8d5cc);border-radius:9px;padding:8px 10px;background:var(--panel,#fff);cursor:pointer;text-align:left;font:inherit;color:inherit}
.nm-style.on{border-color:var(--accent,#c8642a);box-shadow:0 0 0 2px rgba(200,100,42,.2)}.nm-style b{display:block;font-size:12.5px}.nm-style code{display:block;margin-top:4px;font-size:12px;color:var(--accent,#c8642a)}
.nm-try{border:1px dashed var(--line,#bbb);border-radius:9px;padding:8px 10px;margin:10px 0;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1.3fr);gap:8px;align-items:center}
.nm-try input{width:100%}.nm-try output{font-weight:700}.nm-try .ng{color:var(--bad,#c0392b);font-weight:400}
.nm-alias{width:100%;border-collapse:collapse;font-size:12.5px}.nm-alias th,.nm-alias td{border-bottom:1px solid var(--line,#e2dfd6);padding:3px 6px;text-align:left}.nm-alias input{width:100%}.nm-alias td:last-child{width:34px}
.nm-ex{font-size:12px;border:1px solid var(--line,#d8d5cc);border-radius:8px;padding:6px 10px;margin-top:8px;background:var(--panel,#fff)}.nm-ex b{display:block;margin-bottom:2px}
@media(max-width:760px){.nm-styles{grid-template-columns:1fr}.nm-try{grid-template-columns:1fr}}
`;
let cssDone = false; const css = () => { if (cssDone) return; cssDone = true; document.head.appendChild(h('style', { id: 'namingCss' }, CSS)); };
const EX = ['C-100x50x5x7.5', 'H-100x100x6x8', 'L-65x65x6'];

export function openNamingDialog(app, done) {
  css(); const canEdit = app.role() === 'A'; const cur = namingOf(app.project); const st = { style: cur.style, times: app.project.naming?.times ?? null, slash: app.project.naming?.slash ?? null, prefix: app.project.naming?.prefix ?? null, alias: (app.project.naming?.alias || []).map(a => [...a]), finish: { ...(app.project.naming?.finish || {}) } };
  const rules = () => namingOf({ naming: st }); const body = h('div', { id: 'namingDlg' }); let tryVal = 'C100';
  const render = () => { body.innerHTML = ''; const r = rules();
    body.append(h('p', { class: 'muted small', style: { marginTop: 0 } }, '見積の明細・部品表・見積書 PDF での、鋼材などの書き方をそろえます。図面の書き方が違っていても（C100、[-100*50*5*7.5、溝形鋼 100×50 など）、同じ鋼材なら同じ書き方になります。'),
      h('div', { class: 'nm-styles' }, ...Object.entries(NAMING_STYLES).map(([k, s]) => h('button', { class: 'nm-style' + (st.style === k ? ' on' : ''), 'data-style': k, disabled: !canEdit, onClick: () => { st.style = k; st.times = st.slash = st.prefix = null; render(); } }, h('b', {}, s.name), ...EX.slice(0, 2).map(e => h('code', {}, steelName(e, namingOf({ naming: { style: k } }))))))),
      h('div', { class: 'nm-row' }, h('span', {}, '掛け算の記号'), ...[['X', 'X（100X50）'], ['×', '×（100×50）'], ['x', 'x（100x50）']].map(([v, l]) => h('label', { class: 'chk' }, h('input', { type: 'radio', name: 'nmTimes', value: v, checked: r.times === v, disabled: !canEdit || st.style === 'short', onChange: () => { st.times = v; render(); } }), l))),
      h('div', { class: 'nm-row' }, h('span', {}, 'フランジの厚さ'), ...[[true, '5/7.5 と書く'], [false, '×5×7.5 と書く']].map(([v, l]) => h('label', { class: 'chk' }, h('input', { type: 'radio', name: 'nmSlash', checked: r.slash === v, disabled: !canEdit || st.style === 'short', onChange: () => { st.slash = v; render(); } }), l))),
      h('div', { class: 'nm-row' }, h('span', {}, '品名を付ける'), h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!r.prefix, disabled: !canEdit || st.style === 'short', 'data-k': 'prefix', onChange: e => { st.prefix = e.target.checked; render(); } }), '溝形鋼・Ｈ形鋼・等辺山形鋼 などを記号の前に書く')),
      h('div', { class: 'nm-try' }, h('label', { class: 'pk-note' }, '図面の書き方で試す', h('input', { value: tryVal, 'data-k': 'try', placeholder: '例: C100 / [-100*50*5*7.5 / L50x50x6', onInput: e => { tryVal = e.target.value; const o = body.querySelector('.nm-try output'); const c = canonSpec(tryVal, rules()); o.textContent = c ? steelName(tryVal, rules()) : '読めない書き方です。下の読み替え表に足すと、そろえられます'; o.className = c ? '' : 'ng'; } })), h('span', {}, '→'), (() => { const c = canonSpec(tryVal, r); return h('output', { class: c ? '' : 'ng' }, c ? steelName(tryVal, r) : '読めない書き方です。下の読み替え表に足すと、そろえられます'); })()),
      h('div', { class: 'nm-ex' }, h('b', {}, '見積の明細では、こう書かれます'), h('span', { 'data-k': 'exline' }, specLine({ colSpec: 'H-100x100x6x8', beamSpec: 'C-100x50x5x7.5', subSpec: 'L-65x65x6', L: 3740, D1: 1150, H1: 1500, pipes: '150A@500,100A@2400', finish: 'PAINT_G' }, r))),
      h('details', { open: st.alias.length > 0, style: { marginTop: '10px' } }, h('summary', {}, `図面の略号の読み替え表（初めから入っているもの ${DEFAULT_ALIAS.length} 件 + この案件で足したもの ${st.alias.length} 件）`),
        h('p', { class: 'muted small' }, '図面に「C100」「チャンネル100」のように寸法を省いた名前があるとき、正式な仕様に結び付けます。図面を読み込むときにも使います。'),
        h('table', { class: 'nm-alias' }, h('thead', {}, h('tr', {}, h('th', {}, '図面の書き方'), h('th', {}, '正式な仕様'), h('th', {}, 'そろえた書き方'), h('th', {}, ''))), h('tbody', {},
          ...st.alias.map((a, i) => h('tr', { 'data-alias': i }, h('td', {}, h('input', { value: a[0], disabled: !canEdit, onChange: e => { a[0] = e.target.value.trim(); render(); } })), h('td', {}, h('input', { value: a[1], disabled: !canEdit, placeholder: '例: C-100x50x5x7.5', onChange: e => { a[1] = e.target.value.trim(); render(); } })), h('td', {}, canonSpec(a[0], r) ? steelName(a[0], r) : h('span', { class: 'bad' }, '仕様が読めません')), h('td', {}, h('button', { class: 'btn sm', disabled: !canEdit, title: '消す', 'aria-label': '消す', onClick: () => { st.alias.splice(i, 1); render(); } }, '✕')))),
          ...DEFAULT_ALIAS.filter(([k]) => !st.alias.some(a => a[0].toUpperCase() === k)).map(([k, v]) => h('tr', { class: 'muted' }, h('td', {}, k), h('td', {}, v), h('td', {}, steelName(k, r)), h('td', {}, ''))))),
        h('button', { class: 'btn sm', disabled: !canEdit, 'data-act': 'add-alias', style: { marginTop: '6px' }, onClick: () => { st.alias.push(['', '']); render(); } }, '＋ 読み替えを足す')),
      h('details', { style: { marginTop: '8px' } }, h('summary', {}, '仕上げの呼び方'), h('div', { class: 'rs-grid', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: '4px 12px', marginTop: '6px' } }, ...['HDZ', 'HDZ55', 'PAINT', 'PAINT_G', 'SUS304', 'BLACK'].map(c => h('label', { class: 'pk-note', style: { display: 'flex', gap: '6px', alignItems: 'center' } }, h('span', { style: { minWidth: '64px' } }, c), h('input', { value: st.finish[c] || '', placeholder: FINISH_LABEL[c], disabled: !canEdit, style: { flex: 1 }, onChange: e => { const v = e.target.value.trim(); if (v) st.finish[c] = v; else delete st.finish[c]; render(); } }))))));
  }; render();
  const clean = () => ({ style: st.style, times: st.times, slash: st.slash, prefix: st.prefix, alias: st.alias.filter(a => a[0] && a[1]), finish: st.finish });
  const m = modal({ title: '表記の決まり（鋼材・仕上げの書き方）', wide: true, cls: 'naming', body, footer: [
    h('button', { class: 'btn', disabled: !canEdit, onClick: () => { app.project.naming = null; app.scheduleAutosave?.(); m.close(); done?.(); toast('表記の決まりを初めの状態に戻しました', 'ok'); } }, '初めの状態に戻す'),
    h('button', { class: 'btn', disabled: !canEdit, title: 'ほかの案件を新しく作ったときにも、この決まりを使う', onClick: () => { saveMyNaming(clean()); toast('自分の決まりとして保存しました。新しい案件でもこの書き方になります', 'ok'); } }, '自分の決まりにする'),
    h('button', { class: 'btn primary', disabled: !canEdit, 'data-act': 'apply', onClick: () => { const bad = st.alias.filter(a => a[0] && a[1] && !canonSpec(a[1], rules())); if (bad.length) { toast(`読み替え表の「${bad[0][1]}」は仕様として読めません。例: C-100x50x5x7.5`, 'bad'); return; } app.project.naming = clean(); app.scheduleAutosave?.(); m.close(); app.shell?.onModelChange?.(); done?.(); toast('表記の決まりを更新しました。見積の明細・部品表に反映されます', 'ok'); } }, '適用')] });
  return m;
}
