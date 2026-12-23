const { chromium } = require('playwright'), path = require('path');
(async () => { const b = await chromium.launch(), p = await b.newPage(); await p.goto('file://' + path.join(__dirname, 'proposal.html'), { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready);
  console.log(await p.evaluate(() => [...document.querySelectorAll('.p')].map(s => { const f = s.querySelector('.f'); if (!f) return '-'; const l = f.getBoundingClientRect().top; return Math.round(l - Math.max(...[...s.children].filter(c => c !== f).map(c => c.getBoundingClientRect().bottom))); }).join(' ')), '(各ページの余白px)');
  await p.pdf({ path: path.join(__dirname, '../sumai-kucho-twin-proposal.pdf'), width: '297mm', height: '210mm', printBackground: true, preferCSSPageSize: true }); await b.close(); })();
