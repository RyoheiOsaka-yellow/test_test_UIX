// 分解図の番号（バルーン）と「いまの見せ方」の札: 番号が画面の上に透けない・3D の枠からはみ出さない・あとから消せる、
// 単独表示と分解を重ねても部品が隠れたままにならない、重なる番号を間引く、分解図 PDF
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
const v2 = await page.evaluate(() => !!app.shell);
// いまの状態を読む。leak = 3D の枠の外で、いちばん手前に出ているラベル。overModal = 開いている画面の上に出ているラベル
const state = () => page.evaluate(() => { const vp = document.getElementById('viewport').getBoundingClientRect(); const all = [...document.querySelectorAll('.v-label')].filter(e => e.getClientRects().length && getComputedStyle(e).display !== 'none'); const bl = all.filter(e => e.classList.contains('balloon-lbl'));
  const top = e => { const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null; const t = document.elementFromPoint(x, y); return (t === e || e.contains(t)) ? [x, y] : null; };
  const leak = all.filter(e => { const p = top(e); return p && (p[0] < vp.left || p[0] > vp.right || p[1] < vp.top || p[1] > vp.bottom); }).length; const overModal = document.querySelector('.modal') ? all.filter(e => top(e)).length : 0;
  const rs = bl.map(e => e.getBoundingClientRect()); let overlap = 0; for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const a = rs[i], b = rs[j]; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) overlap++; }
  const g = app.balloonInst ? app.groups.get(app.balloonInst) : app.groups.get(app.model.instances[0]?.id); const bar = document.getElementById('vsBar');
  return { shown: bl.length, leak, overModal, overlap, inst: app.balloonInst || null, ribbon: document.getElementById('chkBalloons')?.checked ?? null, card: document.querySelector('#explodeHost input[data-balloon-chk]')?.checked ?? null, modalChk: document.querySelector('.explode-modal input[data-balloon-chk]')?.checked ?? null,
    chips: bar ? [...bar.querySelectorAll('.vs-chip')].map(c => c.dataset.vs).join(',') : 'none', chipText: bar?.textContent || '', isolated: !!app.isolated, exploded: app.viewer.exploded || 0, meshes: g ? g.children.filter(c => c.visible).length : -1, slider: document.getElementById('rngExplode')?.value ?? null, modals: document.querySelectorAll('.modal-back').length, toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join('|') }; });
const settle = () => page.waitForTimeout(350);
const closeModal = () => page.evaluate(() => document.querySelector('.modal-back:last-of-type .modal-head .icon-btn')?.click());

await page.evaluate(() => { document.querySelectorAll('.modal-back,.guide-ov').forEach(m => m.parentNode.removeChild(m)); app.freshModel(); app.loadPumpUnit(); app.refreshAll(); if (app.shell) app.shell.enterApp(4); app.viewer.fit(); app.select(app.model.instances[0].id); window.scrollTo(0, 0); });
await settle();
const layer = await page.evaluate(() => { const st = app.viewer.labelRenderer.domElement.style; return { overflow: st.overflow, isolation: st.isolation }; });
chk('ラベルの層は 3D の枠で切り取り、重なり順を層の中に閉じる', layer.overflow === 'hidden' && layer.isolation === 'isolate');
const s0 = await state(); log('s0', s0);
chk('はじめは番号も札も出ていない', s0.shown === 0 && s0.inst === null && s0.chips === '' && s0.exploded === 0 && !s0.isolated);

if (!v2) {
  // ===== v1: 分解図の画面 =====
  await page.evaluate(() => document.getElementById('btnExplodeView').click()); await page.waitForSelector('.explode-modal'); await settle(); const a1 = await state(); log('a1', a1);
  chk('分解図の画面を開くと番号が出るが、画面（モーダル）の上には 1 つも透けない', a1.inst && a1.modalChk === true && a1.overModal === 0 && a1.leak === 0);
  await closeModal(); await settle(); const a2 = await state(); log('a2', a2);
  chk('何も触らずに閉じると、画面が自動で出した番号は一緒に消える', a2.inst === null && a2.shown === 0 && a2.ribbon === false && a2.chips === '');
  await page.evaluate(() => document.getElementById('btnExplodeView').click()); await page.waitForSelector('.explode-modal');
  await page.evaluate(() => { const c = document.querySelector('.explode-modal input[data-balloon-chk]'); c.click(); c.click(); }); await closeModal(); await settle(); const a3 = await state(); log('a3', a3);
  chk('「3D に番号」に自分で印を付けたときは、閉じたあとも番号が残り、リボンの印も付く', a3.inst && a3.shown > 10 && a3.ribbon === true);
  chk('番号が出ている間は、3D の上に札が出て、部材の名前と部品の数が分かる', a3.chips === 'balloons' && /番号を表示中/.test(a3.chipText) && /PU-1/.test(a3.chipText) && /106 部品/.test(a3.chipText) && /番号を消す/.test(a3.chipText));
  chk('重なる番号は間引く（出ている番号どうしは重ならない）。3D の枠の外には出ない', a3.overlap === 0 && a3.shown < 106 && a3.leak === 0 && /寄ると出ます/.test(a3.chipText));
  await page.evaluate(() => document.getElementById('btnSchedules').click()); await page.waitForSelector('.modal'); await settle(); const a4 = await state(); await closeModal(); await settle();
  chk('番号を出したまま、ほかの画面（集計表）を開いても、その上に番号は出ない', a4.modals === 1 && a4.overModal === 0 && a4.inst);
  // 単独表示 → 分解 → 閉じる
  await page.evaluate(() => document.getElementById('btnExplodeView').click()); await page.waitForSelector('.explode-modal');
  await page.evaluate(() => { document.querySelector('.explode-modal tbody tr').click(); const r = document.querySelector('.explode-modal input[type=range]'); r.value = 0.5; r.dispatchEvent(new Event('input', { bubbles: true })); }); await closeModal(); await settle(); const a5 = await state(); log('a5', a5);
  chk('1 行を単独表示にして分解し、閉じると、札が 3 つ（番号・単独表示・分解）出る。番号は見えている部品だけに付く', a5.chips === 'balloons,isolated,exploded' && a5.isolated && a5.exploded === 0.5 && a5.shown === 1 && a5.meshes < 20);
  await page.keyboard.press('Escape'); await settle(); const a6 = await state(); await page.keyboard.press('Escape'); await settle(); const a7 = await state(); log('a6', a6); log('a7', a7);
  chk('Esc の 1 回目で単独表示を戻し、2 回目で番号を消す', !a6.isolated && a6.chips === 'balloons,exploded' && a6.shown > 10 && a7.inst === null && a7.shown === 0 && a7.chips === 'exploded' && a7.ribbon === false);
  await page.evaluate(() => document.getElementById('vsExplodeOff').click()); await settle(); const a8 = await state(); log('a8', a8);
  chk('札の「元に戻す」で分解が戻り、スライダーも 0 になる', a8.exploded === 0 && a8.slider === '0' && a8.chips === '');
  chk('単独表示と分解を重ねて使ったあとも、部品が隠れたままにならない（表示されている部品の数が、はじめと同じ）', a8.meshes === s0.meshes && s0.meshes > 300);
  // 順番を変えてもう一度（分解 → 単独表示 → 分解を戻す → 単独表示を戻す）
  const mix = await page.evaluate(() => { const id = app.model.instances[0].id; const g = app.groups.get(id); const n = () => g.children.filter(c => c.visible).length; const n0 = n(); app.viewer.setExplode(0.4, g); const nEx = n(); app.isolatePart({ instId: id, index: 0 }); const nIso = n(); app.viewer.setExplode(0, g); const nMid = n(); app.isolatePart(null); const n1 = n(); app.isolatePart({ instId: id, index: 3 }); app.viewer.setExplode(0.7, g); app.viewer.setExplode(0.2, g); app.isolatePart(null); app.viewer.setExplode(0, g); const n2 = n(); app.drawLevels(); return { n0, nEx, nIso, nMid, n1, n2 }; });
  log('mix', mix);
  chk('分解の間は溶接だけを隠し、どの順番で戻しても、すべての部品が元どおりに出る', mix.nEx < mix.n0 && mix.nIso < 20 && mix.n1 === mix.n0 && mix.n2 === mix.n0);
  // リボンの印
  await page.evaluate(() => document.getElementById('chkBalloons').click()); await settle(); const b1 = await state(); await page.evaluate(() => document.getElementById('vsBalloonsOff').click()); await settle(); const b2 = await state();
  chk('リボンの「3D に番号」で出した番号も、札の「番号を消す」で消え、リボンの印も外れる', b1.inst && b1.ribbon === true && b1.chips === 'balloons' && b2.inst === null && b2.shown === 0 && b2.ribbon === false);
  await page.evaluate(() => { app.select(null); document.getElementById('chkBalloons').click(); }); await settle(); const b3 = await state();
  chk('何も選ばずにリボンの印を付けると、理由を知らせて、印は付かない', b3.inst === null && b3.ribbon === false && /部材を選んでください/.test(b3.toast));
  await page.evaluate(() => { app.select(app.model.instances[0].id); app.setBalloons(app.selection); app.isolatePart({ instId: app.selection, index: 0 }); app.freshModel(); app.loadDemo(); app.refreshAll(); }); await settle(); const b4 = await state(); log('b4', b4);
  chk('番号や単独表示を出したままモデルを替えると、指定も札も消える', b4.inst === null && b4.shown === 0 && b4.chips === '' && b4.ribbon === false);
  // ===== 分解図 PDF =====
  const pdf = await page.evaluate(async () => { const r = await import('./js/ui/reports.js'); const g = await import('./js/ui/pdfgen.js'); const small = r.explodedSections(app, app.model.instances[0]).find(s => s.image)?.image; app.freshModel(); app.loadPumpUnit(); app.refreshAll(); const inst = app.model.instances[0]; const secs = r.explodedSections(app, inst); const big = secs.find(s => s.image)?.image; let bytes = 0, err = null;
    try { const out = await g.buildReport({ title: '分解図  PU-1  ポンプユニット架台 3740×1750×1500', subtitle: 'サンプル：ポンプユニット架台', meta: [], sections: secs, footer: 'ANGLEX 分解図' }); bytes = out.length; } catch (e) { err = e.message; }
    return { small: small && { w: small.w, iw: small.iw, n: small.balloons.length }, big: big && { w: big.w, iw: big.iw, ih: big.ih, n: big.balloons.length }, bytes, err, exploded: app.viewer.exploded || 0 }; });
  log('pdf', pdf);
  chk('分解図 PDF は、部品が 40 個を超えると図を紙の幅いっぱいにし、撮る大きさも上げる（少ないときは今までどおり）', pdf.small && pdf.small.w === 360 && pdf.small.iw === 720 && pdf.big && pdf.big.w === 800 && pdf.big.iw === 1200 && pdf.big.n > 90);
  chk('106 個の番号が入った分解図 PDF を作れる。作ったあと、画面の分解の状態は変わらない', !pdf.err && pdf.bytes > 50000 && pdf.exploded === 0);
} else {
  // ===== v2: 4 つ目の画面のカード =====
  await page.evaluate(() => document.querySelector('#explodeHost input[data-balloon-chk]').click()); await settle(); const a1 = await state(); log('a1', a1);
  chk('カードの「3D に番号」に印を付けると番号が出て、3D の上に札が出る', a1.inst && a1.card === true && a1.chips === 'balloons' && a1.shown > 10 && a1.overlap === 0);
  const bars = await page.evaluate(() => { const vp = document.getElementById('viewport').getBoundingClientRect(); const bad = []; for (const e of document.querySelectorAll('#d3stage button, #d3stage input, #d3stage .vs-chip')) { if (!e.getClientRects().length || e.closest('.v-label')) continue; const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < vp.left || x > vp.right || y < vp.top || y > vp.bottom || y >= innerHeight) continue; const t = document.elementFromPoint(x, y); if (t && t.closest('.v-label')) bad.push(e.id || e.textContent.slice(0, 8)); } return bad; });
  log('bars', bars);
  chk('番号は、3D の中の道具（視点の切り替え・指示の入力・拡大）の上にかぶさらない', bars.length === 0);
  await page.evaluate(() => { const r = document.querySelector('#explodeHost input[type=range]'); r.value = 0.6; r.dispatchEvent(new Event('input', { bubbles: true })); window.scrollTo(0, 0); }); await settle(); const a2 = await state();
  chk('分解しても、番号は 3D の枠の外（ほかのカードや上の帯）へはみ出さない', a2.exploded === 0.6 && a2.leak === 0 && a2.chips === 'balloons,exploded');
  await page.evaluate(() => document.getElementById('btnStrength').click()); await page.waitForSelector('.modal'); await settle(); const a3 = await state(); await closeModal(); await settle();
  chk('番号を出したまま強度の画面を開いても、その上に番号は出ない', a3.modals === 1 && a3.overModal === 0);
  const steps = []; for (const n of [5, 3, 1]) { await page.evaluate(k => app.shell.goStep(k), n); await settle(); const s = await state(); steps.push(s.shown + ':' + s.leak); } await page.evaluate(() => app.shell.goStep(4)); await settle();
  log('steps', steps);
  chk('ほかの画面（5・3・1 つ目）へ移ると、番号は 1 つも見えない', steps.every(x => x === '0:0'));
  await page.evaluate(() => document.getElementById('vsBalloonsOff').click()); await settle(); const a4 = await state(); await page.evaluate(() => document.getElementById('vsExplodeOff').click()); await settle(); const a5 = await state(); log('a5', a5);
  chk('札の「番号を消す」で番号が消え、カードの印も外れる。「元に戻す」で分解も戻る', a4.inst === null && a4.card === false && a4.chips === 'exploded' && a5.exploded === 0 && a5.chips === '' && a5.meshes === s0.meshes);
  // 番号を出したまま、別の部材を選ぶ
  const two = await page.evaluate(async () => { app.freshModel(); app.loadDemo(); app.refreshAll(); const [a, b] = app.model.instances; app.select(a.id); await new Promise(r => setTimeout(r, 250)); document.querySelector('#explodeHost input[data-balloon-chk]').click(); app.select(b.id); await new Promise(r => setTimeout(r, 250)); const card = document.querySelector('#explodeHost input[data-balloon-chk]'); return { a: a.mark, inst: app.balloonInst === a.id, cardFor: card?.dataset.balloonChk === b.id, cardChecked: card?.checked, chip: document.getElementById('vsBar').textContent }; });
  log('two', two);
  chk('番号を出したまま別の部材を選ぶと、カードの印は外れて見え、札には番号を出している部材の名前が出る（中の状態と印が合う）', two.inst && two.cardFor && two.cardChecked === false && two.chip.includes(two.a));
  await page.keyboard.press('Escape'); await settle(); const a6 = await state();
  chk('Esc で番号が消える', a6.inst === null && a6.chips === '');
  await page.evaluate(() => { app.setBalloons(app.model.instances[0].id); app.freshModel(); app.loadPumpUnit(); app.refreshAll(); app.select(app.model.instances[0].id); }); await settle(); const a7 = await state();
  chk('番号を出したままモデルを替えると、指定も札も消え、カードの印も外れる', a7.inst === null && a7.chips === '' && a7.card === false);
}
log('errors', errs);
chk('ページのエラーがない', errs.length === 0);
