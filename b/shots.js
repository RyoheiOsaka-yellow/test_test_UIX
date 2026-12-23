// B案の共有画像（og.png 1200×630）とアイコンを作り直す:  node b/shots.js （Playwright が要る）
const fs = require('fs'), { chromium } = require('playwright'), B = require('./build.js'), S = __dirname + '/static/';
(async () => {
  const br = await chromium.launch(), f = B.fonts(n => 'data:font/woff2;base64,' + fs.readFileSync(__dirname + '/../assets/font/' + n).toString('base64')), css = fs.readFileSync(__dirname + '/style.css', 'utf8');
  const p = await br.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
  await p.setContent(`<style>${f}${css}body{width:1200px;height:630px;background:#FFD400;overflow:hidden;position:relative}h1{position:absolute;left:64px;top:44px;font-size:84px;line-height:1.16;white-space:nowrap}.l{position:absolute;right:64px;top:66px}.l svg{height:30px;width:auto}.scene{position:absolute;left:0;bottom:0;width:1200px;height:420px;min-height:0;aspect-ratio:auto;margin:0}.b_research,.b_society{translate:0 0!important}</style><h1>${B.I.ja.hero_title}</h1><div class="l">${B.logo}</div>${require('./scene.js')()}`);
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300); await p.screenshot({ path: S + 'og.png' });
  for (const s of [180, 192, 512]) { const q = await br.newPage({ viewport: { width: s, height: s } }); await q.setContent(`<style>body{margin:0;background:#FFD400}svg{display:block;width:${s}px;height:${s}px}</style>` + fs.readFileSync(S + 'favicon.svg', 'utf8')); await q.screenshot({ path: S + `icon-${s}.png` }); }
  await br.close(); console.log(fs.readdirSync(S).map(x => x + ' ' + (fs.statSync(S + x).size >> 10) + 'KB').join(', '));
})();
