// 手計算の構造計算書との突き合わせ（条件・配管の重さ・検定）、強度計算の条件（付属部材の割増・低減なし・接着系アンカー・隅の板）、
// 図面の記号表を読み替えに足す、DXF のユニット架台、1 段の架台
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= Math.abs(b) * tol + 1e-9;
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const reset = () => page.evaluate(() => { document.querySelectorAll('.modal-back,.guide-ov').forEach(m => m.remove()); try { localStorage.removeItem('anglex.naming'); } catch { } app.model.instances.slice().forEach(i => app.model.removeInstance(i.id)); app.project.naming = null; app.project.strength = null; app.project.strengthCalc = null; app.project.strengthPrev = null; app.project.strengthRef = null; });
await reset();

// ===== (1) 強度計算の条件: 付属部材の割増・低減なし・接着系アンカー・隅の板 =====
const eng = await page.evaluate(async () => { const st = await import('./js/bim/strength.js'); const { familyById } = await import('./js/bim/families.js'); const { resolveParams } = await import('./js/bim/params.js');
  const f = familyById('pump_unit'); const parts = f.parts(resolveParams(f.params, {})); const S = v => st.settingsOf({ strength: v }); const run = v => st.analyzeParts(parts, S(v), {});
  const pipe = parts.find(p => p.kind === 'pipe' && p.nominal === '150A'); const m0 = st.pipeMass(pipe, S({})), m12 = st.pipeMass(pipe, S({ pipeAccessory: 1.2 }));
  const worstOf = (r, re) => r.items.filter(i => re.test(`${i.part} ${i.label}`)).sort((a, b) => b.ratio - a.ratio)[0]; const pick = it => it && { part: it.part, label: it.label, ratio: +it.ratio.toFixed(3), limit: it.limit, detail: it.detail };
  const a0 = run({}), aKh = run({ khManual: 1.5 }), aNo = run({ khManual: 1.5, noReduce: true }), aCh = run({ khManual: 1.5, anchorType: 'chemical' });
  const stress = r => Math.max(...r.members.flatMap(m => m.checks).filter(k => /圧縮|組合せ|曲げ/.test(k.label)).map(k => k.ratio));
  return { kgm0: m0.kgm, kgm12: m12.kgm, acc: m12.acc, def: { acc: S({}).pipeAccessory, noReduce: S({}).noReduce, type: S({}).anchorType }, exp: st.anchorOf(S({}), 'M20'), chem: st.anchorOf(S({ anchorType: 'chemical' }), 'M20'), exp16: st.anchorOf(S({}), 'M16'), chem16: st.anchorOf(S({ anchorType: 'chemical' }), 'M16'), coneKh: pick(worstOf(aKh, /コーン/)), coneCh: pick(worstOf(aCh, /コーン/)), chemM24: st.anchorOf(S({ anchorType: 'chemical', anchorShortChem: { M24: 15 } }), 'M24'),
    ratio0: a0.ratio, plate0: pick(worstOf(a0, /板|プレート/)), pullKh: pick(worstOf(aKh, /引抜/)), pullCh: pick(worstOf(aCh, /引抜/)), stressKh: stress(aKh), stressNo: stress(aNo), text: st.assumptionsText(S({ pipeAccessory: 1.2, noReduce: true, anchorType: 'chemical' })).join('\n'), memKeys: a0.members[0] ? ['group', 'role', 'vertical'].filter(k => k in a0.members[0]) : [], hasN: a0.members.flatMap(m => m.checks).some(k => k.N != null && k.M != null), hasQ: a0.members.flatMap(m => m.checks).some(k => k.Q != null) }; });
log('eng', eng);
chk('付属部材の割増 1.2 で、配管の 1 m あたりの重さが 1.2 倍になる。初期値は割増なし・低減あり・金属拡張アンカー', near(eng.kgm12, eng.kgm0 * 1.2, 0.002) && eng.acc === 1.2 && eng.def.acc === 1 && eng.def.noReduce === false && eng.def.type === 'expansion');
chk('接着系アンカーにすると、短期許容引抜と埋込み長さが接着系の値になる（M20 は 12 kN・120 mm、M16 は 9.2 → 12 kN）。値は案件ごとに書き換えられる', eng.chem.chem === true && eng.chem.Ta === 12 && eng.chem.le === 120 && eng.exp.chem === false && eng.exp.le === 90 && eng.exp16.Ta === 9.2 && eng.chem16.Ta === 12 && eng.chemM24.Ta === 15);
chk('接着系にすると、埋込みが深くなるぶんコーン状破壊の検定比が下がり、引抜の説明も接着系になる', eng.coneKh && eng.coneCh && eng.coneCh.ratio < eng.coneKh.ratio && /接着系/.test(eng.pullCh.detail) && /金属拡張/.test(eng.pullKh.detail));
chk('アンカー板は「隅の板（2 辺を溶接）」として計算し、初期値の検定比は 0.5 未満', eng.plate0 && /隅の板/.test(eng.plate0.detail || '') && eng.plate0.ratio < 0.5 && eng.ratio0 < 0.5);
chk('低減なしにすると、部材の応力の検定比は同じか小さくなる', eng.stressNo <= eng.stressKh + 1e-9);
chk('仮定の文に、割増・低減なし・接着系アンカー・隅の板が書かれる', /割増/.test(eng.text) && /低減/.test(eng.text) && /接着系/.test(eng.text) && /隅/.test(eng.text));
chk('部材の結果に、まとまり・役割・向き、軸力 N・曲げ M・せん断 Q が入る', eng.memKeys.length === 3 && eng.hasN && eng.hasQ);

// ===== (2) 計算書の読み取り =====
const rd = await page.evaluate(async () => { const cs = await import('./js/import/calcsheet.js'); const cc = await import('./js/ui/calcCompare.js'); const calc = cc.sampleCalc();
  // PDF から出てくる文字は細切れ（上付きの 2 が別の文字、和文の間に空白）。同じ行にまとめて読めるか
  const it = (text, x, y, h = 10, page = 1) => ({ text, x, y, h, page });
  const frag = [it('5.水平震度は', 60, 700), it('1.5', 130, 700), it('で計算を行った。', 150, 700), it('SS400', 60, 680), it('fc=ft=fb=', 100, 680), it('156', 160, 680), it('fs=', 200, 680), it('90.4', 220, 680),
    it('上段架構', 60, 670), it('SGP150A（満水時）', 60, 660), it('38.7', 160, 660), it('1.51', 200, 660), it('1.2', 240, 660), it('70.1', 280, 660), it('小梁', 60, 640), it('L-65*65*6', 100, 640), it('5.91', 170, 640), it('1.15', 210, 640), it('4', 250, 640), it('27.2', 280, 640),
    it('小梁B1、B2についての検討', 60, 626), it('B2', 60, 612), it('曲げの検討', 60, 598), it('σb=M/Z=', 60, 580), it('17.6', 110, 580), it('N/mm', 135, 580), it('2', 162, 584, 6), it('<fb=', 172, 580), it('156', 200, 580), it('N/mm', 222, 580), it('2', 249, 584, 6), it('OK', 265, 580)];
  const lines = cs.linesOf(frag); const fc = cs.readCalcSheet(lines); let bad = null; try { cc.readCalcText('これは計算書ではありません\n合計 100 円'); } catch (e) { bad = e.message; }
  return { cond: calc.cond, pipes: calc.pipes.map(p => `${p.level}|${p.nominal}|${p.kgm}|${p.length}|${p.acc}|${p.kg}`), nChecks: calc.checks.length, kinds: calc.checks.map(c => c.kind + ':' + c.term).sort().join(','), b2: calc.checks.find(c => c.kind === 'bend' && c.value === 17.6), col: calc.checks.filter(c => c.kind === 'comb').map(c => ({ term: c.term, ratio: c.ratio, M: c.M, N: c.N, axis: c.axis })), name: calc.name, sample: calc.sample, noNames: !/株式会社|工業|設備|ビル|様/.test(cc.SAMPLE_CALC_TEXT),
    lines: lines.map(l => l.tight), fragCond: fc.cond, fragPipes: fc.pipes.map(p => `${p.nominal}|${p.kgm}|${p.length}|${p.acc}|${p.kg}`), fragChecks: fc.checks.map(c => ({ kind: c.kind, value: c.value, limit: c.limit, ratio: c.ratio, spec: c.spec, name: c.name })), bad }; });
log('rd', rd);
chk('計算書の例から、条件（KH 1.5、鉛直震度なし、割増 1.2、低減なし、fb 156・fs 90.4、満水）が読める', rd.cond.kh === 1.5 && !rd.cond.kv && rd.cond.accessory === 1.2 && rd.cond.noReduce === true && rd.cond.fb === 156 && rd.cond.fs === 90.4 && rd.cond.contents === 'water');
chk('配管の重さ 5 行（150A・100A・200A・65A・50A）が、kg/m・長さ・割増つきで読める', rd.pipes.length === 5 && rd.pipes.includes('上段|150A|38.7|1.51|1.2|70.1') && rd.pipes.includes('中段|200A|63.2|3.38|1.2|256.3') && rd.pipes.includes('中段|50A|6.87|1|1.2|8.2'));
chk('検定 12 行（曲げ・せん断・たわみ・柱の組合せ）が読める。小梁の曲げは 17.6 / 156、スパン 1140', rd.nChecks === 12 && rd.b2 && rd.b2.limit === 156 && rd.b2.span === 1140 && near(rd.b2.ratio, 17.6 / 156, 0.01));
chk('柱の検定は長期 0.035・短期 0.085 で、M・N と、割った断面係数の軸まで読む', rd.col.length === 2 && rd.col.some(c => c.term === 'long' && near(c.ratio, 0.035, 0.03) && c.M === 0.127 && c.N === 1.92) && rd.col.some(c => c.term === 'short' && near(c.ratio, 0.085, 0.03) && c.M === 1.39 && c.N === 2.91 && c.axis === 'x'));
chk('例の文字には、会社や案件の名前が入っていない', rd.noNames && rd.sample === true);
chk('細切れの文字（上付きの 2、空白で分かれた数字）も、同じ行にまとめて読める', rd.lines.includes('σb=M/Z=17.6N/mm2<fb=156N/mm2OK') && rd.fragCond.kh === 1.5 && rd.fragCond.accessory === 1.2 && rd.fragCond.fb === 156 && rd.fragCond.fs === 90.4 && rd.fragPipes.join() === '150A|38.7|1.51|1.2|70.1' && rd.fragChecks.length === 1 && rd.fragChecks[0].kind === 'bend' && rd.fragChecks[0].value === 17.6 && rd.fragChecks[0].limit === 156 && rd.fragChecks[0].spec === 'L-65x65x6');
chk('検定の行がない文字は、理由を言って読み込まない', /見つかりません/.test(rd.bad || ''));

// ===== (3) サンプルと突き合わせ =====
const mt = await page.evaluate(async () => { const st = await import('./js/ui/strength.js'); const cc = await import('./js/ui/calcCompare.js'); const cs = await import('./js/import/calcsheet.js'); const eng = await import('./js/bim/strength.js');
  app.loadPumpUnit(); app.refreshAll(); const s = eng.settingsOf(app.project); const inst = app.model.instances[0]; const b = cc.bestMatch(app, st.strengthOf); const r = b.mt; const row = (kind, term, name) => r.rows.find(x => x.kind === kind && x.term === term && (!name || x.name === name));
  const colS = r.rows.find(x => x.kind === 'comb' && x.term === 'short'), colL = r.rows.find(x => x.kind === 'comb' && x.term === 'long'); const b2 = r.rows.find(x => x.kind === 'bend' && x.value === 17.6);
  return { cond: { kh: eng.khOf(s), kv: s.kvRatio, acc: s.pipeAccessory, noReduce: s.noReduce, type: s.anchorType, angle: s.angleMethod }, hasCalc: !!app.project.strengthCalc?.sample, extras: st.extraLoadsOf(inst).map(x => `${x.kg}`), ratio: b.res.ratio, ok: b.res.ok, counts: r.counts, nRows: r.rows.length, matched: r.matched,
    loads: r.loads.map(l => ({ n: l.nominal, ref: l.ref.kg, kg: l.kg, st: l.status, extra: !!l.viaExtra })), b2: b2 && { now: b2.now?.ratio, ref: b2.ratio, st: b2.status, n: b2.n }, colS: colS && { now: colS.now?.ratio, M: colS.now?.M, ref: colS.ratio, refM: colS.M, st: colS.status, why: colS.why.join(' ') }, colL: colL && { now: colL.now?.ratio, st: colL.status },
    shearWhy: r.rows.filter(x => x.kind === 'shear').map(x => x.why.join(' ')).join(' | '), others: r.others.map(o => ({ label: o.label, ratio: +o.ratio.toFixed(2) })), line: cs.calcSummaryLine(r, '結果'), labels: cs.STATUS_LABEL, same: cs.calcConditions(app.project.strengthCalc, { KH: eng.khOf(s), seismic: s.seismic, kvRatio: s.kvRatio, pipeAccessory: s.pipeAccessory, contents: s.contents, noReduce: s.noReduce, F: s.F, angleMethod: s.angleMethod }).same }; });
log('mt', mt);
chk('サンプルの架台は、計算書の条件（KH 1.5・鉛直なし・割増 1.2・低減なし・接着系アンカー）で開き、計算書の例が入っている', mt.cond.kh === 1.5 && mt.cond.kv === 0 && mt.cond.acc === 1.2 && mt.cond.noReduce === true && mt.cond.type === 'chemical' && mt.cond.angle === 'geometric' && mt.hasCalc && mt.same === true);
chk('サンプルは計算書の条件でも OK（検定比 0.6〜0.85）', mt.ok === true && mt.ratio > 0.6 && mt.ratio < 0.85);
chk('配管の重さ 5 行がすべて「合う」（150A 70.1・100A 37.9・200A 256.3 kg は差 1 kg 以内、65A・50A は配管のほかの荷重として）', mt.loads.length === 5 && mt.loads.every(l => l.st === 'same' && Math.abs(l.kg - l.ref) <= 1) && mt.loads.filter(l => l.extra).length === 2 && mt.extras.join(',') === '13.3,8.2');
chk('検定 12 行すべてに相手の部材が見つかり、結果は「合う・近い・要確認」に分かれる（判定が逆になる行はない）', mt.nRows === 12 && mt.matched === 12 && mt.counts.none === 0 && mt.counts.flip === 0 && mt.counts.same + mt.counts.near + mt.counts.check === 12 && mt.counts.same >= 4);
chk('小梁の曲げは「合う」か「近い」', mt.b2 && ['same', 'near'].includes(mt.b2.st) && mt.b2.n >= 1);
chk('柱の短期は、曲げモーメントは近い（計算書 1.39 kN·m に対し ±10%）が、検定比が違うので「要確認」になり、軸の取り方の違いを説明する', mt.colS && Math.abs(mt.colS.M - 1.39) <= 0.14 && mt.colS.st === 'check' && mt.colS.now > mt.colS.ref && mt.colS.now < 1 && /軸/.test(mt.colS.why));
chk('せん断の行には、式の単位を確かめる注意が付く', /単位/.test(mt.shearWhy));
chk('計算書にない照査（アンカー板・アンカー引抜など）も一覧に出て、すべて 1.0 以下', mt.others.length >= 3 && mt.others.some(o => /アンカー|板/.test(o.label)) && mt.others.every(o => o.ratio <= 1));
chk('結果の言い方は「合う・近い・要確認・判定が違う・相手なし」', mt.labels.same === '合う' && mt.labels.near === '近い' && mt.labels.check === '要確認' && mt.labels.flip === '判定が違う' && /合う \d+・近い \d+・要確認 \d+/.test(mt.line));

// ===== (4) 画面: 計算書と比べる =====
await page.evaluate(async () => { const st = await import('./js/ui/strength.js'); st.openStrength(app); }); await page.waitForSelector('#stCmp', { timeout: 10000 }); await page.waitForTimeout(400);
const top = await page.evaluate(() => ({ calcLine: document.querySelector('#stCalcLine')?.textContent || '', cond: document.querySelector('#stCond')?.textContent || '' })); log('top', top);
chk('強度の画面の条件の欄に、割増・低減なし・接着系アンカーと、計算書との突き合わせの 1 行が出る', /割増/.test(top.cond) && /低減/.test(top.cond) && /接着系/.test(top.cond) && /合う \d+/.test(top.calcLine));
await page.click('#stCmp'); await page.waitForSelector('#ccBox', { timeout: 10000 }); await page.waitForTimeout(400);
const ui0 = await page.evaluate(() => { const q = s => document.querySelector(s); const all = s => [...document.querySelectorAll(s)]; return { name: q('#ccName')?.textContent || '', cond: all('#ccCond tbody tr').map(tr => tr.dataset.k + ':' + tr.dataset.same), apply: q('#ccApply')?.textContent, applyDis: q('#ccApply')?.disabled, revert: !!q('#ccRevert'), sum: q('#ccSum')?.textContent || '', loads: all('#ccLoads tbody tr').map(tr => tr.dataset.nominal + ':' + tr.dataset.status), checks: all('#ccChecks tbody tr').map(tr => tr.dataset.kind + ':' + tr.dataset.term + ':' + tr.dataset.status), why: all('#ccChecks [data-why]').length, others: all('#ccOthers tbody tr').length, notes: all('#ccNotes li').length, xls: q('#stCmpXlsHead')?.textContent || '', nullText: /null|undefined|NaN/.test(q('#ccBox').innerText), wide: q('#ccChecks').scrollWidth <= q('#ccChecks').parentElement.clientWidth + 2 }; });
log('ui0', ui0);
chk('「計算書と比べる」に、読み込んだ計算書の名前、条件 7 行（すべて同じ）、配管 5 行、検定 12 行、計算書にない照査、見方の説明が並ぶ', /例/.test(ui0.name) && ui0.cond.length === 7 && ui0.cond.every(c => c.endsWith(':1')) && ui0.applyDis === true && ui0.loads.length === 5 && ui0.checks.length === 12 && ui0.others >= 3 && ui0.notes >= 4 && ui0.why >= 3 && !ui0.nullText);
chk('Excel の表と 1 行ずつ比べる欄は、その下に残っている', /Excel/.test(ui0.xls));
// 条件を初期値に戻すと「違う」が出て、ボタンで計算書に合わせられる。合わせる前にも戻せる
await page.evaluate(async () => { app.project.strength = null; app.project.strengthPrev = null; const st = await import('./js/ui/strength.js'); document.querySelectorAll('.modal-back').forEach(m => m.remove()); st.openStrength(app); }); await page.waitForSelector('#stCmp'); await page.click('#stCmp'); await page.waitForSelector('#ccApply'); await page.waitForTimeout(300);
const ui1 = await page.evaluate(() => ({ diff: [...document.querySelectorAll('#ccCond tbody tr[data-same="0"]')].map(tr => tr.dataset.k), dis: document.querySelector('#ccApply').disabled, txt: document.querySelector('#ccApply').textContent })); log('ui1', ui1);
chk('初期値の条件では、水平震度・鉛直震度・割増・低減・山形鋼の軸が「違う」と出る', ['kh', 'kv', 'acc', 'noReduce', 'angle'].every(k => ui1.diff.includes(k)) && ui1.dis === false && /合わせる/.test(ui1.txt));
await page.click('#ccApply'); await page.waitForTimeout(700);
const ui2 = await page.evaluate(async () => { const eng = await import('./js/bim/strength.js'); const s = eng.settingsOf(app.project); return { kh: eng.khOf(s), acc: s.pipeAccessory, noReduce: s.noReduce, diff: document.querySelectorAll('#ccCond tbody tr[data-same="0"]').length, revert: !!document.querySelector('#ccRevert'), prev: !!app.project.strengthPrev }; }); log('ui2', ui2);
chk('「計算書の条件に合わせる」で、条件が計算書と同じになり、「合わせる前に戻す」が出る', ui2.kh === 1.5 && ui2.acc === 1.2 && ui2.noReduce === true && ui2.diff === 0 && ui2.revert && ui2.prev);
await page.click('#ccRevert'); await page.waitForTimeout(700);
const ui3 = await page.evaluate(async () => { const eng = await import('./js/bim/strength.js'); const s = eng.settingsOf(app.project); return { kh: eng.khOf(s), acc: s.pipeAccessory, noReduce: s.noReduce, strength: app.project.strength, prev: app.project.strengthPrev }; }); log('ui3', ui3);
chk('「合わせる前に戻す」で、もとの条件に戻る', ui3.acc === 1 && ui3.noReduce === false && ui3.kh !== 1.5 && ui3.strength == null && ui3.prev == null);
// 外す → 例で試す
await page.click('#ccClear'); await page.waitForTimeout(500); const cleared = await page.evaluate(() => ({ calc: app.project.strengthCalc, cond: !!document.querySelector('#ccCond'), sample: !!document.querySelector('#ccSample') }));
await page.click('#ccSample'); await page.waitForSelector('#ccChecks', { timeout: 10000 }); const again = await page.evaluate(() => ({ n: document.querySelectorAll('#ccChecks tbody tr').length, calc: !!app.project.strengthCalc }));
chk('「外す」で計算書が外れ、「計算書の例で試す」でもう一度入る', cleared.calc == null && !cleared.cond && cleared.sample && again.n === 12 && again.calc);
// 文字のファイルを読み込む（PDF と同じ入口）
const txt = await page.evaluate(async () => { const cc = await import('./js/ui/calcCompare.js'); const c = await cc.importCalcFile(app, new File([cc.SAMPLE_CALC_TEXT], '計算書.txt', { type: 'text/plain' })); return { name: c.name, n: c.checks.length, sample: !!c.sample, saved: app.project.strengthCalc === c }; }); log('txt', txt);
chk('文字のファイル（.txt）からも計算書を読み込める', txt.n === 12 && txt.name === '計算書.txt' && !txt.sample && txt.saved);
// PDF と保存
const pdf = await page.evaluate(async () => { const U = await import('./js/ui/strength.js'); const cc = await import('./js/ui/calcCompare.js'); const col = (t, w, a) => ({ t, w, a }); const secs = cc.calcPdfSections(app, U.strengthOf, 9, col); globalThis.__anglexCapture = []; await U.exportStrengthPdf(app); const c = globalThis.__anglexCapture; globalThis.__anglexCapture = null; const before = (() => { const p = app.project.strengthCalc; app.project.strengthCalc = null; return p; })(); globalThis.__anglexCapture = []; await U.exportStrengthPdf(app); const c2 = globalThis.__anglexCapture; globalThis.__anglexCapture = null; app.project.strengthCalc = before;
  return { secs: secs.length, head: secs[0]?.heading || '', rows: secs.map(s => s.table?.rows.length || 0), size: c[0]?.blob.size, size0: c2[0]?.blob.size }; }); log('pdf', pdf);
chk('強度計算書 PDF に「手計算の計算書との突き合わせ」の章（条件・配管・検定・計算書にない照査）が入る', pdf.secs === 4 && /突き合わせ/.test(pdf.head) && pdf.rows[0] === 7 && pdf.rows[1] === 5 && pdf.rows[2] === 12 && pdf.size > pdf.size0 && pdf.size0 > 1000);
const keep = await page.evaluate(async () => { const data = app.serialize ? app.serialize() : null; const src = (await (await fetch('./js/main.js')).text()); return { ser: data ? !!(data.project?.strengthCalc || data.strengthCalc) : null, white: /strengthCalc/.test(src) && /strengthPrev/.test(src) }; }); log('keep', keep);
chk('読み込んだ計算書は、案件のデータと一緒に保存される', keep.white && keep.ser !== false);
await page.evaluate(() => document.querySelectorAll('.modal-back').forEach(m => m.remove()));

// ===== (5) 図面の記号表 =====
await reset();
const mk = await page.evaluate(async () => { const uf = await import('./js/import/unitframe.js'); const nm = await import('./js/core/naming.js'); const rules = nm.namingOf(app.project); const T = (text, x, y, page = 1) => ({ text, x, y, page, h: 8 });
  const table = [T('記号', 45, 116), T('鋼 材 名', 78, 116), T('H100', 45, 107), T('H100x100x6/8', 66, 107), T('C100', 45, 97), T('C-125x65x6x8', 66, 97), T('A50', 45, 88), T('L50x50x6', 66, 88), T('備考', 45, 60), T('錆止め塗装', 66, 60)];
  const one = [T('符号', 300, 116), T('部材名', 340, 116), T('G1 H-150x75x5x7', 300, 105), T('B1 L-65x65x6', 300, 94)];
  const t1 = uf.readMarkTable(table, rules); const t2 = uf.readMarkTable(one, rules); const none = uf.readMarkTable([T('記号', 45, 116), T('H100', 45, 107)], rules);
  const diff = nm.aliasDiff(t1, rules); const proj = { naming: null }; const added = nm.mergeAlias(proj, diff); const after = nm.aliasDiff(t1, nm.namingOf(proj)); const again = nm.mergeAlias(proj, after);
  return { t1: t1.map(m => `${m.mark}=${m.spec}`), t2: t2.map(m => `${m.mark}=${m.spec}`), none: none.length, diff: diff.map(d => `${d.mark}:${d.status}:${d.cur || ''}`), added, after: after.map(d => d.status), again, c100: nm.canonSpec('C100', nm.namingOf(proj)), a50: nm.canonSpec('A50', nm.namingOf(proj)), a50before: nm.canonSpec('A50', rules) }; });
log('mk', mk);
chk('図面の記号表（記号 | 鋼材名）から、記号と鋼材の組を読む。1 つの文字に記号と鋼材が並ぶ表も読める。表でないものは読まない', mk.t1.join(',') === 'H100=H-100x100x6x8,C100=C-125x65x6x8,A50=L-50x50x6' && mk.t2.join(',') === 'G1=H-150x75x5x7,B1=L-65x65x6' && mk.none === 0);
chk('今の読み替えと比べて「同じ・違う・新しい」に分ける', mk.diff[0] === 'H100:same:H-100x100x6x8' && mk.diff[1] === 'C100:conflict:C-100x50x5x7.5' && mk.diff[2].startsWith('A50:new'));
chk('読み替えに足すと、新しい 1 件と違う 1 件だけが案件に入り、その記号が鋼材として読めるようになる。もう一度足しても増えない', mk.added === 2 && mk.after.every(s => s === 'same') && mk.again === 0 && mk.c100 === 'C-125x65x6x8' && mk.a50 === 'L-50x50x6' && mk.a50before !== 'L-50x50x6');

// ===== (6) DXF の 1 段の架台 =====
const T = (t, x, y, h = 60) => `0\nTEXT\n8\nTXT\n10\n${x}\n20\n${y}\n40\n${h}\n1\n${t}\n`;
const D = (m, x, y) => `0\nDIMENSION\n8\nDIM\n10\n${x}\n20\n${y}\n11\n${x}\n21\n${y}\n13\n0\n23\n0\n14\n${m}\n24\n0\n42\n${m}\n1\n<>\n`;
const rep = (t, n, x, y) => Array.from({ length: n }, (_, i) => T(t, x + i * 400, y)).join('');
const dxf = '0\nSECTION\n2\nENTITIES\n' + T('ユニット架台 平面図', 1500, -400, 100) + T('正面図', 7000, -400, 100)
  + D(3000, 1500, 1400) + D(3000, 1500, 1600) + D(1500, 750, 1300) + D(1500, 2250, 1300) + D(900, -300, 450) + D(900, 3400, 450)
  + D(1200, 6400, 600) + D(3000, 7500, 1500) + T('80A', 7200, 1300) + T('65A', 8200, 1300)
  + rep('H100', 4, 200, 950) + rep('C100', 4, 300, 800) + rep('A50', 4, 400, 300)
  + T('記号', 5000, -1000) + T('鋼材名', 5600, -1000) + T('H100', 5000, -1120) + T('H100x100x6/8', 5600, -1120) + T('C100', 5000, -1240) + T('C-125x65x6x8', 5600, -1240) + T('A50', 5000, -1360) + T('L50x50x6', 5600, -1360)
  + T('M16 接着系アンカー 埋込み 110', 1500, -900) + T('溶融亜鉛めっき仕上げ', 1500, -1100) + '0\nENDSEC\n0\nEOF\n';
const its = await page.evaluate(async dxf => { const { parseDXF } = await import('./js/import/dxf.js'); const uf = await import('./js/import/unitframe.js'); const its = uf.itemsOfDxf(parseDXF(dxf)); return { n: its.length, dims: its.filter(i => /^\d+(\.\d+)?$/.test(i.text)).map(i => +i.text).sort((a, b) => a - b), txt: its.some(i => i.text === 'ユニット架台 平面図') }; }, dxf); log('its', its);
chk('DXF の文字と寸法（寸法線の実測値）が、PDF と同じ形の文字の一覧になる', its.txt && its.dims.join(',') === '900,900,1200,1500,1500,3000,3000,3000');
await page.evaluate(async dxf => { const { importFiles } = await import('./js/ui/importer.js'); await importFiles(app, [new File([dxf], 'unit_single.dxf', { type: 'application/dxf' })]); }, dxf);
await page.waitForSelector('#unitCard', { timeout: 20000 }); await page.waitForTimeout(400);
const du = await page.evaluate(() => { const u = app.drawing.rec.unit; const q = s => document.querySelector(s); return { kind: app.drawing.kind, p: u.params, src: u.src, single: u.single, anchor: u.anchor, marks: u.marks.map(m => m.mark + ':' + m.status), status: u.status, h3: q('#unitCard h3').textContent, rows: [...document.querySelectorAll('#ufMarks tr')].map(tr => tr.dataset.mark + ':' + tr.dataset.status), chk: q('#ufAddMarks')?.checked, anchorTxt: q('#ufAnchor')?.textContent || '', d2: q('#ufFields [data-k="D2"]').value, d2min: q('#ufFields [data-k="D2"]').min, h2tag: q('#unitCard [data-src="H2"]').textContent, svgs: document.querySelectorAll('#unitCard .uf-views svg').length }; });
log('du', du);
chk('DXF の図面も、ユニット架台 1 台として読める（全長 3000・2 スパン・奥行 900・高さ 1200）', du.kind === 'dxf' && du.p.L === 3000 && du.p.bays === 2 && du.p.D1 === 900 && du.p.H1 === 1200 && du.svgs === 3);
chk('中段の図がなく奥行の内訳もないので、1 段の架台として読む（手前の奥行 0、中段の高さは使わない、配管は上段だけ）', du.single === true && du.p.D2 === 0 && du.d2 === '0' && du.d2min === '0' && /1 段/.test(du.h3) && /使わない/.test(du.h2tag) && du.p.pipesTop === '80A,65A' && !du.p.pipesMid);
chk('鋼材は、今の読み替えより図面の記号表を優先して読む（C100 = C-125x65x6x8、A50 = L-50x50x6）', du.p.colSpec === 'H-100x100x6x8' && du.p.beamSpec === 'C-125x65x6x8' && du.p.subSpec === 'L-50x50x6');
chk('カードに記号表 3 行（同じ・違う・新しい）と「読み替えに足す」のチェック、接着系アンカー（M16・埋込み 110）が出る', du.rows.join(',') === 'H100:same,C100:conflict,A50:new' && du.chk === true && du.anchor.type === 'chemical' && du.anchor.embed === 110 && du.p.anchorM === 'M16' && /接着系/.test(du.anchorTxt) && /110/.test(du.anchorTxt) && du.p.finish === 'HDZ');
await page.click('#ufPlace'); await page.waitForFunction(() => app.model.instances.length === 1, null, { timeout: 10000 });
/* 通知は 5 秒で消える。下の計算（モジュールの読み込みを含む）のあとで読むと、消えたあとになることがあるので、置いた直後に読んでおく */
const placedToast = await page.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' ')); await page.waitForTimeout(1500);
const placed = await page.evaluate(async () => { const st = await import('./js/ui/strength.js'); const eng = await import('./js/bim/strength.js'); const nm = await import('./js/core/naming.js'); const inst = app.model.instances[0]; const parts = app.instanceParts(inst); const mem = parts.filter(p => p.kind === 'member'); const res = st.strengthOf(app, inst); const s = eng.settingsOf(app.project);
  return { fam: app.model.familyOf(inst).id, famName: app.model.familyOf(inst).name, alias: app.project.naming?.alias, type: s.anchorType, emb: s.anchorEmbedChem.M16, a16: eng.anchorOf(s, 'M16'), mid: mem.filter(m => /中段|中桁|柱 中/.test(m.name)).length, top: mem.filter(m => /上段/.test(m.name)).length, cols: mem.filter(m => /^柱/.test(m.name)).length, beam: mem.filter(m => /上段 桁/.test(m.name))[0]?.spec, pipes: parts.filter(p => p.kind === 'pipe').map(p => p.nominal), anchors: parts.filter(p => p.kind === 'anchor').length, bad: parts.filter(x => /null|NaN/.test(JSON.stringify(x))).length, ok: res.ok, ratio: res.ratio, err: res.error || null, c100: nm.canonSpec('C100', nm.namingOf(app.project)), toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' ') }; });
placed.toast = placedToast; log('placed', placed);
chk('置くと、1 段の架台（柱 6 本、中段の部材なし、桁は C-125、配管は上段の 2 本、アンカー 8 本）になり、強度も計算できる', placed.fam === 'pump_unit' && placed.cols === 6 && placed.mid === 0 && placed.top > 0 && placed.beam === 'C-125x65x6x8' && placed.pipes.join(',') === '80A,65A' && placed.anchors === 8 && placed.bad === 0 && !placed.err && placed.ratio > 0 && placed.ratio < 1 && placed.ok);
chk('置くときに、記号 2 件が案件の読み替えに入り、強度計算のアンカーが接着系（M16・埋込み 110 mm）になる', placed.alias?.length === 2 && placed.c100 === 'C-125x65x6x8' && placed.type === 'chemical' && placed.emb === 110 && placed.a16.chem && placed.a16.le === 110 && /記号 2 件/.test(placed.toast) && /接着系/.test(placed.toast));
chk('型の名前は「ポンプユニット架台」（1 段にも 2 段にも使う）', placed.famName === 'ポンプユニット架台');
// チェックを外して置くと、読み替えには足さない（この図面だけ表の値で読む）
await reset();
await page.evaluate(async dxf => { const { importFiles } = await import('./js/ui/importer.js'); await importFiles(app, [new File([dxf], 'unit_single.dxf', { type: 'application/dxf' })]); }, dxf);
await page.waitForSelector('#unitCard', { timeout: 20000 }); await page.waitForTimeout(300); await page.evaluate(() => { document.querySelector('#ufAddMarks').click(); }); await page.click('#ufPlace'); await page.waitForFunction(() => app.model.instances.length === 1, null, { timeout: 10000 }); await page.waitForTimeout(600);
const noAdd = await page.evaluate(async () => { const inst = app.model.instances[0]; return { alias: app.project.naming?.alias?.length || 0, beam: app.instanceParts(inst).find(p => p.kind === 'member' && /上段 桁/.test(p.name))?.spec }; }); log('noAdd', noAdd);
chk('チェックを外すと、読み替えには足さず、この架台だけ図面の表の鋼材で組み立てる', noAdd.alias === 0 && noAdd.beam === 'C-125x65x6x8');

// ===== (7) 型: 1 段と 2 段 =====
const fam = await page.evaluate(async () => { const { familyById } = await import('./js/bim/families.js'); const { resolveParams } = await import('./js/bim/params.js'); const { summarize } = await import('./js/bim/weight.js'); const eng = await import('./js/bim/strength.js'); const f = familyById('pump_unit'); const mk = v => f.parts(resolveParams(f.params, v));
  const info = v => { const parts = mk(v); const mem = parts.filter(p => p.kind === 'member'); const zs = mem.flatMap(m => [m.pl.pos[2], m.pl.pos[2] + m.pl.basis[2][2] * m.length]); const a = eng.analyzeParts(parts, eng.settingsOf({}), {}); return { mem: mem.length, mid: mem.filter(m => /中段|中桁|柱 中/.test(m.name)).length, cols: mem.filter(m => /^柱/.test(m.name)).length, depth: Math.round(Math.max(...zs) - Math.min(...zs)), pipes: parts.filter(p => p.kind === 'pipe').length, kg: Math.round(summarize(parts.filter(p => !p.ref)).steelNet), ok: a.ok, bad: parts.filter(x => /null|NaN/.test(JSON.stringify(x))).length }; };
  return { two: info({}), one: info({ D2: 0 }), small: info({ D2: 150 }), d2: f.params.find(p => p.key === 'D2') }; }); log('fam', fam);
chk('型の「手前の奥行 D2」を 0 にすると 1 段になる: 柱 9 本が 6 本、中段の部材がなくなり、奥行は D1 だけ、鋼材も軽くなる。2 段は今までどおり', fam.two.cols === 9 && fam.two.mid > 0 && fam.one.cols === 6 && fam.one.mid === 0 && fam.one.depth < fam.two.depth && fam.one.kg < fam.two.kg && fam.one.pipes === 2 && fam.two.pipes === 3 && fam.one.bad === 0 && fam.one.ok && fam.d2.min === 0);
chk('D2 が小さすぎる値（200 未満）のときも、1 段として組み立てる', fam.small.cols === 6 && fam.small.mid === 0 && fam.small.bad === 0);

// ===== (8) 架台でない図面: 記号表のカード =====
await reset();
await page.evaluate(async () => { const { showRecognition } = await import('./js/ui/importer.js'); const uf = await import('./js/import/unitframe.js'); const nm = await import('./js/core/naming.js'); const T = (text, x, y) => ({ text, x, y, page: 1, h: 8 });
  const items = [T('部材図', 300, 500), T('L-50x50x6 L=600', 100, 400), T('記号', 45, 116), T('鋼材名', 78, 116), T('A50', 45, 107), T('L50x50x6', 78, 107), T('H100', 45, 98), T('H100x100x6/8', 78, 98)];
  const rec = { members: [], notes: [], unit: uf.recognizeUnitFrame(items, nm.namingOf(app.project)) }; if (!rec.unit) rec.markTable = uf.readMarkTable(items, nm.namingOf(app.project)); app.setDrawing({ kind: 'pdf', name: '部材図.pdf', pdf: { numPages: 1, items, pages: [] }, rec }); app.shell?.goStep(2); showRecognition(app, { name: '部材図.pdf', kind: 'PDF（ベクター）', rec, stats: { pages: 1, texts: items.length } }); });
await page.waitForSelector('#markCard', { timeout: 10000 }); const mc0 = await page.evaluate(() => ({ unit: !!document.querySelector('#unitCard'), rows: [...document.querySelectorAll('#markCard tr')].map(tr => tr.dataset.mark + ':' + tr.dataset.status), btn: document.querySelector('#mkAdd')?.textContent || '' }));
await page.click('#mkAdd'); await page.waitForTimeout(400);
const mc1 = await page.evaluate(async () => { const nm = await import('./js/core/naming.js'); return { alias: app.project.naming?.alias, a50: nm.canonSpec('A50', nm.namingOf(app.project)), dis: document.querySelector('#mkAdd').disabled, rows: [...document.querySelectorAll('#markCard tr')].map(tr => tr.dataset.status) }; }); log('mc', { mc0, mc1 });
chk('架台として読めない図面でも、記号表があれば「図面の記号表が読めました」と出て、ボタンで案件の読み替えに足せる', !mc0.unit && mc0.rows.join(',') === 'A50:new,H100:same' && /1 件/.test(mc0.btn) && mc1.alias?.length === 1 && mc1.a50 === 'L-50x50x6' && mc1.dis && mc1.rows.every(s => s === 'same'));

log('errs', errs); chk('ページのエラーがない', errs.length === 0);
