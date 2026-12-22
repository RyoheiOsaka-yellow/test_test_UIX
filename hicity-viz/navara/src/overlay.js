/* 自作レイヤー(ENU座標・z上向き)をまとめて1つのグループにし、Navaraのtransparentパスで描く */
import * as T from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { ZONES, ZTYPE, DAYCURVE, SERVICE, loadCurve, RIDERS } from './facts.js';

export const undelta = (a, n, k) => { const o = new Float32Array(a.length), c = [0, 0, 0]; for (let i = 0; i < a.length; i++) { const j = i % n; c[j] += a[i]; o[i] = c[j] / k; } return o; };
const mats = [], GAP = 26;           // GAP: 階を離したときの間隔[m]
const reg = (m, base) => { m.userData.base = new T.Color(base); mats.push(m); return m; };
export function setGain(k) { for (const m of mats) m.color.copy(m.userData.base).multiplyScalar(k); }
const basic = (c, op = 1, o = {}) => reg(new T.MeshBasicMaterial({ color: c, transparent: true, opacity: op, side: T.DoubleSide, depthWrite: op > .85, ...o }), c);
const line = (c, op = 1, o = {}) => reg(new T.LineBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: false, ...o }), c);
const fat = (c, w, op = 1, o = {}) => reg(new LineMaterial({ color: c, linewidth: w, transparent: true, opacity: op, depthWrite: false, ...o }), c);

const segs = pts => { const n = pts.length / 3 - 1, o = new Float32Array(Math.max(n, 0) * 6); for (let i = 0; i < n; i++) o.set(pts.subarray(i * 3, i * 3 + 6), i * 6); return o; };
const concat = as => { let n = 0; for (const a of as) n += a.length; const o = new Float32Array(n); n = 0; for (const a of as) { o.set(a, n); n += a.length; } return o; };
const thin = (arr, m) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(arr, 3)); return new T.LineSegments(g, m); };
const thick = (arr, m) => { const l = new LineSegments2(new LineSegmentsGeometry().setPositions(arr), m); l.frustumCulled = false; return l; };

export class Path {                        // 等間隔点列(線路)
  constructor(p, step) { this.p = p; this.step = step; this.n = p.length / 3; this.len = (this.n - 1) * step; }
  at(d, out = new T.Vector3()) { const f = Math.min(Math.max(d / this.step, 0), this.n - 1.001), i = f | 0, t = f - i, p = this.p, k = i * 3; return out.set(p[k] + (p[k + 3] - p[k]) * t, p[k + 1] + (p[k + 4] - p[k + 1]) * t, p[k + 2] + (p[k + 5] - p[k + 2]) * t); }
  frame(d) { const a = this.at(Math.max(d - 6, 0)), b = this.at(Math.min(d + 6, this.len - .01)), dir = b.clone().sub(a).normalize(); return { p: this.at(d), dir, left: new T.Vector3(-dir.y, dir.x, 0).normalize() }; }
}
/* 線路に沿って断面(横o0..o1, 高z0..z1)を押し出した箱 */
function sweep(path, d0, d1, o0, o1, z0, z1, step = 8) {
  const n = Math.max(1, Math.round((d1 - d0) / step)), v = [], ix = [];
  for (let i = 0; i <= n; i++) { const f = path.frame(d0 + (d1 - d0) * i / n); for (const [o, z] of [[o0, z0], [o1, z0], [o1, z1], [o0, z1]]) v.push(f.p.x + f.left.x * o, f.p.y + f.left.y * o, f.p.z + z); }
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + (k + 1) % 4; ix.push(a, b, a + 4, b, b + 4, a + 4); }
  const e = n * 4; ix.push(0, 1, 2, 0, 2, 3, e, e + 1, e + 2, e, e + 2, e + 3);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(ix); return g;
}
function sweepEdges(path, d0, d1, o0, o1, z0, z1, step = 8, ribs = 0) {
  const n = Math.max(1, Math.round((d1 - d0) / step)), o = []; let prev;
  for (let i = 0; i <= n; i++) {
    const f = path.frame(d0 + (d1 - d0) * i / n), c = [[o0, z0], [o1, z0], [o1, z1], [o0, z1]].map(([a, z]) => [f.p.x + f.left.x * a, f.p.y + f.left.y * a, f.p.z + z]);
    if (prev) for (let k = 0; k < 4; k++) o.push(...prev[k], ...c[k]);
    if (i === 0 || i === n || (ribs && i % ribs === 0)) for (let k = 0; k < 4; k++) o.push(...c[k], ...c[(k + 1) % 4]);
    prev = c;
  } return new Float32Array(o);
}
function ringTube(path, d0, d1, r, step = 6, seg = 20) {   // シールドトンネル: 輪切りリング + 縦筋
  const o = [], n = Math.round((d1 - d0) / step); let prev;
  for (let i = 0; i <= n; i++) {
    const f = path.frame(d0 + (d1 - d0) * i / n), ring = [];
    for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2; ring.push([f.p.x + f.left.x * Math.cos(a) * r, f.p.y + f.left.y * Math.cos(a) * r, f.p.z + r * .62 + Math.sin(a) * r]); }
    for (let k = 0; k < seg; k++) o.push(...ring[k], ...ring[(k + 1) % seg]);
    if (prev) for (let k = 0; k < seg; k += 4) o.push(...prev[k], ...ring[k]);
    prev = ring;
  } return new Float32Array(o);
}
const shapeOf = p => { const s = new T.Shape(); for (let i = 0; i < p.length; i += 2) i ? s.lineTo(p[i], p[i + 1]) : s.moveTo(p[i], p[i + 1]); return s; };
const slab = (p, z, h) => { const g = new T.ExtrudeGeometry(shapeOf(p), { depth: h, bevelEnabled: false }); g.translate(0, 0, z); return g; };
const outline = (p, zs) => { const o = [], n = p.length / 2; for (const z of zs) for (let i = 0; i < n; i++) { const j = (i + 1) % n; o.push(p[i * 2], p[i * 2 + 1], z, p[j * 2], p[j * 2 + 1], z); } if (zs.length > 1) for (let i = 0; i < n; i++) o.push(p[i * 2], p[i * 2 + 1], zs[0], p[i * 2], p[i * 2 + 1], zs[1]); return new Float32Array(o); };
const box = (cx, cy, z, w, l, h, a) => { const g = new T.BoxGeometry(l, w, h); g.translate(0, 0, h / 2); g.rotateZ(a); g.translate(cx, cy, z); return g; };
const boxEdges = g => { const e = new T.EdgesGeometry(g, 20); return e.attributes.position.array; };
function axisOf(p) {                      // 多角形の主軸
  let cx = 0, cy = 0, n = p.length / 2; for (let i = 0; i < n; i++) { cx += p[i * 2] / n; cy += p[i * 2 + 1] / n; }
  let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { const x = p[i * 2] - cx, y = p[i * 2 + 1] - cy; a += x * x; b += x * y; c += y * y; }
  const t = .5 * Math.atan2(2 * b, a - c), u = [Math.cos(t), Math.sin(t)]; let lo = 1e9, hi = -1e9, wl = 1e9, wh = -1e9;
  for (let i = 0; i < n; i++) { const x = p[i * 2] - cx, y = p[i * 2 + 1] - cy, s = x * u[0] + y * u[1], w = -x * u[1] + y * u[0]; lo = Math.min(lo, s); hi = Math.max(hi, s); wl = Math.min(wl, w); wh = Math.max(wh, w); }
  return { cx, cy, t, u, lo, hi, len: hi - lo, w: wh - wl };
}
/* 階の色(渋谷・新宿の駅構内図に合わせたパステル) */
export const levelColor = h => h > 13 ? '#ff9ec7' : h > 5 ? '#ffd27a' : h > -3 ? '#7ff0e0' : h > -11 ? '#8fbcff' : h > -20 ? '#b39dff' : '#d59bff';
/* 駅ごとの改札・コンコース階(公開情報にもとづく想定)。[名称, 地表からの高さ, 長さ, 幅, 軸方向ずれ, 直交ずれ, 向き補正°, 基準にするホームの番号(省略時は最長)] */
const CONC = {
  kamata: [['2F 橋上コンコース(JR改札)', 7.5, 62, 46, 10, 0, 90]],
  keikyu: [['1F 改札・コンコース', .4, 84, 24, 0, 0, 0], ['中2F 乗換通路', 6, 60, 10, 0, 0, 0]],
  tenku: [['B1F 京急改札・モノレール連絡通路', -8.5, 64, 26, -20, 0, 0], ['1F HICity口', .4, 26, 16, -20, -34, 0]],
  otorii: [['B1F 改札・コンコース', -6, 58, 20, 0, 0, 0]], kojiya: [['1F 改札', .4, 34, 20, 0, 0, 0]], anamori: [],
  t3: [['2F 京急・モノレール到着連絡', 6.5, 70, 34, 0, 0, 0], ['B1F 京急改札', -8, 70, 22, 0, 0, 0, 2], ['3F 出発ロビー連絡', 13, 40, 30, 40, 30, 0]],
  t12: [['B1F 京急改札・連絡コンコース', -10, 120, 28, 0, 0, 0]],
  omori: [['2F 橋上コンコース', 7.5, 44, 34, 20, 0, 0]],
  oimachi: [['2F JR中央改札', 7.5, 50, 40, 0, 0, 0], ['B1F りんかい線改札', -9, 60, 24, 0, 0, 0, 2], ['B2F 連絡階', -16, 60, 18, 0, 0, 0, 2]],
  omorimachi: [['1F 改札', .4, 34, 22, 0, 0, 0]], umeyashiki: [['1F 改札', .4, 34, 22, 0, 0, 0]], heiwa: [['1F 改札', .4, 40, 26, 0, 0, 0]], showa: [['1F 改札', .4, 30, 26, 0, 0, 0]],
};

export function buildOverlay(C) {
  const root = new T.Group(); root.name = 'hicity-overlay';
  const L = {}; const add = (k, ...o) => { L[k] ??= (() => { const g = new T.Group(); g.name = k; root.add(g); return g; })(); L[k].add(...o); return L[k]; };
  const labels = [];
  const order = (g, r) => g.traverse(o => { if (!o.isGroup) o.renderOrder = r; });
  const lab = (k, t, x, y, z, o = {}) => labels.push({ k, t, p: new T.Vector3(x, y, z), ...o });

  // ---- 道路(紫)・高速・滑走路・水際・区界
  const R3 = a => segs(undelta(a, 3, 5));
  const roadM = [['#a78bfa', .9], ['#8f7bea', .62], ['#6d5fc4', .34]].map(([c, o]) => line(c, o));
  C.roads.forEach((r, i) => add('roads', thin(concat(r.map(R3)), roadM[i])));
  add('roads', thin(concat(C.motorway.map(R3)), line('#e0a3ff', .85)));
  add('airport', thin(concat(C.taxi.map(R3)), line('#5b7ba6', .55)), thin(concat(C.apron.map(R3)), line('#5b7ba6', .4)));
  for (const r of C.runways) { const p = undelta(r.p, 3, 5), n = p.length / 3, path = new Path(p, 1); const o = []; for (const s of [-1, 1]) { let q; for (let i = 0; i < n; i++) { const a = Math.max(i - 1, 0) * 3, b = Math.min(i + 1, n - 1) * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], l = Math.hypot(dx, dy) || 1, v = [p[i * 3] - dy / l * r.w / 2 * s, p[i * 3 + 1] + dx / l * r.w / 2 * s, p[i * 3 + 2]]; if (q) o.push(...q, ...v); q = v; } } add('airport', thin(new Float32Array(o), line('#cfe3ff', .9))); void path; }
  add('water', thin(concat(C.water.map(R3)), line('#2f7fb8', .7)));
  add('boundary', thick(concat(C.boundary.map(R3)), fat('#6ee7ff', 1.6, .55)));

  // ---- 鉄道
  const paths = {}, stops = {};
  for (const l of C.lines) for (const d of ['dn', 'up']) {
    const P = new Path(undelta(l.d[d].p, 3, 10), l.d[d].step); paths[l.id + d] = P; stops[l.id + d] = l.d[d].s;
    add('rail', thick(segs(P.p), fat(l.c, 2.6, .95)));
    // 高架の橋脚・地下区間の破線風マーカー
    const o = []; for (let q = 0; q < P.len; q += 40) { const v = P.at(q), g = v.z - 0; o.push(v.x, v.y, g, v.x, v.y, g - 1.2); } void o;
  }
  // ---- 新空港線(赤)
  const S1 = new Path(undelta(C.shin1.p, 3, 10), C.shin1.step), S2 = new Path(undelta(C.shin2.p, 3, 10), C.shin2.step);
  paths.shin1 = S1; paths.shin2 = S2;
  const red = '#ff3b4e'; const sec = Object.fromEntries(C.shin1.sec.map(s => [s[0], s]));
  add('shin1', thick(segs(S1.p), fat(red, 5, 1)));
  add('shin1', thin(concat([sweepEdges(S1, sec['掘割'][1], sec['掘割'][2], -6, 6, -1.5, 7, 10, 1), sweepEdges(S1, sec['開削'][1], C.shin1.s[0][1] - 95, -6.2, 6.2, -1.6, 7, 10, 1)]), line('#ff6b78', .5)));
  add('shin1', thin(ringTube(S1, sec['シールド'][1], sec['シールド'][2], 5.5), line('#ff6b78', .42)));
  add('shin2', thick(segs(S2.p), fat(red, 4, .95, { dashed: true, dashSize: 26, gapSize: 16 })), thin(ringTube(S2, 0, S2.len - 260, 5.5, 14), line('#ff6b78', .2)));
  L.shin2.children[0].computeLineDistances();
  // 新駅の躯体: 都市計画素案 横断面図の寸法(蒲田 幅12〜20m・2層 / 蒲田新駅 幅11〜23m・4層, 切欠き型1面2線)
  const plate = basic('#ff8a96', .5), plate2 = basic('#ffb3ba', .28), redEdge = line('#ff9aa5', .95), white = line('#ffffff', .75), stairM = basic('#ffe08a', .75);
  const kd = C.shin1.s[0][1], ne = S1.len - 6, ns = ne - 235;
  const st1 = (g, m) => add('shinst', new T.Mesh(g, m));
  st1(sweep(S1, kd - 95, kd + 70, -3.6, 3.6, .2, 1.3), plate); st1(sweep(S1, kd - 80, kd + 60, -9, 9, 8.2, 8.7), plate2);
  add('shinst', thin(concat([sweepEdges(S1, kd - 100, kd + 75, -9.6, 9.6, -2, 16.5, 10, 2), sweepEdges(S1, kd - 95, kd + 70, -3.6, 3.6, 1.3, 1.3, 12), sweepEdges(S1, kd - 80, kd + 60, -9, 9, 8.2, 8.7, 12)]), redEdge));
  add('shinst', thin(sweepEdges(S1, kd - 95, kd + 70, -5.2, -5.2, .3, .3, 8), white), thin(sweepEdges(S1, kd - 95, kd + 70, 5.2, 5.2, .3, .3, 8), white));
  const nb = ns + 145;                      // 手前145m=8両対応ホーム(シールド内) / 奥=3両用ホームと4層の駅舎部
  st1(sweep(S1, ns, nb, -4.6, -1.2, .2, 1.3), plate); st1(sweep(S1, nb, ne - 4, -9.5, .5, .2, 1.3), plate);
  for (const [z, w] of [[7, 11], [12.6, 11], [18.4, 11]]) st1(sweep(S1, nb + 6, ne, -w, w, z, z + .5), plate2);
  add('shinst', thin(concat([sweepEdges(S1, nb, ne, -11.5, 11.5, -3, 24, 10, 2), sweepEdges(S1, ns, nb, -4.6, -1.2, 1.3, 1.3, 10), sweepEdges(S1, nb, ne - 4, -9.5, .5, 1.3, 1.3, 10), ...[7, 12.6, 18.4].map(z => sweepEdges(S1, nb + 6, ne, -11, 11, z, z + .5, 12))]), redEdge));
  const stairs = (path, d, o, z0, z1, w = 2.4, L_ = 14, dst = 'shinst') => { const f = path.frame(d), a = Math.atan2(f.dir.y, f.dir.x), n = 10; for (let i = 0; i < n; i++) { const q = -L_ / 2 + L_ * (i + .5) / n; add(dst, new T.Mesh(box(f.p.x + f.dir.x * q + f.left.x * o, f.p.y + f.dir.y * q + f.left.y * o, f.p.z + z0 + (z1 - z0) * i / n, w, L_ / n + .1, .35, a), stairM)); } };
  // 東急蒲田 2F 頭端式ホーム(OSMにホーム形状が無いため、線路位置から想定)
  for (const [id, ofs] of [['tamagawadn', [-5.2, 5.2]], ['ikegamidn', [-5.2, 5.2]]]) for (const o of ofs) { const c = levelColor(8), P = paths[id]; add('stations', new T.Mesh(sweep(P, 4, 78, o - 3, o + 3, 0, 1.1), basic(c, .55)), thin(concat([sweepEdges(P, 4, 78, o - 3, o + 3, 0, 1.1, 12), sweepEdges(P, 4, 78, o - 3, o + 3, 5.2, 5.4, 12)]), line(c, .95))); }
  { const a = paths.tamagawadn.at(40); lab('level', '東急 2F ホーム(池上線・多摩川線)', a.x, a.y, a.z + 7, { c: levelColor(8), st: 'kamata', far: 620, sub: '頭端式・配置は想定' }); }
  for (const d of [kd - 60, kd - 10, kd + 40]) stairs(S1, d, 0, 1.3, 8.2);
  for (const [d, a, b] of [[nb + 24, 1.3, 7], [nb + 40, 7.5, 12.6], [nb + 56, 13.1, 18.4], [nb + 68, 1.3, 7]]) stairs(S1, d, -4, a, b);
  // 連絡通路(白破線): 蒲田地下→JR/東急改札, 蒲田新駅→京急蒲田
  const link = (a, b) => { const l = thick(new Float32Array([...a, ...b]), fat('#7df9ff', 2.6, .95, { dashed: true, dashSize: 5, gapSize: 4 })); l.computeLineDistances(); add('shinst', l); };
  const kf = S1.at(kd), nf = S1.at(ne - 12), KS = C.stations.kamata.c, QS = C.stations.keikyu.c;
  link([kf.x, kf.y, kf.z + 8.5], [kf.x + 14, kf.y + 8, KS[2] + 1]); link([kf.x + 14, kf.y + 8, KS[2] + 1], [KS[0], KS[1], KS[2] + 7.5]);
  link([nf.x, nf.y, nf.z + 19], [nf.x + 8, nf.y + 12, QS[2] + 1]); link([nf.x + 8, nf.y + 12, QS[2] + 1], [QS[0], QS[1], QS[2] + 1]);
  lab('shin', '蒲田駅 地下ホーム|多摩川線・新空港線(計画)', kf.x, kf.y, kf.z + 17, { c: red, go: 'shin-kamata', far: 5200 });
  lab('shin', '蒲田新駅(仮称)|1面2線 切欠き型(計画)', S1.at((ns + ne) / 2).x, S1.at((ns + ne) / 2).y, nf.z + 25, { c: red, go: 'shin-new', far: 5200 });
  { const m = S1.at(sec['掘割'][1] + 60); lab('shin', '地下化の坑口(計画)', m.x, m.y, m.z + 6, { c: red, far: 1600 }); const q = S2.at(S2.len * .45); lab('shin', '第2期(構想・線形は想定)', q.x, q.y, q.z + 12, { c: red, far: 5000 }); const e = S2.at(S2.len - 5); lab('shin', '京急空港線へ合流(構想)', e.x, e.y, e.z + 14, { c: red, far: 1800 }); }

  // ---- 駅(ホームはOSMの実形状)
  for (const [key, s] of Object.entries(C.stations)) {
    const g = new T.Group(); g.name = 'st-' + key; add('stations', g); const [cx, cy, cz] = s.c; const ed = [], ax = [];
    for (const p of s.pf) {
      const q = undelta(p.p, 2, 100), c = levelColor(p.h), a = axisOf(q); ax.push({ ...a, z: p.z, h: p.h });
      g.add(new T.Mesh(slab(q, p.z - 1.1, 1.1), basic(c, .62)), thin(outline(q, [p.z - 1.1, p.z]), line(c, 1)));
      if (p.h > -5) { const r = slab(q, p.z + 4.2, .18); g.add(new T.Mesh(r, basic('#ffffff', .08))); ed.push(outline(q, [p.z + 4.2])); for (let d = a.lo + 6; d < a.hi - 4; d += 12) ed.push(new Float32Array([a.cx + a.u[0] * d, a.cy + a.u[1] * d, p.z, a.cx + a.u[0] * d, a.cy + a.u[1] * d, p.z + 4.2])); }
      lab('level', p.n, a.cx + a.u[0] * a.len * .3, a.cy + a.u[1] * a.len * .3, p.z + 3, { c, st: key, far: 620, sub: (p.h < 0 ? '地下' : '地上') + ' 約' + Math.abs(Math.round(p.h)) + 'm' });
    }
    const mL = ax.reduce((a, b) => b.len > a.len ? b : a), cc = [];
    for (const [n, h, l, w, da, dw, rot = 0, ai] of CONC[key] ?? []) {
      const m0 = ax[ai] ?? mL, x = m0.cx + m0.u[0] * da - m0.u[1] * dw, y = m0.cy + m0.u[1] * da + m0.u[0] * dw, z = cz + h, c = levelColor(h), b = box(x, y, z - .5, w, l, .5, m0.t + rot * Math.PI / 180);
      g.add(new T.Mesh(b, basic(c, .3)), thin(boxEdges(b), line(c, .95))); cc.push({ x, y, z, l, w });
      const gt = m0.t + rot * Math.PI / 180; for (let i = -2; i <= 2; i++) g.add(new T.Mesh(box(x + Math.cos(gt) * i * 1.8, y + Math.sin(gt) * i * 1.8, z, 2.2, .35, 1.1, gt), basic('#ffffff', .8)));   // 改札機
      lab('level', n, x, y, z + 2.4, { c, st: key, far: 620, sub: '位置・大きさは想定' });
    }
    for (const a of ax) {                   // ホーム⇔コンコースの階段(想定)
      const nr = cc.filter(c => Math.hypot(c.x - a.cx, c.y - a.cy) < a.len / 2 + 40), t = nr.length ? nr.reduce((p, q) => Math.abs(q.z - a.z) < Math.abs(p.z - a.z) ? q : p) : null; if (!t || Math.abs(t.z - a.z) < 2) continue;
      for (const f of [-.22, .22]) { const n = 9, len = Math.min(16, a.len * .2), s0 = f * a.len, px = a.cx + a.u[0] * s0, py = a.cy + a.u[1] * s0; for (let i = 0; i < n; i++) { const q = (i + .5) / n * len * Math.sign(-f); g.add(new T.Mesh(box(px + a.u[0] * q, py + a.u[1] * q, a.z + (t.z - a.z) * (i / n), 2.2, len / n + .15, .3, a.t), stairM)); } const e = [px + a.u[0] * len * Math.sign(-f), py + a.u[1] * len * Math.sign(-f), t.z]; ed.push(new Float32Array([...e, t.x + (e[0] - t.x) * .3, t.y + (e[1] - t.y) * .3, t.z])); }
    }
    for (const b of s.bl) ed.push(outline(undelta(b, 2, 100), [cz + .3]));
    for (const [n, x, y, z] of s.ent) { const t = cc.length ? cc.reduce((p, q) => Math.abs(q.z - z) < Math.abs(p.z - z) ? q : p) : null; const b = box(x, y, z, 3, 4, 2.6, mL.t); g.add(new T.Mesh(b, basic('#7df9ff', .35)), thin(boxEdges(b), line('#7df9ff', .9))); if (t && Math.hypot(t.x - x, t.y - y) < 260) { const l = thick(new Float32Array([x, y, z + .5, t.x, t.y, t.z + .5]), fat('#7df9ff', 1.6, .55, { dashed: true, dashSize: 4, gapSize: 4 })); l.computeLineDistances(); g.add(l); } if (s.ent.length < 9) lab('level', n === '出入口' ? '出入口' : n.length < 4 ? n + '出口' : n, x, y, z + 4, { c: '#7df9ff', st: key, far: 420 }); }
    if (ed.length) g.add(thin(concat(ed), line('#dfe9ff', .4)));
    lab('station', s.n, cx, cy, cz + Math.max(...s.pf.map(p => p.h), 2) + 13, { c: '#ffffff', go: key, far: 9000, big: ['kamata', 'keikyu', 'tenku', 't3', 't12', 'omori', 'oimachi', 'otorii'].includes(key) });
  }
  const named = new Set(Object.values(C.stations).map(s => s.n)); named.add('羽田空港第1ターミナル'); named.add('羽田空港第2ターミナル');
  for (const [n, p] of Object.entries(C.stops)) if (!named.has(n)) lab('stop', n, p[0], p[1], p[2] + 12, { c: '#b9c6dd', far: 3600, xyz: p });

  // ---- バス
  for (const b of C.bus) { add('bus', thick(concat(b.p.map(R3)), fat('#6ee7a0', 2, .75))); }
  { const p = []; for (const b of C.bus) for (const s of b.s) p.push(s[1], s[2], s[3] + 3); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); add('bus', new T.Points(g, reg(new T.PointsMaterial({ color: '#b6ffd0', size: 5, sizeAttenuation: false, transparent: true, depthWrite: false }), '#b6ffd0'))); }

  // ---- HICity: ゾーン
  const zoneMesh = {}; const zoneC = {};
  for (const [k, z] of Object.entries(C.zones)) {
    const q = undelta(z.p, 2, 100), c = ZTYPE[ZONES[k].t], a = axisOf(q); zoneC[k] = { a, q, h: z.h };
    const m = new T.Mesh(slab(q, 0, 1), basic(c, .34)), e = thin(outline(q, [0, 1]), line(c, 1)); m.position.z = e.position.z = z.h + .8; zoneMesh[k] = [m, e]; add('zones', m, e);
    lab('zone', `ゾーン${k}`, a.cx, a.cy, z.h + 6, { c, zone: k, far: 1500 });
  }
  const setZones = month => { const mx = 30400; for (const [k, [m, e]] of Object.entries(zoneMesh)) { const v = month < 0 ? ZONES[k].v / 12 : ZONES[k].m[month], h = 2 + v / mx * 60; m.scale.z = e.scale.z = h; const l = labels.find(l => l.zone === k); l.p.z = C.zones[k].h + h + 6; l.sub = `${ZONES[k].f}`; l.val = (month < 0 ? ZONES[k].v : v).toLocaleString() + '人'; } };
  setZones(-1);

  // ---- HICity: IFC図面(フロア別)
  const FL = [['Fndn', '基礎'], ['1FL', '1F'], ['2FL', '2F'], ['3FL', '3F'], ['RFL', 'RF']], FC = { '1FL': '#7ff0e0', '2FL': '#ffd27a', '3FL': '#ff9ec7', RFL: '#c3b1ff', Fndn: '#7f93b5' };
  const floors = {};
  FL.forEach(([id], fi) => {
    const g = new T.Group(); g.name = id; add('plans', g); floors[id] = g; g.userData.fi = fi; const c = FC[id], wall = [], glass = [], stair = []; const slabs = [];
    for (const b of C.plans) for (const s of b.st) if (s.n === id) {
      for (const p of s.slab) { const q = undelta(p, 2, 100); try { slabs.push(slab(q, s.z - .3, .3)); } catch { /* 退化多角形は飛ばす */ } wall.push(outline(q, [s.z])); }
      for (const p of s.wall) wall.push(outline(undelta(p, 2, 100), [s.z, s.z + 3.2])); for (const p of s.glass) glass.push(outline(undelta(p, 2, 100), [s.z, s.z + 3.2])); for (const p of s.stair) { stair.push(outline(undelta(p, 2, 100), [s.z, s.z + 1.2])); }
    }
    if (slabs.length) { const m = basic(c, .06); for (const q of slabs) g.add(new T.Mesh(q, m)); }
    if (wall.length) g.add(thin(concat(wall), line(c, .42))); if (glass.length) g.add(thin(concat(glass), line('#9be7ff', .5))); if (stair.length) g.add(thin(concat(stair), line('#ffe08a', 1)));
  });
  // ---- 人流ヒート(K-field 2020)
  const kf0 = C.kf, W = (x, y) => [kf0.o[0] + kf0.x[0] * x + kf0.y[0] * y, kf0.o[1] + kf0.x[1] * x + kf0.y[1] * y];
  const FMAP = { '-1': 'Fndn', 0: '1FL', 1: '2FL', 2: '3FL', 3: 'RFL' }, ramp = ['#1b3a6b', '#1f7a8c', '#34d399', '#fde047', '#fb923c', '#ef4444'].map(c => new T.Color(c));
  const rampAt = (t, o) => { const f = Math.min(Math.max(t, 0), .9999) * (ramp.length - 1), i = f | 0; return o.copy(ramp[i]).lerp(ramp[i + 1], f - i); };
  const heatG = {}, quad = new T.PlaneGeometry(1.9, 1.9), ang = Math.atan2(kf0.x[1], kf0.x[0]);
  const setHeat = groups => {
    for (const [f, by] of Object.entries(C.heat.heat)) {
      const cell = new Map(); for (const g of groups) for (const [x, y, v] of by[g] ?? []) { const k = x + ',' + y; cell.set(k, (cell.get(k) ?? 0) + v); }
      let m = heatG[f]; if (!m) { const n = Object.values(by).reduce((a, b) => a + b.length, 0); m = heatG[f] = new T.InstancedMesh(quad, basic('#ffffff', .55, { depthWrite: false }), n); m.frustumCulled = false; const g = new T.Group(); g.userData.fl = FMAP[f]; g.add(m); add('heat', g); m.setColorAt(0, new T.Color()); }
      const vs = [...cell.values()].sort((a, b) => a - b), p95 = vs[Math.floor(vs.length * .97)] || 1, M = new T.Matrix4(), c = new T.Color(), q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), ang), one = new T.Vector3(1, 1, 1); let i = 0;
      for (const [k, v] of cell) { const [x, y] = k.split(',').map(Number), w = W((x + .5) * C.heat.cell, (y + .5) * C.heat.cell); m.setMatrixAt(i, M.compose(new T.Vector3(w[0], w[1], C.heat.floors[f].z + .25), q, one)); m.setColorAt(i++, rampAt(Math.log1p(v) / Math.log1p(p95), c)); }
      m.count = i; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    }
  };
  // ---- 人の動き(実測リプレイ)
  const PC = { v: '#ffb347', s: '#58d0ff', r: '#7dff9b', m: '#ff7bd5' }, days = {};
  for (const [d, ts] of Object.entries(C.traj)) days[d] = ts.map(([g, n, a]) => { const m = a.length / 4, o = new Int32Array(a.length), c = [0, 0, 0, 0]; for (let k = 0; k < 4; k++) for (let i = 0; i < m; i++) { c[k] += a[k * m + i]; o[k * m + i] = c[k]; } return { g, n, m, o, i: 0 }; });
  const NP = 90, TR = 26, pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(new Float32Array(NP * 3), 3)); pg.setAttribute('color', new T.BufferAttribute(new Float32Array(NP * 3), 3));
  const disc = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.42, '#fff'); g.addColorStop(.55, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
  const pts = new T.Points(pg, reg(new T.PointsMaterial({ color: '#fff', size: 15, map: disc, vertexColors: true, sizeAttenuation: false, transparent: true, depthWrite: false }), '#ffffff')); pts.frustumCulled = false;
  const tg = new T.BufferGeometry(); tg.setAttribute('position', new T.BufferAttribute(new Float32Array(NP * TR * 6), 3)); tg.setAttribute('color', new T.BufferAttribute(new Float32Array(NP * TR * 6), 3)); const trail = new T.LineSegments(tg, line('#ffffff', .95, { vertexColors: true, blending: T.AdditiveBlending })); trail.frustumCulled = false;
  add('people', pts, trail);
  const floorZ = { '-1': -2.6, 0: .15, 1: 5.95, 2: 11.45, 3: 15.95 }, tmpC = new T.Color(); let explode = 0;
  const fz = f => (floorZ[f] ?? 0) + explode * (f + 1) * GAP;
  function setPeople(day, sec, groups) {
    const P = pg.attributes.position.array, K = pg.attributes.color.array, TP = tg.attributes.position.array, TK = tg.attributes.color.array; let n = 0, s = 0; const cnt = { v: 0, s: 0, r: 0, m: 0 };
    const at = (t, sec, out) => { const { o, m } = t; let a = 0, b = m - 1; if (sec < o[0] || sec > o[m - 1] + 90) return false; while (a < b) { const c = (a + b + 1) >> 1; if (o[c] <= sec) a = c; else b = c - 1; } const i = a, j = Math.min(a + 1, m - 1), dt = o[j] - o[i]; if (dt > 600 && sec - o[i] > 300) return false; const f = dt > 0 ? Math.min((sec - o[i]) / dt, 1) : 0, x = (o[m + i] + (o[m + j] - o[m + i]) * f) / 10, y = (o[2 * m + i] + (o[2 * m + j] - o[2 * m + i]) * f) / 10, w = W(x, y); out[0] = w[0]; out[1] = w[1]; out[2] = fz(o[3 * m + i]) + 1.1; return true; };
    const a = [0, 0, 0], b = [0, 0, 0];
    for (const t of days[day] ?? []) {
      if (!groups.includes(t.g) || n >= NP || !at(t, sec, a)) continue; cnt[t.g]++; tmpC.set(PC[t.g]); P.set(a, n * 3); K.set([tmpC.r, tmpC.g, tmpC.b], n * 3); n++;
      let pv = [...a]; for (let k = 1; k < TR; k++) { if (!at(t, sec - k * 25, b)) break; if (Math.hypot(b[0] - pv[0], b[1] - pv[1]) < 60) { const f0 = 1 - (k - 1) / TR, f1 = 1 - k / TR; TP.set(pv, s * 6); TP.set(b, s * 6 + 3); TK.set([tmpC.r * f0, tmpC.g * f0, tmpC.b * f0, tmpC.r * f1, tmpC.g * f1, tmpC.b * f1], s * 6); s++; } pv = [...b]; }
    }
    pg.setDrawRange(0, n); tg.setDrawRange(0, s * 2); pg.attributes.position.needsUpdate = pg.attributes.color.needsUpdate = tg.attributes.position.needsUpdate = tg.attributes.color.needsUpdate = true; return cnt;
  }
  // ---- 2026年の在館者(推計): 令和7年度の公表来訪者数×ゾーン比率×在館カーブ
  const NC = 900, cg = new T.BufferGeometry(); cg.setAttribute('position', new T.BufferAttribute(new Float32Array(NC * 3), 3)); cg.setAttribute('color', new T.BufferAttribute(new Float32Array(NC * 3), 3)); const crowd = new T.Points(cg, reg(new T.PointsMaterial({ color: '#fff', size: 7, map: disc, vertexColors: true, sizeAttenuation: false, transparent: true, depthWrite: false }), '#ffffff')); crowd.frustumCulled = false; add('crowd', crowd);
  const inside = (q, x, y) => { let r = false; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if ((q[i + 1] > y) !== (q[j + 1] > y) && x < (q[j] - q[i]) * (y - q[i + 1]) / (q[j + 1] - q[i + 1]) + q[i]) r = !r; return r; };
  const tot = Object.values(ZONES).reduce((a, z) => a + z.v, 0), spots = {}; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [k, z] of Object.entries(zoneC)) { const s = spots[k] = []; const r = z.a.len / 2 + 5; while (s.length < 400) { const x = z.a.cx + (rnd() - .5) * 2 * r, y = z.a.cy + (rnd() - .5) * 2 * r; if (inside(z.q, x, y)) s.push([x, y, Math.min(Math.floor(rnd() * 3), 2), rnd() * 6.28, .4 + rnd()]); } }
  function crowdAt(hour, perYear, STAY = 2) { const o = {}; let sum = 0; const i = Math.floor(hour) % 24, f = hour - Math.floor(hour); for (const [k, z] of Object.entries(ZONES)) { const c = DAYCURVE[z.t], S = c.reduce((a, b) => a + b, 0), v = (c[i] * (1 - f) + c[(i + 1) % 24] * f) / S; o[k] = perYear / 365 * z.v / tot * STAY * v; sum += o[k]; } o.sum = sum; return o; }
  function setCrowd(hour, perYear, t) { const r = crowdAt(hour, perYear), P = cg.attributes.position.array, K = cg.attributes.color.array; let n = 0; for (const k of Object.keys(ZONES)) { const m = Math.min(Math.round(r[k] / 5), 400); tmpC.set(ZTYPE[ZONES[k].t]); for (let i = 0; i < m && n < NC; i++) { const s = spots[k][i]; P.set([s[0] + Math.cos(t * .12 * s[4] + s[3]) * 2.2, s[1] + Math.sin(t * .1 * s[4] + s[3]) * 2.2, fz(s[2]) + 1.1], n * 3); K.set([tmpC.r, tmpC.g, tmpC.b], n * 3); n++; } } cg.setDrawRange(0, n); cg.attributes.position.needsUpdate = cg.attributes.color.needsUpdate = true; return r; }

  // ---- まちの推計滞在人口(125mメッシュ)
  const M = C.mesh, mm = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1).translate(0, 0, .5), basic('#ffffff', .6), M.c.length); mm.frustumCulled = false; mm.setColorAt(0, new T.Color()); add('mesh', mm);
  const wk = [.03, .02, .02, .02, .03, .06, .15, .4, .75, .95, 1, 1, .97, 1, 1, .98, .93, .8, .6, .42, .3, .2, .12, .06], hm = [1, 1, 1, 1, 1, .98, .9, .74, .58, .48, .44, .43, .43, .42, .42, .44, .5, .6, .7, .79, .86, .92, .96, .99], lerpH = (a, h) => { const i = Math.floor(h) % 24, f = h - Math.floor(h); return a[i] * (1 - f) + a[(i + 1) % 24] * f; };
  function setMesh(h) { const a = lerpH(hm, h), b = lerpH(wk, h), X = new T.Matrix4(), c = new T.Color(); let sum = 0; M.c.forEach((q, i) => { const v = q[3] * a + q[4] * b; sum += v; const z = Math.max(v * .085, .5); X.makeScale(M.cell * .86, M.cell * .86, z).setPosition((q[0] + .5) * M.cell, (q[1] + .5) * M.cell, q[2]); mm.setMatrixAt(i, X); mm.setColorAt(i, rampAt(Math.pow(v / 1500, .6), c)); }); mm.instanceMatrix.needsUpdate = true; mm.instanceColor.needsUpdate = true; return sum; }

  // ---- 乗降人員の円柱
  for (const [n, ls] of RIDERS) { const p = C.stops[n]; if (!p) continue; let z = p[2] + 18; const x = p[0] + 30, y = p[1] + 30; ls.forEach(([ln, v, , k], i) => { const h = v * k / 1600, c = ['#4fc3f7', '#ff9ecf', '#c77dff'][i], g = new T.CylinderGeometry(16, 16, h, 28); g.rotateX(Math.PI / 2); g.translate(x, y, z + h / 2); add('riders', new T.Mesh(g, basic(c, .5)), thin(boxEdges(new T.CylinderGeometry(16, 16, h, 12).rotateX(Math.PI / 2).translate(x, y, z + h / 2)), line(c, .8))); z += h; }); lab('riders', n, x, y, z + 6, { c: '#ffffff', far: 12000, val: ls.map(l => `${l[0]} ${l[1].toLocaleString()}人(${l[2]})`).join('|') }); }

  // ---- 電車
  const car = new T.BoxGeometry(18.6, 2.9, 3.1).translate(0, 0, 1.7), trains = [];
  const mkTrain = (id, path, st, c, cars, layer) => { const n = 46, body = new T.InstancedMesh(car, basic(c, .96), n * cars); body.frustumCulled = false; const eg = new T.EdgesGeometry(car); void eg; add(layer, body); const T_ = []; let t = 0, prev = 0; const v = (SERVICE[id]?.[1] ?? 40) / 3.6 * 1.35; for (const [nm, d] of st) { t += Math.max(d - prev, 0) / v + (T_.length ? 12 : 0); T_.push([t, d, nm]); t += 25; T_.push([t, d, nm]); prev = d; } t += Math.max(path.len - prev, 0) / v; T_.push([t, path.len, '']); trains.push({ id, path, T_, dur: t, body, cars, layer }); };
  for (const l of C.lines) for (const d of ['dn', 'up']) mkTrain(l.id, paths[l.id + d], stops[l.id + d], '#' + new T.Color(l.c).lerp(new T.Color('#fff'), .35).getHexString(), SERVICE[l.id][2], 'trains');
  mkTrain('shin', S1, [[C.shin1.s[0][0], C.shin1.s[0][1]], [C.shin1.s[1][0], S1.len - 70]], '#ff8f9a', 3, 'shintrain');
  const m4 = new T.Matrix4(), vx = new T.Vector3(), vy = new T.Vector3(), vz = new T.Vector3(), pa = new T.Vector3(), pb = new T.Vector3();
  function setTrains(sec, hour) {
    let n = 0; const f = loadCurve(hour);
    for (const t of trains) {
      const hw = 3600 / ((SERVICE[t.id]?.[0] ?? 10) * Math.max(f, .01)); let k = 0;
      if (f > 0 && t.body.parent.visible) for (let s = sec % hw; s < t.dur; s += hw) {
        let a = [0, 0], d = 0; for (const q of t.T_) { if (s < q[0]) { const u = (s - a[0]) / Math.max(q[0] - a[0], .01), e = q[1] === a[1] ? 0 : u * u * (3 - 2 * u); d = a[1] + (q[1] - a[1]) * (.35 * u + .65 * e); break; } a = q; d = q[1]; }
        n++; for (let c = 0; c < t.cars && k < t.body.instanceMatrix.count; c++) { const m = d + (t.cars / 2 - c - .5) * 20; if (m < 8 || m > t.path.len - 8) continue; t.path.at(m - 6, pa); t.path.at(m + 6, pb); vx.subVectors(pb, pa).normalize(); vy.set(-vx.y, vx.x, 0).normalize(); vz.crossVectors(vx, vy); m4.makeBasis(vx, vy, vz).setPosition((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, (pa.z + pb.z) / 2); t.body.setMatrixAt(k++, m4); }
      }
      t.body.count = k; t.body.instanceMatrix.needsUpdate = true;
    } return n;
  }

  // ---- 描画順。10番で深度を消し、それ以降(地下・構内)は建物や地面に隠されず、互いの前後だけ正しく描く
  const clear = new T.Mesh(new T.PlaneGeometry(.001, .001), new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })); clear.frustumCulled = false; clear.renderOrder = 10; clear.onBeforeRender = r => r.clearDepth(); root.add(clear);
  setHeat(['visitor', 'staff', 'robot', 'mobility']);
  for (const k of Object.keys(L)) order(L[k], 3);
  for (const k of ['shin1', 'shin2', 'shinst', 'shintrain', 'plans']) order(L[k], 12); for (const k of ['heat', 'people', 'crowd']) order(L[k], 14); order(L.riders, 5); order(L.zones, 5);
  function setXray(on) { const r = on ? 12 : 3; order(L.stations, r); order(L.rail, r); order(L.trains, r + 1); }
  function setExplode(v) { explode = v; for (const g of Object.values(floors)) g.position.z = v * g.userData.fi * GAP; for (const g of L.heat?.children ?? []) g.position.z = v * floors[g.userData.fl].userData.fi * GAP; }
  setMesh(12);
  return { root, L, labels, paths, floors, heatG, setHeat, setPeople, setCrowd, crowdAt, setMesh, setTrains, setZones, setXray, setExplode, mats, PC };
}
