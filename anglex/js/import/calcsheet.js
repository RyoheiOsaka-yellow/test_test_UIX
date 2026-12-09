// 構造計算書（手計算をまとめた PDF や文字）の読み取りと、ANGLEX の強度計算との突き合わせ。
//   読み取るもの: 計算の条件（水平震度・付属部材の割増・低減の有無・許容応力度）、鋼材と配管の重さの表、
//                 検定の行（σb < fb、τ < fs、たわみ、σc/fc + σb/fb < 1）と、その検定に使った M・N・Q
//   読まないもの: 図（伏図・M 図）と、固定法・D 値法の途中の表
//   突き合わせ: 計算書は「小梁」「大梁 G1〜G4」「柱」のようにグループで検定するので、ANGLEX 側も同じ鋼材・同じ向きの部材を集めて、
//               その中でいちばん厳しい値と比べる。計算書にない照査（土台・アンカー・溶接など）は別にまとめる
import { canonSpec } from '../core/naming.js';

const z2h = s => String(s ?? '').replace(/[０-９Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
  .replace(/＝/g, '=').replace(/[＜〈]/g, '<').replace(/[～〜]/g, '~').replace(/（/g, '(').replace(/）/g, ')').replace(/[×✕]/g, 'x').replace(/[，]/g, ',').replace(/　/g, ' ');
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;

// PDF の文字（{ page, x, y, h, text }）を行に組み立てる。上付きの「2」（N/mm² の 2）は少し上にずれた別の文字として出てくるので、同じ行に入れる
export function linesOf(items) {
  const pages = new Map(); for (const it of items || []) { if (!it || !String(it.text ?? '').trim()) continue; const p = it.page || 1; if (!pages.has(p)) pages.set(p, []); pages.get(p).push(it); }
  const out = [];
  for (const p of [...pages.keys()].sort((a, b) => a - b)) {
    const rows = pages.get(p).slice().sort((a, b) => (b.y - a.y) || (a.x - b.x)); const ls = [];
    for (const it of rows) { const h = it.h || 8; const last = ls[ls.length - 1]; if (last && Math.abs(last.y - it.y) <= 0.6 * Math.max(h, last.h)) { last.items.push(it); last.h = Math.max(last.h, h); } else ls.push({ y: it.y, h, items: [it] }); }
    for (const l of ls) { const its = l.items.slice().sort((a, b) => a.x - b.x); const raw = z2h(its.map(i => i.text).join(' ')).replace(/\s+/g, ' ').trim(); if (raw) out.push({ page: p, raw, tight: raw.replace(/\s+/g, '') }); }
  }
  return out;
}
// 貼り付けた文字や .txt から
export function linesOfText(text) { return String(text || '').split(/\r?\n/).map(l => { const raw = z2h(l).replace(/\s+/g, ' ').trim(); return { page: 1, raw, tight: raw.replace(/\s+/g, '') }; }).filter(l => l.raw); }

const ROLE_OF = t => /小梁|小ばり|根太/.test(t) ? 'sub' : /柱|支柱/.test(t) ? 'column' : /梁|はり|ばり|桁/.test(t) ? 'beam' : /斜材|ブレース|筋かい/.test(t) ? 'brace' : 'other';
const ROLE_NAME = { sub: '小梁', beam: '大梁', column: '柱', brace: '斜材', other: '部材' };
// 「G1~G4」→ [G1, G2, G3, G4]
const rangeNames = (a, b) => { const ma = a.match(/^([A-Z]+)(\d+)$/), mb = b.match(/^([A-Z]+)(\d+)$/); if (!ma || !mb || ma[1] !== mb[1]) return [a, b]; const out = []; for (let i = +ma[2]; i <= +mb[2] && out.length < 40; i++) out.push(ma[1] + i); return out; };
const specIn = (s, rules) => { const m = String(s).match(/(?:H|\[-?|C|L|FB|PL|□)-?\d+(?:\.\d+)?(?:[*x]\d+(?:\.\d+)?)+(?:\/\d+(?:\.\d+)?)?/i); return m ? canonSpec(m[0], rules) : null; };

export function readCalcSheet(lines, rules = undefined) {
  const cond = {}, notes = [], pipes = [], steels = [], checks = [], totals = {}; const all = lines.map(l => l.tight).join('\n'); let m;
  // ---- 条件 ----
  if ((m = all.match(/水平震度[^\d\n]{0,6}?([\d.]+)/))) cond.kh = +m[1];
  if ((m = all.match(/鉛直震度[^\d\n]{0,6}?([\d.]+)/))) cond.kv = +m[1];
  if (/低減は考慮しない|低減を考慮しない|低減しない|低減は行わない/.test(all)) cond.noReduce = true;
  if ((m = all.match(/fb=([\d.]+)/))) cond.fb = +m[1]; if ((m = all.match(/fs=([\d.]+)/))) cond.fs = +m[1];
  if (cond.fb) cond.F = Math.abs(cond.fb * 1.5 - 235) <= 3 ? 235 : Math.abs(cond.fb * 1.5 - 205) <= 3 ? 205 : Math.round(cond.fb * 1.5);
  if (/満水/.test(all)) cond.contents = 'water'; else if (/空管|空の状態/.test(all)) cond.contents = 'empty';
  if (/固定法/.test(all)) notes.push('鉛直荷重は固定法（平面の骨組みに分けた手計算）'); if (/D値法/.test(all)) notes.push('水平荷重は D 値法（平面の骨組みに分けた手計算）');
  if (/単純ばり|単純梁/.test(all)) notes.push('小梁は単純ばりとして計算（安全側）');
  // ---- 表と検定 ----
  let level = '', sec = null, term = null; const cur = () => sec || (sec = { role: 'other', title: '部材', names: [], spec: null, force: { long: {}, short: {} }, k: {}, col: { long: {}, short: {} } });
  const start = (title, role, names, page) => { sec = { role, title, names, spec: null, force: { long: {}, short: {} }, k: {}, col: { long: {}, short: {} }, page }; term = null; };
  for (const ln of lines) { const t = ln.tight, raw = ln.raw;
    if ((m = t.match(/(上段|中段|下段|[1-9]段目?)架構/))) level = m[1];
    // 鋼材の重さの行: 梁 H100*100*6*8 16.9 1.15 3 58.3
    if ((m = raw.match(/^(小梁|梁|柱|大梁|桁)?\s*((?:H|\[-?|C|L)-?\s?\d+(?:[*x]\d+(?:\.\d+)?)+(?:\/[\d.]+)?)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+([\d.]+)/i))) { const spec = canonSpec(m[2].replace(/\s/g, ''), rules); const okRow = Math.abs(+m[3] * +m[4] * +m[5] - +m[6]) <= Math.max(0.6, +m[6] * 0.03); /* kg/m × m × 本 = kg になる行だけ（断面性能の表を拾わない） */ if (spec && okRow && !steels.some(s => s.level === level && s.spec === spec && s.role === (m[1] || '') && s.length === +m[4])) steels.push({ level, role: m[1] || '', spec, kgm: +m[3], length: +m[4], n: +m[5], kg: +m[6] }); }
    // 配管の重さの行: SGP150A(満水時) 38.7 1.51 1.2 70.1
    if ((m = raw.match(/S\s?G\s?P\s*(\d+)\s*A[^\d]*?([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i))) { const p = { level, nominal: m[1] + 'A', kgm: +m[2], length: +m[3], acc: +m[4], kg: +m[5] }; if (Math.abs(p.kgm * p.length * p.acc - p.kg) > Math.max(0.6, p.kg * 0.03)) { /* 割増の列がない表: kg/m × m = kg */ if ((m = raw.match(/S\s?G\s?P\s*(\d+)\s*A[^\d]*?([\d.]+)\s+([\d.]+)\s+([\d.]+)/i)) && Math.abs(+m[2] * +m[3] - +m[4]) <= Math.max(0.6, +m[4] * 0.03)) { p.acc = 1; p.kg = +m[4]; } }
      if (!pipes.some(q => q.level === p.level && q.nominal === p.nominal && q.length === p.length)) pipes.push(p); }
    if ((m = t.match(/^合計kg([\d.]+)/)) && level && !totals[level]) totals[level] = { kg: +m[1] };
    // 見出し
    if ((m = t.match(/^(?:\d+\.)?(小梁|大梁|梁|柱|斜材|ブレース)?([A-Z]\d+(?:[、,・][A-Z]\d+)*)?(?:~([A-Z]\d+))?(?:について)?の検[討定]$/)) && (m[1] || m[2])) { const first = (m[2] || '').split(/[、,・]/).filter(Boolean); const names = m[3] && first.length === 1 ? rangeNames(first[0], m[3]) : first; start(`${m[1] || ROLE_NAME[ROLE_OF(t)]}${names.length ? ' ' + (m[3] ? `${first[0]}〜${m[3]}` : names.join('・')) : ''}`, ROLE_OF(m[1] || t), names, ln.page); continue; }
    if (!sec) continue;
    if (/^[①-⑨\d.()]*長期$/.test(t)) { term = 'long'; continue; } if (/^[①-⑨\d.()]*短期$/.test(t)) { term = 'short'; continue; }
    { const sp = t.match(/\(([^()]*\d[*x]\d[^()]*)\)に加わる/); if (sp) sec.spec = specIn(sp[1], rules) || sec.spec; }
    if (sec.role === 'column' && !sec.names.length && (m = t.match(/([A-Z]\d+)柱/))) sec.names = [m[1]];
    // 名前だけの行（B2  B1）: 左右に並ぶ検定の順番
    if (/^[A-Z]\d+(?: [A-Z]\d+)+$/.test(raw)) { const order = raw.split(' '); if (order.every(n => sec.names.includes(n)) && new Set(order).size === order.length) sec.order = sec.order || order; }
    for (const mm of t.matchAll(/(長期|短期)(?:曲げ応力|曲げモーメント|曲げ)?M=([\d.]+)kN/g)) sec.force[mm[1] === '長期' ? 'long' : 'short'].M = +mm[2];
    for (const mm of t.matchAll(/(長期|短期)(?:軸力)?N=([\d.]+)kN/g)) sec.force[mm[1] === '長期' ? 'long' : 'short'].N = +mm[2];
    for (const mm of t.matchAll(/(長期|短期)(?:せん断力)?Q=([\d.]+)kN/g)) sec.force[mm[1] === '長期' ? 'long' : 'short'].Q = +mm[2];
    const names = sec.order || sec.names; const add = (kind, k, n, o) => { const nm = n > 1 ? (names[k] || null) : null; checks.push({ title: sec.title, role: sec.role, names: nm ? [nm] : sec.names.slice(), name: nm || (sec.names.length ? (sec.names.length > 2 ? `${sec.names[0]}〜${sec.names[sec.names.length - 1]}` : sec.names.join('・')) : ''), spec: sec.spec, kind, page: ln.page, ...o }); };
    // 曲げ: σb=M/Z=17.6N/mm2<fb=156N/mm2、σb=M/Zx=12.7N/mm2<fb=156x1.5=235N/mm2
    { const hit = [...t.matchAll(/σb=M\/Z([a-z])?=([\d.]+)N\/mm2?<fb=([\d.]+)(?:x([\d.]+))?/g)]; hit.forEach((h, k) => { const tm = h[4] ? 'short' : (term || (sec.force.short.M != null && sec.force.long.M == null ? 'short' : 'long')); const limit = +h[3] * (h[4] ? +h[4] : 1); add('bend', k, hit.length, { term: tm, value: +h[2], unit: 'N/mm²', limit: r2(limit), ratio: r3(+h[2] / limit), axis: h[1] || '', M: sec.force[tm].M ?? null }); }); if (hit.length) continue; }
    // せん断: τ=Q/A=35.2N/mm2<fs=90.4N/mm2（値だけの行もある）
    { const hit = [...t.matchAll(/=([\d.]+)N\/mm2?<fs=([\d.]+)(?:x([\d.]+))?/g)]; hit.forEach((h, k) => { const tm = sec.force.short.Q != null ? 'short' : (term || 'long'); const limit = +h[2] * (h[3] ? +h[3] : 1); add('shear', k, hit.length, { term: tm, value: +h[1], unit: 'N/mm²', limit: r2(limit), ratio: r3(+h[1] / limit), Q: sec.force[tm].Q ?? null }); }); if (hit.length) continue; }
    // たわみ: =0.02cm<L/300=0.38cm
    { const hit = [...t.matchAll(/=([\d.]+)(cm|mm)<L\/(\d+)=([\d.]+)(cm|mm)/g)]; hit.forEach((h, k) => { const v = +h[1] * (h[2] === 'cm' ? 10 : 1), lim = +h[4] * (h[5] === 'cm' ? 10 : 1); add('defl', k, hit.length, { term: 'long', value: r2(v), unit: 'mm', limit: r2(lim), ratio: r3(v / lim), span: Math.round(lim * +h[3]) }); }); if (hit.length) continue; }
    // 柱: σc=N/A=…、σb=M/Zy=…、=…=0.035<1
    if ((m = t.match(/σc=N\/A=([\d.]+)N\/mm/))) { sec.col[term || 'long'].sc = +m[1]; continue; }
    if ((m = t.match(/σb=M\/Z([a-z])?=([\d.]+)N\/mm/))) { const o = sec.col[term || 'long']; o.sb = +m[2]; o.axis = m[1] || ''; continue; }
    if ((m = t.match(/=([\d.]+)<1(?:\.0+)?(?:OK|NG)?$/)) || (m = t.match(/=([\d.]+)<1(?:\.0+)?(?![\d.])/))) { const tm = term || 'long'; const o = sec.col[tm]; add('comb', 0, 1, { term: tm, value: +m[1], unit: '', limit: 1, ratio: +m[1], sigmaC: o.sc ?? null, sigmaB: o.sb ?? null, axis: o.axis || '', M: sec.force[tm].M ?? null, N: sec.force[tm].N ?? null }); }
  }
  // スパン: たわみの行から分かったスパンを、同じ名前の曲げ・せん断にも持たせる
  for (const c of checks) if (!c.span) { const d = checks.find(q => q.kind === 'defl' && q.title === c.title && q.name === c.name && q.span); if (d) c.span = d.span; }
  // 鋼材: 見出しに書いていない検定には、重さの表の「小梁」「柱」の鋼材を当てる
  for (const c of checks) if (!c.spec) { const want = c.role === 'sub' ? /小梁/ : c.role === 'column' ? /柱/ : c.role === 'beam' ? /^(梁|大梁|桁)$/ : null; const hit = want && steels.filter(s => want.test(s.role)); const uniq = hit ? [...new Set(hit.map(s => s.spec))] : []; if (uniq.length === 1) c.spec = uniq[0]; }
  const accs = pipes.map(p => p.acc).filter(v => v > 0); if (accs.length) { const cnt = new Map(); for (const a of accs) cnt.set(a, (cnt.get(a) || 0) + 1); cond.accessory = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0]; }
  return { cond, notes, pipes, steels, checks, totals, ok: checks.length > 0 || pipes.length > 0 || cond.kh != null };
}

// 計算書の条件 → ANGLEX の強度計算の条件（project.strength に重ねる分）と、その説明
export function calcConditions(calc, now = {}) {
  const c = calc?.cond || {}; const patch = {}, rows = [];
  const row = (label, ref, cur, same, key) => rows.push({ label, ref, cur, same, key });
  if (c.kh != null) { patch.khManual = c.kh; patch.seismic = true; row('水平震度 KH', String(c.kh), now.seismic === false ? '計算しない' : String(now.KH ?? ''), now.seismic !== false && Math.abs((now.KH ?? -1) - c.kh) < 0.005, 'kh'); }
  { const kv = c.kv != null && c.kh ? c.kv / c.kh : 0; patch.kvRatio = kv; row('鉛直震度 KV', c.kv != null ? String(c.kv) : 'なし（計算書に書かれていない）', now.seismic === false ? '—' : String(r2((now.KH ?? 0) * (now.kvRatio ?? 0.5))), Math.abs((now.KH ?? 0) * (now.kvRatio ?? 0.5) - (c.kv ?? 0)) < 0.005, 'kv'); }
  if (c.accessory) { patch.pipeAccessory = c.accessory; row('配管の付属部材の割増', '×' + c.accessory, '×' + (now.pipeAccessory ?? 1), Math.abs((now.pipeAccessory ?? 1) - c.accessory) < 0.005, 'acc'); }
  if (c.contents) { patch.contents = c.contents; row('配管の中身', c.contents === 'water' ? '満水' : '空', { water: '満水', empty: '空', custom: '密度を指定' }[now.contents || 'water'], (now.contents || 'water') === c.contents, 'contents'); }
  if (c.noReduce) { patch.noReduce = true; row('座屈・横座屈による低減', 'しない（配管で拘束されているとみる）', now.noReduce ? 'しない' : 'する', !!now.noReduce, 'noReduce'); }
  if (c.fb) { patch.F = c.F; row('鋼材の許容応力度（長期）', `fb = ${c.fb}${c.fs ? `、fs = ${c.fs}` : ''} N/mm²（F = ${c.F} 相当）`, `F = ${now.F ?? 235} → ${r2((now.F ?? 235) / 1.5)} N/mm²`, Math.abs((now.F ?? 235) - c.F) < 0.5, 'F'); }
  // 手計算の慣例に合わせる分（計算書に書かれていなくても、手計算はこの前提）
  patch.angleMethod = 'geometric'; row('山形鋼の曲げ', 'JIS の表の軸（M/Z）', now.angleMethod === 'geometric' ? 'JIS の表の軸' : '断面の主軸', now.angleMethod === 'geometric', 'angle');
  return { patch, rows, same: rows.every(r => r.same) };
}

const EXCLUDE = /土台|ベース|ポンプ受け|配管受け|機器受け/;
// 計算書の検定 1 行に当たる ANGLEX の部材（同じ鋼材・同じ向き・近いスパン）
function candidates(c, members, calc) {
  const want = c.spec; const titleAll = (calc.checks || []).map(q => q.title).join(' ');
  let list = members.filter(m => !m.rod && (c.role === 'column' ? m.vertical : c.role === 'brace' ? !m.vertical : !m.vertical));
  if (want) list = list.filter(m => canonSpec(m.spec) === want);
  if (!EXCLUDE.test(titleAll)) { const kept = list.filter(m => !EXCLUDE.test(`${m.group || ''} ${m.name || ''}`)); if (kept.length) list = kept; }
  if (c.role === 'sub') { const kept = list.filter(m => /小梁|根太/.test(`${m.name || ''}`) || m.role === 'support'); if (kept.length) list = kept; }
  else if (c.role === 'beam') { const kept = list.filter(m => !/小梁|根太/.test(`${m.name || ''}`)); if (kept.length) list = kept; }
  if (c.span > 0 && list.length) { const near = list.filter(m => Math.abs(m.L - c.span) <= c.span * 0.22); if (near.length) list = near; }
  return list;
}
const pick = (list, test, val) => { let best = null; for (const m of list) for (const k of m.checks) { if (!test(k)) continue; const v = val(k); if (!best || v > best.v) best = { v, k, m }; } return best; };
const statusOf = (a, b) => { const d = b - a; const flip = (a > 1) !== (b > 1); return flip ? 'flip' : Math.abs(d) <= Math.max(0.02, a * 0.1) ? 'same' : Math.abs(d) <= Math.max(0.05, a * 0.3) ? 'near' : 'check'; };

export function matchCalc(calc, res) {
  if (!calc || !res || res.empty || res.error) return null; const members = res.members || []; const rows = []; const used = new Set();
  for (const c of calc.checks || []) { const list = candidates(c, members, calc); list.forEach(m => used.add(m.idx)); let hit = null, now = null;
    if (c.kind === 'bend' || c.kind === 'comb') { hit = pick(list, k => k.kind === 'stress' && k.term === c.term, k => k.ratio); if (hit) now = { value: c.kind === 'bend' ? hit.k.sigmaB : r3(hit.k.ratio), unit: c.unit, limit: c.kind === 'bend' ? hit.k.fb : 1, ratio: hit.k.ratio, M: hit.k.M, N: hit.k.N, sigmaB: hit.k.sigmaB, sigmaC: hit.k.sigmaN }; }
    else if (c.kind === 'shear') { hit = pick(list, k => k.kind === 'shear', k => k.ratio); if (hit) now = { value: hit.k.value, unit: 'N/mm²', limit: hit.k.limit, ratio: hit.k.ratio, Q: hit.k.Q, term: hit.k.term }; }
    else if (c.kind === 'defl') { hit = pick(list, k => k.kind === 'defl', k => k.ratio); if (hit) now = { value: hit.k.value, unit: 'mm', limit: hit.k.limit, ratio: hit.k.ratio }; else if (list.length) now = { value: 0, unit: 'mm', limit: c.limit, ratio: 0 }; }
    const why = [];
    if (now) { if (c.kind === 'comb' && c.axis && c.sigmaB && c.M && now.sigmaB > c.sigmaB * 1.6 && Math.abs(now.M - c.M) <= c.M * 0.35) why.push(`曲げモーメントはほぼ同じ（計算書 ${c.M}、ANGLEX ${now.M} kN·m）ですが、曲げ応力度が違います。計算書は Z${c.axis} で割っています。柱がどちらの軸で曲がるか（強い軸か弱い軸か）を確かめてください`);
      if ((c.kind === 'bend') && c.M && now.M != null && Math.abs(now.M - c.M) <= c.M * 0.35 && now.value > c.value * 1.4) why.push(`曲げモーメントは近い（計算書 ${c.M}、ANGLEX ${now.M} kN·m）ですが、ANGLEX は 2 方向の曲げ（弱い軸まわりを含む）を足しています`);
      if (c.kind === 'shear' && now.value < c.value * 0.5) why.push('計算書のせん断応力度は、断面積の取り方（ウェブだけ、cm² と mm² など）で変わります。式の単位を確かめてください'); }
    rows.push({ ...c, n: list.length, part: hit ? hit.m.name : (list[0]?.name || ''), now, diff: now ? now.ratio - c.ratio : null, status: now ? statusOf(c.ratio, now.ratio) : 'none', why }); }
  // 計算書にない照査
  const others = []; const grp = new Map(); for (const m of members) { if (used.has(m.idx) || !m.worst) continue; const k = `${(m.group || m.name || '部材').replace(/の溶接$/, '')}（${m.spec}）`; const g = grp.get(k) || { label: k, n: 0, ratio: 0, item: null }; g.n++; if (m.worst.ratio > g.ratio) { g.ratio = m.worst.ratio; g.item = m.worst; } grp.set(k, g); }
  for (const g of grp.values()) others.push({ scope: 'member', ...g });
  const cg = new Map(); const CL = { anchorT: 'アンカーの引抜', anchorCone: 'コンクリートのコーン状破壊', basePlate: 'ベースプレート（アンカー板）の曲げ', anchorQ: 'アンカーのせん断', boltQ: 'ボルトのせん断', boltT: 'ボルトの引張', uboltT: 'U ボルトの引張', uboltQ: 'U ボルトのせん断', weld: '溶接（のど断面）' };
  for (const it of res.connections || []) { const k = CL[it.kind] || it.label; const g = cg.get(k) || { label: k, n: 0, ratio: 0, item: null }; g.n++; if (it.ratio >= g.ratio) { g.ratio = it.ratio; g.item = it; } cg.set(k, g); }
  for (const g of cg.values()) others.push({ scope: 'connection', ...g });
  others.sort((a, b) => b.ratio - a.ratio);
  // 配管の重さ
  const g0 = 9.80665; const loads = []; const seen = new Set();
  for (const p of calc.pipes || []) { const mine = (res.loads?.pipes || []).filter(q => q.nominal === p.nominal); mine.forEach(q => seen.add(q)); const kg = mine.reduce((a, q) => a + q.W / g0, 0); const ex = mine.length ? [] : (res.loads?.extras || []).filter(x => new RegExp(`(^|[^0-9])${p.nominal}`).test(String(x.name || ''))); const k2 = mine.length ? kg : ex.reduce((a, x) => a + (+x.kg || 0), 0); const has = mine.length || ex.length;
    loads.push({ level: p.level, nominal: p.nominal, ref: p, kg: has ? r2(k2) : null, n: mine.length || ex.length, viaExtra: !mine.length && ex.length > 0, diff: has ? r2(k2 - p.kg) : null, status: !has ? 'none' : Math.abs(k2 - p.kg) <= Math.max(1, p.kg * 0.05) ? 'same' : Math.abs(k2 - p.kg) <= p.kg * 0.15 ? 'near' : 'check' }); }
  // 同じ呼び径が計算書に 2 行ある（上段と中段など）ときは、ANGLEX の合計を行の重さの割合で分けて見せる
  { const by = new Map(); for (const l of loads) { if (l.kg == null || l.viaExtra) continue; const a = by.get(l.nominal) || []; a.push(l); by.set(l.nominal, a); } for (const a of by.values()) if (a.length > 1) { const tot = a[0].kg, sum = a.reduce((x, l) => x + l.ref.kg, 0); for (const l of a) { l.kg = r2(tot * l.ref.kg / sum); l.diff = r2(l.kg - l.ref.kg); l.status = Math.abs(l.diff) <= Math.max(1, l.ref.kg * 0.05) ? 'same' : Math.abs(l.diff) <= l.ref.kg * 0.15 ? 'near' : 'check'; } } }
  const extraKg = (res.loads?.extras || []).reduce((a, x) => a + (+x.kg || 0), 0);
  const onlyNow = (res.loads?.pipes || []).filter(q => !seen.has(q)); const counts = { same: 0, near: 0, check: 0, flip: 0, none: 0 }; for (const r of rows) counts[r.status]++;
  return { rows, others, loads, onlyNow: [...new Set(onlyNow.map(q => q.nominal))], extraKg: r2(extraKg), counts, matched: rows.filter(r => r.now).length };
}

// 文字にする（強度計算書 PDF と Excel 用）
export const STATUS_LABEL = { same: '合う', near: '近い', check: '要確認', flip: '判定が違う', none: '相手なし' };
export function calcSummaryLine(mt, name = '計算書') { if (!mt) return ''; const c = mt.counts; return `${name}: 検定 ${mt.rows.length} 行のうち、合う ${c.same}・近い ${c.near}・要確認 ${c.check + c.flip}${c.none ? `・相手なし ${c.none}` : ''}。計算書にない照査 ${mt.others.length} 種類`; }
