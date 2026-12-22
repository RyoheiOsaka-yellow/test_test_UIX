// 街の作り込み: 3D 都市モデルに無いもの (住宅の屋根、屋上の設備、緑地の木、街灯) を、建物の輪郭・用途・緑地・車線から起こす。
// どれも見た目のための推定で、実際の形や位置の記録ではない。位置と形は乱数の種を固定して決めるので、開くたびに変わることはない。
//   住宅の屋根: 上面が平らで、輪郭がほぼ長方形の低い住宅に、切妻か寄棟の屋根をのせる (長いほうの辺を棟にする。勾配 4〜5 寸)
//   屋上の設備: 大きめの陸屋根に、塔屋と室外機の箱を置く
//   木        : 緑地 (OSM) の縁に多め、内側に少なめ。建物と競技場は避ける
//   街灯      : 車線の左の縁に約 38 m おき
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const USE_CODE = { res: 0, ret: 1, off: 2, pub: 3, hot: 4, etc: 5, sta: 3, att: 1 };
const rng = seed => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const inRing = (P, x, y, k = 1) => { let c = false; for (let a = 0, b = P.length - 1; a < P.length; b = a++) { const ax = P[a][0] * k, ay = P[a][1] * k, bx = P[b][0] * k, by = P[b][1] * k; if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) c = !c; } return c; };

// 建物の上面: 平らかどうかと、いちばん小さい外接長方形 (東, 北)。top = 上面の三角形 [x, y] × 3
export function topOf(pos, idx, t0, t1, z1) {
  const top = []; let area = 0, slope = 0;
  for (let t = t0; t < t1; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz); if (L < 1e-6) continue; const q = Math.abs(ny) / L;
    if (q > 0.12 && q < 0.985) slope += L / 2;
    if (q >= 0.985 && Math.abs(pos[a + 1] - z1) < 0.35) { top.push([[pos[a], -pos[a + 2]], [pos[b], -pos[b + 2]], [pos[c], -pos[c + 2]]]); area += L / 2; }
  }
  return { top, area, slope };
}
export function minRect(top) {
  let best = null; const V = top.flat();
  for (const T of top) for (let k = 0; k < 3; k++) {
    const p = T[k], q = T[(k + 1) % 3], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy); if (L < 1.5) continue; const c = dx / L, s = dy / L; let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const v of V) { const a = v[0] * c + v[1] * s, b = -v[0] * s + v[1] * c; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; }
    const A = (a1 - a0) * (b1 - b0); if (!best || A < best.A - 0.01) { const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2; best = { A, L: a1 - a0, W: b1 - b0, ang: Math.atan2(dy, dx), x: ca * c - cb * s, y: ca * s + cb * c }; }
  }
  if (best && best.W > best.L) { [best.L, best.W] = [best.W, best.L]; best.ang += Math.PI / 2; }
  return best;
}
const tri = list => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(2), 3)); g.computeVertexNormals(); return g; };
// 屋根の形 (x = 棟の向き −0.5〜0.5、z = 奥行き −0.5〜0.5、y = 0〜1)。r = 棟の長さの半分 (0.5 なら切妻)
const roofGeo = r => { const A = [-0.5, 0, -0.5], B = [0.5, 0, -0.5], C = [0.5, 0, 0.5], D = [-0.5, 0, 0.5], P = [-r, 1, 0], Q = [r, 1, 0]; return tri([[D, C, Q], [D, Q, P], [B, A, P], [B, P, Q], [C, B, Q], [A, D, P], [A, B, C], [A, C, D]]); };

export function initCityPlus({ header, site, meta, geometry, starts, terrainSampler, group, dispUniforms, sectionPlanes, BCOL, onTheme }) {
  const pos = geometry.attributes.position.array, idx = geometry.index.array, R = rng(20251224), gable = [], hip = [], units = [], t0 = performance.now(), dm = v => v / 10;
  const KAWARA = ['#4b4f57', '#565a60', '#3f4650', '#5d5a55', '#6a5147', '#44505f', '#72604f', '#50585a'];
  meta.forEach((m, i) => {
    const h = m.z[1] - m.z[0], A = m.a || 0, code = USE_CODE[m.u] ?? 5, small = (code === 0 || code === 5) && A >= 32 && A <= 330 && h >= 2.6 && h <= 11.5, big = A > 260 && h > 8.5; if (!small && !big) return;
    const T = topOf(pos, idx, starts[i], starts[i + 1], m.z[1]); if (!T.top.length) return;
    if (small) {
      if (T.slope > T.area * 0.25) return; const q = minRect(T.top); if (!q || q.W < 3.5 || T.area / q.A < 0.74) return; const r = R(); if (r > 0.93) return;   // 残りは陸屋根のまま
      const p = 0.36 + R() * 0.12, o = { b: i, x: q.x, y: q.y, z: m.z[1] - 0.05, L: q.L + 0.8, W: q.W + 0.8, H: Math.min(3.4, (q.W + 0.8) / 2 * p), ang: q.ang, c: KAWARA[Math.floor(R() * KAWARA.length)] }; (r < 0.42 || q.L / q.W > 2.1 ? gable : hip).push(o);
    } else if (big && T.area > 180) {
      const q = minRect(T.top); if (!q) return; const n = Math.min(9, 1 + Math.round(T.area / 260)), inTop = (x, y) => T.top.some(t => inRing(t, x, y)), cs = Math.cos(q.ang), sn = Math.sin(q.ang);
      for (let k = 0; k < n; k++) {
        const tower = k === 0 && h > 11, L = tower ? 5 + R() * 3 : 1.8 + R() * 3.4, W = tower ? 4 + R() * 2 : 1.4 + R() * 1.8, H = tower ? 2.8 + R() * 1.2 : 1.2 + R() * 1.1; let ok = false, x = 0, y = 0;
        for (let g = 0; g < 8 && !ok; g++) { const a = (R() - 0.5) * (q.L - L) * 0.86, b = (R() - 0.5) * (q.W - W) * 0.86; x = q.x + a * cs - b * sn; y = q.y + a * sn + b * cs; ok = [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([u, v]) => inTop(x + u * L / 2 * cs - v * W / 2 * sn, y + u * L / 2 * sn + v * W / 2 * cs)); }
        if (ok) units.push({ b: i, x, y, z: m.z[1], L, W, H, ang: q.ang, c: tower ? '#b9bdc2' : '#9aa0a6' });
      }
    }
  });
  // 建物と同じ色分け・断面・選択の非表示に従う材質
  const uModel = { value: 0 }, mats = [];
  const material = rough => {
    const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: rough, metalness: 0.02, flatShading: true, clippingPlanes: sectionPlanes }); mats.push(m);
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, dispUniforms, { uModel });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float bidI; varying float vBid;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBid = bidI;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vBid; uniform float uHide, uModel; ${BCOL.decl}`)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (abs(vBid - uHide) < 0.5) discard;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.94, 0.95), uModel); if (uBColOn > 0.5) { ${BCOL.fetch} diffuseColor.rgb = mix(diffuseColor.rgb, bc.rgb, bc.a); totalEmissiveRadiance += bc.rgb * bc.a * 0.3; }`);
    };
    m.customProgramCacheKey = () => 'cityplus'; return m;
  };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const inst = (geo, list, rough, name) => {
    if (!list.length) return null; const me = new THREE.InstancedMesh(geo, material(rough), list.length), b = new Float32Array(list.length); me.name = name; me.frustumCulled = false; me.castShadow = me.receiveShadow = true;
    list.forEach((o, i) => { Q.setFromAxisAngle(UP, o.ang); M.compose(new THREE.Vector3(o.x, o.z, -o.y), Q, new THREE.Vector3(o.L, o.H, o.W)); me.setMatrixAt(i, M); me.setColorAt(i, col.set(o.c)); b[i] = o.b; });
    geo.setAttribute('bidI', new THREE.InstancedBufferAttribute(b, 1)); group.add(me); return me;
  };
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
  inst(roofGeo(0.5), gable, 0.78, 'roof-gable'); inst(roofGeo(0.24), hip, 0.78, 'roof-hip'); inst(box, units, 0.6, 'roof-units');
  onTheme(t => { uModel.value = t.model ? 1 : 0; for (const m of mats) { m.color.set(t.bloom ? '#5a6d96' : '#ffffff'); m.roughness = t.model ? 0.95 : 0.78; } });

  // ---- 緑地の木と街灯 (header.trees に足す。描くのは src/realistic.js) ----
  const G = 25, grid = new Map(), key = (x, y) => Math.floor(x / G) + ',' + Math.floor(y / G);
  for (const m of meta) { const [x0, y0, x1, y1] = m.bb.map(dm); for (let gx = Math.floor(x0 / G); gx <= Math.floor(x1 / G); gx++) for (let gy = Math.floor(y0 / G); gy <= Math.floor(y1 / G); gy++) { const k = gx + ',' + gy; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push([x0, y0, x1, y1]); } }
  const hitBld = (x, y, r) => (grid.get(key(x, y)) || []).some(b => x > b[0] - r && x < b[2] + r && y > b[1] - r && y < b[3] + r);
  const keep = [...(site?.venueModels || []).map(v => ({ x: v.x, y: v.y, r: Math.max(v.L || 100, v.W || 100) * 0.62 })), ];
  const pitch = [...(site?.venues3d?.fields || []), ...(site?.venues3d?.stadiums || [])].filter(f => f.c), inPitch = (x, y) => pitch.some(f => { const dx = x - f.c[0], dy = y - f.c[1], c = Math.cos(f.rot || 0), s = Math.sin(f.rot || 0); return Math.abs(dx * c + dy * s) < f.L / 2 + 3 && Math.abs(-dx * s + dy * c) < f.W / 2 + 3; });
  const box0 = header.box, free = (x, y, r) => x > box0[0] && x < box0[2] && y > box0[1] && y < box0[3] && !hitBld(x, y, r) && !keep.some(k => Math.hypot(x - k.x, y - k.y) < k.r) && !inPitch(x, y), road = new Map();
  for (const ln of header.roadDetail?.lanes || []) for (let i = 1; i < ln.p.length; i++) { const [ax, ay] = ln.p[i - 1].map(dm), [bx, by] = ln.p[i].map(dm), L = Math.hypot(bx - ax, by - ay); for (let s = 0; s <= L; s += 4) road.set(Math.round((ax + (bx - ax) * s / L) / 5) + ',' + Math.round((ay + (by - ay) * s / L) / 5), 1); }
  const onRoad = (x, y) => road.has(Math.round(x / 5) + ',' + Math.round(y / 5));
  const trees = []; for (const rings of header.green || []) {
    const P = rings[0].map(q => q.map(dm)); let A = 0, per = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { A += P[j][0] * P[i][1] - P[i][0] * P[j][1]; per += Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]); } A = Math.abs(A) / 2; if (A < 60) continue;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const L = Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]); for (let s = R() * 9; s < L; s += 7 + R() * 9) { const f = s / L, d = 2 + R() * 5, nx = -(P[i][1] - P[j][1]) / L, ny = (P[i][0] - P[j][0]) / L, x = P[j][0] + (P[i][0] - P[j][0]) * f, y = P[j][1] + (P[i][1] - P[j][1]) * f; for (const g of [1, -1]) if (inRing(P, x + nx * d * g, y + ny * d * g)) { if (free(x + nx * d * g, y + ny * d * g, 2) && !onRoad(x + nx * d * g, y + ny * d * g)) trees.push([x + nx * d * g, y + ny * d * g]); break; } } }
    const xs = P.map(q => q[0]), ys = P.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), n = Math.min(260, A / 420); for (let k = 0; k < n; k++) { const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0); if (inRing(P, x, y) && free(x, y, 3) && !onRoad(x, y)) trees.push([x, y]); }
  }
  const lamps = [], used = new Set(); for (const ln of header.roadDetail?.lanes || []) {
    if (ln.b) continue; let acc = 12; for (let i = 1; i < ln.p.length; i++) { const [ax, ay] = ln.p[i - 1].map(dm), [bx, by] = ln.p[i].map(dm), L = Math.hypot(bx - ax, by - ay); if (L < 0.1) continue; const ux = (bx - ax) / L, uy = (by - ay) / L;
      while (acc < L) { const x = ax + ux * acc - uy * 2.7, y = ay + uy * acc + ux * 2.7, k = Math.round(x / 17) + ',' + Math.round(y / 17); if (!used.has(k) && !hitBld(x, y, 0.4) && x > box0[0] && x < box0[2] && y > box0[1] && y < box0[3]) { used.add(k); lamps.push([x, y]); } acc += 38; } acc -= L; }
  }
  const thin = (a, max) => { if (a.length <= max) return a; const o = []; for (let i = 0; i < max; i++) o.push(a[Math.floor(i * a.length / max)]); return o; };
  const T2 = thin(trees, 7000), L2 = thin(lamps, 5200); header.trees = [...(header.trees || []), ...T2.map(([x, y]) => [x * 10, y * 10, 0]), ...L2.map(([x, y]) => [x * 10, y * 10, 1])];
  const info = { gable: gable.length, hip: hip.length, units: units.length, trees: T2.length, lamps: L2.length, ms: Math.round(performance.now() - t0) }; console.log('city plus: ' + JSON.stringify(info));
  return { group, info };
}

// 木の形: 丸い塊を 3 つ寄せる (大きい塊は 80 面、小さい塊は 20 面)
export function canopyGeometry() {
  const parts = [[0, 0, 0, 1], [0.55, -0.18, 0.25, 0.66], [-0.42, -0.12, -0.42, 0.7]].map(([x, y, z, r], k) => { const g = new THREE.IcosahedronGeometry(r, k ? 0 : 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), n = 1 + 0.13 * Math.sin(a * 7.1 + k * 2 + b * 5.3) * Math.cos(c * 6.7 + b * 3.1); p.setXYZ(i, a * n + x, b * n * 0.92 + y, c * n + z); } return g; });
  const g = mergeGeometries(parts); g.computeVertexNormals(); return g;
}
