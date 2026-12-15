// 自動説明（v1・v2）: ボタン、始める画面、全場面の進行、止める・戻す・進める、終わると元に戻る、説明の間は保存しない、v3 にはボタンを出さない（「今回の修正」のコースは ux54.js）
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const v2 = await page.evaluate(() => !!app.shell);
const T = 0.05; // 説明の時間を 1/20 にして回す

// ----- 準備: サンプルモデル（門型架台など）を置いて保存し、始める前の状態を覚える -----
const before = await page.evaluate(async () => {
  document.querySelectorAll('.modal-back,.guide-ov').forEach(m => m.remove()); try { localStorage.removeItem('anglex.autoTour'); } catch { }
  if (!app.model.instances.length) app.loadDemo(); app.project.name = '自動説明テスト案件'; app.refreshAll();
  if (app.shell) { app.shell.enterApp(4); app.shell.goStep(3); } else document.querySelector('.rtab[data-tab="view"]').click();
  await app.save(true); const idle0 = app._asPending === false; const p = await app.store.getProject(app.project.id); window.__m0 = app.model; window.__store0 = app.store; window.__ls0 = localStorage.getItem('anglex.v1'); app.select(app.model.instances[0].id);
  return { n: app.model.instances.length, name: app.project.name, id: app.project.id, sel: app.selection, view: app.shell?.view, step: app.shell?.step, tab: document.querySelector('.rtab.on')?.dataset.tab || null,
    stored: p && { at: p.updatedAt, n: (p.model?.instances || p.instances || []).length, name: p.name }, nEst: (await app.store.listEstimates()).length, idle0, btn: !!document.getElementById('btnAutoTour'), btnVisible: (document.getElementById('btnAutoTour')?.getClientRects().length || 0) > 0, sm: !!document.getElementById('smAutoTour') };
});
log('before', before);
chk('「▶ 自動説明」のボタンが画面の上にある' + (v2 ? '（v2 は入口の画面にもある）' : ''), before.btn && before.btnVisible && (!v2 || before.sm));

// ----- コマンド検索にも出る -----
await page.keyboard.press('Control+k'); await page.waitForSelector('.cmdk input'); await page.keyboard.type('自動説明'); await page.waitForTimeout(250);
const cmd = await page.evaluate(() => [...document.querySelectorAll('.cmdk-row')].filter(r => /自動説明/.test(r.textContent)).length); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
chk('コマンド検索（Ctrl+K）で「自動説明」が見つかる', cmd >= 1);

// ----- 始める画面 -----
await page.click('#btnAutoTour'); await page.waitForSelector('.autotour-start #atGo');
const dlg = await page.evaluate(() => { const b = document.querySelector('.autotour-start'); return { radios: [...b.querySelectorAll('input[type=radio]')].map(r => r.value + (r.checked ? '*' : '')), speed: [...b.querySelectorAll('#atSpeed option')].map(o => o.value + (o.selected ? '*' : '')), voice: !!b.querySelector('#atVoice'), loop: !!b.querySelector('#atLoop'), text: b.textContent }; });
log('dlg', { radios: dlg.radios, speed: dlg.speed });
chk('始める画面で、コース 5 つ（ひととおり・ポンプユニット架台と強度計算・集計表と見積・今回の修正 2 つ）・速さ・読み上げ・くり返しを選べる', dlg.radios.join() === 'all*,pump,est,pumpfix,fix' && dlg.speed.join() === 'slow,normal*,fast' && dlg.voice && dlg.loop);
chk('始める画面に、終わると元に戻ること・説明の間は保存しないことが書かれている', /元に戻/.test(dlg.text) && /保存しません/.test(dlg.text));

// ----- はじめる → まず一時停止を確かめる -----
await page.click('#atGo'); await page.waitForSelector('#atPanel');
await page.evaluate(t => { const st = app.autoTour; window.__st = st; st.timeScale = t; window.__seen = []; }, T);
await page.click('#atPause'); const p0 = await page.evaluate(() => ({ paused: document.getElementById('atPanel').dataset.paused, el: __st.elapsed, pos: document.querySelector('.at-pos').textContent, title: document.querySelector('.at-title').textContent, label: document.getElementById('atPause').textContent, pref: localStorage.getItem('anglex.autoTour') }));
await page.waitForTimeout(900); const p1 = await page.evaluate(() => ({ el: __st.elapsed, i: __st.i, n: __st.scenes.length, dlgGone: !document.querySelector('.autotour-start') }));
log('pause', { p0, p1 });
chk('はじめると説明の札が出て、1 場面目「はじめに」から始まる（ひととおりは 14 場面）', p0.pos === '1 / 14' && p0.title === 'はじめに' && p1.dlgGone);
chk('「一時停止」で止まり、時間が進まない。ボタンは「再開」になる', p0.paused === '1' && p1.el === p0.el && p1.i === 0 && /再開/.test(p0.label));
chk('選んだコースと速さは、次に開いたときのために覚える', /"course":"all"/.test(p0.pref || '') && /"speed":"normal"/.test(p0.pref || ''));

// ----- 再開して、最後まで自動で流す。場面ごとに画面の状態を記録する -----
await page.evaluate(() => {
  const st = __st; const vis = s => { const e = [...document.querySelectorAll(s)].find(x => x.getClientRects().length > 0); return !!e; };
  st.onScene = sc => { const c = st.ctx; const pump = c.pump(); __seen.push({ id: sc.id, text: document.getElementById('atText').textContent, ring: document.getElementById('atRing').classList.contains('on'), pump: !!pump, own: app.model !== st.saved.model, n: app.model.instances.length, H1: pump?.params?.H1 ?? null, sel: app.selection && app.selection === pump?.id,
    step: app.shell?.step ?? null, view: app.shell?.view ?? null, tab: document.querySelector('.rtab.on')?.dataset.tab || null, modals: document.querySelectorAll('.modal-back').length, rot: app.viewer.controls.autoRotate,
    stV: vis('#stVerdict'), cc: vis('#ccBox'), ccCond: vis('#ccCond'), ccLoads: vis('#ccLoads'), ccChecks: vis('#ccChecks'), ccOthers: vis('#ccOthers'), est: vis('.est-table'), setBar: vis('#estSetBar'), nEst: Object.keys(app.store.d?.estimates || {}).length, sandbox: app.store !== window.__store0, up: vis('#uploadZone'), imp: vis('#btnImport'), max: document.getElementById('stMax')?.textContent || '', project: app.project.name }); };
  st.onStop = () => { window.__log = st.log.slice(); window.__stopped = true; };
});
await page.click('#atPause');
await page.waitForFunction(() => window.__stopped === true && !app.autoTour, null, { timeout: 420000 });
const run = await page.evaluate(() => ({ seen: __seen, log: __log }));
const S = id => run.seen.find(s => s.id === id) || {};
log('scenes', run.seen.map(s => `${s.id}${s.ring ? '◎' : ''}`).join(' '));
log('log', run.log);
log('sample', S('sample')); log('props', S('props')); log('strength', S('strength')); log('cmp-checks', S('cmp-checks')); log('est', S('est'));
const ids = 'sample look props strength cmp cmp-loads cmp-checks cmp-others sched est formats import end'; // 「はじめに」は上で確かめた
chk('残りの 13 場面が順に最後まで流れ、押す場所・示す場所がすべて見つかる', run.seen.map(s => s.id).join(' ') === ids && run.log.length === 0);
chk('どの場面にも説明の文が出る（40 字以上）', run.seen.every(s => (s.text || '').length >= 40));
chk('「サンプルの場所」で、ポンプユニット架台 1 台が置かれる（始める前のモデルとは別のモデル）', S('sample').pump && S('sample').own && S('sample').n === 1 && /ポンプユニット/.test(S('sample').text) && (v2 ? /CAD取込/.test(S('sample').text) && S('sample').step === 4 : /読込/.test(S('sample').text)));
chk('「3D で見る」で、3D が自動で回る', S('look').rot === true && S('look').ring && (v2 ? S('look').step === 4 : true));
chk('「寸法を変える」で、架台を選び、上段の高さが 1,800 mm になる。次の場面では 1,500 に戻り、回転も止まる', S('props').sel && S('props').H1 === 1800 && S('props').rot === false && (S('strength').H1 ?? 1500) === 1500);
chk('「強度計算」で、結果の画面が開き、説明の文に検定比が入る', S('strength').stV && /検定比 \d\.\d\d/.test(S('strength').text) && S('strength').modals === 1);
chk('「計算書と比べる」の 4 場面で、条件・配管の重さ・部材の検定・計算書にない照査を順に示す', S('cmp').ccCond && S('cmp-loads').ccLoads && S('cmp-checks').ccChecks && S('cmp-others').ccOthers && ['cmp', 'cmp-loads', 'cmp-checks', 'cmp-others'].every(k => S(k).ring && S(k).cc));
chk('説明の文に、突き合わせの数（配管 5 行、検定 12 行の内訳）が入る', /5 行のうち 5 行/.test(S('cmp-loads').text) && /12 行のうち、合う \d+・近い \d+・要確認 \d+/.test(S('cmp-checks').text));
chk('「集計表」「書き出し」は、前の画面を閉じてから 1 枚だけ開く', S('sched').modals === 1 && S('formats').modals === 1 && !S('sched').cc);
chk(v2 ? '「見積」は 5 つ目の画面へ移って見積を実際に作り、2 つの単価の欄を示す。「図面から読む」は 1 つ目の画面の読み込み欄を示す' : '「見積」は見積の画面を開いて見積を実際に作り、2 つの単価の欄を示す。「図面から読む」は「読込」の帯を示す', (v2 ? S('est').step === 5 && S('import').step === 1 && S('import').up : S('est').modals === 1 && S('import').tab === 'import' && S('import').imp) && S('est').est && S('est').setBar && S('est').ring && /自社工場/.test(S('est').text));
chk('最後の場面では、開いていた画面がすべて閉じる', S('end').modals === 0);

// ----- 終わったあと: 元の状態に戻る。説明の間は保存されていない -----
const after = await page.evaluate(async () => { const p = await app.store.getProject(app.project.id); await new Promise(r => setTimeout(r, 300));
  return { same: app.model === window.__m0, n: app.model.instances.length, name: app.project.name, id: app.project.id, sel: app.selection, view: app.shell?.view, step: app.shell?.step, tab: document.querySelector('.rtab.on')?.dataset.tab || null, title: document.getElementById('projectName')?.textContent,
    stored: p && { at: p.updatedAt, n: (p.model?.instances || p.instances || []).length, name: p.name }, nEst: (await app.store.listEstimates()).length, storeBack: app.store === window.__store0, lsSame: localStorage.getItem('anglex.v1') === window.__ls0, parts: ['atPanel', 'atRing', 'atCursor'].filter(i => document.getElementById(i)).length, modals: document.querySelectorAll('.modal-back').length, tour: app.autoTour, bodyCls: document.body.classList.contains('at-on'), rot: app.viewer.controls.autoRotate, toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join('|'), pump: app.model.instances.some(i => app.model.familyOf(i)?.id === 'pump_unit') }; });
log('after', after);
chk('終わると、始める前のモデル・案件名・選択に戻る（サンプルの架台は残らない）', after.same && after.n === before.n && after.name === before.name && after.id === before.id && after.title === before.name && after.sel === before.sel && !after.pump);
chk(v2 ? '終わると、始める前の画面（3 つ目の画面）に戻る' : '終わると、始める前の帯（表示）に戻る', v2 ? after.view === before.view && after.step === before.step : after.tab === before.tab);
chk('終わると、説明の札・枠・カーソル・開いていた画面が消え、回転も止まる', after.parts === 0 && after.modals === 0 && after.tour === null && !after.bodyCls && after.rot === false && /元の状態に戻しました|始める前の状態に戻しました/.test(after.toast));
chk('説明の間は保存されない（保存済みの案件は、始める前のまま）', after.stored && before.stored && after.stored.at === before.stored.at && after.stored.n === before.stored.n && after.stored.name === before.stored.name);
chk('説明の中で作った見積は、仮の保存先にだけ入り、終わると残らない（ブラウザに保存されたデータは 1 文字も変わらない）', S('est').sandbox && S('est').nEst === before.nEst + 1 && after.nEst === before.nEst && after.storeBack && after.lsSame);

// ----- 手で進める・戻す、キー、途中で終わる -----
const man = await page.evaluate(async t => {
  const at = await import('./js/ui/autoTour.js'); const wait = ms => new Promise(r => setTimeout(r, ms)); const idle = async () => { for (let k = 0; k < 400 && app.autoTour?.busy; k++) await wait(50); await wait(60); };
  const key = k => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); const pos = () => document.querySelector('.at-pos')?.textContent; const id = () => document.getElementById('atPanel')?.dataset.scene;
  const st = at.startAutoTour(app, { course: 'pump', timeScale: t }); const twice = at.startAutoTour(app, { course: 'est' }) === st; st.setPaused(true); const n = st.scenes.length; const p1 = pos();
  key('ArrowRight'); await idle(); const a = { pos: pos(), id: id(), pump: !!st.ctx.pump() };
  document.getElementById('atNext').click(); await idle(); const b = { pos: pos(), id: id() };
  key('ArrowLeft'); await idle(); const c = { pos: pos(), id: id() }; document.getElementById('atPrev').click(); await idle(); const d = { pos: pos(), id: id() };
  key(' '); const resumed = st.paused === false; key(' '); const paused = st.paused === true;
  // 「寸法を変える」の途中で保存しようとしても保存されない
  await st.go(3); await idle(); const H1 = st.ctx.pump()?.params?.H1; const pb = await app.store.getProject(st.saved.project.id); await app.save(false); app.scheduleAutosave(); const pa = await app.store.getProject(st.saved.project.id);
  const saveToast = [...document.querySelectorAll('.toast')].some(x => /自動説明の間は保存しません/.test(x.textContent)); const timer = app._as;
  // 速さを変える
  const sel = document.getElementById('atSpeedSel'); sel.value = 'fast'; sel.dispatchEvent(new Event('change', { bubbles: true })); const fast = st.speed === 'fast';
  // 「計算書と比べる」の途中（画面が 2 枚開いている）で Esc
  await st.go(5); await idle(); const mods = document.querySelectorAll('.modal-back').length; key('Escape'); await wait(400);
  return { n, p1, twice, a, b, c, d, resumed, paused, H1, noSave: pb.updatedAt === pa.updatedAt && pa.name === pb.name, saveToast, fast, mods, ended: app.autoTour === null, same: app.model === window.__m0, name: app.project.name, modals: document.querySelectorAll('.modal-back').length, panel: !!document.getElementById('atPanel') };
}, T);
log('manual', man);
chk('「ポンプユニット架台と強度計算」のコースは 10 場面。説明の途中で、もう 1 つ始めることはできない', man.n === 10 && man.p1 === '1 / 10' && man.twice);
chk('「次」「前」のボタンと ← → キーで、場面を進める・戻すができる', man.a.pos === '2 / 10' && man.a.id === 'sample' && man.a.pump && man.b.id === 'look' && man.c.id === 'sample' && man.d.id === 'intro');
chk('スペースキーで、一時停止と再開を切り替えられる', man.resumed && man.paused);
chk('説明の間に保存を押しても保存せず、その理由を知らせる', man.H1 === 1800 && man.noSave && man.saveToast);
chk('説明の札で、速さを変えられる', man.fast);
chk('画面が開いている場面で Esc を押すと、画面を閉じて終わり、元の状態に戻る', man.mods === 2 && man.ended && man.same && man.name === before.name && man.modals === 0 && !man.panel);

// ----- 始める直前の変更（自動保存を待っている分）は、説明を始める前に保存する。作っている途中の見積は、終わっても本物に入らない -----
const pend = await page.evaluate(async t => {
  const at = await import('./js/ui/autoTour.js'); const es = await import('./js/ui/estimate.js'); const wait = ms => new Promise(r => setTimeout(r, ms)); const inst = app.model.instances[0]; const x0 = inst.pos[0];
  app.model.updateInstance(inst.id, { pos: [x0 + 123, inst.pos[1], inst.pos[2]] }); const pending = app._asPending === true; const n0 = (await app.store.listEstimates()).length;
  const st = at.startAutoTour(app, { course: 'est', timeScale: t }); st.setPaused(true); await wait(200); const p = await st.saved.store.getProject(app.project.id); const savedX = (p.model?.instances || p.instances || []).find(i => i.id === inst.id)?.pos?.[0];
  st.ctx.loadPump(); const making = es.createEstimate(app); st.stop(); const made = await making; await wait(300); const n1 = (await app.store.listEstimates()).length;
  app.model.updateInstance(inst.id, { pos: [x0, inst.pos[1], inst.pos[2]] }); await app.save(true);
  return { pending, x0, savedX, n0, n1, made, cur: app.currentEstimateId ?? null, same: app.model === window.__m0 };
}, T);
log('pending', pend);
chk('始める直前の変更（自動保存を待っていた分）は、説明を始める前に保存される', pend.pending && pend.savedX === pend.x0 + 123);
chk('見積を作っている途中で説明を終えても、その見積は本物の保存先に入らない', pend.n1 === pend.n0 && pend.made === null && pend.cur === null && pend.same);

// ----- 「集計表・見積・書き出し」のコースを、くり返しで -----
const loop = await page.evaluate(async t => {
  const at = await import('./js/ui/autoTour.js'); const wait = ms => new Promise(r => setTimeout(r, ms)); const seen = [];
  if (app.shell) app.shell.showView('modeselect'); const view0 = app.shell?.view ?? null;
  const st = at.startAutoTour(app, { course: 'est', loop: true, timeScale: t }); st.onScene = sc => seen.push(sc.id);
  for (let k = 0; k < 2400 && seen.filter(x => x === 'intro').length < 1; k++) await wait(50); // intro の 2 回目（1 回目は onScene を付ける前）
  const log = st.log.slice(); const own = app.model !== st.saved.model && st.ctx.pump(); st.stop(); await wait(300);
  return { n: st.scenes.length, seen, log, own: !!own, view0, view: app.shell?.view ?? null, same: app.model === window.__m0, ended: app.autoTour === null };
}, T);
log('loop', loop);
chk('「集計表・見積・書き出し」のコースは 6 場面。モデルが要る場面では、サンプルの架台に入れ替えて見せる', loop.n === 6 && loop.seen.slice(0, 5).join(' ') === 'sched est formats import end' && loop.log.length === 0);
chk('「くり返す」にすると、最後の場面のあと最初へ戻って続く', loop.seen.includes('intro') && loop.ended && loop.same);
if (v2) chk('v2 の入口の画面から始めても、終わると入口の画面に戻る', loop.view0 === 'modeselect' && loop.view === 'modeselect');

// ----- v3 には出さない -----
const v3 = await page.evaluate(async () => { const t = await (await fetch('./v3.html')).text(); const i = await (await fetch('./index.html')).text(); const w = await (await fetch('./v2.html')).text(); return { v3: /btnAutoTour|smAutoTour/.test(t), v1: /id="btnAutoTour"/.test(i), v2: /id="btnAutoTour"/.test(w) && /id="smAutoTour"/.test(w) }; });
chk('「▶ 自動説明」のボタンは v1 と v2 だけにある（v3 はボタンを置かず、コマンド検索・「使い方」・入口から「今回の修正」だけを始める。ux54.js で確かめる）', !v3.v3 && v3.v1 && v3.v2);
log('errors', errs);
chk('ページのエラーがない', errs.length === 0);
