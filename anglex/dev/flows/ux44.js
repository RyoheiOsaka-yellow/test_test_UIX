// 単品図（割図）: 部材ごとの図面。同じ形をまとめる・穴と寸法・斜め切り・PDF・DXF
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const v2 = await page.evaluate(() => !!app.shell);
const SHOT = process.env.SHOT_DIR || '/tmp';
const toApp = async () => { if (v2) await page.evaluate(() => { const sh = app.shell; if (sh.view !== 'app') sh.showView('app'); sh.maxStep = Math.max(sh.maxStep, 5); sh.goStep(4); }); await page.waitForTimeout(300); };
const closeAll = async () => { for (let i = 0; i < 6; i++) { const n = await page.evaluate(() => { const b = [...document.querySelectorAll('.modal-back .modal-head .icon-btn')].pop(); if (b) b.click(); return document.querySelectorAll('.modal-back').length; }); if (!n) break; await page.waitForTimeout(80); } };
const cap = async sel => { const r = await page.evaluate(async s => { globalThis.__anglexCapture = []; document.querySelector(s).click(); for (let i = 0; i < 900 && !globalThis.__anglexCapture.length; i++) await new Promise(r => setTimeout(r, 100)); const c = globalThis.__anglexCapture[0]; globalThis.__anglexCapture = null; if (!c) return null; const buf = new Uint8Array(await c.blob.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192)); return { name: c.name, b64: btoa(bin) }; }, sel); return r ? { name: r.name, b64: r.b64, buf: Buffer.from(r.b64, 'base64') } : { name: '', b64: '', buf: Buffer.alloc(0) }; };

// ---------- 最初のサンプル（門型架台 2 つ・ブラケット・吊り） ----------
await page.evaluate(() => app.startSample(() => app.loadDemo())); await page.waitForTimeout(1500); await toApp();
const d1 = await page.evaluate(async () => { const U = await import('/js/ui/pieceDrawing.js'); const B = await import('/js/bim/piece.js'); const pieces = U.piecesOf(app); let steel = 0; for (const inst of app.model.instances) for (const pt of app.instanceParts(inst)) if (!pt.ref && ['member', 'plate', 'pipe'].includes(pt.kind)) steel += pt.qty || 1;
  const col = pieces.find(p => p.names.some(n => /柱/.test(n)) && /L-50/.test(p.spec)); const beam = pieces.find(p => p.names.includes('梁')); const brace = pieces.find(p => p.names.includes('斜材')); const base = pieces.find(p => p.kind === 'PL');
  const M = p => p ? B.pieceModel(p) : null; const bm = M(beam), brm = M(brace), bsm = M(base);
  // 梁の穴: 図の位置（x, y）が、部品の穴（z, s）と同じか
  const P = await import('/js/geo/profiles.js'); const fi = P.faceInfo(beam.p, beam.pt.length); let holeOk = true, n = 0; for (const hh of beam.pt.holes) { const v = bm.allViews.find(q => q.key === hh.face); const hit = v && v.holes.find(q => Math.abs(q.x - hh.z) < 0.11 && Math.abs(q.y - (hh.s - fi[hh.face].s0)) < 0.11); if (!hit) holeOk = false; n++; }
  const v0 = bm.views[0]; const sumX = v0.xDims.reduce((s, d) => s + (d.b - d.a), 0);
  return { n: pieces.length, qty: pieces.reduce((s, p) => s + p.qty, 0), steel, nos: pieces.map(p => p.no), col: col && { qty: col.qty, marks: col.marks, names: col.names, len: col.length }, beam: { no: beam.no, qty: beam.qty, holes: beam.pt.holes.length, views: bm.views.map(v => ({ k: v.key, L: v.L, W: v.W, holes: v.holes.length, x: v.xDims.map(d => d.text), y: v.yDims.map(d => d.text), call: v.callouts })), holeOk, n, sumX, L: bm.length, notes: bm.notes },
    brace: brm && { no: brm.no, outline: brm.views[0].outline, L: brm.length, notes: brm.notes, hasCuts: brm.hasCuts, bev: brm.views[0].bevels }, slantL: await (async () => { const P = await import('/js/geo/profiles.js'); const brace2p = P.parseSpec('L-50x50x6'); const pm = B.pieceModel({ no: 'T', pt: { kind: 'member', spec: 'L-50x50x6', length: 500, holes: [], cuts: { s: { kx: 0, ky: 1 }, e: null } }, p: brace2p, kindName: '', spec: 'L-50x50x6', material: 'SS400', finish: '', length: 500, qty: 1, each: 1, total: 1, names: [], marks: [], uses: [] }); return pm.views.map(v => ({ k: v.key, o: v.outline, sl: v.slanted })); })(), base: bsm && { no: bsm.no, spec: bsm.spec, qty: bsm.qty, views: bsm.views.map(v => ({ L: v.L, W: v.W, holes: v.holes.map(q => [q.x, q.y, q.d]), x: v.xDims.map(d => d.text), y: v.yDims.map(d => d.text) })) },
    chain: [B.chainDims([0, 50, 150, 250, 350, 450, 500]).map(d => d.text), B.chainDims([0, 100, 200]).map(d => d.text), B.chainDims([0, 600]).map(d => d.text)] }; });
log('pieces', d1);
chk('部品の数量の合計 = 鋼材の部品の数（もれなく図面になる）', d1.qty === d1.steel && d1.n > 3 && d1.n < d1.steel);
chk('同じ形の部材は 1 つの部品番号にまとまる（門型 2 台の柱 = 4 本）', d1.col && d1.col.qty === 4 && d1.col.marks.join() === 'MF-1,MF-2');
chk('部品番号は P-01 からの連番', d1.nos[0] === 'P-01' && new Set(d1.nos).size === d1.n);
chk('穴の位置: 図の (x, y) が、部品の穴（始端からの距離・縁からの距離）と同じ', d1.beam.holeOk && d1.beam.n === d1.beam.holes && d1.beam.n > 0);
chk('長さ方向の寸法の連なりを足すと、全長になる', Math.abs(d1.beam.sumX - d1.beam.L) < 0.11);
chk('等しい間隔が 3 つ以上続く所は「n@間隔=合計」にまとめる', d1.chain[0].join('|') === '50|4@100=400|50' && d1.chain[1].join('|') === '100|100' && d1.chain[2].join('|') === '600');
chk('板厚方向の斜め切り（平鋼の筋かい）は、裏側の切り口が破線で入り、注記に角度が出る', d1.brace && d1.brace.hasCuts && d1.brace.bev.length === 2 && d1.brace.bev.every(b => b.depth > 1 && b.pts.length >= 2) && /斜め切り/.test(d1.brace.notes.join()) && /破線/.test(d1.brace.notes.join()));
chk('面の中で斜めに切る部材（山形鋼の 45°）は、外形が斜めになる', d1.slantL.some(v => v.sl && v.o.some(q => q[0] > 1 && q[0] < 499)));
chk('板（ベース）も 1 枚の図になり、穴の位置の寸法が出る', d1.base && /^PL-9×150×150/.test(d1.base.spec) && d1.base.views[0].holes.length === 2 && d1.base.views[0].x.length >= 2 && d1.base.views[0].y.length >= 1);

// 画面
await page.evaluate(() => { app.select?.(null); app.runMake('piece'); }); await page.waitForTimeout(500);
const ui = await page.evaluate(no => { const m = document.querySelector('.modal.piecedwg'); if (!m) return null; const rows = [...m.querySelectorAll('.pd-list tbody tr')]; const svg = m.querySelector('.pd-view svg'); const r0 = { cur: svg?.dataset.piece, on: m.querySelector('.pd-list tr.on')?.dataset.no }; rows.find(r => r.dataset.no === no).click(); const s2 = m.querySelector('.pd-view svg'); const vr = m.querySelector('.pd-view').getBoundingClientRect(), sr = s2.getBoundingClientRect();
  return { rows: rows.length, first: r0, cur: s2.dataset.piece, holes: s2.querySelectorAll('.pd-hole').length, outlines: s2.querySelectorAll('.pd-outline').length, dims: [...s2.querySelectorAll('.pd-dim')].map(e => e.textContent), text: s2.textContent, info: m.querySelector('[data-pd="info"]').textContent, count: m.querySelector('[data-pd="count"]').textContent, fit: sr.width > 300 && sr.width <= vr.width + 1, section: !!s2.querySelector('.pd-section') }; }, d1.beam.no);
log('ui', ui && { ...ui, text: ui.text.slice(0, 200) });
chk('単品図の画面が開き、一覧と図が出る（最初の部品が選ばれている）', ui && ui.rows === d1.n && ui.first.cur === 'P-01' && ui.first.on === 'P-01');
chk('一覧の行を押すと、その部品の図に替わる', ui.cur === d1.beam.no && new RegExp(d1.beam.no).test(ui.info));
chk('図に、穴・外形・断面・寸法（全長と穴の間隔）・表題欄が入る', ui.holes === d1.beam.holes && ui.outlines === d1.beam.views.length && ui.section && ui.dims.includes(String(d1.beam.L)) && ui.dims.some(t => d1.beam.views[0].x.includes(t)) && /部品番号/.test(ui.text) && /鋼材・サイズ/.test(ui.text) && /数量/.test(ui.text) && ui.fit);
chk('金額は出ない', !/[¥￥]|単価|原価/.test(ui.text));
await page.screenshot({ path: SHOT + '/ux44_beam.png' });
await page.evaluate(no => [...document.querySelectorAll('.modal.piecedwg .pd-list tbody tr')].find(r => r.dataset.no === no).click(), d1.brace.no); await page.waitForTimeout(150); await page.screenshot({ path: SHOT + '/ux44_brace.png' });
await page.evaluate(no => [...document.querySelectorAll('.modal.piecedwg .pd-list tbody tr')].find(r => r.dataset.no === no).click(), d1.base.no); await page.waitForTimeout(150); await page.screenshot({ path: SHOT + '/ux44_base.png' });
// PDF（1 枚・全部）
const pdfPages = async b64 => page.evaluate(async s => { const P = await import('/js/ui/pdfgen.js'); const { PDFDocument } = await P.loadPdfLibs(); const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const d = await PDFDocument.load(u); const p = d.getPage(d.getPageCount() - 1); return { n: d.getPageCount(), w: Math.round(p.getWidth()), h: Math.round(p.getHeight()) }; }, b64);
const one = await cap('.modal.piecedwg [data-act="pd-pdf-one"]'); const onePg = one.b64 ? await pdfPages(one.b64) : null; log('pdf one', { name: one.name, n: one.buf.length, pg: onePg });
chk('「この 1 枚を PDF」: 選んだ部品だけの 1 ページ（A4 横）', /単品図_P-\d+\.pdf$/.test(one.name) && onePg && onePg.n === 1 && onePg.w > onePg.h && one.buf.length > 20000);
const all = await cap('.modal.piecedwg [data-act="pd-pdf-all"]'); const allPg = all.b64 ? await pdfPages(all.b64) : null; log('pdf all', { name: all.name, n: all.buf.length, pg: allPg });
chk('「全部を PDF」: 一覧 1 ページ + 部品ごとに 1 ページ', /単品図\.pdf$/.test(all.name) && allPg && allPg.n === d1.n + 1);
// DXF・SVG の ZIP
const zip = await page.evaluate(async no => { const U = await import('/js/ui/pieceDrawing.js'); const F = await import('three/addons/libs/fflate.module.js'); const z = U.buildPiecesZip(app); const files = F.unzipSync(z.zip); const names = Object.keys(files); const beam = names.find(n => n.startsWith(no + '_') && n.endsWith('.dxf')); const txt = new TextDecoder().decode(files[beam]); const cnt = t => (txt.match(new RegExp('\\n' + t + '\\n', 'g')) || []).length; const svgName = names.find(n => n.startsWith(no + '_') && n.endsWith('.svg')); const list = new TextDecoder().decode(files['部品の一覧.csv']);
  // 外形の線の長さ: いちばん長い LINE が全長と同じ（実寸）
  const xs = [...txt.matchAll(/\n  8\nOUTLINE\n 10\n(-?[\d.]+)\n 20\n(-?[\d.]+)\n 30\n0\n 11\n(-?[\d.]+)\n 21\n(-?[\d.]+)/g)].map(m => Math.hypot(m[3] - m[1], m[4] - m[2])); return { n: names.length, beam, circles: cnt('CIRCLE'), lines: cnt('LINE'), eof: /\n  0\nEOF\n$/.test(txt), maxLine: Math.max(...xs), layers: ['OUTLINE', 'HOLE', 'DIM', 'TEXT'].every(l => txt.includes('\n  2\n' + l + '\n')), svg: new TextDecoder().decode(files[svgName]).slice(0, 60), listRows: list.trim().split(/\r\n/).length, listHead: list.split(/\r\n/)[0] }; }, d1.beam.no);
log('zip', zip);
chk('ZIP: 部品ごとに DXF と SVG、それに一覧の CSV', zip.n === d1.n * 2 + 1 && zip.listRows === d1.n + 1 && /部品番号,鋼材,サイズ/.test(zip.listHead));
chk('DXF は実寸: 外形のいちばん長い線 = 全長。丸穴の数が合う。レイヤが分かれている', Math.abs(zip.maxLine - d1.beam.L) < 0.11 && zip.circles === d1.beam.holes && zip.eof && zip.layers);
const zc = await cap('.modal.piecedwg [data-act="pd-zip"]'); chk('ZIP を書き出せる', /単品図\.zip$/.test(zc.name) && zc.buf.slice(0, 2).toString() === 'PK');
await closeAll();

// 加工の詳細で足した穴と切欠きが、図に入る
const fab = await page.evaluate(async () => { const U = await import('/js/ui/pieceDrawing.js'); const B = await import('/js/bim/piece.js'); const before = U.piecesOf(app); const inst = app.model.instances.find(i => i.mark === 'LB-1'); const parts = app.instanceParts(inst); const pi = parts.findIndex(p => p.name === '腕材'); app.model.updateInstance(inst.id, { params: { fab: JSON.stringify([{ id: 'T1', pi, kind: 'hole', face: 'A', z: 120, s: 25, dia: 14 }, { id: 'T2', pi, kind: 'v', face: 'B', z: 200, d: 20, ang: 90, edge: 's1' }]) } }); app.rebuildInstance?.(inst); const after = U.piecesOf(app); const arm = after.find(p => p.uses.some(u => u.mark === 'LB-1' && u.name === '腕材')); const m = B.pieceModel(arm); const a = m.allViews.find(v => v.key === 'A'), b = m.allViews.find(v => v.key === 'B'); return { n0: before.length, n1: after.length, holeA: a.holes.some(h => h.x === 120 && h.d === 14), notchB: b.notches, outB: b.outline.length, notes: m.notes, views: m.views.map(v => v.key) }; });
log('fab', fab);
chk('加工の詳細で足した丸穴と V 字の切欠きが、単品図の面に入る', fab.holeA && fab.notchB === 1 && fab.outB > 4 && fab.notes.some(n => /切欠き/.test(n)));
await page.evaluate(() => app.undo?.()); await page.waitForTimeout(200);

// ---------- ポンプユニット架台（H 形鋼・溝形鋼・山形鋼） ----------
await page.evaluate(() => app.startSample(() => app.loadPumpUnit())); await page.waitForTimeout(1500); await toApp();
const d2 = await page.evaluate(async () => { const U = await import('/js/ui/pieceDrawing.js'); const B = await import('/js/bim/piece.js'); const pieces = U.piecesOf(app); let steel = 0, mass = 0; const W = await import('/js/bim/weight.js'); for (const inst of app.model.instances) for (const pt of app.instanceParts(inst)) if (!pt.ref && ['member', 'plate', 'pipe'].includes(pt.kind)) { steel += pt.qty || 1; mass += W.memberWeight(pt).total * (pt.qty || 1); } const ok = pieces.every(p => { try { const m = B.pieceModel(p); const s = U.pieceSvg(m); return m.views.length >= 1 && s.startsWith('<svg') && s.includes(p.no); } catch (e) { return false; } }); const t0 = performance.now(); for (const p of pieces) U.pieceDxf(B.pieceModel(p)); return { n: pieces.length, qty: pieces.reduce((s, p) => s + p.qty, 0), steel, mass, sum: pieces.reduce((s, p) => s + p.total, 0), ok, kinds: [...new Set(pieces.map(p => p.kind))], ms: Math.round(performance.now() - t0), first: pieces[0].spec + ' ' + pieces[0].length }; });
log('pump', d2);
chk('ポンプユニット架台: どの部品も図にでき、数量と重量の合計が部品から数えた値と同じ', d2.ok && d2.qty === d2.steel && Math.abs(d2.sum - d2.mass) < 0.05);
chk('H 形鋼・溝形鋼・山形鋼の順に並ぶ（長い順）', d2.kinds.indexOf('H') < d2.kinds.indexOf('C') && d2.kinds.indexOf('C') < d2.kinds.indexOf('L'));
await page.evaluate(() => app.runMake('piece')); await page.waitForTimeout(500); await page.screenshot({ path: SHOT + '/ux44_pump.png' }); await closeAll();
// コマンド検索
const cmd = await page.evaluate(async () => { const P = await import('/js/ui/polish.js'); P.openCommandPalette(app); await new Promise(r => setTimeout(r, 150)); const inp = document.querySelector('.cmdk input'); inp.value = '単品図'; inp.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 150)); const a = [...document.querySelectorAll('.cmdk-row')].map(e => e.textContent).join('|'); document.querySelector('.cmdk-back')?.remove(); return a; });
chk('コマンド検索に「単品図」が出る', /単品図/.test(cmd));
log('errors', errs); chk('ページのエラーなし', errs.length === 0);
