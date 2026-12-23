// 公開版（dist/）の配信を軽くする最後の仕上げ。build-static.js が一番最後に呼ぶ。
//   1. CSS と共通の JS を全ページ共有の外部ファイルにする（2ページ目からはキャッシュで済む）
//   2. 辞書（日英の文言）は、そのページで使う項目だけを残す
//   3. 画面の外にあるパネルの背景写真は、近づいてから読む
//   4. 事例一覧のカードは縮小版の画像を使い、<img> には大きさを書いて表示のずれを防ぐ
//   5. /assets/ の URL に内容から作った版番号（?v=…）を付ける。長期キャッシュしても、中身を変えれば必ず新しいものが届く
//   6. ページの移動: リンクに触れた時点で先読みし、切り替わりは短くクロスフェードする
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { fontCss } = require('./site-fonts.js');

// 画像の説明文（英語 → 日本語）。/ja/ のページで差し替える
const altJa = new Map(); {
  const en = require('./cases.en.json'); for (const c of require('./cases.json')) { altJa.set(en[c.key].title, c.title); c.imgs.forEach((im, i) => im.alt && altJa.set(en[c.key].alts[i], im.alt)); }
  for (const n of require('./news.json')) { if (n.logo && n.logo.ja) altJa.set(n.logo.en, n.logo.ja); for (const s of n.sections || []) for (const im of s.imgs || []) if (im.ja) altJa.set(im.en, im.ja); }
}
const unesc = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&'), esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const hash = b => crypto.createHash('sha1').update(b).digest('hex').slice(0, 8);

// 画像の幅と高さ（WebP / PNG / JPEG のヘッダーだけを見る）
function dims(file) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 0, 4) === 'RIFF') {
    const t = b.toString('latin1', 12, 16);
    if (t === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (t === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3FFF), 1 + ((n >> 14) & 0x3FFF)]; }
    return [b.readUInt16LE(26) & 0x3FFF, b.readUInt16LE(28) & 0x3FFF];
  }
  if (b[0] === 0x89) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  for (let i = 2; b[0] === 0xFF && i < b.length;) { const m = b[i + 1], n = b.readUInt16BE(i + 2); if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + n; }
  return null;
}
// 注釈と字下げを落とす（文字列の中身に触れないよう、行頭から始まる注釈だけを対象にする）
const slimCss = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s+/gm, '').replace(/\n+/g, '\n').trim();
const slimJs = s => s.replace(/^[ \t]*\/\*[\s\S]*?\*\/[ \t]*$/gm, '').replace(/^[ \t]*\/\/.*$/gm, '').replace(/^[ \t]+/gm, '').replace(/\n+/g, '\n').trim();

// 公開版だけの追加分
const EXTRA_CSS = `
@view-transition{navigation:auto;}
@media (prefers-reduced-motion:reduce){@view-transition{navigation:none;}}`;
const EXTRA_JS = `
(function(){
var z=document.querySelectorAll('[data-lz]');if(!z.length)return;
function on(e){var s=e.getAttribute('data-lz');if(!s)return;e.removeAttribute('data-lz');e.style.cssText+=';'+s;}
if(!('IntersectionObserver' in window)){for(var i=0;i<z.length;i++)on(z[i]);return;}
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){io.unobserve(e.target);on(e.target);}});},{rootMargin:'150% 0px'});
for(var j=0;j<z.length;j++)io.observe(z[j]);
window.addEventListener('beforeprint',function(){for(var k=0;k<z.length;k++)on(z[k]);});
})();`;
const RULES = '<script type="speculationrules">' + JSON.stringify({ prefetch: [{ where: { and: [{ href_matches: '/*' }, { not: { href_matches: '/assets/*' } }, { not: { selector_matches: '[target=_blank]' } }] }, eagerness: 'moderate' }] }) + '</script>';

module.exports = function optimize({ DIST }) {
  const site = DIST + 'assets/site/'; fs.mkdirSync(site, { recursive: true });
  const shared = new Map(), verOf = new Map(), dimOf = new Map(), stat = { pages: 0, before: 0, after: 0, keys: [0, 0], thumbs: 0 };
  const file = u => DIST + u.replace(/^\//, '');
  const ver = u => { if (!verOf.has(u)) verOf.set(u, fs.existsSync(file(u)) ? hash(fs.readFileSync(file(u))) : ''); return verOf.get(u); };
  const withV = u => ver(u) ? u + '?v=' + ver(u) : u;
  // 引用符・括弧で始まる /assets/ の参照に版番号を付ける（og:image などの絶対 URL は対象外）
  const stamp = s => s.replace(/(["'(=,\s])(\/assets\/[A-Za-z0-9_./-]+\.(?:webp|png|jpe?g|svg|woff2|css|js|mp4))(?=["')\s,])/g, (m, a, u) => a + withV(u));
  const share = (ext, body) => { const k = ext + hash(body); if (!shared.has(k)) { const n = 'yl-' + hash(body) + '.' + ext; fs.writeFileSync(site + n, body); shared.set(k, '/assets/site/' + n); } return shared.get(k); };
  const fonts = fontCss(f => withV('/assets/font/' + f));
  const chars = new Set(JSON.parse(fs.readFileSync(DIST + 'assets/font/chars.json', 'utf8')).jp), miss = new Set();
  fs.unlinkSync(DIST + 'assets/font/chars.json');
  for (const f of fs.readdirSync(DIST + 'assets/font')) if (f.startsWith('b-')) fs.unlinkSync(DIST + 'assets/font/' + f);   // B案（b/）の書体は A の公開版には要らない

  // デモの版番号（data-demo-v="id:版 id:版"）
  const demoV = {}; for (const f of fs.readdirSync(DIST + 'assets/demo')) if (f.endsWith('.html')) demoV[f.slice(0, -5)] = hash(fs.readFileSync(DIST + 'assets/demo/' + f));

  const pages = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'assets') walk(p); } else if (e.name === 'index.html') pages.push(p); } })(DIST);
  for (const p of pages) {
    let h = fs.readFileSync(p, 'utf8'); if (!/var I18N = \{/.test(h)) continue;   // 転送用の案内ページなどは触らない
    stat.pages++; stat.before += h.length;
    const rel = '/' + path.relative(DIST, p).replace(/index\.html$/, ''), ja = /^\/ja\//.test(rel);

    // 1枚HTML用のフォント埋め込みは外し、共有 CSS に入れる
    h = h.replace(/<!-- ══ FONT-EMBED:START ══ -->[\s\S]*?<!-- ══ FONT-EMBED:END ══ -->\n?/, '');
    // 旧サイトのアンカーの振り分けはトップでしか働かない
    if (rel !== '/' && rel !== '/ja/') h = h.replace(/<script>\n\/\* 旧サイトのアンカー[\s\S]*?<\/script>\n?/, '');

    // 辞書と共通 JS を分ける
    const dm = h.match(/var I18N = (\{[\s\S]*?\n\});/), I = new Function('return ' + dm[1])();
    const s0 = h.lastIndexOf('<script>', dm.index), s1 = h.indexOf('</script>', dm.index), code = h.slice(s0 + 8, s1);
    const rest = code.replace(dm[0], '').replace("fetch('contact.php'", "fetch('/contact.php'")   // /ja/ から送っても同じ場所に届くように
      .replace('PREV = {}', 'PREV = ' + JSON.stringify(demoV))
      .replace(/var currentLang = '(?:ja|en)'/, 'var currentLang = window.__LANG').replace(/<html lang="en">/g, '<html lang="ja">');   // 言語はページ側に書き、JS は全ページで同じ1本にする
    const markup = h.slice(0, s0) + h.slice(s1);
    const need = new Set(['meta_title', 'meta_desc']);
    for (const m of markup.matchAll(/data-i18n(?:-[a-z]+)?="([A-Za-z0-9_]+)"/g)) need.add(m[1]);
    const words = new Set(rest.match(/[A-Za-z_][A-Za-z0-9_]*/g));
    for (const k of Object.keys(I.en)) if (words.has(k)) need.add(k);
    const pick = o => { const r = {}; for (const k of Object.keys(o)) if (need.has(k)) r[k] = o[k]; return r; };
    const D = { ja: pick(I.ja), en: pick(I.en) }; stat.keys[0] += Object.keys(I.en).length; stat.keys[1] += Object.keys(D.en).length;
    const js = share('js', slimJs(rest) + EXTRA_JS);
    h = h.slice(0, s0) + '<script>window.__LANG="' + ((code.match(/var currentLang = '(ja|en)'/) || [])[1] || 'en') + '";var I18N=' + JSON.stringify(D).replace(/<\//g, '<\\/') + ';</script>\n<script src="' + js + '"></script>' + h.slice(s1 + 9);

    // CSS（ページ種別ごとに 2〜3 種類）
    let css = ''; h = h.replace(/<style(?: id="[^"]*")?>([\s\S]*?)<\/style>\n?/g, (m, c) => { css += c + '\n'; return ''; });
    const cssUrl = share('css', fonts + '\n' + stamp(slimCss(css)) + EXTRA_CSS);
    const pre = f => '<link rel="preload" as="font" type="font/woff2" crossorigin href="' + withV('/assets/font/' + f) + '">';
    h = h.replace('</head>', '<link rel="stylesheet" href="' + cssUrl + '">\n' + [pre('yl-din-400.woff2'), pre('yl-din-700.woff2'), pre('raleway-300-logo.woff2')].concat(ja ? [pre('noto-jp-var.woff2')] : []).join('\n')
      + '\n<link rel="preload" as="script" href="' + js + '">\n' + RULES + '\n</head>').replace('<!-- HEAD:MARK -->\n', '');

    // 最初のパネル以外の背景写真は後回し。最初のものは先読みして、最大の要素を早く出す
    let n = 0, first = '';
    h = h.replace(/<(section|div)([^>]*?) style="(--bg:url\('[^']+'\)[^"]*)"/g, (m, t, a, st) => {
      if (n++ === 0) { first = '<link rel="preload" as="image" fetchpriority="high" href="' + st.match(/url\('([^']+)'\)/)[1] + '">'; return m; }
      return '<' + t + a + ' data-lz="' + st + '"';
    });
    if (first) { h = h.replace('<link rel="stylesheet" href="' + cssUrl + '">', m => first + '\n' + m); }

    // 画像: カードは縮小版、すべてに大きさを付ける
    h = h.replace(/<img\b[^>]*>/g, tag => {
      const sm = tag.match(/ src="(\/assets\/[^"]+)"/); if (!sm || !fs.existsSync(file(sm[1]))) return tag;
      let u = sm[1]; const th = u.replace(/^\/assets\/case\/([^/]+)\.[a-z]+$/, '/assets/case/_thumb/$1.webp');
      const at = h.indexOf(tag), card = /<div class="(?:ccard|card)__img">\s*$/.test(h.slice(Math.max(0, at - 60), at));
      const has = th !== u && fs.existsSync(file(th));
      if (card && has) { tag = tag.replace(u, th); u = th; stat.thumbs++; }
      const size = v => { if (!dimOf.has(v)) dimOf.set(v, dims(file(v))); return dimOf.get(v); };
      const d = size(u); if (d && !/ width="/.test(tag)) tag = tag.replace(/<img/, '<img width="' + d[0] + '" height="' + d[1] + '"');
      // 事例の本文画像: スマホには縮小版（幅 720px のものがあるときだけ）
      if (!card && has && size(th)[0] >= 700 && d[0] > 900) tag = tag.replace(/<img/, '<img srcset="' + th + ' ' + size(th)[0] + 'w, ' + u + ' ' + d[0] + 'w" sizes="(max-width:900px) 92vw, 1000px"');
      return tag;
    });
    if (ja) h = h.replace(/(<img\b[^>]* alt=")([^"]+)(")/g, (m, a, t, b) => altJa.has(unesc(t)) ? a + esc(altJa.get(unesc(t))) + b : m).replace('href="/ja/site.webmanifest"', 'href="/site.webmanifest"').replace('aria-label="Filter by sector"', 'aria-label="業種で絞り込む"');
    // デモの版番号
    h = h.replace(/<div class="panel__embed" ([^>]*data-demo="([^"]+)")/g, (m, a, ids) => '<div class="panel__embed" data-demo-v="' + ids.split(',').map(x => x.trim() + ':' + (demoV[x.trim()] || '')).join(' ') + '" ' + a);

    h = stamp(h).replace(/<!--(?!\[if)[\s\S]*?-->\n?/g, '').replace(/\n{2,}/g, '\n');
    for (const c of h.slice(h.indexOf('<body')).replace(/<script[\s\S]*?<\/script>/g, '')) if (/[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(c) && !chars.has(c)) miss.add(c);
    fs.writeFileSync(p, h); stat.after += h.length;
  }
  // どこからも参照されなくなった画像（1枚HTML用のサムネイルなど）を外す
  let refs = ''; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'demo') walk(p); } else if (/\.(html|css|js|xml|txt|json|webmanifest)$/.test(e.name)) refs += fs.readFileSync(p, 'utf8'); } })(DIST);
  let cut = 0; for (const d of ['assets/img/', 'assets/case/_thumb/', 'assets/news/_thumb/']) if (fs.existsSync(DIST + d)) for (const f of fs.readdirSync(DIST + d)) if (refs.indexOf('/' + d + f) === -1) { cut += fs.statSync(DIST + d + f).size; fs.unlinkSync(DIST + d + f); }
  if (cut) console.log('参照されていない画像 ' + (cut / 1048576).toFixed(1) + 'MB を外しました');
  if (miss.size) console.log('  ⚠ フォントに無い字（端末の書体で表示されます）: ' + [...miss].join('') + ' → build-fonts.py で作り直してください');
  console.log('配信の仕上げ: ' + stat.pages + ' ページ、1ページ平均 ' + (stat.before / stat.pages / 1024).toFixed(0) + 'KB → ' + (stat.after / stat.pages / 1024).toFixed(0) + 'KB、辞書 ' + stat.keys.map(x => Math.round(x / stat.pages)).join(' → ') + ' 項目、共有ファイル ' + shared.size + ' 個、縮小画像 ' + stat.thumbs + ' 箇所');
};
