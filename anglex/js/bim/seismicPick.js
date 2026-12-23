// 耐震クラスから鋼材を選ぶ（計算だけ。画面は js/ui/seismicPick.js）
// 耐震クラス（S・A・B）と設置階で決まる設計用標準震度 KS を使い、強度計算が通る「いちばん軽い断面」を鋼材の系列から探す。
// KS の表と階の区分は「建築設備耐震設計・施工指針 2014 年版」（日本建築センター）。国土交通省の公開資料で照合した値（docs/OPEN_ITEMS.md）。
// 指針にある「配管の重さから支持材を選ぶ表」は載せていない（表の中身を確かめられていないため）。ここは強度計算で選ぶ。
import { parseSpec, faceInfo } from '../geo/profiles.js';
import { ANGLES, UANGLES, CHANNELS, LIPCHANNELS, SQUARES, HBEAMS } from '../data/sections.js';
import { KS_TABLE } from './strength.js';

export const SEIS_CLASSES = ['S', 'A', 'B'];
export const FLOOR_LABEL = { top: '上層階・屋上・塔屋', mid: '中間階', low: '地階・1 階' };
export const SEIS_SOURCE = '建築設備耐震設計・施工指針 2014 年版（日本建築センター）の設計用標準震度';

// 上層階にあたる層の数（指針の定義）: 2〜6 階建ては最上階、7〜9 階建ては上層 2 層、10〜12 階建ては上層 3 層、13 階建て以上は上層 4 層
export function upperStoreys(n) { n = Math.floor(+n) || 0; return n >= 13 ? 4 : n >= 10 ? 3 : n >= 7 ? 2 : n >= 2 ? 1 : 0; }
// 建物の階数（地上）と設置階から、階の区分（top・mid・low）を決める。level: 'PH'（塔屋）・'R'（屋上）・'B'（地階）・数字（地上の階）
export function floorClassOf(storeys, level) {
  if (level === 'PH' || level === 'R') return 'top'; if (level === 'B') return 'low';
  const n = Math.max(1, Math.floor(+storeys) || 1), f = Math.floor(+level) || 1; if (f <= 1) return 'low'; if (f > n) return 'top';
  return f > n - upperStoreys(n) ? 'top' : 'mid'; /* 中間階 = 地階・1 階を除き、上層階にあたらない階 */
}
export const ksOf = (cls, floor) => KS_TABLE[cls]?.[floor] ?? null;

// 鋼材の系列（同じ種類の表。軽い順）
const TABLES = { L: [ANGLES, UANGLES], C: [CHANNELS], LC: [LIPCHANNELS], SQ: [SQUARES], H: [HBEAMS] };
const seriesCache = new Map();
export function seriesOf(specStr) {
  const p = parseSpec(specStr); if (!p || !TABLES[p.kind]) return null; const tb = TABLES[p.kind].find(t => t[p.key]); if (!tb) return null;
  const prefix = String(specStr).match(/^[^\d]*/)[0]; const ck = p.kind + '|' + prefix + '|' + TABLES[p.kind].indexOf(tb);
  if (!seriesCache.has(ck)) seriesCache.set(ck, Object.entries(tb).map(([k, v]) => ({ spec: prefix + k, key: k, w: v.w, Zx: v.Zx })).filter(o => parseSpec(o.spec)?.kind === p.kind && o.w > 0).sort((a, b) => a.w - b.w || a.Zx - b.Zx));
  const list = seriesCache.get(ck); return { kind: p.kind, list, index: list.findIndex(o => o.key === p.key) };
}
const sameSpec = (a, b) => { const x = parseSpec(a), y = parseSpec(b); return !!x && !!y && x.kind === y.kind && x.key === y.key; };

// 穴が面に入らない部品（細い鋼材に大きい穴）。強度が足りていても、こういう断面は選ばない
export function fitProblems(parts) {
  const out = []; (parts || []).forEach((pt, i) => { if (pt.kind !== 'member' || !pt.holes?.length) return; const p = parseSpec(pt.spec); if (!p) return; let fi; try { fi = faceInfo(p, pt.length || 100); } catch { return; }
    /* 目安: 穴の中心から面の端まで 穴径 × 1.2 以上（最小縁端距離に近い値）。山形鋼のかかと側は、板厚 + 穴径 × 0.6 以上 */
    for (const hh of pt.holes) { const f = fi[hh.face]; if (!f) continue; const d = hh.rect ? hh.rect.h : (hh.d || 0); const lo = p.kind === 'L' ? (p.t || 0) + 0.6 * d : 1.2 * d; if (hh.s - f.s0 < lo - 0.01 || f.s1 - hh.s < 1.2 * d - 0.01) { out.push({ partIndex: i, part: pt.name, face: hh.face, d: hh.d }); break; } } });
  return out;
}

// 壁に直接あけた穴で留める金具（ブラケット）: 穴の径を上げる = アンカーの径を上げる。穴の数 = アンカーの本数
const WALL_HOLES = [[12, 'M10'], [15, 'M12'], [19, 'M16'], [24, 'M20']];
export const wallHoleM = d => [...WALL_HOLES].reverse().find(([h]) => h <= +d + 0.01)?.[1] || 'M8';
export const nextWallHoles = d => WALL_HOLES.filter(([h]) => h > +d + 0.01).map(([h]) => h);

// 鋼材以外の直し方（アンカーの径・本数、ベースプレートの板厚、溶接の脚長、吊ボルトの径）。強度計算の「直し方の候補」と同じ考え方
function otherCands(over, parts, cur, defs) {
  const optNext = (d, v) => { const o = (d.options || []).map(x => x[0]); const i = o.indexOf(v); return i < 0 || i + 1 >= o.length ? null : o[i + 1]; };
  for (const it of over) { const part = parts[it.partIndex]; const out = []; const add = (label, override) => out.push({ label, override });
    if (it.scope === 'member' && part?.kind === 'rod') { for (const d of defs.filter(d => d.type === 'select' && cur(d.key) === part.M)) { const nx = optNext(d, cur(d.key)); if (nx != null) add(d.label, { [d.key]: nx }); } }
    else if (it.scope === 'anchor' || it.scope === 'plate') { const M = (it.scope === 'anchor' ? part?.M : null) || cur('anchorM');
      for (const d of defs.filter(d => d.type === 'select' && /anchor/i.test(d.key) && cur(d.key) === M)) { const nx = optNext(d, cur(d.key)); if (nx != null) add(d.label, { [d.key]: nx }); }
      const dn = defs.find(d => d.key === 'anchorN'); if (dn && +cur('anchorN') < 4) add(dn.label, { anchorN: 4 });
      const wd = defs.find(d => d.key === 'wallHoleD'), wn = defs.find(d => d.key === 'wallHoles'); if (wd && nextWallHoles(cur('wallHoleD')).length) add(wd.label, { wallHoleD: nextWallHoles(cur('wallHoleD'))[0] }); if (wn && +cur('wallHoles') < 4) add(wn.label, { wallHoles: +cur('wallHoles') + 1 });
      const dt = defs.find(d => d.key === 'baseT' || d.key === 'plateT'); if (dt && it.scope === 'plate') { const t = [9, 12, 16, 19, 22, 25].find(t => t > +cur(dt.key)); if (t) add(dt.label, { [dt.key]: t }); } }
    else if (it.scope === 'weld') { const d = defs.find(d => d.key === 'weldSize'); if (d && +cur('weldSize') + 1 <= 12) add(d.label, { weldSize: +cur('weldSize') + 1 }); }
    if (out.length) return out; }
  return [];
}

// 1 つの金具について、強度計算が target 以下になる軽い断面を探す。
//   defs: ファミリーのパラメータ定義、base: 今のパラメータ（解決済み）
//   build(override) → 部品の配列（作れないときは例外）、analyze(parts) → 強度計算の結果
//   allowLighter: 今より軽い断面も候補にする（false = 今の断面から上げるだけ）
// 探し方: 鋼材ごとに系列のいちばん軽い所（または今の断面）から始め、検定比が target を超えた部材の鋼材を 1 段ずつ上げる。
//         部材が通ったら、残り（アンカー・板・溶接・吊ボルト）を 1 段ずつ上げる。最後に、下げても通る鋼材を 1 段ずつ戻す。
// 返り値: { status: 'ok'|'other'|'limit'|'error'|'empty', override, changes:[{key,label,from,to,spec}], ratio, worst, parts, res, evals }
export async function pickPlan({ defs = [], base = {}, build, analyze, target = 1, allowLighter = false, maxEval = 60, tick = null }) {
  const specs = defs.filter(d => d.type === 'spec').map(d => ({ d, key: d.key, ser: seriesOf(base[d.key]) })).filter(x => x.ser && x.ser.index >= 0);
  const idx = {}; for (const x of specs) idx[x.key] = allowLighter ? 0 : x.ser.index; const other = {}; let evals = 0;
  const ovOf = (i = idx, o = other) => { const ov = { ...o }; for (const x of specs) { const sp = x.ser.list[i[x.key]].spec; if (!sameSpec(sp, base[x.key])) ov[x.key] = sp; } for (const k of Object.keys(ov)) if (ov[k] === base[k]) delete ov[k]; return ov; };
  let fit0 = 0; try { fit0 = fitProblems(build({})).length; } catch { /* 今の形を作れないときは、下の探索で分かる */ }
  const run = async ov => { evals++; if (tick) await tick(evals); try { const parts = build(ov); const bad = fitProblems(parts); if (bad.length > fit0) return { parts, invalid: bad[0], ov }; const res = analyze(parts); if (!res || res.error) return { error: res?.error || '計算できませんでした' }; return { parts, res, ov }; } catch (e) { return { error: e.message || String(e) }; } };
  // 部品がどの鋼材のパラメータから来ているか（1 つだけ変えて、鋼材が変わった部品を見る）。部品の数が変わるファミリーでは使わない
  let owner = null; try { const p0 = build({}); owner = new Map(); for (const x of specs) { const alt = x.ser.list[x.ser.index === 0 ? Math.min(1, x.ser.list.length - 1) : 0].spec; if (sameSpec(alt, base[x.key])) continue; const p1 = build({ [x.key]: alt }); if (p1.length !== p0.length) { owner = null; break; } p1.forEach((pt, i) => { if (pt.spec !== p0[i].spec) { if (!owner.has(i)) owner.set(i, new Set()); owner.get(i).add(x.key); } }); } } catch { owner = null; }
  const keysOf = (it, parts, cur) => { const part = parts[it.partIndex]; if (part?.kind !== 'member') return []; if (owner?.has(it.partIndex)) return [...owner.get(it.partIndex)]; return specs.filter(x => sameSpec(cur(x.key), part.spec)).map(x => x.key); };
  let st = await run(ovOf()); let status = 'limit'; let guard = 0;
  for (; ;) {
    if (++guard > 400) break;
    const cur = k => { const x = specs.find(q => q.key === k); return x ? x.ser.list[idx[k]].spec : (other[k] ?? base[k]); };
    if (st.invalid) { /* 穴が入らない断面: その部品の鋼材を 1 段上げる */ const ks = keysOf({ partIndex: st.invalid.partIndex }, st.parts, cur).filter(k => idx[k] < specs.find(q => q.key === k).ser.list.length - 1); if (!ks.length || evals >= maxEval) { status = 'error'; st = { error: `${st.invalid.part} の穴（φ${st.invalid.d}）が入る断面がありません` }; break; } for (const k of ks) idx[k]++; st = await run(ovOf()); continue; }
    if (st.error) { /* 部品を作れない断面（小さすぎるなど）: いちばん軽い鋼材から 1 段上げて、作れる所まで進める */ const low = specs.filter(x => idx[x.key] < x.ser.list.length - 1).sort((a, b) => idx[a.key] / a.ser.list.length - idx[b.key] / b.ser.list.length)[0]; if (!low || evals >= maxEval) { status = 'error'; break; } idx[low.key]++; st = await run(ovOf()); continue; }
    if (st.res.empty) { status = 'empty'; break; }
    if (st.res.ratio <= target + 1e-9) { status = 'ok'; break; }
    if (evals >= maxEval) { status = 'limit'; break; }
    const over = st.res.items.filter(i => i.ratio > target && i.scope !== 'system').sort((a, b) => b.ratio - a.ratio);
    const up = new Set(); for (const it of over) if (it.scope === 'member') for (const k of keysOf(it, st.parts, cur)) { const x = specs.find(q => q.key === k); if (idx[k] < x.ser.list.length - 1) up.add(k); }
    if (up.size) { for (const k of up) idx[k]++; st = await run(ovOf()); continue; }
    const cands = otherCands(over, st.parts, cur, defs); if (!cands.length) { status = over.some(i => i.scope === 'member' && st.parts[i.partIndex]?.kind === 'member') ? 'limit' : 'other'; break; }
    let best = null; for (const c of cands) { const t = await run(ovOf(idx, { ...other, ...c.override })); if (!t.error && !t.invalid && (!best || t.res.ratio < best.t.res.ratio)) best = { c, t }; }
    if (!best || best.t.res.ratio >= st.res.ratio - 1e-6) { status = 'other'; break; }
    Object.assign(other, best.c.override); st = best.t;
  }
  // 下げても通る鋼材を戻す（重い鋼材から）。今より軽くしない設定のときは、今の断面より下げない
  if (status === 'ok') { let moved = true; while (moved && evals < maxEval) { moved = false; for (const x of [...specs].sort((a, b) => b.ser.list[idx[b.key]].w - a.ser.list[idx[a.key]].w)) { const lo = allowLighter ? 0 : x.ser.index; if (idx[x.key] <= lo || evals >= maxEval) continue; const t = await run(ovOf({ ...idx, [x.key]: idx[x.key] - 1 })); if (!t.error && !t.invalid && !t.res.empty && t.res.ratio <= target + 1e-9) { idx[x.key]--; st = t; moved = true; } } } }
  const override = st.error ? {} : ovOf(); const changes = [];
  for (const [k, v] of Object.entries(override)) { const d = defs.find(q => q.key === k); changes.push({ key: k, label: d?.label || k, from: base[k], to: v, spec: d?.type === 'spec' }); }
  const res = st.error ? null : st.res; const w = res?.worst;
  return { status, ok: status === 'ok', override, changes, ratio: res ? res.ratio : null, worst: w ? `${w.part} ${w.label}` : '', worstScope: w?.scope || '', parts: st.parts || null, res, evals, error: st.error || null };
}

// 選定表（書き出し用）。rows: [{ mark, name, specs:[[label, spec]], cells:{ S:{kh, now:{ratio}, pick:{...}, dMass} } }]
export const PICK_HEAD = ['金具', '種類', '耐震クラス', '設置階', 'KH', '今の鋼材', '今のままの検定比', '今のままの判定', '選んだ鋼材・仕様', '変える所', '選んだあとの検定比', '判定', '決め手', '重さの増減 kg'];
export const pickStatusText = c => c.pick.status === 'ok' ? (c.pick.changes.length ? 'OK（変更あり）' : 'OK（今のまま）') : c.pick.status === 'other' ? 'NG（鋼材以外が決め手）' : c.pick.status === 'limit' ? 'NG（系列のいちばん大きい断面でも不足）' : c.pick.status === 'empty' ? '荷重なし' : 'NG（計算できない）';
export function pickTable(rows, { floor }) {
  const r2 = v => v == null ? '' : (Math.round(v * 100) / 100).toFixed(2); const out = [];
  for (const row of rows) for (const cls of SEIS_CLASSES) { const c = row.cells?.[cls]; if (!c) continue;
    out.push([row.mark, row.name, cls, FLOOR_LABEL[floor], r2(c.kh), row.specs.map(s => `${s[0]} ${s[1]}`).join(' / '), r2(c.now.ratio), c.now.ratio <= 1 ? 'OK' : 'NG', c.final.map(s => `${s[0]} ${s[1]}`).join(' / '), c.pick.changes.map(x => `${x.label}: ${x.from} → ${x.to}`).join(' / ') || '変更なし', r2(c.pick.ratio), pickStatusText(c), c.pick.worst, c.dMass == null ? '' : (c.dMass >= 0 ? '+' : '') + c.dMass.toFixed(2)]); }
  return out;
}
