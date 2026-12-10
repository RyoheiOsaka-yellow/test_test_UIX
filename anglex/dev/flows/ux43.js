// 部材一覧表（金額なし）と、定尺の拾い（必要な定尺の本数・カット幅込み）
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const v2 = await page.evaluate(() => !!app.shell), v3 = await page.evaluate(() => !!app.v3);
const closeAll = async () => { for (let i = 0; i < 6; i++) { const n = await page.evaluate(() => { const b = document.querySelector('.modal-back:last-of-type .modal-head .icon-btn') || [...document.querySelectorAll('.modal-back .modal-head .icon-btn')].pop(); if (b) b.click(); return document.querySelectorAll('.modal-back').length; }); if (!n) break; await page.waitForTimeout(80); } };

// ---------- 定尺の計算（手計算と比べる） ----------
const pk = await page.evaluate(async () => { const S = await import('/js/bim/stock.js'); const run = (lens, o) => { const r = S.packGroup(lens, o); return { n: r.bars.length, lower: r.lower, opt: r.optimal, over: r.over.length, rem: r.bars.map(b => b.remnant), bars: r.bars.map(b => b.items.map(i => lens[i])) }; };
  const valid = (lens, o) => { const r = S.packGroup(lens, o); const seen = new Set(); let ok = true; for (const b of r.bars) { let sum = 0; for (const i of b.items) { if (seen.has(i)) ok = false; seen.add(i); sum += lens[i]; } if (sum + o.kerf * (b.items.length - 1) > o.stock - (o.trim || 0) + 1e-6) ok = false; } for (const i of r.over) { if (seen.has(i)) ok = false; seen.add(i); } return ok && seen.size === lens.length; };
  let rnd = 7; const rand = () => (rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648; const many = Array.from({ length: 180 }, () => 200 + Math.floor(rand() * 2600));
  return { a: run([3000, 3000, 3000], { stock: 6000, kerf: 3 }), a0: run([3000, 3000, 3000], { stock: 6000, kerf: 0 }), b: run([2000, 2000, 1990], { stock: 6000, kerf: 3 }), c: run([2000, 2000, 2000], { stock: 6000, kerf: 3 }), d: run([7000, 1000], { stock: 6000, kerf: 3 }), e: run([1000, 1000], { stock: 6000, kerf: 3, trim: 4100 }),
    // 前から詰めるだけでは 4 本になる例（残りを使い切る組合せなら 3 本）: 定尺 100、カット幅 0
    f: run([40, 40, 35, 35, 34, 33, 33, 25, 25], { stock: 100, kerf: 0 }), g: run([1650.4], { stock: 5500, kerf: 3 }), validMany: valid(many, { stock: 5500, kerf: 3, trim: 20 }), many: run(many, { stock: 5500, kerf: 3, trim: 20 }), half: run([1000, 1000, 1000], { stock: 3000, kerf: 2.5 }) }; });
log('pack', { a: pk.a, a0: pk.a0, b: pk.b, c: pk.c, d: pk.d, e: pk.e, f: { n: pk.f.n, lower: pk.f.lower, bars: pk.f.bars }, many: { n: pk.many.n, lower: pk.many.lower }, half: pk.half });
chk('定尺 6000 に 3000 を 2 本は入らない（カット幅 3 mm が要る）→ 3 本', pk.a.n === 3 && pk.a.lower === 3 && pk.a.opt);
chk('カット幅 0 なら 2 本で足りる', pk.a0.n === 2);
chk('2000 + 2000 + 1990 は 1 本に入り、残りは 1 mm', pk.b.n === 1 && pk.b.rem[0] === 1);
chk('2000 × 3 は、カット幅の分だけ足りず 2 本になる', pk.c.n === 2);
chk('定尺より長い部材は「入らない」に分ける', pk.d.over === 1 && pk.d.n === 1);
chk('捨て代を引いた長さで数える（6000 − 4100 = 1900 に 1000 は 1 本ずつ）', pk.e.n === 2);
chk('残りを使い切る組合せで、下限の本数に届く', pk.f.n === pk.f.lower && pk.f.opt && pk.f.n === 3);
chk('どの部材も 1 回だけ使い、どの定尺も長さを超えない（180 本）', pk.validMany && pk.many.n <= pk.many.lower + 1);
chk('カット幅が小数でも数えられる（1000 × 3 は 3000 に入らず 2 本）', pk.half.n === 2);

// ---------- サンプル（ポンプユニット架台）で、画面と数字 ----------
await page.evaluate(() => app.startSample(() => app.loadPumpUnit())); await page.waitForTimeout(1500);
if (v2) await page.evaluate(() => { const sh = app.shell; if (sh.view !== 'app') sh.showView('app'); sh.maxStep = Math.max(sh.maxStep, 5); sh.goStep(4); });
await page.waitForTimeout(400);
const base = await page.evaluate(async () => { const W = await import('/js/bim/weight.js'); const P = await import('/js/geo/profiles.js'); let steel = 0, n = 0, len = 0; const bySpec = {}; let all = 0; for (const inst of app.model.instances) for (const pt of app.instanceParts(inst)) { if (pt.ref || pt.kind === 'weld') continue; if (['member', 'plate', 'pipe'].includes(pt.kind)) { const w = W.memberWeight(pt); steel += w.total * (pt.qty || 1); all += w.total * (pt.qty || 1); const p = P.parseSpec(pt.spec); if (p.kind !== 'PL' && pt.kind !== 'plate') { n += pt.qty || 1; len += Math.ceil(pt.length - 1e-6) * (pt.qty || 1); bySpec[p.key] = (bySpec[p.key] || 0) + Math.ceil(pt.length - 1e-6); } } else all += W.summarize([pt]).total; }
  return { steel, n, len, bySpec, all, total: W.summarize(app.model.instances.flatMap(i => app.instanceParts(i)).filter(p => !p.ref && p.kind !== 'weld')).total }; });
log('base', base);

// 「製作の資料」から開く
const hub = await page.evaluate(() => { const b = document.getElementById('btnMake'); if (b) b.click(); else app.openMakeHub(); return !!b; }); await page.waitForTimeout(250);
const hubCards = await page.evaluate(() => [...document.querySelectorAll('.modal.makehub [data-make]')].map(e => e.dataset.make));
log('hub', { button: hub, cards: hubCards });
chk('「製作の資料」のボタンがあり、部材一覧表と定尺の拾いが並ぶ', (hub || v3) && hubCards.includes('partslist') && hubCards.includes('stock'));
await page.evaluate(() => document.querySelector('.modal.makehub [data-make="partslist"]').click()); await page.waitForTimeout(350);
const pl = await page.evaluate(() => { const m = document.querySelector('.modal.partslist'); if (!m) return null; const head = [...m.querySelectorAll('thead th')].map(e => e.textContent); const rows = [...m.querySelectorAll('tbody tr')].map(tr => [...tr.children].map(td => td.textContent)); return { head, rows, text: m.textContent, mass: m.querySelector('[data-pl="mass"]').textContent, qty: m.querySelector('[data-pl="qty"]').textContent, hubClosed: !document.querySelector('.modal.makehub') }; });
log('partslist', pl && { head: pl.head, n: pl.rows.length, first: pl.rows.slice(0, 4), mass: pl.mass, qty: pl.qty });
chk('部材一覧表が開く（商品名・サイズ・数量・重量の列がある）', pl && ['商品名', 'サイズ', '数量', '重量 kg'].every(c => pl.head.includes(c)) && pl.rows.length > 3 && pl.hubClosed);
chk('金額の列も、金額の文字（¥・円・単価・原価）も出ない', pl && !/[¥￥]|円|単価|原価|金額\s*[0-9]/.test(pl.text.replace('金額を載せません', '').replace('部材一覧表（金額なし）', '')));
const plSum = pl.rows.reduce((s, r) => s + parseFloat(r[9]), 0); const plMass = parseFloat(pl.mass.replace(/[^0-9.]/g, ''));
log('plsum', { plSum, plMass, base: base.total });
chk('行の重量の合計 = 画面の合計 = 部品から数えた重さ（溶接を除く）', Math.abs(plSum - plMass) < 0.05 && Math.abs(plMass - base.total) < 0.05);
const hrow = pl.rows.find(r => /H 形鋼/.test(r[2]) && /3840/.test(r[3]));
chk('同じ鋼材・同じ長さは 1 行にまとまり、数量が合う（土台の長手 3840 が 2 本）', hrow && +hrow[6] === 2 && Math.abs(parseFloat(hrow[9]) - 2 * parseFloat(hrow[8])) < 0.01);
// 金具ごと
await page.evaluate(() => document.querySelector('.modal.partslist [data-by="mark"]').click()); await page.waitForTimeout(200);
const plMark = await page.evaluate(() => { const m = document.querySelector('.modal.partslist'); return { grp: [...m.querySelectorAll('tr.grp')].map(e => e.textContent), mass: m.querySelector('[data-pl="mass"]').textContent }; });
chk('「金具ごと」に切り替えると、符号ごとの見出しが出て、合計は変わらない', plMark.grp.length >= 1 && /PU-1/.test(plMark.grp[0]) && plMark.mass === pl.mass);
// 書き出し（CSV・Excel・PDF）
const dl = async sel => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(s => document.querySelector(s).click(), sel)]); const p = await d.path(); const fs = await import('fs'); return { name: d.suggestedFilename(), buf: fs.readFileSync(p) }; };
// CSV と PDF は、書き出しを横取りして名前と中身を見る（ファイル名は日本語なので、ブラウザのダウンロード名では確かめられない）
const cap = async sel => { const r = await page.evaluate(async s => { globalThis.__anglexCapture = []; document.querySelector(s).click(); for (let i = 0; i < 300 && !globalThis.__anglexCapture.length; i++) await new Promise(r => setTimeout(r, 100)); const c = globalThis.__anglexCapture[0]; globalThis.__anglexCapture = null; if (!c) return null; const buf = new Uint8Array(await c.blob.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192)); return { name: c.name, b64: btoa(bin) }; }, sel); return r ? { name: r.name, buf: Buffer.from(r.b64, 'base64') } : { name: '', buf: Buffer.alloc(0) }; };
await page.evaluate(() => document.querySelector('.modal.partslist [data-by="all"]').click()); await page.waitForTimeout(150);
const csv1 = await cap('.modal.partslist [data-act="pl-csv"]'); const csvText = csv1.buf.toString('utf8');
chk('CSV: 見出しに金額の列がなく、行数が画面と同じ', /部材一覧表\.csv$/.test(csv1.name) && /商品名,サイズ/.test(csvText) && !/単価|金額|原価/.test(csvText) && csvText.trim().split(/\r\n/).length === pl.rows.length + 2);
const x1 = await dl('.modal.partslist [data-act="pl-xlsx"]'); chk('Excel を書き出せる', x1.buf.length > 3000 && x1.buf.slice(0, 2).toString() === 'PK');
const p1 = await cap('.modal.partslist [data-act="pl-pdf"]'); chk('PDF を書き出せる', /部材一覧表\.pdf$/.test(p1.name) && p1.buf.slice(0, 4).toString() === '%PDF' && p1.buf.length > 8000);
await closeAll();

// 役割が B社（販売）・C社（工場）でも開けて、金額は出ない
const roles = await page.evaluate(async () => { const S = await import('/js/core/store.js'); const out = []; const users = (S.DEMO_USERS || []).filter(u => u.org !== 'A'); for (const u of users.slice(0, 2)) { try { await app.switchUser(u); } catch (e) { out.push({ org: u.org, err: e.message }); continue; } await new Promise(r => setTimeout(r, 300)); app.runMake('partslist'); await new Promise(r => setTimeout(r, 200)); const m = document.querySelector('.modal.partslist'); out.push({ org: u.org, open: !!m, money: m ? /[¥￥]|単価|原価/.test(m.textContent) : null }); m?.querySelector('.modal-head .icon-btn')?.click(); } const a = (S.DEMO_USERS || []).find(u => u.org === 'A'); if (a) await app.switchUser(a); return out; });
log('roles', roles); await page.waitForTimeout(400); await closeAll();
chk('B社・C社の役割でも開けて、金額は出ない', roles.length >= 1 && roles.every(r => r.open && r.money === false));
if (v2) await page.evaluate(() => { const sh = app.shell; if (sh.view !== 'app') sh.showView('app'); sh.maxStep = Math.max(sh.maxStep, 5); sh.goStep(4); });

// ---------- 定尺の拾い ----------
await page.evaluate(() => app.runMake('stock')); await page.waitForTimeout(350);
const st = () => page.evaluate(async () => { const m = document.querySelector('.modal.stockplan'); if (!m) return null; const U = await import('/js/ui/stock.js'); const d = U.stockData(app); return { bars: m.querySelector('[data-stk="bars"]').textContent, pieces: m.querySelector('[data-stk="pieces"]').textContent, groups: d.plan.groups.map(g => ({ key: g.key, name: g.name, stock: g.stock, count: g.count, cut: g.cutTotal, n: g.barCount, lower: g.lower, opt: g.optimal, over: g.over.length, y: g.yield, buy: g.buyMass, unitW: g.unitW, ok: g.bars.every(b => b.cuts.reduce((s, c) => s + c.len, 0) + d.plan.kerf * (b.cuts.length - 1) <= g.usable + 1e-6), used: g.bars.reduce((s, b) => s + b.cuts.length, 0) })), tot: d.plan.totals, kerf: d.plan.kerf, dom: [...m.querySelectorAll('[data-stk-bars]')].map(e => e.textContent), text: m.textContent, pats: m.querySelectorAll('.stk-pat').length, saved: app.project.stock }; });
const s1 = await st(); log('stock', s1 && { bars: s1.bars, pieces: s1.pieces, groups: s1.groups, tot: s1.tot });
chk('定尺の拾いが開き、鋼材ごとの必要本数が出る', s1 && s1.groups.length >= 1 && s1.dom.length === s1.groups.length && parseInt(s1.bars) === s1.tot.bars && s1.tot.bars > 0);
chk('部材の数と長さの合計が、部品から数えた値と同じ', s1.tot.pieces === base.n && s1.tot.cutTotal === base.len);
chk('どの定尺も、切る長さ + カット幅が定尺を超えない。部材はもれなく 1 回ずつ', s1.groups.every(g => g.ok && g.used === g.count));
chk('必要本数は、長さの合計から決まる下限以上で、下限 + 1 本以内', s1.groups.every(g => g.n >= g.lower && g.n <= g.lower + 1));
const gH = s1.groups.find(g => /H-100/.test(g.name));
chk('買う重さ = 本数 × 定尺 × 単位質量（H-100×100×6×8 は 17.2 kg/m）', gH && Math.abs(gH.unitW - 17.2) < 0.11 && Math.abs(gH.buy - gH.n * gH.stock / 1000 * gH.unitW) < 0.01);
chk('金額は出ない', !/[¥￥]|単価|原価/.test(s1.text));
// カット幅を大きくすると、本数は減らない。定尺を変えると本数が変わり、案件に残る
await page.evaluate(() => { const i = document.querySelector('.modal.stockplan [data-stk="kerf"]'); i.value = '40'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(250);
const s2 = await st(); log('kerf40', { bars: s2.bars, saved: s2.saved });
chk('カット幅を 40 mm にすると、必要本数は減らず、条件が案件に残る', s2.tot.bars >= s1.tot.bars && s2.kerf === 40 && s2.saved?.kerf === 40 && s2.groups.every(g => g.ok));
await page.evaluate(k => { const i = document.querySelector(`.modal.stockplan [data-stk-len="${k}"]`); i.value = '12000'; i.dispatchEvent(new Event('change', { bubbles: true })); }, gH.key); await page.waitForTimeout(250);
const s3 = await st(); const gH3 = s3.groups.find(g => g.key === gH.key); log('len12000', gH3);
chk('定尺を 12000 にすると、その鋼材の本数が減る', gH3.stock === 12000 && gH3.n < s2.groups.find(g => g.key === gH.key).n && s3.saved?.bySpec?.[gH.key] === 12000);
await page.evaluate(() => { const i = document.querySelector('.modal.stockplan [data-stk="sets"]'); i.value = '3'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(250);
const s4 = await st(); chk('製作セット数を 3 にすると、部材数が 3 倍になる', s4.tot.pieces === base.n * 3);
await page.evaluate(() => document.querySelector('.modal.stockplan [data-act="stk-reset"]').click()); await page.waitForTimeout(250);
const s5 = await st(); chk('「初期値に戻す」で最初の本数に戻る', s5.tot.bars === s1.tot.bars && s5.kerf === 3 && !s5.saved);
// 定尺に入らない部材
await page.evaluate(k => { const i = document.querySelector(`.modal.stockplan [data-stk-len="${k}"]`); i.value = '3000'; i.dispatchEvent(new Event('change', { bubbles: true })); }, gH.key); await page.waitForTimeout(250);
const s6 = await st(); const gH6 = s6.groups.find(g => g.key === gH.key); chk('定尺 3000 では、3840 の部材が「入らない」と出る', gH6.over >= 2 && /定尺に入らない/.test(s6.text));
await page.evaluate(() => document.querySelector('.modal.stockplan [data-act="stk-reset"]').click()); await page.waitForTimeout(200);
const c2 = await cap('.modal.stockplan [data-act="stk-csv"]'); const c2t = c2.buf.toString('utf8');
chk('CSV: 必要本数の表と、切断表（定尺の番号・切る順・長さ）が入る', /必要な定尺 本/.test(c2t) && /定尺の番号,切る順,長さ mm/.test(c2t) && (c2t.match(/\r\n/g) || []).length > base.n);
const x2 = await dl('.modal.stockplan [data-act="stk-xlsx"]'); chk('Excel を書き出せる（必要な定尺・切断表・条件）', x2.buf.length > 3000 && x2.buf.slice(0, 2).toString() === 'PK');
const p2 = await cap('.modal.stockplan [data-act="stk-pdf"]'); chk('PDF を書き出せる', /定尺の拾い\.pdf$/.test(p2.name) && p2.buf.slice(0, 4).toString() === '%PDF' && p2.buf.length > 8000);
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/ux43_stock.png' }).catch(() => { });
await closeAll();
// 案件を保存して開き直しても、定尺の条件が残る
const keep = await page.evaluate(async () => { app.project.stock = { kerf: 5, bySpec: { 'X|1|SS400': 7000 } }; const d = JSON.parse(JSON.stringify({ ...app.project, model: app.model.toJSON ? app.model.toJSON() : app.model })); app.loadProjectData(d); await new Promise(r => setTimeout(r, 400)); const r = app.project.stock; app.project.stock = null; return r; });
chk('案件を開き直しても、定尺の条件が残る', keep && keep.kerf === 5 && keep.bySpec['X|1|SS400'] === 7000);
// コマンド検索に出る
const cmd = await page.evaluate(async () => { const P = await import('/js/ui/polish.js'); P.openCommandPalette(app); await new Promise(r => setTimeout(r, 150)); const inp = document.querySelector('.cmdk input'); inp.value = '定尺'; inp.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 150)); const a = [...document.querySelectorAll('.cmdk-row')].map(e => e.textContent).join('|'); inp.value = '部材一覧'; inp.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 150)); const b = [...document.querySelectorAll('.cmdk-row')].map(e => e.textContent).join('|'); document.querySelector('.cmdk-back')?.remove(); return { a, b }; });
chk('コマンド検索に「定尺の拾い」「部材一覧表」が出る', /定尺の拾い/.test(cmd.a) && /部材一覧表/.test(cmd.b));
log('errors', errs); chk('ページのエラーなし', errs.length === 0);
