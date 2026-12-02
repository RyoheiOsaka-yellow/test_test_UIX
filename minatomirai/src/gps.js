// 実測の人流 (位置情報データの集計) を地図と図表で見る。対象は 250 m メッシュ・日別・時間帯別 (2024〜2025 年)。
//   マップ : メッシュごとの来訪者数などを、タイルか柱で 3D の街に重ねる (中心部 / 広域)
//   クラブ : 会場ごとに、試合日とそれ以外の日を比べる (来訪者数、時間帯、居住地、属性、宿泊)
//   周遊   : 試合日に会場と同じ日に訪れた場所
//   施策   : 宇都宮駅西口商店街 周遊キャンペーンの基準値 (アリーナ来場者のうち西口にも立ち寄った人)
// 数値はすべて提供データの拡大推計値 (countw) の集計。試合日程と入場者数は公開情報。
import * as THREE from 'three';

const RAMP = { light: ['#ffffcc', '#ffeda0', '#fed976', '#feb24c', '#fd8d3c', '#fc4e2a', '#e31a1c', '#b10026'], dark: ['#2a0a6b', '#5c01a6', '#9c179e', '#cc4778', '#ed7953', '#fdb42f', '#f0f921'], div: ['#2166ac', '#67a9cf', '#d1e5f0', '#f7f7f7', '#fddbc7', '#ef8a62', '#b2182b'] };
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rampAt = (stops, t) => { const s = stops.map(hex), x = Math.max(0, Math.min(0.9999, t)) * (s.length - 1), i = Math.floor(x), f = x - i; return s[i].map((a, k) => Math.round(a + (s[i + 1][k] - a) * f)); };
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
  const { scene, data: G, site, header, terrainSampler, getCamera, canvas, flyTo, onTheme, setWide, wide } = ctx;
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
  const S = { on: true, open: true, tab: 'map', metric: 'total', scope: 'core', style: 'col', mode: 'avg', cls: 0, date: 0, hour: -1, combo: combos[0]?.key, sel: null, arcs: true, rate: 3, dark: false };
  const combo = () => combos.find(c => c.key === S.combo) ?? combos[0];
  const METRICS = {
    total: { n: '来訪者数', unit: '人/日' }, out: { n: '県外からの来訪者数', unit: '人/日' },
    outShare: { n: '県外からの割合', unit: '%', comp: 5 }, car: { n: '車で来た人の割合', unit: '%', comp: 0 }, train: { n: '鉄道で来た人の割合', unit: '%', comp: 1 }, walk: { n: '徒歩で来た人の割合', unit: '%', comp: 2 },
    lodg: { n: '宿泊（有料）した人の割合', unit: '%', comp: 6 }, female: { n: '女性の割合', unit: '%', comp: 8 }, young: { n: '10〜20 代の割合', unit: '%', comp: [9, 10] }, senior: { n: '60 代以上の割合', unit: '%', comp: [14, 15] },
    ...Object.fromEntries(Object.entries(clubMaps).map(([k, v]) => [`up:${k}`, { n: `試合日の増減: ${site.clubs.find(c => c.id === v.club)?.n ?? v.club}（${V[v.venue].n}）`, unit: '人/日', club: k, div: true }])),
  };
  // その指標のメッシュごとの値 (NaN = 値なし)
  function values() {
    const M = METRICS[S.metric], v = new Float32Array(NW).fill(NaN);
    if (M.club) { const c = clubMaps[M.club]; for (let i = 0; i < NW; i++) { const d = c.game[i] - c.base[i]; if (c.game[i] > 0 || c.base[i] > 0) v[i] = d; } return v; }
    if (M.comp !== undefined) { const cs = [].concat(M.comp); for (let i = 0; i < NW; i++) { if (wAvg[i * 3] + wAvg[i * 3 + 1] + wAvg[i * 3 + 2] < 30) continue; let s = 0; for (const c of cs) s += wComp[i * NCF + c]; v[i] = M.raw ? s : s * 100; } return v; }
    const src = S.metric === 'out' ? wOut : wAvg;
    if (S.mode === 'date') {   // 特定の日: 中心部と会場のメッシュだけ
      const a = S.metric === 'out' ? cOut : cDaily; cW.forEach((w, ci) => { v[w] = a[ci * N + S.date]; });
      if (S.metric === 'total') for (const q of Object.values(V)) q.cluster.forEach((c, k) => { const w = wIdx.get(c); if (w !== undefined && !isCore[w]) v[w] = q.clusterDaily[k * N + S.date]; });
      return v;
    }
    if (S.hour >= 0 && S.metric === 'total') { cW.forEach((w, ci) => { v[w] = cHour[(ci * 3 + S.cls) * 24 + S.hour]; }); return v; }
    for (let i = 0; i < NW; i++) { const x = src[i * 3 + S.cls]; if (x > 0) v[i] = x; }
    return v;
  }
  // ---- メッシュの層 ----
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const layer = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.8, depthWrite: true }), NW); layer.name = 'gps-mesh'; layer.frustumCulled = false; layer.renderOrder = 4; layer.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(layer);
  // 柱は細くして、足元のタイルと分ける (街が柱に埋もれないように)
  const cols = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.88 }), NW); cols.name = 'gps-cols'; cols.frustumCulled = false; cols.renderOrder = 5; cols.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(cols);
  const idOf = new Int32Array(NW);   // インスタンス番号 → メッシュ番号
  const selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: '#00e5ff', depthTest: false })); selBox.visible = false; selBox.renderOrder = 50; scene.add(selBox);
  let widePlane = null, baseFog = scene.fog?.density ?? 0;
  if (wide?.img) {
    const [la0, lo0, la1, lo1] = wide.meta.roi, [x0, y0] = toLocal(la0, lo0), [x1, y1] = toLocal(la1, lo1), tex = new THREE.TextureLoader().load(wide.img); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const pg = new THREE.PlaneGeometry(x1 - x0, y1 - y0); pg.rotateX(-Math.PI / 2); pg.translate((x0 + x1) / 2, -1.5, -(y0 + y1) / 2);
    widePlane = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: tex, fog: false })); widePlane.name = 'gps-wide-map'; widePlane.visible = false; widePlane.renderOrder = -5; scene.add(widePlane);
  }
  let cur = null;   // { v, max, div, unit }
  function paint() {
    const M = METRICS[S.metric], v = values(), vis = S.on, wideOn = S.scope === 'wide'; layer.visible = vis; if (widePlane) widePlane.visible = vis && wideOn;
    const pos = []; for (let i = 0; i < NW; i++) if (!Number.isNaN(v[i]) && (wideOn || isCore[i] || !inBox(...wXY[i]) && S.mode === 'date')) pos.push(Math.abs(v[i]));
    const max = Math.max(1e-6, M.comp !== undefined && !M.raw ? Math.min(100, quant(pos, 0.97)) : M.comp !== undefined || M.div ? quant(pos, 0.985) : quant(pos, wideOn ? 0.998 : 0.985)), stops = M.div ? RAMP.div : RAMP[S.dark ? 'dark' : 'light'];
    const m4 = new THREE.Matrix4(), col = new THREE.Color(), H = wideOn ? 2600 : 300; let n = 0;
    for (let i = 0; i < NW; i++) {
      const x = v[i]; if (Number.isNaN(x) || (!wideOn && !isCore[i] && S.mode !== 'date')) continue; const t = Math.min(1, Math.abs(x) / max), over = Math.min(2.4, Math.sqrt(Math.abs(x) / max));   // 色は上限で止め、柱の高さは上限を超えても伸ばす if (!M.div && t < 0.004) continue; if (M.div && t < 0.03) continue;
      const [px, py] = wXY[i], inb = inBox(px, py), y0 = inb ? Math.max(0, terrainSampler(px, py)) + 1.2 : 0.4, tt = M.div ? t : Math.sqrt(t);
      const c = rampAt(stops, M.div ? 0.5 + 0.5 * Math.sign(x) * Math.sqrt(t) : tt); col.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
      m4.makeScale(MW * 0.95, wideOn ? 5 : 2, MH * 0.95); m4.setPosition(px, y0, -py); layer.setMatrixAt(n, m4); layer.setColorAt(n, col);
      const k = S.style === 'col' ? (wideOn ? 0.62 : 0.3) : 0; m4.makeScale(MW * k, S.style === 'col' ? 3 + (M.div ? t : over) * H : 0.001, MH * k); m4.setPosition(px, y0, -py); cols.setMatrixAt(n, m4); cols.setColorAt(n, col); idOf[n] = i; n++;
    }
    layer.count = n; layer.instanceMatrix.needsUpdate = true; if (layer.instanceColor) layer.instanceColor.needsUpdate = true; layer.material.opacity = wideOn ? 0.78 : S.style === 'col' ? 0.4 : 0.62;
    cols.count = n; cols.visible = vis && S.style === 'col'; cols.instanceMatrix.needsUpdate = true; if (cols.instanceColor) cols.instanceColor.needsUpdate = true;
    cur = { v, max, div: !!M.div, unit: M.unit, stops }; placeSel(); renderLegend();
  }
  function placeSel() {
    const i = S.sel ? wIdx.get(S.sel) : undefined; if (i === undefined || !S.on) { selBox.visible = false; return; }
    const [px, py] = wXY[i], inb = inBox(px, py); selBox.scale.set(MW, 60, MH); selBox.position.set(px, (inb ? Math.max(0, terrainSampler(px, py)) : 0) + 30, -py); selBox.visible = true;
  }
  // 周遊の弧
  const arcs = new THREE.Group(); arcs.name = 'gps-arcs'; scene.add(arcs);
  function drawArcs(list) {   // [{ x, y, w (0..1), color }] 会場 → 相手
    for (const o of [...arcs.children]) { arcs.remove(o); o.geometry.dispose(); o.material.dispose(); }
    const cb = combo(); if (!list || !cb) return; const [vx, vy] = V[cb.v].xy, gy = (x, y) => inBox(x, y) ? Math.max(0, terrainSampler(x, y)) + 4 : 3, A = new THREE.Vector3(vx, gy(vx, vy) + 20, -vy);
    for (const q of list) { const B = new THREE.Vector3(q.x, gy(q.x, q.y), -q.y), d = A.distanceTo(B); if (d < 150) continue; const C = A.clone().add(B).multiplyScalar(0.5); C.y += 60 + d * 0.22;
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(A, C, B), 40, 3 + q.w * (S.scope === 'wide' ? 60 : 18), 6, false), new THREE.MeshBasicMaterial({ color: q.color ?? '#ff6f91', transparent: true, opacity: 0.7, depthWrite: false, fog: false })); tube.renderOrder = 42; arcs.add(tube); }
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
  const TABS = [['map', 'マップ'], ['club', 'クラブ'], ['od', '周遊'], ['camp', '施策'], ['data', 'データ']];
  function renderLegend() {
    const lg = el.querySelector('#gp-legend'); if (!lg || !cur) return; const M = METRICS[S.metric], g = `linear-gradient(90deg, ${cur.stops.map((c, i) => `${c} ${Math.round(i / (cur.stops.length - 1) * 100)}%`).join(',')})`;
    const ticks = cur.div ? [`−${fmt(cur.max)}`, '減', '0', '増', `+${fmt(cur.max)}`] : [0, 0.25, 0.5, 0.75, 1].map(t => (cur.max >= 20 ? fmt : f1)(t * t * cur.max));
    lg.innerHTML = `<div class="an-grad" style="background:${g}"></div><div class="an-ticks">${ticks.map(t => `<span>${t}</span>`).join('')}<span class="an-unit">${cur.unit}</span></div>`;
  }
  function mapTab() {
    const M = METRICS[S.metric], daily = S.metric === 'total' || S.metric === 'out', when = S.mode === 'date' ? dlabel(S.date) : `${CLS[S.cls]}の平均${S.hour >= 0 ? `・${S.hour} 時台に着いた人` : ''}`;
    let h = `<div class="sec-title">実測の人流（250 m メッシュ）</div><select id="gp-metric" class="p-select" style="width:100%">${Object.entries(METRICS).map(([k, m]) => `<option value="${k}" ${k === S.metric ? 'selected' : ''}>${m.n}</option>`).join('')}</select>
      ${seg('gp-scope', S.scope, [['core', '中心部（3D の範囲）'], ['wide', '広域（宇都宮市と周辺）']])}${seg('gp-style', S.style, [['col', '柱'], ['tile', 'タイル']])}<div id="gp-legend"></div>`;
    if (daily) {
      h += seg('gp-mode', S.mode, [['avg', '期間の平均'], ['date', '日を選ぶ']]);
      if (S.mode === 'avg') h += seg('gp-cls', S.cls, CLS.map((n, i) => [i, n])) + (S.metric === 'total' && S.scope === 'core' ? `<div class="cal-row"><span>時間帯</span><input type="range" id="gp-hour" min="-1" max="23" step="1" value="${S.hour}" /><b>${S.hour < 0 ? '1 日' : S.hour + ' 時'}</b></div>` : '');
      else h += `<div class="cal-row"><span>日付</span><input type="range" id="gp-date" min="0" max="${N - 1}" step="1" value="${S.date}" /><b style="width:auto"></b></div><div class="btn-row" style="margin:2px 0"><button data-dd="-7">−7 日</button><button data-dd="-1">前日</button><button data-dd="1">翌日</button><button data-dd="7">+7 日</button></div>
        <div class="note" style="margin-top:0"><b style="color:#eaf4ff">${dlabel(S.date)}</b>${G.games.filter(g => g.i === S.date).map(g => `／${site.clubs.find(c => c.id === g.club)?.n ?? '試合'} vs ${esc(g.opponent ?? '')}（${esc(g.venue)}${g.attendance ? '・' + fmt(g.attendance) + ' 人' : ''}）`).join('')}。日を選ぶ表示は、中心部と 4 会場のメッシュだけです。</div>`;
    }
    h += `<div class="note">${when}。${M.comp !== undefined ? '2 年間の全期間の値。1 日の来訪者が少ないメッシュは除いています。' : M.club ? '試合日の平均 − 同じ曜日区分・同じ月の試合もイベントも無い日の平均。赤は増、青は減。' : ''}メッシュをクリックすると下に内訳を出します。</div><div id="gp-sel"></div>`;
    return h;
  }
  function selHTML() {
    if (!S.sel) return ''; const w = wIdx.get(S.sel); if (w === undefined) return ''; const ci = Cd.codes.indexOf(S.sel), comp = k => wComp[w * NCF + k];
    let h = `<div class="sec-title" style="margin-top:8px">選んだメッシュ: ${esc(placeName(S.sel))}</div><div class="an-kpis">${kpi('平日', fmt(wAvg[w * 3]), '人/日')}${kpi('土曜', fmt(wAvg[w * 3 + 1]), '人/日')}${kpi('日曜・祝日', fmt(wAvg[w * 3 + 2]), '人/日')}</div>
      <div class="gp-bars">${[['車', 0], ['鉄道', 1], ['徒歩', 2], ['県外から', 5], ['宿泊（有料）', 6], ['女性', 8]].map(([n, k]) => barRow(n, comp(k), null, 1, pct(comp(k)))).join('')}</div><div class="note" style="margin-top:2px">年代: ${['10', '20', '30', '40', '50', '60', '70'].map((a, k) => `${a} 代 ${Math.round(comp(9 + k) * 100)}%`).join('・')}</div>`;
    if (ci >= 0) { const marks = new Set(G.games.filter(g => g.v === 'brex').map(g => g.i));
      h += `<div class="sec-title" style="margin-top:6px">日別の来訪者数（白枠 = ブレックスアリーナでの試合日）</div>${calHTML(i => cDaily[ci * N + i], marks, 'gp-cal-sel', S.mode === 'date' ? S.date : -1)}
        ${lineHTML(CLS.map((n, c) => ({ n, c: ['#4da3ff', '#6fdc7a', '#ffb347'][c], v: cHour.subarray((ci * 3 + c) * 24, (ci * 3 + c + 1) * 24) })))}<div class="note" style="margin-top:0">下の線は、その時間帯に着いた人数の平均です。カレンダーの日をクリックすると、その日の地図になります。</div>`; }
    return h;
  }
  // クラブ: 試合日とそれ以外の比較
  function clubCalc(cb) {
    const gi = gameIdx(cb), groups = baseDays(gi, cb.v), vk = cb.v, tot = fld(vk, 0), c = f => cmp(i => fld(vk, f)[i], gi, groups), T = c(0);
    const sumOver = (f, idx) => idx.reduce((s, i) => s + fld(vk, f)[i], 0), bAll = groups.flatMap(q => q.bd), share = (f, idx) => sumOver(f, idx) / Math.max(1, sumOver(0, idx));
    return { gi, groups, bAll, tot, T, c, share, sumOver };
  }
  function clubTab() {
    const cb = combo(); if (!cb) return ''; const K = clubCalc(cb), { gi, groups, bAll, tot, T } = K, vk = cb.v, v = V[vk], games = G.games.filter(g => (cb.events ? g.v === vk : g.club === cb.club.id && g.v === vk));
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
    return `<select id="gp-combo" class="p-select" style="width:100%">${combos.map(c => `<option value="${c.key}" ${c.key === S.combo ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select>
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
      <div class="sec-title" style="margin-top:8px">会場に着いた時間帯</div>${lineHTML([gWk.length ? { n: `平日の${what}（${gWk.length} 日）`, c: '#4da3ff', v: hourMean(gWk) } : null, gHol.length ? { n: `土日祝の${what}（${gHol.length} 日）`, c: '#ffb347', v: hourMean(gHol) } : null, { n: '比較日', c: '#8ea2c2', v: hourMean(bAll), dash: true }].filter(Boolean))}
      <div class="sec-title" style="margin-top:8px">来訪者の内訳（橙 = ${what}、青 = 比較日）</div><div class="gp-bars">${md.map(([n, f]) => barRow(n, K.share(f, gi), K.share(f, bAll), 1, pct(K.share(f, gi)), pct(K.share(f, bAll)))).join('')}</div>
      <div class="sec-title" style="margin-top:8px">どこから来たか（居住地・${what}）</div><div class="gp-bars">${ord.map(k => barRow(cityName(v.org.cities[k]), og.a[k] / og.tot, ob.a[k] / Math.max(1, ob.tot), og.a[ord[0]] / og.tot, pct(og.a[k] / og.tot), pct(ob.a[k] / Math.max(1, ob.tot)), `${what}の合計 ${fmt(og.a[k])} 人`)).join('')}</div>
      <div class="sec-title" style="margin-top:8px">性別 × 年代（${what}の構成比。枠内の矢印は比較日との差）</div><table class="gp-mat"><tr><th></th>${['10', '20', '30', '40', '50', '60', '70', '不明'].map(a => `<th>${a}${a === '不明' ? '' : '代'}</th>`).join('')}</tr>
        ${['女性', '男性'].map((g, gi2) => `<tr><td>${g}</td>${Array.from({ length: 8 }, (_, a) => { const x = dg[gi2 * 8 + a], d = x - db[gi2 * 8 + a]; return `<td style="background:${ramp01(x / dmx)};color:${x / dmx > 0.55 ? '#111' : '#eef'}">${(x * 100).toFixed(0)}%<small>${Math.abs(d) < 0.01 ? '' : d > 0 ? '▲' : '▼'}</small></td>`; }).join('')}</tr>`).join('')}</table>
      <div class="sec-title" style="margin-top:8px">会場での滞在時間</div><div class="gp-bars">${SB.map((n, k) => barRow(n, sg[k], sb[k], Math.max(...sg, ...sb), pct(sg[k]), pct(sb[k]))).join('')}</div>
      ${lord.length ? `<div class="sec-title" style="margin-top:8px">宿泊した人の宿泊地（${what}・有料の宿）</div><div class="gp-bars">${lord.map(k => barRow(cityName(v.lodg.cities[k]), lg.a[k], null, lg.a[lord[0]], fmt(lg.a[k] / gi.length) + ' 人/日')).join('')}</div>` : ''}
      <div class="sec-title" style="margin-top:8px">${what}の一覧</div><div class="gp-scroll"><table class="p-table an-click"><tr><th style="text-align:left">日付</th><th style="text-align:left">相手</th><th>入場者</th><th>データ</th></tr>
        ${(cb.events ? gi.map(i => ({ i, opponent: G.games.filter(g => g.i === i && g.v === vk).map(g => `${g.competition ?? ''} ${g.opponent ?? ''}`).join(' / ') || '（検出）' })) : games).map(g => `<tr data-i="${g.i}"><td>${dlabel(g.i)}</td><td>${esc(g.opponent ?? '')}</td><td>${g.attendance ? fmt(g.attendance) : '—'}</td><td>${fmt(tot[g.i])}</td></tr>`).join('')}</table></div>`;
  }
  // 周遊: 試合日に、会場と同じ日に訪れた場所
  function odCalc(cb) {
    const v = V[cb.v], gi = gameIdx(cb), set = new Set(gi), od = v.od, zs = zones.map(z => ({ z, set: new Set(z.cm), g: 0, per: new Map() })), byMesh = new Float64Array(NC); let core = 0;
    for (let k = 0; k < od.cd.length; k++) { const d = od.cd[k]; if (!set.has(d)) continue; const m = od.cm[k], w = od.cw[k]; byMesh[m] += w; core += w; for (const q of zs) if (q.set.has(m)) { q.g += w; q.per.set(d, (q.per.get(d) || 0) + w); } }
    const basis = od.basis === 'games' || cb.events, wide = od.wide.map(([c, gs, gp, bs, bp]) => ({ c, g: gs / Math.max(1, od.nGame), b: bs / Math.max(1, od.nBase), pp: gp / Math.max(1, od.nGame) })).sort((a, b) => b.g - a.g);
    return { v, gi, zs, byMesh, wide, basis, visit: mean(gi.map(i => fld(cb.v, 0)[i])) };
  }
  function odTab() {
    const cb = combo(); if (!cb) return ''; const O = odCalc(cb), top = O.wide.slice(0, 18), mx = top[0]?.g || 1, n = O.gi.length || 1, what = cb.events ? 'イベント日' : '試合日';
    drawArcs(S.arcs && S.on ? top.slice(0, 14).map(q => { const w = wIdx.get(q.c), xy = w !== undefined ? wXY[w] : toLocal(...meshLL(q.c)); return { x: xy[0], y: xy[1], w: q.g / mx, color: q.g > q.b * 3 ? '#ff6f91' : '#9a7bff' }; }) : null);
    return `<select id="gp-combo" class="p-select" style="width:100%">${combos.map(c => `<option value="${c.key}" ${c.key === S.combo ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select>
      <label class="row"><input type="checkbox" id="gp-arcs" ${S.arcs ? 'checked' : ''} /><span class="chip" style="background:#ff6f91"></span>地図に弧で表示（上位 14 か所。広域にすると全体が見えます）</label>
      <div class="sec-title" style="margin-top:6px">${what}に、会場と同じ日に訪れた場所（1 日あたり）</div><div class="gp-bars">${top.map(q => barRow(shortName(q.c), q.g, q.b, mx, fmt(q.g), fmt(q.b), `${placeName(q.c)}: ${what} ${f1(q.g)} 人/日、それ以外の日 ${f1(q.b)} 人/日、前後の日 ${f1(q.pp)} 人/日`)).join('')}</div>
      <div class="note" style="margin-top:2px">橙 = ${what}の 1 日あたり、青 = それ以外の日の 1 日あたり（会場と両方を訪れた人）。桃色の弧は${what}に 3 倍以上になる場所。駅や駐車場のように行き帰りで通る場所も含まれます。</div>
      <div class="sec-title" style="margin-top:8px">中心部のエリア別（${what} 1 日あたり・会場来訪者に対する割合）</div><table class="p-table"><tr><th style="text-align:left">エリア</th><th>人/日</th><th>割合</th></tr>
        ${O.zs.filter(q => q.z.cm.length).sort((a, b) => b.g - a.g).map(q => `<tr><td>${esc(q.z.n)}</td><td>${f1(q.g / n)}</td><td>${pct(q.g / n / Math.max(1, O.visit))}</td></tr>`).join('')}</table>
      <div class="note" style="margin-top:2px">会場の来訪者は${what}の平均 約 ${fmt(O.visit)} 人。エリアは 250 m メッシュをまとめたもので、同じ人が複数のメッシュを訪れると重ねて数えます。少人数の組み合わせはデータに現れないため、実際より少なめに出ます。</div>`;
  }
  // 施策: 西口商店街 周遊キャンペーンの基準値
  function campCalc() {
    const cp = site.campaign, cb = combos.find(c => c.club.id === cp.club && c.v === 'brex') ?? combos[0], O = odCalc(cb), west = O.zs.filter(q => q.z.g === cp.to), gi = O.gi, tot = fld(cb.v, 0);
    // 西口の立ち寄り: 同じ人が複数のメッシュに出るので、合計 (延べ) は重ねて数えている。重ねない人数の下限として、その日いちばん多いメッシュの値 (w) を使う
    const wm = [...new Set(west.flatMap(q => q.z.cm))], wset = new Set(wm), gset = new Set(gi), mxDay = new Map(), sumDay = new Map(), od = O.v.od;
    for (let k = 0; k < od.cd.length; k++) { const d = od.cd[k]; if (!gset.has(d) || !wset.has(od.cm[k])) continue; const w = od.cw[k]; sumDay.set(d, (sumDay.get(d) || 0) + w); if (w > (mxDay.get(d) || 0)) mxDay.set(d, w); }
    const per = gi.map(i => ({ i, w: mxDay.get(i) || 0, s: sumDay.get(i) || 0, a: tot[i] })), rate = per.map(p => p.w / Math.max(1, p.a));
    wsum = i => wm.reduce((s, m) => s + cDaily[m * N + i], 0), groups = baseDays(gi, cb.v), areaCmp = cmp(wsum, gi, groups);
    const hour = (k, g) => { const o = new Float32Array(24); for (const m of wm) for (let h = 0; h < 24; h++) o[h] += cHG[((m * 2 + k) * 2 + g) * 24 + h]; return o; };
    return { cp, cb, O, west, gi, per, rate, wm, areaCmp, hour };
  }
  function campTab() {
    const C = campCalc(), { cp, per, rate, west, gi } = C, n = gi.length || 1, wk = per.filter(p => cls[p.i] === 0), hol = per.filter(p => cls[p.i] !== 0), r = a => mean(a.map(p => p.w / Math.max(1, p.a))), mx = Math.max(1e-6, ...rate);
    const W = 320, bw = (W - 30) / per.length, tgt = S.rate / 100, baseRate = mean(rate), arena = mean(per.map(p => p.a));
    const dates = cp.dates.map(d => { const dt = new Date(d + 'T00:00:00'), c = dt.getDay() === 0 ? 2 : dt.getDay() === 6 ? 1 : 0, sim = per.filter(p => (cls[p.i] === 0) === (c === 0)); return { d, dt, c, sim, a: mean(sim.map(p => p.a)), w: mean(sim.map(p => p.w)), lo: quant(sim.map(p => p.w), 0.25), hi: quant(sim.map(p => p.w), 0.75) }; });
    return `<div class="sec-title">${esc(cp.n)}</div><div class="note" style="margin-top:0">${esc(cp.desc)}<br>実施日: ${cp.dates.map(d => { const t = new Date(d + 'T00:00:00'); return `${t.getMonth() + 1}/${t.getDate()}（${WD[t.getDay()]}）`; }).join('、')}。出典: ${esc(cp.src)}</div>
      <div class="sec-title" style="margin-top:8px">いまの水準（2024〜2025 年のアリーナ開催 ${gi.length} 試合）</div>
      <div class="an-kpis">${kpi('アリーナの来訪者', fmt(arena), '人/試合', 'データの拡大推計')}${kpi('西口にも立ち寄った人', fmt(mean(per.map(p => p.w))), '人/試合', `少なくとも。延べ ${fmt(mean(per.map(p => p.s)))} 人`)}${kpi('立ち寄り率', (baseRate * 100).toFixed(1) + '%', '', `平日 ${(r(wk) * 100).toFixed(1)}%・土日祝 ${(r(hol) * 100).toFixed(1)}%`)}</div>
      <div class="sec-title" style="margin-top:8px">試合ごとの立ち寄り率（左から日付順）</div><svg viewBox="0 0 ${W} 86" width="100%" style="display:block" id="gp-camp-bars">${[0, 0.5, 1].map(t => `<line x1="26" x2="${W}" y1="${72 - t * 62}" y2="${72 - t * 62}" stroke="rgba(120,180,255,0.14)"/><text x="23" y="${75 - t * 62}" font-size="7.5" fill="#7d93b5" text-anchor="end">${(mx * t * 100).toFixed(1)}%</text>`).join('')}
        ${per.map((p, k) => `<rect x="${(28 + k * bw).toFixed(1)}" y="${(72 - rate[k] / mx * 62).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${(rate[k] / mx * 62).toFixed(1)}" fill="${cls[p.i] === 0 ? '#4da3ff' : '#ffb347'}" data-i="${p.i}"><title>${dlabel(p.i)} アリーナ ${fmt(p.a)} 人、西口にも ${fmt(p.w)} 人（${(rate[k] * 100).toFixed(1)}%）</title></rect>`).join('')}
        <line x1="26" x2="${W}" y1="${72 - baseRate / mx * 62}" y2="${72 - baseRate / mx * 62}" stroke="#00e5ff" stroke-dasharray="3 3"/><text x="${W - 2}" y="83" font-size="7.5" fill="#7d93b5" text-anchor="end">2024 年 1 月 → 2025 年 12 月</text></svg>
      <div class="legend"><span><i style="background:#4da3ff"></i>平日の試合</span><span><i style="background:#ffb347"></i>土日祝の試合</span><span><i style="background:#00e5ff"></i>平均</span></div>
      <div class="sec-title" style="margin-top:8px">立ち寄り先のエリア（1 試合あたり）</div><div class="gp-bars">${west.sort((a, b) => b.g - a.g).map(q => barRow(q.z.n, q.g / n, null, Math.max(1e-6, west[0].g / n), f1(q.g / n) + ' 人')).join('')}</div>
      <div class="sec-title" style="margin-top:8px">西口エリア全体の来訪者（試合日と比較日）</div><div class="an-kpis">${kpi('試合日', fmt(C.areaCmp.g), '人/日')}${kpi('比較日', fmt(C.areaCmp.b), '人/日', '同じ曜日区分・同じ月')}${kpi('差', (C.areaCmp.g >= C.areaCmp.b ? '+' : '−') + fmt(Math.abs(C.areaCmp.g - C.areaCmp.b)), '人', `${((C.areaCmp.g / Math.max(1, C.areaCmp.b) - 1) * 100).toFixed(1)}%`)}</div>
      <div class="sec-title" style="margin-top:8px">西口エリアに着いた時間帯（平日の試合日と比較日）</div>${lineHTML([{ n: '平日の試合日', c: '#4da3ff', v: C.hour(0, 0) }, { n: '平日の比較日', c: '#8ea2c2', v: C.hour(0, 1), dash: true }], { marks: [{ h: 19, n: '試合開始 19:05', c: '#ffd94d' }] })}
      ${lineHTML([{ n: '土日祝の試合日', c: '#ffb347', v: C.hour(1, 0) }, { n: '土日祝の比較日', c: '#8ea2c2', v: C.hour(1, 1), dash: true }], { marks: [{ h: 15, n: '15:05 開始が多い', c: '#ffd94d' }] })}
      <div class="sec-title" style="margin-top:8px">実施日の見込みと目標</div><table class="p-table"><tr><th style="text-align:left">実施日</th><th>似た試合</th><th>アリーナ</th><th>西口にも（いまの水準）</th></tr>
        ${dates.map(q => `<tr><td>${q.dt.getMonth() + 1}/${q.dt.getDate()}（${WD[q.dt.getDay()]}）</td><td>${q.c === 0 ? '平日' : '土日祝'} ${q.sim.length} 試合</td><td>${fmt(q.a)} 人</td><td>${fmt(q.w)} 人（${fmt(q.lo)}〜${fmt(q.hi)}）</td></tr>`).join('')}</table>
      <div class="cal-row" style="margin-top:4px"><span>目標の立ち寄り率</span><input type="range" id="gp-rate" min="0.5" max="20" step="0.5" value="${S.rate}" /><b>${S.rate}%</b></div>
      <div class="note" style="margin-top:0">立ち寄り率が <b style="color:#ffd94d">${S.rate}%</b> になると、西口にも立ち寄る人は 1 試合あたり 約 <b style="color:#ffd94d">${fmt(arena * tgt)}</b> 人（いまの ${fmt(arena * baseRate)} 人から ${arena * (tgt - baseRate) >= 0 ? '+' : '−'}${fmt(Math.abs(arena * (tgt - baseRate)))} 人）。3 日間の合計では 約 ${fmt(dates.reduce((s, q) => s + q.a * tgt, 0))} 人です。</div>
      <div class="note">ここでの「西口」は ${west.map(q => q.z.n).join('、')} の ${C.wm.length} メッシュ。${esc(cp.zoneNote ?? '')}「立ち寄り」は、アリーナのメッシュと西口のメッシュの両方に同じ日に滞在した人で、買い物をしたかどうかは分かりません。同じ人が複数のメッシュに現れるため、人数と立ち寄り率は「その日いちばん多かった 1 メッシュの人数」を使った控えめな値（少なくともこの人数）にしています。全メッシュを足した延べ人数は重ねて数えた上限の目安です。対象は市外に住む来場者だけで、宇都宮市に住む来場者は入っていません。少人数の組み合わせはデータに現れません。実施日（2026 年 12 月〜2027 年 1 月）のデータを同じ形式で取り込めば、この画面で実施日と比べられます。</div>`;
  }
  function dataTab() {
    const m = G.meta; return `<div class="sec-title">この画面のデータ</div><div class="note" style="margin-top:0">${esc(m.source)}。値は ${esc(m.unit)}。アプリには、メッシュ × 日などに集計した値だけを入れています。<br>広域 ${NW.toLocaleString()} メッシュ、中心部 ${NC} メッシュ、${N} 日分。試合は ${G.games.length} 件（公開情報）。</div>
      <div class="sec-title" style="margin-top:6px">読み方の注意</div><div class="note" style="margin-top:0">・<b style="color:#ffd94d">来訪者は「その市町の外に住む人」です。</b>宇都宮市内のメッシュでは、宇都宮市に住む人はほぼ含まれません（確認した月で 0.3%）。市民の動きを含めた総数ではありません。<br>・来訪者数は、そのメッシュに滞在した人の拡大推計です。入場者数や通行量そのものではなく、水準は大きめに出ます。人数そのものより、日やエリアの比較に向いています。<br>・「宿泊（有料）」は、宿泊費の推計が付いている人です。それ以外の滞在区分の定義は未確認で、この画面では使っていません。<br>・比較日は、試合日と同じ曜日区分・同じ月で、その会場に試合もイベントも無い日です。<br>・少人数の組み合わせはデータに現れないので、周遊や立ち寄りの人数は少なめに出ます。<br>・交通手段は不明が約 2 割あります。</div>
      ${m.notes?.length ? `<div class="sec-title" style="margin-top:6px">試合日程の補足</div><div class="note" style="margin-top:0">${m.notes.map(x => '・' + esc(x)).join('<br>')}</div>` : ''}${m.uncertain?.length ? `<div class="sec-title" style="margin-top:6px">確認できていない点</div><div class="note" style="margin-top:0">${m.uncertain.map(x => '・' + esc(x)).join('<br>')}</div>` : ''}`;
  }
  function render() {
    el.classList.toggle('closed', !S.open);
    el.innerHTML = `<div class="an-head"><b>実測</b><div class="an-tabs">${TABS.map(([k, n]) => `<button data-tab="${k}" class="${k === S.tab ? 'active' : ''}">${n}</button>`).join('')}</div><button id="gp-on" class="gp-mini ${S.on ? 'active' : ''}" title="地図のメッシュ表示">表示</button><button id="gp-toggle" class="gp-mini" title="たたむ">${S.open ? '−' : '＋'}</button></div>
      <div class="an-body">${S.tab === 'map' ? mapTab() : S.tab === 'club' ? clubTab() : S.tab === 'od' ? odTab() : S.tab === 'camp' ? campTab() : dataTab()}</div>`;
    if (S.tab !== 'od') drawArcs(null);
    const $ = id => el.querySelector('#' + id), on = (id, ev, fn) => { const e = $(id); if (e) e.addEventListener(ev, fn); }, segOn = (id, fn) => el.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener('click', () => fn(b.dataset.k)));
    el.querySelectorAll('.an-tabs button').forEach(b => b.addEventListener('click', () => set({ tab: b.dataset.tab })));
    on('gp-toggle', 'click', () => { S.open = !S.open; render(); }); on('gp-on', 'click', () => set({ on: !S.on }));
    on('gp-metric', 'change', e => set({ metric: e.target.value })); segOn('gp-scope', k => set({ scope: k })); segOn('gp-style', k => set({ style: k })); segOn('gp-mode', k => set({ mode: k })); segOn('gp-cls', k => set({ cls: +k }));
    on('gp-hour', 'input', e => { S.hour = +e.target.value; e.target.nextElementSibling.textContent = S.hour < 0 ? '1 日' : S.hour + ' 時'; paint(); });
    on('gp-date', 'change', e => set({ date: +e.target.value })); on('gp-date', 'input', e => { S.date = +e.target.value; paint(); });
    el.querySelectorAll('[data-dd]').forEach(b => b.addEventListener('click', () => set({ date: Math.max(0, Math.min(N - 1, S.date + +b.dataset.dd)) })));
    on('gp-combo', 'change', e => set({ combo: e.target.value })); on('gp-arcs', 'change', e => set({ arcs: e.target.checked }));
    on('gp-rate', 'input', e => { S.rate = +e.target.value; const sc = el.querySelector('.an-body').scrollTop; render(); el.querySelector('.an-body').scrollTop = sc; el.querySelector('#gp-rate')?.focus(); });
    const pickDay = i => set({ mode: 'date', date: i, metric: S.metric === 'out' ? 'out' : 'total' });
    el.querySelectorAll('.gp-cal rect[data-i], #gp-camp-bars rect[data-i], circle[data-i]').forEach(r => r.addEventListener('click', () => pickDay(+r.dataset.i)));
    el.querySelectorAll('tr[data-i]').forEach(r => r.addEventListener('click', () => pickDay(+r.dataset.i)));
    if (S.tab === 'map') { const s = $('gp-sel'); if (s) { s.innerHTML = selHTML(); s.querySelectorAll('.gp-cal rect[data-i]').forEach(r => r.addEventListener('click', () => pickDay(+r.dataset.i))); } renderLegend(); }
  }
  function applyScope() { setWide?.(S.scope === 'wide' && S.on); if (scene.fog) scene.fog.density = baseFog * (S.scope === 'wide' && S.on ? 0.06 : 1); }
  function set(o) {
    const before = { ...S }, sc = el.querySelector('.an-body')?.scrollTop ?? 0; Object.assign(S, o); if (!METRICS[S.metric]) S.metric = 'total'; if (S.metric !== 'total') S.hour = -1;
    if (S.scope !== before.scope || S.on !== before.on) { applyScope(); if (S.scope === 'wide' && before.scope !== 'wide' && S.on) flyTo(new THREE.Vector3(1500, 16000, 15000), new THREE.Vector3(1500, 0, 1500)); }
    paint(); render(); if (o.tab === undefined || o.tab === before.tab) { const b = el.querySelector('.an-body'); if (b) b.scrollTop = sc; }
  }
  // メッシュを選ぶ (クリック) と、カーソル位置の値
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function hit(e) { if (!S.on || !layer.count) return -1; const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, getCamera()); const h = ray.intersectObjects(cols.visible ? [cols, layer] : [layer], false)[0]; return h ? idOf[h.instanceId] : -1; }
  function pick(e) { const i = hit(e); if (i < 0) return false; S.sel = Wd.codes[i]; S.tab = 'map'; placeSel(); render(); return true; }
  const tip = document.createElement('div'); tip.id = 'gps-tip'; document.body.appendChild(tip); let lastMove = 0;
  canvas.addEventListener('pointermove', e => { const t = performance.now(); if (t - lastMove < 70 || e.buttons) { if (e.buttons) tip.style.display = 'none'; return; } lastMove = t; const i = hit(e); if (i < 0 || !cur) { tip.style.display = 'none'; return; }
    tip.style.display = 'block'; tip.style.left = e.clientX + 14 + 'px'; tip.style.top = e.clientY + 12 + 'px'; const x = cur.v[i]; tip.innerHTML = `<b>${esc(placeName(Wd.codes[i]))}</b><br>${METRICS[S.metric].n}: ${cur.div && x > 0 ? '+' : ''}${Math.abs(x) >= 20 ? fmt(x) : f1(x)} ${cur.unit}`; });
  canvas.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
  onTheme(t => { S.dark = new THREE.Color(t.bg).getHSL({}).l < 0.3 && !t.real; baseFog = scene.fog?.density ?? 0; if (widePlane) widePlane.material.color.set(S.dark ? '#5a6480' : '#ffffff'); applyScope(); paint(); });
  // 初期: いちばん新しいブレックスのアリーナ開催日
  S.date = [...G.games].reverse().find(g => g.v === 'brex')?.i ?? N - 1;
  paint(); render();
  const KEYS = ['on', 'open', 'tab', 'metric', 'scope', 'style', 'mode', 'cls', 'date', 'hour', 'combo', 'sel', 'arcs', 'rate'];
  return { set, pick, state: S, exportState: () => Object.fromEntries(KEYS.map(k => [k, S[k]])), combos, zones, V, G, clubCalc, odCalc, campCalc, values, iso, dlabel };
}
