/* 背景デモの描画ループの面倒を見る（全デモの先頭に入る。build-demos.js が差し込む）
   ・見えていないデモは止める: 親の "ydemo-pause" / "ydemo-resume"。止まっている間の予約は溜めておく
   ・高リフレッシュレートの画面では間引く: 120Hz なら 60 回、144Hz なら 72 回。背景としては十分で、発熱と電池が半分になる
     （1コマずつ数えて動くデモが、画面によって2倍速になるのも防ぐ）
   ・コマ落ちしている端末では、描く画素数を段階的に減らす。減らしても速くならない端末（省電力で 30 回に
     制限されている、など）では元に戻す。いちばん下まで減らしても極端に遅いときは "ydemo-slow" で静止画に戻す */
(function () {
  var raf = window.requestAnimationFrame.bind(window), q = [], id = 0, armed = false, paused = false, last = -1e9;
  function arm() { if (!armed && !paused && q.length) { armed = true; raf(tick); } }
  function tick(ts) {
    armed = false; if (paused) return;
    if (ts - last < 10.5) { arm(); return; }
    var dt = ts - last; last = ts; tune(dt);
    var a = q; q = [];
    for (var i = 0; i < a.length; i++) if (a[i].f) { try { a[i].f(ts); } catch (e) { (function (e) { setTimeout(function () { throw e; }); })(e); } }
    arm();
  }
  window.requestAnimationFrame = function (f) { q.push({ i: ++id, f: f }); arm(); return id; };
  window.cancelAnimationFrame = function (n) { for (var i = 0; i < q.length; i++) if (q[i].i === n) q[i].f = null; };
  window.addEventListener('message', function (e) {
    if (e.data === 'ydemo-pause') paused = true;
    else if (e.data === 'ydemo-resume' && paused) { paused = false; last = -1e9; win = []; arm(); }
  });

  // three.js は作った Renderer / Scene をここへ知らせてくる（開発者ツール用の仕組み）。解像度の調整と ybatch.js が使う
  if (!window.__THREE_DEVTOOLS__) window.__THREE_DEVTOOLS__ = new EventTarget();
  window.__THREE_DEVTOOLS__.addEventListener('observe', function (e) { var o = e.detail; if (o && o.render && o.info && !window.__YR) window.__YR = o; });

  var win = [], scale = 1, base = 0, before = 0, settled = false, dpr0 = window.devicePixelRatio || 1;
  function apply(s) {
    var r = window.__YR; scale = s;
    if (r && r.setPixelRatio) { if (!base) base = r.getPixelRatio(); r.setPixelRatio(base * s); return; }
    try { Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: function () { return dpr0 * s; } }); window.dispatchEvent(new Event('resize')); } catch (e) {}
  }
  function tune(dt) {
    if (settled || !window.__YGO || dt > 1000 || document.hidden) return;
    win.push(dt); if (win.length < 50) return;
    var m = win.slice().sort(function (a, b) { return a - b; })[25]; win = [];
    if (before) {                                         // 直前に下げた結果を見る
      if (m > before * 0.92) { apply(scale / 0.8); settled = m < 120; if (!settled) slow(); before = 0; return; }
      before = 0;
    }
    if (m < 21) { settled = scale < 1; return; }          // 48 回/秒以上出ていれば十分。下げて安定したら以後は触らない
    if (scale > 0.55) { before = m; apply(scale * 0.8); }
    else { settled = true; if (m > 120) slow(); }
  }
  function slow() { settled = true; try { if (window !== window.parent) parent.postMessage('ydemo-slow', '*'); } catch (e) {} }
})();
