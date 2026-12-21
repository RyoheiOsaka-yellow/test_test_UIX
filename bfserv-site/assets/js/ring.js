/* BFSERV — 3D ring (cylinder) carousel for client logos
   Usage: <div class="ring-stage" data-ring data-src="../assets/logos/" data-items="p32_001.png,...">
   - auto rotation, pointer drag with inertia, keyboard arrows, prev/next buttons
   - back-facing cards dim and shrink for depth
   - narrow screens: the logos are split into two rows that turn together, so the tiles never overlap
   - the animation only runs while the ring is on screen */
(() => {
  const stages = document.querySelectorAll('[data-ring]');
  if (!stages.length) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  stages.forEach(stage => {
    const src = stage.dataset.src || '';
    const items = (stage.dataset.items || '').split(',').map(s => s.trim()).filter(Boolean);
    const names = (stage.dataset.names || '').split('|');
    const n = items.length; if (!n) return;

    const ring = document.createElement('div'); ring.className = 'ring';
    const cards = [];
    items.forEach((file, i) => {
      const it = document.createElement('div'); it.className = 'ring__item';
      const card = document.createElement('div'); card.className = 'ring__card';
      const img = document.createElement('img'); img.src = src + file; img.alt = names[i] || ''; img.draggable = false; img.decoding = 'async';
      card.appendChild(img); it.appendChild(card); ring.appendChild(it); cards.push(it);
    });
    const shadow = document.createElement('div'); shadow.className = 'ring__shadow';
    stage.appendChild(ring); stage.appendChild(shadow);
    stage.tabIndex = 0; stage.setAttribute('role', 'region'); stage.setAttribute('aria-label', '取引先ロゴ 3Dカルーセル');

    let cardW = 160, cardH = 176, radius = 600, tiers = 1, per = n, step = 360 / n, fit = 1;
    function measure() {
      const cs = getComputedStyle(stage);
      cardW = parseFloat(cs.getPropertyValue('--card-w')) || 160; cardH = parseFloat(cs.getPropertyValue('--card-h')) || cardW * 1.1;
      const gap = 1.12;
      const maxR = Math.max(Math.min(stage.clientWidth * 0.95, 1100) / 2 + cardW, 260);
      const ideal = c => (cardW * gap / 2) / Math.tan(Math.PI / c);
      /* one ring while neighbouring tiles overlap by less than their own padding, otherwise two rings */
      tiers = (n >= 12 && ideal(n) > maxR * 1.28) ? 2 : 1;
      per = Math.ceil(n / tiers); step = 360 / per;
      radius = Math.min(ideal(per), maxR);
      /* tiles never overlap: where the ring is too tight they shrink instead. Overlapping tiles cut through each
         other in 3D, which iOS Safari draws as flickering slices of logos */
      fit = Math.min(1, (2 * radius * Math.tan(Math.PI / per)) / (cardW * 1.07));
      ring.style.setProperty('--card-w', (cardW * fit).toFixed(1) + 'px'); ring.style.setProperty('--card-h', (cardH * fit).toFixed(1) + 'px');
      stage.classList.toggle('is-2tier', tiers === 2);
      layout();
    }
    const calm = window.matchMedia('(pointer: coarse)').matches; const SPEED = calm ? -0.05 : -0.08;
    let rot = 0, vel = reduce ? 0 : SPEED, target = null, dragging = false, lastX = 0, lastT = 0, hover = false, visible = true, raf = 0;

    function layout() {
      const tilt = tiers === 2 ? -2 : -4;
      ring.style.transform = `translateZ(${-radius}px) rotateX(${tilt}deg)`;
      const dy = tiers === 2 ? cardH * fit / 2 + 7 : 0;
      cards.forEach((it, i) => {
        const t = tiers === 2 ? i % 2 : 0, j = tiers === 2 ? Math.floor(i / 2) : i;
        /* both rows turn together; the lower row is offset by half a tile, like bricks */
        const a = j * step + (t ? step / 2 : 0) + rot;
        let rel = (a % 360 + 360) % 360; if (rel > 180) rel -= 360;
        const f = Math.cos(rel * Math.PI / 180); // 1 front, -1 back
        const op = 0.18 + 0.82 * Math.max(0, (f + 0.25) / 1.25);
        const sc = 0.82 + 0.18 * Math.max(0, f);
        it.style.transform = `translateY(${t ? dy : -dy}px) rotateY(${a}deg) translateZ(${radius}px) scale(${sc})`;
        it.style.opacity = op.toFixed(3);
        it.style.zIndex = Math.round(100 + f * 100);
      });
    }

    function tick() {
      raf = 0;
      if (!dragging) {
        if (target !== null) {
          const d = target - rot; rot += d * 0.08; if (Math.abs(d) < 0.05) { rot = target; target = null; }
        } else {
          rot += vel;
          const base = reduce ? 0 : (hover ? -0.025 : SPEED);
          vel += (base - vel) * 0.03;
        }
      }
      layout();
      if (visible) raf = requestAnimationFrame(tick);
    }
    const run = () => { if (!raf && visible) raf = requestAnimationFrame(tick); };

    // pointer drag (horizontal only; vertical swipes keep scrolling the page)
    stage.addEventListener('pointerdown', e => { dragging = true; stage.classList.add('is-dragging'); lastX = e.clientX; lastT = performance.now(); try { stage.setPointerCapture(e.pointerId); } catch (_) {} target = null; });
    stage.addEventListener('pointermove', e => {
      if (!dragging) return;
      const dx = e.clientX - lastX; const now = performance.now(); const dt = Math.max(1, now - lastT);
      rot += dx * 0.25; vel = (dx * 0.25) / dt * 16; lastX = e.clientX; lastT = now;
    });
    const end = () => { dragging = false; stage.classList.remove('is-dragging'); vel = Math.max(-6, Math.min(6, vel)); };
    stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end); stage.addEventListener('pointerleave', () => { if (dragging) end(); hover = false; });
    stage.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hover = true; });
    stage.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') { target = (target ?? rot) + step; } if (e.key === 'ArrowRight') { target = (target ?? rot) - step; } });

    const ctrl = stage.parentElement.querySelector('[data-ring-prev]'), ctrlN = stage.parentElement.querySelector('[data-ring-next]');
    ctrl && ctrl.addEventListener('click', () => { target = (target ?? rot) + step * 2; });
    ctrlN && ctrlN.addEventListener('click', () => { target = (target ?? rot) - step * 2; });

    measure(); window.addEventListener('resize', measure, { passive: true });
    if ('ResizeObserver' in window) { let lw = stage.clientWidth; new ResizeObserver(() => { if (stage.clientWidth !== lw) { lw = stage.clientWidth; measure(); } }).observe(stage); }
    if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }, { rootMargin: '120px 0px' }).observe(stage);
    run();
  });
})();
