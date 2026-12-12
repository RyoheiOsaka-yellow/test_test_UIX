// 単品図（割図）の画面と書き出し: 鋼材 1 本・板 1 枚ごとに、面の図・寸法・穴・切り口・表題欄を 1 枚にする。
//   画面と PDF は A4 横の図（長い部材は長さ方向を縮めて描く。寸法の数字が正）。DXF は実寸（1:1）で、部材ごとに 1 ファイル。
import { h, modal, csv, download, toast, fmt } from './common.js';
import { collectPieces, pieceModel, pieceTable, PIECE_HEAD } from '../bim/piece.js';
import { namingOf } from '../core/naming.js';
import { downloadPdf } from './pdfgen.js';
import { strToU8, zipSync } from 'three/addons/libs/fflate.module.js';

const safe = s => String(s || 'ANGLEX').replace(/[\\/:*?"<>|\s]+/g, '_');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const r1 = v => Math.round(v * 10) / 10, f2 = v => (Math.round(v * 100) / 100).toFixed(2);
const FONT = "'Noto Sans JP','Noto Sans CJK JP','Yu Gothic','Hiragino Sans','Meiryo',sans-serif";

export function piecesOf(app) { const entries = app.model.instances.map(inst => { let parts = []; try { parts = app.instanceParts(inst); } catch (e) { console.warn('piece', e); } return { inst, parts }; }); return collectPieces(entries, { rules: namingOf(app.project) }); }

// ---------- SVG（A4 横・紙の mm） ----------
export function pieceSvg(model, { project = '', date = new Date().toLocaleDateString('ja-JP'), px = null } = {}) {
  const o = []; const W = 297, H = 210; const ln = (x1, y1, x2, y2, w = 0.25, c = '#111', dash = '') => o.push(`<line x1="${r2(x1)}" y1="${r2(y1)}" x2="${r2(x2)}" y2="${r2(y2)}" stroke="${c}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
  const tx = (s, x, y, size = 2.6, { anchor = 'start', c = '#111', rot = 0, bold = false, cls = '' } = {}) => o.push(`<text x="${r2(x)}" y="${r2(y)}" font-size="${size}" text-anchor="${anchor}" fill="${c}"${bold ? ' font-weight="700"' : ''}${rot ? ` transform="rotate(${rot} ${r2(x)} ${r2(y)})"` : ''}${cls ? ` class="${cls}"` : ''}>${esc(s)}</text>`);
  const DIM = '#1d4ed8'; const tw = (s, size = 2.4) => [...String(s)].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? size : size * 0.58), 0);
  // 外枠と表題欄
  o.push(`<rect x="10" y="10" width="277" height="190" fill="none" stroke="#111" stroke-width="0.5"/>`);
  const tbY = 168; ln(10, tbY, 287, tbY, 0.5); ln(10, 179, 287, 179, 0.2); ln(10, 190, 287, 190, 0.2);
  const cell = (x, y, w, label, value, { big = false } = {}) => { ln(x + w, y, x + w, y + (y >= 190 ? 10 : 11), 0.2); tx(label, x + 1.5, y + 3.2, 2, { c: '#555' }); let size = big ? 5.2 : 3.3; const max = w - 3; while (size > 1.8 && tw(value, size) > max) size -= 0.2; tx(value, x + 1.5, y + (big ? 9.3 : 8.6) - (y >= 190 ? 0.6 : 0), size, { bold: big, cls: 'tb-' + label }); };
  cell(10, 168, 38, '部品番号', model.no, { big: true }); cell(48, 168, 82, '部材の名前', model.names.join('／') || '—'); cell(130, 168, 107, '鋼材・サイズ', `${model.kindName} ${model.spec}`); cell(237, 168, 50, '長さ', `${model.length} mm`);
  cell(10, 179, 38, '材質', model.material); cell(48, 179, 52, '仕上げ', model.finish || '—'); cell(100, 179, 30, '数量', `${model.qty}`); cell(130, 179, 50, '単重', `${model.each.toFixed(3)} kg`); cell(180, 179, 57, '合計の重量', `${model.total.toFixed(3)} kg`); cell(237, 179, 50, '穴の数', `${model.holeCount}`);
  cell(10, 190, 90, '案件', project || '—'); cell(100, 190, 80, '使う金具', model.marks.join(' ')); cell(180, 190, 57, '作成', date); cell(237, 190, 50, '図', 'ANGLEX 単品図');
  // 面の図
  const vs = model.views; const n = Math.max(1, vs.length); const AX = 32, AW = 176, AY = 16, AH = 148; const slot = Math.min(60, AH / n); const base = Math.max(8, Math.min(34, slot - 26)); const Lmax = Math.max(...vs.map(v => v.L), 1), Wmax = Math.max(...vs.map(v => v.W), 1);
  const sx = Math.min(AW / Lmax, 0.5, Math.max(base / Wmax, 0)) || AW / Lmax; let uniform = true; void Wmax;
  vs.forEach((v, i) => { const y0 = AY + i * slot; const hs = Math.max(8, Math.min(base, v.W * sx)); const sy = hs / v.W; if (Math.abs(sy - sx) > sx * 0.02) uniform = false; const X = x => AX + x * sx, Y = y => y0 + 17 + hs - y * sy; /* y は上向き */
    tx(`${v.label}　t ${v.t}`, AX, y0 + 3.4, 2.8, { bold: true }); if (v.callouts?.length) tx(v.callouts.join('、'), AX + tw(`${v.label}　t ${v.t}`, 2.8) + 4, y0 + 3.4, 2.5, { c: '#b91c1c', cls: 'callout' });
    // 外形
    o.push(`<polygon class="pd-outline" data-face="${esc(v.key)}" points="${v.outline.map(q => `${r2(X(q[0]))},${r2(Y(q[1]))}`).join(' ')}" fill="#f8fafc" stroke="#111" stroke-width="0.45" stroke-linejoin="round"/>`);
    for (const b of v.bevels || []) { o.push(`<polyline class="pd-bevel" data-end="${b.end}" points="${b.pts.map(q => `${r2(X(q[0]))},${r2(Y(q[1]))}`).join(' ')}" fill="none" stroke="#111" stroke-width="0.25" stroke-dasharray="1.2 0.8"/>`); }
    if (v.round) ln(X(0) - 2, Y(v.W / 2), X(v.L) + 2, Y(v.W / 2), 0.15, '#666', '4 1 0.6 1');
    // 穴
    for (const hh of v.holes) { const cx = X(hh.x), cy = Y(hh.y); const r = Math.max(0.8, Math.min(hh.d / 2 * sy, hs * 0.32, 3.2)); if (hh.rect) { const rw = Math.max(1.6, hh.rect.wx * sx), rh = Math.max(1.6, hh.rect.hy * sy); o.push(`<rect class="pd-hole" x="${r2(cx - rw / 2)}" y="${r2(cy - rh / 2)}" width="${r2(rw)}" height="${r2(rh)}" fill="#fff" stroke="#b91c1c" stroke-width="0.3"/>`); } else if (hh.slot) { const k = Math.min(3, hh.slot.len / hh.d); const rx = hh.slot.alongX ? r * k : r, ry = hh.slot.alongX ? r : r * k; o.push(`<rect class="pd-hole" x="${r2(cx - rx)}" y="${r2(cy - ry)}" width="${r2(rx * 2)}" height="${r2(ry * 2)}" rx="${r2(r)}" ry="${r2(r)}" fill="#fff" stroke="#b91c1c" stroke-width="0.3"/>`); } else o.push(`<circle class="pd-hole" cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(r)}" fill="#fff" stroke="#b91c1c" stroke-width="0.3"/>`); ln(cx - r - 0.8, cy, cx + r + 0.8, cy, 0.1, '#b91c1c'); ln(cx, cy - r - 0.8, cx, cy + r + 0.8, 0.1, '#b91c1c'); }
    // 寸法（上: 穴の位置の連なり。下: 全長。左: 面の幅。右: 穴の幅方向の位置）
    const yT = y0 + 12.5; const hd = (x1, x2, y, text, k = 0) => { ln(X(x1), y, X(x2), y, 0.15, DIM); for (const xx of [x1, x2]) { ln(X(xx), y - 1.2, X(xx), y + 1.2, 0.15, DIM); ln(X(xx) - 0.7, y + 0.7, X(xx) + 0.7, y - 0.7, 0.2, DIM); } const span = (x2 - x1) * sx; const up = tw(text) + 0.6 > span ? (k % 2 ? 5.6 : 3.2) : 0.8; tx(text, (X(x1) + X(x2)) / 2, y - up, 2.4, { anchor: 'middle', c: DIM, cls: 'pd-dim' }); if (up > 1) ln((X(x1) + X(x2)) / 2, y - up + 0.4, (X(x1) + X(x2)) / 2, y, 0.08, DIM); };
    if (v.holes.length) { v.xDims.forEach((d, k) => { hd(d.a, d.b, yT, d.text, k); if (d.n > 1) for (const t of d.ticks.slice(1, -1)) ln(X(t), yT - 0.8, X(t), yT + 0.8, 0.12, DIM); }); for (const xx of [...new Set(v.holes.map(q => q.x))]) ln(X(xx), yT + 1.2, X(xx), Y(v.W) - 0.6, 0.08, DIM, '0.8 0.8'); }
    const yB = y0 + 17 + hs + 5; ln(X(0), Y(0) + 0.8, X(0), yB + 1.2, 0.1, DIM); ln(X(v.L), Y(0) + 0.8, X(v.L), yB + 1.2, 0.1, DIM); hd(0, v.L, yB, `${v.L}`);
    const xL = AX - 6; ln(xL, Y(0), xL, Y(v.W), 0.15, DIM); for (const yy of [0, v.W]) { ln(xL - 1.2, Y(yy), AX - 0.8, Y(yy), 0.12, DIM); ln(xL - 0.7, Y(yy) + 0.7, xL + 0.7, Y(yy) - 0.7, 0.2, DIM); } tx(`${v.W}`, xL - 1.2, (Y(0) + Y(v.W)) / 2, 2.4, { anchor: 'middle', c: DIM, rot: -90, cls: 'pd-dim' });
    if (v.yDims.length) { const xR = X(v.L) + 6; ln(xR, Y(0), xR, Y(v.W), 0.15, DIM); for (const d of v.yDims) { for (const yy of d.ticks) { ln(X(v.L) + 0.8, Y(yy), xR + 1.2, Y(yy), 0.1, DIM); ln(xR - 0.6, Y(yy) + 0.6, xR + 0.6, Y(yy) - 0.6, 0.18, DIM); } tx(d.text, xR + 2, (Y(d.a) + Y(d.b)) / 2 + 0.9, 2.3, { c: DIM, cls: 'pd-dim' }); } }
    tx('始端', X(0), y0 + 17 + hs + 10.5, 2, { c: '#666' }); tx('終端', X(v.L), y0 + 17 + hs + 10.5, 2, { c: '#666', anchor: 'end' }); });
  // 断面
  const SX = 226, SY = 18, SS = 52; const sb = model.section.box; const k = Math.min(SS / Math.max(sb.w, 1), 40 / Math.max(sb.h, 1), 1.2); const ox = SX + (SS - sb.w * k) / 2 - sb.x0 * k, oy = SY + 6 + (40 + sb.h * k) / 2 + sb.y0 * k;
  tx('断面', SX, SY + 2.4, 2.8, { bold: true }); if (model.section.outline.length) o.push(`<polygon class="pd-section" points="${model.section.outline.map(q => `${r2(ox + q[0] * k)},${r2(oy - q[1] * k)}`).join(' ')}" fill="#e5e7eb" stroke="#111" stroke-width="0.4" stroke-linejoin="round"/>`); tx(model.spec, SX + SS / 2, SY + 53, 2.6, { anchor: 'middle' });
  // 注記
  let ny = SY + 62; tx('注記', SX, ny, 2.8, { bold: true }); ny += 4.6; const notes = [...model.notes, uniform ? `尺度 1 : ${r1(1 / sx)}` : '長さ方向を縮めて描いています（寸法の数字が正）', '寸法の単位は mm。穴の位置は始端と、面の手前の縁から']; const wrapN = (s, max = 56) => { const out = []; let cur = ''; for (const ch of s) { if (tw(cur + ch, 2.4) > max) { out.push(cur); cur = ch; } else cur += ch; } out.push(cur); return out; };
  for (const nt of notes) { for (const [i, l] of wrapN(nt).entries()) { if (ny > 163) break; tx((i ? '　' : '・') + l, SX, ny, 2.4, { cls: 'pd-note' }); ny += 3.8; } }
  const attr = px ? ` width="${px}" height="${Math.round(px * H / W)}"` : ''; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"${attr} font-family="${FONT}" data-piece="${esc(model.no)}"><rect width="${W}" height="${H}" fill="#fff"/>${o.join('')}</svg>`;
}
function r2(v) { return Math.round(v * 100) / 100; }

// ---------- DXF（実寸・部材 1 つ） ----------
export function pieceDxf(model) {
  const ents = []; const L = Math.max(...model.allViews.map(v => v.L), 1); const th = Math.max(5, Math.min(30, Math.round(L / 60))); const e = (t, s) => ents.push(`  0\n${t}\n${s}`);
  const line = (x1, y1, x2, y2, layer = 'OUTLINE') => e('LINE', `  8\n${layer}\n 10\n${r2(x1)}\n 20\n${r2(y1)}\n 30\n0\n 11\n${r2(x2)}\n 21\n${r2(y2)}\n 31\n0`); const circle = (x, y, r, layer = 'HOLE') => e('CIRCLE', `  8\n${layer}\n 10\n${r2(x)}\n 20\n${r2(y)}\n 30\n0\n 40\n${r2(r)}`); const arc = (x, y, r, a0, a1) => e('ARC', `  8\nHOLE\n 10\n${r2(x)}\n 20\n${r2(y)}\n 30\n0\n 40\n${r2(r)}\n 50\n${a0}\n 51\n${a1}`); /* 文字は 1 行に収め、ASCII 以外（日本語・φ・×）は \U+XXXX で書く（文字コードの指定が無い DXF なので、そのまま書くと CAD で化ける。改行が入ると図が壊れる） */ const dxfText = s => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/[^\x20-\x7e]/gu, c => { const cp = c.codePointAt(0); return cp > 0xffff ? '?' : '\\U+' + cp.toString(16).toUpperCase().padStart(4, '0'); }); const text = (x, y, s, hgt = th, layer = 'TEXT') => e('TEXT', `  8\n${layer}\n 10\n${r2(x)}\n 20\n${r2(y)}\n 30\n0\n 40\n${hgt}\n  1\n${dxfText(s)}`);
  let oy = 0; const gap = th * 9;
  for (const v of [...model.allViews].reverse()) { const Y = y => oy + y; v.outline.forEach((q, i) => { const n = v.outline[(i + 1) % v.outline.length]; line(q[0], Y(q[1]), n[0], Y(n[1])); }); for (const b of v.bevels || []) for (let i = 1; i < b.pts.length; i++) line(b.pts[i - 1][0], Y(b.pts[i - 1][1]), b.pts[i][0], Y(b.pts[i][1]), 'HIDDEN');
    for (const hh of v.holes) { if (hh.rect) { const a = hh.rect.wx / 2, b = hh.rect.hy / 2; line(hh.x - a, Y(hh.y - b), hh.x + a, Y(hh.y - b), 'HOLE'); line(hh.x + a, Y(hh.y - b), hh.x + a, Y(hh.y + b), 'HOLE'); line(hh.x + a, Y(hh.y + b), hh.x - a, Y(hh.y + b), 'HOLE'); line(hh.x - a, Y(hh.y + b), hh.x - a, Y(hh.y - b), 'HOLE'); } else if (hh.slot) { const r = hh.d / 2, half = (hh.slot.len - hh.d) / 2; if (hh.slot.alongX) { line(hh.x - half, Y(hh.y - r), hh.x + half, Y(hh.y - r), 'HOLE'); line(hh.x - half, Y(hh.y + r), hh.x + half, Y(hh.y + r), 'HOLE'); arc(hh.x + half, Y(hh.y), r, -90, 90); arc(hh.x - half, Y(hh.y), r, 90, 270); } else { line(hh.x - r, Y(hh.y - half), hh.x - r, Y(hh.y + half), 'HOLE'); line(hh.x + r, Y(hh.y - half), hh.x + r, Y(hh.y + half), 'HOLE'); arc(hh.x, Y(hh.y + half), r, 0, 180); arc(hh.x, Y(hh.y - half), r, 180, 360); } } else circle(hh.x, Y(hh.y), hh.d / 2); }
    // 寸法（線と数字。DIM レイヤ）
    const yT = Y(v.W) + th * 2.2; if (v.holes.length) for (const d of v.xDims) { line(d.a, yT, d.b, yT, 'DIM'); for (const t of d.ticks) line(t, yT - th * 0.5, t, yT + th * 0.5, 'DIM'); text((d.a + d.b) / 2 - d.text.length * th * 0.3, yT + th * 0.4, d.text, th * 0.8, 'DIM'); }
    const yB = Y(0) - th * 2.2; line(0, yB, v.L, yB, 'DIM'); line(0, yB - th * 0.5, 0, Y(0) - th * 0.3, 'DIM'); line(v.L, yB - th * 0.5, v.L, Y(0) - th * 0.3, 'DIM'); text(v.L / 2 - String(v.L).length * th * 0.3, yB + th * 0.4, `${v.L}`, th * 0.8, 'DIM');
    const xR = v.L + th * 2; for (const d of v.yDims) { line(xR, Y(d.a), xR, Y(d.b), 'DIM'); for (const t of d.ticks) line(xR - th * 0.5, Y(t), xR + th * 0.5, Y(t), 'DIM'); text(xR + th * 0.8, Y((d.a + d.b) / 2) - th * 0.4, d.text, th * 0.8, 'DIM'); }
    text(0, Y(v.W) + th * 4.2, `${v.label} t${v.t} W=${v.W}${v.callouts?.length ? '  ' + v.callouts.join(', ') : ''}`, th, 'TEXT'); oy += v.W + gap; }
  let ty = -th * 6; for (const s of [`${model.no}  ${model.kindName} ${model.spec}  L=${model.length}  ${model.material}  ${model.finish}`, `数量 ${model.qty}  単重 ${model.each.toFixed(3)} kg  合計 ${model.total.toFixed(3)} kg  使う金具 ${model.marks.join(' ')}`, ...(model.names.length ? [`部材の名前 ${model.names.join(' / ')}`] : []), ...model.notes]) { text(0, ty, s, th, 'TEXT'); ty -= th * 1.8; }
  return `  0\nSECTION\n  2\nHEADER\n  9\n$INSUNITS\n 70\n4\n  0\nENDSEC\n  0\nSECTION\n  2\nTABLES\n  0\nTABLE\n  2\nLAYER\n 70\n5\n  0\nLAYER\n  2\nOUTLINE\n 70\n0\n 62\n7\n  6\nCONTINUOUS\n  0\nLAYER\n  2\nHOLE\n 70\n0\n 62\n1\n  6\nCONTINUOUS\n  0\nLAYER\n  2\nHIDDEN\n 70\n0\n 62\n8\n  6\nCONTINUOUS\n  0\nLAYER\n  2\nDIM\n 70\n0\n 62\n5\n  6\nCONTINUOUS\n  0\nLAYER\n  2\nTEXT\n 70\n0\n 62\n3\n  6\nCONTINUOUS\n  0\nENDTAB\n  0\nENDSEC\n  0\nSECTION\n  2\nENTITIES\n${ents.join('\n')}\n  0\nENDSEC\n  0\nEOF\n`;
}

// ---------- 書き出し ----------
const fileOf = m => `${m.no}_${safe(m.spec)}_L${Math.round(m.length)}`;
export async function svgToPng(svg, w = 2000, hgt = 0) { const img = new Image(); const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); try { await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('図を画像にできませんでした')); img.src = url; }); const c = document.createElement('canvas'); c.width = w; c.height = hgt > 0 ? Math.round(hgt) : Math.round(w * 210 / 297); /* 高さを渡さないときは A4 横の比 */ const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); return { dataUrl: c.toDataURL('image/png'), w: c.width, h: c.height }; } finally { URL.revokeObjectURL(url); } }
export async function pieceDoc(app, pieces, { only = null } = {}) { const list = only ? pieces.filter(p => only.includes(p.no)) : pieces; const secs = [];
  if (!only) secs.push({ heading: '部品の一覧', table: { cols: [{ label: '部品番号', w: 8 }, { label: '鋼材', w: 11 }, { label: 'サイズ', w: 20 }, { label: '長さ mm', w: 8, align: 'right' }, { label: '材質', w: 7 }, { label: '仕上げ', w: 12 }, { label: '数量', w: 5, align: 'right' }, { label: '単重 kg', w: 8, align: 'right' }, { label: '重量 kg', w: 8, align: 'right' }, { label: '穴', w: 4, align: 'right' }, { label: '部材の名前', w: 22 }, { label: '使う金具', w: 12 }], rows: pieces.map(o => [o.no, o.kindName, o.spec, o.length, o.material, o.finish, o.qty, o.each.toFixed(3), o.total.toFixed(3), o.holeCount, o.names.join('／'), o.marks.join(' ')]), totals: [['部品の種類', `${pieces.length}`], ['数量の合計', `${pieces.reduce((s, o) => s + o.qty, 0)}`], ['重量の合計', `${f2(pieces.reduce((s, o) => s + o.total, 0))} kg`, true]] } });
  for (const p of list) { const png = await svgToPng(pieceSvg(pieceModel(p), { project: app.project?.name || '' })); const first = only && p === list[0]; secs.push({ pageBreak: !first, image: { dataUrl: png.dataUrl, w: first ? 630 : 680 } }); /* 幅は、A4 横の 1 ページに収まる大きさ（先頭は題字の分だけ小さく） */ }
  return { title: only && list.length === 1 ? `単品図 ${list[0].no}` : '単品図（部材ごとの図面）', subtitle: app.project?.name || '', landscape: true, footer: 'ANGLEX 単品図', meta: only ? [] : [['作成', new Date().toLocaleDateString('ja-JP')], ['部品の種類', `${pieces.length}`]], sections: secs }; }
export async function exportPiecesPDF(app, { only = null } = {}) { const pieces = piecesOf(app); if (!pieces.length) { toast('図面にする鋼材がありません。先に 3D に部材を置いてください', 'warn'); return; } try { const t = toast(`単品図を作っています（${only ? only.length : pieces.length} 枚）…`, 'info', 60000); const doc = await pieceDoc(app, pieces, { only }); t?.remove?.(); await downloadPdf(`${app.project?.name || 'ANGLEX'}_単品図${only && only.length === 1 ? '_' + only[0] : ''}.pdf`, doc); toast('単品図（PDF）を書き出しました', 'ok'); } catch (e) { console.warn(e); toast('単品図を書き出せませんでした: ' + e.message, 'bad'); } }
export function buildPiecesZip(app) { const pieces = piecesOf(app); const files = {}; for (const p of pieces) { const m = pieceModel(p); files[`${fileOf(m)}.dxf`] = strToU8(pieceDxf(m)); files[`${fileOf(m)}.svg`] = strToU8('<?xml version="1.0" encoding="UTF-8"?>\n' + pieceSvg(m, { project: app.project?.name || '' })); } files['部品の一覧.csv'] = strToU8(csv([PIECE_HEAD, ...pieceTable(pieces)])); return { pieces, files, zip: zipSync(files) }; }
export function exportPiecesZip(app) { const { pieces, zip } = buildPiecesZip(app); if (!pieces.length) { toast('図面にする鋼材がありません。先に 3D に部材を置いてください', 'warn'); return; } download(`${safe(app.project?.name)}_単品図.zip`, new Blob([zip], { type: 'application/zip' })); toast(`単品図を書き出しました（部材ごとの DXF・SVG ${pieces.length} 組と一覧）`, 'ok'); }
export function exportPiecesCSV(app) { const pieces = piecesOf(app); download(`${app.project?.name || 'ANGLEX'}_部品の一覧.csv`, csv([PIECE_HEAD, ...pieceTable(pieces)]), 'text/csv'); toast('部品の一覧（CSV）を書き出しました', 'ok'); }

// ---------- 画面 ----------
let cssDone = false;
function ensureCss() { if (cssDone) return; cssDone = true; const st = document.createElement('style'); st.textContent = `
.modal.piecedwg{width:min(1320px,97vw)}
.pd-top{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:8px;font-size:12.5px}.pd-top .spacer{flex:1}
.pd-main{display:grid;grid-template-columns:minmax(300px,36%) 1fr;gap:10px;height:66vh}
.pd-list{overflow:auto;border:1px solid var(--line-faint,#e5e2d8);border-radius:6px;background:#fff}
.pd-list table{width:100%;border-collapse:collapse;font-size:12px}.pd-list th{position:sticky;top:0;background:#f3f1ea;text-align:left;padding:5px 6px;white-space:nowrap}
.pd-list td{padding:4px 6px;border-top:1px solid var(--line-faint,#eceae2);white-space:nowrap}.pd-list td.num{text-align:right;font-variant-numeric:tabular-nums}
.pd-list tr{cursor:pointer}.pd-list tr.on td{background:#e0ecff}.pd-list tr:hover td{background:#f4f7fb}.pd-list tr.on:hover td{background:#d3e3fd}
.pd-view{overflow:auto;border:1px solid var(--line-faint,#e5e2d8);border-radius:6px;background:#6b7280;padding:10px;display:flex;align-items:flex-start;justify-content:center}
.pd-view svg{width:min(100%,calc((66vh - 24px) * 297 / 210));height:auto;flex:none;box-shadow:0 2px 10px rgba(0,0,0,.35);background:#fff}
@media (max-width:900px){.pd-main{grid-template-columns:1fr;height:auto}.pd-list{max-height:30vh}.pd-view svg{width:100%}}
`; document.head.appendChild(st); }
export function openPieceDrawings(app, { no = null } = {}) {
  ensureCss(); if (document.querySelector('.modal.piecedwg')) return null; const pieces = piecesOf(app); let cur = no && pieces.find(p => p.no === no) ? no : pieces[0]?.no;
  // 3D で選んでいる金具があれば、その金具の部品から見せる
  if (!no && app.selection?.size === 1) { const id = [...app.selection][0]; const hit = pieces.find(p => p.uses.some(u => u.instId === id)); if (hit) cur = hit.no; }
  const view = h('div', { class: 'pd-view' }); const tb = h('tbody'); const info = h('span', { class: 'muted', 'data-pd': 'info' });
  const show = () => { const p = pieces.find(x => x.no === cur); view.innerHTML = p ? pieceSvg(pieceModel(p), { project: app.project?.name || '' }) : ''; for (const tr of tb.children) tr.classList.toggle('on', tr.dataset.no === cur); info.textContent = p ? `${p.no}: ${p.kindName} ${p.spec} × ${p.length} mm、${p.qty} 本（${p.marks.join(' ')}）` : ''; };
  for (const p of pieces) tb.append(h('tr', { 'data-no': p.no, onClick: () => { cur = p.no; show(); } }, h('td', {}, p.no), h('td', {}, p.spec), h('td', { class: 'num' }, p.length), h('td', { class: 'num' }, p.qty), h('td', { class: 'num' }, p.holeCount || ''), h('td', {}, p.names.slice(0, 2).join('／') + (p.names.length > 2 ? ' ほか' : ''))));
  const total = pieces.reduce((s, o) => s + o.qty, 0);
  const body = h('div', {}, h('div', { class: 'pd-top' }, h('b', { 'data-pd': 'count' }, `部品 ${pieces.length} 種類・${total} 本`), info, h('span', { class: 'spacer' }),
    h('button', { class: 'btn primary', 'data-act': 'pd-pdf-all', disabled: !pieces.length, onClick: () => exportPiecesPDF(app) }, '全部を PDF（1 部材 1 ページ）'), h('button', { class: 'btn', 'data-act': 'pd-pdf-one', disabled: !pieces.length, onClick: () => exportPiecesPDF(app, { only: [cur] }) }, 'この 1 枚を PDF'), h('button', { class: 'btn', 'data-act': 'pd-zip', disabled: !pieces.length, onClick: () => exportPiecesZip(app) }, 'DXF・SVG（部材ごと・ZIP）'), h('button', { class: 'btn', 'data-act': 'pd-csv', disabled: !pieces.length, onClick: () => exportPiecesCSV(app) }, '一覧 CSV')),
    pieces.length ? h('div', { class: 'pd-main' }, h('div', { class: 'pd-list' }, h('table', {}, h('thead', {}, h('tr', {}, ...['番号', 'サイズ', '長さ', '数量', '穴', '部材の名前'].map(x => h('th', {}, x)))), tb)), view) : h('div', { class: 'muted' }, '図面にする鋼材がまだありません。形鋼や板を使う金具を置くと、ここに並びます。'),
    h('div', { class: 'muted small', style: { marginTop: '6px' } }, '同じ鋼材・同じ長さ・同じ穴と切り口の部材は、1 つの部品番号にまとめています。長い部材は長さ方向を縮めて描きます（寸法の数字が正）。DXF は実寸です。'));
  show(); return modal({ title: '単品図（部材ごとの図面）', wide: true, body, cls: 'piecedwg' });
}
