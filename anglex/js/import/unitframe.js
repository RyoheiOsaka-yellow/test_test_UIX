// ユニット架台（ポンプユニットなど）の図面を、部材ばらばらではなく 1 台の架台として読む。
// 図面の文字（鋼材表・図の題・寸法の数字）だけを手がかりにする。線の形は見ていないので、読んだ値は画面で確かめてもらう。
// 平面図だけの図面では高さが分からない。そのときは高さを「仮の値」にして、どれが仮かを返す。
import { canonSpec, DEFAULT_NAMING, aliasKey, aliasDiff } from '../core/naming.js';
import { parseSpec } from '../geo/profiles.js';

const z2h = s => String(s ?? '').replace(/[０-９Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[－‐‑–—]/g, '-').replace(/[×＊]/g, 'x');
const PLAN_RE = /平面図|アンカー図|伏図|基礎図/; const ELEV_RE = /矢視|立面図|側面図|正面図|断面図/;
const NUM_RE = /\d{1,2},\d{3}(?:\.\d+)?|\d+(?:\.\d+)?/g;
// 1 つの文字のかたまりから寸法の数字を取り出す（「1,7501,550」のようにくっついた数字も分ける）
export function numbersIn(text) { const s = z2h(text).trim(); if (!/^[\d,.\s]+$/.test(s)) return []; return (s.match(NUM_RE) || []).map(v => parseFloat(v.replace(/,/g, ''))).filter(v => isFinite(v) && v > 0); }

// DXF の文字と寸法を、PDF の文字と同じ形（{ text, x, y, h, page }）にする。寸法は、書き換えた文字があればそれ、なければ測った長さ
export function itemsOfDxf(dxf) { const out = []; for (const e of dxf?.entities || []) { if (!e.pos || !isFinite(e.pos[0]) || !isFinite(e.pos[1])) continue;
    if (e.type === 'TEXT' && e.text) { const t = String(e.text).replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;\\]*;/g, '').replace(/[{}]/g, '').trim(); if (t) out.push({ text: t, x: e.pos[0], y: e.pos[1], h: e.h || 2.5, page: 1 }); }
    else if (e.type === 'DIMENSION') { const t = String(e.text || '').replace(/<>/g, '').replace(/\\[A-Za-z][^;\\]*;/g, '').trim(); let v = /\d/.test(t) ? t : ''; if (!v) { const m = e.measure != null && isFinite(e.measure) ? e.measure : (e.p1 && e.p2 && isFinite(e.p1[0]) && isFinite(e.p2[0]) ? Math.hypot(e.p2[0] - e.p1[0], e.p2[1] - e.p1[1]) : null); if (m > 0) v = String(Math.round(m * 10) / 10); } if (v) out.push({ text: v, x: e.pos[0], y: e.pos[1], h: 2.5, page: 1 }); } }
  return out; }

// 図面の記号表（「記号 | 鋼材名」の表）。見出しの下に並ぶ行から、記号（H100）と鋼材（H-100x100x6x8）の組を取り出す
const HEAD_A = /^(?:記号|符号|マーク|略号)$/, HEAD_B = /鋼材名|部材名|鋼材|材料|規格|寸法|サイズ|仕様|形状/;
export function readMarkTable(items, rules = DEFAULT_NAMING) {
  const its = (items || []).map(i => ({ ...i, t: z2h(i.text).trim(), k: z2h(i.text).replace(/\s+/g, '') })).filter(i => i.t); const out = []; const bare = { ...rules, alias: [] };
  for (const a of its) { if (!HEAD_A.test(a.k)) continue; const hh = a.h || 8; const b = its.filter(q => q !== a && q.page === a.page && Math.abs(q.y - a.y) <= Math.max(hh * 0.7, 3) && q.x > a.x && HEAD_B.test(q.k)).sort((u, v) => u.x - v.x)[0]; if (!b) continue; const gap = b.x - a.x; if (!(gap > 0)) continue;
    const below = its.filter(q => q.page === a.page && q.y < a.y - hh * 0.3 && q.y > a.y - hh * 30).sort((u, v) => v.y - u.y); let miss = 0, lastY = a.y;
    for (const m of below) { if (Math.abs(m.x - a.x) > Math.max(gap * 0.5, hh)) continue; if (lastY - m.y > hh * 4) break; let mark = m.k, raw = null; const sp = m.t.split(/\s+/); if (sp.length >= 2 && canonSpec(sp.slice(1).join(''), bare)) { mark = sp[0]; raw = sp.slice(1).join(''); } else { const s = its.filter(q => q !== m && q.page === m.page && Math.abs(q.y - m.y) <= Math.max(hh * 0.6, 2.5) && q.x > m.x && q.x <= b.x + gap * 2).sort((u, v) => u.x - v.x)[0]; raw = s ? s.k : null; }
      const spec = raw ? canonSpec(raw, bare) : null; if (!spec || mark.length > 10 || /\d[x*]\d/i.test(mark)) { if (++miss > 2) break; continue; } lastY = m.y; if (!out.some(o => aliasKey(o.mark) === aliasKey(mark))) out.push({ mark, spec, raw }); } }
  return out; }

// 図の題は図の下に書いてある。文字ごとに、すぐ下にある題を探して、どの図の文字かを決める
function viewOf(it, titles) { let best = null, bs = Infinity; for (const t of titles) { if (t.page !== it.page || t.y > it.y + 6) continue; const sc = (it.y - t.y) + 0.5 * Math.abs(it.x - t.x); if (sc < bs) { bs = sc; best = t; } } return best; }

export function recognizeUnitFrame(items, rules = DEFAULT_NAMING) {
  const its = (items || []).map(i => ({ ...i, t: z2h(i.text).trim() })).filter(i => i.t); if (!its.length) return null;
  const all = its.map(i => i.t).join('\n'); const titles = its.filter(i => (PLAN_RE.test(i.t) || ELEV_RE.test(i.t)) && i.t.length <= 14).map(i => ({ ...i, plan: PLAN_RE.test(i.t), level: /上段/.test(i.t) ? 'top' : /中段/.test(i.t) ? 'mid' : /下段|基礎|土台/.test(i.t) ? 'base' : /アンカー/.test(i.t) ? 'anchor' : null }));
  const plans = titles.filter(t => t.plan), elevs = titles.filter(t => !t.plan);
  // --- 記号表: この図面を読む間は、図面の表を今の読み替えより優先する ---
  const markTable = readMarkTable(items, rules); const rules0 = rules; if (markTable.length) rules = { ...rules, alias: [...(rules.alias || []).filter(a => !markTable.some(m => aliasKey(m.mark) === aliasKey(a[0]))), ...markTable.map(m => [m.mark, m.spec])] };
  // --- 鋼材表: 「H100x100x6/8」のような正式な寸法の文字。記号（H100）は読み替え表でも正式な寸法にする ---
  const specs = new Map(); const marks = new Map();
  for (const i of its) { const raw = i.t.replace(/\s+/g, ''); if (!/^(?:\[|[HCL])-?\d/i.test(raw) && !/形鋼|山形鋼|チャンネル|アングル/.test(raw)) continue; const full = /\d[x]\d/i.test(raw); const c = canonSpec(raw, rules); if (!c) continue; if (full) specs.set(c, (specs.get(c) || 0) + 1); else marks.set(c, (marks.get(c) || 0) + 1); }
  const pool = new Map([...marks, ...specs]); // 正式な寸法があればそちらを優先（同じ仕様なら 1 つ）
  const kinds = { H: [], C: [], L: [] }; for (const s of pool.keys()) { const p = parseSpec(s); if (p && kinds[p.kind]) kinds[p.kind].push({ s, p, n: (marks.get(s) || 0) + (specs.get(s) || 0) }); }
  const steelKinds = ['H', 'C', 'L'].filter(k => kinds[k].length).length;
  // --- 寸法の数字（図ごと） ---
  const count = new Map(); const byView = new Map(); const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
  for (const i of its) { const ns = numbersIn(i.t); if (!ns.length) continue; const v = viewOf(i, titles); const key = v ? (v.plan ? (v.level || 'plan') : 'elev') : 'none'; if (!byView.has(key)) byView.set(key, new Map()); for (const n of ns) { add(count, n, 1); add(byView.get(key), n, 1); } }
  const has = (n, view) => view ? !!byView.get(view)?.get(n) : count.has(n); const cnt = n => count.get(n) || 0; const numsDesc = [...count.keys()].sort((a, b) => b - a);
  // この図面をユニット架台として扱うか: 平面図があり、形鋼が 2 種類以上、全長らしい数字がある
  const big = numsDesc.filter(n => n >= 1000 && n <= 30000); const L = big.find(n => cnt(n) >= 2) ?? big[0];
  const named = /ユニット|架台/.test(all); if (!plans.length || steelKinds < 2 || !L || !(named || plans.length >= 2)) return null;
  const src = {}; const tentative = []; const params = {}; const reasons = []; const set = (k, v, from) => { params[k] = v; src[k] = from; if (from === '仮の値') tentative.push(k); };
  set('L', L, '図面から');
  let bays = 1; for (let n = 2; n <= 6; n++) if (has(L / n)) { bays = n; break; } set('bays', bays, bays > 1 ? '図面から' : '仮の値'); const bay = L / bays; if (bays === 1) reasons.push('スパンの割り付けの寸法が読めなかったので、スパンは 1 つにしています');
  // 奥行: 全体の奥行 D と、その内訳（奥 D1 + 手前 D2）。内訳は上段・中段の平面図の数字を優先する
  let single = false; const pairs = D => numsDesc.filter(a => a < D && a >= D / 2 && D - a >= 200 && has(D - a)).map(a => [a, D - a]);
  const Dc = numsDesc.filter(n => n < L && n !== bay && n >= 500 && pairs(n).length); let D = Dc[0], d1 = null, d2 = null;
  if (D) { const ps = pairs(D); const score = ([a, b]) => (has(a, 'top') ? 4 : 0) + (has(b, 'mid') ? 4 : 0) + Math.min(cnt(a), cnt(b)) + (has(a, 'base') && !has(a, 'top') ? -3 : 0); ps.sort((u, v) => score(v) - score(u) || v[0] - u[0]); [d1, d2] = ps[0]; set('D1', d1, '図面から'); set('D2', d2, '図面から');
    const bs = ps.find(([a]) => a !== d1 && (has(a, 'base') || !byView.has('base'))); if (bs) set('baseSplit', bs[0], '図面から'); }
  else { const one = numsDesc.find(n => n < L && n !== bay && n >= 500 && cnt(n) >= 2); const hasMid = titles.some(t => t.level === 'mid');
    if (one && !hasMid) { D = one; single = true; set('D1', one, '図面から'); set('D2', 0, '図面から'); reasons.push('中段の図がなく、奥行の内訳も書かれていないので、1 段の架台として読みました'); }
    else if (one) { D = one; set('D1', Math.round(one * 0.65 / 10) * 10, '仮の値'); set('D2', one - params.D1, '仮の値'); reasons.push(`奥行 ${one} mm の内訳（奥と手前）が読めなかったので、仮に分けています`); } else { set('D1', 1150, '仮の値'); set('D2', 600, '仮の値'); reasons.push('奥行の寸法が読めなかったので、仮の値にしています'); } }
  // 高さ: 立面（矢視・側面図など）があるときだけ読める。平面図だけなら仮の値
  const known = new Set([L, bay, D, params.D1, params.D2, params.baseSplit].filter(Boolean)); const ev = byView.get('elev');
  let heights = false; if (elevs.length && ev) { const cand = [...ev.keys()].filter(n => n >= 600 && n <= 6000 && !known.has(n)).sort((a, b) => b - a); for (const h1 of cand) { const h2 = cand.find(n => n < h1 && n >= h1 * 0.4 && ev.has(h1 - n)); if (h2) { set('H1', h1, '図面から'); set('H2', h2, '図面から'); heights = true; break; } } if (!heights && cand.length) { set('H1', cand[0], '図面から'); set('H2', Math.round(cand[0] * 0.7 / 10) * 10, '仮の値'); heights = true; reasons.push('中段の高さが読めなかったので、仮の値にしています'); } }
  if (!heights) { set('H1', 1500, '仮の値'); set('H2', 1050, '仮の値'); reasons.push(elevs.length ? '立面の図はありますが、高さの寸法が読めなかったので、仮の値にしています' : '平面図だけなので、高さが分かりません。上段 1,500 mm・中段 1,050 mm を仮の値にしています'); }
  if (single) { params.H2 = params.H1; src.H2 = '使わない（1 段）'; const k = tentative.indexOf('H2'); if (k >= 0) tentative.splice(k, 1); for (let q = reasons.length - 1; q >= 0; q--) if (/中段の高さ/.test(reasons[q])) reasons.splice(q, 1); }
  // 鋼材: H = 柱・土台、C = 桁、L の大きいほう = 小梁、小さいほう = 配管受け
  const pick = (k, biggest = true) => { const a = kinds[k].slice().sort((u, v) => (biggest ? -1 : 1) * ((u.p.A || u.p.H || 0) - (v.p.A || v.p.H || 0)) || v.n - u.n); return a[0]?.s; };
  const fromTable = s => specs.has(s) ? '図面から（鋼材表）' : '図面から（記号を読み替え）';
  const hS = pick('H'), cS = pick('C'), lBig = pick('L', true), lSmall = pick('L', false);
  if (hS) set('colSpec', hS, fromTable(hS)); else { set('colSpec', cS || 'H-100x100x6x8', '仮の値'); reasons.push('柱の鋼材が読めなかったので、仮の値にしています'); }
  if (cS) set('beamSpec', cS, fromTable(cS)); else { set('beamSpec', hS || 'C-100x50x5x7.5', '仮の値'); }
  if (lBig) set('subSpec', lBig, fromTable(lBig)); else set('subSpec', 'L-65x65x6', '仮の値'); if (lSmall) set('supSpec', lSmall, fromTable(lSmall)); else set('supSpec', 'L-50x50x6', '仮の値');
  // 小梁の位置: 上段の図に、スパンを 3 つに割る寸法（a + b + a = スパン）があれば a
  const tv = byView.get('top') || count; const inset = [...tv.keys()].filter(a => a >= 100 && a < bay / 2 && tv.has(bay - 2 * a)).sort((a, b) => (tv.get(b) || 0) - (tv.get(a) || 0))[0]; if (inset) set('subInset', inset, '図面から');
  // 配管（呼び径）: 立面に書いてある太い順に、中段 1 本・上段をスパンごと。どの段かは図の文字だけでは決まらないので仮
  const noms = new Map(); for (const i of its) for (const m of i.t.matchAll(/(?:^|[^\d])(\d{2,3})A(?![\w])/g)) add(noms, +m[1], 1); const nl = [...noms.keys()].sort((a, b) => b - a);
  if (!elevs.length) { params.pipesTop = ''; params.pipesMid = ''; src.pipesTop = src.pipesMid = '載せていない'; reasons.push('配管は、平面図だけではどの段に載るか決められないので、載せていません（置いたあとで足せます）'); }
  else if (nl.length && single) { params.pipesMid = ''; src.pipesMid = '載せていない'; set('pipesTop', nl.slice(0, bays).map(n => n + 'A').join(','), '図面から'); }
  else if (nl.length) { set('pipesMid', nl[0] + 'A', '仮の値'); const tops = nl.slice(1, 1 + bays); if (tops.length) set('pipesTop', tops.map(n => n + 'A').join(','), '仮の値'); reasons.push('配管の呼び径は図面から読みましたが、どの段に載るかは仮に決めています'); }
  // アンカーと板
  const an = all.match(/M(\d{2})\s*(?:[ｹケ][ﾐミ][ｶカ][ﾙル]|接着系|あと施工|アンカー|ｱﾝｶｰ)/); if (an && ['12', '16', '20'].includes(an[1])) set('anchorM', 'M' + an[1], '図面から'); const pt = all.match(/PL-?\s*(\d{1,2})(?:\.\d)?\s*t/i); if (pt) set('plateT', +pt[1], '図面から');
  // アンカーの種類と埋込み: 「ケミカルアンカー」「接着系」「埋込120mm」。強度計算の条件に使う
  const chem = /[ｹケ][ﾐミ][ｶカ][ﾙル]|接着系/.test(all); const emb = all.match(/埋[込め]み?(?:長さ?)?\s*[:=：]?\s*(\d{2,3})(?!\d)/); const anchor = { M: params.anchorM || null, type: chem ? 'chemical' : null, embed: emb ? +emb[1] : null };
  // 仕上げ: 注記に「錆止め」があれば塗装。ボルトの行の「めっき」は架台の仕上げではないので見ない
  const fin = its.filter(i => !/M\d{2}|B&N|ﾎﾞﾙﾄ|ボルト|ｱﾝｶｰ|アンカー|F10T/.test(i.t)).map(i => i.t).join('\n'); if (/グレー.{0,6}[錆さサ]/.test(fin)) set('finish', 'PAINT_G', '図面から'); else if (/[錆さサ][びビ]?止|錆止/.test(fin)) set('finish', 'PAINT', '図面から'); else if (/溶融亜鉛|ドブ|HDZ/.test(fin)) set('finish', 'HDZ', '図面から'); else set('finish', 'PAINT', '仮の値');
  const planOnly = !elevs.length; const confidence = Math.max(0.3, Math.min(0.9, 0.45 + (heights && !tentative.includes('H1') ? 0.2 : 0) + (params.D1 && src.D1 === '図面から' ? 0.1 : 0) + (bays > 1 ? 0.05 : 0) + (specs.size ? 0.1 : 0)));
  return { kind: 'pump_unit', familyId: 'pump_unit', single, anchor, marks: aliasDiff(markTable, rules0), params, src, tentative, reasons, planOnly, heights: heights && !tentative.includes('H1'), confidence, status: (planOnly || tentative.some(k => ['H1', 'H2', 'D1', 'D2', 'bays'].includes(k))) ? 'review' : 'inferred',
    views: { plans: plans.map(t => t.t), elevs: elevs.map(t => t.t) }, table: [...pool.keys()].map(s => ({ spec: s, fromTable: specs.has(s), n: (marks.get(s) || 0) })), counts: { texts: its.length, numbers: count.size } };
}
