// 読み込んだ図面に溶接の指示がないときのアラート（読込結果の帯・通知・ユニット架台のカード・確認リスト・3D の旗）。初めは切ってある（?weldnote=1 で入れる）
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const reset = () => page.evaluate(() => { document.querySelectorAll('.modal-back,.guide-ov,.toast').forEach(m => m.remove()); const rh = document.querySelector('#recHost'); if (rh) rh.innerHTML = ''; app.model.instances.slice().forEach(i => app.model.removeInstance(i.id)); app.project.naming = null; app.rebuildAll?.(); });
await reset();

// ===== (1) 判定そのもの =====
const d = await page.evaluate(async () => { const W = await import('./js/import/weldnote.js'); const { parseDXF } = await import('./js/import/dxf.js'); const { demoDXF } = await import('./js/main.js');
  const T = (...a) => a.map(t => typeof t === 'string' ? { text: t, h: 10, pos: [0, 0] } : t); const st = src => W.weldNotesOf(src).status;
  const base = [{ type: 'LINE', a: [0, 0], b: [200, 0] }, { type: 'LINE', a: [50, 0], b: [50, 12] }, { type: 'LINE', a: [50, 12], b: [62, 0] }, { type: 'LINE', a: [300, 300], b: [900, 300] }];
  const spec = { text: 'L-50x50x6', h: 10, pos: [300, 320] };
  const tri6 = W.weldNotesOf({ kind: 'dxf', texts: [spec, { text: '6', h: 10, pos: [40, 8] }], entities: base }); const tri = W.weldNotesOf({ kind: 'dxf', texts: [spec], entities: base });
  const arrow = W.weldNotesOf({ kind: 'dxf', texts: [spec], entities: [{ type: 'LWPOLYLINE', pts: [[0, 0], [30, 5], [30, -5]], closed: true }, base[0]] });
  const closed = W.weldNotesOf({ kind: 'dxf', texts: [spec, { text: '9', h: 10, pos: [5, 5] }], entities: [{ type: 'LWPOLYLINE', pts: [[0, 0], [12, 0], [0, 12]], closed: true }] });
  const blk = parseDXF('0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n2\nWELD_SYM\n10\n0\n20\n0\n0\nLINE\n8\n0\n10\n0\n20\n0\n11\n5\n21\n0\n0\nENDBLK\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nINSERT\n8\n0\n2\nWELD_SYM\n10\n100\n20\n100\n0\nTEXT\n8\nTXT\n10\n0\n20\n0\n40\n10\n1\nL-50x50x6 L=600\n0\nENDSEC\n0\nEOF\n');
  const sample = W.weldNotesOfDrawing({ kind: 'dxf', dxf: parseDXF(demoDXF()) });
  const none = W.weldNotesOf({ kind: 'dxf', texts: T('L-50x50x6 L=600', '2-φ15') }); const pdfNone = W.weldNotesOf({ kind: 'pdf', texts: T('H100') }); const scan = W.weldNotesOfDrawing({ kind: 'dxf', raster: true, dxf: { entities: [{ type: 'TEXT', text: 'L-50x50x6', pos: [0, 0], h: 10 }] } });
  return { t1: W.weldInText('長穴 12x25  Uボルト 50A  ▷6 全周'), t2: W.weldInText('△1 改訂'), t3: W.weldInText('△6'), t4: W.weldInText('ｽﾐ肉溶接 脚長6'), t5: W.weldInText('FW-100 型番'), t6: W.weldInText('溶接 12 箇所'), t7: W.weldInText('FILLET WELD 6'), t8: W.weldInText('L-50x50x6 L=600'),
    none: none.status, noneLooked: none.looked.texts, weak: st({ kind: 'pdf', texts: T('H100', '△4') }), layer: st({ kind: 'dxf', texts: T('A'), layers: ['WELD'] }), block: st({ kind: 'dxf', texts: T('A'), blocks: ['溶接記号'] }), layerNo: st({ kind: 'dxf', texts: T('A'), layers: ['OUTLINE', 'HOLE'] }),
    tri6: { s: tri6.status, sizes: tri6.sizes, n: tri6.shapes }, tri: { s: tri.status, n: tri.shapes, weak: tri.weak[0]?.text }, arrow: { s: arrow.status, n: arrow.shapes }, closed: { s: closed.status, sizes: closed.sizes },
    inserted: blk.inserted, blkSt: W.weldNotesOfDrawing({ kind: 'dxf', dxf: blk }).status, sample: { s: sample.status, size: sample.size, n: sample.n },
    pdf: { s: pdfNone.status, kind: pdfNone.kind }, pdfRaster: W.weldNotesOfDrawing({ kind: 'pdf', pdf: { items: [], rasterOnly: true } }).status, pdfText: W.weldNotesOfDrawing({ kind: 'pdf', pdf: { items: [{ text: '特記なき溶接は すみ肉 6 全周' }] } }).status, scan: scan.status, scanOcr: W.weldNotesOfDrawing({ kind: 'dxf', raster: true, dxf: { entities: [{ type: 'TEXT', text: '▷6', pos: [0, 0], h: 10 }] } }).status,
    mNone: W.weldNoteMessage(none), mPdf: W.weldNoteMessage(pdfNone), mScan: W.weldNoteMessage(scan), mFound: W.weldNoteMessage(sample), mark: W.weldNoteMark(none, 'a.dxf'), markFound: W.weldNoteMark(sample, 'a.dxf'), label: W.weldNoteLabel(W.weldNoteMark(none, 'a.dxf')) }; });
log('detect', d);
chk('文字: 「▷6 全周」「ｽﾐ肉溶接 脚長6」は溶接の指示（脚長 6 も読む）。鋼材の文字だけ・「FW-100 型番」は指示ではない', d.t1.strong && d.t1.sizes.join() === '6' && d.t4.strong && d.t4.sizes.join() === '6' && d.t7.strong && !d.t5.strong && !d.t5.weak && !d.t8.strong && !d.t8.weak);
chk('「△1 改訂」は溶接にしない。「△6」は「はっきりしない」に数える。「溶接 12 箇所」の 12 は脚長にしない', !d.t2.strong && !d.t2.weak && !d.t3.strong && d.t3.weak && d.t6.strong && d.t6.sizes.length === 0);
chk('図面全体: 溶接の文字がなければ「見つからない」、△4 だけなら「はっきりしない」', d.none === 'none' && d.noneLooked === 2 && d.weak === 'weak');
chk('画層の名前（WELD）・ブロックの名前（溶接記号）でも「あり」。ふつうの画層名では変わらない', d.layer === 'found' && d.block === 'found' && d.layerNo === 'none');
chk('図形: 基線の上の小さな直角三角 + 数字 6 は「あり」（脚長 6）。三角だけは「はっきりしない」。細い矢じりは数えない', d.tri6.s === 'found' && d.tri6.sizes.join() === '6' && d.tri6.n === 1 && d.tri.s === 'weak' && d.tri.n === 1 && /三角/.test(d.tri.weak) && d.arrow.s === 'none' && d.arrow.n === 0 && d.closed.s === 'found' && d.closed.sizes.join() === '9');
chk('DXF の読み取りが、差し込まれたブロックの名前を残す（WELD_SYM → 「あり」）', d.inserted && d.inserted.WELD_SYM === 1 && d.blkSt === 'found');
chk('サンプル図面（▷6 全周の注記つき）は「あり」・脚長 6', d.sample.s === 'found' && d.sample.size === 6);
chk('PDF は文字だけを見る（なければ「見つからない」、「特記なき溶接は…」があれば「あり」）。文字のない PDF とスキャン図面は「読めない」。OCR で ▷6 が読めていれば「あり」', d.pdf.s === 'none' && d.pdf.kind === 'pdf' && d.pdfText === 'found' && d.pdfRaster === 'unread' && d.scan === 'unread' && d.scanOcr === 'found');
chk('知らせの文: DXF は探したもの（文字・画層とブロック・三角）と標準の値（脚長 6 mm）を書く。PDF は「線で描いた記号は読めない」を足す。スキャンは「ある とも ない とも言えない」', d.mNone.level === 'warn' && /見つかりません/.test(d.mNone.title) && /画層とブロック/.test(d.mNone.body.join('')) && /脚長 6 mm/.test(d.mNone.body.join('')) && !/PDF からは読めません/.test(d.mNone.body.join('')) && /PDF からは読めません/.test(d.mPdf.body.join('')) && /読めません/.test(d.mScan.title) && /とも言えません/.test(d.mScan.body.join('')) && d.mFound.level === 'ok' && /脚長 6 mm/.test(d.mFound.short));
chk('部材に残す印は、指示がないときだけ（あるときは残さない）', d.mark && d.mark.status === 'none' && d.mark.file === 'a.dxf' && d.markFound === null && /溶接の指示がありません（a\.dxf）/.test(d.label));

// ===== (2) 図面を読む: 溶接の指示がない DXF =====
const E = []; const line = (x1, y1, x2, y2) => E.push(`0\nLINE\n8\nOUTLINE\n10\n${x1}\n20\n${y1}\n11\n${x2}\n21\n${y2}`); const rect = (x, y, w, h) => { line(x, y, x + w, y); line(x + w, y, x + w, y + h); line(x + w, y + h, x, y + h); line(x, y + h, x, y); }; const text = (x, y, s, h = 12) => E.push(`0\nTEXT\n8\nTEXT\n10\n${x}\n20\n${y}\n40\n${h}\n1\n${s}`);
rect(60, 420, 600, 50); text(60, 480, 'L-50x50x6  L=600  柱材'); rect(60, 300, 500, 40); text(60, 350, '[-75x40x5x7  L=500  梁材');
const dxfNo = '0\nSECTION\n2\nENTITIES\n' + E.join('\n') + '\n0\nENDSEC\n0\nEOF\n';
const load = (txt, name) => page.evaluate(async ([txt, name]) => { const { importFiles } = await import('./js/ui/importer.js'); await importFiles(app, [new File([txt], name, { type: 'application/dxf' })]); }, [txt, name]);
const boxState = () => page.evaluate(() => { const b = document.querySelector('#weldNoteBox'); return { has: !!b, st: b?.dataset.weld || null, role: b?.getAttribute('role') || null, text: b?.textContent || '', first: b ? b.parentElement.firstElementChild === b : false, toast: [...document.querySelectorAll('.toast')].map(t => `${t.className}|${t.textContent}`).join(' // '), log: [...document.querySelectorAll('#alog .ln')].map(l => l.textContent).join(' // '), shell: !!app.shell }; });
// ----- 初めは切ってある: 何も出さない（これまでの画面と同じ）-----
const sw = await page.evaluate(async () => { const W = await import('./js/import/weldnote.js'); const url0 = location.href; const ls0 = localStorage.getItem('anglex.weldNote'); delete globalThis.__anglexWeldNote; localStorage.removeItem('anglex.weldNote');
  const def = W.weldNoteOn(); const q = location.search ? location.search + '&' : '?';
  history.replaceState(null, '', location.pathname + q + 'weldnote=1'); const on = W.weldNoteOn(); const saved = localStorage.getItem('anglex.weldNote'); history.replaceState(null, '', url0); const stay = W.weldNoteOn();
  history.replaceState(null, '', location.pathname + q + 'weldnote=0'); const off = W.weldNoteOn(); const saved0 = localStorage.getItem('anglex.weldNote'); history.replaceState(null, '', url0);
  if (ls0 == null) localStorage.removeItem('anglex.weldNote'); else localStorage.setItem('anglex.weldNote', ls0); return { def, on, saved, stay, off, saved0 }; }); log('switch', sw);
chk('知らせは、初めは切ってある。アドレスに ?weldnote=1 を付けて開くと入り（そのブラウザでは入ったまま）、?weldnote=0 で切れる', sw.def === false && sw.on === true && sw.saved === '1' && sw.stay === true && sw.off === false && sw.saved0 === '0');
await page.evaluate(() => { globalThis.__anglexWeldNote = false; });
await load(dxfNo, '溶接なし.dxf'); await page.waitForFunction(() => [...document.querySelectorAll('button')].some(x => /選択した部材をモデルへ配置/.test(x.textContent)), null, { timeout: 10000 }); await page.waitForTimeout(500); const b0 = await boxState(); log('box off', b0);
await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /選択した部材をモデルへ配置/.test(x.textContent) && !x.disabled); b.click(); }); await page.waitForFunction(() => app.model.instances.length === 2, null, { timeout: 10000 }); await page.waitForTimeout(600);
const off = await page.evaluate(async () => { const R = await import('./js/bim/review.js'); app.showAlerts = true; app.drawLevels?.(); const flags = app.viewer.overlayRoot.children.filter(o => o.element?.classList.contains('alert')).map(o => o.element.textContent + '|' + (o.element.title || '')); const has = () => app.model.instances.map(i => R.buildChecklist(i, app.instanceParts(i)).some(x => x.id === 'weldnote'));
  const marks = app.model.instances.map(i => i.weldNote || null); const items = has(); app.model.instances[0].weldNote = { status: 'none', kind: 'dxf', file: '前に付いた印.dxf' }; const itemsMarked = has(); globalThis.__anglexWeldNote = true; const itemsOn = has(); globalThis.__anglexWeldNote = false; return { flags, marks, items, itemsMarked, itemsOn }; }); log('off', off);
chk('切ってあるときは、溶接の指示がない図面を読んでも、知らせ・通知・読込の記録のどれも出ない', !b0.has && !/溶接の指示/.test(b0.toast) && !/溶接の指示/.test(b0.log));
chk('切ってあるときは、置いた部材に印が付かず、確認リストの行も 3D の旗も出ない。前に付いた印がある部材でも出さない（入れると出る）', off.marks.every(m => m === null) && off.items.every(v => v === false) && !off.flags.some(t => /溶接の指示/.test(t)) && off.itemsMarked.every(v => v === false) && off.itemsOn[0] === true && off.itemsOn[1] === false);
// ----- ここから先は、入れた状態で確かめる -----
await reset(); await page.evaluate(() => { globalThis.__anglexWeldNote = true; });
await load(dxfNo, '溶接なし.dxf'); await page.waitForSelector('#weldNoteBox', { timeout: 10000 }); const b1 = await boxState(); log('box none', b1);
chk('溶接の指示がない DXF を読むと、読込結果のいちばん上に知らせ（role=alert）が出る。文には、探したもの・標準の値・確かめることが入る', b1.has && b1.st === 'none' && b1.role === 'alert' && b1.first && /溶接の指示が見つかりません/.test(b1.text) && /脚長 6 mm/.test(b1.text) && /設計者か元の図面/.test(b1.text) && /確認リスト/.test(b1.text));
chk('同時に、注意の通知（溶接の指示が見つかりません）が出る。v2 は読込の記録にも 1 行入る', /toast[^|]*warn[^|]*\|[^/]*溶接の指示が見つかりません/.test(b1.toast) && (!b1.shell || /溶接の指示が見つかりません（置いた部材の確認リストに入れます）/.test(b1.log)));
await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /選択した部材をモデルへ配置/.test(x.textContent) && !x.disabled); b.click(); }); await page.waitForFunction(() => app.model.instances.length === 2, null, { timeout: 10000 }); await page.waitForTimeout(800);
/* 旗は 3D の重ね書き（次の描画で画面に付く）なので、画面からではなく重ね書きの一覧から読む */
const flags = () => page.evaluate(() => { app.showAlerts = true; app.drawLevels?.(); return app.viewer.overlayRoot.children.filter(o => o.element?.classList.contains('alert')).map(o => o.element.textContent + '|' + (o.element.title || '')); });
const cl = () => page.evaluate(async () => { const R = await import('./js/bim/review.js'); return app.model.instances.map(i => { const items = R.buildChecklist(i, app.instanceParts(i)); const it = items.find(x => x.id === 'weldnote'); return { id: i.id, wn: i.weldNote || null, item: it ? { status: it.status, kind: it.kind, label: it.label, need: it.need, always: !!it.always } : null, open: R.openCount(items) }; }); });
const c1 = await cl(); const f1 = await flags(); const open1 = await page.evaluate(() => app.openReviewCount()); log('placed', c1); log('flags', f1);
chk('置いた部材 2 本に印（status・図面の名前）が残り、確認リストに「溶接の指示」の行が、開いた状態で入る', c1.length === 2 && c1.every(x => x.wn?.status === 'none' && x.wn.file === '溶接なし.dxf' && x.item && x.item.status === 'open' && x.item.kind === 'weld' && /図面に溶接の指示がありません（溶接なし\.dxf）/.test(x.item.label) && /脚長/.test(x.item.need) && x.item.always));
chk('3D に「⚑ 溶接の指示なし」の旗が、部材ごとに立つ', f1.filter(t => /溶接の指示なし/.test(t)).length === 2 && f1.some(t => /図面に溶接の指示がありません/.test(t)));
// 確かめたら消える
await page.evaluate(async () => { const R = await import('./js/ui/review.js'); R.setReview(app, app.model.instances[0], 'weldnote', 'ok', '設計に確認。すみ肉 6 全周'); }); await page.waitForTimeout(400);
const c2 = await cl(); const f2 = await flags(); const open2 = await page.evaluate(() => app.openReviewCount()); log('after ok', { c2, f2, open1, open2 });
chk('1 本を「確認済み」にすると、その行が閉じ、確認の残りが 1 減り、その部材の「溶接の指示なし」の旗が消える（もう 1 本は残る）', c2[0].item.status === 'ok' && c2[1].item.status === 'open' && open2 === open1 - 1 && f2.filter(t => /溶接の指示なし/.test(t)).length === 1);
// 保存して開き直しても残る・元に戻すでも消えない
const rt = await page.evaluate(() => { const data = app.model.serialize(); const j = JSON.parse(JSON.stringify(data)); return { wn: j.instances.map(i => i.weldNote?.status || null), rv: j.instances.map(i => i.review?.weldnote?.status || null) }; });
chk('印と確認の結果は、案件のデータに入る（保存して開き直しても残る）', rt.wn.join() === 'none,none' && rt.rv[0] === 'ok' && rt.rv[1] === null);

// ===== (3) 溶接の指示がある図面（サンプル図面）は、知らせを出さない =====
await reset(); await page.evaluate(async () => { const { importFiles } = await import('./js/ui/importer.js'); const { demoDXF } = await import('./js/main.js'); await importFiles(app, [new File([demoDXF()], 'sample_支持金具.dxf', { type: 'application/dxf' })]); }); await page.waitForSelector('#weldNoteBox', { timeout: 10000 }); const b3 = await boxState(); log('box found', b3);
chk('サンプル図面では、「溶接の指示: あり（文字 1 件。脚長 6 mm）」の 1 行だけ。アラート・注意の通知は出ない', b3.st === 'found' && b3.role === null && /溶接の指示: あり/.test(b3.text) && /脚長 6 mm/.test(b3.text) && /▷6 全周/.test(b3.text) && !/溶接の指示が見つかりません/.test(b3.toast));
await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /選択した部材をモデルへ配置/.test(x.textContent) && !x.disabled); b.click(); }); await page.waitForFunction(() => app.model.instances.length >= 4, null, { timeout: 10000 }); await page.waitForTimeout(600);
const c3 = await cl(); const f3 = await flags();
chk('指示がある図面から置いた部材には、印も「溶接の指示」の行も付かない', c3.length >= 4 && c3.every(x => !x.wn && !x.item) && !f3.some(t => /溶接の指示なし/.test(t)));

// ===== (4) ユニット架台の図面 =====
const T = (t, x, y, h = 60) => `0\nTEXT\n8\nTXT\n10\n${x}\n20\n${y}\n40\n${h}\n1\n${t}\n`; const D = (m, x, y) => `0\nDIMENSION\n8\nDIM\n10\n${x}\n20\n${y}\n11\n${x}\n21\n${y}\n13\n0\n23\n0\n14\n${m}\n24\n0\n42\n${m}\n1\n<>\n`; const rep = (t, n, x, y) => Array.from({ length: n }, (_, i) => T(t, x + i * 400, y)).join('');
const unit = extra => '0\nSECTION\n2\nENTITIES\n' + T('ユニット架台 平面図', 1500, -400, 100) + T('正面図', 7000, -400, 100) + D(3000, 1500, 1400) + D(3000, 1500, 1600) + D(1500, 750, 1300) + D(1500, 2250, 1300) + D(900, -300, 450) + D(900, 3400, 450) + D(1200, 6400, 600) + D(3000, 7500, 1500) + T('80A', 7200, 1300) + T('65A', 8200, 1300)
  + rep('H100', 4, 200, 950) + rep('C100', 4, 300, 800) + rep('A50', 4, 400, 300) + T('記号', 5000, -1000) + T('鋼材名', 5600, -1000) + T('H100', 5000, -1120) + T('H100x100x6/8', 5600, -1120) + T('C100', 5000, -1240) + T('C-125x65x6x8', 5600, -1240) + T('A50', 5000, -1360) + T('L50x50x6', 5600, -1360) + T('溶融亜鉛めっき仕上げ', 1500, -1100) + extra + '0\nENDSEC\n0\nEOF\n';
await reset(); await page.evaluate(() => { globalThis.__anglexWeldNote = false; }); await load(unit(T('溶接は すみ肉 ▷9 全周', 1500, -1300)), 'unit_溶接あり.dxf'); await page.waitForSelector('#unitCard', { timeout: 10000 });
const u0 = await page.evaluate(() => ({ weld: !!document.querySelector('#ufWeld'), box: !!document.querySelector('#weldNoteBox') })); await page.click('#ufPlace'); await page.waitForFunction(() => app.model.instances.length === 1, null, { timeout: 10000 }); await page.waitForTimeout(1200);
const w0 = await page.evaluate(() => { const i = app.model.instances[0]; const ps = app.instanceParts(i).filter(p => p.kind === 'weld'); return { sizes: [...new Set(ps.map(p => p.size))], mark: i.weldNote || null }; }); log('unit off', { u0, w0 });
chk('切ってあるときは、ユニット架台のカードに「溶接」の行が出ず、図面に ▷9 があっても標準の脚長 6 mm で組む（これまでと同じ）', !u0.weld && !u0.box && w0.sizes.join() === '6' && w0.mark === null);
await page.evaluate(() => { globalThis.__anglexWeldNote = true; });
await reset(); await load(unit(''), 'unit_溶接なし.dxf'); await page.waitForSelector('#unitCard', { timeout: 10000 });
const u1 = await page.evaluate(() => { const w = document.querySelector('#ufWeld'); return { st: w?.dataset.weld, text: w?.textContent || '', box: document.querySelector('#weldNoteBox')?.dataset.weld }; }); log('unit none', u1);
chk('ユニット架台のカードに「溶接: 溶接の指示が見つかりません。脚長 6 mm（標準の値）で仮に組みます」が出る', u1.st === 'none' && u1.box === 'none' && /溶接の指示が見つかりません/.test(u1.text) && /脚長 6 mm（標準の値）/.test(u1.text) && /確認リスト/.test(u1.text));
/* 置く処理が長いと、読むころには通知（5 秒）が消えていることがある。出た通知を、出た時点で書き留めておく */
const t0 = Date.now(); await page.evaluate(() => { window.__toasts = []; new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('toast')) window.__toasts.push(n.textContent); }).observe(document.body, { childList: true, subtree: true }); });
await page.click('#ufPlace'); await page.waitForFunction(() => app.model.instances.length === 1, null, { timeout: 10000 }); log('place ms', Date.now() - t0); const t4 = await page.evaluate(() => window.__toasts.join(' ')); await page.waitForTimeout(1200);
const c4 = await cl(); const f4 = await flags(); const w4 = await page.evaluate(() => { const ps = app.instanceParts(app.model.instances[0]).filter(p => p.kind === 'weld'); return { n: ps.length, sizes: [...new Set(ps.map(p => p.size))] }; }); log('unit placed', { c4, w4, t4 });
chk('置いた架台に印が残り、確認リストの行と旗が出る。通知に「溶接の指示は確認リストに入れました」。溶接は標準の脚長 6 mm で入っている', c4[0].wn?.status === 'none' && c4[0].item?.status === 'open' && f4.some(t => /溶接の指示なし/.test(t)) && /溶接の指示は確認リストに入れました/.test(t4) && w4.n > 0 && w4.sizes.join() === '6');
await reset(); await load(unit(T('溶接は すみ肉 ▷9 全周', 1500, -1300)), 'unit_溶接あり.dxf'); await page.waitForSelector('#unitCard', { timeout: 10000 });
const u2 = await page.evaluate(() => { const w = document.querySelector('#ufWeld'); return { st: w?.dataset.weld, text: w?.textContent || '', box: document.querySelector('#weldNoteBox')?.dataset.weld, toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' ') }; });
await page.click('#ufPlace'); await page.waitForFunction(() => app.model.instances.length === 1, null, { timeout: 10000 }); await page.waitForTimeout(1200);
const c5 = await cl(); const w5 = await page.evaluate(() => { const ps = app.instanceParts(app.model.instances[0]).filter(p => p.kind === 'weld'); return { n: ps.length, sizes: [...new Set(ps.map(p => p.size))] }; }); log('unit found', { u2, c5, w5 });
chk('図面に「すみ肉 ▷9 全周」があれば、カードは「図面の指示から、脚長 9 mm で組みます」。置いた架台の溶接は 9 mm で、印も知らせも付かない', u2.st === 'found' && u2.box === 'found' && /脚長 9 mm で組みます/.test(u2.text) && !/溶接の指示が見つかりません/.test(u2.toast) && !c5[0].wn && !c5[0].item && w5.sizes.join() === '9');

// ===== (5) 図面でないもの（部材リストの表）には、知らせを出さない =====
await reset(); await page.evaluate(async () => { const { importFiles } = await import('./js/ui/importer.js'); await importFiles(app, [new File(['符号,鋼材,長さ,数量\nA1,L-50x50x6,600,2\nA2,[-75x40x5x7,500,1\n'], '部材リスト.csv', { type: 'text/csv' })]); }); await page.waitForTimeout(1200);
const b5 = await page.evaluate(() => ({ rec: [...document.querySelectorAll('.modal, #recHost')].some(m => /部材認識/.test(m.textContent)), box: !!document.querySelector('#weldNoteBox'), toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' ') })); log('table', b5);
chk('部材リストの表（CSV）を読んだときは、溶接の知らせを出さない（図面ではないので）', b5.rec && !b5.box && !/溶接の指示/.test(b5.toast));
await reset();
chk('画面のエラーなし', errs.length === 0); if (errs.length) log('errs', errs);
await page.waitForTimeout(300);
