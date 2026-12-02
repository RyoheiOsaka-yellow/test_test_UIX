// 会場と運動施設の 3D モデル。PLATEAU の建物では箱にしかならない競技場を、輪郭 (OpenStreetMap) と競技の規格寸法から組み立てる。
//   ・ピッチ、トラック、野球場、テニスコート (線は規格どおり)
//   ・スタジアムの客席 (段床)、外壁、屋根、照明
//   ・客席の人の点 (入場者数 ÷ 収容人数 だけ埋める)。点の位置は演出で、実際の着席位置ではない
import * as THREE from 'three';

const TAU = Math.PI * 2;
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
// 芝の縞
function grass(g, x, y, w, h, n = 12, a = '#58a84e', b = '#66b65a') { for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(x + i * w / n, y, w / n + 1, h); } }
const line = (g, lw = 2) => { g.strokeStyle = '#ffffff'; g.lineWidth = lw; g.lineCap = 'butt'; };
// サッカー: 長さ FL × 幅 FW (m) を、左上 (x0, y0)・縮尺 s (px/m) で描く
function soccer(g, x0, y0, s, FL = 105, FW = 68) {
  line(g, Math.max(1.5, 0.22 * s)); const X = m => x0 + m * s, Y = m => y0 + m * s, cy = FW / 2;
  g.strokeRect(X(0), Y(0), FL * s, FW * s); g.beginPath(); g.moveTo(X(FL / 2), Y(0)); g.lineTo(X(FL / 2), Y(FW)); g.stroke(); g.beginPath(); g.arc(X(FL / 2), Y(cy), 9.15 * s, 0, TAU); g.stroke();
  for (const sd of [0, 1]) { const gx = sd ? FL : 0, d = sd ? -1 : 1; g.strokeRect(X(Math.min(gx, gx + d * 16.5)), Y(cy - 20.16), 16.5 * s, 40.32 * s); g.strokeRect(X(Math.min(gx, gx + d * 5.5)), Y(cy - 9.16), 5.5 * s, 18.32 * s);
    g.beginPath(); g.arc(X(gx + d * 11), Y(cy), 9.15 * s, sd ? Math.PI - 0.925 : -0.925, sd ? Math.PI + 0.925 : 0.925); g.stroke(); }
}
function rugby(g, x0, y0, s, FL = 100, FW = 70, IG = 8) {   // インゴール込みの長さ FL + 2 IG
  line(g, Math.max(1.5, 0.2 * s)); const X = m => x0 + m * s, Y = m => y0 + m * s; g.strokeRect(X(0), Y(0), (FL + 2 * IG) * s, FW * s);
  for (const m of [IG, IG + 22, IG + FL / 2, IG + FL - 22, IG + FL]) { g.beginPath(); g.moveTo(X(m), Y(0)); g.lineTo(X(m), Y(FW)); g.stroke(); }
  g.setLineDash([5 * s, 5 * s]); for (const m of [IG + 40, IG + 60]) { g.beginPath(); g.moveTo(X(m), Y(0)); g.lineTo(X(m), Y(FW)); g.stroke(); } for (const m of [5, 15, FW - 15, FW - 5]) { g.beginPath(); g.moveTo(X(IG), Y(m)); g.lineTo(X(IG + FL), Y(m)); g.stroke(); } g.setLineDash([]);
}
// 陸上トラック: 直線 st、内側の半径 R、レーン n 本。中に芝
function trackShape(g, cx, cy, s, st, R, lanes, lw = 1.22) {
  const path = r => { g.beginPath(); g.moveTo(cx - st / 2 * s, cy - r * s); g.lineTo(cx + st / 2 * s, cy - r * s); g.arc(cx + st / 2 * s, cy, r * s, -Math.PI / 2, Math.PI / 2); g.lineTo(cx - st / 2 * s, cy + r * s); g.arc(cx - st / 2 * s, cy, r * s, Math.PI / 2, Math.PI * 1.5); g.closePath(); };
  g.fillStyle = '#b4563f'; path(R + lanes * lw + 1.5); g.fill(); g.fillStyle = '#58a84e'; path(R - 0.3); g.fill(); line(g, Math.max(1, 0.12 * s)); for (let i = 0; i <= lanes; i++) { path(R + i * lw); g.stroke(); }
  g.fillStyle = '#b4563f'; g.fillRect(cx - (st / 2 + 22) * s, cy - (R + lanes * lw + 1.5) * s, 22 * s, lanes * lw * s + 1.5 * s);   // 100 m の直線の延長
}
const TEX = new Map();
function fieldTex(k, L, W) {
  const key = `${k}:${Math.round(L / 4)}:${Math.round(W / 4)}`; if (TEX.has(key)) return TEX.get(key);
  const s = Math.min(8, 1400 / L), w = Math.round(L * s), h = Math.round(W * s);
  const t = canvasTex(w, h, g => {
    if (k === 'soccer' || k === 'rugby') { grass(g, 0, 0, w, h, Math.round(L / 6)); const m = Math.max(1.5, Math.min(4, (W - 64) / 2)); if (k === 'soccer') soccer(g, (L - (L - 2 * m)) / 2 * s, m * s, s, L - 2 * m, W - 2 * m); else rugby(g, m * s, m * s, s, L - 2 * m - 16, W - 2 * m, 8); }
    else if (k === 'track') { g.clearRect(0, 0, w, h); const R = W / 2 * 0.76, lanes = 8, lw = (W / 2 - R - 1.5) / lanes; trackShape(g, w / 2, h / 2, s, Math.max(10, L - W - 2), R, lanes, lw); const fl = Math.min(105, L - W + 2 * R * 0.5), fw = Math.min(68, 2 * R - 6); grass(g, w / 2 - fl / 2 * s, h / 2 - fw / 2 * s, fl * s, fw * s, 14); soccer(g, w / 2 - fl / 2 * s, h / 2 - fw / 2 * s, s, fl, fw); }
    else if (k === 'baseball') {   // 本塁が左下の角、外野が右上。扇形の外は透明
      g.clearRect(0, 0, w, h); const R = L * s; g.save(); g.beginPath(); g.moveTo(0, h); g.arc(0, h, R, -Math.PI / 2, 0); g.closePath(); g.clip(); g.fillStyle = '#62b257'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#c99a66'; g.beginPath(); g.moveTo(0, h); g.arc(0, h, 29 * s, -Math.PI / 2, 0); g.closePath(); g.fill(); g.fillStyle = '#62b257'; const b = 27.43 * s / Math.SQRT2; g.beginPath(); g.moveTo(3 * s, h - 3 * s); g.lineTo(3 * s + 0, h - 3 * s - 2 * b * 0.72); g.lineTo(3 * s + 2 * b * 0.72, h - 3 * s - 2 * b * 0.72); g.lineTo(3 * s + 2 * b * 0.72, h - 3 * s); g.closePath(); g.fill();
      g.fillStyle = '#b98a5a'; g.beginPath(); g.arc(18.44 * s / Math.SQRT2 * 1, h - 18.44 * s / Math.SQRT2, 2.7 * s, 0, TAU); g.fill(); g.beginPath(); g.arc(0, h, 6 * s, 0, TAU); g.fill();
      line(g, Math.max(1.5, 0.25 * s)); g.beginPath(); g.moveTo(0, h); g.lineTo(0, h - R); g.moveTo(0, h); g.lineTo(R, h); g.stroke(); g.fillStyle = '#fff'; for (const [bx, by] of [[27.43, 0], [27.43, 27.43], [0, 27.43]]) g.fillRect(bx * s - 0.6 * s, h - by * s - 0.6 * s, 1.2 * s, 1.2 * s);
      g.strokeStyle = '#7a5a36'; g.lineWidth = 4 * s; g.beginPath(); g.arc(0, h, R - 2 * s, -Math.PI / 2, 0); g.stroke(); g.restore(); }
    else if (k === 'tennis') { g.fillStyle = '#2f7d5b'; g.fillRect(0, 0, w, h); const across = W > 30, n = Math.max(1, Math.round(L / (across ? 18.3 : 40))), cw = across ? 10.97 : 23.77, ch = across ? 23.77 : 10.97;
      for (let i = 0; i < n; i++) { const cx = (i + 0.5) * w / n, cy = h / 2, x = cx - cw / 2 * s, y = cy - ch / 2 * s; g.fillStyle = '#2f6fb0'; g.fillRect(x, y, cw * s, ch * s); line(g, Math.max(1, 0.12 * s)); g.strokeRect(x, y, cw * s, ch * s);
        if (across) { g.strokeRect(x + 1.37 * s, y, 8.23 * s, ch * s); g.beginPath(); g.moveTo(x, cy); g.lineTo(x + cw * s, cy); g.moveTo(x + 1.37 * s, cy - 6.4 * s); g.lineTo(x + 9.6 * s, cy - 6.4 * s); g.moveTo(x + 1.37 * s, cy + 6.4 * s); g.lineTo(x + 9.6 * s, cy + 6.4 * s); g.moveTo(cx, cy - 6.4 * s); g.lineTo(cx, cy + 6.4 * s); g.stroke(); }
        else { g.strokeRect(x, y + 1.37 * s, cw * s, 8.23 * s); g.beginPath(); g.moveTo(cx, y); g.lineTo(cx, y + ch * s); g.moveTo(cx - 6.4 * s, y + 1.37 * s); g.lineTo(cx - 6.4 * s, y + 9.6 * s); g.moveTo(cx + 6.4 * s, y + 1.37 * s); g.lineTo(cx + 6.4 * s, y + 9.6 * s); g.moveTo(cx - 6.4 * s, cy); g.lineTo(cx + 6.4 * s, cy); g.stroke(); } } }
    else { g.fillStyle = k === 'multi' ? '#c7b58d' : '#bfae86'; g.fillRect(0, 0, w, h); line(g, Math.max(1.5, 0.3 * s)); g.globalAlpha = 0.7; g.strokeRect(2 * s, 2 * s, w - 4 * s, h - 4 * s); g.globalAlpha = 1; }
  });
  TEX.set(key, t); return t;
}

export function initVenues(ctx) {
  const { scene, site, terrainSampler, onTheme, clubColor } = ctx, V3 = site.venues3d || { fields: [], stands: [] }, models = site.venueModels || [];
  const root = new THREE.Group(); root.name = 'venues'; scene.add(root);
  const ground = (x, y) => Math.max(0, terrainSampler(x, y)), groundMax = (x, y, r) => Math.max(ground(x, y), ...[0, 1, 2, 3, 4, 5].map(k => ground(x + Math.cos(k * TAU / 6) * r, y + Math.sin(k * TAU / 6) * r)));
  const flatMat = map => new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), lit = [];   // 夜に明るくする面
  // 地面に置く長方形 (長辺が局所 x、東から rot だけ回す)
  function slab(k, c, L, W, rot, lift = 0.35, y0) {
    const g = new THREE.PlaneGeometry(L, W); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, flatMat(fieldTex(k, L, W))); m.rotation.y = rot; m.position.set(c[0], (y0 ?? groundMax(c[0], c[1], Math.min(L, W) * 0.4)) + lift, -c[1]); m.renderOrder = 2; m.receiveShadow = true; root.add(m); lit.push(m.material); return m;
  }
  const box = (w, h, d, color, x, y, z, ry = 0, parent = root) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color })); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; parent.add(m); return m; };
  const stadia = models.filter(m => m.kind !== 'arena' && m.poly), near = (c, m, d) => Math.hypot(c[0] - m.x, c[1] - m.y) < d;
  // ---- 一般のピッチ・トラック ----
  for (const f of V3.fields) {
    if (stadia.some(m => near(f.c, m, 70))) continue;   // スタジアムの中は、スタジアムのモデルで描く
    if (f.k === 'track') { const sc = V3.fields.find(q => q.k === 'soccer' && Math.hypot(q.c[0] - f.c[0], q.c[1] - f.c[1]) < 30), ratio = f.L / f.W;
      if (sc) slab('track', sc.c, 179.4, 95, sc.rot); else if (ratio > 1.6 && ratio < 2.4 && f.L < 230) slab('track', f.c, f.L, f.W, f.rot); continue; }
    if (f.k === 'soccer' && V3.fields.some(q => q.k === 'track' && Math.hypot(q.c[0] - f.c[0], q.c[1] - f.c[1]) < 30)) continue;   // トラックの中のピッチは上で描いた
    if (f.k === 'baseball') { const L = f.L, g = new THREE.PlaneGeometry(L, L); g.rotateX(-Math.PI / 2); g.translate(L / 2, 0, -L / 2);   // 角 (本塁) を原点に。局所 +x が一塁線、−z が三塁線
      const m = new THREE.Mesh(g, flatMat(fieldTex('baseball', L, L))); m.rotation.y = f.rot - Math.PI / 4; m.position.set(f.c[0], groundMax(f.c[0] + Math.cos(f.rot) * L * 0.5, f.c[1] + Math.sin(f.rot) * L * 0.5, L * 0.35) + 0.35, -f.c[1]); m.renderOrder = 2; root.add(m); lit.push(m.material); continue; }
    slab(f.k, f.c, f.L, f.W, f.rot);
    if (f.k === 'soccer' && f.L > 80) for (const sd of [-1, 1]) { const gx = f.c[0] + Math.cos(f.rot) * sd * (f.L / 2 - 3), gy = f.c[1] + Math.sin(f.rot) * sd * (f.L / 2 - 3); box(0.3, 2.44, 7.32, '#ffffff', gx, ground(gx, gy) + 1.4, -gy, f.rot); }
  }
  // ---- スタジアム ----
  const crowds = new Map();   // 会場 id → { pts, seats, base[], order[], n }
  const concrete = new THREE.MeshLambertMaterial({ color: '#c9ced6', emissive: '#4a505a', emissiveIntensity: 0.4, side: THREE.DoubleSide }), wallMat = new THREE.MeshLambertMaterial({ color: '#c3cad4', emissive: '#59616e', emissiveIntensity: 0.55, side: THREE.DoubleSide }), roofMat = new THREE.MeshLambertMaterial({ color: '#f4f6f8', side: THREE.DoubleSide, transparent: true, opacity: 0.86 }), steel = new THREE.MeshLambertMaterial({ color: '#7d8794' });
  const glows = [];   // 照明の光 (夜だけ)
  function glow(x, y, z, size, parent) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#fff6d8', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sp.position.set(x, y, z); sp.scale.setScalar(size); parent.add(sp); glows.push(sp); }
  let _glow; const glowTex = () => _glow ??= canvasTex(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,250,220,0.55)'); r.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  // 中心から角度 a の向きに、多角形の縁までの距離 (局所座標)
  function rayPoly(poly, a) { const dx = Math.cos(a), dy = Math.sin(a); let best = 0; for (let i = 0; i < poly.length; i++) { const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length], ex = x2 - x1, ey = y2 - y1, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue; const t = (x1 * ey - y1 * ex) / den, u = (x1 * dy - y1 * dx) / den; if (t > 0 && u >= 0 && u <= 1 && t > best) best = t; } return best; }
  // 競技場の形 (直線 2a + 半円 R) の、角度 a の向きの半径
  const pillR = (a, hs, R) => { const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); if (s > 1e-6 && R / s * c <= hs) return R / s; return hs * c + Math.sqrt(Math.max(0, R * R - hs * hs * s * s)); };
  const rectR = (a, A, B, n = 5) => 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)) / A, n) + Math.pow(Math.abs(Math.sin(a)) / B, n), 1 / n);

  for (const m of stadia) {
    const g = new THREE.Group(); g.position.set(m.x, 0, -m.y); g.rotation.y = m.rot; root.add(g); g.name = 'venue-' + m.id;
    const y0 = groundMax(m.x, m.y, Math.min(m.L, m.W) * 0.3) + 0.3, cr = Math.cos(-m.rot), sr = Math.sin(-m.rot), poly = m.poly.map(([x, y]) => { const dx = x - m.x, dy = y - m.y; return [dx * cr - dy * sr, dx * sr + dy * cr]; });   // 輪郭を局所座標へ (長辺が x)
    const ath = m.kind === 'athletics', M = 180, K = ath ? 22 : 14, col = clubColor?.(m.club) ?? '#ffd400';
    // 床: ピッチ (とトラック)
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), flatMat(ath ? fieldTex('track', 179.4, 95) : fieldTex(site.area === 'green' ? 'rugby' : 'soccer', 126, 78))); fl.scale.set(ath ? 179.4 : 126, 1, ath ? 95 : 78); fl.position.y = y0 + 0.1; fl.renderOrder = 2; g.add(fl); lit.push(fl.material);
    const apron = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: ath ? '#9aa39b' : '#6aae5e', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); apron.position.y = y0; apron.renderOrder = 1; g.add(apron);
    if (!ath) for (const sd of [-1, 1]) { for (const z of [-2.8, 2.8]) box(0.25, 16, 0.25, '#ffffff', sd * 50, y0 + 8, z, 0, g); box(0.2, 0.2, 5.6, '#ffffff', sd * 50, y0 + 3, 0, 0, g); }
    else for (const sd of [-1, 1]) box(0.3, 2.44, 7.32, '#ffffff', sd * 52.5, y0 + 1.3, 0, 0, g);
    // 客席: 内側の縁 rin(a) から外側の縁 rout(a) へ、段を上がる
    const rin = a => ath ? pillR(a, 84.39 / 2, 36.5 + 9 * 1.22 + 5.5) : rectR(a, 126 / 2 + 6, 78 / 2 + 6), routRaw = a => rayPoly(poly, a) * 0.985;
    // 屋根と大きなスタンドの有無 (専用競技場は、OSM のスタンドの形があるところだけ)
    const stands = !ath ? (V3.stands || []).filter(s => near(s.c, m, 140)).map(s => { const dx = s.c[0] - m.x, dy = s.c[1] - m.y; return { x: dx * cr - dy * sr, y: dx * sr + dy * cr, L: s.L, W: s.W, a: Math.atan2(dx * sr + dy * cr, dx * cr - dy * sr) }; }) : null;
    const standAt = a => { if (ath) return 1; let best = 0; for (const s of stands) { const half = Math.atan2(s.L / 2, Math.hypot(s.x, s.y)); let d = Math.abs(((a - s.a + Math.PI * 3) % TAU) - Math.PI); const k = d < half ? 1 : Math.max(0, 1 - (d - half) / 0.08); best = Math.max(best, k * (s.L > 100 ? 1 : 0.55)); } return best; };
    const pos = [], idx = [], seatPos = [], seatW = [], wallP = [], wallI = [], roofP = [], roofI = [];
    const prof = []; for (let i = 0; i <= M; i++) { const a = i / M * TAU, ri = rin(a), ro = Math.max(ri + 5, routRaw(a)), sk = standAt(a), depth = (ro - ri) * (ath ? 0.8 : sk > 0.05 ? 0.92 : 0.8), rise = ath ? 0.5 : sk > 0.05 ? 0.2 + 0.36 * sk : 0.14; prof.push({ a, ri, ro, depth, h: 1.2 + depth * rise, sk }); }
    for (let i = 0; i <= M; i++) { const p = prof[i], ca = Math.cos(p.a), sa = Math.sin(p.a);
      for (let k = 0; k <= K; k++) { const r0 = p.ri + p.depth * k / K, h = 1.2 + (p.h - 1.2) * k / K; pos.push(ca * r0, y0 + h, -sa * r0, ca * (p.ri + p.depth * (k + 1) / K), y0 + h, -sa * (p.ri + p.depth * (k + 1) / K)); }   // 段の踏面 (内, 外)
      wallP.push(ca * (p.ri + p.depth), y0 + p.h, -sa * (p.ri + p.depth), ca * p.ro, y0 + p.h + (ath ? 2.5 : p.sk > 0.05 ? 2 : 0), -sa * p.ro, ca * p.ro, y0 - 2, -sa * p.ro, ca * p.ri, y0 + 1.2, -sa * p.ri, ca * p.ri, y0, -sa * p.ri);
      const roofOn = ath ? 1 : p.sk > 0.9 ? 1 : 0, rh = y0 + p.h + (ath ? 9 + 3 * Math.sin(p.a * 2 - 1.2) + 1.5 * Math.sin(p.a * 6) : 8); roofP.push(ca * (p.ri + p.depth * (ath ? 0.42 : 0.05)), rh + (ath ? 3.5 : 3), -sa * (p.ri + p.depth * (ath ? 0.42 : 0.05)), ca * (p.ro + 3), rh - (ath ? 2.5 : 0), -sa * (p.ro + 3), roofOn);
    }
    const S2 = (K + 1) * 2; for (let i = 0; i < M; i++) for (let k = 0; k <= K; k++) { const a = i * S2 + k * 2, b = (i + 1) * S2 + k * 2; idx.push(a, a + 1, b, a + 1, b + 1, b); if (k < K) idx.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1); }   // 踏面と蹴上げ
    for (let i = 0; i < M; i++) { const a = i * 5, b = (i + 1) * 5; wallI.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1, a + 3, a + 4, b + 3, a + 4, b + 4, b + 3); }
    const mk = (P, I, mat) => { const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ge.setIndex(I); ge.computeVertexNormals(); const me = new THREE.Mesh(ge, mat); me.castShadow = true; me.receiveShadow = true; g.add(me); return me; };
    mk(pos, idx, concrete); mk(wallP, wallI, wallMat);
    const rP = [], rI = []; let vi = 0; for (let i = 0; i < M; i++) { if (!roofP[i * 7 + 6] || !roofP[(i + 1) * 7 + 6]) continue; for (const j of [i, i + 1]) rP.push(roofP[j * 7], roofP[j * 7 + 1], roofP[j * 7 + 2], roofP[j * 7 + 3], roofP[j * 7 + 4], roofP[j * 7 + 5]); rI.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2); vi += 4;
      if (i % 6 === 0) { const p = prof[i], ca = Math.cos(p.a), sa = Math.sin(p.a), col2 = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, roofP[i * 7 + 4] - y0, 6), steel); col2.position.set(ca * (p.ro + 1.5), (roofP[i * 7 + 4] + y0) / 2, -sa * (p.ro + 1.5)); g.add(col2); if (i % 12 === 0) glow(roofP[i * 7] * 1.02, roofP[i * 7 + 1] - 0.5, roofP[i * 7 + 2] * 1.02, 16, g); } }
    if (rP.length) mk(rP, rI, roofMat);
    // 照明塔 (屋根の無い専用競技場)
    if (!ath) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const a = Math.atan2(sz * 0.62, sx), r = routRaw(a) + 6, x = Math.cos(a) * r, z = -Math.sin(a) * r; const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.1, 42, 8), steel); pole.position.set(x, y0 + 21, z); g.add(pole); const head = box(9, 5, 1.2, '#dfe5ee', x, y0 + 43, z, Math.atan2(x, z), g); head.rotation.x = 0.35; glow(x * 0.99, y0 + 43, z * 0.99, 30, g); }
    // 客席の人の点: 段ごとに 1.7 m おき (通路を空ける)。埋める順は、メインスタンドの中央から
    const SR = ath ? 2 : 1;   // 何段おきに置くか
    for (let k = 1; k < K; k += SR) for (let i = 0; i < M; i++) { const p = prof[i], q = prof[i + 1], r0 = p.ri + p.depth * (k + 0.5) / K, r1 = q.ri + q.depth * (k + 0.5) / K, x0 = Math.cos(p.a) * r0, z0 = -Math.sin(p.a) * r0, x1 = Math.cos(q.a) * r1, z1 = -Math.sin(q.a) * r1, len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 1.7)), h0 = 1.2 + (p.h - 1.2) * k / K, h1 = 1.2 + (q.h - 1.2) * k / K;
      if (!ath && p.sk < 0.05 && k > K * 0.75) continue; if (i % 9 === 0) continue;   // 通路
      for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; seatPos.push(x0 + (x1 - x0) * t, y0 + h0 + (h1 - h0) * t + 0.75, z0 + (z1 - z0) * t); const side = Math.abs(Math.sin(p.a)), main = Math.sin(p.a) > 0 ? 1 : 0.8; seatW.push(Math.random() * 0.55 + (1 - side * main) * 0.45 + (p.sk < 0.05 ? 0.3 : 0)); } }
    const n = seatPos.length / 3, order = Array.from({ length: n }, (_, i) => i).sort((a, b) => seatW[a] - seatW[b]), colArr = new Float32Array(n * 3), sizeArr = new Float32Array(n), ge = new THREE.BufferGeometry();
    ge.setAttribute('position', new THREE.Float32BufferAttribute(seatPos, 3)); ge.setAttribute('color', new THREE.BufferAttribute(colArr, 3)); ge.setAttribute('psize', new THREE.BufferAttribute(sizeArr, 1));
    const pm = new THREE.ShaderMaterial({ uniforms: { uScale: { value: 600 } }, vertexColors: true, transparent: false,
      vertexShader: 'attribute float psize; varying vec3 vC; uniform float uScale; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(psize * uScale / -mv.z, 1.2, 14.0); }',
      fragmentShader: 'varying vec3 vC; void main(){ vec2 d = gl_PointCoord - 0.5; if (dot(d, d) > 0.25) discard; gl_FragColor = vec4(vC, 1.0); }' });
    const pts = new THREE.Points(ge, pm); pts.frustumCulled = false; pts.renderOrder = 3; g.add(pts);
    crowds.set(m.id, { m, pts, n, order, colArr, sizeArr, col: new THREE.Color(col), frac: -1, seatHue: ath ? ['#3d7a4a', '#4f9460', '#6aa86f', '#8fbf7a'] : ['#2f6fb0', '#3b7fc2'] });
    setLoad(m.id, 0);
  }
  // ---- アリーナ: 建物は PLATEAU のまま、屋根の上にクラブ色の輪を浮かべる ----
  const halos = [];
  for (const m of models.filter(q => q.kind === 'arena')) {
    const y = ground(m.x, m.y) + 30, r = Math.max(38, Math.min(m.L ?? 90, m.W ?? 90) * 0.48), ring = new THREE.Mesh(new THREE.TorusGeometry(r, 1.3, 8, 72).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: clubColor?.(m.club) ?? '#ffd400', transparent: true, opacity: 0.55, fog: false })); ring.position.set(m.x, y, -m.y); ring.renderOrder = 6; root.add(ring);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, 1, 48, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: clubColor?.(m.club) ?? '#ffd400', transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); beam.position.set(m.x, y, -m.y); beam.renderOrder = 6; root.add(beam);
    halos.push({ m, ring, beam, frac: 0 }); crowds.set(m.id, { m, halo: halos[halos.length - 1], frac: 0 });
  }
  // 会場の入り (0..1) を反映
  function setLoad(id, frac) {
    const c = crowds.get(id); if (!c) return; frac = Math.max(0, Math.min(1, frac)); if (Math.abs(frac - c.frac) < 0.002) return; c.frac = frac;
    if (c.halo) { c.halo.frac = frac; return; }
    const nOcc = Math.round(c.n * frac), tmp = new THREE.Color(), away = new THREE.Color('#e9eef5');
    for (let r = 0; r < c.n; r++) { const i = c.order[r]; if (r < nOcc) { const k = Math.random(); tmp.copy(k < 0.72 ? c.col : k < 0.86 ? away : tmp.set(['#22262e', '#c8352c', '#2f6fb0'][r % 3])); c.sizeArr[i] = 1.35; } else { tmp.set(c.seatHue[i % c.seatHue.length]); c.sizeArr[i] = 0.8; } c.colArr[i * 3] = tmp.r; c.colArr[i * 3 + 1] = tmp.g; c.colArr[i * 3 + 2] = tmp.b; }
    c.pts.geometry.attributes.color.needsUpdate = true; c.pts.geometry.attributes.psize.needsUpdate = true;
  }
  let night = 0, tAcc = 0;
  function update(dt, hour, themeNight) {
    tAcc += dt; const dark = themeNight ? 1 : hour >= 17.5 || hour < 5.5 ? 1 : hour >= 16.5 ? hour - 16.5 : 0; if (Math.abs(dark - night) > 0.01) { night = dark; const anyGame = [...crowds.values()].some(c => c.frac > 0.05); for (const sp of glows) sp.material.opacity = night * (anyGame ? 0.95 : 0.25); for (const mt of lit) mt.emissive?.setScalar(0); }
    for (const h of halos) { const k = 0.5 + 0.5 * Math.sin(tAcc * 2.2); h.ring.material.opacity = 0.35 + 0.5 * h.frac + 0.12 * k * h.frac; h.ring.scale.setScalar(1 + 0.03 * k * h.frac); h.beam.scale.y = 1 + h.frac * 160; h.beam.material.opacity = h.frac > 0.02 ? 0.05 + 0.1 * h.frac : 0; }
  }
  onTheme?.(t => { const drawing = !t.real && !t.bloom; concrete.color.set(drawing ? '#e4e8ee' : '#c9ced6'); roofMat.opacity = t.bloom ? 0.5 : 0.86; night = -1; });
  return { group: root, setLoad, update, ids: [...crowds.keys()], capOf: id => crowds.get(id)?.m.cap ?? 0 };
}
