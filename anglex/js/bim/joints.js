// 接合（A部材とB部材を繋ぐ）: 接触検出 → 溶接ビード / ボルト（両部材に穴）/ Uボルト を生成。日本語指示文のパーサ付き
import * as THREE from 'three';
import { parseSpec, decompose, sectionBox } from '../geo/profiles.js';
import { boltDims } from '../geo/fasteners.js';
import { place, DIR } from './families.js';
import { solidsOf, overlapOf, facingFaces, cylinder } from './solid.js';

const V = a => new THREE.Vector3(...a);
export function instMatrix(inst) { const m = new THREE.Matrix4(); const e = new THREE.Euler(...(inst.rot || [0, 0, 0])); m.makeRotationFromEuler(e); m.setPosition(new THREE.Vector3(...inst.pos)); return m; }
function partMatrix(pt) { const [x, y, z] = pt.pl.basis; const m = new THREE.Matrix4().makeBasis(V(x), V(y), V(z)); m.setPosition(V(pt.pl.pos)); return m; }
// 部材の各板 → ワールド AABB（インスタンス変換込み）と板情報
// frame を渡すと、その座標（例: 回した金具の座標）で外形を測る。斜めに置いた金具をワールドの外形で測ると、箱が大きくなり、溶接の線が部材から離れる
export function plateBoxes(model, inst, frame = null) {
  const fam = model.familyOf(inst); const p = model.resolved(inst); const parts = fam.parts(p, { inst, model }); const M = instMatrix(inst); if (frame) M.premultiply(frame.clone().invert()); const out = [];
  parts.forEach((pt, pi) => { if (!['member', 'plate', 'pipe'].includes(pt.kind) || pt.ref) return; const sp = parseSpec(pt.spec); if (!sp) return; const PM = partMatrix(pt).premultiply(M);
    if (sp.kind === 'PIPE' || sp.kind === 'RB') { const r = (sp.od || sp.d) / 2; const box = new THREE.Box3(); for (const c of [[-r, -r, 0], [r, r, 0], [-r, -r, pt.length], [r, r, pt.length]]) box.expandByPoint(V(c).applyMatrix4(PM)); out.push({ inst, part: pt, partIndex: pi, plate: null, box, PM, isPipe: true, r }); return; }
    for (const pl of decompose(sp, pt.length)) { const box = new THREE.Box3(); const PLM = pl.M.clone().premultiply(PM); for (const c of [[0, 0, 0], [pl.w, 0, 0], [0, pl.h, 0], [pl.w, pl.h, 0], [0, 0, pl.t], [pl.w, 0, pl.t], [0, pl.h, pl.t], [pl.w, pl.h, pl.t]]) box.expandByPoint(V(c).applyMatrix4(PLM)); out.push({ inst, part: pt, partIndex: pi, plate: pl, box, PM, PLM, thick: pl.t, rough: !squared(PLM) || !!pt.cuts }); } }); // rough: 外形の箱が形そのものではない（斜めの板、端を斜めに切った板）
  return out;
}
// 部材ごとの立体（ワールド座標）。parts を渡すと、その部品（足した加工・長さの修正・つなぎ目の処理が入ったもの）で測る
export function instSolids(model, inst, parts = null) {
  const list = parts || model.familyOf(inst).parts(model.resolved(inst), { inst, model }); const M = instMatrix(inst); const out = []; const box = new THREE.Box3();
  list.forEach((pt, partIndex) => { if (!['member', 'plate', 'pipe'].includes(pt.kind) || pt.ref || !pt.pl) return; for (const s of solidsOf(pt, partMatrix(pt).premultiply(M))) { s.inst = inst; s.partIndex = partIndex; out.push(s); box.union(s.box); } }); out.box = box; return out;
}
// 当たり: 接合していない金具どうしで、部材が 1.5 mm より深く重なっている所。部材の組ごとに 1 件（L 形鋼の 2 枚の脚などはまとめる）
export function clashesOf(model, partsOf = null) {
  const S = model.instances.map(i => { let parts = null; try { parts = partsOf ? partsOf(i) : null; } catch { } return instSolids(model, i, parts); }); const out = []; const joined = new Set(model.joints.flatMap(j => [j.a + '|' + j.b, j.b + '|' + j.a]));
  for (let i = 0; i < S.length; i++) for (let k = i + 1; k < S.length; k++) { const A = S[i], B = S[k], ia = model.instances[i], ib = model.instances[k]; if (joined.has(ia.id + '|' + ib.id) || !A.box.intersectsBox(B.box)) continue; const by = new Map();
    for (const a of A) { if (!a.box.intersectsBox(B.box)) continue; for (const b of B) { const o = overlapOf(a, b); if (!o) continue; const key = a.partIndex + '|' + b.partIndex; const c = new THREE.Vector3(...o.c); const e = by.get(key); if (!e) by.set(key, { a: ia, b: ib, pa: a.part.name || a.part.spec, pb: b.part.name || b.part.spec, vol: o.vol, depth: o.depth, c }); else { e.c.multiplyScalar(e.vol).addScaledVector(c, o.vol).divideScalar(e.vol + o.vol); e.vol += o.vol; e.depth = Math.max(e.depth, o.depth); } } }
    out.push(...by.values()); }
  return out;
}
// すき間: 2 つの金具の、向かい合う平行な面のいちばん近い組。n = A から B への向き
export function nearestGap(SA, SB, { lo = 0.5, hi = 60, minW = 5 } = {}) {
  if (!SA.box.clone().expandByScalar(hi + 1).intersectsBox(SB.box)) return null; let best = null; for (const a of SA) for (const b of SB) for (const f of facingFaces(a, b, { lo, hi: best ? Math.min(hi, best.gap) : hi, minW })) if (f.gap > lo && (!best || f.gap < best.gap - 1e-6)) best = { gap: f.gap, n: f.n, a, b }; return best;
}
// 2つの AABB の接触（面同士が tol 以内で平行接触し、重なり面積あり）
function contact(a, b, tol = 1.5) {
  for (const ax of ['x', 'y', 'z']) { const others = ['x', 'y', 'z'].filter(k => k !== ax); const overlap = others.every(k => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > 2);
    if (!overlap) continue; if (Math.abs(a.max[ax] - b.min[ax]) <= tol) return { axis: ax, plane: (a.max[ax] + b.min[ax]) / 2, aSide: 1, others }; if (Math.abs(b.max[ax] - a.min[ax]) <= tol) return { axis: ax, plane: (b.max[ax] + a.min[ax]) / 2, aSide: -1, others }; }
  return null;
}
function rectOverlap(a, b, ks) { return { min: { [ks[0]]: Math.max(a.min[ks[0]], b.min[ks[0]]), [ks[1]]: Math.max(a.min[ks[1]], b.min[ks[1]]) }, max: { [ks[0]]: Math.min(a.max[ks[0]], b.max[ks[0]]), [ks[1]]: Math.min(a.max[ks[1]], b.max[ks[1]]) } }; }
const unit = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
function pt3(axis, plane, ks, u, v) { const o = { x: 0, y: 0, z: 0 }; o[axis] = plane; o[ks[0]] = u; o[ks[1]] = v; return [o.x, o.y, o.z]; }

// 接触候補の検出: instA の板 と instB の板
// 2 つの向きが 90° 単位でそろっているか（そろっていれば、外形の箱が形そのものになる）
const squared = M => { const e = M.elements; return [0, 1, 2].every(c => [0, 1, 2].filter(r => Math.abs(e[c * 4 + r]) > 1e-3).length === 1); };
// 戻り値の各接触は frame の座標（frame が null ならワールド）。poly: 重なりが長方形でないときの輪郭。skew: 平らな面どうしでは当たっていない（角や縁だけの当たり。外形の箱で測るので、溶接の線は目安）
function exactContacts(model, instA, instB) {
  const A = instSolids(model, instA), B = instSolids(model, instB); if (!A.box.clone().expandByScalar(3).intersectsBox(B.box)) return []; let best = null;
  for (const a of A) for (const b of B) for (const f of facingFaces(a, b)) if (!best || f.area > best.f.area + 0.5) best = { a, b, f }; if (!best) return [];
  const { a, b, f } = best; const F = new THREE.Matrix4().makeBasis(V(f.u), V(f.v), V(f.n)); const pick = (inst, s) => plateBoxes(model, inst, F).filter(q => q.partIndex === s.partIndex)[s.index]; const pa = pick(instA, a), pb = pick(instB, b); if (!pa || !pb) return [];
  const uv = f.pts.map(p => [0, 1].map(i => p[0] * (i ? f.v : f.u)[0] + p[1] * (i ? f.v : f.u)[1] + p[2] * (i ? f.v : f.u)[2])); let s2 = 0; uv.forEach((p, i) => { const q = uv[(i + 1) % uv.length]; s2 += p[0] * q[1] - q[0] * p[1]; }); if (s2 < 0) uv.reverse(); const us = uv.map(p => p[0]), vs = uv.map(p => p[1]); const rect = { min: { x: Math.min(...us), y: Math.min(...vs) }, max: { x: Math.max(...us), y: Math.max(...vs) } };
  return [{ a: pa, b: pb, axis: 'z', plane: f.d, aSide: 1, others: ['x', 'y'], rect, w: rect.max.x - rect.min.x, h: rect.max.y - rect.min.y, area: f.area, frame: F, skew: false, exact: true, poly: f.area > f.box * 0.995 ? null : uv }];
}
export function detectContacts(model, instA, instB) {
  const inFrame = (frame, skew) => { const A = plateBoxes(model, instA, frame), B = plateBoxes(model, instB, frame); const res = [];
    for (const a of A) for (const b of B) { const c = contact(a.box, b.box); if (!c) continue; const r = rectOverlap(a.box, b.box, c.others); const w = r.max[c.others[0]] - r.min[c.others[0]], h = r.max[c.others[1]] - r.min[c.others[1]]; if (w < 2 || h < 2) continue; res.push({ a, b, ...c, rect: r, w, h, area: w * h, frame, skew }); }
    res.sort((x, y) => y.area - x.area); return res; };
  const MA = instMatrix(instA), MB = instMatrix(instB); const oa = squared(MA), ob = squared(MB); const same = oa && ob ? inFrame(null, false) : squared(MA.clone().invert().multiply(MB)) ? inFrame(MA, false) : null;
  if (same) { const sure = same.filter(c => !c.a.rough && !c.b.rough); if (sure.length && sure[0] === same[0]) return same; const ex = exactContacts(model, instA, instB); if (ex.length && !(sure[0]?.area > ex[0].area)) return ex; return sure.length ? sure : same.map(c => ({ ...c, skew: true })); } // 斜材や斜めに切った端は、箱ではなく実際の面で見る
  const ex = exactContacts(model, instA, instB); if (ex.length) return ex; // 斜めに置いた金具: 向かい合う面の重なりを、実際の形で測る
  const ra = inFrame(oa ? null : MA, true), rb = inFrame(ob ? null : MB, true); if (!ra.length || !rb.length) return ra.length ? ra : rb; return ra[0].area <= rb[0].area ? ra : rb; // 斜めどうし: 箱がふくらまない方（当たりが小さく出る方）を採る
}
const turn = (F, v) => { const q = V(v).transformDirection(F); return [q.x, q.y, q.z]; }, move = (F, v) => { const q = V(v).applyMatrix4(F); return [q.x, q.y, q.z]; };
// frame の座標で作った部品（溶接・ボルト）を、ワールドの座標へ直す
const toWorld = (F, parts) => (!F ? parts : parts.map(p => ({ ...p, ...(p.from ? { from: move(F, p.from), to: move(F, p.to), n1: turn(F, p.n1), n2: turn(F, p.n2) } : {}), ...(p.pl ? { pl: { pos: move(F, p.pl.pos), basis: p.pl.basis.map(b => turn(F, b)) } } : {}) })));
// 隅肉溶接 parts を生成（接触矩形の外周。 A が B の面に乗る T 継手を想定: ビードは A の側面と B の面の隅）
export function weldPartsFromContact(c, size = 6, { allAround = true, sides = 1, site = false } = {}) {
  const ks = c.others; const nB = unit[c.axis].map(v => v * c.aSide); // B 面の法線（A 側へ向く）= A の軸方向の逆…  A が +側にあるなら B面法線は +
  const r = c.rect; const corners = [[r.min[ks[0]], r.min[ks[1]]], [r.max[ks[0]], r.min[ks[1]]], [r.max[ks[0]], r.max[ks[1]]], [r.min[ks[0]], r.max[ks[1]]]];
  // 外形が A の板断面と一致するか（Aの端面がBに乗る）判定: A box の他2軸範囲が rect と一致 → A 外周に溶接
  if (c.poly) { const parts = c.poly.map((p, i) => { const q = c.poly[(i + 1) % c.poly.length], du = q[0] - p[0], dv = q[1] - p[1], len = Math.hypot(du, dv); if (len < 3) return null; const n1 = [0, 0, 0]; n1[['x', 'y', 'z'].indexOf(ks[0])] = dv / len; n1[['x', 'y', 'z'].indexOf(ks[1])] = -du / len; return { kind: 'weld', weldType: 'fillet', size, length: len, from: pt3(c.axis, c.plane, ks, p[0], p[1]), to: pt3(c.axis, c.plane, ks, q[0], q[1]), n1, n2: nB.map(v => -v), group: site ? '現場接合溶接' : '接合溶接', allAround, site, symbol: `${site ? '▶' : ''}${allAround ? '○' : ''}▷${size}` }; }).filter(Boolean); return allAround ? parts : parts.sort((x, y) => y.length - x.length).slice(0, sides); } // 重なりが長方形でない: 輪郭に沿って溶接
  const edges = []; for (let i = 0; i < 4; i++) { const p0 = corners[i], p1 = corners[(i + 1) % 4]; const du = p1[0] - p0[0], dv = p1[1] - p0[1]; const out = { [ks[0]]: Math.sign(dv), [ks[1]]: -Math.sign(du) }; const n1 = [0, 0, 0]; n1[['x', 'y', 'z'].indexOf(ks[0])] = out[ks[0]] || 0; n1[['x', 'y', 'z'].indexOf(ks[1])] = out[ks[1]] || 0; edges.push({ from: pt3(c.axis, c.plane, ks, p0[0], p0[1]), to: pt3(c.axis, c.plane, ks, p1[0], p1[1]), n1 }); }
  // 外向き法線の向きを rect 中心基準で補正
  const cx = (r.min[ks[0]] + r.max[ks[0]]) / 2, cy = (r.min[ks[1]] + r.max[ks[1]]) / 2;
  const parts = []; for (const e of edges) { const mx = (e.from[0] + e.to[0]) / 2, my = (e.from[1] + e.to[1]) / 2, mz = (e.from[2] + e.to[2]) / 2; const mid = { x: mx, y: my, z: mz }; const d = [mid[ks[0]] - cx, mid[ks[1]] - cy]; const n1 = [0, 0, 0]; n1[['x', 'y', 'z'].indexOf(ks[0])] = Math.abs(d[0]) > Math.abs(d[1]) ? Math.sign(d[0]) : 0; n1[['x', 'y', 'z'].indexOf(ks[1])] = Math.abs(d[1]) >= Math.abs(d[0]) ? Math.sign(d[1]) : 0;
    const len = Math.hypot(e.to[0] - e.from[0], e.to[1] - e.from[1], e.to[2] - e.from[2]); if (len < 1) continue; parts.push({ kind: 'weld', weldType: 'fillet', size, length: len, from: e.from, to: e.to, n1, n2: nB.map(v => -v), group: site ? '現場接合溶接' : '接合溶接', allAround, site, symbol: `${site ? '▶' : ''}${allAround ? '○' : ''}▷${size}` }); }
  if (!allAround) return parts.slice(0, sides); return parts;
}
// ボルト接合: 重ね部（接触矩形）にボルト n 本 + 両部材に穴
export function boltPartsFromContact(c, { M = 'M12', count = 2, pitch = null, model, points = null } = {}) {
  // points: 既存の穴（ワールド座標）に合わせてボルトを立てる（穴の自動提案から）。接触面に投影し、穴は新たに作らない
  if (points && points.length) { const b = boltDims(M); const tA = c.a.thick || 6, tB = c.b.thick || 6; const grip = tA + tB; const Lb = Math.ceil((grip + b.wt * 2 + b.m + 3 * b.p + 2) / 5) * 5; const axisIdx = ['x', 'y', 'z'].indexOf(c.axis); const dirBolt = [0, 0, 0]; dirBolt[axisIdx] = -c.aSide; const parts = [];
    const holes = []; for (const p0 of points) { const center = [...p0]; center[axisIdx] = c.plane; const head = [...center]; head[axisIdx] = c.plane + c.aSide * tA; parts.push({ kind: 'bolt', name: `接合ボルト ${M}×${Lb}`, M, L: Lb, grip, pl: place(head, dirBolt, axisIdx === 0 ? DIR.Y : DIR.X), group: '接合ボルト' }); holes.push({ world: center, d: b.hole }); }
    return { parts, holes, bolt: { M, L: Lb, count: points.length } }; }
  const ks = c.others; const r = c.rect; const b = boltDims(M); const long = (r.max[ks[0]] - r.min[ks[0]]) >= (r.max[ks[1]] - r.min[ks[1]]) ? ks[0] : ks[1]; const short = long === ks[0] ? ks[1] : ks[0];
  const L0 = r.min[long], L1 = r.max[long]; const span = L1 - L0; const pch = pitch || Math.min(100, Math.max(40, (span - 60) / Math.max(1, count - 1))); const start = (L0 + L1) / 2 - pch * (count - 1) / 2; const mid = (r.min[short] + r.max[short]) / 2;
  const tA = c.a.thick || 6, tB = c.b.thick || 6; const grip = tA + tB; const Lb = Math.ceil((grip + b.wt * 2 + b.m + 3 * b.p + 2) / 5) * 5;
  const parts = []; const holes = []; const axisIdx = ['x', 'y', 'z'].indexOf(c.axis); const dirBolt = [0, 0, 0]; dirBolt[axisIdx] = -c.aSide; // A 側（外）から B へ
  for (let i = 0; i < count; i++) { const u = start + i * pch; const center = pt3(c.axis, c.plane, ks, long === ks[0] ? u : mid, long === ks[0] ? mid : u); const head = [...center]; head[axisIdx] = c.plane + c.aSide * tA; // A 外面にボルト座面
    parts.push({ kind: 'bolt', name: `接合ボルト ${M}×${Lb}`, M, L: Lb, grip, pl: place(head, dirBolt, axisIdx === 0 ? DIR.Y : DIR.X), group: '接合ボルト' }); holes.push({ world: center, d: b.hole }); }
  return { parts, holes, bolt: { M, L: Lb, count } };
}
// ワールド点 → 部材の穴（face, z, s）へ変換
export function worldToHole(pb, world, d, slot = null) {
  if (!pb.plate) return null; const inv = pb.PLM.clone().invert(); const lp = V(world).applyMatrix4(inv); // plate local: u=x, v=y
  const pl = pb.plate; const u = lp.x, v = lp.y; // 逆写像: map(z,s) → [u,v]; 面ごとに z/s を戻す（map は線形: u = z or s - k）
  const m0 = pl.map(0, 0), mz = pl.map(1, 0), ms = pl.map(0, 1); const zIsU = Math.abs(mz[0] - m0[0]) > 0.5; const z = zIsU ? u - m0[0] : v - m0[1]; const s = zIsU ? v - m0[1] : u - m0[0];
  return { face: pl.name, z: Math.round(z * 10) / 10, s: Math.round(s * 10) / 10, d, slot, kind: 'joint' };
}
// 接合を評価して parts と穴注入情報を返す
export function evaluateJoint(model, j) {
  const a = model.getInstance(j.a), b = model.getInstance(j.b); if (!a || !b) return { parts: [], holes: [] };
  const cs = detectContacts(model, a, b); const c = cs[0]; const F = c?.frame || null; let note = c?.skew ? '2 つの部材は、平らな面どうしでは当たっていません（角や縁だけの当たり）。溶接の線と長さは目安です' : null; if (!c) return { parts: [], holes: [], warning: '接触面が見つかりません（部材を接触させてください）' };
  if (j.type === 'fillet' || j.type === 'weld') return { parts: toWorld(F, weldPartsFromContact(c, j.size || 6, { allAround: j.allAround !== false, sides: j.sides || 1, site: !!j.site })), holes: [], contact: c, note };
  if (j.type === 'butt') { const ks = c.others; const r = c.rect; const from = pt3(c.axis, c.plane, ks, r.min[ks[0]], (r.min[ks[1]] + r.max[ks[1]]) / 2), to = pt3(c.axis, c.plane, ks, r.max[ks[0]], (r.min[ks[1]] + r.max[ks[1]]) / 2); return { note, parts: toWorld(F, [{ kind: 'weld', weldType: 'butt', size: j.size || 6, length: Math.hypot(...to.map((v, i) => v - from[i])), from, to, n1: unit[c.axis], n2: unit[c.axis], site: !!j.site, group: '突合せ溶接' }]), holes: [], contact: c }; }
  if (j.type === 'bolt') { const r = boltPartsFromContact(c, { M: j.M || 'M12', count: j.count || 2, pitch: j.pitch, points: j.points ? (F ? j.points.map(q => move(F.clone().invert(), q)) : j.points) : null }); if (c.poly && !j.points && r.holes.some(h => { const q = h.world; return c.poly.some((p, i) => { const e = c.poly[(i + 1) % c.poly.length], L = Math.hypot(e[0] - p[0], e[1] - p[1]) || 1; return ((e[0] - p[0]) * (q[1] - p[1]) - (e[1] - p[1]) * (q[0] - p[0])) / L < h.d; }); })) note = 'ボルトの穴が、斜めに重なった所の縁に近いか、外に出ています。本数・ピッチ・置き方を確かめてください'; const holes = []; for (const h of r.holes) { const ha = worldToHole(c.a, h.world, h.d), hb = worldToHole(c.b, h.world, h.d); // points 指定（穴位置からの提案）のときは、穴の無い側（drill）だけに穴をあける
      const drillA = !j.points || j.drill === a.id, drillB = !j.points || j.drill === b.id; if (ha && drillA) holes.push({ instId: a.id, partIndex: c.a.partIndex, hole: ha }); if (hb && drillB) holes.push({ instId: b.id, partIndex: c.b.partIndex, hole: hb }); } return { parts: toWorld(F, r.parts), holes, contact: c, bolt: r.bolt, note }; }
  return { parts: [], holes: [] };
}

// ---------- 日本語 指示文パーサ ----------
// 例: "MF-1 と LB-2 を 隅肉溶接 6 両側" / "PL-1 を MF-1 に M12 ボルト 4本 @100 で接合" / "MF-1 に φ15 穴 2個 @100 端から50 脚A" / "MF-1 と MF-2 を突合せ溶接"
export function parseInstruction(text, model) {
  const t = String(text).replace(/\s+/g, ' ').replace(/[Ｍ]/g, 'M').replace(/×/g, 'x').trim(); const marks = [...t.matchAll(/\b([A-Z]{1,3}-\d+)\b/g)].map(m => m[1]);
  const find = mk => model.instances.find(i => i.mark === mk);
  const num = (re, def) => { const m = t.match(re); return m ? parseFloat(m[1]) : def; };
  if (/(隅肉|すみ肉|溶接)/.test(t) && !/突合|突き合/.test(t) && marks.length >= 2) return { op: 'joint', type: 'fillet', a: find(marks[0])?.id, b: find(marks[1])?.id, size: num(/(?:脚長|S|s)?\s*(\d+(?:\.\d+)?)\s*(?:mm)?(?=\s*(?:両側|片側|全周|現場|工場|$))/, 6), sides: /両側/.test(t) ? 2 : 1, allAround: !/片側のみ|一辺/.test(t), site: /現場/.test(t), label: `${marks[0]}–${marks[1]} ${/現場/.test(t) ? '現場' : ''}隅肉溶接` };
  if (/(突合|突き合)/.test(t) && marks.length >= 2) return { op: 'joint', type: 'butt', a: find(marks[0])?.id, b: find(marks[1])?.id, size: num(/t\s*(\d+)/, 6), label: `${marks[0]}–${marks[1]} 突合せ溶接` };
  if (/ボルト/.test(t) && !/Uボルト|ｕボルト/i.test(t) && marks.length >= 2) { const M = (t.match(/\b(M\d{1,2}|W\d\/\d)\b/) || [])[1] || 'M12'; return { op: 'joint', type: 'bolt', a: find(marks[0])?.id, b: find(marks[1])?.id, M, count: num(/(\d+)\s*本/, 2), pitch: num(/@\s*(\d+)/, null), label: `${marks[0]}–${marks[1]} ${M} ボルト接合` }; }
  if (/(穴|孔|長穴)/.test(t) && marks.length >= 1) { const inst = find(marks[0]); const d = num(/(?:φ|Φ|ф|径)\s*(\d+(?:\.\d+)?)/, 15); const n = num(/(\d+)\s*[個ヶ箇]/, 1); const pitch = num(/@\s*(\d+)/, 100); const edge = num(/端(?:から|あき)\s*(\d+)/, 50); const slot = /長穴/.test(t) ? num(/長穴\s*(\d+)/, d + 13) : null; const face = (t.match(/(脚A|脚B|ウェブ|上フランジ|下フランジ|板面|上面)/) || [])[1]; const faceKey = { 脚A: 'A', 脚B: 'B', ウェブ: 'web', 上フランジ: 'ft', 下フランジ: 'fb', 板面: 'face', 上面: 'top' }[face] || 'A'; return { op: 'holes', inst: inst?.id, holes: Array.from({ length: n }, (_, i) => `${faceKey}:z${edge + i * pitch} s${num(/s\s*(\d+)/, 25)} d${d}${slot ? ' slot' + slot + 'z' : ''}`).join('; '), label: `${marks[0]} に ${face || ''} φ${d} ${slot ? '長穴' : '穴'} ×${n}` }; }
  if (/Uボルト/i.test(t) && marks.length >= 1) { const inst = find(marks[0]); const nom = (t.match(/(\d{2,3})\s*A/) || [])[1]; return { op: 'param', inst: inst?.id, params: { pipes: nom ? nom + 'A' : '50A', ubolt: true }, label: `${marks[0]} に Uボルト ${nom || 50}A` }; }
  if (/(移動|ずらす|オフセット)/.test(t) && marks.length >= 1) { const inst = find(marks[0]); const dx = num(/[XxＸ]\s*(-?\d+)/, 0), dy = num(/[YyＹ]\s*(-?\d+)/, 0), dz = num(/[ZzＺ]\s*(-?\d+)/, 0); return { op: 'move', inst: inst?.id, delta: [dx, dy, dz], label: `${marks[0]} を移動 (${dx},${dy},${dz})` }; }
  if (/(削除|消去|取り消し)/.test(t) && marks.length >= 1) return { op: 'delete', inst: find(marks[0])?.id, label: `${marks[0]} を削除` };
  if (/(複製|コピー)/.test(t) && marks.length >= 1) return { op: 'duplicate', inst: find(marks[0])?.id, label: `${marks[0]} を複製` };
  const kv = [...t.matchAll(/([A-Za-z]\w*)\s*[=＝:：]\s*([^\s,、]+)/g)]; if (kv.length && marks.length >= 1) { const params = {}; for (const m of kv) params[m[1]] = isNaN(+m[2]) ? m[2] : +m[2]; return { op: 'param', inst: find(marks[0])?.id, params, label: `${marks[0]} のパラメータ変更` }; }
  return { op: 'unknown', label: '解釈できませんでした: ' + text, hint: '例: 「MF-1 と LB-1 を隅肉溶接 6 両側」「PL-1 を MF-1 に M12 ボルト 4本 @100 で接合」「MF-1 に φ15 穴 2個 @100 端から50 脚A」「MF-1 に Uボルト 50A」「MF-1 を X100 移動」' };
}

// 組立確認: ボルト・アンカー・U ボルト・吊ボルトの頭／ナット側に工具スペース（長さ 2.5M+20, 幅 1.6M）があるか。他部材の板・管と重なれば不足
const mmOf = M => { const m = String(M || 'M12').match(/M(\d+(?:\.\d+)?)/); if (m) return +m[1]; const w = String(M).match(/W(\d+)\/(\d+)/); return w ? (+w[1] / +w[2]) * 25.4 : 12; };
export function toolClearanceIssues(model, partsOf = null) {
  const insts = model.instances; const plist = new Map(insts.map(i => { let ps = null; try { ps = partsOf ? partsOf(i) : null; } catch { } return [i.id, ps || model.familyOf(i).parts(model.resolved(i), { inst: i, model })]; })); const solids = new Map(insts.map(i => [i.id, instSolids(model, i, plist.get(i.id))])); const out = [];
  for (const inst of insts) { const parts = plist.get(inst.id); const M = instMatrix(inst);
    for (const pt of parts) { if (!['bolt', 'anchor', 'ubolt', 'rod'].includes(pt.kind) || pt.ref) continue; const d = mmOf(pt.M); const clear = 2.5 * d + 20, half = 1.6 * d; const PM = partMatrix(pt).premultiply(M); const L = pt.kind === 'ubolt' ? (pt.plateT || 6) + 2 * d : (pt.L || (pt.kind === 'anchor' ? 3 * d : 40));
      const ends = pt.kind === 'anchor' ? [['ナット側', L, L + clear]] : pt.kind === 'ubolt' ? [['ナット側', -(L + clear), -0.5 * L]] : [['頭側', -clear, 0], ['ナット側', L, L + clear]];
      for (const [label, z0, z1] of ends) { const space = cylinder(PM, half, z0, z1); /* 工具の入る円柱 */
        for (const other of insts) { if (other.id === inst.id) continue; const S = solids.get(other.id); if (!space.box.intersectsBox(S.box)) continue; const seen = new Set(); for (const s of S) { if (seen.has(s.partIndex)) continue; const o = overlapOf(space, s, 2); if (!o) continue; seen.add(s.partIndex); out.push({ inst, part: pt, other, otherPart: s.part, end: label, need: Math.round(clear), c: V(o.c), label: `${inst.mark} ${pt.name || (pt.kind + ' ' + (pt.M || ''))} の${label}に工具スペース ${Math.round(clear)} mm が取れません（${other.mark} ${s.part.name || s.part.spec} と干渉）` }); } } } } }
  return out;
}

// ---------- 穴からボルト接合を提案 ----------
// 接触している 2 部材の既存の穴（単材/板の DSL・extraHoles）が、接触面上で同じ位置（許容 tol mm）にあれば、その穴列をボルト接合の候補にする。
// partsOf(inst) は穴つき部品（instanceParts）を返す関数。戻り値: [{ a, b, contact, points:[world], pairs:[{d, posA, posB}], M }]
export function suggestBoltJoints(model, partsOf, holePosFn, { tol = 4 } = {}) {
  const insts = model.instances; const out = []; const dToM = d => d >= 17 ? 'M16' : d >= 13 ? 'M12' : d >= 11 ? 'M10' : 'M8';
  const worldHoles = inst => { const M = instMatrix(inst); const res = []; let parts = []; try { parts = partsOf(inst); } catch { return res; } parts.forEach((pt, pi) => { if (!pt.holes || pt.ref) return; for (const h of pt.holes) { if (h.id) continue; const loc = holePosFn(pt, h); if (!loc) continue; const w = loc.clone().applyMatrix4(M); res.push({ w: [w.x, w.y, w.z], d: h.d, partIndex: pi, h }); } }); return res; };
  const cache = new Map(); const holesOf = inst => { if (!cache.has(inst.id)) cache.set(inst.id, worldHoles(inst)); return cache.get(inst.id); };
  for (let i = 0; i < insts.length; i++) for (let k = i + 1; k < insts.length; k++) { const A = insts[i], B = insts[k]; const existing = model.joints.find(j => j.type === 'bolt' && ((j.a === A.id && j.b === B.id) || (j.a === B.id && j.b === A.id))); if (existing) continue;
    let cs = []; try { cs = detectContacts(model, A, B); } catch { } if (!cs.length) continue; const c = cs[0]; const axisIdx = ['x', 'y', 'z'].indexOf(c.axis); const ks = c.others.map(o => ['x', 'y', 'z'].indexOf(o));
    const back = c.frame ? c.frame.clone().invert() : null; const loc = hs => (back ? hs.map(h => ({ ...h, w0: h.w, w: move(back, h.w) })) : hs); const HA = loc(holesOf(A)), HB = loc(holesOf(B)); const world = p => (c.frame ? move(c.frame, p) : p); if (!HA.length && !HB.length) continue; const pairs = []; /* 穴の位置は接触と同じ座標で比べ、返すときにワールドへ直す */
    // 片側だけに穴がある（取付板は穴あり・架台は現場穴あけ）: 接触矩形の内側にある穴を相手側へ写して提案（drill = 穴の無い側）
    const inRect = hw => { const r = c.rect; return hw[ks[0]] >= r.min[c.others[0]] - 2 && hw[ks[0]] <= r.max[c.others[0]] + 2 && hw[ks[1]] >= r.min[c.others[1]] - 2 && hw[ks[1]] <= r.max[c.others[1]] + 2 && Math.abs(hw[axisIdx] - c.plane) <= 60; };
    if (!HA.length || !HB.length) { const src = HA.length ? HA : HB; const drill = HA.length ? B : A; const pts = src.filter(h => inRect(h.w)); if (pts.length < 1) continue; const d = Math.max(...pts.map(p => p.d)); out.push({ a: A, b: B, contact: c, pairs: pts.map(p => ({ d: p.d, posA: p.w0 || p.w, posB: null, mid: p.w0 || p.w })), points: pts.map(p => p.w0 || p.w), M: dToM(d), d, oneSided: true, drill: drill.id, drillMark: drill.mark }); continue; }
    for (const ha of HA) { if (Math.abs(ha.w[axisIdx] - c.plane) > 60) continue; for (const hb of HB) { if (Math.abs(hb.w[axisIdx] - c.plane) > 60) continue; const dd = Math.hypot(ha.w[ks[0]] - hb.w[ks[0]], ha.w[ks[1]] - hb.w[ks[1]]); if (dd <= tol && Math.abs(ha.d - hb.d) <= 3) { pairs.push({ d: Math.max(ha.d, hb.d), posA: ha.w0 || ha.w, posB: hb.w0 || hb.w, mid: world(ha.w.map((v, q) => (v + hb.w[q]) / 2)) }); break; } } }
    if (!pairs.length) continue; const d = Math.max(...pairs.map(p => p.d)); out.push({ a: A, b: B, contact: c, pairs, points: pairs.map(p => p.mid), M: dToM(d), d }); }
  return out;
}
