// つなぎ目の処理: 鋼材どうしの食い込み・すき間を見つける、突き付け・切欠き・相手を欠く・留め、溶接の線の引き直し、画面、3D・重さ・見積・単品図・定尺への反映
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const v2 = await page.evaluate(() => !!app.shell);
const SHOT = process.env.SHOT_DIR || '/tmp';
const toApp = async () => { if (v2) await page.evaluate(() => { const sh = app.shell; if (sh.view !== 'app') sh.showView('app'); sh.maxStep = Math.max(sh.maxStep, 5); sh.goStep(4); }); await page.waitForTimeout(300); };
const closeAll = async () => { for (let i = 0; i < 6; i++) { const n = await page.evaluate(() => { const b = [...document.querySelectorAll('.modal-back .modal-head .icon-btn')].pop(); if (b) b.click(); return document.querySelectorAll('.modal-back').length; }); if (!n) break; await page.waitForTimeout(80); } };
const cap = async sel => { const r = await page.evaluate(async s => { globalThis.__anglexCapture = []; document.querySelector(s).click(); for (let i = 0; i < 300 && !globalThis.__anglexCapture.length; i++) await new Promise(r => setTimeout(r, 100)); const c = globalThis.__anglexCapture[0]; globalThis.__anglexCapture = null; if (!c) return null; const t = typeof c.blob === 'string' ? c.blob : await c.blob.text(); return { name: c.name, text: t }; }, sel); return r || { name: '', text: '' }; };

// ---------- 計算だけ（作り物の 2 本） ----------
const pure = await page.evaluate(async () => {
  const B = await import('/js/bim/jointprep.js'); const F = await import('/js/bim/families.js'); const place = F.place;
  const A = (extra = {}) => ({ kind: 'member', name: 'A', spec: 'L-50x50x6', length: 500, holes: [{ face: 'A', z: 100, s: 25, d: 12 }], pl: place([0, 0, 0], [0, 0, 1], [1, 0, 0]), ...extra });
  const Bm = (z, extra = {}) => ({ kind: 'member', name: 'B', spec: 'L-50x50x6', length: 300, holes: [], pl: place([-100, 0, z], [1, 0, 0], [0, 0, -1]), ...extra });
  const one = (parts, ops) => { const J = B.detectEndJoints(parts); const j = J.find(q => q.a === 0); const rep = ops ? B.applyJointOps(parts, ops) : []; return { n: J.length, j: j && { end: j.end, b: j.b, state: j.state, depth: j.depth, gap: j.gap, angle: j.angle, miter: j.canMiter }, rep, a: { L: parts[0].length, pos: parts[0].pl.pos, cuts: parts[0].cuts || null, notches: (parts[0].notches || []).map(n => [n.face, n.pts]), hz: parts[0].holes[0]?.z }, b: { L: parts[1].length, pos: parts[1].pl.pos, cuts: parts[1].cuts || null, notches: (parts[1].notches || []).map(n => [n.face, n.pts]), holes: parts[1].holes.length } }; };
  const op = (mode, clear = 0, end = 'e') => JSON.stringify([{ a: 0, end, b: 1, mode, clear }]);
  const clash = one([A(), Bm(530)]); const butt = one([A(), Bm(530)], op('butt')); const butt2 = one([A(), Bm(530)], op('butt', 2)); const cope = one([A(), Bm(530)], op('cope')); const copeB = one([A(), Bm(530)], op('copeB')); const keep = one([A(), Bm(530)], op('keep'));
  const gap = one([A(), Bm(555)]); const gapButt = one([A(), Bm(555)], op('butt')); const far = one([A(), Bm(600)]);
  // 角: A の終端が B の下の面に当たり、B の始端は A の外の面とそろう
  const corner = () => [A(), { kind: 'member', name: 'B', spec: 'L-50x50x6', length: 300, holes: [], pl: place([0, 0, 550], [1, 0, 0], [0, 0, -1]) }]; const c0 = one(corner()); const miter = one(corner(), op('miter'));
  // 始端の側: 部材の原点が動いても、穴の位置（空間の中）は動かない
  const sParts = () => [A(), { kind: 'member', name: 'B', spec: 'L-50x50x6', length: 300, holes: [], pl: place([-100, 0, 20], [1, 0, 0], [0, 0, -1]) }]; const s0 = one(sParts()); const sButt = one(sParts(), op('butt', 0, 's'));
  // 斜め切りの入っている端は見ない。並んで走る部材は見ない
  const cutEnd = one([A({ cuts: { e: { kx: 1, ky: 0 } } }), Bm(530)]); const para = B.detectEndJoints([A(), { kind: 'member', name: 'B', spec: 'L-50x50x6', length: 500, holes: [], pl: place([3, 3, 0], [0, 0, 1], [1, 0, 0]) }]).length;
  // 溶接の線: A の終端に付いている溶接（2 本で 200 mm）は、処理のあとの形から引き直す。付いていない所には足さない。端にない溶接は動かさない
  const W = z => [{ kind: 'weld', weldType: 'fillet', size: 6, length: 100, from: [0, 0, z], to: [50, 0, z], n1: [0, -1, 0], n2: [0, 0, -1], group: 'g', allAround: true }, { kind: 'weld', weldType: 'fillet', size: 6, length: 100, from: [0, 50, z], to: [0, 0, z], n1: [-1, 0, 0], n2: [0, 0, -1], group: 'g', allAround: true }];
  const wOne = (parts, ops) => { const rep = B.applyJointOps(parts, ops); const w = parts.filter(p => p.kind === 'weld'); return { rep: rep[0], n: parts.length, kinds: parts.map(p => p.kind).join(), w: w.map(p => ({ len: p.length, z: [p.from[2], p.to[2]], joint: !!p.joint, g: p.group, size: p.size })), sum: Math.round(w.reduce((s, p) => s + p.length, 0) * 10) / 10 }; };
  const wButt = wOne([A(), Bm(530), ...W(500)], op('butt')); const wButt2 = wOne([A(), Bm(530), ...W(500)], op('butt', 2)); const wNone = wOne([A(), Bm(530)], op('butt')); const wCope = wOne([A(), Bm(530), ...W(500)], op('cope')); const wFar = wOne([A(), Bm(530), ...W(250)], op('butt')); const wKeep = wOne([A(), Bm(530), ...W(500)], op('keep'));
  const wMiter = wOne([...corner(), ...W(500), { kind: 'weld', weldType: 'fillet', size: 6, length: 100, from: [0, 0, 550], to: [0, 0, 500], n1: [0, -1, 0], n2: [1, 0, 0], group: 'g', allAround: true }, { kind: 'weld', weldType: 'fillet', size: 6, length: 100, from: [0, 0, 550], to: [0, 50, 550], n1: [0, 0, 1], n2: [1, 0, 0], group: 'g', allAround: true }], op('miter'));
  const bad = B.parseJointOps('[{"a":0,"end":"x","b":1,"mode":"butt"},{"a":0,"end":"e","b":1,"mode":"zzz"},{"a":0,"end":"e","b":1,"mode":"cope","clear":99}]');
  return { clash, butt, butt2, cope, copeB, keep, gap, gapButt, far: far.n, c0, miter, s0, sButt, cutEnd: cutEnd.n, para, bad, modes: Object.keys(B.JOINT_MODES), wButt, wButt2, wNone, wCope, wFar, wKeep, wMiter, wMin: [B.weldMinLength(6), B.weldMinLength(3), B.weldMinLength(9)] };
});
log('pure', pure);
chk('食い込みを見つける: A の終端が B に 20 mm 入っている（直角）', pure.clash.j && pure.clash.j.state === 'clash' && pure.clash.j.depth === 20 && pure.clash.j.end === 'e' && pure.clash.j.angle === 90);
chk('突き付け: 相手の面で切り、長さが 500 → 480 mm になる（すき間 2 mm なら 478）', pure.butt.rep[0]?.ok && pure.butt.a.L === 480 && pure.butt.rep[0].dL === -20 && pure.butt2.a.L === 478 && !pure.butt.a.cuts && pure.butt.b.L === 300);
chk('切欠き: 長さは 500 のまま、A の板に切欠きが入る（相手は変わらない）', pure.cope.rep[0]?.ok && pure.cope.a.L === 500 && pure.cope.a.notches.length >= 1 && pure.cope.b.notches.length === 0 && pure.cope.a.notches.some(n => n[1].some(p => Math.abs(p[0] - 480) < 0.11)));
chk('相手を欠く: A は変わらず、B の板に切欠きが入る', pure.copeB.rep[0]?.ok && pure.copeB.a.L === 500 && pure.copeB.a.notches.length === 0 && (pure.copeB.b.notches.length + pure.copeB.b.holes) >= 1 && pure.copeB.b.L === 300);
chk('そのまま: 形は変わらない', pure.keep.rep.length === 0 && pure.keep.a.L === 500 && pure.keep.a.notches.length === 0);
chk('すき間を見つける: 5 mm 空いている → 突き付けで 505 mm に伸びる。30 mm を超えて離れていれば対象外', pure.gap.j?.state === 'gap' && pure.gap.j.gap === 5 && pure.gapButt.a.L === 505 && pure.gapButt.rep[0].dL === 5 && pure.far === 0);
chk('角（突き付け）: 当たっている状態で、留めにできると分かる', pure.c0.j?.state === 'butt' && pure.c0.j.miter === true);
chk('留め: A は 550 mm に伸びて 45°、B の始端も 45°（2 本の切り口が同じ面）', pure.miter.rep[0]?.ok && pure.miter.a.L === 550 && Math.abs(Math.abs(pure.miter.a.cuts.e.kx) - 1) < 1e-6 && pure.miter.b.L === 300 && Math.abs(Math.abs(pure.miter.b.cuts.s.kx) - 1) < 1e-6);
chk('始端を切ると原点が動くが、穴の位置は空間の中で動かない（穴 z 100 → 80、原点 +20）', pure.s0.j?.state === 'clash' && pure.s0.j.end === 's' && pure.sButt.a.L === 480 && Math.abs(pure.sButt.a.pos[2] - 20) < 1e-6 && pure.sButt.a.hz === 80);
chk('斜め切りの入っている端と、並んで走る部材は、つなぎ目に数えない', pure.cutEnd === 0 && pure.para === 0);
log('weld', { butt: pure.wButt, cope: pure.wCope, miter: pure.wMiter, far: pure.wFar });
chk('溶接の線（突き付け）: 端に付いていた溶接 200 mm が、切った端（z 480）で相手に当たっている線 106 mm に引き直される', pure.wButt.rep.weld?.from === 200 && pure.wButt.rep.weld.to === 106 && pure.wButt.sum === 106 && pure.wButt.w.length === 4 && pure.wButt.w.every(w => w.joint && w.g === 'g' && w.size === 6 && Math.abs(w.z[0] - 480) < 0.01 && Math.abs(w.z[1] - 480) < 0.01) && /溶接の線 200 → 106 mm/.test(pure.wButt.rep.text));
chk('溶接の線: 部品の番号は変わらない（古い溶接の場所に上書きし、増えた分は末尾に足す）', pure.wButt.kinds === 'member,member,weld,weld,weld,weld' && pure.wButt.n === 6);
chk('溶接の線: すき間 2 mm を空けても、切った端（z 478）で同じ長さを数える', pure.wButt2.rep.weld?.to === 106 && pure.wButt2.w.every(w => Math.abs(w.z[0] - 478) < 0.01));
chk('溶接の線（切欠き）: 欠いた縁（50 mm）が溶接の線になる。線の数は元のまま（2 本に分ける）', pure.wCope.rep.weld?.from === 200 && pure.wCope.rep.weld.to === 50 && pure.wCope.w.length === 2 && pure.wCope.n === 4 && pure.wCope.w.every(w => w.joint && Math.abs(w.z[0] - 480) < 0.01));
chk('溶接の線（留め）: 2 本の端に付いていた溶接（400 mm）が、1 本の継ぎ目にまとまる', pure.wMiter.rep.weld?.from === 400 && pure.wMiter.rep.weld.to < 400 && pure.wMiter.rep.weld.to > 20 && pure.wMiter.w.length >= 4 && pure.wMiter.w.every(w => w.joint));
chk('溶接の線: その端に溶接が付いていなければ足さない。端にない溶接と「そのまま」は動かさない', !pure.wNone.rep.weld && pure.wNone.n === 2 && !pure.wFar.rep.weld && pure.wFar.sum === 200 && pure.wFar.w.every(w => !w.joint && w.z[0] === 250) && pure.wKeep.sum === 200 && pure.wKeep.w.every(w => !w.joint));
chk('溶接できる長さが目安（脚長の 10 倍・40 mm）より短いと、注意が出る', pure.wMin.join() === '60,40,90' && pure.wCope.rep.weld.short === true && (pure.wCope.rep.warn || []).some(x => /溶接できる長さが 50 mm と短い/.test(x)) && !pure.wButt.rep.weld.short);
chk('処理の指定は、形式の合うものだけ読む（すき間は 20 mm まで）', pure.bad.length === 1 && pure.bad[0].mode === 'cope' && pure.bad[0].clear === 20 && pure.modes.join() === 'keep,butt,cope,copeB,miter');

// ---------- ポンプユニット架台（配管受けの角に食い込みがある） ----------
await page.evaluate(async () => { await app.startSample(() => app.loadPumpUnit()); }); await page.waitForTimeout(1500); await toApp();
const pu = await page.evaluate(async () => {
  const U = await import('/js/ui/jointPrep.js'); const T = await import('/js/ui/strength.js'); const C = await import('/js/bim/cost.js'); const P = await import('/js/ui/pieceDrawing.js'); const K = await import('/js/ui/stock.js'); const PM = await import('/js/bim/piece.js');
  const I = () => app.model.instances[0]; const lens = () => app.instanceParts(I()).filter(p => /配管受け (脚|横材)/.test(p.name)).map(p => p.length); const mass = () => C.estimateModel(app.model).totalMass; const exMass = () => { let m = 0; for (const pt of app.model.explodeParts()) if (pt.kind === 'member' && pt.length) m += pt.length; return Math.round(m); };
  const wl = () => { const w = app.instanceParts(I()).filter(p => p.kind === 'weld'); return { n: w.length, L: Math.round(w.reduce((s, p) => s + p.length, 0) * 10) / 10, yen: C.estimateModel(app.model).lines[0].cost.weld }; }; const wchk = () => { const c = T.strengthOf(app, I()).connections.filter(x => x.kind === 'weld' && /配管受け/.test(x.part)); return { n: c.length, max: Math.max(0, ...c.map(x => x.ratio)), fin: c.every(x => Number.isFinite(x.ratio)) }; }; const w0 = wl(), wc0 = wchk();
  const rows0 = U.jointPrepData(app); const s0 = U.jointPrepSummary(rows0); const m0 = mass(), x0 = exMass(), st0 = T.strengthOf(app, I()).ratio, len0 = lens(), pc0 = P.piecesOf(app).length, u0 = app.model.undoStack.length;
  // 1 か所だけ突き付けにする
  const r1 = rows0.find(r => r.state === 'clash'); U.setJointOp(app, r1, 'butt', 0); const rows1 = U.jointPrepData(app); const a1 = rows1.find(r => r.key === r1.key); const rev = rows1.find(r => r.a === r1.b && r.b === r1.a); const ops1 = JSON.parse(I().params.jointOps); const L1 = app.instanceParts(I())[r1.a].length, L1raw = app.instanceParts(I(), { jointOps: '' })[r1.a].length; const u1 = app.model.undoStack.length;
  app.model.undo(); app.afterReload?.(); await new Promise(r => setTimeout(r, 200)); const back1 = !I().params.jointOps && U.jointPrepSummary(U.jointPrepData(app)).clash === s0.clash;
  // まとめて突き付け
  const nB = U.setJointOpsBulk(app, U.jointPrepData(app), 'butt', 0); const rowsB = U.jointPrepData(app); const sB = U.jointPrepSummary(rowsB); const mB = mass(), xB = exMass(), stB = T.strengthOf(app, I()).ratio, lenB = lens(), uB = app.model.undoStack.length; const pcs = P.piecesOf(app); const stock = K.stockData(app); const stockLens = stock.pieces ? stock.pieces.map(p => p.len) : (stock.plan?.groups || []).flatMap(g => g.lens || []);
  const g = app.groups.get(I().id); let meshes = 0, beads = 0; g.traverse(o => { if (o.isMesh) meshes++; if (o.userData?.part?.kind === 'weld') beads++; });
  // 溶接の線: 引き直したあと
  const wB = wl(), wcB = wchk(); const rawP = app.instanceParts(I(), { jointOps: '' }), aftP = app.instanceParts(I()); const opsB = JSON.parse(I().params.jointOps); const news = aftP.filter(p => p.kind === 'weld' && p.joint); const bars = aftP.filter(p => /配管受け 横材/.test(p.name || ''));
  const weldB = { w: wB, chk: wcB, news: news.length, lens: [...new Set(news.map(p => p.length))].sort((a, b) => a - b), onEnd: news.every(w => bars.some(b => [b.pl.pos[0], b.pl.pos[0] + b.length].some(x => Math.abs(w.from[0] - x) < 0.01 && Math.abs(w.to[0] - x) < 0.01))), idx: rawP.every((p, i) => aftP[i].kind === p.kind && aftP[i].name === p.name), added: aftP.length - rawP.length, onBars: opsB.every(o => /横材/.test(rawP[o.a].name)), texts: rowsB.filter(r => r.op).map(r => r.text), beads };
  app.model.undo(); app.afterReload?.(); await new Promise(r => setTimeout(r, 200)); const backB = !I().params.jointOps && JSON.stringify(lens()) === JSON.stringify(len0); const wU = wl();
  // まとめて切欠き（すき間 1 mm）
  const nC = U.setJointOpsBulk(app, U.jointPrepData(app), 'cope', 1); const rowsC = U.jointPrepData(app); const sC = U.jointPrepSummary(rowsC); const mC = mass(), lenC = lens(), wC = wl(); const coped = app.instanceParts(I()).filter(p => (p.notches || []).some(n => n.joint)); const pm = PM.pieceModel(P.piecesOf(app).find(p => (p.pt.notches || []).some(n => n.joint))); const ser = JSON.stringify(app.model.serialize()).includes('jointOps');
  // そのまま（確認済み）にする → 外す
  const rk = rowsC.find(r => r.op); U.setJointOp(app, rk, 'keep'); const sK = U.jointPrepSummary(U.jointPrepData(app)); const nClr = U.clearJointOps(app, U.jointPrepData(app)); const sZ = U.jointPrepSummary(U.jointPrepData(app));
  return { s0, n0: rows0.length, one: { op: ops1, status: a1.status, text: a1.text, dL: L1 - L1raw, depth: r1.depth, rev: rev ? [rev.status, rev.text] : null, undo: u1 - u0, back1 }, bulk: { n: nB, s: sB, dm: mB - m0, dx: xB - x0, st0, stB, len0: [...new Set(len0)], lenB: [...new Set(lenB)].sort(), undo: uB - u0, pcs: pcs.length, pc0, has294: pcs.some(p => Math.abs(p.length - 294) < 0.1), stock294: stockLens.some(l => Math.abs(l - 294) < 0.6), meshes, backB, w0, wc0, weld: weldB, wU }, cope: { n: nC, w: wC, s: sC, dm: mC - m0, same: JSON.stringify(lenC) === JSON.stringify(len0), coped: coped.length, notchView: pm.allViews.some(v => v.notches > 0), notes: pm.notes.filter(n => /取り合い/.test(n)).length, ser }, keep: sK.keep, clr: nClr, sZ };
});
log('pump', pu);
chk('ポンプユニット架台: 配管受けの角の食い込み 16 か所を見つける（すき間 0、突き付け 103。桁は柱のウェブに当たる）', pu.s0.clash === 16 && pu.s0.gap === 0 && pu.s0.butt === 103 && pu.n0 === 119);
chk('1 か所を突き付けにする: 金具に処理が 1 つ入り、その部材が食い込みの分だけ短くなる', pu.one.op.length === 1 && pu.one.op[0].mode === 'butt' && pu.one.status === 'done' && Math.abs(pu.one.dL + pu.one.depth) < 0.11 && /相手の面で切る/.test(pu.one.text));
chk('脚を切る突き付けは、溶接できる長さが 18 mm しか残らないと「結果」に出る', /溶接の線 200 → 18 mm/.test(pu.one.text) && /溶接できる長さが 18 mm と短い/.test(pu.one.text));
chk('同じ角の逆向きの食い込みは「相手の側の処理で解消」と出る', pu.one.rev && pu.one.rev[0] === 'done' && /解消/.test(pu.one.rev[1]));
chk('処理は「元に戻す」1 回で戻る', pu.one.undo === 1 && pu.one.back1);
chk('まとめて突き付け: 8 か所に処理が入り、未処理の食い込みが 0 になる（同じ角は片方だけ切る）', pu.bulk.n === 8 && pu.bulk.s.clash === 0 && pu.bulk.s.done === 8 && pu.bulk.s.solved === 16);
chk('同じ角では、溶接できる長さが長く残るほう（横材）を切る', pu.bulk.weld.onBars && pu.bulk.weld.texts.length === 8 && pu.bulk.weld.texts.every(t => /溶接の線 200 → 138 mm/.test(t) && !/短い/.test(t)));
chk('溶接の線が引き直される: 8 か所で のべ 1,600 → 1,104 mm。線は切った端の面の上にある', pu.bulk.s.weldN === 8 && pu.bulk.s.weldFrom === 1600 && pu.bulk.s.weldTo === 1104 && pu.bulk.s.weldShort === 0 && pu.bulk.weld.news === 32 && pu.bulk.weld.lens.join() === '6,44' && pu.bulk.weld.onEnd);
chk('溶接の数と長さ・見積の溶接の費用が変わる（222 本 39,188 mm → 238 本 38,692 mm。496 mm 分の費用が減る）', pu.bulk.w0.n === 222 && pu.bulk.w0.L === 39188 && pu.bulk.weld.w.n === 238 && pu.bulk.weld.w.L === 38692 && Math.abs((pu.bulk.w0.yen - pu.bulk.weld.w.yen) - 496 / 100 * 300) < 1);
chk('部品の番号は変わらない（増えた溶接 16 本は末尾）。3D にも同じ数の溶接が出る', pu.bulk.weld.idx && pu.bulk.weld.added === 16 && pu.bulk.weld.beads === 238);
chk('強度計算の溶接の検定は、引き直した線で計算される（配管受けの溶接。検定比は有限で 1 未満）', pu.bulk.wc0.n >= 4 && pu.bulk.weld.chk.n >= 4 && pu.bulk.weld.chk.fin && pu.bulk.weld.chk.max < 1 && pu.bulk.weld.chk.max > 0);
chk('まとめた処理も「元に戻す」1 回で全部戻る（溶接の線も元の 222 本 39,188 mm）', pu.bulk.undo === 1 && pu.bulk.backB && pu.bulk.wU.n === 222 && pu.bulk.wU.L === 39188 && pu.bulk.wU.yen === pu.bulk.w0.yen);
chk('突き付けで長さが変わる（横材 350 → 294 mm）。見積の重さと数量の拾いも減る', pu.bulk.lenB.join() === '294,350' && pu.bulk.dm < -0.5 && pu.bulk.dm > -2 && pu.bulk.dx < 0);
chk('単品図と定尺の拾いに、切ったあとの長さ（294 mm）が出る', pu.bulk.has294 && pu.bulk.stock294 && pu.bulk.pcs > pu.bulk.pc0);
chk('強度計算は、処理を入れても変わらない（骨組みのつながりは保たれる）', Math.abs(pu.bulk.st0 - pu.bulk.stB) < 0.02 && pu.bulk.meshes > 50);
chk('まとめて切欠き: 長さは変わらず、切欠きの入った部材ができる。重さは少し減る', pu.cope.n === 8 && pu.cope.s.clash === 0 && pu.cope.same && pu.cope.coped >= 8 && pu.cope.dm < 0 && pu.cope.dm > -0.5);
chk('切欠きでも溶接の線が引き直される（欠いた縁の長さ。8 か所）', pu.cope.s.weldN === 8 && pu.cope.s.weldFrom === 1600 && pu.cope.s.weldTo > 0 && pu.cope.s.weldTo < 1600 && Math.abs(pu.cope.w.L - (39188 - 1600 + pu.cope.s.weldTo)) < 0.5);
chk('切欠きは単品図の面と注記に出る。保存データにも入る', pu.cope.notchView && pu.cope.notes >= 1 && pu.cope.ser);
chk('「そのまま（確認済み）」にできる。「処理をすべて外す」で元の 16 か所に戻る', pu.keep === 1 && pu.clr === 1 && pu.sZ.clash === 16 && pu.sZ.done === 0);

// ---------- 画面 ----------
await page.evaluate(() => app.runMake('joint')); await page.waitForTimeout(500);
const ui1 = await page.evaluate(() => { const m = document.querySelector('.modal.jointprep'); if (!m) return null; const q = s => m.querySelector(s); return { rows: m.querySelectorAll('table.jp-t tbody tr[data-key]').length, cards: Object.fromEntries([...m.querySelectorAll('.jp-card')].map(c => [c.dataset.card, c.querySelector('.v').textContent])), opts: [...q('tr[data-key] select[data-jp=mode]').options].map(o => o.value), info: q('[data-jp=info]').textContent, btns: ['jp-all-butt', 'jp-all-cope', 'jp-clear', 'jp-csv'].map(a => !!q(`[data-act=${a}]`)), fit: m.getBoundingClientRect().right <= innerWidth + 1 }; });
log('ui1', ui1);
chk('製作の資料 →「つなぎ目の処理」で画面が開き、食い込みの 16 行が並ぶ', ui1 && ui1.rows === 16 && ui1.cards.clash === '16' && ui1.cards.butt === '103' && /119 か所のうち 16 か所/.test(ui1.info) && ui1.fit);
chk('行ごとに、突き付け・切欠き・相手を欠く・そのまま を選べる', ui1.opts.includes('butt') && ui1.opts.includes('cope') && ui1.opts.includes('copeB') && ui1.opts.includes('keep') && ui1.btns.every(Boolean));
// 行を選んで、処理を選ぶ
const ui2 = await page.evaluate(async () => { const m = document.querySelector('.modal.jointprep'); const tr = m.querySelector('tr[data-key]'); const key = tr.dataset.key; tr.click(); await new Promise(r => setTimeout(r, 150)); let hl = 0; app.viewer.modelRoot.traverse(o => { if (o.isMesh && [].concat(o.material).some(m => m?.emissive?.getHex() === 0xd97706)) hl++; }); const sel = tr.querySelector('select[data-jp=mode]'); sel.value = 'butt'; sel.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 300)); const tr2 = m.querySelector(`tr[data-key="${key}"]`); return { hl, on: tr.classList.contains('on'), status: tr2.dataset.status, result: tr2.querySelector('[data-jp=result]').textContent, clear: !!tr2.querySelector('[data-jp=rowclear]'), cards: Object.fromEntries([...m.querySelectorAll('.jp-card')].map(c => [c.dataset.card, c.querySelector('.v').textContent])) }; });
log('ui2', ui2);
chk('行を押すと、その部材が 3D で光る', ui2.hl >= 1 && ui2.on);
chk('処理を選ぶと、その場で結果が出て、数が変わる（食い込み 16 → 14、処理 1）', ui2.status === 'done' && /相手の面で切る/.test(ui2.result) && ui2.clear && ui2.cards.clash === '14' && ui2.cards.done === '1');
// 行のすき間を 2 mm に
const ui3 = await page.evaluate(async () => { const m = document.querySelector('.modal.jointprep'); const inp = m.querySelector('[data-jp=rowclear]'); inp.value = '2'; inp.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 300)); const tr = m.querySelector('tr[data-status=done] [data-jp=rowclear]').closest('tr'); return { result: tr.querySelector('[data-jp=result]').textContent, op: JSON.parse(app.model.instances[0].params.jointOps) }; });
chk('行ごとに、すき間（mm）を入れられる', /すき間 2 mm/.test(ui3.result) && ui3.op[0].clear === 2);
// まとめて突き付け → 表示をすべてに
await page.evaluate(() => document.querySelector('.modal.jointprep [data-act=jp-all-butt]').click()); await page.waitForTimeout(500);
const ui4 = await page.evaluate(async () => { const m = document.querySelector('.modal.jointprep'); const cards = () => Object.fromEntries([...m.querySelectorAll('.jp-card')].map(c => [c.dataset.card, c.querySelector('.v').textContent])); const c1 = cards(); const f = m.querySelector('[data-jp=filter]'); f.value = 'all'; f.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 300)); return { c1, all: m.querySelectorAll('table.jp-t tbody tr[data-key]').length, toast: document.querySelector('.toast')?.textContent || '' }; });
log('ui4', ui4);
chk('「食い込みをすべて突き付けにする」: 未処理の食い込みが 0 になる', ui4.c1.clash === '0' && ui4.c1.done === '8');
chk('表示を「すべて」にすると、突き付けも含めて 119 行になる', ui4.all === 119);
await page.screenshot({ path: SHOT + '/ux46_list.png' });
const csvF = await cap('.modal.jointprep [data-act=jp-csv]'); const csvL = csvF.text.replace(/^﻿/, '').trim().split(/\r?\n/);
chk('一覧を CSV に書き出せる（見出し + 119 行）', /つなぎ目の処理\.csv$/.test(csvF.name) && csvL.length === 120 && /^金具,部材,端,相手/.test(csvL[0]) && csvL.some(l => /突き付け（相手の面で切る）/.test(l)));
await closeAll();
// 3D: 配管受けの角を大きく写す
await page.evaluate(async () => { const inst = app.model.instances[0]; const g = app.groups.get(inst.id); let t = null; g.traverse(o => { if (!t && o.userData.part && /配管受け 横材/.test(o.userData.part.name || '') && o.userData.part.length < 349) t = o; }); app.select?.(null); if (t) app.viewer.focusOn(t, { animate: false, zoom: true, fill: 0.6 }); app.viewer.invalidate?.(); }); await page.waitForTimeout(700);
await page.screenshot({ path: SHOT + '/ux46_3d_butt.png' });
await page.evaluate(async () => { const U = await import('/js/ui/jointPrep.js'); U.clearJointOps(app, U.jointPrepData(app)); U.setJointOpsBulk(app, U.jointPrepData(app), 'cope', 0); app.viewer.invalidate?.(); }); await page.waitForTimeout(700);
await page.screenshot({ path: SHOT + '/ux46_3d_cope.png' });
await page.evaluate(async () => { const U = await import('/js/ui/jointPrep.js'); U.clearJointOps(app, U.jointPrepData(app)); app.viewer.invalidate?.(); }); await page.waitForTimeout(500);
await page.screenshot({ path: SHOT + '/ux46_3d_before.png' });

// 閲覧だけの人は、処理を変えられない
const roles = await page.evaluate(async () => { const S = await import('/js/core/store.js'); const U = await import('/js/ui/jointPrep.js'); const out = []; for (const u of (S.DEMO_USERS || []).filter(u => u.org !== 'A').slice(0, 2)) { try { await app.switchUser(u); } catch (e) { out.push({ org: u.org, err: e.message }); continue; } await new Promise(r => setTimeout(r, 300)); U.openJointPrep(app); await new Promise(r => setTimeout(r, 300)); const m = document.querySelector('.modal.jointprep'); out.push({ org: u.org, open: !!m, rows: m ? m.querySelectorAll('tr[data-key]').length : 0, enabled: m ? [...m.querySelectorAll('select[data-jp=mode]')].filter(s => !s.disabled).length : -1, bulk: m ? m.querySelectorAll('[data-act=jp-all-butt],[data-act=jp-all-cope],[data-act=jp-clear]').length : -1 }); m?.querySelector('.modal-head .icon-btn')?.click(); await new Promise(r => setTimeout(r, 100)); } const a = (S.DEMO_USERS || []).find(u => u.org === 'A'); if (a) await app.switchUser(a); return out; });
log('roles', roles);
chk('B 社・C 社の人は、一覧は見えるが処理は変えられない', roles.length >= 1 && roles.every(r => r.open && r.rows >= 1 && r.enabled === 0 && r.bulk === 0));
await closeAll(); await toApp();

// ---------- 最初のサンプル（門形架台の角を留めにする） ----------
await page.evaluate(async () => { await app.startSample(() => app.loadDemo()); }); await page.waitForTimeout(1200); await toApp();
const dm = await page.evaluate(async () => { const U = await import('/js/ui/jointPrep.js'); const rows = U.jointPrepData(app); const s = U.jointPrepSummary(rows); const inst = app.model.instances.find(i => i.mark === 'MF-1'); const r = rows.find(x => x.mark === 'MF-1' && x.canMiter); const p0 = app.instanceParts(inst); const a0 = { L: p0[r.a].length, c: p0[r.a].cuts || null }, b0 = { L: p0[r.b].length, c: p0[r.b].cuts || null };
  U.setJointOp(app, r, 'miter'); await new Promise(q => setTimeout(q, 300)); const i2 = app.model.instances.find(i => i.mark === 'MF-1'); const p1 = app.instanceParts(i2); const rows1 = U.jointPrepData(app); const a1 = rows1.find(x => x.instId === i2.id && x.key === r.key);
  const g = app.groups.get(i2.id); let meshes = 0; g.traverse(o => { if (o.isMesh) meshes++; }); const out = { s, n: rows.length, names: [r.aName, r.bName, r.end, r.bEnd], a0, b0, a1: { L: p1[r.a].length, c: p1[r.a].cuts || null }, b1: { L: p1[r.b].length, c: p1[r.b].cuts || null }, status: a1?.status, text: a1?.text, meshes };
  app.viewer.focusOn(g, { animate: false, zoom: true, fill: 0.6 }); app.viewer.invalidate?.(); return out; });
log('demo', dm);
await page.waitForTimeout(600); await page.screenshot({ path: SHOT + '/ux46_miter.png' });
chk('最初のサンプル: 食い込みはなく、突き付けが 5 か所（柱と梁、腕材と縦材）', dm.s.clash === 0 && dm.s.gap === 0 && dm.n === 5 && dm.s.butt === 5);
chk('門形架台の角を「留め」にすると、柱と梁の両方に斜め切りが入る', dm.status === 'done' && /留め/.test(dm.text) && dm.a1.c && dm.a1.c[dm.names[2]] && dm.b1.c && dm.b1.c[dm.names[3]] && !dm.a0.c && dm.meshes > 5);
await page.evaluate(() => { app.model.undo(); app.afterReload?.(); }); await page.waitForTimeout(300);
await page.evaluate(() => app.runMake('joint')); await page.waitForTimeout(400);
const ui5 = await page.evaluate(() => { const m = document.querySelector('.modal.jointprep'); return { rows: m.querySelectorAll('tr[data-key]').length, text: m.querySelector('table.jp-t tbody').textContent }; });
chk('食い込みもすき間もないときは、その旨を出す', ui5.rows === 0 && /食い込み・すき間はありません/.test(ui5.text));
await closeAll();

// 入口
const hub = await page.evaluate(async () => { app.openMakeHub(); await new Promise(r => setTimeout(r, 200)); const ids = [...document.querySelectorAll('.modal.makehub [data-make]')].map(e => e.dataset.make); document.querySelector('.modal.makehub .modal-head .icon-btn')?.click(); return ids; });
chk('「製作の資料」に、つなぎ目の処理と、耐震クラスから鋼材を選ぶ が並ぶ', hub.includes('joint') && hub.includes('seismic') && hub.includes('piece') && hub.includes('stock') && hub.includes('partslist'));
const cmd = await page.evaluate(async () => { const P = await import('/js/ui/polish.js'); P.openCommandPalette(app); await new Promise(r => setTimeout(r, 150)); const inp = document.querySelector('.cmdk input'); inp.value = 'つなぎ目'; inp.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 150)); const a = [...document.querySelectorAll('.cmdk-row')].map(e => e.textContent).join('|'); document.querySelector('.cmdk-back')?.remove(); return a; });
chk('コマンド検索に「つなぎ目の処理」が出る', /つなぎ目の処理/.test(cmd));
log('errors', errs);
chk('ページのエラーなし', errs.length === 0);
