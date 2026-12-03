// 1 枚のレポート (A4 横) を画像にする。地図の今の見た目、主な数字、時間帯別の線、棒の一覧を 1 枚にまとめ、PNG で保存するか、そのまま印刷 (PDF 保存) する。
// spec: { title, sub, brand, image: HTMLCanvasElement, caption, kpis: [{ n, v, u, s }], line: { title, series: [{ n, c, v[24] }], marks: [{ h, n }], labels: [横軸の文字 (あれば点の数はこの長さ)] }, bars: [{ title, unit, rows: [{ n, a, b }], la, lb }], notes: [text], footer }
const W = 1123, H = 794, K = 2, INK = '#1b2433', SUB = '#5d6b82', LINE = '#d9dfe9', A = '#f08a24', B = '#3d7fd9';
const fmt = v => Math.round(v).toLocaleString('ja-JP');

export function drawReport(spec) {
  const c = document.createElement('canvas'); c.width = W * K; c.height = H * K; const g = c.getContext('2d'); g.scale(K, K); g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); g.textBaseline = 'alphabetic';
  const font = (px, w = 400) => { g.font = `${w} ${px}px "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif`; };
  const text = (t, x, y, px, col = INK, w = 400, al = 'left') => { font(px, w); g.fillStyle = col; g.textAlign = al; g.fillText(t, x, y); };
  const fit = (t, mw) => { let s = String(t); if (g.measureText(s).width <= mw) return s; while (s.length > 1 && g.measureText(s + '…').width > mw) s = s.slice(0, -1); return s + '…'; };
  const wrap = (t, x, y, mw, lh, px, col = SUB) => { font(px); g.fillStyle = col; g.textAlign = 'left'; let line = ''; for (const ch of String(t)) { if (g.measureText(line + ch).width > mw) { g.fillText(line, x, y); y += lh; line = ch; } else line += ch; } if (line) { g.fillText(line, x, y); y += lh; } return y; };
  const box = (x, y, w, h, fill = '#f6f8fb') => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, 8); g.fill(); };
  // 見出し
  g.fillStyle = '#10182a'; g.fillRect(0, 0, W, 66); g.fillStyle = '#ffc400'; g.fillRect(0, 66, W, 3);
  text(spec.title, 24, 30, 21, '#ffffff', 700); font(12.5); text(fit(spec.sub ?? '', W - 330), 24, 52, 12.5, '#c9d6ea'); text(spec.brand ?? '', W - 24, 30, 12, '#ffd94d', 600, 'right'); text(spec.date ?? '', W - 24, 50, 10.5, '#9fb3d1', 400, 'right');
  // 地図
  const ix = 24, iy = 84, iw = 556, ih = 348; box(ix, iy, iw, ih, '#e9edf3');
  if (spec.image) { const s = spec.image, sr = s.width / s.height, dr = iw / ih, sw = sr > dr ? s.height * dr : s.width, shh = sr > dr ? s.height : s.width / dr; g.save(); g.beginPath(); g.roundRect(ix, iy, iw, ih, 8); g.clip(); g.drawImage(s, (s.width - sw) / 2, (s.height - shh) / 2, sw, shh, ix, iy, iw, ih); g.restore(); }
  text(fit(spec.caption ?? '', iw), ix, iy + ih + 15, 10, SUB);
  // 主な数字
  const kx = 598, kw = (W - 24 - kx - 16) / 3; (spec.kpis ?? []).slice(0, 6).forEach((k, i) => { const x = kx + (i % 3) * (kw + 8), y = 84 + Math.floor(i / 3) * 78; box(x, y, kw, 70); text(k.n, x + 10, y + 18, 10.5, SUB); font(21, 700); const vw = g.measureText(k.v).width; text(k.v, x + 10, y + 44, 21, INK, 700); text(k.u ?? '', x + 14 + vw, y + 44, 10.5, SUB); font(9.5); text(fit(k.s ?? '', kw - 18), x + 10, y + 60, 9.5, SUB); });
  // 時間帯別の線
  if (spec.line) { const x0 = kx, y0 = 252, w = W - 24 - kx, h = 196, L = 40, mx = Math.max(1e-6, ...spec.line.series.flatMap(s => [...s.v])), NX = spec.line.labels?.length ?? 24, X = hh => x0 + L + (hh + 0.5) / NX * (w - L - 8), Y = v => y0 + h - 22 - v / mx * (h - 54);
    text(spec.line.title, x0, y0 + 12, 11.5, INK, 600); g.lineWidth = 1; for (const t of [0, 0.5, 1]) { g.strokeStyle = LINE; g.beginPath(); g.moveTo(x0 + L, Y(mx * t)); g.lineTo(x0 + w - 8, Y(mx * t)); g.stroke(); text(fmt(mx * t), x0 + L - 5, Y(mx * t) + 3, 9, SUB, 400, 'right'); }
    if (spec.line.labels) spec.line.labels.forEach((t, i) => { if (t) text(t, X(i), y0 + h - 8, 9, SUB, 400, 'center'); }); else for (let hh = 0; hh < 24; hh += 3) text(`${hh}時`, X(hh), y0 + h - 8, 9, SUB, 400, 'center');
    (spec.line.marks ?? []).forEach((m, mi) => { g.strokeStyle = '#9aa6b8'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(m.h - 0.5), y0 + 26); g.lineTo(X(m.h - 0.5), y0 + h - 22); g.stroke(); g.setLineDash([]); text(m.n, X(m.h - 0.5) + 3, y0 + 34 + (mi % 3) * 11, 9, SUB); });
    spec.line.series.forEach((s, i) => { g.strokeStyle = s.c; g.lineWidth = 2.2; g.beginPath(); [...s.v].forEach((v, hh) => (hh ? g.lineTo(X(hh), Y(v)) : g.moveTo(X(hh), Y(v)))); g.stroke(); g.fillStyle = s.c; g.fillRect(x0 + w - 150 + i * 78, y0 + 5, 9, 9); text(s.n, x0 + w - 137 + i * 78, y0 + 13, 9.5, SUB); }); }
  // 棒の一覧 (2 つまで)
  (spec.bars ?? []).slice(0, 2).forEach((bl, bi) => { const x0 = 24 + bi * 372, y0 = 474, w = 356; text(bl.title, x0, y0 + 12, 11.5, INK, 600); const rows = bl.rows.slice(0, 9), mx = Math.max(1e-6, ...rows.flatMap(r => [r.a, r.b ?? 0]));
    if (bl.la) { g.fillStyle = A; g.fillRect(x0 + w - 150, y0 + 4, 9, 9); text(bl.la, x0 + w - 137, y0 + 12, 9.5, SUB); if (bl.lb) { g.fillStyle = B; g.fillRect(x0 + w - 72, y0 + 4, 9, 9); text(bl.lb, x0 + w - 59, y0 + 12, 9.5, SUB); } }
    const nw = bl.nw ?? 104, bx = x0 + nw + 6, bw = w - nw - 6 - (rows.some(r => r.b != null) ? 108 : 72);
    rows.forEach((r, i) => { const y = y0 + 30 + i * 26; font(10.5); text(fit(r.n, nw), x0, y + 9, 10.5, INK); g.fillStyle = '#eef1f6'; g.fillRect(bx, y, bw, 14); g.fillStyle = A; g.fillRect(bx, y, bw * r.a / mx, r.b != null ? 7 : 14); if (r.b != null) { g.fillStyle = B; g.fillRect(bx, y + 7, bw * r.b / mx, 7); }
      text(fmt(r.a) + (r.b != null ? ` / ${fmt(r.b)}` : '') + (bl.unit ? ` ${bl.unit}` : ''), x0 + w, y + 10, 10, SUB, 400, 'right'); }); });
  // 注記
  { const x0 = 768, y0 = 474, w = W - 24 - x0; box(x0, y0, w, 262); text('読み方の注意', x0 + 12, y0 + 20, 11.5, INK, 600); let y = y0 + 40; for (const n of spec.notes ?? []) { y = wrap('・' + n, x0 + 12, y, w - 24, 14.5, 9.5) + 4; if (y > y0 + 250) break; } }
  g.strokeStyle = LINE; g.lineWidth = 1; g.beginPath(); g.moveTo(24, H - 34); g.lineTo(W - 24, H - 34); g.stroke(); font(9); text(fit(spec.footer ?? '', W - 48), 24, H - 18, 9, SUB);
  return c;
}

// 画面に出して、保存・印刷できるようにする
export function showReport(spec, name = 'report') {
  document.getElementById('report-modal')?.remove(); const c = drawReport(spec), m = document.createElement('div'); m.id = 'report-modal';
  m.innerHTML = `<div class="rp-bar"><b>レポート（A4 横）</b><button data-a="png">PNG で保存</button><button data-a="print">印刷 / PDF で保存</button><button data-a="close">閉じる</button></div><div class="rp-body"></div>`;
  const img = new Image(); img.src = c.toDataURL('image/png'); img.alt = spec.title; m.querySelector('.rp-body').appendChild(img); document.body.appendChild(m);
  m.addEventListener('click', e => { const a = e.target.dataset?.a; if (a === 'close' || e.target === m) m.remove(); if (a === 'png') c.toBlob(b => { const u = URL.createObjectURL(b), l = document.createElement('a'); l.href = u; l.download = `${name}.png`; l.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }, 'image/png');
    if (a === 'print') { document.body.classList.add('printing-report'); const done = () => { document.body.classList.remove('printing-report'); window.removeEventListener('afterprint', done); }; window.addEventListener('afterprint', done); window.print(); } });
  return c;
}
