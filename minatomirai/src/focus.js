// クラブ専用版 (site.focus): 1 つの会場を画面の中心に固定して、見る向き・高さ・範囲・切り口を切り替える左パネルの操作。
//   向きと高さと範囲は視点だけを変え、切り口 (site.focus.views。ツアーの場面と同じ書き方) は表示する内容だけを変えるので、自由に組み合わせられる。
//   県全域・関東と全国 は、県全域の表示の「クラブ中心」に切り替える (会場が中心のまま)。
import * as THREE from 'three';
const DIRS = [['北から', 0], ['東から', 90], ['南から', 180], ['西から', 270]];
const ELS = [['真上', 86], ['斜め', 38], ['低く', 14]];
const RANGES = [['venue', '会場', 420, '会場の建物と、そのまわり'], ['walk', '徒歩圏', 1100, '会場から歩いて 10 分ほどの範囲'], ['station', '駅まで', 2300, '最寄りの駅と商店街まで'], ['city', '市内', 15000, '市内のどこから来て、どこへ回るか'], ['pref', '県全域', 0, '県内のどの市町から来るか'], ['wide', '関東・全国', 0, 'どの都道府県から来るか']];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function initFocus(ctx) {
  const { site, gps, tour, applyViewState, fly, controls, getCamera, terrainSampler } = ctx, F = site?.focus; if (!F?.views?.length || !gps) return null;
  const [cx, cy] = F.c, S = { view: F.start?.view ?? F.views[0].id, az: F.start?.az ?? 200, el: F.start?.el ?? 38, range: F.start?.range ?? 'walk', rot: false };
  const el = document.createElement('div'); el.id = 'focus'; (document.getElementById('btn-tour')?.parentElement ?? document.getElementById('panel').firstElementChild).after(el);
  const isPref = () => S.range === 'pref' || S.range === 'wide', near = (a, b) => Math.abs(((a - b + 540) % 360) - 180) < 8;
  // 注視点 (会場) から 方位 az (0 = 北から見る・時計回り)、仰角 el、距離 dist の位置にカメラを置く
  const view = dist => { const a = S.az * Math.PI / 180, e = S.el * Math.PI / 180, gy = Math.max(0, terrainSampler?.(cx, cy) ?? 0) + 8; return [new THREE.Vector3(cx + Math.sin(a) * Math.cos(e) * dist, gy + Math.sin(e) * dist, -(cy + Math.cos(a) * Math.cos(e) * dist)), new THREE.Vector3(cx, gy, -cy)]; };
  // 手で回したあとは、いまの向きと高さを読み直す (範囲や切り口を変えても、向きが勝手に戻らないように)
  let moved = false; controls.addEventListener('start', () => { moved = true; });   // 利用者が手で視点を動かした
  function readCam() {
    if (!moved || isPref()) return; const cam = getCamera(), d = cam.position.clone().sub(controls.target), L = d.length(); if (!(L > 1) || Math.hypot(controls.target.x - cx, controls.target.z + cy) > Math.max(120, L * 0.35)) return;
    S.el = Math.max(6, Math.min(86, Math.asin(Math.max(-1, Math.min(1, d.y / L))) * 180 / Math.PI)); if (S.el < 84) S.az = (Math.atan2(d.x, -d.z) * 180 / Math.PI + 360) % 360;
  }
  function apply(o = {}, instant = false) {
    if (tour?.active) tour.stop(); if (!('az' in o) && !('el' in o)) readCam(); moved = false; Object.assign(S, o);
    const v = F.views.find(q => q.id === S.view) ?? F.views[0];
    if (isPref()) { gps.set({ tab: 'tour', open: true, on: true, play: false }); gps.pref?.set({ mode: 'club', combo: F.combo, cz: S.range, layer: 'city', play: false }, true); }
    else {
      const st = tour.stateOf(v); if (!v.th) delete st.th; if (st.gps?.on) st.gps = { ...st.gps, scope: S.range === 'city' ? 'wide' : 'core' };
      applyViewState(st); const [p, t] = view(RANGES.find(q => q[0] === S.range)[2]); fly(p, t, instant);
    }
    render();
  }
  const speed0 = controls.autoRotateSpeed;
  function rotate(on) { S.rot = !!on; controls.autoRotate = S.rot; controls.autoRotateSpeed = S.rot ? 1.4 : speed0;   // 約 43 秒で一周
    const c = document.getElementById('chk-rotate'); if (c) c.checked = S.rot; render(); }
  function render() {
    const pv = isPref(), row = (cls, list) => `<div class="fc-row ${cls}">${list.join('')}</div>`;
    el.innerHTML = `<div class="sec-title">${esc(F.name)}を中心に見る</div>
      <div class="fc-lab">向き</div>${row('c5', [...DIRS, [F.station?.n ?? '駅から', F.station?.az ?? 270]].map(([n, az]) => `<button data-az="${az}" class="${!pv && S.el < 84 && near(S.az, az) ? 'active' : ''}" ${pv ? 'disabled' : ''}>${n}</button>`))}
      <div class="fc-lab">高さ</div>${row('c4', [...ELS.map(([n, e]) => `<button data-el="${e}" class="${!pv && Math.abs(S.el - e) < 5 ? 'active' : ''}" ${pv ? 'disabled' : ''}>${n}</button>`), `<button data-rot="1" class="${S.rot ? 'active' : ''}" ${pv ? 'disabled' : ''} title="会場のまわりを、ゆっくり一周し続けます">${S.rot ? '■ 止める' : '⟳ まわる'}</button>`])}
      <div class="fc-lab">範囲</div>${row('c3', RANGES.map(([id, n, , tip]) => `<button data-range="${id}" class="${S.range === id ? 'active' : ''}" title="${tip}">${n}</button>`))}
      <div class="fc-lab">切り口${pv ? '（押すと会場のまわりに戻ります）' : ''}</div>${row('c2', F.views.map(q => `<button data-view="${q.id}" class="${!pv && S.view === q.id ? 'active' : ''}" title="${esc(q.tip ?? '')}">${esc(q.n)}</button>`))}`;
  }
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
    if (d.az != null) { readCam(); apply({ az: +d.az, el: S.el >= 84 ? 38 : S.el }); }
    else if (d.el != null) { readCam(); apply({ el: +d.el, az: S.az }); }
    else if (d.rot) rotate(!S.rot);
    else if (d.range) apply({ range: d.range });
    else if (d.view) { const q = F.views.find(x => x.id === d.view); apply({ view: d.view, range: q?.range ?? (isPref() ? 'walk' : S.range) }); }
  });
  render();
  return { apply, rotate, state: S, get views() { return F.views.map(q => q.id); } };
}
