// 設計ルール：インピーダンス、電源配線に必要な幅、差動の組の検査。
// 層構成の前提（この寸法で作るものとして計算する）：
//   表・裏 — 絶縁層 0.10mm をはさんで GND。銅箔 35µm。比誘電率 4.2、レジスト込み
//   内層の信号 — 上下の面までそれぞれ 0.20mm。銅箔 30µm
import { NET_WIDTH, G, padWorld, convexHull, pairNets } from './core.js';
export const STACK = { er: 4.2, hOut: 0.10, tOut: 0.035, hIn: 0.20, tIn: 0.030, dT: 20 };
export const PAIR = { skew: 0.15, gap: G - NET_WIDTH.diff, zdiff: 100, tol: 0.10 };

// 特性インピーダンスの近似式（IPC-2141 系）。精度は ±10% 程度
export function impedance(w = NET_WIDTH.diff, s = PAIR.gap, S = STACK) {
  const ms = 87 / Math.sqrt(S.er + 1.41) * Math.log(5.98 * S.hOut / (0.8 * w + S.tOut)), b = 2 * S.hIn + S.tIn, sl = 60 / Math.sqrt(S.er) * Math.log(4 * b / (0.67 * Math.PI * (0.8 * w + S.tIn)));
  return { out: ms, in: sl, dOut: 2 * ms * (1 - 0.48 * Math.exp(-0.96 * s / S.hOut)), dIn: 2 * sl * (1 - 0.347 * Math.exp(-2.9 * s / b)) };
}
// IPC-2221：温度上昇 dT までに必要な幅 (mm)
export function needWidth(I, inner, S = STACK) { const mil2 = Math.pow(I / ((inner ? 0.024 : 0.048) * Math.pow(S.dT, 0.44)), 1 / 0.725); return mil2 * 6.4516e-4 / (inner ? S.tIn : S.tOut); }

// 配線で引く電源の電流の見積もり (A)
export function netCurrent(b, net) {
  const s = net.name, fam = (f, g) => b.comps.filter(c => c.part.family === f && (!g || c.group === g)), gpu = fam('gpu')[0];
  if (/^SW\d/.test(s)) return (gpu ? gpu.part.val : 0) / Math.max(1, fam('drmos', 'grp_vcore').length);
  if (/^MSW\d/.test(s)) return fam('vram').length * 2.7 / 1.35 / Math.max(1, fam('drmos', 'grp_vmem').length);
  if (/_SW$/.test(s)) return 3;
  if (s === '+5V') return gpu ? 0.04 * fam('drmos').length + 0.1 : 0.9;
  return s === '+PEX' ? 1.5 : 0.3;
}
export const isSwitch = n => n.cls === 'power' && /^M?SW\d|_SW$/.test(n.name);

const segDist = (a, b) => {   // 線分どうしの距離
  const pd = (px, py, [x0, y0, x1, y1]) => { const vx = x1 - x0, vy = y1 - y0, L = vx * vx + vy * vy, t = L ? Math.max(0, Math.min(1, ((px - x0) * vx + (py - y0) * vy) / L)) : 0; return Math.hypot(x0 + vx * t - px, y0 + vy * t - py); };
  const o = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), [p, q, r, s] = a, [u, v, w, z] = b;
  if (o(p, q, r, s, u, v) * o(p, q, r, s, w, z) < 0 && o(u, v, w, z, p, q) * o(u, v, w, z, r, s) < 0) return 0;
  return Math.min(pd(p, q, b), pd(r, s, b), pd(u, v, a), pd(w, z, a));
};
// ほかのネットの銅（配線・パッド・ビア）を調べやすい形に並べる
export function copperMap(b, viaD) {
  const C = 4, map = new Map(), put = (l, x0, y0, x1, y1, o) => { for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(y0 / C); j <= Math.floor(y1 / C); j++) { const k = l + ',' + i + ',' + j; if (!map.has(k)) map.set(k, []); map.get(k).push(o); } };
  const seg = (l, a, hw, net) => { const o = { a, hw, net }; put(l, Math.min(a[0], a[2]) - hw, Math.min(a[1], a[3]) - hw, Math.max(a[0], a[2]) + hw, Math.max(a[1], a[3]) + hw, o); return o; };
  for (const n of b.nets.values()) if (n.route) { for (const s of n.route.segs) for (let i = 0; i + 3 < s.pts.length; i += 2) seg(s.l, s.pts.slice(i, i + 4), (s.w ? s.w[i >> 1] : 0.15) / 2, n); for (const v of n.route.vias) for (let l = 0; l < 4; l++) seg(l, [v.x, v.y, v.x, v.y], viaD / 2, n); }
  for (const c of b.comps) for (const p of c.part.pads) { const q = padWorld(c, p), n = b.nets.get(c.padNet[p.n]) || null; for (let l = 0; l < 4; l++) { if (!p.th && l !== (c.side === 'B' ? 3 : 0)) continue; if (p.round || p.th) seg(l, [q.x, q.y, q.x, q.y], q.w / 2, n); else { const o = { box: [q.x - q.w / 2, q.y - q.h / 2, q.x + q.w / 2, q.y + q.h / 2], net: n }; put(l, ...o.box, o); } } }
  const boxD = (a, B) => { const E = [[B[0], B[1], B[2], B[1]], [B[2], B[1], B[2], B[3]], [B[2], B[3], B[0], B[3]], [B[0], B[3], B[0], B[1]]]; if (a[0] > B[0] && a[0] < B[2] && a[1] > B[1] && a[1] < B[3]) return 0; return Math.min(...E.map(e => segDist(a, e))); };
  return { seg, free(l, a, net, max) {   // 線分 a のまわりで、ほかのネットの銅までの距離（max で打ち切り）
    let d = max; const m = max + 0.1; for (let i = Math.floor((Math.min(a[0], a[2]) - m) / C); i <= Math.floor((Math.max(a[0], a[2]) + m) / C); i++) for (let j = Math.floor((Math.min(a[1], a[3]) - m) / C); j <= Math.floor((Math.max(a[1], a[3]) + m) / C); j++) for (const o of map.get(l + ',' + i + ',' + j) || []) { if (o.net === net) continue; const q = o.box ? boxD(a, o.box) : segDist(a, o.a) - o.hw; if (q < d) d = q; } return d; } };
}
// 枝分かれした電源配線の、区間ごとの電流。供給元から先へたどり、その先につながる負荷の合計を流れる電流とする
function branchCurrents(b, net, I) {
  const key = (l, x, y) => l + '|' + Math.round(x * 100) + '|' + Math.round(y * 100), adj = new Map(), link = (a, c) => { for (const [p, q] of [[a, c], [c, a]]) { if (!adj.has(p)) adj.set(p, new Set()); adj.get(p).add(q); } };
  for (const s of net.route.segs) for (let i = 0; i + 3 < s.pts.length; i += 2) link(key(s.l, s.pts[i], s.pts[i + 1]), key(s.l, s.pts[i + 2], s.pts[i + 3])); for (const v of net.route.vias) for (let l = 1; l < 4; l++) link(key(0, v.x, v.y), key(l, v.x, v.y));
  const node = p => { const q = padWorld(p.c, p.c.part.padMap[p.p]), l = p.c.side === 'B' ? 3 : 0, x = Math.round(q.x / G) * G, y = Math.round(q.y / G) * G; for (const m of q.th ? [0, 1, 2, 3] : [l]) if (adj.has(key(m, x, y))) return key(m, x, y); return null; };
  const src = net.pins.find(p => /^(indaux|usbc)$/.test(p.c.part.family) || p.p === 'VOUT') || net.pins[0], root = node(src), load = new Map(), dm = net.pins.filter(p => p !== src && p.c.part.family === 'drmos'), rest = net.pins.filter(p => p !== src && p.c.part.family !== 'drmos' && !(p.c.part.cat === 'cap'));
  if (!root) return () => I; const dI = dm.length ? Math.min(0.04, I / dm.length) : 0; for (const p of dm) { const k = node(p); if (k) load.set(k, (load.get(k) || 0) + dI); } for (const p of rest) { const k = node(p); if (k) load.set(k, (load.get(k) || 0) + (I - dI * dm.length) / rest.length); }
  const par = new Map([[root, null]]), ord = [root]; for (let i = 0; i < ord.length; i++) for (const q of adj.get(ord[i])) if (!par.has(q)) { par.set(q, ord[i]); ord.push(q); } const sum = new Map(); for (let i = ord.length - 1; i >= 0; i--) { const k = ord[i], v = (load.get(k) || 0) + (sum.get(k) || 0); sum.set(k, v); const p = par.get(k); if (p) sum.set(p, (sum.get(p) || 0) + v); }
  return (l, x0, y0, x1, y1) => { const a = key(l, x0, y0), c = key(l, x1, y1); return par.get(a) === c ? sum.get(a) : par.get(c) === a ? sum.get(c) : Math.min(sum.get(a) || 0, sum.get(c) || 0); };
}
// 電源配線を、必要な幅（に少し余裕を見た値）まで、まわりのすき間が許すだけ太くする
export function widenPower(b, clear, viaD) {
  let M = null; const out = [];
  for (const net of b.nets.values()) {
    if (net.cls !== 'power' || !net.route || net.route.fails.length || !net.route.segs.length) continue; M = M || copperMap(b, viaD); const I = netCurrent(b, net), sw = isSwitch(net); net.route.I = I;
    // 枝分かれを正しく扱えるよう、格子 1 目ごとの区間に分けておく
    for (const s of net.route.segs) { const q = [s.pts[0], s.pts[1]]; for (let i = 0; i + 3 < s.pts.length; i += 2) { const [x0, y0, x1, y1] = s.pts.slice(i, i + 4), n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / G)); for (let k = 1; k <= n; k++) q.push(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n); } s.pts = q; }
    const at = net.pins.length > 2 ? branchCurrents(b, net, I) : () => I;
    for (const s of net.route.segs) {
      const pts = [s.pts[0], s.pts[1]], w = [], cur = [], inn = s.l === 1 || s.l === 2;
      for (let i = 0; i + 3 < s.pts.length; i += 2) {
        const a = s.pts.slice(i, i + 4), Ia = at(s.l, ...a), want = Math.min(3, Math.max(0.3, needWidth(Math.max(Ia, 1e-3), inn) * 1.1));
        {
          let hw = Math.min(want / 2, M.free(s.l, a, net, want / 2 + clear + 0.01) - clear - 0.005);
          while (hw > 0.08 && !(b.inside(a[0], a[1], hw + 0.5) && b.inside(a[2], a[3], hw + 0.5))) hw -= 0.1;
          hw = Math.max(0.075, Math.floor(hw * 200) / 200); const n = pts.length, same = w.length && Math.abs(w[w.length - 1] - hw * 2) < 1e-6 && Math.abs(cur[cur.length - 1] - Ia) < 1e-6 && Math.abs((pts[n - 2] - pts[n - 4]) * (a[3] - pts[n - 1]) - (pts[n - 1] - pts[n - 3]) * (a[2] - pts[n - 2])) < 1e-6; if (same) { pts[n - 2] = a[2]; pts[n - 1] = a[3]; } else { pts.push(a[2], a[3]); w.push(hw * 2); cur.push(Ia); } if (hw > 0.075) M.seg(s.l, a, hw, net);
        }
      }
      s.pts = pts; s.w = w; s.I = cur;
    }
    if (sw && net.pins.length === 2 && net.pins.every(p => p.c.side === net.pins[0].c.side)) {   // スイッチ節点は 2 つのパッドを包む面で受ける
      const P = [], C = net.pins.map(p => padWorld(p.c, p.c.part.padMap[p.p])); for (const q of C) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.push({ x: q.x + i * (q.w / 2 + 1.4), y: q.y + j * (q.h / 2 + 1.4) });
      const poly = convexHull(P), l = net.pins[0].c.side === 'B' ? 3 : 0;
      const len = Math.max(1, Math.hypot(C[0].x - C[1].x, C[0].y - C[1].y)); net.route.pour = { l, poly, len, C: C.map(q => ({ x: q.x, y: q.y })) };
    }
    out.push(net);
  }
  return out;
}
// スイッチ節点の面の損失：各層で「2 つのパッドの間に実際に銅が残る面積」から抵抗を出し、
// 表の面と、「ビアの束 → 裏・内層の面 → ビアの束」を並列にする。ビアは内径 0.2mm・めっき 20µm
export function pourLoss(b, nets, clear, viaD) {
  const M = copperMap(b, viaD), rho = 1.75e-5, inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], q = P[j]; if ((a.y > y) !== (q.y > y) && x < (q.x - a.x) * (y - a.y) / (q.y - a.y) + a.x) c = !c; } return c; };
  for (const net of nets) {
    const q = net.route.pour, [A, B] = q.C, X = q.poly.map(p => p.x), Y = q.poly.map(p => p.y), dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy || 1; q.eff = [0, 0, 0, 0]; q.on = [];
    for (let l = 0; l < 4; l++) {   // 長さ方向の区切りごとに残る幅を測り、抵抗を足し合わせる（いちばん細い所がきちんと効く）
      const N = 8, w = new Array(N).fill(0); for (let y = Math.min(...Y) + 0.125; y < Math.max(...Y); y += 0.25) for (let x = Math.min(...X) + 0.125; x < Math.max(...X); x += 0.25) { const t = ((x - A.x) * dx + (y - A.y) * dy) / L2; if (t < 0 || t >= 1 || !inside(q.poly, x, y)) continue; if (M.free(l, [x, y, x, y], net, clear + 0.05) >= clear) w[Math.floor(t * N)] += 0.0625 / (q.len / N); }
      q.eff[l] = w.some(v => v < 0.1) ? 0 : N / w.reduce((a, v) => a + 1 / v, 0);
    }
    const Rs = l => rho * q.len / (q.eff[l] * (l === 1 || l === 2 ? STACK.tIn : STACK.tOut)), Rv = n => rho * 1.6 / (Math.PI * 0.2 * 0.02) / n, main = q.eff[q.l] ? Rs(q.l) : 1; let g = 1 / main, sub = 0;
    if (q.vias && q.vias[0] && q.vias[1]) for (let l = 0; l < 4; l++) if (l !== q.l && q.eff[l] > 1) { sub += 1 / Rs(l); q.on.push(l); }
    if (sub) g += 1 / (1 / sub + Rv(q.vias[0]) + Rv(q.vias[1])); q.R = 1 / g; q.R1 = main;
  }
}
// 検査結果
export function ruleCheck(b, near) {
  const pairs = pairNets(b).map(([p, q]) => { const ok = [p, q].every(n => n.route && !n.route.fails.length && n.route.segs.length); return { name: p.name.slice(0, -2), ok, skew: ok ? Math.abs(p.route.len - q.route.len) : null, coupled: ok && near ? near(p, q) : null, vias: ok ? Math.abs(p.route.vias.length - q.route.vias.length) : 0, p }; });
  const power = [];
  for (const n of b.nets.values()) {
    if (n.cls !== 'power' || !n.route || !n.route.segs.length || n.route.fails.length) continue; const I = netCurrent(b, n), r = n.route;
    if (r.pour) { const P = I * I * r.pour.R; power.push({ name: n.name, n, I, pour: true, w: r.pour.eff[r.pour.l], loss: P, one: I * I * r.pour.R1, layers: 1 + r.pour.on.length, vias: r.pour.vias, ok: P <= 0.5 }); continue; }
    let run = 0, worst = 0, min = 9, need = 0, L = 0, good = 0;
    for (const s of r.segs) { run = 0; for (let i = 0; i + 3 < s.pts.length; i += 2) { const nd = needWidth(Math.max(1e-3, s.I ? s.I[i >> 1] : I), s.l === 1 || s.l === 2); need = Math.max(need, nd); const w = s.w ? s.w[i >> 1] : 0.15, d = Math.hypot(s.pts[i + 2] - s.pts[i], s.pts[i + 3] - s.pts[i + 1]); L += d; min = Math.min(min, w); if (w + 1e-6 < nd) { run += d; worst = Math.max(worst, run); } else { run = 0; good += d; } } }
    power.push({ name: n.name, n, I, w: min, need, neck: worst, good: L ? good / L : 1, ok: worst <= 3 });
  }
  return { pairs, power, z: impedance() };
}
