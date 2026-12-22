// 2 画面の比較: 同じ視点のまま、日付だけが違う 2 つの表示を左右 (または上下) に並べる。
//   画面を 1 回ごとに 2 度描く (日付を差し替えて色と高さを描き直す -> 描く -> 手前の canvas に写す)。視点の操作は、奥にある元の canvas がそのまま受ける。
//   左右で色と高さの上限をそろえるので、柱の高さと色をそのまま見比べられる。左 (上) が比べる相手、右 (下) がいま選んでいる日。
const fmt = v => Math.round(v).toLocaleString('ja-JP');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function initCompare(ctx) {
  const { gps, canvas, renderFrame, setRenderSize, getCamera, getTarget, venue, onStop } = ctx;
  const el = document.createElement('div'); el.id = 'cmp'; el.style.display = 'none';
  el.innerHTML = '<canvas class="cmp-c"></canvas><canvas class="cmp-c"></canvas><div class="cmp-lab"></div><div class="cmp-lab"></div><div class="cmp-mid"></div>'; document.body.appendChild(el);
  const [ca, cb, la, lb, mid] = el.children, xa = ca.getContext('2d'), xb = cb.getContext('2d');
  const S = { on: false, date: -1, dir: 'h' }; let box = '', key = '', fm = 0, sig = '', last = 0, labKey = '';
  // 左右のパネルを避けた空き (パネルを閉じる・発表表示にすると、そのぶん広がる)
  function free() {
    const p = document.getElementById('panel')?.getBoundingClientRect(), g = document.getElementById('gps')?.getBoundingClientRect();
    const x0 = p && p.width > 2 && p.height > 2 ? Math.round(p.right + 10) : 0, x1 = g && g.width > 2 && g.height > 160 ? Math.round(g.left - 10) : innerWidth;
    return { x: x0, w: Math.max(240, x1 - x0), h: innerHeight };
  }
  function layout(force) {
    const f = free(), k = [f.x, f.w, f.h, S.dir, devicePixelRatio].join('|'); if (!force && k === box) return; box = k; sig = '';
    const G = 4, hz = S.dir === 'h', pw = hz ? Math.floor((f.w - G) / 2) : f.w, ph = hz ? f.h : Math.floor((f.h - G) / 2);
    setRenderSize(pw, ph); const pr = canvas.width / pw;
    [[ca, la, 0], [cb, lb, 1]].forEach(([c, l, i]) => {
      const x = f.x + (hz ? i * (pw + G) : 0), y = hz ? 0 : i * (ph + G);
      c.width = canvas.width; c.height = canvas.height; Object.assign(c.style, { left: x + 'px', top: y + 'px', width: pw + 'px', height: ph + 'px' });
      Object.assign(l.style, { left: x + 12 + 'px', top: y + (i === 0 || hz ? 94 : 12) + 'px', maxWidth: pw - 24 + 'px' });
    });
    Object.assign(mid.style, hz ? { left: f.x + pw + G / 2 + 'px', top: '14px', bottom: '' } : { left: f.x + pw / 2 + 'px', top: ph + G / 2 + 'px', bottom: '' }); mid.dataset.dir = S.dir; void pr;
  }
  function labels() {
    const G = gps.state, A = gps.dayInfo(S.date, venue), B = gps.dayInfo(G.date, venue), k = [A.d, B.d, A.time, G.tm, G.vfit, Math.round(A.now ?? -1), Math.round(B.now ?? -1)].join('|'); if (k === labKey) return; labKey = k;
    const one = (I, tag) => `<i>${tag}</i><b>${esc(I.label)}</b> ${I.game ? 'vs ' + esc(I.game.opponent ?? '') : '試合なし'}<br>${I.now != null ? `${I.time} ${esc(I.tmName.replace(/（.*/, ''))} <em>${fmt(I.now)}</em> 人${I.fit ? '（入場者数に合わせた推計）' : ''} ／ ` : ''}この日の会場の来訪者 <em>${fmt(I.total)}</em> 人`;
    la.innerHTML = one(A, '比べる相手'); lb.innerHTML = one(B, '選んだ試合');
    const a = A.now ?? A.total, b = B.now ?? B.total, d = b - a; mid.innerHTML = `差 <b>${d >= 0 ? '+' : '−'}${fmt(Math.abs(d))}</b> 人${a >= 20 && !A.fit === !B.fit ? `（${(b / a).toFixed(1)} 倍）` : ''}`;
  }
  // 1 回ぶんを描く。日付の表示でなくなったら比較をやめて false を返す (呼ぶ側がふつうに描く)
  function frame() {
    if (!S.on) return false; const G = gps.state;
    if (!G.on || G.mode !== 'date' || G.tab === 'tour' || S.date < 0) { stop(); return false; }
    layout(false);
    const k = [G.date, S.date, G.metric, G.tm, gps.timeOn(), G.scope, G.style, G.tlock, G.dark].join('|');
    if (k !== key) { key = k; fm = Math.max(gps.paintAs({ date: S.date }), gps.paintAs({})); sig = ''; }
    const cam = getCamera(), t = getTarget(), now = performance.now(), s2 = [...cam.position.toArray(), ...t.toArray()].map(v => v.toFixed(1)).join(',') + '|' + k + '|' + G.q.toFixed(2) + '|' + (ctx.themeKey?.() ?? '');
    if (s2 === sig && now - last < 150) return true; sig = s2; last = now;   // 動きが無いあいだは、毎秒 7 回ほどに間引く (ライトラインの車両などは動き続ける)
    gps.paintAs({ date: S.date }, fm); renderFrame(); xa.drawImage(canvas, 0, 0, ca.width, ca.height);
    gps.paintAs({}, fm); renderFrame(); xb.drawImage(canvas, 0, 0, cb.width, cb.height);
    labels(); return true;
  }
  function start(date, dir) { S.date = date; if (dir) S.dir = dir; key = ''; labKey = ''; if (!S.on) { S.on = true; el.style.display = ''; document.body.classList.add('comparing'); } layout(true); }
  function stop() { if (!S.on) return; S.on = false; el.style.display = 'none'; document.body.classList.remove('comparing'); box = ''; setRenderSize(innerWidth, innerHeight); gps.repaint(); onStop?.(); }
  return { start, stop, frame, layout, get active() { return S.on; }, state: S };
}
