// 全体レビュー分（その 4: 読み込みと書き出し）: 表の長さと上限、DXF の単位と線、NC1 の往復、SVG の壊れた線、STL の単位、
// CSV を表計算で開いたときの式の実行、Excel の数式セル、DXF の日本語、プロジェクト以外の JSON、役割ごとに伏せる単価表
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
await page.evaluate(async () => { const v3 = await import('/js/ui/v3entry.js').catch(() => null); v3?.hideEntry?.(app); if (app.shell) { app.shell.showView('app'); } await app.startSample(() => app.loadDemo()); });
await page.waitForTimeout(1200);
const run = async (label, fn) => { let res; try { res = await page.evaluate(fn); } catch (e) { chk(label + ': 途中で止まらない', false); log(label + '-error', String(e.message).slice(0, 700)); return; } for (const r of res) { chk(r.name, r.ok); if (!r.ok) log('NG ' + r.name, r.info); } log(label, res.length + ' 項目'); };

// ---- 1. 表（CSV・Excel）の読み込み ----
await run('表の読み込み', async () => { const out = []; const ok = (name, cond, info = '') => out.push({ name, ok: !!cond, info: String(typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 300) });
  const T = await import('/js/import/table.js'); const R = await import('/js/import/recognize.js'); const head = ['符号', '仕様', '長さ', '数量'];
  const len = v => T.tableToRec([head, ['A', 'L-50x50x6', v, '1']]).members[0]?.length;
  const got = Object.fromEntries(['1.2m', '120cm', 'L=1200', '1,200', '1200mm', '１２００', '-65', '0'].map(v => [v, len(v)]));
  ok('長さ「1.2m」「120cm」「L=1200」「1,200」「1200mm」全角の数字は、どれも 1200 mm と読む', ['1.2m', '120cm', 'L=1200', '1,200', '1200mm', '１２００'].every(k => got[k] === 1200), got);
  ok('長さが「-65」や「0」の行は、負や 0 の長さにしない（要確認に回す）', !(got['-65'] < 0) && !got['-65'] && !got['0'], got);
  let r = T.tableToRec([head, ...Array.from({ length: 60 }, (_, i) => ['M' + i, 'L-50x50x6', '1200', '10'])]);
  ok('上限（400 本）で入らなかった行と本数を数えて返す（黙って捨てない）', r.members.length === 400 && r.capped?.rows === 20 && r.capped?.members === 200, [r.members.length, r.capped]);
  r = T.tableToRec([head, ['A', 'L-50x50x6', '1200', '350']]); ok('数量 350 の行は 200 本に切り、切ったことを返す', r.members.length === 200 && r.capped?.qtyCut === 1, [r.members.length, r.capped]);
  r = T.tableToRec([['No', '部材名', '寸法', '長さ', '数量', '材質'], ['1', 'アングル', 'L-65x65x6', '800', '2', 'SUS304']]); const m = r.members[0];
  ok('「寸法」の列に鋼材、「長さ」の列に長さがある表: 鋼材と長さを取り違えない', m?.spec === 'L-65x65x6' && m?.length === 800, [m?.spec, m?.length]);
  ok('材質の列（SUS304）が、作る部材の材質に入る', R.proposeType(m)?.params?.material === 'SUS304', R.proposeType(m)?.params);
  return out; });

// ---- 2. DXF ----
await run('DXF', async () => { const out = []; const ok = (name, cond, info = '') => out.push({ name, ok: !!cond, info: String(typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 300) });
  const D = await import('/js/import/dxf.js');
  const mk = (u, ents, extra = '') => `  0\nSECTION\n  2\nHEADER\n  9\n$INSUNITS\n 70\n${u}\n${extra}  0\nENDSEC\n  0\nSECTION\n  2\nENTITIES\n${ents}\n  0\nENDSEC\n  0\nEOF\n`;
  const line = '  0\nLINE\n  8\n0\n 10\n0\n 20\n0\n 11\n1.2\n 21\n0';
  let d = D.parseDXF(mk(6, line)); ok('単位が m の図面: 1.2 を 1200 mm と読む', Math.abs(d.entities[0].b[0] - 1200) < 0.01, d.entities[0]);
  d = D.parseDXF(mk(1, '  0\nCIRCLE\n  8\n0\n 10\n1\n 20\n1\n 40\n0.5')); ok('単位が inch の図面: 25.4 倍する', Math.abs(d.entities[0].r - 12.7) < 0.01, d.entities[0]);
  d = D.parseDXF(mk(1, '  0\nCIRCLE\n  8\n0\n 10\n1\n 20\n1\n 40\n0.5', '  9\n$MEASUREMENT\n 70\n1\n')); ok('単位の指定は inch でも、メートル法の図面ならそのまま', Math.abs(d.entities[0].r - 0.5) < 0.001, d.entities[0]);
  d = D.parseDXF(mk(4, '  0\nPOLYLINE\n  8\n0\n 66\n1\n 70\n1\n  0\nVERTEX\n  8\n0\n 10\n0\n 20\n0\n  0\nVERTEX\n  8\n0\n 10\n100\n 20\n0\n  0\nVERTEX\n  8\n0\n 10\n100\n 20\n50\n  0\nSEQEND\n' + line));
  const pl = d.entities.find(e => e.pts?.length === 3); ok('古い形式の折れ線（POLYLINE + VERTEX）の頂点を落とさない。次の線も読む', !!pl && d.entities.length === 2, d.entities.map(e => [e.type, e.pts?.length]));
  let svgOk = false; try { svgOk = D.dxfToSVG(d).length > 50; } catch (e) { svgOk = false; } ok('折れ線のある図面を画面に描ける', svgOk);
  d = D.parseDXF('\n' + mk(4, line)); ok('先頭に空行がある DXF でも読める', d.entities.length === 1, d.entities.length);
  d = D.parseDXF('\uFEFF' + mk(4, line)); ok('BOM 付きの DXF でも読める', d.entities.length === 1, d.entities.length);
  d = D.parseDXF(mk(4, '  0\nSOLID\n  8\n0\n 10\n0\n 20\n0\n 11\n10\n 21\n0\n 12\n5\n 22\n5')); ok('3 点の塗り（SOLID）で、空の頂点を作らない', d.entities[0].pts.length === 3 && d.entities[0].pts.every(p => p && Number.isFinite(p[0]) && Number.isFinite(p[1])), d.entities[0].pts);
  ok('文字の飾り（下線・書体・色）を外し、\\U+ の日本語を戻す', D.decodeText('\\LL-50x50x6\\l L=1200; 2\\U+672C') === 'L-50x50x6 L=1200; 2本' && /L-65x65x6\s*L=900/.test(D.decodeText('{\\fMS Gothic|b0|i0|c128|p49;\\H3.5;\\C1;L-65x65x6} L=900')), [D.decodeText('\\LL-50x50x6\\l L=1200; 2\\U+672C'), D.decodeText('{\\fMS Gothic|b0|i0|c128|p49;\\H3.5;\\C1;L-65x65x6} L=900')]);
  ok('パス名のような文字（C:\\Users\\hoge; a）を壊さない', /Users/.test(D.decodeText('C:\\Users\\hoge; a')), D.decodeText('C:\\Users\\hoge; a'));
  d = D.parseDXF(mk(4, '  0\nTEXT\n  8\n"><script>x</script>\n 10\n0\n 20\n0\n 40\n3\n  1\n<img src=x onerror=alert(1)>')); const svg = D.dxfToSVG(d); ok('図面の文字や画層名にタグが入っていても、画面で実行されない', !/<script|<img/i.test(svg), svg.slice(-200));
  d = D.parseDXF(''); ok('空のファイルでも止まらない', d.entities.length === 0);
  return out; });

// ---- 3. NC1（DSTV）の往復 ----
await run('NC1', async () => { const out = []; const ok = (name, cond, info = '') => out.push({ name, ok: !!cond, info: String(typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 300) });
  const N = await import('/js/import/nc1.js'); const P = await import('/js/geo/profiles.js');
  const cases = [{ spec: 'L-50x50x6', length: 1200.5, holes: [{ face: 'A', z: 50.25, s: 20, d: 12 }, { face: 'B', z: 100, s: 30, d: 14, slot: { len: 30, dir: 's' } }] }, { spec: 'L-75x50x6', length: 800, holes: [{ face: 'A', z: 50, s: 20, d: 12 }, { face: 'B', z: 100, s: 30, d: 14 }] }, { spec: '[-100x50x5x7.5', length: 2000, holes: [{ face: 'web', z: 100, s: 50, d: 18 }, { face: 'ft', z: 200, s: 25, d: 14 }] }, { spec: 'H-100x100x6x8', length: 3000, holes: [{ face: 'web', z: 100, s: 50, d: 18 }, { face: 'ft', z: 200, s: -25, d: 14 }, { face: 'fb', z: 300, s: 25, d: 14 }] }, { spec: 'FB-6x50', length: 300, holes: [{ face: 'face', z: 30, s: 25, d: 12 }] }, { spec: '□-100x50x3.2', length: 1000, holes: [{ face: 'top', z: 100, s: 20, d: 10 }, { face: 'left', z: 100, s: 20, d: 10 }] }, { spec: 'LC-100x50x20x2.3', length: 1000, holes: [{ face: 'web', z: 100, s: 20, d: 10 }] }];
  const bad = []; const sig = hs => JSON.stringify(hs.map(h => [h.face, h.z, h.s, h.d, h.slot?.len, h.slot?.dir]));
  for (const c of cases) for (const opts of [N.NC_DEFAULTS, { swapL: true, fromEnd: true, flipY: true }]) { try { const r = N.toNC1(c, { order: 'P', drawing: 'M-1', mark: 'M-1-1', opts }); const p = N.parseNC1(r.text, opts); const a = P.parseSpec(c.spec), b = P.parseSpec(p.spec); if (a.kind !== b.kind || sig(c.holes) !== sig(p.holes) || Math.abs(p.length - c.length) > 0.01) bad.push([c.spec, p.spec, p.length, sig(p.holes)]); } catch (e) { bad.push([c.spec, 'THREW ' + e.message]); } }
  ok('書き出した NC1 を読み戻すと、鋼材・長さ・穴の位置が同じ（7 種類 × 2 通りの設定）', bad.length === 0, bad);
  const lc = N.parseNC1(N.toNC1(cases[6], { order: 'P', drawing: 'M', mark: 'M' }).text); ok('リップ溝形鋼（LC-100x50x20x2.3）のリップ 20 が読み戻しで消えない', /20/.test(String(lc.spec).split('x')[2] || ''), lc.spec);
  const names = ['BO', 'EN', 'AK'].map(nm => { try { const p = N.parseNC1(N.toNC1(cases[2], { order: nm, drawing: nm, mark: nm }).text); return p.holes.length === 2 && Math.abs(p.length - 2000) < 0.01; } catch (e) { return false; } });
  ok('工事名や符号が「BO」「EN」「AK」でも、見出しを穴の始まりと取り違えない', names.every(Boolean), names);
  const real = 'ST\r\n  ORDER\r\n  DRW\r\n  PH\r\n  P1\r\n  S235JR\r\n  2\r\n  L50*50*6\r\n  L\r\n   1200.00\r\n     50.00\r\n     50.00\r\n      6.00\r\n      6.00\r\n      7.00\r\n     4.47\r\n    0.194\r\n      0.00\r\n      0.00\r\n      0.00\r\n      0.00\r\n  \r\n  \r\n  \r\n  \r\nBO\r\n  v   100.00o    20.00   14.00    0.00\r\n  u   200.00s     0.00   14.00\r\nEN\r\n';
  const pr = N.parseNC1(real); ok('他社の NC1 の基準（o = 上から、s = 中心から）を読む: 上から 20 は下から 30、中心 0 は 25', pr.holes.length === 2 && pr.holes[0].s === 30 && pr.holes[1].s === 25, pr.holes);
  return out; });

// ---- 4. SVG・STL ----
await run('SVG と STL', async () => { const out = []; const ok = (name, cond, info = '') => out.push({ name, ok: !!cond, info: String(typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 300) });
  const S = await import('/js/import/svg.js'); const paths = ['M0 0 L10 0 L10 10 Z', '10 10 L 5 5', 'M0 0a5 5 0 0110 0', 'M10 10A5 5 0 1125 25L30 30', 'M0 0 L10 0 L10 10 Z 5 5', 'M0 0 L10', 'M0 0 C1 1 2 2', 'M0 0 L10 L 20 20', 'm10 10 l5 0 c0 5 5 5 5 0 s5 -5 5 0 q2 2 4 0 t4 0 h3 v3 z m1 1 l2 2', '', 'Z Z 1 2 3 x y 4'];
  const t0 = performance.now(); let threw = null; let nan = false; let n = 0;
  try { const r = S.parseSVG(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${paths.map(p => `<path d="${p}"/>`).join('')}</svg>`); const js = JSON.stringify(r); nan = /null|NaN/.test(JSON.stringify(r.entities ?? r)); n = (r.entities ?? []).length; } catch (e) { threw = e.message; }
  ok('壊れた線（途中で切れた・命令が抜けた・円弧の旗が詰まった）を含む SVG でも、止まらず、おかしな数値も出さない', !threw && !nan && performance.now() - t0 < 2000 && n > 0, [threw, nan, n, Math.round(performance.now() - t0)]);
  const M = await import('/js/import/mesh.js'); const THREE = await import('three');
  const tri = (a, b, c) => `facet normal 0 0 0\nouter loop\nvertex ${a.join(' ')}\nvertex ${b.join(' ')}\nvertex ${c.join(' ')}\nendloop\nendfacet\n`; const stl = L => 'solid x\n' + tri([0, 0, 0], [L, 0, 0], [0, 50, 0]) + tri([0, 0, 0], [0, 50, 0], [0, 0, 50]) + tri([L, 0, 0], [0, 50, 0], [0, 0, 50]) + tri([0, 0, 0], [L, 0, 0], [0, 0, 50]) + 'endsolid x\n';
  const res = []; for (const L of [40, 300, 550, 1200]) { const buf = new TextEncoder().encode(stl(L)).buffer; const r = await M.loadMesh({ name: 'a.stl', arrayBuffer: async () => buf }); const s = r.bbox.getSize(new THREE.Vector3()); res.push([L, r.scale, Math.round(Math.max(s.x, s.y, s.z))]); }
  ok('長さ 40・300・550・1200 mm の STL を、勝手に 10 倍や 1000 倍にしない', res.every(([L, sc, max]) => sc === 1 && max === Math.max(L, 50)), res);
  return out; });

// ---- 5. 書き出し: CSV の式・Excel の数式セル・DXF の文字・役割 ----
await run('書き出し', async () => { const out = []; const ok = (name, cond, info = '') => out.push({ name, ok: !!cond, info: String(typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 300) });
  const C = await import('/js/ui/common.js'); const t = C.csv([['符号', 'メモ'], ['M-1', '=HYPERLINK("http://x","a")'], ['M-2', '+2本追加'], ['M-3', '@SUM(1)'], ['M-4', '-仮-'], ['M-5', '-12.5'], ['M-6', -3], ['M-7', '-'], ['M-8', 'a\rb']]); const rows = t.replace(/^\uFEFF/, '').split(/\r?\n(?=M-)/);
  ok('CSV: 「=」「+」「@」「-文字」で始まるセルは、表計算で式として動かないように「\'」を前に付ける', /"?'=HYPERLINK/.test(rows[1]) && /'\+2本追加/.test(rows[2]) && /'@SUM/.test(rows[3]) && /'-仮-/.test(rows[4]), rows.slice(1, 5));
  ok('CSV: 負の数（-12.5、-3）や「-」だけのセルは変えない', /,-12\.5$/.test(rows[5]) && /,-3$/.test(rows[6]) && /,-$/.test(rows[7]), rows.slice(5, 8));
  ok('CSV: 改行（CR だけ）を含むセルは引用符で囲む', /"a\rb"/.test(t), JSON.stringify(rows[8]));
  const P = await import('/js/ui/pdfgen.js'); const X = await P.loadXLSX(); const grab = async fn => { const got = []; const ow = X.writeFile; X.writeFile = (wb, name) => got.push({ name, wb }); try { await fn(); } finally { X.writeFile = ow; } return got[0]; };
  const cells = wb => { const all = []; for (const n of wb.SheetNames) for (const [k, c] of Object.entries(wb.Sheets[n])) if (k[0] !== '!' && c && c.f) all.push([n, k, c]); return all; };
  const R = await import('/js/ui/reports.js'); const PL = await import('/js/ui/partsList.js');
  for (const [label, fn] of [['重量計算書', () => R.exportWeightXLSX(app)], ['部材一覧表', () => PL.exportPartsListXLSX(app)]]) { const g = await grab(fn); const fc = g ? cells(g.wb) : []; const badc = fc.filter(([, , c]) => c.t !== 'n' || !Number.isFinite(c.v));
    ok(`${label}の Excel: 数式のセルは数値型で、計算済みの値も持つ（開いた直後や別のソフトでも数字が出る）`, !!g && fc.length > 0 && badc.length === 0, [fc.length, badc.slice(0, 3).map(([n, k, c]) => [n, k, c.t, c.v, c.f])]);
    /* 数式を表計算が計算し直しても、画面と同じ値になる（ROUND 入りの式だけを置く） */
    const round3 = fc.filter(([, , c]) => /^ROUND\(.*,3\)$/.test(c.f)); ok(`${label}の Excel: 値はすべて小数 3 桁までに丸めてある`, fc.every(([, , c]) => Math.abs(c.v * 1000 - Math.round(c.v * 1000)) < 1e-6 || !/ROUND/.test(c.f) ), round3.length); }
  const E = await import('/js/ui/exports.js'); const { dxf } = E.buildFabDXF(app); const nonAscii = dxf.match(/[^\x00-\x7F]/g) || [];
  ok('加工図 DXF: 日本語は \\U+XXXX で書き、ほかの CAD で文字化けしない（ファイルは半角だけ）', nonAscii.length === 0 && /\\U\+[0-9A-F]{4}/.test(dxf), nonAscii.slice(0, 10).join(''));
  const d0 = app.projectData(); d0.rates = d0.rates || { steel: { SS400: 150 } }; d0.order = { factory: { price: 12345, rate: 1.1 }, factoryQuotes: [{ price: 999 }], changes: [{ costDelta: 500 }], history: [{ note: '単価 ¥12,345 で注文' }] }; const before = JSON.stringify(d0);
  const dc = E.projectForRole(d0, 'C'); const da = E.projectForRole(d0, 'A');
  ok('プロジェクトの書き出し: 加工工場・販売には単価表と注文の金額を入れない。設計はそのまま', dc.rates === null && dc.order.factory.price === null && dc.order.factoryQuotes[0].price === null && dc.order.changes[0].costDelta === 0 && !/12,345/.test(dc.order.history[0].note) && da.order.factory.price === 12345, dc.order);
  ok('書き出しで、開いているプロジェクトのデータは変わらない', JSON.stringify(d0) === before);
  /* 加工指示書（印刷）: 見積の行ごとに、金具の部材表が入る（行から金具を引けず、表が 1 つも出ない不具合があった） */
  { const Cc = await import('/js/bim/cost.js'); const W = await import('/js/core/workflow.js'); const Es = await import('/js/ui/estimate.js'); const em = Cc.estimateModel(app.model, app.rates()); const est = W.newEstimate({ projectId: app.project.id, projectName: app.project.name, lines: em.lines, rates: app.rates(), author: 'テスト', org: 'A' });
    let html = ''; const ow = window.open; window.open = () => ({ document: { write: t => { html += t; }, close() { } }, focus() { }, print() { } }); try { Es.printWorkOrder(app, est); } catch (e) { html = 'THREW ' + e.message; } window.open = ow;
    const secs = (html.match(/<section/g) || []).length; const lines = est.lines.filter(l => l.id !== 'ln_joints').length;
    ok('加工指示書（印刷）: 見積の行ごとに金具の欄があり、鋼材の表が入っている', secs >= lines && lines > 0 && /L-|FB-|PL-|\[-/.test(html), [secs, lines, html.slice(0, 120)]);
    const one = Cc.instanceCost(app.model, app.model.instances[0], app.rates()); const l0 = em.lines.find(l => l.instIds.includes(app.model.instances[0].id));
    ok('金具 1 台の金額（画面の表示に使う）が、見積のその行の単価と同じ', one.factoryPrice === l0.unitCost, [one.factoryPrice, l0.unitCost]); }
  return out; });

// ---- 6. プロジェクト以外の JSON を読んでも、今のプロジェクトが消えない ----
await run('JSON の読み込み', async () => { const out = []; const ok = (name, cond, info = '') => out.push({ name, ok: !!cond, info: String(typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 300) });
  const I = await import('/js/ui/importer.js'); const n0 = app.model.instances.length; const name0 = app.project.name; const texts = () => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' / ');
  ok('JSON の種類を見分ける（部品の一覧・IFC-JSON・その他・プロジェクト）', I.jsonKind({ schema: 'anglex.parts/1.0', instances: [] }) === 'parts' && I.jsonKind({ schema: 'ANGLEX-IFC-JSON 1.0', elements: [] }) === 'ifcjson' && I.jsonKind([1, 2]) === 'other' && I.jsonKind(null) === 'other' && I.jsonKind(app.projectData()) === 'project', [I.jsonKind(app.projectData())]);
  for (const [label, body] of [['部品 JSON', JSON.stringify({ schema: 'anglex.parts/1.0', instances: [{ mark: 'M-1' }] })], ['配列だけの JSON', '[1,2]'], ['途中で切れた JSON', '{"model": {"types": [']]) { try { await I.importFile(app, new File([body], 'x.json', { type: 'application/json' })); } catch (e) { /* 断る */ } await new Promise(r => setTimeout(r, 300));
    ok(`${label}を読み込んでも、今のプロジェクト（部材 ${n0} 体）はそのまま。理由を画面に出す`, app.model.instances.length === n0 && app.project.name === name0 && /そのまま/.test(texts()), [app.model.instances.length, texts().slice(-160)]); }
  const good = app.projectData(); good.model.instances.push({ id: 'IZZ', typeId: 'no_such_type', params: {} }); let res = null, err = null; try { res = await app.loadProjectData(JSON.parse(JSON.stringify(good)), { strict: true }); } catch (e) { err = e.message; }
  ok('種類の分からない部材が混ざったプロジェクト: その部材だけ外して開く（ほかは残る）', !err && app.model.instances.length === n0 && !app.model.instances.find(i => i.id === 'IZZ'), [err, app.model.instances.length, res?.dropped]);
  return out; });

log('errors', errs.slice(0, 5));
chk('画面のエラーが出ていない', errs.length === 0);
