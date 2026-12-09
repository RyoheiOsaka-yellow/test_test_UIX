// 画面全体が勝手に大きくなって見切れるのを防ぐ。
// 原因になりやすい 3 つ（トラックパッドのピンチ = Ctrl+ホイール、タブレットのダブルタップ、入力欄に触れたときの自動の拡大）を止め、
// それでも拡大されたときは「元の大きさに戻す」ボタンを出す。3D の中の拡大・縮小（ホイール・ピンチ）はこれまで通り。
import { h } from './common.js';

const CSS = `
html{touch-action:manipulation;-webkit-text-size-adjust:100%;text-size-adjust:100%}
@media(pointer:coarse){input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea{font-size:16px!important}}
.zoom-reset{position:fixed;left:8px;top:8px;z-index:9999;transform-origin:0 0;padding:10px 14px;border:none;border-radius:10px;background:#1f2937;color:#fff;font:600 14px/1.2 inherit;box-shadow:0 6px 20px rgba(0,0,0,.3);cursor:pointer}
.zoom-reset[hidden]{display:none}
`;
export function resetPageZoom() { const meta = document.querySelector('meta[name=viewport]'); if (!meta) return; const orig = meta.getAttribute('content') || 'width=device-width, initial-scale=1.0'; meta.setAttribute('content', 'width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=1.0'); setTimeout(() => meta.setAttribute('content', orig), 500); window.scrollTo(0, 0); }
export function initTouchGuard() {
  if (document.getElementById('touchGuardCss')) return; document.head.appendChild(h('style', { id: 'touchGuardCss' }, CSS));
  // Ctrl+ホイール（トラックパッドのピンチ）でページ全体が拡大されないようにする。3D の中は 3D の側が先に受けて拡大・縮小する
  window.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) e.preventDefault(); }, { passive: false });
  for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, e => { if (!e.target?.closest?.('#viewport, .viewport, canvas')) e.preventDefault(); }, { passive: false });
  const vv = window.visualViewport; if (!vv) return;
  const pill = h('button', { class: 'zoom-reset', id: 'zoomReset', hidden: true, title: '画面全体の拡大を解除して、元の大きさに戻す', onClick: () => resetPageZoom() }, '画面が拡大されています ・ 元の大きさに戻す'); pill.hidden = true; document.body.appendChild(pill);
  const sync = () => { const on = vv.scale > 1.03; pill.hidden = !on; if (on) { pill.style.left = (vv.offsetLeft + 8 / vv.scale) + 'px'; pill.style.top = (vv.offsetTop + 8 / vv.scale) + 'px'; pill.style.transform = `scale(${1 / vv.scale})`; } };
  vv.addEventListener('resize', sync); vv.addEventListener('scroll', sync); sync();
}
