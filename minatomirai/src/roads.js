// 道路の精密化 (リアル表示用): 車道・歩道 (縁石 15cm)・区画線 (外側線/中央線/車線境界線/横断歩道/停止線)・車の流れ。
// データは tools/road_detail.py が OSM 中心線 + PLATEAU 道路面から生成 (header.roadDetail, blob road_marks)。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CAR_COLORS = ['#f2f2f2', '#f2f2f2', '#d9d9d9', '#b7bcc4', '#2b2b2b', '#1c2a44', '#7a1e1e', '#2f4f3a', '#e8d26a', '#c9c9c9', '#3b3f45', '#f2f2f2'];

export function carGeometry() {
  const parts = [];
  const add = (w, h, d, x, y, z, col) => {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z);
    const c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) { c[i] = col[0]; c[i + 1] = col[1]; c[i + 2] = col[2]; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(g);
  };
  add(4.3, 0.62, 1.74, 0, 0.62, 0, [1, 1, 1]);                 // ボディ (インスタンス色が乗る)
  add(2.3, 0.58, 1.58, -0.25, 1.2, 0, [0.22, 0.26, 0.3]);     // キャビン (ガラス)
  for (const [x, z] of [[1.35, 0.8], [1.35, -0.8], [-1.35, 0.8], [-1.35, -0.8]]) add(0.62, 0.6, 0.22, x, 0.3, z, [0.05, 0.05, 0.05]);
  const g = mergeGeometries(parts); g.computeVertexNormals(); return g;
}
function lightGeometry() {
  const parts = [];
  const add = (x, z, col) => { const g = new THREE.BoxGeometry(0.06, 0.16, 0.36); g.translate(x, 0.7, z); const c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) { c[i] = col[0]; c[i + 1] = col[1]; c[i + 2] = col[2]; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(g); };
  add(2.16, 0.55, [1.0, 0.97, 0.85]); add(2.16, -0.55, [1.0, 0.97, 0.85]); add(-2.16, 0.55, [1.0, 0.08, 0.05]); add(-2.16, -0.55, [1.0, 0.08, 0.05]);
  return mergeGeometries(parts);
}

export function initRoadDetail(ctx) {
  const { header, blobs, terrainSampler, shapeFromRings, flatGeometry, group, bldUniforms, realState, graph = null, carStop = () => false, timeScale = () => 1 } = ctx;
  const rd = header.roadDetail; if (!rd) return null;
  let built = false, on = false, mode = 'real', carGlow = null;
  const surf = new THREE.Group(), marksG = new THREE.Group(), carsG = new THREE.Group(); group.add(surf, marksG, carsG);
  let cars = null, lights = null, carList = [], laneList = [], stopped = 0;
  const MT = {};   // 模型のときに色を変える材質
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

  function drape(g, lift) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, terrainSampler(p.getX(i), -p.getZ(i)) + lift + p.getY(i));
    g.computeVertexNormals(); return g;
  }
  function build() {
    built = true; const T0 = performance.now(); const tm = {}; let tl = T0; const lap = k => { const n = performance.now(); tm[k] = Math.round(n - tl); tl = n; };
    // ---- 車道 (アスファルト) ----
    const carGeos = []; for (const rings of rd.car) { const sh = shapeFromRings(rings); if (!sh) continue; carGeos.push(drape(flatGeometry(sh, 0), 0.14)); }
    if (carGeos.length) { const m = new THREE.Mesh(mergeGeometries(carGeos), new THREE.MeshStandardMaterial({ color: '#45464a', roughness: 0.93, metalness: 0 })); m.receiveShadow = true; m.name = 'carway'; surf.add(m); MT.car = m.material; }
    lap('car');
    // ---- 歩道 (15cm 高い面 + 縁石の側面) ----
    const walkGeos = []; for (const rings of rd.walk) { const sh = shapeFromRings(rings); if (!sh) continue; walkGeos.push(drape(flatGeometry(sh, 0.15), 0.12)); }
    if (walkGeos.length) { const m = new THREE.Mesh(mergeGeometries(walkGeos), new THREE.MeshStandardMaterial({ color: '#a4a39d', roughness: 0.96, metalness: 0 })); m.receiveShadow = true; m.name = 'sidewalk'; surf.add(m); MT.walk = m.material; }
    lap('walk');
    // ---- 区画線 (四角形の帯) ----
    const mk = blobs.road_marks; const n = mk.length / 6;
    const pos = new Float32Array(n * 12), col = new Float32Array(n * 12), nor = new Float32Array(n * 12), idx = new Uint32Array(n * 6);
    const white = [0.95, 0.95, 0.93], yellow = [0.95, 0.78, 0.2];
    for (let i = 0; i < n; i++) {
      const x0 = mk[i * 6] / 10, y0 = mk[i * 6 + 1] / 10, x1 = mk[i * 6 + 2] / 10, y1 = mk[i * 6 + 3] / 10, hw = mk[i * 6 + 4] / 200, c = mk[i * 6 + 5] ? yellow : white;
      const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1; const nx = -dy / L * hw, ny = dx / L * hw;
      const q = [[x0 + nx, y0 + ny], [x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny]];
      q.forEach(([x, y], k) => { const o = i * 12 + k * 3; pos[o] = x; pos[o + 1] = terrainSampler(x, y) + 0.165; pos[o + 2] = -y; col[o] = c[0]; col[o + 1] = c[1]; col[o + 2] = c[2]; nor[o + 1] = 1; });
      const b = i * 4, o = i * 6; idx[o] = b; idx[o + 1] = b + 2; idx[o + 2] = b + 1; idx[o + 3] = b; idx[o + 4] = b + 3; idx[o + 5] = b + 2;
    }
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); mg.setAttribute('color', new THREE.BufferAttribute(col, 3)); mg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); mg.setIndex(new THREE.BufferAttribute(idx, 1));
    const mm = new THREE.Mesh(mg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); mm.receiveShadow = true; mm.name = 'marks'; marksG.add(mm); MT.mark = mm.material;
    lap('marks');
    // ---- 車線経路と車 ----
    const lanes = [];
    for (const ln of rd.lanes) {
      const pts = [];
      for (const q of ln.p) {
        const x = q[0] / 10, y = q[1] / 10;
        const h = q.length > 2 ? q[2] / 10 + 0.1 : terrainSampler(x, y) + 0.15;   // 橋の上は build 時に橋梁メッシュから求めた路面高さ
        pts.push(new THREE.Vector3(x, h, -y));
      }
      if (pts.length < 2) continue;
      const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
      lanes.push({ pts, cum, len: cum[cum.length - 1], v: ln.v * (0.85 + Math.random() * 0.3), bridge: !!ln.b, stops: [], cars: [] });
    }
    // 横断歩道との交点 = 停止位置。歩行者信号が青の間、車はその手前で止まる (橋の上の車線は対象外)
    if (graph) {
      const xs = graph.links.map((l, i) => ({ l, i })).filter(o => o.l.cross && graph.nodes[o.l.a].lv === 0);
      for (const ln of lanes) {
        if (ln.bridge) continue; const P2 = ln.pts;
        for (let k = 0; k < P2.length - 1; k++) {
          const ax = P2[k].x, ay = -P2[k].z, bx = P2[k + 1].x, by = -P2[k + 1].z, minx = Math.min(ax, bx) - 1, maxx = Math.max(ax, bx) + 1, miny = Math.min(ay, by) - 1, maxy = Math.max(ay, by) + 1;
          for (const { l, i } of xs) {
            if (Math.max(l.ax, l.bx) < minx || Math.min(l.ax, l.bx) > maxx || Math.max(l.ay, l.by) < miny || Math.min(l.ay, l.by) > maxy) continue;
            const rx = bx - ax, ry = by - ay, qx = l.bx - l.ax, qy = l.by - l.ay, den = rx * qy - ry * qx; if (Math.abs(den) < 1e-6) continue;
            const t = ((l.ax - ax) * qy - (l.ay - ay) * qx) / den, u = ((l.ax - ax) * ry - (l.ay - ay) * rx) / den; if (t < 0 || t > 1 || u < -0.1 || u > 1.1) continue;
            ln.stops.push({ s: ln.cum[k] + t * (ln.cum[k + 1] - ln.cum[k]), li: i });
          }
        }
        ln.stops.sort((a, b) => a.s - b.s);
      }
    }
    carList = [];
    for (const ln of lanes) {
      const nCar = Math.floor(ln.len / 55 + Math.random() * 0.9); const gap = ln.len / Math.max(nCar, 1);
      for (let i = 0; i < nCar; i++) { const c = { ln, s: (i + Math.random() * 0.5) * gap, v: ln.v, c: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)], i: carList.length }; carList.push(c); ln.cars.push(c); }
    }
    laneList = lanes;
    const N = carList.length;
    cars = new THREE.InstancedMesh(carGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.5, envMapIntensity: 1.2 }), N);
    lights = new THREE.InstancedMesh(lightGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true }), N);
    cars.castShadow = true; cars.receiveShadow = true; cars.name = 'cars'; lights.name = 'carlights'; lights.visible = false;
    const colr = new THREE.Color(); carList.forEach((c, i) => cars.setColorAt(i, colr.set(c.c)));
    cars.instanceMatrix.setUsage(THREE.DynamicDrawUsage); lights.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    carsG.add(cars, lights);
    if (N) {   // 遠くからでも見える、車の灯り (前 = 白、後ろ = 赤)
      const g = new THREE.BufferGeometry(), c = new Float32Array(N * 6); for (let i = 0; i < N; i++) c.set([1, 0.93, 0.78, 1, 0.12, 0.06], i * 6); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      carGlow = new THREE.Points(g, new THREE.PointsMaterial({ size: 3.4, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })); carGlow.frustumCulled = false; carGlow.visible = false; carGlow.renderOrder = 6; carsG.add(carGlow);
    }
    step(0);
    lap('cars');
    console.log(`road detail: lanes ${lanes.length}, cars ${N}, marks ${n}; ms ${JSON.stringify(tm)} total ${Math.round(performance.now() - T0)}`);
  }
  const dir = new THREE.Vector3();
  // 車の動き: 車線ごとに前の車との車間を保ち、赤信号 (歩行者が青) の横断歩道の手前で止まる。時間の進み方は歩行者と同じ倍率
  function drive(h) {
    let st = 0;
    for (const ln of laneList) {
      const cs = ln.cars, n = cs.length; if (!n) continue; if (n > 1) cs.sort((a, b) => a.s - b.s);
      for (let k = 0; k < n; k++) {
        const c = cs[k]; let lim = Infinity;
        if (n > 1) { const ld = cs[(k + 1) % n]; lim = ((ld.s - c.s + ln.len) % ln.len) - 7.5; }
        for (const sp of ln.stops) { const d = sp.s - 7 - c.s; if (d < -2.5) continue; if (carStop(sp.li)) { if (d < lim) lim = d; } break; }
        const vdes = Math.min(ln.v, Math.sqrt(2 * 2.5 * Math.max(0, lim - 0.5))), dv = vdes - c.v; c.v = Math.max(0, c.v + Math.max(-7 * h, Math.min(2.2 * h, dv))); if (c.v < 0.3 && lim < 3) st++;
      }
      for (const c of cs) { c.s += c.v * h; if (c.s >= ln.len) c.s -= ln.len; }
    }
    stopped = st;
  }
  function step(dt) {
    if (!cars) return;
    let h = dt * timeScale(); while (h > 1e-4) { const q = Math.min(h, 0.4); drive(q); h -= q; }
    for (let i = 0; i < carList.length; i++) {
      const c = carList[i], ln = c.ln;
      // 区間を二分探索
      let lo = 0, hi = ln.cum.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ln.cum[mid] <= c.s) lo = mid; else hi = mid; }
      const a = ln.pts[lo], b = ln.pts[lo + 1] || a; const segL = ln.cum[lo + 1] - ln.cum[lo] || 1; const t = (c.s - ln.cum[lo]) / segL;
      P.lerpVectors(a, b, t); dir.subVectors(b, a); dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0); dir.normalize();
      Q.setFromAxisAngle(UP, Math.atan2(-dir.z, dir.x)); M.compose(P, Q, S); cars.setMatrixAt(c.i, M); lights.setMatrixAt(c.i, M);
      if (carGlow) carGlow.geometry.attributes.position.array.set([P.x + dir.x * 2.2, P.y + 0.8, P.z + dir.z * 2.2, P.x - dir.x * 2.2, P.y + 0.8, P.z - dir.z * 2.2], c.i * 6);
    }
    if (carGlow) carGlow.geometry.attributes.position.needsUpdate = true;
    cars.instanceMatrix.needsUpdate = true; lights.instanceMatrix.needsUpdate = true;
  }
  function applyOptions() {
    surf.visible = marksG.visible = on && mode !== 'night' && realState.roads !== false; if (!cars) return; const mo = mode === 'model';
    MT.car?.color.set(mo ? '#dde1e7' : '#45464a'); MT.walk?.color.set(mo ? '#f4f5f6' : '#a4a39d'); if (MT.mark) { MT.mark.transparent = mo; MT.mark.opacity = mo ? 0.55 : 1; } cars.material.color.set(mo ? '#e9edf2' : '#ffffff'); cars.castShadow = !mo; cars.count = lights.count = mode === 'real' ? carList.length : Math.ceil(carList.length * 0.45); { const k = new THREE.Color(); carList.forEach((c, i) => { k.set(c.c); if (mo) k.lerp(new THREE.Color('#ffffff'), 0.72); cars.setColorAt(i, k); }); if (cars.instanceColor) cars.instanceColor.needsUpdate = true; } carsG.visible = on && realState.traffic !== false;
  }
  function enable(v, m = 'real') { on = v; mode = m; if (v && !built) build(); group.visible = v; applyOptions(); }
  function update(dt) { if (!on || !cars || !carsG.visible) return; step(dt); lights.visible = mode !== 'model' && bldUniforms.uNight.value > 0.5; if (carGlow) carGlow.visible = lights.visible; }
  return { enable, update, applyOptions, get cars() { return cars; }, get stopped() { return stopped; }, get stopCount() { return laneList.reduce((a, l) => a + l.stops.length, 0); } };
}
