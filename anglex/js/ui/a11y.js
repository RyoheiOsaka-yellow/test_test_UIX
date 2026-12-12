// キーボードと読み上げのための共通の手当て。画面ごとに書き足さなくても、描き直しのたびに自動で付く。
// 1) 押せるのにボタンでない要素（一覧の行・カード・名前のピルなど）: Tab で止まる。Enter / Space で押せる
// 2) ラベルのない入力欄: すぐ前の見出しや単位から、名前（aria-label）を付ける
// 3) 記号だけのボタン: title から名前を付ける。title もなければ、記号から決める
// 4) 「…」で切れた文字: 全文を title に入れる（マウスを乗せると読める）

// 押せる行やカード。ここに足せば、どの画面でも同じように効く
const CLICKABLE = ['.tn.leaf', '.cat-item', '.sr-row', 'tr.clickable', '.um-item', '.dash-kpi', '.detect-row', '.flow-step', '.wf-step', '.est-item', '.pin-row', '.fmt-card:not(button)',
  '#projectPill', '#userPill', '#statusWarn', '#appBrand', '#smBrand', '#projectBranch', '#smModeChat', '#smMode3D', '#uploadZone', '.mk-card:not(button)', '.v3-tile:not(button)'].join(',');
const FIELD = 'input:not([type=hidden]):not([type=file]),select,textarea';
const ICON_NAME = { '✕': '閉じる', '×': '閉じる', '＋': '足す', '+': '足す', '−': '減らす', '-': '減らす', '■': '止める', '▶': '再生', '⏸': '一時停止', '↶': '元に戻す', '↷': 'やり直す', '⟲': '元に戻す', '⟳': 'やり直す', '◀': '前へ', '‹': '前へ', '›': '次へ', '⋯': 'その他', '…': 'その他', '⚙': '設定', '🔍': '探す', '?': 'ヘルプ', '？': 'ヘルプ' };

const text = el => { if (!el) return ''; let n = el; if (el.querySelector?.('.scope,.unit,.chip,.tn-badge')) { n = el.cloneNode(true); for (const x of n.querySelectorAll('.scope,.unit,.chip,.tn-badge')) x.remove(); } return (n.textContent || '').replace(/\s+/g, ' ').trim(); };
/* 入力欄の名前を、まわりから拾う。行の見出し → 表の列の見出し → 前の文字 → placeholder・title の順 */
function nameOf(el) {
  if (el.placeholder) return el.placeholder; if (el.title) return el.title; if (el.matches('.pp-typename')) return 'タイプの名前'; if (el.matches('.sr-sku')) return '品番を選ぶ';
  const row = el.closest('.pp-row,.form-row,.kv,.rs-row,.fab-row,.wi-row,.xyz,.ng,.chk,.explode-ctl,.cat-filters,.fe-top,.sr-info,.pk-bar,.order-pane');
  if (row) { const lab = row.querySelector('label,.pp-label,.k,.t,span:first-child'); const s = lab && !lab.contains(el) ? text(lab) : ''; if (s && s.length <= 40) { if (row.matches('.xyz')) { const i = [...row.querySelectorAll('input')].indexOf(el); const base = text(row.closest('.pp-row')?.querySelector('label')) || '位置'; return `${base} ${['X', 'Y', 'Z'][i] || ''}`.trim(); } return s; }
    if (row.matches('.xyz')) { const i = [...row.querySelectorAll('input')].indexOf(el); const base = text(row.closest('.pp-row')?.querySelector('label')) || '位置'; return `${base} ${['X', 'Y', 'Z'][i] || ''}`.trim(); } }
  const td = el.closest('td'); if (td) { const tr = td.parentElement; const th = td.closest('table')?.querySelectorAll('thead th')[[...tr.children].indexOf(td)]; const head = text(th); const first = text(tr.children[0]) || text(tr.children[1]); const s = [first !== head ? first : '', head].filter(Boolean).join(' '); if (s) return s.slice(0, 60); }
  let p = el.previousElementSibling; for (let k = 0; p && k < 2; k++, p = p.previousElementSibling) { const s = text(p); if (s && s.length <= 40 && !p.matches(FIELD)) return s; }
  const par = el.parentElement; if (par) { const own = [...par.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).filter(Boolean).join(' '); if (own && own.length <= 40) return own; }
  if (el.tagName === 'SELECT') { const o = el.options[el.selectedIndex]; if (o) return `選ぶ: ${text(o).slice(0, 30)}`; }
  return el.type === 'checkbox' ? '切り替え' : el.type === 'range' ? '調整' : '入力';
}
function pass(root = document) {
  for (const el of root.querySelectorAll(CLICKABLE)) { if (el.dataset.a11y) continue; el.dataset.a11y = '1'; if (el.matches('button,a,input,select,textarea,[tabindex]')) continue; el.tabIndex = 0; if (!el.getAttribute('role')) el.setAttribute('role', 'button'); }
  roving(root);
  for (const el of root.querySelectorAll(FIELD)) { if (el.dataset.a11yN) continue; el.dataset.a11yN = '1'; if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.closest('label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`))) continue; const n = nameOf(el); if (n) el.setAttribute('aria-label', n); }
  for (const el of root.querySelectorAll('button,.icon-btn,[role=button]')) { if (el.dataset.a11yB) continue; el.dataset.a11yB = '1'; if (el.getAttribute('aria-label')) continue; const t = text(el); if (t.length > 2 || /[぀-ヿ一-鿿A-Za-z0-9]{2,}/.test(t)) continue; const n = el.title || ICON_NAME[t]; if (n) { el.setAttribute('aria-label', n.split('（')[0].split('\n')[0].slice(0, 40)); if (!el.title) el.title = n; } }
}
/* 長い一覧（部材の木・カタログ・検索結果）は、Tab で止まるのを 1 か所だけにして、↑↓ で行を移る。Tab を何十回も押さなくて済む */
const LIST_ITEM = '.tn.leaf,.cat-item,.sr-row'; const listRoot = el => el.closest('.cat-list,.sr-list,#browser,.browser,.tree') || el.parentElement;
function roving(root = document) { const roots = new Set(); for (const el of root.querySelectorAll(LIST_ITEM)) roots.add(listRoot(el)); for (const r of roots) { const items = [...r.querySelectorAll(LIST_ITEM)]; if (!items.length || items.includes(document.activeElement)) continue; const cur = items.find(x => x.matches('.on,.sel,.selected')) || items[0]; for (const x of items) x.tabIndex = x === cur ? 0 : -1; } }
/* 「…」で切れているものに全文を入れる。見えている分だけを見る（重くしない） */
function ellipsisPass() { for (const el of document.querySelectorAll('#projectName,#userName,.cmdk-row .s,.tn-label,.sr-name,.cat-name,.pp-part-name,.est-item b,.wi-list .nm,[data-ell]')) { if (el.title || !el.getClientRects().length) continue; if (el.scrollWidth > el.clientWidth + 1) el.title = text(el); } }

export function initA11y() {
  if (document.documentElement.dataset.a11yOn) return; document.documentElement.dataset.a11yOn = '1';
  let t = 0; const run = () => { t = 0; try { pass(); ellipsisPass(); } catch (e) { console.warn('a11y', e); } };
  const later = () => { if (!t) t = setTimeout(() => (globalThis.requestIdleCallback ? requestIdleCallback(run, { timeout: 400 }) : run()), 140); };
  // 3D の札（.v-label）だけが入れ替わったときは何もしない（ドラッグの間に何度も走らせない）
  const onlyLabels = r => [...r.addedNodes, ...r.removedNodes].every(n => n.nodeType !== 1 || n.classList?.contains('v-label'));
  new MutationObserver(recs => { if (!recs.every(onlyLabels)) later(); }).observe(document.body, { childList: true, subtree: true }); run();
  // 利用者のメニュー: Esc で閉じて、開いたピルにフォーカスを戻す。開いたら、いまの利用者の行にフォーカスを置く（↑↓ は Tab で）
  document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const m = document.querySelector('.user-menu'); if (!m) return; e.preventDefault(); e.stopPropagation(); m.remove(); document.getElementById('userPill')?.focus?.(); }, true);
  // Enter / Space で押す。ボタンでない「押せる要素」だけ。入力欄の中では何もしない
  document.addEventListener('keydown', e => { const el0 = e.target; if ((e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') && el0?.matches?.(LIST_ITEM) && el0 === document.activeElement && !e.ctrlKey && !e.metaKey && !e.altKey) { const items = [...listRoot(el0).querySelectorAll(LIST_ITEM)].filter(x => x.getClientRects().length); const i = items.indexOf(el0); const n = e.key === 'Home' ? items[0] : e.key === 'End' ? items[items.length - 1] : items[i + (e.key === 'ArrowDown' ? 1 : -1)]; e.preventDefault(); e.stopPropagation(); if (n) { for (const x of items) x.tabIndex = x === n ? 0 : -1; n.focus(); n.scrollIntoView({ block: 'nearest' }); } return; }
    if (e.key !== 'Enter' && e.key !== ' ') return; if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return; const el = e.target; if (!el || el !== document.activeElement || !el.matches?.(CLICKABLE) || el.matches('button,a,input,select,textarea')) return; e.preventDefault(); e.stopPropagation(); el.click(); }, true);
}
