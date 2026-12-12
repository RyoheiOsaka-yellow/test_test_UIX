// 部材リスト（拾い出し表）の読込: CSV / TSV / XLSX の表から 鋼材仕様・長さ・数量・符号・備考 の列を見つけ、部材候補にする。
// 既存の拾い出し表（Excel）をそのまま 3D・重量・見積へ流せる。列名は日本語・英語のゆらぎを吸収。見出しがなくても各行の文字から仕様を探す
import { specsInText, featuresInText, applyRisk } from './recognize.js';
export function parseDelimited(text) { const t = String(text).replace(/^﻿/, ''); const first = t.split(/\r?\n/).slice(0, 5).join('\n'); const delim = (first.match(/\t/g) || []).length >= (first.match(/,/g) || []).length ? ((first.match(/\t/g) || []).length ? '\t' : ',') : ','; const d = (first.match(/;/g) || []).length > (first.match(new RegExp(delim, 'g')) || []).length ? ';' : delim;
  const rows = []; let row = [], cur = '', q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === d) { row.push(cur); cur = ''; } else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (c !== '\r') cur += c; } if (cur !== '' || row.length) { row.push(cur); rows.push(row); } return rows.filter(r => r.some(c => String(c).trim() !== '')); }
const COLS = { spec: /仕様|規格|鋼材|部材名|品名|名称|断面|spec|size|profile|section|description/i, length: /長さ|全長|^\s*L\s*([(（\[]\s*m?m\s*[)）\]])?\s*$|length|len/i, qty: /数量|本数|個数|員数|台数|qty|quantity|^\s*数\s*$|pcs/i, mark: /符号|記号|マーク|部材番号|mark|^\s*no\.?\s*$|番号|id/i, note: /備考|加工|穴|摘要|note|remark|comment/i, material: /材質|material/i, finish: /仕上|表面処理|めっき|メッキ|finish|coating/i };
const LEN_WEAK = /寸法/; /* 「寸法」は長さの列とは限らない（L-50x50x6 のような仕様が入ることが多い）。「長さ・全長・length」の列があればそちらを使う */
const half = v => String(v ?? '').replace(/[０-９Ａ-Ｚａ-ｚ．＝－]/g, c => (c === '．' ? '.' : String.fromCharCode(c.charCodeAt(0) - 0xFEE0)));
const num = v => { const m = half(v).replace(/[,，\s]/g, '').match(/-?\d+(?:\.\d+)?/); return m ? +m[0] : null; };
// 長さの欄を mm で読む。「1.2m」→ 1200、「120cm」→ 1200、「L=1200」「1,200 mm」→ 1200。単位が欄に無ければ見出しの単位（unit: 1 / 10 / 1000）を使う。
// 仕様（L-50x50x6 など）が入っている欄では、仕様の数字を長さにしない（「L=1200」と書いてあるときだけ読む）。0 以下・読めないときは null
export function lengthOf(cell, unit = 1) {
  const raw = half(cell).trim(); if (!raw) return null;
  if (specsInText(raw).length) { const f = featuresInText(raw).length; return f > 0 ? f : null; }
  const s = raw.replace(/[,，\s]/g, '').replace(/^(?:L|長さ|全長)[=:：]?(?=\d)/i, ''); const m = s.match(/(?<![\w.\-×*])(\d+(?:\.\d+)?)(mm|ｍｍ|㎜|cm|㎝|m(?![a-z])|ｍ|メートル)?/i); if (!m) return null;
  const u = (m[2] || '').toLowerCase(); const k = !u ? unit : /^(mm|ｍｍ|㎜)$/.test(u) ? 1 : /^(cm|㎝)$/.test(u) ? 10 : 1000; const v = Math.round(+m[1] * k * 10) / 10; return v > 0 && Number.isFinite(v) ? v : null;
}
const headUnit = hd => { const s = half(hd); return /[(（\[]\s*m\s*[)）\]]|メートル/i.test(s) ? 1000 : /[(（\[]\s*cm\s*[)）\]]|㎝/i.test(s) ? 10 : 1; };
// 材質の欄 → モデルの材質（SS400 / SUS304）。ほかの材質は null（備考として文字だけ残す）
const materialOf = cell => { const s = half(cell).toUpperCase(); return /SUS|ステンレス|STAINLESS/.test(s) ? 'SUS304' : /SS\s*400/.test(s) ? 'SS400' : null; };
// rows: 2 次元配列（文字列）。戻り値は recognize と同じ形の rec（members / notes / stats）
export function tableToRec(rows, { maxMembers = 400 } = {}) {
  let hi = -1, map = {}; for (let i = 0; i < Math.min(rows.length, 15); i++) { const m = {}; let weakLen = null; rows[i].forEach((c, k) => { let hit = false; for (const [key, re] of Object.entries(COLS)) if (m[key] == null && re.test(String(c))) { m[key] = k; hit = true; } if (!hit && weakLen == null && LEN_WEAK.test(String(c))) weakLen = k; }); if (m.length == null && weakLen != null) m.length = weakLen; if (m.spec != null && Object.keys(m).length >= 2 && Object.keys(m).length > Object.keys(map).length) { hi = i; map = m; } }
  const members = []; const notes = []; let seq = 1, skipped = 0, rowsUsed = 0, capRows = 0, capMembers = 0, qtyCut = 0, badLen = 0; const QTY_MAX = 200; const lenUnit = hi >= 0 && map.length != null ? headUnit(rows[hi][map.length]) : 1;
  for (let i = hi + 1; i < rows.length; i++) { const r = rows[i].map(c => String(c ?? '').trim()); const all = r.filter(Boolean).join(' '); if (!all) continue; const specText = map.spec != null ? r[map.spec] : all; let specs = specsInText(specText || ''); if (!specs.length) specs = specsInText(all); if (!specs.length) { skipped++; if (notes.length < 50) notes.push({ text: all, feat: featuresInText(all) }); continue; }
    const feat = featuresInText([map.note != null ? r[map.note] : '', specText, map.finish != null ? r[map.finish] : ''].filter(Boolean).join(' ')); let length = map.length != null ? lengthOf(r[map.length], lenUnit) : null; if (map.length != null && r[map.length] && length == null) badLen++; /* 長さの欄に字はあるが、長さとして読めない（0 以下・仕様の数字だけ） */ if (length == null && feat.length > 0) length = feat.length; if (map.finish != null && r[map.finish] && !feat.finish) feat.finish = r[map.finish];
    const material = map.material != null ? materialOf(r[map.material]) : null; if (material === 'SUS304' && !feat.finish) feat.finish = 'SUS304'; /* ステンレスは仕上げも SUS304（めっきにしない） */
    const want = Math.max(1, Math.round(map.qty != null ? (num(r[map.qty]) || 1) : 1)); const qty = Math.min(QTY_MAX, want); if (want > QTY_MAX) qtyCut++; const mark = map.mark != null ? r[map.mark] : '';
    if (members.length >= maxMembers) { capRows++; capMembers += qty; continue; } /* 上限を超えた行は入れない。数は stats に残して知らせる */ rowsUsed++; const room = maxMembers - members.length; if (qty > room) capMembers += qty - room;
    for (let q = 0; q < qty && members.length < maxMembers; q++) members.push({ id: 'T' + seq++, spec: specs[0].spec, length: length || null, lengthSource: length ? '表の長さ列' : null, holes: [], feat, ...(material ? { material } : {}), text: (mark ? mark + ' ' : '') + all, pos: [0, i], row: i + 1, mark, qty, table: true, confidence: length ? 0.9 : 0.55, status: length ? 'confirmed' : 'review' }); }
  try { applyRisk(members); } catch { }
  const stats = { 行: rows.length, 見出し行: hi >= 0 ? hi + 1 : 'なし', 採用行: rowsUsed, 仕様なしで飛ばした行: skipped, 列: Object.entries(map).map(([k, v]) => `${k}=${v + 1}列目`).join(' ') || '自動（各行の文字から）' };
  if (capRows || capMembers) { stats[`上限（${maxMembers} 本）で入らなかった行`] = capRows; stats['上限で入らなかった本数'] = capMembers; } if (qtyCut) stats[`数量を ${QTY_MAX} に切った行`] = qtyCut; if (badLen) stats['長さが読めなかった行（要確認）'] = badLen;
  // capped: 上限で落とした分（読込画面の通知に使う）
  return { members, notes, stats, capped: { rows: capRows, members: capMembers, qtyCut, max: maxMembers, qtyMax: QTY_MAX, badLen } };
}
