// 全体レビュー分（その 1: 共通の部品）: ダイアログのフォーカスと Tab・Esc・背景クリック、数字の欄の検査、通知、
// キーボードで押せる行、ラベルのない欄の名前、3D の札の文字（タグが動かない）、線から組むの端の名前、カタログの小分類
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const v2 = await page.evaluate(() => !!app.shell); const v3 = await page.evaluate(() => !!app.v3);
const toApp = async () => { if (v2) await page.evaluate(() => { const sh = app.shell; if (sh.view !== 'app') sh.showView('app'); sh.maxStep = Math.max(sh.maxStep, 5); sh.goStep(4); }); if (v3) await page.evaluate(() => import('/js/ui/v3entry.js').then(x => x.hideEntry?.(app))); await page.waitForTimeout(300); };
const closeAll = async () => { for (let i = 0; i < 6; i++) { const n = await page.evaluate(() => { const b = [...document.querySelectorAll('.modal-back .modal-head .icon-btn')].pop(); if (b) b.click(); return document.querySelectorAll('.modal-back').length; }); if (!n) break; await page.waitForTimeout(150); } await page.waitForTimeout(350); };
await page.evaluate(() => app.startSample(() => app.loadDemo())); await toApp(); await page.waitForTimeout(900);

// ---- 1. ダイアログ: 開くと中にフォーカス、Tab は中で回る、Esc で閉じて元のボタンへ戻る ----
await page.evaluate(() => { const b = document.createElement('button'); b.id = 'uxOpener'; b.textContent = '開く'; b.style.cssText = 'position:fixed;left:4px;bottom:4px;z-index:5'; document.body.appendChild(b); b.focus(); });
const dlg = page.evaluate(async () => { const C = await import('/js/ui/common.js'); globalThis.__c = C; globalThis.__p1 = C.promptDialog('数を入れる', [{ key: 'n', label: '本数', type: 'number', value: 2, min: 1, max: 50 }, { key: 't', label: 'メモ', value: '' }]); return 1; });
await dlg; await page.waitForTimeout(250);
const d1 = await page.evaluate(() => { const m = document.querySelector('.modal'); const a = document.activeElement; return { role: m?.getAttribute('role'), modal: m?.getAttribute('aria-modal'), named: !!document.getElementById(m?.getAttribute('aria-labelledby') || '-'), inside: !!m?.contains(a), tag: a?.tagName, type: a?.type }; });
log('dialog', d1);
chk('ダイアログに role=dialog・aria-modal・見出しの名前がある', d1.role === 'dialog' && d1.modal === 'true' && d1.named);
chk('ダイアログを開くと、フォーカスが最初の欄に入る', d1.inside && d1.tag === 'INPUT' && d1.type === 'number');
for (let i = 0; i < 9; i++) await page.keyboard.press('Tab');
const d2 = await page.evaluate(() => !!document.querySelector('.modal')?.contains(document.activeElement));
for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+Tab');
const d2b = await page.evaluate(() => !!document.querySelector('.modal')?.contains(document.activeElement));
chk('Tab と Shift+Tab を何度押しても、フォーカスがダイアログの外へ出ない', d2 && d2b);
// 数字の欄: 空・範囲の外は通らない（ダイアログは開いたまま、注意が出る）
await page.evaluate(() => { const i = document.querySelector('.modal input[type=number]'); i.focus(); i.value = ''; });
await page.keyboard.press('Enter'); await page.waitForTimeout(200);
const d3 = await page.evaluate(() => ({ open: !!document.querySelector('.modal'), warn: [...document.querySelectorAll('.toast.warn')].map(t => t.textContent).join('|') }));
await page.evaluate(() => { const i = document.querySelector('.modal input[type=number]'); i.value = '999'; });
await page.keyboard.press('Enter'); await page.waitForTimeout(200);
const d4 = await page.evaluate(() => !!document.querySelector('.modal'));
log('validate', d3);
chk('数字の欄が空だと確定できず、何を入れるかを注意で伝える', d3.open && /本数/.test(d3.warn) && /1 〜 50/.test(d3.warn));
chk('数字の欄が範囲の外（999）でも確定できない', d4);
await page.evaluate(() => { const i = document.querySelector('.modal input[type=number]'); i.value = '7'; i.focus(); });
await page.keyboard.press('Enter'); await page.waitForTimeout(450);
const d5 = await page.evaluate(async () => ({ r: await globalThis.__p1, open: !!document.querySelector('.modal'), back: document.activeElement?.id }));
log('enter', d5);
chk('正しい数字を入れて Enter を押すと確定する（数として返る）', d5.r && d5.r.n === 7 && !d5.open);
chk('ダイアログを閉じると、開いたボタンにフォーカスが戻る', d5.back === 'uxOpener');
// Esc で閉じる → 取り消しとして返る。フォーカスも戻る
await page.evaluate(() => { document.getElementById('uxOpener').focus(); globalThis.__p2 = globalThis.__c.confirmDialog('消しますか？', { ok: '削除する', danger: true }); }); await page.waitForTimeout(250);
const e1 = await page.evaluate(() => ({ txt: document.activeElement?.textContent, ok: document.querySelector('.modal [data-ok]')?.textContent }));
await page.keyboard.press('Escape'); await page.waitForTimeout(450);
const e2 = await page.evaluate(async () => ({ r: await globalThis.__p2, open: !!document.querySelector('.modal'), back: document.activeElement?.id }));
log('confirm', { e1, e2 });
chk('危ない操作の確認は、はじめに「キャンセル」にフォーカスがある（Enter の押し間違いで消えない）', e1.txt === 'キャンセル' && e1.ok === '削除する');
chk('Esc で閉じると「いいえ」として返り、フォーカスが元へ戻る', e2.r === false && !e2.open && e2.back === 'uxOpener');
// 背景: 中で押し始めて外で離しても閉じない。外で押して離すと閉じる
await page.evaluate(() => { globalThis.__p3 = globalThis.__c.promptDialog('名前', [{ key: 't', label: '名前', value: 'なぞって選ぶ文字' }]); }); await page.waitForTimeout(500);
const bx = await page.evaluate(() => { const r = document.querySelector('.modal input').getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; });
await page.mouse.move(bx.x, bx.y); await page.mouse.down(); await page.mouse.move(6, 300, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(450);
const b1 = await page.evaluate(() => !!document.querySelector('.modal'));
await page.mouse.click(6, 300); await page.waitForTimeout(450);
const b2 = await page.evaluate(async () => ({ open: !!document.querySelector('.modal'), r: await globalThis.__p3 }));
log('backdrop', { b1, b2 });
chk('文字をなぞって外で離しても、ダイアログは閉じない（入力が消えない）', b1);
chk('外側を押して離すと閉じる（取り消しとして返る）', !b2.open && b2.r === null);

// ---- 2. 通知: 読み上げの設定、失敗は長く残る、押すと消える ----
const t1 = await page.evaluate(async () => { const C = globalThis.__c; for (const t of document.querySelectorAll('.toast')) t.remove(); const t = C.toast('書き出せませんでした', 'bad'); const host = t.parentElement; await new Promise(r => setTimeout(r, 4200)); const still = t.isConnected && t.classList.contains('show'); t.click(); await new Promise(r => setTimeout(r, 450)); return { live: host.getAttribute('aria-live'), role: host.getAttribute('role'), alert: t.getAttribute('role'), still, gone: !t.isConnected }; });
log('toast', t1);
chk('通知の場所に aria-live がある。失敗は role=alert', t1.live === 'polite' && t1.role === 'status' && t1.alert === 'alert');
chk('失敗の通知は 4 秒たっても出ている（読み終わる前に消えない）。押すと消える', t1.still && t1.gone);

// ---- 3. キーボード: 押せる行に Tab で止まる・Enter で押せる。一覧は ↑↓ で移る ----
await closeAll(); await page.waitForTimeout(400);
const k0 = await page.evaluate(() => { const rows = [...document.querySelectorAll('.tn.leaf')].filter(r => r.getClientRects().length); return { n: rows.length, tab0: rows.filter(r => r.tabIndex === 0).length, role: rows[0]?.getAttribute('role') }; });
log('tree', k0);
if (k0.n >= 2) {
  chk('部材の一覧の行は Tab で止まれる（止まるのは 1 か所。あとは ↑↓）', k0.tab0 === 1 && k0.role === 'button');
  const k1 = await page.evaluate(() => { const rows = [...document.querySelectorAll('.tn.leaf')].filter(r => r.getClientRects().length); rows.find(r => r.tabIndex === 0).focus(); return rows.indexOf(document.activeElement); });
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(120);
  const k2 = await page.evaluate(() => { const rows = [...document.querySelectorAll('.tn.leaf')].filter(r => r.getClientRects().length); return { i: rows.indexOf(document.activeElement), sel: app.selection, pos: JSON.stringify(app.model.instances.map(i => i.pos)) }; });
  const want = await page.evaluate(() => { const id = app.model.instances[1].id; const el = document.querySelector(`#browser .tn.leaf[data-id="${id}"]`); if (!el) return null; el.focus(); return id; });
  await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const k3 = await page.evaluate(() => ({ sel: app.selection, pos: JSON.stringify(app.model.instances.map(i => i.pos)) }));
  log('tree-keys', { k1, k2, want, k3: k3.sel });
  chk('↓ で次の行へ移る（部材は動かない）', k2.i === k1 + 1 && k2.pos === k3.pos);
  chk('Enter で、その行を押したことになる（選ばれる）', !want || k3.sel === want);
} else { chk('部材の一覧の行は Tab で止まれる（この画面には一覧がない: 対象外）', true); chk('↓ で次の行へ移る（対象外）', true); chk('Enter で、その行を押したことになる（対象外）', true); }
// ラベルのない欄に名前が付く
await page.evaluate(() => { const i = app.model.instances[0]; app.select(i.id); }); await page.waitForTimeout(500);
const f1 = await page.evaluate(() => { const fs = [...document.querySelectorAll('#props input:not([type=hidden]),#props select,#props textarea,.pp-body input,.pp-body select')].filter(e => e.getClientRects().length); const named = e => !!(e.getAttribute('aria-label') || e.closest('label') || (e.id && document.querySelector(`label[for="${e.id}"]`))); return { n: fs.length, noName: fs.filter(e => !named(e)).length, sample: fs.slice(0, 6).map(e => e.getAttribute('aria-label')) }; });
log('fields', f1);
chk('プロパティの入力欄すべてに、読み上げ用の名前が付いている', f1.n === 0 || f1.noName === 0);
const i1 = await page.evaluate(() => { const bs = [...document.querySelectorAll('button')].filter(b => b.getClientRects().length); const bad = bs.filter(b => { const t = (b.textContent || '').trim(); return t.length <= 2 && !/[぀-ヿ一-鿿A-Za-z0-9]{2,}/.test(t) && !b.getAttribute('aria-label') && !b.title; }); return { n: bs.length, bad: bad.map(b => b.id || b.className + ':' + b.textContent.trim()).slice(0, 8) }; });
log('icon-buttons', i1);
chk('記号だけのボタンすべてに、名前（title か aria-label）がある', i1.bad.length === 0);

// ---- 4. 3D の札: 名前に入った「<…>」がタグとして動かない ----
const x1 = await page.evaluate(async () => { const inst = app.model.instances[0]; const old = inst.mark; globalThis.__xss = 0; app.model.updateInstance(inst.id, { mark: '<img src=x onerror="globalThis.__xss=1">A-1' }); app.refreshAll(); app.select(inst.id); await new Promise(r => setTimeout(r, 700)); const imgs = [...document.querySelectorAll('.v-label img')].length; const shown = [...document.querySelectorAll('.v-label')].some(l => l.textContent.includes('<img')); const P = await import('/js/ui/pins.js'); let pinOk = true; try { P.importPinsJSON?.(app, JSON.stringify({ schema: 'ANGLEX コメント 1', pins: [{ id: 'x1', n: '<img src=x onerror="globalThis.__xss=2">', pos: [0, 0, 0], thread: [{ by: 'a', text: 't', at: '2026-01-01' }] }] })); } catch { } await new Promise(r => setTimeout(r, 500)); const pinImg = document.querySelectorAll('.v-label img, .pin-pop img, svg image[href="x"]').length; app.model.updateInstance(inst.id, { mark: old }); app.refreshAll(); return { imgs, shown, xss: globalThis.__xss, pinImg }; });
log('inject', x1);
chk('部材の名前に入れた <img …> が、3D の札でタグにならない（文字のまま）', x1.imgs === 0 && x1.xss === 0);
chk('コメントの番号に入れた <img …> も動かない', x1.pinImg === 0 && x1.xss === 0);

// ---- 5. 表示の直し: 線から組むの端の名前、カタログの小分類 ----
const s1 = await page.evaluate(async () => { const S = await import('/js/ui/skeleton.js'); try { S.openWireDialog(app); } catch (e) { return { err: e.message }; } await new Promise(r => setTimeout(r, 500)); const t = document.querySelector('.modal')?.textContent || ''; return { undef: /undefined/.test(t), len: t.length }; });
log('wire', s1); chk('線から組むの画面に「undefined」が出ない', s1.len > 0 && !s1.undef);
await closeAll();
const c1 = await page.evaluate(async () => { const b = document.getElementById('btnCatalog') || [...document.querySelectorAll('button')].find(x => /カタログ/.test(x.textContent)); if (!b) return { skip: true }; b.click(); await new Promise(r => setTimeout(r, 700)); const sels = [...document.querySelectorAll('.cat-filters select')]; const main = sels[0]; if (!main) return { skip: true }; let best = 0, raw = false; for (const o of [...main.options]) { main.value = o.value; main.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 120)); const sub = [...document.querySelectorAll('.cat-filters select')][1]; if (sub) { best = Math.max(best, sub.options.length); if (/\[object|,/.test([...sub.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(''))) raw = true; } } return { best, raw }; });
log('catalog', c1); chk('カタログの小分類が選べる（中身が入っている）', c1.skip || (c1.best >= 2 && !c1.raw));
await closeAll();

log('errors', errs); chk('画面のエラーなし', errs.length === 0);
