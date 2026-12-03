// 県全域の表示 (「実測」パネルの「観光」タブ)。位置情報データの県・市町の単位の集計 (tools/gps_pref.py) を、関東〜南東北の地図の上に出す。
//   ・流入: どの都道府県から栃木県のどの市町へ来ているか (弧の太さ = 1 日あたりの人数)。隣の都県は人数で塗り分ける
//   ・周遊: 同じ日に 2 つの市町の両方を訪れた人 (市町の間の弧)
//   ・観光地: 主な観光地・駅ごとの来訪者 (県外に住む人) と、観光地どうしを同じ日に回った人 (導線)
// 弧は 2 点を結んだ演出で、実際に通った道ではない。市町の柱の高さ・色は人数。値はすべて 1 日あたりの平均 (拡大推計)
import * as THREE from 'three';
import { showReport } from './report.js';

const fmt = v => Math.round(v).toLocaleString('ja-JP'), f1 = v => (Math.round(v * 10) / 10).toLocaleString('ja-JP'), pct = v => `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dec = (b, T) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new T(u.buffer); };
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rampAt = (stops, t) => { const s = stops.map(hex), x = Math.max(0, Math.min(0.9999, t)) * (s.length - 1), i = Math.floor(x), f = x - i; return s[i].map((a, k) => (a + (s[i + 1][k] - a) * f) / 255); };
const RAMP = { light: ['#fff3c4', '#fed976', '#feb24c', '#fd8d3c', '#fc4e2a', '#e31a1c', '#b10026'], dark: ['#3b0f70', '#8c2981', '#de4968', '#fe9f6d', '#fde725'] };
const PCOL = ['#ff7a45', '#4da3ff', '#ffd94d', '#3ecf8e', '#c77dff', '#ff5fa2', '#00d4e6', '#b0e04a'], OTHER = '#9aa8c0';
const KCOL = { 社寺: '#ff7a45', 自然: '#3ecf8e', 温泉: '#ff5fa2', テーマパーク: '#c77dff', 買い物: '#ffd94d', まち歩き: '#4da3ff', 道の駅: '#b0e04a', スポーツ: '#00d4e6', 駅: '#e8eef8' };
const MODES = [['in', '他県からの流入'], ['circ', '市町の周遊'], ['spot', '観光地と導線']];

export function initPref(ctx) {
  const { scene, data: P, geo, maps, cells, header, getCamera, canvas, flyTo, onTheme, setScale, lrt, tour: TOUR } = ctx;
  const lat0 = header.origin.lat, lon0 = header.origin.lon, KX = 111320 * Math.cos(lat0 * Math.PI / 180), KY = 110940;
  const toLocal = (lat, lon) => [(lon - lon0) * KX, (lat - lat0) * KY], v3 = (lat, lon, h = 0) => { const [x, y] = toLocal(lat, lon); return new THREE.Vector3(x, h, -y); };
  // ---- データ ----
  const NP = P.prefs.length, NC = P.cities.length, NM = P.meta.months.length, ND = P.meta.days, TI = P.prefs.indexOf('栃木県'), nd = P.meta.nd, moy = P.meta.months.map(m => +m.slice(4) - 1);
  const pMonth = dec(P.pref.month, Float32Array), cPref = dec(P.city.pref, Float32Array), cHour = dec(P.city.hour, Float32Array), circ = dec(P.circ.city, Float32Array), circP = dec(P.circ.pref, Float32Array), dOut = dec(P.pref.dOut, Float32Array), dIn = dec(P.pref.dIn, Float32Array), dLodg = dec(P.pref.dLodg, Float32Array);
  const GR = P.grid, gXY = dec(GR.xy, Uint16Array), gV = dec(GR.v, Float32Array), NG = gXY.length / 2, NGF = GR.fields.length;
  const SP = P.spots?.list ?? [], NS = SP.length, sMonth = NS ? dec(P.spots.month, Float32Array) : null, sHour = NS ? dec(P.spots.hour, Float32Array) : null, sOD = P.spots?.od ?? [];
  // 観光地の県外からの来訪者 (平日・休日と月の選択に合わせる。通年は月の平均)
  const spotV = i => { if (!NS) return 0; if (S.month >= 0) return sMonth[(i * NM + S.month) * 2 + S.cls]; let t = 0; for (let m = 0; m < NM; m++) t += sMonth[(i * NM + m) * 2 + S.cls]; return t / NM; };
  // 都道府県 p から来た人 (県の単位。同じ人を 1 回だけ数える)。k: 0 平日 / 1 休日、m: −1 通年 / 0〜11 月
  const prefVal = (p, k, m) => { let s = 0, n = 0; for (let i = 0; i < NM; i++) { if (m >= 0 && moy[i] !== m) continue; for (const c of k ? [1, 2] : [0]) { s += pMonth[(p * NM + i) * 3 + c] * nd[i][c]; n += nd[i][c]; } } return n ? s / n : 0; };
  const cityPref = (c, p, k, m) => { if (m >= 0) return cPref[((c * NP + p) * 12 + m) * 2 + k]; let s = 0; for (let i = 0; i < 12; i++) s += cPref[((c * NP + p) * 12 + i) * 2 + k]; return s / 12; };
  const cityIn = (c, k, m, p = -1) => { if (p >= 0) return cityPref(c, p, k, m); let s = 0; for (let q = 0; q < NP; q++) if (q !== TI) s += cityPref(c, q, k, m); return s; };
  const circAt = (a, b, h, k) => circ[((a * NC + b) * 2 + h) * 3 + k], pair = (a, b, h, k) => a === b ? circAt(a, a, h, k) : circAt(a, b, h, k) + circAt(b, a, h, k);
  const order = [...Array(NP).keys()].filter(p => p !== TI).sort((a, b) => P.pref.tot[b] - P.pref.tot[a]), pcol = p => { const i = order.indexOf(p); return i >= 0 && i < PCOL.length ? PCOL[i] : OTHER; };
  // ---- 状態 ----
  const S = { mode: 'in', cls: 1, month: -1, pref: -1, city: -1, spot: -1, layer: 'city', home: 1, arcs: true, play: false, dark: false, gf: 0, path: 'arc', bus: true };
  let axisInfo = null;
  let shown = false, rerender = () => { };
  // ---- 下敷きの地図と都道府県の形 ----
  const grp = new THREE.Group(); grp.name = 'pref-view'; grp.visible = false; scene.add(grp);
  const plane = (img, roi, y, ro) => { const [la0, lo0, la1, lo1] = roi, [x0, y0] = toLocal(la0, lo0), [x1, y1] = toLocal(la1, lo1), tex = new THREE.TextureLoader().load(img); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, -(y0 + y1) / 2); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false })); m.renderOrder = ro; grp.add(m); return m; };
  const outer = plane(maps.outer, geo.outer, -400, -9);
  const inner = (() => {   // 県内の細かい地図は、栃木県の形に切り抜いて重ねる
    const [la0, lo0, la1, lo1] = geo.inner, [x0, y0] = toLocal(la0, lo0), [x1, y1] = toLocal(la1, lo1), tp = geo.prefs.find(q => q.n === '栃木県')?.poly[0], tex = new THREE.TextureLoader().load(maps.inner); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; if (!tp) return plane(maps.inner, geo.inner, -300, -8);
    const sh = new THREE.Shape(); for (let k = 0; k < tp.length; k += 2) { const [x, y] = toLocal(tp[k], tp[k + 1]); k ? sh.lineTo(x, y) : sh.moveTo(x, y); } const g = new THREE.ShapeGeometry(sh), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x0) / (x1 - x0), (p.getY(i) - y0) / (y1 - y0)); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false, depthTest: false })); m.position.y = -180; m.renderOrder = -6.5; grp.add(m); return m; })();
  const fills = [], lines = new THREE.Group(); grp.add(lines);
  geo.prefs.forEach((pf, p) => {
    if (!pf.poly.length) { fills.push(null); return; } const gs = [];
    for (const poly of pf.poly) { const sh = new THREE.Shape(), pts = []; for (let k = 0; k < poly.length; k += 2) { const [x, y] = toLocal(poly[k], poly[k + 1]); k ? sh.lineTo(x, y) : sh.moveTo(x, y); pts.push(new THREE.Vector3(x, -150, -y)); }
      const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2); gs.push(g); const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#6f86ad', transparent: true, opacity: 0.7, depthTest: false, fog: false })); ln.renderOrder = -6; ln.userData.tochigi = P.prefs.indexOf(pf.n) === TI; lines.add(ln); }
    const m = new THREE.Mesh(merge(gs), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false, depthTest: false, fog: false })); m.position.y = -200; m.renderOrder = -7; m.userData.pref = P.prefs.indexOf(pf.n); grp.add(m); fills.push(m);
  });
  function merge(gs) { if (gs.length === 1) return gs[0]; const pos = [], idx = []; let o = 0; for (const g of gs) { pos.push(...g.attributes.position.array); for (const i of g.index.array) idx.push(i + o); o += g.attributes.position.count; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g; }
  // 栃木県の県境に、上へ消えていく光の壁を立てる
  { const tp = geo.prefs[TI]?.poly[0]; if (tp) { const pos = [], uv = [], idx = [], Hh = 5200; for (let k = 0; k < tp.length; k += 2) { const [x, y] = toLocal(tp[k], tp[k + 1]); pos.push(x, 0, -y, x, Hh, -y); uv.push(0, 0, 0, 1); if (k) { const i = k - 2; idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const c = document.createElement('canvas'); c.width = 4; c.height = 64; const q = c.getContext('2d'), gd = q.createLinearGradient(0, 64, 0, 0); gd.addColorStop(0, 'rgba(255,255,255,0.85)'); gd.addColorStop(0.25, 'rgba(255,255,255,0.3)'); gd.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = gd; q.fillRect(0, 0, 4, 64);
    const wall = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: '#ffc400', transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })); wall.name = 'pref-wall'; wall.renderOrder = 3; grp.add(wall); } }
  // ---- 市町の柱 (1 km のマスを市町ごとに同じ高さに) と、1 km メッシュの柱 ----
  // 立体は照明に頼らず、面の向きごとの明るさを頂点色に入れておく (夜のテーマでも色が沈まない)
  const shade = g => { const n = g.attributes.normal, c = new Float32Array(n.count * 3); for (let i = 0; i < n.count; i++) { const k = n.getY(i) > 0.5 ? 1 : n.getY(i) < -0.5 ? 0.5 : 0.6 + 0.22 * Math.abs(n.getX(i)) + (n.getZ(i) > 0.3 ? 0.14 : 0); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; };
  const box = shade(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  const cellArr = dec(cells.cells, Uint8Array), NCELL = cellArr.length / 3, cellCity = new Int16Array(NCELL), codeIdx = new Map(P.cities.map((c, i) => [c.c, i])), CW = KX / 80, CH = KY / 120;
  const prism = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.94, fog: false }), NCELL); prism.name = 'pref-city'; prism.frustumCulled = false; prism.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grp.add(prism);
  const cellPos = new Float32Array(NCELL * 2); for (let i = 0; i < NCELL; i++) { const [x, y] = toLocal((cells.y0 + cellArr[i * 3 + 1] + 0.5) / 120, 100 + (cells.x0 + cellArr[i * 3] + 0.5) / 80); cellPos[i * 2] = x; cellPos[i * 2 + 1] = y; cellCity[i] = codeIdx.get(cells.cities[cellArr[i * 3 + 2]]) ?? -1; }
  const cityXY = P.cities.map((c, i) => { let sx = 0, sy = 0, n = 0; for (let k = 0; k < NCELL; k++) if (cellCity[k] === i) { sx += cellPos[k * 2]; sy += cellPos[k * 2 + 1]; n++; } return n ? [sx / n, sy / n] : toLocal(c.lat, c.lon); });
  const gcol = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, fog: false }), NG); gcol.name = 'pref-grid'; gcol.frustumCulled = false; gcol.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grp.add(gcol);
  const gPos = new Float32Array(NG * 2); for (let i = 0; i < NG; i++) { const [x, y] = toLocal(GR.lat0 + (gXY[i * 2 + 1] + 0.5) / 120, GR.lon0 + (gXY[i * 2] + 0.5) / 80); gPos[i * 2] = x; gPos[i * 2 + 1] = y; }
  // ---- 交通の軸 (高速道路と鉄道の主な路線) に流入を載せる推計 ----
  // 節点は IC・駅 (位置は公開情報) と、県外の経由地・JCT (概略の位置)。市町ごとの車と鉄道の比 (メッシュ単位の交通手段。不明を除く) で流入を分け、出発地の側の入口からいちばん近い IC・駅までの最短経路に載せる。実際に通った経路ではない
  const AX = (() => {
    const gw = new Map((TOUR?.gateways ?? []).map(g => [g.n, [g.lat, g.lon]])); if (gw.size < 20) return null;
    const N = { ...Object.fromEntries(gw), 東京: [35.69, 139.72], さいたま: [35.87, 139.65], 久喜: [36.07, 139.66], 岩舟JCT: [36.337, 139.662], 栃木都賀JCT: [36.455, 139.748], 今市: [36.715, 139.705], 白河: [37.13, 140.2], 福島: [37.75, 140.47], 桜川筑西: [36.36, 140.1], 水戸: [36.34, 140.45], 太田: [36.33, 139.37], 前橋: [36.39, 139.06],
      東京駅: [35.68, 139.77], 大宮駅: [35.906, 139.624], 南栗橋: [36.13, 139.7], 新鹿沼: [36.565, 139.742], 下今市: [36.725, 139.69], 新白河: [37.12, 140.19], 福島駅: [37.754, 140.459], 下館: [36.305, 139.98], 水戸駅: [36.37, 140.476], 前橋駅: [36.383, 139.073] };
    const chain = (...a) => a.slice(1).map((b, i) => [a[i], b]), road = [...chain('東京', 'さいたま', '久喜', '佐野藤岡IC', '岩舟JCT', '栃木IC', '栃木都賀JCT', '鹿沼IC', '宇都宮IC', '矢板IC', '西那須野塩原IC', '黒磯板室IC', '那須IC', '白河', '福島'), ...chain('岩舟JCT', '佐野田沼IC', '足利IC', '太田', '前橋'), ...chain('栃木都賀JCT', '壬生IC', '宇都宮上三川IC', '真岡IC', '桜川筑西', '水戸'), ...chain('宇都宮IC', '今市', '日光IC', '清滝IC')];
    const rail = [...chain('東京駅', '大宮駅', '小山駅', '宇都宮駅', '那須塩原駅', '新白河', '福島駅'), ...chain('小山駅', '栃木駅', '佐野駅', '足利市駅', '前橋駅'), ...chain('東京駅', '南栗橋', '栃木駅', '新栃木駅', '新鹿沼', '下今市', '東武日光駅'), ['下今市', '鬼怒川温泉駅'], ['新栃木駅', '東武宇都宮駅'], ...chain('宇都宮駅', '下今市', 'JR日光駅'), ...chain('小山駅', '下館', '水戸駅')];
    const dist = (a, b) => Math.hypot((N[a][0] - N[b][0]) * 110.9, (N[a][1] - N[b][1]) * 89.5);
    const paths = edges => { const adj = new Map(); for (const [a, b] of edges) { if (!N[a] || !N[b]) continue; (adj.get(a) ?? adj.set(a, []).get(a)).push(b); (adj.get(b) ?? adj.set(b, []).get(b)).push(a); } return { nodes: [...adj.keys()], from: s => { const d = new Map([[s, 0]]), prev = new Map(), todo = new Set(adj.keys()); while (todo.size) { let u = null; for (const x of todo) if (d.has(x) && (u == null || d.get(x) < d.get(u))) u = x; if (u == null) break; todo.delete(u); for (const w of adj.get(u)) { const nd2 = d.get(u) + dist(u, w); if (!d.has(w) || nd2 < d.get(w)) { d.set(w, nd2); prev.set(w, u); } } } return prev; } }; };
    const R = paths(road), T = paths(rail), startOf = p => { const n = P.prefs[p], c = P.cap[p]; if (n === '埼玉県') return ['さいたま', '大宮駅']; if (n === '茨城県') return ['水戸', '水戸駅']; if (['群馬県', '新潟県', '長野県', '富山県', '石川県'].includes(n)) return ['前橋', '前橋駅']; if (c[0] > 37.2) return ['福島', '福島駅']; return ['東京', '東京駅']; };
    const access = (nodes, ok) => P.cities.map((_, c) => { const la = lat0 + cityXY[c][1] / KY, lo = lon0 + cityXY[c][0] / KX; let b = null, bd = 1e9; for (const n of nodes) { if (!ok(n)) continue; const d = Math.hypot((N[n][0] - la) * 110.9, (N[n][1] - lo) * 89.5); if (d < bd) { bd = d; b = n; } } return b; });
    const inTochigi = n => gw.has(n), prevR = new Map(), prevT = new Map();
    return { N, R, T, startOf, DIR: { 東京: '東京・南関東・西日本から', さいたま: '埼玉から', 水戸: '茨城から', 前橋: '群馬・北陸・信越から', 福島: '東北・北海道から' }, accR: access(R.nodes, inTochigi), accT: access(T.nodes, inTochigi), prev: (rl, s) => { const m = rl ? prevT : prevR; if (!m.has(s)) m.set(s, (rl ? T : R).from(s)); return m.get(s); } };
  })();
  // 市町ごとの鉄道の割合 (県外から来た人。1 km メッシュの手段から)
  const railShare = (() => { const key = new Map(); for (let i = 0; i < NCELL; i++) key.set((cells.x0 + cellArr[i * 3]) + ',' + (cells.y0 + cellArr[i * 3 + 1]), cellCity[i]); const car = new Float64Array(NC), tr = new Float64Array(NC);
    for (let i = 0; i < NG; i++) { const c = key.get(Math.round((GR.lon0 - 100) * 80 + gXY[i * 2]) + ',' + Math.round(GR.lat0 * 120 + gXY[i * 2 + 1])); if (c >= 0) { car[c] += gV[i * NGF + 3]; tr[c] += gV[i * NGF + 4]; } } return P.cities.map((_, c) => tr[c] / Math.max(1e-6, car[c] + tr[c])); })();
  function axisArcs(k, m, cityAt) {
    const vol = new Map(), spoke = new Map(), ent = new Map(), add = (a, b, rl, v) => { const fwd = a < b, key = (fwd ? a + '|' + b : b + '|' + a) + '|' + rl, q = vol.get(key) ?? vol.set(key, [0, 0]).get(key); q[fwd ? 0 : 1] += v; };
    for (const p of (S.pref >= 0 ? [S.pref] : order)) { const st = AX.startOf(p); for (let c = 0; c < NC; c++) { const v = cityPref(c, p, k, m); if (!(v > 0)) continue; for (const rl of [0, 1]) { const w = v * (rl ? railShare[c] : 1 - railShare[c]), tgt = rl ? AX.accT[c] : AX.accR[c]; if (!(w > 0) || !tgt) continue; const prev = AX.prev(rl, st[rl]); (ent.get(st[0]) ?? ent.set(st[0], [0, 0]).get(st[0]))[rl] += w; let u = tgt, guard = 0; while (u !== st[rl] && prev.has(u) && guard++ < 60) { add(prev.get(u), u, rl, w); u = prev.get(u); } const sk = tgt + '|' + c + '|' + rl; spoke.set(sk, (spoke.get(sk) ?? 0) + w); } } }
    const mx = Math.max(1e-6, ...[...vol.values()].map(q => q[0] + q[1])), out = [], P3 = n => v3(AX.N[n][0], AX.N[n][1], 3000);
    for (const [key, q] of vol) { const [a, b, rl] = key.split('|'), v = q[0] + q[1], A = q[0] >= q[1] ? a : b, B = q[0] >= q[1] ? b : a; out.push({ a: P3(A), b: P3(B), r: 220 + 2400 * Math.sqrt(v / mx), c: +rl ? '#3d9bff' : '#ff9a3c', lift: 0.03, v, rl: +rl }); }
    for (const [key, v] of spoke) { const [n, c, rl] = key.split('|'); if (v < mx * 0.004) continue; out.push({ a: P3(n), b: cityAt(+c, anim.ct[+c] + 200), r: 150 + 1500 * Math.sqrt(v / mx), c: +rl ? '#8cc8ff' : '#ffc27a', lift: 0.16 }); }
    return { arcs: out, vol, mx, ent };
  }
  // 高さと色は、目標の値へなめらかに寄せる
  const anim = { ch: new Float32Array(NC), ct: new Float32Array(NC), cc: new Float32Array(NC * 3), cct: new Float32Array(NC * 3), gh: new Float32Array(NG), gt: new Float32Array(NG), gc: new Float32Array(NG * 3), live: 0 };
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  function writeInst() {
    for (let i = 0; i < NCELL; i++) { const c = cellCity[i], h = c < 0 ? 1 : Math.max(1, anim.ch[c]); m4.makeScale(CW * 0.985, h, CH * 0.985); m4.setPosition(cellPos[i * 2], 0, -cellPos[i * 2 + 1]); prism.setMatrixAt(i, m4); if (c >= 0) { col.setRGB(anim.cc[c * 3], anim.cc[c * 3 + 1], anim.cc[c * 3 + 2], THREE.SRGBColorSpace); prism.setColorAt(i, col); } }
    prism.instanceMatrix.needsUpdate = true; if (prism.instanceColor) prism.instanceColor.needsUpdate = true;
    for (let i = 0; i < NG; i++) { m4.makeScale(CW * 0.78, Math.max(1, anim.gh[i]), CH * 0.78); m4.setPosition(gPos[i * 2], 0, -gPos[i * 2 + 1]); gcol.setMatrixAt(i, m4); col.setRGB(anim.gc[i * 3], anim.gc[i * 3 + 1], anim.gc[i * 3 + 2], THREE.SRGBColorSpace); gcol.setColorAt(i, col); }
    gcol.instanceMatrix.needsUpdate = true; if (gcol.instanceColor) gcol.instanceColor.needsUpdate = true;
  }
  // ---- 弧 (流れる帯の管) ----
  const flowTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 4; const g = c.getContext('2d'), gd = g.createLinearGradient(0, 0, 256, 0); gd.addColorStop(0, 'rgba(255,255,255,0.22)'); gd.addColorStop(0.75, 'rgba(255,255,255,0.75)'); gd.addColorStop(0.97, 'rgba(255,255,255,1)'); gd.addColorStop(1, 'rgba(255,255,255,0.22)'); g.fillStyle = gd; g.fillRect(0, 0, 256, 4); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const arcMesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: flowTex, vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide })); arcMesh.name = 'pref-arcs'; arcMesh.frustumCulled = false; arcMesh.renderOrder = 8; grp.add(arcMesh);
  function buildArcs(list) {   // list: [{ a: Vector3, b: Vector3, r, c: '#rrggbb', lift }]
    const pos = [], uv = [], colr = [], idx = [], SEG = 30, RAD = 6, a = new THREE.Vector3(), t = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), cc = new THREE.Color(); let o = 0;
    for (const A of list) {
      const d = A.a.distanceTo(A.b), mid = A.a.clone().add(A.b).multiplyScalar(0.5); mid.y += d * (A.lift ?? 0.32) + 1500; const curve = new THREE.QuadraticBezierCurve3(A.a, mid, A.b), tile = Math.max(1, Math.round(d / 26000)); cc.set(A.c);
      for (let s = 0; s <= SEG; s++) { const u = s / SEG; curve.getPoint(u, a); curve.getTangent(u, t); side.crossVectors(t, UP).normalize(); up.crossVectors(side, t).normalize(); const r = A.r * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.08)));
        for (let k = 0; k < RAD; k++) { const th = k / RAD * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th); pos.push(a.x + r * (cs * side.x + sn * up.x), a.y + r * (cs * side.y + sn * up.y), a.z + r * (cs * side.z + sn * up.z)); uv.push(u * tile, k / RAD); colr.push(cc.r, cc.g, cc.b); }
        if (s) for (let k = 0; k < RAD; k++) { const i0 = o + (s - 1) * RAD + k, i1 = o + (s - 1) * RAD + (k + 1) % RAD, j0 = i0 + RAD, j1 = i1 + RAD; idx.push(i0, j0, i1, i1, j0, j1); } }
      o += (SEG + 1) * RAD;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setIndex(idx); arcMesh.geometry.dispose(); arcMesh.geometry = g;
  }
  // ---- 目印 (都道府県の柱、観光地のピン) と ラベル ----
  const cyl = shade(new THREE.CylinderGeometry(1, 1, 1, 20).translate(0, 0.5, 0));
  const pillars = P.prefs.map((n, p) => { const m = new THREE.Mesh(cyl, new THREE.MeshBasicMaterial({ color: pcol(p), vertexColors: true, transparent: true, opacity: 0.9, fog: false })); m.userData.pref = p; m.visible = false; grp.add(m); return m; });
  // 市町営バスの路線 (公開の GTFS)。便数で幅を変えた帯にして地面に置く
  const BUS = TOUR?.bus?.lines?.length ? TOUR.bus : null, busMesh = (() => { if (!BUS) return null; const pos = [], colr = [], mxT = Math.max(1, ...BUS.lines.map(l => Math.max(l.wk, l.hol))), c = new THREE.Color();
    for (const l of BUS.lines) { const t = Math.sqrt(Math.max(l.wk, l.hol) / mxT), w = 90 + 330 * t; c.set('#0f9d76').lerp(new THREE.Color('#7dffd0'), t); const P2 = []; for (let i = 0; i < l.p.length; i += 2) P2.push(v3(l.p[i], l.p[i + 1], 260));
      for (let i = 1; i < P2.length; i++) { const a = P2[i - 1], b = P2[i], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz); if (L < 1 || L > 30000) continue; const nx = -dz / L * w, nz = dx / L * w; pos.push(a.x + nx, a.y, a.z + nz, a.x - nx, a.y, a.z - nz, b.x + nx, b.y, b.z + nz, b.x + nx, b.y, b.z + nz, a.x - nx, a.y, a.z - nz, b.x - nx, b.y, b.z - nz); for (let j = 0; j < 6; j++) colr.push(c.r, c.g, c.b); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, fog: false })); m.name = 'pref-bus'; m.renderOrder = 6; m.visible = false; grp.add(m); return m; })();
  const pin = new THREE.InstancedMesh(shade(new THREE.CylinderGeometry(0.5, 1, 1, 10).translate(0, 0.5, 0)), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, fog: false }), Math.max(1, NS)); pin.name = 'pref-spots'; pin.frustumCulled = false; pin.count = 0; grp.add(pin);
  const labels = new THREE.Group(); grp.add(labels);
  function label(text, sub, pos, o = {}) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), F = 44, f2 = 32; g.font = `600 ${F}px sans-serif`; const w1 = g.measureText(text).width; g.font = `${f2}px sans-serif`; const w2 = sub ? g.measureText(sub).width : 0, W = Math.ceil(Math.max(w1, w2) + 36), H = sub ? 108 : 64; c.width = W; c.height = H;
    g.fillStyle = o.bg ?? 'rgba(8,12,24,0.82)'; g.beginPath(); g.roundRect(0, 0, W, H, 14); g.fill(); if (o.c) { g.fillStyle = o.c; g.fillRect(0, 0, 10, H); }
    g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = `600 ${F}px sans-serif`; g.fillStyle = '#ffffff'; g.fillText(text, W / 2 + (o.c ? 4 : 0), 34); if (sub) { g.font = `${f2}px sans-serif`; g.fillStyle = o.sc ?? '#ffd08a'; g.fillText(sub, W / 2 + (o.c ? 4 : 0), 82); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, fog: false, transparent: true })); s.position.copy(pos); s.center.set(0.5, 0); s.renderOrder = 60; s.userData = { asp: W / H, k: (o.k ?? 1) * (sub ? 1 : 0.6) }; labels.add(s); return s;
  }
  const clearLabels = () => { for (const s of [...labels.children]) { s.material.map.dispose(); s.material.dispose(); labels.remove(s); } };
  // ---- 塗り直し ----
  let cur = { max: 1, unit: '人/日', stops: RAMP.light, title: '' }, pinIdx = [];
  const far = p => { const c = P.cap[p], o = geo.outer; return c[0] < o[0] || c[0] > o[2] || c[1] < o[1] || c[1] > o[3]; };
  const edge = p => { const c = P.cap[p], o = geo.outer, t = P.cap[TI], dl = c[0] - t[0], dn = c[1] - t[1]; let k = 1; if (dl > 0) k = Math.min(k, (o[2] - 0.12 - t[0]) / dl); if (dl < 0) k = Math.min(k, (o[0] + 0.12 - t[0]) / dl); if (dn > 0) k = Math.min(k, (o[3] - 0.12 - t[1]) / dn); if (dn < 0) k = Math.min(k, (o[1] + 0.12 - t[1]) / dn); return [t[0] + dl * k, t[1] + dn * k]; };   // 地図の外の都道府県は、その方向の地図の端に置く
  const capLL = p => far(p) ? edge(p) : P.cap[p];
  function paint() {
    if (!shown) return; const axisOn = S.mode === 'in' && S.arcs && S.path === 'axis' && !!AX, k = S.cls, m = S.month, stops = RAMP[S.dark ? 'dark' : 'light'], arcs = [], HMAX = 15000; clearLabels(); pinIdx = [];
    const cityAt = (c, h) => new THREE.Vector3(cityXY[c][0], h, -cityXY[c][1]);
    // 市町の値
    let cv = new Float32Array(NC), title = '', pv = null;
    if (S.mode === 'in') { for (let c = 0; c < NC; c++) cv[c] = cityIn(c, k, m, S.pref); title = S.pref >= 0 ? `${P.prefs[S.pref]}から来た人` : '県外から来た人'; }
    else if (S.mode === 'circ') { const kk = S.cls; if (S.city >= 0) { for (let c = 0; c < NC; c++) cv[c] = c === S.city ? 0 : pair(S.city, c, S.home, kk); title = `${P.cities[S.city].n}と同じ日に訪れた人`; } else { for (let c = 0; c < NC; c++) for (let d = 0; d < NC; d++) if (c !== d) cv[c] += pair(c, d, S.home, kk); title = 'ほかの市町と同じ日に訪れた人（のべ）'; } }
    else { for (let c = 0; c < NC; c++) cv[c] = cityIn(c, k, m); title = '県外から来た人'; }
    const cmax = Math.max(1e-6, ...cv), useCity = S.layer === 'city';
    for (let c = 0; c < NC; c++) { const t = Math.sqrt(cv[c] / cmax); anim.ct[c] = useCity ? 250 + HMAX * t * (S.mode === 'spot' ? 0.25 : axisOn ? 0.16 : 1) : 1; const rgb = S.mode === 'circ' && c === S.city ? [1, 1, 1] : rampAt(stops, t); anim.cct.set(rgb, c * 3); }
    prism.visible = useCity; gcol.visible = !useCity;
    if (!useCity) { const f = S.gf, vals = new Float32Array(NG); let mx = 0; const srt = []; for (let i = 0; i < NG; i++) { vals[i] = gV[i * NGF + f]; if (vals[i] > 0) srt.push(vals[i]); } srt.sort((a, b) => a - b); mx = Math.max(1e-6, srt[Math.floor(srt.length * 0.997)] ?? 1);
      for (let i = 0; i < NG; i++) { const t = Math.min(1, Math.sqrt(vals[i] / mx)); anim.gt[i] = vals[i] > 0 ? 120 + 13000 * t * t : 1; anim.gc.set(rampAt(stops, t), i * 3); } cur = { max: mx, unit: '人/日', stops, title: `1 km メッシュ: ${GR.fields[f]}` }; }
    else cur = { max: cmax, unit: '人/日', stops, title };
    anim.live = 1;
    // 都道府県の塗り分けと柱 (流入)
    pv = P.prefs.map((_, p) => p === TI ? 0 : prefVal(p, k, m)); const pmax = Math.max(1e-6, ...pv);
    fills.forEach((f, p) => { if (!f) return; const on = S.mode === 'in' && p !== TI; f.visible = on || p !== TI; if (p === TI) { f.visible = false; return; } const t = Math.sqrt(pv[p] / pmax); if (on) { f.material.color.setRGB(...rampAt(stops, t), THREE.SRGBColorSpace); f.material.opacity = (S.pref < 0 || S.pref === p ? (S.dark ? 0.42 : 0.62) : 0.18); } else { f.material.color.set(S.dark ? '#0a1020' : '#eef2f8'); f.material.opacity = 0.55; } });
    pillars.forEach((pl, p) => { const on = S.mode === 'in' && !axisOn && p !== TI && pv[p] >= pmax * 0.004 && (S.pref < 0 || S.pref === p); pl.visible = on; if (!on) return; const [la, lo] = capLL(p), h = 2000 + 34000 * Math.sqrt(pv[p] / pmax), r = far(p) ? 2200 : 3300; pl.position.copy(v3(la, lo, 0)); pl.scale.set(r, h, r); pl.material.color.set(pcol(p)); pl.material.opacity = far(p) ? 0.6 : 0.9;
      label(P.prefs[p] + (far(p) ? ' 方面' : ''), `${fmt(pv[p])} 人/日`, v3(la, lo, h + 1500), { c: pcol(p), k: 0.6 + 0.6 * Math.sqrt(pv[p] / pmax) }); });
    // 弧
    axisInfo = null; if (axisOn) { const r = axisArcs(k, m, cityAt); arcs.push(...r.arcs); axisInfo = r; for (const [st, q] of r.ent) { const [la, lo] = AX.N[st]; label(AX.DIR[st], `車 ${fmt(q[0])}・鉄道 ${fmt(q[1])} 人/日`, v3(la, lo, 5200), { k: 0.8, sc: '#ffd9a8' }); } for (const n of ['佐野藤岡IC', '宇都宮IC', '那須IC', '日光IC', '真岡IC', '足利IC', '小山駅', '宇都宮駅', '那須塩原駅', '東武日光駅', '鬼怒川温泉駅']) if (AX.N[n]) label(n, '', v3(AX.N[n][0], AX.N[n][1], 4200), { k: 0.5, bg: 'rgba(40,52,74,0.78)' }); }
    else if (S.mode === 'in' && S.arcs) { const list = []; for (const p of (S.pref >= 0 ? [S.pref] : order.slice(0, 14))) for (let c = 0; c < NC; c++) { const v = cityPref(c, p, k, m); if (v > 0) list.push([v, p, c]); } list.sort((a, b) => b[0] - a[0]); const top = list.slice(0, S.pref >= 0 ? 18 : 44), mx = top[0]?.[0] ?? 1;
      for (const [v, p, c] of top) { const [la, lo] = capLL(p); arcs.push({ a: v3(la, lo, 600), b: cityAt(c, anim.ct[c] + 300), r: 220 + 1350 * Math.sqrt(v / mx), c: pcol(p), lift: 0.3 }); } }
    if (S.mode === 'circ') { const list = [], kk = S.cls; if (S.city >= 0) { for (let c = 0; c < NC; c++) if (c !== S.city) list.push([pair(S.city, c, S.home, kk), S.city, c]); } else for (let a = 0; a < NC; a++) for (let b = a + 1; b < NC; b++) list.push([pair(a, b, S.home, kk), a, b]);
      list.sort((x, y) => y[0] - x[0]); const top = list.slice(0, S.city >= 0 ? 14 : 42).filter(x => x[0] > 0), mx = top[0]?.[0] ?? 1; for (const [v, a, b] of top) arcs.push({ a: cityAt(a, anim.ct[a] + 200), b: cityAt(b, anim.ct[b] + 200), r: 180 + 1250 * Math.sqrt(v / mx), c: rgbHex(rampAt(S.dark ? RAMP.dark : ['#7fd3ff', '#2f9bff', '#1456d8', '#7a2fd0'], Math.sqrt(v / mx))), lift: 0.42 });
      if (S.city >= 0 && S.home) { const pl = []; for (let p = 0; p < NP; p++) if (p !== TI) pl.push([circP[(S.city * NP + p) * 2], p]); pl.sort((x, y) => y[0] - x[0]); const pm = pl[0]?.[0] || 1; for (const [v, p] of pl.slice(0, 6)) { if (v <= 0) continue; const [la, lo] = capLL(p); arcs.push({ a: cityAt(S.city, anim.ct[S.city] + 200), b: v3(la, lo, 600), r: 200 + 1100 * Math.sqrt(v / pm), c: '#ff9f43', lift: 0.25 }); label(P.prefs[p], `${fmt(v)} 人/日`, v3(la, lo, 3000), { c: '#ff9f43', k: 0.7 }); } } }
    // 市町のラベル (値の大きい順)
    const lab = [...Array(NC).keys()].sort((a, b) => cv[b] - cv[a]).slice(0, S.mode === 'spot' ? 0 : S.mode === 'circ' ? 7 : 9); if (S.city >= 0 && !lab.includes(S.city) && S.mode !== 'spot') lab.push(S.city);
    for (const c of lab) label(P.cities[c].n, c === S.city && S.mode === 'circ' ? '選択中' : `${fmt(cv[c])} 人/日`, cityAt(c, (useCity ? anim.ct[c] : 800) + 700), { k: 0.55 + 0.3 * Math.sqrt(cv[c] / cmax), sc: '#bfe3ff' });
    if (busMesh) busMesh.visible = S.mode === 'spot' && S.bus;
    // 観光地のピンと導線
    pin.count = 0;
    if (S.mode === 'spot' && NS) { const kI = k ? 3 : 2, sv = SP.map((_, i) => spotV(i)), smax = Math.max(1e-6, ...sv); let n = 0; const top = new Set([...SP.keys()].sort((a, b) => sv[b] - sv[a]).slice(0, 16)); const hOf = i => 1800 + 20000 * Math.sqrt(sv[i] / smax), at = (i, h) => v3(SP[i].lat, SP[i].lon, h);
      SP.forEach((s, i) => { const h = hOf(i); m4.makeScale(s.gw ? 520 : 760, h, s.gw ? 520 : 760); const q = at(i, 0); m4.setPosition(q.x, 0, q.z); pin.setMatrixAt(n, m4); col.set(i === S.spot ? '#ffffff' : s.gw ? KCOL.駅 : KCOL[s.kind] ?? '#ffb347'); pin.setColorAt(n, col); pinIdx[n++] = i;
        if (top.has(i) || i === S.spot) label(s.n, `${fmt(sv[i])} 人/日`, at(i, h + 500), { c: s.gw ? KCOL.駅 : KCOL[s.kind] ?? '#ffb347', k: 0.42 + 0.4 * Math.sqrt(sv[i] / smax) }); });
      pin.count = n; pin.instanceMatrix.needsUpdate = true; if (pin.instanceColor) pin.instanceColor.needsUpdate = true;
      if (S.arcs) { const list = sOD.filter(r => S.spot < 0 || r[0] === S.spot || r[1] === S.spot).map(r => [r[kI], r[0], r[1]]).filter(x => x[0] > 0).sort((x, y) => y[0] - x[0]).slice(0, S.spot >= 0 ? 16 : 60), mx = list[0]?.[0] ?? 1;
        for (const [v, a, b] of list) arcs.push({ a: at(a, hOf(a) * 0.5), b: at(b, hOf(b) * 0.5), r: 150 + 900 * Math.sqrt(v / mx), c: rgbHex(rampAt(S.dark ? RAMP.dark : ['#ffd94d', '#ff9f43', '#ff5f6d', '#c2185b'], Math.sqrt(v / mx))), lift: 0.38 }); } }
    if (S.mode === 'spot') for (const gwy of TOUR?.gateways ?? []) if (gwy.kind === 'IC' && gwy.lat) label(gwy.n.replace(/インターチェンジ$/, 'IC'), '', v3(gwy.lat, gwy.lon, 300), { k: 0.5, bg: 'rgba(40,52,74,0.78)' });
    buildArcs(arcs); arcMesh.visible = arcs.length > 0;
    for (const ln of lines.children) { ln.material.color.set(ln.userData.tochigi ? '#ffc400' : S.dark ? '#5d77a8' : '#6f86ad'); ln.material.opacity = ln.userData.tochigi ? 1 : 0.7; }
    outer.material.color.set(S.dark ? '#39425c' : '#dfe4ec'); inner.material.color.set(S.dark ? '#59637f' : '#ffffff'); arcMesh.material.blending = S.dark ? THREE.AdditiveBlending : THREE.NormalBlending; arcMesh.material.opacity = S.dark ? 0.5 : 0.95;
  }
  const rgbHex = c => '#' + c.map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
  // ---- パネル ----
  const seg = (id, curv, items) => `<div class="seg-row" id="${id}" style="margin:3px 0">${items.map(([k, n]) => `<button data-k="${k}" class="${String(k) === String(curv) ? 'active' : ''}">${n}</button>`).join('')}</div>`;
  const kpi = (n, v, u, s) => `<div class="an-kpi"><span>${n}</span><b>${v}</b><i>${u}</i><em>${s ?? ''}</em></div>`;
  const bar = (label, a, b, mx, ta, tb, attr = '', c = '#ffb347') => `<div class="gp-bar" ${attr}><span>${label}</span><div><i style="width:${Math.min(100, a / mx * 100)}%;background:${c}"></i>${b != null ? `<i style="width:${Math.min(100, b / mx * 100)}%;background:#4da3ff"></i>` : ''}</div><b>${ta}${tb != null ? `<em>${tb}</em>` : ''}</b></div>`;
  function monthLine(series, h = 82) {   // series: [{ n, c, v[NM] }]
    const W = 320, L = 30, mx = Math.max(1e-6, ...series.flatMap(s => [...s.v])), X = i => L + (i + 0.5) / NM * (W - L - 4), Y = v => h - 13 - v / mx * (h - 22);
    let svg = [0, 0.5, 1].map(t => `<line x1="${L}" x2="${W - 4}" y1="${Y(mx * t)}" y2="${Y(mx * t)}" stroke="rgba(120,180,255,0.14)"/><text x="${L - 3}" y="${Y(mx * t) + 3}" font-size="7.5" fill="#7d93b5" text-anchor="end">${fmt(mx * t)}</text>`).join('');
    P.meta.months.forEach((ym, i) => { if (+ym.slice(4) % 3 === 1) svg += `<text x="${X(i)}" y="${h - 2}" font-size="7.5" fill="#7d93b5" text-anchor="middle">${+ym.slice(4) === 1 ? ym.slice(2, 4) + '年' : ''}${+ym.slice(4)}月</text>`; });
    if (S.month >= 0) moy.forEach((mo, i) => { if (mo === S.month) svg += `<rect x="${X(i) - 5}" y="6" width="10" height="${h - 19}" fill="rgba(255,196,0,0.14)"/>`; });
    for (const s of series) svg += `<polyline fill="none" stroke="${s.c}" stroke-width="1.7" points="${[...s.v].map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>`;
    return `<svg viewBox="0 0 ${W} ${h}" width="100%" style="display:block">${svg}</svg><div class="legend">${series.map(s => `<span><i style="background:${s.c}"></i>${s.n}</span>`).join('')}</div>`;
  }
  function hourLine(series, h = 70) { const W = 320, L = 30, mx = Math.max(1e-6, ...series.flatMap(s => [...s.v])), X = i => L + (i + 0.5) / 24 * (W - L - 4), Y = v => h - 13 - v / mx * (h - 20); let svg = ''; for (const t of [0, 6, 12, 18, 23]) svg += `<text x="${X(t)}" y="${h - 2}" font-size="7.5" fill="#7d93b5" text-anchor="middle">${t}時</text>`; svg += `<text x="${L - 3}" y="${Y(mx) + 3}" font-size="7.5" fill="#7d93b5" text-anchor="end">${fmt(mx)}</text>`;
    for (const s of series) svg += `<polyline fill="none" stroke="${s.c}" stroke-width="1.7" points="${[...s.v].map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>`; return `<svg viewBox="0 0 ${W} ${h}" width="100%" style="display:block">${svg}</svg><div class="legend">${series.map(s => `<span><i style="background:${s.c}"></i>${s.n}</span>`).join('')}</div>`; }
  function calendar() {   // 日ごとの県外からの来訪者 (月 × 日)
    const cw = 9.6, chh = 5.2, L = 22, W = L + 31 * cw + 2, H = NM * chh + 10, srt = [...dOut].filter(v => v > 0).sort((a, b) => a - b), lo = srt[Math.floor(srt.length * 0.02)] ?? 0, hi = srt[Math.floor(srt.length * 0.99)] ?? 1, d0 = new Date(P.meta.start + 'T00:00:00'); let svg = '';
    for (let i = 0; i < ND; i++) { const d = new Date(d0.getTime() + i * 864e5), mIdx = (d.getFullYear() - d0.getFullYear()) * 12 + d.getMonth() - d0.getMonth(), t = Math.max(0, Math.min(1, (dOut[i] - lo) / (hi - lo))), c = rampAt(RAMP.dark, t).map(x => Math.round(x * 255));
      svg += `<rect x="${(L + (d.getDate() - 1) * cw).toFixed(1)}" y="${(mIdx * chh).toFixed(1)}" width="${cw - 0.7}" height="${chh - 0.6}" fill="rgb(${c})"><title>${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}（${'日月火水木金土'[d.getDay()]}） 県外から ${fmt(dOut[i])} 人、うち宿泊 ${fmt(dLodg[i])} 人</title></rect>`; }
    P.meta.months.forEach((ym, i) => { if (+ym.slice(4) % 3 === 1) svg += `<text x="${L - 2}" y="${(i * chh + 4.6).toFixed(1)}" font-size="6" fill="#7d93b5" text-anchor="end">${ym.slice(2, 4)}/${+ym.slice(4)}</text>`; });
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block">${svg}</svg><div class="note" style="margin-top:0">横 = 日（1〜31）、縦 = 月。明るいほど多い。連休・お盆・紅葉の時期に山が出ます。</div>`;
  }
  const clsName = () => S.cls ? '休日' : '平日', monName = () => S.month < 0 ? '通年' : `${S.month + 1} 月`;
  function head() {
    const lg = `<div class="an-grad" style="background:linear-gradient(90deg, ${cur.stops.map((c, i) => `${c} ${Math.round(i / (cur.stops.length - 1) * 100)}%`).join(',')})"></div><div class="an-ticks">${[0, 0.25, 0.5, 0.75, 1].map(t => `<span>${fmt(t * t * cur.max)}</span>`).join('')}<span class="an-unit">${cur.unit}</span></div>`;
    return `<div class="sec-title">県全域（位置情報データ・1 日あたり）</div>${seg('pv-mode', S.mode, MODES)}${seg('pv-cls', S.cls, [[0, '平日'], [1, '休日（土日祝）']])}
      <div style="display:flex;gap:4px;align-items:center;margin:3px 0"><select id="pv-month" style="flex:1"><option value="-1">通年</option>${[...Array(12).keys()].map(i => `<option value="${i}" ${i === S.month ? 'selected' : ''}>${i + 1} 月</option>`).join('')}</select><button id="pv-play" class="gp-mini ${S.play ? 'active' : ''}">${S.play ? '■ 停止' : '▶ 月を送る'}</button></div>
      ${seg('pv-layer', S.layer, [['city', '市町の柱'], ['grid', '1 km メッシュ']])}${S.layer === 'grid' ? `<select id="pv-gf" style="width:100%;margin:2px 0">${GR.fields.map((f, i) => `<option value="${i}" ${i === S.gf ? 'selected' : ''}>${f}</option>`).join('')}</select>` : ''}
      <div class="note" style="margin-top:2px;color:#c6d4e8">${esc(cur.title)}（${clsName()}・${monName()}）</div>${lg}<label style="display:block;font-size:10px;color:#9fb3d1;margin:4px 0"><input type="checkbox" id="pv-arcs" ${S.arcs ? 'checked' : ''}> 流れの線を出す</label>${S.mode === 'in' && AX ? seg('pv-path', S.path, [['arc', '出発地から直接（弧）'], ['axis', '高速・鉄道に載せる（推計）']]) : ''}<button id="pv-report" class="gp-mini" style="width:100%;margin:4px 0 2px;padding:5px 0;color:#ffd94d;border-color:rgba(255,196,0,0.45)">この画面を 1 枚のレポートにする（PNG・印刷）</button>`;
  }
  function inTab() {
    const k = S.cls, m = S.month, pv = P.prefs.map((_, p) => p === TI ? 0 : prefVal(p, k, m)), tot = pv.reduce((a, b) => a + b, 0), inn = prefVal(TI, k, m), lodgAll = P.pref.lodg.reduce((a, b, p) => a + (p === TI ? 0 : b), 0), totAll = P.pref.tot.reduce((a, b, p) => a + (p === TI ? 0 : b), 0);
    const top = order.slice(0, 12), mx = Math.max(1e-6, ...top.map(p => Math.max(prefVal(p, 0, m), prefVal(p, 1, m)))), sel = S.pref;
    const series = sel >= 0 ? [{ n: `${P.prefs[sel]}・平日`, c: '#ffb347', v: P.meta.months.map((_, i) => pMonth[(sel * NM + i) * 3]) }, { n: '日曜・祝日', c: '#4da3ff', v: P.meta.months.map((_, i) => pMonth[(sel * NM + i) * 3 + 2]) }]
      : [{ n: '県外の合計・平日', c: '#ffb347', v: P.meta.months.map((_, i) => order.reduce((a, p) => a + pMonth[(p * NM + i) * 3], 0)) }, { n: '日曜・祝日', c: '#4da3ff', v: P.meta.months.map((_, i) => order.reduce((a, p) => a + pMonth[(p * NM + i) * 3 + 2], 0)) }];
    const cv = P.cities.map((c, i) => [i, cityIn(i, 0, m, sel), cityIn(i, 1, m, sel)]).sort((a, b) => b[1 + k] - a[1 + k]).slice(0, 12), cmx = Math.max(1e-6, ...cv.map(x => Math.max(x[1], x[2])));
    const hc = P.pref.homeCity.filter(r => sel < 0 || +r[0].slice(0, 2) === sel + 1).slice(0, 10), hmx = Math.max(1e-6, ...hc.map(r => Math.max(r[4], r[5]))), dm = P.pref.demo[1], dmx = Math.max(1e-6, ...dm.flat().slice(0, 7), ...dm[1].slice(0, 7));
    const ci = S.city;
    return `<div class="an-kpis">${kpi('県外から', fmt(tot), '人/日', `${clsName()}・${monName()}`)}${kpi('県外の割合', pct(tot / Math.max(1, tot + inn)), '', '県内の移動を含む全体のうち')}${kpi('うち宿泊', pct(lodgAll / Math.max(1, totAll)), '', `約 ${fmt(lodgAll)} 人/日（通年）`)}</div>
      ${axisInfo ? axisHTML() : ''}<div class="sec-title" style="margin-top:8px">どこから（都道府県。押すと絞り込み）</div><div class="gp-bars an-click">${top.map(p => bar(`<i class="an-dot" style="background:${pcol(p)}"></i>${P.prefs[p]}`, prefVal(p, 0, m), prefVal(p, 1, m), mx, fmt(prefVal(p, 0, m)), fmt(prefVal(p, 1, m)), `data-p="${p}" style="cursor:pointer${p === sel ? ';outline:1px solid #ffc400;border-radius:4px' : ''}"`)).join('')}</div>
      <div class="legend"><span><i style="background:#ffb347"></i>平日</span><span><i style="background:#4da3ff"></i>休日</span>${sel >= 0 ? '<span id="pv-clear" style="cursor:pointer;color:#ffd94d">× 絞り込みを外す</span>' : ''}</div>
      <div class="sec-title" style="margin-top:8px">月ごとの推移（${sel >= 0 ? P.prefs[sel] : '県外の合計'}）</div>${monthLine(series)}
      <div class="sec-title" style="margin-top:8px">どこへ（市町。${sel >= 0 ? P.prefs[sel] + 'から' : '県外から'}）</div><div class="gp-bars an-click">${cv.map(([i, a, b]) => bar(esc(P.cities[i].n), a, b, cmx, fmt(a), fmt(b), `data-c="${i}" style="cursor:pointer${i === ci ? ';outline:1px solid #ffc400;border-radius:4px' : ''}"`)).join('')}</div>
      <div class="note" style="margin-top:2px">市町ごとの人数は、同じ人が 2 つの市町を訪れると両方に数えます。合計は「県外から」より多くなります。</div>
      ${ci >= 0 ? cityDetail(ci) : ''}
      ${sel < 0 ? pubCompare() : ''}
      <div class="sec-title" style="margin-top:8px">市区町村で見ると（${sel >= 0 ? P.prefs[sel] : '県外'}・上位）</div><div class="gp-bars">${hc.map(r => bar(esc(r[1]), r[4], r[5], hmx, fmt(r[4]), fmt(r[5]))).join('')}</div>
      <div class="sec-title" style="margin-top:8px">県外から来た人の性別・年代（通年）</div><div class="gp-bars">${['10 代', '20 代', '30 代', '40 代', '50 代', '60 代', '70 代〜'].map((n, a) => bar(n, dm[0][a], dm[1][a], dmx, fmt(dm[0][a]), fmt(dm[1][a]), '', '#ff5fa2')).join('')}</div><div class="legend"><span><i style="background:#ff5fa2"></i>女性</span><span><i style="background:#4da3ff"></i>男性</span></div>
      <div class="sec-title" style="margin-top:8px">県外から来た人の宿泊地（有料の宿・通年）</div><div class="gp-bars">${P.pref.lodgCity.slice(0, 8).map(r => bar(esc(r[1]), r[4], null, P.pref.lodgCity[0][4], fmt(r[4]))).join('')}</div>
      <div class="sec-title" style="margin-top:8px">日ごとの県外からの来訪者</div>${calendar()}
      <div class="note">・県の単位の人数は、その日に栃木県内に滞在した人の拡大推計。通過しただけの人は入らない見込みですが、定義は確認中です。<br>・地図の外にある都道府県は、その方向の地図の端に柱を立てています。<br>・弧は出発地（県庁の位置）と市町を結んだ演出で、実際の経路ではありません。</div>`;
  }
  // 公開統計 (県の観光客入込数・宿泊数の調査) との見比べ。入込数は観光地点ごとの延べ人数で、位置情報の人数とは数え方が違うので、棒はそれぞれの最大を 100% にして形だけ比べる
  function pubCompare() {
    const T = TOUR?.stats; if (!T?.by_city) return ''; const rows = P.cities.map((c, i) => { const q = T.by_city.find(x => x.city === c.n); return q ? [c.n, q.visitors / 365, P.city.out[i], q.stays / 365, P.city.lodg[i]] : null; }).filter(Boolean).sort((a, b) => b[1] - a[1]).slice(0, 12), mx = k => Math.max(1e-6, ...rows.map(r => r[k]));
    const y5 = P.meta.months.map((ym, i) => ym.startsWith(String(T.year)) ? i : -1).filter(i => i >= 0), gm = y5.map(i => order.reduce((a, p) => a + [0, 1, 2].reduce((s, c) => s + pMonth[(p * NM + i) * 3 + c] * nd[i][c], 0), 0)), pm = T.pref_total?.monthly_visitors_thousand, idx = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return a.map(x => x / m * 100); };
    const W = 320, H = 78, L = 26, line = (v, c) => `<polyline fill="none" stroke="${c}" stroke-width="1.7" points="${v.map((x, i) => `${(L + (i + 0.5) / 12 * (W - L - 4)).toFixed(1)},${(H - 13 - (x - 40) / 120 * (H - 22)).toFixed(1)}`).join(' ')}"/>`;
    const mon = pm && gm.length === 12 ? `<div class="sec-title" style="margin-top:6px">月ごとの形（${T.year} 年。年平均 = 100）</div><svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block">${[40, 100, 160].map(t => `<line x1="${L}" x2="${W - 4}" y1="${H - 13 - (t - 40) / 120 * (H - 22)}" y2="${H - 13 - (t - 40) / 120 * (H - 22)}" stroke="rgba(120,180,255,0.14)"/><text x="${L - 3}" y="${H - 10 - (t - 40) / 120 * (H - 22)}" font-size="7.5" fill="#7d93b5" text-anchor="end">${t}</text>`).join('')}${[...Array(12).keys()].map(i => `<text x="${(L + (i + 0.5) / 12 * (W - L - 4)).toFixed(1)}" y="${H - 2}" font-size="7.5" fill="#7d93b5" text-anchor="middle">${i + 1}</text>`).join('')}${line(idx(pm), '#3ecf8e')}${line(idx(gm), '#ffb347')}</svg><div class="legend"><span><i style="background:#3ecf8e"></i>県の調査（入込数）</span><span><i style="background:#ffb347"></i>位置情報（県外から）</span></div>` : '';
    return `<div class="sec-title" style="margin-top:8px">公開統計との見比べ（${esc(T.survey)}）</div><div class="gp-bars">${rows.map(r => bar(esc(r[0]), r[1] / mx(1) * 100, r[2] / mx(2) * 100, 100, fmt(r[1]), fmt(r[2]), `title="宿泊: 県の調査 ${fmt(r[3])} 人泊/日、位置情報（県外・有料の宿）${fmt(r[4])} 人/日"`, '#3ecf8e')).join('')}</div>
      <div class="legend"><span><i style="background:#3ecf8e"></i>県の調査の入込数 ÷ 365（人/日）</span><span><i style="background:#4da3ff"></i>位置情報: 県外から（人/日）</span></div>${mon}
      <div class="note" style="margin-top:2px">県の調査の入込数は、観光地点・行事ごとの延べ人数を市町が積み上げたもの（県内の人も含み、1 人が複数の地点を回ると重ねて数える）。位置情報は、その市町に滞在した県外の人。数え方が違うので、棒はそれぞれの最大を 100% にして並べています。出典: ${esc(T.publisher ?? '栃木県')}</div>`;
  }
  function axisHTML() {
    const rows = [...axisInfo.vol].map(([key, q]) => { const [a, b, rl] = key.split('|'); return [a, b, +rl, q[0] + q[1]]; }).sort((x, y) => y[3] - x[3]), road = rows.filter(r => !r[2]).slice(0, 7), rail = rows.filter(r => r[2]).slice(0, 6), mx = Math.max(1e-6, rows[0]?.[3] ?? 1), tot = [0, 1].map(rl => P.cities.reduce((s, _, c) => s + cityIn(c, S.cls, S.month, S.pref) * (rl ? railShare[c] : 1 - railShare[c]), 0));
    return `<div class="sec-title" style="margin-top:8px">交通の軸ごとの流入（推計・区間の上位）</div><div class="gp-bars">${road.map(r => bar(`${esc(r[0])}〜${esc(r[1])}`, r[3], null, mx, fmt(r[3]), null, '', '#ff9a3c')).join('')}${rail.map(r => bar(`${esc(r[0])}〜${esc(r[1])}`, r[3], null, mx, fmt(r[3]), null, '', '#3d9bff')).join('')}</div>
      <div class="legend"><span><i style="background:#ff9a3c"></i>高速道路（車）</span><span><i style="background:#3d9bff"></i>鉄道</span><span>車 ${pct(tot[0] / Math.max(1, tot[0] + tot[1]))}・鉄道 ${pct(tot[1] / Math.max(1, tot[0] + tot[1]))}</span></div>
      <div class="note" style="margin-top:2px">推計の方法: 市町ごとの流入を、その市町の車と鉄道の比（メッシュ単位の交通手段。不明は除く）で分け、出発地の側の入口から、市町にいちばん近い IC・駅までの最短経路に載せたもの。一般道だけで来る人も高速道路に載り、実際に通った経路ではありません。県外の経由地と JCT の位置は概略です。</div>`;
  }
  function busHTML() {
    if (!BUS) return ''; const by = BUS.feeds.map(() => [0, 0]); for (const l of BUS.lines) { const q = by[l.f]; if (q) { q[0]++; q[1] += S.cls ? l.hol : l.wk; } } const okN = BUS.feeds.filter(f => f.ok).length;
    return `<label style="display:block;font-size:10px;color:#9fb3d1;margin:6px 0 2px"><input type="checkbox" id="pv-bus" ${S.bus ? 'checked' : ''}> <i class="an-dot" style="background:#19c79a"></i>市町営バスの路線（公開の時刻表データ・${okN} 市町 ${BUS.lines.length} 路線）</label>${S.bus ? `<div class="note" style="margin-top:0">${BUS.feeds.map((f, i) => f.ok ? `${esc(f.org)} ${by[i][0]} 路線・${fmt(by[i][1])} 便/日` : null).filter(Boolean).join('、')}（${S.cls ? '日曜' : '月曜'}に走る便の数）。帯の幅は便数。宇都宮市内の路線バス（関東自動車・JR バス関東）は時刻表データが公開されていないので入っていません。</div>` : ''}`;
  }
  // 今の画面を 1 枚のレポートにする (流入・周遊は流入の内容、観光地は観光地と導線の内容)
  function report() {
    const k = S.cls, m = S.month, sel = S.pref, now = new Date(), ml = P.meta.months.map((ym, i) => i % 3 === 0 ? `${ym.slice(2, 4)}/${+ym.slice(4)}` : ''), span = `${P.meta.months[0].slice(0, 4)} 年 ${+P.meta.months[0].slice(4)} 月〜${P.meta.months[NM - 1].slice(0, 4)} 年 ${+P.meta.months[NM - 1].slice(4)} 月`;
    const base = { brand: ctx.title || 'とちぎ 人流 3D マップ', date: `作成 ${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`, image: canvas, footer: `位置情報データの集計（${span}）。値は 1 日あたりの拡大推計。地図: 国土地理院、都道府県の境界: 地球地図日本` };
    const pv = P.prefs.map((_, p) => p === TI ? 0 : prefVal(p, k, m)), totAllP = pv.reduce((a, b) => a + b, 0), tot = sel >= 0 ? pv[sel] : totAllP, inn = prefVal(TI, k, m), lodgAll = P.pref.lodg.reduce((a, b, p) => a + (p === TI ? 0 : b), 0), totAll = P.pref.tot.reduce((a, b, p) => a + (p === TI ? 0 : b), 0);
    const cvs = P.cities.map((c, i) => ({ n: c.n, a: cityIn(i, 0, m, sel), b: cityIn(i, 1, m, sel) })).sort((x, y) => (k ? y.b - x.b : y.a - x.a)), rail = P.cities.reduce((s2, _, c) => s2 + cityIn(c, k, m, sel) * railShare[c], 0), cityTot = P.cities.reduce((s2, _, c) => s2 + cityIn(c, k, m, sel), 0);
    const monthly = sel >= 0 ? [{ n: '平日', c: '#f08a24', v: P.meta.months.map((_, i) => pMonth[(sel * NM + i) * 3]) }, { n: '日曜・祝日', c: '#3d7fd9', v: P.meta.months.map((_, i) => pMonth[(sel * NM + i) * 3 + 2]) }] : [{ n: '平日', c: '#f08a24', v: P.meta.months.map((_, i) => order.reduce((a, p) => a + pMonth[(p * NM + i) * 3], 0)) }, { n: '日曜・祝日', c: '#3d7fd9', v: P.meta.months.map((_, i) => order.reduce((a, p) => a + pMonth[(p * NM + i) * 3 + 2], 0)) }];
    ctx.snapshot?.();
    if (S.mode === 'spot' && NS) { const kI = k ? 3 : 2, sv = SP.map((_, i) => spotV(i)), list = [...SP.keys()].sort((a, b) => sv[b] - sv[a]), si = S.spot, od = sOD.filter(r => si < 0 || r[0] === si || r[1] === si).sort((a, b) => b[kI] - a[kI]).slice(0, 9), s0 = SP[si >= 0 ? si : list[0]], i0 = si >= 0 ? si : list[0];
      const sightsOnly = list.filter(i => !SP[i].gw), carOf = s => Math.round(s.car / Math.max(1, s.car + s.train) * 100);
      return showReport({ ...base, title: si >= 0 ? `${s0.n} 人流レポート` : '栃木県の観光地と導線 人流レポート', sub: `${clsName()}・${monName()}。県外に住む人の 1 日あたりの人数（${span}）`, caption: `地図: ピンの高さは県外から来た人、線は同じ日のうちの移動。地面は 1 km メッシュ（${GR.fields[S.gf]}）`,
        kpis: si >= 0 ? [{ n: '県外から', v: fmt(sv[si]), u: '人/日', s: `${clsName()}・${monName()}` }, { n: '通年・全日', v: fmt(s0.out), u: '人/日', s: `県内を含む全体 ${fmt(s0.tot)}` }, { n: '車 : 鉄道', v: `${carOf(s0)} : ${100 - carOf(s0)}`, u: '', s: '手段の分かる人のうち' }, { n: '滞在', v: fmt(s0.stay), u: '分', s: '平均' }, { n: '宿泊（有料）', v: pct(s0.lodg / Math.max(1, s0.out)), u: '', s: '県外から来た人のうち' }, { n: 'いちばん多い出発地', v: s0.home[0]?.[0] ?? '—', u: '', s: s0.home[0] ? `${fmt(s0.home[0][1])} 人/日` : '' }]
          : [{ n: '県外から（県全体）', v: fmt(totAllP), u: '人/日', s: `${clsName()}・${monName()}` }, ...sightsOnly.slice(0, 3).map((i, r) => ({ n: `観光地 ${r + 1} 位`, v: fmt(sv[i]), u: '人/日', s: SP[i].n })), { n: '駅 1 位', v: fmt(sv[list.find(i => SP[i].gw)] ?? 0), u: '人/日', s: SP[list.find(i => SP[i].gw)]?.n ?? '' }, { n: '導線 1 位', v: od[0] ? fmt(od[0][kI]) : '—', u: od[0] ? '件/日' : '', s: od[0] ? `${SP[od[0][0]].n} ⇄ ${SP[od[0][1]].n}` : '' }],
        line: { title: `月ごとの推移（${si >= 0 ? s0.n : SP[i0].n}・県外から・人/日）`, labels: ml, series: [{ n: '平日', c: '#f08a24', v: P.meta.months.map((_, i) => sMonth[(i0 * NM + i) * 2]) }, { n: '休日', c: '#3d7fd9', v: P.meta.months.map((_, i) => sMonth[(i0 * NM + i) * 2 + 1]) }] },
        bars: [{ title: `観光地と駅（県外から・${clsName()}）`, unit: '人', nw: 150, rows: list.slice(0, 9).map(i => ({ n: SP[i].n, a: sv[i] })) }, { title: `導線（同じ日のうちの移動・${clsName()}）`, unit: '件', nw: 190, rows: od.map(r => ({ n: `${SP[r[0]].n} ⇄ ${SP[r[1]].n}`, a: r[kI] })) }],
        notes: ['観光地の人数は、その場所のメッシュ（中心と周り 8 メッシュ）に滞在した県外の人の拡大推計。施設の入場者数ではありません。', '導線は 2 つの場所の間を同じ日のうちに移った件数（両方向の合計）。行きと帰りを別に数えるので、人数より多くなることがあります。', '線は 2 点を結んだ演出で、実際に通った道ではありません。', '少人数の組み合わせはデータに現れないので、実際より少なく出ます。'] }, 'tourism_report'); }
    showReport({ ...base, title: sel >= 0 ? `${P.prefs[sel]}から栃木県へ 人流レポート` : '他県から栃木県への流入 人流レポート', sub: `${clsName()}・${monName()}。県外に住む人の 1 日あたりの人数（${span}）`, caption: `地図: ${axisInfo ? '高速道路（橙）と鉄道（青）に載せた流入の推計' : '弧は出発地から行き先の市町への流れ（太さ = 人数）'}。市町の高さと色は来た人の数`,
      kpis: [{ n: sel >= 0 ? `${P.prefs[sel]}から` : '県外から', v: fmt(tot), u: '人/日', s: `${clsName()}・${monName()}` }, { n: '県外の割合', v: pct(totAllP / Math.max(1, totAllP + inn)), u: '', s: '県内の移動を含む全体のうち' }, { n: 'うち宿泊（有料）', v: pct(lodgAll / Math.max(1, totAll)), u: '', s: `約 ${fmt(lodgAll)} 人/日（通年）` },
        { n: 'いちばん多い出発地', v: P.prefs[order[0]], u: '', s: `${fmt(pv[order[0]])} 人/日` }, { n: 'いちばん多い行き先', v: cvs[0].n, u: '', s: `${fmt(k ? cvs[0].b : cvs[0].a)} 人/日` }, { n: '車 : 鉄道（推計）', v: `${Math.round((1 - rail / Math.max(1, cityTot)) * 100)} : ${Math.round(rail / Math.max(1, cityTot) * 100)}`, u: '', s: '行き先の市町の手段の比から' }],
      line: { title: `月ごとの推移（${sel >= 0 ? P.prefs[sel] + 'から' : '県外から'}・人/日）`, labels: ml, series: monthly },
      bars: [{ title: 'どこから（都道府県）', unit: '人', la: '平日', lb: '休日', rows: order.slice(0, 9).map(p => ({ n: P.prefs[p], a: prefVal(p, 0, m), b: prefVal(p, 1, m) })) }, { title: `どこへ（市町。${sel >= 0 ? P.prefs[sel] + 'から' : '県外から'}）`, unit: '人', la: '平日', lb: '休日', rows: cvs.slice(0, 9) }],
      notes: ['流入は県外に住む人だけで数えています。市町ごとの人数は、同じ人が 2 つの市町を訪れると両方に数えます。', '弧は 2 点を結んだ演出です。高速・鉄道に載せた表示は、市町ごとの車と鉄道の比と最短経路から作った推計で、実際に通った経路ではありません。', '宿泊は、宿泊費の推計が付いている人（有料の宿）。', '少人数の組み合わせはデータに現れません。交通手段は不明が約 2 割あります。'] }, 'inflow_report');
  }
  function cityDetail(ci) {
    const c = P.cities[ci], C = P.city, pl = order.map(p => [p, cityPref(ci, p, 0, S.month), cityPref(ci, p, 1, S.month)]).sort((a, b) => b[1 + S.cls] - a[1 + S.cls]).slice(0, 7), mx = Math.max(1e-6, ...pl.map(x => Math.max(x[1], x[2]))), hr = (cl, o) => Array.from({ length: 24 }, (_, h) => cHour[((ci * 3 + cl) * 2 + o) * 24 + h]);
    return `<div style="border:1px solid rgba(255,196,0,0.35);border-radius:7px;padding:6px 7px;margin-top:6px"><div class="an-title">${esc(c.n)} <span id="pv-cclear" style="float:right;cursor:pointer;font-size:10px;color:#ffd94d">× 閉じる</span></div>
      <div class="an-kpis">${kpi('県外から', fmt(C.out[ci]), '人/日', '通年')}${kpi('うち宿泊', pct(C.lodg[ci] / Math.max(1, C.out[ci])), '', `約 ${fmt(C.lodg[ci])} 人/日`)}${kpi('滞在', fmt(C.stay[ci]), '分', '県外の人の平均')}</div>
      <div class="sec-title" style="margin-top:6px">どこから</div><div class="gp-bars">${pl.map(([p, a, b]) => bar(`<i class="an-dot" style="background:${pcol(p)}"></i>${P.prefs[p]}`, a, b, mx, fmt(a), fmt(b))).join('')}</div>
      <div class="sec-title" style="margin-top:6px">居住地の市区町村（県内を含む・上位）</div><div class="gp-bars">${C.home[ci].slice(0, 8).map(r => bar(esc(r[1]), r[4], r[5], Math.max(C.home[ci][0][4], C.home[ci][0][5]), fmt(r[4]), fmt(r[5]))).join('')}</div>
      <div class="sec-title" style="margin-top:6px">着いた時間帯（${clsName()}）</div>${hourLine([{ n: '県外から', c: '#ffb347', v: hr(S.cls ? 2 : 0, 1) }, { n: '県内から', c: '#4da3ff', v: hr(S.cls ? 2 : 0, 0) }])}
      <div class="sec-title" style="margin-top:6px">県外の人の宿泊地</div><div class="note" style="margin-top:0;color:#c6d4e8">${C.lodgIn[ci].map(r => `${esc(r[0])} ${fmt(r[1])} 人/日`).join('、') || '—'}</div></div>`;
  }
  function circTab() {
    const kk = S.cls, h = S.home, rows = []; for (let a = 0; a < NC; a++) for (let b = a + 1; b < NC; b++) { const v = pair(a, b, h, kk); if (v > 0) rows.push([a, b, v, circAt(a, b, h, kk) / v, pair(a, b, h, 2)]); } rows.sort((x, y) => y[2] - x[2]);
    const ci = S.city, part = ci >= 0 ? P.cities.map((_, c) => [c, c === ci ? 0 : pair(ci, c, h, 0), c === ci ? 0 : pair(ci, c, h, 1)]).sort((a, b) => b[1 + kk] - a[1 + kk]).slice(0, 10) : [], pmx = Math.max(1e-6, ...part.map(x => Math.max(x[1], x[2])));
    const pl = ci >= 0 ? order.map(p => [p, circP[(ci * NP + p) * 2], circP[(ci * NP + p) * 2 + 1]]).sort((a, b) => b[1] - a[1]).slice(0, 8) : [], plx = Math.max(1e-6, ...pl.map(x => Math.max(x[1], x[2])));
    return `${seg('pv-home', h, [[1, '県外に住む人'], [0, '県内に住む人']])}
      <div class="sec-title" style="margin-top:6px">市町を選ぶ</div><select id="pv-city" style="width:100%"><option value="-1">すべての組み合わせ</option>${P.cities.map((c, i) => `<option value="${i}" ${i === ci ? 'selected' : ''}>${esc(c.n)}</option>`).join('')}</select>
      ${ci >= 0 ? `<div class="sec-title" style="margin-top:8px">${esc(P.cities[ci].n)}と同じ日に訪れた市町</div><div class="gp-bars an-click">${part.map(([c, a, b]) => bar(esc(P.cities[c].n), a, b, pmx, fmt(a), fmt(b), `data-c="${c}" style="cursor:pointer"`)).join('')}</div><div class="legend"><span><i style="background:#ffb347"></i>平日</span><span><i style="background:#4da3ff"></i>休日</span></div>
        ${h ? `<div class="sec-title" style="margin-top:8px">同じ日に訪れた県外（都道府県）</div><div class="gp-bars">${pl.map(([p, a, b]) => bar(P.prefs[p], a, b, plx, fmt(a), fmt(b), '', '#ff9f43')).join('')}</div><div class="legend"><span><i style="background:#ff9f43"></i>同じ日</span><span><i style="background:#4da3ff"></i>前後の日</span></div>` : ''}` : ''}
      <div class="sec-title" style="margin-top:8px">多い組み合わせ（${clsName()}・同じ日）</div><table class="gp-mat an-click" style="text-align:left"><tr><th style="text-align:left">市町 ⇄ 市町</th><th>人/日</th><th>前後の日</th><th title="左の市町が出発地になっている割合">向き</th></tr>
      ${rows.slice(0, 22).map(r => `<tr data-ca="${r[0]}"><td style="text-align:left;border:none">${esc(P.cities[r[0]].n)} ⇄ ${esc(P.cities[r[1]].n)}</td><td style="border:none">${fmt(r[2])}</td><td style="border:none;color:#8ea2c2">${fmt(r[4])}</td><td style="border:none;color:#8ea2c2">${Math.round(r[3] * 100)}:${100 - Math.round(r[3] * 100)}</td></tr>`).join('')}</table>
      <div class="note">・周遊は「同じ日に両方の市町に滞在した人」。出発地・行き先の市町に住む人はほぼ含まれません（データで確認: 含まれる割合 ${pct(P.circ.homeInOD)}）。<br>・「向き」はデータの出発側・到着側の比。どちらを先に訪れたかを表すのかは確認中のため、弧は両方向を足して描いています。<br>・同じ人が 3 つの市町を回ると、3 つの組み合わせすべてに数えます。</div>`;
  }
  function spotTab() {
    if (!NS) return '<div class="note">観光地ごとの集計がまだありません（tools/gps_pref.py spots）。</div>';
    const kI = S.cls ? 3 : 2, sv = SP.map((_, i) => spotV(i)), list = [...SP.keys()].sort((a, b) => sv[b] - sv[a]), mx = Math.max(1e-6, sv[list[0]]), si = S.spot, name = i => esc(SP[i].n);
    const od = sOD.filter(r => si < 0 || r[0] === si || r[1] === si).map(r => r).sort((a, b) => b[kI] - a[kI]).slice(0, si >= 0 ? 12 : 18);
    let det = '';
    if (si >= 0) { const s = SP[si], mv = c => P.meta.months.map((_, i) => sMonth[(si * NM + i) * 2 + c]), hv = Array.from({ length: 24 }, (_, h) => sHour[si * 24 + h]), hm = Math.max(1e-6, ...s.home.map(x => x[1]));
      det = `<div style="border:1px solid rgba(255,196,0,0.35);border-radius:7px;padding:6px 7px;margin-top:6px"><div class="an-title">${name(si)} <span id="pv-sclear" style="float:right;cursor:pointer;font-size:10px;color:#ffd94d">× 閉じる</span></div><div class="note" style="margin-top:0">${esc(s.city)}・${esc(s.gw ? '駅' : s.kind)}。中心の 250 m メッシュとその周り 8 メッシュ</div>
        <div class="an-kpis">${kpi('県外から', fmt(sv[si]), '人/日', `${clsName()}。通年・全日 ${fmt(s.out)}`)}${kpi('車 : 鉄道', `${Math.round(s.car / Math.max(1, s.car + s.train) * 100)} : ${Math.round(s.train / Math.max(1, s.car + s.train) * 100)}`, '', '手段の分かる人のうち')}${kpi('滞在', fmt(s.stay), '分', `宿泊 ${pct(s.lodg / Math.max(1, s.out))}`)}</div>
        <div class="sec-title" style="margin-top:6px">月ごとの推移（県外から）</div>${monthLine([{ n: '平日', c: '#ffb347', v: mv(0) }, { n: '休日', c: '#4da3ff', v: mv(1) }], 72)}
        <div class="sec-title" style="margin-top:6px">着いた時間帯（県外から・通年）</div>${hourLine([{ n: '県外から', c: '#ffb347', v: hv }], 60)}
        <div class="sec-title" style="margin-top:6px">どこから</div><div class="gp-bars">${s.home.map(([p, v]) => bar(esc(p), v, null, hm, fmt(v))).join('')}</div></div>`; }
    return `<div class="sec-title" style="margin-top:4px">観光地と駅（県外から来た人・${clsName()}・多い順。押すと詳細）</div><div class="gp-scroll gp-bars an-click" style="max-height:230px">${list.map(i => bar(`<i class="an-dot" style="background:${SP[i].gw ? KCOL.駅 : KCOL[SP[i].kind] ?? '#ffb347'}"></i>${name(i)}`, sv[i], null, mx, fmt(sv[i]), `車${Math.round(SP[i].car / Math.max(1, SP[i].car + SP[i].train) * 100)}%`, `data-s="${i}" style="cursor:pointer${i === si ? ';outline:1px solid #ffc400;border-radius:4px' : ''}"`, SP[i].gw ? '#c9d6ea' : KCOL[SP[i].kind] ?? '#ffb347')).join('')}</div>
      <div class="legend">${Object.entries(KCOL).map(([k2, c]) => `<span><i style="background:${c}"></i>${k2}</span>`).join('')}</div>${det}
      ${busHTML()}<div class="sec-title" style="margin-top:8px">導線: 同じ日のうちの移動（${si >= 0 ? name(si) + 'から' : '多い順'}・県外に住む人・${clsName()}）</div><table class="gp-mat an-click" style="text-align:left"><tr><th style="text-align:left">観光地 ⇄ 観光地</th><th>件/日</th><th>前後の日</th></tr>
      ${od.map(r => `<tr data-s="${r[0] === si ? r[1] : r[0]}"><td style="text-align:left;border:none">${name(r[0])} ⇄ ${name(r[1])}</td><td style="border:none">${fmt(r[kI])}</td><td style="border:none;color:#8ea2c2">${fmt(r[4])}</td></tr>`).join('') || '<tr><td style="border:none">—</td></tr>'}</table>
      <div class="note">・観光地の人数は、その場所のメッシュに滞在した人（その市町の外に住む人）のうち、県外に住む人。施設の入場者数ではありません。<br>・導線は 2 つの場所の間を同じ日のうちに移った件数で、両方向の合計です。行きと帰りを別に数えるので、人数より多くなることがあります。線は 2 点を結んだ演出で、実際に通った道ではありません。<br>・少人数の組み合わせはデータに現れないので、実際より少なく出ます。観光地の位置は公開情報から取ったものです。</div>`;
  }
  const html = () => head() + (S.mode === 'in' ? inTab() : S.mode === 'circ' ? circTab() : spotTab());
  function bind(el, rr) {
    rerender = rr; const segOn = (id, fn) => el.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener('click', () => fn(b.dataset.k))), on = (id, ev, fn) => { const e = el.querySelector('#' + id); if (e) e.addEventListener(ev, fn); };
    segOn('pv-mode', k => set({ mode: k, layer: k === 'spot' ? 'grid' : 'city', play: false }, true)); segOn('pv-cls', k => set({ cls: +k })); segOn('pv-layer', k => set({ layer: k })); segOn('pv-home', k => set({ home: +k })); segOn('pv-path', k => set({ path: k }));
    on('pv-month', 'change', e => set({ month: +e.target.value, play: false })); on('pv-play', 'click', () => set({ play: !S.play, month: S.play ? S.month : Math.max(0, S.month) })); on('pv-gf', 'change', e => set({ gf: +e.target.value })); on('pv-arcs', 'change', e => set({ arcs: e.target.checked })); on('pv-bus', 'change', e => set({ bus: e.target.checked })); on('pv-report', 'click', report);
    on('pv-city', 'change', e => set({ city: +e.target.value })); on('pv-clear', 'click', () => set({ pref: -1 })); on('pv-cclear', 'click', () => set({ city: -1 })); on('pv-sclear', 'click', () => set({ spot: -1 }));
    el.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => set({ pref: S.pref === +b.dataset.p ? -1 : +b.dataset.p })));
    el.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => set({ city: S.city === +b.dataset.c ? -1 : +b.dataset.c })));
    el.querySelectorAll('[data-ca]').forEach(b => b.addEventListener('click', () => set({ city: +b.dataset.ca })));
    el.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => set({ spot: S.spot === +b.dataset.s ? -1 : +b.dataset.s })));
  }
  function view(mode) { const t = P.cap[TI], c = mode === 'in' ? v3(t[0] - 0.42, t[1] + 0.05) : v3(t[0] + 0.12, t[1] + 0.02), d = mode === 'in' ? 1 : 0.5; flyTo(new THREE.Vector3(c.x + 30000 * d, 235000 * d, c.z + 265000 * d), c); }
  function set(o, fly) { Object.assign(S, o); paint(); rerender(); if (fly && shown) view(S.mode); }
  let saved = null;
  function show(on) {
    if (on === shown) return; shown = on; grp.visible = on; setScale(on ? 2 : 0); if (lrt?.group) { if (on) { saved = lrt.group.visible; lrt.group.visible = false; } else if (saved != null) lrt.group.visible = saved; }
    if (on) { paint(); view(S.mode); }
  }
  // ---- クリックで選ぶ ----
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(e) {
    if (!shown) return false; const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, getCamera());
    if (S.mode === 'spot' && pin.count) { const h = ray.intersectObject(pin, false)[0]; if (h) { set({ spot: pinIdx[h.instanceId] }); return true; } }
    if (S.mode === 'in') { const h = ray.intersectObjects(pillars.filter(p => p.visible), false)[0] ?? ray.intersectObjects(fills.filter(f => f?.visible), false)[0]; if (h && h.object.userData.pref !== TI) { set({ pref: S.pref === h.object.userData.pref ? -1 : h.object.userData.pref }); return true; } }
    if (prism.visible) { const h = ray.intersectObject(prism, false)[0]; if (h && cellCity[h.instanceId] >= 0) { set({ city: cellCity[h.instanceId] }); return true; } }
    return true;   // 県全域の表示中は、街の建物の選択には進ませない
  }
  let playAcc = 0; const tmp = new THREE.Vector3();
  function tick(dt) {
    if (!shown) return; flowTex.offset.x = (flowTex.offset.x - dt * 0.55) % 1;
    if (anim.live) { const k = Math.min(1, dt * 6); let mv = 0; for (let c = 0; c < NC; c++) { const d = anim.ct[c] - anim.ch[c]; anim.ch[c] += d * k; mv = Math.max(mv, Math.abs(d)); for (let j = 0; j < 3; j++) anim.cc[c * 3 + j] += (anim.cct[c * 3 + j] - anim.cc[c * 3 + j]) * k; } for (let i = 0; i < NG; i++) { const d = anim.gt[i] - anim.gh[i]; anim.gh[i] += d * k; mv = Math.max(mv, Math.abs(d)); } writeInst(); if (mv < 8) { anim.ch.set(anim.ct); anim.cc.set(anim.cct); anim.gh.set(anim.gt); writeInst(); anim.live = 0; } }
    const cam = getCamera(); for (const s of labels.children) { const d = cam.position.distanceTo(s.position) * 0.04 * s.userData.k; s.scale.set(d * s.userData.asp, d, 1); }
    if (S.play) { playAcc += dt; if (playAcc > 1.6) { playAcc = 0; S.month = (S.month + 1) % 12; paint(); rerender(); } }
  }
  onTheme(t => { S.dark = new THREE.Color(t.bg).getHSL({}).l < 0.3 && !t.real; if (shown) paint(); });
  const caption = () => ({ title: `${MODES.find(q => q[0] === S.mode)[1]}: ${cur.title}`, when: `${clsName()}・${monName()}`, max: cur.max, unit: cur.unit, stops: cur.stops });
  return { html, bind, show, pick, tick, set, caption, state: S, shown: () => shown, exportState: () => ({ mode: S.mode, cls: S.cls, month: S.month, pref: S.pref, city: S.city, spot: S.spot, layer: S.layer, home: S.home, arcs: S.arcs, gf: S.gf, path: S.path, bus: S.bus }) };
}
