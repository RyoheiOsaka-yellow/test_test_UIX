{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/*SINGLE>*/
/* 言語 */
let lang = 'ja'; try { lang = localStorage.getItem('yellow_lang_b') || 'ja'; } catch (e) {}
window.setLang = l => {
  const d = I18N[l]; if (!d) return; lang = l;
  for (const e of $$('[data-i18n]')) { const v = d[e.dataset.i18n]; if (v == null) continue; v.includes('<') ? e.innerHTML = v : e.textContent = v; }
  document.documentElement.lang = l; for (const b of $$('.lang button')) b.setAttribute('aria-pressed', b.dataset.l === l);
  title(); try { localStorage.setItem('yellow_lang_b', l); } catch (e) {}
};
for (const b of $$('.lang button')) b.onclick = () => setLang(b.dataset.l);
const title = () => { const h = $('.page.active h1'), home = $('#page-home').classList.contains('active'); document.title = (home ? '' : h.textContent.trim() + ' | ') + I18N[lang].meta_title; };

/* ページの切り替え（#/xbuild, #/case/<key>, #contact など） */
const menu = on => { document.body.classList.toggle('on-mn', on); $('.bg').setAttribute('aria-expanded', on); };
$('.bg').onclick = () => menu(!document.body.classList.contains('on-mn'));
addEventListener('keydown', e => e.key === 'Escape' && menu(false));
const parse = h => { h = h.replace('#', ''); const p = h[0] === '/' ? 'page-' + h.slice(1).replace(/\//g, '-') : 'page-home'; return [$('#' + CSS.escape(p)) || $('#page-home'), h[0] === '/' ? '' : h]; };
function show(hash, y) {
  const [page, id] = parse(hash), old = $('.page.active'); menu(false);
  if (page !== old) { old.classList.remove('active'); page.classList.add('active'); title(); }
  const sec = id && id !== 'top' && document.getElementById(id);
  if (typeof y === 'number') scrollTo({ top: y, behavior: 'instant' }); else if (sec) sec.scrollIntoView({ behavior: page !== old ? 'instant' : 'smooth' }); else scrollTo({ top: 0, behavior: page !== old ? 'instant' : 'smooth' });
  for (const a of $$('.hd nav a')) { const t = parse(a.getAttribute('href')); const on = page.id !== 'page-home' && (t[0] === page || (!!a.dataset.g && page.id.startsWith(a.dataset.g))); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); }
}
function go(hash, y) {
  if (!document.startViewTransition || calm || parse(hash)[0] === $('.page.active')) return show(hash, y);
  let done = 0; const t = document.startViewTransition(() => { done = 1; show(hash, y); }), no = () => {};
  t.ready.catch(no); t.finished.catch(no); setTimeout(() => done || t.skipTransition(), 120);
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]'); if (!a || e.metaKey || e.ctrlKey) return; e.preventDefault();
  const h = a.getAttribute('href'); history.replaceState({ y: scrollY }, ''); history.pushState(null, '', h); go(h);
});
addEventListener('popstate', e => go(location.hash, e.state ? e.state.y : 0));

/*<SINGLE*/
/*STATIC>
// ページ内の移動だけなめらかに（別ページから #careers などへ来たときは、すぐその場所を出す）
addEventListener('load', () => setTimeout(() => document.documentElement.classList.add('sm'), 300));
const menu = on => { document.body.classList.toggle('on-mn', on); $('.bg').setAttribute('aria-expanded', on); };
$('.bg').onclick = () => menu(!document.body.classList.contains('on-mn'));
addEventListener('keydown', e => e.key === 'Escape' && menu(false));
$$('.mn a').forEach(a => a.addEventListener('click', () => menu(false)));
$$('.lang a').forEach(a => a.addEventListener('click', () => { try { localStorage.setItem('yellow_lang', a.lang); } catch (e) {} a.hash = location.hash; }));
<STATIC*/

/* 事例の横送り */
for (const w of $$('.cs')) { const r = $('.row', w), step = d => r.scrollBy({ left: d * (r.firstElementChild.offsetWidth + 24), behavior: calm ? 'auto' : 'smooth' }), [p, n] = $$('.arw button', w); p.onclick = () => step(-1); n.onclick = () => step(1); r.onkeydown = e => { if (e.key === 'ArrowRight') { step(1); e.preventDefault(); } if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); } }; }

/* 動くデモ: 見えたら裏で用意し、描けたら写真に重ねる。見えなくなったら止める（Aと同じデモ・同じ合図） */
const DEMO = $$('[data-demo]');
if (!calm && DEMO.length && (window.DEMO_URL || 'DecompressionStream' in window) && !(navigator.connection || {}).saveData) {
  const src = {}, load = id => src[id] ||= new Response(new Blob([Uint8Array.from(atob($('#gz-' + id).textContent), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const io = new IntersectionObserver(es => es.forEach(async ({ target: t, isIntersecting: on }) => {
    let f = $('iframe', t); t.vis = on;
    if (f) { if (f.ok) f.contentWindow.postMessage(on ? 'ydemo-resume' : 'ydemo-pause', '*'); return; }
    if (!on || t.dead || t.busy) return; t.busy = 1; const url = window.DEMO_URL && DEMO_URL[t.dataset.demo], html = url ? '' : await load(t.dataset.demo);
    f = document.createElement('iframe'); f.title = ''; f.tabIndex = -1; f.setAttribute('aria-hidden', 'true'); f.setAttribute('sandbox', 'allow-scripts');
    if (url) f.src = url; else f.srcdoc = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body>' + html; t.append(f);
  }), { threshold: .15 });
  DEMO.forEach(t => io.observe(t));
  addEventListener('message', e => { for (const t of DEMO) { const f = $('iframe', t); if (!f || f.contentWindow !== e.source) continue;
    if (e.data === 'ydemo-ready') { f.ok = 1; f.classList.add('on'); f.contentWindow.postMessage('ydemo-go', '*'); if (!t.vis) f.contentWindow.postMessage('ydemo-pause', '*'); }
    else if (/^ydemo-(fail|slow|nogl)$/.test(e.data)) { t.dead = 1; f.remove(); } } });
}

/* お問い合わせ */
const form = $('#contactForm'), note = $('#cf_note'), text = k => window.FORM_TEXT ? FORM_TEXT[k] : I18N[lang][k];
if (form) {
const draft = () => ['name', 'org', 'email', 'topic'].map(k => text('ct_' + k) + ': ' + ($('#cf_' + k).value.trim() || '-')).join('\r\n') + '\r\n\r\n' + $('#cf_message').value.trim().replace(/\r?\n/g, '\r\n');
const copy = t => { const old = () => { const x = document.createElement('textarea'); x.value = t; x.style.cssText = 'position:fixed;opacity:0'; document.body.append(x); x.select(); document.execCommand('copy'); x.remove(); }; navigator.clipboard ? navigator.clipboard.writeText(t).catch(old) : old(); };
$('#cf_copy').onclick = () => { copy(draft()); note.className = 'form__note'; note.textContent = text('ct_copied'); };
form.addEventListener('submit', async e => {
  e.preventDefault(); let bad;
  for (const i of $$('[required]', form)) { const x = !i.value.trim(); i.parentNode.classList.toggle('is-err', x); i.setAttribute('aria-invalid', x); if (x) bad ||= i; }
  const say = (k, c) => { note.className = 'form__note ' + c; note.textContent = text(k); };
  if (bad) { say('ct_required', 'is-ng'); return bad.focus(); }
  // サーバーを使わず、下書きを相手のメールアプリで開く。長い文章は mailto で渡しきれないので、コピーして貼ってもらう
  const full = draft(), to = 'mailto:info@yellow.technology?subject=' + encodeURIComponent('[yellow.technology] ' + $('#cf_topic').value + ' / ' + $('#cf_name').value.trim()) + '&body=';
  let url = to + encodeURIComponent(full); const long = url.length > 1900; if (long) { copy(full); url = to + encodeURIComponent(text('ct_paste')); }
  Object.assign(document.createElement('a'), { href: url }).click(); say(long ? 'ct_long' : 'ct_opened', ''); $('#cf_copy').hidden = false;
});
form.addEventListener('input', e => { if (e.target.value.trim()) { e.target.parentNode.classList.remove('is-err'); e.target.removeAttribute('aria-invalid'); } });
}

/*SINGLE>*/setLang(lang); show(location.hash);/*<SINGLE*/
}
