// 自動説明「今回の修正（ポンプユニット架台）」（v1・v2・v3）: 入口、14 場面の進行、場面ごとに実際の画面と数字が合うこと、前後の場面へ飛んでも状態がそろうこと、終わると元に戻ること
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const ver = await page.evaluate(() => app.v3 ? 'v3' : app.shell ? 'v2' : 'v1'); const v2 = ver === 'v2', v3 = ver === 'v3';
const T = 0.05; // 説明の時間を 1/20 にして回す

// ----- 準備: 自分の案件（配管サポート一式）を置いて保存し、始める前の状態を覚える -----
const before = await page.evaluate(async () => {
  document.querySelectorAll('.modal-back,.guide-ov').forEach(m => m.remove()); try { localStorage.removeItem('anglex.autoTour'); } catch { }
  if (app.v3) { const E = await import('/js/ui/v3entry.js'); E.hideEntry?.(app); }
  app.startSample(() => app.loadDemo()); app.project.name = 'ポンプ架台の説明テスト案件'; app.refreshAll();
  if (app.shell) app.shell.enterApp(4);
  await app.save(true); await new Promise(r => setTimeout(r, 400));
  window.__m0 = app.model; window.__store0 = app.store; window.__ls0 = localStorage.getItem('anglex.v1');
  return { n: app.model.instances.length, name: app.project.name, role: app.role(), user: app.user().name, nEst: (await app.store.listEstimates()).length, nProj: (await app.store.listProjects()).length };
});
log('before', before);

// ----- 入口: コマンド検索・「使い方」 -----
await page.keyboard.press('Control+k'); await page.waitForSelector('.cmdk input'); await page.keyboard.type('ポンプユニット架台'); await page.waitForTimeout(300);
const cmd = await page.evaluate(() => [...document.querySelectorAll('.cmdk-row')].filter(r => /自動説明: 今回の修正（ポンプユニット架台）/.test(r.textContent)).length); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
chk('コマンド検索（Ctrl+K）で「自動説明: 今回の修正（ポンプユニット架台）」が見つかる', cmd === 1);
await page.evaluate(() => app.showShortcuts()); await page.waitForSelector('#kbAutoTourPump'); await page.click('#kbAutoTourPump'); await page.waitForSelector('.autotour-start #atGo');
const dlg = await page.evaluate(() => { const b = document.querySelector('.autotour-start'); return { radios: [...b.querySelectorAll('input[type=radio]')].map(r => r.value + (r.checked ? '*' : '')), nModal: document.querySelectorAll('.modal-back').length, text: b.textContent }; });
log('dlg', { radios: dlg.radios, nModal: dlg.nModal });
chk('「使い方」の「自動説明: ポンプユニット架台の修正」から始める画面が開き、そのコースが選ばれている', dlg.radios.join() === (v3 ? 'pumpfix*,fix' : 'all,pump,est,pumpfix*,fix') && dlg.nModal === 1 && /今回の修正（ポンプユニット架台）/.test(dlg.text) && /つなぎ目/.test(dlg.text));

// ----- はじめる → 最後まで自動で流す。場面ごとに画面の状態を記録する -----
await page.click('#atGo'); await page.waitForSelector('#atPanel');
await page.evaluate(async t => {
  const C = await import('/js/bim/cost.js'); const U = await import('/js/ui/jointPrep.js'); const ST = await import('/js/ui/strength.js'); const { fmt } = await import('/js/ui/common.js');
  const st = app.autoTour; window.__st = st; st.timeScale = t; window.__seen = []; const q = s => document.querySelector(s); const vis = s => [...document.querySelectorAll(s)].some(x => x.getClientRects().length > 0); const tx = s => [...document.querySelectorAll(s)].filter(x => x.getClientRects().length > 0).map(x => x.textContent).join(' | ');
  const rec = sc => { const top = [...document.querySelectorAll('.modal')].pop(); const pu = app.model.instances.find(i => app.model.familyOf(i)?.id === 'pump_unit'); let f = {};
    try { const parts = app.instanceParts(pu); const est = C.estimateModel(app.model, app.rates()); const line = est.lines.find(l => l.instIds?.includes(pu.id)); const s = ST.strengthOf(app, pu); const recv = parts.filter(p => p.kind === 'member' && /配管受け (脚|横材)/.test(p.name));
      f = { welds: parts.filter(p => p.kind === 'weld').length, weldL: Math.round(parts.filter(p => p.kind === 'weld').reduce((a, p) => a + p.length, 0)), sum: U.jointPrepSummary(U.jointPrepData(app)), ops: pu.params?.jointOps ? JSON.parse(pu.params.jointOps).length : 0, unit: fmt.yen(line.cost.factoryPrice), weldYen: fmt.yen(line.cost.weld), mass: fmt.kg(est.totalMass), lens: [...new Set(recv.map(p => Math.round(p.length)))].sort((a, b) => a - b).join('・'), weldChk: s.connections.filter(x => x.kind === 'weld').length, conn: s.connections.length }; } catch (e) { f = { err: String(e?.message || e) }; }
    const ring = document.getElementById('atRing'); const px = k => parseFloat(ring.style[k]) || 0; const rb = [px('left'), px('top'), px('left') + px('width'), px('top') + px('height')].map(Math.round);
    const inRing = sel => { const e = [...document.querySelectorAll(sel)].find(x => x.getClientRects().length > 0); if (!e) return false; const r = e.getBoundingClientRect(); const cx = (Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2, cy = (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2; return cx >= rb[0] - 2 && cx <= rb[2] + 2 && cy >= rb[1] - 2 && cy <= rb[3] + 2; };
    const cards = Object.fromEntries([...document.querySelectorAll('.modal.jointprep .jp-card')].map(c => [c.dataset.card, c.querySelector('.v').textContent]));
    return { id: sc.id, title: sc.t, text: document.getElementById('atText').textContent, ring: ring.classList.contains('on'), ringBox: rb, role: app.role(), own: app.model !== st.saved.model, n: app.model.instances.length, pump: !!pu, sandbox: app.store !== window.__store0, sel: app.model.getInstance?.(app.selection)?.mark || null, f,
      modals: document.querySelectorAll('.modal-back').length, cls: top?.className || '', cards, jpRows: document.querySelectorAll('.modal.jointprep tr[data-key]').length, ringCards: inRing('.modal.jointprep .jp-cards'), ringMode: inRing('.modal.jointprep tr[data-key] select[data-jp="mode"]'),
      cost: tx(app.v3 ? '#v3Halo' : app.shell ? '#costHost' : '#props .kv.total'), stTab: tx('.modal.st-modal .tab.on'), stRows: [...document.querySelectorAll('#stDetail .st-chk tbody tr')].filter(r => r.getClientRects().length).length,
      pdOn: q('.modal.piecedwg .pd-list tr.on')?.dataset.no || null, pdInfo: tx('.modal.piecedwg [data-pd="info"]'), pdSvg: !!q('.modal.piecedwg .pd-view svg'), stkBars: tx('.modal.stockplan [data-stk="bars"]'), stkCuts: [...new Set([...document.querySelectorAll('.modal.stockplan .stk-bar span')].map(x => x.textContent))].join(), ringStk: inRing('.modal.stockplan .stk-g:nth-of-type(3)') || [...document.querySelectorAll('.modal.stockplan .stk-g')].some(g => /L-50/.test(g.textContent) && (() => { const r = g.getBoundingClientRect(); return Math.abs(r.left - 6 - rb[0]) < 12 && Math.abs(r.top - 6 - rb[1]) < 12; })()),
      plLines: tx('.modal.partslist [data-pl="lines"]'), plYen: /[¥￥]/.test(q('.modal.partslist')?.textContent || ''), plHead: [...document.querySelectorAll('.modal.partslist thead th')].map(x => x.textContent).join(), wiOn: q('.modal.workinst .wi-item.on')?.dataset.piece || null, wiOps: document.querySelectorAll('.modal.workinst [data-wi="ops"] tbody tr').length, wiText: (q('.modal.workinst [data-wi="ops"]')?.textContent || '').slice(0, 200),
      spProg: tx('.modal.seispick [data-sp="prog"]'), spCells: [...document.querySelectorAll('.modal.seispick td[data-cls]')].map(td => td.dataset.cls + ':' + (td.querySelector('[data-sp="ratio"]')?.textContent || '')).join(), fx: JSON.parse(JSON.stringify({ piece: st.fx.piece || null, pieces: st.fx.pieces || null, wi: st.fx.wi || null, jpDone: st.fx.jpDone, jpClash0: st.fx.jpClash0, jpClash1: st.fx.jpClash1, jpWeld: st.fx.jpWeld || '', seis: st.fx.seis || '', bars: st.fx.bars || '', stkCut: st.fx.stkCut || '', plLines: st.fx.plLines || '' })) }; };
  st.onScene = sc => __seen.push(rec(sc)); if (!st.busy && st.i >= 0) __seen.push(rec(st.scenes[st.i]));
  st.onStop = () => { window.__log = st.log.slice(); window.__stopped = true; };
}, T);
await page.waitForFunction(() => window.__stopped === true && !app.autoTour, null, { timeout: 420000 });
const run = await page.evaluate(() => ({ seen: __seen, log: __log })); const S = id => run.seen.filter(s => s.id === id).pop() || { f: {}, fx: {}, cards: {} };
log('scenes', run.seen.map(s => `${s.id}${s.ring ? '◎' : ''}`).join(' ')); log('log', run.log);
const ids = 'pf-intro pf-clash pf-joint pf-mode pf-butt pf-after pf-cost pf-strength pf-piece pf-stock pf-parts pf-work pf-seismic pf-end';
const order = run.seen.map(s => s.id).filter((x, i, a) => x !== a[i - 1]).join(' ');
chk('14 場面が順に最後まで流れ、押す場所・示す場所がすべて見つかる', order === ids && run.log.length === 0);
chk('どの場面にも説明の文が出る（40 字以上）', run.seen.every(s => (s.text || '').length >= 40));
chk('説明の間は、ポンプユニット架台のサンプル 1 台（始める前のモデルとは別のモデル）と、仮の保存先を、設計の役割で使う', run.seen.every(s => s.own && s.pump && s.sandbox && s.n === 1 && s.role === 'A'));
const a = S('pf-intro'), b = S('pf-clash');
log('pf-intro', { text: a.text, f: a.f }); log('pf-clash', { text: b.text, f: b.f });
chk('「はじめに」: 溶接の線の数（222 本）を実際のモデルから数えて、説明の文に入れる', a.f.welds === 222 && a.f.weldL === 39188 && a.text.includes(`溶接の線 ${a.f.welds} 本（のべ 39.2 m）`) && a.modals === 0);
chk('「食い込み」: 処理の前の状態（食い込み 16 か所、処理なし）で 3D の角に寄り、数を説明の文に入れる', b.f.sum?.clash === 16 && b.f.ops === 0 && b.text.includes('16 か所') && /最大 50 mm/.test(b.text) && b.modals === 0 && b.f.lens === '350');
const j = S('pf-joint'), m = S('pf-mode'), bt = S('pf-butt');
log('pf-joint', { text: j.text, cards: j.cards, cls: j.cls, ring: j.ringCards }); log('pf-butt', { text: bt.text, cards: bt.cards, f: bt.f, fx: bt.fx });
chk('「つなぎ目の処理を開く」: 画面が実際に開き、食い込み 16・突き付け 103 の数が画面と説明の文で合う', /jointprep/.test(j.cls) && j.cards.clash === '16' && j.cards.butt === '103' && j.jpRows === 16 && j.ring && j.ringCards && j.text.includes('119 か所') && j.text.includes('食い込み 16 か所'));
chk('「直し方」: 画面を開いたまま、行の「処理」の欄を示す', /jointprep/.test(m.cls) && m.modals === 1 && m.ring && m.ringMode && m.f.sum?.clash === 16 && /突き付け/.test(m.text) && /切欠き/.test(m.text) && /溶接の線も引き直して、何 mm 溶接できるか/.test(m.text));
chk('「まとめて突き付け」: ボタンを実際に押し、8 か所に処理が入って食い込みが 16 → 0 になる（画面・モデル・説明の文が合う）', /jointprep/.test(bt.cls) && bt.cards.clash === '0' && bt.cards.done === '8' && bt.f.sum?.clash === 0 && bt.f.ops === 8 && /8 か所に処理/.test(bt.text) && /16 から 0 か所/.test(bt.text));
chk('「まとめて突き付け」: 溶接できる長さが長く残るほうを切ると言い、画面の「溶接の線」の値（1,600 → 1,104 mm）が説明の文に入る', /溶接できる長さが長く残るほうだけを切ります/.test(bt.text) && bt.cards.weld === '1,600 → 1,104 mm' && bt.fx.jpWeld === bt.cards.weld && bt.text.includes(`のべ ${bt.cards.weld} です`) && j.cards.weld === '—');
const af = S('pf-after'), co = S('pf-cost');
log('pf-after', { text: af.text, f: af.f }); log('pf-cost', { text: co.text, cost: (co.cost || '').slice(0, 120), f: co.f, sel: co.sel });
chk('「3D・長さ・重さ」: 画面を閉じて同じ角に寄り、切ったあとの長さ（294・350）と重さが説明の文に入る', af.modals === 0 && af.f.sum?.clash === 0 && af.f.lens === '294・350' && af.text.includes('294・350 mm') && af.text.includes(af.f.mass) && af.text.includes(a.f.mass) && af.f.mass !== a.f.mass);
chk('「3D・長さ・重さ」: 溶接の線を引き直したこと（8 か所で 1,600 → 1,104 mm）を、モデルの値で言う。「動かしていません」とは言わない', af.f.welds === 238 && af.f.weldL === 38692 && af.f.sum.weldN === 8 && af.f.sum.weldFrom === 1600 && af.f.sum.weldTo === 1104 && af.text.includes('この 8 か所の溶接は、のべ 1,600 mm から 1,104 mm になります') && /溶接の線も、切った端に引き直しました/.test(af.text) && !/動かしていません/.test(run.seen.map(s => s.text).join(' ')));
chk('「原価と見積」: 架台を選び、画面の工場原価・見積の単価・説明の文の金額が同じ。溶接の費用も文に入る', co.sel === 'PU-1' && co.ring && co.f.unit && co.cost.includes(co.f.unit) && co.text.includes(co.f.unit) && co.text.includes(co.f.weldYen) && co.text.includes(b.f.unit) && co.f.unit !== b.f.unit && /単価と同じ/.test(co.text));
chk('「原価と見積」: 溶接の費用が処理の前より下がり、前後の金額と、引き直したあとの線の数・長さ（238 本・38.7 m）が文に入る', co.f.weldYen !== b.f.weldYen && co.text.includes(`うち溶接は ${co.f.weldYen}（処理の前は ${b.f.weldYen}）`) && co.text.includes('溶接の線 238 本・のべ 38.7 m'));
const sg = S('pf-strength');
log('pf-strength', { text: sg.text, tab: sg.stTab, rows: sg.stRows, f: sg.f });
chk('「強度計算」: 強度計算の画面の「接合・アンカー」を開き、溶接の検定の数（94 か所）が説明の文に入る', /st-modal/.test(sg.cls) && /^接合・アンカー（162）/.test(sg.stTab) && sg.stRows === 162 && sg.ring && sg.f.weldChk === 94 && sg.text.includes(`うち溶接 ${sg.f.weldChk} か所`) && sg.text.includes(`接合 ${sg.f.conn} か所`) && /変わりません/.test(sg.text) && /溶接でいちばん厳しい所/.test(sg.text) && /引き直したあとの線の長さで計算します/.test(sg.text));
const pc = S('pf-piece'), sk = S('pf-stock'), pl = S('pf-parts'), wi = S('pf-work'), sp = S('pf-seismic'), en = S('pf-end');
log('pf-piece', { text: pc.text, on: pc.pdOn, info: pc.pdInfo, fx: pc.fx.piece }); log('pf-stock', { text: sk.text, bars: sk.stkBars, cuts: sk.stkCuts }); log('pf-parts', { text: pl.text, lines: pl.plLines, head: pl.plHead }); log('pf-work', { text: wi.text, on: wi.wiOn, ops: wi.wiOps, wi: wi.fx.wi }); log('pf-seismic', { text: sp.text, prog: sp.spProg, cells: sp.spCells });
chk('「単品図」: 単品図の画面で、突き付けにした部品（294 mm・4 本）を選んで図を出し、部品番号が説明の文に入る', /piecedwg/.test(pc.cls) && pc.fx.piece && pc.pdOn === pc.fx.piece.no && /294 mm、4 本/.test(pc.pdInfo) && pc.pdSvg && pc.ring && pc.text.includes(pc.fx.piece.no) && pc.text.includes('294 mm、4 本') && pc.text.includes(`${pc.fx.pieces.kinds} 種類`));
chk('「定尺の拾い」: 定尺の本数が画面と説明の文で合い、切り方に 294 mm が並ぶ', /stockplan/.test(sk.cls) && sk.stkBars && sk.text.includes(sk.stkBars) && /(^|,)294(,|$)/.test(sk.stkCuts) && sk.text.includes('切ったあとの 294 mm が並びます') && sk.ring);
chk('「部材一覧表」: 金額の列も ¥ の字もなく、行数が説明の文に入る', /partslist/.test(pl.cls) && !pl.plYen && !/金額|単価/.test(pl.plHead) && pl.plLines && pl.text.includes(`${pl.plLines} 行`) && pl.ring && /溶接は部材ではない/.test(pl.text));
chk('「加工指示」: 加工指示の画面で、突き付けにした部品を選び、切断が 294 mm で出る', /workinst/.test(wi.cls) && wi.fx.piece && wi.wiOn === wi.fx.piece.no && wi.wiOps >= 2 && /294/.test(wi.wiText) && wi.ring && wi.text.includes(wi.fx.piece.no) && wi.fx.wi && wi.text.includes(`加工は ${wi.fx.wi.ops} 個`));
chk('「耐震クラス」: 計算が終わるまで待ち、クラス S・A・B の検定比が画面と説明の文で合う', /seispick/.test(sp.cls) && /計算しました/.test(sp.spProg) && sp.spCells.split(',').length === 3 && sp.spCells.split(',').every(x => { const [k, r] = x.split(':'); return r && sp.text.includes(`クラス ${k} で ${r}`); }) && sp.ring && /溶接の脚長/.test(sp.text));
chk('「おわり」: 画面をすべて閉じる', en.modals === 0 && !en.ring && /説明が終わると消えます/.test(en.text));

// ----- 終わったあと: 始める前のモデル・案件・保存先に戻る -----
await page.waitForTimeout(500);
const after = await page.evaluate(async () => ({ same: app.model === window.__m0, store: app.store === window.__store0, n: app.model.instances.length, name: app.project.name, role: app.role(), user: app.user().name, nEst: (await app.store.listEstimates()).length, nProj: (await app.store.listProjects()).length, ls: localStorage.getItem('anglex.v1') === window.__ls0, panel: !!document.getElementById('atPanel'), modals: document.querySelectorAll('.modal-back').length, ops: app.model.instances.some(i => i.params?.jointOps), pump: app.model.instances.some(i => app.model.familyOf(i)?.id === 'pump_unit') }));
log('after', after);
chk('終わると、始める前のモデル・案件・保存先に戻る（保存した中身は 1 文字も変わらない。つなぎ目の処理も残らない）', after.same && after.store && after.n === before.n && after.name === before.name && after.nEst === before.nEst && after.nProj === before.nProj && after.ls && !after.panel && after.modals === 0 && !after.ops && !after.pump && after.role === before.role && after.user === before.user);

// ----- 場面を飛んでも、その場面が要る状態（処理の前・後）にそろう -----
const jump = await page.evaluate(async t => { const A = await import('/js/ui/autoTour.js'); const U = await import('/js/ui/jointPrep.js'); const st = A.startAutoTour(app, { course: 'pumpfix', timeScale: t }); st.setPaused(true); const wait = () => new Promise(r => { const k = setInterval(() => { if (!st.busy) { clearInterval(k); r(); } }, 40); });
  const I = id => st.scenes.findIndex(s => s.id === id); const clash = () => U.jointPrepSummary(U.jointPrepData(app)).clash; const top = () => [...document.querySelectorAll('.modal')].pop()?.className || ''; const card = () => document.querySelector('.modal.jointprep .jp-card[data-card="clash"] .v')?.textContent || null; const out = {};
  await wait(); await st.go(I('pf-work')); await wait(); out.work = { clash: clash(), top: top(), on: document.querySelector('.modal.workinst .wi-item.on')?.dataset.piece || null, piece: st.fx.piece?.no || null };
  await st.go(I('pf-mode')); await wait(); out.mode = { clash: clash(), top: top(), card: card(), modals: document.querySelectorAll('.modal-back').length };
  await st.go(I('pf-butt')); await wait(); out.butt = { clash: clash(), card: card() };
  await st.go(I('pf-mode')); await wait(); out.mode2 = { clash: clash(), card: card(), modals: document.querySelectorAll('.modal-back').length };
  await st.go(I('pf-after')); await wait(); out.after = { clash: clash(), modals: document.querySelectorAll('.modal-back').length };
  await st.go(I('pf-clash')); await wait(); out.clash = { clash: clash(), modals: document.querySelectorAll('.modal-back').length }; out.log = st.log.slice(); out.n = st.scenes.length; return out; }, T);
await page.keyboard.press('Escape'); await page.waitForFunction(() => !app.autoTour, null, { timeout: 20000 }); await page.waitForTimeout(400);
const jump2 = await page.evaluate(() => ({ same: app.model === window.__m0, modals: document.querySelectorAll('.modal-back').length, ls: localStorage.getItem('anglex.v1') === window.__ls0 }));
log('jump', { jump, jump2 });
chk('後ろの場面（加工指示）から始めても、処理を入れた状態で画面が開く', jump.work.clash === 0 && /workinst/.test(jump.work.top) && jump.work.on && jump.work.on === jump.work.piece);
chk('前の場面（直し方）へ戻ると、処理を外した状態で、つなぎ目の画面を開き直す（食い込み 16）', jump.mode.clash === 16 && /jointprep/.test(jump.mode.top) && jump.mode.card === '16' && jump.mode.modals === 1);
chk('「まとめて突き付け」のあとで「直し方」へ戻っても、画面の数が古いままにならない（16 に戻る）', jump.butt.clash === 0 && jump.butt.card === '0' && jump.mode2.clash === 16 && jump.mode2.card === '16' && jump.mode2.modals === 1);
chk('処理の後の 3D の場面と、前の 3D の場面を行き来すると、形もそのつど切り替わる。途中の Esc で元のモデルに戻る', jump.after.clash === 0 && jump.after.modals === 0 && jump.clash.clash === 16 && jump.clash.modals === 0 && jump.log.length === 0 && jump2.same && jump2.modals === 0 && jump2.ls);

// ----- コースの分け方。v3 は入口の画面からも始められる -----
const split = await page.evaluate(async () => { const A = await import('/js/ui/autoTour.js'); const v = app.v3 ? 'v3' : app.shell ? 'v2' : 'v1'; const sc = A.tourScenes(v); const st = A.startAutoTour(app, { course: v === 'v3' ? 'fix' : 'all', timeScale: 0.05 }); st.setPaused(true); const n = st.scenes.length; const any = st.scenes.some(s => s.id.startsWith('pf-')); await st.stop(); return { pf: sc.filter(s => s.ch.includes('pumpfix')).length, mixed: sc.some(s => s.ch.includes('pumpfix') && s.ch.length > 1), n, any }; });
await page.waitForFunction(() => !app.autoTour, null, { timeout: 20000 }); await page.waitForTimeout(300);
log('split', split);
chk(v3 ? 'v3: 「今回の修正（全体レビュー）」（7 場面）には、ポンプユニット架台の場面を入れない' : '「ひととおり」（14 場面）には、ポンプユニット架台の修正の場面（14 場面）を入れない', split.pf === 14 && !split.mixed && !split.any && split.n === (v3 ? 7 : 14));
if (v3) {
  await page.evaluate(() => app.v3.showEntry('home')); await page.waitForSelector('#v3AutoTourPump'); await page.waitForTimeout(400); await page.click('#v3AutoTourPump'); await page.waitForSelector('.autotour-start #atGo');
  const d3 = await page.evaluate(() => [...document.querySelectorAll('.autotour-start input[type=radio]')].map(r => r.value + (r.checked ? '*' : '')).join()); await page.click('#atGo'); await page.waitForSelector('#atPanel'); await page.evaluate(t => { app.autoTour.timeScale = t; }, T);
  await page.waitForFunction(() => app.autoTour && !app.autoTour.busy && app.autoTour.i >= 0, null, { timeout: 60000 }); const mid = await page.evaluate(() => ({ entry: !!document.getElementById('v3Entry')?.classList.contains('in'), entryView: app.autoTour.saved.entryView, id: app.autoTour.scenes[app.autoTour.i].id }));
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !app.autoTour, null, { timeout: 20000 }); await page.waitForTimeout(500);
  const e2 = await page.evaluate(() => ({ entry: document.getElementById('v3Entry')?.dataset.view || null, same: app.model === window.__m0 }));
  log('v3 entry', { d3, mid, e2 });
  chk('v3: 入口の画面の「自動説明: ポンプユニット架台の修正」から始められ、終わると入口の画面に戻る', d3 === 'pumpfix*,fix' && mid.entryView === 'home' && !mid.entry && /^pf-/.test(mid.id) && e2.entry === 'home' && e2.same);
}
chk('ページのエラーが出ない', errs.length === 0); if (errs.length) log('errs', errs.slice(0, 5));
