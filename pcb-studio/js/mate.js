// フレックスケーブルでつながる 2 枚の基板の位置合わせと、端子どうしの対応の検査。
// まっすぐで平らなケーブルを想定する：導体は、ケーブルの幅方向の位置を保ったまま反対側の端子に届く。
import { padWorld } from './core.js';
const fpcOf = b => b.comps.find(c => c.part.family === 'fpc');
// コネクタの長手方向と、ケーブルが出ていく向き（基板の中心から遠い側）
export function fpcAxes(b, c) {
  const along = c.rot % 180 ? [0, 1] : [1, 0], n = [along[1], -along[0]], s = (c.x - b.w / 2) * n[0] + (c.y - b.h / 2) * n[1] >= 0 ? 1 : -1;
  return { along, out: [n[0] * s, n[1] * s] };
}
export const CABLE = 46;   // 端子の中心どうしの距離 (mm)
export function mateCheck(A, B) {
  const a = A && fpcOf(A), b = B && fpcOf(B); if (!a || !b) return null;
  const X = fpcAxes(A, a), Y = fpcAxes(B, b), rot = (q, [x, y]) => { for (let i = 0; i < q; i++) [x, y] = [y, -x]; return [x, y]; };   // three.js の Y 軸まわり +90° と同じ向き
  let q = 0; for (; q < 4; q++) { const o = rot(q, Y.out); if (Math.abs(o[0] + X.out[0]) + Math.abs(o[1] + X.out[1]) < 0.01) break; }
  const at = [a.x + X.out[0] * CABLE, a.y + X.out[1] * CABLE], c0 = rot(q, [b.x, b.y]), pos = [at[0] - c0[0], at[1] - c0[1]];
  const lat = (p, c) => (p[0] - c[0]) * X.along[0] + (p[1] - c[1]) * X.along[1];
  const pa = a.part.pads.map((p, i) => { const w = padWorld(a, p); return { n: i + 1, net: a.padNet[p.n] || '', u: lat([w.x, w.y], [a.x, a.y]) }; });
  const pb = b.part.pads.map((p, i) => { const w = padWorld(b, p), r = rot(q, [w.x, w.y]); return { n: i + 1, net: b.padNet[p.n] || '', u: lat([r[0] + pos[0], r[1] + pos[1]], at) }; });
  // 端子列の中心をそろえてから、同じ位置の端子を組にする
  const mid = L => (Math.min(...L.map(p => p.u)) + Math.max(...L.map(p => p.u))) / 2, ma = mid(pa), mb = mid(pb);
  const pairs = pa.map(p => { const m = pb.find(r => Math.abs(r.u - mb - (p.u - ma)) < 0.2); return { a: p.n, b: m ? m.n : 0, na: p.net, nb: m ? m.net : '', ok: !!m && m.net === p.net }; });
  const good = pairs.filter(p => p.ok).length;
  return { a, b, q, pos, pairs, good, total: pairs.length, straight: pairs.every(p => p.a === p.b), flipped: pairs.every(p => p.a + p.b === pairs.length + 1), sameSide: a.side === b.side };
}
