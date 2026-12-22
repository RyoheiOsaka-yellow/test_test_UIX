// ポンプユニット架台（型・サンプル・図面の読み取り・強度）、チャットの配管 2 本と図面、自社／外注の 2 つの単価、
// 仕上げ（グレー錆止め）、表記の決まり、部材えらびの見切れ・画面の拡大
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= Math.abs(b) * tol + 1e-9;
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
await page.evaluate(() => { document.querySelectorAll('.modal-back,.guide-ov').forEach(m => m.remove()); try { localStorage.removeItem('anglex.naming'); } catch { } app.project.naming = null; app.project.rateSet = null; app.project.ratesSub = null; });
const clickText = (sel, txt, exact = false) => page.evaluate(([sel, txt, exact]) => { const b = [...document.querySelectorAll(sel)].filter(x => x.offsetParent !== null || x.getClientRects().length).reverse().find(b => exact ? b.textContent.trim() === txt : b.textContent.includes(txt)); if (!b) return false; b.click(); return true; }, [sel, txt, exact]);

// ===== (1) ポンプユニット架台の型 =====
const pu = await page.evaluate(async () => { const { familyById } = await import('./js/bim/families.js'); const { resolveParams } = await import('./js/bim/params.js'); const { summarize } = await import('./js/bim/weight.js'); const f = familyById('pump_unit'); const mk = v => f.parts(resolveParams(f.params, v));
  const parts = mk({}); const cnt = (k, sp) => parts.filter(x => x.kind === k && (!sp || x.spec === sp)).length; const mem = parts.filter(x => x.kind === 'member'); const lens = n => [...new Set(mem.filter(m => m.name.startsWith(n)).map(m => m.length))].sort((a, b) => a - b);
  const bb = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 }; for (const m of mem) { const z = m.pl.basis[2]; for (const t of [0, m.length]) { const q = [0, 1, 2].map(i => m.pl.pos[i] + z[i] * t); bb.x0 = Math.min(bb.x0, q[0]); bb.x1 = Math.max(bb.x1, q[0]); bb.y0 = Math.min(bb.y0, q[1]); bb.y1 = Math.max(bb.y1, q[1]); bb.z0 = Math.min(bb.z0, q[2]); bb.z1 = Math.max(bb.z1, q[2]); } }
  const s = summarize(parts.filter(p => !p.ref)); const an = parts.filter(x => x.kind === 'anchor').map(a => [Math.round(a.pl.pos[0] + 1870), Math.round(a.pl.pos[2] + 875)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const three = mk({ bays: 3, L: 5610 }); const noPipe = mk({ pipesTop: '', pipesMid: '', drawPumps: false });
  return { fam: !!f, name: f.name, n: parts.length, bad: parts.filter(x => /null|NaN/.test(JSON.stringify(x))).length, H: cnt('member', 'H-100x100x6x8'), C: cnt('member', 'C-100x50x5x7.5'), L65: cnt('member', 'L-65x65x6'), L50: cnt('member', 'L-50x50x6'), plates: cnt('plate'), anchors: cnt('anchor'), pipes: parts.filter(x => x.kind === 'pipe').map(p => p.nominal + ':' + p.length), ubolts: cnt('ubolt'), pumps: parts.filter(x => x.name === 'ポンプ（参考）').length,
    colL: lens('柱'), beamL: lens('上段 桁'), baseL: lens('土台 長手'), bb: Object.fromEntries(Object.entries(bb).map(([k, v]) => [k, Math.round(v)])), steel: s.steelNet, area: s.areaM2, an, railHoles: mem.filter(m => m.name === 'ポンプ受け').every(m => m.holes.length === 2), subHoles: mem.filter(m => /小梁/.test(m.name)).reduce((a, m) => a + m.holes.length, 0),
    three: { H: three.filter(x => x.kind === 'member' && x.spec === 'H-100x100x6x8').length, anchors: three.filter(x => x.kind === 'anchor').length, pipes: three.filter(x => x.kind === 'pipe').length }, noPipe: { pipes: noPipe.filter(x => x.kind === 'pipe').length, ub: noPipe.filter(x => x.kind === 'ubolt').length, pumps: noPipe.filter(x => x.name === 'ポンプ（参考）').length } }; });
log('pu', pu);
chk('型「ポンプユニット架台」がある。初期値で H-100 が 22 本、C-100 が 8 本、L-65 が 16 本、L-50 が 20 本、アンカー板 8 枚、アンカー 8 本。値に欠けがない', pu.fam && pu.bad === 0 && pu.H === 22 && pu.C === 8 && pu.L65 === 16 && pu.L50 === 20 && pu.plates === 8 && pu.anchors === 8);
chk('寸法は柱の芯々: 柱は土台（高さ 100）の上に立ち、長さは 1,400（上段まで）と 950（中段まで）。桁は柱のウェブまで届く 1,864、土台の長手は 3,840。全体の高さは 1,500', JSON.stringify(pu.colL) === '[950,1400]' && JSON.stringify(pu.beamL) === '[1864]' && JSON.stringify(pu.baseL) === '[3840]' && Math.abs(pu.bb.y1 - 1500) <= 50 && pu.bb.y0 >= 0);
chk('アンカーは各スパンの内側の四隅（柱の芯から 100）: 長手は 100 / 1,770 / 1,970 / 3,640、奥行は 100 / 1,650', JSON.stringify([...new Set(pu.an.map(a => a[0]))]) === '[100,1770,1970,3640]' && JSON.stringify([...new Set(pu.an.map(a => a[1]))]) === '[100,1650]');
chk('配管は上段に 150A と 100A（スパンごと）、中段に 200A（通し）。U ボルト 8 組と、その穴が小梁に 16 個あく。ポンプ受けには据付の穴が 2 個ずつ。ポンプは参考の箱で 4 台', JSON.stringify(pu.pipes) === '["150A:1510","100A:1510","200A:3380"]' && pu.ubolts === 8 && pu.subHoles === 16 && pu.railHoles && pu.pumps === 4);
chk('鋼材の重さは 812 kg 前後（H 552 + C 133 + L65 82 + L50 42 + 板 5）。ポンプと配管は重さに入れない', near(pu.steel, 812, 0.02));
chk('スパンを 3 つにすると柱・アンカーが増える（H 29 本・アンカー 12 本）。配管をなしにすると U ボルトも消え、ポンプを描かない設定も効く', pu.three.H === 29 && pu.three.anchors === 12 && pu.three.pipes === 4 && pu.noPipe.pipes === 0 && pu.noPipe.ub === 0 && pu.noPipe.pumps === 0);

// サンプルを開く → 見積・強度
await page.evaluate(async () => { app.model.instances.slice().forEach(i => app.model.removeInstance(i.id)); });
const hasBtn = await page.evaluate(() => !!document.getElementById('btnDemoPump'));
await page.evaluate(() => document.getElementById('btnDemoPump').click()); await page.waitForFunction(() => app.model.instances.length === 1 && app.model.familyOf(app.model.instances[0]).id === 'pump_unit', null, { timeout: 15000 }); await page.waitForTimeout(1500);
const smp = await page.evaluate(async () => { const { estimateModel } = await import('./js/bim/cost.js'); const S = await import('./js/bim/strength.js'); const inst = app.model.instances[0]; const est = estimateModel(app.model, app.rates()); const parts = app.instanceParts(inst); const t0 = performance.now(); const a = S.analyzeParts(parts, S.settingsOf(app.project)); const ms = performance.now() - t0;
  const memMax = Math.max(...a.items.filter(i => i.scope === 'member').map(i => i.ratio || 0)); const on = [...new Set(a.loads.pipes.map(p => p.on))]; const plate = a.items.filter(i => i.kind === 'basePlate').map(i => i.ratio).sort((x, y) => y - x)[0];
  return { name: app.project.name, step: app.shell?.step, sub: est.subtotal, mass: est.lines[0]?.mass, finish: app.model.getType(inst.typeId).params.finish, ms: Math.round(ms), n: a.items.length, memMax, on, pipeN: a.loads.pipes.length, pipeW: a.loads.pipes.reduce((s, p) => s + p.W, 0), unstable: a.warnings.filter(w => /不安定/.test(w)).length, plate, ratio: a.ratio, anchorT: Math.max(...a.items.filter(i => i.kind === 'anchorT').map(i => i.ratio)) }; });
log('sample', smp);
chk('1 枚目の画面に「冷却水ポンプユニット架台」のサンプルがあり、押すと架台 1 台が 3D に置かれて部材の画面へ進む。会社名や金額は入れていない', hasBtn && /ポンプユニット架台/.test(smp.name) && smp.step === 4 && smp.finish === 'PAINT');
chk('サンプルの見積が出る（金額が 0 より大きく、重さは 830 kg 前後）', smp.sub > 100000 && near(smp.mass, 832, 0.03));
chk('強度計算が通る: 2 秒以内に終わり、不安定の警告がなく、部材の検定比はどれも 1 未満。配管の重さは「小梁」に U ボルトの数だけ分けて載る（8 点。サンプルは計算書の条件なので、付属部材の割増 1.2 が掛かる）', smp.ms < 2000 && smp.unstable === 0 && smp.memMax > 0.01 && smp.memMax < 1 && smp.pipeN === 8 && smp.on.every(n => /小梁/.test(n)) && near(smp.pipeW, (38.72 * 1.51 + 20.91 * 1.51 + 63.2 * 3.38) * 1.2 * 9.80665, 0.03) && smp.ratio < 1);

// ===== (2) 図面の読み取り（ユニット架台） =====
const uf = await page.evaluate(async () => { const { recognizeUnitFrame, numbersIn } = await import('./js/import/unitframe.js'); const { namingOf } = await import('./js/core/naming.js'); const rules = namingOf(app.project);
  const T = (text, x, y, page = 1) => ({ text, x, y, page }); const rep = (t, n, x, y, p = 1) => Array.from({ length: n }, (_, i) => T(t, x + i * 40, y, p));
  // 1 ページ目: 平面図 4 枚（題は図の下）と鋼材表。2 ページ目: 矢視
  const p1 = [T('上段平面図', 280, 520), T('中段平面図', 280, 120), T('下段平面図', 820, 470), T('アンカー図', 820, 130), T('架台図組立図', 1070, 117),
    ...rep('3,740', 2, 300, 780), ...rep('1,870', 2, 200, 760), T('1,150', 90, 650), T('330', 150, 740), T('1,210', 220, 740), T('330', 300, 740), T('870', 95, 600), T('280', 95, 560),
    T('600', 90, 300), T('400', 95, 280), T('200', 95, 240), T('1,870', 200, 380), T('3,740', 300, 400),
    T('1,750', 640, 650), T('1,000', 650, 700), T('750', 650, 560), T('267.5', 700, 760), T('525', 740, 760), T('3,740', 850, 780), T('1,870', 760, 770),
    T('100', 650, 360), T('1,670', 720, 360), T('200', 800, 360), T('1,550', 640, 280), T('8-24φ', 708, 321), T('PL-8t', 706, 311),
    ...rep('H100', 6, 130, 649), ...rep('C100', 4, 224, 709), ...rep('L65', 4, 165, 630), ...rep('L50', 4, 729, 573), T('65A', 186, 300), T('50A', 363, 299),
    T('記号', 45, 116), T('鋼 材 名', 78, 116), T('H100', 45, 107), T('H100x100x6/8', 66, 107), T('C100', 45, 97), T('C100x50x5/7.5', 66, 97), T('L65', 45, 88), T('L65x65x6', 66, 88), T('L50', 45, 78), T('L50x50x6', 66, 78),
    T('M20 ｹﾐｶﾙｱﾝｶｰ', 962, 81), T('SS400 電気亜鉛めっき', 1024, 81), T('錆止め塗装仕上げ', 60, 40)];
  const p2 = [T('Ａ－Ａ矢視', 188, 487, 2), T('Ｂ－Ｂ矢視', 543, 487, 2), T('Ｄ－Ｄ矢視', 282, 118, 2), ...rep('1,500', 2, 120, 600, 2), ...rep('1,050', 2, 140, 560, 2), ...rep('450', 2, 150, 700, 2), T('350', 250, 560, 2), T('1,150', 200, 740, 2), T('600', 300, 740, 2), T('1,750', 250, 760, 2), T('150A', 217, 734, 2), T('100A', 572, 728, 2), T('200A', 281, 696, 2), T('50A', 259, 584, 2), T('3,740', 280, 300, 2), T('1,870', 200, 280, 2)];
  const pick = u => u && { p: u.params, src: u.src, tent: u.tentative, planOnly: u.planOnly, status: u.status, reasons: u.reasons, views: u.views, table: u.table.map(t => t.spec).sort() };
  const full = pick(recognizeUnitFrame([...p1, ...p2], rules)); const plan = pick(recognizeUnitFrame(p1, rules));
  const marksOnly = pick(recognizeUnitFrame(p1.filter(i => !/x\d/.test(i.text)), rules)); // 鋼材表がなく、記号（H100 など）だけの図面
  const other = recognizeUnitFrame([T('L-50x50x6 L=600', 100, 100), T('4-φ14', 100, 80), T('部材図', 100, 50)], rules); const none = recognizeUnitFrame([], rules);
  return { full, plan, marksOnly, other, none, nums: [numbersIn('1,7501,550'), numbersIn('1,870510'), numbersIn('150 150 140'), numbersIn('267.5'), numbersIn('H100'), numbersIn('8-24φ')] }; });
log('uf', uf);
chk('数字の取り出し: 「1,7501,550」のようにくっついた寸法も分け、記号や穴の指示（H100、8-24φ）は寸法にしない', JSON.stringify(uf.nums) === '[[1750,1550],[1870,510],[150,150,140],[267.5],[],[]]');
chk('平面図 + 矢視のある図面: 全長 3,740・2 スパン・奥行 1,150 + 600・高さ 1,500 / 1,050・土台の中桁 1,000・小梁の位置 330 を図面から読む', uf.full && uf.full.p.L === 3740 && uf.full.p.bays === 2 && uf.full.p.D1 === 1150 && uf.full.p.D2 === 600 && uf.full.p.H1 === 1500 && uf.full.p.H2 === 1050 && uf.full.p.baseSplit === 1000 && uf.full.p.subInset === 330 && ['L', 'bays', 'D1', 'D2', 'H1', 'H2'].every(k => uf.full.src[k] === '図面から'));
chk('鋼材表（H100x100x6/8 のような書き方）から 4 種類の鋼材を正式な寸法で読み、柱・桁・小梁・配管受けに割り当てる。アンカー M20・板 t8・錆止め塗装も読む（ボルトの行の「電気亜鉛めっき」は架台の仕上げにしない）', uf.full.p.colSpec === 'H-100x100x6x8' && uf.full.p.beamSpec === 'C-100x50x5x7.5' && uf.full.p.subSpec === 'L-65x65x6' && uf.full.p.supSpec === 'L-50x50x6' && /鋼材表/.test(uf.full.src.colSpec) && uf.full.p.anchorM === 'M20' && uf.full.p.plateT === 8 && uf.full.p.finish === 'PAINT');
chk('矢視があれば「推論」。配管は太い順に中段 200A・上段 150A,100A と仮に割り当て、仮の値として印を付ける', uf.full.status === 'inferred' && !uf.full.planOnly && uf.full.p.pipesMid === '200A' && uf.full.p.pipesTop === '150A,100A' && uf.full.tent.join() === 'pipesMid,pipesTop');
chk('平面図だけの図面: 全長・スパン・奥行・鋼材は図面から読めるが、高さは「仮の値」（1,500 / 1,050）になり、「要判断」になる。理由に「平面図だけなので、高さが分かりません」と出る。配管は載せない', uf.plan && uf.plan.planOnly && uf.plan.status === 'review' && uf.plan.p.L === 3740 && uf.plan.p.D1 === 1150 && uf.plan.p.D2 === 600 && uf.plan.src.H1 === '仮の値' && uf.plan.src.H2 === '仮の値' && uf.plan.p.H1 === 1500 && uf.plan.tent.join() === 'H1,H2' && uf.plan.reasons.some(r => /平面図だけなので、高さが分かりません/.test(r)) && uf.plan.p.pipesTop === '' && uf.plan.p.pipesMid === '');
chk('鋼材表がなく記号（H100・C100・L65・L50）だけの図面でも、読み替え表で正式な寸法にする', uf.marksOnly && uf.marksOnly.p.colSpec === 'H-100x100x6x8' && uf.marksOnly.p.beamSpec === 'C-100x50x5x7.5' && /読み替え/.test(uf.marksOnly.src.colSpec));
chk('ふつうの部材図（平面図の題がない・形鋼が 1 種類）はユニット架台として扱わない', uf.other === null && uf.none === null);

// 画面: 読み込み結果にユニット架台の欄が出て、直してから 1 台として置ける
await page.evaluate(async () => { app.model.instances.slice().forEach(i => app.model.removeInstance(i.id)); const { recognizeUnitFrame } = await import('./js/import/unitframe.js'); const { showRecognition } = await import('./js/ui/importer.js'); const { namingOf } = await import('./js/core/naming.js'); const T = (text, x, y, page = 1) => ({ text, x, y, page });
  const items = [T('上段平面図', 280, 520), T('中段平面図', 280, 120), T('下段平面図', 820, 470), T('ポンプユニット架台', 900, 60), T('3,740', 300, 780), T('3,740', 340, 780), T('1,870', 200, 760), T('1,150', 90, 650), T('600', 90, 300), T('1,750', 640, 650), T('1,000', 650, 700), T('750', 650, 560), T('H100x100x6/8', 66, 107), T('C100x50x5/7.5', 66, 97), T('L65x65x6', 66, 88), T('L50x50x6', 66, 78)];
  const rec = { members: [], notes: [], unit: recognizeUnitFrame(items, namingOf(app.project)) }; app.setDrawing({ kind: 'pdf', name: '平面図だけ.pdf', pdf: { numPages: 1, items, pages: [] }, rec }); app.shell.goStep(2); showRecognition(app, { name: '平面図だけ.pdf', kind: 'PDF（ベクター）', rec, stats: { pages: 1, texts: items.length } }); });
await page.waitForSelector('#unitCard', { timeout: 10000 }); await page.waitForTimeout(400);
const card0 = await page.evaluate(() => { const q = s => document.querySelector(s); const tag = k => q(`#unitCard [data-src="${k}"]`); return { warn: q('#ufWarn .uf-warn')?.textContent || '', planOnly: q('#ufWarn .uf-warn')?.dataset.planOnly, h1: q('#ufFields [data-k="H1"]').value, h1tag: tag('H1').textContent, h1t: tag('H1').classList.contains('t'), ltag: tag('L').textContent, svgs: document.querySelectorAll('#unitCard .uf-views svg').length, steel: [...document.querySelectorAll('#unitCard [data-steel]')].map(e => e.textContent.trim()), pipes: q('#unitCard [data-k="pipes"]').textContent, btn: q('#ufPlace').textContent }; });
await page.fill('#ufFields [data-k="H1"]', '1800'); await page.dispatchEvent('#ufFields [data-k="H1"]', 'change'); await page.waitForTimeout(250);
const card1 = await page.evaluate(() => ({ h1tag: document.querySelector('#unitCard [data-src="H1"]').textContent, h2tag: document.querySelector('#unitCard [data-src="H2"]').textContent, warn: !!document.querySelector('#ufWarn .uf-warn') }));
await page.click('#ufPlace'); await page.waitForFunction(() => app.model.instances.length === 1, null, { timeout: 10000 }); await page.waitForTimeout(1200);
const placed = await page.evaluate(() => { const i = app.model.instances[0]; const t = app.model.getType(i.typeId); return { fam: app.model.familyOf(i).id, status: i.status, reasons: i.reviewReasons, H1: t.params.H1, H2: t.params.H2, L: t.params.L, name: i.name, step: app.shell?.step, colTop: Math.max(...app.instanceParts(i).filter(p => p.kind === 'member' && p.name.startsWith('柱')).map(p => p.pl.pos[1] + p.length)) }; });
log('card', { card0, card1, placed });
chk('読み込み結果の上に「ユニット架台として読めました」の欄が出る。平面図だけのときは注意書きが出て、高さの欄に「仮の値」、全長の欄に「図面から」の印が付く。正面・平面・側面の 3 つの図も出る', /平面図だけの図面です。高さは仮の値で組み立てます/.test(card0.warn) && card0.planOnly === '1' && card0.h1 === '1500' && card0.h1tag === '仮の値' && card0.h1t && card0.ltag === '図面から' && card0.svgs === 3 && /載せていません/.test(card0.pipes));
chk('欄の鋼材は、表記の決まり（見積書の書き方）で出る: 「Ｈ形鋼 H-100X100X6/8」「溝形鋼 C-100X50X5/7.5」', card0.steel.some(s => /Ｈ形鋼 H-100X100X6\/8/.test(s)) && card0.steel.some(s => /溝形鋼 C-100X50X5\/7\.5/.test(s)) && card0.steel.some(s => /等辺山形鋼 L-65X65X6/.test(s)));
chk('高さを手で直すと、その欄の印が「手で入力」に変わる（直していない中段は「仮の値」のまま）', card1.h1tag === '手で入力' && card1.h2tag === '仮の値' && card1.warn);
chk('「架台 1 台として 3D に組み立てる」で、部材ばらばらではなく架台 1 台が置かれる。直した高さ 1,800 で組み上がり、仮の値が残っているので「要判断」になり、何が仮かが金具に残る', placed.fam === 'pump_unit' && placed.H1 === 1800 && placed.H2 === 1050 && placed.L === 3740 && near(placed.colTop, 1800, 0.001) && placed.status === 'review' && placed.reasons.some(r => /中段の高さ は仮の値/.test(r)) && !placed.reasons.some(r => /上段の高さ は仮の値/.test(r)) && placed.step === 4);

// 寸法と鋼材が図面から読めて、配管の段だけが仮のとき: 「要判断」にはせず「推論」で置く
const pOnly = await page.evaluate(async () => { const { placeUnit } = await import('./js/ui/unitframeCard.js'); const u = { params: { L: 3740, bays: 2, D1: 1150, D2: 600, H1: 1500, H2: 1050, pipesTop: '150A,100A', pipesMid: '200A' }, src: { L: '図面から', H1: '図面から', H2: '図面から', pipesTop: '仮の値', pipesMid: '仮の値' }, tentative: ['pipesMid', 'pipesTop'], reasons: ['配管の呼び径は図面から読みましたが、どの段に載るかは仮に決めています'], status: 'inferred' }; const n0 = app.model.instances.length; const inst = placeUnit(app, u, { ...u.params }, 'x.pdf'); const r = { status: inst.status, reasons: inst.reviewReasons, x: inst.pos[0] }; app.model.removeInstance(inst.id); return { ...r, back: app.model.instances.length === n0 }; });
log('pOnly', pOnly); chk('配管の段の割り当てだけが仮のときは「推論」で置き、理由は残す（寸法や鋼材が仮のときだけ「要判断」）。すでに金具があるときは、重ならない位置に置く', pOnly.status === 'inferred' && pOnly.reasons.length === 1 && /どの段に載るかは仮/.test(pOnly.reasons[0]) && pOnly.x > 1000 && pOnly.back);

// ===== (3) 仕上げ: グレー錆止め =====
const fin = await page.evaluate(async () => { const { FINISH_LABEL } = await import('./js/data/sections.js'); const { familyById } = await import('./js/bim/families.js'); const { resolveParams } = await import('./js/bim/params.js'); const { costParts, DEFAULT_RATES } = await import('./js/bim/cost.js'); const { featuresInText } = await import('./js/import/recognize.js'); const f = familyById('portal_frame'); const c = fin => costParts(f.parts(resolveParams(f.params, { finish: fin })), DEFAULT_RATES);
  const opts = f.params.find(p => p.key === 'finish').options.map(o => o[0]); return { label: FINISH_LABEL.PAINT_G, opts, g: c('PAINT_G').finish, p: c('PAINT').finish, b: c('BLACK').finish, note: featuresInText('グレー錆止め塗装仕上げ').finish, note2: featuresInText('錆止め塗装').finish }; });
log('fin', fin);
chk('仕上げに「グレー錆止め塗装」がある（型の選択肢にも入る）。塗装の費用が出て、黒皮（費用なし）とは違う。図面の注記「グレー錆止め」も読む', fin.label === 'グレー錆止め塗装' && fin.opts.includes('PAINT_G') && fin.g > 0 && near(fin.g, fin.p, 0.001) && fin.b === 0 && fin.note === 'PAINT_G' && fin.note2 !== 'PAINT_G');

// ===== (4) チャット: 配管を 2 本選ぶ → 図面への反映 =====
await page.evaluate(() => { document.querySelectorAll('.modal-back').forEach(m => m.remove()); app.model.instances.slice().forEach(i => app.model.removeInstance(i.id)); app.shell.chat = null; app.shell.showView('chat'); }); await page.waitForTimeout(500);
await clickText('.sm-opt', '門型架台(ベース付)'); await page.waitForSelector('#smPipeOpts', { timeout: 8000 }); await page.waitForTimeout(200);
const ask = await page.evaluate(() => ({ sizes: [...document.querySelectorAll('#smPipeOpts .sm-opt[data-size]')].map(b => b.dataset.size), okDisabled: document.querySelector('[data-act="pipes-ok"]').disabled, empty: !!document.querySelector('#smPicked .sm-picked-empty') }));
await page.click('#smPipeOpts .sm-opt[data-size="65A"]'); await page.click('#smPipeOpts .sm-opt[data-size="50A"]'); await page.click('#smPipeOpts .sm-opt[data-size="25A"]'); await page.waitForTimeout(150);
const chipTxt = () => page.evaluate(() => [...document.querySelectorAll('#smPicked .sm-chip')].map(c => (c.textContent.match(/\d+A/) || [''])[0]));
const chips3 = await chipTxt();
await page.click('#smPicked .sm-chip[data-i="2"]'); await page.waitForTimeout(150); const chips2 = await chipTxt();
await page.click('[data-act="pipes-ok"]'); await page.waitForTimeout(400);
const finOpts = await page.evaluate(() => { const rows = [...document.querySelectorAll('.sm-opts')]; return [...rows[rows.length - 1].querySelectorAll('.sm-opt')].map(b => b.textContent.trim()); });
await clickText('.sm-opt', 'グレー錆止め塗装'); await page.waitForTimeout(400); await clickText('.sm-opt', '2 台', true); await page.waitForSelector('#smChatDwg', { timeout: 15000 }); await page.waitForTimeout(1500);
const chat = await page.evaluate(async () => { const q = s => document.querySelector(s); const d = q('#smChatDwg'); const insts = app.model.instances; const i = insts[0]; const t = i && app.model.getType(i.typeId); const parts = i ? app.instanceParts(i) : []; const pipes = parts.filter(p => p.kind === 'pipe');
  const col = parts.filter(p => p.kind === 'member' && p.role === 'column'); const txt = d.textContent; const both = q('#smBoth'); const yen = s => +String(s).replace(/[^\d]/g, '');
  return { user: [...document.querySelectorAll('.sm-msg.user .sm-bubble')].map(b => b.textContent.trim()), circles: d.querySelectorAll('svg [data-pipe]').length, svg: !!d.querySelector('svg.mini-dwg'), img: (d.querySelector('img.sm-dwg-3d')?.src || '').slice(0, 22), rows: d.querySelectorAll('.sm-dwg-t tbody tr').length, tbl: d.querySelector('.sm-dwg-t')?.textContent || '', gap: q('#smChatDwg [data-k="gap"]')?.textContent || '', widened: !!q('#smChatDwg [data-k="widened"]'),
    n: insts.length, fam: i && app.model.familyOf(i).id, pipesParam: t?.params.pipes, finish: t?.params.finish, typeName: t?.name, W: t?.params.W, pipeNoms: pipes.map(p => p.nominal), pipeX: pipes.map(p => Math.round(p.pl.pos[0])), ubolts: parts.filter(p => p.kind === 'ubolt').length, both: both ? [...both.querySelectorAll('b')].map(b => yen(b.textContent)) : null, bothTxt: both?.textContent || '', kpi: txt.slice(0, 60) }; });
log('chat', { ask, chips3, chips2, finOpts, chat });
chk('チャットで製品を選ぶと、配管を 1 本ずつ足していく欄になる（押すたびに 1 本増える・選んだ配管を押すと外れる・0 本では進めない）。200A まで選べる', ask.sizes.includes('200A') && ask.sizes.includes('65A') && ask.okDisabled && ask.empty && chips3.join() === '65A,50A,25A' && chips2.join() === '65A,50A');
chk('仕上げの選択肢: 「電気亜鉛めっき」がなく、「グレー錆止め塗装」がある', finOpts.length >= 3 && !finOpts.some(t => /電気亜鉛/.test(t)) && finOpts.some(t => t === 'グレー錆止め塗装'));
chk('配管 2 本（65A・50A）で作ると、チャットの中に図面が出る: 正面の図に配管の丸が 2 つ、3D の絵、配管の表が 2 行（呼び径と位置）', chat.svg && chat.circles === 2 && /^data:image\/(png|jpeg)/.test(chat.img) && chat.rows === 2 && /65A/.test(chat.tbl) && /50A/.test(chat.tbl));
chk('3D の架台にも 2 本が載る: 型の配管が「65A@位置,50A@位置」になり、U ボルト 2 組が付く。2 本は柱の内側で等しいすき間に並ぶ。仕上げはグレー錆止め', chat.n === 2 && chat.fam === 'portal_frame' && /^65A@\d+,50A@\d+$/.test(chat.pipesParam || '') && chat.pipeNoms.join() === '65A,50A' && chat.ubolts === 2 && chat.pipeX[0] < chat.pipeX[1] && chat.finish === 'PAINT_G' && /グレー錆止め/.test(chat.typeName) && /すき間/.test(chat.gap));
chk('チャットの金額に、自社工場と外注工場の 2 つが並ぶ（外注のほうが高い）', chat.both && chat.both.length === 2 && chat.both[0] > 0 && chat.both[1] > chat.both[0] && /自社工場/.test(chat.bothTxt) && /外注工場/.test(chat.bothTxt));
// 幅に入りきらない本数（200A × 4）: 幅を広げて知らせる
const fit = await page.evaluate(async () => { app.shell.chat = null; app.shell.showView('chat'); await new Promise(r => setTimeout(r, 300)); return true; });
await clickText('.sm-opt', '門型架台(ベース付)'); await page.waitForSelector('#smPipeOpts'); for (let i = 0; i < 4; i++) { await page.evaluate(() => { const all = [...document.querySelectorAll('#smPipeOpts')]; all[all.length - 1].querySelector('.sm-opt[data-size="200A"]').click(); }); }
await page.evaluate(() => { const all = [...document.querySelectorAll('[data-act="pipes-ok"]')]; all[all.length - 1].click(); }); await page.waitForTimeout(300); await clickText('.sm-opt', '溶融亜鉛'); await page.waitForTimeout(300); await clickText('.sm-opt', '1 台', true); await page.waitForTimeout(2500);
const wide = await page.evaluate(() => { const all = [...document.querySelectorAll('.sm-dwg')]; const d = all[all.length - 1]; const i = app.model.instances[app.model.instances.length - 1]; const t = app.model.getType(i.typeId); return { n: all.length, circles: d.querySelectorAll('svg [data-pipe]').length, widened: d.querySelector('[data-k="widened"]')?.textContent || '', W: t.params.W, pipes: t.params.pipes, okGeom: app.instanceParts(i).filter(p => p.kind === 'pipe').length }; });
log('wide', wide); void fit;
chk('200A を 4 本のように幅に入りきらないときは、架台の幅を広げて 4 本を並べ、「幅を広げました」と知らせる', wide.circles === 4 && wide.okGeom === 4 && wide.W > 900 && /広げ/.test(wide.widened));

// ===== (5) 自社工場・外注工場の 2 つの単価 =====
await page.evaluate(() => { document.querySelectorAll('.modal-back').forEach(m => m.remove()); app.shell.enterApp(4); app.model.instances.slice().forEach(i => app.model.removeInstance(i.id)); app.loadDemo(); app.refreshAll(); app.project.rateSet = null; app.project.ratesSub = null; });
await page.waitForTimeout(1200);
const rs = await page.evaluate(async () => { const R = await import('./js/core/ratesets.js'); const { DEFAULT_RATES } = await import('./js/bim/cost.js'); const { setActive } = await import('./js/ui/ratesets.js'); const own = R.ratesOf(app.project, 'own'), sub = R.ratesOf(app.project, 'sub'); const cmp = R.compareSets(app.model, app.project);
  const a0 = R.activeSet(app.project); const r0 = app.rates() === own || JSON.stringify(app.rates()) === JSON.stringify(own); setActive(app, 'sub'); const a1 = R.activeSet(app.project); const r1 = JSON.stringify(app.rates()) === JSON.stringify(sub); const saved = app.projectData().rateSet; setActive(app, 'own');
  return { names: [R.RATE_SETS.own.name, R.RATE_SETS.sub.name], ownOut: own.outsourcePct || 0, subOut: sub.outsourcePct, holeRatio: Object.values(sub.hole)[0] / Object.values(own.hole)[0], matSame: JSON.stringify(sub.material) === JSON.stringify(own.material), cmp: { own: cmp.own.subtotal, sub: cmp.sub.subtotal }, a0, a1, r0, r1, saved, def: DEFAULT_RATES.outsourcePct }; });
log('rs', rs);
chk('単価表が 2 種類ある: 「自社工場」と「外注工場」。外注の初期値は、加工の単価が自社の 1.15 倍 + 外注の管理費 8%（材料の単価は同じ）。同じモデルで外注のほうが高くなる', rs.names.join() === '自社工場,外注工場' && rs.ownOut === 0 && rs.subOut === 8 && near(rs.holeRatio, 1.15, 0.001) && rs.matSame && rs.cmp.sub > rs.cmp.own * 1.05 && rs.cmp.sub < rs.cmp.own * 1.5);
chk('どちらの単価で見積るかを切り替えられ、切り替えは案件に保存される（初めは自社工場）', rs.a0 === 'own' && rs.r0 && rs.a1 === 'sub' && rs.r1 && rs.saved === 'sub');
// 単価表の画面
await page.evaluate(() => app.ratesDialog()); await page.waitForSelector('#rateSets', { timeout: 8000 }); await page.waitForTimeout(300);
const dlg0 = await page.evaluate(() => { const q = s => document.querySelector(s); return { tabs: [...document.querySelectorAll('#rateSets .rs-tabs button[data-set]')].map(b => b.dataset.set + ':' + b.textContent.trim()), cmp: document.querySelectorAll('#rateSets .rs-cmp').length, use: [...document.querySelectorAll('#rateSets button[data-use]')].map(b => b.dataset.use), txt: q('#rateSets').textContent.slice(0, 400) }; });
await page.click('#rateSets .rs-tabs button[data-set="sub"]'); await page.waitForTimeout(250);
const subPct0 = await page.evaluate(() => document.querySelector('#rateSets input[data-k="outsourcePct"]')?.value);
await page.fill('#rateSets input[data-k="outsourcePct"]', '12'); await page.dispatchEvent('#rateSets input[data-k="outsourcePct"]', 'change'); await page.evaluate(() => document.querySelector('.modal.ratesets [data-act="apply"]').click()); await page.waitForTimeout(600);
const dlg1 = await page.evaluate(async () => { const R = await import('./js/core/ratesets.js'); const cmp = R.compareSets(app.model, app.project); return { saved: app.project.ratesSub?.outsourcePct, kept: app.projectData().ratesSub?.outsourcePct, ownKept: (app.project.rates?.outsourcePct || 0), sub: cmp.sub.subtotal, own: cmp.own.subtotal, open: !!document.querySelector('#rateSets') }; });
log('dlg', { dlg0, subPct0, dlg1 });
chk('単価表の画面に「自社工場」「外注工場」の 2 つのタブと、2 つの金額の見くらべ、どちらを使うかのボタンがある', dlg0.tabs.length === 2 && /自社/.test(dlg0.tabs[0]) && /外注/.test(dlg0.tabs[1]) && dlg0.cmp >= 1 && dlg0.use.sort().join() === 'own,sub');
chk('外注工場の管理費を 8% から 12% に直して適用すると、外注の単価表だけが変わって案件に保存される（自社の単価表はそのまま）', subPct0 === '8' && dlg1.saved === 12 && dlg1.kept === 12 && dlg1.ownKept === 0 && dlg1.sub > rs.cmp.sub && near(dlg1.own, rs.cmp.own, 0.0001));
// 見積の画面: 行ごとに自社／外注を選ぶ
await page.evaluate(() => document.querySelectorAll('.modal-back').forEach(m => m.remove()));
await page.evaluate(async () => { const { openEstimate } = await import('./js/ui/estimate.js'); app.currentEstimateId = null; await openEstimate(app); }); await page.waitForTimeout(600);
await clickText('.modal.estimate button', 'モデルから見積を作成'); await page.waitForSelector('#estSetBar', { timeout: 15000 }); await page.waitForTimeout(500);
const readEst = () => page.evaluate(async () => { const q = s => document.querySelector(s); const yen = s => +String(s || '').replace(/[^\d]/g, ''); const list = await app.store.listEstimates(app.project.id); const e = list.find(x => x.id === app.currentEstimateId); const picks = [...document.querySelectorAll('.rs-pick[data-line]')];
  return { own: yen(q('#estSetBar [data-sum="own"]')?.textContent), sub: yen(q('#estSetBar [data-sum="sub"]')?.textContent), nsub: q('#estSetBar [data-k="nsub"]')?.textContent || '', picks: picks.length, lines: e.lines.map(l => ({ id: l.id, rateSet: l.rateSet || null, base: l.baseCost, own: l.costOwn, sub: l.costSub })), specs: [...document.querySelectorAll('.est-spec')].map(x => x.textContent), all: [...document.querySelectorAll('#estSetBar [data-all]')].map(b => b.dataset.all), rateSet: e.rateSet, naming: !!q('#btnNaming') }; });
const e0 = await readEst();
await page.evaluate(() => document.querySelector('.rs-pick[data-line] button[data-pick="sub"]').click()); await page.waitForTimeout(700); const e1 = await readEst();
await page.evaluate(() => document.querySelector('#estSetBar [data-all="sub"]').click()); await page.waitForTimeout(900); const e2 = await readEst();
await page.evaluate(() => document.querySelector('#estSetBar [data-all="own"]').click()); await page.waitForTimeout(900); const e3 = await readEst();
log('est', { e0: { ...e0, specs: e0.specs.slice(0, 3) }, e1: e1.lines.slice(0, 2), e1n: e1.nsub, e2n: e2.nsub, e3n: e3.nsub });
chk('見積の画面に、自社工場と外注工場の 2 つの合計と差が並ぶ。明細ごとに「自社／外注」を選ぶボタンがあり、初めは全部が自社工場の単価', e0.own > 0 && e0.sub > e0.own && e0.picks === e0.lines.length && e0.lines.length >= 3 && e0.lines.every(l => near(l.base, l.own, 0.0001) && l.sub > l.own) && /すべて自社工場/.test(e0.nsub) && e0.all.sort().join() === 'own,sub');
chk('1 行だけ外注に切り替えると、その行の原価が外注の金額になり、「外注 1 行 / 自社 n 行」と出る。ほかの行は変わらない', near(e1.lines[0].base, e1.lines[0].sub, 0.0001) && e1.lines[0].rateSet === 'sub' && e1.lines.slice(1).every((l, i) => near(l.base, e0.lines[i + 1].base, 0.0001)) && /外注 1 行/.test(e1.nsub));
chk('「すべて外注」「すべて自社」でまとめて切り替えられる', e2.lines.every(l => near(l.base, l.sub, 0.0001)) && e3.lines.every(l => near(l.base, l.own, 0.0001)) && /すべて自社工場/.test(e3.nsub));
const red = await page.evaluate(async () => { const WF = await import('./js/core/workflow.js'); const list = await app.store.listEstimates(app.project.id); const e = list.find(x => x.id === app.currentEstimateId); const b = WF.redact(e, 'B'), c = WF.redact(e, 'C'); const has = x => x.lines.some(l => l.costOwn != null || l.costSub != null || l.rateSet != null); return { a: has(WF.redact(e, 'A')), b: has(b), c: has(c) }; });
log('redact', red); chk('自社／外注の 2 つの原価は A社だけが見られる（B社・C社へ渡す見積からは消える）', red.a && !red.b && !red.c);

// ===== (6) 表記の決まり =====
const nm = await page.evaluate(async () => { const N = await import('./js/core/naming.js'); const r = st => N.namingOf({ naming: { style: st } }); const q = N.namingOf({});
  return { canon: ['C100', '[-100*50*5*7.5', '溝形鋼100×50×5/7.5', 'Ｈ100x100x6/8', 'H-100x100x6x8', 'L50x50x6', 'アングル 50×50×6', 'XYZ'].map(v => N.canonSpec(v, q)), quote: ['C-100x50x5x7.5', 'H-100x100x6x8', 'L-50x50x6', 'C100'].map(v => N.steelName(v, r('quote'))), jis: ['C-100x50x5x7.5', 'H-100x100x6x8', 'L-50x50x6'].map(v => N.steelName(v, r('jis'))), short: ['C-100x50x5x7.5', 'H-100x100x6x8', 'L-50x50x6'].map(v => N.steelName(v, r('short'))), unknown: N.steelName('なぞの材', q),
    line: N.specLine({ colSpec: 'H-100x100x6x8', beamSpec: 'C-100x50x5x7.5', L: 3740, H1: 1500, pipesTop: '150A,100A', finish: 'PAINT_G' }, q), old: N.lineSpec({ spec: 'spec=L-50x50x6 W=500 H=600 pipes=125A@120,32A@300 finish=HDZ' }, q), fin: N.finishName('PAINT_G', q), finMine: N.finishName('PAINT_G', N.namingOf({ naming: { finish: { PAINT_G: 'グレー錆止め 1 回塗り' } } })), alias: N.canonSpec('CH100', N.namingOf({ naming: { alias: [['CH100', 'C-100x50x5x7.5']] } })), aliasNo: N.canonSpec('CH100', q) }; });
log('nm', nm);
chk('図面の書き方がまちまちでも同じ鋼材にそろう: 「C100」「[-100*50*5*7.5」「溝形鋼100×50×5/7.5」はどれも C-100x50x5x7.5、「Ｈ100x100x6/8」は H-100x100x6x8、「アングル 50×50×6」は L-50x50x6。読めない書き方は読めないと分かる', nm.canon.slice(0, 3).every(c => c === 'C-100x50x5x7.5') && nm.canon[3] === 'H-100x100x6x8' && nm.canon[4] === 'H-100x100x6x8' && nm.canon[5] === 'L-50x50x6' && nm.canon[6] === 'L-50x50x6' && nm.canon[7] === null && nm.unknown === 'なぞの材');
chk('書き方は 3 通りから選べる: 見積書の書き方（溝形鋼 C-100X50X5/7.5）、JIS の書き方（[-100×50×5×7.5）、略号（C100）', nm.quote.join('|') === '溝形鋼 C-100X50X5/7.5|Ｈ形鋼 H-100X100X6/8|等辺山形鋼 L-50X50X6|溝形鋼 C-100X50X5/7.5' && nm.jis.join('|') === '[-100×50×5×7.5|H-100×100×6×8|L-50×50×6' && nm.short.join('|') === 'C100|H100|L50');
chk('見積の「仕様」の 1 行も決まりどおりに書く（部材の役割・寸法・配管・仕上げの順）。前に作った見積（古い書き方の行）も同じ決まりで読み直す', /柱 Ｈ形鋼 H-100X100X6\/8/.test(nm.line) && /梁 溝形鋼 C-100X50X5\/7\.5/.test(nm.line) && /L3740/.test(nm.line) && /上段の配管 150A・100A/.test(nm.line) && /グレー錆止め塗装/.test(nm.line) && /等辺山形鋼 L-50X50X6/.test(nm.old) && /配管 125A・32A/.test(nm.old) && /溶融亜鉛/.test(nm.old));
chk('読み替え表に足した略号（CH100 → C-100x50x5x7.5）も読める。仕上げの呼び方も変えられる', nm.alias === 'C-100x50x5x7.5' && nm.aliasNo === null && nm.fin === 'グレー錆止め塗装' && nm.finMine === 'グレー錆止め 1 回塗り');
// 画面: 見積の「表記の決まり」→ JIS の書き方にして適用 → 明細の書き方が変わる
const specs0 = e3.specs; await page.click('#btnNaming'); await page.waitForSelector('#namingDlg', { timeout: 8000 }); await page.waitForTimeout(200);
const nd0 = await page.evaluate(() => ({ styles: [...document.querySelectorAll('#namingDlg .nm-style')].map(b => b.dataset.style + (b.classList.contains('on') ? '*' : '')), tryOut: document.querySelector('#namingDlg .nm-try output')?.textContent, ex: document.querySelector('#namingDlg [data-k="exline"]')?.textContent }));
await page.fill('#namingDlg [data-k="try"]', '[-100*50*5*7.5'); await page.waitForTimeout(150); const try1 = await page.evaluate(() => document.querySelector('#namingDlg .nm-try output').textContent);
await page.fill('#namingDlg [data-k="try"]', 'CH100'); await page.waitForTimeout(150); const try2 = await page.evaluate(() => ({ t: document.querySelector('#namingDlg .nm-try output').textContent, ng: document.querySelector('#namingDlg .nm-try output').className }));
await page.click('#namingDlg .nm-style[data-style="jis"]'); await page.waitForTimeout(200); const ex1 = await page.evaluate(() => document.querySelector('#namingDlg [data-k="exline"]').textContent);
await page.evaluate(() => document.querySelector('.modal.naming [data-act="apply"]').click()); await page.waitForTimeout(900);
const nd1 = await page.evaluate(() => ({ saved: app.project.naming?.style, kept: app.projectData().naming?.style, specs: [...document.querySelectorAll('.est-spec')].map(x => x.textContent), open: !!document.querySelector('#namingDlg') }));
log('naming', { nd0, try1, try2, ex1, specs0: specs0.slice(0, 2), specs1: nd1.specs.slice(0, 2), saved: nd1.saved });
chk('見積の画面の「表記の決まり」を押すと、書き方をえらぶ画面が出る。図面の書き方を入れて、どう書かれるかをその場で試せる（読めない書き方は、読み替え表に足すよう案内する）', nd0.styles.join() === 'quote*,jis,short' && /溝形鋼 C-100X50X5\/7\.5/.test(nd0.tryOut) && /溝形鋼 C-100X50X5\/7\.5/.test(try1) && /読み替え表/.test(try2.t) && try2.ng === 'ng');
chk('JIS の書き方にして適用すると、見積の明細の「仕様」がすぐに書き変わり（等辺山形鋼 L-50X50X6 → L-50×50×6）、案件に保存される', specs0.some(t => /等辺山形鋼 L-50X50X6/.test(t)) && nd1.specs.some(t => /L-50×50×6/.test(t)) && !nd1.specs.some(t => /等辺山形鋼/.test(t)) && nd1.saved === 'jis' && nd1.kept === 'jis' && !nd1.open && /H-100×100×6×8/.test(ex1));
await page.evaluate(() => { app.project.naming = null; document.querySelectorAll('.modal-back').forEach(m => m.remove()); });

// ===== (7) 部材えらび: 右の欄のボタンが見切れない・押した結果が分かる。画面が勝手に大きくならない =====
const sizes = [[1280, 720], [1024, 600], [820, 1180], [768, 1024]]; const pk = [];
for (const [w, hh] of sizes) { await page.setViewportSize({ width: w, height: hh }); await page.waitForTimeout(250); await page.evaluate(() => { document.querySelectorAll('.modal-back').forEach(m => m.remove()); app.openPartPicker(); });
  await page.waitForSelector('.modal.partpicker .pk-card'); await page.evaluate(() => { const c = [...document.querySelectorAll('.modal.partpicker .pk-card')]; (c.find(x => !x.classList.contains('off')) || c[0]).click(); }); await page.waitForSelector('.pk-detail [data-act="place"]'); await page.waitForTimeout(200);
  pk.push(await page.evaluate(() => { const q = s => document.querySelector(s); const vis = el => { const r = el.getBoundingClientRect(); const mr = q('.modal.partpicker').getBoundingClientRect(); return r.width > 0 && r.top >= Math.max(0, mr.top) - 1 && r.bottom <= Math.min(innerHeight, mr.bottom) + 1 && r.left >= -1 && r.right <= innerWidth + 1; }; const top = el => { const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t === el || el.contains(t); };
    const place = q('.pk-detail [data-act="place"]'), add = q('.pk-detail [data-act="add"]'), tray = q('.pk-tray'); return { vw: innerWidth, vh: innerHeight, place: vis(place) && top(place), add: vis(add) && top(add), tray: vis(tray), pageW: document.documentElement.scrollWidth <= innerWidth + 1, pageH: document.documentElement.scrollHeight <= innerHeight + 1, disabled: place.disabled }; })); }
log('pk', pk);
chk('部材をえらぶ画面: 4 つの画面の大きさ（1280×720・1024×600・たて長 820×1180・768×1024）のどれでも、「3D に置く」「リストに入れる」とリストの行が画面の中に見えていて、押せる。ページ全体がはみ出さない', pk.length === 4 && pk.every(r => r.place && r.add && r.tray && r.pageW && r.pageH && !r.disabled));
await page.setViewportSize({ width: 1024, height: 600 }); await page.waitForTimeout(200);
const n0 = await page.evaluate(() => app.model.instances.length);
await page.click('.pk-detail [data-act="add"]'); await page.waitForTimeout(250); const fb1 = await page.evaluate(() => ({ fb: document.querySelector('.pk-detail [data-k="fb"]').textContent, tray: document.querySelector('.pk-tray').textContent, flash: document.querySelector('.pk-tray').classList.contains('flash') }));
await page.click('.pk-detail [data-act="place"]'); await page.waitForFunction(n => app.model.instances.length > n, n0, { timeout: 15000 }); await page.waitForTimeout(600);
const fb2 = await page.evaluate(n => ({ made: app.model.instances.length - n, closed: !document.querySelector('.modal.partpicker') }), n0);
log('pkfb', { fb1, fb2 });
chk('「リストに入れる」を押すと、その場に「リストに入れました（合計 n 点）」と出て、下のリストが光る。「3D に置く」を押すと 3D に 1 つ置かれて画面が閉じる', /リストに入れました（リストの合計 1 点）/.test(fb1.fb) && /まとめて 3D に置く（1）/.test(fb1.tray) && fb1.flash && fb2.made === 1 && fb2.closed);
// B社（営業）の利用者では置けない: 押せない理由を書く
await page.evaluate(async () => { const { DEMO_USERS } = await import('./js/core/store.js'); await app.switchUser(DEMO_USERS.find(u => u.org === 'B')); document.querySelectorAll('.modal-back').forEach(m => m.remove()); app.openPartPicker(); });
await page.waitForSelector('.modal.partpicker .pk-card'); await page.evaluate(() => { const c = [...document.querySelectorAll('.modal.partpicker .pk-card')]; (c.find(x => !x.classList.contains('off')) || c[0]).click(); }); await page.waitForSelector('.pk-detail [data-act="place"]');
const roleB = await page.evaluate(() => ({ dis: document.querySelector('.pk-detail [data-act="place"]').disabled, fb: document.querySelector('.pk-detail [data-k="fb"]').textContent }));
await page.evaluate(async () => { const { DEMO_USERS } = await import('./js/core/store.js'); document.querySelectorAll('.modal-back').forEach(m => m.remove()); await app.switchUser(DEMO_USERS[0]); });
log('roleB', roleB); chk('置く権限のない利用者（B社）では「3D に置く」が押せず、理由（A社の利用者だけが置ける）がボタンの横に出る', roleB.dis && /A社（設計）の利用者だけ/.test(roleB.fb));
// 画面の拡大: Ctrl + ホイール（トラックパッドのつまむ操作）でページ全体が拡大しない。3D の上では 3D の拡大に使える
await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(200);
const tg = await page.evaluate(() => { const fire = el => { const e = new WheelEvent('wheel', { deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; }; const plain = (() => { const e = new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; })();
  return { body: fire(document.body), head: fire(document.querySelector('header, .sm-top, body > *') || document.body), plain, ta: getComputedStyle(document.documentElement).touchAction, pill: !!document.getElementById('zoomReset'), pillHidden: document.getElementById('zoomReset') ? getComputedStyle(document.getElementById('zoomReset')).display === 'none' : null }; });
log('tg', tg);
chk('Ctrl + ホイール（トラックパッドでつまむ操作）ではページ全体が拡大しない。ふつうのスクロールはそのまま。ダブルタップでの拡大も止めてある。拡大してしまったときに戻すボタンは、拡大していない間は隠れている', tg.body && !tg.plain && /manipulation/.test(tg.ta) && tg.pill && tg.pillHidden);
chk('画面のエラーが出ていない', errs.length === 0); if (errs.length) log('errs', errs.slice(0, 5));
