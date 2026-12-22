// 会場と運動施設の 3D モデル。PLATEAU の建物では箱にしかならない競技場を、輪郭 (OpenStreetMap) と競技の規格寸法から組み立てる。
//   ・ピッチ、トラック、野球場、テニスコート (線は規格どおり)
//   ・スタジアムの客席 (段床)、外壁、屋根、照明
//   ・客席の人の点 (入場者数 ÷ 収容人数 だけ埋める)。点の位置は演出で、実際の着席位置ではない
//   ・ゴール、ラグビーのポスト、コーナーフラッグ、バスケットボールのコートとゴール: 寸法どおり
//   ・客席のブロック分けと色、大型ビジョンの表示、ベンチ、屋根の梁、コンコース、入場ゲート、照明の光: 演出。ホーム側・メインスタンド側の方角とビジョンの面数だけ公開情報による (site.venueModels の home / main / visions。無い会場は仮)
//   ・アリーナの場内 (建物の真上に浮かせた分解表示): 演出。コートのほかは、建物の輪郭に合わせた概形 (客席の形、センターハングのビジョンの有無は未確認)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

// バスケットボールのコート (28 × 15 m、線は規格どおり)。まわりに mg (m) の余白。c1 は制限区域、c2 は余白とセンターサークルの色
function courtTex(c1, c2, mg = 2) {
  const key = `court:${c1}:${c2}`; if (TEX.has(key)) return TEX.get(key);
  const s = 24, t = canvasTex((28 + 2 * mg) * s, (15 + 2 * mg) * s, (g, w, h) => {
    const X = m => (mg + m) * s, Y = X; g.fillStyle = c2; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 112; i++) { g.fillStyle = ['#d9a964', '#d3a05b', '#dcae6c'][i * 7 % 3]; g.fillRect(X(i / 4), Y(0), s / 4 + 1, 15 * s); }   // 木の床
    g.fillStyle = c1; for (const x of [0, 22.2]) g.fillRect(X(x), Y(5.05), 5.8 * s, 4.9 * s); g.fillStyle = c2; g.beginPath(); g.arc(X(14), Y(7.5), 1.8 * s, 0, TAU); g.fill();
    line(g, 2.5); g.strokeRect(X(0), Y(0), 28 * s, 15 * s); g.beginPath(); g.moveTo(X(14), Y(0)); g.lineTo(X(14), Y(15)); g.stroke(); g.beginPath(); g.arc(X(14), Y(7.5), 1.8 * s, 0, TAU); g.stroke();
    for (const sd of [0, 1]) { const d = sd ? -1 : 1, bx = sd ? 28 : 0, hx = bx + d * 1.575, th = Math.asin(6.6 / 6.75);   // hx: リングの中心
      g.strokeRect(X(sd ? 22.2 : 0), Y(5.05), 5.8 * s, 4.9 * s); g.beginPath(); g.arc(X(bx + d * 5.8), Y(7.5), 1.8 * s, 0, TAU); g.stroke();   // 制限区域、フリースローの円
      g.beginPath(); g.moveTo(X(bx), Y(0.9)); g.arc(X(hx), Y(7.5), 6.75 * s, sd ? th - Math.PI : -th, sd ? Math.PI - th : th, !!sd); g.lineTo(X(bx), Y(14.1)); g.stroke();   // 3 ポイントライン
      g.beginPath(); g.arc(X(hx), Y(7.5), 1.25 * s, sd ? Math.PI / 2 : -Math.PI / 2, sd ? Math.PI * 1.5 : Math.PI / 2); g.stroke(); }   // ノーチャージの半円
  });
  TEX.set(key, t); return t;
}
// 大型ビジョンの表示 (得点表示のような模様。実在の図柄は描かない)
const SEG = [0x77, 0x24, 0x5d, 0x6d, 0x2e, 0x6b, 0x7b, 0x25, 0x7f, 0x6f];
function digit(g, d, x, y, w, h, t) { const b = SEG[d], hh = h / 2; g.beginPath(); if (b & 1) g.rect(x, y, w, t); if (b & 2) g.rect(x, y, t, hh); if (b & 4) g.rect(x + w - t, y, t, hh); if (b & 8) g.rect(x, y + hh - t / 2, w, t); if (b & 16) g.rect(x, y + hh, t, hh); if (b & 32) g.rect(x + w - t, y + hh, t, hh); if (b & 64) g.rect(x, y + h - t, w, t); g.fill(); }
function boardTex(c1, c2) {
  const key = `board:${c1}:${c2}`; if (TEX.has(key)) return TEX.get(key);
  const t = canvasTex(512, 192, (g, w, h) => {
    g.fillStyle = '#080d18'; g.fillRect(0, 0, w, h); g.fillStyle = '#111c33'; g.fillRect(6, 6, w - 12, h - 12);
    g.fillStyle = c1; g.fillRect(28, 44, 96, 96); g.fillStyle = c2; g.fillRect(w - 124, 44, 96, 96);   // 両チームの色の札
    g.fillStyle = '#ffffff'; digit(g, 0, 176, 48, 52, 92, 12); digit(g, 0, 284, 48, 52, 92, 12); g.fillRect(244, 88, 24, 10);
    g.fillStyle = '#ffb648'; for (let i = 0; i < 5; i++) g.fillRect(206 + i * 21, 18, i === 2 ? 6 : 15, 14);   // 時計のような表示
    g.fillStyle = '#7f93b8'; g.fillRect(28, 154, 96, 8); g.fillRect(w - 124, 154, 96, 8); g.fillRect(190, 162, 132, 6);
  });
  TEX.set(key, t); return t;
}
// 色つきの四角形をためて 1 つのジオメトリにする (頂点色。draw call を減らす)。gw は夜の発光の重み (頂点色の 4 つ目の成分に入れる)
function surf() {
  const P = [], C = [], I = [];
  return { get n() { return I.length; },
    quad(a, b, c, d, col, sh = 1, gw = 1) { const n = P.length / 3; P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]); for (let i = 0; i < 4; i++) C.push(col.r * sh, col.g * sh, col.b * sh, gw); I.push(n, n + 1, n + 2, n, n + 2, n + 3); },
    geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); g.computeVertexNormals(); return g; } };
}
// 色つきの部品 (箱・円柱など) をためて 1 つのジオメトリにする
function kit() {
  const parts = [], col = new THREE.Color();
  const add = (g, color, x = 0, y = 0, z = 0, ry = 0, rx = 0) => { if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); col.set(color); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g); };
  return { add, box: (w, h, d, color, x, y, z, ry, rx) => add(new THREE.BoxGeometry(w, h, d), color, x, y, z, ry, rx), cyl: (r0, r1, h, color, x, y, z, seg = 6) => add(new THREE.CylinderGeometry(r0, r1, h, seg), color, x, y, z), geo: () => mergeGeometries(parts) };
}
// 照明の光の円錐 (from から to へ広がる。先ほど薄い)
function lightCone(from, to, rad) {
  const f = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(f), h = d.length(), g = new THREE.ConeGeometry(rad, h, 20, 1, true).translate(0, -h / 2, 0), n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.fill(Math.pow(1 + g.attributes.position.getY(i) / h, 2), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize())); g.translate(f.x, f.y, f.z); return g;
}

export function initVenues(ctx) {
  const { scene, site, terrainSampler, onTheme, clubColor } = ctx, V3 = site.venues3d || { fields: [], stands: [] }, models = site.venueModels || [];
  const root = new THREE.Group(); root.name = 'venues'; scene.add(root);
  const ground = (x, y) => Math.max(0, terrainSampler(x, y)), groundMax = (x, y, r) => Math.max(ground(x, y), ...[0, 1, 2, 3, 4, 5].map(k => ground(x + Math.cos(k * TAU / 6) * r, y + Math.sin(k * TAU / 6) * r)));
  const lit = [];   // 夜に明るくする面 [材質, 強さ]
  const MIX = ['#22262e', '#c8352c', '#2f6fb0'].map(c => new THREE.Color(c)), FAN = new THREE.Color('#f4f6fa'); let night = 0, dirty = true, bloomT = false;   // 観客の色、夜の度合い、夜景のテーマか
  const flatMat = (map, k = 0.15) => { const mt = new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#000000', transparent: true, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); lit.push([mt, k]); return mt; };
  // 地面に置く長方形 (長辺が局所 x、東から rot だけ回す)
  function slab(k, c, L, W, rot, lift = 0.35, y0) {
    const g = new THREE.PlaneGeometry(L, W); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, flatMat(fieldTex(k, L, W))); m.rotation.y = rot; m.position.set(c[0], (y0 ?? groundMax(c[0], c[1], Math.min(L, W) * 0.4)) + lift, -c[1]); m.renderOrder = 2; m.receiveShadow = true; root.add(m); return m;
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
      const m = new THREE.Mesh(g, flatMat(fieldTex('baseball', L, L))); m.rotation.y = f.rot - Math.PI / 4; m.position.set(f.c[0], groundMax(f.c[0] + Math.cos(f.rot) * L * 0.5, f.c[1] + Math.sin(f.rot) * L * 0.5, L * 0.35) + 0.35, -f.c[1]); m.renderOrder = 2; root.add(m); continue; }
    slab(f.k, f.c, f.L, f.W, f.rot);
    if (f.k === 'soccer' && f.L > 80) for (const sd of [-1, 1]) { const gx = f.c[0] + Math.cos(f.rot) * sd * (f.L / 2 - 3), gy = f.c[1] + Math.sin(f.rot) * sd * (f.L / 2 - 3); box(0.3, 2.44, 7.32, '#ffffff', gx, ground(gx, gy) + 1.4, -gy, f.rot); }
  }
  // ---- 会場に共通の材質と部品 ----
  const crowds = new Map();   // 会場 id → { m, pts, n, order, colArr, sizeArr, zone, emptyC, fans, col, frac }
  const selfLit = mt => { mt.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb * diffuseColor.a; diffuseColor.a = 1.0;'); }; return mt; };   // 発光を面の色 (頂点色) に掛ける。頂点色の a は発光の重みに使い、不透明度には使わない
  const bowlMat = selfLit(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#ffffff', emissiveIntensity: 0.3, side: THREE.DoubleSide, transparent: true }));   // transparent: 不透明だが、地面に重ねる半透明の面 (公園など) より後に描くため
  const roofMat = new THREE.MeshLambertMaterial({ color: '#f4f6f8', side: THREE.DoubleSide, transparent: true, opacity: 0.86 });
  const netMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }), netLineMat = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6 }), trussMat = new THREE.LineBasicMaterial({ color: '#5d6876', transparent: true, opacity: 0.85 }), leadMat = new THREE.LineDashedMaterial({ color: '#1a2340', dashSize: 2.2, gapSize: 1.4, transparent: true, opacity: 0.85 });
  const coneMat = new THREE.MeshBasicMaterial({ color: '#fff1c4', vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }), cones = [];   // 照明の光 (夜だけ)
  const ptMat = new THREE.ShaderMaterial({ uniforms: { uScale: { value: 600 }, uGain: { value: 1 } }, vertexColors: true, transparent: true,
    vertexShader: 'attribute float psize; varying vec3 vC; uniform float uScale; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(psize * uScale / -mv.z, 1.2, 14.0); }',
    fragmentShader: 'varying vec3 vC; uniform float uGain; void main(){ vec2 d = gl_PointCoord - 0.5; if (dot(d, d) > 0.25) discard; gl_FragColor = vec4(vC * uGain, 1.0); }' });
  const WHITE = new THREE.Color('#ffffff'), CON = new THREE.Color('#d3d8df'), WALL = new THREE.Color('#c3cad4'), PAVE = new THREE.Color('#dde1e7'), STEEL = '#7d8794', hex = c => '#' + c.getHexString();
  // 照明の光の点 (夜だけ)。会場ごとに 1 つの Points にまとめる。G は [x, y, z, 大きさ m] の列
  const glowMat = new THREE.ShaderMaterial({ uniforms: { uOpacity: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float psize; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = projectionMatrix[3][3] > 0.5 ? psize * 1.5 : min(psize * 1000.0 / -mv.z, 400.0); }',
    fragmentShader: 'uniform float uOpacity; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0, a = pow(max(0.0, 1.0 - d), 3.0); gl_FragColor = vec4(1.0, 0.965, 0.85, a * uOpacity); }' }), glows = [];
  const glowPts = (G, parent) => { const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(G.flatMap(q => q.slice(0, 3)), 3)); ge.setAttribute('psize', new THREE.Float32BufferAttribute(G.map(q => q[3]), 1)); const p = new THREE.Points(ge, glowMat); p.frustumCulled = false; p.renderOrder = 7; p.visible = false; parent.add(p); glows.push(p); };
  const mesh = (geo, mat, parent, shadow = true, order = 1) => { const me = new THREE.Mesh(geo, mat); me.castShadow = shadow; me.receiveShadow = shadow; me.renderOrder = order; parent.add(me); return me; };
  const lines = (P, mat, parent) => { const ln = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3)), mat); if (mat.isLineDashedMaterial) ln.computeLineDistances(); parent.add(ln); return ln; };
  // 大型ビジョン: 枠 (部品 P へ) と、発光する画面。th は画面の向き (y 軸まわり。0 で +z を向く)
  function vision(parent, P, w, h, x, y, z, th, tex) { P.box(w + 1.2, h + 1.2, 0.9, '#1a202c', x - Math.sin(th) * 0.55, y, z - Math.cos(th) * 0.55, th); const sc = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex })); sc.position.set(x, y, z); sc.rotation.y = th; parent.add(sc); }
  // 客席の点。zone: 点ごとの区画、emptyC: 区画ごとの空席の色、fans: 区画ごとの [クラブ色の割合, 白の割合]
  function crowd(parent, m, seatPos, seatW, zone, emptyC, fans, col) {
    const n = seatPos.length / 3, order = Array.from({ length: n }, (_, i) => i).sort((a, b) => seatW[a] - seatW[b]), colArr = new Float32Array(n * 3), sizeArr = new Float32Array(n), ge = new THREE.BufferGeometry();
    ge.setAttribute('position', new THREE.Float32BufferAttribute(seatPos, 3)); ge.setAttribute('color', new THREE.BufferAttribute(colArr, 3)); ge.setAttribute('psize', new THREE.BufferAttribute(sizeArr, 1));
    const pts = new THREE.Points(ge, ptMat); pts.frustumCulled = false; pts.renderOrder = 3; parent.add(pts);
    crowds.set(m.id, { m, pts, n, order, colArr, sizeArr, zone, emptyC, fans, col: col.clone().lerp(WHITE, 0.25), frac: -1 }); setLoad(m.id, 0);
  }
  // 中心から角度 a の向きに、多角形の縁までの距離 (局所座標)
  function rayPoly(poly, a) { const dx = Math.cos(a), dy = Math.sin(a); let best = 0; for (let i = 0; i < poly.length; i++) { const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length], ex = x2 - x1, ey = y2 - y1, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue; const t = (x1 * ey - y1 * ex) / den, u = (x1 * dy - y1 * dx) / den; if (t > 0 && u >= 0 && u <= 1 && t > best) best = t; } return best; }
  // 競技場の形 (直線 2a + 半円 R) の、角度 a の向きの半径
  const pillR = (a, hs, R) => { const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); if (s > 1e-6 && R / s * c <= hs) return R / s; return hs * c + Math.sqrt(Math.max(0, R * R - hs * hs * s * s)); };
  const rectR = (a, A, B, n = 5) => 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)) / A, n) + Math.pow(Math.abs(Math.sin(a)) / B, n), 1 / n);
  const wrap = a => Math.abs(((a + Math.PI) % TAU + TAU) % TAU - Math.PI);   // 角度 a と 0 の差 (0..π)
  const DIR = { N: [0, 1], S: [0, -1], E: [1, 0], W: [-1, 0] }, side = (d, rot, ax) => { const v = DIR[d]; return v ? Math.sign(ax ? v[1] * Math.cos(rot) - v[0] * Math.sin(rot) : v[0] * Math.cos(rot) + v[1] * Math.sin(rot)) || 1 : 1; };   // 方角 d が局所 x (ax = 0)・y (ax = 1) の負の側なら −1 (不明は 1)

  // ---- スタジアム ----
  for (const m of stadia) {
    const g = new THREE.Group(); g.position.set(m.x, 0, -m.y); g.rotation.y = m.rot; root.add(g); g.name = 'venue-' + m.id;
    const y0 = groundMax(m.x, m.y, Math.min(m.L, m.W) * 0.3) + 0.3, cr = Math.cos(-m.rot), sr = Math.sin(-m.rot), poly = m.poly.map(([x, y]) => { const dx = x - m.x, dy = y - m.y; return [dx * cr - dy * sr, dx * sr + dy * cr]; });   // 輪郭を局所座標へ (長辺が x)
    const ath = m.kind === 'athletics', rug = !ath && site.area === 'green', M = 360, K = ath ? 22 : 14, col = new THREE.Color(clubColor?.(m.club) ?? '#ffd400'), hue = col.getHSL({}).h, away = new THREE.Color(hue < 0.07 || hue > 0.9 ? '#3f8f8a' : '#c2584c');
    const gx = ath ? 52.5 : rug ? 51 : 59, tw = ath ? 33.1 : 35, yF = y0 + 0.1, hA = side(m.home, m.rot, 0) > 0 ? 0 : Math.PI, ms = side(m.main, m.rot, 1);   // ゴールラインとタッチラインの位置 (床の絵と同じ)、床の高さ、ホーム側のゴール裏の角度、メインスタンドの側
    const S = surf(), P = kit(), N = surf(), RF = surf(), LN = [], NL = [], CN = [], GL = [], at = (a, r, h) => [Math.cos(a) * r, y0 + h, -Math.sin(a) * r];
    // 床: ピッチ (とトラック)
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), flatMat(ath ? fieldTex('track', 179.4, 95) : fieldTex(rug ? 'rugby' : 'soccer', 126, 78), 0.5)); fl.scale.set(ath ? 179.4 : 126, 1, ath ? 95 : 78); fl.position.y = yF; fl.renderOrder = 2; if (ath && ms < 0) fl.rotation.y = Math.PI; g.add(fl);
    const apron = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: ath ? '#9aa39b' : '#6aae5e', transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); apron.position.y = y0; apron.renderOrder = 1; g.add(apron); lit.push([apron.material, 0.3]);
    // ゴール (サッカーは枠とネット、ラグビーは H 型のポスト)、コーナーフラッグ、ベンチ
    for (const sd of [-1, 1]) {
      if (rug) { for (const z of [-2.8, 2.8]) { P.box(0.25, 16, 0.25, WHITE, sd * gx, yF + 8, z); P.box(0.55, 1.8, 0.55, col, sd * gx, yF + 0.9, z); } P.box(0.2, 0.2, 5.6, WHITE, sd * gx, yF + 3, 0); }
      else { const b = sd * (gx + 0.9), c = sd * (gx + 2.1), h = yF + 2.44;
        for (const z of [-3.66, 3.66]) { P.box(0.16, 2.44, 0.16, WHITE, sd * gx, yF + 1.22, z); N.quad([sd * gx, yF, z], [sd * gx, h, z], [b, h, z], [c, yF, z], WHITE); }
        P.box(0.16, 0.16, 7.48, WHITE, sd * gx, h, 0); N.quad([sd * gx, h, -3.66], [sd * gx, h, 3.66], [b, h, 3.66], [b, h, -3.66], WHITE); N.quad([b, h, -3.66], [b, h, 3.66], [c, yF, 3.66], [c, yF, -3.66], WHITE);
        for (let j = 0; j <= 12; j++) { const z = -3.66 + j * 0.61; NL.push(sd * gx, h, z, b, h, z, b, h, z, c, yF, z); }   // 網目の線
        for (const t of [0.25, 0.5, 0.75]) NL.push(b + (c - b) * t, h + (yF - h) * t, -3.66, b + (c - b) * t, h + (yF - h) * t, 3.66); for (const z of [-3.66, 3.66]) for (const t of [0.33, 0.66]) NL.push(sd * gx, yF + 2.44 * t, z, b + (c - b) * (1 - t), yF + 2.44 * t, z); }
      for (const z of [-tw, tw]) { P.box(0.1, 1.5, 0.1, WHITE, sd * gx, yF + 0.75, z); P.box(0.45, 0.3, 0.04, col, sd * gx + 0.25, yF + 1.33, z); }
      const bz = -ms * (tw + (ath ? 1.7 : 4.5)); P.box(9, 0.5, 1.2, col, sd * 13, yF + 0.25, bz); P.box(9, 2.1, 0.15, '#e9edf2', sd * 13, yF + 1.05, bz - ms * 0.75); P.box(9.4, 0.14, 1.9, '#f4f6f8', sd * 13, yF + 2.15, bz - ms * 0.1);   // ベンチ (メインスタンド側)
    }
    { const AD = [WHITE, col, '#2f6fb0', away], bx = gx + (ath ? 3.2 : rug ? 10.5 : 3.5); for (let j = 0; j < 14; j++) P.box(6, 0.9, 0.15, AD[j % 4], -39 + j * 6, yF + 0.45, ms * (tw + (ath ? 1.2 : 3.5))); for (const sd of [-1, 1]) for (let j = 0; j < 6; j++) P.box(0.15, 0.9, 5, AD[(j + 1) % 4], sd * bx, yF + 0.45, -12.5 + j * 5); }   // ピッチ際の低い板 (バック側とゴール裏。色だけ)
    // 客席: 内側の縁 rin(a) から外側の縁 rout(a) へ、段を上がる
    const rin = a => ath ? pillR(a, 84.39 / 2, 36.5 + 9 * 1.22 + 5.5) : rectR(a, 126 / 2 + 6, 78 / 2 + 6), routRaw = a => rayPoly(poly, a) * 0.985;
    // 屋根と大きなスタンドの有無 (専用競技場は、OSM のスタンドの形があるところだけ)
    const stands = !ath ? (V3.stands || []).filter(s => near(s.c, m, 140)).map(s => { const dx = s.c[0] - m.x, dy = s.c[1] - m.y; return { x: dx * cr - dy * sr, y: dx * sr + dy * cr, L: s.L, W: s.W, a: Math.atan2(dx * sr + dy * cr, dx * cr - dy * sr) }; }) : null;
    const standAt = a => { if (ath) return 1; let best = 0; for (const s of stands) { const half = Math.atan2(s.L / 2, Math.hypot(s.x, s.y)); let d = Math.abs(((a - s.a + Math.PI * 3) % TAU) - Math.PI); const k = d < half ? 1 : Math.max(0, 1 - (d - half) / 0.08); best = Math.max(best, k * (s.L > 100 ? 1 : 0.55)); } return best; };
    const prof = []; for (let i = 0; i <= M; i++) { const a = i / M * TAU, ri = rin(a), ro = Math.max(ri + 5, routRaw(a)), sk = standAt(a), depth = (ro - ri) * (ath ? 0.8 : sk > 0.05 ? 0.92 : 0.8), rise = ath ? 0.5 : sk > 0.05 ? 0.2 + 0.36 * sk : 0.14; prof.push({ a, ri, ro, depth, h: 1.2 + depth * rise, sk, top: ath ? 2.5 : sk > 0.05 ? 2 : 0 }); }
    // ブロック分け: 通路 (AIS 区間おき) で区切り、区画ごとに色を変える。0 ホーム側のゴール裏 (クラブ色)、1 反対側のゴール裏、2 メイン、3 バック、4 コーナー
    const AIS = 16, kw = ath ? 10 : -1, cw = ath ? 7 : 4.5, aEnd = ath ? 0.72 : 0.5, aSide = ath ? 0.92 : 0.66, SP = ath ? 1.25 : 1.2;   // kw: 横の通路にする段、cw: コンコースの幅、SP: 点の間隔
    const zoneOf = a => wrap(a - hA) < aEnd ? 0 : wrap(a - hA - Math.PI) < aEnd ? 1 : wrap(a) > aSide && wrap(a - Math.PI) > aSide ? (Math.sin(a) * ms > 0 ? 2 : 3) : 4;
    const ZC = [col, away, new THREE.Color('#7d93b5'), new THREE.Color('#7d93b5'), new THREE.Color('#9aa6b8')], seatPos = [], seatW = [], zone = [];
    const R = (o, k) => o.ri + o.depth * k / K, Hk = (o, k) => 1.2 + (o.h - 1.2) * k / K;
    for (let i = 0; i < M; i++) { const p = prof[i], q = prof[i + 1], z = zoneOf((p.a + q.a) / 2), aisle = i % AIS === 0, sh = (i / AIS | 0) % 2 ? 0.74 : 0.84;
      for (let k = 0; k < K; k++) { const seat = !(aisle || k === kw || (!ath && p.sk < 0.05 && k > K * 0.75)), c = seat ? ZC[z] : CON, s2 = seat ? sh : 1, hp = Hk(p, k), hq = Hk(q, k);
        S.quad(at(p.a, R(p, k), hp), at(p.a, R(p, k + 1), hp), at(q.a, R(q, k + 1), hq), at(q.a, R(q, k), hq), c, s2);   // 踏面
        S.quad(at(p.a, R(p, k + 1), hp), at(p.a, R(p, k + 1), Hk(p, k + 1)), at(q.a, R(q, k + 1), Hk(q, k + 1)), at(q.a, R(q, k + 1), hq), c, s2 * 0.82);   // 蹴上げ
        if (!seat) continue;
        // 客席の人の点: 段ごとに SP (m) おき。埋める順は、メインスタンドの中央とクラブ色のゴール裏から
        const a0 = at(p.a, R(p, k + 0.5), hp + 0.6), a1 = at(q.a, R(q, k + 0.5), hq + 0.6), n = Math.max(1, Math.round(Math.hypot(a1[0] - a0[0], a1[2] - a0[2]) / SP)), side = Math.abs(Math.sin(p.a)), main = Math.sin(p.a) * ms > 0 ? 1 : 0.8;
        for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; seatPos.push(a0[0] + (a1[0] - a0[0]) * t, a0[1] + (a1[1] - a0[1]) * t, a0[2] + (a1[2] - a0[2]) * t); zone.push(z); seatW.push(Math.random() * 0.55 + (1 - side * main) * 0.45 + (p.sk < 0.05 ? 0.3 : 0) - (z === 0 ? 0.3 : 0)); } }
      S.quad(at(p.a, p.ri, 0), at(p.a, p.ri, 1.2), at(q.a, q.ri, 1.2), at(q.a, q.ri, 0), WALL, 1, 0.7);   // 最前列の壁
      S.quad(at(p.a, p.ri + p.depth, p.h), at(p.a, p.ro, p.h + p.top), at(q.a, q.ro, q.h + q.top), at(q.a, q.ri + q.depth, q.h), CON, 1, 0.6);   // 最上段の奥
      S.quad(at(p.a, p.ro, p.h + p.top), at(p.a, p.ro, p.h + p.top - 1.3), at(q.a, q.ro, q.h + q.top - 1.3), at(q.a, q.ro, q.h + q.top), col, 0.9, 0.5);   // 外壁の上の帯 (クラブ色)
      S.quad(at(p.a, p.ro, p.h + p.top - 1.3), at(p.a, p.ro, -2), at(q.a, q.ro, -2), at(q.a, q.ro, q.h + q.top - 1.3), WALL, (i >> 2) % 2 ? 0.93 : 1, 0.2);   // 外壁 (柱割りの濃淡)
      S.quad(at(p.a, p.ro, 0.5), at(p.a, p.ro + cw, 0.5), at(q.a, q.ro + cw, 0.5), at(q.a, q.ro, 0.5), PAVE, 1, 0.25); S.quad(at(p.a, p.ro + cw, 0.5), at(p.a, p.ro + cw, -3), at(q.a, q.ro + cw, -3), at(q.a, q.ro + cw, 0.5), PAVE, 0.86, 0.2);   // 外周のコンコース
    }
    // 屋根 (内側の縁 i、外側の縁 o)、柱、梁の線、照明
    const roof = prof.map(p => { const rh = p.h + (ath ? 9 + 3 * Math.sin(p.a * 2 - 1.2) + 1.5 * Math.sin(p.a * 6) : 8); return { on: ath || p.sk > 0.9, i: at(p.a, p.ri + p.depth * (ath ? 0.42 : 0.05), rh + (ath ? 3.5 : 3)), o: at(p.a, p.ro + 3, rh - (ath ? 2.5 : 0)), c: at(p.a, p.ro + 1.5, rh - (ath ? 2.5 : 0)) }; });
    const up = v => [v[0], v[1] + 0.25, v[2]], mix = (a, b, t, dy = 0) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + dy, a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < M; i++) { const a = roof[i], b = roof[i + 1]; if (!a.on || !b.on) continue;
      RF.quad(a.i, a.o, b.o, b.i, WHITE); LN.push(...up(a.i), ...up(b.i), ...up(a.o), ...up(b.o));
      if (i % 6 === 0) { const lo = [a.c[0], a.c[1] - 4, a.c[2]]; LN.push(...up(a.o), ...up(a.i), ...lo, ...a.i, ...mix(a.o, a.i, 0.3), ...mix(lo, a.i, 0.3), ...mix(a.o, a.i, 0.3), ...mix(lo, a.i, 0.6), ...mix(a.o, a.i, 0.6), ...mix(lo, a.i, 0.6)); }   // 梁 (上弦・下弦・束)
      if (i % 12 === 0) P.cyl(0.5, 0.7, a.c[1] - y0, STEEL, a.c[0], (a.c[1] + y0) / 2, a.c[2]);
      if (i % 24 === 0) GL.push([a.i[0] * 1.02, a.i[1] - 0.5, a.i[2] * 1.02, 16]);
      if (ath && i % 60 === 30) CN.push(lightCone(a.i, [a.i[0] * 0.3, y0, a.i[2] * 0.3], 30)); }
    // 照明塔 (屋根の無い専用競技場)
    if (!ath) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const a = Math.atan2(sz * 0.62, sx), r = routRaw(a) + cw + 2.5, x = Math.cos(a) * r, z = -Math.sin(a) * r; P.cyl(0.7, 1.1, 42, STEEL, x, y0 + 21, z, 8); P.box(9, 5, 1.2, '#dfe5ee', x, y0 + 43, z, Math.atan2(x, z), -0.35); GL.push([x * 0.99, y0 + 43, z * 0.99, 30]); CN.push(lightCone([x * 0.985, y0 + 43, z * 0.985], [x * 0.28, y0, z * 0.28], 36)); }
    // 大型ビジョン (ホームの反対側のゴール裏に 1 面か 2 面)。屋根のある競技場は屋根の内側の縁から吊り、無ければ最上段の奥に脚で立てる
    { const nv = m.visions ?? 1, bw = ath ? (nv > 1 ? 20 : 30) : 22, bh = ath ? (nv > 1 ? 7.5 : 9) : 7, tex = boardTex(hex(col), hex(away));
      for (const da of nv > 1 ? [-0.21, 0.21] : [0]) { const a = hA + Math.PI + da, i = Math.round(((a % TAU) + TAU) % TAU / TAU * M) % M, p = prof[i], r = ath ? p.ri + p.depth * 0.42 + 1.2 : p.ri + p.depth + 1.5, yc = ath ? roof[i].i[1] - y0 - 1.2 - bh / 2 : p.h + 4.5 + bh / 2, c = at(a, r, yc);
        vision(g, P, bw, bh, c[0], c[1], c[2], a - Math.PI / 2, tex); if (!ath) for (const t of [-0.3, 0.3]) { const q = at(a, r + 0.9, (yc + p.h) / 2); P.box(0.7, yc - p.h, 0.7, STEEL, q[0] - Math.sin(a) * bw * t, q[1], q[2] - Math.cos(a) * bw * t, a); } } }
    // 入場ゲート (コンコースの上に、柱 2 本とクラブ色の梁)
    for (const a of ath ? [0, 1, 2, 3, 4, 5, 6, 7].map(j => (j + 0.5) * TAU / 8) : [0.62, Math.PI - 0.62, Math.PI + 0.62, -0.62, Math.PI / 2, -Math.PI / 2]) { const c = at(a, Math.max(rin(a) + 5, routRaw(a)) + cw - 1.3, 0.5), tx = -Math.sin(a), tz = -Math.cos(a);
      for (const s of [-4, 4]) P.box(0.9, 5.5, 0.9, '#e9edf2', c[0] + tx * s, c[1] + 2.75, c[2] + tz * s, a); P.box(9.6, 1.1, 1.2, col, c[0], c[1] + 6.05, c[2], a + Math.PI / 2); }
    mesh(S.geo(), bowlMat, g); mesh(P.geo(), bowlMat, g); if (N.n) mesh(N.geo(), netMat, g, false, 4); if (RF.n) mesh(RF.geo(), roofMat, g, true, 5); if (LN.length) lines(LN, trussMat, g); if (NL.length) lines(NL, netLineMat, g); if (GL.length) glowPts(GL, g);
    if (CN.length) { const c = mesh(mergeGeometries(CN), coneMat, g, false, 6); c.visible = false; c.onBeforeRender = (r, sc, cam, geo, mt) => geo.setDrawRange(0, mt === coneMat ? Infinity : 0); cones.push(c); }   // 材質を差し替える描画 (環境遮蔽の法線など) には写さない
    crowd(g, m, seatPos, seatW, zone, ZC, [[0.8, 0.08], [0.1, 0.68], [0.55, 0.2], [0.55, 0.2], [0.45, 0.25]], col);
  }
  // ---- アリーナ: 建物は PLATEAU のまま。その真上に、屋根を外した場内を浮かせて見せる (分解表示) ----
  for (const m of models.filter(q => q.kind === 'arena')) {
    const H = m.hall ?? {}, L = H.L ?? 80, W = H.W ?? 64, hx = m.x + (H.dx ?? 0), hy = m.y + (H.dy ?? 0), LIFT = 30, yR = ground(hx, hy) + (H.h ?? 20), ms = side(m.main, H.rot ?? 0, 1);   // hall: 主競技場のおおよその位置・大きさ・向き・屋根の高さ。ms: ベンチの側
    const g = new THREE.Group(); g.position.set(hx, yR + LIFT, -hy); g.rotation.y = H.rot ?? 0; g.name = 'venue-' + m.id; root.add(g);
    const c1 = new THREE.Color(clubColor?.(m.club) ?? '#ffd400'), c2 = new THREE.Color(site.clubs?.find(c => c.id === m.club)?.alt ?? '#1b2b5c'), S = surf(), P = kit(), at = (a, r, h) => [Math.cos(a) * r, h, -Math.sin(a) * r];
    // 床とコート (コートは 28 × 15 m)
    P.box(L, 0.6, W, '#4a5361', 0, -0.3, 0); const ct = new THREE.Mesh(new THREE.PlaneGeometry(32, 19).rotateX(-Math.PI / 2), flatMat(courtTex(hex(c1), hex(c2)), 0.6)); ct.position.y = 0.06; ct.renderOrder = 2; ct.receiveShadow = true; g.add(ct);
    // 四方の客席: 下段 (クラブ色) → 通路 → 上段 (副の色)。段の列 [奥行きの割合 0, 1, 高さ, 区画]
    const M2 = 192, AIS = 12, K1 = 7, K2 = 10, rin = a => rectR(a, 19, 11.5, 6), rout = a => rectR(a, L / 2 - 1.2, W / 2 - 1.2, 10), dref = Math.min(L / 2 - 20.2, W / 2 - 12.7), h1 = 1 + 0.4 * dref * 0.42, h2 = h1 + 1.5, hT = h2 + 0.52 * dref * 0.6;
    const steps = []; for (let k = 0; k < K1; k++) steps.push([0.4 * k / K1, 0.4 * (k + 1) / K1, 1 + (h1 - 1) * k / K1, 0]); steps.push([0.4, 0.48, h1, 2]); for (let k = 0; k < K2; k++) steps.push([0.48 + 0.52 * k / K2, 0.48 + 0.52 * (k + 1) / K2, h2 + (hT - h2) * k / K2, 1]);
    const seatPos = [], seatW = [], zone = [];
    for (let i = 0; i < M2; i++) { const a0 = i / M2 * TAU, a1 = (i + 1) / M2 * TAU, ri0 = rin(a0), ri1 = rin(a1), ro0 = rout(a0), ro1 = rout(a1), aisle = i % AIS === 0, sh = (i / AIS | 0) % 2 ? 0.72 : 0.84, R0 = t => ri0 + (ro0 - ri0) * t, R1 = t => ri1 + (ro1 - ri1) * t;
      S.quad(at(a0, ri0, 0), at(a0, ri0, 1), at(a1, ri1, 1), at(a1, ri1, 0), c2);   // コート際の壁
      steps.forEach(([t0, t1, h, kd], j) => { const hn = steps[j + 1]?.[2] ?? hT, seat = kd !== 2 && !aisle, c = seat ? (kd ? c2 : c1) : CON, s2 = seat ? sh * (kd ? 1.25 : 1) : 1;
        S.quad(at(a0, R0(t0), h), at(a0, R0(t1), h), at(a1, R1(t1), h), at(a1, R1(t0), h), c, s2);
        S.quad(at(a0, R0(t1), h), at(a0, R0(t1), hn), at(a1, R1(t1), hn), at(a1, R1(t1), h), kd === 2 ? c1 : c, kd === 2 ? 1 : s2 * 0.82);   // 蹴上げ。通路の奥は帯状の表示 (クラブ色)
        if (!seat) return; const tm = (t0 + t1) / 2, p0 = at(a0, R0(tm), h + 0.55), p1 = at(a1, R1(tm), h + 0.55), n = Math.max(1, Math.round(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) / 0.85));
        for (let q = 0; q < n; q++) { const t = (q + 0.5) / n; seatPos.push(p0[0] + (p1[0] - p0[0]) * t, p0[1], p0[2] + (p1[2] - p0[2]) * t); zone.push(kd); seatW.push(Math.random() * 0.6 + j / steps.length * 0.4); } });
      S.quad(at(a0, ro0, hT), at(a0, ro0, hT + 1.1), at(a1, ro1, hT + 1.1), at(a1, ro1, hT), c1, 0.9, 0.8); S.quad(at(a0, ro0, hT + 1.1), at(a0, ro0 + 0.5, hT + 1.1), at(a1, ro1 + 0.5, hT + 1.1), at(a1, ro1, hT + 1.1), CON, 1, 0.5);   // 最上段の壁
      S.quad(at(a0, ro0 + 0.5, hT + 1.1), at(a0, ro0 + 0.5, hT - 0.5), at(a1, ro1 + 0.5, hT - 0.5), at(a1, ro1 + 0.5, hT + 1.1), c1, 0.9, 0.5); S.quad(at(a0, ro0 + 0.5, hT - 0.5), at(a0, ro0 + 0.5, 1.8), at(a1, ro1 + 0.5, 1.8), at(a1, ro1 + 0.5, hT - 0.5), WALL, (i >> 2) % 2 ? 0.93 : 1, 0.2); S.quad(at(a0, ro0 + 0.5, 1.8), at(a0, ro0 + 0.5, -0.6), at(a1, ro1 + 0.5, -0.6), at(a1, ro1 + 0.5, 1.8), c2, 1.3, 0.3);   // 外壁 (上にクラブ色の帯、下に副の色の腰壁)
    }
    // センターハングのビジョン (4 面)
    const vy = hT + 0.5, vw = 6.4, vh = 3.8; P.box(vw - 0.2, vh + 0.5, vw - 0.2, '#161c28', 0, vy + vh / 2, 0); P.box(vw + 0.5, 0.35, vw + 0.5, c1, 0, vy - 0.35, 0);
    g.add(new THREE.Mesh(mergeGeometries([0, 1, 2, 3].map(k => new THREE.PlaneGeometry(vw, vh).translate(0, vy + vh / 2, vw / 2).rotateY(k * Math.PI / 2))), new THREE.MeshBasicMaterial({ map: boardTex(hex(c1), '#e9eef5') })));
    // ゴール 2 基 (リングの高さ 3.05 m、ボードは 1.8 × 1.05 m)
    for (const sd of [-1, 1]) { P.box(0.08, 1.05, 1.8, '#f4f6f8', sd * 12.8, 3.425, 0); P.add(new THREE.TorusGeometry(0.225, 0.045, 6, 16).rotateX(Math.PI / 2), '#f0642c', sd * 12.425, 3.05, 0); P.box(1.8, 0.25, 0.25, '#2a3140', sd * 13.7, 3.3, 0); P.box(0.35, 3.4, 0.35, '#2a3140', sd * 14.6, 1.7, 0); P.box(1.4, 0.9, 1.3, c2, sd * 15.1, 0.45, 0); }
    for (const sd of [-1, 1]) { P.box(5, 0.5, 0.6, '#e9edf2', sd * 7.5, 0.25, -ms * 10.4); P.box(9, 3.4, 0.5, '#2a3140', 0, 1.7, sd * (W / 2 - 0.6)); P.box(0.5, 3.4, 9, '#2a3140', sd * (L / 2 - 0.6), 1.7, 0); P.box(11, 0.3, 2.4, c1, 0, 3.6, sd * (W / 2 + 0.3)); P.box(2.4, 0.3, 11, c1, sd * (L / 2 + 0.3), 3.6, 0); }   // ベンチ、出入口とひさし
    P.box(6, 0.75, 0.7, c1, 0, 0.375, -ms * 10.5);   // 記録席
    // 外した屋根の梁 (線) と、建物の四隅とをつなぐ線
    const yg = vy + vh + 2.5, LN = [], LD = [], yw = hT + 1.1;
    for (const s of [-1, 1]) { LN.push(-L / 2 + 1.2, yw, s * 3, -L / 4, yg, s * 3, -L / 4, yg, s * 3, L / 4, yg, s * 3, L / 4, yg, s * 3, L / 2 - 1.2, yw, s * 3, s * 3, yw, -W / 2 + 1.2, s * 3, yg, -W / 4, s * 3, yg, -W / 4, s * 3, yg, W / 4, s * 3, yg, W / 4, s * 3, yw, W / 2 - 1.2);
      for (const t of [-1, 1]) { LN.push(s * 3, yg, t * 3, s * 3, vy + vh, t * 3); LD.push(s * L / 2, -LIFT + 0.4, t * W / 2, s * L / 2, -0.6, t * W / 2); }
      LD.push(-L / 2, -LIFT + 0.4, s * W / 2, L / 2, -LIFT + 0.4, s * W / 2, s * L / 2, -LIFT + 0.4, -W / 2, s * L / 2, -LIFT + 0.4, W / 2); }
    mesh(S.geo(), bowlMat, g); mesh(P.geo(), bowlMat, g); lines(LN, trussMat, g); lines(LD, leadMat, g);
    crowd(g, m, seatPos, seatW, zone, [c1, c2.clone().lerp(WHITE, 0.2)], [[0.7, 0.14], [0.6, 0.18]], c1);
  }
  // 会場の入り (0..1) を反映。色は区画ごとの割合で決める (点ごとに固定)
  function setLoad(id, frac) {
    const c = crowds.get(id); if (!c) return; frac = Math.max(0, Math.min(1, frac)); if (Math.abs(frac - c.frac) < 0.002) return; c.frac = frac; dirty = true;
    const nOcc = Math.round(c.n * frac), tmp = new THREE.Color();
    for (let r = 0; r < c.n; r++) { const i = c.order[r], z = c.zone[i];
      if (r < nOcc) { const k = i * 0.6180339887 % 1, f = c.fans[z]; tmp.copy(k < f[0] ? c.col : k < f[0] + f[1] ? FAN : MIX[i % 3]); c.sizeArr[i] = 1.35; } else { tmp.copy(c.emptyC[z]).multiplyScalar(i % 2 ? 1 : 0.9); c.sizeArr[i] = 0.8; }
      c.colArr[i * 3] = tmp.r; c.colArr[i * 3 + 1] = tmp.g; c.colArr[i * 3 + 2] = tmp.b; }
    c.pts.geometry.attributes.color.needsUpdate = true; c.pts.geometry.attributes.psize.needsUpdate = true;
  }
  // 夜: 照明の光、ピッチ・コート・客席の発光
  function update(dt, hour, themeNight) {
    const dark = themeNight ? 1 : hour >= 17.5 || hour < 5.5 ? 1 : hour >= 16.5 ? hour - 16.5 : 0; if (!dirty && Math.abs(dark - night) <= 0.01) return; night = dark; dirty = false;
    const game = [...crowds.values()].some(c => c.frac > 0.05), k = night * (game ? 1 : 0.6);
    glowMat.uniforms.uOpacity.value = night * (game ? 0.95 : 0.25) * (bloomT ? 0.7 : 1); for (const p of glows) p.visible = night > 0.01;
    for (const [mt, e] of lit) mt.emissive.copy(mt.emissiveMap ? WHITE : mt.color).multiplyScalar(k * e);
    bowlMat.emissiveIntensity = 0.3 + 0.45 * k; coneMat.opacity = (bloomT ? 0.045 : 0.09) * k; for (const c of cones) c.visible = k > 0.01;
  }
  onTheme?.(t => { const drawing = !t.real && !t.bloom; bowlMat.color.set(drawing ? '#ffffff' : t.bloom ? '#767d8c' : '#e6e9ee'); roofMat.color.set(t.bloom ? '#7c879c' : '#f4f6f8'); roofMat.opacity = t.bloom ? 0.5 : 0.86; trussMat.color.set(t.bloom ? '#a9bbdc' : '#5d6876'); leadMat.color.set(t.edge ?? '#1a2340'); bloomT = !!t.bloom; ptMat.uniforms.uGain.value = bloomT ? 0.75 : 1; dirty = true; });   // 夜景のテーマは光がにじむので、点と光を少し抑える
  return { group: root, baseY: id => root.getObjectByName('venue-' + id)?.position.y ?? null, setLoad, update, ids: [...crowds.keys()], capOf: id => crowds.get(id)?.m.cap ?? 0 };
}
