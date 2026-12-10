// 耐震クラスから鋼材を選ぶ: 設計用標準震度の表・階の区分・断面の探し方・画面・選定表の書き出し
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const v2 = await page.evaluate(() => !!app.shell);
const SHOT = process.env.SHOT_DIR || '/tmp';
const toApp = async () => { if (v2) await page.evaluate(() => { const sh = app.shell; if (sh.view !== 'app') sh.showView('app'); sh.maxStep = Math.max(sh.maxStep, 5); sh.goStep(4); }); await page.waitForTimeout(300); };
const closeAll = async () => { for (let i = 0; i < 6; i++) { const n = await page.evaluate(() => { const b = [...document.querySelectorAll('.modal-back .modal-head .icon-btn')].pop(); if (b) b.click(); return document.querySelectorAll('.modal-back').length; }); if (!n) break; await page.waitForTimeout(80); } };
const cap = async sel => { const r = await page.evaluate(async s => { globalThis.__anglexCapture = []; document.querySelector(s).click(); for (let i = 0; i < 600 && !globalThis.__anglexCapture.length; i++) await new Promise(r => setTimeout(r, 100)); const c = globalThis.__anglexCapture[0]; globalThis.__anglexCapture = null; if (!c) return null; const buf = new Uint8Array(await c.blob.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192)); return { name: c.name, b64: btoa(bin) }; }, sel); return r ? { name: r.name, b64: r.b64, buf: Buffer.from(r.b64, 'base64') } : { name: '', b64: '', buf: Buffer.alloc(0) }; };
const waitCalc = async () => { await page.waitForFunction(() => /個の金具を計算しました/.test(document.querySelector('.modal.seispick [data-sp=prog]')?.textContent || ''), null, { timeout: 120000 }); await page.waitForTimeout(150); };

// ---------- 計算だけ（表・階の区分・探し方） ----------
const pure = await page.evaluate(async () => {
  const B = await import('/js/bim/seismicPick.js'); const S = await import('/js/bim/strength.js');
  const ks = {}; for (const c of ['S', 'A', 'B']) ks[c] = ['top', 'mid', 'low'].map(f => B.ksOf(c, f));
  const fl = [[1, 1], [3, 3], [3, 2], [3, 1], [6, 6], [6, 5], [8, 8], [8, 7], [8, 6], [11, 9], [11, 8], [15, 12], [15, 11], [8, 'R'], [8, 'PH'], [8, 'B'], [8, 2]].map(([n, f]) => B.floorClassOf(n, f)).join(',');
  const ser = B.seriesOf('L-50x50x6'); const serH = B.seriesOf('H-100x100x6x8'); const sorted = ser.list.every((o, i) => i === 0 || o.w >= ser.list[i - 1].w);
  // 探し方: 検定比 = K / Zx の作り物で、いちばん軽い合格の断面と一致するか
  const defs = [{ key: 'a', type: 'spec', label: '梁' }]; const base = { a: 'L-50x50x6' }; const zx = sp => ser.list.find(o => o.spec === sp).Zx;
  const mk = K => ({ defs, base, build: ov => [{ kind: 'member', name: '梁', spec: ov.a || base.a, length: 500, holes: [] }], analyze: parts => { const r = K / zx(parts[0].spec); return { ratio: r, ok: r <= 1, items: [{ scope: 'member', partIndex: 0, part: '梁', label: '曲げ', ratio: r }], worst: { part: '梁', label: '曲げ', scope: 'member' } }; } });
  const K = zx('L-65x65x6') * 0.98; const best = ser.list.filter(o => K / o.Zx <= 1)[0].spec;
  const p1 = await B.pickPlan({ ...mk(K), allowLighter: true }); const p2 = await B.pickPlan({ ...mk(K), allowLighter: false });
  const p3 = await B.pickPlan({ ...mk(zx('L-50x50x6') * 0.5), allowLighter: false }); const p4 = await B.pickPlan({ ...mk(zx('L-50x50x6') * 0.5), allowLighter: true }); const best4 = ser.list.filter(o => zx('L-50x50x6') * 0.5 / o.Zx <= 1)[0].spec;
  const p5 = await B.pickPlan({ ...mk(1e9), allowLighter: false }); const p6 = await B.pickPlan({ ...mk(K), allowLighter: true, target: 0.8 });
  // 鋼材以外: アンカーが決め手のとき、径を 1 段上げる
  const defs2 = [{ key: 'a', type: 'spec', label: '柱' }, { key: 'anchorM', type: 'select', label: 'アンカー径', options: [['M10', 'M10'], ['M12', 'M12'], ['M16', 'M16']] }]; const cap = { M10: 0.5, M12: 1.1, M16: 1.6 };
  const p7 = await B.pickPlan({ defs: defs2, base: { a: 'L-50x50x6', anchorM: 'M10' }, build: ov => [{ kind: 'member', name: '柱', spec: ov.a || 'L-50x50x6', length: 500, holes: [] }, { kind: 'anchor', name: 'アンカー', M: ov.anchorM || 'M10' }], analyze: parts => { const r = 1 / cap[parts[1].M]; const items = [{ scope: 'member', partIndex: 0, part: '柱', label: '曲げ', ratio: 0.3 }, { scope: 'anchor', partIndex: 1, part: 'アンカー', label: '引抜', ratio: r }]; return { ratio: r, ok: r <= 1, items, worst: { part: 'アンカー', label: '引抜', scope: 'anchor' } }; } });
  const fit = [B.fitProblems([{ kind: 'member', name: 'x', spec: 'L-25x25x3', length: 300, holes: [{ face: 'A', z: 100, s: 12.5, d: 18 }] }]).length, B.fitProblems([{ kind: 'member', name: 'x', spec: 'L-50x50x6', length: 300, holes: [{ face: 'A', z: 100, s: 28, d: 12 }] }]).length];
  return { ks, same: JSON.stringify(S.KS_TABLE), fl, up: [1, 2, 6, 7, 9, 10, 12, 13, 30].map(B.upperStoreys).join(','), ser: { n: ser.list.length, idx: ser.index, sorted, kinds: [...new Set(ser.list.map(o => o.spec.split('-')[0]))], eq: ser.list.every(o => { const m = o.key.match(/^(\d+)x(\d+)/); return m && m[1] === m[2]; }), h: serH?.list.length },
    best, p1: [p1.status, p1.override.a, p1.ratio], p2: [p2.status, p2.override.a], p3: [p3.status, Object.keys(p3.override).length, p3.changes.length], p4: [p4.status, p4.override.a, best4], p5: [p5.status, p5.ok], p6: [p6.status, p6.ratio], p7: [p7.status, p7.override, p7.ratio, p7.changes.map(c => c.label)], fit };
});
log('pure', pure);
chk('設計用標準震度 KS の表: S 2.0/1.5/1.0、A 1.5/1.0/0.6、B 1.0/0.6/0.4（上層・中間・地階 1 階）', pure.ks.S.join() === '2,1.5,1' && pure.ks.A.join() === '1.5,1,0.6' && pure.ks.B.join() === '1,0.6,0.4');
chk('階の区分: 2〜6 階建ては最上階、7〜9 は上 2 層、10〜12 は上 3 層、13 以上は上 4 層が上層階。地階・1 階は別', pure.fl === 'low,top,mid,low,top,mid,top,top,mid,top,mid,top,mid,top,top,low,mid' && pure.up === '0,1,1,2,2,3,3,4,4');
chk('鋼材の系列: 等辺山形鋼だけを軽い順に並べ、今の断面の位置が分かる', pure.ser.n >= 10 && pure.ser.idx > 0 && pure.ser.sorted && pure.ser.eq && pure.ser.kinds.join() === 'L' && pure.ser.h >= 3);
chk('探し方: 検定比が 1 以下になる、いちばん軽い断面を選ぶ（総当たりと同じ答え）', pure.p1[0] === 'ok' && pure.p1[1] === pure.best && pure.p1[2] <= 1 && pure.p2[0] === 'ok' && pure.p2[1] === pure.best);
chk('今の断面で足りるときは変えない。軽くする設定のときだけ、軽い断面にする', pure.p3[0] === 'ok' && pure.p3[1] === 0 && pure.p3[2] === 0 && pure.p4[0] === 'ok' && pure.p4[1] === pure.p4[2] && pure.p4[1] !== 'L-50x50x6');
chk('系列のいちばん大きい断面でも足りないときは、NG（不足）と返す', pure.p5[0] === 'limit' && pure.p5[1] === false);
chk('目標の検定比 0.80 を指定すると、0.80 以下の断面を選ぶ', pure.p6[0] === 'ok' && pure.p6[1] <= 0.8);
chk('鋼材が足りていてアンカーが決め手のときは、アンカーの径を上げる（鋼材は変えない）', pure.p7[0] === 'ok' && pure.p7[1].anchorM === 'M12' && !pure.p7[1].a && pure.p7[2] <= 1);
chk('穴が面に入らない断面を見つける（細い山形鋼に大きい穴）', pure.fit[0] === 1 && pure.fit[1] === 0);

// ---------- 最初のサンプル ----------
await page.evaluate(async () => { await app.startSample(() => app.loadDemo()); }); await page.waitForTimeout(1200); await toApp();
const d1 = await page.evaluate(async () => {
  const U = await import('/js/ui/seismicPick.js'); const S = await import('/js/bim/strength.js'); const T = await import('/js/ui/strength.js'); const B = await import('/js/bim/seismicPick.js');
  const opt0 = U.seisPickOptions(app); const top = await U.seisPickRows(app, { floor: 'top', zone: 1, target: 1, allowLighter: false }); const mf = top.find(r => r.mark === 'MF-1');
  // 選んだ断面を、強度計算でもう一度確かめる
  const verify = (row, cls, floor, zone = 1) => { const c = row.cells[cls]; const inst = app.model.getInstance(row.instId); const { s, up, extra } = T.strengthCtx(app, inst); const r = S.analyzeParts(app.instanceParts(inst, c.pick.override), { ...s, seismic: true, seismicClass: cls, floor, zone, khManual: null }, { up, extra }); return Math.abs(r.ratio - c.pick.ratio) < 1e-6; };
  const all = []; for (const r of top) for (const cls of ['S', 'A', 'B']) all.push({ m: r.mark, cls, st: r.cells[cls].pick.status, now: r.cells[cls].now.ratio, r: r.cells[cls].pick.ratio, n: r.cells[cls].pick.changes.length, v: verify(r, cls, 'top'), lighter: r.cells[cls].dMass < -0.01, usable: r.cells[cls].usable });
  const light = await U.seisPickRows(app, { floor: 'mid', zone: 1, target: 1, allowLighter: true }); const lb = light.find(r => r.mark === 'LB-1');
  const t08 = await U.seisPickRows(app, { floor: 'top', zone: 1, target: 0.8, allowLighter: false }); const z08 = await U.seisPickRows(app, { floor: 'top', zone: 0.8, target: 1, allowLighter: false });
  const table = B.pickTable(top, { floor: 'top' });
  return { opt0, n: top.length, marks: top.map(r => r.mark), all, mfA: { now: mf.cells.A.now.ratio, r: mf.cells.A.pick.ratio, ch: mf.cells.A.pick.changes.map(c => `${c.label}: ${c.from} → ${c.to}`), dm: mf.cells.A.dMass }, mfB: { now: mf.cells.B.now.ratio, n: mf.cells.B.pick.changes.length, st: mf.cells.B.pick.status }, mfS: { now: mf.cells.S.now.ratio, r: mf.cells.S.pick.ratio, st: mf.cells.S.pick.status, w: mf.cells.S.pick.worst, usable: mf.cells.S.usable },
    kh: ['S', 'A', 'B'].map(c => mf.cells[c].kh), khZ: ['S', 'A', 'B'].map(c => z08.find(r => r.mark === 'MF-1').cells[c].kh), lb: { dm: lb.cells.B.dMass, ok: lb.cells.B.pick.ok, r: lb.cells.B.pick.ratio, to: lb.cells.B.pick.changes.map(c => c.to), v: verify(lb, 'B', 'mid') },
    t08: t08.flatMap(r => ['S', 'A', 'B'].map(c => r.cells[c])).filter(c => c.pick.ok).every(c => c.pick.ratio <= 0.8 + 1e-9), t08n: t08.flatMap(r => ['S', 'A', 'B'].map(c => r.cells[c])).filter(c => c.pick.ok).length, table: { n: table.length, head: B.PICK_HEAD.length, w: table.every(r => r.length === B.PICK_HEAD.length), first: table[0] }, sum: U.seisPickSummary(top) };
});
log('demo', d1);
chk('最初のサンプル: 荷重のある金具 5 つが並び、KH は KS × 地域係数（上層階 2.0・1.5・1.0、Z 0.8 なら 1.6・1.2・0.8）', d1.n === 5 && d1.kh.join() === '2,1.5,1' && d1.khZ.map(v => v.toFixed(2)).join() === '1.60,1.20,0.80');
chk('門形架台・上層階・クラス A: 今のままは NG、選んだあとは OK（変える所が出る）', d1.mfA.now > 1 && d1.mfA.r <= 1 && d1.mfA.ch.length >= 1);
chk('門形架台・上層階・クラス B: 今の断面のままで足りる（変更なし）', d1.mfB.now <= 1 && d1.mfB.n === 0 && d1.mfB.st === 'ok');
chk('門形架台・上層階・クラス S: 検定比は下がり、通らないときは決め手が出る', d1.mfS.r < d1.mfS.now && (d1.mfS.st === 'ok' ? d1.mfS.r <= 1 : d1.mfS.w.length > 0 && d1.mfS.usable));
chk('選んだ断面を強度計算にかけ直すと、同じ検定比になる（全部のマス）', d1.all.length === 15 && d1.all.every(a => a.v));
chk('「今より軽くしない」設定では、軽い断面にはならない', d1.all.every(a => !a.lighter));
chk('OK と出たマスは、検定比が 1 以下', d1.all.filter(a => a.st === 'ok').every(a => a.r <= 1 + 1e-9) && d1.all.filter(a => a.st === 'ok').length >= 12);
chk('「軽くできる所は軽くする」にすると、余裕のある金具は軽い断面になる（強度は OK のまま）', d1.lb.dm < -0.1 && d1.lb.ok && d1.lb.r <= 1 && d1.lb.v);
chk('目標の検定比 0.80: OK のマスはすべて 0.80 以下', d1.t08 && d1.t08n >= 9);
chk('選定表は、金具 × 3 クラスの行で、見出しと列の数が合う', d1.table.n === 15 && d1.table.w && d1.table.head === 14);

// ---------- 画面 ----------
const ui0 = await page.evaluate(async () => { const T = await import('/js/ui/strength.js'); T.openStrength(app); await new Promise(r => setTimeout(r, 400)); const b = document.querySelector('#stSeisBtn'); const has = !!b; b?.click(); const t0 = performance.now(); while (performance.now() - t0 < 10000 && !document.querySelector('.modal.seispick')) await new Promise(r => setTimeout(r, 100)); return { has, open: !!document.querySelector('.modal.seispick') }; });
await waitCalc();
const ui1 = await page.evaluate(() => { const m = document.querySelector('.modal.seispick'); const q = s => m.querySelector(s); return { rows: m.querySelectorAll('table.sp-t tbody tr').length, cards: m.querySelectorAll('.sp-card').length, cur: [...m.querySelectorAll('.sp-card.cur')].map(e => e.dataset.card), floor: q('[data-sp=floor]').value, zone: q('[data-sp=zone]').value, light: q('[data-sp=lighter]').checked, th: [...m.querySelectorAll('table.sp-t th')].map(e => e.textContent), applyBtns: m.querySelectorAll('[data-act=sp-apply]').length, allBtns: m.querySelectorAll('[data-act^=sp-all-]').length, note: /日本建築センター/.test(m.textContent) && /参考値/.test(m.textContent), fit: m.getBoundingClientRect().right <= innerWidth + 1 }; });
log('ui1', ui1);
chk('強度計算の画面に「耐震クラスから鋼材を選ぶ」があり、押すと画面が開く', ui0.has && ui0.open);
chk('画面: 金具 5 行、クラスごとのカード 3 枚、いまの条件（クラス A・中間階）に印', ui1.rows === 5 && ui1.cards === 3 && ui1.cur.join() === 'A' && ui1.floor === 'mid' && !ui1.light && ui1.fit);
chk('画面に、出典（日本建築センターの指針）と「参考値」の注記がある', ui1.note && ui1.th.some(t => /耐震クラス S（KS 1\.50）/.test(t)));
// 階数から決める
await page.evaluate(() => { const m = document.querySelector('.modal.seispick'); const st = m.querySelector('[data-sp=storeys]'); st.value = '8'; st.dispatchEvent(new Event('change', { bubbles: true })); const lv = m.querySelector('[data-sp=level]'); lv.value = '7'; lv.dispatchEvent(new Event('change', { bubbles: true })); });
await page.waitForTimeout(200); await waitCalc();
const ui2 = await page.evaluate(() => { const m = document.querySelector('.modal.seispick'); const cellA = m.querySelector('tr[data-mark="MF-1"] td[data-cls=A]'); return { floor: m.querySelector('[data-sp=floor]').value, help: m.querySelector('[data-sp=helpres]').textContent, levels: m.querySelectorAll('[data-sp=level] option').length, th: [...m.querySelectorAll('table.sp-t th')].map(e => e.textContent).join('|'), cur: m.querySelectorAll('.sp-card.cur').length, cellA: cellA?.textContent || '', statusA: cellA?.dataset.status, btnA: !!cellA?.querySelector('[data-act=sp-apply]'), sumA: m.querySelector('.sp-card[data-card=A] [data-sp=sum]').textContent }; });
log('ui2', ui2);
chk('階数から決める: 8 階建ての 7 階は「上層階」になり、表が計算し直される', ui2.floor === 'top' && /上層階/.test(ui2.help) && /上から 2 層/.test(ui2.help) && ui2.levels === 11 && /耐震クラス S（KS 2\.00）/.test(ui2.th) && ui2.cur === 0);
chk('マスに、今のままの検定比・変える所・選んだあとの検定比・「この断面にする」が出る', /今のまま: 1\.\d\d NG/.test(ui2.cellA) && /→/.test(ui2.cellA) && /検定比 0\.\d\d OK/.test(ui2.cellA) && ui2.btnA && ui2.statusA === 'ok' && /今のまま NG \d 件 → 選んだあと NG \d 件/.test(ui2.sumA));
await page.screenshot({ path: SHOT + '/ux45_table.png' });
// 書き出し
const csvF = await cap('.modal.seispick [data-act=sp-csv]'); const csvT = csvF.buf.toString('utf8').replace(/^﻿/, ''); const csvL = csvT.trim().split(/\r?\n/);
chk('選定表の CSV: 見出し 1 行 + 金具 5 × 3 クラス = 16 行', /耐震クラス別の鋼材選定表\.csv$/.test(csvF.name) && csvL.length === 16 && /^金具,種類,耐震クラス,設置階,KH/.test(csvL[0]) && /上層階/.test(csvL[1]));
const pdfF = await cap('.modal.seispick [data-act=sp-pdf]');
const pdfPg = await page.evaluate(async s => { const P = await import('/js/ui/pdfgen.js'); const { PDFDocument } = await P.loadPdfLibs(); const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const d = await PDFDocument.load(u); const p = d.getPage(0); return { n: d.getPageCount(), w: Math.round(p.getWidth()), h: Math.round(p.getHeight()) }; }, pdfF.b64).catch(e => ({ err: e.message }));
log('pdf', { name: pdfF.name, n: pdfF.buf.length, pg: pdfPg });
chk('選定表の PDF: A4 横で書き出せる', /耐震クラス別の鋼材選定表\.pdf$/.test(pdfF.name) && pdfF.buf.slice(0, 4).toString() === '%PDF' && pdfPg.n >= 1 && pdfPg.w > pdfPg.h);
// 1 つの金具に選んだ断面を入れる → 元に戻す
const ap = await page.evaluate(async () => { const m = document.querySelector('.modal.seispick'); const inst = app.model.instances.find(i => i.mark === 'MF-1'); const p0 = JSON.stringify(app.model.resolved(inst)); const u0 = app.model.undoStack.length; m.querySelector('tr[data-mark="MF-1"] td[data-cls=A] [data-act=sp-apply]').click(); await new Promise(r => setTimeout(r, 300)); const i1 = app.model.instances.find(i => i.mark === 'MF-1'); return { changed: JSON.stringify(app.model.resolved(i1)) !== p0, undo: app.model.undoStack.length - u0, p0 }; });
await waitCalc();
const ap2 = await page.evaluate(async p0 => { const T = await import('/js/ui/strength.js'); const S = await import('/js/bim/strength.js'); const m = document.querySelector('.modal.seispick'); const cell = m.querySelector('tr[data-mark="MF-1"] td[data-cls=A]'); const inst = app.model.instances.find(i => i.mark === 'MF-1'); const { s, up, extra } = T.strengthCtx(app, inst); const r = S.analyzeParts(app.instanceParts(inst), { ...s, seismic: true, seismicClass: 'A', floor: 'top', zone: 1, khManual: null }, { up, extra }).ratio; const text = cell.textContent; app.model.undo(); app.afterReload?.(); await new Promise(r => setTimeout(r, 300)); const i2 = app.model.instances.find(i => i.mark === 'MF-1'); return { r, text, back: JSON.stringify(app.model.resolved(i2)) === p0 }; }, ap.p0);
log('apply', { changed: ap.changed, undo: ap.undo, r: ap2.r, text: ap2.text, back: ap2.back });
chk('「この断面にする」: その金具の仕様が変わり、クラス A・上層階で OK になる。マスは「今の断面のままで足ります」に変わる', ap.changed && ap.undo === 1 && ap2.r <= 1 && /今の断面のままで足ります/.test(ap2.text));
chk('「元に戻す」1 回で、元の仕様に戻る', ap2.back);
await closeAll();
// 全部をクラス S に → 条件もそろう → 元に戻す 1 回で鋼材が戻る
const all = await page.evaluate(async () => { const U = await import('/js/ui/seismicPick.js'); const S = await import('/js/bim/strength.js'); const T = await import('/js/ui/strength.js'); const cond0 = JSON.stringify(app.project.strength || null); const before = JSON.stringify(app.model.instances.map(i => app.model.resolved(i))); const opt = { floor: 'top', zone: 1, target: 1, allowLighter: false }; const rows = await U.seisPickRows(app, opt); const u0 = app.model.undoStack.length; const n = U.applyAllPicks(app, rows, 'S', opt); const s = S.settingsOf(app.project); const M = T.strengthModel(app); const worstNow = Math.max(...M.live.map(x => x.res.ratio)); const expect = Math.max(...rows.map(r => r.cells.S.usable ? r.cells.S.pick.ratio : r.cells.S.now.ratio)); const u1 = app.model.undoStack.length; app.model.undo(); app.afterReload?.(); await new Promise(r => setTimeout(r, 300)); const after = JSON.stringify(app.model.instances.map(i => app.model.resolved(i))); T.setStrengthCond(app, { seismicClass: 'A', floor: 'mid', zone: 1 }); return { n, cls: s.seismicClass, floor: s.floor, kh: S.khOf(s), undo: u1 - u0, worstNow, expect, back: after === before, cond0 }; });
log('all', all);
chk('「全部をクラス S の断面にする」: 鋼材が変わり、案件の条件もクラス S・上層階（KH 2.0）になる', all.n >= 1 && all.cls === 'S' && all.floor === 'top' && all.kh === 2);
chk('入れたあとの強度計算のいちばん厳しい検定比が、選定表の見込みと合う', Math.abs(all.worstNow - all.expect) < 1e-6);
chk('全部の金具の変更が、「元に戻す」1 回で戻る', all.undo === 1 && all.back);

// 閲覧だけの人には「この断面にする」を出さない
const roles = await page.evaluate(async () => { const S = await import('/js/core/store.js'); const U = await import('/js/ui/seismicPick.js'); const out = []; const users = (S.DEMO_USERS || []).filter(u => u.org !== 'A'); for (const u of users.slice(0, 2)) { try { await app.switchUser(u); } catch (e) { out.push({ org: u.org, err: e.message }); continue; } await new Promise(r => setTimeout(r, 300)); U.openSeismicPick(app); for (let i = 0; i < 300 && !/個の金具を計算しました/.test(document.querySelector('.modal.seispick [data-sp=prog]')?.textContent || ''); i++) await new Promise(r => setTimeout(r, 100)); const m = document.querySelector('.modal.seispick'); out.push({ org: u.org, open: !!m, rows: m ? m.querySelectorAll('table.sp-t tbody tr').length : 0, btn: m ? m.querySelectorAll('[data-act=sp-apply],[data-act^=sp-all-]').length : -1, money: m ? /[¥￥]/.test(m.textContent) : null }); m?.querySelector('.modal-head .icon-btn')?.click(); await new Promise(r => setTimeout(r, 100)); } const a = (S.DEMO_USERS || []).find(u => u.org === 'A'); if (a) await app.switchUser(a); return out; });
log('roles', roles);
chk('B 社・C 社の人には、表は見えるが「この断面にする」と金額は出ない', roles.length >= 1 && roles.every(r => r.open && r.rows >= 1 && r.btn === 0 && r.money === false));
await closeAll(); await toApp();

// ---------- ポンプユニット架台 ----------
await page.evaluate(async () => { await app.startSample(() => app.loadPumpUnit()); }); await page.waitForTimeout(1500); await toApp();
const pu = await page.evaluate(async () => { const U = await import('/js/ui/seismicPick.js'); const t0 = performance.now(); const rows = await U.seisPickRows(app, { floor: 'top', zone: 1, target: 1, allowLighter: false }); const ms = Math.round(performance.now() - t0); const r = rows[0]; return { n: rows.length, ms, specs: r.specs.length, cells: ['S', 'A', 'B'].map(c => ({ c, now: +r.cells[c].now.ratio.toFixed(3), st: r.cells[c].pick.status, r: r.cells[c].pick.ratio == null ? null : +r.cells[c].pick.ratio.toFixed(3), ch: r.cells[c].pick.changes.map(x => `${x.label}: ${x.from} → ${x.to}`), w: r.cells[c].pick.worst, ev: r.cells[c].pick.evals })) }; });
log('pump', pu);
chk('ポンプユニット架台（鋼材 4 種類）: 3 クラスの選定が 60 秒以内に終わり、OK のマスは検定比 1 以下', pu.n === 1 && pu.specs === 4 && pu.ms < 60000 && pu.cells.every(c => c.st !== 'ok' || c.r <= 1) && pu.cells.filter(c => c.st === 'ok').length >= 2);
chk('ポンプユニット架台・クラス S・上層階: 今のまま NG のとき、検定比が下がる案か、決め手が出る', pu.cells[0].now <= 1 || pu.cells[0].r < pu.cells[0].now || pu.cells[0].w.length > 0);
await page.evaluate(async () => { const U = await import('/js/ui/seismicPick.js'); U.openSeismicPick(app); }); await waitCalc();
await page.screenshot({ path: SHOT + '/ux45_pump.png' }); await closeAll();

// コマンド検索
const cmd = await page.evaluate(async () => { const P = await import('/js/ui/polish.js'); P.openCommandPalette(app); await new Promise(r => setTimeout(r, 150)); const inp = document.querySelector('.cmdk input'); inp.value = '耐震クラス'; inp.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 150)); const a = [...document.querySelectorAll('.cmdk-row')].map(e => e.textContent).join('|'); document.querySelector('.cmdk-back')?.remove(); return a; });
chk('コマンド検索に「耐震クラスから鋼材を選ぶ」が出る', /耐震クラスから鋼材を選ぶ/.test(cmd));
log('errors', errs);
chk('ページのエラーなし', errs.length === 0);
