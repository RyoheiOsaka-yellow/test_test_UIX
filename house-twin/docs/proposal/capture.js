// 提案書に使う画面を dist/house-twin.html から書き出す： node capture.js [番号]
const { chromium } = require('playwright'), path = require('path');
const SHOTS = [
  ['ext', 1400, 1100, h => { h.S.cmp = 'B'; let d = 105; h.setTime(d * 24 + 11); h.setView('ext'); }],
  ['f1', 1000, 860, h => { h.S.cmp = 'B'; h.S.col = 'none'; h.S.flow = false; h.S.ppl = false; h.S.lab = false; h.setTime(105 * 24 + 12); h.setView('f1'); document.getElementById('cTop').click(); }],
  ['f2', 1000, 860, h => { h.S.cmp = 'B'; h.S.col = 'none'; h.S.flow = false; h.S.ppl = false; h.S.lab = false; h.setTime(105 * 24 + 12); h.setView('f2'); document.getElementById('cTop').click(); }],
  ['winter', 1500, 900, () => document.querySelectorAll('#scenes .chip')[0].click()],
  ['sec', 1500, 800, h => { document.querySelectorAll('#scenes .chip')[5].click(); }],
  ['summer', 1500, 760, h => { document.querySelectorAll('#scenes .chip')[3].click(); h.S.col = 'all'; h.setView('f2'); }],
  ['walk', 1500, 760, h => { h.S.ppl = false; h.setView('walk'); }],
  ['ui', 1500, 940, null] ];
(async () => {
  const [n, w, h, fn] = SHOTS[+process.argv[2]];
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1.6 }); p.setDefaultTimeout(110000); p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('file://' + path.join(__dirname, '../../dist/house-twin.html'));
  await p.waitForFunction(() => window.__house && window.__house.RUN.A && document.getElementById('busy').hidden);
  await p.evaluate(() => { const r = __house.renderer; r.setPixelRatio(1.6); r.setPixelRatio = () => {}; });
  if (fn) { await p.addStyleTag({ content: '.top,.time,.panel,.bar1,.bar2,.tools,.hud,.walkui,.legend{display:none!important}#app{grid-template-columns:0 1fr!important;grid-template-rows:0 1fr 0!important}.vtag{top:14px!important;font-size:19px!important;padding:5px 14px!important}.lb{font-size:14px!important}.lb b{font-size:20px!important}.wtemp{top:64px!important;font-size:17px!important}.wtemp b{font-size:32px!important}#gl{outline:none!important}' }); await p.evaluate(`(${fn})(window.__house)`); await p.evaluate(() => dispatchEvent(new Event('resize'))); if (n[0] === 'f') { await p.waitForTimeout(1500); await p.evaluate(() => document.getElementById('cTop').click()); } }
  const f0 = await p.evaluate(() => __house.frames()); await p.waitForFunction(f => __house.frames() > f + 16, f0);
  if (n==='f1'||n==='f2'||n==='ext') await p.addStyleTag({ content: '.vtag{display:none!important}' });
  await p.screenshot({ path: path.join(__dirname, 'img', n + '.jpg'), type: 'jpeg', quality: 88 }); console.log(n); await b.close();
})();
