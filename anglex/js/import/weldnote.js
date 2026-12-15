// 図面に「溶接の指示」が載っているかを調べる。載っていないときは、読込の画面・通知・確認リスト（3D の旗）で知らせる
// 探すもの:
//   文字   … 溶接・隅肉・全周・脚長・開先・WELD など。記号 ▷ ◁ ⊿（脚長の数字つきも）。DXF・SVG・PDF・スキャン（OCR で読めた分）
//   名前   … 画層・ブロックの名前（WELD・溶接・YOUSETSU）。DXF だけ
//   図形   … 溶接記号らしい小さな直角三角形（線 2 本 + 基線、または閉じた三角）。DXF・SVG だけ。数字が添えてあれば「あり」、三角だけなら「はっきりしない」
// 結果（status）:
//   found  … 指示あり（アラートは出さない）
//   weak   … はっきりしない（△3 のように改訂の印かもしれない記号だけ、または数字のない三角だけ）
//   none   … 見つからない
//   unread … 読めない（スキャン図面・文字のない PDF。OCR は鋼材・穴・長さだけが対象なので、「ない」とは言えない）
// 限界: 線で描いた溶接記号は PDF からは読めない（文字だけを見る）。三角のリブ板を溶接記号と取り違えることがある（だから三角だけでは「あり」にしない）
// 入・切: 初めは切ってある（読込の画面にも、確認リストにも、3D にも出さない）。入れるには、開くアドレスの末尾に ?weldnote=1 を付ける
//   （そのブラウザでは入ったままになる。切るのは ?weldnote=0）。テストや撮影では globalThis.__anglexWeldNote = true / false で決められる
export function weldNoteOn() { if (typeof globalThis.__anglexWeldNote === 'boolean') return globalThis.__anglexWeldNote; try { const q = new URLSearchParams(globalThis.location?.search || '').get('weldnote'); if (q === '1' || q === '0') globalThis.localStorage?.setItem('anglex.weldNote', q); return globalThis.localStorage?.getItem('anglex.weldNote') === '1'; } catch { return false; } }
const nk = s => String(s ?? '').normalize('NFKC');
const WORD = /溶接|熔接|隅肉|すみ肉|スミ肉|全周|脚長|のど厚|開先|突合せ|突き合わせ|突合わせ|ビード|裏当|裏はつり|WELD|FILLET|\bC\.?J\.?P\b|\bP\.?J\.?P\b|\bF\.W\.?(?![A-Za-z])/i;
const SYM = /[▷◁⊿◺◿◣◢]/;
const SIZE_RE = /(?:[▷◁⊿◺◿◣◢]|隅肉|すみ肉|スミ肉|脚長)\s*[=:：]?\s*(\d{1,2}(?:\.\d)?)(?!\d|\s*(?:箇所|か所|ヶ所|カ所|本|個))|(\d{1,2}(?:\.\d)?)\s*[▷◁⊿◺◿◣◢]/gi;
const MAYBE = /[△▽]\s*(\d{1,2})(?!\d)/g; // △1・△2 は改訂の印が多い。3 以上だけ「溶接かもしれない」に数える
const NAME = /weld|溶接|熔接|ヨウセツ|yo?u?se[tc]su/i;
const okSize = v => v >= 3 && v <= 25;
export const WELD_STATUS_JA = { found: '指示あり', weak: 'はっきりしない', none: '見つからない', unread: '読めない' };

// 文字 1 つを調べる → { strong, weak, sizes }
export function weldInText(text) {
  const t = nk(text); const out = { strong: false, weak: false, sizes: [] }; if (!t.trim()) return out;
  if (WORD.test(t) || SYM.test(t)) out.strong = true;
  let m; SIZE_RE.lastIndex = 0; while ((m = SIZE_RE.exec(t))) { const v = +(m[1] ?? m[2]); if (okSize(v)) out.sizes.push(v); }
  if (!out.strong) { MAYBE.lastIndex = 0; while ((m = MAYBE.exec(t))) { if (+m[1] >= 3 && okSize(+m[1])) out.weak = true; } }
  return out;
}

// 溶接記号らしい直角三角形を探す。lines: [{a, b}]、tris: [[p, q, r]]（閉じた 3 点の折れ線）、size: 文字の高さの目安
function rightTriangles(lines, tris, size, lim) {
  const D = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]); const out = []; const seen = new Set();
  const lo = size * 0.4, hi = size * 6; const tol = Math.max(size * 0.06, 1e-6);
  const judge = (p, q, r) => { const s = [D(p, q), D(q, r), D(r, p)].sort((x, y) => x - y); const [a, b, c] = s; if (!(c >= lo && c <= hi) || a < c * 0.3) return false; if (Math.abs(a * a + b * b - c * c) > 0.08 * c * c) return false; /* 直角 */ return a / b >= 0.45; /* 細い矢じりは除く */ };
  const push = (p, q, r) => { const cx = (p[0] + q[0] + r[0]) / 3, cy = (p[1] + q[1] + r[1]) / 3; const k = Math.round(cx / tol / 4) + ',' + Math.round(cy / tol / 4); if (seen.has(k)) return; seen.add(k); out.push({ c: [cx, cy], size: Math.max(D(p, q), D(q, r), D(r, p)) }); };
  for (const [p, q, r] of tris) if (judge(p, q, r)) push(p, q, r);
  // 線 2 本が 1 点で会い、残りの 2 点を 1 本の線（基線）が通る形
  const short = lines.filter(l => { const d = D(l.a, l.b); return d >= lo * 0.5 && d <= hi; }); if (short.length > lim) return out;
  const cell = tol * 2; const at = new Map(); const ends = [];
  short.forEach((l, i) => { for (const [p, o] of [[l.a, l.b], [l.b, l.a]]) { const e = { i, p, o, kx: Math.round(p[0] / cell), ky: Math.round(p[1] / cell) }; ends.push(e); const k = e.kx + ',' + e.ky; (at.get(k) || at.set(k, []).get(k)).push(e); } });
  const onSeg = (p, l) => { const vx = l.b[0] - l.a[0], vy = l.b[1] - l.a[1]; const L2 = vx * vx + vy * vy; if (!L2) return false; const t = ((p[0] - l.a[0]) * vx + (p[1] - l.a[1]) * vy) / L2; if (t < -0.02 || t > 1.02) return false; return Math.hypot(p[0] - (l.a[0] + t * vx), p[1] - (l.a[1] + t * vy)) <= tol * 1.5; };
  for (const A of ends) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const list = at.get((A.kx + dx) + ',' + (A.ky + dy)); if (!list || list.length > 16) continue;
    for (const B of list) { if (B.i <= A.i || D(A.p, B.p) > tol * 2) continue; if (!judge(A.p, A.o, B.o)) continue; const la = short[A.i], lb = short[B.i]; if (lines.some(l => l !== la && l !== lb && onSeg(A.o, l) && onSeg(B.o, l))) push(A.p, A.o, B.o); } }
  return out;
}

// 図面 1 枚を調べる。src = { kind: 'dxf' | 'pdf' | 'scan', texts: [{ text, pos?, layer?, h? }], layers?: [名前], blocks?: [名前], entities?: DXF の図形 }
export function weldNotesOf(src) {
  const kind = src?.kind || 'dxf'; const texts = (src?.texts || []).filter(t => t && nk(t.text).trim()); const hits = [], weak = [], sizes = [];
  for (const t of texts) { const r = weldInText(t.text); if (r.strong) hits.push({ by: 'text', text: nk(t.text).trim().slice(0, 60) }); else if (r.weak) weak.push({ by: 'text', text: nk(t.text).trim().slice(0, 60) }); if (r.strong) sizes.push(...r.sizes); }
  for (const n of src?.layers || []) if (NAME.test(nk(n))) hits.push({ by: 'layer', text: String(n) });
  for (const n of src?.blocks || []) if (NAME.test(nk(n))) hits.push({ by: 'block', text: String(n) });
  let shapes = 0, shapesWithSize = 0;
  if (kind === 'dxf' && src?.entities?.length) { try {
    const ents = src.entities; const hs = texts.map(t => +t.h).filter(v => v > 0).sort((a, b) => a - b); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const lines = [], tris = [];
    const ext = p => { if (isFinite(p[0]) && isFinite(p[1])) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } };
    for (const e of ents) { if (e.type === 'LINE' && e.a && e.b) { lines.push({ a: e.a, b: e.b }); ext(e.a); ext(e.b); } else if (e.type === 'LWPOLYLINE' && e.pts?.length >= 2 && !e.hatch && !e.spline) { if (e.pts.length === 3 && e.closed) tris.push(e.pts); else { const n = e.pts.length; for (let k = 0; k < (e.closed ? n : n - 1); k++) { if (e.bulges?.[k]) continue; lines.push({ a: e.pts[k], b: e.pts[(k + 1) % n] }); } } e.pts.forEach(ext); } }
    const size = hs.length ? hs[Math.floor(hs.length / 2)] : Math.max(x1 - x0, y1 - y0) * 0.004;
    if (size > 0 && isFinite(size) && lines.length + tris.length <= 60000) { const found = rightTriangles(lines, tris, size, 8000);
      const nums = texts.filter(t => t.pos && /^\d{1,2}(?:\.\d)?$/.test(nk(t.text).trim()) && okSize(+nk(t.text).trim()));
      for (const s of found) { shapes++; const near = nums.find(t => Math.hypot(t.pos[0] - s.c[0], t.pos[1] - s.c[1]) <= Math.max(s.size * 2.5, size * 3)); if (near) { shapesWithSize++; sizes.push(+nk(near.text).trim()); } }
      if (shapesWithSize) hits.push({ by: 'shape', text: `溶接記号らしい三角と数字 ${shapesWithSize} 個` }); else if (shapes) weak.push({ by: 'shape', text: `溶接記号らしい三角 ${shapes} 個（数字なし）` }); }
  } catch (e) { console.warn('weld shapes', e); } }
  const status = hits.length ? 'found' : kind === 'scan' ? 'unread' : weak.length ? 'weak' : 'none';
  const uniq = [...new Set(sizes)].sort((a, b) => a - b);
  return { status, kind, n: hits.length, sizes: uniq, size: uniq.length === 1 ? uniq[0] : null, hits: hits.slice(0, 40), weak: weak.slice(0, 20), shapes, looked: { texts: texts.length, layers: (src?.layers || []).length, blocks: (src?.blocks || []).length, shapes: kind === 'dxf' } };
}

// 読み込んだ図面（app.drawing の形）から調べる
export function weldNotesOfDrawing(d) {
  if (!d) return null;
  if (d.kind === 'pdf') { const items = d.pdf?.items || []; if (d.pdf?.rasterOnly || !items.length) return weldNotesOf({ kind: 'scan', texts: [] }); return weldNotesOf({ kind: 'pdf', texts: items.map(i => ({ text: i.text })) }); }
  const dxf = d.dxf; if (!dxf) return null; const ents = dxf.entities || [];
  const texts = ents.filter(e => e.text && (e.type === 'TEXT' || e.type === 'DIMENSION')).map(e => ({ text: e.text, pos: e.pos, layer: e.layer, h: e.type === 'TEXT' ? e.h : 0 }));
  if (d.raster) return weldNotesOf({ kind: 'scan', texts });
  const used = new Set(ents.map(e => e.layer).filter(Boolean)); return weldNotesOf({ kind: 'dxf', texts, layers: [...used], blocks: Object.keys(dxf.inserted || {}), entities: ents });
}

// 画面に出す文。level: 'warn'（アラート）/ 'ok'
export function weldNoteMessage(wn, { def = 6 } = {}) {
  if (!wn) return null; const what = wn.kind === 'pdf' ? '文字（溶接・隅肉・全周・脚長・▷ など）' : '文字（溶接・隅肉・全周・脚長・▷ など）、画層とブロックの名前、溶接記号らしい三角の図形';
  const ask = `溶接は、標準の値（すみ肉・脚長 ${def} mm）で仮に入れます。溶接の要否・脚長・範囲（全周／片側）・工場／現場を、設計者か元の図面で確かめてください。`;
  if (wn.status === 'found') { const by = { text: 0, layer: 0, block: 0, shape: 0 }; for (const x of wn.hits) by[x.by]++; const parts = [by.text ? `文字 ${by.text} 件` : null, by.layer ? `画層 ${by.layer} 件` : null, by.block ? `ブロック ${by.block} 件` : null, by.shape ? '三角の記号と数字' : null].filter(Boolean).join('・');
    return { level: 'ok', short: `溶接の指示: あり（${parts}${wn.sizes.length ? `。脚長 ${wn.sizes.join('・')} mm` : ''}）`, title: '溶接の指示が見つかりました', body: [`${parts}${wn.sizes.length ? `。読めた脚長は ${wn.sizes.join('・')} mm` : ''}。どの溶接の指示かは、図面で確かめてください。`], examples: wn.hits.filter(x => x.by === 'text').slice(0, 3).map(x => x.text) }; }
  if (wn.status === 'none') return { level: 'warn', short: '溶接の指示が見つかりません', title: 'この図面には、溶接の指示が見つかりません', body: [`${what}を探しましたが、ありませんでした（文字 ${wn.looked.texts} 個を見ました）。`, wn.kind === 'pdf' ? '線で描いた溶接記号は、PDF からは読めません。記号だけで指示している図面なら、この知らせは出たままになります。' : null, ask].filter(Boolean), examples: [] };
  if (wn.status === 'weak') return { level: 'warn', short: '溶接の指示かどうか、はっきりしません', title: '溶接の指示かどうか、はっきりしません', body: [`はっきりした指示（溶接・隅肉・全周・脚長・▷ と数字）はありません。溶接かもしれないものが ${wn.weak.length} 件あります（${wn.weak.slice(0, 3).map(x => x.text).join('、')}）。△ と数字は改訂の印のこともあり、三角だけの図形はリブ板のこともあります。`, ask], examples: wn.weak.slice(0, 3).map(x => x.text) };
  return { level: 'warn', short: '溶接の指示を読めません（スキャン図面）', title: 'スキャン図面からは、溶接の指示を読めません', body: ['画像の図面では、文字の読み取り（OCR）は鋼材・穴・長さだけが対象です。溶接記号は読めないので、「ある」とも「ない」とも言えません。', ask], examples: [] };
}

// 置いた部材に残す印（確認リストの 1 行になる）。指示があるときは残さない
export function weldNoteMark(wn, file) { if (!wn || wn.status === 'found') return null; return { status: wn.status, kind: wn.kind, file: String(file || '').slice(0, 80) }; }
export function weldNoteLabel(mark) { if (!mark) return ''; const f = mark.file ? `（${mark.file}）` : ''; return mark.status === 'unread' ? `スキャン図面から溶接の指示を読めません${f}。溶接は標準の値で仮に入れています` : mark.status === 'weak' ? `図面の溶接の指示が、はっきりしません${f}。溶接は標準の値で仮に入れています` : `図面に溶接の指示がありません${f}。溶接は標準の値で仮に入れています`; }
