// 全体レビューで見つけた不具合の再発止め: 案件を替えたときの残り物、消した案件の復活、元に戻すあとの表示、
// 別の画面でのキー操作、コメントの小窓、見積の 3D 画像、分解のあとの位置ずれ
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const v2 = await page.evaluate(() => !!app.shell); const v3 = await page.evaluate(() => document.body.classList.contains('v3'));
if (v3) { // 入口: キーの近道は効かない → サインイン → 開いている案件へ
  await page.waitForSelector('.v3-entry[data-view="signin"].in', { timeout: 30000 });
  const en = await page.evaluate(async () => { const press = (key, o = {}) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o })); press('?'); press('k'); press('z', { ctrlKey: true }); await new Promise(r => setTimeout(r, 250)); return { modals: document.querySelectorAll('.modal-back').length, pin: !!document.querySelector('.pin-pop') }; });
  chk('v3 の入口では、? や K のキーで後ろの画面が開かない', en.modals === 0 && !en.pin);
  await page.fill('[data-k="pass"]', 'x'); await page.press('[data-k="pass"]', 'Enter'); await page.waitForSelector('.v3-entry[data-view="home"].in .v3-proj'); await page.click('.v3-proj.cur'); await page.waitForFunction(() => !document.querySelector('.v3-entry')); await page.waitForTimeout(400);
}
const settle = (ms = 350) => page.waitForTimeout(ms);
const yes = () => page.evaluate(() => { const b = [...document.querySelectorAll('.modal-back:last-of-type .modal-foot button')].pop(); b?.click(); });
const start = () => page.evaluate(async () => { document.querySelectorAll('.modal-back,.guide-ov,.v3-sheet,.v3-sheet-back').forEach(m => m.parentNode.removeChild(m)); if (app.v3) app.v3.sheet = null; await app.newProject(); app.loadDemo(); app.refreshAll(); if (app.shell) app.shell.enterApp(4); app.viewer.fit(); app.select(app.model.instances[0].id); });
await start(); await settle();

// ---- 元に戻す・やり直し ----
const un = await page.evaluate(async () => { const n0 = app.model.instances.length; const a = app.model.instances[0]; app.select(a.id); document.getElementById('btnDup').click(); await new Promise(r => setTimeout(r, 300)); const dup = app.selection; const n1 = app.model.instances.length; let subs = 0; app.onModel?.(() => subs++); clearTimeout(app._as); app._asPending = false; document.getElementById('btnUndo').click(); await new Promise(r => setTimeout(r, 300));
  return { n0, n1, n2: app.model.instances.length, dupSelected: dup !== a.id, selAlive: !app.selection || !!app.model.getInstance(app.selection), pending: !!app._asPending, subs, status: document.querySelector('.statusbar, #status, .status')?.textContent || '', head: document.querySelector('#d4Title, .d-title')?.textContent || '' }; });
log('undo', un);
chk('複製して「元に戻す」と、消えた部材を選んだままにしない', un.n1 === un.n0 + 1 && un.n2 === un.n0 && un.dupSelected && un.selAlive);
chk('「元に戻す」のあとも自動保存が予約され、モデルの変更を聞く部品（地図・寄りの札など）に知らせが届く', un.pending && un.subs >= 1);

// ---- モデルを入れ替えても、変更の知らせが届く ----
const sub = await page.evaluate(async () => { let n = 0; app.onModel?.(() => n++); app.freshModel(); app.loadDemo(); app.refreshAll(); const before = n; const a = app.model.instances[0]; app.model.updateInstance(a.id, { pos: [a.pos[0] + 10, a.pos[1], a.pos[2]] }); return { before, after: n }; });
chk('モデルを入れ替えたあとの変更も、同じ聞き手に届く（入れ替えで聞き手が切れない）', sub.after > sub.before);

// ---- 分解のあとに動かした部材が、元の位置へ飛ばない ----
const home = await page.evaluate(async () => { const [a, b] = app.model.instances; const ga = app.groups.get(a.id); app.viewer.setExplode(0.6, ga); app.viewer.setExplode(0, ga); const x0 = app.groups.get(b.id).position.x; app.model.updateInstance(b.id, { pos: [b.pos[0] + 500, b.pos[1], b.pos[2]] }); app.syncInstanceTransform(app.model.getInstance(b.id)); await new Promise(r => setTimeout(r, 200)); const x1 = app.groups.get(b.id).position.x; app.viewer.setExplode(0.3, ga); app.viewer.setExplode(0, ga); const x2 = app.groups.get(b.id).position.x; const b2 = app.model.getInstance(b.id); app.model.updateInstance(b.id, { pos: [b2.pos[0] - 500, b2.pos[1], b2.pos[2]] }); app.syncInstanceTransform(app.model.getInstance(b.id)); return { x0, x1, x2 }; });
log('home', home);
chk('分解して戻したあとに動かした別の部材は、もう一度分解しても、動かした先に居る', Math.abs(home.x1 - home.x0) > 1 && Math.abs(home.x2 - home.x1) < 1e-6);

// ---- モデルを替えると、分解・単独表示・複数選択の指定が消える ----
const sw = await page.evaluate(async () => { const a = app.model.instances[0]; const g = app.groups.get(a.id); app.viewer.setExplode(0.5, g); app.isolatePart({ instId: a.id, index: 0 }); const p = { id: 'P_rev_' + Date.now(), name: '替え先', model: {} }; await app.loadProjectData(p); return { exploded: app.viewer.exploded || 0, isolated: !!app.isolated, sel: app.selection, drawing: !!app.drawing, chips: document.querySelectorAll('#vsBar .vs-chip').length }; });
log('swap', sw);
chk('分解と単独表示のまま別の案件を開くと、どちらの指定も消える（部材を掴めないままにならない）', sw.exploded === 0 && !sw.isolated && sw.sel === null && sw.chips === 0);

// ---- 見積の 3D 画像に、選択の色や分解が写らない ----
await start(); await settle();
const shot = await page.evaluate(async () => { const a = app.model.instances[0]; const g = app.groups.get(a.id); const px = async url => { const im = new Image(); im.src = url; await im.decode(); const c = document.createElement('canvas'); c.width = 90; c.height = 56; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 90, 56); return [...x.getImageData(0, 0, 90, 56).data]; }; const dist = (p, q) => { let s = 0; for (let i = 0; i < p.length; i++) s += Math.abs(p[i] - q[i]); return s / p.length; };
  app.select(null); await new Promise(r => setTimeout(r, 150)); const clean = await px(app.snapshotForPdf(450, 280)); app.select(a.id); app.viewer.setExplode(0.8, g); app.isolatePart({ instId: a.id, index: 0 }); await new Promise(r => setTimeout(r, 150)); const dirty = await px(app.snapshotForPdf(450, 280)); const kept = { exploded: app.viewer.exploded, isolated: !!app.isolated, sel: app.selection === a.id }; app.isolatePart(null); app.viewer.setExplode(0, g); return { d: dist(clean, dirty), kept }; });
log('shot', shot);
chk('見積に付ける 3D 画像は、選択の色・分解・単独表示を外した姿で撮る（撮ったあと、画面の状態は元のまま）', shot.d < 0.02 && shot.kept.exploded === 0.8 && shot.kept.isolated && shot.kept.sel);

// ---- コメントの小窓 ----
const pin = await page.evaluate(async () => { document.getElementById('btnPins').click(); await new Promise(r => setTimeout(r, 200)); const open = !!document.querySelector('.pin-pop'); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await new Promise(r => setTimeout(r, 200)); const afterEsc = !!document.querySelector('.pin-pop'); document.getElementById('btnPins').click(); await new Promise(r => setTimeout(r, 200)); await app.newProject(); await new Promise(r => setTimeout(r, 200)); return { open, afterEsc, afterSwap: !!document.querySelector('.pin-pop'), pinTool: !!app.pinTool }; });
log('pin', pin);
chk('コメントの小窓は Esc で閉じ、案件を替えると閉じる', pin.open && !pin.afterEsc && !pin.afterSwap && !pin.pinTool);

// ---- サンプルを読むと、前の案件のコメントや履歴を引き継がない ----
await start();
const smp = await page.evaluate(async () => { app.project.pins = [{ id: 'pinX', text: '前の案件のコメント', pos: [0, 0, 0], status: 'open', thread: [] }]; app.project.snapshots = [{ id: 'sX', name: '前の案件の履歴', model: app.model.serialize() }]; (await import('./js/ui/order.js')).ensureOrder(app); const id0 = app.project.id; document.getElementById('btnDemoPump').click(); await new Promise(r => setTimeout(r, 300)); return { id0 }; });
await yes(); await settle(900);
const smp2 = await page.evaluate(id0 => ({ newId: app.project.id !== id0, pins: (app.project.pins || []).length, snaps: (app.project.snapshots || []).length, order: !!app.project.order, n: app.model.instances.length, mark: app.model.instances[0]?.mark, selAlive: !app.selection || !!app.model.getInstance(app.selection), name: app.project.name }), smp.id0);
log('sample', smp2);
chk('サンプル（ポンプユニット）を読むと新しい案件になり、前の案件のコメント・作業履歴・進行を引き継がない', smp2.newId && smp2.pins === 0 && smp2.snaps === 0 && !smp2.order && smp2.mark === 'PU-1' && smp2.selAlive);

if (v2) {
  // ---- 3D が出ていない画面では、キーでモデルを動かさない ----
  await start(); await settle();
  const key = await page.evaluate(async () => { const a = app.model.instances[0]; app.select(a.id); const p0 = JSON.stringify(a.pos), n0 = app.model.instances.length; const press = (key, o = {}) => { const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o }); document.body.dispatchEvent(e); return e.defaultPrevented; };
    app.shell.goStep(5); const pv5 = press('ArrowDown'); press('Delete'); await new Promise(r => setTimeout(r, 250)); const conf5 = document.querySelectorAll('.modal-back').length; document.querySelectorAll('.modal-back').forEach(m => m.querySelector('.modal-head .icon-btn')?.click());
    app.shell.showView('projects'); const pvP = press('PageDown'); press('k'); await new Promise(r => setTimeout(r, 200)); const popP = !!document.querySelector('.pin-pop'); press('?'); await new Promise(r => setTimeout(r, 200)); const helpP = document.querySelectorAll('.modal-back').length; document.querySelectorAll('.modal-back').forEach(m => m.querySelector('.modal-head .icon-btn')?.click());
    const r1 = { pv5, conf5, pvP, popP, helpP, moved: JSON.stringify(app.model.getInstance(a.id)?.pos) !== p0, n: app.model.instances.length - n0 };
    app.shell.enterApp(4); app.select(a.id); const pv4 = press('ArrowRight'); await new Promise(r => setTimeout(r, 100)); const moved4 = JSON.stringify(app.model.getInstance(a.id)?.pos) !== p0; return { ...r1, pv4, moved4 }; });
  log('key', key);
  chk('見積や案件一覧の画面では、矢印・Delete・K・? のキーがモデルに効かず、画面のスクロールも止めない', !key.pv5 && !key.pvP && !key.moved && key.n === 0 && key.conf5 === 0 && !key.popP);
  chk('4 つ目の画面（3D）では、今までどおり矢印キーで部材が動く', key.pv4 && key.moved4);
  // ---- 案件を替えると、前の案件の図面と読み取りの札が残らない ----
  await start();
  await page.evaluate(() => { app.shell.goStep(1); document.getElementById('btnDemoDxf').click(); }); await page.waitForFunction(() => !!app.drawing && document.querySelector('#recHost')?.children.length > 0, null, { timeout: 30000 }).catch(() => {}); await settle(600);
  const dw = await page.evaluate(async () => { const had = !!app.drawing, rec = document.querySelector('#recHost').children.length, lg = document.querySelector('#alog').children.length; await app.loadProjectData({ id: 'P_rev2_' + Date.now(), name: '図面のない案件', model: {} }); await new Promise(r => setTimeout(r, 200)); return { had, rec, lg, drawing: !!app.drawing, rec2: document.querySelector('#recHost').children.length, lg2: document.querySelector('#alog').children.length, maxStep: app.shell.maxStep }; });
  log('dwg', dw);
  chk('図面を読んだ案件から別の案件へ替えると、前の図面・読み取りの結果・記録が残らず、3 つ目の画面も開かない', dw.had && dw.rec > 0 && !dw.drawing && dw.rec2 === 0 && dw.lg2 === 0 && dw.maxStep === 1);
  // ---- 開いている案件を消すと、次の保存で生き返らない ----
  await start(); await settle();
  const del = await page.evaluate(async () => { app.project.name = '消す案件'; await app.save(true); const id = app.project.id; app.shell.showView('projects'); await new Promise(r => setTimeout(r, 400)); const card = [...document.querySelectorAll('#sm-view-projects .sm-card, #sm-view-projects [class*=card]')].find(c => c.textContent.includes('消す案件')); const btn = card && [...card.querySelectorAll('button')].find(b => b.textContent.trim() === '削除'); btn?.click(); await new Promise(r => setTimeout(r, 250)); return { id, found: !!btn }; });
  await yes(); await settle(700);
  const del2 = await page.evaluate(async id => { const same = app.project.id === id; app.model.updateInstance?.(app.model.instances[0]?.id, {}); await app.save(true); await new Promise(r => setTimeout(r, 200)); const list = await app.store.listProjects(); return { same, back: list.some(p => p.id === id), n: app.model.instances.length }; }, del.id);
  log('del', { ...del, ...del2 });
  chk('開いている案件を一覧から消すと、白紙の新しい案件に替わり、保存しても消した案件は戻らない', del.found && !del2.same && !del2.back);
  // ---- かんたん見積（チャット）は新しい案件で始まり、案件を替えると会話が消える ----
  await start(); await settle();
  const chat = await page.evaluate(async () => { const id0 = app.project.id; app.shell.showView('projects'); await new Promise(r => setTimeout(r, 200)); document.getElementById('smNewChat').click(); await new Promise(r => setTimeout(r, 500)); const r1 = { newId: app.project.id !== id0, n: app.model.instances.length, msgs: document.querySelector('#sm-chatInner')?.children.length || 0 }; app.shell.showView('projects'); await app.newProject(); await new Promise(r => setTimeout(r, 200)); return { ...r1, chatCleared: !app.shell.chat }; });
  log('chat', chat);
  chk('「新規案件（チャット）」は新しい案件を作ってから始める（開いていた案件に足さない）。案件を替えると前の会話は消える', chat.newId && chat.n === 0 && chat.msgs > 0 && chat.chatCleared);
  // ---- 利用者を替えると、いまの画面を描き直す ----
  await start(); await settle();
  const usr = await page.evaluate(async () => { app.shell.goStep(5); await new Promise(r => setTimeout(r, 300)); const a = document.querySelector('#estHost').textContent.length; const { DEMO_USERS } = await import('./js/core/store.js'); const b = DEMO_USERS.find(x => x.org === 'B'); if (!b || app.store.mode !== 'local') return { skip: true }; let drawn = 0; const mo = new MutationObserver(() => drawn++); mo.observe(document.querySelector('#estHost'), { childList: true, subtree: true }); await app.switchUser(b); await new Promise(r => setTimeout(r, 500)); mo.disconnect(); const role = app.role(); const back = DEMO_USERS.find(x => x.org === 'A'); if (back) await app.switchUser(back); return { drawn, role, fab: getComputedStyle(document.getElementById('fabChat')).display }; });
  log('user', usr);
  chk('利用者を替えると、開いている見積の画面をその人の見え方で描き直す', usr.skip || (usr.drawn > 0 && usr.role === 'B'));
  // ---- 入力欄の丸ボタン ----
  await start(); await settle();
  const fab = await page.evaluate(async () => { const b = document.getElementById('instrBox'), f = document.getElementById('fabChat'); const vis = () => b.getClientRects().length > 0; const s0 = { vis: vis(), on: f.classList.contains('on') }; f.click(); await new Promise(r => setTimeout(r, 150)); const s1 = { vis: vis(), on: f.classList.contains('on') }; f.click(); await new Promise(r => setTimeout(r, 150)); const s2 = { vis: vis(), on: f.classList.contains('on') }; return { s0, s1, s2 }; });
  log('fab', fab);
  chk('右下の丸ボタンで指示の入力欄を出し入れでき、ボタンの色が入力欄の状態と合う', fab.s0.vis === fab.s0.on && fab.s1.vis === !fab.s0.vis && fab.s1.on === fab.s1.vis && fab.s2.vis === fab.s0.vis && fab.s2.on === fab.s2.vis);
  // ---- CAD 図面色の凡例 ----
  const lg = await page.evaluate(async () => { app.renderCadLegend('cad'); const el = document.querySelector('.cad-legend'); const inStage = !!el?.closest('#d3stage'); const pos = el ? getComputedStyle(el).position : ''; app.shell.goStep(5); await new Promise(r => setTimeout(r, 200)); const seen = !!el && el.getClientRects().length > 0; app.renderCadLegend('default'); app.shell.goStep(4); return { inStage, pos, seen }; });
  log('legend', lg);
  chk('CAD 図面色の凡例は 3D の枠の中に出て、ほかの画面には出ない', lg.inStage && lg.pos === 'absolute' && !lg.seen);
  // ---- 分解のつまみは、分解している部材のカードだけに値が出る ----
  const ex = await page.evaluate(async () => { const [a, b] = app.model.instances; app.select(a.id); await new Promise(r => setTimeout(r, 250)); const r = document.querySelector('#explodeHost input[type=range]'); r.value = 0.5; r.dispatchEvent(new Event('input', { bubbles: true })); app.select(b.id); await new Promise(r => setTimeout(r, 250)); const vb = +document.querySelector('#explodeHost input[type=range]').value; app.select(a.id); await new Promise(r => setTimeout(r, 250)); const va = +document.querySelector('#explodeHost input[type=range]').value; app.model.updateInstance(a.id, { pos: [a.pos[0] + 1, a.pos[1], a.pos[2]] }); await new Promise(r => setTimeout(r, 300)); return { vb, va, exploded: app.viewer.exploded || 0, slider: +document.querySelector('#explodeHost input[type=range]').value }; });
  log('explode', ex);
  chk('分解のつまみは、分解している部材では今の値、ほかの部材では 0 を示す', ex.va === 0.5 && ex.vb === 0);
  chk('画面の分解の量と、つまみの値が食い違わない', ex.exploded === ex.slider);
  await page.evaluate(() => app.viewer.setExplode(0));
  // ---- 一覧の画面から開いたダッシュボードで案件を選ぶと、その案件の画面へ移る ----
  const nav = await page.evaluate(async () => { app.shell.showView('projects'); app.shell.goStep(4); await new Promise(r => setTimeout(r, 200)); return { view: app.shell.view, appShown: !document.getElementById('app').classList.contains('sm-hidden') }; });
  chk('一覧の画面から工程（ステップ）へ移る操作をすると、作業の画面が表に出る（見えない所で切り替わらない）', nav.view === 'app' && nav.appShown);
}
if (v3) {
  await start(); await settle();
  // ---- 画面（強度）を開いている間は、キーで後ろの部材が動かない。v3 の K は強度だけ ----
  const kd = await page.evaluate(async () => { const a = app.model.instances[0]; app.select(a.id); const p0 = JSON.stringify(a.pos); const press = (key, o = {}) => { const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o }); document.body.dispatchEvent(e); return e.defaultPrevented; }; press('k'); await new Promise(r => setTimeout(r, 600)); const open = document.querySelectorAll('.modal-back').length; const pin = !!document.querySelector('.pin-pop'); const pv = press('ArrowDown'); press('PageDown'); press('Delete'); await new Promise(r => setTimeout(r, 200)); const moved = JSON.stringify(app.model.getInstance(a.id)?.pos) !== p0;
    app.select(app.model.instances[1].id); await new Promise(r => setTimeout(r, 200)); const extra = document.querySelectorAll('body > .v3-hd, body > .v3-halo').length; press('Escape'); await new Promise(r => setTimeout(r, 300)); return { open, pin, pv, moved, extra, after: document.querySelectorAll('.modal-back').length, sel: !!app.selection }; });
  log('v3key', kd);
  chk('v3: K は強度の画面だけを開く（コメントの小窓を一緒に開かない）', kd.open === 1 && !kd.pin);
  chk('v3: 画面を開いている間は、矢印・Delete のキーで後ろの部材が動かない・消えない', !kd.moved && !kd.pv);
  chk('v3: 画面を開いたあとに取っ手などが足されても、Esc はまず画面を閉じる（選択は外さない）', kd.after === 0 && kd.sel);
  // ---- 見積のシートは Esc で閉じ、選択は変わらない ----
  const sheet = await page.evaluate(async () => { const a = app.model.instances[0]; app.select(a.id); const press = key => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); press('e'); await new Promise(r => setTimeout(r, 500)); const open = !!app.v3.sheet; press('Escape'); await new Promise(r => setTimeout(r, 400)); const r1 = { open, closed: !app.v3.sheet, sel: app.selection === a.id }; press('e'); await new Promise(r => setTimeout(r, 500)); const inp = document.querySelector('.v3-sheet input, .v3-sheet textarea'); inp?.focus(); inp?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 400)); return { ...r1, inp: !!inp, closed2: !app.v3.sheet, sel2: app.selection === a.id }; });
  log('v3sheet', sheet);
  chk('v3: 見積のシートは Esc で閉じ、後ろの選択や視点は変わらない（入力欄に居ても閉じる）', sheet.open && sheet.closed && sheet.sel && sheet.closed2 && sheet.sel2);
  // ---- 「工場へ」のシートは、案件を替えると前の案件の内容を持ち越さない ----
  const fac = await page.evaluate(async () => { const press = key => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); press('t'); await new Promise(r => setTimeout(r, 500)); const st = app.v3.factory; if (!st) return { skip: true }; st.memo = '前の案件のメモ'; st.result = { name: '前の案件.zip' }; document.querySelectorAll('.v3-sheet,.v3-sheet-back').forEach(m => m.remove()); app.v3.sheet = null; await app.newProject(); app.loadDemo(); app.refreshAll(); press('t'); await new Promise(r => setTimeout(r, 500)); const st2 = app.v3.factory; const txt = document.querySelector('.v3-sheet')?.textContent || ''; document.querySelectorAll('.v3-sheet,.v3-sheet-back').forEach(m => m.remove()); app.v3.sheet = null; return { same: st === st2, memo: st2?.memo, result: !!st2?.result, leak: txt.includes('前の案件') }; });
  log('v3factory', fac);
  chk('v3: 「工場へ」のシートは、別の案件では前の案件のメモ・作成済みの表示を出さない', fac.skip || (!fac.same && fac.memo === '' && !fac.result && !fac.leak));
  // ---- 旗のボタンは出し入れできる ----
  const flag = await page.evaluate(async () => { const c = document.getElementById('chkAlerts'); const b = document.getElementById('v3Flags'); const c0 = c.checked; if (c0) { b.click(); await new Promise(r => setTimeout(r, 300)); document.querySelectorAll('.modal-back').forEach(m => m.querySelector('.modal-head .icon-btn')?.click()); } const off = c.checked; b.click(); await new Promise(r => setTimeout(r, 400)); const on = c.checked, dlg = document.querySelectorAll('.modal-back').length; document.querySelectorAll('.modal-back').forEach(m => m.querySelector('.modal-head .icon-btn')?.click()); await new Promise(r => setTimeout(r, 200)); b.click(); await new Promise(r => setTimeout(r, 300)); return { off, on, dlg, off2: c.checked, cls: b.classList.contains('on'), dlg2: document.querySelectorAll('.modal-back').length }; });
  log('v3flag', flag);
  chk('v3: 「確認すること」のボタンは、押すたびに 3D の旗を出し入れする（消す手段がある）', !flag.off && flag.on && flag.dlg === 1 && !flag.off2 && !flag.cls && flag.dlg2 === 0);
  // ---- 加工の詳細は、部材を消す・案件を替えると閉じる ----
  await start(); await settle();
  const fabp = await page.evaluate(async () => { const F = await import('./js/ui/fab.js'); const a = app.model.instances[0]; app.select(a.id); F.openFabEditor(app, { instId: a.id }); await new Promise(r => setTimeout(r, 300)); const open = !!document.getElementById('fabPanel'); app.removeInstance(a.id); await new Promise(r => setTimeout(r, 200)); const afterDel = !!document.getElementById('fabPanel'); const b = app.model.instances[0]; app.select(b.id); F.openFabEditor(app, { instId: b.id }); await new Promise(r => setTimeout(r, 300)); const open2 = !!document.getElementById('fabPanel'); await app.newProject(); await new Promise(r => setTimeout(r, 200)); return { open, afterDel, open2, afterSwap: !!document.getElementById('fabPanel'), fab: !!app.fab }; });
  log('v3fab', fabp);
  chk('v3: 「加工の詳細」は、その部材を消す・案件を替えると閉じる（消えた部材の画面を残さない）', fabp.open && !fabp.afterDel && fabp.open2 && !fabp.afterSwap && !fabp.fab);
  // ---- 複数選択・断面・役割 ----
  await start(); await settle();
  const misc = await page.evaluate(async () => { const { DEMO_USERS } = await import('./js/core/store.js'); const [a, b] = app.model.instances; app.multi.add(a.id); app.multi.add(b.id); app.applyMultiVisual(); document.getElementById('btnSection').click(); const sec = app.viewer.sectionPlanes.length; await app.loadProjectData({ id: 'P_rev3_' + Date.now(), name: '替え先', model: {} }); await new Promise(r => setTimeout(r, 250)); const r1 = { sec, multi: app.multi.size, bar: !!document.querySelector('.multi-bar'), sec2: app.viewer.sectionPlanes.length, helper: !!app.viewer.sectionBoxHelper?.visible }; if (app.store.mode !== 'local') return { ...r1, skipRole: true }; await app.switchUser(DEMO_USERS.find(x => x.org === 'B')); const roleB = document.body.dataset.v3role; await app.switchUser(DEMO_USERS.find(x => x.org === 'A')); return { ...r1, roleB, roleA: document.body.dataset.v3role }; });
  log('v3misc', misc);
  chk('v3: 複数選択と断面を出したまま別の案件を開くと、どちらも消える', misc.sec > 0 && misc.multi === 0 && !misc.bar && misc.sec2 === 0 && !misc.helper);
  chk('v3: 利用者を替えると、道具箱がその役割の見え方に替わる', misc.skipRole || (misc.roleB === 'B' && misc.roleA === 'A'));
  // ---- 選び直しを通らない編集のあとも、取っ手を作り直す。見えない帯の状態を持たない。引き出しの上に取っ手を出さない ----
  await start(); await settle(900);
  const hdl = await page.evaluate(async () => { const a = app.model.instances[0]; app.select(a.id); const V = app.v3; const waitH = async not => { for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 100)); if (V.handles.length && V.handles[0].el !== not) return; } }; await waitH(null); const el0 = V.handles[0]?.el; const n0 = V.handles.length; const role = app.role(); app.rebuildInstance(app.model.getInstance(a.id)); await waitH(el0); const el1 = V.handles[0]?.el; const g = app.groups.get(a.id); let mesh = null; g.traverse(o => { if (!mesh && o.isMesh && (o.userData.part || o.parent?.userData.part)) mesh = o; }); app.selectPart(a.id, mesh, { x: 300, y: 300 }); await new Promise(r => setTimeout(r, 200)); const ctx = !!app.ctx, bar = !!document.querySelector('.ctx-bar');
    document.body.classList.add('v3-props'); app.viewer.invalidate(2); await new Promise(r => setTimeout(r, 500)); const dr = document.querySelector('.side.right').getBoundingClientRect(); const over = V.handles.filter(hd => { if (hd.el.style.display === 'none') return false; const r = hd.el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; return x > dr.left && x < dr.right && y > dr.top && y < dr.bottom; }).length; document.body.classList.remove('v3-props'); return { n0, role, remade: !!el0 && !!el1 && el0 !== el1, ctx, bar, over }; });
  log('v3handles', hdl);
  chk('v3: 選び直しを通らない作り直しのあとも、取っ手を新しい寸法で作り直す', hdl.n0 > 0 && hdl.remade);
  chk('v3: 部品をもう一度クリックしても、見えない帯の状態を持たない（Esc を 1 回ぶん食わない）', !hdl.ctx && !hdl.bar);
  chk('v3: 開いたプロパティの引き出しの上に、取っ手が重ならない', hdl.over === 0);
  const bar = await page.evaluate(async () => { const id = app.model.instances[0].id; app.select(id); app.setBalloons(id); app.viewer.setExplode(0.4, app.groups.get(id)); app.drawLevels(); await new Promise(r => setTimeout(r, 500)); const hits = [...document.querySelectorAll('#vsBar button')].map(b => { const q = b.getBoundingClientRect(); const t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return t === b || b.contains(t); }); document.getElementById('vsBalloonsOff')?.click(); document.getElementById('vsExplodeOff')?.click(); await new Promise(r => setTimeout(r, 300)); return { hits, inst: app.balloonInst, ex: app.viewer.exploded || 0 }; });
  log('v3bar', bar);
  chk('v3: 「番号を消す」「元に戻す」の札が、浮いている道具の下に隠れず、押して戻せる', bar.hits.length === 2 && bar.hits.every(Boolean) && bar.inst === null && bar.ex === 0);
  const gd = await page.evaluate(async () => { const G = await import('./js/ui/guide.js'); const keep = globalThis.__anglexNoGuide; globalThis.__anglexNoGuide = false; const seen = localStorage.getItem('anglex.guideSeen'); localStorage.removeItem('anglex.guideSeen'); app.loadDemo(); app.refreshAll(); G.maybeShowGuide(app); await new Promise(r => setTimeout(r, 2300)); const shown = !!document.querySelector('.guide-ov'); document.querySelector('.guide-ov')?.remove(); globalThis.__anglexNoGuide = keep; if (seen != null) localStorage.setItem('anglex.guideSeen', seen); return { shown }; });
  chk('v3: v1 向けの「3D の操作」ガイドは自動では出ない', !gd.shown);
}
log('errors', errs);
chk('ページのエラーがない', errs.length === 0);
