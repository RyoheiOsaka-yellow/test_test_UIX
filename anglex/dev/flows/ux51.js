// 全体レビュー分（その 3: 計算と見積の受け渡し）: 見積・集計表・3D が同じ部品から計算する、接合が見積に入る、めっきの最低料金は 1 回、
// 仕上げのステンレス、塗装面積、長さや式のおかしな値、役割ごとに伏せる項目（原価・内訳・変更の記録）、値の検査と差し戻し・確定の条件
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const run = async (label, fn) => { let res; try { res = await page.evaluate(fn); } catch (e) { chk(label + ': 途中で止まらない', false); log(label + '-error', String(e.message).slice(0, 600)); return; } for (const r of res) { chk(r.name, r.ok); if (!r.ok) log('NG ' + r.name, r.info); } log(label, res.length + ' 項目'); };

// ---- 1. 重さ・金額・見積の行（js/bim）----
await run('計算', async () => { const out = [];
const R = '/js/';
const { Model, partsOfInstance, evaluateJoints, jointPartsOf, instanceShapeKey } = await import(R + 'bim/model.js');
const { FAMILIES } = await import(R + 'bim/families.js');
const { estimateModel, costParts, DEFAULT_RATES, steelRateKey, costOps } = await import(R + 'bim/cost.js');
const { summarize, memberWeight, effMaterial, customZinc } = await import(R + 'bim/weight.js');
const { partListRows, partListTotals } = await import(R + 'bim/partlist.js');
const { stockPieces } = await import(R + 'bim/stock.js');
const { collectPieces } = await import(R + 'bim/piece.js');
const ok = (name, cond, info = '') => { out.push({ name, ok: !!cond, info: String(info).slice(0, 240) }); };
const near = (a, b, e = 0.011) => Math.abs(a - b) <= e;
// 1) every family: estimate (single instance) == costParts(partsOfInstance) and mass == summarize(explodeParts)
{ let bad = []; for (const fam of FAMILIES) { const m = new Model(); const t = m.addType(fam.id, 'x', {}); const i = m.addInstance(t.id, {}); const e = estimateModel(m); const own = costParts(partsOfInstance(m, i)); const s = summarize(m.explodeParts().filter(r => !r.ref)); if (e.lines[0].unitCost !== own.factoryPrice || !near(e.totalMass, s.total) || !Number.isFinite(e.subtotal)) bad.push([fam.id, e.lines[0].unitCost, own.factoryPrice, e.totalMass, s.total]); const b = e.lines[0].cost; const sumB = b.material + b.cut + b.hole + b.weld + b.bend + b.assembly + b.finish + b.fasteners + b.outsource + b.overhead + b.profit; if (sumB !== b.factoryPrice) bad.push([fam.id, 'breakdown', sumB, b.factoryPrice]); }
  ok('68 種類の金具すべて: 見積の単価 = 部品から計算した金額、重さ = 集計の重さ、内訳の合計 = 単価', bad.length === 0, JSON.stringify(bad).slice(0, 300)); }
// 2) model with joints + extra holes + extra cuts + fab + qty grouping
{ const m = new Model(); const t1 = m.addType('member', 'col', { spec: 'L-50x50x6', L: 500, axis: 'y' }); const t2 = m.addType('plate', 'pl', {});
  const c = m.addInstance(t1.id, { pos: [50, 6, 100] }); const p2 = m.addInstance(t2.id, { pos: [0, 0, 0] }); const c2 = m.addInstance(t1.id, { pos: [900, 0, 0] }); const c3 = m.addInstance(t1.id, { pos: [1300, 0, 0] }); const c4 = m.addInstance(t1.id, { pos: [1700, 0, 0], params: { extraHoles: '0|A:z100 s25 d14\n0|A:z200 s25 d14' } }); const c5 = m.addInstance(t1.id, { pos: [2100, 0, 0], params: { extraCuts: '0|e:x45' } });
  m.addJoint({ type: 'fillet', a: c.id, b: p2.id, size: 6, sides: 1, allAround: true, site: true, label: 'W1' }); m.addJoint({ type: 'bolt', a: c.id, b: p2.id, M: 'M12', count: 2 });
  // no j.eval yet (headless) -> lazy
  const e0 = estimateModel(m); ok('接合（溶接・ボルト）が見積の行に入る（画面なしでも）', !!e0.lines.find(l => l.id === 'ln_joints'), JSON.stringify(e0.lines.map(l => [l.desc, l.qty, l.unitCost])));
  evaluateJoints(m); const e = estimateModel(m); ok('接合を先に計算してあっても、見積は同じ', JSON.stringify(e.lines.map(l => [l.qty, l.unitCost, l.mass])) === JSON.stringify(e0.lines.map(l => [l.qty, l.unitCost, l.mass])));
  ok('接合の穴・追加の穴・追加の切断がある部材は、見積で別の行になる（同じ部材だけをまとめる）', e.lines.filter(l => l.desc === 'col').map(l => l.qty).sort().join() === '1,1,1,2', e.lines.filter(l => l.desc === 'col').map(l => l.qty + ':' + l.cost.hole + ':' + l.mass).join(' '));
  const rows = m.explodeParts().filter(r => !r.ref); const s = summarize(rows); ok('見積の総重量 = 集計表の総重量', near(e.totalMass, s.total, 0.02), e.totalMass + ' vs ' + s.total);
  const holesEst = e.lines.reduce((n, l) => n + (l.cost.weight.holeCount + l.cost.weight.slotCount) * l.qty, 0); ok('穴の数が、見積・集計表・3D で同じ', holesEst === s.holeCount + s.slotCount && holesEst === m.instances.reduce((n, i) => n + partsOfInstance(m, i).reduce((k, p) => k + (p.holes?.length || 0), 0), 0), holesEst + ' ' + (s.holeCount + s.slotCount));
  const whole = costParts(rows); const sumLines = e.lines.reduce((a, l) => a + l.amount, 0); ok('見積の行の合計 = モデル全体の金額（端数だけの差）', Math.abs(whole.factoryPrice - sumLines) <= e.lines.length + 2, whole.factoryPrice + ' vs ' + sumLines);
  ok('接合の部品（溶接・ボルト）が集計に入る', rows.filter(r => r.instId == null).length === jointPartsOf(m).length && jointPartsOf(m).length === 6);
  const jl = e.lines.find(l => l.id === 'ln_joints'); ok('接合の行に、現場溶接とボルトの金額が入る', jl.cost.weld > 0 && jl.cost.fasteners === 130 && jl.cost.siteWeld > 0, JSON.stringify([jl.cost.weld, jl.cost.fasteners, jl.unitCost]));
  ok('めっきの最低料金は、まとめて 1 回だけ', Math.abs(e.lines.reduce((a, l) => a + l.cost.finish * l.qty, 0) - Math.max(3500, Math.round(e.lines.reduce((a, l) => a + (l.cost.lot?.galvKg || 0) * l.qty, 0) * 98))) <= e.lines.length, String(e.lines.reduce((a, l) => a + l.cost.finish * l.qty, 0)));
}
// 3) A5: 10 x L-50 L=300
{ const m = new Model(); const t = m.addType('member', 'm', { spec: 'L-50x50x6', L: 300 }); for (let i = 0; i < 10; i++) m.addInstance(t.id, { pos: [i * 100, 0, 0] }); const e = estimateModel(m); const whole = costParts(m.explodeParts()); ok('同じ部材 10 本: めっきの最低料金が 10 倍にならない', e.lines.length === 1 && e.lines[0].qty === 10 && Math.abs(e.lines[0].amount - whole.factoryPrice) <= 10, JSON.stringify([e.lines[0].unitCost, e.lines[0].amount, whole.factoryPrice, e.lines[0].cost.finish]));
  // big lot above min: no share
  const m2 = new Model(); const t2 = m2.addType('member', 'm', { spec: 'L-75x75x9', L: 3000 }); for (let i = 0; i < 4; i++) m2.addInstance(t2.id, { pos: [i * 100, 0, 0] }); const e2 = estimateModel(m2); ok('最低料金を超える量なら、重さ × 単価のまま', !e2.lines[0].cost.finishShare && e2.lines[0].cost.finish === Math.round(e2.lines[0].cost.lot.galvKg * 98), JSON.stringify([e2.lines[0].cost.finish, e2.lines[0].cost.lot]));
  // EZ + HDZ lots
  const m3 = new Model(); const a = m3.addType('member', 'a', { spec: 'L-50x50x6', L: 300, finish: 'EZ' }); const b = m3.addType('member', 'b', { spec: 'L-50x50x6', L: 300, finish: 'HDZ55' }); const c = m3.addType('member', 'c', { spec: 'L-50x50x6', L: 300, finish: 'PAINT' }); m3.addInstance(a.id); m3.addInstance(a.id); m3.addInstance(b.id); m3.addInstance(c.id); const e3 = estimateModel(m3); ok('電気めっき・溶融めっきは別々に最低料金。塗装は面積', e3.lines[0].cost.finish * 2 === 2500 && e3.lines[1].cost.finish === 3500 && Math.abs(e3.lines[2].cost.finish - e3.lines[2].cost.paintM2 * 1300) <= 1, JSON.stringify(e3.lines.map(l => [l.qty, l.cost.finish]))); }
// 4) duck-typed model (as js/ui/v3.js does)
{ const m = new Model(); const t = m.addType('bracket_L', 'b', {}); const inst = m.addInstance(t.id); const em = estimateModel({ instances: [inst], joints: [], getType: x => m.getType(x), familyOf: x => m.familyOf(x), resolved: x => m.resolved(x), getInstance: x => m.getInstance(x) }); ok('v3 の見積（モデルの一部を渡す形）でも同じ単価', em.lines.length === 1 && em.lines[0].unitCost === estimateModel(m).lines[0].unitCost); }
// 5) A3 material
{ const w0 = memberWeight({ spec: 'L-50x50x6', length: 1000, finish: 'BLACK' }), w1 = memberWeight({ spec: 'L-50x50x6', length: 1000, finish: 'SUS304' }), w2 = memberWeight({ spec: 'L-50x50x6', length: 1000, finish: 'BLACK', material: 'SUS304' });
  ok('仕上げでステンレスを選ぶと、重さがステンレスになる', w1.net === w2.net && w1.net > w0.net && near(w1.net / w0.net, 7.93 / 7.85, 0.001), [w0.net, w1.net, w2.net].join(' '));
  ok('鋼材の単価の区分（SUS304・STK400・SGP・ZAM・塩ビ・SS400）', steelRateKey({ spec: 'L-50x50x6', finish: 'SUS304' }) === 'SUS304' && steelRateKey({ spec: 'STK-60.5x3.2' }) === 'STK400' && steelRateKey({ spec: 'SGP-50A' }) === 'SGP' && steelRateKey({ spec: 'PL-1.6x50x50', finish: 'ZAM' }) === 'ZAM' && steelRateKey({ spec: 'VP-50', material: 'PVC' }) === 'PVC' && steelRateKey({ spec: 'L-50x50x6' }) === 'SS400' && steelRateKey({ spec: 'STK-60.5x3.2' }, { steel: { SS400: 100 } }) === 'SS400');
  const m = new Model(); const t = m.addType('member', 'm', { spec: 'L-50x50x6', L: 1000, finish: 'SUS304' }); const i = m.addInstance(t.id); const parts = partsOfInstance(m, i); const pl = partListRows([{ inst: i, type: t, parts }]); const st = stockPieces([{ inst: i, parts }]); const pc = collectPieces([{ inst: i, parts }]);
  ok('部材一覧表・定尺の拾い・単品図の材質が SUS304 になる', pl[0].material === 'SUS304' && st[0].material === 'SUS304' && pc[0].material === 'SUS304' && near(st[0].unitW, 4.43 * 7.93 / 7.85, 0.01), [pl[0].material, st[0].material, st[0].unitW, pc[0].material].join(' ')); }
// 6) A10 paint area closed sections
{ const sq = memberWeight({ spec: '□-50x50x2.3', length: 1000, finish: 'PAINT' }), pp = memberWeight({ spec: 'SGP-50A', length: 1000, finish: 'PAINT' }), l = memberWeight({ spec: 'L-50x50x6', length: 1000, finish: 'PAINT' });
  ok('角パイプ・丸パイプの塗装面積は外側だけ。山形鋼は変わらない', near(sq.paintM2, 0.2, 0.0001) && near(pp.paintM2, Math.PI * 60.5 / 1000, 0.0002) && l.paintM2 === l.areaM2 && sq.areaM2 > 0.38, [sq.paintM2, sq.areaM2, pp.paintM2, pp.areaM2, l.paintM2].join(' '));
  const zq = memberWeight({ spec: '□-50x50x2.3', length: 1000, finish: 'HDZ55' }); ok('角パイプのめっきは内側と外側（変わらない）', near(zq.zinc, zq.areaM2 * 0.55, 0.001), zq.zinc + ''); }
// 7) A12 guards
{ for (const L of [NaN, -500, 0, Infinity, undefined, 'abc']) { const w = memberWeight({ spec: 'L-50x50x6', length: L }); if (!(w.badLength && w.total === 0 && w.net === 0 && w.zinc === 0)) ok('長さ ' + L + ' の部材は重さ 0', false, JSON.stringify(w)); }
  const s = summarize([{ kind: 'member', name: 'a', spec: 'L-50x50x6', length: -500, finish: 'HDZ55' }, { kind: 'member', name: 'b', spec: 'XX-1', length: 100 }, { kind: 'member', name: 'c', spec: 'L-50x50x6', length: 1000, finish: 'HDZ55' }]); ok('長さが負・読めない規格の部材は、重さ 0 にして知らせる', s.total === memberWeight({ spec: 'L-50x50x6', length: 1000, finish: 'HDZ55' }).total && s.warn.length === 2 && s.warn[0].reason === 'length' && s.warn[1].reason === 'spec', JSON.stringify(s.warn));
  const c = costParts([{ kind: 'member', name: 'a', spec: 'L-50x50x6', length: NaN, finish: 'HDZ55' }]); ok('長さが数でない部材があっても、金額は数のまま（知らせる）', Number.isFinite(c.factoryPrice) && c.warn?.length === 1, c.factoryPrice + '');
  ok('規格に寸法が入っている板は、長さが無くても重さが出る', memberWeight({ spec: 'PL-6x100x200' }).net > 0.9 && !memberWeight({ spec: 'PL-6x100x200' }).badLength);
  const m = new Model(); const t = m.addType('member', 'm', { spec: 'L-50x50x6', L: '=1/0' }); const i = m.addInstance(t.id); const p = m.resolved(i); ok('式が 0 で割る形のとき、既定の値に戻して知らせる', Number.isFinite(p.L) && !!p.warnings?.L && Number.isFinite(estimateModel(m).subtotal), p.L + ' ' + p.warnings?.L); }
// 8) A11 hole surcharge from rate table, custom line
{ const pt = { kind: 'member', spec: 'L-50x50x6', length: 500, finish: 'BLACK', holes: [{ face: 'A', z: 100, s: 25, d: 10.2, kind: 'tap', M: 'M12' }] }; const R2 = { ...DEFAULT_RATES, fab: { tap: 999 } }; const o1 = costOps(pt).find(o => o.type === 'hole'), o2 = costOps(pt, R2).find(o => o.type === 'hole'); ok('タップの割増は、単価表の値を使う', o1.rate === 120 + 150 && o2.rate === 120 + 999, o1.rate + ' ' + o2.rate);
  const c = costParts([{ kind: 'custom', name: 'x', mass: 2, finish: 'HDZ55' }]); ok('購入品の行の材料費 = 合計の材料費（切断も出る）', c.lines[0].material === c.material && c.lines[0].cut === c.cut, JSON.stringify([c.lines[0], c.material, c.cut])); }
// 9) A15
{ const { fastenerWeight } = await import(R + 'bim/weight.js'); const st = stockPieces([{ inst: { mark: 'a' }, parts: [{ kind: 'rod', M: 'W3/8', L: 1500 }] }]); const bare = Math.PI * 9.525 ** 2 / 4 * 1000 * 7.85e-6 * 0.94; ok('全ねじの 1 m の重さに、ナットを入れない', near(st[0].unitW, bare, 0.002), st[0].unitW + ' vs ' + bare.toFixed(3));
  const m = new Model(); const t = m.addType('column_band', 'x', {}); const i = m.addInstance(t.id); const parts = partsOfInstance(m, i).filter(p => !p.ref); const pl = partListTotals(partListRows([{ inst: i, type: t, parts }])); const s = summarize(parts); ok('部材一覧表の合計 = 集計の合計 − 溶接金属（購入品のめっきも入る）', near(pl.mass, s.total - s.welds, 0.011), pl.mass + ' vs ' + (s.total - s.welds).toFixed(3));
  const OD = await import(R + 'core/order.js'); const t0 = Date.now(); const r = [OD.addBizDays('2026-12-11', 1e9), OD.addBizDays('2026-12-11', NaN), OD.addBizDays('2026-12-11', 1), OD.addBizDays('2026-12-11', -1), OD.addBizDays('2026-12-11', 'x')]; ok('営業日の計算: 大きすぎる日数・数でない日数で止まらない', Date.now() - t0 < 500 && r[1] === '2026-12-11' && r[2] === '2026-12-14' && r[3] === '2026-12-10' && r[4] === '2026-12-11', r.join(' '));
  const SV = await import(R + 'bim/solver.js');  }

  return out; });

// ---- 2. 見積の受け渡し: 役割ごとに伏せる項目・値の検査・差し戻しと確定（js/core/workflow.js）----
await run('受け渡し', async () => { const out = [];
const R = '/js/';
const WF = await import(R + 'core/workflow.js'); const PR = await import(R + 'core/pricing.js');
const ok = (name, cond, info = '') => { out.push({ name, ok: !!cond, info: String(info).slice(0, 240) }); };
const thr = f => { try { f(); return null; } catch (e) { return e.message; } };
const mk = () => WF.newEstimate({ projectId: 'p', projectName: 'x', lines: [{ id: 'l1', desc: 'd', qty: 2, mass: 5, unitCost: 10000, cost: { material: 4000, cut: 1000, hole: 500, weld: 0, bend: 0, assembly: 500, finish: 2000, fasteners: 0, outsource: 144, overhead: 960, profit: 896 } }, { id: 'l2', desc: 'e', qty: 1, mass: 1, unitCost: 3000 }], rates: { steel: {} }, author: 'A', org: 'A' });
const est = mk();
ok('内訳に外注管理費があり、合計が原価と同じ', Object.values(est.lines[0].breakdown).reduce((a, v) => a + v, 0) === 10000 && est.lines[0].breakdown.outsource === 144);
WF.applyEdit(est, { role: 'A', who: 'a', lineId: 'l1', field: 'baseCost', value: 10000 });
PR.applyLearned([{ key: PR.lineKey(est.lines[0]), fkey: PR.famKey(est.lines[0]), factoryCost: 9000, perKg: 1800 }, { key: PR.lineKey(est.lines[0]), fkey: PR.famKey(est.lines[0]), factoryCost: 9200, perKg: 1840 }], est);
est.rateSet = 'sub'; est.lines[0].costOwn = 10000; est.lines[0].costSub = 9500; est.lines[0].rateSet = 'sub';
WF.handoff(est, { from: 'A', to: 'C', who: 'a' });
WF.applyEdit(est, { role: 'C', who: 'c', lineId: 'l1', field: 'factoryCost', value: '8000' });
ok('数字の文字は、数として入る', est.lines[0].factoryCost === 8000);
WF.applyEdit(est, { role: 'C', who: 'c', lineId: 'l1', field: 'leadDays', value: 14 }); WF.applyEdit(est, { role: 'C', who: 'c', lineId: 'l1', field: 'accepted', value: true }); WF.applyEdit(est, { role: 'C', who: 'c', lineId: 'l1', field: 'cNote', value: 'note' });
WF.handoff(est, { from: 'C', to: 'A', who: 'c' }); WF.handoff(est, { from: 'A', to: 'B', who: 'a' });
const A = WF.linePrices(est.lines[0]), TA = WF.totals(est);
ok('設計の役割の金額は変わらない', A.factory === 8000 && A.aPrice === 8800 && A.bPrice === 10120 && TA.factory === 16000 + est.lines[1].baseCost && TA.b === 20240 + Math.round(Math.round(est.lines[1].baseCost * 1.1) * 1.15), JSON.stringify([A, TA]));
const noNaN = o => JSON.stringify(o, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? '##NaN##' : v)).indexOf('##NaN##') < 0;
const b = WF.redact(est, 'B'); const Bp = WF.linePrices(b.lines[0]), TB = WF.totals(b);
ok('販売の役割: 工場の回答から出した仕入れ値（8,800）。合計は設計と同じ。工場の原価は見えない。NaN なし', b.lines[0].aPrice === 8800 && Bp.aPrice === 8800 && Bp.bPrice === 10120 && Bp.factory === null && Bp.amountFactory === null && TB.a === TA.a && TB.b === TA.b && TB.bWithTax === TA.bWithTax && TB.factory === null && noNaN([Bp, TB]), JSON.stringify([Bp, TB]));
const sB = JSON.stringify(b);
ok('販売の役割に渡すデータのどこにも、原価・利益率・内訳・単価表がない', !/"(factoryCost|baseCost|aMarginPct|breakdown|modelCost|learned|costOwn|costSub|rateSet|rates|cNote|leadDays)"/.test(sB), (sB.match(/"(factoryCost|baseCost|aMarginPct|breakdown|modelCost|learned|costOwn|costSub|rateSet|rates|cNote|leadDays)"/g) || []).join());
ok('販売の役割: 版の履歴の合計も伏せた値で計算し直す', b.revisions.every(r => r.snapshot.totals.factory === null && Number.isFinite(r.snapshot.totals.b)) && noNaN(b.revisions));
ok('販売の役割: 変更の記録から見えない項目の値を外す。受け渡しの鍵は自分の分だけ', b.audit.filter(a => /baseCost|factoryCost|leadDays|cNote/.test(a.field || '')).every(a => !('before' in a) && !('after' in a)) && Object.keys(b.tokens).join() === 'B' && b.handoffs.every(h => h.to === 'B' ? !!h.token : !('token' in h)), JSON.stringify(b.tokens));
const c = WF.redact(est, 'C'); const Cp = WF.linePrices(c.lines[0]), TC = WF.totals(c); const sC = JSON.stringify(c);
ok('加工工場の役割: 工場の金額だけ見える。売値は空。NaN なし', Cp.factory === 8000 && Cp.amountFactory === 16000 && Cp.aPrice === null && Cp.bPrice === null && TC.a === null && TC.b === null && TC.bWithTax === null && TC.factory === 16000 && noNaN([Cp, TC, c.revisions]), JSON.stringify([Cp, TC]));
ok('加工工場の役割に渡すデータのどこにも、設計の原価・利益率・内訳・単価表がない', !/"(baseCost|aMarginPct|bMarginPct|breakdown|modelCost|learned|costOwn|costSub|rateSet|rates|bNote)"/.test(sC) && Object.keys(c.tokens).join() === 'C', (sC.match(/"(baseCost|aMarginPct|bMarginPct|breakdown|modelCost|learned|rates|bNote)"/g) || []).join());
ok('加工工場の役割: 版の履歴の売値を伏せる', c.revisions.every(r => r.snapshot.totals.a === null && r.snapshot.totals.b === null));
ok('設計の役割は、そのまま全部見える', WF.redact(est, 'A') === est);
const u = WF.redact(est, 'X'); ok('知らない役割には、いちばん少なく見せる', !/"(factoryCost|baseCost|aMarginPct|bMarginPct|breakdown)"/.test(JSON.stringify(u)) && Object.keys(u.tokens).length === 0);
ok('伏せても、元の見積は変わらない', est.lines[0].baseCost != null && est.lines[0].factoryCost === 8000 && Object.keys(est.tokens).length === 3 && !!est.rates);
// validation
const bad = [['bMarginPct', -100], ['bMarginPct', 'abc'], ['bMarginPct', Infinity], ['bMarginPct', 1e6], ['bMarginPct', {}], ['bNote', { a: 1 }], ['bMarginPct.__proto__', 1], ['__proto__', 1], ['nope', 1]].map(([f, v]) => [f, String(v), thr(() => WF.applyEdit(est, { role: 'B', who: 'b', lineId: 'l1', field: f, value: v }))]);
ok('販売の役割: おかしな値（文字・範囲の外）は受け付けず、理由を返す。何も変わらない', bad.every(x => x[2]) && est.lines[0].bMarginPct === 15, bad.map(x => x[0] + '=' + x[1] + ': ' + x[2]).join(' | '));
ok('販売の役割: 正しい値は入る', !thr(() => WF.applyEdit(est, { role: 'B', who: 'b', lineId: 'l1', field: 'bMarginPct', value: '20' })) && est.lines[0].bMarginPct === 20 && !thr(() => WF.applyEdit(est, { role: 'B', who: 'b', lineId: 'l1', field: 'bMarginPct', value: null })) && est.lines[0].bMarginPct === null && !thr(() => WF.applyEdit(est, { role: 'B', who: 'b', lineId: 'l1', field: 'bMarginPct', value: 15 })) && !thr(() => WF.applyEdit(est, { role: 'B', who: 'b', field: 'meta.customer', value: 'お客さま' })) && est.meta.customer === 'お客さま');
ok('販売の役割: 決められた項目の外は変えられない', !!thr(() => WF.applyEdit(est, { role: 'B', who: 'b', field: 'meta.customer.x', value: 1 })) && !!thr(() => WF.applyEdit(est, { role: 'B', who: 'b', field: 'meta', value: 1 })) && est.meta.customer === 'お客さま');
ok('手元にない見積は差し戻せない。販売の手元にある間は確定できない', /担当/.test(thr(() => WF.reject(est, { who: 'c', org: 'C', note: 'x' })) || '') && /担当/.test(thr(() => WF.finalize(est, { who: 'a', org: 'A' })) || '') && est.status === 'to_B', thr(() => WF.finalize(est, { who: 'a', org: 'A' })));
WF.handoff(est, { from: 'B', to: 'A', who: 'b' });
const badA = [['qty', -1], ['qty', 'x'], ['baseCost', NaN], ['baseCost', -5], ['baseCost', null], ['aMarginPct', 9999], ['aMarginPct', null]].map(([f, v]) => thr(() => WF.applyEdit(est, { role: 'A', who: 'a', lineId: 'l1', field: f, value: v })));
ok('設計の役割: おかしな値は受け付けない', badA.every(Boolean) && noNaN(WF.totals(est)), badA.join(' | '));
ok('設計の役割: 数量・希望納期などは入る', !thr(() => WF.applyEdit(est, { role: 'A', who: 'a', lineId: 'l1', field: 'qty', value: 3 })) && !thr(() => WF.applyEdit(est, { role: 'A', who: 'a', field: 'meta.requiredLead', value: 14 })) && !thr(() => WF.applyEdit(est, { role: 'A', who: 'a', field: 'meta.requiredLead', value: null })) && !!thr(() => WF.applyEdit(est, { role: 'A', who: 'a', field: 'meta.requiredLead', value: -3 })) && !!thr(() => WF.applyEdit(est, { role: 'A', who: 'a', field: 'lines.qty', value: 3 })));
ok('設計の手元にあれば確定できる。確定の後は差し戻せない', !thr(() => WF.finalize(est, { who: 'a', org: 'A' })) && est.status === 'final' && /確定/.test(thr(() => WF.reject(est, { who: 'a', org: 'A' })) || ''));
// legacy / odd lines
ok('値のない行の金額は空（NaN を出さない）', noNaN([WF.linePrices({}), WF.linePrices({ qty: 'x', baseCost: 'abc' }), WF.totals({ lines: [{}, { qty: 2, baseCost: 100 }] }), WF.totals({ lines: [] })]) && WF.totals({ lines: [] }).b === 0 && WF.totals({ lines: [{ qty: 2, baseCost: 100 }] }).factory === 200, JSON.stringify([WF.linePrices({}), WF.totals({ lines: [{}, { qty: 2, baseCost: 100 }] })]));

  return out; });

log('errors', errs); chk('画面のエラーなし', errs.length === 0);
