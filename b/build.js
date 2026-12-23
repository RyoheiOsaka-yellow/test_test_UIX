#!/usr/bin/env node
/* B案（王道のコーポレートサイト）を組み立てる:  node b/build.js  →  yellow_b.html
   文章・事例・お知らせ・規約・デモは A（yellow_spacex_v8.html）から読む。A を直して node build-demos.js を実行したあと、
   これを実行すれば B にも反映される。B だけの言葉は下の B_JA / B_EN、見た目は style.css、動きは app.js、冒頭の絵は scene.js */
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..') + '/';
const A = fs.readFileSync(R + 'yellow_spacex_v8.html', 'utf8'), must = (v, m) => { if (!v) throw new Error('A から読めません: ' + m); return v; };
const I = new Function(must(A.match(/var I18N = \{[\s\S]*?\n\};/), '辞書')[0] + ' return I18N;')();
const B_JA = { b_research: '研究', b_society: '社会', b_pick: '注目のお知らせ', b_more: 'くわしく見る', b_all_cases: 'すべての事例を見る', b_all_news: '一覧を見る', b_faq: 'よくある質問', b_prev: '前へ', b_next: '次へ' };
const B_EN = { b_research: 'Research', b_society: 'Society', b_pick: 'Featured', b_more: 'Learn more', b_all_cases: 'See all cases', b_all_news: 'See all', b_faq: 'Common questions', b_prev: 'Previous', b_next: 'Next' };
Object.assign(I.ja, B_JA); Object.assign(I.en, B_EN);
const J = I.ja, esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const t = (k, tag = 'span', a = '') => { must(J[k] != null && I.en[k] != null, k); return `<${tag}${a} data-i18n="${k}">${J[k].includes('<') ? J[k] : esc(J[k])}</${tag}>`; };

/* A の部品 */
const poster = s => must(A.match(new RegExp(`--bg:url\\('(data:image/webp;base64,[A-Za-z0-9+/=]+)'\\)[^>]*>\\s*<div[^>]*>\\s*<div class="panel__embed" data-slot="${s}"`)), s)[1];
const demo = id => `<script type="application/gzip" id="gz-${id}">${must(A.match(new RegExp(`id="gz-demo-${id}">([A-Za-z0-9+/=]+)<`)), id)[1]}</script>`;
const inl = A.slice(must(A.indexOf('<!-- CASES-INLINE START -->') + 1, '事例') - 1, A.indexOf('<!-- CASES-INLINE END -->'));
const cut = id => { const i = A.indexOf(`<div class="page" id="page-${id}">`), j = A.indexOf('\n</div>', i); must(i > 0 && j > 0, id); return A.slice(i, j + 7); };
const cases = JSON.parse(fs.readFileSync(R + 'cases.json', 'utf8')), news = JSON.parse(fs.readFileSync(R + 'news.json', 'utf8')).sort((a, b) => a.date < b.date ? 1 : -1), faq = JSON.parse(fs.readFileSync(R + 'faq.json', 'utf8'));
const logo = fs.readFileSync(R + 'brand/YELLOW_logo.svg', 'utf8').replace(/<\?xml[^>]*>|<title>[^<]*<\/title>/g, '').replace(/(\d+\.\d)\d+/g, '$1').replace(/ (width|height)="[\d.]+"/g, '').trim();
const BIZ = [
  { id: 'xbuild', nm: 'xBUILD', x: 'x1', p: 'pb', s: ['s1', 's2'], bg: 'var(--w)', rel: [['pb_rel1', '#/case/factory-digital-twin'], ['pb_rel2', '#/case/tochigi-sports-flow'], ['pb_rel3', '#/case/soip-iwaki-fc']] },
  { id: 'xmotion', nm: 'xMOTION', x: 'x2', p: 'pa', s: ['s3', 's4'], bg: 'var(--y)', rel: [['pa_rel1', '#/case/retail-promo-sim'], ['pa_rel2', '#/case/ad-analytics']] },
  { id: 'xinteractive', nm: 'xINTERACTIVE', x: 'x3', p: 'pi', s: ['s5', 's6'], bg: 'var(--b)', rel: [['pi_rel1', '#/news/wellnexus-2026-03']] }];
const LIVE = { 'home-xinteractive': 'inkwhite', 'xinteractive-hero': 'fish', 'xinteractive-cap01': 'zerosum' };   // 軽いデモだけを実際に動かす
const pic = s => `<div class="pc"${LIVE[s] ? ` data-demo="${LIVE[s]}"` : ''}><div class="pic" style="background-image:var(--p-${s})"></div></div>`;
const SLOTS = ['xbuild-hero', 'xbuild-cap01', 'xbuild-cap02', 'xmotion-hero', 'xmotion-cap01', 'xmotion-cap02', 'home-xinteractive', 'xinteractive-hero', 'xinteractive-cap01', 'xinteractive-cap02'];
const nk = n => 'nw_' + n.id.replace(/-/g, '_'), dot = d => d.slice(5) === '01-01' ? d.slice(0, 4) : d.replace(/-/g, '.');
const card = c => { const i = cases.indexOf(c), k = 'cs_' + String(i).padStart(2, '0'), biz = BIZ.find(b => c.eyebrow.toLowerCase().startsWith(b.id)); return `<a class="ccard" href="#/case/${c.key}"><div class="ccard__img"><img data-case-img="${c.key}" alt="" loading="lazy" decoding="async"></div><div class="ccard__body"><span class="ccard__tag">${biz.nm}</span>${t(k + '_title', 'h3', ' class="ccard__t"')}${t(k + '_lead', 'p', ' class="ccard__d"')}</div></a>`; };
const homeCases = [...cases.filter(c => c.home), ...['soip-iwaki-fc', 'craft-furniture', 'blueprint-frame', 'pointcloud-oimachi'].map(k => cases.find(c => c.key === k))].filter(Boolean), pk = news[0];

const NAV = [['#/xbuild', 'xBUILD', '', ''], ['#/xmotion', 'xMOTION', '', ''], ['#/xinteractive', 'xINTERACTIVE', '', ''], ['#/cases', '', 'nav_cases', 'page-case'], ['#/news', '', 'nav_news', 'page-news'], ['#company', '', 'nav_company', ''], ['#careers', '', 'nav_careers', '']];
const nav = NAV.map(([h, s, k, g]) => `<a href="${h}"${g ? ` data-g="${g}"` : ''}${k ? ` data-i18n="${k}">${J[k]}` : '>' + s}</a>`).join('');

const home = `<div class="page active" id="page-home">
<section class="hero" id="hero"><div class="cp">${t('hero_title', 'h1')}<div>${t('hero_lede', 'p')}<a class="go" href="#work" data-i18n="hero_cta">${J.hero_cta}</a></div></div>
${require('./scene.js')()}</section>
<section class="top" id="news"><div class="in"><div><div class="hdg">${t('nav_news', 'h2')}<a class="txt" href="#/news" data-i18n="b_all_news">${J.b_all_news}</a></div><ul class="nl">${news.slice(0, 4).map(n => `<li><a href="#/news/${n.id}"><time datetime="${n.date}">${dot(n.date)}</time><span>${t(nk(n) + '_tag', 'span', ' class="tag"')}${t(nk(n) + '_title', 'b')}</span></a></li>`).join('')}</ul></div>
<a class="pick" href="#/case/${pk.case}"><div class="im"><img data-case-img="${pk.case}:1" alt="" decoding="async"></div><div>${t('b_pick', 'span', ' class="tag"')}${t('cs_' + String(cases.findIndex(c => c.key === pk.case)).padStart(2, '0') + '_title', 'b')}</div></a></div></section>
<section class="mis arc"><div class="in">${t('co_title', 'h2')}${t('co_lede', 'p')}</div></section>
<div id="work">${BIZ.map((b, i) => `<section class="biz${i % 2 ? ' f' : ''}" id="${b.id}" style="--bgc:${b.bg}"><div class="tx"><p class="nm" id="nm-${b.id}">${b.nm}</p>${t(b.x + '_title', 'h2')}${t(b.x + '_body', 'p')}<ul class="cap">${b.s.map(s => t(s + '_t', 'li')).join('')}</ul><a class="go" href="#/${b.id}" aria-describedby="nm-${b.id}" data-i18n="b_more">${J.b_more}</a></div>${pic(i === 2 ? 'home-xinteractive' : b.id + '-hero')}</section>`).join('\n')}</div>
<section class="cs" id="selected-cases"><div class="in"><div class="hdg">${t('rec_title', 'h2')}<div class="arw"><button type="button" aria-label="前へ"></button><button type="button" aria-label="次へ"></button></div></div></div><div class="row" tabindex="0" role="group" aria-label="事例">${homeCases.map(card).join('')}</div><div class="mid"><a class="go" href="#/cases" data-i18n="b_all_cases">${J.b_all_cases}</a></div></section>
<section class="co arc" id="company"><div class="in"><div>${t('nav_company', 'h2', ' class="h"')}<div class="pp">${['f1', 'f2'].map(k => `<div>${t(k + '_name', 'h3')}${t(k + '_role', 'small')}${t(k + '_bio', 'p')}</div>`).join('')}</div></div><dl class="tb">${['name', 'est', 'addr', 'field'].map(k => `<div>${t('co_k_' + k, 'dt')}${t('co_v_' + k, 'dd')}</div>`).join('')}</dl></div></section>
<section class="ca arc" id="careers" style="--up:var(--b)"><div class="in">${t('ca_title', 'h2')}${t('ca_lede', 'p', ' class="ld"')}<div class="jb">${['j1', 'j2', 'j3'].map(k => `<a href="#contact">${t(k + '_t', 'h3')}${t(k + '_m', 'p')}<span class="txt" style="align-self:start">${t('nav_contact')}</span></a>`).join('')}</div></div></section>
<section class="fq" id="faq"><div class="in"><div>${t('b_faq', 'h2', ' class="h"')}<p style="margin:18px 0 22px">${t('ct_lede')}</p><a class="go" href="#contact" data-i18n="btn_contact">${J.btn_contact}</a></div><div>${faq.map(f => `<details><summary>${t('faq_' + f.id + '_q')}</summary>${t('faq_' + f.id + '_a', 'p')}</details>`).join('')}</div></div></section>
<section class="ct arc" id="contact"><div class="in"><div>${t('ct_title', 'h2')}${t('ct_lede', 'p')}<dl>${t('ct_k_mail', 'dt')}<dd><a href="mailto:info@yellow.technology">info@yellow.technology</a></dd>${['addr', 'hours', 'press'].map(k => t('ct_k_' + k, 'dt') + t('ct_v_' + k, 'dd')).join('')}</dl></div>
<form class="form" id="contactForm" novalidate>${[['name', 'text', 'name', 1], ['org', 'text', 'organization', 0], ['email', 'email', 'email', 1]].map(([k, ty, ac, rq]) => `<div>${t('ct_' + k, 'label', ` for="cf_${k}"`)}<input id="cf_${k}" name="${k}" type="${ty}" autocomplete="${ac}" maxlength="200"${rq ? ' required' : ''}></div>`).join('')}<div>${t('ct_topic', 'label', ' for="cf_topic"')}<select id="cf_topic" name="topic">${[1, 2, 3, 4, 5].map(i => t('ct_topic_' + i, 'option')).join('')}</select></div><div class="fl">${t('ct_message', 'label', ' for="cf_message"')}<textarea id="cf_message" name="message" rows="6" maxlength="10000" required></textarea></div><div class="fl"><button class="go" id="cf_submit" data-i18n="ct_submit">${J.ct_submit}</button> <button type="button" id="cf_copy" data-i18n="ct_copy" hidden>${J.ct_copy}</button></div><p class="form__note" id="cf_note" role="status"></p></form></div></section>
</div>`;

const bizPage = (b, i) => { const n = BIZ[(i + 1) % 3]; return `<div class="page" id="page-${b.id}">
<section class="ph"><div class="tx"><a class="back" href="#top" data-i18n="back_home">${J.back_home}</a><h1>${b.nm}</h1>${t(b.p + '_sub', 'p')}</div>${pic(b.id + '-hero')}</section>
<section class="ov"><div class="in">${t(b.x + '_title', 'h2')}${t(b.p + '_ov', 'p')}</div></section>
<section class="cp2"><div class="in">${b.s.map((s, k) => `<div>${pic(`${b.id}-cap0${k + 1}`)}${t(s + '_t', 'h3')}${t(s + '_b', 'p')}</div>`).join('')}</div></section>
<section class="sp"><div class="in"><dl class="tb">${[1, 2, 3].map(k => `<div>${t(`${b.p}_sp${k}_k`, 'dt')}${t(`${b.p}_sp${k}_v`, 'dd')}</div>`).join('')}<div>${t(b.p + '_sp4_k', 'dt')}<dd>${b.rel.map(([k, h]) => t(k, 'a', ` href="${h}"`)).join('')}</dd></div></dl></div></section>
<a class="nx" href="#/${n.id}"><span class="in">${t('next_prod')}<b>${n.nm}</b></span></a></div>`; };

const JPR = 'U+3000-30FF,U+3400-9FFF,U+FF00-FFEF', fonts = url => [['100 600', 500], ['700 900', 900]].map(([w, n]) => ['lat', 'jp'].map(p => `@font-face{font-family:'B Zen';font-weight:${w};font-display:swap;src:url(${url(`b-zen-${p}-${n}.woff2`)}) format('woff2');unicode-range:${p === 'jp' ? JPR : 'U+0-2FFF'}}`).join('')).join('');
const header = `<a class="skip" href="#main" data-i18n="skip_link">${J.skip_link}</a>
<header class="hd"><a class="logo" href="#top" aria-label="YELLOW">${logo}</a><nav aria-label="メイン">${nav}</nav><div class="lang"><button type="button" data-l="ja">JA</button><button type="button" data-l="en">EN</button></div><a class="cta" href="#contact" data-i18n="nav_contact">${J.nav_contact}</a><button class="bg" type="button" aria-label="メニュー" aria-expanded="false"><i></i><i></i><i></i></button></header>
<nav class="mn" aria-label="メニュー">${nav}<a class="go" href="#contact" data-i18n="nav_contact">${J.nav_contact}</a></nav>
`,
  footer = `<footer class="ft"><div class="in"><div>${logo}${t('ft_addr', 'p')}</div><div>${t('ft_k_site', 'h2')}<ul>${NAV.map(([h, s, k]) => `<li><a href="${h}"${k ? ` data-i18n="${k}">${J[k]}` : '>' + s}</a></li>`).join('')}</ul></div><div>${t('ft_k_legal', 'h2')}<ul><li>${t('footer_privacy', 'a', ' href="#/privacy"')}</li><li>${t('footer_terms', 'a', ' href="#/terms"')}</li></ul></div>${t('ft_copy', 'p', ' class="cp"')}</div></footer>`;
module.exports = { I, BIZ, LIVE, SLOTS, home, bizPage, header, footer, fonts, poster, cases, logo, slotsUsed: [...SLOTS] };
if (require.main !== module) return;

let body = `${header}<main id="main" tabindex="-1">
${home}
${BIZ.map(bizPage).join('\n')}
${cut('privacy')}
${cut('terms')}
${inl}
</main>
${footer}
${[...new Set(Object.values(LIVE))].map(demo).join('\n')}`;
// A から持ってきたページは英語が入っているので日本語に置き換え、使う言葉だけを辞書に残す
body = body.replace(/(<([a-z0-9]+)\b[^>]*data-i18n="([^"]+)"[^>]*>)([^<]*(?:<br>[^<]*)*)(<\/\2>)/g, (m, o, g, k, x, c) => J[k] == null ? m : o + (J[k].includes('<') ? J[k] : esc(J[k])) + c).replace(/<!--(?!\[)[\s\S]*?-->\n?/g, '');
const need = new Set(['meta_title', 'ct_required', 'ct_opened', 'ct_long', 'ct_copied', 'ct_paste', 'ct_name', 'ct_org', 'ct_email', 'ct_topic', ...[...body.matchAll(/data-i18n="([^"]+)"/g)].map(m => m[1])]), slim = o => Object.fromEntries(Object.entries(o).filter(([k]) => need.has(k)));
const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${J.meta_title}</title><meta name="description" content="${esc(J.meta_desc)}"><meta name="theme-color" content="#FFD400">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23FFD400'/%3E%3Cpath d='M10 46a22 26 0 0 1 44 0' fill='none' stroke='%23F2502E' stroke-width='8'/%3E%3Cpath d='M6 48h52' stroke='%231c1a17' stroke-width='6'/%3E%3C/svg%3E">
<style>${fonts(f => 'data:font/woff2;base64,' + fs.readFileSync(R + 'assets/font/' + f).toString('base64'))}
${fs.readFileSync(__dirname + '/style.css', 'utf8')}:root{${SLOTS.map(s => `--p-${s}:url(${poster(s)})`).join(';')}}</style></head><body>
${body}
<script>const I18N=${JSON.stringify({ ja: slim(I.ja), en: slim(I.en) }).replace(/<\//g, '<\\/')};
${fs.readFileSync(__dirname + '/app.js', 'utf8').replace(/\/\*STATIC>[\s\S]*?<STATIC\*\/\n/, '')}</script></body></html>
`;
fs.writeFileSync(R + 'yellow_b.html', html);
console.log('yellow_b.html', (html.length / 1048576).toFixed(2) + 'MB  ページ', (html.match(/class="page/g) || []).length, ' 言葉', need.size);
