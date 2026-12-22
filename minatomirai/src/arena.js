// アリーナの建物の作り直しと、会場のまわり (site.approach。tools/make_approach.py が作る)。道と人の流れは src/approach.js
//   建物  : PLATEAU では高さが一様な箱なので、輪郭と最高の高さはそのままに、航空写真の屋根の形 (主競技場の四角すいの屋根、東側のテラス) に作り直す
//   まわり: 前庭、駐車場の区画、隣の公園のプール・噴水・機関車
// 入場口は南東の前庭側 (利用者に確認済み)。扉やひさしなどの建物の細部、区画の並び方、とまっている車は推定か表現で、記録ではない
import * as THREE from 'three';
import { carGeometry } from './roads.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rectOf = (o, gx = 0, gy = gx) => { const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0), a = o.L / 2 + gx, b = o.W / 2 + gy; return [[-a, -b], [a, -b], [a, b], [-a, b]].map(([u, v]) => [o.c[0] + u * c - v * s, o.c[1] + u * s + v * c]); };
// 三角形の列 [x, y(上), z(= -北)] を貯める。多角形は反時計回り
function bag() {
  const T = [], tri = (a, b, c) => T.push(a[0], a[2], -a[1], b[0], b[2], -b[1], c[0], c[2], -c[1]), quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  const wall = (P, z0, z1) => { for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; quad([...a, z0], [...b, z0], [...b, z1], [...a, z1]); } };
  const cap = (P, z) => { for (let i = 1; i < P.length - 1; i++) tri([...P[0], z], [...P[i], z], [...P[i + 1], z]); };
  return { T, tri, quad, wall, cap, prism: (P, z0, z1) => { wall(P, z0, z1); cap(P, z1); } };
}
// 建物の形を差し替える: { 建物番号: Float32Array(三角形の頂点) | 空 }
export function arenaShell(header, A) {
  const M = header.buildings.meta, find = (x, y, r = 12) => { let b = -1, d = r; M.forEach((m, i) => { const q = Math.hypot(m.c[0] / 10 - x, m.c[1] / 10 - y); if (q < d && !(b >= 0 && (M[b].a || 0) > (m.a || 0) * 3)) { d = q; b = i; } }); return b; }, out = {};
  const H = A.hall, iH = M.findIndex(m => m.n && /ブレックスアリーナ/.test(m.n) && m.a > 2000), iS = M.reduce((b, m, i) => m.a > 1500 && Math.hypot(m.c[0] / 10 - 1329.8, m.c[1] / 10 - 151.9) < 15 ? i : b, -1); if (iH < 0) return null;
  { const g = bag(), P = rectOf(H), E = rectOf(H, 1.3), z0 = H.z0, e = H.eave, R = rectOf({ ...H, L: 7, W: 3 }); g.wall(P, z0, e); g.wall(E, e, e + 1.1); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.quad([...P[i], e], [...E[i], e], [...E[j], e], [...P[j], e]); g.quad([...E[i], e + 1.1], [...E[j], e + 1.1], [...R[j], H.top - 0.9], [...R[i], H.top - 0.9]); }
    g.prism(rectOf({ ...H, L: 13, W: 7 }), H.top - 2.4, H.top);   // 頂部の換気塔
    const c = Math.cos(H.rot), s = Math.sin(H.rot), at = (u, v) => [H.c[0] + u * c - v * s, H.c[1] + u * s + v * c]; for (let k = 0; k <= 9; k++) for (const [u, v] of [[-H.L / 2 + k * H.L / 9, -H.W / 2], [-H.L / 2 + k * H.L / 9, H.W / 2], [-H.L / 2, -H.W / 2 + k * H.W / 9]]) g.wall(rectOf({ c: at(u, v), L: 1.1, W: 1.1, rot: H.rot }), z0, e);   // 外に出た柱
    g.prism(rectOf(A.strip), z0, A.strip.z1); out[iH] = new Float32Array(g.T); }
  if (iS >= 0) { const g = bag(), S = A.sub, D = A.mid; g.prism(rectOf(S), S.z0, S.z1 - 0.9); g.prism(rectOf(D), S.z0, D.z1 - 1); for (const [o, z] of [[S, S.z1], [D, D.z1]]) { const P = rectOf(o), Q = rectOf(o, -0.5); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.quad([...P[i], z - 1], [...P[j], z - 1], [...P[j], z], [...P[i], z]); g.quad([...Q[j], z - 1], [...Q[i], z - 1], [...Q[i], z], [...Q[j], z]); g.quad([...P[i], z], [...P[j], z], [...Q[j], z], [...Q[i], z]); } } out[iS] = new Float32Array(g.T); }
  for (const [x, y] of A.hide || []) { const i = find(x, y, 4); if (i >= 0 && !out[i]) out[i] = new Float32Array(0); }
  for (const i in out) M[i].shell = 1; return out;
}
export function spliceBuildings(g, B, sh) {
  const pos = g.attributes.position.array, idx = g.index.array, st = B.starts, n = st.length - 1; let addV = 0, dT = 0; for (const i in sh) { addV += sh[i].length / 3; dT += sh[i].length / 9 - (st[+i + 1] - st[+i]); }
  const P = new Float32Array(pos.length + addV * 3), I = new Uint32Array(idx.length + dT * 3), S = new Array(n + 1); P.set(pos); let v = pos.length / 3, o = 0; S[0] = 0;
  for (let i = 0; i < n; i++) { const q = sh[i]; if (q) { P.set(q, v * 3); for (let k = 0; k < q.length / 3; k++) I[o++] = v++; } else { const a = idx.subarray(st[i] * 3, st[i + 1] * 3); I.set(a, o); o += a.length; } S[i + 1] = o / 3; }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.deleteAttribute('normal'); g.computeVertexNormals(); g.computeBoundingSphere(); B.starts = S;
}

// まわりの作り込み。A に無い項目は描かない (スタジアムでは、駐車場だけを使う)
export function initAround(ctx) {
  const { scene, A, terrainSampler, onTheme } = ctx, gy = (x, y) => Math.max(0, terrainSampler(x, y)), root = new THREE.Group(); root.name = 'arena-deco'; scene.add(root);
  // ---- まわり ----
  const pos = [], col = [], c0 = new THREE.Color(), glowP = [];
  const tri = (a, b, c, k) => { for (const q of [a, b, c]) { pos.push(q[0], q[2], -q[1]); col.push(k.r, k.g, k.b); } }, C = h => new THREE.Color(h);
  const quad = (a, b, c, d, k) => { tri(a, b, c, k); tri(a, c, d, k); };
  const drape = (P, k, up) => { const s = new THREE.Shape(P.map(q => new THREE.Vector2(q[0], q[1]))), g = new THREE.ShapeGeometry(s), v = g.attributes.position, I = g.index.array; const rec = (a, b, c, n) => { const L = [[a, b, c], [b, c, a], [c, a, b]].map(([p, q, r]) => [Math.hypot(p[0] - q[0], p[1] - q[1]), p, q, r]).sort((x, y) => y[0] - x[0])[0]; if (L[0] < 9 || n > 9) { tri(...[a, b, c].map(q => [q[0], q[1], gy(q[0], q[1]) + up]), k); return; } const m = [(L[1][0] + L[2][0]) / 2, (L[1][1] + L[2][1]) / 2]; rec(L[1], m, L[3], n + 1); rec(m, L[2], L[3], n + 1); }; for (let i = 0; i < I.length; i += 3) rec(...[0, 1, 2].map(j => [v.getX(I[i + j]), v.getY(I[i + j])]), 0); };
  const box = (cx, cy, L, W, z0, z1, k, rot = 0) => { const P = rectOf({ c: [cx, cy], L, W, rot }); for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; quad([...a, z0], [...b, z0], [...b, z1], [...a, z1], c0.copy(k).multiplyScalar(i % 2 ? 0.92 : 1).clone()); } quad([...P[0], z1], [...P[1], z1], [...P[2], z1], [...P[3], z1], k); };
  const K = { asph: C('#4b4d52'), line: C('#e8e8e4'), terra: C('#b8795c'), terra2: C('#a3674c'), conc: C('#b9b6ae'), steel: C('#d9dcdf'), glass: C('#3c5568'), pool: C('#2b8794'), deck: C('#8fa9ab'), paveP: C('#a89488'), brown: C('#5b3526'), dark: C('#24262a'), navy: C('#16264f'), yellow: C('#f2c200') };
  for (const q of A.paved || []) drape(q.p, K.asph, 0.1);
  // 駐車の区画と、とまっている車
  const inP = (P, x, y) => { let c = false; for (let a = 0, b = P.length - 1; a < P.length; b = a++) if ((P[a][1] > y) !== (P[b][1] > y) && x < (P[b][0] - P[a][0]) * (y - P[a][1]) / (P[b][1] - P[a][1]) + P[a][0]) c = !c; return c; };
  // 駐車場の輪郭から区画を並べる: いちばん長い辺にそって、奥行き 5 m の列を 2 列ずつ、通路 6 m をはさんで置く (並び方は推定)
  const lot = L => { const P = L.p; drape(P, K.asph, 0.1); let best = 0, ux = 1, uy = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d > best) { best = d; ux = (b[0] - a[0]) / d; uy = (b[1] - a[1]) / d; } } const nx = -uy, ny = ux, U = P.map(p => p[0] * ux + p[1] * uy), V = P.map(p => p[0] * nx + p[1] * ny), u0 = Math.min(...U), u1 = Math.max(...U), v0 = Math.min(...V), v1 = Math.max(...V), at = (u, v) => [u * ux + v * nx, u * uy + v * ny], ok = (u, v) => inP(P, ...at(u, v));
    for (let v = v0 + 1, k = 0; v + 5 < v1; v += k % 2 ? 5 : 11, k++) for (let u = u0 + 1; u + 2.5 < u1; u += 2.5) { const f = k % 2 ? 1 : -1, w0 = f > 0 ? v : v + 5; if (!ok(u, v) || !ok(u + 2.5, v) || !ok(u, v + 5) || !ok(u + 2.5, v + 5)) continue; const q = at(u, w0); stall(q[0], q[1], ux, uy, nx * f, ny * f, 2.5, 5, L.fill ?? 0.5); } };
  const cars = [], stall = (x, y, ux, uy, nx, ny, w, d, p) => { const z = q => gy(q[0], q[1]) + 0.17, L = (a, b, hw, tx, ty) => { const P = [[a[0] - tx * hw, a[1] - ty * hw], [a[0] + tx * hw, a[1] + ty * hw], [b[0] + tx * hw, b[1] + ty * hw], [b[0] - tx * hw, b[1] - ty * hw]].map(q => [...q, z(q)]); quad(P[0], P[1], P[2], P[3], K.line); quad(P[3], P[2], P[1], P[0], K.line); }; L([x, y], [x + nx * d, y + ny * d], 0.08, ux, uy); const h = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1; if (h < p) cars.push([x + ux * w / 2 + nx * d * 0.5, y + uy * w / 2 + ny * d * 0.5, Math.atan2(ny, nx) + (h * 997 % 1 < 0.5 ? Math.PI : 0), h * 331 % 1]); };
  for (const s of A.stalls || []) { const [ax, ay] = s.a, [bx, by] = s.b, L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, own = ax < 1370; for (let t = 0; t + 2.5 <= L + 0.01; t += 2.5) stall(ax + ux * t, ay + uy * t, ux, uy, -uy, ux, 2.5, 5, own ? 0.1 : 0.55); }
  for (const r of A.arcs || []) { const da = 2.6 / r.r; for (let t = r.a0 * Math.PI / 180; t < r.a1 * Math.PI / 180; t += da) { const c = Math.cos(t), s = Math.sin(t); stall(r.c[0] + c * r.r, r.c[1] + s * r.r, -s, c, c, s, 2.6, 5, 0.4); } }
  for (const L of A.lots || []) lot(L);
  // 前庭: 南東の縁に段を付ける。入場口はテラスの下、南の面
  if (A.plaza) { const P = A.plaza, zb = Math.max(...P.map(q => gy(q[0], q[1]))) + 1.05; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; quad([...a, zb - 2], [...b, zb - 2], [...b, zb], [...a, zb], K.terra2); } for (let i = 1; i < P.length - 1; i++) tri([...P[0], zb], [...P[i], zb], [...P[i + 1], zb], K.terra);
    for (const [i, j] of [[0, 1], [1, 2]]) { const a = P[i], b = P[j], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L; for (let k = 1; k <= 5; k++) { const z = zb - k * 0.19, o0 = (k - 1) * 0.42, o1 = k * 0.42, q = (p, o) => [p[0] + nx * o, p[1] + ny * o]; quad([...q(a, o1), z], [...q(b, o1), z], [...q(b, o0), z], [...q(a, o0), z], k % 2 ? K.terra2 : K.terra); quad([...q(a, o1), z - 0.4], [...q(b, o1), z - 0.4], [...q(b, o1), z], [...q(a, o1), z], K.terra2); } }
    const D = A.mid, S = rectOf(D), a = S[0], b = S[1], ux = (b[0] - a[0]) / D.L, uy = (b[1] - a[1]) / D.L, at = (u, o) => [a[0] + ux * u + uy * o, a[1] + uy * u - ux * o]; for (let k = 0; k < 9; k++) { const p = at(5.5 + k * 2.4, 0.12), q = at(7.6 + k * 2.4, 0.12); glowP.push([[...p, zb + 0.1], [...q, zb + 0.1], [...q, zb + 3.1], [...p, zb + 3.1]]); }
    const m = at(16, 3.2); box(m[0], m[1], 25, 6.4, zb + 3.5, zb + 4.1, K.steel, D.rot); for (const u of [4.5, 12, 20, 27.5]) { const p = at(u, 5.8); box(p[0], p[1], 0.45, 0.45, zb, zb + 3.5, K.steel); }
    for (const [u, k] of [[3.2, K.yellow], [28.8, K.navy]]) { const p = at(u, 8.5); box(p[0], p[1], 0.12, 0.12, zb, zb + 7, K.steel); box(p[0] + 0.7, p[1], 1.2, 0.06, zb + 2.6, zb + 6.8, k); } A.gateZ = zb; }
  // 公園: プール、噴水、保存されている機関車
  for (const p of A.deck || []) drape(p, K.deck, 0.12); for (const p of A.water || []) { drape(p, K.pool, 0.3); }
  if (A.fountain) { const [x, y] = A.fountain, z = gy(x, y); for (let k = 0; k < 28; k++) { const t = k / 28 * Math.PI * 2, u = (k + 1) / 28 * Math.PI * 2, P = (r, a) => [x + Math.cos(a) * r, y + Math.sin(a) * r]; quad([...P(19, t), z + 0.14], [...P(19, u), z + 0.14], [...P(8, u), z + 0.14], [...P(8, t), z + 0.14], K.paveP); quad([...P(8, t), z], [...P(8, u), z], [...P(8, u), z + 0.7], [...P(8, t), z + 0.7], K.conc); quad([...P(8, t), z + 0.7], [...P(8, u), z + 0.7], [...P(7.3, u), z + 0.7], [...P(7.3, t), z + 0.7], K.conc); tri([...P(7.3, t), z + 0.5], [...P(7.3, u), z + 0.5], [x, y, z + 0.6], K.pool); tri([...P(1.6, t), z + 0.6], [...P(1.6, u), z + 0.6], [x, y, z + 2.6], K.steel); } }
  if (A.loco) { const p = A.loco.p, a = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2], b = [(p[2][0] + p[3][0]) / 2, (p[2][1] + p[3][1]) / 2], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, L = Math.hypot(a[0] - b[0], a[1] - b[1]), rot = Math.atan2(a[1] - b[1], a[0] - b[0]), z = gy(x, y) + 0.2; box(x, y, L + 4, 3.4, z - 0.2, z + 0.15, K.conc, rot); box(x, y, L * 0.98, 2.3, z + 0.3, z + 1.2, K.dark, rot); box(x, y, L * 0.8, 2.8, z + 1.2, z + 3.5, K.brown, rot); box(x, y, L * 0.76, 2.2, z + 3.5, z + 3.9, K.dark, rot); const R = A.locoRoof; if (R?.length) { const xs = R.map(q => q[0]), ys = R.map(q => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys); box(cx, cy, w, h, z + 5.6, z + 5.9, K.steel); for (const s of [-1, 1]) for (const t of [-1, 0, 1]) box(cx + s * (w / 2 - 0.4), cy + t * (h / 2 - 0.5), 0.25, 0.25, z, z + 5.6, K.steel); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const uW = { value: 0 }, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide }); mat.onBeforeCompile = s => { s.uniforms.uW = uW; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uW;').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.94, 0.95), uW);'); };
  const deco = new THREE.Mesh(g, mat); deco.castShadow = deco.receiveShadow = true; deco.name = 'arena-around'; root.add(deco);
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(glowP.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap(q => [q[0], q[2], -q[1]])), 3)); const gm = new THREE.MeshBasicMaterial({ color: '#40586a', side: THREE.DoubleSide }), doors = new THREE.Mesh(gg, gm); root.add(doors);
  const CC = ['#e9ebee', '#c9ced4', '#3a3f47', '#8b929b', '#a7b8cc', '#7f2a2a', '#f4f4f2'], cg = new THREE.InstancedMesh(carGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.35 }), Math.max(1, cars.length)); { const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1); cars.forEach(([x, y, r, h], i) => { q.setFromAxisAngle(up, r); m.compose(new THREE.Vector3(x, gy(x, y) + 0.12, -y), q, one); cg.setMatrixAt(i, m); cg.setColorAt(i, c0.set(CC[Math.floor(h * CC.length)])); }); cg.count = cars.length; } cg.castShadow = true; cg.frustumCulled = false; root.add(cg);
  onTheme(t => { uW.value = t.model ? 0.5 : t.real ? 0 : t.bloom ? 0 : 0.62; mat.color.set(t.bloom ? '#6b7da6' : '#ffffff'); cg.material.color.set(t.bloom ? '#5a6d96' : '#ffffff'); });
  return { root, night: k => { gm.color.set('#40586a').lerp(c0.set('#ffdca0'), k); } };
}
