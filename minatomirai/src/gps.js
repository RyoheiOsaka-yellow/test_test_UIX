// 実測の人流 (位置情報データの集計) を地図と図表で見る。対象は 250 m メッシュ・日別・時間帯別 (2024〜2025 年)。
//   マップ : メッシュごとの来訪者数などを、タイルか柱で 3D の街に重ねる (中心部 / 広域)
//   クラブ : 会場ごとに、試合日とそれ以外の日を比べる (来訪者数、時間帯、居住地、属性、宿泊)
//   周遊   : 試合日に会場と同じ日に訪れた場所
//   施策   : 宇都宮駅西口商店街 周遊キャンペーンの基準値 (アリーナ来場者のうち西口にも立ち寄った人)
// 数値はすべて提供データの拡大推計値 (countw) の集計。試合日程と入場者数は公開情報。
import * as THREE from 'three';
import { glassMaterial, initRings, initTags, initDots, roofPlacer, DG } from './gpsfx.js';
import { showReport } from './report.js';
import { teamHome } from './teams.js';

const RAMP = { heat: ['#ffe58a', '#fecb5c', '#fd9f3c', '#f96a2c', '#e8301f', '#bd0026', '#7a0030'], light: ['#ffffcc', '#ffeda0', '#fed976', '#feb24c', '#fd8d3c', '#fc4e2a', '#e31a1c', '#b10026'], dark: ['#2a0a6b', '#5c01a6', '#9c179e', '#cc4778', '#ed7953', '#fdb42f', '#f0f921'], div: ['#2166ac', '#67a9cf', '#d1e5f0', '#f7f7f7', '#fddbc7', '#ef8a62', '#b2182b'] };
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const LUTS = new Map();   // 色の段 → 256 段の色表 (ヒートの塗り直しで 1 画素ごとに呼ぶので、毎回 16 進を読まない)
const lutOf = stops => { let l = LUTS.get(stops); if (!l) { const s = stops.map(hex); l = new Uint8Array(256 * 3); for (let j = 0; j < 256; j++) { const x = Math.min(0.9999, j / 255) * (s.length - 1), i = Math.floor(x), f = x - i; for (let k = 0; k < 3; k++) l[j * 3 + k] = Math.round(s[i][k] + (s[i + 1][k] - s[i][k]) * f); } LUTS.set(stops, l); } return l; };
const rampAt = (stops, t) => { const l = lutOf(stops), j = Math.round(Math.max(0, Math.min(1, t)) * 255) * 3; return [l[j], l[j + 1], l[j + 2]]; };
const css = c => `rgb(${c.join(',')})`;
const fmt = v => Math.round(v).toLocaleString('ja-JP');
const f1 = v => (Math.round(v * 10) / 10).toLocaleString('ja-JP');
const pct = v => `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dec = (b, T) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new T(u.buffer); };
const WD = ['日', '月', '火', '水', '木', '金', '土'], CLS = ['平日', '土曜', '日曜・祝日'];
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const quant = (a, q) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };

export function initGps(ctx) {
  const { scene, data: G, site, header, terrainSampler, getCamera, canvas, flyTo, onTheme, setWide, wide, lrt, venues, pub, pref, flyHome } = ctx;
  const N = G.meta.days, D0 = new Date(G.meta.start + 'T00:00:00'), cls = G.cal.cls;
  const dateOf = i => new Date(D0.getTime() + i * 864e5), iso = i => { const d = dateOf(i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const dlabel = i => { const d = dateOf(i); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}${cls[i] === 2 && d.getDay() !== 0 ? '・祝' : ''}）`; };
  // ---- 位置: メッシュコード → 原点からの m ----
  const lat0 = header.origin.lat, lon0 = header.origin.lon, KX = 111320 * Math.cos(lat0 * Math.PI / 180), KY = 110940, MW = KX / 320, MH = KY / 480;
  const toLocal = (lat, lon) => [(lon - lon0) * KX, (lat - lat0) * KY];
  const meshLL = c => { const s = String(c), m4 = +s[8] - 1, m5 = +s[9] - 1; return [+s.slice(0, 2) / 1.5 + +s[4] / 12 + +s[6] / 120 + (m4 >> 1) / 240 + (m5 >> 1) / 480 + 1 / 960, 100 + +s.slice(2, 4) + +s[5] / 8 + +s[7] / 80 + (m4 & 1) / 160 + (m5 & 1) / 320 + 1 / 640]; };
  const BOX = header.box, inBox = (x, y) => x > BOX[0] && x < BOX[2] && y > BOX[1] && y < BOX[3];
  // ---- データ ----
  const Wd = G.wide, NW = Wd.codes.length, wIdx = new Map(Wd.codes.map((c, i) => [c, i])), wXY = Wd.codes.map(c => toLocal(...meshLL(c)));
  const wAvg = dec(Wd.avg, Float32Array), wOut = dec(Wd.out, Float32Array), wComp = dec(Wd.comp, Float32Array), NCF = Wd.compFields.length;
  const clubMaps = Object.fromEntries(Object.entries(Wd.club).map(([k, v]) => [k, { ...v, game: dec(v.game, Float32Array), base: dec(v.base, Float32Array) }]));
  const Cd = G.core, NC = Cd.codes.length, cW = Cd.codes.map(c => wIdx.get(c)), cDaily = dec(Cd.daily, Uint16Array), cOut = dec(Cd.out, Uint16Array), cHour = dec(Cd.hour, Float32Array), cHG = dec(Cd.hourGame, Float32Array);
  const isCore = new Uint8Array(NW); cW.forEach(w => { isCore[w] = 1; });
  const HD = Cd.hourDays ? { days: Cd.hourDays.days, data: dec(Cd.hourDays.data, Uint16Array), idx: new Map(Cd.hourDays.days.map((d, k) => [d, k])) } : null;   // 主な会場の試合日ごとの時間帯別 [中心部メッシュ × 試合日 × 24]
  const MAINV = site.mainVenue ?? 'brex', meshOf = (lat, lon) => { const p = Math.floor(lat * 1.5), u = Math.floor(lon - 100), a = (lat * 1.5 - p) * 8, b = (lon - 100 - u) * 8, q = Math.floor(a), v = Math.floor(b), c = (a - q) * 10, d = (b - v) * 10, r = Math.floor(c), w = Math.floor(d), e = (c - r) * 2, f = (d - w) * 2, m4 = Math.floor(e) * 2 + Math.floor(f) + 1, m5 = Math.floor((e - Math.floor(e)) * 2) * 2 + Math.floor((f - Math.floor(f)) * 2) + 1; return `${p}${u}${q}${v}${r}${w}${m4}${m5}`; };
  // 広域メッシュの格子 (ヒート表示用)。1 マス = 緯度 1/480°・経度 1/320°
  const wLL = Wd.codes.map(meshLL), gLat0 = Math.min(...wLL.map(q => q[0])), gLon0 = Math.min(...wLL.map(q => q[1])), wGX = wLL.map(q => Math.round((q[1] - gLon0) * 320)), wGY = wLL.map(q => Math.round((q[0] - gLat0) * 480)), GW = Math.max(...wGX) + 1, GH = Math.max(...wGY) + 1;
  const V = {};
  for (const [k, v] of Object.entries(G.venues)) {
    const sp = o => ({ cities: o.cities, d: dec(o.d, Uint16Array), j: dec(o.j, Uint8Array), w: dec(o.w, Uint16Array), other: dec(o.other, Uint16Array) });
    V[k] = { ...v, xy: toLocal(v.lat, v.lon), daily: dec(v.daily, Float32Array), hour: dec(v.hour, Uint16Array), hourOut: dec(v.hourOut, Uint16Array), demo: dec(v.demo, Uint16Array), stay: dec(v.stay, Uint16Array), org: sp(v.org), lodg: sp(v.lodg),
      clusterDaily: dec(v.clusterDaily, Uint16Array), od: { ...v.od, cd: dec(v.od.cd, Uint16Array), cm: dec(v.od.cm, Uint16Array), cw: dec(v.od.cw, Uint16Array), tot: dec(v.od.tot, Float32Array) } };
  }
  const fld = (vk, f) => V[vk].daily.subarray(f * N, (f + 1) * N);
  const town = c => { const t = G.towns?.[c]; return t && t[1] ? (t[0] && t[0] !== '宇都宮市' ? t[0] + ' ' : '') + t[1] : ''; };
  const cityName = c => G.cities[c]?.[0] ?? c;
  // エリア (site.zones の四角に中心が入る中心部メッシュ)
  const zones = (site.zones || []).map(z => ({ ...z, cm: Cd.codes.map((c, i) => { const [la, lo] = meshLL(c); return la >= z.rect[0] && la < z.rect[2] && lo >= z.rect[1] && lo < z.rect[3] ? i : -1; }).filter(i => i >= 0) }));
  const zoneOf = new Map(); zones.forEach(z => z.cm.forEach(i => zoneOf.set(i, z)));
  const placeName = c => { const ci = Cd.codes.indexOf(c), z = ci >= 0 ? zoneOf.get(ci) : null, v = Object.values(V).find(q => q.meshes.includes(c)); return v ? v.n : (z ? `${z.n}（${town(c)}）` : town(c) || c); };
  const shortName = c => { const ci = Cd.codes.indexOf(c), z = ci >= 0 ? zoneOf.get(ci) : null, v = Object.values(V).find(q => q.meshes.includes(c)), t = town(c); return v ? v.n : z?.id === 'jr' ? `JR 宇都宮駅（${t}）` : t || z?.n || c; };
  // ---- 試合日と比較日 ----
  const combos = [];   // クラブ × 会場
  for (const cl of site.clubs) {
    if (site.focus?.clubs && !site.focus.clubs.includes(cl.id)) continue;   // クラブ専用版は、そのクラブの組み合わせだけ
    const by = new Map(); for (const g of G.games) if (g.club === cl.id && g.v) by.set(g.v, (by.get(g.v) || 0) + 1);
    for (const [v, n] of [...by].sort((a, b) => b[1] - a[1])) if (n >= 5) combos.push({ key: `${cl.id}@${v}`, club: cl, v, n, label: `${cl.n} ／ ${V[v].n}（${n} 試合）` });
    if (!by.size) combos.push({ key: `${cl.id}@${cl.venue}`, club: cl, v: cl.venue, n: 0, events: true, label: `${cl.n} ／ ${V[cl.venue].n}（イベント日で代用）` });
  }
  const busyAt = vk => { const s = new Set(V[vk].eventDays); for (const g of G.games) if (g.v === vk) s.add(g.i); return s; };
  const gameIdx = cb => cb.events ? [...new Set([...V[cb.v].eventDays, ...G.games.filter(g => g.v === cb.v).map(g => g.i)])].sort((a, b) => a - b) : [...new Set(G.games.filter(g => g.club === cb.club.id && g.v === cb.v).map(g => g.i))].sort((a, b) => a - b);
  // 比較日: 試合日と同じ曜日区分・同じ月で、その会場に試合もイベントも無い日。曜日区分ごとに試合日の日数で重み付けする
  function baseDays(gi, vk) { const busy = busyAt(vk), out = []; for (let c = 0; c < 3; c++) { const gd = gi.filter(i => cls[i] === c); if (!gd.length) continue; const ms = new Set(gd.map(i => iso(i).slice(0, 7))), bd = []; for (let i = 0; i < N; i++) if (cls[i] === c && !busy.has(i) && ms.has(iso(i).slice(0, 7))) bd.push(i); if (bd.length) out.push({ w: gd.length, bd }); } return out; }
  const cmp = (get, gi, groups) => { const g = mean(gi.map(get)); let b = 0, w = 0; for (const q of groups) { b += q.w * mean(q.bd.map(get)); w += q.w; } return { g, b: w ? b / w : 0 }; };

  // ---- 状態 ----
  const S = { on: true, open: true, tab: 'map', metric: 'total', scope: 'core', style: 'col', mode: 'avg', cls: 0, date: 0, hour: -1, combo: (combos.find(c => c.v === MAINV) ?? combos[0])?.key, clubView: 'sum', sel: null, arcs: true, rate: 3, dark: false, play: false, odm: 'same', trial: false, lrtBars: 'gps', lrtOn: true, trams: true, q: -1, tm: 'hour', tsp: 1, tclock: true, tlock: 0, baG: -1, bam: 'stay', fine: 1, useT: true, tags: true, vfit: true };
  const combo = () => combos.find(c => c.key === S.combo) ?? combos[0];
  const METRICS = {
    total: { n: '来訪者数', unit: '人/日' }, out: { n: '県外からの来訪者数', unit: '人/日' },
    outShare: { n: '県外からの割合', unit: '%', comp: 5 }, car: { n: '車で来た人の割合', unit: '%', comp: 0 }, train: { n: '鉄道で来た人の割合', unit: '%', comp: 1 }, walk: { n: '徒歩で来た人の割合', unit: '%', comp: 2 },
    lodg: { n: '宿泊（有料）した人の割合', unit: '%', comp: 6 }, female: { n: '女性の割合', unit: '%', comp: 8 }, young: { n: '10〜20 代の割合', unit: '%', comp: [9, 10] }, senior: { n: '60 代以上の割合', unit: '%', comp: [14, 15] },
    ...(pub?.codes ? { pop: { n: '夜間人口（国勢調査 2020）', unit: '人', pubk: 'pop' }, emp: { n: '従業者数（経済センサス）', unit: '人', pubk: 'emp' }, perPop: { n: '来訪者 ÷ 夜間人口（平日）', unit: '倍', pubk: 'pop', ratio: true }, food: { n: '宿泊・飲食の事業所数（経済センサス）', unit: '所', pubk: 'food' } } : {}),
    ...Object.fromEntries(Object.entries(clubMaps).map(([k, v]) => [`up:${k}`, { n: `試合日の増減: ${site.clubs.find(c => c.id === v.club)?.n ?? v.club}（${V[v.venue].n}）`, unit: '人/日', club: k, div: true }])),
  };
  // 公開統計 (メッシュコードで広域メッシュに合わせる)
  const pubArr = {}; if (pub?.codes) { const ix = pub.codes.map(c => wIdx.get(c)); for (const k of ['pop', 'emp', 'food']) { const a = new Float32Array(NW); (pub[k] || []).forEach((x, j) => { if (ix[j] !== undefined) a[ix[j]] = x; }); pubArr[k] = a; } }
  // その指標のメッシュごとの値 (NaN = 値なし)
  function values() {
    const M = METRICS[S.metric], v = new Float32Array(NW).fill(NaN);
    if (M.pubk) { const a = pubArr[M.pubk]; for (let i = 0; i < NW; i++) { const x = a[i]; if (M.ratio) { if (x >= 20 && wAvg[i * 3] > 0) v[i] = wAvg[i * 3] / x; } else if (x > 0) v[i] = x; } return v; }
    if (M.club) { const c = clubMaps[M.club]; for (let i = 0; i < NW; i++) { const d = c.game[i] - c.base[i]; if (c.game[i] > 0 || c.base[i] > 0) v[i] = d; } return v; }
    if (M.comp !== undefined) { const cs = [].concat(M.comp); for (let i = 0; i < NW; i++) { if (wAvg[i * 3] + wAvg[i * 3 + 1] + wAvg[i * 3 + 2] < 30) continue; let s = 0; for (const c of cs) s += wComp[i * NCF + c]; v[i] = M.raw ? s : s * 100; } return v; }
    const src = S.metric === 'out' ? wOut : wAvg;
    if (tOn()) {   // 特定の日の、特定の時刻 (15 分刻み)。再生中は、前後の刻みのあいだを補間する
      const D = dayOf(S.date), a = D[S.tm][S.metric === 'out' ? 1 : 0], q0 = Math.min(NQ - 1, Math.floor(S.q)), f = S.q - q0, q1 = Math.min(NQ - 1, q0 + 1);
      cW.forEach((w, ci) => { if (T.row[ci] >= 0) v[w] = a[ci * NQ + q0] * (1 - f) + a[ci * NQ + q1] * f; }); return v;
    }
    if (S.mode === 'date') {   // 特定の日: 中心部と会場のメッシュだけ
      const a = S.metric === 'out' ? cOut : cDaily; cW.forEach((w, ci) => { v[w] = a[ci * N + S.date]; });
      if (S.metric === 'total') for (const q of Object.values(V)) q.cluster.forEach((c, k) => { const w = wIdx.get(c); if (w !== undefined && !isCore[w]) v[w] = q.clusterDaily[k * N + S.date]; });
      return v;
    }
    if (S.hour >= 0 && S.metric === 'total') { cW.forEach((w, ci) => { v[w] = cHour[(ci * 3 + S.cls) * 24 + S.hour]; }); return v; }
    for (let i = 0; i < NW; i++) { const x = src[i * 3 + S.cls]; if (x > 0) v[i] = x; }
    return v;
  }

  // ---- 任意の日を 15 分刻みで見る ----
  // データのいちばん細かい刻みは「その 1 時間のあいだにいた人」(列の名前は d_arrive_hour だが、1 日の合計が来訪者数の (1 + 平均滞在時間) 倍になるので、着いた時刻ではなく、いた時間帯ごとの人数と判断した)
  //   hour = その 1 時間にいた人 (実測)。時間帯の中心どうしを直線で結んで 15 分刻みにする
  //   arr  = 着いた人数の推計 (人/時)。その 1 時間にいた人から、時間帯の初めにすでにいた人を引く
  //   stay = その瞬間にいる人の推計。着いた人数に、メッシュ × 日ごとの滞在時間の分布 (まだ残っている割合) を掛けて足し合わせる
  const TD = ctx.time && ctx.time.days === N ? ctx.time : null, NQ = 96, KL = 64;   // KL: 着いてから 16 時間ぶん (15 分刻み)
  const T = { st: TD ? 'idle' : 'none', a: [null, null], k: [1, 1], row: null, kern: null, day: null, avg: new Map() };
  const tOn = () => S.mode === 'date' && S.q >= 0 && T.st === 'ready' && (S.metric === 'total' || S.metric === 'out');
  const hhmm = q => { const m = Math.min(NQ - 1, Math.floor(q)) * 15; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
  const TMN = { hour: 'その 1 時間にいた人（実測）', stay: 'その時刻にいる人（推計）', arr: '着いた人（推計・1 時間あたり）' };
  // 滞在時間の分布 fr (段ごとの割合、E = 段の境の分) から、残っている割合を着いた時間帯 (1 時間の幅) でならした重みを作る。out[off + m] = 着いた時間帯の始まりから m × 15 分後に、まだいる割合
  const Wg = new Float64Array(KL * 3 + 1);
  function kernFrom(fr, E, out, off) {
    const NB = E.length - 1; let prev = 1; for (let g = 1; g <= KL * 3; g++) { const t = g * 5; let cdf = 0; for (let b = 0; b < NB; b++) { if (t >= E[b + 1]) cdf += fr[b]; else { if (t > E[b]) cdf += fr[b] * (t - E[b]) / (E[b + 1] - E[b]); break; } } const sv = Math.max(0, 1 - cdf); Wg[g] = Wg[g - 1] + (prev + sv) / 2 * (5 / 60); prev = sv; }
    out[off] = 0; for (let m = 1; m < KL; m++) out[off + m] = Wg[m * 3] - Wg[Math.max(0, m * 3 - 12)];
  }
  async function inflate(b64) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); }
  function loadTime() {
    if (T.st !== 'idle') return; if (typeof DecompressionStream === 'undefined') { T.st = 'fail'; return; } T.st = 'loading';
    Promise.all([inflate(TD.tot.z), inflate(TD.out.z), TD.stayD ? inflate(TD.stayD.z) : null]).then(([a, b, sd]) => {
      const ix = new Map(TD.codes.map((c, i) => [c, i])); T.row = Cd.codes.map(c => ix.get(c) ?? -1); T.a = [a, b]; T.k = [TD.tot.k, TD.out.k];
      // 残っている割合を、着いた時間帯 (1 時間の幅) でならした重み。kern[m] = 着いた時間帯の始まりから m × 15 分後に、まだいる割合
      T.kern = new Float32Array(TD.codes.length * 3 * KL); const E12 = [0, ...TD.stayBins, TD.stayBins[TD.stayBins.length - 1] + 180];
      TD.stay.forEach((byCls, r) => byCls.forEach((fr, c) => kernFrom(fr, E12, T.kern, (r * 3 + c) * KL)));
      if (sd && TD.stayD.bins) {   // 日ごとの分布 (段をまとめたもの)。曜日区分の分布も同じ段にまとめておき、その日の人数が少ないときに寄せる
        const eb = TD.stayD.bins, NB = eb.length + 1; T.sd = sd; T.sdE = [0, ...eb, eb[eb.length - 1] + 180]; T.sdN = NB; T.sdCls = new Float32Array(TD.codes.length * 3 * NB);
        TD.stay.forEach((byCls, r) => byCls.forEach((fr, c) => fr.forEach((x, b) => { const hi = b < TD.stayBins.length ? TD.stayBins[b] : Infinity; let k = eb.findIndex(e => hi <= e); if (k < 0) k = NB - 1; T.sdCls[(r * 3 + c) * NB + k] += x; })));
      }
      T.st = 'ready'; paint(); render();
    }).catch(() => { T.st = 'fail'; render(); });
  }
  // 1 日ぶん: メッシュ × 96 刻み (計 と 県外)。前の日に着いてまだいる人も足す
  function dayOf(d, lite) {   // lite: 計だけを求め、いまの日の控えを書き換えない (試合の前後の集計用)
    if (T.day?.d === d) return T.day; if (!lite && T.alt?.d === d) { const x = T.alt; T.alt = T.day; return (T.day = x); }   // 2 画面の比較では 2 つの日を交互に使うので、1 つ前の日も控えておく
    const mk = () => [new Float32Array(NC * NQ), new Float32Array(NC * NQ)], mq = () => [new Float32Array(NQ), new Float32Array(NQ)];
    const D = { d, hour: mk(), stay: mk(), arr: mk(), sum: { hour: mq(), stay: mq(), arr: mq() }, bars: [new Float32Array(24), new Float32Array(24)], max: { hour: [1, 1], stay: [1, 1], arr: [1, 1] } }, hr = new Float32Array(72), ar = new Float32Array(49), dk = new Float32Array(NC * 2 * KL), frD = new Float32Array(16), PRIOR = 1500;   // PRIOR: その日の分布を半分だけ信じる人数 (拡大推計の人数)
    for (let mi = 0; mi < (lite ? 1 : 2); mi++) {
      const A = T.a[mi], k = T.k[mi], pk = { hour: [], stay: [], arr: [] };
      for (let ci = 0; ci < NC; ci++) {
        const r = T.row[ci]; if (r < 0) continue; let ph = 0, pa = 0, ps = 0;
        if (mi === 0) for (let w = 0; w < 2; w++) {   // 前の日と当日の核。その日の分布があれば、人数に応じて曜日区分の分布と混ぜる (人数が少ない日は曜日区分の分布に近づける)
          const dd = d - 1 + w, c = cls[Math.max(0, dd)], o = (ci * 2 + w) * KL;
          if (!T.sd || dd < 0) { dk.set(T.kern.subarray((r * 3 + c) * KL, (r * 3 + c + 1) * KL), o); continue; }
          const NB = T.sdN, n = cDaily[ci * N + dd], a = n / (n + PRIOR); let t = 0; for (let b = 0; b < NB; b++) t += T.sd[(r * N + dd) * NB + b]; const aa = t > 0 ? a : 0;
          for (let b = 0; b < NB; b++) frD[b] = (t > 0 ? T.sd[(r * N + dd) * NB + b] / t : 0) * aa + T.sdCls[(r * 3 + c) * NB + b] * (1 - aa); kernFrom(frD, T.sdE, dk, o);
        }
        for (let j = 0; j < 72; j++) { const dd = d - 1 + Math.floor(j / 24); if (dd < 0 || dd >= N) { hr[j] = 0; continue; } const x = A[(r * N + dd) * 24 + j % 24] / k; hr[j] = x * x; }
        for (let h = 0; h < 24; h++) D.bars[mi][h] += hr[24 + h];
        // 着いた人数の逆算: その 1 時間にいた人 = 時間帯の初めにすでにいた人 + その 1 時間に着いた人。前の日の 0 時から順に解く
        for (let j = 0; j < 48; j++) { let P = 0; for (let i = Math.max(0, j - 15); i < j; i++) if (ar[i] > 0) P += ar[i] * dk[(ci * 2 + (i < 24 ? 0 : 1)) * KL + 4 * (j - i)]; ar[j] = Math.max(0, hr[j] - P); } ar[48] = ar[47];
        for (let q = 0; q < NQ; q++) {
          const x = (q - 2) / 4 + 24, h0 = Math.floor(x), f = x - h0, nh = hr[h0] * (1 - f) + hr[h0 + 1] * f, a = ar[h0] * (1 - f) + ar[h0 + 1] * f; let p = 0;
          for (let hh = Math.max(0, Math.ceil((q + 97 - KL) / 4)); hh <= 47 && q + 96 - 4 * hh >= 1; hh++) if (ar[hh] > 0) p += ar[hh] * dk[(ci * 2 + (hh < 24 ? 0 : 1)) * KL + q + 96 - 4 * hh];
          p = Math.min(p, hr[24 + (q >> 2)]);   // その瞬間にいる人は、その 1 時間にいた人を超えない
          const o = ci * NQ + q; D.hour[mi][o] = nh; D.arr[mi][o] = a; D.stay[mi][o] = p; D.sum.hour[mi][q] += nh; D.sum.arr[mi][q] += a; D.sum.stay[mi][q] += p; if (nh > ph) ph = nh; if (a > pa) pa = a; if (p > ps) ps = p;
        }
        pk.hour.push(ph); pk.arr.push(pa); pk.stay.push(ps);
      }
      for (const kd of ['hour', 'stay', 'arr']) D.max[kd][mi] = Math.max(1, quant(pk[kd], 0.985));
    }
    if (lite) return D; T.alt = T.day; return (T.day = D);
  }
  // メッシュの集まり (cells = 中心部メッシュの番号) の、その日の 96 刻み
  const cellsCurve = (D, kind, mi, cells) => { const o = new Float32Array(NQ); for (const ci of cells) if (T.row[ci] >= 0) for (let q = 0; q < NQ; q++) o[q] += D[kind][mi][ci * NQ + q]; return o; };
  // 同じ曜日区分の平均の日の「その 1 時間にいた人」(実測の平均。計だけ)
  function avgCurve(c, cells, key) {
    const kk = `${c}:${key}`; if (T.avg.has(kk)) return T.avg.get(kk); const o = new Float32Array(24);
    for (const ci of cells) if (T.row[ci] >= 0) for (let h = 0; h < 24; h++) o[h] += cHour[(ci * 3 + c) * 24 + h];
    T.avg.set(kk, o); return o;
  }
  const allCells = Array.from({ length: NC }, (_, i) => i);
  // 1 日の図: 棒 = その 1 時間にいた人 (実測)、線 = その瞬間にいる人 (推計・15 分刻み)、点線 = 平均の日の実測。縦の線がいまの時刻で、クリックするとその時刻に移る
  function dayChart(o) {   // { bars[24], line[96], avg[96]?, marks: [{ q, n }], c }
    const W = 320, H = 92, L = 28, R = 4, B = 12, mx = Math.max(1e-6, ...o.bars, ...o.line, ...(o.avg || [])), X = q => L + q / NQ * (W - L - R), Y = v => H - B - v / mx * (H - B - 10), bw = (W - L - R) / 24;
    let svg = [0, 0.5, 1].map(t => `<line x1="${L}" x2="${W - R}" y1="${Y(mx * t)}" y2="${Y(mx * t)}" stroke="rgba(120,180,255,0.14)"/><text x="${L - 3}" y="${Y(mx * t) + 3}" font-size="7.5" fill="#7d93b5" text-anchor="end">${fmt(mx * t)}</text>`).join('');
    for (const h of [0, 6, 12, 18, 24]) svg += `<text x="${X(h * 4)}" y="${H - 2}" font-size="7.5" fill="#7d93b5" text-anchor="${h === 24 ? 'end' : h ? 'middle' : 'start'}">${h}時</text>`;
    o.bars.forEach((v, h) => { svg += `<rect x="${(X(h * 4) + 0.6).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${(bw - 1.2).toFixed(1)}" height="${(H - B - Y(v)).toFixed(1)}" fill="rgba(77,163,255,0.42)"><title>${h} 時台にいた人 ${fmt(v)} 人</title></rect>`; });
    if (o.avg) svg += `<polyline fill="none" stroke="#9fb3d1" stroke-width="1" stroke-dasharray="3 3" points="${[...o.avg].map((v, h) => `${X(h * 4 + 2).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>`;
    svg += `<polyline fill="none" stroke="${o.c ?? '#ffb347'}" stroke-width="1.8" points="${[...o.line].map((v, q) => `${X(q + 0.5).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>`;
    for (const m of o.marks || []) svg += `<line x1="${X(m.q)}" x2="${X(m.q)}" y1="4" y2="${H - B}" stroke="#fff" stroke-dasharray="2 2" stroke-width="0.8"/><text x="${X(m.q) + 2}" y="10" font-size="7.5" fill="#fff">${esc(m.n)}</text>`;
    svg += `<line class="gp-tcur" x1="0" x2="0" y1="2" y2="${H - B}" stroke="#00e5ff" stroke-width="1.2"/><rect class="gp-tjump" x="${L}" y="0" width="${W - L - R}" height="${H - B}" fill="transparent" style="cursor:pointer"/>`;
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block" data-l="${L}" data-w="${W - L - R}">${svg}</svg>`;
  }
  const kickQ = g => { const m = /^(\d+):(\d+)/.exec(g.kickoff || ''); return m ? +m[1] * 4 + +m[2] / 15 : null; };
  function timeUI() {
    if (T.st === 'none') return ''; const on = S.q >= 0;
    let h = seg('gp-tq', on ? 'q' : 'day', [['day', '1 日の計'], ['q', '15 分ごとに見る']]); if (!on) return h;
    if (T.st === 'fail') return h + '<div class="note">このブラウザでは、時間帯のデータを展開できませんでした（新しい版の Chrome・Edge・Safari・Firefox で開いてください）。</div>';
    if (T.st !== 'ready') return h + '<div class="note">時間帯のデータを読み込んでいます…</div>';
    const D = dayOf(S.date), mi = S.metric === 'out' ? 1 : 0, c = cls[S.date], games = G.games.filter(g => g.i === S.date), ci = S.sel ? Cd.codes.indexOf(S.sel) : -1;
    h += `<div class="cal-row"><span>時刻</span><input type="range" id="gp-q" min="0" max="${NQ - 1}" step="1" value="${Math.floor(S.q)}" /><b id="gp-qv" style="width:auto">${hhmm(S.q)}</b></div>
      <div class="btn-row" style="margin:2px 0"><button data-dq="-4">−1 時間</button><button data-dq="-1">−15 分</button><button data-dq="1">+15 分</button><button data-dq="4">+1 時間</button><button id="gp-play" class="${S.play ? 'active' : ''}" style="flex:1.3" title="標準の速さでは、1 秒で 1 時間ぶん進みます">${S.play ? '■ 止める' : '▶ 再生'}</button></div>
      ${seg('gp-tm', S.tm, [['hour', 'いた人（実測）'], ['stay', 'いまいる人（推計）'], ['arr', '着いた人（推計）']])}${seg('gp-tsp', S.tsp, [[0.5, 'ゆっくり'], [1, '標準'], [3, '速い']])}
      <label class="row"><input type="checkbox" id="gp-tclock" ${S.tclock ? 'checked' : ''}/> 街の時計も合わせる（${lrt ? 'ライトライン・' : ''}歩行者・日ざし）</label>
      <label class="row"><input type="checkbox" id="gp-tlock" ${S.tlock > 0 ? 'checked' : ''}/> 色と高さの基準を固定する（ほかの日と同じ物差しで比べる）</label>
      ${mi ? '' : `<label class="row"><input type="checkbox" id="gp-vfit" ${S.vfit ? 'checked' : ''}/> 会場の人数を、公表の入場者数に合わせる</label>`}
      <div class="an-kpis" id="gp-tk" style="margin-top:4px"></div>
      <div class="sec-title" style="margin-top:8px">この日の 1 日の動き（3D の範囲の合計${mi ? '・県外から' : ''}）</div>${dayChart({ bars: D.bars[mi], line: D.sum.stay[mi], avg: mi ? null : avgCurve(c, allCells, 'all') })}
      <div class="legend"><span><i style="background:rgba(77,163,255,0.6)"></i>その 1 時間にいた人（実測）</span><span><i style="background:#ffb347"></i>いまいる人（推計）</span>${mi ? '' : `<span><i style="background:#9fb3d1"></i>${CLS[c]}の平均（実測・点線）</span>`}<span><i style="background:#00e5ff"></i>いまの時刻</span></div>`;
    for (const [vk, v] of Object.entries(V)) {   // 会場のメッシュ (3D の範囲に入っているもの)
      const cells = v.meshes.map(m => Cd.codes.indexOf(m)).filter(i => i >= 0 && T.row[i] >= 0); if (!cells.length) continue; const gs = games.filter(g => g.v === vk), bars = new Float32Array(24); for (const i of cells) for (let hh = 0; hh < 24; hh++) { const x = T.a[mi][(T.row[i] * N + S.date) * 24 + hh] / T.k[mi]; bars[hh] += x * x; }
      h += `<div class="sec-title" style="margin-top:8px">${esc(v.n)}${gs.length ? `（${gs.map(g => `${esc(site.clubs.find(q => q.id === g.club)?.n ?? '試合')}${g.kickoff ? ' ' + esc(g.kickoff) + ' 開始' : ''}`).join('・')}）` : ''}</div>${dayChart({ bars, line: cellsCurve(D, 'stay', mi, cells), avg: mi ? null : avgCurve(c, cells, 'v:' + vk), marks: gs.map(g => ({ q: kickQ(g), n: '開始' })).filter(m => m.q != null), c: '#ff6f91' })}`;
      const R = mi ? null : fitOf(vk); if (R) h += `<div class="sec-title" style="margin-top:8px">会場にいる人（公表の入場者数 ${fmt(R.att)} 人に合わせた推計）</div>${dayChart({ bars: new Float32Array(24), line: R.fit, marks: gs.map(g => ({ q: kickQ(g), n: '開始' })).filter(m => m.q != null), c: '#ffd94d' })}<div class="note" style="margin-top:0">データの値は入場者数より小さく出るので（この日は、いちばん多い時刻で入場者数の ${Math.round(100 / R.k[Math.min(NQ - 1, Math.round(kickQ(gs[0]) ?? 0))])}%）、時刻ごとの形はそのままに、${S.tm === 'arr' ? '着いた人の合計' : 'いちばん多い時刻'}が入場者数になるように引き上げています。会場のまわりの輪・名札・粒・客席に使い、柱やタイルの値は変えません。</div>`;
    }
    if (ci >= 0 && T.row[ci] >= 0) { const bars = new Float32Array(24); for (let hh = 0; hh < 24; hh++) { const x = T.a[mi][(T.row[ci] * N + S.date) * 24 + hh] / T.k[mi]; bars[hh] = x * x; }
      h += `<div class="sec-title" style="margin-top:8px">選んだメッシュ: ${esc(shortName(S.sel))}</div>${dayChart({ bars, line: cellsCurve(D, 'stay', mi, [ci]), avg: mi ? null : avgCurve(c, [ci], 'c:' + ci), c: '#6fdc7a' })}`; }
    h += `<div class="sec-title" style="margin-top:8px">この時刻に人が多いメッシュ</div><div class="gp-bars" id="gp-ttop"></div>
      <div class="note" style="margin-top:2px">元のデータは「その 1 時間のあいだにいた人」の数（1 時間ごと）です。棒と「1 時間にいた人」は実測で、15 分刻みは時間帯のあいだを直線で補っています。「いまいる人」と「着いた人」は推計です。1 時間にいた人数から、時間帯の初めにすでにいた人（滞在時間の分布から計算）を引いて着いた人数を求め、その人たちが残っている数を足し合わせています。滞在時間の分布はその日のものを使い、人数の少ない日は曜日区分の平均に寄せています。同じ日の中で、着いた時刻による滞在時間の違いは分からないので、入っていません。図をクリックすると、その時刻に移ります。3D の範囲のメッシュだけです。</div>`;
    return h;
  }
  // 時刻が変わったときに、数字・図の縦線・一覧だけを書き換える (パネルを作り直さないので、再生中もスクロールや操作が途切れない)
  function syncTime() {
    if (S.tab !== 'map' || !tOn()) return; const D = dayOf(S.date), mi = S.metric === 'out' ? 1 : 0, q = Math.min(NQ - 1, Math.floor(S.q)), sl = el.querySelector('#gp-q'), qv = el.querySelector('#gp-qv'); if (sl && document.activeElement !== sl) sl.value = q; if (qv) qv.textContent = hhmm(q);
    el.querySelectorAll('svg[data-l]').forEach(sv => { const x = +sv.dataset.l + Math.min(NQ, S.q + 0.5) / NQ * +sv.dataset.w, ln = sv.querySelector('.gp-tcur'); ln.setAttribute('x1', x.toFixed(1)); ln.setAttribute('x2', x.toFixed(1)); });
    const tk = el.querySelector('#gp-tk'), h0 = D.sum.hour[0][q], h1 = D.sum.hour[1][q]; let pk = 0; for (let h = 1; h < 24; h++) if (D.bars[mi][h] > D.bars[mi][pk]) pk = h;
    if (tk) tk.innerHTML = kpi('この 1 時間にいた人', fmt(D.sum.hour[mi][q]), '人', mi ? '実測・県外から' : '実測・3D の範囲') + kpi('いまいる人', fmt(D.sum.stay[mi][q]), '人', '推計') + (mi ? kpi('この日のピーク', `${pk} 時台`, '', `${fmt(D.bars[mi][pk])} 人`) : kpi('県外からの割合', h0 > 0 ? pct(h1 / h0) : '−', '', `ピークは ${pk} 時台`));
    const tp = el.querySelector('#gp-ttop'); if (tp) { const a = D[S.tm][mi], top = allCells.filter(i => T.row[i] >= 0).map(i => [i, a[i * NQ + q]]).sort((x, y) => y[1] - x[1]).slice(0, 6), mx = Math.max(1, cur?.max ?? 1, top[0]?.[1] ?? 1); tp.innerHTML = top.map(([i, x]) => barRow(shortName(Cd.codes[i]), x, null, mx, fmt(x), null, `メッシュ ${Cd.codes[i]}`)).join(''); }
  }
  const clockSync = soft => { if (S.tclock && tOn()) ctx.setClock?.(Math.min(23.99, S.q / 4), soft); };
  // ---- 細分 (推定) ----
  // 実測は 250 m メッシュまで。それより細かい表示は、メッシュの値を建物の延べ床面積の比で 2・4・8 等分のマスに割り振った推定 (メッシュごとの合計は元の値のまま)。
  // S.useT: 床面積に、建物の用途 (住宅・商業・事務所・公共ほか) × 時刻の「人の密度」を掛けて配分する。密度は 250 m の実測から求めたもの (tools/gps_usefit.py)。効きすぎないように γ 乗で弱める
  // 試合やイベントのある日は、会場の建物があるメッシュの「ふだんより多い分」を会場の建物の上に置く。位置情報そのものの精度が上がるわけではない。
  const FK = 8, FQ = FK * FK, USE = ctx.use || null, FOUT = USE?.fout ?? 0.06, UIX = { res: 0, ret: 1, hot: 1, att: 1, off: 2 }, NU = 4, fSlot = new Int32Array(NW).fill(-1), ciOfW = new Int32Array(NW).fill(-1); cW.forEach((w, ci) => { if (w !== undefined) ciOfW[w] = ci; });
  let NFS = 0; if (header.buildings?.meta?.length) for (let i = 0; i < NW; i++) if (isCore[i] && inBox(...wXY[i])) fSlot[i] = NFS++;
  const NI = NW + NFS * (FQ - 1), FLEN = { 1: 250, 2: 125, 4: 62, 8: 31 };
  const FINE = NFS ? (() => {
    const i0 = fSlot.findIndex(s => s >= 0), X0 = wXY[i0][0] - MW / 2 - wGX[i0] * MW, Y0 = wXY[i0][1] - MH / 2 - wGY[i0] * MH, sx = MW / FK, sy = MH / FK, grid = new Int32Array(GW * GH).fill(-1); for (let i = 0; i < NW; i++) if (fSlot[i] >= 0) grid[wGY[i] * GW + wGX[i]] = fSlot[i];
    const fa = new Float32Array(NFS * FQ * NU), nb = header.buildings.meta.length, bS = new Int32Array(nb).fill(-1), bA = new Float32Array(nb), bU = new Uint8Array(nb), bV = new Uint8Array(nb), tb = new Float32Array(NFS * NU), vn = new Float32Array(NFS * FQ), venue = new Array(NFS).fill(null);
    const at = (x, y) => { const fx = Math.floor((x - X0) / sx), fy = Math.floor((y - Y0) / sy), gx = Math.floor(fx / FK), gy = Math.floor(fy / FK); if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) return -1; const s = grid[gy * GW + gx]; return s < 0 ? -1 : s * FQ + (fy - gy * FK) * FK + (fx - gx * FK); };
    for (let bi = 0; bi < nb; bi++) {   // 建物の延べ床面積 (建築面積 × 階数) を、外接する四角の重なりでマスに分ける
      const m = header.buildings.meta[bi]; if (!(m.a > 0) || !m.bb) continue; const x0 = m.bb[0] / 10, y0 = m.bb[1] / 10, x1 = Math.max(x0 + 1, m.bb[2] / 10), y1 = Math.max(y0 + 1, m.bb[3] / 10), A = (x1 - x0) * (y1 - y0), amt = m.a * Math.max(1, ((m.z?.[1] ?? 0) - (m.z?.[0] ?? 0)) / 3.2), ui = UIX[m.u] ?? 3, kc = at(m.c[0] / 10, m.c[1] / 10); if (kc >= 0) { const s = (kc / FQ) | 0; bS[bi] = s; bA[bi] = amt; bU[bi] = ui; tb[s * NU + ui] += amt; }
      for (let fy = Math.floor((y0 - Y0) / sy); fy <= Math.floor((y1 - Y0) / sy); fy++) for (let fx = Math.floor((x0 - X0) / sx); fx <= Math.floor((x1 - X0) / sx); fx++) {
        const ox = Math.min(x1, X0 + (fx + 1) * sx) - Math.max(x0, X0 + fx * sx), oy = Math.min(y1, Y0 + (fy + 1) * sy) - Math.max(y0, Y0 + fy * sy); if (ox <= 0 || oy <= 0) continue; const k = at(X0 + (fx + 0.5) * sx, Y0 + (fy + 0.5) * sy); if (k >= 0) fa[k * NU + ui] += amt * ox * oy / A;
      }
    }
    for (const vm of site.venueModels || []) {   // 会場の建物の形 (多角形) がかかるマス
      const P = vm.poly, vv = V[vm.id]; if (!P?.length || !vv) continue; const xs = P.map(q => q[0]), ys = P.map(q => q[1]), inP = (x, y) => { let c = false; for (let a = 0, b = P.length - 1; a < P.length; b = a++) if ((P[a][1] > y) !== (P[b][1] > y) && x < (P[b][0] - P[a][0]) * (y - P[a][1]) / (P[b][1] - P[a][1]) + P[a][0]) c = !c; return c; };
      const tmp = new Map(); let tot = 0; for (let y = Math.min(...ys) + 2; y < Math.max(...ys); y += 4) for (let x = Math.min(...xs) + 2; x < Math.max(...xs); x += 4) if (inP(x, y)) { const k = at(x, y); if (k >= 0) { tmp.set(k, (tmp.get(k) || 0) + 1); tot++; } }
      const per = new Map(); for (const [k, n] of tmp) per.set((k / FQ) | 0, (per.get((k / FQ) | 0) || 0) + n);
      for (const [k, n] of tmp) { const s = (k / FQ) | 0; if (per.get(s) >= tot * 0.15) { vn[k] += n; venue[s] = vm.id; } }   // 建物の端が少しかかるだけのメッシュは除く
      header.buildings.meta.forEach((m, bi) => { if (bS[bi] >= 0 && venue[bS[bi]] === vm.id && inP(m.c[0] / 10, m.c[1] / 10)) bV[bi] = 1; });
    }
    // 用途ごとの重み: 指定した曜日区分と時刻 (−1 = 1 日の平均) の密度。使わないとき、値が無いときは 1
    const daily = USE ? USE.b.map(B => { const o = [0, 0, 0, 0]; for (const r of B) for (let u = 0; u < NU; u++) o[u] += Math.pow(r[u], USE.gamma) / 24; return o; }) : null;
    const mult = (c, h) => { if (!USE || !S.useT) return [1, 1, 1, 1]; if (h < 0) return daily[c]; const x = (h - 0.5 + 24) % 24, a = Math.floor(x) % 24, f = x - Math.floor(x), A = USE.b[c][a], B = USE.b[c][(a + 1) % 24]; return A.map((v, u) => Math.pow(v * (1 - f) + B[u] * f, USE.gamma)); };
    const share = (fu, vf, m) => {   // 用途別の床面積 fu [スロット × マス × 用途] → マスの割合
      const n = fu.length / NU / NFS, w = new Float32Array(NFS * n);
      for (let s = 0; s < NFS; s++) { let t = 0; const b = s * n * NU; for (let j = 0; j < n; j++) { const o = b + j * NU, x = fu[o] * m[0] + fu[o + 1] * m[1] + fu[o + 2] * m[2] + fu[o + 3] * m[3]; w[s * n + j] = x; t += x; } for (let j = 0; j < n; j++) w[s * n + j] = t > 0 ? (1 - FOUT) * w[s * n + j] / t + FOUT / n : 1 / n; }   // FOUT: 建物の外 (道や広場) にいる人の分を、メッシュ全体に薄く置く
      return w; };
    const lv = {}, level = (k, c = 0, h = -1) => {
      let L = lv[k]; if (!L) { const q = FK / k, n = k * k, fu = new Float32Array(NFS * n * NU), vw = new Float32Array(NFS * n), y = new Float32Array(NFS * n);
        for (let i = 0; i < NW; i++) { const s = fSlot[i]; if (s < 0) continue; let tv = 0; for (let j = 0; j < FQ; j++) tv += vn[s * FQ + j];
          for (let j = 0; j < FQ; j++) { const o = s * n + ((j / FK | 0) / q | 0) * k + ((j % FK) / q | 0); for (let u = 0; u < NU; u++) fu[o * NU + u] += fa[(s * FQ + j) * NU + u]; if (tv > 0) vw[o] += vn[s * FQ + j] / tv; }
          for (let j = 0; j < n; j++) y[s * n + j] = Math.max(0, terrainSampler(wXY[i][0] + ((j % k + 0.5) / k - 0.5) * MW, wXY[i][1] + ((((j / k) | 0) + 0.5) / k - 0.5) * MH)) + 1.2; }
        const w0 = share(fu, vw, [1, 1, 1, 1]); L = lv[k] = { fu, vw, y, w: w0, key: '1', r: Math.max(1 / n, quant(Array.from(w0), 0.97)) }; }   // r: 色と高さの上限を、細かいマスの値に合わせて縮める率 (時刻では変えない)
      const m = mult(c, h), key = m.map(v => v.toFixed(3)).join(); if (key !== L.key) { L.w = share(L.fu, L.vw, m); L.key = key; } return L;
    };
    // 建物 1 棟ごとの割合 (メッシュの値に掛ける)。rb = 色の上限を決める率
    const bw = new Float32Array(nb); let bKey = ''; const slotT = (m, s) => tb[s * NU] * m[0] + tb[s * NU + 1] * m[1] + tb[s * NU + 2] * m[2] + tb[s * NU + 3] * m[3];
    const bld = (c, h) => { const m = mult(c, h), key = m.map(v => v.toFixed(3)).join(); if (key !== bKey) { bKey = key; const t = Array.from({ length: NFS }, (_, s) => slotT(m, s)); for (let i = 0; i < nb; i++) { const s = bS[i]; bw[i] = s >= 0 && t[s] > 0 ? (1 - FOUT) * bA[i] * m[bU[i]] / t[s] : 0; } } return bw; };
    bld(0, -1); const rb = quant(Array.from(bw).filter(v => v > 0), 0.985);
    const venA = new Float32Array(NFS); for (let i = 0; i < nb; i++) if (bV[i]) venA[bS[i]] += bA[i];
    return { level, venue, mult, bld, rb, bS, bA, bU, bV, venA, tb, slotT };
  })() : null;
  const dailyM = () => S.metric === 'total' || S.metric === 'out', estStyle = () => S.style === 'bld' || S.style === 'dots';
  const styleNow = () => estStyle() && !(FINE && S.scope !== 'wide' && dailyM()) ? 'col' : S.style;   // 「建物」「粒」が使えない切り口 (広域や割合) では、柱で見せる
  const fineK = () => FINE && S.fine > 1 && FLEN[S.fine] && S.scope !== 'wide' && (styleNow() === 'col' || S.style === 'tile') && dailyM() ? S.fine : 1;
  const nowCls = () => S.mode === 'date' ? cls[S.date] : S.cls, nowH = () => tOn() ? Math.min(23.99, S.q / 4 + 0.125) : S.mode !== 'date' && S.hour >= 0 && S.metric === 'total' ? S.hour + 0.5 : -1;   // 配分に使う曜日区分と時刻
  const busyC = {}, busyOn = vk => (busyC[vk] ??= busyAt(vk)).has(S.date);
  const exQ = (ci, D, q) => { const x = Math.max(0, q / 4 - 0.5), a = Math.min(23, Math.floor(x)), b = Math.min(23, a + 1), f = x - a, o = (ci * 3 + cls[D.d]) * 24, now = D.hour[0][ci * NQ + Math.min(NQ - 1, Math.floor(q))]; return now > 0 ? Math.max(0, Math.min(0.97, 1 - (cHour[o + a] * (1 - f) + cHour[o + b] * f) / now)) : 0; };
  const fineEx = (i, s) => {   // 会場のメッシュで、いまの値のうち、ふだん (同じ曜日区分・同じ時間帯の平均) より多い分の割合
    const vk = FINE.venue[s], ci = ciOfW[i]; if (!vk || S.mode !== 'date' || ci < 0 || !busyOn(vk)) return 0; if (tOn()) return exQ(ci, dayOf(S.date), S.q);
    const day = cDaily[ci * N + S.date]; return day > 0 ? Math.max(0, Math.min(0.97, 1 - wAvg[i * 3 + cls[S.date]] / day)) : 0; };
  // 会場にいる人を、公表の入場者数に合わせる (15 分刻みだけ)。時刻ごとの形はデータのまま、いちばん多い時刻を入場者数にそろえる。「着いた人」は、合計を入場者数にそろえる
  // 同じ日に 2 試合あるときは、開始時刻のまんなかで分けて、それぞれの入場者数に合わせる。柱やタイルなど、メッシュの値は変えない
  const venC = {}, venCells = id => venC[id] ??= (() => { const L = []; for (let i = 0; i < NW; i++) if (fSlot[i] >= 0 && FINE.venue[fSlot[i]] === id && ciOfW[i] >= 0 && T.row[ciOfW[i]] >= 0) L.push(ciOfW[i]); return L.length ? L : (V[id]?.meshes ?? []).map(m => Cd.codes.indexOf(m)).filter(i => i >= 0 && T.row[i] >= 0); })();   // 会場の中心部メッシュの番号 (建物の輪郭が無い会場は、集計に使った会場のメッシュ)
  const fitC = new Map(), fitOf = id => {
    if (!tOn() || !S.vfit || S.metric !== 'total' || !FINE) return null; const key = `${id}|${S.date}|${S.tm}`; if (fitC.has(key)) return fitC.get(key); let R = null; const gs = G.games.filter(g => g.i === S.date && g.v === id && g.attendance > 0).map(g => ({ a: g.attendance, k: kickQ(g) })).sort((p, q) => p.k - q.k);
    if (gs.length && gs.every(g => g.k != null)) {
      const D = dayOf(S.date), e = new Float32Array(NQ); for (const ci of venCells(id)) { for (let q = 0; q < NQ; q++) e[q] += D[S.tm][0][ci * NQ + q] * exQ(ci, D, q); }
      const kf = new Float32Array(NQ), cut = gs.map((g, j) => j ? Math.round((gs[j - 1].k + g.k) / 2) : 0).concat(NQ); let ok = true; gs.forEach((g, j) => { let m = 0, t = 0; for (let q = cut[j]; q < cut[j + 1]; q++) { m = Math.max(m, e[q]); t += e[q] / 4; } const b = S.tm === 'arr' ? t : m; if (b < 30) ok = false; kf.fill(b > 0 ? g.a / b : 1, cut[j], cut[j + 1]); });
      if (ok) R = { k: kf, e, fit: e.map((x, q) => x * kf[q]), att: gs.reduce((t, g) => t + g.a, 0) };
    }
    if (fitC.size > 40) fitC.clear(); fitC.set(key, R); return R; };
  // 会場に着く人・会場を出る人の、15 分ごとの数 (順路の上の人の流れ: src/arena.js)。合計は公表の入場者数にそろえる
  //   着く人: 「着いた人」の推計のうち、開始の 5 時間前から 45 分後まで。それより後に残る分は、1 時間ごとのデータから推計するときの誤差とみて除く
  //   出る人: 試合の終わり (開始の 1 時間 55 分後とする) から。1 時間ごとのデータでは分の単位の帰り方は分からないので、終わってから 1 時間あまりのあいだに、はじめの 30 分に多く出る形を仮定する。
  //           次の 1 時間にもまだ残っている人の割合だけは、データから決めて、そのあとの 1 時間に広げる
  // 試合の日の来訪者のうち、移動の手段が分かっている人の割合 (手段の分からない人を除いて数えたときの、鉄道の割合の目安に使う)
  const knownOf = id => { let k = 0, t = 0; for (const d of new Set(G.games.filter(g => g.v === id).map(g => g.i))) { t += fld(id, 0)[d]; k += fld(id, 1)[d] + fld(id, 2)[d] + fld(id, 3)[d]; } return t > 0 ? k / t : 1; };
  const flowC = new Map(); function flowOf(id, d) {
    if (T.st === 'idle') loadTime(); if (T.st !== 'ready') return T.st === 'none' || T.st === 'fail' ? null : 'wait'; const key = id + '|' + d; if (flowC.has(key)) return flowC.get(key); let R = null; const g = G.games.find(x => x.i === d && x.v === id && x.attendance > 0 && kickQ(x) != null), keep = { ...S };
    if (g) { Object.assign(S, { mode: 'date', date: d, metric: 'total', vfit: true, scope: 'core', q: 48 }); try { S.tm = 'arr'; const a = fitOf(id); S.tm = 'stay'; const s = fitOf(id), k = kickQ(g), n1 = x => { let t = 0; for (const v of x) t += v; return t > 0 ? x.map(v => v / t * g.attendance) : null; };
      if (a && s) { const A = new Float32Array(NQ), O = new Float32Array(NQ + 12), E = h => { const D = dayOf(d), q = Math.min(NQ - 1, h * 4 + 2); let t = 0; for (const ci of venCells(id)) t += D.hour[0][ci * NQ + q] * exQ(ci, D, q); return t; }, end = k / 4 + 115 / 60, hE = Math.floor(end + 0.5), late = E(hE) > 0 ? Math.min(0.5, Math.max(0, E(hE + 1) / E(hE))) : 0.1;
        for (let q = 0; q < NQ; q++) if (q >= k - 20 && q <= k + 3) A[q] = a.fit[q]; const add = (t, m) => { const x = t * 4, i = Math.floor(x), f = x - i; O[Math.min(O.length - 1, i)] += m * (1 - f); O[Math.min(O.length - 1, i + 1)] += m * f; }; [0.40, 0.30, 0.17, 0.09, 0.04].forEach((w, j) => add(end + j / 4, w * (1 - late))); for (let j = 0; j < 4; j++) add(end + 1.25 + j / 4, late / 4);
        const In = n1(A), Out = n1(O); if (In && Out) R = { in: In, out: Out, end, late, kick: k / 4, att: g.attendance, cls: cls[d], label: dlabel(d), opp: g.opponent ?? '', known: knownOf(id) }; } } finally { Object.assign(S, keep); } }
    flowC.set(key, R); return R; }
  const fitK = id => fitOf(id)?.k[Math.min(NQ - 1, Math.floor(S.q))] ?? 1;
  // 会場にいる人: ふだんより多い分の合計。1 日の来訪者数で入場者数の公表があれば、そちらを使う
  function venueNow(v) { const o = new Map(); if (!FINE || S.mode !== 'date' || !dailyM() || S.scope === 'wide') return o; for (let i = 0; i < NW; i++) { const s = fSlot[i]; if (s < 0 || !FINE.venue[s] || !(v[i] > 0)) continue; const e = fineEx(i, s); if (e > 0) { const id = FINE.venue[s], q = o.get(id) ?? { n: 0, att: false }; q.n += v[i] * e; o.set(id, q); } }
    if (tOn()) for (const [id, q] of o) { if (fitOf(id)) { q.raw = q.n; q.n *= fitK(id); q.fit = true; } }
    if (!tOn() && S.metric === 'total') for (const [id, q] of o) { const [n, k] = gateOf(id); if (k) { q.n = n; q.att = true; q.k = k; } } return o; }
  // その日の公表の入場者数 (同じ会場で 2 試合あるときは合計) と、試合の数
  function gateOf(id) { const g = G.games.filter(x => x.i === S.date && x.v === id && x.attendance > 0); return [g.reduce((t, x) => t + x.attendance, 0), g.length]; }
  const fx = { rings: initRings(scene, (site.venueModels || []).filter(m => V[m.id]), id => venues?.baseY?.(id) ?? null), tags: initTags(scene), dots: null };
  // 粒の置き場所
  const DOTC = { in: '#1f6fd6', out: '#f0701a', dark: { in: '#62b0ff', out: '#ffb347' } };
  const dots = () => fx.dots ??= (() => {
    const list = Array.from({ length: NFS * NU }, () => []), roof = roofPlacer(ctx.bld), cnt = new Map(); for (let i = 0; i < FINE.bS.length; i++) if (FINE.bS[i] >= 0 && !FINE.bV[i]) list[FINE.bS[i] * NU + FINE.bU[i]].push(i);
    const cum = list.map(L => { let t = 0; return L.map(i => t += FINE.bA[i]); }), wOf = new Int32Array(NFS); fSlot.forEach((s, i) => { if (s >= 0) wOf[s] = i; });
    const links = Array.from({ length: NFS }, () => []), nd = header.network; if (nd) for (const l of nd.links) { const [ax, ay, bx, by] = [l[4], l[5], l[6], l[7]].map(q => q / 10), L = Math.hypot(bx - ax, by - ay); if (!(L > 0) || (l[2] ?? 0) !== 0) continue; for (let t = 4; t < L; t += 8) { const x = ax + (bx - ax) * t / L, y = ay + (by - ay) * t / L, i = wXY.findIndex((q, j) => fSlot[j] >= 0 && Math.abs(q[0] - x) < MW / 2 && Math.abs(q[1] - y) < MH / 2); if (i >= 0) links[fSlot[i]].push([x, y]); } }
    const VM = new Map((site.venueModels || []).map(m => [m.id, m]));
    return initDots({ scene, nSlot: NFS, colors: DOTC, place: (s, u, n) => {
      let sd = (s * 131 + u * 17 + 7) >>> 0; const R = () => { sd = (sd + 0x6D2B79F5) >>> 0; let t = sd; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }, o = new Float32Array(n * 3), [mx, my] = wXY[wOf[s]];
      const L = u < NU ? list[s * NU + u] : null; cnt.clear();
      for (let k = 0; k < n; k++) {
        if (L?.length) { const C = cum[s * NU + u], r = R() * C[C.length - 1]; let a = 0, b = C.length - 1; while (a < b) { const m = (a + b) >> 1; if (C[m] < r) a = m + 1; else b = m; } const c = cnt.get(a) || 0; cnt.set(a, c + 1); roof(L[a], c, R, o, k * 3); continue; }
        if (u === 5 && VM.has(FINE.venue[s])) { const m = VM.get(FINE.venue[s]), an = R() * 6.2832, rr = 0.2 + 0.78 * Math.sqrt(R()), hall = venues?.baseY?.(m.id) ?? 0; o[k * 3] = m.x + Math.cos(an) * m.L / 2 * rr; o[k * 3 + 2] = m.y + Math.sin(an) * m.W / 2 * rr; o[k * 3 + 1] = hall + 22 + Math.floor(k / 700) * 4.5 + R() * 3; continue; }
        const g = links[s]; let x, y; if (g.length) { [x, y] = g[Math.floor(R() * g.length)]; x += (R() - 0.5) * 7; y += (R() - 0.5) * 7; } else { x = mx + (R() - 0.5) * MW; y = my + (R() - 0.5) * MH; } o[k * 3] = x; o[k * 3 + 2] = y; o[k * 3 + 1] = Math.max(0, terrainSampler(x, y)) + 2.4;
      } return o; } });
  })();
  // 1 粒の人数: 全期間でいちばん多い時でも 4 万粒ほどに収まるよう、切りのよい数にする (日や時刻では変えない)
  const unitC = {}, dotUnit = () => { const k = (tOn() ? 't' : S.mode === 'avg' && S.hour >= 0 ? 'h' : 'd') + S.metric; return unitC[k] ??= (() => { let mx = 0; const ci = cW.map((w, i) => fSlot[w] >= 0 ? i : -1).filter(i => i >= 0); if (k[0] === 'd') { const a = S.metric === 'out' ? cOut : cDaily; for (let d = 0; d < N; d++) { let t = 0; for (const c of ci) t += a[c * N + d]; mx = Math.max(mx, t); } } else { for (let c = 0; c < 3; c++) for (let h = 0; h < 24; h++) { let t = 0; for (const i of ci) t += cHour[(i * 3 + c) * 24 + h]; mx = Math.max(mx, t * 1.4); } if (S.metric === 'out') mx *= 0.4; } return [1, 2, 5, 10, 20, 50, 100, 200].find(u => mx / u <= 42000) ?? 500; })(); };
  // ---- メッシュの層 ----
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const layer = new THREE.InstancedMesh(geo, glassMaterial({ column: false }), NI); layer.name = 'gps-mesh'; layer.frustumCulled = false; layer.renderOrder = 4; layer.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(layer);
  // 柱は細くして、足元のタイルと分ける (街が柱に埋もれないように)
  const cols = new THREE.InstancedMesh(geo, glassMaterial({ column: true }), NI); cols.name = 'gps-cols'; cols.frustumCulled = false; cols.renderOrder = 5; cols.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(cols);
  const tileA = new Float32Array(NI).fill(1); { const at = new THREE.InstancedBufferAttribute(tileA, 1); at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aA', at); }   // タイルの濃さ (値の小さいところは薄くして、街を見せる)
  const idOf = new Int32Array(NI);   // インスタンス番号 → メッシュ番号
  const selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: '#00e5ff', depthTest: false })); selBox.visible = false; selBox.renderOrder = 50; scene.add(selBox);
  let widePlane = null, baseFog = scene.fog?.density ?? 0;
  if (wide?.img) {
    const [la0, lo0, la1, lo1] = wide.meta.roi, [x0, y0] = toLocal(la0, lo0), [x1, y1] = toLocal(la1, lo1), tex = new THREE.TextureLoader().load(wide.img); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const pg = new THREE.PlaneGeometry(x1 - x0, y1 - y0); pg.rotateX(-Math.PI / 2); pg.translate((x0 + x1) / 2, -1.5, -(y0 + y1) / 2);
    widePlane = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: tex, fog: false })); widePlane.name = 'gps-wide-map'; widePlane.visible = false; widePlane.renderOrder = -5; scene.add(widePlane);
  }
  // ---- ヒート (なめらかな面) と 立体 (値で盛り上げた面)。メッシュの値を格子に置き、補間して色を付ける ----
  const HU = 6, HWp = GW * HU, HHp = GH * HU, heatData = new Uint8Array(HWp * HHp * 4), heatTex = new THREE.DataTexture(heatData, HWp, HHp, THREE.RGBAFormat); heatTex.magFilter = heatTex.minFilter = THREE.LinearFilter; heatTex.colorSpace = THREE.SRGBColorSpace;
  const [hx0, hy0] = toLocal(gLat0 - 1 / 960, gLon0 - 1 / 640), [hx1, hy1] = toLocal(gLat0 + (GH - 0.5) / 480, gLon0 + (GW - 0.5) / 320), hgeo = new THREE.PlaneGeometry(hx1 - hx0, hy1 - hy0, GW * 2, GH * 2); hgeo.rotateX(-Math.PI / 2); hgeo.translate((hx0 + hx1) / 2, 0, -(hy0 + hy1) / 2);
  const hBaseY = new Float32Array(hgeo.attributes.position.count); for (let i = 0; i < hBaseY.length; i++) { const x = hgeo.attributes.position.getX(i), y = -hgeo.attributes.position.getZ(i); hBaseY[i] = inBox(x, y) ? Math.max(0, terrainSampler(x, y)) + 1.6 : 0.9; }
  const heat = new THREE.Mesh(hgeo, new THREE.MeshBasicMaterial({ map: heatTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 })); heat.name = 'gps-heat'; heat.renderOrder = 4; heat.frustumCulled = false; heat.visible = false; scene.add(heat);
  const hGrid = new Float32Array(GW * GH), hTmp = new Float32Array(GW * GH), hMask = new Float32Array(GW * GH);
  function drawHeat(v, max, M, stops, wideOn) {
    hGrid.fill(0); hMask.fill(0); for (let i = 0; i < NW; i++) { const x = v[i]; if (Number.isNaN(x) || (!wideOn && !isCore[i] && S.mode !== 'date')) continue; const k = wGY[i] * GW + wGX[i]; hGrid[k] = M.div ? Math.sign(x) * Math.sqrt(Math.min(1.6, Math.abs(x) / max)) : Math.sqrt(Math.min(2.2, Math.abs(x) / max)); hMask[k] = 1; }
    // 3×3 でならす (値のあるマスだけで平均)
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { let a = 0, w = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= GW || yy >= GH) continue; const k = yy * GW + xx, ww = (dx || dy ? (dx && dy ? 0.5 : 1) : 4) * (hMask[k] ? 1 : 0.35); a += hGrid[k] * ww; w += ww; } hTmp[y * GW + x] = a / w; }
    const at = (fx, fy) => { const x = Math.max(0, Math.min(GW - 1.001, fx)), y = Math.max(0, Math.min(GH - 1.001, fy)), x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, k = y0 * GW + x0; return (hTmp[k] * (1 - tx) + hTmp[k + 1] * tx) * (1 - ty) + (hTmp[k + GW] * (1 - tx) + hTmp[k + GW + 1] * tx) * ty; };
    const lut = lutOf(stops);
    for (let py = 0; py < HHp; py++) for (let px = 0; px < HWp; px++) { const t = at((px + 0.5) / HU - 0.5, (py + 0.5) / HU - 0.5), a = Math.abs(t), o = (py * HWp + px) * 4, cj = Math.round((M.div ? 0.5 + 0.5 * Math.max(-1, Math.min(1, t)) : Math.min(1, a)) * 255) * 3, band = a * 9 % 1, cx = (px + 0.5) / HU % 1, cy = (py + 0.5) / HU % 1, grid = S.style === 'surf' && (cx < 0.09 || cy < 0.09), iso = (band < 0.07 && a > 0.1) || grid ? 0.8 : 1;   // 等値線を少し濃く。立体ではメッシュの境も
      heatData[o] = lut[cj] * iso; heatData[o + 1] = lut[cj + 1] * iso; heatData[o + 2] = lut[cj + 2] * iso; heatData[o + 3] = Math.min(1, Math.max(0, (a - 0.03) / 0.14)) * (S.style === 'surf' ? 188 : 215) * (iso < 1 ? 1 : 0.92); }
    heatTex.needsUpdate = true;
    const P = hgeo.attributes.position, H = S.style === 'surf' ? (wideOn ? 3200 : 330) : 0, nx = GW * 2 + 1; for (let i = 0; i < P.count; i++) { const gx = i % nx, gyy = GH * 2 - Math.floor(i / nx); P.setY(i, (wideOn ? 6 : hBaseY[i]) + (H ? Math.abs(at(gx / 2 - 0.5, gyy / 2 - 0.5)) * H : 0)); } P.needsUpdate = true;
  }
  let cur = null;   // { v, max, div, unit }
  // 地図の上に、いま何を表示しているか (指標・日・凡例) を出す。パネルを隠した発表表示や、画像の保存でも残る
  const capEl = document.createElement('div'); capEl.id = 'gps-cap'; document.body.appendChild(capEl);
  function caption() {
    const tour = S.tab === 'tour' && pref, c = tour ? pref.caption() : cur; if (!S.on || !c) { capEl.style.display = 'none'; return; } capEl.style.display = '';
    const M = METRICS[S.metric], tq = !tour && tOn(), title = tour ? c.title : tq ? TMN[S.tm] + (S.metric === 'out' ? '・県外から' : '') : M.n, when = tour ? c.when : S.mode === 'date' ? dlabel(S.date) + (tq ? ' ' + hhmm(S.q) : '') + (G.games.some(g => g.i === S.date) ? '・試合あり' : '') : `${CLS[S.cls]}の平均`, hr = !tour && !tq && S.mode !== 'date' && S.hour >= 0 ? `・${S.hour} 時台` : '', where = tour ? '県全域' : S.scope === 'wide' ? '広域' : '3D の範囲' + (c.fine > 1 ? `・${FLEN[c.fine]} m に細分（推定）` : c.dots ? '・置き場所は推定' : c.bld ? '・1 棟ごとの推定' : '');
    if (c.dots) { capEl.innerHTML = `<b>${esc(title)}</b><span>${esc(when)}${hr}・${where}</span><div class="cd"><i style="background:${c.dots.C.in}"></i>県内から<i style="background:${c.dots.C.out}"></i>県外から<em>1 粒 = ${fmt(c.dots.unit)} 人</em></div>`; return; }
    const ticks = c.ticks?.length >= 3 ? [c.ticks[0], c.ticks[Math.floor(c.ticks.length / 2)], c.ticks[c.ticks.length - 1]] : c.div ? [`−${fmt(c.max)}`, '0', `+${fmt(c.max)}`] : ['0', (c.max >= 20 ? fmt : f1)(c.max * 0.25), (c.max >= 20 ? fmt : f1)(c.max)], tu = c.ticks?.length >= 3 ? '' : ' ' + esc(c.unit);   // 目盛りが決まっている表示 (期間の比較の倍率など) は、それを使う
    capEl.innerHTML = `<b>${esc(title)}</b><span>${esc(when)}${hr}・${where}</span><div class="cg"><i style="background:linear-gradient(90deg, ${c.stops.join(',')})"></i><em>${ticks[0]}</em><em style="left:50%">${ticks[1]}</em><em style="left:100%">${ticks[2]}${tu}</em></div>`;
  }
  // 2 画面の比較 (src/compare.js): いまの表示の一部 (日付) だけを差し替えて色と高さを描く。パネルは書き換えない。fmax > 0 なら、色と高さの上限をその値にする。戻り値は、そろえる前の上限
  let forceMax = 0, bldOn = false;
  // 建物: 1 棟ごとの推定の人数で塗る。会場の建物には、ふだんより多い分を足す
  function paintBld(v, max0, stops) {
    const W = FINE.bld(nowCls(), nowH()), max = (forceMax > 0 ? forceMax : max0) * FINE.rb, L = lutOf(stops), lin = new Float32Array(768), c = new THREE.Color(), xs = new Float32Array(NFS), es = new Float32Array(NFS); for (let j = 0; j < 256; j++) { c.setRGB(L[j * 3] / 255, L[j * 3 + 1] / 255, L[j * 3 + 2] / 255, THREE.SRGBColorSpace); lin[j * 3] = c.r; lin[j * 3 + 1] = c.g; lin[j * 3 + 2] = c.b; }
    for (let i = 0; i < NW; i++) { const s = fSlot[i]; if (s >= 0 && v[i] > 0) { xs[s] = v[i]; es[s] = fineEx(i, s); } } bldOn = true; const out = [0, 0, 0, 0.92];
    ctx.setBuildingColors(i => { const s = FINE.bS[i]; if (!(s >= 0)) return null; const t = Math.min(1, xs[s] * (W[i] * (1 - es[s]) + (FINE.bV[i] ? es[s] * FINE.bA[i] / FINE.venA[s] : 0)) / max); if (t < 0.002) return null; const j = Math.round(Math.sqrt(t) * 255) * 3; out[0] = lin[j]; out[1] = lin[j + 1]; out[2] = lin[j + 2]; out[3] = 0.55 + 0.4 * Math.min(1, t * 6); return out; });
    return { max };
  }
  function paintDots(v) {
    const D = dots(), unit = dotUnit(), m = FINE.mult(nowCls(), nowH()), need = new Float32Array(NFS * DG), sh = new Float32Array(NFS); let vo = null; if (S.metric === 'total') { if (S.mode === 'avg') { vo = new Float32Array(NW); for (let i = 0; i < NW; i++) vo[i] = wAvg[i * 3 + S.cls] > 0 ? wOut[i * 3 + S.cls] / wAvg[i * 3 + S.cls] : 0; } else { S.metric = 'out'; try { vo = values(); } finally { S.metric = 'total'; } for (let i = 0; i < NW; i++) vo[i] = v[i] > 0 ? vo[i] / v[i] : 0; } }
    for (let i = 0; i < NW; i++) { const s = fSlot[i]; if (s < 0 || !(v[i] > 0)) continue; const e = fineEx(i, s), n = v[i] / unit, t = FINE.slotT(m, s); sh[s] = vo ? vo[i] || 0 : 1; need[s * DG + 5] = n * e * (e > 0 ? fitK(FINE.venue[s]) : 1); if (t > 0) { for (let u = 0; u < NU; u++) need[s * DG + u] = n * (1 - e) * (1 - FOUT) * FINE.tb[s * NU + u] * m[u] / t; need[s * DG + 4] = n * (1 - e) * FOUT; } else need[s * DG + 4] = n * (1 - e); }
    D.set(need, sh, S.dark); return { unit, C: S.dark ? DOTC.dark : DOTC, n: Math.round(need.reduce((a, b) => a + b, 0)) };
  }
  const ringF = (id, q) => q.n / Math.max(1, venues?.capOf(id) || V[id]?.cap || 1);
  function paintRings(VN, stops) { fx.rings.hide(); for (const [id, q] of VN) if (q.n >= 1) fx.rings.set(id, ringF(id, q), rampAt(stops, 0.45 + 0.45 * Math.min(1, ringF(id, q))), S.dark); }
  // 名札: 会場と、人数の多い場所 (近すぎるものと同じ名前は除く)
  function paintTags(v, VN, tops, M, tq, stops, max) {
    if (!VN || !S.tags) { fx.tags.set([], S.dark); tagC = null; return; } const L = [], u = tq ? (S.tm === 'arr' ? '人/時' : '人') : M.unit, r = x => tq ? fmt(Math.round(x / 10) * 10) : x >= 20 ? fmt(x) : f1(x), used = [], css3 = t => css(rampAt(stops, t));
    for (const [id, q] of VN) { const g = fx.rings.rings.get(id); if (!g || q.n < 1) continue; const cap = venues?.capOf(id) || 0, ga = S.metric === 'total' ? gateOf(id)[0] : 0, y0 = g.o.position.y + 26, f = ringF(id, q); L.push({ x: g.m.x, y: g.m.y, y0, y1: y0 + 34, title: V[id].n, big: (q.att ? '' : '約 ') + (q.att ? fmt(q.n) : fmt(Math.round(q.n / 10) * 10)), unit: q.att ? `人（公表の入場者${q.k > 1 ? `・${q.k} 試合の計` : ''}）` : q.fit ? (S.tm === 'arr' ? '人/時（入場者数に合わせた推計）' : '人（入場者数に合わせた推計）') : tq ? '人（ふだんより多い分）' : '人/日（ふだんより多い分）', sub: q.fit && S.tm === 'arr' ? `公表の入場者 ${fmt(ga)} 人` : cap ? `収容 ${fmt(cap)} 人の ${Math.round(f * 100)}%${ga && !q.att ? `・公表の入場者 ${fmt(ga)} 人` : ''}` : '', color: css3(0.45 + 0.45 * Math.min(1, f)), strong: true }); used.push([g.m.x, g.m.y, V[id].n]); }
    const top = []; for (let i = 0; i < NW; i++) if (v[i] > max * 0.12 && (isCore[i] && inBox(...wXY[i]))) top.push(i); top.sort((a, b) => v[b] - v[a]);
    for (const i of top) { if (L.length >= 30) break; const [x, y] = wXY[i], n = shortName(Wd.codes[i]); if (used.some(q => Math.hypot(q[0] - x, q[1] - y) < 380 || q[2] === n)) continue; used.push([x, y, n]); const g = Math.max(0, terrainSampler(x, y)), h = tops[i] ?? 40; L.push({ x, y, y0: g + h, y1: g + h + 30, title: n, big: r(v[i]), unit: u, sub: '', color: css3(Math.sqrt(Math.min(1, v[i] / max))) }); }
    tagC = L; tagAcc = 1; pickTags(true);
  }
  // 名札は、いまの画面に入っていて、ほかの名札や左右のパネルと重ならないものを、人数の多い順に 5 枚まで
  let tagC = null, tagK = '', tagAcc = 0; const tv = new THREE.Vector3();
  function pickTags(force) {
    if (!tagC) return; const c = getCamera(), W = canvas.clientWidth || 1200, Hh = canvas.clientHeight || 800, k = [...c.position.toArray(), ...c.quaternion.toArray()].map(q => q.toFixed(2)).join() + W; if (!force && k === tagK) return; tagK = k; c.updateMatrixWorld();
    const pl = document.getElementById('panel')?.getBoundingClientRect(), lx = pl && pl.width > 0 && pl.right > 0 && pl.right < W * 0.5 ? pl.right : 0, pr = el?.getBoundingClientRect(), box = [], out = [], cmp = document.getElementById('cmp'), top0 = cmp && cmp.style.display !== 'none' ? 156 : 70, cb = capEl.getBoundingClientRect();
    for (const t of tagC) { if (out.length >= 5) break; tv.set(t.x, t.y1, -t.y).project(c); if (tv.z > 1 || tv.z < -1) continue; const x = (tv.x + 1) / 2 * W, y = (1 - tv.y) / 2 * Hh, w = (t.strong ? 200 : 128) / 2, h = t.strong ? 64 : 46; if (x - w < lx + 6 || x + w > W - 6 || y - h < top0 || y > Hh - 60 || (cb.width > 0 && x - w < cb.right + 6 && x + w > cb.left && y - h < cb.bottom + 6)) continue; if (pr && pr.width > 0 && x + w > pr.left && y - h < pr.bottom && y > pr.top) continue;
      if (box.some(b => Math.abs(b[0] - x) < b[2] + w + 8 && y - h < b[1] + 6 && y > b[1] - b[3] - 6)) continue; box.push([x, y, w, h]); out.push(t); }
    fx.tags.set(out, S.dark || S.realT); fx.tags.size(c, Hh);
  }
  function paintAs(o, fmax = 0) { const keep = {}; for (const k in o) { keep[k] = S[k]; S[k] = o[k]; } forceMax = fmax; try { paint(); return cur?.max0 ?? 0; } finally { Object.assign(S, keep); forceMax = 0; } }
  function paint() {
    const M = METRICS[S.metric], v = values(), st = styleNow(), vis = S.on && S.tab !== 'tour', wideOn = S.scope === 'wide', smooth = S.style === 'heat' || S.style === 'surf'; layer.visible = vis && !smooth; heat.visible = vis && smooth; if (widePlane) widePlane.visible = vis && wideOn;
    const tq = tOn(), pos = []; if (!tq) for (let i = 0; i < NW; i++) if (!Number.isNaN(v[i]) && (wideOn || isCore[i] || !inBox(...wXY[i]) && S.mode === 'date')) pos.push(Math.abs(v[i]));
    const fk = fineK(), F = fk > 1 ? FINE.level(fk, nowCls(), nowH()) : null, CK = { 2: 0.24, 4: 0.32, 8: 0.42 }[fk], AL = t => wideOn || M.div ? 1 : Math.min(1, 0.12 + 1.25 * t);   // 細分のときは、柱の高さを値にほぼ比例させる (建物の多いマスと少ないマスの差が見えるように)
    const max0 = (F ? F.r : 1) * (tq ? (S.tlock > 0 ? S.tlock : dayOf(S.date).max[S.tm][S.metric === 'out' ? 1 : 0]) : Math.max(1e-6, M.comp !== undefined && !M.raw ? Math.min(100, quant(pos, 0.97)) : M.comp !== undefined || M.div ? quant(pos, 0.985) : quant(pos, wideOn ? (smooth ? 0.99 : 0.998) : 0.985))), stops = M.div ? RAMP.div : RAMP[S.dark ? 'dark' : smooth || S.pale ? 'heat' : 'light'];
    const max = forceMax > 0 ? forceMax : max0;   // 2 画面の比較では、左右で色と高さの上限をそろえる
    const m4 = new THREE.Matrix4(), col = new THREE.Color(), H = wideOn ? 2600 : (BOX[2] - BOX[0]) * 0.07, HC = wideOn ? 2.4 : 1.35, tops = []; let n = 0;   // HC: 柱の高さの頭打ち (上限の何倍まで伸ばすか)。超えた柱は、上の端に帯を付ける
    for (let i = 0; i < NW; i++) {
      const x = v[i]; if (Number.isNaN(x) || (!wideOn && !isCore[i] && S.mode !== 'date')) continue; const xs = Math.abs(x) / (F && fSlot[i] < 0 ? fk * fk : 1), t = Math.min(1, xs / max), over = Math.min(HC, Math.sqrt(xs / max));   // 細分のとき、建物データの無い端のメッシュは、細かいマスに均等に分けた値の色と高さにする (物差しをそろえる)   // 色は上限で止め、柱の高さは上限を少し超えるところまで伸ばす
      const [px, py] = wXY[i], inb = inBox(px, py), y0 = inb ? Math.max(0, terrainSampler(px, py)) + 1.2 : 0.4, tt = M.div ? t : Math.sqrt(t);
      if (F && fSlot[i] >= 0) {   // 細分 (推定): このメッシュの値を、細かいマスに割り振って描く
        const s = fSlot[i], nn = fk * fk, b0 = s * nn, ex = fineEx(i, s), sw = MW / fk, sh = MH / fk;
        for (let j = 0; j < nn; j++) {
          const u = Math.abs(x) * (F.w[b0 + j] * (1 - ex) + F.vw[b0 + j] * ex), ft = Math.min(1, u / max), ue = Math.abs(x) * F.w[b0 + j] * (1 - ex), fo = Math.min(HC, Math.pow(ue / max, 0.72)), fx = px + ((j % fk + 0.5) / fk - 0.5) * MW, fy = py + ((((j / fk) | 0) + 0.5) / fk - 0.5) * MH, fy0 = F.y[b0 + j], fc = rampAt(stops, Math.sqrt(ft)); col.setRGB(fc[0] / 255, fc[1] / 255, fc[2] / 255, THREE.SRGBColorSpace);
          m4.makeScale(sw * 0.94, 2, sh * 0.94); m4.setPosition(fx, fy0, -fy); layer.setMatrixAt(n, m4); layer.setColorAt(n, col);
          const k = st === 'col' && ue / max >= 0.05 ? CK : 0; if (k) { const c2 = rampAt(stops, Math.sqrt(Math.min(1, ue / max))); col.setRGB(c2[0] / 255, c2[1] / 255, c2[2] / 255, THREE.SRGBColorSpace); tops[i] = Math.max(tops[i] || 0, 3 + fo * H); }   // 会場の分は柱にせず、会場のまわりの輪と名札で示す
          m4.makeScale(sw * k, k ? 3 + fo * H : 0.001, sh * k); m4.setPosition(fx, fy0, -fy); cols.setMatrixAt(n, m4); cols.setColorAt(n, col); tileA[n] = AL(Math.sqrt(ft)); idOf[n] = i; n++;
        }
        continue;
      }
      const c = rampAt(stops, M.div ? 0.5 + 0.5 * Math.sign(x) * Math.sqrt(t) : tt); col.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
      m4.makeScale(MW * 0.95, wideOn ? 5 : 2, MH * 0.95); m4.setPosition(px, y0, -py); layer.setMatrixAt(n, m4); layer.setColorAt(n, col);
      const k = st === 'col' ? (wideOn ? 0.62 : 0.22) : 0; if (k) tops[i] = 3 + (M.div ? t : over) * H; m4.makeScale(MW * k, k ? 3 + (M.div ? t : over) * H : 0.001, MH * k); m4.setPosition(px, y0, -py); cols.setMatrixAt(n, m4); cols.setColorAt(n, col); tileA[n] = AL(tt); idOf[n] = i; n++;
    }
    layer.count = n; geo.attributes.aA.needsUpdate = true; layer.instanceMatrix.needsUpdate = true; if (layer.instanceColor) layer.instanceColor.needsUpdate = true; layer.material.opacity = wideOn ? 0.78 : st === 'col' ? 0.55 : st === 'bld' || st === 'dots' ? 0.2 : F ? 0.8 : 0.62; cols.material.userData.u.uCap.value = 3 + HC * H; cols.material.userData.u.uInk.value = S.dark || wideOn ? 0 : 1; { const T = cols.material.userData.u.uTick.value; for (let j = 0; j < 4; j++) { const t = (j + 1) / 4; T[j] = 3 + (M.div ? t : F ? Math.pow(t * t, 0.72) : t) * H; } }   // 横線 = 凡例の目盛り
    cols.count = n; cols.visible = vis && st === 'col'; cols.instanceMatrix.needsUpdate = true; if (cols.instanceColor) cols.instanceColor.needsUpdate = true;
    if (smooth && vis) drawHeat(v, max, M, stops, wideOn);
    const est = { bld: null, dots: null }, VN = vis ? venueNow(v) : new Map();
    if (vis && st === 'bld') est.bld = paintBld(v, max0, stops); else if (bldOn) { bldOn = false; ctx.setBuildingColors?.(null); }
    if (vis && st === 'dots') est.dots = paintDots(v); else fx.dots?.hide();
    paintRings(VN, stops); paintTags(v, vis && !smooth && !M.div && !wideOn ? VN : null, tops, M, tq, stops, max);
    cur = { v, max: est.bld ? est.bld.max : max, max0, ...est, fine: F ? fk : 1, div: !!M.div, unit: (tq ? (S.tm === 'arr' ? '人/時' : '人') : M.unit) + (est.bld ? '・棟' : ''), name: tq ? TMN[S.tm] : M.n, stops }; layer.boundingSphere = cols.boundingSphere = null; placeSel(); renderLegend(); venueLoads(); caption();
  }
  // 会場の 3D モデルの客席を、選んだ日の入場者数 (無ければデータの来訪者数) ÷ 収容人数 だけ埋める
  function venueLoads() {
    if (!venues) return; const cb = combo();
    for (const id of venues.ids) { const v = V[id], cap = venues.capOf(id) || 1; let f = 0; if (v && S.on) { if (S.mode === 'date') { const g = G.games.find(q => q.i === S.date && q.v === id); f = g?.attendance ? g.attendance / cap : fld(id, 0)[S.date] / cap * 0.8; const F2 = S.tm !== 'arr' ? fitOf(id) : null; if (F2) f = F2.fit[Math.min(NQ - 1, Math.floor(S.q))] / cap; } else if ((S.tab === 'club' || S.tab === 'od') && cb?.v === id) { const gs = G.games.filter(q => q.v === id && q.attendance > 0 && (cb.events || q.club === cb.club.id)); f = gs.length ? mean(gs.map(q => q.attendance)) / cap : 0.5; } } venues.setLoad(id, f); }
  }
  function placeSel() {
    const i = S.sel ? wIdx.get(S.sel) : undefined; if (i === undefined || !S.on) { selBox.visible = false; return; }
    const [px, py] = wXY[i], inb = inBox(px, py); selBox.scale.set(MW, 60, MH); selBox.position.set(px, (inb ? Math.max(0, terrainSampler(px, py)) : 0) + 30, -py); selBox.visible = true;
  }
  // 周遊の弧
  const arcs = new THREE.Group(); arcs.name = 'gps-arcs'; scene.add(arcs);
  const arcTex = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 4; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, 'rgba(255,255,255,0.28)'); gr.addColorStop(0.72, 'rgba(255,255,255,0.45)'); gr.addColorStop(0.93, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0.28)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 4); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(5, 1); return t; })();
  function drawArcs(list) {   // [{ x, y, w (0..1), color }] 会場 → 相手
    for (const o of [...arcs.children]) { arcs.remove(o); o.geometry.dispose(); o.material.dispose(); }
    const cb = combo(); if (!list || !cb) return; const wd = S.scope === 'wide', [vx, vy] = V[cb.v].xy, gy = (x, y) => inBox(x, y) ? Math.max(0, terrainSampler(x, y)) + 4 : 3, A = new THREE.Vector3(vx, gy(vx, vy) + 20, -vy);
    for (const q of list) { const B = new THREE.Vector3(q.x, gy(q.x, q.y), -q.y), d = A.distanceTo(B); if (d < 150 || (!wd && d > 9000)) continue; const C = A.clone().add(B).multiplyScalar(0.5); C.y += 60 + d * 0.22;
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(A, C, B), 40, 3 + q.w * (S.scope === 'wide' ? 60 : 18), 6, false), new THREE.MeshBasicMaterial({ color: q.color ?? '#ff6f91', map: arcTex, transparent: true, opacity: 0.95, depthWrite: false, fog: false })); tube.renderOrder = 42; arcs.add(tube); }
  }

  // ---- 図 ----
  const ramp01 = t => css(rampAt(RAMP.dark, 0.06 + 0.94 * Math.max(0, Math.min(1, t))));
  // 2 年分のカレンダー (横 = 週、縦 = 曜日)。marks = 枠を付ける日
  function calHTML(get, marks, id, sel) {
    const vals = Array.from({ length: N }, (_, i) => get(i)), mx = Math.max(1, quant(vals, 0.995)), cw = 5.55, W = 320; let svg = '';
    for (const yr of [0, 1]) { const y0 = yr * 52, first = new Date(D0.getFullYear() + yr, 0, 1), off = first.getDay(), base = Math.round((first - D0) / 864e5), nd = Math.round((new Date(D0.getFullYear() + yr + 1, 0, 1) - first) / 864e5);
      svg += `<text x="0" y="${y0 + 8}" font-size="8" fill="#8ea2c2">${D0.getFullYear() + yr}</text>`;
      for (let k = 0; k < nd; k++) { const i = base + k, wk = Math.floor((k + off) / 7), dw = (k + off) % 7, x = 24 + wk * cw, y = y0 + dw * 6.4, m = marks?.has(i);
        svg += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cw - 0.7}" height="5.6" fill="${vals[i] > 0 ? ramp01(Math.sqrt(vals[i] / mx)) : 'rgba(120,180,255,0.07)'}"${m ? ' stroke="#fff" stroke-width="0.7"' : ''}${i === sel ? ' stroke="#00e5ff" stroke-width="1.3"' : ''} data-i="${i}"><title>${dlabel(i)} ${fmt(vals[i])} 人</title></rect>`; }
      for (let mo = 0; mo < 12; mo++) { const k = Math.round((new Date(D0.getFullYear() + yr, mo, 1) - first) / 864e5); svg += `<text x="${(24 + Math.floor((k + off) / 7) * cw).toFixed(1)}" y="${y0 + 50}" font-size="6.5" fill="#6d7f9d">${mo + 1}月</text>`; } }
    return `<svg viewBox="0 0 ${W} 104" width="100%" class="gp-cal" id="${id}" style="display:block">${svg}</svg>`;
  }
  function lineHTML(series, o = {}) {   // series: [{ n, c, v[24], dash }]
    const W = 320, H = o.h ?? 84, L = 26, mx = Math.max(1e-6, ...series.flatMap(s => [...s.v])), X = h => L + (h + 0.5) / 24 * (W - L - 4), Y = v => H - 12 - v / mx * (H - 20);
    let svg = [0, 0.5, 1].map(t => `<line x1="${L}" x2="${W - 4}" y1="${Y(mx * t)}" y2="${Y(mx * t)}" stroke="rgba(120,180,255,0.14)"/><text x="${L - 3}" y="${Y(mx * t) + 3}" font-size="7.5" fill="#7d93b5" text-anchor="end">${fmt(mx * t)}</text>`).join('');
    for (const h of [0, 6, 12, 18, 23]) svg += `<text x="${X(h)}" y="${H - 2}" font-size="7.5" fill="#7d93b5" text-anchor="middle">${h}時</text>`;
    for (const m of o.marks || []) svg += `<line x1="${X(m.h - 0.5)}" x2="${X(m.h - 0.5)}" y1="4" y2="${H - 12}" stroke="${m.c ?? '#fff'}" stroke-dasharray="2 2" stroke-width="0.8"/><text x="${X(m.h - 0.5) + 2}" y="10" font-size="7.5" fill="${m.c ?? '#fff'}">${m.n}</text>`;
    for (const s of series) svg += `<polyline fill="none" stroke="${s.c}" stroke-width="${s.wd ?? 1.7}"${s.dash ? ' stroke-dasharray="4 3"' : ''} points="${[...s.v].map((v, h) => `${X(h).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>`;
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block">${svg}</svg><div class="legend">${series.map(s => `<span><i style="background:${s.c}"></i>${s.n}</span>`).join('')}</div>`;
  }
  const barRow = (label, a, b, mx, ta, tb, title) => `<div class="gp-bar" title="${esc(title ?? '')}"><span>${esc(label)}</span><div><i style="width:${Math.min(100, a / mx * 100)}%;background:#ffb347"></i>${b != null ? `<i style="width:${Math.min(100, b / mx * 100)}%;background:#4da3ff"></i>` : ''}</div><b>${ta}${tb != null ? `<em>${tb}</em>` : ''}</b></div>`;
  const kpi = (n, v, u, s) => `<div class="an-kpi"><span>${n}</span><b>${v}</b><i>${u}</i><em>${s ?? ''}</em></div>`;
  const seg = (id, curv, items) => `<div class="seg-row" id="${id}" style="margin:3px 0">${items.map(([k, n]) => `<button data-k="${k}" class="${String(k) === String(curv) ? 'active' : ''}">${n}</button>`).join('')}</div>`;

  // ---- パネル ----
  const el = document.createElement('div'); el.id = 'gps'; document.body.appendChild(el); document.body.classList.add('has-gps');
  const TABS = [['map', 'マップ'], ['club', 'クラブ'], ['od', '周遊'], ...(lrt ? [['lrt', 'LRT']] : []), ...(pref ? [['tour', '観光']] : []), ...(site.campaign ? [['camp', '施策']] : []), ['data', 'データ']];
  function renderLegend() {
    const lg = el.querySelector('#gp-legend'); if (!lg || !cur) return; if (cur.dots) { lg.innerHTML = `<div class="legend" style="margin:4px 0"><span><i style="background:${cur.dots.C.in};border-radius:50%"></i>県内から</span><span><i style="background:${cur.dots.C.out};border-radius:50%"></i>県外から</span><span>1 粒 = ${fmt(cur.dots.unit)} 人</span></div>`; return; } const M = METRICS[S.metric], g = `linear-gradient(90deg, ${cur.stops.map((c, i) => `${c} ${Math.round(i / (cur.stops.length - 1) * 100)}%`).join(',')})`;
    const ticks = cur.div ? [`−${fmt(cur.max)}`, '減', '0', '増', `+${fmt(cur.max)}`] : [0, 0.25, 0.5, 0.75, 1].map(t => (cur.max >= 20 ? fmt : f1)(t * t * cur.max));
    lg.innerHTML = `<div class="an-grad" style="background:${g}"></div><div class="an-ticks">${ticks.map(t => `<span>${t}</span>`).join('')}<span class="an-unit">${cur.unit}</span></div>`;
  }
  // 用途 × 時間帯の配分の切り替えと、検算の結果 (値はデータから読む)
  const useUI = () => { if (!USE) return ''; const E = USE.err[nowCls()], p = v => (v * 100).toFixed(1) + '%', avg = (a, f) => { let s = 0, n = 0; a.forEach((v, h) => { if (f(h)) { s += v; n++; } }); return s / n; }, night = h => h >= 18 || h < 6;
    return `<label class="gp-chk"><input type="checkbox" id="gp-uset" ${S.useT ? 'checked' : ''}/> 時間帯で配分を変える（住宅・商業・事務所）</label><details class="gp-det"><summary>配分の根拠と検算</summary><div class="note" style="margin-top:2px">床面積あたりの人の多さを、建物の用途ごと・時刻ごとに 250 m の実測から求め、配分の重みにしています。1 日の計では、その平均を使います。<br><b>検算（${CLS[nowCls()]}）</b>: 500 m の合計を 250 m に配分し直し、実測と比べたときに、置き場所がずれた人の割合です。</div><table class="p-table"><tr><th style="text-align:left">配分のしかた</th><th>1 日</th><th>夜（18〜5 時台）</th></tr>${[['uni', '均等'], ['floor', '床面積の比'], ['use', '床面積 × 用途 × 時間帯']].map(([k, n]) => `<tr><td style="text-align:left">${n}</td><td>${p(E[k].all)}</td><td>${p(avg(E[k].h, night))}</td></tr>`).join('')}</table><div class="note" style="margin-top:2px">${USE.n} か所の 500 m 区画での結果です。250 m より細かいところの正しさは、データが無いので確かめられません。</div></details>`; };
  const estNote = () => `<div class="note" style="margin:0 0 3px">${styleNow() === S.style ? (S.style === 'bld' ? '建物 1 棟ごとの人数の<b style="color:#ffd9a0">推定</b>です。250 m メッシュの実測値を、延べ床面積と用途で各棟に割り振っています。個々の建物の利用者数を測ったものではありません。' : `点 1 つが決まった人数を表します。250 m メッシュの人数は実測、メッシュの中の<b style="color:#ffd9a0">置き場所は推定</b>（建物の上・道・会場）です。色の割合は、メッシュごとの県外からの割合に合わせています。`) : 'この切り口では「建物」「粒」を使えないので、柱で表示しています（3D の範囲で、来訪者数か県外からの来訪者のときに使えます）。'}</div>${styleNow() === S.style ? useUI() : ''}`;
  function mapTab() {
    const M = METRICS[S.metric], daily = S.metric === 'total' || S.metric === 'out', when = S.mode === 'date' ? dlabel(S.date) : `${CLS[S.cls]}の平均${S.hour >= 0 ? `・${S.hour} 時台にいた人` : ''}`;
    let h = `<div class="sec-title">実測の人流（250 m メッシュ）</div><select id="gp-metric" class="p-select" style="width:100%">${Object.entries(METRICS).map(([k, m]) => `<option value="${k}" ${k === S.metric ? 'selected' : ''}>${m.n}</option>`).join('')}</select>
      ${seg('gp-scope', S.scope, [['core', '3D の範囲'], ['wide', '広域（宇都宮市と周辺）']])}${seg('gp-style', S.style, [['col', '柱'], ['tile', 'タイル'], ...(FINE ? [['bld', '建物'], ['dots', '粒']] : []), ['heat', 'ヒート'], ['surf', '立体']])}${FINE && estStyle() ? estNote() : ''}${FINE && !estStyle() ? seg('gp-fine', S.fine, [[1, '250 m（実測）'], [2, '125 m'], [4, '62 m'], [8, '31 m']]) + (S.fine > 1 ? `<div class="note" style="margin:0 0 3px">${fineK() > 1 ? `${FLEN[S.fine]} m のマスは<b style="color:#ffd9a0">推定</b>です。250 m メッシュの実測値を、建物の延べ床面積${S.useT && USE ? 'と、用途ごとの時間帯別の人の密度' : 'の比'}で割り振っています（メッシュごとの合計は元のまま）。試合やイベントのある日の会場の、ふだんより多い分は、柱にせず、会場のまわりの輪（1 周 = 収容人数）と名札で示します。位置の精度が上がるわけではありません。` : '細分は、3D の範囲の「柱」「タイル」で、来訪者数と県外からの来訪者を見るときだけ使えます。いまは 250 m のまま表示しています。'}</div>${useUI()}` : '') : ''}<div id="gp-legend"></div><label class="gp-chk"><input type="checkbox" id="gp-tags" ${S.tags ? 'checked' : ''}/> 人数の多い場所と会場の名札を出す</label>`;
    if (daily) {
      h += seg('gp-mode', S.mode, [['avg', '期間の平均'], ['date', '日を選ぶ']]);
      if (S.mode === 'avg') h += seg('gp-cls', S.cls, CLS.map((n, i) => [i, n])) + (S.metric === 'total' && S.scope === 'core' ? `<div class="cal-row"><span>時間帯</span><input type="range" id="gp-hour" min="-1" max="23" step="1" value="${S.hour}" /><b>${S.hour < 0 ? '1 日' : S.hour + ' 時'}</b></div><div class="btn-row" style="margin:2px 0"><button id="gp-play" class="${S.play ? 'active' : ''}">${S.play ? '■ 止める' : '▶ 1 日の動きを再生'}</button></div>` : '');
      else h += `<div class="cal-row"><span>日付</span><input type="range" id="gp-date" min="0" max="${N - 1}" step="1" value="${S.date}" /><b style="width:auto"></b></div><div class="btn-row" style="margin:2px 0"><button data-dd="-7">−7 日</button><button data-dd="-1">前日</button><button data-dd="1">翌日</button><button data-dd="7">+7 日</button>${S.q >= 0 && T.st !== 'none' ? '' : `<button id="gp-play" class="${S.play ? 'active' : ''}" style="flex:1.6">${S.play ? '■ 止める' : '▶ 日を送って再生'}</button>`}</div>
        <div class="cal-row"><span>日を指定</span><input type="date" id="gp-dpick" class="p-select" min="${iso(0)}" max="${iso(N - 1)}" value="${iso(S.date)}" style="flex:1" /></div>
        <div class="note" style="margin-top:0" id="gp-date-note"><b style="color:#eaf4ff">${dlabel(S.date)}</b>${G.games.filter(g => g.i === S.date).map(g => `／${site.clubs.find(c => c.id === g.club)?.n ?? '試合'} vs ${esc(g.opponent ?? '')}（${esc(g.venue)}${g.attendance ? '・' + fmt(g.attendance) + ' 人' : ''}）`).join('')}。日を選ぶ表示は、3D の範囲と 4 会場のメッシュだけです。</div>${timeUI()}`;
    }
    h += `<div class="note">${when}。${M.pubk ? '公開統計（e-Stat）。従業者数と事業所数は 500 m メッシュの値を 4 等分したものです。来訪者 ÷ 夜間人口は、住む人にくらべて外から来る人が多い場所ほど大きくなります。' : M.comp !== undefined ? '全期間の値。1 日の来訪者が少ないメッシュは除いています。' : M.club ? '試合日の平均 − 同じ曜日区分・同じ月の試合もイベントも無い日の平均。赤は増、青は減。' : ''}メッシュをクリックすると下に内訳を出します。</div><div id="gp-sel"></div>`;
    return h;
  }
  function selHTML() {
    if (!S.sel) return ''; const w = wIdx.get(S.sel); if (w === undefined) return ''; const ci = Cd.codes.indexOf(S.sel), comp = k => wComp[w * NCF + k];
    let h = `<div class="sec-title" style="margin-top:8px">選んだメッシュ: ${esc(placeName(S.sel))}</div><div class="an-kpis">${kpi('平日', fmt(wAvg[w * 3]), '人/日')}${kpi('土曜', fmt(wAvg[w * 3 + 1]), '人/日')}${kpi('日曜・祝日', fmt(wAvg[w * 3 + 2]), '人/日')}</div>
      <div class="gp-bars">${[['車', 0], ['鉄道', 1], ['徒歩', 2], ['県外から', 5], ['宿泊（有料）', 6], ['女性', 8]].map(([n, k]) => barRow(n, comp(k), null, 1, pct(comp(k)))).join('')}</div><div class="note" style="margin-top:2px">年代: ${['10', '20', '30', '40', '50', '60', '70'].map((a, k) => `${a} 代 ${Math.round(comp(9 + k) * 100)}%`).join('・')}</div>`;
    if (pub?.codes) h += `<div class="note" style="margin-top:2px">公開統計: 夜間人口 ${fmt(pubArr.pop[w])} 人、従業者 約 ${fmt(pubArr.emp[w])} 人、宿泊・飲食の事業所 約 ${f1(pubArr.food[w])} 所${pubArr.pop[w] >= 20 ? `。平日の来訪者は夜間人口の ${(wAvg[w * 3] / pubArr.pop[w]).toFixed(1)} 倍` : ''}</div>`;
    if (ci >= 0) { const marks = new Set(G.games.filter(g => g.v === MAINV).map(g => g.i));
      h += `<div class="sec-title" style="margin-top:6px">日別の来訪者数（白枠 = ${esc(V[MAINV].n)}での試合日）</div>${calHTML(i => cDaily[ci * N + i], marks, 'gp-cal-sel', S.mode === 'date' ? S.date : -1)}
        ${lineHTML(CLS.map((n, c) => ({ n, c: ['#4da3ff', '#6fdc7a', '#ffb347'][c], v: cHour.subarray((ci * 3 + c) * 24, (ci * 3 + c + 1) * 24) })))}<div class="note" style="margin-top:0">下の線は、その時間帯にいた人数の平均です。カレンダーの日をクリックすると、その日の地図になります。</div>`; }
    return h;
  }
  // 県内の市町の地図: 1 km のマス目を、市町ごとの値で塗る。valOf(市町コード) → 値。o.skip の市町は灰色
  const PF = G.pref ? { ...G.pref, cells: dec(G.pref.cells, Uint8Array) } : null, pfGrid = PF ? new Int16Array(PF.nx * PF.ny).fill(-1) : null; if (PF) for (let k = 0; k < PF.cells.length; k += 3) pfGrid[PF.cells[k + 1] * PF.nx + PF.cells[k]] = PF.cells[k + 2];
  function prefMap(valOf, o = {}) {
    if (!PF) return ''; const cw = 4, ch = 3.31, W = Math.round(PF.nx * cw), H = Math.round(PF.ny * ch), c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2; const g = c.getContext('2d'); g.scale(2, 2);
    const vals = PF.cities.map(valOf), mx = o.max ?? Math.max(1e-6, ...vals.filter((x, i) => x > 0 && PF.cities[i] !== o.skip)), px = lon => ((lon - 100) * 80 - PF.x0) * cw, py = lat => (PF.ny - (lat * 120 - PF.y0)) * ch;
    for (let y = 0; y < PF.ny; y++) for (let x = 0; x < PF.nx; x++) { const ci = pfGrid[y * PF.nx + x]; if (ci < 0) continue; const v = vals[ci]; g.fillStyle = o.flat ?? (PF.cities[ci] === o.skip ? '#46546f' : v > 0 ? (o.div ? css(rampAt(RAMP.div, 0.5 + 0.5 * Math.max(-1, Math.min(1, (v - 1) / (mx - 1 || 1))))) : ramp01(Math.sqrt(Math.min(1, v / mx)))) : '#1b2438'); g.fillRect(x * cw, (PF.ny - 1 - y) * ch, cw + 0.4, ch + 0.4); }
    g.strokeStyle = o.flat ? 'rgba(255,255,255,0.0)' : 'rgba(255,255,255,0.4)'; g.lineWidth = 0.5; g.beginPath(); for (let y = 0; y < PF.ny; y++) for (let x = 0; x < PF.nx; x++) { const ci = pfGrid[y * PF.nx + x]; if (ci < 0) continue; if (x + 1 < PF.nx && pfGrid[y * PF.nx + x + 1] !== ci && pfGrid[y * PF.nx + x + 1] >= 0) { g.moveTo((x + 1) * cw, (PF.ny - 1 - y) * ch); g.lineTo((x + 1) * cw, (PF.ny - y) * ch); } if (y + 1 < PF.ny && pfGrid[(y + 1) * PF.nx + x] !== ci && pfGrid[(y + 1) * PF.nx + x] >= 0) { g.moveTo(x * cw, (PF.ny - 1 - y) * ch); g.lineTo((x + 1) * cw, (PF.ny - 1 - y) * ch); } } g.stroke();
    if (o.flat) return { url: c.toDataURL(), W, H };
    for (const d of o.dots || []) { g.fillStyle = d.c ?? '#00e5ff'; g.globalAlpha = 0.85; g.beginPath(); g.arc(px(d.lon), py(d.lat), d.r, 0, 6.3); g.fill(); g.globalAlpha = 1; g.strokeStyle = '#fff'; g.lineWidth = 0.6; g.stroke(); }
    g.font = '600 8.5px sans-serif'; g.textAlign = 'center'; g.lineWidth = 2.2; g.strokeStyle = 'rgba(8,12,22,0.9)';
    const top = PF.cities.map((c2, i) => [c2, vals[i] || 0]).filter(q => q[0] !== o.skip).sort((a, b) => b[1] - a[1]).slice(0, o.labels ?? 9).filter(q => q[1] > 0); if (o.skip) top.push([o.skip, 0]);
    for (const [c2] of top) { const ct = G.cities[c2]; if (!ct) continue; g.strokeText(ct[0], px(ct[2]), py(ct[1]) + 3); g.fillStyle = '#fff'; g.fillText(ct[0], px(ct[2]), py(ct[1]) + 3); }
    if (o.star) { g.fillStyle = '#00e5ff'; g.font = '13px sans-serif'; g.strokeText('★', px(o.star[1]), py(o.star[0]) + 4); g.fillText('★', px(o.star[1]), py(o.star[0]) + 4); }
    return `<img src="${c.toDataURL()}" width="${W}" height="${H}" style="display:block;margin:2px auto;max-width:100%;height:auto" alt="県内の市町の地図" />`;
  }
  let _sil; const prefSil = () => _sil ??= prefMap(() => 0, { flat: '#3b4d75' });
  // どこから来たか: 関東と南東北の地図に、居住地の市区町村を丸で置く (丸の大きさ = 人数、色 = 試合日に比率が上がるか)
  function originMap(v, og, ob, what) {
    const W = 320, lo0 = 138.55, lo1 = 141.15, la0 = 35.05, la1 = 37.75, H = Math.round(W * (la1 - la0) * 111 / ((lo1 - lo0) * 90.4)), X = lon => (lon - lo0) / (lo1 - lo0) * W, Y = lat => (la1 - lat) / (la1 - la0) * H, sil = prefSil();
    const list = [...og.a.keys()].map(k => ({ c: v.org.cities[k], g: og.a[k] / og.tot, b: ob.a[k] / Math.max(1, ob.tot) })).filter(q => q.g > 0 && G.cities[q.c]).sort((a, b) => b.g - a.g), mx = list[0]?.g || 1, inF = q => { const ct = G.cities[q.c]; return ct[2] > lo0 && ct[2] < lo1 && ct[1] > la0 && ct[1] < la1; }, outside = list.filter(q => !inF(q)).reduce((s2, q) => s2 + q.g, 0);
    const PREF = [['東京', 35.69, 139.69], ['さいたま', 35.86, 139.65], ['千葉', 35.61, 140.12], ['横浜', 35.44, 139.64], ['水戸', 36.37, 140.47], ['前橋', 36.39, 139.06], ['福島', 37.75, 140.47], ['郡山', 37.40, 140.36]];
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;background:#101829;border-radius:6px">${sil ? `<image href="${sil.url}" x="${X(100 + PF.x0 / 80)}" y="${Y((PF.y0 + PF.ny) / 120)}" width="${X(100 + (PF.x0 + PF.nx) / 80) - X(100 + PF.x0 / 80)}" height="${Y(PF.y0 / 120) - Y((PF.y0 + PF.ny) / 120)}" preserveAspectRatio="none"/>` : ''}
      ${PREF.map(([n, la, lo]) => la < la1 ? `<text x="${X(lo)}" y="${Y(la)}" font-size="7.5" fill="#5f7396" text-anchor="middle">${n}</text>` : '').join('')}
      ${list.filter(inF).slice(0, 70).reverse().map(q => { const ct = G.cities[q.c], up = q.g > q.b * 1.3; return `<circle cx="${X(ct[2]).toFixed(1)}" cy="${Y(ct[1]).toFixed(1)}" r="${(1.6 + 15 * Math.sqrt(q.g / mx)).toFixed(1)}" fill="${up ? '#ffb347' : '#4da3ff'}" fill-opacity="0.55" stroke="${up ? '#ffd9a0' : '#a8d0ff'}" stroke-width="0.6"><title>${esc(ct[0])}: ${what} ${pct(q.g)}、比較日 ${pct(q.b)}</title></circle>`; }).join('')}
      ${list.filter(inF).slice(0, 7).map(q => { const ct = G.cities[q.c]; return `<text x="${X(ct[2]).toFixed(1)}" y="${(Y(ct[1]) - 3 - 15 * Math.sqrt(q.g / mx)).toFixed(1)}" font-size="8" fill="#eaf4ff" text-anchor="middle" stroke="#101829" stroke-width="2" paint-order="stroke">${esc(ct[0])}</text>`; }).join('')}
      <text x="${X(v.lon)}" y="${Y(v.lat) + 4}" font-size="12" fill="#00e5ff" text-anchor="middle">★</text></svg>
      <div class="legend"><span><i style="background:#ffb347"></i>${what}に比率が上がる市区町村</span><span><i style="background:#4da3ff"></i>ふだんと同じか下がる</span></div><div class="note" style="margin-top:0">丸の大きさは${what}の来訪者に占める割合。★ が会場、濃い影が栃木県。図の外（${pct(outside)}）は下の一覧に含みます。</div>`;
  }
  // 試合ごとの、会場にいた時間帯 (行 = 試合、列 = 時)
  function arriveMatrix(v, games, what) {
    const gs = games.filter(g => g.i != null).slice(-60), h0 = 7, h1 = 22, cw = (320 - 62) / (h1 - h0 + 1), rh = 6.2, H = gs.length * rh + 14; if (gs.length < 3) return '';
    let svg = ''; for (let h = h0; h <= h1; h += 3) svg += `<text x="${62 + (h - h0 + 0.5) * cw}" y="8" font-size="7" fill="#7d93b5" text-anchor="middle">${h}時</text>`;
    gs.forEach((g, r) => { const row = v.hour.subarray(g.i * 24, g.i * 24 + 24), mx = Math.max(1, ...row), ko = g.kickoff ? +g.kickoff.split(':')[0] + (+g.kickoff.split(':')[1] || 0) / 60 : null; if (r % 6 === 0) svg += `<text x="58" y="${12 + r * rh + 5}" font-size="6.5" fill="#7d93b5" text-anchor="end">${iso(g.i).slice(2).replace(/-/g, '/')}</text>`;
      for (let h = h0; h <= h1; h++) svg += `<rect x="${(62 + (h - h0) * cw).toFixed(1)}" y="${(12 + r * rh).toFixed(1)}" width="${(cw - 0.5).toFixed(1)}" height="${rh - 0.6}" fill="${row[h] > 0 ? ramp01(row[h] / mx) : 'rgba(120,180,255,0.06)'}" data-i="${g.i}"><title>${dlabel(g.i)} ${esc(g.opponent ?? '')} ${h} 時台 ${fmt(row[h])} 人</title></rect>`;
      if (ko != null && ko >= h0 && ko <= h1 + 1) svg += `<rect x="${(62 + (ko - h0) * cw - 0.6).toFixed(1)}" y="${(12 + r * rh).toFixed(1)}" width="1.2" height="${rh - 0.6}" fill="#00e5ff"/>`; });
    return `<div class="sec-title" style="margin-top:8px">${what}ごとの、会場にいた時間帯</div><svg viewBox="0 0 320 ${H}" width="100%" style="display:block" class="gp-cal">${svg}</svg><div class="note" style="margin-top:0">1 行が 1 ${what === '試合日' ? '試合' : '日'}（上が古い）。色は、その日のいちばん多い時間帯を 1 とした濃さ。水色の線が試合開始の時刻です。開始のどれくらい前に着くかが分かります。</div>`;
  }
  // クラブ: 試合日とそれ以外の比較
  function clubCalc(cb) {
    const gi = gameIdx(cb), groups = baseDays(gi, cb.v), vk = cb.v, tot = fld(vk, 0), c = f => cmp(i => fld(vk, f)[i], gi, groups), T = c(0);
    const sumOver = (f, idx) => idx.reduce((s, i) => s + fld(vk, f)[i], 0), bAll = groups.flatMap(q => q.bd), share = (f, idx) => sumOver(f, idx) / Math.max(1, sumOver(0, idx));
    return { gi, groups, bAll, tot, T, c, share, sumOver };
  }
  function clubTab() {
    const cb = combo(); if (!cb) return ''; if (S.clubView === 'cond') return clubHead() + clubCond(cb); if (S.clubView === 'cmp') return clubHead() + clubCmp(cb); if (S.clubView === 'ba') return clubHead() + clubBA(cb);
    const K = clubCalc(cb), { gi, groups, bAll, tot, T } = K, vk = cb.v, v = V[vk], games = G.games.filter(g => (cb.events ? g.v === vk : g.club === cb.club.id && g.v === vk));
    const withAtt = games.filter(g => g.attendance > 0), xs = withAtt.map(g => g.attendance), ys = withAtt.map(g => tot[g.i]), mxs = mean(xs), mys = mean(ys), r = xs.length > 2 ? xs.reduce((s, x, k) => s + (x - mxs) * (ys[k] - mys), 0) / Math.sqrt(xs.reduce((s, x) => s + (x - mxs) ** 2, 0) * ys.reduce((s, y) => s + (y - mys) ** 2, 0) || 1) : NaN, ratio = quant(withAtt.map(g => tot[g.i] / g.attendance), 0.5);
    const hourMean = (idx, a = v.hour) => { const o = new Float32Array(24); for (const i of idx) for (let h = 0; h < 24; h++) o[h] += a[i * 24 + h]; return o.map(x => x / Math.max(1, idx.length)); }, gWk = gi.filter(i => cls[i] === 0), gHol = gi.filter(i => cls[i] !== 0);
    // 居住地・宿泊地
    const accSp = (sp, idx) => { const set = new Set(idx), a = new Float64Array(sp.cities.length); let other = 0; for (let k = 0; k < sp.d.length; k++) if (set.has(sp.d[k])) a[sp.j[k]] += sp.w[k]; for (const i of idx) other += sp.other[i]; return { a, tot: a.reduce((x, y) => x + y, 0) + other }; };
    const og = accSp(v.org, gi), ob = accSp(v.org, bAll), ord = [...og.a.keys()].sort((p, q) => og.a[q] - og.a[p]).slice(0, 12), lg = accSp(v.lodg, gi), lord = [...lg.a.keys()].sort((p, q) => lg.a[q] - lg.a[p]).filter(k => lg.a[k] > 0).slice(0, 6);
    const demo = idx => { const o = new Float64Array(16); for (const i of idx) for (let k = 0; k < 16; k++) o[k] += v.demo[i * 16 + k]; const t = o.reduce((x, y) => x + y, 0) || 1; return o.map(x => x / t); }, dg = demo(gi), db = demo(bAll), dmx = Math.max(...dg);
    const stay = idx => { const o = new Float64Array(7); for (const i of idx) for (let k = 0; k < 7; k++) o[k] += v.stay[i * 7 + k]; const t = o.reduce((x, y) => x + y, 0) || 1; return o.map(x => x / t); }, sg = stay(gi), sb = stay(bAll), SB = ['〜30 分', '30〜60', '1〜2 時間', '2〜3', '3〜4', '4〜6', '6 時間〜'];
    const md = [['車', 1], ['鉄道', 2], ['徒歩', 3], ['県内の他市町から', 6], ['県外から', 7], ['宿泊（有料）', 9]];
    const W = 320, x0s = xs.length ? Math.min(...xs) * 0.9 : 0, sx = x => 30 + (x - x0s) / Math.max(1, Math.max(...xs) - x0s) * (W - 44), sy = y => 92 - y / Math.max(1, ...ys) * 84;
    const what = cb.events ? 'イベント日' : '試合日';
    return `${clubHead()}
      ${cb.events ? `<div class="note" style="color:#ffb347">ホンダヒートの栃木開催は 2026 年 1 月からで、この期間（2024〜2025 年）のデータにはありません。ここでは、会場の来訪者が大きく増えた日（データから検出 ${v.eventDays.length} 日）と、同会場での他の試合日をイベント日として代わりに見ています。</div>` : ''}
      <div class="an-kpis" style="margin-top:5px">${kpi(what + 'の来訪者', fmt(T.g), '人/日', `${gi.length} 日の平均`)}${kpi('比較日', fmt(T.b), '人/日', '同じ曜日区分・同じ月')}${kpi('増加', '+' + fmt(T.g - T.b), '人', `${(T.g / Math.max(1, T.b)).toFixed(1)} 倍`)}
      ${kpi('県外から', pct(K.share(7, gi)), '', `比較日 ${pct(K.share(7, bAll))}`)}${kpi('宿泊（有料）', fmt(K.sumOver(9, gi) / Math.max(1, gi.length)), '人/日', `比較日 ${fmt(K.sumOver(9, bAll) / Math.max(1, bAll.length))}`)}${kpi('2 時間以上の滞在', pct(sg.slice(3).reduce((x, y) => x + y, 0)), '', `比較日 ${pct(sb.slice(3).reduce((x, y) => x + y, 0))}`)}</div>
      <div class="sec-title" style="margin-top:8px">会場の日別の来訪者数（白枠 = ${what}）</div>${calHTML(i => tot[i], new Set(gi), 'gp-cal-club', S.mode === 'date' ? S.date : -1)}
      <div class="note" style="margin-top:0">会場のメッシュ ${v.meshes.length} 個（250 m 四方）の合計。濃いほど多い日です。日をクリックすると、その日の地図になります。来訪者は市外に住む人で、宇都宮市民は入っていません。</div>
      ${withAtt.length > 2 ? `<div class="sec-title" style="margin-top:8px">公式の入場者数と、データの来訪者数</div><svg viewBox="0 0 ${W} 104" width="100%" style="display:block"><line x1="30" y1="92" x2="${W - 8}" y2="92" stroke="rgba(120,180,255,0.3)"/><line x1="30" y1="6" x2="30" y2="92" stroke="rgba(120,180,255,0.3)"/>
        ${withAtt.map((g, k) => `<circle cx="${sx(xs[k]).toFixed(1)}" cy="${sy(ys[k]).toFixed(1)}" r="2.6" fill="${cls[g.i] === 0 ? '#4da3ff' : '#ffb347'}" fill-opacity="0.85" data-i="${g.i}"><title>${dlabel(g.i)} vs ${esc(g.opponent)} 入場 ${fmt(xs[k])}／データ ${fmt(ys[k])}</title></circle>`).join('')}
        <text x="${W - 8}" y="102" font-size="8" fill="#7d93b5" text-anchor="end">公式の入場者数（${fmt(x0s)}〜${fmt(Math.max(...xs))} 人）→</text><text x="32" y="12" font-size="8" fill="#7d93b5">↑ データの来訪者数（最大 ${fmt(Math.max(...ys))} 人）</text></svg>
        <div class="legend"><span><i style="background:#4da3ff"></i>平日の試合</span><span><i style="background:#ffb347"></i>土日祝の試合</span></div>
        <div class="note" style="margin-top:0">${(Math.max(...xs) - Math.min(...xs)) / mxs < 0.25 ? `入場者数が毎試合ほぼ同じ（${fmt(Math.min(...xs))}〜${fmt(Math.max(...xs))} 人）なので、試合ごとの増減の対応は見られません。` : `相関係数 ${r.toFixed(2)}。`}データの来訪者数は、公式の入場者数の約 ${(ratio * 100).toFixed(0)}%（中央値）。データは「市外に住む人」が会場のメッシュに滞在した数の拡大推計で、市内に住む観客は入っていません。それでも入場者数に近いか上回るので、拡大推計の水準は大きめです。人数そのものより、日ごとの比較に使ってください。</div>` : ''}
      <div class="sec-title" style="margin-top:8px">会場にいた時間帯</div>${lineHTML([gWk.length ? { n: `平日の${what}（${gWk.length} 日）`, c: '#4da3ff', v: hourMean(gWk) } : null, gHol.length ? { n: `土日祝の${what}（${gHol.length} 日）`, c: '#ffb347', v: hourMean(gHol) } : null, { n: '比較日', c: '#8ea2c2', v: hourMean(bAll), dash: true }].filter(Boolean))}
      ${arriveMatrix(v, cb.events ? gi.map(i => ({ i })) : games, what)}
      <div class="sec-title" style="margin-top:8px">来訪者の内訳（橙 = ${what}、青 = 比較日）</div><div class="gp-bars">${md.map(([n, f]) => barRow(n, K.share(f, gi), K.share(f, bAll), 1, pct(K.share(f, gi)), pct(K.share(f, bAll)))).join('')}</div>
      <div class="sec-title" style="margin-top:8px">どこから来たか（居住地・${what}）</div>${originMap(v, og, ob, what)}<div class="gp-bars">${ord.map(k => barRow(cityName(v.org.cities[k]), og.a[k] / og.tot, ob.a[k] / Math.max(1, ob.tot), og.a[ord[0]] / og.tot, pct(og.a[k] / og.tot), pct(ob.a[k] / Math.max(1, ob.tot)), `${what}の合計 ${fmt(og.a[k])} 人`)).join('')}</div>
      <div class="sec-title" style="margin-top:8px">性別 × 年代（${what}の構成比。枠内の矢印は比較日との差）</div><table class="gp-mat"><tr><th></th>${['10', '20', '30', '40', '50', '60', '70', '不明'].map(a => `<th>${a}${a === '不明' ? '' : '代'}</th>`).join('')}</tr>
        ${['女性', '男性'].map((g, gi2) => `<tr><td>${g}</td>${Array.from({ length: 8 }, (_, a) => { const x = dg[gi2 * 8 + a], d = x - db[gi2 * 8 + a]; return `<td style="background:${ramp01(x / dmx)};color:${x / dmx > 0.55 ? '#111' : '#eef'}">${(x * 100).toFixed(0)}%<small>${Math.abs(d) < 0.01 ? '' : d > 0 ? '▲' : '▼'}</small></td>`; }).join('')}</tr>`).join('')}</table>
      <div class="sec-title" style="margin-top:8px">会場での滞在時間</div><div class="gp-bars">${SB.map((n, k) => barRow(n, sg[k], sb[k], Math.max(...sg, ...sb), pct(sg[k]), pct(sb[k]))).join('')}</div>
      ${lord.length ? `<div class="sec-title" style="margin-top:8px">宿泊した人の宿泊地（${what}・有料の宿）</div><div class="gp-bars">${lord.map(k => barRow(cityName(v.lodg.cities[k]), lg.a[k], null, lg.a[lord[0]], fmt(lg.a[k] / gi.length) + ' 人/日')).join('')}</div>` : ''}
      <div class="sec-title" style="margin-top:8px">${what}の一覧</div><div class="gp-scroll"><table class="p-table an-click"><tr><th style="text-align:left">日付</th><th style="text-align:left">相手</th><th>入場者</th><th>データ</th></tr>
        ${(cb.events ? gi.map(i => ({ i, opponent: G.games.filter(g => g.i === i && g.v === vk).map(g => `${g.competition ?? ''} ${g.opponent ?? ''}`).join(' / ') || '（検出）' })) : games).map(g => `<tr data-i="${g.i}"><td>${dlabel(g.i)}</td><td>${esc(g.opponent ?? '')}</td><td>${g.attendance ? fmt(g.attendance) : '—'}</td><td>${fmt(tot[g.i])}</td></tr>`).join('')}</table></div>`;
  }
  // ---- クラブ: 試合の前後 (開始の 3 時間前から 5 時間後まで、15 分刻み)。会場・駅・まちの区画ごとに、ふだん (同じ曜日区分・同じ月の、試合のない日) との差を並べる ----
  const BA0 = -12, BA1 = 20, BAN = BA1 - BA0, BAS = 16, BKD = ['hour', 'stay', 'arr'], _baR = new Map(); let baBusy = false;   // BAS: 曜日区分ごとの比較日の数の上限 (等間隔に選ぶ)
  function baCalc(cb) {
    const v = V[cb.v], vc = v.meshes.map(m => Cd.codes.indexOf(m)).filter(i => i >= 0 && T.row[i] >= 0), used = new Set(vc), Z = [{ id: 'v', n: v.n, cells: vc }]; if (!vc.length) return { err: true };
    for (const z of zones) { const cells = z.cm.filter(i => !used.has(i) && T.row[i] >= 0); if (cells.length) { Z.push({ id: z.id, n: z.n, cells }); cells.forEach(i => used.add(i)); } }
    const rest = allCells.filter(i => T.row[i] >= 0 && !used.has(i)); if (rest.length) Z.push({ id: 'rest', n: 'そのほかの 3D の範囲', cells: rest });
    const NZ = Z.length, curves = d => { const D = dayOf(d, true); return BKD.map(kd => Z.map(z => cellsCurve(D, kd, 0, z.cells))); }, gi = gameIdx(cb), base = {}, nb = {};
    for (const q of baseDays(gi, cb.v)) {
      const c = cls[q.bd[0]], bd = q.bd.filter((_, k) => Math.floor(k * BAS / q.bd.length) !== Math.floor((k - 1) * BAS / q.bd.length)), m = BKD.map(() => Z.map(() => new Float32Array(NQ)));
      for (const d of bd) curves(d).forEach((byZ, a) => byZ.forEach((cv, z) => { for (let t = 0; t < NQ; t++) m[a][z][t] += cv[t] / bd.length; })); base[c] = m; nb[c] = bd.length;
    }
    const list = cb.events ? gi.map(i => ({ i, opponent: G.games.filter(g => g.i === i && g.v === cb.v).map(g => g.opponent ?? '').filter(Boolean).join(' / ') || '（検出）' })) : cbGames(cb), games = [];
    for (const g of list) {
      const c = cls[g.i]; if (!base[c]) continue; let kq = cb.events ? null : kickQ(g); if (kq == null && !cb.events) continue; const cv = curves(g.i);
      if (kq == null) { let mx = -1; for (let t = 32; t < 88; t++) if (cv[0][0][t] > mx) { mx = cv[0][0][t]; kq = t; } }   // 開始時刻が無い日は、会場にいた人がいちばん多い時刻を基準にする
      kq = Math.round(kq); const up = BKD.map((_, a) => { const o = new Float32Array(NZ * BAN).fill(NaN); for (let z = 0; z < NZ; z++) for (let j = 0; j < BAN; j++) { const t = kq + BA0 + j; if (t >= 0 && t < NQ) o[z * BAN + j] = cv[a][z][t] - base[c][a][z][t]; } return o; });
      games.push({ g, i: g.i, kq, up });
    }
    const avg = BKD.map((_, a) => { const o = new Float32Array(NZ * BAN), n = new Uint16Array(NZ * BAN); for (const q of games) q.up[a].forEach((x, k) => { if (x === x) { o[k] += x; n[k]++; } }); return o.map((x, k) => n[k] ? x / n[k] : NaN); });
    // 試合のあいだのばらつき (標準偏差) と数。平均の図では標準誤差の 2 倍、1 試合の図では標準偏差に届かない差を薄く描く
    const cnt = new Uint16Array(NZ * BAN); for (const q of games) q.up[0].forEach((x, k) => { if (x === x) cnt[k]++; });
    const sd = BKD.map((_, a) => { const o = new Float32Array(NZ * BAN); for (const q of games) q.up[a].forEach((x, k) => { if (x === x) o[k] += (x - avg[a][k]) ** 2; }); return o.map((x, k) => cnt[k] > 1 ? Math.sqrt(x / (cnt[k] - 1)) : Infinity); });
    return { Z, NZ, games, avg, sd, cnt, nb, skipped: list.length - games.length };
  }
  function clubBA(cb) {
    const what = cb.events ? 'イベント日' : '試合', anc = cb.events ? 'ピーク' : '開始';
    if (T.st === 'none') return '<div class="note">このエリアには、時間帯ごとのデータがありません。</div>'; if (T.st === 'idle') loadTime();
    if (T.st === 'fail') return '<div class="note">このブラウザでは、時間帯のデータを展開できませんでした（新しい版の Chrome・Edge・Safari・Firefox で開いてください）。</div>'; if (T.st !== 'ready') return '<div class="note">時間帯のデータを読み込んでいます…</div>';
    const R = _baR.get(cb.key);
    if (!R) { if (!baBusy) { baBusy = true; setTimeout(() => { let r; try { r = baCalc(cb); } catch (e) { r = { err: true }; } _baR.set(cb.key, r); baBusy = false; if (S.tab === 'club' && S.clubView === 'ba') rerender(); }, 30); } return `<div class="note">${what}と比較日を 15 分刻みで集計しています…</div>`; }
    if (R.err) return '<div class="note">この会場は、いま開いているエリアの 3D の範囲の外にあるので、前後の比較は出せません。左上のエリアの切り替えで、会場のあるエリアを開いてください。</div>';
    if (!R.games.length) return `<div class="note">開始時刻の分かる${what}が無いので、前後の比較は出せません。</div>`;
    const a = Math.max(0, BKD.indexOf(S.bam)), unit = S.bam === 'arr' ? '人/時' : '人', unitS = S.bam === 'arr' ? '人' : '人・時', { Z, NZ } = R, sel = R.games.find(q => q.i === S.baG), U = sel ? sel.up[a] : R.avg[a], sure = k => Math.abs(U[k]) >= (sel ? R.sd[a][k] : 2 * R.sd[a][k] / Math.sqrt(Math.max(1, R.cnt[k]))), ko = q => (!cb.events && q.g.kickoff) || hhmm(q.kq);
    const sg = x => (x >= 0 ? '+' : '−') + fmt(Math.abs(x)), rel = jj => jj === 0 ? `${anc}の時刻` : `${anc}の ${Math.floor(Math.abs(jj) / 4)}:${String(Math.abs(jj) % 4 * 15).padStart(2, '0')} ${jj < 0 ? '前' : '後'}`;
    const isSt = z => z.id === 'jr' || /_(station|stop)$/.test(z.id), idx = f => Z.map((z, k) => k > 0 && f(z) ? k : -1).filter(k => k > 0), out = idx(() => true);
    const grp = [{ n: '会場', c: '#ffb347', zs: [0] }, { n: '駅', c: '#4da3ff', zs: idx(isSt) }, { n: 'まち・周辺', c: '#6fdc7a', zs: idx(z => !isSt(z)) }].filter(q => q.zs.length);
    const gsum = (u, zs) => { const o = new Float32Array(BAN); for (let j = 0; j < BAN; j++) { let t = 0, ok = false; for (const z of zs) { const x = u[z * BAN + j]; if (x === x) { t += x; ok = true; } } o[j] = ok ? t : NaN; } return o; };
    const peak = u => { let j = -1; u.forEach((x, k) => { if (x === x && (j < 0 || x > u[j])) j = k; }); return j; }, span = (u, j0, j1) => { let t = 0; for (let j = j0; j < j1; j++) if (u[j] === u[j]) t += u[j] * 0.25; return t; };
    const stat = u => { const ven = gsum(u, [0]), o = gsum(u, out), pv = peak(ven); return { pv, pk: pv >= 0 ? ven[pv] : 0, pre: span(o, 0, -BA0), post: span(o, 8 - BA0, BAN) }; }, K = stat(U), gk = n => { const q = grp.find(x => x.n === n), u = q ? gsum(U, q.zs) : null, j = u ? peak(u) : -1; return j >= 0 ? kpi(n + 'の山', sg(u[j]), unit, rel(j + BA0)) : ''; }, top = (out.some(z => Z[z].id !== 'rest') ? out.filter(z => Z[z].id !== 'rest') : out).map(z => { const j = peak(U.subarray(z * BAN, (z + 1) * BAN)); return { z, j, x: j >= 0 ? U[z * BAN + j] : -Infinity }; }).sort((p, q) => q.x - p.x)[0];
    // 区画 × 時刻の図。色は行ごとに、いちばん多い刻みを 1 とした濃さ (山の位置の順を読むため)。右の数字が、その行の山の大きさ
    const L = 82, RW = 32, cw = (320 - L - RW) / BAN, rh = 10, H = 14 + NZ * rh + 2, X = jj => L + (jj - BA0) * cw; let svg = '';
    for (let jj = BA0; jj <= BA1; jj += 4) svg += `<text x="${X(jj).toFixed(1)}" y="8" font-size="7" fill="${jj ? '#7d93b5' : '#00e5ff'}" text-anchor="${jj === BA1 ? 'end' : jj === BA0 ? 'start' : 'middle'}">${jj ? (jj > 0 ? '+' : '−') + Math.abs(jj) / 4 + 'h' : anc}</text>`;
    Z.forEach((z, r) => { const row = U.subarray(r * BAN, (r + 1) * BAN), pj = peak(row), mx = pj >= 0 ? Math.max(row[pj], 1e-6) : 1, mn = Math.max(mx, ...[...row].map(x => x === x ? -x : 0)), y = 12 + r * rh, nm = z.n.length > 11 ? z.n.slice(0, 10) + '…' : z.n;
      svg += `<text x="${L - 4}" y="${y + 7}" font-size="6.8" fill="${r ? '#c6d4e8' : '#ffd9a0'}" text-anchor="end"><title>${esc(z.n)}（メッシュ ${z.cells.length} 個）</title>${esc(nm)}</text><text x="${320 - RW + 3}" y="${y + 7}" font-size="6.8" fill="#9fb3d1">${pj >= 0 ? sg(row[pj]) : '—'}</text>`;
      row.forEach((x, j) => { svg += `<rect x="${X(j + BA0).toFixed(1)}" y="${y}" width="${(cw - 0.4).toFixed(1)}" height="${rh - 0.8}" fill="${x !== x ? 'rgba(120,180,255,0.04)' : x > 0 ? ramp01(x / mx) : `rgba(77,163,255,${(0.06 + 0.5 * Math.min(1, -x / mn)).toFixed(2)})`}"${x === x ? ` data-baq="${j + BA0}" style="cursor:pointer"` : ''}${x === x && !sure(r * BAN + j) ? ' fill-opacity="0.3"' : ''}${j === pj && row[pj] > 0 ? ' stroke="#fff" stroke-width="0.8"' : ''}><title>${esc(z.n)} ${rel(j + BA0)} ${x === x ? sg(x) + ' ' + unit + (sure(r * BAN + j) ? '' : '（ばらつきの範囲内）') : 'この日の範囲の外'}</title></rect>`; }); });
    svg += `<line x1="${X(0)}" x2="${X(0)}" y1="10" y2="${H - 2}" stroke="#00e5ff" stroke-width="1"/>`;
    // 折れ線: 会場・駅・まちの 3 つにまとめた差。試合を選んだときは、全試合の平均を点線で重ねる
    const CW = 320, CH = 104, CL = 30, CB = 12, ser = grp.map(q => ({ ...q, u: gsum(U, q.zs), av: sel ? gsum(R.avg[a], q.zs) : null })), all = ser.flatMap(q => [...q.u, ...(q.av || [])]).filter(x => x === x), y1 = Math.max(1, ...all), y0 = Math.min(0, ...all.map(x => x > -0.5 ? 0 : x)), CX = j => CL + (j + 0.5) / BAN * (CW - CL - 4), CY = x => CH - CB - (x - y0) / (y1 - y0) * (CH - CB - 8);
    const pl = u => { let d = '', pen = false; u.forEach((x, j) => { if (x !== x) { pen = false; return; } d += `${pen ? 'L' : 'M'}${CX(j).toFixed(1)},${CY(x).toFixed(1)}`; pen = true; }); return d; };
    let ch = [y0, 0, y1].filter((x, k, arr) => arr.indexOf(x) === k).map(x => `<line x1="${CL}" x2="${CW - 4}" y1="${CY(x)}" y2="${CY(x)}" stroke="rgba(120,180,255,${x ? 0.14 : 0.4})"/><text x="${CL - 3}" y="${CY(x) + 3}" font-size="7.5" fill="#7d93b5" text-anchor="end">${x ? sg(x) : 0}</text>`).join('');
    for (let jj = BA0; jj <= BA1; jj += 4) ch += `<text x="${CL + (jj - BA0) / BAN * (CW - CL - 4)}" y="${CH - 2}" font-size="7.5" fill="${jj ? '#7d93b5' : '#00e5ff'}" text-anchor="${jj === BA1 ? 'end' : jj === BA0 ? 'start' : 'middle'}">${jj ? (jj > 0 ? '+' : '−') + Math.abs(jj) / 4 + 'h' : anc}</text>`;
    ch += `<line x1="${CL - BA0 / BAN * (CW - CL - 4)}" x2="${CL - BA0 / BAN * (CW - CL - 4)}" y1="4" y2="${CH - CB}" stroke="#00e5ff" stroke-width="1" stroke-dasharray="2 2"/>` + ser.map(q => (q.av ? `<path d="${pl(q.av)}" fill="none" stroke="${q.c}" stroke-width="1" stroke-dasharray="3 3" opacity="0.7"/>` : '') + `<path d="${pl(q.u)}" fill="none" stroke="${q.c}" stroke-width="1.8"/>`).join('');
    // 試合ごと
    const rows = R.games.map(q => ({ q, ...stat(q.up[a]) })).reverse(), mxP = Math.max(1e-6, ...rows.map(r => r.pk)), mxS = Math.max(1e-6, ...rows.flatMap(r => [r.pre, r.post])), bar = (x, mx, c) => x > 0 ? `background:linear-gradient(90deg, ${c} ${(x / mx * 100).toFixed(0)}%, transparent 0)` : '';
    const lab = q => `${dlabel(q.i)}${q.g.opponent ? ' ' + (cb.events ? '' : 'vs ') + q.g.opponent : ''}`, cur = sel ?? R.games[R.games.length - 1], nbT = Object.entries(R.nb).map(([c, n]) => `${['平日', '土曜', '日祝'][c]} ${n} 日`).join('、');
    return `<select id="gp-bag" class="p-select" style="width:100%;margin-top:4px"><option value="-1">${R.games.length} ${cb.events ? '日' : '試合'}の平均</option>${[...R.games].reverse().map(q => `<option value="${q.i}" ${q.i === S.baG ? 'selected' : ''}>${esc(lab(q))}${cb.events ? '' : ' ' + ko(q) + ' 開始'}</option>`).join('')}</select>
      ${seg('gp-bam', BKD[a], [['stay', 'いまいる人（推計）'], ['hour', 'いた人（実測）'], ['arr', '着いた人（推計）']])}
      <div class="an-kpis" style="margin-top:5px">${gk('会場')}${gk('駅')}${gk('まち・周辺')}${kpi('前 3 時間・会場の外', sg(K.pre), unitS, 'ふだんとの差の合計')}${kpi('2 時間後〜・会場の外', sg(K.post), unitS, 'ふだんとの差の合計')}${top && top.j >= 0 ? kpi('いちばん増える区画', `<span style="font-size:11px">${esc(Z[top.z].n.length > 9 ? Z[top.z].n.slice(0, 8) + '…' : Z[top.z].n)}</span>`, '', `${sg(top.x)} ${unit}・${rel(top.j + BA0)}`) : ''}</div>
      <div class="sec-title" style="margin-top:8px">${anc}の前後に、どこで人が増えるか（${sel ? esc(lab(sel)) : '平均'}）</div><svg viewBox="0 0 320 ${H}" width="100%" style="display:block">${svg}</svg>
      <div class="legend"><span><i style="background:${ramp01(1)}"></i>ふだんより多い（行ごとの濃さ）</span><span><i style="background:rgba(77,163,255,0.5)"></i>ふだんより少ない</span><span><i style="background:#fff"></i>白枠 = その行の山</span><span>薄い色 = ばらつきの範囲内</span></div>
      <div class="note" style="margin-top:0">1 行が 1 つの区画、1 ますが 15 分。右の数字は、その行の山の大きさ（${unit}・ふだんとの差）です。色は行ごとに、いちばん多い刻みを 1 とした濃さなので、行どうしは色ではなく右の数字で比べてください。白枠が上の行から下の行へ右にずれていれば、人がその順に移っています。薄い色のますは、${what}ごとのばらつきの範囲に収まる差で、増えたとも減ったとも言えません（${sel ? `ほかの${what}の標準偏差より小さい差` : '標準誤差の 2 倍より小さい差'}）。ますを押すと、${sel ? 'この' + what : 'いちばん新しい' + what}のその時刻の地図になります。</div>
      <button id="gp-ba-play" class="gp-mini" style="width:100%;margin:2px 0 0;padding:5px 0;color:#9fe8ff;border-color:rgba(0,229,255,0.4)">▶ ${esc(dlabel(cur.i))} の前後を地図で再生する（15 分刻み）</button>
      <div class="sec-title" style="margin-top:8px">会場・駅・まちの差の動き（${unit}）</div><svg viewBox="0 0 ${CW} ${CH}" width="100%" style="display:block">${ch}</svg>
      <div class="legend">${ser.map(q => `<span><i style="background:${q.c}"></i>${q.n}</span>`).join('')}${sel ? '<span><i style="background:#8ea2c2"></i>点線 = 全体の平均</span>' : ''}</div>
      <div class="sec-title" style="margin-top:8px">${what}ごとの比較（新しい順）</div><div class="gp-scroll" style="max-height:260px"><table class="gp-tbl an-click"><colgroup><col style="width:52px"><col><col style="width:30px"><col style="width:42px"><col style="width:44px"><col style="width:44px"></colgroup>
      <tr><th>日付</th><th class="l">${cb.events ? '内容' : '相手'}</th><th>${anc}</th><th>会場の山</th><th>前 3 時間</th><th>2 時間後〜</th></tr>
      ${rows.map(r => `<tr data-ba="${r.q.i}" title="${esc(lab(r.q))}"${r.q.i === S.baG ? ' style="background:rgba(0,229,255,0.12)"' : ''}><td>${iso(r.q.i).slice(2).replace(/-/g, '/')}</td><td class="l">${esc(r.q.g.opponent ?? '')}</td><td>${ko(r.q)}</td><td style="${bar(r.pk, mxP, 'rgba(255,179,71,0.3)')}">${sg(r.pk)}</td><td style="${bar(r.pre, mxS, 'rgba(111,220,122,0.25)')}">${sg(r.pre)}</td><td style="${bar(r.post, mxS, 'rgba(111,220,122,0.25)')}">${sg(r.post)}</td></tr>`).join('')}</table></div>
      <div class="note" style="margin-top:2px">「会場の山」は会場のメッシュでの差の最大（${unit}）。「前 3 時間」と「2 時間後〜」は、会場以外の 3D の範囲（駅・まち）での差を、${anc}前の 3 時間と、${anc}の 2 時間後から 5 時間後までで足したもの（${unitS}）。行を押すと、その${what}を上の図に出します（もう一度押すと平均に戻ります）。${R.skipped ? `開始時刻の分からない ${R.skipped} ${cb.events ? '日' : '試合'}は入っていません。` : ''}</div>
      <div class="note">ふだん = 同じ曜日区分・同じ月の、この会場で試合や催しのない日（${nbT}。区分ごとに最大 ${BAS} 日を等間隔に選んだ平均）。${cb.events ? '開始時刻が分からないので、会場にいた人がいちばん多い時刻を基準にそろえています。' : ''}元のデータは 1 時間ごとの「その時間帯にいた人」で、15 分刻みはそのあいだを補ったものです。山の時刻は前後 30 分ほどの幅で読んでください。「いまいる人」「着いた人」は、滞在時間の分布から逆算した推計です。1 ${cb.events ? '日' : '試合'}だけの図は、その日の天気やほかの催しの影響を含みます。3D の範囲のメッシュだけの集計で、市内に住む人は入っていません。日付をまたぐ刻みは空欄です。</div>`;
  }
  // ---- クラブ: 条件別 (相手・曜日と時間帯・シーズン・勝敗・宿泊費) と、クラブ × 会場の比較 ----
  const CVIEWS = [['sum', '概要'], ['cond', '条件別'], ['ba', '試合の前後'], ['cmp', 'クラブ比較']];
  const clubHead = () => `<select id="gp-combo" class="p-select" style="width:100%">${combos.map(c => `<option value="${c.key}" ${c.key === S.combo ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select><button id="gp-report" class="gp-mini" style="width:100%;margin:4px 0 0;padding:5px 0;color:#ffd94d;border-color:rgba(255,196,0,0.45)">この内容を 1 枚のレポートにする（PNG・印刷）</button>${seg('gp-cview', S.clubView, CVIEWS)}`;
  const cbGames = cb => G.games.filter(g => g.i != null && (cb.events ? g.v === cb.v : g.club === cb.club.id && g.v === cb.v)).sort((a, b) => a.i - b.i);
  const koH = g => g.kickoff ? +g.kickoff.split(':')[0] + (+g.kickoff.split(':')[1] || 0) / 60 : null, resOf = g => /(?:^|\s)([WLD])\s*$/.exec(g.result ?? '')?.[1] ?? null, sdOf = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
  const attOf = gs => { const a = gs.filter(g => g.attendance > 0).map(g => g.attendance); return a.length ? mean(a) : null; }, num = x => x == null ? '—' : fmt(x), FEW = 5;   // FEW: これより試合数が少ない区分は参考 (＊)
  const stayFrom = (v, idx, k0) => { let a = 0, t = 0; for (const i of idx) for (let k = 0; k < 7; k++) { const x = v.stay[i * 7 + k]; t += x; if (k >= k0) a += x; } return a / (t || 1); };   // 滞在時間の階級 k0 以上の割合 (3 = 2 時間以上、4 = 3 時間以上)
  // 居住地を都道府県でまとめた日別の人数 (市区町村コードの先頭 2 桁)。居住地は上位の市区町村しか持たないので、分かる範囲の値
  const _pd = {}, prefDaily = vk => _pd[vk] ??= (() => { const sp = V[vk].org, m = new Map(); for (let k = 0; k < sp.d.length; k++) { const p = sp.cities[sp.j[k]].slice(0, 2); let a = m.get(p); if (!a) m.set(p, a = new Float32Array(N)); a[sp.d[k]] += sp.w[k]; } return m; })();
  // 相手別。相手のホームの都道府県から来た人は、その相手との試合日の平均と、同じクラブ × 会場のほかの試合日 (同じ都道府県の相手を除く) の平均との差を、上乗せの目安にする
  function condOpp(cb, K) {
    const all = cbGames(cb), games = all.filter(g => g.opponent && !/\svs\s/.test(g.opponent)), pd = prefDaily(cb.v), tot = K.tot, by = new Map(); if (cb.events || !games.length) return '';
    for (const g of games) { let o = by.get(g.opponent); if (!o) by.set(g.opponent, o = { n: g.opponent, home: teamHome(g.opponent), gs: [] }); o.gs.push(g); }
    const rows = [...by.values()].map(o => { const idx = o.gs.map(g => g.i), p = o.home?.p, a = p && !o.home.local ? pd.get(p) : null, rest = a ? games.filter(g => teamHome(g.opponent)?.p !== p).map(g => a[g.i]) : [], from = a ? mean(idx.map(i => a[i])) : null, se = rest.length > 1 ? sdOf(rest) / Math.sqrt(idx.length) : 0;
      return { ...o, idx, att: attOf(o.gs), vis: mean(idx.map(i => tot[i])), out: K.share(7, idx), from, up: a && rest.length ? from - mean(rest) : null, clear: se > 0 && a && from - mean(rest) >= 2 * se, last: idx[idx.length - 1] }; }).sort((x, y) => y.vis - x.vis);
    const umx = Math.max(1e-6, ...rows.map(r => r.up ?? 0)), hn = h => !h ? '未登録' : h.abroad ? '海外' : h.local ? '県内' : h.n.replace(/[都府県]$/, ''), miss = rows.filter(r => !r.home).map(r => r.n), noList = rows.filter(r => r.home?.p && !r.home.local && r.from == null).length;
    return `<div class="sec-title" style="margin-top:8px">対戦相手別（${rows.length} 相手・${games.length} 試合。来訪者の多い順）</div><div class="gp-scroll" style="max-height:260px"><table class="gp-tbl an-click"><colgroup><col><col style="width:35px"><col style="width:20px"><col style="width:37px"><col style="width:37px"><col style="width:31px"><col style="width:36px"><col style="width:40px"></colgroup>
      <tr><th>相手</th><th class="l">本拠</th><th>試合</th><th>入場者</th><th>来訪者</th><th>県外</th><th>本拠の県から</th><th>上乗せ</th></tr>
      ${rows.map(r => `<tr data-i="${r.last}" class="${r.idx.length < 2 ? 'ref' : ''}" title="${esc(r.n)}${r.home ? '（' + esc(r.home.n) + '）' : ''}: ${r.idx.map(i => dlabel(i)).join('、')}"><td>${esc(r.n)}</td><td class="l">${hn(r.home)}</td><td>${r.idx.length}</td><td>${num(r.att)}</td><td>${fmt(r.vis)}</td><td>${pct(r.out)}</td><td>${num(r.from)}</td><td style="${r.up > 0 ? `background:linear-gradient(90deg, rgba(255,179,71,0.3) ${(r.up / umx * 100).toFixed(0)}%, transparent 0);` : ''}${r.clear ? 'color:#6fdc7a' : ''}">${r.up == null ? '—' : (r.up >= 0 ? '+' : '−') + fmt(Math.abs(r.up))}</td></tr>`).join('')}</table></div>
      <div class="note" style="margin-top:2px">人数は 1 試合あたりの平均（人/日）。「本拠の県から」は、相手のホームの都道府県に住む来訪者の数、「上乗せ」は、同じクラブ × 会場のほかの試合日（同じ都道府県の相手を除く）の平均との差で、アウェイ客の目安です。緑は、ほかの試合日のばらつき（標準偏差 ÷ √試合数）の 2 倍以上の上乗せ。居住地は上位の市区町村しかデータに無いので、分かる範囲の値です${noList ? `（一覧に市区町村が 1 つも無い都道府県は「—」。${noList} 相手）` : ''}。県内の相手と海外の相手は上乗せを出しません。1 試合だけの相手（灰色）は、その日の曜日や天気の影響と分けられないので参考です。来訪者は「その市町の外に住む人」の拡大推計で、入場者数そのものではありません。行を押すと、その相手との直近の試合日の地図になります。${all.length > games.length ? `「A vs B」形式の ${all.length - games.length} 試合は除いています。` : ''}${miss.length ? `本拠地の対応が未登録: ${miss.map(esc).join('、')}。` : ''}相手と本拠地の対応は公開情報によります。</div>`;
  }
  // 曜日・時間帯別。昼と夜は、開始時刻が 17 時より前か、17 時以降かで分ける (イベント日は開始時刻が無いので、曜日区分だけ)
  function condSlot(cb, K, what) {
    const v = V[cb.v], tot = K.tot, games = cbGames(cb), hm = t => `${Math.floor(t)}:${String(Math.round(t % 1 * 60)).padStart(2, '0')}`;
    const defs = cb.events ? [['平日', 0], ['土日祝', 1]].map(([n, h]) => ({ n, idx: K.gi.filter(i => (cls[i] !== 0) === !!h), gs: [] }))
      : [...[['平日の昼', 0, 0], ['平日の夜', 0, 1], ['土日祝の昼', 1, 0], ['土日祝の夜', 1, 1]].map(([n, h, nt]) => ({ n, gs: games.filter(g => g.kickoff && (cls[g.i] !== 0) === !!h && (koH(g) >= 17) === !!nt) })), { n: '開始時刻が不明', gs: games.filter(g => !g.kickoff) }].map(q => ({ ...q, idx: q.gs.map(g => g.i) }));
    const rows = defs.filter(q => q.idx.length), few = rows.some(q => q.idx.length < FEW);
    return `<div class="sec-title" style="margin-top:10px">曜日${cb.events ? '' : '・開始の時間帯'}別</div><table class="gp-tbl"><colgroup><col><col style="width:24px"><col style="width:40px"><col style="width:40px"><col style="width:34px"><col style="width:34px"><col style="width:42px"></colgroup>
      <tr><th>区分</th><th>${cb.events ? '日数' : '試合'}</th><th>入場者</th><th>来訪者</th><th>県外</th><th>鉄道</th><th>2 時間〜</th></tr>
      ${rows.map(q => { const ks = q.gs.map(koH).filter(x => x != null); return `<tr class="${q.idx.length < FEW ? 'ref' : ''}"><td title="${ks.length ? `開始 ${hm(Math.min(...ks))}〜${hm(Math.max(...ks))}` : ''}">${q.n}${q.idx.length < FEW ? '＊' : ''}${ks.length ? `<small>${hm(quant(ks, 0.5))} ほか</small>` : ''}</td><td>${q.idx.length}</td><td>${num(cb.events ? null : attOf(q.gs))}</td><td>${fmt(mean(q.idx.map(i => tot[i])))}</td><td>${pct(K.share(7, q.idx))}</td><td>${pct(K.share(2, q.idx))}</td><td>${pct(stayFrom(v, q.idx, 3))}</td></tr>`; }).join('')}</table>
      <div class="note" style="margin-top:2px">${cb.events ? `${what}は開始時刻が分からないので、曜日区分だけで分けています。` : '昼は 17 時より前に始まる試合、夜は 17 時以降に始まる試合。区分の横の時刻は、その区分でいちばんふつうの開始時刻（中央値）です。'}入場者は公式発表の平均、来訪者はデータの 1 日あたりの平均、県外・鉄道は来訪者に占める割合、「2 時間〜」は会場に 2 時間以上いた人の割合。${few ? `＊ は ${FEW} ${cb.events ? '日' : '試合'}未満で、参考です。` : ''}交通手段は不明が約 2 割あります。${cb.events ? '' : '区分ごとに相手やシーズンの時期もいっしょに変わるので、曜日や時間帯だけの効果とは言い切れません。'}</div>`;
  }
  // 試合ごとの推移。シーズンの切れ目は、そのクラブの試合 (会場を問わない) が 45 日以上あいたところ。イベント日は年で分ける
  function condSeason(cb, K, what) {
    const tot = K.tot, games = cbGames(cb), gOf = new Map(games.map(g => [g.i, g])), days = K.gi; if (!days.length) return '';
    const cuts = []; if (!cb.events) { const all = G.games.filter(g => g.club === cb.club.id && g.i != null).map(g => g.i).sort((a, b) => a - b); all.forEach((i, k) => { if (k && i - all[k - 1] > 45) cuts.push(i); }); }
    const sOf = i => cb.events ? dateOf(i).getFullYear() : cuts.filter(c => c <= i).length, segs = []; days.forEach((i, k) => { const s = sOf(i); if (!segs.length || segs[segs.length - 1].s !== s) segs.push({ s, k0: k, idx: [] }); segs[segs.length - 1].idx.push(i); });
    for (const q of segs) { const cnt = new Map(); for (const i of q.idx) { const t = /20\d\d(?:-\d\d)?/.exec(gOf.get(i)?.competition ?? '')?.[0]; if (t) cnt.set(t, (cnt.get(t) || 0) + 1); } q.n = cb.events ? `${q.s} 年` : ([...cnt].sort((a, b) => b[1] - a[1])[0]?.[0] ?? iso(q.idx[0]).slice(0, 4)); q.gs = q.idx.map(i => gOf.get(i)).filter(Boolean); }
    const W = 320, L = 28, H = 112, y0 = 96, yh = 78, sw = (W - L - 2) / days.length, bw = Math.max(1, Math.min(12, sw - 1)), X = k => L + (k + 0.5) * sw, atts = games.filter(g => g.attendance > 0 && !cb.events), mx = Math.max(1, ...days.map(i => tot[i]), ...atts.map(g => g.attendance)), Y = x => y0 - x / mx * yh, kOf = new Map(days.map((i, k) => [i, k]));
    let svg = [0, 0.5, 1].map(t => `<line x1="${L}" x2="${W}" y1="${Y(mx * t)}" y2="${Y(mx * t)}" stroke="rgba(120,180,255,0.14)"/><text x="${L - 3}" y="${Y(mx * t) + 3}" font-size="7.5" fill="#7d93b5" text-anchor="end">${fmt(mx * t)}</text>`).join(''), lastM = -99, lastX = -99;
    segs.forEach((q, n) => { const x = L + q.k0 * sw; if (n) svg += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="10" y2="${y0}" stroke="#00e5ff" stroke-dasharray="2 2" stroke-width="0.8"/>`; if (q.idx.length * sw > 26) svg += `<text x="${(x + 2).toFixed(1)}" y="8" font-size="7.5" fill="#9fdcf0">${esc(q.n)}</text>`; });
    days.forEach((i, k) => { const g = gOf.get(i), m = dateOf(i).getFullYear() * 12 + dateOf(i).getMonth(); svg += `<rect x="${(X(k) - bw / 2).toFixed(1)}" y="${Y(tot[i]).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y0 - Y(tot[i])).toFixed(1)}" fill="${cls[i] === 0 ? '#4da3ff' : '#ffb347'}" data-i="${i}"><title>${dlabel(i)}${g?.opponent ? ' vs ' + esc(g.opponent) : ''} データ ${fmt(tot[i])} 人${g?.attendance ? '／入場 ' + fmt(g.attendance) + ' 人' : ''}</title></rect>`;
      if (m !== lastM && X(k) - lastX >= 17) { svg += `<text x="${X(k).toFixed(1)}" y="${H - 6}" font-size="6.5" fill="#6d7f9d" text-anchor="middle">${m % 12 + 1}月</text>`; lastX = X(k); } lastM = m; });
    for (const q of segs) { const pts = q.gs.filter(g => g.attendance > 0 && !cb.events).map(g => [X(kOf.get(g.i)), Y(g.attendance), g]); if (pts.length > 1) svg += `<polyline fill="none" stroke="#eaf4ff" stroke-opacity="0.55" stroke-width="0.8" points="${pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')}"/>`; svg += pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="1.5" fill="#fff" pointer-events="none"/>`).join(''); }
    return `<div class="sec-title" style="margin-top:10px">${what}ごとの推移（左から日付順）</div><svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block" class="gp-cal">${svg}</svg>
      <div class="legend"><span><i style="background:#4da3ff"></i>平日</span><span><i style="background:#ffb347"></i>土日祝</span>${atts.length ? '<span><i style="background:#fff;border-radius:50%"></i>公式の入場者数</span>' : ''}<span><i style="background:#00e5ff;width:2px"></i>${cb.events ? '年の切れ目' : 'シーズンの切れ目'}</span></div>
      <table class="gp-tbl"><colgroup><col><col style="width:28px"><col style="width:44px"><col style="width:44px"><col style="width:38px"><col style="width:38px"></colgroup><tr><th>${cb.events ? '年' : 'シーズン'}</th><th>${cb.events ? '日数' : '試合'}</th><th>入場者</th><th>来訪者</th><th>県外</th><th>鉄道</th></tr>
      ${segs.map(q => `<tr class="${q.idx.length < FEW ? 'ref' : ''}"><td>${esc(q.n)}${q.idx.length < FEW ? '＊' : ''}<small>${dateOf(q.idx[0]).getMonth() + 1}〜${dateOf(q.idx[q.idx.length - 1]).getMonth() + 1} 月</small></td><td>${q.idx.length}</td><td>${num(cb.events ? null : attOf(q.gs))}</td><td>${fmt(mean(q.idx.map(i => tot[i])))}</td><td>${pct(K.share(7, q.idx))}</td><td>${pct(K.share(2, q.idx))}</td></tr>`).join('')}</table>
      <div class="note" style="margin-top:2px">棒はデータの来訪者数（その日の会場のメッシュの合計）${atts.length ? '、白い点と線は公式の入場者数で、同じ目盛です' : ''}。横は日付の間隔ではなく、${cb.events ? 'イベント日' : '試合'}を 1 つずつ等間隔に並べています。${cb.events ? '' : 'シーズンは、このクラブの試合が 45 日以上あいたところで区切り、名前は大会名の年から取っています。データの期間の端にかかるシーズンは、その一部だけです。'}来訪者は「その市町の外に住む人」の拡大推計なので、入場者数と水準は一致しません。上がり下がりの形を見比べてください。棒を押すと、その日の地図になります。${segs.some(q => q.idx.length < FEW) ? `＊ は ${FEW} ${cb.events ? '日' : '試合'}未満で、参考です。` : ''}</div>`;
  }
  // 勝敗別。勝った試合と負けた試合で、会場での滞在の長さと、試合後に会場周辺にいた人数に差があるか。差は「平均の差 ÷ 標準誤差」で見て、2 に届かなければ試合ごとのばらつきの範囲とする
  function condResult(cb, K) {
    if (cb.events) return ''; const v = V[cb.v], tot = K.tot, games = cbGames(cb), gw = games.filter(g => resOf(g) === 'W'), gl = games.filter(g => resOf(g) === 'L'), nd = games.filter(g => resOf(g) === 'D').length; if (!gw.length || !gl.length) return '';
    // 会場周辺 = 会場から 1 km 以内の中心部メッシュ (会場のメッシュを除く)。時間帯別は、このエリアの主な会場の試合日だけデータがある
    const near = HD && cb.v === (Cd.venue ?? MAINV) ? Cd.codes.map((c, ci) => { const [x, y] = toLocal(...meshLL(c)); return Math.hypot(x - v.xy[0], y - v.xy[1]) < 1000 && !v.meshes.includes(c) ? ci : -1; }).filter(ci => ci >= 0) : null;
    // 試合後 2 時間 (開始の 2 時間後から) に周辺にいた人。同じ曜日区分・同じ時間帯のふだんの平均を引き、その日の会場の来訪者に対する割合にする
    const after = g => { const k = HD.idx.get(g.i), t = koH(g); if (k === undefined || t == null) return null; const h0 = Math.floor(t + 2); let s = 0; for (const m of near) for (let h = h0; h <= Math.min(23, h0 + 1); h++) s += HD.data[(m * HD.days.length + k) * 24 + h] - cHour[(m * 3 + cls[g.i]) * 24 + h]; return s / Math.max(1, tot[g.i]); };
    const defs = [['2 時間以上の滞在', g => stayFrom(v, [g.i], 3)], ['3 時間以上の滞在', g => stayFrom(v, [g.i], 4)], ...(near?.length ? [['試合後 2 時間に周辺にいた人', after]] : [])], p1 = x => (x * 100).toFixed(1);
    const rows = defs.map(([n, get]) => { const a = gw.map(get).filter(x => x != null), b = gl.map(get).filter(x => x != null), ma = mean(a), mb = mean(b), sa = sdOf(a), sb = sdOf(b), se = Math.sqrt(sa * sa / Math.max(1, a.length) + sb * sb / Math.max(1, b.length)), d = ma - mb, few = Math.min(a.length, b.length) < FEW;
      return { n, a, b, ma, mb, sa, sb, d, verdict: few ? ['差は試合ごとのばらつきの範囲＊', '#8ea2c2'] : Math.abs(d) < 2 * se || !(se > 0) ? ['差は試合ごとのばらつきの範囲', '#8ea2c2'] : d > 0 ? ['勝った試合のほうが高い', '#6fdc7a'] : ['負けた試合のほうが高い', '#ffb347'] }; });
    const mix = gs => `平日 ${gs.filter(g => cls[g.i] === 0).length}・土日祝 ${gs.filter(g => cls[g.i] !== 0).length}`;
    return `<div class="sec-title" style="margin-top:10px">勝敗別（勝ち ${gw.length}・負け ${gl.length}${nd ? `・引き分け ${nd}` : ''} 試合）</div><table class="gp-tbl"><colgroup><col><col style="width:62px"><col style="width:62px"><col style="width:40px"><col style="width:76px"></colgroup>
      <tr><th>指標</th><th>勝ち</th><th>負け</th><th>差</th><th class="l">判定</th></tr>
      ${rows.map(r => `<tr><td class="wrap">${r.n}</td><td>${p1(r.ma)}<small>±${p1(r.sa)}%</small></td><td>${p1(r.mb)}<small>±${p1(r.sb)}%</small></td><td>${r.d >= 0 ? '+' : '−'}${p1(Math.abs(r.d))}</td><td class="wrap l" style="color:${r.verdict[1]}">${r.verdict[0]}</td></tr>`).join('')}</table>
      <div class="note" style="margin-top:2px">値は試合ごとの割合の平均 ± 標準偏差、差はポイント。滞在は、会場のメッシュにいた時間の階級別の割合です。${near?.length ? `「試合後 2 時間に周辺にいた人」は、開始の 2 時間後から 2 時間のあいだに、会場から 1 km 以内のメッシュ（${near.length} 個。会場のメッシュを除く）にいた人数から、同じ曜日区分・同じ時間帯のふだんの平均を引き、その日の会場の来訪者数で割った値。試合のあとに周辺へ流れた人の目安で、会場から出た人をそのまま追ったものではありません。同じ人が複数のメッシュに現れるので、延べの値です。` : '試合後に周辺にいた人数は、時間帯別のデータがその会場のエリア版にしか無いので、ここでは出していません。'}判定は、勝ちと負けの平均の差が、試合ごとのばらつきから見込まれる幅（標準誤差の 2 倍）を超えるかどうか。勝ちか負けのどちらかが ${FEW} 試合未満のとき（＊）は、差の大きさにかかわらず、ばらつきの範囲として扱います。勝敗は開始時刻や曜日とも重なるので（勝ち: ${mix(gw)}、負け: ${mix(gl)}）、差が出ても勝敗だけの効果とは限りません。</div>`;
  }
  // 宿泊費の目安: 宿泊費の合計 (フィールド 23。提供データの値が、すでに人数ぶんの合計になっている) の、試合日 1 日あたりと比較日との差。金額は提供データの推計値
  function condLodg(cb, K, what) {
    const E = K.c(23), n9 = K.sumOver(9, K.gi), per = n9 > 0 ? K.sumOver(23, K.gi) / n9 : 0, man = x => Math.abs(x) >= 1e6 ? fmt(x / 1e4) : f1(x / 1e4);
    return `<div class="sec-title" style="margin-top:10px">宿泊消費の目安（推計）</div><div class="an-kpis">${kpi(what + 'の宿泊費', man(E.g), '万円/日', `推計・${K.gi.length} 日の平均`)}${kpi('比較日', man(E.b), '万円/日', '同じ曜日区分・同じ月')}${kpi('差', (E.g >= E.b ? '+' : '−') + man(Math.abs(E.g - E.b)), '万円', E.b > 0 ? `${(E.g / E.b).toFixed(1)} 倍` : '')}</div>
      <div class="note" style="margin-top:2px">会場の来訪者のうち有料の宿に泊まった人（${what} ${fmt(n9 / Math.max(1, K.gi.length))} 人/日）の宿泊費を足した推計です（1 人あたり 約 ${fmt(per)} 円）。${per > 5e4 ? '1 人あたりの値が 1 泊の宿泊費としては大きく出ています。提供データの宿泊費が何の金額か（1 人 1 泊か、旅行全体か、人数を掛ける前か後か）は確認できていないので、金額の水準は参考にとどめ、比較日に対する倍率を見てください。' : ''}提供データの宿泊費の推計値（行ごとに、拡大推計の人数ぶんを合計した金額）を足したもので、実際の売上ではありません。拡大推計の水準は大きめなので、金額そのものより、${what}と比較日の差や、クラブ・会場どうしの比較に使ってください。宿泊地は宇都宮市とは限らず（概要の「宿泊地」を参照）、試合のための宿泊かどうかも分かりません。飲食や交通などの消費は入っていません。</div>`;
  }
  function clubCond(cb) {
    const K = clubCalc(cb), what = cb.events ? 'イベント日' : '試合日';
    return `<div class="note" style="margin-top:5px">${esc(cb.club.n)} ／ ${esc(V[cb.v].n)}の${what}（${K.gi.length} 日）を、条件ごとに分けて見ます。来訪者は「その市町の外に住む人」の拡大推計で、入場者数そのものではありません。試合数の少ない区分は参考です。</div>
      ${cb.events ? `<div class="note" style="color:#ffb347">この組み合わせはイベント日で代用しているので、対戦相手別と勝敗別はありません。</div>` : ''}${condOpp(cb, K)}${condSlot(cb, K, what)}${condSeason(cb, K, what)}${condResult(cb, K)}${condLodg(cb, K, what)}`;
  }
  // クラブ比較: クラブ × 会場を列に並べる。行ごとに、いちばん大きい値を 1 とした薄い棒を付ける
  function clubCmp(cur) {
    const cols = combos.map(cb => { const K = clubCalc(cb), v = V[cb.v], { gi, bAll, T } = K, sp = v.org, set = new Set(gi), a = new Float64Array(sp.cities.length), dm = new Float64Array(16); for (let k = 0; k < sp.d.length; k++) if (set.has(sp.d[k])) a[sp.j[k]] += sp.w[k]; for (const i of gi) for (let k = 0; k < 16; k++) if (k % 8 !== 7) dm[k] += v.demo[i * 16 + k];
      const tc = a.indexOf(Math.max(...a)), td = dm.indexOf(Math.max(...dm)), n = Math.max(1, gi.length);
      return { cb, n: gi.length, att: cb.events ? null : attOf(cbGames(cb)), g: T.g, b: T.b, ratio: T.b > 0 ? T.g / T.b : null, out: K.share(7, gi), inn: K.share(6, gi), rail: K.share(2, gi), car: K.share(1, gi), lodg: K.sumOver(9, gi) / n, stay: stayFrom(v, gi, 3), city: a[tc] > 0 ? cityName(sp.cities[tc]) : '—', demo: dm[td] > 0 ? `${['10', '20', '30', '40', '50', '60', '70'][td % 8]} 代${td < 8 ? '女性' : '男性'}` : '—', yen: K.sumOver(23, gi) / n }; });
    const short = cb => [cb.club.n.replace(/^宇都宮|^栃木(?=ホンダ)/, ''), V[cb.v].n.replace(/宇都宮$|とちぎ$|^栃木県|栃木$/, '')], p0 = x => pct(x), man = x => Math.abs(x) >= 1e6 ? fmt(x / 1e4) : f1(x / 1e4);
    const ROWS = [['試合数', '', c => c.n, (x, c) => `${x}${c.cb.events ? ' 日' : ''}${x < 12 ? '＊' : ''}`], ['公式の入場者', '人（平均）', c => c.att, fmt], ['来訪者', '試合日・人/日', c => c.g, fmt], ['来訪者', '比較日・人/日', c => c.b, fmt], ['倍率', '試合日 ÷ 比較日', c => c.ratio, x => x.toFixed(1) + ' 倍'], ['県外から', '', c => c.out, p0], ['県内の他市町', '', c => c.inn, p0], ['鉄道で来た人', '', c => c.rail, p0], ['車で来た人', '', c => c.car, p0],
      ['宿泊（有料）', '人/日', c => c.lodg, fmt], ['2 時間以上', '滞在した人', c => c.stay, p0], ['最多の居住地', '市区町村', c => c.city], ['最多の層', '年代・性別', c => c.demo], ['宿泊費の推計', '万円/日', c => c.yen, man]];
    return `<div class="note" style="margin-top:5px">クラブ × 会場を横に並べます。値は、それぞれの試合日（イベント日）の 1 日あたりの平均です。列見出しを押すと、そのクラブ × 会場の概要に切り替わります。</div>
      <table class="gp-tbl gp-cmp"><colgroup><col style="width:${cols.length > 4 ? 66 : 92}px">${cols.map(() => '<col>').join('')}</colgroup><tr><th></th>${cols.map(c => { const [a, b] = short(c.cb); return `<th data-combo="${c.cb.key}" class="${c.cb.key === cur.key ? 'cur' : ''}" title="${esc(c.cb.label)}"><b>${esc(a)}</b>${esc(b)}${c.cb.events ? '<i>（イベント日）</i>' : ''}</th>`; }).join('')}</tr>
      ${ROWS.map(([n, u, get, f]) => { const xs = cols.map(get), mx = f ? Math.max(1e-9, ...xs.filter(x => x != null)) : 0; return `<tr><td>${n}${u ? `<small>${u}</small>` : ''}</td>${cols.map((c, k) => { const x = xs[k], cc = c.cb.key === cur.key ? ' cur' : ''; return !f ? `<td class="wrap${cc}" style="text-align:center">${esc(x)}</td>` : x == null ? `<td class="${cc}">—</td>` : `<td class="${cc}" style="background:linear-gradient(90deg, rgba(255,179,71,${(0.1 + 0.16 * Math.max(0, x / mx)).toFixed(2)}) ${Math.max(0, x / mx * 100).toFixed(0)}%, transparent 0)">${f(x, c)}</td>`; }).join('')}</tr>`; }).join('')}</table>
      <div class="note" style="margin-top:3px">薄い棒は、行の中でいちばん大きい列を 1 とした長さです。比較日は、試合日と同じ曜日区分・同じ月で、その会場に試合もイベントも無い日。倍率は 試合日 ÷ 比較日。来訪者は「その市町の外に住む人」が会場のメッシュに滞在した数の拡大推計で、入場者数そのものではありません。会場ごとにメッシュの数（${[...new Set(cols.map(c => c.cb.v))].map(k => `${short({ club: { n: '' }, v: k })[1]} ${V[k].meshes.length}`).join('、')}）やまわりの施設が違うので、人数は列どうしでそのまま比べず、割合と倍率を中心に見てください。＊ は 12 試合未満で、参考です。${cols.some(c => c.cb.events) ? '「（イベント日）」の列は、期間内にそのクラブの試合が無いため、会場の来訪者が大きく増えた日と、同じ会場のほかの試合日で代用しています。公式の入場者数は出しません。' : ''}居住地は、試合日の来訪者の居住地（データにある上位の市区町村）のうちの最多、年代・性別は不明を除いた最多です。宿泊費は提供データの推計値 × 人数で、実際の売上ではありません。金額の定義は確認できていないので、列どうしの大小を見るのに使ってください。交通手段は不明が約 2 割あります。</div>`;
  }
  // 周遊: 試合日に、会場と同じ日に訪れた場所
  function odCalc(cb) {
    const v = V[cb.v], gi = gameIdx(cb), set = new Set(gi), od = v.od, zs = zones.map(z => ({ z, set: new Set(z.cm), g: 0, per: new Map() })), byMesh = new Float64Array(NC); let core = 0;
    for (let k = 0; k < od.cd.length; k++) { const d = od.cd[k]; if (!set.has(d)) continue; const m = od.cm[k], w = od.cw[k]; byMesh[m] += w; core += w; for (const q of zs) if (q.set.has(m)) { q.g += w; q.per.set(d, (q.per.get(d) || 0) + w); } }
    const basis = od.basis === 'games' || cb.events, wide = od.wide.map(([c, gs, gp, bs, bp]) => ({ c, g: gs / Math.max(1, od.nGame), b: bs / Math.max(1, od.nBase), pp: gp / Math.max(1, od.nGame) })).sort((a, b) => b.g - a.g);
    return { v, gi, zs, byMesh, wide, basis, visit: mean(gi.map(i => fld(cb.v, 0)[i])) };
  }
  // 県内周遊: 会場と同じ日 (または前後の日) に訪れた市町、宿泊地
  function odPref(cb, O, what) {
    const v = O.v, rows = v.od.city || []; if (!rows.length || !PF) return ''; const vc = String(v.city ?? '09201'), by = new Map(rows.map(r => [r[0], r])), m = S.odm;
    const val = c => { const r = by.get(c); if (!r) return 0; return m === 'same' ? r[1] : m === 'pp' ? r[2] : r[3] > 0.2 ? r[1] / r[3] : 0; }, list = rows.filter(r => r[0] !== vc).map(r => ({ c: r[0], g: r[1], pp: r[2], b: r[3], bp: r[4] })).sort((a, b) => b.g - a.g), own = by.get(vc);
    const accL = (() => { const set = new Set(O.gi), a = new Map(); const sp = v.lodg; for (let k = 0; k < sp.d.length; k++) if (set.has(sp.d[k])) { const c = sp.cities[sp.j[k]]; a.set(c, (a.get(c) || 0) + sp.w[k]); } return a; })(), n = O.gi.length || 1, lmax = Math.max(1e-6, ...[...accL].filter(([c]) => c.startsWith('09')).map(q => q[1]));
    const dots = [...accL].filter(([c, w]) => c.startsWith('09') && G.cities[c] && w > 0).map(([c, w]) => ({ lat: G.cities[c][1], lon: G.cities[c][2], r: 1.5 + 7 * Math.sqrt(w / lmax), c: '#00e5ff' }));
    return `<div class="sec-title" style="margin-top:10px">県内のどの市町へ回ったか</div>${seg('gp-odm', m, [['same', '同じ日'], ['pp', '前後の日'], ['ratio', '試合日 ÷ ふだん']])}
      ${prefMap(val, { skip: m === 'ratio' ? null : vc, star: [v.lat, v.lon], div: m === 'ratio', max: m === 'ratio' ? Math.max(2, quant(list.map(q => q.b > 0.2 ? q.g / q.b : 0), 0.9)) : undefined, dots })}
      <div class="legend"><span><i style="background:${m === 'ratio' ? '#b2182b' : '#f0f921'}"></i>${m === 'ratio' ? 'ふだんより多い' : '多い'}</span><span><i style="background:${m === 'ratio' ? '#2166ac' : '#5c01a6'}"></i>${m === 'ratio' ? 'ふだんより少ない' : '少ない'}</span><span><i style="background:#00e5ff;border-radius:50%"></i>宿泊地（有料の宿・丸の大きさ = 人数）</span></div>
      <table class="p-table" style="margin-top:4px"><tr><th style="text-align:left">市町</th><th>${what}・同じ日</th><th>ふだん</th><th>倍率</th><th>前後の日</th></tr>
      ${list.slice(0, 12).map(q => `<tr><td>${esc(cityName(q.c))}</td><td>${f1(q.g)}</td><td>${f1(q.b)}</td><td>${q.b > 0.2 ? (q.g / q.b).toFixed(1) + ' 倍' : '—'}</td><td>${f1(q.pp)}</td></tr>`).join('')}</table>
      <div class="note" style="margin-top:2px">${esc(v.n)}の来訪者が、同じ日（または前日・翌日）に滞在した県内の市町。人/日で、${what}は ${esc(v.n)}で試合のあった日の平均です。${own ? `会場のある${esc(cityName(vc))}の中は ${fmt(own[1])} 人/日（地図では灰色）。` : ''}250 m メッシュ同士の組み合わせを市町ごとに足しているので、同じ人が複数のメッシュを訪れると重ねて数えます。少人数の組み合わせはデータに現れません。来訪者の住む市町がそのまま含まれている可能性があり（周遊データの定義は未確認）、「回った先」と「帰った先」は分けられません。水色の丸は、${what}の来訪者のうち有料の宿に泊まった人の宿泊地です。</div>`;
  }
  function odTab() {
    const cb = combo(); if (!cb) return ''; const O = odCalc(cb), top = O.wide.slice(0, 14), mx = top[0]?.g || 1, n = O.gi.length || 1, what = cb.events ? 'イベント日' : '試合日';
    drawArcs(S.arcs && S.on ? top.slice(0, 14).map(q => { const w = wIdx.get(q.c), xy = w !== undefined ? wXY[w] : toLocal(...meshLL(q.c)); return { x: xy[0], y: xy[1], w: q.g / mx, color: q.g > q.b * 3 ? '#ff6f91' : '#9a7bff' }; }) : null);
    return `<select id="gp-combo" class="p-select" style="width:100%">${combos.map(c => `<option value="${c.key}" ${c.key === S.combo ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select>
      <label class="row"><input type="checkbox" id="gp-arcs" ${S.arcs ? 'checked' : ''} /><span class="chip" style="background:#ff6f91"></span>地図に弧で表示（上位 14 か所。広域にすると全体が見えます）</label>
      <div class="sec-title" style="margin-top:6px">${what}に、会場と同じ日に訪れた場所（1 日あたり）</div><div class="gp-bars">${top.map(q => barRow(shortName(q.c), q.g, q.b, mx, fmt(q.g), fmt(q.b), `${placeName(q.c)}: ${what} ${f1(q.g)} 人/日、それ以外の日 ${f1(q.b)} 人/日、前後の日 ${f1(q.pp)} 人/日`)).join('')}</div>
      <div class="note" style="margin-top:2px">橙 = ${what}の 1 日あたり、青 = それ以外の日の 1 日あたり（会場と両方を訪れた人）。桃色の弧は${what}に 3 倍以上になる場所。駅や駐車場のように行き帰りで通る場所も含まれます。</div>
      ${odPref(cb, O, what)}
      <div class="sec-title" style="margin-top:8px">3D の範囲のエリア別（${what} 1 日あたり・会場来訪者に対する割合）</div><table class="p-table"><tr><th style="text-align:left">エリア</th><th>人/日</th><th>割合</th></tr>
        ${O.zs.filter(q => q.z.cm.length).sort((a, b) => b.g - a.g).map(q => `<tr><td>${esc(q.z.n)}</td><td>${f1(q.g / n)}</td><td>${pct(q.g / n / Math.max(1, O.visit))}</td></tr>`).join('')}</table>
      <div class="note" style="margin-top:2px">会場の来訪者は${what}の平均 約 ${fmt(O.visit)} 人。エリアは 250 m メッシュをまとめたもので、同じ人が複数のメッシュを訪れると重ねて数えます。少人数の組み合わせはデータに現れないため、実際より少なめに出ます。</div>`;
  }
  // 施策: 西口商店街 周遊キャンペーンの基準値
  function campCalc() {
    const cp = site.campaign, cb = combos.find(c => c.club.id === cp.club && c.v === 'brex') ?? combos[0], O = odCalc(cb), west = O.zs.filter(q => q.z.g === cp.to), gi = O.gi, tot = fld(cb.v, 0);
    // 西口の立ち寄り: 同じ人が複数のメッシュに出るので、合計 (延べ) は重ねて数えている。重ねない人数の下限として、その日いちばん多いメッシュの値 (w) を使う
    const wm = [...new Set(west.flatMap(q => q.z.cm))], wset = new Set(wm), gset = new Set(gi), mxDay = new Map(), sumDay = new Map(), od = O.v.od;
    const zoneDay = new Map(west.map(q => [q.z.id, new Map()])), zoneOfM = new Map(); west.forEach(q => q.z.cm.forEach(m => zoneOfM.set(m, q.z.id)));
    for (let k = 0; k < od.cd.length; k++) { const d = od.cd[k]; if (!wset.has(od.cm[k])) continue; const w = od.cw[k]; sumDay.set(d, (sumDay.get(d) || 0) + w); if (w > (mxDay.get(d) || 0)) mxDay.set(d, w); const zd = zoneDay.get(zoneOfM.get(od.cm[k])); zd.set(d, (zd.get(d) || 0) + w); }
    const stat = i => ({ i, w: mxDay.get(i) || 0, s: sumDay.get(i) || 0, a: tot[i] }), per = gi.map(stat), rate = per.map(p => p.w / Math.max(1, p.a));
    const wsum = i => wm.reduce((s2, m) => s2 + cDaily[m * N + i], 0), groups = baseDays(gi, cb.v), areaCmp = cmp(wsum, gi, groups);
    const hour = (k, g) => { const o = new Float32Array(24); for (const m of wm) for (let h = 0; h < 24; h++) o[h] += cHG[((m * 2 + k) * 2 + g) * 24 + h]; return o; };
    return { cp, cb, O, west, gi, per, rate, wm, areaCmp, hour, stat, zoneDay, wsum };
  }
  // 効果測定: 実施日を、それ以外の同じ区分 (平日 / 土日祝) の試合日とくらべる
  let shops = []; try { shops = JSON.parse(localStorage.getItem('tg-shops') || '[]'); } catch (e) { shops = []; }
  const shopG = new THREE.Group(); shopG.name = 'gps-shops'; scene.add(shopG);
  function drawShops() { for (const o of [...shopG.children]) { shopG.remove(o); o.material.map?.dispose(); o.material.dispose(); } if (!S.on || S.tab !== 'camp') return;
    for (const sh of shops) { const [x, y] = toLocal(sh.lat, sh.lon); if (!inBox(x, y)) continue; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#ff4fa3'; g.beginPath(); g.arc(32, 26, 18, 0, 6.3); g.fill(); g.beginPath(); g.moveTo(20, 38); g.lineTo(32, 62); g.lineTo(44, 38); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 26, 7, 0, 6.3); g.fill();
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, fog: false })); sp.center.set(0.5, 0); sp.position.set(x, Math.max(0, terrainSampler(x, y)) + 14, -y); sp.scale.setScalar(34); sp.renderOrder = 55; shopG.add(sp); } }
  function parseShops(text) { const out = []; for (const ln of text.split(/\r?\n/)) { const c = ln.split(/[,\t]/).map(x => x.trim().replace(/^"|"$/g, '')); const nums = c.map(Number), k = nums.findIndex((x, i) => x > 20 && x < 46 && nums[i + 1] > 122 && nums[i + 1] < 154), k2 = nums.findIndex((x, i) => x > 122 && x < 154 && nums[i + 1] > 20 && nums[i + 1] < 46);
      if (k >= 0) out.push({ n: c[0] && Number.isNaN(nums[0]) ? c[0] : `店舗 ${out.length + 1}`, lat: nums[k], lon: nums[k + 1] }); else if (k2 >= 0) out.push({ n: c[0] && Number.isNaN(nums[0]) ? c[0] : `店舗 ${out.length + 1}`, lat: nums[k2 + 1], lon: nums[k2] }); } return out; }
  function campMeasure(C) {
    const { cp, per, gi, west } = C, inRange = cp.dates.map(d => Math.round((new Date(d + 'T00:00:00') - D0) / 864e5)).filter(i => i >= 0 && i < N), trial = !inRange.length && S.trial, days = inRange.length ? inRange : trial ? gi.slice(-3) : [];
    const head = `<div class="sec-title" style="margin-top:10px">効果測定（実施日 と ほかの試合日）</div>`;
    if (!days.length) return head + `<div class="note" style="margin-top:0">実施日（${cp.dates.join('、')}）は、いまのデータの期間（〜${iso(N - 1)}）の外です。実施月のデータを同じ形式で足して集計し直すと、ここに実施日と基準の差が自動で出ます（手順は README）。</div><label class="row"><input type="checkbox" id="gp-trial" /><span>過去の試合日で、表示を試す（直近 3 試合を実施日に見立てる）</span></label>`;
    const dset = new Set(days), rOf = p => p.w / Math.max(1, p.a), sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
    const rows = days.map(i => { const p = C.stat(i), wk = cls[i] === 0, base = per.filter(q => !dset.has(q.i) && (cls[q.i] === 0) === wk), br = base.map(rOf), mu = mean(br), sg = sd(br) || 1e-9, r = rOf(p), z = (r - mu) / sg; return { i, p, wk, base, mu, sg, r, z, exp: p.a * mu, pctl: br.filter(x => x <= r).length / Math.max(1, br.length) }; });
    const verdict = z => z >= 2 ? ['はっきり上回る', '#6fdc7a'] : z >= 1 ? ['上回る', '#b6e36a'] : z > -1 ? ['ふだんの幅の中', '#8ea2c2'] : ['下回る', '#ff8a70'], tw = rows.reduce((a, q) => a + q.p.w, 0), te = rows.reduce((a, q) => a + q.exp, 0);
    // エリア別と時間帯別
    const zrows = west.map(q => { const zd = C.zoneDay.get(q.z.id), d = mean(days.map(i => zd.get(i) || 0)), bset = new Set(rows.flatMap(r => r.base.map(b => b.i))), b = mean([...bset].map(i => zd.get(i) || 0)); return { n: q.z.n, d, b }; }), zmx = Math.max(1e-6, ...zrows.flatMap(q => [q.d, q.b]));
    const hourOf = idx => { const o = new Float32Array(24); if (!HD) return o; let n = 0; for (const i of idx) { const k = HD.idx.get(i); if (k === undefined) continue; n++; for (const m of C.wm) for (let h = 0; h < 24; h++) o[h] += HD.data[(m * HD.days.length + k) * 24 + h]; } return o.map(x => x / Math.max(1, n)); };
    const baseAll = [...new Set(rows.flatMap(r => r.base.map(b => b.i)))], hd = hourOf(days), hb = hourOf(baseAll);
    return head + `${trial ? '<div class="note" style="margin-top:0;color:#ffb347">表示の試行です。直近 3 試合を実施日に見立てています（実際の実施日ではありません）。</div><label class="row"><input type="checkbox" id="gp-trial" checked /><span>過去の試合日で、表示を試す</span></label>' : ''}
      <div class="an-kpis">${kpi('実施日の立ち寄り', fmt(tw), '人', `${rows.length} 日の合計・少なくとも`)}${kpi('基準どおりなら', fmt(te), '人', 'ほかの試合日の率 × 来場者')}${kpi('差', (tw >= te ? '+' : '−') + fmt(Math.abs(tw - te)), '人', `${((tw / Math.max(1, te) - 1) * 100).toFixed(0)}%`)}</div>
      <table class="p-table an-click"><tr><th style="text-align:left">実施日</th><th>アリーナ</th><th>西口にも</th><th>率</th><th>基準</th><th style="text-align:left">判定</th></tr>
      ${rows.map(q => { const [t, c] = verdict(q.z); return `<tr data-i="${q.i}"><td>${dlabel(q.i).slice(5)}</td><td>${fmt(q.p.a)}</td><td>${fmt(q.p.w)}</td><td>${(q.r * 100).toFixed(1)}%</td><td>${(q.mu * 100).toFixed(1)}±${(q.sg * 100).toFixed(1)}%</td><td style="color:${c};text-align:left">${t}</td></tr>`; }).join('')}</table>
      <div class="note" style="margin-top:2px">基準は、実施日を除いた同じ区分（平日 / 土日祝）のアリーナ開催日の立ち寄り率の平均 ± 標準偏差。「上回る」は平均 + 標準偏差 1 つ分以上、「はっきり上回る」は 2 つ分以上です。3 日だけの比較なので、1 つ分に届かない差は試合ごとのばらつきと区別できません。</div>
      <div class="sec-title" style="margin-top:6px">立ち寄り先のエリア（橙 = 実施日、青 = 基準・1 試合あたり）</div><div class="gp-bars">${zrows.map(q => barRow(q.n, q.d, q.b, zmx, f1(q.d), f1(q.b))).join('')}</div>
      ${HD ? `<div class="sec-title" style="margin-top:6px">西口エリアにいた時間帯（実施日と基準）</div>${lineHTML([{ n: '実施日', c: '#ffb347', v: hd }, { n: '基準（ほかの試合日）', c: '#8ea2c2', v: hb, dash: true }])}` : ''}`;
  }
  function shopsHTML(C) {
    const n = C.gi.length || 1, rows = shops.map(sh => { const code = meshOf(sh.lat, sh.lon), ci = Cd.codes.indexOf(code); return { ...sh, code, ci, co: ci >= 0 ? C.O.byMesh[ci] / n : null, vis: ci >= 0 ? mean(C.gi.map(i => cDaily[ci * N + i])) : null }; });
    return `<div class="sec-title" style="margin-top:10px">協力店舗の位置を重ねる</div><div class="btn-row" style="margin:2px 0"><label class="gp-file">CSV を読み込む<input type="file" id="gp-shops" accept=".csv,.txt,.tsv" style="display:none" /></label>${shops.length ? '<button id="gp-shops-clear">消す</button>' : ''}</div>
      ${shops.length ? `<div class="gp-scroll" style="max-height:150px"><table class="p-table"><tr><th style="text-align:left">店舗（${shops.length}）</th><th>メッシュの来訪者</th><th>アリーナからも</th></tr>${rows.map(q => `<tr><td>${esc(q.n)}</td><td>${q.vis == null ? '範囲外' : fmt(q.vis)}</td><td>${q.co == null ? '—' : f1(q.co)}</td></tr>`).join('')}</table></div>` : ''}
      <div class="note" style="margin-top:0">1 行に「店名, 緯度, 経度」の CSV を読み込むと、地図に桃色のピンで出し、その店のある 250 m メッシュの試合日の来訪者数（人/日）と、アリーナにも滞在した人数（1 試合あたり）を並べます。店舗ごとの来店者数ではなく、メッシュ単位の値です。読み込んだ内容は、このブラウザの中だけに保存します。</div>`;
  }
  function campTab() {
    const C = campCalc(), { cp, per, rate, west, gi } = C, n = gi.length || 1, wk = per.filter(p => cls[p.i] === 0), hol = per.filter(p => cls[p.i] !== 0), r = a => mean(a.map(p => p.w / Math.max(1, p.a))), mx = Math.max(1e-6, ...rate);
    const W = 320, bw = (W - 30) / per.length, tgt = S.rate / 100, baseRate = mean(rate), arena = mean(per.map(p => p.a));
    const dates = cp.dates.map(d => { const dt = new Date(d + 'T00:00:00'), c = dt.getDay() === 0 ? 2 : dt.getDay() === 6 ? 1 : 0, sim = per.filter(p => (cls[p.i] === 0) === (c === 0)); return { d, dt, c, sim, a: mean(sim.map(p => p.a)), w: mean(sim.map(p => p.w)), lo: quant(sim.map(p => p.w), 0.25), hi: quant(sim.map(p => p.w), 0.75) }; });
    return `<div class="sec-title">${esc(cp.n)}</div><div class="note" style="margin-top:0">${esc(cp.desc)}<br>実施日: ${cp.dates.map(d => { const t = new Date(d + 'T00:00:00'); return `${t.getMonth() + 1}/${t.getDate()}（${WD[t.getDay()]}）`; }).join('、')}。出典: ${esc(cp.src)}</div>
      <div class="sec-title" style="margin-top:8px">いまの水準（${iso(0).slice(0, 4)}〜${iso(N - 1).slice(0, 4)} 年のアリーナ開催 ${gi.length} 試合）</div>
      <div class="an-kpis">${kpi('アリーナの来訪者', fmt(arena), '人/試合', 'データの拡大推計')}${kpi('西口にも立ち寄った人', fmt(mean(per.map(p => p.w))), '人/試合', `少なくとも。延べ ${fmt(mean(per.map(p => p.s)))} 人`)}${kpi('立ち寄り率', (baseRate * 100).toFixed(1) + '%', '', `平日 ${(r(wk) * 100).toFixed(1)}%・土日祝 ${(r(hol) * 100).toFixed(1)}%`)}</div>
      <div class="sec-title" style="margin-top:8px">試合ごとの立ち寄り率（左から日付順）</div><svg viewBox="0 0 ${W} 86" width="100%" style="display:block" id="gp-camp-bars">${[0, 0.5, 1].map(t => `<line x1="26" x2="${W}" y1="${72 - t * 62}" y2="${72 - t * 62}" stroke="rgba(120,180,255,0.14)"/><text x="23" y="${75 - t * 62}" font-size="7.5" fill="#7d93b5" text-anchor="end">${(mx * t * 100).toFixed(1)}%</text>`).join('')}
        ${per.map((p, k) => `<rect x="${(28 + k * bw).toFixed(1)}" y="${(72 - rate[k] / mx * 62).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${(rate[k] / mx * 62).toFixed(1)}" fill="${cls[p.i] === 0 ? '#4da3ff' : '#ffb347'}" data-i="${p.i}"><title>${dlabel(p.i)} アリーナ ${fmt(p.a)} 人、西口にも ${fmt(p.w)} 人（${(rate[k] * 100).toFixed(1)}%）</title></rect>`).join('')}
        <line x1="26" x2="${W}" y1="${72 - baseRate / mx * 62}" y2="${72 - baseRate / mx * 62}" stroke="#00e5ff" stroke-dasharray="3 3"/><text x="${W - 2}" y="83" font-size="7.5" fill="#7d93b5" text-anchor="end">${iso(0).slice(0, 7)} → ${iso(N - 1).slice(0, 7)}</text></svg>
      <div class="legend"><span><i style="background:#4da3ff"></i>平日の試合</span><span><i style="background:#ffb347"></i>土日祝の試合</span><span><i style="background:#00e5ff"></i>平均</span></div>
      <div class="sec-title" style="margin-top:8px">立ち寄り先のエリア（1 試合あたり）</div><div class="gp-bars">${west.sort((a, b) => b.g - a.g).map(q => barRow(q.z.n, q.g / n, null, Math.max(1e-6, west[0].g / n), f1(q.g / n) + ' 人')).join('')}</div>
      <div class="sec-title" style="margin-top:8px">西口エリア全体の来訪者（試合日と比較日）</div><div class="an-kpis">${kpi('試合日', fmt(C.areaCmp.g), '人/日')}${kpi('比較日', fmt(C.areaCmp.b), '人/日', '同じ曜日区分・同じ月')}${kpi('差', (C.areaCmp.g >= C.areaCmp.b ? '+' : '−') + fmt(Math.abs(C.areaCmp.g - C.areaCmp.b)), '人', `${((C.areaCmp.g / Math.max(1, C.areaCmp.b) - 1) * 100).toFixed(1)}%`)}</div>
      <div class="sec-title" style="margin-top:8px">西口エリアにいた時間帯（平日の試合日と比較日）</div>${lineHTML([{ n: '平日の試合日', c: '#4da3ff', v: C.hour(0, 0) }, { n: '平日の比較日', c: '#8ea2c2', v: C.hour(0, 1), dash: true }], { marks: [{ h: 19, n: '試合開始 19:05', c: '#ffd94d' }] })}
      ${lineHTML([{ n: '土日祝の試合日', c: '#ffb347', v: C.hour(1, 0) }, { n: '土日祝の比較日', c: '#8ea2c2', v: C.hour(1, 1), dash: true }], { marks: [{ h: 15, n: '15:05 開始が多い', c: '#ffd94d' }] })}
      <div class="sec-title" style="margin-top:8px">実施日の見込みと目標</div><table class="p-table"><tr><th style="text-align:left">実施日</th><th>似た試合</th><th>アリーナ</th><th>西口にも（いまの水準）</th></tr>
        ${dates.map(q => `<tr><td>${q.dt.getMonth() + 1}/${q.dt.getDate()}（${WD[q.dt.getDay()]}）</td><td>${q.c === 0 ? '平日' : '土日祝'} ${q.sim.length} 試合</td><td>${fmt(q.a)} 人</td><td>${fmt(q.w)} 人（${fmt(q.lo)}〜${fmt(q.hi)}）</td></tr>`).join('')}</table>
      <div class="cal-row" style="margin-top:4px"><span>目標の立ち寄り率</span><input type="range" id="gp-rate" min="0.5" max="20" step="0.5" value="${S.rate}" /><b>${S.rate}%</b></div>
      <div class="note" style="margin-top:0">立ち寄り率が <b style="color:#ffd94d">${S.rate}%</b> になると、西口にも立ち寄る人は 1 試合あたり 約 <b style="color:#ffd94d">${fmt(arena * tgt)}</b> 人（いまの ${fmt(arena * baseRate)} 人から ${arena * (tgt - baseRate) >= 0 ? '+' : '−'}${fmt(Math.abs(arena * (tgt - baseRate)))} 人）。3 日間の合計では 約 ${fmt(dates.reduce((s, q) => s + q.a * tgt, 0))} 人です。</div>
      ${campMeasure(C)}${shopsHTML(C)}
      <div class="note">ここでの「西口」は ${west.map(q => q.z.n).join('、')} の ${C.wm.length} メッシュ。${esc(cp.zoneNote ?? '')}「立ち寄り」は、アリーナのメッシュと西口のメッシュの両方に同じ日に滞在した人で、買い物をしたかどうかは分かりません。同じ人が複数のメッシュに現れるため、人数と立ち寄り率は「その日いちばん多かった 1 メッシュの人数」を使った控えめな値（少なくともこの人数）にしています。全メッシュを足した延べ人数は重ねて数えた上限の目安です。対象は市外に住む来場者だけで、宇都宮市に住む来場者は入っていません。少人数の組み合わせはデータに現れません。</div>`;
  }
  // LRT: ライトラインの停留場ごとに、停留場のあるメッシュの来訪者数と、試合日の増減を並べる
  const lrtStops = lrt ? lrt.stops.map(st => { const code = meshOf(st.lat, st.lon), w = wIdx.get(code); return { ...st, code, w }; }) : [];
  function lrtVals(kind) { const cb = combo(), cm = cb ? clubMaps[cb.key] : null, P = lrt?.pub?.stops; return lrtStops.map(st => st.w === undefined ? 0 : kind === 'wk' ? wAvg[st.w * 3] : kind === 'hol' ? wAvg[st.w * 3 + 2] : kind === 'up' ? (cm ? cm.game[st.w] - cm.base[st.w] : 0) : kind === 'pub' ? (P?.[st.n] ?? 0) : 0); }
  function lrtSync() { if (!lrt) return; const show = S.lrtOn, bars = S.tab === 'lrt' && S.on && S.lrtBars !== 'none'; lrt.set({ on: show, trams: S.trams, wide: S.scope === 'wide' && S.on, bars }); if (bars) lrt.setBars(lrtVals(S.lrtBars), S.lrtBars === 'pub' ? '#6fdc7a' : S.lrtBars === 'up' ? '#ff6f91' : '#ffcf00', S.lrtBars); else lrt.setBars(null); }
  // 時刻表 (公式・全列車) にもとづく表示: ダイヤ図と、選んだ停留場のこのあとの発車
  // ---- 1 枚のレポート (クラブ・会場ごと)。選んでいる日がその会場の試合日ならその試合、そうでなければ全試合の平均 ----
  function report() {
    const cb = combo(); if (!cb) return; const K = clubCalc(cb), vk = cb.v, v = V[vk], game = S.mode === 'date' ? G.games.find(g => g.i === S.date && g.v === vk && (cb.events || g.club === cb.club.id)) : null, gi = game ? [S.date] : K.gi, groups = game ? baseDays(gi, vk) : K.groups, bAll = groups.flatMap(q => q.bd), f = k => fld(vk, k);
    if (!gi.length) return; const T = cmp(i => f(0)[i], gi, groups), sh = (k, idx) => idx.reduce((s, i) => s + f(k)[i], 0) / Math.max(1, idx.reduce((s, i) => s + f(0)[i], 0)), per = (k, idx) => idx.reduce((s, i) => s + f(k)[i], 0) / Math.max(1, idx.length);
    const hourOf = idx => { const o = new Float32Array(24); for (const i of idx) for (let h = 0; h < 24; h++) o[h] += v.hour[i * 24 + h]; return o.map(x => x / Math.max(1, idx.length)); }, hb = new Float32Array(24); let hw = 0; for (const q of groups) { const m = hourOf(q.bd); for (let h = 0; h < 24; h++) hb[h] += m[h] * q.w; hw += q.w; } for (let h = 0; h < 24; h++) hb[h] /= Math.max(1, hw);
    const acc = (sp, idx) => { const set = new Set(idx), a = new Float64Array(sp.cities.length); for (let k = 0; k < sp.d.length; k++) if (set.has(sp.d[k])) a[sp.j[k]] += sp.w[k]; return a; }, og = acc(v.org, gi), ob = acc(v.org, bAll), ord = [...og.keys()].sort((p, q) => og[q] - og[p]).slice(0, 9);
    const O = odCalc(cb), zr = O.zs.map(q => ({ n: q.z.n, a: game ? (q.per.get(S.date) || 0) : q.g / Math.max(1, O.gi.length) })).filter(r => r.a > 0).sort((a, b) => b.a - a.a), kick = game?.kickoff ? +game.kickoff.split(':')[0] + +game.kickoff.split(':')[1] / 60 : null, what = cb.events ? 'イベント日' : '試合日';
    const atts = G.games.filter(g => gi.includes(g.i) && g.v === vk && g.attendance > 0).map(g => g.attendance), now = new Date();
    ctx.snapshot?.(); showReport({ title: `${cb.label} 人流レポート`, brand: site.title ?? 'とちぎ 人流 3D マップ', date: `作成 ${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`,
      sub: game ? `${dlabel(S.date)}${game.opponent ? '　対 ' + game.opponent : ''}${game.kickoff ? '　' + game.kickoff + ' 開始' : ''}${game.attendance ? '　公式入場者数 ' + fmt(game.attendance) + ' 人' : ''}` : `${what} ${gi.length} 日の平均（${iso(gi[0])} 〜 ${iso(gi[gi.length - 1])}）`,
      image: canvas, caption: `地図: ${METRICS[S.metric].n}（${S.mode === 'date' ? dlabel(S.date) : CLS[S.cls] + 'の平均'}）。色と高さは 250 m メッシュごとの値`,
      kpis: [{ n: `${what}の来訪者`, v: fmt(T.g), u: '人', s: game ? '会場のメッシュ・その日' : `${gi.length} 日の平均` }, { n: '比較日', v: fmt(T.b), u: '人', s: '同じ曜日区分・同じ月の平均' }, { n: '増加', v: `${T.g >= T.b ? '+' : '−'}${fmt(Math.abs(T.g - T.b))}`, u: '人', s: `${(T.g / Math.max(1, T.b)).toFixed(1)} 倍` },
        { n: '公式の入場者数', v: atts.length ? fmt(mean(atts)) : '—', u: atts.length ? '人' : '', s: game ? '主催者発表' : `${atts.length} 試合の平均` }, { n: '県外から', v: pct(sh(7, gi)), u: '', s: `比較日 ${pct(sh(7, bAll))}` }, { n: '鉄道で来た人', v: pct(sh(2, gi)), u: '', s: `宿泊（有料）${fmt(per(9, gi))} 人` }],
      line: { title: '会場にいた時間帯（人）', series: [{ n: what, c: '#f08a24', v: hourOf(gi) }, { n: '比較日', c: '#3d7fd9', v: hb }], marks: kick != null ? [{ h: kick, n: '開始' }] : [] },
      bars: [{ title: '居住地（上位。市外に住む人）', unit: '人', la: what, lb: '比較日', rows: ord.map(k => ({ n: cityName(v.org.cities[k]), a: og[k] / gi.length, b: ob[k] / Math.max(1, bAll.length) })) }, { title: `同じ日に訪れたエリア（${site.title?.includes('とちぎ') ? '3D の範囲' : '範囲内'}）`, unit: '人', rows: zr.slice(0, 9) }],
      notes: ['来訪者は「その市町の外に住む人」の拡大推計。入場者数そのものではなく、水準は公式の入場者数と一致しません。日やエリアの比較に使ってください。', '比較日は、同じ曜日区分・同じ月で、この会場に試合もイベントも無い日の平均。', '「同じ日に訪れたエリア」は、会場と同じ日にそのエリアのメッシュにも滞在した人。同じ人が複数のメッシュに現れるため、延べ人数です。', '少人数の組み合わせはデータに現れません。交通手段は不明が約 2 割あります。'],
      footer: `出典: 位置情報データの集計（期間 ${G.meta.start} から ${N} 日）、試合日程・入場者数は各リーグ・クラブの公開情報。地図: PLATEAU（国土交通省）、地理院タイル、© OpenStreetMap contributors` }, `report_${vk}_${game ? iso(S.date) : 'all'}`);
  }
  function lrtTT() {
    const I = lrt.tt, kc = S.mode === 'date' ? (cls[S.date] ? 1 : 0) : (S.cls ? 1 : 0), hm = t => `${Math.floor(t / 60) % 24}:${String(Math.round(t) % 60).padStart(2, '0')}`, si = Math.max(0, Math.min(lrtStops.length - 1, S.lrtStop ?? 0)), nx = lrt.nextDep(si, kc, 4), c = I.counts;
    return `<div class="sec-title" style="margin-top:8px">ダイヤ図（${I.revision} 改正・${kc ? '土日祝' : '平日'}。横 = 時刻、縦 = 宇都宮駅東口からの距離）</div>${lrt.diagram(kc, lrt.now())}
      <div class="note" style="margin-top:0">平日: 下り ${c.wk_out} 本・上り ${c.wk_in} 本（うち快速 ${I.rapid} 本）、土日祝: 下り ${c.hol_out} 本・上り ${c.hol_in} 本。始発 ${hm(I.first)}、最終の到着 ${hm(I.last)}。白い縦線がいまの時刻。曜日は「マップ」タブの平日・土曜・日祝の選択に合わせています。</div>
      <div class="sec-title" style="margin-top:6px">このあとの発車（時刻表）</div><select id="gp-lrtstop" style="width:100%">${lrtStops.map((s, i) => `<option value="${i}" ${i === si ? 'selected' : ''}>${esc(s.n)}</option>`).join('')}</select>
      <div class="note" style="margin-top:3px;color:#c6d4e8">${[0, 1].map(d => `${d ? '上り' : '下り'}: ${nx.filter(x => x.dir === d).map(x => `<b style="color:${x.rapid ? '#ff8d96' : '#ffd94d'}">${hm(x.t)}</b>${x.rapid ? '快速' : ''}（${esc(lrtStops[x.to].n)} 行き）`).join('、') || ((d ? si === 0 : si === lrtStops.length - 1) ? 'この停留場が終点です（到着のみ）' : '本日の運行は終了')}`).join('<br>')}</div>
      ${I.realtime?.url ? `<div class="note" style="margin-top:3px">実際の走行位置と遅れは、公式の位置情報サービス（<a href="${esc(I.realtime.url)}" target="_blank" rel="noopener" style="color:#7fc4ff">Lロケ</a>）で見られます。機械で読める形では公開されていないため、この地図には取り込んでいません。</div>` : ''}`;
  }
  function lrtTab() {
    if (!lrt) return ''; const cb = combo(), wk = lrtVals('wk'), hol = lrtVals('hol'), up = lrtVals('up'), pb = lrtVals('pub'), hasPub = pb.some(x => x > 0), cap2 = a => { const q = [...a].sort((x, y) => y - x); return Math.max(1, (q[1] ?? q[0]) * 1.15); }, mx = Math.max(cap2(wk), cap2(hol)), umx = Math.max(1e-6, ...up.map(Math.abs)), P = lrt.pub || {}, F = lrt.freq, fmx = Math.max(...F.wk, ...F.hol), t = lrt.now(), W = 320;
    const prof = (() => { const X = m => 14 + m / lrt.length * (W - 28), H = 120, Y = v2 => 86 - Math.min(1.06, v2 / mx) * 66; let svg = `<line x1="14" x2="${W - 14}" y1="86" y2="86" stroke="#ffcf00" stroke-width="2.2"/>`;
      svg += `<polyline fill="rgba(77,163,255,0.18)" stroke="#4da3ff" stroke-width="1.4" points="14,86 ${lrtStops.map((st, i) => `${X(st.m).toFixed(1)},${Y(hol[i]).toFixed(1)}`).join(' ')} ${W - 14},86"/><polyline fill="none" stroke="#ffb347" stroke-width="1.6" points="${lrtStops.map((st, i) => `${X(st.m).toFixed(1)},${Y(wk[i]).toFixed(1)}`).join(' ')}"/>`;
      lrtStops.forEach((st, i) => { svg += `<circle cx="${X(st.m).toFixed(1)}" cy="86" r="2.6" fill="#fff" stroke="#2a2a2a" data-stop="${i}"><title>${esc(st.n)}: 平日 ${fmt(wk[i])}、日曜・祝日 ${fmt(hol[i])} 人/日</title></circle>`; if ([0, 5, 11, 12, 18].includes(i)) svg += `<text x="${X(st.m).toFixed(1)}" y="${i % 2 ? 108 : 98}" font-size="7" fill="#9fb3d1" text-anchor="${i === 0 ? 'start' : i === 18 ? 'end' : 'middle'}">${esc(st.n.length > 9 ? st.n.slice(0, 8) + '…' : st.n)}</text>`; });
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block">${svg}<text x="14" y="10" font-size="7.5" fill="#7d93b5">↑ 来訪者（目盛の上限 ${fmt(mx)} 人/日。宇都宮駅東口は ${fmt(Math.max(wk[0], hol[0]))} で上に切れています）</text></svg><div class="legend"><span><i style="background:#ffb347"></i>平日</span><span><i style="background:#4da3ff"></i>日曜・祝日</span></div>`; })();
    return `<div class="sec-title">宇都宮ライトレール（ライトライン）</div>
      <div class="an-kpis">${kpi('路線', (lrt.length / 1000).toFixed(1), 'km', `停留場 ${lrtStops.length}`)}${kpi('いま走っている編成', lrt.active(), '編成', lrt.tt ? `${Math.floor(t)}:${String(Math.floor(t % 1 * 60)).padStart(2, '0')}・下り ${lrt.running()[0]}／上り ${lrt.running()[1]}` : `${Math.floor(t)}:${String(Math.floor(t % 1 * 60)).padStart(2, '0')} の目安`)}${kpi('全線の所要', Math.round(lrt.runMin), '分', '各駅停車')}</div>
      <label class="row"><input type="checkbox" id="gp-lrt-on" ${S.lrtOn ? 'checked' : ''} /><span class="chip" style="background:#ffcf00"></span>線と停留場</label><label class="row"><input type="checkbox" id="gp-trams" ${S.trams ? 'checked' : ''} /><span class="chip" style="background:#ffd21a"></span>走る車両（${lrt.tt ? '時刻表どおりの位置' : '時計に合わせた目安の位置'}）</label>${lrt.tt ? lrtTT() : ''}
      <div class="sec-title" style="margin-top:6px">停留場の柱（地図）</div>${seg('gp-lrtbars', S.lrtBars, [['none', 'なし'], ['wk', '来訪者・平日'], ['hol', '来訪者・日祝'], ['up', '試合日の増減'], ...(hasPub ? [['pub', '公表の利用者']] : [])])}
      <div class="sec-title" style="margin-top:8px">沿線の来訪者（停留場のあるメッシュ・西から東へ）</div>${prof}
      <div class="gp-bars">${lrtStops.map((st, i) => barRow(st.n, wk[i], hol[i], mx, fmt(wk[i]), fmt(hol[i]), `メッシュ ${st.code}${st.approx ? '（位置は概略）' : ''}`)).join('')}</div>
      <div class="note" style="margin-top:2px">橙 = 平日、青 = 日曜・祝日（人/日）。停留場のある 250 m メッシュに滞在した「市外に住む人」の数で、ライトラインの乗降客数ではありません。沿線のどこに人が集まるかの目安です。</div>
      <div class="sec-title" style="margin-top:8px">試合日の増減（停留場のあるメッシュ）</div><select id="gp-combo" class="p-select" style="width:100%">${combos.map(c => `<option value="${c.key}" ${c.key === S.combo ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select>
      <div class="gp-div">${lrtStops.map((st, i) => `<div title="${esc(st.n)}: ${up[i] >= 0 ? '+' : '−'}${f1(Math.abs(up[i]))} 人/日"><span>${esc(st.n)}</span><div><i style="${up[i] >= 0 ? `left:50%;width:${Math.abs(up[i]) / umx * 50}%;background:#ff6f91` : `right:50%;width:${Math.abs(up[i]) / umx * 50}%;background:#4da3ff`}"></i></div><b>${up[i] >= 0 ? '+' : '−'}${Math.abs(up[i]) >= 20 ? fmt(Math.abs(up[i])) : f1(Math.abs(up[i]))}</b></div>`).join('')}</div>
      <div class="note" style="margin-top:2px">試合日の平均 − 同じ曜日区分・同じ月の試合もイベントも無い日の平均。桃色は増、青は減。試合のある日に、沿線のどの停留場のまわりで人が増えるかを見ます。</div>
      <div class="sec-title" style="margin-top:8px">時間帯ごとの運行本数（片道・1 時間あたり）</div><svg viewBox="0 0 ${W} 74" width="100%" style="display:block">${F.wk.map((c, h) => `<rect x="${(8 + h * 12.8).toFixed(1)}" y="${(56 - c / fmx * 46).toFixed(1)}" width="5.4" height="${(c / fmx * 46).toFixed(1)}" fill="#ffb347"><title>平日 ${h} 時台 ${c} 本</title></rect><rect x="${(8 + h * 12.8 + 5.8).toFixed(1)}" y="${(56 - F.hol[h] / fmx * 46).toFixed(1)}" width="5.4" height="${(F.hol[h] / fmx * 46).toFixed(1)}" fill="#4da3ff"><title>土日祝 ${h} 時台 ${F.hol[h]} 本</title></rect>${h % 3 === 0 ? `<text x="${(8 + h * 12.8 + 5.6).toFixed(1)}" y="67" font-size="7.5" fill="#7d93b5" text-anchor="middle">${h}時</text>` : ''}`).join('')}<text x="8" y="8" font-size="7.5" fill="#7d93b5">最大 ${fmx} 本/時</text></svg>
      <div class="legend"><span><i style="background:#ffb347"></i>平日</span><span><i style="background:#4da3ff"></i>土日祝</span></div>
      <div class="note" style="margin-top:0">${esc(P.freqNote ?? '運行本数は概数です（公表の時刻表との照合は未了）。')}${lrt.tt ? '車両の位置は、公式の時刻表（全列車・全停留場の発時刻）どおりに、停留場の間を補間して動かしています。通常ダイヤの位置で、当日の遅れや臨時列車は入っていません。' : '車両の位置は、この本数を等間隔に並べ、停留場ごとに 25 秒止まるとして計算した目安です。'}時計が止まっているときは、1 秒を 1 分として進めています。</div>
      ${P.facts?.length ? `<div class="sec-title" style="margin-top:8px">公表されている利用状況</div><table class="p-table">${P.facts.map(f => `<tr><td style="text-align:left">${esc(f.k)}</td><td style="text-align:right;white-space:nowrap">${esc(f.v)}</td></tr>`).join('')}</table><div class="note" style="margin-top:2px">${P.facts.map(f => f.src).filter((x, i, a) => x && a.indexOf(x) === i).map(esc).join('／')}</div>` : ''}
      ${hasPub ? `<div class="sec-title" style="margin-top:8px">停留場ごとの利用者数（公表値）と、メッシュの来訪者数</div><div class="gp-bars">${(() => { const pm = cap2(pb); return lrtStops.map((st, i) => barRow(st.n, pb[i] / pm, wk[i] / mx, 1, fmt(pb[i]), fmt(wk[i]))).join(''); })()}</div><div class="note" style="margin-top:2px">橙 = ${esc(P.stopsLabel ?? '公表の利用者数')}、青 = メッシュの来訪者（平日）。それぞれ 2 番めに多い停留場を基準に長さをそろえています（宇都宮駅東口は右端で切れます）。${esc(P.stopsSrc ?? '')}</div>` : ''}
      <div class="note">線形と停留場の位置: © OpenStreetMap contributors。${lrtStops.some(q => q.src) ? `${lrtStops.filter(q => q.src).map(q => q.n).join('、')} の位置は国土数値情報によります。` : ''}</div>`;
  }
  function dataTab() {
    const m = G.meta; return `<div class="sec-title">この画面のデータ</div><div class="note" style="margin-top:0">${esc(m.source)}。値は ${esc(m.unit)}。アプリには、メッシュ × 日などに集計した値だけを入れています。<br>広域 ${NW.toLocaleString()} メッシュ、中心部 ${NC} メッシュ、${N} 日分。試合は ${G.games.length} 件（公開情報）。</div>
      <div class="sec-title" style="margin-top:6px">読み方の注意</div><div class="note" style="margin-top:0">・<b style="color:#ffd94d">来訪者は「その市町の外に住む人」です。</b>宇都宮市内のメッシュでは、宇都宮市に住む人はほぼ含まれません。市民の動きを含めた総数ではありません。<br>・来訪者数は、そのメッシュに滞在した人の拡大推計です。入場者数や通行量そのものではなく、水準は大きめに出ます。人数そのものより、日やエリアの比較に向いています。<br>・「宿泊（有料）」は、宿泊費の推計が付いている人です。それ以外の滞在区分の定義は未確認で、この画面では使っていません。<br>・比較日は、試合日と同じ曜日区分・同じ月で、その会場に試合もイベントも無い日です。<br>・少人数の組み合わせはデータに現れないので、周遊や立ち寄りの人数は少なめに出ます。<br>・交通手段は不明が約 2 割あります。</div>
      ${m.notes?.length ? `<div class="sec-title" style="margin-top:6px">試合日程の補足</div><div class="note" style="margin-top:0">${m.notes.map(x => '・' + esc(x)).join('<br>')}</div>` : ''}${m.uncertain?.length ? `<div class="sec-title" style="margin-top:6px">確認できていない点</div><div class="note" style="margin-top:0">${m.uncertain.map(x => '・' + esc(x)).join('<br>')}</div>` : ''}`;
  }
  function render() {
    el.classList.toggle('closed', !S.open);
    el.innerHTML = `<div class="an-head"><b>実測</b><div class="an-tabs">${TABS.map(([k, n]) => `<button data-tab="${k}" class="${k === S.tab ? 'active' : ''}">${n}</button>`).join('')}</div><button id="gp-on" class="gp-mini ${S.on ? 'active' : ''}" title="地図のメッシュ表示">表示</button><button id="gp-toggle" class="gp-mini" title="たたむ">${S.open ? '−' : '＋'}</button></div>
      <div class="an-body">${S.tab === 'map' ? mapTab() : S.tab === 'club' ? clubTab() : S.tab === 'od' ? odTab() : S.tab === 'lrt' ? lrtTab() : S.tab === 'tour' && pref ? pref.html() : S.tab === 'camp' && site.campaign ? campTab() : dataTab()}</div>`;
    if (S.tab !== 'od') drawArcs(null); drawShops(); lrtSync();
    caption(); if (S.tab === 'tour' && pref) pref.bind(el, () => { const b = el.querySelector('.an-body'), sc = b?.scrollTop ?? 0; render(); const b2 = el.querySelector('.an-body'); if (b2) b2.scrollTop = sc; }, caption);
    const $ = id => el.querySelector('#' + id), on = (id, ev, fn) => { const e = $(id); if (e) e.addEventListener(ev, fn); }, segOn = (id, fn) => el.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener('click', () => fn(b.dataset.k)));
    el.querySelectorAll('.an-tabs button').forEach(b => b.addEventListener('click', () => set({ tab: b.dataset.tab })));
    on('gp-toggle', 'click', () => { S.open = !S.open; render(); }); on('gp-on', 'click', () => set({ on: !S.on }));
    on('gp-metric', 'change', e => set({ metric: e.target.value })); segOn('gp-scope', k => set({ scope: k })); segOn('gp-style', k => set({ style: k })); segOn('gp-fine', k => set({ fine: +k })); on('gp-uset', 'change', e => set({ useT: e.target.checked })); on('gp-vfit', 'change', e => set({ vfit: e.target.checked })); on('gp-tags', 'change', e => set({ tags: e.target.checked })); segOn('gp-mode', k => set({ mode: k })); segOn('gp-cls', k => set({ cls: +k }));
    on('gp-hour', 'input', e => { S.hour = +e.target.value; e.target.nextElementSibling.textContent = S.hour < 0 ? '1 日' : S.hour + ' 時'; paint(); });
    on('gp-date', 'change', e => set({ date: +e.target.value })); on('gp-date', 'input', e => { S.date = +e.target.value; paint(); });
    el.querySelectorAll('[data-dd]').forEach(b => b.addEventListener('click', () => set({ date: Math.max(0, Math.min(N - 1, S.date + +b.dataset.dd)) })));
    on('gp-combo', 'change', e => set({ combo: e.target.value })); on('gp-arcs', 'change', e => set({ arcs: e.target.checked }));
    segOn('gp-cview', k => { set({ clubView: k }); const b = el.querySelector('.an-body'); if (b) b.scrollTop = 0; }); el.querySelectorAll('th[data-combo]').forEach(t => t.addEventListener('click', () => { set({ combo: t.dataset.combo, clubView: 'sum' }); const b = el.querySelector('.an-body'); if (b) b.scrollTop = 0; }));
    on('gp-play', 'click', () => { S.play = !S.play; if (S.play && S.mode !== 'date' && S.hour < 0) S.hour = 5; if (!S.play && S.q >= 0) S.q = Math.floor(S.q); const sc = el.querySelector('.an-body')?.scrollTop ?? 0; render(); const b = el.querySelector('.an-body'); if (b) b.scrollTop = sc; });
    on('gp-dpick', 'change', e => { const d = new Date(e.target.value + 'T00:00:00'), i = Math.round((d - D0) / 864e5); if (i >= 0 && i < N) set({ date: i, play: S.play }); });
    segOn('gp-tq', k => set({ q: k === 'q' ? (S.q >= 0 ? S.q : 48) : -1, play: false })); segOn('gp-tm', k => set({ tm: k, tlock: 0 })); segOn('gp-tsp', k => set({ tsp: +k }));
    on('gp-q', 'input', e => { S.q = +e.target.value; paint(); syncTime(); clockSync(true); }); on('gp-q', 'change', () => clockSync(false));
    el.querySelectorAll('[data-dq]').forEach(b => b.addEventListener('click', () => { let q = Math.floor(S.q) + +b.dataset.dq, d = S.date; if (q < 0 && d > 0) { q += NQ; d--; } else if (q >= NQ && d < N - 1) { q -= NQ; d++; } q = Math.max(0, Math.min(NQ - 1, q)); if (d !== S.date) set({ date: d, q, play: S.play }); else { S.q = q; paint(); syncTime(); } clockSync(false); }));
    el.querySelectorAll('.gp-tjump').forEach(r => r.addEventListener('click', e => { const b = r.getBoundingClientRect(); S.q = Math.max(0, Math.min(NQ - 1, Math.floor((e.clientX - b.left) / b.width * NQ))); paint(); syncTime(); clockSync(false); }));
    on('gp-tclock', 'change', e => { S.tclock = e.target.checked; clockSync(false); }); on('gp-tlock', 'change', e => set({ tlock: e.target.checked && cur ? cur.max : 0 })); segOn('gp-odm', k => set({ odm: k })); on('gp-trial', 'change', e => set({ trial: e.target.checked }));
    on('gp-lrt-on', 'change', e => set({ lrtOn: e.target.checked })); on('gp-report', 'click', report); on('gp-lrtstop', 'change', e => set({ lrtStop: +e.target.value })); on('gp-trams', 'change', e => set({ trams: e.target.checked })); segOn('gp-lrtbars', k => set({ lrtBars: k }));
    on('gp-shops', 'change', e => { const f = e.target.files?.[0]; if (!f) return; f.text().then(t => { shops = parseShops(t); try { localStorage.setItem('tg-shops', JSON.stringify(shops)); } catch (er) { /* 保存できなくても表示は続ける */ } render(); }); });
    on('gp-shops-clear', 'click', () => { shops = []; try { localStorage.removeItem('tg-shops'); } catch (er) { /* 同上 */ } render(); });
    on('gp-bag', 'change', e => set({ baG: +e.target.value })); segOn('gp-bam', k => set({ bam: k })); el.querySelectorAll('tr[data-ba]').forEach(r => r.addEventListener('click', () => set({ baG: +r.dataset.ba === S.baG ? -1 : +r.dataset.ba })));
    const baGo = (jj, play) => { const R = _baR.get(combo()?.key), q = R?.games && (R.games.find(x => x.i === S.baG) ?? R.games[R.games.length - 1]); if (q) set({ tab: 'map', mode: 'date', metric: 'total', date: q.i, q: Math.max(0, Math.min(NQ - 1, q.kq + jj)), tm: S.bam, tlock: 0, play }); };
    on('gp-ba-play', 'click', () => baGo(BA0, true)); el.querySelectorAll('rect[data-baq]').forEach(r => r.addEventListener('click', () => baGo(+r.dataset.baq, false)));
    on('gp-rate', 'input', e => { S.rate = +e.target.value; const sc = el.querySelector('.an-body').scrollTop; render(); el.querySelector('.an-body').scrollTop = sc; el.querySelector('#gp-rate')?.focus(); });
    const pickDay = i => set({ mode: 'date', date: i, metric: S.metric === 'out' ? 'out' : 'total' });
    el.querySelectorAll('.gp-cal rect[data-i], #gp-camp-bars rect[data-i], circle[data-i]').forEach(r => r.addEventListener('click', () => pickDay(+r.dataset.i)));
    el.querySelectorAll('tr[data-i]').forEach(r => r.addEventListener('click', () => pickDay(+r.dataset.i)));
    if (S.tab === 'map') { syncTime(); const s = $('gp-sel'); if (s) { s.innerHTML = selHTML(); s.querySelectorAll('.gp-cal rect[data-i]').forEach(r => r.addEventListener('click', () => pickDay(+r.dataset.i))); } renderLegend(); }
  }
  function rerender() { const sc = el.querySelector('.an-body')?.scrollTop ?? 0; render(); const b = el.querySelector('.an-body'); if (b) b.scrollTop = sc; }
  const flyWide = () => { if (!wide?.meta) return; const [la0, lo0, la1, lo1] = wide.meta.roi, [cx, cy] = toLocal((la0 + la1) / 2, (lo0 + lo1) / 2); flyTo(new THREE.Vector3(cx, 17000, -cy + 15500), new THREE.Vector3(cx, 0, -cy + 1500)); };
  function applyScope() { const tour = S.tab === 'tour' && S.on && !!pref; pref?.show(tour); if (tour) return; setWide?.(S.scope === 'wide' && S.on); if (scene.fog) scene.fog.density = baseFog * (S.scope === 'wide' && S.on ? 0.06 : 1); }
  function set(o) {
    const before = { ...S }, sc = el.querySelector('.an-body')?.scrollTop ?? 0; Object.assign(S, o);
    // ガイドツアー用の指定: date = 'last:会場' (その会場のいちばん新しい試合日)、q = 'ko-12' (その日の試合の開始から 15 分刻みで前後にずらした時刻)
    if (typeof S.date === 'string') { const m = /^last:(\w+)$/.exec(S.date), a = m ? G.games.filter(g => g.v === m[1] && g.i != null).map(g => g.i) : []; S.date = a.length ? Math.max(...a) : before.date; }
    if (typeof S.q === 'string') { const m = /^ko([+-]\d+)$/.exec(S.q), g = G.games.find(x => x.i === S.date && kickQ(x) != null); S.q = m && g ? Math.max(0, Math.min(NQ - 1, Math.round(kickQ(g)) + +m[1])) : 48; } if (!METRICS[S.metric]) S.metric = 'total'; if (S.metric !== 'total') S.hour = -1; if (!FLEN[S.fine]) S.fine = 1; if (!['col', 'tile', 'heat', 'surf', 'bld', 'dots'].includes(S.style)) S.style = 'col';
    if (!CVIEWS.some(q => q[0] === S.clubView) || (o.clubView === undefined && o.tab === 'club' && o.combo !== undefined)) S.clubView = 'sum';   // 保存した状態やガイドツアーが clubView を持たずにクラブのタブを指定したときは、概要を出す
    if (o.pv && pref) pref.set(o.pv); if (!TMN[S.tm]) S.tm = 'hour'; if (!TMN[S.bam]) S.bam = 'stay'; if (o.combo !== undefined && o.combo !== before.combo && o.baG === undefined) S.baG = -1; if (S.q >= 0 && S.mode === 'date' && T.st === 'idle') loadTime(); if (T.st === 'none') S.q = -1; if (o.q !== undefined || o.date !== undefined) clockSync(false);
    if (S.scope !== before.scope || S.on !== before.on || (S.tab === 'tour') !== (before.tab === 'tour')) { applyScope(); if (S.tab !== 'tour') { if (S.scope === 'wide' && S.on && (before.scope !== 'wide' || before.tab === 'tour')) flyWide(); else if (before.tab === 'tour') flyHome?.(); } }
    if (o.play === undefined && (o.date !== undefined || o.mode !== undefined || o.tab !== undefined || o.metric !== undefined)) S.play = false;
    paint(); render(); if (o.tab === undefined || o.tab === before.tab) { const b = el.querySelector('.an-body'); if (b) b.scrollTop = sc; }
  }
  // メッシュを選ぶ (クリック) と、カーソル位置の値
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function hit(e) { if (!S.on || !layer.count || S.tab === 'tour') return -1; const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, getCamera()); const h = ray.intersectObjects(cols.visible ? [cols, layer] : [layer], false)[0]; return h ? idOf[h.instanceId] : -1; }
  function pick(e) { if (S.tab === 'tour' && S.on && pref) return pref.pick(e); const i = hit(e); if (i < 0) return false; S.sel = Wd.codes[i]; S.tab = 'map'; placeSel(); render(); return true; }
  const tip = document.createElement('div'); tip.id = 'gps-tip'; document.body.appendChild(tip); let lastMove = 0;
  canvas.addEventListener('pointermove', e => { const t = performance.now(); if (t - lastMove < 70 || e.buttons) { if (e.buttons) tip.style.display = 'none'; return; } lastMove = t; const i = hit(e); if (i < 0 || !cur) { tip.style.display = 'none'; return; }
    tip.style.display = 'block'; tip.style.left = e.clientX + 14 + 'px'; tip.style.top = e.clientY + 12 + 'px'; const x = cur.v[i]; tip.innerHTML = `<b>${esc(placeName(Wd.codes[i]))}</b><br>${cur.name ?? METRICS[S.metric].n}: ${cur.div && x > 0 ? '+' : ''}${Math.abs(x) >= 20 ? fmt(x) : f1(x)} ${cur.unit}${cur.fine > 1 || cur.bld || cur.dots ? `<br><span style="opacity:.75">250 m メッシュの実測値（${cur.bld ? '1 棟ごとの値' : cur.dots ? '粒の置き場所' : '細かいマス'}は推定）</span>` : ''}`; });
  canvas.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
  onTheme(t => { S.dark = new THREE.Color(t.bg).getHSL({}).l < 0.3 && !t.real; S.pale = !!(t.real || t.model); S.realT = !!t.real; baseFog = scene.fog?.density ?? 0; if (widePlane) widePlane.material.color.set(S.dark ? '#5a6480' : '#ffffff'); applyScope(); paint(); });
  // 再生 (日を送る / 時間帯を送る) と、弧の流れ
  let playAcc = 0;
  function tick(dt) {
    pref?.tick(dt); { const c = getCamera(), h = canvas.clientHeight || 800; fx.tags.size(c, h); tagAcc += dt; if (tagAcc > 0.25) { tagAcc = 0; pickTags(false); } if (fx.dots?.mesh?.visible) fx.dots.size(canvas.height || h, c.fov || 45); } arcTex.offset.x = (arcTex.offset.x - dt * 0.5) % 1; if (!S.play || !S.on) return;
    if (S.mode === 'date' && S.q >= 0) {   // 時刻を送る。色と高さは毎回、パネルは数字と縦線だけを書き換える。日付が変わるときだけパネルを作り直す
      if (!tOn()) return; S.q += Math.min(dt, 0.1) * 4 * S.tsp; let roll = false; if (S.q >= NQ) { S.q -= NQ; S.date = (S.date + 1) % N; roll = true; }
      playAcc += dt; if (!roll && playAcc < (S.style === 'heat' || S.style === 'surf' ? 0.12 : 0.045)) return; playAcc = 0;
      if (roll) { const sc = el.querySelector('.an-body')?.scrollTop ?? 0; paint(); render(); const b = el.querySelector('.an-body'); if (b) b.scrollTop = sc; } else { paint(); syncTime(); } clockSync(true); return;
    }
    playAcc += dt; if (playAcc < (S.mode === 'date' ? 0.3 : 0.75)) return; playAcc = 0;
    if (S.mode === 'date' && S.q >= 0) return;
    if (S.mode === 'date') { S.date = (S.date + 1) % N; const sl = el.querySelector('#gp-date'), nt = el.querySelector('#gp-date-note b'); if (sl) sl.value = S.date; if (nt) nt.textContent = dlabel(S.date) + (G.games.some(g => g.i === S.date) ? ' ／ 試合あり' : ''); }
    else { S.hour = S.hour >= 23 ? 0 : S.hour + 1; const sl = el.querySelector('#gp-hour'); if (sl) { sl.value = S.hour; sl.nextElementSibling.textContent = S.hour + ' 時'; } }
    paint();
  }
  // 初期: 主な会場のいちばん新しい試合日
  S.date = [...G.games].reverse().find(g => g.v === MAINV)?.i ?? N - 1; if (site.area && site.area !== 'utsunomiya') S.style = 'heat';
  paint(); render();
  const KEYS = ['on', 'open', 'tab', 'metric', 'scope', 'style', 'mode', 'cls', 'date', 'hour', 'combo', 'clubView', 'sel', 'arcs', 'rate', 'odm', 'trial', 'lrtBars', 'lrtOn', 'trams', 'q', 'tm', 'tsp', 'tclock', 'tlock', 'baG', 'bam', 'fine', 'useT', 'tags', 'vfit'];
  // ガイドツアーの説明文に差し込む集計値。{クラブ@会場:項目} の形 (games = 試合数、g / b = 試合日 / 比較日の来訪者、x = 倍率、out / rail / car = 県外・鉄道・車の割合、lodge = 有料の宿泊)
  const _tok = {};
  // ある日の会場のあらまし (クラブ専用版の試合の選択と、2 画面の比較の見出し)。base = 同じ月・同じ曜日区分の、試合もイベントも無い日の平均。now = 15 分刻みのとき、その時刻に会場のメッシュにいる人
  function dayInfo(d, vk) {
    const v = V[vk], g = G.games.find(q => q.i === d && q.v === vk) ?? null, tq = tOn(), tot = fld(vk, 0)[d], busy = busyAt(vk), mo = iso(d).slice(0, 7), bs = []; let now = null, fit = false;
    for (let i = 0; i < N; i++) if (cls[i] === cls[d] && !busy.has(i) && iso(i).slice(0, 7) === mo) bs.push(fld(vk, 0)[i]);
    if (tq) { const D = dayOf(d), q0 = Math.min(NQ - 1, Math.floor(S.q)); now = 0; for (const m of v.meshes) { const ci = Cd.codes.indexOf(m); if (ci >= 0 && T.row[ci] >= 0) now += D[S.tm][0][ci * NQ + q0]; }
      const sd = S.date; S.date = d; try { const R = fitOf(vk); if (R) { now += R.fit[q0] - R.e[q0]; fit = true; } } finally { S.date = sd; } }   // 公表の入場者数に合わせた分を足す
    return { d, label: dlabel(d), game: g, total: tot, base: bs.length ? mean(bs) : null, out: tot > 0 ? fld(vk, 7)[d] / tot : null, rail: tot > 0 ? fld(vk, 2)[d] / tot : null, car: tot > 0 ? fld(vk, 1)[d] / tot : null, lodge: fld(vk, 9)[d], now, fit, time: tq ? hhmm(S.q) : null, tmName: tq ? TMN[S.tm] : null };
  }
  // 試合のない比較日: 同じ曜日・同じ曜日区分で、その会場に試合もイベントも無い、いちばん近い日 (無ければ -1)
  function baseDate(d, vk) { const busy = busyAt(vk); for (let k = 1; k <= 12; k++) for (const sg of [-1, 1]) { const x = d + sg * 7 * k; if (x >= 0 && x < N && cls[x] === cls[d] && !busy.has(x)) return x; } return -1; }
  const gamesOf = key => { const cb = combos.find(c => c.key === key); return cb ? G.games.filter(g => g.club === cb.club.id && g.v === cb.v && g.i != null).sort((p, q) => p.i - q.i) : []; };
  function tok(k) {
    const m = /^\{([a-z]+@[a-z]+):([a-z]+)\}$/.exec(k), cb = m && combos.find(c => c.key === m[1]); if (!cb) return null; const K = (_tok[cb.key] ??= clubCalc(cb)), f = m[2];
    return f === 'games' ? String(K.gi.length) : f === 'g' ? fmt(K.T.g) : f === 'b' ? fmt(K.T.b) : f === 'x' ? (K.T.g / Math.max(1, K.T.b)).toFixed(1) : f === 'out' ? pct(K.share(7, K.gi)) : f === 'rail' ? pct(K.share(2, K.gi)) : f === 'car' ? pct(K.share(1, K.gi)) : f === 'lodge' ? fmt(K.sumOver(9, K.gi) / Math.max(1, K.gi.length)) : null;
  }
  return { tok, flowOf, set, pick, tick, paintAs, repaint: () => paint(), dayInfo, baseDate, gamesOf, kickQ, timeOn: () => tOn(), fine: FINE ? { levels: Object.entries(FLEN).map(([k, m]) => [+k, m]), active: () => (S.on && S.tab !== 'tour' ? fineK() : 1), bldSum: () => { const W = FINE.bld(nowCls(), nowH()), t = new Float64Array(NFS); for (let i = 0; i < W.length; i++) if (FINE.bS[i] >= 0) t[FINE.bS[i]] += W[i]; let e = 0; for (const x of t) if (x > 0) e = Math.max(e, Math.abs(x / (1 - FOUT) - 1)); return +e.toFixed(5); }, venue: () => [...venueNow(values())].map(([k, q]) => [k, Math.round(q.n), q.att]), dots: () => cur?.dots, fit: id => fitOf(id), check: (h = -1) => Object.keys(FLEN).filter(k => k > 1).map(k => { const L = FINE.level(+k, nowCls(), h), n = k * k; let e = 0; for (let q = 0; q < NFS; q++) { let t = 0; for (let j = 0; j < n; j++) t += L.w[q * n + j]; e = Math.max(e, Math.abs(t - 1)); } return [+k, NFS, +e.toFixed(5), +L.r.toFixed(4), FINE.venue.filter(Boolean).length]; }) } : null, lrtVals, report, state: S, exportState: () => ({ ...Object.fromEntries(KEYS.map(k => [k, S[k]])), ...(pref && S.tab === 'tour' ? { pv: pref.exportState() } : {}) }), pref, combos, zones, V, G, clubCalc, odCalc, campCalc, values, iso, dlabel };
}
