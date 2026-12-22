// 斜めに置いた金具の当たり・接触・すき間・工具の場所を、実際の形で測る（js/bim/solid.js・joints.js・review.js）
const log = (k, v) => console.log(k + ': ' + JSON.stringify(v)); const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok })); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 }); const near = (a, b, t = 0.5) => Math.abs(a - b) <= t;

// ===== (1) 立体どうし: 答えが分かっている形で =====
const g = await page.evaluate(async () => { const S = await import('./js/bim/solid.js'); const T = await import('three'); const O = {}; const mat = (pos, axis = [0, 0, 1], deg = 0) => new T.Matrix4().compose(new T.Vector3(...pos), new T.Quaternion().setFromAxisAngle(new T.Vector3(...axis).normalize(), deg * Math.PI / 180), new T.Vector3(1, 1, 1));
  const R = mat([137, -52, 311], [0.3, 1, -0.4], 37); const both = (pa, Ma, pb, Mb, f) => [f(S.solidsOf(pa, Ma), S.solidsOf(pb, Mb)), f(S.solidsOf(pa, Ma.clone().premultiply(R)), S.solidsOf(pb, Mb.clone().premultiply(R)))]; const ov = (A, B) => { let v = 0, d = 0; for (const a of A) for (const b of B) { const o = S.overlapOf(a, b); if (o) { v += o.vol; d = Math.max(d, o.depth); } } return [Math.round(v), Math.round(d * 100) / 100]; };
  const PL = (w = 100, h = 100, t = 10) => ({ kind: 'plate', spec: `PL-${t}x${w}x${h}`, length: h }); const mid = (a, z = 0) => mat([0, 0, 0], [0, 1, 0], a).multiply(mat([-50, z, -50]));
  O.octagon = both(PL(), mid(0), PL(), mid(45), ov); O.vol = S.volumeOf(S.solidsOf(PL(), R)[0]).V;
  const FB = (L = 400) => ({ kind: 'member', spec: 'FB-10x50', length: L }); O.beside = both(FB(), mat([0, 0, 0], [0, 1, 0], 40), FB(), mat([0, 0, 0], [0, 1, 0], 40).multiply(mat([70, 0, 0])), ov); O.bite = both(FB(), mat([0, 0, 0]), FB(), mat([45, 0, 0]), ov);
  const P = { kind: 'pipe', spec: 'SGP50A', length: 300 }; const r = S.solidsOf(P, mat([0, 0, 0]))[0]?.pipe.r; O.r = r; O.touch = both(FB(), mat([0, 0, 0]), P, mat([25, 10 + r, 50]), ov); O.sunk = both(FB(), mat([0, 0, 0]), P, mat([25, 10 + r - 4, 50]), ov);
  const ang = { kind: 'member', spec: 'L-50x50x6', length: 300 }; const cutA = { ...ang, cuts: { e: { kx: 1, ky: 0 } } }; O.cutVol = [ang, cutA].map(p => S.solidsOf(p, R).reduce((a, s) => a + S.volumeOf(s).V, 0));
  const post = FB(200), beam = FB(200); const atEnd = mat([45, 0, 195]); O.cut = [ov(S.solidsOf(post, mat([0, 0, 0])), S.solidsOf(beam, atEnd)), ov(S.solidsOf({ ...post, notches: [{ face: 'face', pts: [[190, 50], [190, 40], [200, 40]] }] }, mat([0, 0, 0])), S.solidsOf(beam, atEnd))];
  return O; });
log('solid', g);
chk('45° 回して重ねた 2 枚の板: 重なりは八角形で、体積は計算どおり（82,843 mm³）。全体をどの向きに回しても同じ', g.octagon.every(o => near(o[0], 82843, 5) && near(o[1], 10, 0.05)) && near(g.vol, 100000, 1));
chk('斜めに並んだ 2 本（すき間 20 mm）は当たりにしない（囲む箱どうしは重なる）。5 mm 食い込むと、深さ 5 mm', g.beside.every(o => o[0] === 0) && g.bite.every(o => near(o[1], 5, 0.05) && near(o[0], 5 * 10 * 400, 5)));
chk('丸い管が板に載っているだけなら当たりにしない。4 mm 沈むと、深さ 4 mm', g.touch.every(o => o[0] === 0) && g.sunk.every(o => near(o[1], 4, 0.15) && o[0] > 0));
chk('端を斜めに切った部材・切欠きのある部材は、切ったあとの形で測る', g.cutVol[1] < g.cutVol[0] - 5000 && g.cut[0][0] > 0 && g.cut[1][0] === 0);

// ===== (2) 金具どうし: まっすぐ置いたときと、2 つまとめて回したときで、答えが同じ =====
const m = await page.evaluate(async () => { const J = await import('./js/bim/joints.js'); const R = await import('./js/bim/review.js'); const T = await import('three'); const O = { rot: [] }; const reset = async () => { await app.newProject({ save: false }); };
  const put = (tid, pos, q) => { const p = new T.Vector3(...pos).applyQuaternion(q); const e = new T.Euler().setFromQuaternion(q); return app.model.addInstance(tid, { pos: p.toArray(), rot: [e.x, e.y, e.z] }); };
  const turn = d => new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), d * Math.PI / 180); const gapOf = () => R.detectMisalignment(app).filter(a => a.kind === 'gap');
  for (const d of [0, 30, 57]) { await reset(); const q = turn(d); const a = app.model.addType('member', 'A', { spec: 'FB-10x50', L: 400 }), b = app.model.addType('member', 'B', { spec: 'FB-10x50', L: 300 }); const one = {};
    const A = put(a.id, [0, 0, 0], q);
    const along = new T.Vector3(0, 0, 1).applyQuaternion(q); const B = app.model.addInstance(b.id, { pos: A.pos.map((v, i) => v + along.toArray()[i] * 58), rot: [...A.rot] }); app.rebuildAll(); one.clash0 = app.findClashes().length; const gp = gapOf(); one.gap = gp[0]?.label; const G0 = J.nearestGap(J.instSolids(app.model, A), J.instSolids(app.model, B)); one.g = G0 && Math.round(G0.gap * 100) / 100; one.nx = G0 && G0.n.map(v => Math.round(v * 1000) / 1000); gp[0]?.fix?.(); app.rebuildAll(); const B2 = app.model.getInstance(B.id); const G1 = J.nearestGap(J.instSolids(app.model, A), J.instSolids(app.model, B2)); one.after = G1 ? G1.gap : 0; const c = J.detectContacts(app.model, A, B2)[0]; one.contact = c ? Math.round(c.area) : 0; one.skew = !!c?.skew;
    app.model.updateInstance(B.id, { pos: B2.pos.map((v, i) => v - along.toArray()[i] * 6) }); app.rebuildAll(); const cl = app.findClashes(); one.clash = cl.map(x => [Math.round(x.vol), Math.round(x.depth * 10) / 10]); O.rot.push(one); }
  return O; });
log('rotate', m); const [r0, r1, r2] = m.rot;
chk('同じ並びの 2 本を 0°・30°・57° に回しても、すき間の値は同じ。「密着」で、斜めの向きにそのまま寄って面が合う', r0.g > 0.5 && [r1, r2].every(r => near(r.g, r0.g, 0.05)) && m.rot.every(r => near(r.after, 0, 0.51) && r.contact > 1000 && !r.skew && near(r.contact, r0.contact, 20)) && /斜めの向き/.test(r1.gap));
chk('離れている間は当たり 0 件、6 mm 食い込ませると、どの角度でも同じ深さと体積の 1 件', m.rot.every(r => r.clash0 === 0 && r.clash.length === 1 && near(r.clash[0][1], 6, 0.6) && near(r.clash[0][0], r0.clash[0][0], r0.clash[0][0] * 0.02)));

// ===== (3) 斜めの接合: 溶接の線は、実際の当たりの輪郭に沿う =====
const w = await page.evaluate(async () => { const J = await import('./js/bim/joints.js'); const T = await import('three'); const O = {}; const run = async (deg, shift, up = 0, tilt = 0) => { await app.newProject({ save: false }); const base = app.model.addType('plate', '台', { W: 300, H: 300, t: 12 }), top = app.model.addType('plate', '上', { W: 100, H: 100, t: 9 }); const A = app.model.addInstance(base.id, { pos: [0, 0, 0] }); app.rebuildAll(); const bx = J.instSolids(app.model, A).box, c = bx.getCenter(new T.Vector3()); const s = bx.getSize(new T.Vector3()); const ax = ['x', 'y', 'z'].reduce((a, k) => (s[k] < s[a] ? k : a), 'x'); const axis = new T.Vector3(ax === 'x' ? 1 : 0, ax === 'y' ? 1 : 0, ax === 'z' ? 1 : 0); const side = new T.Vector3(ax === 'x' ? 0 : 1, ax === 'x' ? 1 : 0, 0);
    const B = app.model.addInstance(top.id, { pos: [0, 0, 0] }); const q = new T.Quaternion().setFromAxisAngle(axis, deg * Math.PI / 180); if (tilt) q.premultiply(new T.Quaternion().setFromAxisAngle(side, tilt * Math.PI / 180)); const e = new T.Euler().setFromQuaternion(q); app.model.updateInstance(B.id, { rot: [e.x, e.y, e.z] }); const b2 = J.instSolids(app.model, app.model.getInstance(B.id)).box; const want = c.clone().addScaledVector(side, shift); want[ax] = bx.max[ax] + (b2.max[ax] - b2.min[ax]) / 2 + up; const d = want.sub(b2.getCenter(new T.Vector3())); app.model.updateInstance(B.id, { pos: app.model.getInstance(B.id).pos.map((v, i) => v + d.toArray()[i]) }); app.rebuildAll();
    const j = app.model.addJoint({ type: 'fillet', a: B.id, b: A.id, size: 6, allAround: true }); app.rebuildAll(); const ev = J.evaluateJoint(app.model, app.model.joints[0]); const S = J.instSolids(app.model, A); const plane = bx.max[ax]; return { n: ev.parts.length, len: Math.round(ev.parts.reduce((a, p) => a + p.length, 0) * 10) / 10, on: ev.parts.every(p => Math.abs(p.from[['x', 'y', 'z'].indexOf(ax)] - plane) < 0.6), note: ev.note || '', warn: ev.warning || '', S: S.length, clash: app.findClashes().length }; };
  O.flat = await run(0, 0); O.t30 = await run(30, 0); O.t45 = await run(45, 0); O.edge = await run(45, 150); O.tip = await run(0, 0, 0, 20); O.apart = await run(30, 0, 5); return O; });
log('weld', w);
chk('板の上で 30°・45° 回して載せた板: 溶接は自分の周り 400 mm のまま（以前は囲む箱の周りで長くなった）。注意も出ない', [w.flat, w.t30, w.t45].every(x => x.n === 4 && near(x.len, 400, 0.5) && x.on && !x.note && !x.warn));
chk('端から半分はみ出して 45° で載せた板: 当たっている三角形の周りだけ（341.4 mm）に溶接が付く', w.edge.n === 3 && near(w.edge.len, 341.4, 1) && w.edge.on);
chk('傾いて縁だけで当たるときは目安だと知らせ、離れていれば接触なしと知らせる', /目安/.test(w.tip.note) && /接触面/.test(w.apart.warn));

// ===== (4) 工具の場所と、画面 =====
const u = await page.evaluate(async () => { const J = await import('./js/bim/joints.js'); await app.startSample(() => app.loadDemo()); await new Promise(r => setTimeout(r, 300)); const base = { clash: app.findClashes().length, tool: J.toolClearanceIssues(app.model, i => app.instanceParts(i)).length }; const mf = app.model.instances.find(i => i.mark === 'MF-1'); app.model.addInstance(mf.typeId, { pos: [...mf.pos], rot: [0, 0.6, 0] }); app.rebuildAll(); const n = app.findClashes(); app.clashCheck(); await new Promise(r => setTimeout(r, 200)); const m = [...document.querySelectorAll('.modal')].pop(); const th = [...m.querySelectorAll('table.grid th')].map(x => x.textContent); const rows = m.querySelectorAll('table.grid tbody tr').length; app.loadPumpUnit(); app.model.addInstance(app.model.instances.at(-1).typeId, { pos: [2500, 0, 800], rot: [0, 0.5, 0] }); const t1 = performance.now(); const big = app.findClashes().length; const ms = performance.now() - t1; return { base, n: n.length, uniq: new Set(n.map(c => c.pa + c.pb + c.a.id + c.b.id)).size, th, rows, big, ms: Math.round(ms) }; });
log('ui', u);
chk('最初のサンプルは当たり 0 件。斜めに重ねて置くと一覧に「食い込み mm」と体積が出る', u.base.clash === 0 && u.n > 0 && u.th.includes('食い込み mm') && u.rows >= u.n);
chk('ポンプユニット架台 2 台（部品 670 個）を斜めに重ねても、3 秒以内に答えが出る', u.big > 0 && u.ms < 3000);
chk('画面のエラーは 0 件', errs.length === 0); log('errors', errs);
