// 宇都宮ライトレール (ライトライン) の線形、停留場、走る車両を地図に描く。
//   線形と停留場: OpenStreetMap (© OpenStreetMap contributors)。運行本数: 公表の時刻表から時間帯ごとの本数にしたもの (無ければ概数)
//   車両の位置は、時間帯ごとの本数を等間隔に並べ、停留場間を一定の速さで走るとして計算した目安で、実際の運行位置ではない
import * as THREE from 'three';

// 片道の 1 時間あたりの本数 (概数)。公表の時刻表を読めたときは lrt.freq で置き換える
const FREQ_DEFAULT = { wk: [0, 0, 0, 0, 1, 4, 7, 8, 8, 6, 5, 5, 5, 5, 5, 5, 6, 7, 7, 6, 5, 4, 3, 2], hol: [0, 0, 0, 0, 1, 3, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 4, 4, 3, 2] };
const textSprite = (text, color = '#ffffff', bg = 'rgba(20,24,34,0.82)') => { const c = document.createElement('canvas'), g = c.getContext('2d'), fs = 44; g.font = `600 ${fs}px sans-serif`; const w = Math.ceil(g.measureText(text).width) + 28; c.width = w; c.height = fs + 22; g.font = `600 ${fs}px sans-serif`; g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, c.height, 12); g.fill(); g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 14, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, fog: false })); sp.userData.aspect = w / c.height; sp.renderOrder = 60; return sp; };

export function initLrt(ctx) {
  const { scene, lrt, header, terrainSampler, getHour, onTheme } = ctx, P = lrt.line, NP = P.length, BOX = header.box;
  const inBox = (x, y) => x > BOX[0] + 2 && x < BOX[2] - 2 && y > BOX[1] + 2 && y < BOX[3] - 2, gy = (x, y) => inBox(x, y) ? Math.max(0, terrainSampler(x, y)) + 0.5 : 1.2;
  const cum = new Float64Array(NP); for (let i = 1; i < NP; i++) cum[i] = cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  const LEN = cum[NP - 1], freq = lrt.freq ?? FREQ_DEFAULT, RUN = (lrt.runMin ?? 48) / 60, DWELL = 25 / 3600;
  // 線に沿った距離 m → 位置と向き
  function at(m, out = {}) { m = Math.max(0, Math.min(LEN - 0.01, m)); let lo = 0, hi = NP - 1; while (hi - lo > 1) { const md = (lo + hi) >> 1; if (cum[md] <= m) lo = md; else hi = md; } const t = (m - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]), dx = P[hi][0] - P[lo][0], dy = P[hi][1] - P[lo][1], l = Math.hypot(dx, dy) || 1; out.x = P[lo][0] + dx * t; out.y = P[lo][1] + dy * t; out.dx = dx / l; out.dy = dy / l; return out; }
  // 停留場は線に沿った距離で並べ直す (線の上に載せる)
  const stops = lrt.stops.map(s => { let best = 0, bd = 1e18; for (let i = 0; i < NP; i++) { const d = (P[i][0] - s.x) ** 2 + (P[i][1] - s.y) ** 2; if (d < bd) { bd = d; best = i; } } return { ...s, m: cum[best] }; }).sort((a, b) => a.m - b.m), NS = stops.length;
  const root = new THREE.Group(); root.name = 'lrt'; scene.add(root);
  const S = { on: true, trams: true, bars: false, wide: false };
  // ---- 線: 細い帯 (3D の範囲で道路に重ねる) と、太い帯 (広域) ----
  function ribbon(w, off, step, lift) { const pos = [], idx = [], q = {}; let n = 0; for (let m = 0; m <= LEN; m += step) { at(m, q); const nx = q.dy, ny = -q.dx, y = gy(q.x, q.y) + lift; pos.push(q.x + nx * (off - w / 2), y, -(q.y + ny * (off - w / 2)), q.x + nx * (off + w / 2), y, -(q.y + ny * (off + w / 2))); if (n) idx.push(n * 2 - 2, n * 2 - 1, n * 2, n * 2 - 1, n * 2 + 1, n * 2); n++; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g; }
  const lineMat = new THREE.MeshBasicMaterial({ color: '#ffcf00', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  const near = new THREE.Mesh(ribbon(7.2, 1.7, 6, 0), lineMat); near.renderOrder = 7; root.add(near);
  const far = new THREE.Mesh(ribbon(90, 0, 40, 6), new THREE.MeshBasicMaterial({ color: '#ffcf00', side: THREE.DoubleSide, fog: false })); far.renderOrder = 30; far.visible = false; root.add(far);
  const farEdge = new THREE.Mesh(ribbon(150, 0, 40, 5), new THREE.MeshBasicMaterial({ color: '#2a2a2a', side: THREE.DoubleSide, fog: false })); farEdge.renderOrder = 29; farEdge.visible = false; root.add(farEdge);
  // ---- 停留場 ----
  const stopG = new THREE.Group(), stopWide = new THREE.Group(), barsG = new THREE.Group(); root.add(stopG, stopWide, barsG); stopWide.visible = false; barsG.visible = false;
  const platMat = new THREE.MeshLambertMaterial({ color: '#d9dde3' }), roofM = new THREE.MeshLambertMaterial({ color: '#3a3f48' }), yel = new THREE.MeshLambertMaterial({ color: '#ffcf00' }), q = {};
  for (const s of stops) {
    at(s.m, q); const ang = Math.atan2(q.dy, q.dx), nx = q.dy, ny = -q.dx;
    if (inBox(q.x, q.y)) for (const sd of [-1, 1]) { const off = 1.7 + sd * 4.1, x = q.x + nx * off, y = q.y + ny * off, g = new THREE.Group(); g.position.set(x, gy(x, y) - 0.3, -y); g.rotation.y = ang;
      const pl = new THREE.Mesh(new THREE.BoxGeometry(34, 0.45, 2.6), platMat); pl.position.y = 0.22; const rf = new THREE.Mesh(new THREE.BoxGeometry(26, 0.18, 2.9), roofM); rf.position.y = 3.3; const band = new THREE.Mesh(new THREE.BoxGeometry(26, 0.25, 0.12), yel); band.position.set(0, 3.1, -sd * 1.45); g.add(pl, rf, band);
      for (const px of [-11, -4, 4, 11]) { const po = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.1, 6), roofM); po.position.set(px, 1.75, sd * 0.9); g.add(po); } stopG.add(g); }
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(120, 120, 6, 24), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false })), rim = new THREE.Mesh(new THREE.CylinderGeometry(170, 170, 4, 24), new THREE.MeshBasicMaterial({ color: '#2a2a2a', fog: false })); disc.position.set(q.x, 9, -q.y); rim.position.set(q.x, 7, -q.y); disc.renderOrder = 32; rim.renderOrder = 31; stopWide.add(rim, disc);
    s.px = q.x; s.py = q.y; if (s.tc || s.n === 'グリーンスタジアム前' || s === stops[NS - 1]) { const lab = textSprite(s.n, '#ffffff'); lab.center.set(0.5, 0); lab.position.set(q.x, 330 + (stopWide.children.length % 4) * 190, -q.y); lab.scale.set(230 * lab.userData.aspect, 230, 1); stopWide.add(lab); }
  }
  // ---- 停留場ごとの柱 (利用者数など) ----
  let barInfo = null;
  function setBars(vals, color = '#ffcf00', label = '') {
    for (const o of [...barsG.children]) { barsG.remove(o); o.geometry?.dispose(); }
    barInfo = vals ? { vals, label } : null; if (!vals) return; const srt = vals.map(v => Math.abs(v || 0)).sort((a, b) => b - a), mx = Math.max(1e-6, (srt[1] ?? srt[0]) * 1.15);   // 2 番めの 1.15 倍を上限に (宇都宮駅東口だけが突出するため)。上限を超えた柱は先を白くする
    stops.forEach((s, i) => { const v = vals[i]; if (!(Math.abs(v) > 0)) return; const over = Math.abs(v) > mx, h = Math.min(1.25, Math.abs(v) / mx) * (S.wide ? 3600 : 240), r = S.wide ? 170 : 9, y0 = S.wide ? 12 : gy(s.px, s.py), c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), new THREE.MeshBasicMaterial({ color: v < 0 ? '#4da3ff' : color, transparent: true, opacity: 0.92, fog: false })); c.position.set(s.px, y0 + h / 2, -s.py); c.renderOrder = 33; barsG.add(c);
      if (over) { const t = new THREE.Mesh(new THREE.ConeGeometry(r, r * 1.6, 20), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false })); t.position.set(s.px, y0 + h + r * 0.8, -s.py); t.renderOrder = 33; barsG.add(t); } });
    apply();
  }
  // ---- 車両: 3 車体の連接車 (全長 約 30 m)。黄色の車体に濃い灰色の窓まわり ----
  const MAXT = 64, bodyG = new THREE.BoxGeometry(9.6, 1.5, 2.65).translate(0, 1.15, 0), topG = new THREE.BoxGeometry(9.4, 1.5, 2.55).translate(0, 2.65, 0);
  const body = new THREE.InstancedMesh(bodyG, new THREE.MeshLambertMaterial({ color: '#ffd21a', emissive: '#5a4700', emissiveIntensity: 0.25 }), MAXT * 3), top = new THREE.InstancedMesh(topG, new THREE.MeshLambertMaterial({ color: '#2b2f38' }), MAXT * 3);
  body.frustumCulled = top.frustumCulled = false; body.castShadow = true; body.renderOrder = top.renderOrder = 34; root.add(body, top);
  // 出発からの時間 (時) → 線に沿った距離 (下り方向)。停留場で少し止まる
  const runT = RUN - NS * DWELL, tArr = stops.map((s, i) => (s.m - stops[0].m) / (stops[NS - 1].m - stops[0].m) * runT + i * DWELL);
  function progress(tau) { if (tau <= 0) return stops[0].m; for (let i = 0; i < NS - 1; i++) { if (tau < tArr[i] + DWELL) return stops[i].m; if (tau < tArr[i + 1]) { const u = (tau - tArr[i] - DWELL) / (tArr[i + 1] - tArr[i] - DWELL), e = u * u * (3 - 2 * u); return stops[i].m + (stops[i + 1].m - stops[i].m) * e; } } return stops[NS - 1].m; }
  const m4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), eul = new THREE.Euler(), vPos = new THREE.Vector3(), vScl = new THREE.Vector3(), p = {};
  let drift = 0, lastH = -1, nActive = 0, tNow = 0;
  function update(dt, cls = 0) {
    const h = getHour(); if (Math.abs(h - lastH) > 1e-7) { drift = 0; lastH = h; } else drift += dt * 60 / 3600;   // 時計が止まっているときは、1 秒 = 1 分で進めて見せる
    tNow = (h + drift) % 24; if (!S.on || !S.trams) { body.count = top.count = 0; nActive = 0; return; }
    const F = cls === 0 ? freq.wk : freq.hol, k = S.wide ? 16 : 1; let n = 0, trams = 0;
    for (let dir = 0; dir < 2; dir++) for (let hh = 0; hh < 24; hh++) { const c = F[hh]; if (!c) continue; for (let j = 0; j < c; j++) { const dep = hh + (j + 0.5) / c + (dir ? 0.5 / c : 0), tau = tNow - dep; if (tau < -0.004 || tau > RUN + 0.004 || trams >= MAXT) continue; trams++;
      const mC = progress(Math.max(0, Math.min(RUN, tau)));
      for (let car = -1; car <= 1; car++) { const m = dir ? LEN - (mC - stops[0].m) - (LEN - stops[NS - 1].m) + car * 9.9 * k * 0.9 : mC + car * 9.9 * k * 0.9; at(m, p); const off = dir ? 3.4 : 0, x = p.x + p.dy * off, y = p.y - p.dx * off;
        eul.set(0, Math.atan2(p.dy, p.dx), 0); quat.setFromEuler(eul); vPos.set(x, S.wide ? 14 : gy(x, y) - 0.25, -y); vScl.set(k * 0.9, S.wide ? k * 1.6 : 1, S.wide ? k * 2.2 : 1); m4.compose(vPos, quat, vScl); body.setMatrixAt(n, m4); top.setMatrixAt(n, m4); n++; } } }
    body.count = top.count = n; body.instanceMatrix.needsUpdate = top.instanceMatrix.needsUpdate = true; nActive = trams;
  }
  function apply() { root.visible = S.on; near.visible = !S.wide; far.visible = farEdge.visible = stopWide.visible = S.wide; stopG.visible = !S.wide; barsG.visible = S.bars && !!barInfo; }
  function set(o) { const w = S.wide; Object.assign(S, o); apply(); if (w !== S.wide && barInfo) setBars(barInfo.vals, undefined, barInfo.label); }
  onTheme?.(t => { lineMat.opacity = t.bloom ? 0.8 : t.real ? 0.4 : 0.55; });
  apply();
  const trams = () => { const o = [], mm = new THREE.Matrix4(), v = new THREE.Vector3(); for (let i = 1; i < body.count; i += 3) { body.getMatrixAt(i, mm); v.setFromMatrixPosition(mm); o.push([Math.round(v.x), Math.round(v.y), Math.round(v.z)]); } return o; };
  return { group: root, set, state: S, setBars, update, trams, stops, length: LEN, freq, runMin: RUN * 60, active: () => nActive, now: () => tNow, at };
}
