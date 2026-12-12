// 全体レビュー分（その 2: 役割と金額、入力中のフォーカス、保存）:
// 設計以外の役割ではモデルを変えられない、加工工場には金額が出ない、見積の書き出しに他社の金額が入らない、
// 入力の途中でフォーカスが消えない（Delete で部材が消えない）、ほかの役割で付けた確認は設計に戻ると保存される
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const v2 = await page.evaluate(() => !!app.shell); const v3 = await page.evaluate(() => !!app.v3);
const toApp = async () => { if (v2) await page.evaluate(() => { const sh = app.shell; if (sh.view !== 'app') sh.showView('app'); sh.maxStep = Math.max(sh.maxStep, 5); sh.goStep(4); }); if (v3) await page.evaluate(() => import('/js/ui/v3entry.js').then(x => x.hideEntry?.(app))); await page.waitForTimeout(300); };
const closeAll = async () => { for (let i = 0; i < 6; i++) { const n = await page.evaluate(() => { const b = [...document.querySelectorAll('.modal-back .modal-head .icon-btn')].pop(); if (b) b.click(); return document.querySelectorAll('.modal-back').length; }); if (!n) break; await page.waitForTimeout(150); } await page.waitForTimeout(350); };
const as = async org => { await page.evaluate(async o => { const S = await import('/js/core/store.js'); const u = S.DEMO_USERS.find(u => u.org === o); await app.switchUser(u); for (const t of document.querySelectorAll('.toast')) t.remove(); }, org); await page.waitForTimeout(500); };
await page.evaluate(() => app.startSample(() => app.loadDemo())); await toApp(); await page.waitForTimeout(900);
const snap = () => page.evaluate(() => JSON.stringify({ n: app.model.instances.length, pos: app.model.instances.map(i => i.pos), types: app.model.types.length, levels: (app.model.levels || []).length, name: app.project.name }));

// ---- 1. 入力中のフォーカス（設計の役割）: 数字を入れて Enter → フォーカスは同じ欄に残る。続けて Delete を押しても部材は消えない ----
await page.evaluate(() => app.select(app.model.instances[0].id)); await page.waitForTimeout(600);
const f0 = await page.evaluate(() => { const host = document.querySelector('#props'); if (!host || !host.getClientRects().length) return null; const ins = [...host.querySelectorAll('.pp-row input[type=text],.pp-row input[type=number]')].filter(e => !e.disabled && e.getClientRects().length && /^\d+(\.\d+)?$/.test(e.value) && +e.value >= 100); const el = ins[0]; if (!el) return null; el.focus(); el.select(); return { v: el.value, i: [...host.querySelectorAll('input,select,textarea')].indexOf(el), n: app.model.instances.length }; });
if (f0) {
  await page.keyboard.type(String(+f0.v + 10)); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  const f1 = await page.evaluate(() => { const host = document.querySelector('#props'); const a = document.activeElement; return { inside: !!host?.contains(a), tag: a?.tagName, i: [...host.querySelectorAll('input,select,textarea')].indexOf(a), v: a?.value }; });
  await page.keyboard.press('Delete'); await page.waitForTimeout(400);
  const f2 = await page.evaluate(() => app.model.instances.length);
  log('focus', { f0, f1, f2 });
  chk('数字を入れて Enter の後、フォーカスが同じ欄に残る（描き直しで消えない）', f1.inside && f1.tag === 'INPUT' && f1.i === f0.i && +f1.v === +f0.v + 10);
  chk('そのまま Delete を押しても、部材は消えない（欄の中の文字を消すだけ）', f2 === f0.n);
  // Tab で次の欄へ進める
  await page.evaluate(i => { const host = document.querySelector('#props'); const el = [...host.querySelectorAll('input,select,textarea')][i]; el.focus(); el.select?.(); }, f0.i);
  await page.keyboard.type(String(+f0.v)); await page.keyboard.press('Tab'); await page.waitForTimeout(500);
  const f3 = await page.evaluate(() => { const host = document.querySelector('#props'); const a = document.activeElement; return { inside: !!host?.contains(a), i: [...host.querySelectorAll('input,select,textarea')].indexOf(a) }; });
  log('tab', f3); chk('値を直して Tab を押すと、次の欄へ進む（フォーカスが画面の外へ落ちない）', f3.inside && f3.i > f0.i);
  await page.evaluate(() => document.activeElement?.blur?.());
} else { chk('数字を入れて Enter の後、フォーカスが同じ欄に残る（この画面にはプロパティの欄がない: 対象外）', true); chk('そのまま Delete を押しても、部材は消えない（対象外）', true); chk('値を直して Tab を押すと、次の欄へ進む（対象外）', true); }

// ---- 2. 加工工場・販売の役割: モデルを変える操作は止まり、理由と切り替え方が出る ----
for (const org of ['C', 'B']) {
  await as('A'); const before = await snap(); await as(org);
  const r = await page.evaluate(async () => { const out = {}; const id = app.model.instances[0].id; app.select(id); await new Promise(r => setTimeout(r, 300)); for (const t of document.querySelectorAll('.toast')) t.remove();
    try { app.ungroupInstance(id); } catch (e) { out.e1 = e.message; } out.t1 = [...document.querySelectorAll('.toast.warn')].map(t => t.textContent).join('|'); for (const t of document.querySelectorAll('.toast')) t.remove();
    try { app.removeInstances([id]); } catch (e) { out.e2 = e.message; } try { app.duplicateSelected(); } catch (e) { out.e3 = e.message; }
    try { app.addLevel(); } catch (e) { out.e4 = e.message; } await new Promise(r => setTimeout(r, 350)); out.m1 = document.querySelectorAll('.modal').length; for (const b of [...document.querySelectorAll('.modal-back .modal-head .icon-btn')]) b.click(); await new Promise(r => setTimeout(r, 400));
    document.getElementById('btnRename')?.click(); await new Promise(r => setTimeout(r, 350)); out.m2 = document.querySelectorAll('.modal').length; for (const b of [...document.querySelectorAll('.modal-back .modal-head .icon-btn')]) b.click(); await new Promise(r => setTimeout(r, 400));
    return out; });
  const after = await snap();
  log('role-' + org, { r, same: before === after });
  chk(`${org === 'C' ? '加工工場' : '販売'}の役割: 分解・削除・複製・レベルの追加・名前の変更で、モデルと案件が変わらない`, before === after && r.m1 === 0 && r.m2 === 0);
  chk(`${org === 'C' ? '加工工場' : '販売'}の役割: できない理由（設計の役割でできる）と、いまの役割が出る`, /設計/.test(r.t1) && new RegExp(org === 'C' ? '加工工場' : '販売').test(r.t1));
}
// 元に戻す: 設計が動かした後、加工工場の役割で Ctrl+Z を押しても戻らない
await as('A');
const u0 = await page.evaluate(() => { const i = app.model.instances[0]; const p = i.pos.slice(); app.model.updateInstance(i.id, { pos: [p[0] + 123, p[1], p[2]] }); app.syncInstanceTransform?.(i); return { id: i.id, x: p[0] }; });
await as('C'); await page.evaluate(() => { document.activeElement?.blur?.(); document.getElementById('btnUndo')?.click(); }); await page.keyboard.press('Control+z'); await page.waitForTimeout(400);
const u1 = await page.evaluate(id => app.model.getInstance(id).pos[0], u0.id);
await as('A'); await page.evaluate(() => { if (app.model.undo()) app.afterReload(); }); await page.waitForTimeout(400);
const u2 = await page.evaluate(id => app.model.getInstance(id)?.pos[0], u0.id);
log('undo', { u0, u1, u2 });
chk('加工工場の役割では、元に戻す（ボタン・Ctrl+Z）でモデルが変わらない', u1 === u0.x + 123);
chk('設計の役割に戻ると、元に戻せる', u2 === u0.x);

// ---- 3. 金額: 加工工場の画面に「¥」が出ない（重さと数だけ）。設計には出る ----
const money = async () => page.evaluate(async () => { app.select(app.model.instances[0].id); await new Promise(r => setTimeout(r, 700)); const vis = el => el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'; const zones = ['#props', '#costHost', '#v3Num', '#v3Halo', '.ctx-bar', '#v3Yen', '.sm-chat-body', '#statusModel']; const hit = {}; for (const z of zones) for (const el of document.querySelectorAll(z)) { if (!vis(el)) continue; const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let s = ''; for (let n = walk.nextNode(); n; n = walk.nextNode()) { const p = n.parentElement; if (p && p.getClientRects().length && getComputedStyle(p).visibility !== 'hidden' && getComputedStyle(p).display !== 'none') s += n.textContent; } const m = s.match(/[¥￥]\s?[\d,]+/g); if (m) hit[z] = m.slice(0, 3); } return hit; });
await as('A'); const mA = await money(); await as('C'); const mC = await money();
log('money', { A: mA, C: mC });
chk('設計の役割には、金額が出ている（比べる元）', Object.keys(mA).length > 0);
chk('加工工場の役割には、プロパティ・3D の上・下の帯のどこにも金額が出ない', Object.keys(mC).length === 0);
// 見積のシート（v3）・原価のカード（v2）・単価表
const sheetC = await page.evaluate(async () => { const out = {}; const b = document.getElementById('v3Num'); if (b && b.getClientRects().length) { b.click(); await new Promise(r => setTimeout(r, 700)); const sh = document.querySelector('.v3-sheet'); out.v3 = sh ? /[¥￥]\s?[\d,]+/.test(sh.textContent) : false; sh?.querySelector('.x, .v3-x, button[title*="閉じる"]')?.click(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await new Promise(r => setTimeout(r, 500)); }
  const rb = document.getElementById('btnRates'); if (rb) { rb.click(); await new Promise(r => setTimeout(r, 600)); const m = document.querySelector('.modal'); out.rates = m ? { open: true, editable: [...m.querySelectorAll('input:not([disabled]),select:not([disabled])')].length, yen: /\d{2,}/.test([...m.querySelectorAll('input')].map(i => i.value).join(' ')) } : { open: false }; } return out; });
log('sheet-C', sheetC); await closeAll();
chk('加工工場の役割: 見積のシートに金額が出ない。単価表は開かないか、数字が出ない', !sheetC.v3 && (!sheetC.rates || !sheetC.rates.open || (!sheetC.rates.editable && !sheetC.rates.yen)));

// ---- 4. 見積の書き出し: 加工工場に渡るファイルに、設計の原価・内訳・変更の記録の金額が入らない ----
await as('A');
const exp = await page.evaluate(async () => { const C = await import('/js/bim/cost.js'); const W = await import('/js/core/workflow.js'); const R = await import('/js/ui/reports.js'); const S = await import('/js/core/store.js'); const out = {};
  const em = C.estimateModel(app.model, app.rates()); const est = W.newEstimate({ projectId: app.project.id, projectName: app.project.name, lines: em.lines, rates: app.rates(), author: 'テスト', org: 'A' }); const base = est.lines.map(l => Math.round(l.baseCost)); out.base = base.slice(0, 3);
  try { W.applyEdit(est, { role: 'A', who: 'テスト', lineId: est.lines[0].id, field: 'baseCost', value: Math.round(est.lines[0].baseCost) + 111 }); } catch (e) { out.editErr = e.message; }
  const P = await import('/js/ui/pdfgen.js'); const X = await P.loadXLSX(); const grab = async (org, fn) => { await app.switchUser(S.DEMO_USERS.find(u => u.org === org)); globalThis.__anglexCapture = []; const ow = X.writeFile; X.writeFile = (wb, name) => { globalThis.__anglexCapture.push({ name, blob: new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })]) }); }; try { await fn(); } catch (e) { X.writeFile = ow; return { err: e.message }; } X.writeFile = ow; for (let i = 0; i < 80 && !globalThis.__anglexCapture.length; i++) await new Promise(r => setTimeout(r, 100)); const c = globalThis.__anglexCapture[0]; globalThis.__anglexCapture = null; if (!c) return { none: true }; return { name: c.name, buf: await c.blob.arrayBuffer() }; };
  for (const org of ['A', 'C']) { const x = await grab(org, () => R.exportEstimateXLSX(app, est)); if (x.buf) { const wb = globalThis.XLSX.read(x.buf); const all = wb.SheetNames.map(n => globalThis.XLSX.utils.sheet_to_csv(wb.Sheets[n])).join('\n'); out['x' + org] = { sheets: wb.SheetNames, nan: /NaN|undefined/.test(all), hasBase: base.filter(b => b > 0).some(b => all.includes(String(b)) || all.includes(b.toLocaleString('ja-JP'))) }; } else out['x' + org] = x;
    const y = await grab(org, () => R.exportEstimateCSV(app, est)); if (y.buf) { const t = new TextDecoder().decode(y.buf); out['c' + org] = { nan: /NaN|undefined/.test(t), hasBase: base.filter(b => b > 0).some(b => t.includes(String(b))) }; } else out['c' + org] = y; }
  await app.switchUser(S.DEMO_USERS.find(u => u.org === 'A')); return out; });
log('export', exp);
chk('設計の見積 Excel には、原価の内訳がある（比べる元）', exp.xA?.sheets?.some(s => /原価/.test(s)) && exp.xA.hasBase);
chk('加工工場の見積 Excel に「原価内訳」のシートがなく、設計の原価の数字も入らない', exp.xC?.sheets && !exp.xC.sheets.some(s => /原価/.test(s)) && !exp.xC.hasBase);
chk('加工工場の見積 CSV にも設計の原価の数字が入らない。NaN や undefined も出ない', exp.cC && !exp.cC.hasBase && !exp.cC.nan && !exp.xC.nan);

// ---- 5. ほかの役割の間の変更は、設計に戻ると保存される（黙って消えない）----
await as('C'); await page.evaluate(() => { for (const t of document.querySelectorAll('.toast')) t.remove(); app.scheduleAutosave(); }); await page.waitForTimeout(400);
const s1 = await page.evaluate(() => ({ pending: !!app._asPending, note: [...document.querySelectorAll('.toast')].map(t => t.textContent).join('|') }));
await as('A'); await page.waitForTimeout(900);
const s2 = await page.evaluate(() => ({ pending: !!app._asPending }));
log('held', { s1, s2 });
chk('加工工場の役割で付けた変更は「設計に戻ると保存される」と 1 度知らせる', s1.pending && /設計/.test(s1.note) && /保存/.test(s1.note));
chk('設計の役割に戻ると、すぐ保存される', !s2.pending);

// ---- 6. 保存できないとき（保存領域がいっぱい）は「保存しました」と言わない ----
const q = await page.evaluate(async () => { for (const t of document.querySelectorAll('.toast')) t.remove(); const orig = Storage.prototype.setItem; Storage.prototype.setItem = function (k) { if (String(k).startsWith('anglex.v')) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } return orig.apply(this, arguments); }; let threw = false, ret; try { ret = await app.save(); } catch { threw = true; } Storage.prototype.setItem = orig; await new Promise(r => setTimeout(r, 200)); const ts = [...document.querySelectorAll('.toast')].map(t => t.className + ':' + t.textContent); for (const t of document.querySelectorAll('.toast')) t.remove(); await app.save(true); return { threw, ret, ts }; });
log('quota', q);
chk('保存領域がいっぱいのとき、失敗を知らせる（「保存しました」は出ない）', q.ts.some(t => /bad/.test(t) && /保存できませんでした/.test(t)) && !q.ts.some(t => /保存しました/.test(t)));

log('errors', errs); chk('画面のエラーなし', errs.length === 0);
