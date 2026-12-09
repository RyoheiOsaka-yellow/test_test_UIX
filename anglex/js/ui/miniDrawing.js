// 小さな図面: 部品（parts）を正面・平面・側面に投影した線の図。チャットの結果や読込の確認で、
// 「選んだ配管がどこに載るか」「読み取った寸法がどう形になるか」を 3D を開かなくても見せる。
import { parseSpec, sectionBox } from '../geo/profiles.js';

const AX = { front: [0, 1, 2], plan: [0, 2, 1], side: [2, 1, 0] }; // [横, 縦, 奥] の軸番号
function hull(pts) { const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p; const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo = []; for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); } const up = []; for (const q of p.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); } return lo.slice(0, -1).concat(up.slice(0, -1)); }
const xf = (pl, l) => { const [x, y, z] = pl.basis; return [0, 1, 2].map(i => pl.pos[i] + x[i] * l[0] + y[i] * l[1] + z[i] * l[2]); };
// 部品 → 投影した形（多角形 or 円）
export function projectParts(parts, view = 'front') {
  const [ia, ib, ic] = AX[view] || AX.front; const shapes = [];
  for (const pt of parts) { if (!pt.pl || !['member', 'plate', 'pipe'].includes(pt.kind)) continue; const sp = parseSpec(pt.spec); if (!sp) continue; let bb; try { bb = sectionBox(sp); } catch { continue; } const L = pt.length || 0; const isPipe = sp.kind === 'PIPE';
    const corners = []; for (const x of [bb.x0, bb.x1]) for (const y of [bb.y0, bb.y1]) for (const z of [0, L]) corners.push(xf(pt.pl, [x, y, z]));
    const depth = corners.reduce((a, c) => a + c[ic], 0) / corners.length; const axis = pt.pl.basis[2];
    if (isPipe && Math.abs(axis[ic]) > 0.9) { const c = xf(pt.pl, [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2, L / 2]); shapes.push({ type: 'circle', c: [c[ia], c[ib]], r: sp.od / 2, part: pt, depth, pipe: true }); continue; }
    shapes.push({ type: 'poly', pts: hull(corners.map(c => [c[ia], c[ib]])), part: pt, depth, pipe: isPipe }); }
  return shapes;
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
// 図面（SVG の文字列）。pipes: true で配管の名前と位置の寸法を入れる
export function viewSvg(parts, { view = 'front', width = 520, height = 320, title = '', pipes = true, dims = true } = {}) {
  const shapes = projectParts(parts, view); if (!shapes.length) return '';
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const ext = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  const steel = shapes.filter(s => !s.pipe); for (const s of (steel.length ? steel : shapes)) { if (s.type === 'circle') { ext(s.c[0] - s.r, s.c[1] - s.r); ext(s.c[0] + s.r, s.c[1] + s.r); } else for (const p of s.pts) ext(p[0], p[1]); }
  const fx0 = x0, fx1 = x1, fy0 = y0, fy1 = y1; // 鋼材の外形（寸法の基準）
  for (const s of shapes) { if (s.type === 'circle') { ext(s.c[0] - s.r, s.c[1] - s.r); ext(s.c[0] + s.r, s.c[1] + s.r); } else if (s.pipe) for (const p of s.pts) ext(Math.max(fx0 - 150, Math.min(fx1 + 150, p[0])), Math.max(fy0 - 150, Math.min(fy1 + 150, p[1]))); }
  const w = x1 - x0 || 1, hh = y1 - y0 || 1; const pad = { l: 34, r: 56, t: pipes ? 64 : 26, b: 40 }; const sc = Math.min((width - pad.l - pad.r) / w, (height - pad.t - pad.b) / hh);
  const flip = view !== 'plan'; const X = x => pad.l + (x - x0) * sc + ((width - pad.l - pad.r) - w * sc) / 2; const Y = y => flip ? height - pad.b - (y - y0) * sc - ((height - pad.t - pad.b) - hh * sc) / 2 : pad.t + (y - y0) * sc + ((height - pad.t - pad.b) - hh * sc) / 2;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="mini-dwg" data-view="${view}" role="img" aria-label="${esc(title || view)}">`, `<rect x="0" y="0" width="${width}" height="${height}" fill="#fff"/>`];
  const order = shapes.slice().sort((a, b) => (view === 'plan' ? a.depth - b.depth : a.depth - b.depth));
  for (const s of order) { if (s.pipe) continue; out.push(`<polygon points="${s.pts.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ')}" fill="#e7eaee" stroke="#2a2d31" stroke-width="1" stroke-linejoin="round"/>`); }
  const pipeShapes = shapes.filter(s => s.pipe); const circles = pipeShapes.filter(s => s.type === 'circle').sort((a, b) => a.c[0] - b.c[0]);
  for (const s of pipeShapes) { if (s.type === 'circle') out.push(`<circle cx="${X(s.c[0]).toFixed(1)}" cy="${Y(s.c[1]).toFixed(1)}" r="${(s.r * sc).toFixed(1)}" fill="#ffe9d6" stroke="#c8642a" stroke-width="1.6" data-pipe="${esc(s.part.nominal || '')}"/>`, `<line x1="${(X(s.c[0]) - s.r * sc - 4).toFixed(1)}" y1="${Y(s.c[1]).toFixed(1)}" x2="${(X(s.c[0]) + s.r * sc + 4).toFixed(1)}" y2="${Y(s.c[1]).toFixed(1)}" stroke="#c8642a" stroke-width=".6" stroke-dasharray="6 2 1 2"/>`, `<line x1="${X(s.c[0]).toFixed(1)}" y1="${(Y(s.c[1]) - s.r * sc - 4).toFixed(1)}" x2="${X(s.c[0]).toFixed(1)}" y2="${(Y(s.c[1]) + s.r * sc + 4).toFixed(1)}" stroke="#c8642a" stroke-width=".6" stroke-dasharray="6 2 1 2"/>`);
    else out.push(`<polygon points="${s.pts.map(p => `${X(Math.max(x0, Math.min(x1, p[0]))).toFixed(1)},${Y(Math.max(y0, Math.min(y1, p[1]))).toFixed(1)}`).join(' ')}" fill="#ffe9d6" fill-opacity=".75" stroke="#c8642a" stroke-width="1.2" data-pipe="${esc(s.part.nominal || '')}"/>`); }
  const T = (x, y, t, a = 'middle', cls = '') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${a}" font-size="11" font-family="inherit" fill="${cls === 'p' ? '#9a4a14' : '#333'}" ${cls === 'p' ? 'font-weight="700"' : ''}>${esc(t)}</text>`;
  const dimH = (xa, xb, y, t) => `<line x1="${X(xa).toFixed(1)}" y1="${y}" x2="${X(xb).toFixed(1)}" y2="${y}" stroke="#555" stroke-width=".7"/><line x1="${X(xa).toFixed(1)}" y1="${y - 4}" x2="${X(xa).toFixed(1)}" y2="${y + 4}" stroke="#555" stroke-width=".7"/><line x1="${X(xb).toFixed(1)}" y1="${y - 4}" x2="${X(xb).toFixed(1)}" y2="${y + 4}" stroke="#555" stroke-width=".7"/>` + T((X(xa) + X(xb)) / 2, y - 3, t);
  if (dims) { const yb = height - 14; out.push(dimH(fx0, fx1, yb, String(Math.round(fx1 - fx0)))); const xr = width - 30; out.push(`<line x1="${xr}" y1="${Y(fy0).toFixed(1)}" x2="${xr}" y2="${Y(fy1).toFixed(1)}" stroke="#555" stroke-width=".7"/><line x1="${xr - 4}" y1="${Y(fy0).toFixed(1)}" x2="${xr + 4}" y2="${Y(fy0).toFixed(1)}" stroke="#555" stroke-width=".7"/><line x1="${xr - 4}" y1="${Y(fy1).toFixed(1)}" x2="${xr + 4}" y2="${Y(fy1).toFixed(1)}" stroke="#555" stroke-width=".7"/>`, `<text x="${xr + 5}" y="${((Y(fy0) + Y(fy1)) / 2).toFixed(1)}" font-size="11" fill="#333" transform="rotate(90 ${xr + 5} ${((Y(fy0) + Y(fy1)) / 2).toFixed(1)})" text-anchor="middle">${Math.round(fy1 - fy0)}</text>`); }
  if (pipes && circles.length) { // 配管の名前と、左端からの位置の寸法（つながった寸法線）
    const yd = 40; let prev = fx0; circles.forEach((s, i) => { out.push(T(X(s.c[0]), 16, `${i + 1}. ${s.part.nominal || ''}`, 'middle', 'p')); out.push(dimH(prev, s.c[0], yd, String(Math.round(s.c[0] - prev)))); out.push(`<line x1="${X(s.c[0]).toFixed(1)}" y1="${yd + 4}" x2="${X(s.c[0]).toFixed(1)}" y2="${(Y(s.c[1]) - s.r * sc - 6).toFixed(1)}" stroke="#c8642a" stroke-width=".5" stroke-dasharray="3 3"/>`); prev = s.c[0]; }); out.push(dimH(prev, fx1, yd, String(Math.round(fx1 - prev)))); }
  if (title) out.push(`<text x="8" y="${height - 4}" font-size="10" fill="#777">${esc(title)}</text>`);
  out.push('</svg>'); return out.join('');
}
// 配管の一覧（図の番号と合う）: 呼び径・外径・左端からの位置
export function pipeList(parts, view = 'front') { const shapes = projectParts(parts, view).filter(s => s.pipe && s.type === 'circle').sort((a, b) => a.c[0] - b.c[0]); const steel = projectParts(parts, view).filter(s => !s.pipe); let x0 = Infinity; for (const s of steel) for (const p of s.pts || []) x0 = Math.min(x0, p[0]); return shapes.map((s, i) => ({ no: i + 1, nominal: s.part.nominal || '', od: s.r * 2, x: Math.round(s.c[0] - x0), y: Math.round(s.c[1]) })); }
