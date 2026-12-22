// 部品の番号で持っている指示（足した加工・長さの修正・つなぎ目・追加の穴と切り・端の条件・載せる荷重・確認の記録）を、
// 寸法や鋼材を変えて部品の並びが変わったあとも、同じ部品に付け直す。以前は番号のまま残り、別の部品に穴があくことがあった。
// 相手の部品がなくなった指示は params.partPark に控え、部品が戻れば元どおり付ける
export const PART_FIELDS = ['fab', 'fabBent', 'fabCheck', 'partEdits', 'jointOps', 'extraHoles', 'extraCuts', 'frameEnds', 'stLoads'];
export const hasPartFields = q => !!q && (!!q.partPark || PART_FIELDS.some(k => q[k] && q[k] !== '[]' && q[k] !== '{}'));
// 部品の見分け: 種類・組・名前（名前に入っている寸法は除く）と、その中での順番
const plain = s => String(s || '').replace(/(?:PL-|FB-|L-|\[-|H-|C-|□-)?\d+(?:\.\d+)?(?:[×x]\d+(?:\.\d+)?)+/g, '#').replace(/\b(?:t|M|W)\d+(?:[./]\d+)?/g, '#').replace(/PL-\d+(?:\.\d+)?/g, '#');
export function partKeys(parts) { const n = new Map(); return parts.map(pt => { const b = [pt.kind, plain(pt.group), plain(pt.name)].join('|'); const k = n.get(b) || 0; n.set(b, k + 1); return `${b}|${k}`; }); }
const J = (v, d) => { try { return JSON.parse(v) ?? d; } catch { return d; } };
// 1 つの欄 → [{ idx: [番号…], v }]
function open(f, raw) { if (!raw) return [];
  if (f === 'extraHoles' || f === 'extraCuts') return String(raw).split('\n').filter(l => l.trim()).map(l => { const m = l.match(/^(\d+)\|(.*)$/); return m ? { idx: [+m[1]], v: m[2] } : { idx: [], v: l, plain: true }; });
  if (f === 'frameEnds' || f === 'fabCheck') return Object.entries(J(raw, {})).map(([k, v]) => ({ idx: [+k], v }));
  const a = J(raw, []); if (!Array.isArray(a)) return []; if (f === 'fabBent') return a.map(i => ({ idx: [i], v: null })); if (f === 'jointOps') return a.map(o => ({ idx: [o.a, o.b], v: o })); if (f === 'stLoads') return a.map(o => ({ idx: o.partIndex == null ? [] : [o.partIndex], v: o })); return a.map(o => ({ idx: [o.pi], v: o })); }
function close(f, es) { if (!es.length) return '';
  if (f === 'extraHoles' || f === 'extraCuts') return es.map(e => (e.plain ? e.v : `${e.idx[0]}|${e.v}`)).join('\n');
  if (f === 'frameEnds' || f === 'fabCheck') return JSON.stringify(Object.fromEntries(es.map(e => [e.idx[0], e.v])));
  if (f === 'fabBent') return JSON.stringify(es.map(e => e.idx[0])); if (f === 'jointOps') return JSON.stringify(es.map(e => ({ ...e.v, a: e.idx[0], b: e.idx[1] }))); if (f === 'stLoads') return JSON.stringify(es.map(e => (e.idx.length ? { ...e.v, partIndex: e.idx[0] } : e.v))); return JSON.stringify(es.map(e => ({ ...e.v, pi: e.idx[0] }))); }
// before / after: 変える前と後の部品の列。返り値: { patch: 書き換える欄, lost: なくなった部品の指示の数, back: 戻した数, auto: 載せる部材が「自動」になった荷重の数 }
export function remapPartFields(params, before, after, { skip = [] } = {}) {
  const ka = partKeys(before), kb = partKeys(after); const same = ka.length === kb.length && ka.every((k, i) => k === kb[i]); const park0 = J(params.partPark || '[]', []); if (same && !park0.length) return { patch: {}, lost: 0, back: 0, auto: 0 };
  const at = new Map(kb.map((k, i) => [k, i])); /* 名前は変わったが並びは同じ（種類の列が同じ）なら、番号のまま */ const line = !same && ka.length === kb.length && before.every((p, i) => p.kind === after[i].kind && plain(p.group) === plain(after[i].group)); const to = i => (line ? i : at.get(ka[i]));
  const patch = {}, park = []; let lost = 0, back = 0, auto = 0;
  for (const f of PART_FIELDS) { if (skip.includes(f)) continue; const es = open(f, params[f]); const keep = []; for (const e of es) { const idx = e.idx.map(to); if (idx.every(i => i != null)) { keep.push({ ...e, idx }); continue; } if (f === 'stLoads') { keep.push({ idx: [], v: { ...e.v, partIndex: null } }); auto++; continue; } /* 荷重は消さずに「自動」へ */ park.push({ f, k: e.idx.map(i => ka[i] ?? '?'), v: e.v }); lost++; }
    for (const p of park0.filter(q => q.f === f)) { const idx = p.k.map(k => at.get(k)); if (idx.every(i => i != null) && !((f === 'frameEnds' || f === 'fabCheck' || f === 'fabBent') && keep.some(e => e.idx[0] === idx[0]))) { keep.push({ idx, v: p.v }); back++; } else park.push(p); }
    const s = close(f, keep); if (s !== (params[f] || '') && (es.length || keep.length)) patch[f] = s; }
  for (const p of park0) if (skip.includes(p.f)) park.push(p); const ps = park.length ? JSON.stringify(park) : ''; if (ps !== (params.partPark || '')) patch.partPark = ps; return { patch, lost, back, auto };
}
