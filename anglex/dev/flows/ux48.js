// 加工指示（部材ごと）のレビュー分: 3 列の画面（表が動かない）、フォーカスとクリックの引き継ぎ、元に戻す、拡大、3D で見る、
// 長さを直した後の加工の位置、終端から並べるピッチ、確認の状態、見積への反映、CSV、PDF の図の比
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const v2 = await page.evaluate(() => !!app.shell);
const SHOT = process.env.SHOT_DIR || '/tmp';
const toApp = async () => { if (v2) await page.evaluate(() => { const sh = app.shell; if (sh.view !== 'app') sh.showView('app'); sh.maxStep = Math.max(sh.maxStep, 5); sh.goStep(4); }); await page.waitForTimeout(300); };
const closeAll = async () => { for (let i = 0; i < 6; i++) { const n = await page.evaluate(() => { document.querySelector('.wi-peek')?.click(); const b = [...document.querySelectorAll('.modal-back .modal-head .icon-btn')].pop(); if (b) b.click(); return document.querySelectorAll('.modal-back').length; }); if (!n) break; await page.waitForTimeout(120); } };
const near = (a, b, e = 0.051) => Math.abs(a - b) <= e;
const loadDemo = async () => { await page.evaluate(() => app.startSample(() => app.loadDemo())); await toApp(); await page.waitForTimeout(900); };

// ---- 1. 計算（画面なし）----
await loadDemo();
const L = await page.evaluate(async () => {
  const U = await import('/js/ui/workInst.js'); const W = await import('/js/bim/workinst.js'); const C = await import('/js/bim/cost.js'); const F = await import('/js/bim/fab.js'); const P = await import('/js/geo/profiles.js'); const FU = await import('/js/ui/fab.js');
  const out = {}; const R = app.rates(); const rows = () => U.workInstData(app); const byUse = u => rows().find(r => r.piece.uses.some(x => x.instId === u.instId && x.partIndex === u.partIndex));
  // 4 本ある鋼材（切断だけ）で、長さを直してから加工を足す
  let r = rows().find(x => x.piece.qty === 4 && x.piece.pt.kind === 'member'); const u = { ...r.piece.uses[0] }; const L0 = r.piece.pt.length; const face = P.holeFaces(P.parseSpec(r.piece.pt.spec))[0];
  U.wiSetLen(app, r, 's', { d: 100 }); r = byUse(u); const id1 = U.wiAddFeature(app, r, 'hole', face); r = byUse(u); U.wiPatchFeature(app, r, id1, { z: 50 }); r = byUse(u);
  let op = r.ops.find(o => o.fabId === id1); out.ext = { L0, L: r.piece.pt.length, z: op?.z, pos: op?.pos, qty: r.piece.qty };
  U.wiSetLen(app, r, 'e', { d: 80 }); r = byUse(u); U.wiPatchFeature(app, r, id1, { z: L0 + 100 + 50 }); r = byUse(u); op = r.ops.find(o => o.fabId === id1); out.ext2 = { L: r.piece.pt.length, z: op?.z };
  U.wiPatchFeature(app, r, id1, { z: 50 }); r = byUse(u);
  // 終端を短くしてから、終端に付く面取りを足す → 新しい終端に付く
  U.wiSetLen(app, r, 'e', { d: -60 }); r = byUse(u); const id2 = U.wiAddFeature(app, r, 'chamfer', face, {}, { end: 'end' }); r = byUse(u); op = r.ops.find(o => o.fabId === id2); out.cham = { L: r.piece.pt.length, box: op?.box };
  // 終端から 50、3 個、ピッチ 100 → 始端の方へ並ぶ
  const Lc = r.piece.pt.length; const id3 = U.wiAddFeature(app, r, 'hole', face); r = byUse(u); U.wiPatchFeature(app, r, id3, { zRef: 'end', z: F.zTo(50, Lc, 'end'), n: 3, pitch: 100 }); r = byUse(u); op = r.ops.find(o => o.fabId === id3);
  out.pat = { qty: op?.qty, zs: (op?.all || []).map(h => Math.round(h.z * 10) / 10).sort((a, b) => a - b), pos: op?.pos, L: Lc };
  // 指示（けがき）に公差と追加の金額 → 見積の「加工の詳細」にも入る
  const id4 = U.wiAddFeature(app, r, 'mark', face, {}, { tol: 0.1, yen: 500, note: '合わせ' }); r = byUse(u); op = r.ops.find(o => o.fabId === id4); const inst = app.model.getInstance(u.instId);
  const est = C.estimateModel(app.model, R); const line = est.lines.find(l => (l.marks || []).includes(inst.mark)); const own = C.costParts(app.instanceParts(inst), R);
  out.est = { opYen: op?.yen, opFactor: op?.factor, opAmount: op?.amount, lineFab: line?.cost?.fab, ownFab: own.fab, lineHole: line?.cost?.hole, ownHole: own.hole };
  // 確認: 全部確かめる → 1 つ外す（途中）→ もう一度全部 → 加工を消す（変更あり）
  U.wiConfirm(app, r, true); r = byUse(u); out.c1 = r.st.state; U.wiConfirm(app, r, [r.ops[0].key], false); r = byUse(u); out.c2 = r.st.state;
  U.wiConfirm(app, r, true); r = byUse(u); U.wiRemoveFeature(app, r, id4); r = byUse(u); out.c3 = { state: r.st.state, done: r.st.done, total: r.st.total };
  // 切欠きの縁を替えると、鍵が変わる（確認が外れる）
  const id5 = U.wiAddFeature(app, r, 'rect', face); r = byUse(u); const k1 = r.ops.find(o => o.fabId === id5)?.key; const f5 = r.feats.find(f => f.id === id5); U.wiPatchFeature(app, r, id5, { edge: f5.edge === 's0' ? 's1' : 's0' }); r = byUse(u); const k2 = r.ops.find(o => o.fabId === id5)?.key; out.keys = { k1, k2 };
  // 何も変わらない書き換えは、元に戻す 1 回ぶんを積まない
  const n0 = app.model.undoStack.length; const same = U.wiPatchFeature(app, r, id5, { w: f5.w }); out.noop = { same, grew: app.model.undoStack.length - n0 };
  // 説明の文: 追加の金額は、金額を見られる役割だけ
  const fi = P.faceInfo(P.parseSpec('L-50X50X6'), 600).A; const f = { kind: 'hole', face: 'A', z: 100, s: 25, dia: 12, yen: 200 }; out.desc = { plain: F.describeFab(f, fi), money: F.describeFab(f, fi, { money: true }) };
  // CSV: = で始まるメモは、式として動かないようにする
  U.wiPatchFeature(app, r, id1, { memo: '=1+1' }); r = byUse(u); out.csv = U.workInstTable(app, rows()).flat().filter(c => typeof c === 'string' && c.includes('1+1'));
  // 写すときの位置は 0.01 mm まで保つ
  out.map = FU.mapFeature({ kind: 'hole', face: 'A', z: 100.4, s: 20.5, dia: 12 }, 600, 600, fi, 'same');
  return out; });
log('logic', L);
chk('始端を 100 伸ばした後、始端から 50 の穴が、伸ばした所（始端から 50）に入る。4 本とも同じ形のまま', near(L.ext.L, L.ext.L0 + 100) && near(L.ext.z, 50) && /始端から 50/.test(L.ext.pos) && L.ext.qty === 4);
chk('終端を伸ばした先にも、穴を置ける（元の長さを超えた位置）', near(L.ext2.L, L.ext.L0 + 180) && near(L.ext2.z, L.ext.L0 + 150));
chk('終端を短くした後の面取りは、新しい終端に付く', L.cham.box && near(L.cham.box[2], L.cham.L, 0.11));
chk('終端から 50・3 個・ピッチ 100 は、始端の方へ並ぶ（3 個とも部材の中）。位置は「終端から 50」', L.pat.qty === 3 && near(L.pat.zs[2], L.pat.L - 50, 0.11) && near(L.pat.zs[0], L.pat.L - 250, 0.11) && /終端から 50/.test(L.pat.pos));
chk('けがき・指示に付けた公差の割増と追加の金額が、見積の「加工の詳細」にも入る', L.est.opYen === 500 && L.est.opFactor === 2 && L.est.opAmount >= 500 && L.est.lineFab === L.est.ownFab && L.est.lineHole === L.est.ownHole && L.est.lineFab >= 500);
chk('確認: 1 つ外すと「確認の途中」。全部確かめた後で加工を消すと「変更あり（再確認）」', L.c1 === 'ok' && L.c2 === 'part' && L.c3.state === 'changed' && L.c3.done === L.c3.total);
chk('切欠きの縁を替えると、確認の鍵が変わる', L.keys.k1 && L.keys.k2 && L.keys.k1 !== L.keys.k2);
chk('同じ値を入れ直しても、元に戻す 1 回ぶんを積まない', L.noop.same === 0 && L.noop.grew === 0);
chk('加工の説明の文は、追加の金額を書かない（金額を見られる役割だけが書く）', !/追加 ¥/.test(L.desc.plain) && /追加 ¥200/.test(L.desc.money));
chk('CSV: = で始まるメモは、先頭に \' を付ける', L.csv.length > 0 && L.csv.every(c => !c.startsWith('=')) && L.csv.some(c => c.startsWith("'=")));
chk('加工を写すときの位置は、0.01 mm まで保つ', L.map.z === 100.4 && L.map.s === 20.5);

// ---- 2. 1 本だけ直した後の「元の形に戻す」----
await loadDemo();
const R1 = await page.evaluate(async () => { const U = await import('/js/ui/workInst.js'); const W = await import('/js/bim/workinst.js'); const rows = () => U.workInstData(app);
  let r = rows().find(x => x.piece.qty === 2 && x.ops.some(o => o.type === 'hole' && o.src === 'base')); const uses = r.piece.uses.map(u => ({ ...u })); const o = r.ops.find(q => q.type === 'hole' && q.src === 'base');
  U.wiEditHole(app, r, o, { z: o.z + 5 }); r = rows().find(x => x.piece.uses.some(u => u.instId === uses[0].instId && u.partIndex === uses[0].partIndex)); const e = r.ops.find(q => q.src === 'edit');
  const n = U.wiResetEdit(app, r, e.editId, { scope: 'one', useIdx: 1 }); const left = uses.map(u => W.parsePartEdits(app.model.getInstance(u.instId)).filter(x => x.pi === u.partIndex).length);
  return { qty: r.piece.qty, n, left, rowsNow: rows().length }; });
log('reset1', R1);
chk('「この 1 本だけ」で 2 本めを選んで「元の形に戻す」と、2 本めだけ戻る', R1.qty === 2 && R1.n === 1 && R1.left[0] === 1 && R1.left[1] === 0);

// ---- 3. 画面 ----
await loadDemo();
await page.evaluate(async () => { const U = await import('/js/ui/workInst.js'); window.__wi = U.openWorkInst(app, {}); }); await page.waitForTimeout(500);
const M = '.modal.workinst ';
const beamNo = await page.evaluate(() => __wi.rows().find(r => r.piece.qty === 2 && r.ops.some(o => o.type === 'hole'))?.no);
await page.click(`${M}.wi-item[data-piece="${beamNo}"]`); await page.waitForTimeout(250);
const lay = await page.evaluate(() => { const m = document.querySelector('.modal.workinst'); const b = s => m.querySelector(s).getBoundingClientRect(); const l = b('.wi-list'), c = b('.wi-center'), s = b('.wi-side'), v = b('[data-wi=view]'), t = b('.wi-scroll'); return { order: l.right <= c.left + 1 && c.right <= s.left + 1, viewAboveTable: v.bottom <= t.top + 1, hint: !!m.querySelector('[data-wi=pickhint]'), overview: !!m.querySelector('[data-wi=overview]'), rowTop: m.querySelector('.wi-ops tr[data-op="4"]').getBoundingClientRect().top + m.querySelector('.wi-scroll').scrollTop, tableTop: t.top }; });
await page.click(`${M}.wi-ops tr[data-op="4"] td.no`); await page.waitForTimeout(250);
const lay2 = await page.evaluate(() => { const m = document.querySelector('.modal.workinst'); return { rowTop: m.querySelector('.wi-ops tr[data-op="4"]').getBoundingClientRect().top + m.querySelector('.wi-scroll').scrollTop, tableTop: m.querySelector('.wi-scroll').getBoundingClientRect().top, form: !!m.querySelector('.wi-side [data-wi=form]'), on: m.querySelector('.wi-ops tr.on')?.dataset.op, hot: m.querySelectorAll('[data-wi=view] rect[stroke="#e07a00"]').length, dims: [...m.querySelectorAll('[data-wi=view] text[fill="#e07a00"]')].map(e => e.textContent), price: m.querySelector('[data-wi=price]')?.textContent || '' }; });
log('layout', { lay, lay2 });
chk('3 列の画面: 左に一覧、中に図と表、右に数字の欄。何も選んでいないときは、右に部材のまとめが出る', lay.order && lay.viewAboveTable && lay.hint && lay.overview);
chk('行を選んでも、表と図は動かない（数字の欄は右に出る）', lay2.form && lay2.on === '4' && Math.abs(lay2.rowTop - lay.rowTop) < 1 && Math.abs(lay2.tableTop - lay.tableTop) < 1);
chk('選んだ穴は、図の上で橙の枠が付き、基準からの寸法（長さ方向・幅方向）が出る。右の欄に金額の内訳が出る', lay2.hot >= 1 && lay2.dims.filter(t => /^\d/.test(t)).length >= 2 && /単価 ¥/.test(lay2.price));

// 足す → 位置の欄にフォーカス → 打って Tab → 値が入り、次の欄へ
await page.click(`${M}[data-act=wi-add]`); await page.waitForTimeout(350);
const f0 = await page.evaluate(() => ({ k: document.activeElement?.dataset?.k || '', inSide: !!document.activeElement?.closest?.('.wi-side') }));
await page.keyboard.type('123.4'); await page.keyboard.press('Tab'); await page.waitForTimeout(300);
const f1 = await page.evaluate(() => { const r = __wi.rows().find(x => x.ops.some(o => o.src === 'fab')); const o = r.ops.find(q => q.src === 'fab'); return { k: document.activeElement?.dataset?.k || '', z: o.z, formZ: document.querySelector('.modal.workinst .wi-side [data-k=z]')?.value, on: document.querySelector('.modal.workinst .wi-ops tr.on')?.dataset.src }; });
log('focus', { f0, f1 });
chk('「足す」の後、長さ方向の位置の欄にカーソルが入る', f0.k === 'z' && f0.inSide);
chk('数字を打って Tab: 値が入り、カーソルは次の欄（幅方向の基準）に移る。選んだ加工もそのまま', near(f1.z, 123.4) && f1.formZ === '123.4' && f1.k === 'sRef' && f1.on === 'fab');
// 細部: 寸法の数字は、ほかの穴の上に重ならない。見出し（部材名・状態・直す範囲・3D）は 1 行に収まる
const fine = await page.evaluate(() => { const m = document.querySelector('.modal.workinst'); const svg = m.querySelector('[data-wi=view] svg'); const sel = m.querySelector('.wi-ops tr.on')?.dataset.op; const labs = [...svg.querySelectorAll('text')].filter(t => t.getAttribute('fill') === '#e07a00' && /^[\d.]+$/.test(t.textContent.trim())); const rects = [...svg.querySelectorAll('g[data-no] rect')].filter(e => e.closest('g[data-no]').dataset.no !== sel).map(e => e.getBoundingClientRect()); const hit = labs.filter(t => { const a = t.getBoundingClientRect(); return rects.some(b => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1); }).map(t => t.textContent); const h4 = m.querySelector('.wi-head h4').getBoundingClientRect(), b3 = m.querySelector('[data-act=wi-3d]').getBoundingClientRect(); return { labs: labs.map(t => t.textContent), rects: rects.length, hit, oneLine: Math.abs((h4.top + h4.bottom) / 2 - (b3.top + b3.bottom) / 2) < 12, w: innerWidth }; });
log('fine', fine);
chk('寸法の数字は、ほかの穴の上に重ならない（空いている所へ寄せる）', fine.labs.includes('123.4') && fine.rects >= 5 && fine.hit.length === 0);
chk('見出しは 1 行に収まる（幅 1280 でも「3D で見る」が下の行に落ちない）', fine.oneLine);
// 打った直後に、表の確認の印を押す → 値も入り、印も付く（押したことが消えない）
await page.click(`${M}.wi-side [data-k=dia]`); await page.keyboard.press('Control+A'); await page.keyboard.type('14');
await page.click(`${M}.wi-ops tr[data-op="1"] [data-k=chk]`); await page.waitForTimeout(350);
const c1 = await page.evaluate(() => { const r = __wi.rows().find(x => x.ops.some(o => o.src === 'fab')); const o = r.ops.find(q => q.src === 'fab'); const m = document.querySelector('.modal.workinst'); return { d: o.d, done1: m.querySelector('.wi-ops tr[data-op="1"]').dataset.done, st: r.st.done }; });
log('replay', c1);
chk('数字を打った直後に確認の印を押しても、数字が入り、印も付く', c1.d === 14 && c1.done1 === '1' && c1.st === 1);
// 空にして Tab → 元の値に戻る
await page.click(`${M}.wi-side [data-k=dia]`); await page.keyboard.press('Control+A'); await page.keyboard.press('Delete'); await page.keyboard.press('Tab'); await page.waitForTimeout(250);
const inv = await page.evaluate(() => document.querySelector('.modal.workinst .wi-side [data-k=dia]')?.value);
chk('数字の欄を空にすると、元の値に戻る', inv === '14');
// 元に戻す・やり直す（画面の中のボタン）
await page.click(`${M}[data-act=wi-undo]`); await page.waitForTimeout(300); await page.click(`${M}[data-act=wi-undo]`); await page.waitForTimeout(300);
const un = await page.evaluate(() => { const r = __wi.rows().find(x => x.ops.some(o => o.src === 'fab')); const o = r?.ops.find(q => q.src === 'fab'); const m = document.querySelector('.modal.workinst'); return { d: o?.d, done: r?.st.done, redo: !m.querySelector('[data-act=wi-redo]').disabled, open: !!m }; });
await page.click(`${M}[data-act=wi-redo]`); await page.waitForTimeout(300);
const re = await page.evaluate(() => { const r = __wi.rows().find(x => x.ops.some(o => o.src === 'fab')); return r.ops.find(q => q.src === 'fab').d; });
log('undo', { un, re });
chk('画面の中の「元に戻す」「やり直す」が効く', un.open && un.d === 12 && un.done === 0 && un.redo && re === 14);
// キーボード: 行で ↓、Esc は選ぶのをやめるだけ（画面は閉じない）
await page.evaluate(() => document.querySelector('.modal.workinst .wi-ops tr[data-op="1"]').focus()); await page.keyboard.press('Enter'); await page.waitForTimeout(200); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(250);
const kb = await page.evaluate(() => { const m = document.querySelector('.modal.workinst'); return { on: m.querySelector('.wi-ops tr.on')?.dataset.op, focus: document.activeElement?.dataset?.op || '' }; });
await page.keyboard.press('Escape'); await page.waitForTimeout(250);
const kb2 = await page.evaluate(() => { const m = document.querySelector('.modal.workinst'); return { open: !!m, on: m?.querySelector('.wi-ops tr.on')?.dataset.op || null }; });
log('keys', { kb, kb2 });
chk('表の行は、キーボードで選べる（Enter で選ぶ、↓ で次の行）。Esc は、選ぶのをやめるだけで画面は閉じない', kb.on === '2' && kb.focus === '2' && kb2.open && kb2.on === null);
// 確認して次へ
await page.click(`${M}.wi-ops tr[data-op="1"] td.no`); await page.waitForTimeout(200); await page.click(`${M}[data-act=wi-oknext]`); await page.waitForTimeout(300);
const nx = await page.evaluate(() => { const m = document.querySelector('.modal.workinst'); return { done1: m.querySelector('.wi-ops tr[data-op="1"]').dataset.done, on: m.querySelector('.wi-ops tr.on')?.dataset.op }; });
chk('「確認して次へ」で、その加工に印が付き、次の未確認の加工に移る', nx.done1 === '1' && nx.on === '2');
await page.screenshot({ path: SHOT + '/ux48_side.png' });
// 赤い注意が残っているときの「すべて確認済み」は、確かめてから
const ov = await page.evaluate(async () => { const U = await import('/js/ui/workInst.js'); const r = __wi.rows().find(x => x.ops.some(o => o.src === 'fab')); const f = r.ops.find(q => q.src === 'fab'); const b = r.ops.find(q => q.type === 'hole' && q.src === 'base' && q.face === f.face); U.wiPatchFeature(app, r, f.fabId, { z: b.z + 2, s: b.s }); __wi.redraw(); const r2 = __wi.rows().find(x => x.ops.some(o => o.src === 'fab')); return { bad: r2.warns.filter(w => w.level === 'bad').length }; });
await page.waitForTimeout(200); await page.click(`${M}[data-act=wi-confirm]`); await page.waitForTimeout(300);
const dl = await page.evaluate(() => ({ backs: document.querySelectorAll('.modal-back').length, text: [...document.querySelectorAll('.modal-back')].pop()?.textContent || '' }));
await page.evaluate(() => { const b = [...document.querySelectorAll('.modal-back')].pop(); [...b.querySelectorAll('.modal-foot .btn')].find(x => /やめる/.test(x.textContent))?.click(); }); await page.waitForTimeout(250);
const st1 = await page.evaluate(() => document.querySelector('.modal.workinst [data-wi=state]')?.textContent || '');
await page.click(`${M}[data-act=wi-confirm]`); await page.waitForTimeout(300); await page.evaluate(() => { const b = [...document.querySelectorAll('.modal-back')].pop(); [...b.querySelectorAll('.modal-foot .btn')].find(x => /確認済みにする/.test(x.textContent))?.click(); }); await page.waitForTimeout(300);
const st2 = await page.evaluate(() => ({ t: document.querySelector('.modal.workinst [data-wi=state]')?.textContent || '', warnBox: document.querySelectorAll('.modal.workinst .wi-ops .w.bad').length }));
log('confirm', { ov, dl, st1, st2 });
chk('赤い注意が残っているときは、「すべて確認済み」の前に確かめる。やめると付かない。進めると付く', ov.bad >= 1 && dl.backs === 2 && /気を付ける点（赤）/.test(dl.text) && !/確認済み/.test(st1) && /確認済み/.test(st2.t) && st2.warnBox >= 1);
// 3D で見る: 画面を隠して、戻るボタンを出す。Esc で戻る（閉じない）
await page.click(`${M}[data-act=wi-3d]`); await page.waitForTimeout(400);
const pk = await page.evaluate(() => ({ hidden: getComputedStyle(document.querySelector('.modal.workinst').closest('.modal-back')).display === 'none', chip: document.querySelector('.wi-peek')?.textContent || '', iso: !!app.viewer?.isolated || !!app.isolated }));
await page.screenshot({ path: SHOT + '/ux48_3d.png' });
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
const pk2 = await page.evaluate(() => ({ shown: getComputedStyle(document.querySelector('.modal.workinst')?.closest('.modal-back') || document.body).display !== 'none' && !!document.querySelector('.modal.workinst'), chip: !!document.querySelector('.wi-peek') }));
log('peek', { pk, pk2 });
chk('「3D で見る」は、この画面を隠して 3D を見せる。「加工指示に戻る」か Esc で戻る', pk.hidden && /加工指示に戻る/.test(pk.chip) && pk2.shown && !pk2.chip);
// 板の図: 文字が読める大きさ
const plateNo = await page.evaluate(() => __wi.rows().find(r => r.piece.pt.kind === 'plate')?.no);
if (plateNo) { await page.click(`${M}.wi-item[data-piece="${plateNo}"]`); await page.waitForTimeout(300); }
const pl = await page.evaluate(() => { const m = document.querySelector('.modal.workinst'); const ts = [...m.querySelectorAll('[data-wi=view] text')].map(e => e.getBoundingClientRect().height); const v = m.querySelector('[data-wi=view] svg').getBoundingClientRect(); return { min: Math.min(...ts), h: v.height, n: ts.length }; });
log('plate', pl); await page.screenshot({ path: SHOT + '/ux48_plate.png' });
chk('板の図でも、文字と番号が読める大きさで出る', !plateNo || (pl.n > 3 && pl.min >= 7.5 && pl.h <= 300));
// 絞り込み: 0 件のカードは押せない。「未確認」で絞っても、開いている部品は残る
const fl = await page.evaluate(() => { const m = document.querySelector('.modal.workinst'); const c = k => m.querySelector(`.wi-card[data-card=${k}]`); return { changedDisabled: c('changed').disabled, n0: m.querySelectorAll('.wi-item').length }; });
await page.click(`${M}.wi-card[data-card=open]`); await page.waitForTimeout(250);
const fl2 = await page.evaluate(() => { const m = document.querySelector('.modal.workinst'); return { n: m.querySelectorAll('.wi-item').length, on: !!m.querySelector('.wi-item.on'), pressed: m.querySelector('.wi-card[data-card=open]').getAttribute('aria-pressed') }; });
await page.click(`${M}.wi-card[data-card=open]`); await page.waitForTimeout(200);
log('filter', { fl, fl2 });
chk('絞り込みのカード: 0 件のものは押せない。絞った後も、選んでいる部品が一覧にある', fl.changedDisabled && fl2.on && fl2.pressed === 'true' && fl2.n <= fl.n0);
// 幅のせまい画面: 横にはみ出さない
const vp = page.viewportSize(); await page.setViewportSize({ width: 860, height: 700 }); await page.waitForTimeout(300);
const nr = await page.evaluate(() => { const m = document.querySelector('.modal.workinst'); const b = m.querySelector('.modal-body'); return { over: b.scrollWidth - b.clientWidth, flex: getComputedStyle(m.querySelector('.wi-wrap')).display, w: m.getBoundingClientRect().width, vw: innerWidth }; });
await page.screenshot({ path: SHOT + '/ux48_narrow.png' }); await page.setViewportSize(vp); await page.waitForTimeout(200);
log('narrow', nr);
chk('幅 860 px でも、横にはみ出さない（縦に並べ直す）', nr.over <= 1 && nr.flex === 'flex' && nr.w <= nr.vw);
// 書き出し: 図の縦横の比がゆがまない。見出しは、図と同じページに置く
const pd = await page.evaluate(async () => { const U = await import('/js/ui/workInst.js'); const Pm = await import('/js/bim/piece.js'); const rows = U.workInstData(app); const doc = await U.workInstDoc(app, rows); const out = { heads: 0, needs: 0, imgs: [] };
  const size = d => new Promise(res => { const im = new Image(); im.onload = () => res([im.naturalWidth, im.naturalHeight]); im.src = d; });
  let i = 0; for (const s of doc.sections) { if (s.heading && /^P-/.test(s.heading)) { out.heads++; if (s.need > 60) out.needs++; } if (s.image) { const [w, h] = await size(s.image.dataUrl); const r = rows[i++]; const ratio = U.svgRatio(U.opsSvg(Pm.pieceModel(r.piece), r.ops)); out.imgs.push({ no: r.no, png: Math.round(h / w * 1000) / 1000, svg: Math.round(ratio * 1000) / 1000, w: Math.round(s.image.w), hgt: Math.round(s.image.w * h / w) }); } }
  return out; });
log('pdfdoc', pd);
chk('PDF: 図は、元の縦横の比のまま入る（高さは 230 pt まで）。部品ごとの見出しは、図・表の先頭と同じページに置く', pd.heads >= 5 && pd.needs === pd.heads && pd.imgs.length === pd.heads && pd.imgs.every(x => Math.abs(x.png - x.svg) < 0.01 && x.hgt <= 232 && x.w <= 700));
await closeAll();

// ---- 4. 役割: 工場は、追加の金額を見ない ----
const role = await page.evaluate(async () => { const S = await import('/js/core/store.js'); const FU = await import('/js/ui/fab.js'); const U = await import('/js/ui/workInst.js'); const me = app.user(); const out = {};
  const r = U.workInstData(app).find(x => x.ops.some(o => o.src === 'fab')); const f = r.ops.find(q => q.src === 'fab'); U.wiPatchFeature(app, r, f.fabId, { yen: 300 }); const inst = () => app.model.getInstance(r.piece.uses[0].instId);
  const secA = JSON.stringify(await FU.fabSections(app, inst())); const c = (S.DEMO_USERS || []).find(u => u.org === 'C'); await app.switchUser(c); await new Promise(r => setTimeout(r, 300)); const secC = JSON.stringify(await FU.fabSections(app, inst())); out.cLen = secC.length;
  const dlg = U.openWorkInst(app, {}); await new Promise(r => setTimeout(r, 300)); const m = document.querySelector('.modal.workinst'); out.cMoney = /¥/.test(m.textContent); out.cUndo = !!m.querySelector('[data-act=wi-undo]'); out.cCheck = !m.querySelector('.wi-ops [data-k=chk]').disabled; dlg.close();
  const back = (S.DEMO_USERS || []).find(u => u.org === 'A' && u.name === me.name) || (S.DEMO_USERS || []).find(u => u.org === 'A'); await app.switchUser(back); await new Promise(r => setTimeout(r, 300));
  out.a = /追加 ¥300/.test(secA); out.c = /追加 ¥/.test(secC); return out; });
log('role', role);
chk('工場の役割: 加工の詳細の書き出しにも、加工指示の画面にも、金額（追加の金額）が出ない。確認の印は付けられる', role.a && !role.c && role.cLen > 50 && !role.cMoney && !role.cUndo && role.cCheck);

// ---- 5. 長い鋼材: 拡大と、PDF の図を何段かに分ける ----
await page.evaluate(() => app.startSample(() => app.loadPumpUnit())); await toApp(); await page.waitForTimeout(1200);
const pump = await page.evaluate(async () => { const U = await import('/js/ui/workInst.js'); const P = await import('/js/geo/profiles.js'); let rows = U.workInstData(app); let r = rows.slice().sort((a, b) => b.piece.length - a.piece.length)[0]; const u = { ...r.piece.uses[0] }; const face = P.holeFaces(P.parseSpec(r.piece.pt.spec))[0];
  const id = U.wiAddFeature(app, r, 'hole', face, {}, { n: 3, pitch: 60 }); rows = U.workInstData(app); r = rows.find(x => x.piece.uses.some(q => q.instId === u.instId && q.partIndex === u.partIndex));
  const doc = await U.workInstDoc(app, rows, { only: [r.no] }); window.__wi = U.openWorkInst(app, { no: r.no }); return { no: r.no, L: r.piece.length, imgs: doc.sections.filter(s => s.image).length, opNo: r.ops.find(o => o.fabId === id)?.no }; });
await page.waitForTimeout(400); await page.click(`${M}.wi-ops tr[data-op="${pump.opNo}"] td.no`); await page.waitForTimeout(250);
const z0 = await page.evaluate(() => { const s = document.querySelector('.modal.workinst [data-wi=view] svg'); return { vb: s.getAttribute('viewBox').split(' ').map(Number), btn: !!document.querySelector('.modal.workinst [data-act=wi-zoom]') }; });
await page.click(`${M}[data-act=wi-zoom]`); await page.waitForTimeout(300);
const z1 = await page.evaluate(() => { const m = document.querySelector('.modal.workinst'); const s = m.querySelector('[data-wi=view] svg'); const holes = [...s.querySelectorAll('rect[stroke="#e07a00"]')].map(e => e.getBoundingClientRect().width); return { vb: s.getAttribute('viewBox').split(' ').map(Number), text: s.textContent, pressed: m.querySelector('[data-act=wi-zoom]').getAttribute('aria-pressed'), holes }; });
await page.screenshot({ path: SHOT + '/ux48_zoom.png' });
log('zoom', { pump, z0: z0.vb, z1: z1.vb, holes: z1.holes });
chk('長い鋼材（3 m 以上）: 「選んだ所を拡大」で、選んだ穴のまわりだけを大きく描く（並べた 3 個とも入る）', pump.L > 3000 && z0.btn && z0.vb[2] > 3000 && z1.vb[2] < 1200 && /を拡大/.test(z1.text) && z1.pressed === 'true' && z1.holes.length === 3 && Math.min(...z1.holes) >= 8);
chk('長い鋼材の PDF は、図を何段かに分ける（穴が見える大きさ）', pump.imgs >= 2);
await closeAll();
log('errors', errs);
chk('ページのエラーが出ていない', errs.length === 0);
