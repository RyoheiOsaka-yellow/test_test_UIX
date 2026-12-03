// 宇都宮ライトレール (ライトライン) の線形、停留場、走る車両を地図に描く。
//   線形と停留場: OpenStreetMap (© OpenStreetMap contributors)。運行本数: 公表の時刻表から時間帯ごとの本数にしたもの (無ければ概数)
//   車両の位置: 公式の時刻表 (全列車・全停留場の発時刻) があるときは、その時刻どおりに停留場の間を補間して動かす (通常ダイヤ。当日の遅れや臨時列車は入らない)。
//   時刻表が無いときは、時間帯ごとの本数を等間隔に並べた目安の位置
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
    for (const o of [...barsG.children]) { barsG.remove(o); o.geometry?.dispose(); o.material?.dispose(); }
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
  // 広域では車両が小さくなるので、光る点を重ねて位置が分かるようにする (下り 黄、上り 水色)
  const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.32, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const dotPos = new Float32Array(MAXT * 3), dotCol = new Float32Array(MAXT * 3), dotGeo = new THREE.BufferGeometry(); dotGeo.setAttribute('position', new THREE.BufferAttribute(dotPos, 3)); dotGeo.setAttribute('color', new THREE.BufferAttribute(dotCol, 3));
  const dots = new THREE.Points(dotGeo, new THREE.PointsMaterial({ size: 22, sizeAttenuation: false, map: dotTex, vertexColors: true, transparent: true, depthTest: false, depthWrite: false, fog: false })); dots.frustumCulled = false; dots.renderOrder = 58; dots.name = 'lrt-dots'; root.add(dots); let nDot = 0;
  const endDots = () => { dotGeo.setDrawRange(0, nDot); dotGeo.attributes.position.needsUpdate = dotGeo.attributes.color.needsUpdate = true; dots.visible = S.wide && nDot > 0; };
  // 時刻表: 列車ごとに [時刻 (分), 線に沿った距離] の並びにしておく
  const TT = lrt.tt ? Object.fromEntries(Object.entries(lrt.tt.trips).map(([k, v]) => [k, v.map(r => { const pts = []; for (let i = 0; i < NS; i++) if (r[i + 1] >= 0) pts.push([r[i + 1], stops[i].m, i]); pts.sort((a, b) => a[0] - b[0]); return { rapid: r[0] === 1, dir: k.endsWith('_in') ? 1 : 0, pts, t0: pts[0][0], t1: pts[pts.length - 1][0] }; })])) : null;
  const ttPos = (tr, tm) => { const q = tr.pts; if (tm <= q[0][0]) return q[0][1]; for (let i = 1; i < q.length; i++) if (tm < q[i][0]) { const u = (tm - q[i - 1][0]) / (q[i][0] - q[i - 1][0]), d = Math.min(0.22, 0.3 / (q[i][0] - q[i - 1][0])), w = Math.max(0, Math.min(1, (u - d) / (1 - d))), e = w * w * (3 - 2 * w); return q[i - 1][1] + (q[i][1] - q[i - 1][1]) * e; } return q[q.length - 1][1]; };   // 発車の前に少し止まる
  const placeTram = (mC, dir, k, n) => { for (let car = -1; car <= 1; car++) { at(mC + car * 9.9 * k * 0.9, p); const off = dir ? 3.4 : 0, x = p.x + p.dy * off, y = p.y - p.dx * off; eul.set(0, Math.atan2(p.dy, p.dx), 0); quat.setFromEuler(eul); vPos.set(x, S.wide ? 14 : gy(x, y) - 0.25, -y); vScl.set(k * 0.9, S.wide ? k * 1.6 : 1, S.wide ? k * 2.2 : 1); m4.compose(vPos, quat, vScl); body.setMatrixAt(n, m4); top.setMatrixAt(n, m4); n++; if (car === 0 && S.wide && nDot < MAXT) { dotPos.set([x, 120, -y], nDot * 3); dotCol.set(dir ? [0.35, 0.9, 1] : [1, 0.86, 0.25], nDot * 3); nDot++; } } return n; };
  let running = [0, 0];
  function update(dt, cls = 0) {
    const h = getHour(); if (Math.abs(h - lastH) > 1e-7) { drift = 0; lastH = h; } else drift += dt * 60 / 3600;   // 時計が止まっているときは、1 秒 = 1 分で進めて見せる
    tNow = (h + drift) % 24; nDot = 0; if (!S.on || !S.trams) { body.count = top.count = 0; nActive = 0; endDots(); return; }
    const F = cls === 0 ? freq.wk : freq.hol, k = S.wide ? 16 : 1; let n = 0, trams = 0;
    if (TT) { const tm = tNow * 60; running = [0, 0]; for (const key of cls === 0 ? ['wk_out', 'wk_in'] : ['hol_out', 'hol_in']) for (const tr of TT[key]) { const t = tm >= tr.t0 - 0.5 && tm <= tr.t1 + 0.5 ? tm : tm + 1440 <= tr.t1 + 0.5 && tm + 1440 >= tr.t0 - 0.5 ? tm + 1440 : -1; if (t < 0 || trams >= MAXT) continue; trams++; running[tr.dir]++; n = placeTram(ttPos(tr, t), tr.dir, k, n); }
      body.count = top.count = n; body.instanceMatrix.needsUpdate = top.instanceMatrix.needsUpdate = true; nActive = trams; endDots(); return; }
    for (let dir = 0; dir < 2; dir++) for (let hh = 0; hh < 24; hh++) { const c = F[hh]; if (!c) continue; for (let j = 0; j < c; j++) { const dep = hh + (j + 0.5) / c + (dir ? 0.5 / c : 0), tau = tNow - dep; if (tau < -0.004 || tau > RUN + 0.004 || trams >= MAXT) continue; trams++;
      const mC = progress(Math.max(0, Math.min(RUN, tau)));
      for (let car = -1; car <= 1; car++) { const m = dir ? LEN - (mC - stops[0].m) - (LEN - stops[NS - 1].m) + car * 9.9 * k * 0.9 : mC + car * 9.9 * k * 0.9; at(m, p); const off = dir ? 3.4 : 0, x = p.x + p.dy * off, y = p.y - p.dx * off;
        eul.set(0, Math.atan2(p.dy, p.dx), 0); quat.setFromEuler(eul); vPos.set(x, S.wide ? 14 : gy(x, y) - 0.25, -y); vScl.set(k * 0.9, S.wide ? k * 1.6 : 1, S.wide ? k * 2.2 : 1); m4.compose(vPos, quat, vScl); body.setMatrixAt(n, m4); top.setMatrixAt(n, m4); n++; } } }
    body.count = top.count = n; body.instanceMatrix.needsUpdate = top.instanceMatrix.needsUpdate = true; nActive = trams; endDots();
  }
  function apply() { root.visible = S.on; near.visible = !S.wide; far.visible = farEdge.visible = stopWide.visible = S.wide; stopG.visible = !S.wide; barsG.visible = S.bars && !!barInfo; }
  function set(o) { const w = S.wide; Object.assign(S, o); apply(); if (w !== S.wide && barInfo) setBars(barInfo.vals, undefined, barInfo.label); }
  onTheme?.(t => { lineMat.opacity = t.bloom ? 0.8 : t.real ? 0.4 : 0.55; });
  apply();
  const trams = () => { const o = [], mm = new THREE.Matrix4(), v = new THREE.Vector3(); for (let i = 1; i < body.count; i += 3) { body.getMatrixAt(i, mm); v.setFromMatrixPosition(mm); o.push([Math.round(v.x), Math.round(v.y), Math.round(v.z)]); } return o; };
  // 時刻表の列車を 1 日分、時刻 (横) × 距離 (縦) の線で描く (ダイヤ図)。nowH は現在時刻の印
  function diagram(cls, nowH) {
    if (!TT) return ''; const W = 320, H = 150, L = 6, T0 = 300, T1 = 1470, X = t => L + (t - T0) / (T1 - T0) * (W - L - 4), m0 = stops[0].m, m1 = stops[NS - 1].m, Y = m => 10 + (m - m0) / (m1 - m0) * (H - 24); let svg = '';
    for (let h = 6; h <= 24; h += 3) svg += `<line x1="${X(h * 60)}" x2="${X(h * 60)}" y1="8" y2="${H - 12}" stroke="rgba(120,180,255,0.14)"/><text x="${X(h * 60)}" y="${H - 2}" font-size="7.5" fill="#7d93b5" text-anchor="middle">${h}時</text>`;
    for (const i of [0, 6, 11, NS - 1]) svg += `<line x1="${L}" x2="${W - 4}" y1="${Y(stops[i].m)}" y2="${Y(stops[i].m)}" stroke="rgba(120,180,255,0.14)"/><text x="${L + 2}" y="${Y(stops[i].m) - 1.5}" font-size="6.5" fill="#7d93b5">${stops[i].n}</text>`;
    for (const key of cls === 0 ? ['wk_out', 'wk_in'] : ['hol_out', 'hol_in']) for (const tr of TT[key]) svg += `<polyline fill="none" stroke="${tr.rapid ? '#ff5f6d' : tr.dir ? '#4da3ff' : '#ffcf00'}" stroke-width="${tr.rapid ? 0.9 : 0.45}" opacity="0.9" points="${tr.pts.map(q => `${X(q[0]).toFixed(1)},${Y(q[1]).toFixed(1)}`).join(' ')}"/>`;
    if (nowH != null) { const t = nowH * 60 < T0 ? nowH * 60 + 1440 : nowH * 60; if (t <= T1) svg += `<line x1="${X(t)}" x2="${X(t)}" y1="6" y2="${H - 12}" stroke="#ffffff" stroke-width="0.8"/>`; }
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block">${svg}</svg><div class="legend"><span><i style="background:#ffcf00"></i>下り（芳賀・高根沢工業団地 方面）</span><span><i style="background:#4da3ff"></i>上り</span><span><i style="background:#ff5f6d"></i>快速</span></div>`;
  }
  // 停留場 i のこのあとの発車 (時刻表)。[{ t: 分, dir, rapid, to: 行き先の停留場番号 }]
  const nextDep = (i, cls, n = 4) => { if (!TT) return []; const tm = tNow * 60, o = []; for (const key of cls === 0 ? ['wk_out', 'wk_in'] : ['hol_out', 'hol_in']) for (const tr of TT[key]) { const q = tr.pts.find(x => x[2] === i); if (!q || q === tr.pts[tr.pts.length - 1] || q[0] < tm) continue; o.push({ t: q[0], dir: tr.dir, rapid: tr.rapid, to: tr.pts[tr.pts.length - 1][2] }); } return [0, 1].flatMap(d => o.filter(x => x.dir === d).sort((a, b) => a.t - b.t).slice(0, n)); };
  const ttInfo = TT ? { revision: lrt.tt.revision, counts: Object.fromEntries(Object.entries(TT).map(([k, v]) => [k, v.length])), rapid: TT.wk_out.filter(t => t.rapid).length, first: Math.min(...TT.wk_out.map(t => t.t0), ...TT.wk_in.map(t => t.t0)), last: Math.max(...TT.wk_out.map(t => t.t1), ...TT.wk_in.map(t => t.t1)), realtime: lrt.tt.realtime, sources: lrt.tt.sources } : null;
  return { group: root, set, state: S, setBars, update, trams, stops, length: LEN, freq, runMin: RUN * 60, active: () => nActive, running: () => running, now: () => tNow, at, tt: ttInfo, diagram, nextDep };
}
