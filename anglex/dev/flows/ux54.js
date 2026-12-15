// 自動説明「今回の修正」（v1・v2・v3）: 入口、全場面の進行、場面ごとに実際の画面が開くこと、役割の切り替えと戻し、終わると元に戻ること
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const ver = await page.evaluate(() => app.v3 ? 'v3' : app.shell ? 'v2' : 'v1'); const v2 = ver === 'v2', v3 = ver === 'v3';
const T = 0.05; // 説明の時間を 1/20 にして回す

// ----- 準備: 自分の案件（ポンプユニット架台 1 台）を置いて保存し、始める前の状態を覚える -----
const before = await page.evaluate(async () => {
  document.querySelectorAll('.modal-back,.guide-ov').forEach(m => m.remove()); try { localStorage.removeItem('anglex.autoTour'); } catch { }
  if (app.v3) { const E = await import('/js/ui/v3entry.js'); E.hideEntry?.(app); }
  app.startSample(() => app.loadPumpUnit()); app.project.name = '今回の修正テスト案件'; app.refreshAll();
  if (app.shell) app.shell.enterApp(4);
  await app.save(true); await new Promise(r => setTimeout(r, 400));
  window.__m0 = app.model; window.__store0 = app.store; window.__ls0 = localStorage.getItem('anglex.v1');
  return { n: app.model.instances.length, name: app.project.name, role: app.role(), user: app.user().name, nEst: (await app.store.listEstimates()).length, nProj: (await app.store.listProjects()).length, margin: app.v3 ? app.v3.margin : null, lsMargin: localStorage.getItem('anglex.v3.margin'), btn: !!document.getElementById('btnAutoTour') };
});
log('before', before);

// ----- 入口: コマンド検索・「使い方」・（v3）入口の画面 -----
await page.keyboard.press('Control+k'); await page.waitForSelector('.cmdk input'); await page.keyboard.type('今回の修正'); await page.waitForTimeout(300);
const cmd = await page.evaluate(() => [...document.querySelectorAll('.cmdk-row')].filter(r => /今回の修正/.test(r.textContent)).length); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
chk('コマンド検索（Ctrl+K）で「自動説明: 今回の修正」が見つかる', cmd >= 1);
await page.evaluate(() => app.showShortcuts()); await page.waitForSelector('#kbAutoTour'); await page.click('#kbAutoTour'); await page.waitForSelector('.autotour-start #atGo');
const dlg = await page.evaluate(() => { const b = document.querySelector('.autotour-start'); return { radios: [...b.querySelectorAll('input[type=radio]')].map(r => r.value + (r.checked ? '*' : '')), nModal: document.querySelectorAll('.modal-back').length, text: b.textContent }; });
log('dlg', { radios: dlg.radios, nModal: dlg.nModal });
chk(v3 ? '「使い方」の「自動説明: 今回の修正」から始める画面が開く（v3 のコースは「今回の修正」の 2 つ）' : '「使い方」の「自動説明: 今回の修正」から始める画面が開き、「今回の修正（全体レビュー）」が選ばれている（コースは 5 つ）', dlg.radios.join() === (v3 ? 'pumpfix,fix*' : 'all,pump,est,pumpfix,fix*') && dlg.nModal === 1 && /今回の修正/.test(dlg.text) && /元に戻/.test(dlg.text));

// ----- はじめる → 最後まで自動で流す。場面ごとに画面の状態を記録する -----
await page.click('#atGo'); await page.waitForSelector('#atPanel');
await page.evaluate(async t => {
  const C = await import('/js/bim/cost.js'); const { fmt } = await import('/js/ui/common.js');
  const st = app.autoTour; window.__st = st; st.timeScale = t; window.__seen = []; const q = s => document.querySelector(s); const vis = s => [...document.querySelectorAll(s)].some(x => x.getClientRects().length > 0); const tx = s => [...document.querySelectorAll(s)].filter(x => x.getClientRects().length > 0).map(x => x.textContent).join(' | ');
  const rec = sc => { const top = [...document.querySelectorAll('.modal')].pop(); const toast = [...document.querySelectorAll('.toast-host .toast')].filter(x => x.getClientRects().length).pop(); const i0 = app.model.instances[0]; let unit = null; try { unit = fmt.yen(C.estimateModel(app.model, app.rates()).lines.find(l => l.instIds?.includes(i0.id)).cost.factoryPrice); } catch { } let sum = null; try { sum = fmt.yen(C.estimateModel(app.model, app.rates()).lines.reduce((s, l) => s + l.amount, 0)); } catch { }
    const ring = document.getElementById('atRing'); const px = k => parseFloat(ring.style[k]) || 0; const rr = { left: px('left'), top: px('top'), right: px('left') + px('width'), bottom: px('top') + px('height') }; /* 枠は動きながら移るので、行き先の位置で見る */
    return { id: sc.id, title: sc.t, text: document.getElementById('atText').textContent, ring: ring.classList.contains('on'), ringBox: [rr.left, rr.top, rr.right, rr.bottom].map(Math.round), panelTop: document.getElementById('atPanel').classList.contains('top'), role: app.role(), own: app.model !== st.saved.model, n: app.model.instances.length, demo: app.model.instances.some(i => app.model.familyOf(i)?.id === 'portal_frame'), sel: app.model.getInstance?.(app.selection)?.mark || null, unit, sum,
      modals: document.querySelectorAll('.modal-back').length, topTitle: top?.querySelector('.modal-head')?.textContent?.trim().slice(0, 30) || '', topText: (top?.querySelector('.modal-body')?.textContent || '').slice(0, 160), topBtns: [...(top?.querySelectorAll('.modal-foot .btn') || [])].map(b => b.textContent.trim()), focus: (document.activeElement?.textContent || '').trim().slice(0, 20), focusLeaf: !!document.activeElement?.matches?.('.tn.leaf'),
      toast: toast?.textContent || '', toastKind: toast?.className || '', step: app.shell?.step ?? null, sandbox: app.store !== window.__store0, nEst: Object.keys(app.store.d?.estimates || {}).length, seeded: !!app.store.d?.projects?.P_autotour, seededReal: !!window.__store0.d?.projects?.P_autotour,
      costRow: tx('#props .kv.total'), propsText: tx('#props .pp-card'), costCard: tx('#costHost'), est: vis('.est-table'), workBtn: [...document.querySelectorAll('.btn')].filter(b => b.getClientRects().length && /^加工指示書 PDF/.test(b.textContent.trim())).map(b => { const r = b.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); })[0] || null,
      halo: vis('#v3Halo') ? q('#v3Halo').textContent : null, sheet: vis('#v3Sheet'), noMoney: !!q('#v3Sheet [data-nomoney]'), sheetHead: q('#v3Sheet h2')?.textContent || '', total: q('#v3EstTotal')?.textContent || '', margin: app.v3?.margin ?? null, entry: q('#v3Entry.in')?.dataset.view || null, wfFocus: document.activeElement?.dataset?.step || null, starts: [...document.querySelectorAll('.v3-start')].map(b => b.dataset.start).join(), fx: { ...st.fx } }; };
  st.onScene = sc => __seen.push(rec(sc)); __seen.push(rec(st.scenes[st.i])); /* 1 場面目は、もう始まっている */
  st.onStop = () => { window.__log = st.log.slice(); window.__stopped = true; };
}, T);
await page.waitForFunction(() => window.__stopped === true && !app.autoTour, null, { timeout: 420000 });
const run = await page.evaluate(() => ({ seen: __seen, log: __log }));
const seen = run.seen.filter((s, i) => i === 0 || s.id !== run.seen[i - 1].id || i > 1); const S = id => run.seen.filter(s => s.id === id).pop() || {};
log('scenes', run.seen.map(s => `${s.id}${s.ring ? '◎' : ''}`).join(' ')); log('log', run.log);
const ids = v3 ? 'fx-intro fx-halo fx-sheet fx-margin fx-role fx-home fx-end' : 'fx-intro fx-cost fx-plating fx-work fx-role fx-guard fx-confirm fx-key fx-json fx-look fx-end';
const order = run.seen.map(s => s.id).filter((x, i, a) => x !== a[i - 1]).join(' ');
chk(`「今回の修正」の ${ids.split(' ').length} 場面が順に最後まで流れ、押す場所・示す場所がすべて見つかる`, order === ids && run.log.length === 0);
chk('どの場面にも説明の文が出る（40 字以上）。「前は…」と、何が変わったかを書く場面が 4 つ以上ある', run.seen.every(s => (s.text || '').length >= 40) && run.seen.filter(s => /前は/.test(s.text)).length >= 4);
chk('説明の間は、サンプルの配管サポート一式（始める前のモデルとは別のモデル）と、仮の保存先を使う', run.seen.every(s => s.own && s.demo && s.sandbox && s.n === 5));
if (!v3) {
  log('fx-cost', { text: S('fx-cost').text, costRow: S('fx-cost').costRow, costCard: (S('fx-cost').costCard || '').slice(0, 200), unit: S('fx-cost').unit });
  chk('「1 台の原価」: 門型架台を選び、画面の工場原価と見積の単価が同じ値で、その金額が説明の文に入る', S('fx-cost').sel === 'MF-1' && S('fx-cost').ring && S('fx-cost').unit && (v2 ? S('fx-cost').costCard : S('fx-cost').costRow).includes(S('fx-cost').unit) && S('fx-cost').text.includes(S('fx-cost').unit) && /同じ値/.test(S('fx-cost').text));
  log('fx-plating', { text: S('fx-plating').text, sum: S('fx-plating').sum, est: S('fx-plating').est, nEst: S('fx-plating').nEst });
  chk('「めっきの最低料金」: 見積を実際に作り、工場の原価の合計が説明の文に入る', S('fx-plating').est && S('fx-plating').ring && S('fx-plating').sum && S('fx-plating').text.includes(S('fx-plating').sum) && S('fx-plating').nEst === before.nEst + 1 && (v2 ? S('fx-plating').step === 5 : S('fx-plating').modals === 1));
  const wb = S('fx-work').workBtn, rb = S('fx-work').ringBox;
  log('fx-work', { wb, rb });
  chk('「加工指示書」: 見積の画面を開いたまま、「加工指示書 PDF」のボタンを枠で示す', S('fx-work').est && S('fx-work').ring && wb && rb[0] <= wb[0] && rb[1] <= wb[1] && rb[2] >= wb[2] && rb[3] >= wb[3] && rb[2] - rb[0] < 400);
  log('fx-role', { role: S('fx-role').role, props: S('fx-role').propsText, costRow: S('fx-role').costRow, card: (S('fx-role').costCard || '').slice(0, 200), toast: S('fx-role').toast });
  chk('「加工工場には金額を見せない」: 役割が加工工場に替わり、工場原価の行も「¥」の金額も出ない', S('fx-role').role === 'C' && S('fx-role').ring && S('fx-role').costRow === '' && !/[¥￥]\s?\d/.test(v2 ? S('fx-role').costCard : S('fx-role').propsText) && S('fx-role').sel === 'MF-1');
  log('fx-guard', { role: S('fx-guard').role, n: S('fx-guard').n, toast: S('fx-guard').toast, fx: S('fx-guard').fx });
  chk('「消す操作を止める」: 加工工場のまま消そうとしても部材は 5 点のままで、理由と切り替え方の知らせが出る', S('fx-guard').role === 'C' && S('fx-guard').n === 5 && S('fx-guard').fx.guard === false && /設計の役割でできます/.test(S('fx-guard').toast) && /加工工場/.test(S('fx-guard').toast) && S('fx-guard').ring && /5 点のまま/.test(S('fx-guard').text));
  log('fx-confirm', { role: S('fx-confirm').role, title: S('fx-confirm').topTitle, text: S('fx-confirm').topText, btns: S('fx-confirm').topBtns, focus: S('fx-confirm').focus, modals: S('fx-confirm').modals, seeded: S('fx-confirm').seeded, real: S('fx-confirm').seededReal });
  chk('「消す前の確認」: 設計の役割に戻り、案件の一覧から「削除」を押すと「削除する／やめる」の確認が出る（「元に戻せません」と書く。最初は「やめる」）', S('fx-confirm').role === 'A' && S('fx-confirm').modals === 2 && /削除しますか/.test(S('fx-confirm').topText) && /元に戻せません/.test(S('fx-confirm').topText) && S('fx-confirm').topBtns.join() === 'やめる,削除する' && S('fx-confirm').focus === 'やめる' && S('fx-confirm').ring);
  chk('確認を見せるための案件は、仮の保存先だけに入る（本物の保存先には入らない）', S('fx-confirm').seeded && !S('fx-confirm').seededReal);
  log('fx-key', { sel: S('fx-key').sel, focus: S('fx-key').focus, leaf: S('fx-key').focusLeaf, text: S('fx-key').text });
  if (v2) chk('「キーボード」: 上の段に移り、Enter で 3 つ目の段へ移る（段の名前が説明の文に入る）', S('fx-key').step === 3 && S('fx-key').wfFocus === '3' && S('fx-key').fx.keyStep === 3 && (S('fx-key').fx.keyName || '').length >= 2 && S('fx-key').text.includes(`「${S('fx-key').fx.keyName}」`) && S('fx-key').ring && S('fx-key').modals === 0);
  else chk('「キーボード」: 一覧の行に移り、矢印で 1 行下へ、Enter で MF-2 を選ぶ（説明の文にも入る）', S('fx-key').sel === 'MF-2' && S('fx-key').focusLeaf && /MF-2/.test(S('fx-key').text) && S('fx-key').ring && S('fx-key').modals === 0);
  log('fx-json', { n: S('fx-json').n, toast: S('fx-json').toast, kind: S('fx-json').toastKind });
  chk('「ちがう種類のファイル」: 部品の一覧の JSON を読ませても断り、部材は 5 点のまま。失敗の知らせを枠で示す', S('fx-json').n === 5 && /プロジェクトとしては開けません/.test(S('fx-json').toast) && /bad/.test(S('fx-json').toastKind) && S('fx-json').ring && S('fx-json').panelTop && /5 点はそのまま/.test(S('fx-json').text));
  log('fx-look', { title: S('fx-look').topTitle, modals: S('fx-look').modals });
  chk('「言葉と見た目」: 前の画面を閉じてから「案件進行」を 1 枚だけ開く', S('fx-look').modals === 1 && /案件進行/.test(S('fx-look').topTitle) && S('fx-look').ring);
  chk('最後の場面では、開いていた画面がすべて閉じ、役割は設計に戻っている', S('fx-end').modals === 0 && S('fx-end').role === 'A');
} else {
  log('fx-halo', { halo: S('fx-halo').halo, unit: S('fx-halo').unit, text: S('fx-halo').text });
  chk('「札の金額」: 門型架台を選び、札の金額と見積の単価が同じ値で、その金額が説明の文に入る', S('fx-halo').sel === 'MF-1' && S('fx-halo').unit && (S('fx-halo').halo || '').includes(S('fx-halo').unit) && S('fx-halo').text.includes(S('fx-halo').unit) && S('fx-halo').ring);
  log('fx-sheet', { sheet: S('fx-sheet').sheet, total: S('fx-sheet').total, top: S('fx-sheet').panelTop, text: S('fx-sheet').text });
  chk('「見積のシート」: シートが開き、説明の札は上に出る（シートに重ならない）。合計が説明の文に入る', S('fx-sheet').sheet && !S('fx-sheet').noMoney && S('fx-sheet').panelTop && /^¥[\d,]+$/.test(S('fx-sheet').total) && S('fx-sheet').text.includes(S('fx-sheet').total) && S('fx-sheet').ring);
  log('fx-margin', { fx: S('fx-margin').fx, margin: S('fx-margin').margin, total: S('fx-margin').total, text: S('fx-margin').text });
  chk('「利益のつまみ」: シートを開いたまま、つまみを 10 % 動かす。つまみは描き直されず、合計が変わる', S('fx-margin').sheet && S('fx-margin').fx.kept === true && S('fx-margin').margin === before.margin + 10 && S('fx-margin').total !== S('fx-sheet').total && S('fx-margin').text.includes(S('fx-margin').total) && S('fx-margin').ring);
  log('fx-role', { role: S('fx-role').role, halo: S('fx-role').fx.halo, head: S('fx-role').sheetHead, noMoney: S('fx-role').noMoney, total: S('fx-role').total, margin: S('fx-role').margin });
  chk('「加工工場には重さと数だけ」: 役割が替わり、札に「null」も金額も出ない。開くのは「重さと数」のシート', S('fx-role').role === 'C' && S('fx-role').fx.halo && !/null|[¥￥]/.test(S('fx-role').fx.halo) && /kg/.test(S('fx-role').fx.halo) && S('fx-role').sheet && S('fx-role').noMoney && S('fx-role').sheetHead === '重さと数' && / kg$/.test(S('fx-role').total));
  chk('つまみは、次の場面へ移ると元の値に戻る', S('fx-role').margin === before.margin);
  log('fx-home', { entry: S('fx-home').entry, starts: S('fx-home').starts, role: S('fx-home').role, sheet: S('fx-home').sheet });
  chk('「入口」: 加工工場の入口には「届いた案件を見る・案件を開く」だけが出る', S('fx-home').entry === 'home' && S('fx-home').starts === 'inbox,open' && S('fx-home').role === 'C' && S('fx-home').ring && !S('fx-home').sheet);
  chk('最後の場面では、入口もシートも閉じ、役割は設計に戻っている', S('fx-end').entry === null && !S('fx-end').sheet && S('fx-end').role === 'A' && S('fx-end').modals === 0);
}

// ----- 終わると、始める前の状態に戻る -----
await page.waitForTimeout(600);
const after = await page.evaluate(async () => ({ same: app.model === window.__m0, store: app.store === window.__store0, n: app.model.instances.length, name: app.project.name, role: app.role(), user: app.user().name, shown: document.getElementById('userName')?.textContent || '', v3role: document.body.dataset.v3role || null, nEst: (await app.store.listEstimates()).length, nProj: (await app.store.listProjects()).length, ls: localStorage.getItem('anglex.v1') === window.__ls0, margin: app.v3 ? app.v3.margin : null, lsMargin: localStorage.getItem('anglex.v3.margin'), panel: !!document.getElementById('atPanel'), modals: document.querySelectorAll('.modal-back').length, sheet: !!document.getElementById('v3Sheet'), entry: document.getElementById('v3Entry')?.dataset.view || null, pending: app._asPending }));
log('after', after);
chk('終わると、始める前のモデル・案件・保存先に戻る（保存した中身は 1 文字も変わらない。見積も案件も増えない）', after.same && after.store && after.n === before.n && after.name === before.name && after.nEst === before.nEst && after.nProj === before.nProj && after.ls && !after.panel && after.modals === 0);
chk('役割と利用者も、始める前に戻る（画面の名前の表示も）', after.role === before.role && after.user === before.user && after.shown === before.user && (!v3 || after.v3role === before.role));
if (v3) chk('v3: 利益のつまみの値・シート・入口も、始める前に戻る', +after.margin === +before.margin && String(after.lsMargin ?? before.margin) === String(before.lsMargin ?? before.margin) && !after.sheet && after.entry === null);

// ----- 途中で戻る・止める: 加工工場の場面から設計の場面へ戻ると、役割も戻る。Esc で終わると元の役割 -----
const back = await page.evaluate(async t => { const A = await import('/js/ui/autoTour.js'); const st = A.startAutoTour(app, { course: 'fix', timeScale: t }); st.setPaused(true); const wait = () => new Promise(r => { const k = setInterval(() => { if (!st.busy) { clearInterval(k); r(); } }, 40); });
  const iC = st.scenes.findIndex(s => s.id === 'fx-role'); await st.go(iC); await wait(); const r1 = app.role(); await st.go(1); await wait(); const r2 = app.role(); const id2 = st.scenes[st.i].id; await st.go(iC); await wait(); const r3 = app.role(); return { r1, r2, id2, r3, n: st.scenes.length }; }, T);
await page.keyboard.press('Escape'); await page.waitForFunction(() => !app.autoTour, null, { timeout: 20000 }); await page.waitForTimeout(400);
const back2 = await page.evaluate(() => ({ role: app.role(), same: app.model === window.__m0, shown: document.getElementById('userName')?.textContent || '', sheet: !!document.getElementById('v3Sheet') }));
log('back', { back, back2 });
chk('加工工場の場面から、設計で見せる場面へ戻ると、役割も設計に戻る。加工工場の場面で Esc を押して終わっても、始める前の役割とモデルに戻る', back.r1 === 'C' && back.r2 === 'A' && back.r3 === 'C' && back2.role === before.role && back2.same && back2.shown === before.user && !back2.sheet);

// ----- 「ひととおり」には入らない（別のコース）。v3 は入口の画面からも始められ、終わると入口に戻る -----
if (!v3) {
  const all = await page.evaluate(async () => { const A = await import('/js/ui/autoTour.js'); const sc = A.tourScenes(app.shell ? 'v2' : 'v1'); return { all: sc.filter(s => !s.ch.includes('fix') && !s.ch.includes('pumpfix')).length, fix: sc.filter(s => s.ch.includes('fix')).length, mixed: sc.some(s => s.ch.includes('fix') && s.ch.length > 1) }; });
  chk('「ひととおり」（14 場面）には「今回の修正」（11 場面）を入れない', all.all === 14 && all.fix === 11 && !all.mixed);
} else {
  await page.evaluate(() => app.v3.showEntry('home')); await page.waitForSelector('#v3AutoTour'); await page.waitForTimeout(400); await page.click('#v3AutoTour'); await page.waitForSelector('.autotour-start #atGo'); await page.click('#atGo'); await page.waitForSelector('#atPanel'); await page.evaluate(t => { app.autoTour.timeScale = t; }, T);
  await page.waitForFunction(() => app.autoTour && !app.autoTour.busy && app.autoTour.i >= 0); const mid = await page.evaluate(() => ({ entry: !!document.getElementById('v3Entry')?.classList.contains('in'), entryView: app.autoTour.saved.entryView }));
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !app.autoTour, null, { timeout: 20000 }); await page.waitForTimeout(500);
  const e2 = await page.evaluate(() => ({ entry: document.getElementById('v3Entry')?.dataset.view || null, starts: [...document.querySelectorAll('.v3-start')].map(b => b.dataset.start).join(), same: app.model === window.__m0 }));
  log('v3 entry', { mid, e2 });
  chk('v3: 入口の画面の「自動説明: 今回の修正」から始められ、終わると入口の画面に戻る', mid.entryView === 'home' && !mid.entry && e2.entry === 'home' && /new/.test(e2.starts) && e2.same);
}
chk('ページのエラーが出ない', errs.length === 0); if (errs.length) log('errs', errs.slice(0, 5));
