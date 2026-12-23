#!/usr/bin/env node
/* B案の公開版を作る:  node build-static.js && node b/build-static.js  →  dist-b/（このフォルダの中身をそのままサーバーへ）
   URL・検索向けの情報・事例やお知らせの中身は A の公開版（dist/）から引き継ぎ、見た目を B に差し替える。
   英語が /、日本語が /ja/（A と同じ）。各ページには言語を焼き込むので、辞書も切り替えの待ち時間も無い */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const R = path.join(__dirname, '..') + '/', A = R + 'dist/', D = R + 'dist-b/', B = require('./build.js'), { I, BIZ, LIVE } = B;
if (!fs.existsSync(A + 'index.html')) throw new Error('先に node build-static.js で A の公開版（dist/）を作ってください');
const hash = b => crypto.createHash('sha1').update(b).digest('hex').slice(0, 8), esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const read = f => fs.readFileSync(f, 'utf8'), put = (f, b) => { fs.mkdirSync(path.dirname(D + f), { recursive: true }); fs.writeFileSync(D + f, b); };
fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(D);

/* 共有ファイル。URL の ?v= は中身から作るので、差し替えれば必ず新しいものが届く */
const asset = (f, b) => { put(f, b); return `/${f}?v=${hash(b)}`; };
for (const d of ['assets/case', 'assets/news']) fs.cpSync(A + d, D + d, { recursive: true });
const font = {}; for (const f of fs.readdirSync(R + 'assets/font')) if (f.startsWith('b-')) font[f] = asset('assets/font/' + f, fs.readFileSync(R + 'assets/font/' + f));
const pic = {}; for (const s of B.SLOTS) pic[s] = asset(`assets/img/${s}.webp`, Buffer.from(B.poster(s).split(',')[1], 'base64'));
const demo = {}; for (const d of new Set(Object.values(LIVE))) demo[d] = asset(`assets/demo/${d}.html`, fs.readFileSync(A + `assets/demo/${d}.html`));
const icon = {}; for (const f of ['icon-180.png', 'icon-192.png', 'icon-512.png', 'favicon.svg']) icon[f] = asset('assets/icon/' + f, fs.readFileSync(__dirname + '/static/' + f));
const slim = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s+/gm, '').replace(/\n+/g, '\n').trim();
const css = asset('assets/site/b.css', B.fonts(f => font[f]) + '\n' + slim(read(__dirname + '/style.css')) + '\nhtml{scroll-behavior:auto}html.sm{scroll-behavior:smooth}.case img[height],.article img[height]{height:auto}img.pic{width:100%;height:100%;object-fit:cover}.lang a{display:grid;place-items:center;min-width:40px;min-height:44px;color:#6d675c}.lang a[aria-current]{color:var(--ink);text-decoration:underline;text-decoration-thickness:3px;text-underline-offset:6px;text-decoration-color:var(--y)}');
const js = asset('assets/site/b.js', slim(read(__dirname + '/app.js').replace(/\/\*SINGLE>\*\/[\s\S]*?\/\*<SINGLE\*\//g, '').replace('/*STATIC>', '').replace('<STATIC*/', '')));

/* 部品: 言語を焼き込み、# のリンクを実際の URL に、画像を実ファイルに */
const thumbs = {}; for (const c of B.cases) { const set = im => { const n = path.basename(im.src).replace(/\.\w+$/, '.webp'), t = `assets/case/_thumb/${n}`; return fs.existsSync(D + t) ? '/' + t : im.src; }; thumbs[c.key] = set(c.imgs[0]); c.imgs.forEach((im, i) => thumbs[c.key + ':' + i] = set(im)); }
const vOf = u => `${u}?v=${hash(fs.readFileSync(D + u.slice(1)))}`;
const dims = u => { const b = fs.readFileSync(D + u.slice(1)), t = b.toString('latin1', 12, 16); return t === 'VP8X' ? [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)] : t === 'VP8L' ? [1 + (b.readUInt32LE(21) & 0x3FFF), 1 + ((b.readUInt32LE(21) >> 14) & 0x3FFF)] : [b.readUInt16LE(26) & 0x3FFF, b.readUInt16LE(28) & 0x3FFF]; };
function bake(h, lang, isHome) {
  const T = I[lang], P = lang === 'ja' ? '/ja' : '';
  h = h.replace(/(<([a-z0-9]+)\b[^>]*?) data-i18n="([^"]+)"([^>]*>)([\s\S]*?)(<\/\2>)/g, (m, a, g, k, b, x, c) => { if (T[k] == null) throw new Error('言葉がありません: ' + k); return a + b + (T[k].includes('<') ? T[k] : esc(T[k])) + c; });
  h = h.replace(/href="#([^"]*)"/g, (m, x) => 'href="' + (x === 'main' ? '#main' : x === 'top' || x === '' ? P + '/' : x[0] === '/' ? P + x.replace(/^\/case\//, '/cases/') + '/' : (isHome ? '' : P + '/') + '#' + x) + '"');
  h = h.replace(/<img data-case-img="([^"]+)"/g, (m, k) => { const u = thumbs[k], [w, y] = dims(u); return `<img src="${vOf(u)}" width="${w}" height="${y}"`; });
  let n = 0; h = h.replace(/<div class="pic" style="background-image:var\(--p-([\w-]+)\)"><\/div>/g, (m, s) => { const [w, y] = dims(pic[s].split('?')[0]), first = !isHome && n++ === 0; return `<img class="pic" src="${pic[s]}" width="${w}" height="${y}" alt="" decoding="async"${first ? ' fetchpriority="high"' : ' loading="lazy"'}>`; });
  if (lang === 'en') h = h.replace(/aria-label="(メイン|メニュー|前へ|次へ|事例|研究の街[^"]*)"/g, (m, x) => `aria-label="${{ メイン: 'Main', メニュー: 'Menu', 前へ: 'Previous', 次へ: 'Next', 事例: 'Cases' }[x] || 'Illustration: an arch bridge joins a research town and a working city'}"`);
  return h;
}
const NAVKEY = r => r.startsWith('cases') ? 'cases/' : r.startsWith('news') ? 'news/' : r;
const pages = []; (function walk(d) { for (const e of fs.readdirSync(A + d, { withFileTypes: true })) if (e.isDirectory()) { if (e.name !== 'assets') walk(d + e.name + '/'); } else if (e.name === 'index.html') pages.push(d); })('');
let n = 0; const missing = new Set(), have = new Set([...read(__dirname + '/fonts.chars')]);
for (const p of pages) {
  const a = read(A + p + 'index.html'); if (!a.includes('<main')) { put(p + 'index.html', a); continue; }      // /xad/ などの転送ページ
  const lang = p.startsWith('ja/') ? 'ja' : 'en', rel = p.replace(/^ja\//, ''), P = lang === 'ja' ? '/ja' : '', T = I[lang], isHome = rel === '', biz = BIZ.findIndex(b => b.id + '/' === rel);
  const meta = [...a.slice(0, a.indexOf('</head>')).matchAll(/<title>[^<]*<\/title>|<meta (?:name="(?:description|twitter:[^"]+|robots)"|property="[^"]+")[^>]*>|<link rel="(?:canonical|alternate)"[^>]*>|<script type="application\/ld\+json">[\s\S]*?<\/script>/g)].map(m => m[0].replace(' id="metaDesc"', '')).join('\n');
  let main = isHome ? bake(B.home, lang, true) : biz >= 0 ? bake(B.bizPage(BIZ[biz], biz), lang, false).replace('class="page"', 'class="page active"')
    : a.slice(a.indexOf('<div class="page', a.indexOf('<main')), a.indexOf('</main>')).replace(/ data-i18n(?:-html)?="[^"]*"/g, '').replace(/<span class="newslist__go">[^<]*<\/span>/g, '').trim();
  const chrome = h => { let x = bake(h, lang, isHome); if (rel) x = x.replace(new RegExp(`(<a href="${P}/${NAVKEY(rel)}")(?= |>)`, 'g'), '$1 aria-current="page"'); return x; };
  const lg = `<div class="lang">${[['ja', 'JA', '日本語'], ['en', 'EN', 'English']].map(([l, s, t]) => `<a href="${(l === 'ja' ? '/ja/' : '/') + rel}" lang="${l}" hreflang="${l}" title="${t}"${l === lang ? ' aria-current="true"' : ''}>${s}</a>`).join('')}</div>`;
  const head = chrome(B.header).replace(/<div class="lang">[\s\S]*?<\/div>/, lg);
  // 言葉を選んでいない日本語ブラウザの人は、英語のトップから日本語のトップへ案内する
  const hello = p === '' ? `<script>try{var s=localStorage.getItem('yellow_lang');if(s==='ja'||(!s&&/^ja/i.test(navigator.language)))location.replace('/ja/'+location.search+location.hash)}catch(e){}</script>\n` : '';
  const live = Object.entries(demo).filter(([d]) => main.includes(`data-demo="${d}"`));
  const data = (live.length ? `DEMO_URL=${JSON.stringify(Object.fromEntries(live))};` : '') + (isHome ? `FORM_TEXT=${JSON.stringify(Object.fromEntries(['ct_required', 'ct_opened', 'ct_long', 'ct_copied', 'ct_paste', 'ct_name', 'ct_org', 'ct_email', 'ct_topic'].map(k => [k, T[k]])))};` : '');
  const pre = f => `<link rel="preload" as="font" type="font/woff2" crossorigin href="${font[f]}">`;
  const h = `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>@view-transition{navigation:auto}@media (prefers-reduced-motion:reduce){@view-transition{navigation:none}}</style>
${hello}${meta}
<meta name="theme-color" content="#FFD400"><link rel="icon" href="${icon['favicon.svg']}" type="image/svg+xml"><link rel="apple-touch-icon" href="${icon['icon-180.png']}"><link rel="manifest" href="/site.webmanifest">
${(lang === 'ja' ? ['b-zen-jp-900.woff2', 'b-zen-jp-500.woff2'] : ['b-zen-lat-900.woff2', 'b-zen-lat-500.woff2']).map(pre).join('')}
<link rel="stylesheet" href="${css}"><link rel="preload" as="script" href="${js}">
<script type="speculationrules">${JSON.stringify({ prefetch: [{ where: { and: [{ href_matches: '/*' }, { not: { href_matches: '/assets/*' } }, { not: { selector_matches: '[target=_blank]' } }] }, eagerness: 'moderate' }] })}</script></head><body>
${head}
<main id="main" tabindex="-1">
${main}
</main>
${chrome(B.footer)}
${data ? `<script>${data}</script>` : ''}<script src="${js}"></script></body></html>
`;
  if (/data-i18n|href="#\/|data-case-img|var\(--p-/.test(h)) throw new Error(p + ': 置き換え残しがあります');
  for (const c of h.slice(h.indexOf('<body')).replace(/<script[\s\S]*?<\/script>/g, '')) if (/[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(c) && !have.has(c)) missing.add(c);
  put(p + 'index.html', h); n++;
}
/* 付随ファイル */
for (const f of ['_headers', '_redirects', '.htaccess', 'robots.txt', 'sitemap.xml', 'llms.txt', 'llms-full.txt', 'news/feed.xml', 'assets/demo/.htaccess']) { fs.mkdirSync(path.dirname(D + f), { recursive: true }); fs.copyFileSync(A + f, D + f); }
fs.copyFileSync(__dirname + '/static/og.png', D + 'og.png'); fs.copyFileSync(__dirname + '/static/icon-192.png', D + 'favicon.png');
put('site.webmanifest', JSON.stringify({ name: '株式会社YELLOW', short_name: 'YELLOW', start_url: '/', display: 'browser', background_color: '#FFD400', theme_color: '#FFD400', icons: [192, 512].map(s => ({ src: icon[`icon-${s}.png`], sizes: `${s}x${s}`, type: 'image/png' })) }));
put('404.html', `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>404 | YELLOW</title><link rel="icon" href="${icon['favicon.svg']}"><link rel="stylesheet" href="${css}"></head><body>
<header class="hd"><a class="logo" href="/" aria-label="YELLOW">${B.logo}</a></header><main class="hero"><div class="cp"><h1 style="font-size:clamp(28px,4.6vw,64px);white-space:normal">ページが見つかりません。</h1><div><p>お探しのページは、移動したか、なくなった可能性があります。<br><span lang="en">The page you are looking for could not be found.</span></p><a class="go" href="/">トップへ / Home</a></div></div>${require('./scene.js')()}</main></body></html>`);
// 参照されていない画像を外す
let refs = '', size = 0; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = d + e.name; if (e.isDirectory()) walk(f + '/'); else if (/\.(html|css|js|xml|txt|webmanifest)$/.test(f)) refs += read(f); } })(D);
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = d + e.name; if (e.isDirectory()) walk(f + '/'); else if (/\/assets\/(case|news|img)\//.test(f) && !refs.includes(f.slice(D.length - 1))) fs.unlinkSync(f); else size += fs.statSync(f).size; } })(D);
if (missing.size) console.log('⚠ 書体に無い字（端末の書体で出ます）: ' + [...missing].join('') + '  → b/fonts.py で作り直してください');
console.log(`dist-b/  ${n} ページ  ${(size / 1048576).toFixed(1)}MB`);
