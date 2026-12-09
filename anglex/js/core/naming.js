// 鋼材などの書き方の決まり。図面の書き方（C100、[-100*50*5*7.5、溝形鋼100×50 など）がまちまちでも、
// 見積・部品表では 1 つの書き方にそろえる。読み替え表で、図面の略号を正式な仕様に結び付ける。
import { parseSpec } from '../geo/profiles.js';
import { FINISH_LABEL } from '../data/sections.js';

export const NAMING_STYLES = {
  quote: { name: '品名 + 記号（見積書の書き方）', times: 'X', slash: true, prefix: true },
  jis: { name: '記号だけ（JIS の書き方）', times: '×', slash: false, prefix: false },
  short: { name: '略号（図面の書き方）', times: '×', slash: true, prefix: false },
};
// 図面の略号 → 正式な仕様。よく使う JIS の寸法を初期値にする（案件ごとに足せる）
export const DEFAULT_ALIAS = [
  ['H100', 'H-100x100x6x8'], ['H125', 'H-125x125x6.5x9'], ['H150', 'H-150x150x7x10'],
  ['C75', 'C-75x40x5x7'], ['C100', 'C-100x50x5x7.5'], ['C125', 'C-125x65x6x8'], ['C150', 'C-150x75x6.5x10'],
  ['L40', 'L-40x40x5'], ['L50', 'L-50x50x6'], ['L65', 'L-65x65x6'], ['L75', 'L-75x75x6'],
];
export const DEFAULT_NAMING = { style: 'quote', times: null, slash: null, prefix: null, alias: [], finish: {} };
const LS = 'anglex.naming';
export function namingOf(project) { let mine = null; try { mine = JSON.parse(localStorage.getItem(LS) || 'null'); } catch { } const n = { ...DEFAULT_NAMING, ...(mine || {}), ...(project?.naming || {}) }; const st = NAMING_STYLES[n.style] || NAMING_STYLES.quote; return { ...n, times: n.times ?? st.times, slash: n.slash ?? st.slash, prefix: n.prefix ?? st.prefix, alias: [...DEFAULT_ALIAS.filter(([k]) => !(n.alias || []).some(a => aliasKey(a[0]) === aliasKey(k))), ...(n.alias || [])] }; }
export function saveMyNaming(n) { try { localStorage.setItem(LS, JSON.stringify(n)); } catch { } }
const z2h = s => String(s ?? '').replace(/[０-９Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[－‐‑–—ー]/g, '-').replace(/[×＊*ｘＸ]/g, 'x').replace(/\s+/g, '');
export const aliasKey = s => z2h(s).toUpperCase().replace(/^\[-?/, 'C').replace(/-/g, '');
// 図面の書き方 → 正式な仕様（parseSpec が読める形）。読めなければ null
export function canonSpec(raw, rules = DEFAULT_NAMING) {
  if (!raw) return null; let s = z2h(raw);
  const hit = (rules.alias || []).find(([k]) => aliasKey(k) === aliasKey(s)); if (hit) s = z2h(hit[1]);
  s = s.replace(/^(?:H形鋼|Ｈ形鋼)/, 'H-').replace(/^(?:チャンネル|溝形鋼)/, 'C-').replace(/^(?:アングル|等辺山形鋼|不等辺山形鋼|山形鋼)/, 'L-').replace(/^(?:フラットバー|平鋼)/, 'FB-');
  s = s.replace(/^\[-?(?=\d)/, 'C-').replace(/^([HCL])(?=\d)/i, (m, a) => a.toUpperCase() + '-').replace(/(\d)\/(\d)/, '$1x$2'); // H100x100x6/8 → H-100x100x6x8
  return parseSpec(s) ? s : null;
}
// 図面の記号表（記号 → 鋼材）を、今の読み替えと比べる。new = まだない、same = 同じ、conflict = 今の読み替えと違う
export function aliasDiff(pairs, rules = DEFAULT_NAMING) { const r = rules.alias ? rules : namingOf({ naming: rules }); return (pairs || []).map(p => { const cur = (r.alias || []).find(([k]) => aliasKey(k) === aliasKey(p.mark)); const curSpec = cur ? canonSpec(cur[1], { alias: [] }) : null; return { ...p, cur: curSpec, status: !cur ? 'new' : curSpec === p.spec ? 'same' : 'conflict' }; }); }
// 記号表を、この案件の読み替えに足す（同じ記号があれば図面の値に置き換える）。足した数を返す
export function mergeAlias(project, pairs) { const add = aliasDiff(pairs, namingOf(project)).filter(p => p.status !== 'same'); if (!add.length) return 0; const n = { ...(project.naming || {}) }; n.alias = [...(n.alias || []).filter(a => !add.some(p => aliasKey(p.mark) === aliasKey(a[0]))), ...add.map(p => [p.mark, p.spec])]; project.naming = n; return add.length; }
const KIND_NAME = { L: p => p.A === p.B ? '等辺山形鋼' : '不等辺山形鋼', C: () => '溝形鋼', H: () => 'Ｈ形鋼', LC: () => 'リップ溝形鋼', FB: () => '平鋼', PL: () => '鋼板', SQ: () => '角形鋼管', PIPE: () => '鋼管' };
// 仕様 → 決まりに沿った書き方
export function steelName(raw, rules = DEFAULT_NAMING) {
  const r = rules.times ? rules : namingOf({ naming: rules }); const spec = canonSpec(raw, r); if (!spec) return String(raw ?? ''); const p = parseSpec(spec); const x = r.times || '×'; const n = v => String(v);
  let sym;
  if (r.style === 'short') { sym = p.kind === 'L' ? `L${n(p.A)}${p.A !== p.B ? x + n(p.B) : ''}` : p.kind === 'C' ? `C${n(p.H)}` : p.kind === 'H' ? `H${n(p.H)}` : p.kind === 'FB' ? `FB${n(p.t)}${x}${n(p.w)}` : p.kind === 'PL' ? `PL-${n(p.t)}` : p.kind === 'PIPE' ? (p.nominal || `φ${n(p.od)}`) : p.label; return sym; }
  switch (p.kind) {
    case 'L': sym = `L-${n(p.A)}${x}${n(p.B)}${x}${n(p.t)}`; break;
    case 'C': sym = `${r.style === 'jis' ? '[' : 'C'}-${n(p.H)}${x}${n(p.B)}${x}${n(p.t1)}${r.slash ? '/' : x}${n(p.t2)}`; break;
    case 'H': sym = `H-${n(p.H)}${x}${n(p.B)}${x}${n(p.t1)}${r.slash ? '/' : x}${n(p.t2)}`; break;
    case 'LC': sym = `C-${n(p.H)}${x}${n(p.A)}${x}${n(p.C)}${x}${n(p.t)}`; break;
    case 'FB': sym = `FB-${n(p.t)}${x}${n(p.w)}`; break;
    case 'PL': sym = `PL-${n(p.t)}` + (p.w ? `${x}${n(p.w)}${x}${n(p.h)}` : ''); break;
    case 'SQ': sym = `□-${n(p.A)}${x}${n(p.B)}${x}${n(p.t)}`; break;
    case 'PIPE': sym = p.nominal ? `SGP ${p.nominal}` : `φ${n(p.od)}${x}${n(p.t)}`; break;
    default: sym = p.label || spec;
  }
  return r.prefix && KIND_NAME[p.kind] ? `${KIND_NAME[p.kind](p)} ${sym}` : sym;
}
export function finishName(code, rules = DEFAULT_NAMING) { return (rules.finish || {})[code] || FINISH_LABEL[code] || code || ''; }
// 見積の「仕様」の 1 行。params（型のパラメータ）から、部材の名前・寸法・配管・仕上げの順に書く
const SPEC_ROLE = { spec: '', colSpec: '柱', beamSpec: '梁', subSpec: '小梁', supSpec: '受け', braceSpec: '斜材', legSpec: '脚', armSpec: '腕', railSpec: '受け材' };
const DIM_KEYS = ['W', 'H', 'L', 'A', 'D', 'D1', 'D2', 'H1', 'H2'];
export function parseSpecLine(str) { const out = {}; const s = String(str || ''); const re = /(?:^|\s)([A-Za-z][A-Za-z0-9]*)=/g; let m, last = null; const marks = []; while ((m = re.exec(s))) marks.push({ k: m[1], at: m.index, end: re.lastIndex }); marks.forEach((mk, i) => { out[mk.k] = s.slice(mk.end, i + 1 < marks.length ? marks[i + 1].at : s.length).trim(); }); return out; }
export function specLine(params, rules = DEFAULT_NAMING) {
  const r = rules.times ? rules : namingOf({ naming: rules }); const p = params || {}; const seen = new Set(); const steels = [];
  for (const [k, v] of Object.entries(p)) { if (!/spec$/i.test(k) || !v) continue; const nm = steelName(v, r); const key = nm; const role = SPEC_ROLE[k] ?? ''; const hit = steels.find(s => s.key === key); if (hit) { if (role) hit.roles.push(role); } else steels.push({ key, roles: role ? [role] : [], nm }); seen.add(k); }
  const parts = steels.map(s => (s.roles.length ? s.roles.join('・') + ' ' : '') + s.nm);
  const dims = DIM_KEYS.filter(k => p[k] !== undefined && p[k] !== '' && !isNaN(+p[k])).map(k => `${k}${/\d$/.test(k) ? '=' : ''}${Math.round(+p[k])}`); if (dims.length) parts.push(dims.join(' × '));
  for (const k of ['pipes', 'pipesTop', 'pipesMid']) if (p[k]) parts.push(`${k === 'pipesTop' ? '上段の配管' : k === 'pipesMid' ? '中段の配管' : '配管'} ${String(p[k]).split(/[,、\s]+/).filter(Boolean).map(s => s.replace(/@.*$/, '')).join('・')}`);
  if (p.finish) parts.push(finishName(p.finish, r));
  return parts.join(' ／ ');
}
// 見積の明細 1 行の仕様（params があればそれから、無ければ古い「k=v」の文字から）
export function lineSpec(line, rules = DEFAULT_NAMING) { const p = line?.params || parseSpecLine(line?.spec); if (!p || !Object.keys(p).length) return String(line?.spec || ''); const s = specLine(p, rules); return s || String(line?.spec || ''); }
