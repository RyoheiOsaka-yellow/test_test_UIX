// 全体レビュー分（その 5: 操作）: まとめて 1 回の「元に戻す」、入力中のフォーカス、Delete の誤爆、Esc の順番、役割ごとにできる操作と見える金額
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok, extra) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }) + (ok ? '' : ' ' + JSON.stringify(extra ?? null)));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const ui = await page.evaluate(() => app.shell ? 'v2' : app.v3 ? 'v3' : 'v1'); log('UI', ui);
const toApp = async () => { if (ui === 'v2') await page.evaluate(() => { const sh = app.shell; if (sh.view !== 'app') sh.showView('app'); sh.maxStep = Math.max(sh.maxStep, 5); sh.goStep(4); }); await page.waitForTimeout(300); };
const closeAll = async () => { for (let i = 0; i < 6; i++) { const n = await page.evaluate(() => { const b = [...document.querySelectorAll('.modal-back .modal-head .icon-btn')].pop(); if (b) b.click(); return document.querySelectorAll('.modal-back').length; }); if (!n) break; await page.waitForTimeout(120); } };
const toasts = () => page.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent));
const clearToasts = () => page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
const role = org => page.evaluate(async org => { const S = await import('/js/core/store.js'); const u = (app.store.d?.users || S.DEMO_USERS).find(u => u.org === org); await app.switchUser(u); await new Promise(r => setTimeout(r, 250)); return app.role(); }, org);

if (ui === 'v3') { // 入口を抜ける
  await page.evaluate(() => { document.getElementById('v3SignIn')?.click(); }); await page.waitForTimeout(900);
  await page.evaluate(() => { document.querySelector('.v3-entry')?.remove(); delete document.body.dataset.smView; document.body.classList.remove('v3-at-entry'); });
}
await page.evaluate(() => app.startSample(() => app.loadDemo())); await toApp(); await page.waitForTimeout(900);
await page.evaluate(() => document.activeElement?.blur?.());

// ---- 1. 役割の言葉・確かめ ----
const R1 = await page.evaluate(() => ({ name: app.roleName(), may: app.mayEdit('テスト'), cost: app.seesCost(), n: app.model.instances.length }));
chk('A: roleName / mayEdit / seesCost', R1.name === '設計' && R1.may === true && R1.cost === true && R1.n >= 3, R1);

// ---- 2. 元に戻す 1 段: まとめて消す・複製・整列・分解・矢印の連打 ----
const U = await page.evaluate(async () => {
  const out = {}; const m = app.model; const ids = () => m.instances.map(i => i.id); const st = () => m.undoStack.length;
  let a = ids(); app.select(a[0]); app.multi.add(a[1]); let s0 = st(), n0 = a.length; app.removeInstances(app.selectedIds()); out.del = { steps: st() - s0, n: m.instances.length - n0 }; m.undo(); app.afterReload(); out.delUndo = m.instances.length === n0;
  a = ids(); app.select(a[0]); app.multi.add(a[1]); s0 = st(); app.duplicateSelected(); out.dup = { steps: st() - s0, n: m.instances.length - n0 }; m.undo(); app.afterReload(); out.dupUndo = m.instances.length === n0;
  a = ids(); app.select(a[0]); app.multi.add(a[1]); app.multi.add(a[2]); s0 = st(); app.alignSelected('x'); out.align = { steps: st() - s0 }; m.undo(); app.afterReload();
  const asm = m.instances.find(i => !['member', 'plate'].includes(m.familyOf(i).id)); const t0 = m.types.length; s0 = st(); app.ungroupInstance(asm.id); out.ung = { steps: st() - s0, n: m.instances.length - n0, types: m.types.length - t0 }; m.undo(); app.afterReload(); out.ungUndo = { n: m.instances.length === n0, types: m.types.length === t0, back: !!m.getInstance(asm.id) };
  return out; });
chk('まとめて消す = 元に戻す 1 段', U.del.steps === 1 && U.del.n === -2 && U.delUndo, U);
chk('まとめて複製 = 1 段', U.dup.steps === 1 && U.dup.n === 2 && U.dupUndo, U);
chk('整列 = 1 段', U.align.steps === 1, U);
chk('分解 = 1 段（元に戻すと組立品に戻り、部材もタイプも残らない）', U.ung.steps === 1 && U.ung.n > 0 && U.ungUndo.n && U.ungUndo.types && U.ungUndo.back, U);
// 矢印の連打
await page.evaluate(() => { app.select(app.model.instances[0].id); document.activeElement?.blur?.(); window.__s0 = app.model.undoStack.length; window.__x0 = app.model.instances[0].pos[0]; });
for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
const N1 = await page.evaluate(() => ({ steps: app.model.undoStack.length - window.__s0, dx: app.model.instances[0].pos[0] - window.__x0 }));
chk('矢印 5 回の連打 = 1 段（25 mm 動く）', N1.steps === 1 && Math.abs(N1.dx - 25) < 0.01, N1);
await page.waitForTimeout(1000); await page.keyboard.press('ArrowRight');
const N2 = await page.evaluate(() => ({ steps: app.model.undoStack.length - window.__s0 }));
chk('間を空けた矢印は新しい段', N2.steps === 2, N2);

// ---- 3. プロパティ: 入れたあともフォーカスが残る・空は 0 にしない ----
const P = await page.evaluate(async () => {
  const out = {}; const inst = app.model.instances.find(i => app.model.familyOf(i).params.some(d => d.type === 'length')); app.select(inst.id); if (app.v3) document.body.classList.add('v3-props'); await new Promise(r => setTimeout(r, 200));
  const host = document.querySelector('#props'); const d = app.model.familyOf(inst).params.find(d => d.type === 'length'); const inp = host.querySelector(`.pp-row[data-key="${d.key}"] input`); if (!inp) return { err: 'no input ' + d.key };
  const v0 = app.model.resolved(inst)[d.key]; inp.focus(); inp.value = String(v0 + 10); inp.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 60));
  const ae = document.activeElement; out.focusKept = !!ae && ae.tagName === 'INPUT' && host.contains(ae) && ae.closest('.pp-row')?.dataset.key === d.key; out.applied = app.model.resolved(app.model.getInstance(inst.id))[d.key] === v0 + 10;
  const inp2 = host.querySelector(`.pp-row[data-key="${d.key}"] input`); inp2.focus(); inp2.value = ''; inp2.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 60));
  out.blankKept = app.model.resolved(app.model.getInstance(inst.id))[d.key] === v0 + 10; out.blankShown = host.querySelector(`.pp-row[data-key="${d.key}"] input`).value === String(v0 + 10);
  const x = host.querySelector('.xyz input'); const x0 = app.model.getInstance(inst.id).pos[0]; x.value = ''; x.dispatchEvent(new Event('change', { bubbles: true })); out.posKept = app.model.getInstance(inst.id).pos[0] === x0;
  document.activeElement?.blur?.(); return out; });
chk('プロパティ: 入れたあともフォーカスが同じ欄に残る', P.focusKept && P.applied, P);
chk('プロパティ: 空の入力は元の値のまま（0 にしない）', P.blankKept && P.blankShown && P.posKept, P);

// ---- 4. 守り: 打っていた欄が消えた直後の Delete は部材を消さない ----
await page.evaluate(() => { const i = document.createElement('input'); i.id = 'rvcTmp'; document.querySelector('#props').append(i); i.focus(); app.select(app.model.instances[0].id); document.getElementById('rvcTmp')?.focus(); window.__n0 = app.model.instances.length; });
const hasTmp = await page.evaluate(() => { let i = document.getElementById('rvcTmp'); if (!i) { i = document.createElement('input'); i.id = 'rvcTmp'; document.body.append(i); } i.focus(); return document.activeElement === i; });
await page.keyboard.press('1'); await page.evaluate(() => document.getElementById('rvcTmp').remove()); await page.keyboard.press('Delete'); await page.waitForTimeout(150);
const G1 = await page.evaluate(() => ({ n: app.model.instances.length - window.__n0, sel: !!app.selection }));
chk('欄が消えた直後の Delete は部材を消さない', hasTmp && G1.n === 0, G1);
await page.mouse.move(5, 5); await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))); await page.evaluate(() => { app.select(app.model.instances[0].id); document.activeElement?.blur?.(); });
await page.keyboard.press('Delete'); await page.waitForTimeout(200);
const G2 = await page.evaluate(() => app.model.instances.length - window.__n0);
chk('どこかを押したあとの Delete は効く（設計）', G2 === -1, G2);
await page.evaluate(() => { app.model.undo(); app.afterReload(); });

// ---- 5. 加工の詳細: Delete は部材を消さない・元に戻すと描き直す ----
const F = await page.evaluate(async () => { const FU = await import('/js/ui/fab.js'); const inst = app.model.instances[0]; const n0 = app.model.instances.length; const E = FU.openFabEditor(app, { instId: inst.id }); if (!E) return { err: 'no fab' }; await new Promise(r => setTimeout(r, 300)); document.activeElement?.blur?.(); document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); window.__fabN = n0; return { open: !!document.getElementById('fabPanel') }; });
if (F.open) { await page.keyboard.press('Delete'); await page.waitForTimeout(150); }
const F2 = await page.evaluate(async () => { const out = { n: app.model.instances.length - window.__fabN, open: !!app.fab }; let rendered = 0; if (app.fab) { const r0 = app.fab.render; app.fab.render = () => { rendered++; return r0(); }; app.model.updateInstance(app.fab.instId, { name: 'x' }); app.model.undo(); app.afterReload(); out.rendered = rendered; out.still = !!app.fab; const FU = await import('/js/ui/fab.js'); FU.closeFabEditor(app); } return out; });
chk('加工の詳細を開いている間の Delete は部材を消さない', F.open && F2.n === 0 && F2.open, { F, F2 });
chk('元に戻したあと、加工の詳細を描き直す', F2.rendered >= 1 && F2.still, F2);

// ---- 6. Esc: ダイアログだけを閉じる ----
await page.evaluate(() => { app.select(app.model.instances[0].id); app.showShortcuts(); }); await page.waitForTimeout(250); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
const E1 = await page.evaluate(() => ({ modals: document.querySelectorAll('.modal-back').length, sel: !!app.selection }));
chk('Esc はダイアログだけを閉じる（選択は残る）', E1.modals === 0 && E1.sel, E1);

if (ui === 'v2') {
  // 道具メニューを Esc で閉じる
  await page.evaluate(() => { app.select(app.model.instances[0].id); document.querySelector('.tmenu > .tbtn[data-menu]')?.click(); }); await page.waitForTimeout(150);
  const t0 = await page.evaluate(() => document.querySelectorAll('.tmenu.open').length); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  const t1 = await page.evaluate(() => ({ open: document.querySelectorAll('.tmenu.open').length, sel: !!app.selection }));
  chk('v2: Esc で道具メニューが閉じる（選択は残る）', t0 === 1 && t1.open === 0 && t1.sel, { t0, t1 });
  // 分解ボタンは 1 回だけ受ける
  await clearToasts(); await page.evaluate(() => { const m = app.model; const asm = m.instances.find(i => !['member', 'plate'].includes(m.familyOf(i).id)); app.select(asm.id); window.__u0 = m.undoStack.length; document.getElementById('btnUngroup').click(); }); await page.waitForTimeout(300);
  const ug = await toasts(); const ug2 = await page.evaluate(() => app.model.undoStack.length - window.__u0);
  chk('v2: 分解ボタンのあとに「これ以上分解できません」が出ない', ug.some(t => /分解しました/.test(t)) && !ug.some(t => /これ以上分解できません/.test(t)) && ug2 === 1, { ug, ug2 });
  await page.evaluate(() => { app.model.undo(); app.afterReload(); });
  // チャットの数量
  const C = await page.evaluate(async () => { const out = {}; const sh = app.shell; await app.newProject({ save: false }); sh.chat = null; document.getElementById('sm-chatInner').innerHTML = ''; sh.showView('chat'); const say = async t => { const f = document.getElementById('sm-chatField'); f.value = t; document.getElementById('smChatForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 250)); return [...document.querySelectorAll('#sm-chatInner .sm-msg.bot .sm-bubble')].pop()?.textContent || ''; };
    out.zero = await say('門型架台 100A めっき 0台'); out.n0 = app.model.instances.length; out.big = await say('100000台'); out.n1 = app.model.instances.length; const s0 = app.model.undoStack.length; out.ok = await say('3台'); out.n2 = app.model.instances.length; out.steps = app.model.undoStack.length - s0; return out; });
  chk('v2 チャット: 0 台は理由を言って作らない', /0 台では作れません/.test(C.zero) && C.n0 === 0, C);
  chk('v2 チャット: 多すぎる台数は理由を言って作らない', /多すぎて作れません/.test(C.big) && /1〜9999/.test(C.big) && C.n1 === 0, C);
  chk('v2 チャット: 3 台は 3 体・元に戻す 1 段', C.n2 === 3 && C.steps === 1, C);
  await page.evaluate(() => app.startSample(() => app.loadDemo())); await toApp(); await page.waitForTimeout(700);
}

if (ui === 'v3') {
  await page.evaluate(() => { app.select(null); document.activeElement?.blur?.(); document.body.classList.remove('v3-props'); });
  await page.keyboard.press('e'); await page.waitForTimeout(450);
  const S1 = await page.evaluate(() => { const sh = document.querySelector('.v3-sheet[data-kind="estimate"]'); const sl = sh?.querySelector('input[type=range]'); if (!sl) return { err: 'no slider', sheet: !!sh }; window.__sl = sl; const t0 = document.getElementById('v3EstTotal').textContent; const a0 = sh.querySelector('.v3-row .a')?.textContent; sl.value = String((+sl.value + 7) % 40); sl.dispatchEvent(new Event('input', { bubbles: true })); sl.value = String((+sl.value + 3) % 40); sl.dispatchEvent(new Event('input', { bubbles: true })); return { same: window.__sl.isConnected && sh.querySelector('input[type=range]') === window.__sl, changed: document.getElementById('v3EstTotal').textContent !== t0, row: sh.querySelector('.v3-row .a')?.textContent !== a0, yen: document.getElementById('v3Yen').textContent === document.getElementById('v3EstTotal').textContent }; });
  chk('v3: 利益のつまみは動かしても作り直されない（数字はその場で変わる）', S1.same && S1.changed && S1.row && S1.yen, S1);
  // シートの下の近道は動かない
  await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press('k'); await page.keyboard.press('b'); await page.waitForTimeout(350);
  const S2 = await page.evaluate(() => ({ modals: document.querySelectorAll('.modal-back').length, sheet: app.v3.sheet?.kind }));
  chk('v3: シートが開いている間は K・B が動かない', S2.modals === 0 && S2.sheet === 'estimate', S2);
  // ダイアログがシートの上にあるとき: Esc 1 回目でダイアログ、2 回目でシート
  await page.evaluate(() => app.showShortcuts()); await page.waitForTimeout(250); await page.keyboard.press('Escape'); await page.waitForTimeout(350);
  const S3 = await page.evaluate(() => ({ modals: document.querySelectorAll('.modal-back').length, sheet: !!app.v3.sheet })); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  const S4 = await page.evaluate(() => ({ sheet: !!app.v3.sheet, dom: document.querySelectorAll('.v3-sheet').length }));
  chk('v3: Esc は上のダイアログ → シートの順に 1 つずつ閉じる', S3.modals === 0 && S3.sheet === true && S4.sheet === false && S4.dom === 0, { S3, S4 });
  // 入口へ戻ると、シートは丸ごと消える
  await page.keyboard.press('e'); await page.waitForTimeout(300); const S5 = await page.evaluate(async () => { app.v3.showEntry('home'); await new Promise(r => setTimeout(r, 100)); const r = { sheet: document.querySelectorAll('.v3-sheet,.v3-sheet-back').length, st: app.v3.sheet }; document.querySelector('.v3-entry')?.remove(); delete document.body.dataset.smView; document.body.classList.remove('v3-at-entry'); return r; });
  chk('v3: 入口へ戻るとシートが残らない', S5.sheet === 0 && S5.st == null, S5);
}

// ---- 7. 加工工場の役割: 直せない・金額が見えない・確認は画面に残って設計で保存 ----
await page.evaluate(async () => { await app.save(true); }); await clearToasts();
chk('役割を加工工場へ', (await role('C')) === 'C');
const Cc = await page.evaluate(async () => {
  const out = {}; const m = app.model; const n0 = m.instances.length; const s0 = m.undoStack.length; out.name = app.roleName(); out.may = app.mayEdit('テスト'); out.cost = app.seesCost();
  const asm = m.instances.find(i => !['member', 'plate'].includes(m.familyOf(i).id)); app.select(asm.id); if (app.v3) document.body.classList.add('v3-props'); await new Promise(r => setTimeout(r, 200));
  app.ungroupInstance(asm.id); app.removeInstances([asm.id]); app.duplicateSelected(); await app.addLevel(); out.same = m.instances.length === n0 && m.undoStack.length === s0;
  document.getElementById('btnUndo').click(); out.undoBlocked = m.undoStack.length === s0;
  const props = document.querySelector('#props'); out.propsYen = /¥|原価/.test(props.textContent); out.stateDisabled = [...props.querySelectorAll('.pp-row select')].some(s => s.disabled && [...s.options].some(o => o.value === 'review')); out.instr = /溶接指示|穴あけ指示/.test(props.textContent); out.confirmBtn = /確認済にする|未確認に戻す/.test(props.textContent);
  const R = await import('/js/ui/ratesets.js'); out.rates = R.openRatesDialog(app); out.ratesModal = document.querySelectorAll('.modal.ratesets').length; out.bar = R.rateSetBar(app).textContent;
  const SK = await import('/js/ui/skeleton.js'); out.wire = SK.openWireDialog(app); const WD = await import('/js/ui/wireDraw.js'); out.draw = WD.startWireDraw(app); out.wireState = !!app.wireDraw;
  const RV = await import('/js/ui/review.js'); out.align = RV.openAlign(app); out.modals = document.querySelectorAll('.modal-back').length;
  return out; });
chk('加工工場: roleName / mayEdit / seesCost', Cc.name === '加工工場' && Cc.may === false && Cc.cost === false, Cc);
chk('加工工場: 分解・削除・複製・レベル追加・元に戻す はモデルを変えない', Cc.same && Cc.undoBlocked, Cc);
chk('加工工場: プロパティに金額が出ない・状態は変えられない・指示のボタンは出ない・確認は出る', !Cc.propsYen && Cc.stateDisabled && !Cc.instr && Cc.confirmBtn, Cc);
chk('加工工場: 単価表・線から組む・線を引く・ズレ補正 は開かない', Cc.rates == null && Cc.ratesModal === 0 && Cc.bar === '' && Cc.wire == null && Cc.draw == null && !Cc.wireState && Cc.align == null && Cc.modals === 0, Cc);
const tC = await toasts(); chk('加工工場: 「設計の役割でできます（いまは 加工工場）」と出る', tC.some(t => /設計の役割でできます（いまは 加工工場）/.test(t)), tC.slice(0, 3));
if (ui === 'v2') { const cc = await page.evaluate(() => { app.shell.goStep(4); return document.getElementById('costHost')?.textContent || ''; }); chk('v2 加工工場: 積算の札に金額が出ない', cc.length > 0 && !/¥/.test(cc) && /質量/.test(cc), cc.slice(0, 160)); }
if (ui === 'v3') {
  const v = await page.evaluate(() => { app.select(app.model.instances[0].id); const y = document.getElementById('v3Yen'); return { yen: y.textContent, shown: getComputedStyle(y).display !== 'none', halo: document.querySelector('.v3-halo, #v3Halo')?.textContent || app.v3.halo?.textContent || '' }; });
  chk('v3 加工工場: 右下の札と輪に金額が出ない', v.yen === '' && !v.shown && !/¥/.test(v.halo), v);
  await page.evaluate(() => { app.select(null); document.activeElement?.blur?.(); document.body.classList.remove('v3-props'); document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); }); await page.keyboard.press('e'); await page.waitForTimeout(400);
  const v2 = await page.evaluate(() => { const sh = document.querySelector('.v3-sheet'); return { open: !!sh, txt: sh?.textContent.slice(0, 200) || '', yen: /¥/.test(sh?.textContent || ''), slider: !!sh?.querySelector('input[type=range]') }; });
  chk('v3 加工工場: E の札は重さと数だけ', v2.open && !v2.yen && !v2.slider && /重さと数/.test(v2.txt), v2);
  await page.keyboard.press('Escape'); await page.waitForTimeout(350); await page.keyboard.press('t'); await page.waitForTimeout(350);
  const v3 = await page.evaluate(() => ({ sheet: app.v3.sheet?.kind || null, order: !!app.project.order }));
  chk('v3 加工工場: T（工場へ）は開かず、案件の進みも作らない', v3.sheet == null, v3);
  const v4 = await page.evaluate(async () => { app.v3.showEntry('home'); await new Promise(r => setTimeout(r, 150)); const e = document.querySelector('.v3-entry'); const r = { sample: !!e.querySelector('[data-start="sample"]'), pump: !!e.querySelector('#v3PumpSample'), inbox: !!e.querySelector('[data-start="inbox"]'), open: !!e.querySelector('[data-start="open"]'), note: e.querySelector('#v3RoleNote')?.textContent || '' }; e.remove(); delete document.body.dataset.smView; document.body.classList.remove('v3-at-entry'); return r; });
  chk('v3 加工工場: ホームは「届いた案件を見る・案件を開く」と役割の説明', !v4.sample && !v4.pump && v4.inbox && v4.open && /加工工場の役割では/.test(v4.note), v4);
}
// 確認は画面に残り、設計に戻ると保存される
await clearToasts();
const H = await page.evaluate(async () => { const RV = await import('/js/ui/review.js'); const B = await import('/js/bim/review.js'); const m = app.model; let done = null; for (const inst of m.instances) { const items = B.buildChecklist(inst, app.instanceParts(inst)); const it = items.find(x => x.status === 'open'); if (it) { RV.setReview(app, inst, it.id, 'ok'); done = { id: inst.id, it: it.id }; break; } } await new Promise(r => setTimeout(r, 100)); window.__held = done; return { done, pending: app._asPending, saved: (await app.store.getProject(app.project.id))?.model?.instances?.find(i => i.id === done?.id)?.review?.[done?.it]?.status || null }; });
const tH = await toasts();
chk('加工工場: 確認済にできる。保存は待ちになり、1 回だけ知らせる', !!H.done && H.pending === true && H.saved !== 'ok' && tH.filter(t => /設計の役割に戻ると保存されます/.test(t)).length === 1, { H, tH });
chk('役割を設計へ戻す', (await role('A')) === 'A'); await page.waitForTimeout(400);
const H2 = await page.evaluate(async () => { const d = window.__held; const p = await app.store.getProject(app.project.id); return { pending: app._asPending, saved: p?.model?.instances?.find(i => i.id === d.id)?.review?.[d.it]?.status || null }; });
const tH2 = await toasts();
chk('設計に戻ると、残しておいた確認がすぐ保存される', H2.pending === false && H2.saved === 'ok' && tH2.some(t => /確認・コメントを保存しました/.test(t)), { H2, tH2 });

// ---- 8. 案件を開く → 開いている案件を消す ----
if (ui !== 'v2') {
  const D0 = await page.evaluate(async () => { await app.save(true); window.__pid = app.project.id; window.__pname = app.project.name; await app.openProjectDialog(true); await new Promise(r => setTimeout(r, 300)); const items = [...document.querySelectorAll('.modal .est-item')]; const mine = items.find(el => el.querySelector('b')?.textContent === window.__pname); const del = mine?.querySelector('.btn.danger'); del?.click(); await new Promise(r => setTimeout(r, 300)); const ok = [...document.querySelectorAll('.modal-back')].pop(); const btns = [...ok.querySelectorAll('.modal-foot .btn, .modal .btn')].map(b => b.textContent); const go = [...ok.querySelectorAll('button')].find(b => b.textContent.trim() === '削除する'); go?.click(); await new Promise(r => setTimeout(r, 600)); return { items: items.length, hadDel: !!del, btns, went: !!go, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent) }; });
  await page.waitForTimeout(3000);
  const D1 = await page.evaluate(async () => { const list = await app.store.listProjects(); return { gone: !list.some(p => p.id === window.__pid), newId: app.project.id !== window.__pid, pending: app._asPending, n: app.model.instances.length, dialog: document.querySelectorAll('.modal .est-item, .modal .pp-empty').length > 0 }; });
  const tD = D0.toasts || [];
  chk('開いている案件を消す: 確認のボタンは「削除する」、消したあと自動保存で戻らない、空の案件に替わる', D0.hadDel && D0.went && D1.gone && D1.newId && D1.n === 0, { D0, D1 });
  chk('開いている案件を消す: 何が起きたかを言い、一覧を開き直す', tD.some(t => /新しい空の案件に替えました/.test(t)) && D1.dialog, { tD, D1 });
  await closeAll();
  const D2 = await page.evaluate(async () => { const S = await import('/js/core/store.js'); const u = (app.store.d?.users || S.DEMO_USERS).find(u => u.org === 'C'); await app.switchUser(u); await app.openProjectDialog(true); await new Promise(r => setTimeout(r, 300)); const r = { del: document.querySelectorAll('.modal .est-item .btn.danger').length, items: document.querySelectorAll('.modal .est-item').length }; const a = (app.store.d?.users || S.DEMO_USERS).find(u => u.org === 'A'); document.querySelector('.modal-back .modal-head .icon-btn')?.click(); await app.switchUser(a); return r; });
  chk('加工工場には、案件の削除ボタンを出さない', D2.del === 0, D2);
}
await closeAll();
chk('ページのエラーなし', errs.length === 0, errs.slice(0, 5));
