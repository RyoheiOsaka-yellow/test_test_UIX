/* BFSERV — shared behaviours */
(() => {
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- header ---------- */
  const header = $('.header');
  /* the header stays put: hiding and re-showing it while scrolling was tiring to look at (client FB 2026-12-21) */
  function onScroll() {
    const y = window.scrollY;
    header && header.classList.toggle('is-scrolled', y > 24);
    const tt = $('.totop'); tt && tt.classList.toggle('is-shown', y > 800);
  }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll(); window.BF_ready = true;

  /* mega menu */
  $$('.nav__item--has-mega').forEach(item => {
    const link = $('.nav__link', item);
    let t;
    item.addEventListener('mouseenter', () => { clearTimeout(t); $$('.nav__item--has-mega').forEach(i => i !== item && i.classList.remove('is-open')); item.classList.add('is-open'); });
    item.addEventListener('mouseleave', () => { t = setTimeout(() => item.classList.remove('is-open'), 160); });
    link.addEventListener('click', e => { if (link.getAttribute('href') === '#') { e.preventDefault(); item.classList.toggle('is-open'); } });
    link.setAttribute('aria-haspopup', 'true'); link.setAttribute('aria-expanded', 'false');
    item.addEventListener('focusin', () => { clearTimeout(t); $$('.nav__item--has-mega').forEach(i => i !== item && i.classList.remove('is-open')); item.classList.add('is-open'); link.setAttribute('aria-expanded', 'true'); });
    item.addEventListener('focusout', e => { if (!item.contains(e.relatedTarget)) { item.classList.remove('is-open'); link.setAttribute('aria-expanded', 'false'); } });
  });
  /* drawer */
  const burger = $('.burger'); const drawer = $('.drawer');
  function setMenu(open, restoreFocus) {
    document.body.classList.toggle('menu-open', open);
    if (burger) { burger.setAttribute('aria-expanded', String(open)); burger.setAttribute('aria-label', open ? 'メニューを閉じる' : 'メニュー'); }
    document.documentElement.style.overflow = open ? 'hidden' : '';
    if (drawer) drawer.toggleAttribute('inert', !open);
    if (open && drawer) drawer.scrollTop = 0;
    if (open && drawer) setTimeout(() => { const first = $('a', drawer); if (first) first.focus({ preventScroll: true }); }, 350);
    if (!open && restoreFocus && burger) burger.focus({ preventScroll: true });
  }
  window.BF_setMenu = setMenu;
  if (drawer) drawer.setAttribute('inert', '');
  if (burger) burger.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open'), true));
  $$('.drawer a').forEach(a => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      $$('.nav__item.is-open').forEach(i => i.classList.remove('is-open'));
      if (document.body.classList.contains('menu-open')) setMenu(false, true);
      return;
    }
    // keep Tab inside the open drawer (the close button stays reachable)
    if (e.key !== 'Tab' || !document.body.classList.contains('menu-open') || !drawer) return;
    const f = [burger].concat($$('a, button', drawer)).filter(Boolean); const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && (i === f.length - 1 || i === -1)) { e.preventDefault(); f[0].focus(); }
  });

  /* in-page anchors: smooth scroll below the fixed header (and sticky price nav); never rewrite the hash,
     so the #/route of the all-in-one preview survives "page top" and chip clicks */
  function scrollToEl(el, instant) {
    const headerH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 76;
    const sticky = $('.price-nav'); const inPrices = sticky && el.closest('[data-prices]');
    const off = headerH + 16 + (inPrices ? sticky.getBoundingClientRect().height + 8 : 0);
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - off, behavior: instant ? 'instant' : reduce ? 'auto' : 'smooth' });
  }
  window.BF_scrollToEl = scrollToEl;
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    const href = a.getAttribute('href'); if (href.startsWith('#/')) return;
    if (href === '#' || href === '#top') { e.preventDefault(); window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); return; }
    const id = decodeURIComponent(href.slice(1));
    const scope = document.querySelector('.sp-page:not([hidden])') || document;
    const el = scope.querySelector('#' + CSS.escape(id)) || document.getElementById(id); if (!el) return;
    e.preventDefault(); scrollToEl(el);
    if (id === 'main') { el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); }
  });

  /* ---------- reveal on scroll ---------- */
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0 });   /* 0: blocks taller than a short (landscape) screen still reveal */
  $$('.reveal, .reveal-stagger, .c-frag, .section-head .eyebrow, .split > div > .eyebrow').forEach(el => io.observe(el));

  /* ---------- Japanese phrase line-breaking (Safari / Firefox have no `word-break: auto-phrase`) ----------
     Headings and short labels are cut into phrases with Intl.Segmenter and each phrase becomes an
     unbreakable inline-block, so a line never ends in the middle of a word or leaves one character alone. */
  const PHRASE_SEL = 'h1, h2, h3, h4, .btn, .acc__btn, .pline__l b, .hc__t, .hex-stat > span, .time-badge, .pm__badge, .pm-sum b, .link-arrow, .part li';
  const needPhrase = window.BF_FORCE_PHRASE || !(window.CSS && CSS.supports && CSS.supports('word-break', 'auto-phrase'));
  window.BF_phrase = root => {
    if (!needPhrase || !window.Intl || !Intl.Segmenter) return;
    const seg = new Intl.Segmenter('ja', { granularity: 'word' });
    const HIRA = /^[\u3041-\u309F]+$/, KANJI1 = /^[\u4E00-\u9FFF々]$/, TAILJOIN = /[\u4E00-\u9FFF々\u30A0-\u30FFA-Za-z0-9０-９]$/;
    const CLOSE = /^[、。，．・：；？！）」』】〕｝〉》〜ー…％)\]},.:;!?%\/／\-–—~+＋×]+$/, OPEN = /[（「『【〔｛〈《(\[{\/／\-–—~+＋×]$/, JP = /[\u3040-\u30FF\u4E00-\u9FFF]/;
    const cut = text => {
      const out = []; let glue = false;
      for (const { segment: w } of seg.segment(text)) {
        if (/^\s+$/.test(w)) { out.push(w); glue = false; continue; }      /* real spaces stay between phrases */
        const last = out.length ? out[out.length - 1] : null; const prev = last !== null && /^\s+$/.test(last) ? null : last;
        const honor = (w === 'ご' || w === 'お');                       /* ご利用 / お問い合わせ: stays with the next word */
        const join = prev !== null && (glue || CLOSE.test(w) || OPEN.test(prev)
          || (HIRA.test(w) && !honor) || (KANJI1.test(w) && TAILJOIN.test(prev)) || (/^[A-Za-z0-9０-９.,]+$/.test(w) && /[A-Za-z0-9０-９.,]$/.test(prev)));
        if (join) out[out.length - 1] += w; else out.push(w);
        glue = honor;
      }
      return out;
    };
    $$(PHRASE_SEL, root || document).forEach(el => {
      if (el.dataset.phrased || el.closest('[data-split], .eyebrow, .en, [data-phrased]')) return; el.dataset.phrased = '1';
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const nodes = []; let n;
      while ((n = tw.nextNode())) if (JP.test(n.data) && !n.parentElement.closest('.char, .ph, .arrow, svg')) nodes.push(n);
      nodes.forEach(node => {
        const parts = cut(node.data); if (parts.length < 2) return;
        const frag = document.createDocumentFragment();
        parts.forEach(p => { if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(p)); return; } const sp = document.createElement('span'); sp.className = 'ph'; sp.textContent = p; frag.appendChild(sp); });
        /* inside a flex / grid box each phrase would become its own item: keep them in one wrapper */
        if (/flex|grid/.test(getComputedStyle(node.parentElement).display)) { const w = document.createElement('span'); w.className = 'phw'; w.appendChild(frag); node.replaceWith(w); }
        else node.replaceWith(frag);
      });
    });
  };
  window.BF_phrase();

  /* ---------- char split (headline + section labels) ---------- */
  function split(el) {
    [...el.childNodes].forEach(node => {
      if (node.nodeType === 3) {
        const frag = document.createDocumentFragment();
        /* spaces stay plain text so long English titles wrap between words, never inside one */
        [...node.textContent].forEach(ch => { if (ch === ' ') { frag.appendChild(document.createTextNode(' ')); return; } const s = document.createElement('span'); s.className = 'char'; s.textContent = ch; frag.appendChild(s); });
        node.replaceWith(frag);
      } else if (node.nodeType === 1 && !node.classList.contains('char')) split(node);
    });
  }
  $$('.section-head .eyebrow, .split > div > .eyebrow, [data-split]').forEach(split);
  const big = $('[data-split]');
  if (big) { $$('.char', big).forEach((c, i) => { c.style.transitionDelay = (1.3 + i * 0.045) + 's'; }); requestAnimationFrame(() => requestAnimationFrame(() => big.classList.add('is-in'))); }

  /* ---------- intro ---------- */
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('is-ready')));

  /* ---------- photo strip loop ---------- */
  $$('.pstrip__track').forEach(t => { t.innerHTML += t.innerHTML; });

  /* ---------- table cells get their column name (mobile card layout reads data-label) ---------- */
  window.BF_labelTables = () => {
    $$('table.price-table').forEach(t => {
      const heads = $$('thead th', t).map(th => th.textContent.trim());
      $$('tbody tr', t).forEach(tr => {
        if (tr.classList.contains('price-detail')) return;
        let col = 0;
        [...tr.cells].forEach(td => { const span = td.colSpan || 1; if (!td.hasAttribute('data-label')) td.setAttribute('data-label', heads[col + span - 1] || ''); col += span; });
      });
    });
  };
  window.BF_labelTables();

  /* ---------- counters ---------- */
  const cio = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return; cio.unobserve(e.target);
      const el = e.target, end = parseFloat(el.dataset.count), dur = 1600, t0 = performance.now();
      const fmt = v => el.dataset.decimals ? v.toFixed(el.dataset.decimals) : Math.round(v).toLocaleString();
      if (reduce) { el.textContent = fmt(end); return; }
      (function step(now) { const p = Math.min(1, (now - t0) / dur); const ease = 1 - Math.pow(1 - p, 4); el.textContent = fmt(end * ease); if (p < 1) requestAnimationFrame(step); })(t0);
    });
  }, { threshold: .5 });
  /* the markup carries the real number (no-JS / crawlers); count up from 0 only when animating */
  $$('[data-count]').forEach(el => { if (!reduce) el.textContent = '0'; cio.observe(el); });

  /* ---------- marquee duplicate ---------- */
  $$('.marquee').forEach(m => { m.innerHTML += m.innerHTML; });

  /* ---------- accordion ---------- */
  $$('.acc').forEach(acc => {
    const btn = $('.acc__btn', acc);
    btn.addEventListener('click', () => { const open = acc.classList.toggle('is-open'); btn.setAttribute('aria-expanded', open); });
  });

  /* ---------- tabs ---------- */
  $$('[data-tabs]').forEach(group => {
    const tabs = $$('.tab', group); const panels = $$('.tab-panel', group.parentElement);
    tabs.forEach(t => t.addEventListener('click', () => {
      tabs.forEach(x => { x.classList.remove('is-active'); x.setAttribute('aria-selected', 'false'); }); t.classList.add('is-active'); t.setAttribute('aria-selected', 'true');
      panels.forEach(p => p.classList.toggle('is-active', p.id === t.dataset.tab));
    }));
  });

  /* ---------- lightbox ---------- */
  const lb = $('.lightbox');
  if (lb) {
    const img = $('img', lb), close = $('button', lb); let from = null;
    const show = f => { from = f; img.src = $('img', f).src; img.alt = $('img', f).alt; lb.classList.add('is-open'); document.documentElement.style.overflow = 'hidden'; close.focus({ preventScroll: true }); };
    const hide = () => { if (!lb.classList.contains('is-open')) return; lb.classList.remove('is-open'); document.documentElement.style.overflow = ''; if (from) from.focus({ preventScroll: true }); };
    $$('.gallery figure, .honeycomb--gallery figure').forEach(f => {
      f.tabIndex = 0; f.setAttribute('role', 'button'); f.setAttribute('aria-label', $('img', f).alt + 'を拡大表示');
      f.addEventListener('click', () => show(f)); f.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(f); } });
    });
    lb.addEventListener('click', hide);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); else if (e.key === 'Tab' && lb.classList.contains('is-open')) { e.preventDefault(); close.focus(); } });
  }

  /* ---------- logo wall filter ---------- */
  const wall = $('[data-logo-wall]');
  if (wall) {
    $$('[data-filter]').forEach(ch => ch.addEventListener('click', () => {
      $$('[data-filter]').forEach(c => c.classList.remove('is-active')); ch.classList.add('is-active');
      const f = ch.dataset.filter;
      $$('figure', wall).forEach(fig => { fig.style.display = (f === 'all' || fig.dataset.cat === f) ? '' : 'none'; });
      wall.classList.remove('is-collapsed'); window.BF_HONEYCOMB && window.BF_HONEYCOMB();
    }));
    const more = $('[data-logo-more]');
    more && more.addEventListener('click', () => { wall.classList.remove('is-collapsed'); more.remove(); window.BF_HONEYCOMB && window.BF_HONEYCOMB(); });
  }

  /* ---------- parallax media ---------- */
  const px = $$('.split__media--parallax img, [data-parallax]');
  if (px.length && !reduce) {
    const update = () => {
      px.forEach(el => {
        const r = el.parentElement.getBoundingClientRect(); const vh = innerHeight;
        if (r.bottom < 0 || r.top > vh) return;
        const p = (r.top + r.height / 2 - vh / 2) / vh; // -1 .. 1
        el.style.transform = `translateY(${(-p * 10).toFixed(2)}%)`;
      });
    };
    window.addEventListener('scroll', update, { passive: true }); update();
  }

  /* ---------- page curtain transition ---------- */
  const curtain = document.createElement('div'); curtain.className = 'curtain is-in'; document.body.appendChild(curtain);
  if (!reduce) {
    $$('a[href]').forEach(a => {
      const href = a.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('tel:') || href.startsWith('mailto:') || a.target === '_blank' || /^https?:/.test(href)) return;
      a.addEventListener('click', e => {
        if (e.metaKey || e.ctrlKey) return;
        e.preventDefault(); curtain.classList.remove('is-in'); curtain.classList.add('is-out');
        setTimeout(() => { location.href = href; }, 520);
      });
    });
  }
  window.addEventListener('pageshow', e => { if (e.persisted) { curtain.classList.remove('is-out'); curtain.classList.add('is-in'); } });

  /* ---------- contact form (client-side validation; no backend yet) ---------- */
  const MAIL_TO = 'info@bfserv.co.jp';   // TODO: confirm with the client — not published anywhere on the current site
  const form = $('[data-contact-form]');
  if (form) {
    /* a corrected field loses its error straight away */
    form.addEventListener('input', e => { const f = e.target; if (!f.classList.contains('is-invalid')) return; f.classList.remove('is-invalid'); f.setAttribute('aria-invalid', 'false'); const er = f.closest('label').querySelector('.error'); if (er) er.textContent = ''; });
    form.addEventListener('submit', e => {
      e.preventDefault(); let ok = true;
      $$('[required]', form).forEach(f => {
        const err = f.closest('label').querySelector('.error');
        const bad = f.type === 'checkbox' ? !f.checked : (!f.value.trim() || (f.type === 'email' && !/^\S+@\S+\.\S+$/.test(f.value)));
        f.classList.toggle('is-invalid', bad); f.setAttribute('aria-invalid', String(bad));
        if (err) err.textContent = bad ? (f.type === 'checkbox' ? 'プライバシーポリシーへの同意が必要です' : f.type === 'email' ? 'メールアドレスの形式を確認してください' : '必須項目です') : '';
        if (bad) ok = false;
      });
      if (!ok) { $('.is-invalid', form).focus(); return; }
      // Hand-off: build a mailto so the form works without a server. Replace with Formspree / API endpoint in production.
      const d = new FormData(form); const lines = [...d.entries()].filter(([k]) => k !== '同意').map(([k, v]) => `${k}：${String(v).trim() || '（未記入）'}`).join('\r\n');
      const subject = encodeURIComponent(`【WEBお問い合わせ】${d.get('種別') || ''} / ${d.get('お名前') || ''}`);
      form.style.display = 'none'; const s = $('.form-success'); s.classList.add('is-shown'); scrollToEl(s); s.focus({ preventScroll: true });
      $('[data-mail-link]', s).href = `mailto:${MAIL_TO}?subject=${subject}&body=${encodeURIComponent(lines)}`;
    });
    $('[data-form-back]').addEventListener('click', () => { $('.form-success').classList.remove('is-shown'); form.style.display = ''; scrollToEl(form); $('input', form).focus({ preventScroll: true }); });
  }

  /* ---------- pastel bubble canvas on sub-page heroes (blobs.js picks it up) ---------- */
  const rootCS = getComputedStyle(document.documentElement);
  const ACCENT = name => ({ green: '#00a54f', blue: '#2457f5', cyan: '#19b5e0', orange: '#ff6b1a', magenta: '#e8408c',
    bike: (rootCS.getPropertyValue('--bike') || '#00a54f').trim(), plus: (rootCS.getPropertyValue('--plus') || '#e8408c').trim() }[name] || '#00a54f');
  $$('.page-hero:not([data-no-fluid])').forEach(hero => {
    const c = document.createElement('canvas'); c.className = 'page-hero__fluid'; c.setAttribute('data-blobs', '');
    const bg = getComputedStyle(hero).backgroundColor.match(/\d+/g);
    if (bg) c.dataset.bg = '#' + bg.slice(0, 3).map(n => (+n).toString(16).padStart(2, '0')).join('');
    const holder = hero.closest('[data-accent]'); const a = ACCENT(holder ? holder.getAttribute('data-accent') : 'green');
    const acc = /^#[0-9a-f]{6}$/i.test(a) ? a : '#00a54f';
    c.dataset.colors = [acc, '#19b5e0', acc, '#ff9ec4', '#9d8cf7', acc, '#7fd8a8'].join(',');
    c.dataset.mix = '0.45'; c.setAttribute('aria-hidden', 'true');
    hero.prepend(c);
  });

  /* ---------- floating hex field ---------- */
  $$('.page-hero, .cta, [data-hexfield]').forEach(sec => {
    const f = document.createElement('div'); f.className = 'hexfield'; f.setAttribute('aria-hidden', 'true');
    const n = sec.classList.contains('hero') ? 9 : 6;
    for (let i = 0; i < n; i++) {
      const h = document.createElement('i');
      const size = 40 + Math.random() * 120;
      h.style.width = size + 'px'; h.style.left = (Math.random() * 100) + '%'; h.style.top = (Math.random() * 100) + '%';
      h.style.setProperty('--dur', (10 + Math.random() * 14) + 's'); h.style.setProperty('--dx', (Math.random() * 80 - 40) + 'px'); h.style.setProperty('--dy', (Math.random() * -90) + 'px'); h.style.setProperty('--rot', (Math.random() * 90 - 45) + 'deg');
      h.style.animationDelay = (-Math.random() * 12) + 's'; h.dataset.depth = (0.2 + Math.random() * 0.8).toFixed(2);
      if (Math.random() < 0.3) h.classList.add('fill');
      f.appendChild(h);
    }
    sec.prepend(f);
  });
  if (!reduce && window.matchMedia('(hover: hover)').matches) {
    /* parallax: one update per frame, and only while the pointer is actually moving */
    let mx = 0, my = 0, queued = false; const hexes = $$('.hexfield i');
    const par = () => { queued = false; hexes.forEach(h => { const d = +h.dataset.depth; h.style.translate = (mx * 40 * d).toFixed(1) + 'px ' + (my * 30 * d).toFixed(1) + 'px'; }); };
    window.addEventListener('pointermove', e => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; if (!queued) { queued = true; requestAnimationFrame(par); } }, { passive: true });
  }

  /* ---------- year ---------- */
  $$('[data-year]').forEach(el => el.textContent = new Date().getFullYear());
})();
