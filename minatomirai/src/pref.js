// 県全域の表示 (「実測」パネルの「観光」タブ)。位置情報データの県・市町の単位の集計 (tools/gps_pref.py) を、関東〜南東北の地図の上に出す。
//   ・流入: どの都道府県から栃木県のどの市町へ来ているか (弧の太さ = 1 日あたりの人数)。隣の都県は人数で塗り分ける
//   ・周遊: 同じ日に 2 つの市町の両方を訪れた人 (市町の間の弧)
//   ・観光地: 主な観光地・駅ごとの来訪者 (県外に住む人) と、観光地どうしを同じ日に回った人 (導線)
// 弧は 2 点を結んだ演出で、実際に通った道ではない。市町の柱の高さ・色は人数。値はすべて 1 日あたりの平均 (拡大推計)
//   ・下敷き: 地形 (標高)、川と湖、街のかたまり (人口・従業者)、道路と鉄道の線形。流入は、線形の上を所要時間の短い道順で載せた推計も出せる (実際に通った経路ではない)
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
const MODES = [['in', '他県から'], ['circ', '市町の周遊'], ['spot', '観光地'], ['club', 'クラブ中心'], ['season', '期間の比較']];

function build(ctx, S) {
  const { scene, data: P, geo, maps, cells, header, getCamera, canvas, flyTo, onTheme, setScale, lrt, tour: TOUR } = ctx;
  const lat0 = header.origin.lat, lon0 = header.origin.lon, KX = 111320 * Math.cos(lat0 * Math.PI / 180), KY = 110940;
  const toLocal = (lat, lon) => [(lon - lon0) * KX, (lat - lat0) * KY], v3 = (lat, lon, h = 0) => { const [x, y] = toLocal(lat, lon); return new THREE.Vector3(x, h + groundLL(lat, lon), -y); };
  let groundLL = () => 0;   // 地面の高さ (標高 × 強調)。地形を作ったあとで差し替える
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
  // 状態 S は initPref が持つ
  let axisInfo = null;
  let shown = false, rerender = () => { };
  // ---- 下敷きの地図と都道府県の形 ----
  const grp = new THREE.Group(); grp.name = 'pref-view'; grp.visible = false; scene.add(grp);
  // 地図の画像 (明るい版と暗い版で 4 枚) は、そのテーマで初めて要るときに読む。読み終わるまでは無地か、いまの画像のまま出す
  const mapTex = {}, texLazy = k => mapTex[k] ?? (maps[k] ? (mapTex[k] = (() => { const t = new THREE.TextureLoader().load(maps[k], () => { t.userData.ok = true; applyMaps(); }); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; })()) : null);
  function applyMaps() { for (const [m, k] of [[inner, 'inner'], [outer, 'outer']]) { const t = texLazy(S.dark && maps[k + 'Dark'] ? k + 'Dark' : k), use = t?.userData.ok ? t : m.material.map; if (use && m.material.map !== use) { m.material.map = use; m.material.needsUpdate = true; } } tintMaps(); }
  const plane = (roi, y, ro) => { const [la0, lo0, la1, lo1] = roi, [x0, y0] = toLocal(la0, lo0), [x1, y1] = toLocal(la1, lo1);
    const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, -(y0 + y1) / 2); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ fog: false, depthWrite: false })); m.renderOrder = ro; grp.add(m); return m; };
  const outer = plane(geo.outer, -400, -9);
  // 県内の細かい地図は、栃木県の形に切り抜いて重ねる。標高データがあれば起伏を付ける (高さは EXG 倍に強調し、県境で 0 に落として県外の平らな地図につなぐ)
  const DEM = ctx.dem?.inner ?? null, EXG = 2.2, demH = DEM ? dec(DEM.h, Uint16Array) : null;
  const inner = (() => {
    const [la0, lo0, la1, lo1] = geo.inner, [x0, y0] = toLocal(la0, lo0), [x1, y1] = toLocal(la1, lo1), tp = geo.prefs.find(q => q.n === '栃木県')?.poly[0]; if (!tp) return plane(geo.inner, -300, -8);
    if (!demH) { const sh = new THREE.Shape(); for (let k = 0; k < tp.length; k += 2) { const [x, y] = toLocal(tp[k], tp[k + 1]); k ? sh.lineTo(x, y) : sh.moveTo(x, y); } const g = new THREE.ShapeGeometry(sh), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x0) / (x1 - x0), (p.getY(i) - y0) / (y1 - y0)); g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ fog: false, depthWrite: false, depthTest: false })); m.position.y = -180; m.renderOrder = -6.5; grp.add(m); return m; }
    // 県の形のマスク: くっきりしたもの (地図の切り抜き) と、ぼかしたもの (高さを県境で 0 に落とす)
    const MW = 1024, MH = Math.round(MW * (y1 - y0) / (x1 - x0)), draw = (w, h, blur) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const q = c.getContext('2d'); q.fillStyle = '#000'; q.fillRect(0, 0, w, h); if (blur) q.filter = `blur(${blur}px)`; q.fillStyle = '#fff'; q.beginPath(); for (let k = 0; k < tp.length; k += 2) { const X = (tp[k + 1] - lo0) / (lo1 - lo0) * w, Y = (la1 - tp[k]) / (la1 - la0) * h; k ? q.lineTo(X, Y) : q.moveTo(X, Y); } q.closePath(); q.fill(); return c; };
    const SW = 256, SH = Math.round(SW * (y1 - y0) / (x1 - x0)), soft = draw(SW, SH, 5).getContext('2d').getImageData(0, 0, SW, SH).data, nx = DEM.nx, ny = DEM.ny;
    groundLL = (la, lo) => { const u = (lo - lo0) / (lo1 - lo0), v = (la1 - la) / (la1 - la0); if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return 0; const f = Math.min(1, Math.max(0, (soft[(Math.min(SH - 1, Math.floor(v * SH)) * SW + Math.min(SW - 1, Math.floor(u * SW))) * 4] / 255 - 0.5) * 2.6)); if (!f) return 0;
      const fx = u * (nx - 1), fy = v * (ny - 1), ix = Math.min(nx - 2, Math.floor(fx)), iy = Math.min(ny - 2, Math.floor(fy)), tx = fx - ix, ty = fy - iy, a = demH[iy * nx + ix], b = demH[iy * nx + ix + 1], c = demH[(iy + 1) * nx + ix], d = demH[(iy + 1) * nx + ix + 1]; return ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty) * EXG * f; };
    const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0, 200, 246); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, -(y0 + y1) / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, groundLL(lat0 - p.getZ(i) / KY, lon0 + p.getX(i) / KX));
    const am = new THREE.CanvasTexture(draw(MW, MH, 0)), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ alphaMap: am, alphaTest: 0.5, alphaToCoverage: true, fog: false })); m.renderOrder = -6.5; m.name = 'pref-terrain'; grp.add(m); return m; })();
  const groundXY = (x, y) => groundLL(lat0 + y / KY, lon0 + x / KX);
  // (x, y) を中心にした幅 2hw × 2hh の範囲で、描いている地形のいちばん低い所と高い所。柱の底と天面をこれに合わせる (斜面で柱が浮いたり、低い柱から地形が突き出たりしない)
  const groundSpan = (() => { const g0 = (x, y) => { const g = groundXY(x, y); return [g, g]; }; if (!demH || inner.name !== 'pref-terrain') return g0;
    const [la0, lo0, la1, lo1] = geo.inner, [x0, y0] = toLocal(la0, lo0), [x1, y1] = toLocal(la1, lo1), { widthSegments: NX, heightSegments: NY } = inner.geometry.parameters, py = inner.geometry.attributes.position, dx = (x1 - x0) / NX, dy = (y1 - y0) / NY;
    return (x, y, hw, hh) => { const i0 = Math.max(0, Math.floor((x - hw - x0) / dx)), i1 = Math.min(NX, Math.ceil((x + hw - x0) / dx)), j0 = Math.max(0, Math.floor((y1 - y - hh) / dy)), j1 = Math.min(NY, Math.ceil((y1 - y + hh) / dy)); if (i0 > i1 || j0 > j1) return g0(x, y);
      let lo = Infinity, hi = -Infinity; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const h = py.getY(j * (NX + 1) + i); if (h < lo) lo = h; if (h > hi) hi = h; } return [lo, hi]; }; })();
  const fills = [], lines = new THREE.Group(); grp.add(lines);
  geo.prefs.forEach((pf, p) => {
    if (!pf.poly.length) { fills.push(null); return; } const gs = [];
    for (const poly of pf.poly) { const sh = new THREE.Shape(), pts = []; for (let k = 0; k < poly.length; k += 2) { const [x, y] = toLocal(poly[k], poly[k + 1]); k ? sh.lineTo(x, y) : sh.moveTo(x, y); pts.push(new THREE.Vector3(x, -150, -y)); }
      const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2); gs.push(g); const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#6f86ad', transparent: true, opacity: 0.7, fog: false })); ln.renderOrder = -6; ln.userData.tochigi = pf.n === '栃木県'; if (ln.userData.tochigi) ln.position.y = 210; lines.add(ln); }
    const m = new THREE.Mesh(merge(gs), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false, fog: false })); m.position.y = -200; m.renderOrder = -7; m.userData.pref = P.prefs.indexOf(pf.n); grp.add(m); fills.push(m);
  });
  function merge(gs) { if (gs.length === 1) return gs[0]; const pos = [], idx = []; let o = 0; for (const g of gs) { pos.push(...g.attributes.position.array); for (const i of g.index.array) idx.push(i + o); o += g.attributes.position.count; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g; }
  // 栃木県の県境に、上へ消えていく光の壁を立てる
  { const tp = geo.prefs.find(q => q.n === '栃木県')?.poly[0]; if (tp) { const pos = [], uv = [], idx = [], Hh = 5200; for (let k = 0; k < tp.length; k += 2) { const [x, y] = toLocal(tp[k], tp[k + 1]); pos.push(x, 0, -y, x, Hh, -y); uv.push(0, 0, 0, 1); if (k) { const i = k - 2; idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const c = document.createElement('canvas'); c.width = 4; c.height = 64; const q = c.getContext('2d'), gd = q.createLinearGradient(0, 64, 0, 0); gd.addColorStop(0, 'rgba(255,255,255,0.85)'); gd.addColorStop(0.25, 'rgba(255,255,255,0.3)'); gd.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = gd; q.fillRect(0, 0, 4, 64);
    const wall = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: '#ffc400', transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })); wall.name = 'pref-wall'; wall.renderOrder = 3; grp.add(wall); } }
  // ---- 市町の柱 (1 km のマスを市町ごとに同じ高さに) と、1 km メッシュの柱 ----
  // 立体は照明に頼らず、面の向きごとの明るさを頂点色に入れておく (夜のテーマでも色が沈まない)
  const shade = g => { const n = g.attributes.normal, c = new Float32Array(n.count * 3); for (let i = 0; i < n.count; i++) { const k = n.getY(i) > 0.5 ? 1 : n.getY(i) < -0.5 ? 0.5 : 0.6 + 0.22 * Math.abs(n.getX(i)) + (n.getZ(i) > 0.3 ? 0.14 : 0); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; };
  const box = shade(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  const cellArr = dec(cells.cells, Uint8Array), NCELL = cellArr.length / 3, cellCity = new Int16Array(NCELL), codeIdx = new Map(P.cities.map((c, i) => [c.c, i])), CW = KX / 80, CH = KY / 120;
  const prism = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), NCELL); prism.name = 'pref-city'; prism.frustumCulled = false; prism.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grp.add(prism);
  const cellPos = new Float32Array(NCELL * 2), cellG = new Float32Array(NCELL), cellLo = new Float32Array(NCELL); for (let i = 0; i < NCELL; i++) { const [x, y] = toLocal((cells.y0 + cellArr[i * 3 + 1] + 0.5) / 120, 100 + (cells.x0 + cellArr[i * 3] + 0.5) / 80); cellPos[i * 2] = x; cellPos[i * 2 + 1] = y; [cellLo[i], cellG[i]] = groundSpan(x, y, CW / 2, CH / 2); cellCity[i] = codeIdx.get(cells.cities[cellArr[i * 3 + 2]]) ?? -1; }
  const cityXY = P.cities.map((c, i) => { let sx = 0, sy = 0, n = 0; for (let k = 0; k < NCELL; k++) if (cellCity[k] === i) { sx += cellPos[k * 2]; sy += cellPos[k * 2 + 1]; n++; } return n ? [sx / n, sy / n] : toLocal(c.lat, c.lon); }), cityG = cityXY.map(([x, y]) => groundXY(x, y));
  const uGW = { value: 0.78 }, gcol = new THREE.InstancedMesh(box, patch(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), { widen: uGW }), NG); gcol.name = 'pref-grid'; gcol.frustumCulled = false; gcol.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grp.add(gcol);
  const gPos = new Float32Array(NG * 2), gG = new Float32Array(NG); for (let i = 0; i < NG; i++) { const [x, y] = toLocal(GR.lat0 + (gXY[i * 2 + 1] + 0.5) / 120, GR.lon0 + (gXY[i * 2] + 0.5) / 80); gPos[i * 2] = x; gPos[i * 2 + 1] = y; gG[i] = groundXY(x, y); }
  // 市町ごとの鉄道の割合 (県外から来た人。1 km メッシュの手段から)。gCity: 1 km メッシュ → 市町
  const gCity = (() => { const key = new Map(); for (let i = 0; i < NCELL; i++) key.set((cells.x0 + cellArr[i * 3]) + ',' + (cells.y0 + cellArr[i * 3 + 1]), cellCity[i]); const o = new Int16Array(NG); for (let i = 0; i < NG; i++) o[i] = key.get(Math.round((GR.lon0 - 100) * 80 + gXY[i * 2]) + ',' + Math.round(GR.lat0 * 120 + gXY[i * 2 + 1])) ?? -1; return o; })();
  const railShare = (() => { const car = new Float64Array(NC), tr = new Float64Array(NC); for (let i = 0; i < NG; i++) { const c = gCity[i]; if (c >= 0) { car[c] += gV[i * NGF + 3]; tr[c] += gV[i * NGF + 4]; } } return P.cities.map((_, c) => tr[c] / Math.max(1e-6, car[c] + tr[c])); })();
  // 高さと色は、目標の値へなめらかに寄せる
  const anim = { ch: new Float32Array(NC), ct: new Float32Array(NC), cc: new Float32Array(NC * 3), cct: new Float32Array(NC * 3), gh: new Float32Array(NG), gt: new Float32Array(NG), gc: new Float32Array(NG * 3), live: 0 };
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  function writeInst() {
    for (let i = 0; i < NCELL; i++) { const c = cellCity[i], h = c < 0 ? 1 : Math.max(1, anim.ch[c]); m4.makeScale(CW, h + cellG[i] - cellLo[i], CH); m4.setPosition(cellPos[i * 2], cellLo[i], -cellPos[i * 2 + 1]); prism.setMatrixAt(i, m4); if (c >= 0) { col.setRGB(anim.cc[c * 3], anim.cc[c * 3 + 1], anim.cc[c * 3 + 2], THREE.SRGBColorSpace); prism.setColorAt(i, col); } }
    prism.instanceMatrix.needsUpdate = true; prism.boundingSphere = null; if (prism.instanceColor) prism.instanceColor.needsUpdate = true;
    for (let i = 0; i < NG; i++) { m4.makeScale(CW, Math.max(1, anim.gh[i]), CH); m4.setPosition(gPos[i * 2], gG[i], -gPos[i * 2 + 1]); gcol.setMatrixAt(i, m4); col.setRGB(anim.gc[i * 3], anim.gc[i * 3 + 1], anim.gc[i * 3 + 2], THREE.SRGBColorSpace); gcol.setColorAt(i, col); }
    gcol.instanceMatrix.needsUpdate = true; if (gcol.instanceColor) gcol.instanceColor.needsUpdate = true; ride();
  }
  // ---- 県の地物: 川と湖、街のかたまり (人口・従業者のメッシュ)、道路と鉄道。市町の柱を立てているときは、柱の上に載せる ----
  // 載せる高さは頂点シェーダで足す (aRide = [市町の番号 + 1, そのマスの柱の底 − その点の地面])。柱が動いている間に送るのは、市町の数だけの高さで済む
  const cellOfLL = (() => { const key = new Map(); for (let i = 0; i < NCELL; i++) key.set((cells.x0 + cellArr[i * 3]) + ',' + (cells.y0 + cellArr[i * 3 + 1]), i); return (la, lo) => key.get(Math.floor((lo - 100) * 80) + ',' + Math.floor(la * 120)) ?? -1; })();
  const cityOfLL = (la, lo) => { const i = cellOfLL(la, lo); return i < 0 ? -1 : cellCity[i]; }, rideOf = (la, lo, g) => { const i = cellOfLL(la, lo); return i < 0 || cellCity[i] < 0 ? [0, 0] : [cellCity[i] + 1, cellG[i] - g]; };
  const uLift = { value: new Float32Array(NC + 1) }, uRide = { value: 0 }, uPx = { value: 0.001 };
  function ride() { const on = prism.visible; uRide.value = on ? 1 : 0; for (let c = 0; c < NC; c++) uLift.value[c + 1] = on ? anim.ch[c] : 0; }
  // 材質の頂点シェーダに足すもの。ride: 柱の上に載せる / widen: 箱の幅を uW 倍に (cut があれば、値の小さいマスを遠くで消す) / fat: 帯の幅を、遠くでも画面上で px より細くしない / bias: 手前の低い箱に隠れないよう、奥行きを少し手前に寄せる (m。近くから見るときは距離の 2% まで。寄せすぎると尾根の向こうの帯が透ける)
  function patch(mat, o) {
    mat.onBeforeCompile = sh => { let head = '', pre = '', post = '', end = '';
      if (o.ride) { sh.uniforms.uLift = uLift; sh.uniforms.uRide = uRide; head += `uniform float uLift[${NC + 1}];\nuniform float uRide;\nattribute vec2 aRide;\n`; post += 'mvPosition.y += uLift[int(aRide.x + 0.5)] + uRide * aRide.y;\n'; }
      if (o.widen) { sh.uniforms.uW = o.widen; head += 'uniform float uW;\n'; if (o.cut) { sh.uniforms.uCut = o.cut; head += 'uniform float uCut;\nattribute float aVal;\n'; pre += 'float wk = uCut > 0.0 ? smoothstep(uCut * 0.6, uCut * 1.4, aVal) : 1.0;\ntransformed.xz *= uW * wk;\nif (wk < 0.02) transformed.y = 0.0;\n'; } else pre += 'transformed.xz *= uW;\n'; }
      if (o.fat) { sh.uniforms.uPx = uPx; head += 'uniform float uPx;\nattribute vec4 aSide;\n'; post += 'mvPosition.xz += aSide.xy * max(aSide.z, length((modelViewMatrix * mvPosition).xyz) * uPx * aSide.w);\n'; }
      if (o.bias) end = `{ vec4 nb = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + min(${o.bias.toFixed(1)}, -mvPosition.z * 0.02), 1.0); gl_Position.z = nb.z / nb.w * gl_Position.w; }\n`;
      sh.vertexShader = head + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + pre).replace('#include <project_vertex>', 'vec4 mvPosition = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\nmvPosition = instanceMatrix * mvPosition;\n#endif\n' + post + 'mvPosition = modelViewMatrix * mvPosition;\ngl_Position = projectionMatrix * mvPosition;\n' + end); };
    mat.customProgramCacheKey = () => `pv:${o.ride ? 'r' : ''}${o.widen ? 'w' : ''}${o.cut ? 'c' : ''}${o.fat ? 'f' : ''}${o.bias ?? ''}`; return mat;
  }
  // 折れ線 (緯度・経度の並び) を、地面に沿った点の列にする: [x, z, 地面, 載せる市町, 載せる差, 幅の向き x, 幅の向き z, 起点からの距離] × n。起伏のある県内では step より長い区間を刻む
  const inDem = (la, lo) => la >= geo.inner[0] && la <= geo.inner[2] && lo >= geo.inner[1] && lo <= geo.inner[3];
  function trace(p, step = 450) {
    const P2 = []; for (let i = 0; i < p.length; i += 2) { const la = p[i], lo = p[i + 1]; if (i) { const pla = p[i - 2], plo = p[i - 1], n = inDem(la, lo) || inDem(pla, plo) ? Math.min(60, Math.ceil(Math.hypot((la - pla) * KY, (lo - plo) * KX) / step)) : 1; for (let k = 1; k < n; k++) P2.push(pla + (la - pla) * k / n, plo + (lo - plo) * k / n); } P2.push(la, lo); }
    const n = P2.length / 2, q = new Float32Array(n * 8); let s = 0;
    for (let i = 0; i < n; i++) { const la = P2[i * 2], lo = P2[i * 2 + 1], [x, y] = toLocal(la, lo), g = groundLL(la, lo), rd = rideOf(la, lo, g), o = i * 8; if (i) s += Math.hypot(x - q[o - 8], -y - q[o - 7]); q[o] = x; q[o + 1] = -y; q[o + 2] = g; q[o + 3] = rd[0]; q[o + 4] = rd[1]; q[o + 7] = s; }
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1) * 8, b = Math.min(n - 1, i + 1) * 8, o = i * 8; let ax = q[o] - q[a], az = q[o + 1] - q[a + 1], bx = q[b] - q[o], bz = q[b + 1] - q[o + 1]; const l1 = Math.hypot(ax, az), l2 = Math.hypot(bx, bz); if (l1 > 0) { ax /= l1; az /= l1; } if (l2 > 0) { bx /= l2; bz /= l2; } if (!l1) { ax = bx; az = bz; } if (!l2) { bx = ax; bz = az; }
      let nx = -(az + bz), nz = ax + bx; const ln = Math.hypot(nx, nz); if (ln < 1e-6) { nx = -az; nz = ax; } else { nx /= ln; nz /= ln; } const cs = Math.max(0.45, nx * -az + nz * ax); q[o + 5] = nx / cs; q[o + 6] = nz / cs; }   // 折れ角のぶん外へ伸ばす (つなぎ目にすき間を作らない)
    return q;
  }
  // 点の列を帯にして B に足す。half: 幅の半分 (m)、px: 画面上での最小の幅の半分 (px)、off: 地面からの高さ、rev: 模様を逆向きに流す
  const strips = () => ({ pos: [], side: [], ride: [], col: [], uv: [] });
  function emit(B, q, half, px, off, c, rev = false) { const n = q.length / 8, len = q[(n - 1) * 8 + 7];
    const quad = (A, Z) => { for (let k = 0; k < 6; k++) { const P2 = k === 0 || k === 1 || k === 4 ? A : Z, sg = k === 0 || k === 2 || k === 3 ? 1 : -1; B.pos.push(P2[0], P2[2] + off, P2[1]); B.side.push(P2[5] * sg, P2[6] * sg, half, px); B.ride.push(P2[3], P2[4]); B.col.push(c.r, c.g, c.b); B.uv.push((rev ? len - P2[7] : P2[7]) / 26000, sg > 0 ? 0 : 1); } };
    for (let i = 1; i < n; i++) { const a = q.subarray((i - 1) * 8, i * 8), b = q.subarray(i * 8, i * 8 + 8); if (a[3] === b[3]) { quad(a, b); continue; }
      const ma = a.map((v, k) => (v + b[k]) / 2), mb = ma.slice(); ma[3] = a[3]; ma[4] = a[4]; mb[3] = b[3]; mb[4] = b[4]; quad(a, ma); quad(mb, b); } }   // 市町の境をまたぐ区間は、まん中で切って両側の柱の高さに分ける (柱の段差に斜めの帯を張らない)
  const stripGeo = B => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(B.side, 4)); g.setAttribute('aRide', new THREE.Float32BufferAttribute(B.ride, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2)); return g; };
  const WAT = ctx.water ?? null, waterGrp = new THREE.Group(); waterGrp.name = 'pref-water'; grp.add(waterGrp);
  if (WAT) { const pos = [], RD = [];
    for (const lk of WAT.lakes ?? []) { if (lk.p.length < 8) continue; const sh = new THREE.Shape(); let gy = 0, n = 0, cla = 0, clo = 0; for (let k = 0; k < lk.p.length; k += 2) { const [x, y] = toLocal(lk.p[k], lk.p[k + 1]); k ? sh.lineTo(x, y) : sh.moveTo(x, y); gy += groundLL(lk.p[k], lk.p[k + 1]); cla += lk.p[k]; clo += lk.p[k + 1]; n++; } gy /= n; const rd = rideOf(cla / n, clo / n, gy), sg = new THREE.ShapeGeometry(sh).toNonIndexed(), q = sg.attributes.position; for (let i = 0; i < q.count; i++) { pos.push(q.getX(i), gy + 70, -q.getY(i)); RD.push(rd[0], rd[1]); } sg.dispose(); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lg.setAttribute('aRide', new THREE.Float32BufferAttribute(RD, 2)); const lake = new THREE.Mesh(lg, patch(new THREE.MeshBasicMaterial({ color: '#4f9fe6', transparent: true, opacity: 0.92, side: THREE.DoubleSide, fog: false }), { ride: true })); lake.name = 'pref-lake'; lake.frustumCulled = false; lake.renderOrder = 1; waterGrp.add(lake);
    const B = strips(), wc = new THREE.Color('#5aa9ec'); for (const r of WAT.rivers ?? []) emit(B, trace(r.p), r.k === 1 ? 190 : 85, r.k === 1 ? 0.7 : 0.45, 55, wc);
    const river = new THREE.Mesh(stripGeo(B), patch(new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, fog: false }), { ride: true, fat: true, bias: 2000 })); river.name = 'pref-river'; river.frustumCulled = false; river.renderOrder = 1; waterGrp.add(river); }
  // 街のかたまり: 近くでは点描 (マスの半分の幅)、遠くでは人の少ないマスを消して、残りを隣と接する幅にする (1 px ごとの格子模様を出さない)
  const POP = ctx.pop ?? null, fabric = {};
  if (POP) for (const [key, D, vk, kh, vmin, hmax, cut] of [['pop', POP, 'pop', 1.8, 8, 3200, 26], ['emp', POP.emp, 'v', 0.4, 20, 6500, 70]]) { if (!D?.xy) continue; const xy = dec(D.xy, Uint16Array), val = dec(D[vk], Uint16Array), idx = []; for (let i = 0; i < val.length; i++) if (val[i] >= vmin) idx.push(i);
    const n = idx.length, uW = { value: 0.52 }, uCut = { value: 0 }, bg = box.clone(), m = new THREE.InstancedMesh(bg, patch(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), { ride: true, widen: uW, cut: uCut }), n), RD = new Float32Array(n * 2), AV = new Float32Array(n), T = new Float32Array(n), w = KX * D.dlon, d = KY * D.dlat; let vmax = 1; for (const i of idx) vmax = Math.max(vmax, val[i]);
    idx.forEach((i, k) => { const la = D.lat0 + (xy[i * 2 + 1] + 0.5) * D.dlat, lo = D.lon0 + (xy[i * 2] + 0.5) * D.dlon, [x, y] = toLocal(la, lo), g = groundLL(la, lo), rd = rideOf(la, lo, g); RD[k * 2] = rd[0]; RD[k * 2 + 1] = rd[1]; AV[k] = val[i]; T[k] = Math.sqrt(val[i] / vmax); m4.makeScale(w, Math.min(hmax, 140 + val[i] * kh), d); m4.setPosition(x, g, -y); m.setMatrixAt(k, m4); });
    bg.setAttribute('aRide', new THREE.InstancedBufferAttribute(RD, 2)); bg.setAttribute('aVal', new THREE.InstancedBufferAttribute(AV, 1)); m.name = 'pref-fabric-' + key; m.frustumCulled = false; m.visible = false; m.userData = { t: T, uW, uCut, cell: w, cut }; grp.add(m); fabric[key] = m; }
  // ---- 道路と鉄道 (線形: 道路は OpenStreetMap、鉄道は国土数値情報。tools/make_corridors.py)。下敷きの線と、他県からの流入を載せる推計 ----
  const COR = ctx.corridors?.road?.edges?.length && ctx.corridors?.rail?.edges?.length ? ctx.corridors : null, XFER = 6;   // XFER: 新幹線と在来線の乗り換えにかける時間の目安 (分)
  const NETK = { p: [50, 0.42, 62], t: [75, 0.6, 70], m: [140, 0.95, 78], r: [70, 0.6, 86], s: [120, 0.95, 94] };   // 種別ごとの [幅の半分 (m), 画面上の最小の幅の半分 (px), 地面からの高さ (m)]。あとの種別ほど上に描く
  const NETC = { light: { m: '#17935f', t: '#c98432', p: '#aaa392', s: '#2c3f96', r: '#474f60' }, dark: { m: '#56e0a8', t: '#d9a85f', p: '#707a94', s: '#9fb4ff', r: '#e4e9f4' } };
  const netMat = (o = {}) => patch(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, ...o }), { ride: true, fat: true, bias: o.map ? 3200 : 2000 });
  let netMesh = null, flowMesh = null, routes = null;
  // 下敷きの線。あとの種別ほど上に描く。県の外の線は細くする
  function ensureNet() { if (netMesh || !COR) return netMesh; const B = strips(), rg = [], c = new THREE.Color('#888888');
    for (const kk of Object.keys(NETK)) { const s0 = B.pos.length / 3; for (const e of [...COR.road.edges, ...COR.rail.edges]) if (e.k === kk) { const outside = !inDem(e.p[0], e.p[1]) && !inDem(e.p[e.p.length - 2], e.p[e.p.length - 1]); emit(B, trace(e.p, 600), NETK[kk][0] * (outside ? 0.8 : 1), NETK[kk][1] * (outside ? 0.6 : 1), NETK[kk][2], c); } rg.push([kk, s0, B.pos.length / 3]); }
    netMesh = new THREE.Mesh(stripGeo(B), netMat()); netMesh.name = 'pref-net'; netMesh.frustumCulled = false; netMesh.renderOrder = 2; netMesh.userData.rg = rg; grp.add(netMesh); return netMesh; }
  // 流入を載せる道順: 出発地の側の入口 (5 方面) から、市町の中で県外の人が多い場所 (最大 3 か所) まで、所要時間がいちばん短い経路。実際に通った経路ではない
  const ENT = ['東京', 'さいたま', '水戸', '前橋', '福島'], ENTDIR = { 東京: '東京・南関東・西日本から', さいたま: '埼玉から', 水戸: '茨城から', 前橋: '群馬・北陸・信越から', 福島: '東北・北海道から' };
  const startOf = p => { const n = P.prefs[p], c = P.cap[p]; if (n === '埼玉県') return 'さいたま'; if (n === '茨城県') return '水戸'; if (['群馬県', '新潟県', '長野県', '富山県', '石川県'].includes(n)) return '前橋'; if (c[0] > 37.2) return '福島'; return '東京'; };
  function ensureRoutes() {
    if (routes || !COR) return routes;
    // 行き先: 市町ごとに、県外の人がいちばん多いメッシュと、そこから 6 km 以上離れた次の山 (最大 3 か所)。市町の流入は、近いほうの行き先へ人数の比で分ける
    const dests = [], val = i => gV[i * NGF + 1] + gV[i * NGF + 2], byCity = P.cities.map(() => []), far = (i, j) => Math.hypot(gPos[i * 2] - gPos[j * 2], gPos[i * 2 + 1] - gPos[j * 2 + 1]); for (let i = 0; i < NG; i++) if (gCity[i] >= 0 && val(i) > 0) byCity[gCity[i]].push(i);
    P.cities.forEach((_, c) => { const G = byCity[c].sort((a, b) => val(b) - val(a)); if (!G.length) { dests.push({ c, x: cityXY[c][0], y: cityXY[c][1], w: 1, rail: railShare[c] }); return; }
      const ctr = [G[0]]; for (const i of G) { if (ctr.length >= 3 || val(i) < val(G[0]) * 0.12) break; if (ctr.every(j => far(i, j) >= 6000)) ctr.push(i); }
      const acc = ctr.map(() => [0, 0, 0]); let tot = 0; for (const i of G) { let b = 0; ctr.forEach((j, q) => { if (far(i, j) < far(i, ctr[b])) b = q; }); acc[b][0] += val(i); acc[b][1] += gV[i * NGF + 3]; acc[b][2] += gV[i * NGF + 4]; tot += val(i); }
      const ds = ctr.map((j, q) => ({ c, x: gPos[j * 2], y: gPos[j * 2 + 1], w: acc[q][0] / tot, rail: acc[q][1] + acc[q][2] > 0 ? acc[q][2] / (acc[q][1] + acc[q][2]) : railShare[c] })), mean = ds.reduce((s, d) => s + d.w * d.rail, 0); for (const d of ds) d.rail = mean > 0 ? Math.min(1, d.rail * railShare[c] / mean) : railShare[c]; dests.push(...ds); });   // 市町の計は、市町の単位の車と鉄道の比に合わせる
    // 線形のグラフ。行き先にいちばん近い線の上の点に節点を足す (車は国道・主要地方道、鉄道は在来線・私鉄の上。高速道路と新幹線の途中では降りない)
    const mk = (D, kinds) => { const G = { nodes: D.nodes.map(q => [q[0], q[1]]), edges: D.edges.map(e => ({ ...e })), named: D.named }, node = [], gap = [];
      for (const d of dests) { let best = null;
        G.edges.forEach((e, ei) => { if (!kinds.includes(e.k)) return; let pa = toLocal(e.p[0], e.p[1]), s = 0; for (let i = 2; i < e.p.length; i += 2) { const pb = toLocal(e.p[i], e.p[i + 1]), dx = pb[0] - pa[0], dy = pb[1] - pa[1], L2 = dx * dx + dy * dy, t = L2 ? Math.min(1, Math.max(0, ((d.x - pa[0]) * dx + (d.y - pa[1]) * dy) / L2)) : 0, dd = Math.hypot(pa[0] + dx * t - d.x, pa[1] + dy * t - d.y), len = Math.sqrt(L2); if (!best || dd < best.d) best = { d: dd, ei, i, t, s: s + len * t }; s += len; pa = pb; } e.len = s; });
        if (!best) { node.push(-1); gap.push(0); continue; } const e = G.edges[best.ei], i = best.i; gap.push(best.d); if (best.s < 80) { node.push(e.a); continue; } if (e.len - best.s < 80) { node.push(e.b); continue; }
        const la = e.p[i - 2] + (e.p[i] - e.p[i - 2]) * best.t, lo = e.p[i - 1] + (e.p[i + 1] - e.p[i - 1]) * best.t, nn = G.nodes.push([la, lo]) - 1, f = best.s / e.len; G.edges.push({ a: nn, b: e.b, k: e.k, km: e.km * (1 - f), n: e.n, p: [la, lo, ...e.p.slice(i)] }); e.p = [...e.p.slice(0, i), la, lo]; e.km *= f; e.b = nn; node.push(nn); }
      const adj = G.nodes.map(() => []); G.edges.forEach((e, ei) => { adj[e.a].push(ei); if (e.b !== e.a) adj[e.b].push(ei); });
      const trees = new Map(), tree = s => { let T = trees.get(s); if (T) return T; const n = G.nodes.length, dist = new Float64Array(n).fill(Infinity), pe = new Int32Array(n).fill(-1), done = new Uint8Array(n); dist[s] = 0;
        for (;;) { let u = -1; for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i; if (u < 0) break; done[u] = 1; for (const ei of adj[u]) { const e = G.edges[ei], w = e.a === u ? e.b : e.a, t = dist[u] + (e.k === 'x' ? XFER : e.km / (COR.speed[e.k] ?? 40) * 60); if (t < dist[w]) { dist[w] = t; pe[w] = ei; } } }
        trees.set(s, T = { dist, pe }); return T; };
      return { G, node, gap, tree }; };
    return routes = { dests, nets: [mk(COR.road, ['t', 'p']), mk(COR.rail, ['r'])] };
  }
  function axisFlow(k, m, lifted) {
    const rt = ensureRoutes(), W = ENT.map(() => rt.dests.map(() => [0, 0])), ent = new Map(), vol = [new Map(), new Map()], arrive = rt.dests.map(() => [0, 0]), out = [], rmap = new Map();
    for (const p of (S.pref >= 0 ? [S.pref] : order)) { const ei = ENT.indexOf(startOf(p)); rt.dests.forEach((d, di) => { const v = cityPref(d.c, p, k, m) * d.w; if (v > 0) { W[ei][di][0] += v * (1 - d.rail); W[ei][di][1] += v * d.rail; } }); }
    ENT.forEach((en, ei) => { for (const rl of [0, 1]) { const N = rt.nets[rl], s = N.G.named['入口:' + en]; if (s == null) continue; const T = N.tree(s);
      rt.dests.forEach((d, di) => { const w = W[ei][di][rl]; let u = N.node[di]; if (!(w > 0) || u < 0 || !(T.dist[u] < Infinity)) return; (ent.get(en) ?? ent.set(en, [0, 0]).get(en))[rl] += w; arrive[di][rl] += w;
        for (let guard = 0; u !== s && T.pe[u] >= 0 && guard < 5000; guard++) { const ei2 = T.pe[u], e = N.G.edges[ei2], q = vol[rl].get(ei2) ?? vol[rl].set(ei2, [0, 0]).get(ei2); if (e.b === u) { q[0] += w; u = e.a; } else { q[1] += w; u = e.b; } } }); } });
    let mx = 1e-6; for (const V of vol) for (const q of V.values()) mx = Math.max(mx, q[0] + q[1]);
    // 帯 (太さ = 人数。模様は進む向きへ流れる)。鉄道は道路の上に描く
    const B = strips(), cc = new THREE.Color();
    for (const rl of [0, 1]) { cc.set(rl ? '#3d9bff' : '#ff9a3c'); for (const [ei, q] of vol[rl]) { const e = rt.nets[rl].G.edges[ei], v = q[0] + q[1]; if (e.n) { const key = e.n + '|' + rl; rmap.set(key, Math.max(rmap.get(key) ?? 0, v)); } if (e.k === 'x' || v < mx * 0.002) continue; emit(B, e.q ??= trace(e.p, 600), 170 + 1500 * Math.sqrt(v / mx), 1 + 6.5 * Math.sqrt(v / mx), rl ? 480 : 420, cc, q[1] > q[0]); } }
    if (!flowMesh) { flowMesh = new THREE.Mesh(new THREE.BufferGeometry(), netMat({ map: flowTex })); flowMesh.name = 'pref-flow'; flowMesh.frustumCulled = false; flowMesh.renderOrder = 7; grp.add(flowMesh); } flowMesh.geometry.dispose(); flowMesh.geometry = stripGeo(B);
    // 線から離れた行き先 (鉄道の通らない市町など) へは、細い弧でつなぐ
    const up = (la, lo) => { const c = cityOfLL(la, lo); return lifted && c >= 0 ? anim.ct[c] : 0; };
    for (const rl of [0, 1]) { const N = rt.nets[rl]; rt.dests.forEach((d, di) => { const w = arrive[di][rl]; if (N.gap[di] < 3000 || w < mx * 0.004) return; const g = N.G.nodes[N.node[di]], la = lat0 + d.y / KY, lo = lon0 + d.x / KX; out.push({ a: v3(g[0], g[1], 500 + up(g[0], g[1])), b: v3(la, lo, 500 + up(la, lo)), r: 130 + 1100 * Math.sqrt(w / mx), c: rl ? '#8cc8ff' : '#ffc27a', lift: 0.16 }); }); }
    return { arcs: out, vol, mx, ent, routes: rmap, at: (rl, name) => { const N = rt.nets[rl], i = N.G.named[name]; return i == null ? null : N.G.nodes[i]; } };
  }
  function tintMaps() { const tint = (m, k, dk, dn, lt) => { const mp = m.material.map; m.material.color.set(S.dark ? (mp && mp === mapTex[k + 'Dark'] ? dk : mp ? dn : '#1b2438') : lt); }; tint(outer, 'outer', '#aab4cc', '#39425c', '#dfe4ec'); tint(inner, 'inner', '#ffffff', '#59637f', '#ffffff'); }
  function paintBase() { waterGrp.visible = !!S.water; for (const q of waterGrp.children) q.material.color.set(q.name === 'pref-lake' ? (S.dark ? '#2b6fc0' : '#4f9fe6') : (S.dark ? '#7fb6ff' : '#ffffff')), q.material.opacity = q.name === 'pref-lake' ? 0.92 : S.dark ? 0.5 : 0.85;
    for (const [k, m] of Object.entries(fabric)) { m.visible = S.fab === k; if (!m.visible || m.userData.dark === S.dark) continue; m.userData.dark = S.dark; const lo = new THREE.Color(S.dark ? '#6b4a1c' : '#ffffff'), hi = new THREE.Color(S.dark ? '#fff0b8' : '#cfc6b6'), T = m.userData.t; for (let i = 0; i < T.length; i++) { col.copy(lo).lerp(hi, T[i]); m.setColorAt(i, col); } m.instanceColor.needsUpdate = true;
      const mt = m.material; mt.blending = S.dark ? THREE.AdditiveBlending : THREE.NormalBlending; mt.transparent = S.dark; mt.depthWrite = !S.dark; mt.opacity = S.dark ? 0.85 : 1; mt.needsUpdate = true; }   // 夜は光を足し合わせる。昼は不透明 (半透明だと、向きによって後ろが透けたり透けなかったりする)
    if (S.net && COR) ensureNet(); if (netMesh) { netMesh.visible = !!S.net; if (netMesh.visible && netMesh.userData.dark !== S.dark) { netMesh.userData.dark = S.dark; const C = NETC[S.dark ? 'dark' : 'light'], a = netMesh.geometry.attributes.color; for (const [kk, s0, s1] of netMesh.userData.rg) { col.set(C[kk]); for (let i = s0; i < s1; i++) a.setXYZ(i, col.r, col.g, col.b); } a.needsUpdate = true; netMesh.material.opacity = S.dark ? 0.9 : 0.96; } }
    ride(); }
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
  const venuePins = [0, 1, 2, 3, 4, 5].map(() => { const q = new THREE.Mesh(shade(new THREE.CylinderGeometry(0.15, 1, 1, 12).translate(0, 0.5, 0)), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, fog: false })); q.visible = false; grp.add(q); return q; });
  const labels = new THREE.Group(); grp.add(labels);
  let texPrev = new Map(), texNow = new Map();
  function label(text, sub, pos, o = {}) {
    const key = [text, sub, o.c, o.bg, o.sc].join('\u0001'); let T = texNow.get(key) ?? texPrev.get(key);
    if (!T) { const c = document.createElement('canvas'), g = c.getContext('2d'), F = 44, f2 = 32; g.font = `600 ${F}px sans-serif`; const w1 = g.measureText(text).width; g.font = `${f2}px sans-serif`; const w2 = sub ? g.measureText(sub).width : 0, W = Math.ceil(Math.max(w1, w2) + 36), H = sub ? 108 : 64; c.width = W; c.height = H;
      g.fillStyle = o.bg ?? 'rgba(8,12,24,0.82)'; g.beginPath(); g.roundRect(0, 0, W, H, 14); g.fill(); if (o.c) { g.fillStyle = o.c; g.fillRect(0, 0, 10, H); }
      g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = `600 ${F}px sans-serif`; g.fillStyle = '#ffffff'; g.fillText(text, W / 2 + (o.c ? 4 : 0), 34); if (sub) { g.font = `${f2}px sans-serif`; g.fillStyle = o.sc ?? '#ffd08a'; g.fillText(sub, W / 2 + (o.c ? 4 : 0), 82); }
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; T = { tex, asp: W / H }; }
    texPrev.delete(key); texNow.set(key, T);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.tex, depthTest: false, depthWrite: false, fog: false, transparent: true })); s.position.copy(pos); s.center.set(0.5, 0); s.renderOrder = 60; s.userData = { asp: T.asp, k: (o.k ?? 1) * (sub ? 1 : 0.6) }; labels.add(s); return s;
  }
  const clearLabels = () => { for (const s of [...labels.children]) { s.material.dispose(); labels.remove(s); } for (const T of texPrev.values()) T.tex.dispose(); texPrev = texNow; texNow = new Map(); };
  // ---- 塗り直し ----
  let cur = { max: 1, unit: '人/日', stops: RAMP.light, title: '' }, pinIdx = [];
  const far = p => { const c = P.cap[p], o = geo.outer; return c[0] < o[0] || c[0] > o[2] || c[1] < o[1] || c[1] > o[3]; };
  const edge = p => { const c = P.cap[p], o = geo.outer, t = P.cap[TI], dl = c[0] - t[0], dn = c[1] - t[1]; let k = 1; if (dl > 0) k = Math.min(k, (o[2] - 0.12 - t[0]) / dl); if (dl < 0) k = Math.min(k, (o[0] + 0.12 - t[0]) / dl); if (dn > 0) k = Math.min(k, (o[3] - 0.12 - t[1]) / dn); if (dn < 0) k = Math.min(k, (o[1] + 0.12 - t[1]) / dn); return [t[0] + dl * k, t[1] + dn * k]; };   // 地図の外の都道府県は、その方向の地図の端に置く
  const capLL = p => far(p) ? edge(p) : P.cap[p];
  // ---- 期間を選んで平常時と比べる ----
  // 平常時 = 期間の外の、同じ曜日区分 (平日 / 土曜 / 日曜・祝日) の平均。期間の曜日の内訳に合わせて期待値を作り、実際の値をそれで割る
  const DAY0 = Date.parse(P.meta.start + 'T00:00:00Z'), dayOf = s => Math.round((Date.parse(s + 'T00:00:00Z') - DAY0) / 864e5), isoOf = i => new Date(DAY0 + i * 864e5).toISOString().slice(0, 10), mdOf = i => { const d = new Date(DAY0 + i * 864e5); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
  const PRESETS = (() => { const o = [], y0 = new Date(DAY0).getUTCFullYear(), add = (n, a, b) => { const s = dayOf(a), e = dayOf(b); if (s >= 0 && e < ND && e >= s) o.push({ n, s, e }); };
    for (let y = y0; isoOf(ND - 1) >= `${y}-01-01`; y++) { add(`${y} 年 年始（1/1〜1/5）`, `${y}-01-01`, `${y}-01-05`); add(`${y} 年 桜の時期（3/25〜4/10）`, `${y}-03-25`, `${y}-04-10`); add(`${y} 年 大型連休（4/27〜5/6）`, `${y}-04-27`, `${y}-05-06`); add(`${y} 年 夏休み（7/20〜8/31）`, `${y}-07-20`, `${y}-08-31`); add(`${y} 年 お盆（8/10〜8/18）`, `${y}-08-10`, `${y}-08-18`); add(`${y} 年 紅葉（10/20〜11/20）`, `${y}-10-20`, `${y}-11-20`); add(`${y} 年 年末（12/27〜12/31）`, `${y}-12-27`, `${y}-12-31`); } return o; })();
  const cDaily = dec(P.city.daily, Float32Array), sDaily = P.spots?.daily ? dec(P.spots.daily, Uint16Array) : null, dTopP = P.pref.dTop?.p ?? [], dTopV = P.pref.dTop ? dec(P.pref.dTop.v, Float32Array) : null, dcls = P.meta.cls;
  function ratioOf(get) { const s = S.ps, e = S.pe, sum = [0, 0, 0], n = [0, 0, 0], np = [0, 0, 0]; let act = 0; for (let i = 0; i < ND; i++) { const c = dcls[i], v = get(i); if (i >= s && i <= e) { act += v; np[c]++; } else { sum[c] += v; n[c]++; } } const days = e - s + 1; let exp = 0; for (let c = 0; c < 3; c++) exp += np[c] * (n[c] ? sum[c] / n[c] : 0); return { act: act / days, exp: exp / days, r: exp > 0 ? act / exp : 0 }; }
  function seasonCalc() {
    if (!(S.pe >= S.ps) || S.ps < 0) { const q = PRESETS.find(p => /紅葉/.test(p.n)) ?? PRESETS[0] ?? { s: 0, e: Math.min(ND - 1, 13) }; S.ps = q.s; S.pe = q.e; }
    S.pe = Math.min(ND - 1, S.pe); const pre = PRESETS.find(p => p.s === S.ps && p.e === S.pe);
    return { label: pre ? pre.n.replace(/（.*/, '') : `${isoOf(S.ps)}〜${isoOf(S.pe)}`, days: S.pe - S.ps + 1, all: ratioOf(i => dOut[i]), inn: ratioOf(i => dIn[i]), lodg: ratioOf(i => dLodg[i]), city: P.cities.map((_, c) => ratioOf(i => cDaily[(c * ND + i) * 2])), spot: sDaily ? SP.map((_, s) => ratioOf(i => sDaily[s * ND + i])) : [], pref: new Map(dTopP.map((p, k) => [p, ratioOf(i => dTopV[k * ND + i])])) };
  }
  const DIV = dark => dark ? ['#3b82f6', '#27406e', '#3a3f55', '#8a3a3a', '#ff5a4d'] : ['#2166ac', '#92c5de', '#f4f4f4', '#f4a582', '#b2182b'], divAt = r => rampAt(DIV(S.dark), Math.max(0, Math.min(1, 0.5 + Math.log2(Math.max(1e-6, r)) / 2)));   // 0.5 倍〜2 倍を青〜赤に
  // ---- クラブの商圏 (試合日に会場へ来た人の居住地) ----
  const hav = (la1, lo1, la2, lo2) => { const R = 6371, p = Math.PI / 180, a = Math.sin((la2 - la1) * p / 2) ** 2 + Math.cos(la1 * p) * Math.cos(la2 * p) * Math.sin((lo2 - lo1) * p / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(a)); };
  const BANDS = [[0, 20, '〜20 km'], [20, 50, '20〜50 km'], [50, 100, '50〜100 km'], [100, 200, '100〜200 km'], [200, 1e9, '200 km〜']], cityIdx = new Map(P.cities.map((c, i) => [c.c, i]));
  const llClamp = (la, lo) => { const o = geo.outer; if (la >= o[0] && la <= o[2] && lo >= o[1] && lo <= o[3]) return [la, lo, false]; const t = P.cap[TI], dl = la - t[0], dn = lo - t[1]; let k = 1; if (dl > 0) k = Math.min(k, (o[2] - 0.12 - t[0]) / dl); if (dl < 0) k = Math.min(k, (o[0] + 0.12 - t[0]) / dl); if (dn > 0) k = Math.min(k, (o[3] - 0.12 - t[1]) / dn); if (dn < 0) k = Math.min(k, (o[1] + 0.12 - t[1]) / dn); return [t[0] + dl * k, t[1] + dn * k, true]; };
  const VSP = P.venueSpots ?? null;
  const fval = r => S.cmet === 'd' ? Math.max(0, r.g - r.b) : r.g, bearing = (la1, lo1, la2, lo2) => Math.atan2((lo2 - lo1) * Math.cos(la1 * Math.PI / 180), la2 - la1), RINGS = [20, 50, 100, 200], DIRS = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
  const ringGrp = new THREE.Group(); grp.add(ringGrp); let lastFan = null;
  function rings(F) { for (const q of [...ringGrp.children]) { q.geometry.dispose(); q.material.dispose(); ringGrp.remove(q); } if (!F) return; const c = v3(F.v.lat, F.v.lon, 0); c.y = 0;
    RINGS.forEach((km, i) => { const r = km * 1000, w = 180 + km * 5, q = new THREE.Mesh(new THREE.RingGeometry(r - w, r + w, 160), new THREE.MeshBasicMaterial({ color: F.col, transparent: true, opacity: S.dark ? 0.75 : 0.6, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false })); q.rotation.x = -Math.PI / 2; q.position.set(c.x, 700, c.z); q.renderOrder = 6; ringGrp.add(q);
      const a = -Math.PI * 0.27, sh = F.bands[i][0] / Math.max(1e-6, F.known[0]); label(`${km} km`, `この内側 ${BANDS[i][2]}: ${pct(sh)}`, new THREE.Vector3(c.x + Math.sin(a) * r, 900, c.z - Math.cos(a) * r), { k: 0.42 + i * 0.05, c: F.col, bg: S.dark ? 'rgba(10,16,30,0.8)' : 'rgba(30,40,60,0.78)' }); });
    for (let d = 0; d < 8; d++) { const a = d * Math.PI / 4, g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(c.x, 650, c.z), new THREE.Vector3(c.x + Math.sin(a) * 215000, 650, c.z - Math.cos(a) * 215000)]), q = new THREE.Line(g, new THREE.LineBasicMaterial({ color: F.col, transparent: true, opacity: 0.35, depthTest: false, fog: false })); ringGrp.add(q); } }
  // 会場を中心に、方角と距離だけで並べた図 (半径は距離の平方根)
  function polar(F) {
    const W = 320, C = W / 2, R = 132, rk = km => R * Math.min(1, Math.sqrt(km / 250)), pts = F.rows.filter(r => r.km != null && r.code !== '09201' && fval(r) > 0).map(r => { const br = bearing(F.v.lat, F.v.lon, r.lat, r.lon); return { r, br, x: C + rk(r.km) * Math.sin(br), y: C - rk(r.km) * Math.cos(br), v: fval(r) }; }).sort((a, b) => b.v - a.v), mx = pts[0]?.v ?? 1, tot = pts.reduce((q, t) => q + t.v, 0) || 1;
    const sec = new Float64Array(8); for (const t of pts) sec[((Math.round(t.br / (Math.PI / 4)) % 8) + 8) % 8] += t.v; const smx = Math.max(1e-6, ...sec);
    let g = ''; for (let d = 0; d < 8; d++) { const a0 = (d - 0.5) * Math.PI / 4, a1 = (d + 0.5) * Math.PI / 4, rr = R * (0.25 + 0.75 * Math.sqrt(sec[d] / smx)), P1 = [C + Math.sin(a0) * rr, C - Math.cos(a0) * rr], P2 = [C + Math.sin(a1) * rr, C - Math.cos(a1) * rr], am = d * Math.PI / 4; if (sec[d] > 0) g += `<path d="M${C},${C} L${P1[0].toFixed(1)},${P1[1].toFixed(1)} A${rr.toFixed(1)},${rr.toFixed(1)} 0 0 1 ${P2[0].toFixed(1)},${P2[1].toFixed(1)} Z" fill="${F.col}" opacity="${(0.1 + 0.22 * sec[d] / smx).toFixed(2)}"><title>${DIRS[d]}の方角 ${pct(sec[d] / tot)}</title></path>`; g += `<text x="${(C + Math.sin(am) * (R + 14)).toFixed(1)}" y="${(C - Math.cos(am) * (R + 14) + 3).toFixed(1)}" font-size="8.5" fill="#c6d4e8" text-anchor="middle">${DIRS[d]} ${pct(sec[d] / tot)}</text>`; }
    for (const km of RINGS) g += `<circle cx="${C}" cy="${C}" r="${rk(km).toFixed(1)}" fill="none" stroke="#6f86ad" stroke-width="0.7" stroke-dasharray="2 3"/><text x="${C + 2}" y="${(C - rk(km) + 9).toFixed(1)}" font-size="7.5" fill="#8ea2c2">${km} km</text>`;
    pts.slice(0, 60).reverse().forEach(t => { g += `<circle cx="${t.x.toFixed(1)}" cy="${t.y.toFixed(1)}" r="${(2 + 11 * Math.sqrt(t.v / mx)).toFixed(1)}" fill="${t.r.code.startsWith('09') ? F.col : '#4da3ff'}" fill-opacity="0.72" stroke="#0c1424" stroke-width="0.6"><title>${esc(t.r.n)} ${t.r.km.toFixed(0)} km・${fmt(t.v)} 人/日</title></circle>`; });
    const used = []; pts.slice(0, 9).forEach(t => { let y = t.y - 4 - 11 * Math.sqrt(t.v / mx) * 0.6; while (used.some(u => Math.abs(u[0] - t.x) < 44 && Math.abs(u[1] - y) < 9)) y -= 9; used.push([t.x, y]); g += `<text x="${t.x.toFixed(1)}" y="${y.toFixed(1)}" font-size="8" fill="#ffffff" text-anchor="middle" paint-order="stroke" stroke="#0c1424" stroke-width="2.2">${esc(t.r.n)}</text>`; });
    g += `<circle cx="${C}" cy="${C}" r="5" fill="#ffffff" stroke="${F.col}" stroke-width="2.5"/><text x="${C}" y="${C + 16}" font-size="8.5" fill="#ffffff" text-anchor="middle" font-weight="700" paint-order="stroke" stroke="#0c1424" stroke-width="2.4">${esc(F.v.n)}</text>`;
    return `<svg viewBox="0 0 ${W} ${W}" width="100%" style="display:block;background:rgba(8,14,26,0.55);border-radius:8px">${g}</svg><div class="legend"><span><i style="background:${F.col}"></i>県内の市町</span><span><i style="background:#4da3ff"></i>県外の市区町村</span><span>円の大きさ = 人数</span></div>`;
  }
  function fanCalc() {
    const gp = ctx.gpsRef?.(); if (!gp?.combos?.length) return null; const list = S.combo === 'all' ? gp.combos.filter(c => !c.events && gp.V[c.v]) : [gp.combos.find(c => c.key === S.combo) ?? gp.combos[0]].filter(c => gp.V[c.v]);
    const out = { gp, list: [], cityV: new Float32Array(NC), prefV: new Float32Array(NP), self: new Set(), label: S.combo === 'all' ? '全クラブ' : list[0]?.club.n ?? '' };
    for (const cb of list) { const K = gp.clubCalc(cb), v = gp.V[cb.v], gi = K.gi, sg = new Set(gi), wOf = new Map(), nj = v.org.cities.length, g = new Float64Array(nj), b = new Float64Array(nj); let wsum = 0; for (const q of K.groups) { wsum += q.w; for (const d of q.bd) wOf.set(d, q.w / q.bd.length); }
      for (let k = 0; k < v.org.d.length; k++) { const d = v.org.d[k]; if (sg.has(d)) g[v.org.j[k]] += v.org.w[k]; const w = wOf.get(d); if (w) b[v.org.j[k]] += v.org.w[k] * w; }
      let og = 0, ob = 0; for (const d of gi) og += v.org.other[d]; for (const [d, w] of wOf) ob += v.org.other[d] * w; const ng = Math.max(1, gi.length); og /= ng; ob /= Math.max(1, wsum);
      const rows = v.org.cities.map((code, j) => { const q = gp.G.cities[code]; return { code, n: q?.[0] ?? code, lat: q?.[1], lon: q?.[2], g: g[j] / ng, b: b[j] / Math.max(1, wsum), km: q ? hav(v.lat, v.lon, q[1], q[2]) : null }; }).filter(r => r.g > 0 || r.b > 0);
      const bands = BANDS.map(([lo, hi]) => { let a = 0, c = 0; for (const r of rows) if (r.km != null && r.km >= lo && r.km < hi) { a += r.g; c += r.b; } return [a, c]; }), known = [rows.reduce((s, r) => s + (r.km != null ? r.g : 0), 0), rows.reduce((s, r) => s + (r.km != null ? r.b : 0), 0)], mkm = [rows.reduce((s, r) => s + (r.km ?? 0) * r.g, 0) / Math.max(1e-6, known[0]), rows.reduce((s, r) => s + (r.km ?? 0) * r.b, 0) / Math.max(1e-6, known[1])];
      const byPref = new Map(); for (const r of rows) { const p = +r.code.slice(0, 2) - 1, q = byPref.get(p) ?? byPref.set(p, [0, 0]).get(p); q[0] += r.g; q[1] += r.b; if (p === TI) { const ci = cityIdx.get(r.code); if (ci != null) out.cityV[ci] += fval(r); } else out.prefV[p] += fval(r); }
      const vcity = cityIdx.get('09201'); if (vcity != null) out.self.add(vcity);   // 会場のある市に住む人は来訪者に入らない
      const vi = VSP ? VSP.venues.findIndex(q => q.k === cb.v) : -1, links = vi >= 0 ? VSP.rows.filter(r => r[0] === vi) : [];
      out.list.push({ cb, v, col: cb.club.color ?? '#ffc400', ng: gi.length, rows, bands, known, mkm, byPref, tot: [known[0] + og, known[1] + ob], other: [og, ob], links, vinfo: vi >= 0 ? VSP.venues[vi] : null });
    }
    return out.list.length ? out : null;
  }
  function paint() {
    if (!shown) return; const axisOn = S.mode === 'in' && S.arcs && S.path === 'axis' && !!COR, k = S.cls, m = S.month, stops = RAMP[S.dark ? 'dark' : 'light'], arcs = [], HMAX = 15000; clearLabels(); pinIdx = [];
    const cityAt = (c, h) => new THREE.Vector3(cityXY[c][0], h + cityG[c], -cityXY[c][1]);
    // 市町の値
    let cv = new Float32Array(NC), title = '', pv = null, sea = null, fan = null;
    if (S.mode === 'in') { for (let c = 0; c < NC; c++) cv[c] = cityIn(c, k, m, S.pref); title = S.pref >= 0 ? `${P.prefs[S.pref]}から来た人` : '県外から来た人'; }
    else if (S.mode === 'circ') { const kk = S.cls; if (S.city >= 0) { for (let c = 0; c < NC; c++) cv[c] = c === S.city ? 0 : pair(S.city, c, S.home, kk); title = `${P.cities[S.city].n}と同じ日に訪れた人`; } else { for (let c = 0; c < NC; c++) for (let d = 0; d < NC; d++) if (c !== d) cv[c] += pair(c, d, S.home, kk); title = 'ほかの市町と同じ日に訪れた人（のべ）'; } }
    else if (S.mode === 'season') { sea = seasonCalc(); for (let c = 0; c < NC; c++) cv[c] = sea.city[c].act; title = `${sea.label}（${mdOf(S.ps)}〜${mdOf(S.pe)}）の県外から来た人。色は平常時との比`; }
    else if (S.mode === 'club') { fan = fanCalc(); if (fan) for (let c = 0; c < NC; c++) cv[c] = fan.cityV[c]; lastFan = fan; title = fan?.list.length === 1 ? `${fan.label}（${fan.list[0].v.n}）を中心に: ${S.cmet === 'd' ? '試合日に増えた人の居住地' : '試合日に来た人の居住地'}` : '全クラブ: 試合日に来た人の居住地'; }
    else { for (let c = 0; c < NC; c++) cv[c] = cityIn(c, k, m); title = '県外から来た人'; }
    const cmax = Math.max(1e-6, ...cv), useCity = S.layer === 'city';
    for (let c = 0; c < NC; c++) { const t = Math.sqrt(cv[c] / cmax); anim.ct[c] = useCity ? 250 + HMAX * t * (S.mode === 'spot' ? 0.25 : axisOn ? 0.16 : fan ? 0.45 : 1) : 1; const rgb = sea ? divAt(sea.city[c].r) : fan?.self.has(c) ? (S.dark ? [0.3, 0.33, 0.42] : [0.72, 0.75, 0.8]) : S.mode === 'circ' && c === S.city ? [1, 1, 1] : rampAt(stops, t); anim.cct.set(rgb, c * 3); }
    prism.visible = useCity; gcol.visible = !useCity;
    if (!useCity) { const f = S.gf, vals = new Float32Array(NG); let mx = 0; const srt = []; for (let i = 0; i < NG; i++) { vals[i] = gV[i * NGF + f]; if (vals[i] > 0) srt.push(vals[i]); } srt.sort((a, b) => a - b); mx = Math.max(1e-6, srt[Math.floor(srt.length * 0.997)] ?? 1);
      for (let i = 0; i < NG; i++) { const t = Math.min(1, Math.sqrt(vals[i] / mx)); anim.gt[i] = vals[i] > 0 ? 120 + 13000 * t * t : 1; anim.gc.set(rampAt(stops, t), i * 3); } cur = { max: mx, unit: '人/日', stops, title: `1 km メッシュ: ${GR.fields[f]}` }; }
    else cur = sea ? { max: 2, unit: '倍', stops: DIV(S.dark), title, ticks: ['0.5 倍', '0.7', '1.0（平常）', '1.4', '2.0 倍'] } : { max: cmax, unit: '人/日', stops, title };
    anim.live = 1;
    // 都道府県の塗り分けと柱 (流入)
    pv = P.prefs.map((_, p) => p === TI ? 0 : prefVal(p, k, m)); const pmax = Math.max(1e-6, ...pv);
    fills.forEach(f => { if (!f) return; const p = f.userData.pref, on = S.mode === 'in' && p !== TI; f.visible = on || p !== TI; if (p === TI) { f.visible = false; return; } const t = Math.sqrt(pv[p] / pmax); if (on) { f.material.color.setRGB(...rampAt(stops, t), THREE.SRGBColorSpace); f.material.opacity = (S.pref < 0 || S.pref === p ? (S.dark ? 0.42 : 0.62) : 0.18) * (axisOn ? 0.5 : 1); } else { f.material.color.set(S.dark ? '#0a1020' : '#eef2f8'); f.material.opacity = 0.55; } });
    if (sea) fills.forEach(f => { const p = f?.userData.pref, q = f && p !== TI ? sea.pref.get(p) : null; if (!q) return; f.material.color.setRGB(...divAt(q.r), THREE.SRGBColorSpace); f.material.opacity = S.dark ? 0.42 : 0.62; });
    if (fan) { const fm = Math.max(1e-6, ...fan.prefV); fills.forEach(f => { const p = f?.userData.pref; if (!f || p === TI || !(fan.prefV[p] > 0)) return; f.material.color.setRGB(...rampAt(stops, Math.sqrt(fan.prefV[p] / fm)), THREE.SRGBColorSpace); f.material.opacity = S.dark ? 0.42 : 0.62; }); }
    pillars.forEach((pl, p) => { const on = S.mode === 'in' && !axisOn && p !== TI && pv[p] >= pmax * 0.004 && (S.pref < 0 || S.pref === p); pl.visible = on; if (!on) return; const [la, lo] = capLL(p), h = 2000 + 34000 * Math.sqrt(pv[p] / pmax), r = far(p) ? 2200 : 3300; pl.position.copy(v3(la, lo, 0)); pl.scale.set(r, h, r); pl.material.color.set(pcol(p)); pl.material.opacity = far(p) ? 0.6 : 0.9;
      label(P.prefs[p] + (far(p) ? ' 方面' : ''), `${fmt(pv[p])} 人/日`, v3(la, lo, h + 1500), { c: pcol(p), k: 0.6 + 0.6 * Math.sqrt(pv[p] / pmax) }); });
    // 弧
    if (flowMesh) flowMesh.visible = axisOn; axisInfo = null; if (axisOn) { const r = axisFlow(k, m, useCity); arcs.push(...r.arcs); axisInfo = r; for (const [st, q] of r.ent) { const g = r.at(0, '入口:' + st); if (g) label(ENTDIR[st], `車 ${fmt(q[0])}・鉄道 ${fmt(q[1])} 人/日`, v3(g[0], g[1], 5200), { k: 0.8, sc: '#ffd9a8' }); } for (const n of ['佐野藤岡IC', '宇都宮IC', '那須IC', '日光IC', '真岡IC', '足利IC', '小山駅', '宇都宮駅', '那須塩原駅', '東武日光駅', '鬼怒川温泉駅']) { const g = r.at(/駅$/.test(n) ? 1 : 0, n); if (g) label(n, '', v3(g[0], g[1], 3600), { k: 0.5, bg: 'rgba(40,52,74,0.78)' }); } }
    else if (S.mode === 'in' && S.arcs) { const list = []; for (const p of (S.pref >= 0 ? [S.pref] : order.slice(0, 14))) for (let c = 0; c < NC; c++) { const v = cityPref(c, p, k, m); if (v > 0) list.push([v, p, c]); } list.sort((a, b) => b[0] - a[0]); const top = list.slice(0, S.pref >= 0 ? 18 : 44), mx = top[0]?.[0] ?? 1;
      for (const [v, p, c] of top) { const [la, lo] = capLL(p); arcs.push({ a: v3(la, lo, 600), b: cityAt(c, anim.ct[c] + 300), r: 220 + 1350 * Math.sqrt(v / mx), c: pcol(p), lift: 0.3 }); } }
    if (S.mode === 'circ') { const list = [], kk = S.cls; if (S.city >= 0) { for (let c = 0; c < NC; c++) if (c !== S.city) list.push([pair(S.city, c, S.home, kk), S.city, c]); } else for (let a = 0; a < NC; a++) for (let b = a + 1; b < NC; b++) list.push([pair(a, b, S.home, kk), a, b]);
      list.sort((x, y) => y[0] - x[0]); const top = list.slice(0, S.city >= 0 ? 14 : 42).filter(x => x[0] > 0), mx = top[0]?.[0] ?? 1; for (const [v, a, b] of top) arcs.push({ a: cityAt(a, anim.ct[a] + 200), b: cityAt(b, anim.ct[b] + 200), r: 180 + 1250 * Math.sqrt(v / mx), c: rgbHex(rampAt(S.dark ? RAMP.dark : ['#7fd3ff', '#2f9bff', '#1456d8', '#7a2fd0'], Math.sqrt(v / mx))), lift: 0.42 });
      if (S.city >= 0 && S.home) { const pl = []; for (let p = 0; p < NP; p++) if (p !== TI) pl.push([circP[(S.city * NP + p) * 2], p]); pl.sort((x, y) => y[0] - x[0]); const pm = pl[0]?.[0] || 1; for (const [v, p] of pl.slice(0, 6)) { if (v <= 0) continue; const [la, lo] = capLL(p); arcs.push({ a: cityAt(S.city, anim.ct[S.city] + 200), b: v3(la, lo, 600), r: 200 + 1100 * Math.sqrt(v / pm), c: '#ff9f43', lift: 0.25 }); label(P.prefs[p], `${fmt(v)} 人/日`, v3(la, lo, 3000), { c: '#ff9f43', k: 0.7 }); } } }
    // 市町のラベル (値の大きい順)
    const lab = sea ? [...Array(NC).keys()].filter(c => cv[c] >= cmax * 0.03).sort((a, b) => sea.city[b].r - sea.city[a].r).slice(0, 8) : [...Array(NC).keys()].sort((a, b) => cv[b] - cv[a]).filter(c => cv[c] > 0).slice(0, S.mode === 'spot' ? 0 : S.mode === 'circ' ? 7 : fan ? 7 : 9); if (S.city >= 0 && !lab.includes(S.city) && (S.mode === 'in' || S.mode === 'circ')) lab.push(S.city);
    for (const c of lab) label(P.cities[c].n, sea ? `${sea.city[c].r.toFixed(2)} 倍・${fmt(cv[c])} 人/日` : c === S.city && S.mode === 'circ' ? '選択中' : `${fmt(cv[c])} 人/日`, cityAt(c, (useCity ? anim.ct[c] : 800) + 700), { k: 0.55 + 0.3 * Math.sqrt(cv[c] / cmax), sc: '#bfe3ff' });
    if (busMesh) busMesh.visible = S.mode === 'spot' && S.bus;
    // 観光地のピンと導線
    pin.count = 0;
    if (S.mode === 'spot' && NS) { const kI = k ? 3 : 2, sv = SP.map((_, i) => spotV(i)), smax = Math.max(1e-6, ...sv); let n = 0; const top = new Set([...SP.keys()].sort((a, b) => sv[b] - sv[a]).slice(0, 16)); const hOf = i => 1800 + 20000 * Math.sqrt(sv[i] / smax), at = (i, h) => v3(SP[i].lat, SP[i].lon, h);
      SP.forEach((s, i) => { const h = hOf(i); m4.makeScale(s.gw ? 520 : 760, h, s.gw ? 520 : 760); const q = at(i, 0); m4.setPosition(q.x, q.y, q.z); pin.setMatrixAt(n, m4); col.set(i === S.spot ? '#ffffff' : s.gw ? KCOL.駅 : KCOL[s.kind] ?? '#ffb347'); pin.setColorAt(n, col); pinIdx[n++] = i;
        if (top.has(i) || i === S.spot) label(s.n, `${fmt(sv[i])} 人/日`, at(i, h + 500), { c: s.gw ? KCOL.駅 : KCOL[s.kind] ?? '#ffb347', k: 0.42 + 0.4 * Math.sqrt(sv[i] / smax) }); });
      pin.count = n; pin.boundingSphere = null; pin.instanceMatrix.needsUpdate = true; if (pin.instanceColor) pin.instanceColor.needsUpdate = true;
      if (S.arcs) { const list = sOD.filter(r => S.spot < 0 || r[0] === S.spot || r[1] === S.spot).map(r => [r[kI], r[0], r[1]]).filter(x => x[0] > 0).sort((x, y) => y[0] - x[0]).slice(0, S.spot >= 0 ? 16 : 60), mx = list[0]?.[0] ?? 1;
        for (const [v, a, b] of list) arcs.push({ a: at(a, hOf(a) * 0.5), b: at(b, hOf(b) * 0.5), r: 150 + 900 * Math.sqrt(v / mx), c: rgbHex(rampAt(S.dark ? RAMP.dark : ['#ffd94d', '#ff9f43', '#ff5f6d', '#c2185b'], Math.sqrt(v / mx))), lift: 0.38 }); } }
    if (sea && NS) { const act = sea.spot.map(q => q.act), smax = Math.max(1e-6, ...act); let n = 0; const ok = [...SP.keys()].filter(i => act[i] >= smax * 0.04), top = new Set([...ok].sort((a, b) => sea.spot[b].r - sea.spot[a].r).slice(0, 8));
      for (const i of ok) { const s = SP[i], h = 1500 + 16000 * Math.sqrt(act[i] / smax), q = v3(s.lat, s.lon, 0); m4.makeScale(700, h, 700); m4.setPosition(q.x, q.y, q.z); pin.setMatrixAt(n, m4); col.setRGB(...divAt(sea.spot[i].r), THREE.SRGBColorSpace); pin.setColorAt(n, col); pinIdx[n++] = i; if (top.has(i)) label(s.n, `${sea.spot[i].r.toFixed(2)} 倍`, v3(s.lat, s.lon, h + 500), { k: 0.5, sc: '#ffd9a8' }); }
      pin.count = n; pin.boundingSphere = null; pin.instanceMatrix.needsUpdate = true; if (pin.instanceColor) pin.instanceColor.needsUpdate = true; }
    paintBase(); venuePins.forEach(q => { q.visible = false; }); rings(fan?.list.length === 1 ? fan.list[0] : null);
    if (fan) fan.list.forEach((F, fi) => { const vp = v3(F.v.lat, F.v.lon, 0), mark = venuePins[fi % venuePins.length]; mark.visible = true; mark.position.copy(vp); mark.scale.set(1500, 9000 + 3000 * (fi % 3), 1500); mark.material.color.set(F.col); label(F.cb.club.n.replace(/^宇都宮|^栃木/, m => m) + ' ／ ' + F.v.n, `試合日 ${fmt(F.tot[0])} 人/日（市外から）`, v3(F.v.lat, F.v.lon, 9800 + 3000 * (fi % 3)), { c: F.col, k: 0.75 });
      if (!S.arcs) return; const top = F.rows.filter(r => r.lat != null && r.code !== '09201').sort((a, b) => fval(b) - fval(a)).slice(0, fan.list.length > 1 ? 16 : 40), mx = Math.max(1e-6, top[0] ? fval(top[0]) : 1), seen = new Set();
      for (const r of top) { if (!(fval(r) > 0)) continue; const [la, lo, clamped] = llClamp(r.lat, r.lon); arcs.push({ a: v3(la, lo, 500), b: v3(F.v.lat, F.v.lon, 3000 + 1500 * (fi % 3)), r: 150 + 1100 * Math.sqrt(fval(r) / mx), c: F.col, lift: 0.3 }); const pk = r.code.slice(0, 2); if (fan.list.length === 1 && !r.code.startsWith('09') && !seen.has(pk) && seen.size < 7) { seen.add(pk); label(r.n + (clamped ? ' 方面' : ''), `${fmt(fval(r))} 人/日`, v3(la, lo, 1500), { k: 0.5, c: F.col }); } }
      if (fan.list.length === 1 && NS) { const kk = S.link === 'pp' ? 4 : 2, lk = F.links.filter(r => r[kk] > 0).sort((a, b) => b[kk] - a[kk]).slice(0, 8), lm = Math.max(1e-6, lk[0]?.[kk] ?? 1); for (const r of lk) { const s = SP[r[1]]; if (!s) continue; arcs.push({ a: v3(F.v.lat, F.v.lon, 3000), b: v3(s.lat, s.lon, 800), r: 120 + 700 * Math.sqrt(r[kk] / lm), c: '#35e0c0', lift: 0.5 }); label(s.n, `${fmt(r[kk])} 件/日`, v3(s.lat, s.lon, 1200), { k: 0.45, c: '#35e0c0', sc: '#b9fff0' }); } } });
    if (S.mode === 'spot') for (const gwy of TOUR?.gateways ?? []) if (gwy.kind === 'IC' && gwy.lat) label(gwy.n.replace(/インターチェンジ$/, 'IC'), '', v3(gwy.lat, gwy.lon, 300), { k: 0.5, bg: 'rgba(40,52,74,0.78)' });
    buildArcs(arcs); arcMesh.visible = arcs.length > 0;
    for (const ln of lines.children) { ln.material.color.set(ln.userData.tochigi ? '#ffc400' : S.dark ? '#5d77a8' : '#6f86ad'); ln.material.opacity = ln.userData.tochigi ? 1 : 0.7; }
    tintMaps(); if (flowMesh) { flowMesh.material.blending = S.dark ? THREE.AdditiveBlending : THREE.NormalBlending; flowMesh.material.opacity = S.dark ? 0.6 : 0.92; } arcMesh.material.blending = S.dark ? THREE.AdditiveBlending : THREE.NormalBlending; arcMesh.material.opacity = S.dark ? 0.5 : 0.95;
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
  const legendHTML = () => `<div class="an-grad" style="background:linear-gradient(90deg, ${cur.stops.map((c, i) => `${c} ${Math.round(i / (cur.stops.length - 1) * 100)}%`).join(',')})"></div><div class="an-ticks">${[0, 0.25, 0.5, 0.75, 1].map(t => `<span>${fmt(t * t * cur.max)}</span>`).join('')}<span class="an-unit">${cur.unit}</span></div>`;
  const dyn = () => `<div class="note" style="margin-top:2px;color:#c6d4e8">${esc(cur.title)}（${clsName()}・${monName()}）</div>${legendHTML()}`;
  function head() {
    const lg = legendHTML();
    const basic = S.mode === 'in' || S.mode === 'circ' || S.mode === 'spot', modes = `<div class="sec-title">県全域（位置情報データ・1 日あたり）</div><div class="seg-row" id="pv-mode" style="margin:3px 0;flex-wrap:wrap">${MODES.map(([k, n]) => `<button data-k="${k}" class="${k === S.mode ? 'active' : ''}" style="flex:1 1 30%">${n}</button>`).join('')}</div>`;
    const base = `${seg('pv-fab', S.fab, [['off', '地図だけ'], ['pop', '街（人口）'], ['emp', '職場（従業者）']])}<div style="display:flex;gap:12px;align-items:center;margin:2px 0;font-size:10px;color:#9fb3d1"><label style="white-space:nowrap"><input type="checkbox" id="pv-water" ${S.water ? 'checked' : ''}> 川と湖</label>${COR ? `<label style="white-space:nowrap"><input type="checkbox" id="pv-net" ${S.net ? 'checked' : ''}> 道路と鉄道</label>` : ''}</div>${S.net && COR ? `<div class="legend" style="margin:0 0 2px">${[['m', '高速道路'], ['t', '国道'], ['p', '主要地方道'], ['s', '新幹線'], ['r', '鉄道']].map(([k, n]) => `<span><i style="background:${NETC[S.dark ? 'dark' : 'light'][k]}"></i>${n}</span>`).join('')}</div>` : ''}`;
    if (S.mode === 'season') return modes + base;
    if (S.mode === 'club') return `${modes}<div class="note" style="margin-top:2px;color:#c6d4e8">${esc(cur.title)}</div>${lg}<label style="display:block;font-size:10px;color:#9fb3d1;margin:4px 0"><input type="checkbox" id="pv-arcs" ${S.arcs ? 'checked' : ''}> 流れの線を出す</label>${base}`;
    return `${modes}${seg('pv-cls', S.cls, [[0, '平日'], [1, '休日（土日祝）']])}
      <div style="display:flex;gap:4px;align-items:center;margin:3px 0"><select id="pv-month" style="flex:1"><option value="-1">通年</option>${[...Array(12).keys()].map(i => `<option value="${i}" ${i === S.month ? 'selected' : ''}>${i + 1} 月</option>`).join('')}</select><button id="pv-play" class="gp-mini ${S.play ? 'active' : ''}">${S.play ? '■ 停止' : '▶ 月を送る'}</button></div>
      ${seg('pv-layer', S.layer, [['city', '市町の柱'], ['grid', '1 km メッシュ']])}${S.layer === 'grid' ? `<select id="pv-gf" style="width:100%;margin:2px 0">${GR.fields.map((f, i) => `<option value="${i}" ${i === S.gf ? 'selected' : ''}>${f}</option>`).join('')}</select>` : ''}
      <div id="pv-dyn">${dyn()}</div><label style="display:block;font-size:10px;color:#9fb3d1;margin:4px 0"><input type="checkbox" id="pv-arcs" ${S.arcs ? 'checked' : ''}> 流れの線を出す</label>${base}${S.mode === 'in' && COR ? seg('pv-path', S.path, [['arc', '出発地から直接（弧）'], ['axis', '道路・鉄道に載せる（推計）']]) : ''}<button id="pv-report" class="gp-mini" style="width:100%;margin:4px 0 2px;padding:5px 0;color:#ffd94d;border-color:rgba(255,196,0,0.45)">この画面を 1 枚のレポートにする（PNG・印刷）</button>`;
  }
  // ---- 期間の比較 ----
  function seasonTab() {
    const sea = seasonCalc(), pre = PRESETS.findIndex(p => p.s === S.ps && p.e === S.pe), rx = q => `${q.r.toFixed(2)} 倍`, sg = q => `${q.act >= q.exp ? '+' : '−'}${fmt(Math.abs(q.act - q.exp))}`;
    const lo = Math.max(0, S.ps - 35), hi = Math.min(ND - 1, S.pe + 35), W = 320, H = 96, L = 30, n = hi - lo + 1, mx = Math.max(1e-6, ...Array.from({ length: n }, (_, k) => dOut[lo + k])), X = i => L + (i - lo + 0.5) / n * (W - L - 4), Y = v => H - 14 - v / mx * (H - 24);
    let svg = `<rect x="${X(S.ps - 0.5)}" y="6" width="${Math.max(2, X(S.pe + 0.5) - X(S.ps - 0.5))}" height="${H - 20}" fill="rgba(255,196,0,0.16)"/><line x1="${L}" x2="${W - 4}" y1="${Y(sea.all.exp)}" y2="${Y(sea.all.exp)}" stroke="#8ea2c2" stroke-dasharray="3 3"/><text x="${W - 5}" y="${Y(sea.all.exp) - 3}" font-size="7.5" fill="#8ea2c2" text-anchor="end">平常時</text><text x="${L - 3}" y="${Y(mx) + 3}" font-size="7.5" fill="#7d93b5" text-anchor="end">${fmt(mx)}</text><text x="${L - 3}" y="${Y(0) + 3}" font-size="7.5" fill="#7d93b5" text-anchor="end">0</text>`;
    for (let i = lo; i <= hi; i++) { const c = dcls[i]; svg += `<rect x="${(X(i) - (W - L - 4) / n * 0.4).toFixed(1)}" y="${Y(dOut[i]).toFixed(1)}" width="${((W - L - 4) / n * 0.8).toFixed(1)}" height="${(Y(0) - Y(dOut[i])).toFixed(1)}" fill="${i >= S.ps && i <= S.pe ? (c ? '#ff9f43' : '#ffc98a') : (c ? '#4d6a99' : '#33486e')}"><title>${isoOf(i)} ${fmt(dOut[i])} 人</title></rect>`; }
    for (let i = lo; i <= hi; i += Math.max(7, Math.round(n / 6))) svg += `<text x="${X(i)}" y="${H - 3}" font-size="7.5" fill="#7d93b5" text-anchor="middle">${mdOf(i)}</text>`;
    const cmin = Math.max(...sea.city.map(q => q.act)) * 0.01, cl = P.cities.map((c, i) => [i, sea.city[i]]).filter(x => x[1].act >= cmin).sort((a, b) => b[1].r - a[1].r), cmx = Math.max(1.2, ...cl.map(x => x[1].r));
    const smin = Math.max(1, ...sea.spot.map(q => q.act)) * 0.03, sl = SP.map((s, i) => [i, sea.spot[i]]).filter(x => x[1].act >= smin).sort((a, b) => b[1].r - a[1].r), smx = Math.max(1.2, ...sl.map(x => x[1].r)), pl = [...sea.pref].sort((a, b) => b[1].r - a[1].r), pmx = Math.max(1.2, ...pl.map(x => x[1].r));
    const rbar = (name, q, mxr, attr = '') => bar(name, q.r, null, mxr, rx(q), `${fmt(q.act)} 人/日`, attr, q.r >= 1 ? '#ff7a59' : '#5b9bff');
    return `<div class="sec-title" style="margin-top:4px">比べる期間</div><select id="pv-preset" style="width:100%"><option value="-1">日付を自分で指定</option>${PRESETS.map((p, i) => `<option value="${i}" ${i === pre ? 'selected' : ''}>${p.n}</option>`).join('')}</select>
      <div style="display:flex;gap:4px;align-items:center;margin:3px 0;font-size:10px;color:#9fb3d1"><input type="date" id="pv-ps" value="${isoOf(S.ps)}" min="${isoOf(0)}" max="${isoOf(ND - 1)}" style="flex:1">〜<input type="date" id="pv-pe" value="${isoOf(S.pe)}" min="${isoOf(0)}" max="${isoOf(ND - 1)}" style="flex:1"></div>
      <div class="an-grad" style="background:linear-gradient(90deg, ${cur.stops.join(',')})"></div><div class="an-ticks">${(cur.ticks ?? []).map(t => `<span>${t}</span>`).join('')}</div>
      <div class="an-kpis">${kpi('県外から', fmt(sea.all.act), '人/日', `${sea.days} 日間の平均`)}${kpi('平常時', fmt(sea.all.exp), '人/日', '同じ曜日区分の平均')}${kpi('平常時との比', rx(sea.all), '', `${sg(sea.all)} 人/日`)}
        ${kpi('宿泊（有料）', rx(sea.lodg), '', `${fmt(sea.lodg.act)} 人/日`)}${kpi('県内の移動', rx(sea.inn), '', `${fmt(sea.inn.act)} 人/日`)}${kpi('期間の合計の差', sg({ act: sea.all.act * sea.days, exp: sea.all.exp * sea.days }), '人', '県外から・のべ')}</div>
      <div class="sec-title" style="margin-top:8px">日ごとの県外からの来訪者（前後 5 週間）</div><svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block">${svg}</svg><div class="legend"><span><i style="background:#ff9f43"></i>期間（土日祝）</span><span><i style="background:#ffc98a"></i>期間（平日）</span><span><i style="background:#4d6a99"></i>期間の外</span></div>
      <div class="sec-title" style="margin-top:8px">市町（平常時との比の大きい順）</div><div class="gp-scroll gp-bars" style="max-height:200px">${cl.map(([i, q]) => rbar(esc(P.cities[i].n), q, cmx)).join('')}</div>
      ${sl.length ? `<div class="sec-title" style="margin-top:8px">観光地と駅（比の大きい順）</div><div class="gp-scroll gp-bars" style="max-height:220px">${sl.map(([i, q]) => rbar(`<i class="an-dot" style="background:${SP[i].gw ? KCOL.駅 : KCOL[SP[i].kind] ?? '#ffb347'}"></i>${esc(SP[i].n)}`, q, smx)).join('')}</div>` : ''}
      ${pl.length ? `<div class="sec-title" style="margin-top:8px">出発地の都道府県（比の大きい順）</div><div class="gp-bars">${pl.map(([p, q]) => rbar(P.prefs[p], q, pmx)).join('')}</div>` : ''}
      <div class="legend"><span><i style="background:#ff7a59"></i>平常時より多い</span><span><i style="background:#5b9bff"></i>少ない</span></div>
      <div class="note">・平常時は、期間の外の日を曜日区分（平日・土曜・日曜祝日）ごとに平均し、期間の曜日の内訳に合わせた値です。季節の差そのものも「平常時との比」に入ります。<br>・地図の柱と針の高さは期間中の人数、色は平常時との比（青 0.5 倍〜赤 2 倍）。人数の少ない市町・観光地は比が大きく振れるので、一覧からは外しています。<br>・人数は県外に住む人の拡大推計です。観光地の人数は施設の入場者数ではありません。</div>`;
  }
  // ---- クラブの商圏 ----
  function clubTab() {
    const fan = fanCalc(); if (!fan) return '<div class="note">クラブと会場のデータがありません。</div>'; const gp = fan.gp, one = fan.list.length === 1 ? fan.list[0] : null, sh = (a, t) => pct(a / Math.max(1e-6, t));
    const sel = `<select id="pv-combo" style="width:100%"><option value="all" ${S.combo === 'all' ? 'selected' : ''}>全クラブを重ねて見る</option>${gp.combos.map(c => `<option value="${c.key}" ${c.key === S.combo ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select>`;
    if (!one) { const mxk = Math.max(1e-6, ...fan.list.map(F => F.mkm[0]));
      return `${sel}<div class="note" style="margin-top:3px">線は、試合日に会場へ来た人の居住地（市外に住む人）。色がクラブ、太さが 1 試合日あたりの人数です。クラブを選ぶと、距離の内訳や、試合日に一緒に回られる観光地が出ます。</div>
        <table class="gp-mat" style="text-align:left;margin-top:4px"><tr><th style="text-align:left">クラブ ／ 会場</th><th>市外から</th><th>県外</th><th>50 km〜</th><th>平均の距離</th></tr>${fan.list.map(F => { const far50 = F.bands.slice(2).reduce((s, b) => s + b[0], 0), outP = [...F.byPref].reduce((s, [p, q]) => s + (p === TI ? 0 : q[0]), 0); return `<tr data-combo="${F.cb.key}" style="cursor:pointer"><td style="text-align:left;border:none"><i class="an-dot" style="background:${F.col}"></i>${esc(F.cb.club.n)}<br><small style="color:#8ea2c2">${esc(F.v.n)}・${F.ng} 試合日</small></td><td style="border:none">${fmt(F.tot[0])}</td><td style="border:none">${sh(outP, F.known[0])}</td><td style="border:none">${sh(far50, F.known[0])}</td><td style="border:none">${F.mkm[0].toFixed(0)} km</td></tr>`; }).join('')}</table>
        <div class="sec-title" style="margin-top:8px">来る人の距離（試合日の平均）</div><div class="gp-bars">${fan.list.map(F => bar(`<i class="an-dot" style="background:${F.col}"></i>${esc(F.cb.club.n)}（${esc(F.v.n)}）`, F.mkm[0], null, mxk, `${F.mkm[0].toFixed(0)} km`, null, `data-combo="${F.cb.key}" style="cursor:pointer"`, F.col)).join('')}</div>
        <div class="note">・人数は「会場のある市の外に住む人」が会場のメッシュに滞在した数の拡大推計で、1 試合日あたりの平均です。会場のある宇都宮市に住む人は入っていません（地図では灰色）。<br>・距離は、居住地の市区町村の代表点から会場までの直線距離。居住地が分かるのは人数の多い市区町村だけです。</div>`; }
    const F = one, bmx = Math.max(1e-6, ...F.bands.flat().map((x, i) => x / Math.max(1e-6, F.known[i % 2]))), prefs = [...F.byPref].filter(([p]) => p !== TI).sort((a, b) => b[1][0] - a[1][0]).slice(0, 8), pmx = Math.max(1e-6, ...prefs.map(x => Math.max(x[1][0], x[1][1])));
    const cities = F.rows.filter(r => r.code !== '09201').sort((a, b) => b.g - a.g).slice(0, 14), cmx = Math.max(1e-6, ...cities.map(r => Math.max(r.g, r.b))), kk = S.link === 'pp' ? 4 : 2, links = F.links.filter(r => r[kk] > 0 || r[kk + 1] > 0).sort((a, b) => b[kk] - a[kk]).slice(0, 12), lmx = Math.max(1e-6, ...links.map(r => Math.max(r[kk], r[kk + 1])));
    const far50 = [0, 1].map(i => F.bands.slice(2).reduce((s, b) => s + b[i], 0)), outP = [0, 1].map(i => [...F.byPref].reduce((s, [p, q]) => s + (p === TI ? 0 : q[i]), 0)), area = ctx.areaOf?.(F.cb.v);
    return `${sel}${area ? `<button id="pv-goarea" data-area="${area.id}" class="gp-mini" style="width:100%;margin:4px 0 0;padding:5px 0;color:#8fe3ff;border-color:rgba(120,200,255,0.45)">会場の 3D を開く（${esc(area.n)}）</button>` : ''}
      <div class="an-kpis" style="margin-top:5px">${kpi('試合日（市外から）', fmt(F.tot[0]), '人/日', `${F.ng} 日の平均。比較日 ${fmt(F.tot[1])}`)}${kpi('県外から', sh(outP[0], F.known[0]), '', `比較日 ${sh(outP[1], F.known[1])}`)}${kpi('平均の距離', F.mkm[0].toFixed(0), 'km', `比較日 ${F.mkm[1].toFixed(0)} km`)}
        ${kpi('50 km 以上', sh(far50[0], F.known[0]), '', `比較日 ${sh(far50[1], F.known[1])}`)}${kpi('居住地が分かる人', sh(F.known[0], F.tot[0]), '', '人数の多い市区町村のみ')}${kpi('一緒に回る場所', String(F.links.filter(r => r[2] >= 1).length), 'か所', '試合日・県外の人')}</div>
      <div class="sec-title" style="margin-top:8px">会場を中心に見る範囲</div>${seg('pv-cz', S.cz, [['near', '周辺 40 km'], ['pref', '県全域'], ['wide', '関東・全国']])}${seg('pv-cmet', S.cmet, [['g', '試合日に来た人'], ['d', '試合日に増えた人']])}
      <div class="sec-title" style="margin-top:6px">会場を中心にした図（方角と距離。${S.cmet === 'd' ? '比較日からの増加' : '試合日'}・人/日）</div>${polar(F)}
      <div class="sec-title" style="margin-top:8px">会場までの距離（構成比。橙 = 試合日、青 = 比較日）</div><div class="gp-bars">${BANDS.map((b, i) => bar(b[2], F.bands[i][0] / Math.max(1e-6, F.known[0]), F.bands[i][1] / Math.max(1e-6, F.known[1]), bmx, pct(F.bands[i][0] / Math.max(1e-6, F.known[0])), pct(F.bands[i][1] / Math.max(1e-6, F.known[1])))).join('')}</div>
      <div class="sec-title" style="margin-top:8px">どの都道府県から（試合日 / 比較日。人/日）</div><div class="gp-bars">${prefs.map(([p, q]) => bar(P.prefs[p], q[0], q[1], pmx, fmt(q[0]), fmt(q[1]))).join('') || '<div class="note">県外の居住地は、人数が少なくデータに現れていません。</div>'}</div>
      <div class="sec-title" style="margin-top:8px">どの市区町村から（宇都宮市を除く。試合日 / 比較日）</div><div class="gp-scroll gp-bars" style="max-height:210px">${cities.map(r => bar(`${esc(r.n)}<small style="color:#8ea2c2"> ${r.km != null ? r.km.toFixed(0) + ' km' : ''}</small>`, r.g, r.b, cmx, fmt(r.g), fmt(r.b))).join('')}</div>
      ${F.vinfo ? `<div class="sec-title" style="margin-top:8px">試合のある日に一緒に回られる観光地・駅（県外に住む人）</div>${seg('pv-link', S.link, [['same', '同じ日'], ['pp', '前の日・次の日']])}
        <div class="gp-scroll gp-bars" style="max-height:230px">${links.map(r => bar(`<i class="an-dot" style="background:${SP[r[1]]?.gw ? KCOL.駅 : KCOL[SP[r[1]]?.kind] ?? '#ffb347'}"></i>${esc(SP[r[1]]?.n ?? '')}`, r[kk], r[kk + 1], lmx, fmt(r[kk]), fmt(r[kk + 1]), `title="会場から先に向かう移動の割合 ${Math.round(r[8] * 100)}%（向きの定義は確認中）"`)).join('') || '<div class="note">該当する組み合わせがデータに現れていません。</div>'}</div>
        <div class="legend"><span><i style="background:#ffb347"></i>試合のある日（${F.vinfo.nGame} 日）</span><span><i style="background:#4da3ff"></i>試合の無い日</span><span>件/日</span></div>` : ''}
      <div class="note">・人数は「会場のある市の外に住む人」が会場のメッシュに滞在した数の拡大推計で、入場者数そのものではありません。比較日は、同じ曜日区分・同じ月で、会場に試合もイベントも無い日。<br>・距離は、居住地の市区町村の代表点から会場までの直線距離。居住地が分かるのは人数の多い市区町村だけで、残りは構成比から除いています。<br>・「一緒に回られる場所」は、会場のメッシュと観光地・駅のメッシュの間の移動の件数（両方向の合計。1 日あたり）。会場で試合のある日すべて（ほかのクラブや大会を含む）を「試合のある日」にしています。少人数の組み合わせはデータに現れません。<br>・緑の線は一緒に回られる場所、クラブ色の線は居住地です。線は 2 点を結んだ演出です。</div>`;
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
    const rows = [...axisInfo.routes].map(([key, v]) => { const [n, rl] = key.split('|'); return [n, +rl, v]; }).sort((x, y) => y[2] - x[2]), road = rows.filter(r => !r[1]).slice(0, 7), rail = rows.filter(r => r[1]).slice(0, 6), mx = Math.max(1e-6, rows[0]?.[2] ?? 1), tot = [0, 1].map(rl => P.cities.reduce((s, _, c) => s + cityIn(c, S.cls, S.month, S.pref) * (rl ? railShare[c] : 1 - railShare[c]), 0)), sp = COR.speed;
    return `<div class="sec-title" style="margin-top:8px">路線ごとの流入（推計・いちばん多い区間）</div><div class="gp-bars">${road.map(r => bar(esc(r[0]), r[2], null, mx, fmt(r[2]), null, '', '#ff9a3c')).join('')}${rail.map(r => bar(esc(r[0]), r[2], null, mx, fmt(r[2]), null, '', '#3d9bff')).join('')}</div>
      <div class="legend"><span><i style="background:#ff9a3c"></i>道路（車）</span><span><i style="background:#3d9bff"></i>鉄道</span><span>車 ${pct(tot[0] / Math.max(1, tot[0] + tot[1]))}・鉄道 ${pct(tot[1] / Math.max(1, tot[0] + tot[1]))}</span></div>
      <div class="note" style="margin-top:2px">推計の方法: 市町ごとの流入を、その市町の中で県外の人が多い場所（最大 3 か所）に分け、車と鉄道の比（メッシュ単位の交通手段。不明は除く）で分けて、出発地の側の入口から、道路（高速道路・国道・主要地方道）と鉄道の線形の上を、所要時間がいちばん短い道順で載せたもの。<br>・仮定: 入口は 5 方面（東京・埼玉・茨城・群馬・福島の側）。速さは種別ごとの目安（高速道路 ${sp.m}、国道 ${sp.t}、主要地方道 ${sp.p}、在来線・私鉄 ${sp.r}、新幹線 ${sp.s} km/h）、新幹線と在来線の乗り換えは ${XFER} 分。渋滞・料金・ダイヤは見ていません。<br>・実際に通った経路ではありません。鉄道は所要時間だけで選ぶので、私鉄で直接来る人も新幹線の側に載ります。帯の太さは人数（車と鉄道で共通の目盛り）、模様の流れる向きが進む向きです。</div>`;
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
    showReport({ ...base, title: sel >= 0 ? `${P.prefs[sel]}から栃木県へ 人流レポート` : '他県から栃木県への流入 人流レポート', sub: `${clsName()}・${monName()}。県外に住む人の 1 日あたりの人数（${span}）`, caption: `地図: ${axisInfo ? '道路（橙）と鉄道（青）の線形に載せた流入の推計' : '弧は出発地から行き先の市町への流れ（太さ = 人数）'}。市町の高さと色は来た人の数`,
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
      <div class="sec-title" style="margin-top:6px">その市町にいた時間帯（${clsName()}）</div>${hourLine([{ n: '県外から', c: '#ffb347', v: hr(S.cls ? 2 : 0, 1) }, { n: '県内から', c: '#4da3ff', v: hr(S.cls ? 2 : 0, 0) }])}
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
        <div class="sec-title" style="margin-top:6px">その場所にいた時間帯（県外から・通年）</div>${hourLine([{ n: '県外から', c: '#ffb347', v: hv }], 60)}
        <div class="sec-title" style="margin-top:6px">どこから</div><div class="gp-bars">${s.home.map(([p, v]) => bar(esc(p), v, null, hm, fmt(v))).join('')}</div>
        ${(() => { const io = sOD.filter(r => r[0] === si || r[1] === si).map(r => { const o = r[0] === si ? r[1] : r[0], pOut = r[0] === si ? r[5] : 1 - r[5]; return [o, r[kI] * (1 - pOut), r[kI] * pOut]; }), bf = io.filter(x => x[1] >= 1).sort((a, b) => b[1] - a[1]).slice(0, 7), af = io.filter(x => x[2] >= 1).sort((a, b) => b[2] - a[2]).slice(0, 7), m2 = Math.max(1e-6, ...bf.map(x => x[1]), ...af.map(x => x[2])), row = (x, k2, c) => bar(`<i class="an-dot" style="background:${SP[x[0]].gw ? KCOL.駅 : KCOL[SP[x[0]].kind] ?? '#ffb347'}"></i>${name(x[0])}`, x[k2], null, m2, fmt(x[k2]), null, `data-s="${x[0]}" style="cursor:pointer"`, c);
          return io.length ? `<div class="sec-title" style="margin-top:6px">ここへ来る前にいた場所（同じ日・件/日）</div><div class="gp-bars an-click">${bf.map(x => row(x, 1, '#4da3ff')).join('') || '<div class="note">—</div>'}</div><div class="sec-title" style="margin-top:6px">ここの次に行く場所（同じ日・件/日）</div><div class="gp-bars an-click">${af.map(x => row(x, 2, '#ff9f43')).join('') || '<div class="note">—</div>'}</div><div class="note" style="margin-top:2px">前と次は、データの出発側・到着側の並びから分けた推計です（向きの定義は提供元に確認中）。</div>` : ''; })()}</div>`; }
    return `<div class="sec-title" style="margin-top:4px">観光地と駅（県外から来た人・${clsName()}・多い順。押すと詳細）</div><div class="gp-scroll gp-bars an-click" style="max-height:230px">${list.map(i => bar(`<i class="an-dot" style="background:${SP[i].gw ? KCOL.駅 : KCOL[SP[i].kind] ?? '#ffb347'}"></i>${name(i)}`, sv[i], null, mx, fmt(sv[i]), `車${Math.round(SP[i].car / Math.max(1, SP[i].car + SP[i].train) * 100)}%`, `data-s="${i}" style="cursor:pointer${i === si ? ';outline:1px solid #ffc400;border-radius:4px' : ''}"`, SP[i].gw ? '#c9d6ea' : KCOL[SP[i].kind] ?? '#ffb347')).join('')}</div>
      <div class="legend">${Object.entries(KCOL).map(([k2, c]) => `<span><i style="background:${c}"></i>${k2}</span>`).join('')}</div>${det}
      ${busHTML()}<div class="sec-title" style="margin-top:8px">導線: 同じ日のうちの移動（${si >= 0 ? name(si) + 'から' : '多い順'}・県外に住む人・${clsName()}）</div><table class="gp-mat an-click" style="text-align:left"><tr><th style="text-align:left">観光地 ⇄ 観光地</th><th>件/日</th><th>前後の日</th></tr>
      ${od.map(r => `<tr data-s="${r[0] === si ? r[1] : r[0]}"><td style="text-align:left;border:none">${name(r[0])} ⇄ ${name(r[1])}</td><td style="border:none">${fmt(r[kI])}</td><td style="border:none;color:#8ea2c2">${fmt(r[4])}</td></tr>`).join('') || '<tr><td style="border:none">—</td></tr>'}</table>
      <div class="note">・観光地の人数は、その場所のメッシュに滞在した人（その市町の外に住む人）のうち、県外に住む人。施設の入場者数ではありません。<br>・導線は 2 つの場所の間を同じ日のうちに移った件数で、両方向の合計です。行きと帰りを別に数えるので、人数より多くなることがあります。線は 2 点を結んだ演出で、実際に通った道ではありません。<br>・少人数の組み合わせはデータに現れないので、実際より少なく出ます。観光地の位置は公開情報から取ったものです。</div>`;
  }
  const body = () => S.mode === 'in' ? inTab() : S.mode === 'circ' ? circTab() : S.mode === 'season' ? seasonTab() : S.mode === 'club' ? clubTab() : spotTab();
  const SRC = '<div class="note" style="margin-top:6px;color:#7d93b5">道路の線形: © OpenStreetMap contributors（ODbL）。鉄道の線形: 国土数値情報 鉄道データ（国土交通省）を加工。</div>';
  const html = () => `${head()}<div id="pv-body">${body()}</div>${COR ? SRC : ''}`;
  // 月を送っている間は、数字と図のところだけ差し替える (パネルを丸ごと作り直すと、開いている選択肢やフォーカスが消える)
  let panel = null, capFn = null;
  function softRender() { const b = panel?.isConnected ? panel.querySelector('#pv-body') : null; if (!b) { rerender(); return; } b.innerHTML = body(); bind(b); const d = panel.querySelector('#pv-dyn'); if (d) d.innerHTML = dyn(); const ms = panel.querySelector('#pv-month'); if (ms && document.activeElement !== ms) ms.value = S.month; capFn?.(); }
  function bind(el, rr, cap) {
    if (rr) { rerender = rr; panel = el; capFn = cap ?? null; } const segOn = (id, fn) => el.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener('click', () => fn(b.dataset.k))), on = (id, ev, fn) => { const e = el.querySelector('#' + id); if (e) e.addEventListener(ev, fn); };
    segOn('pv-mode', k => set({ mode: k, layer: k === 'spot' ? 'grid' : 'city', play: false }, true)); segOn('pv-link', k => set({ link: k })); segOn('pv-fab', k => set({ fab: k })); on('pv-water', 'change', e => set({ water: e.target.checked })); on('pv-net', 'change', e => set({ net: e.target.checked })); segOn('pv-cz', k => set({ cz: k }, true)); segOn('pv-cmet', k => set({ cmet: k })); on('pv-combo', 'change', e => set({ combo: e.target.value }, true)); el.querySelectorAll('[data-combo]').forEach(q => q.addEventListener('click', () => set({ combo: q.dataset.combo }, true))); on('pv-goarea', 'click', e => ctx.goArea?.(e.currentTarget.dataset.area, { club: { step: 'venue', combo: S.combo } }));
    on('pv-preset', 'change', e => { const q = PRESETS[+e.target.value]; if (q) set({ ps: q.s, pe: q.e }); }); on('pv-ps', 'change', e => { const d = dayOf(e.target.value); if (d >= 0 && d < ND) set({ ps: d, pe: Math.max(d, S.pe) }); }); on('pv-pe', 'change', e => { const d = dayOf(e.target.value); if (d >= 0 && d < ND) set({ pe: d, ps: Math.min(d, S.ps) }); }); segOn('pv-cls', k => set({ cls: +k })); segOn('pv-layer', k => set({ layer: k })); segOn('pv-home', k => set({ home: +k })); segOn('pv-path', k => set({ path: k }));
    on('pv-month', 'change', e => set({ month: +e.target.value, play: false })); on('pv-play', 'click', () => set({ play: !S.play, month: S.play ? S.month : Math.max(0, S.month) })); on('pv-gf', 'change', e => set({ gf: +e.target.value })); on('pv-arcs', 'change', e => set({ arcs: e.target.checked })); on('pv-bus', 'change', e => set({ bus: e.target.checked })); on('pv-report', 'click', report);
    on('pv-city', 'change', e => set({ city: +e.target.value })); on('pv-clear', 'click', () => set({ pref: -1 })); on('pv-cclear', 'click', () => set({ city: -1 })); on('pv-sclear', 'click', () => set({ spot: -1 }));
    el.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => set({ pref: S.pref === +b.dataset.p ? -1 : +b.dataset.p })));
    el.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => set({ city: S.city === +b.dataset.c ? -1 : +b.dataset.c })));
    el.querySelectorAll('[data-ca]').forEach(b => b.addEventListener('click', () => set({ city: +b.dataset.ca })));
    el.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => set({ spot: S.spot === +b.dataset.s ? -1 : +b.dataset.s })));
  }
  function view(mode) { if (mode === 'club' && lastFan?.list.length === 1) { const v = lastFan.list[0].v, c = v3(v.lat, v.lon, 0), D = { near: 46000, pref: 125000, wide: 300000 }[S.cz] ?? 125000; flyTo(new THREE.Vector3(c.x + D * 0.08, D * 0.82, c.z + D * 0.9), c); return; } if (mode === 'club') mode = 'in'; const t = P.cap[TI], c = mode === 'in' ? v3(t[0] - 0.42, t[1] + 0.05) : v3(t[0] + 0.12, t[1] + 0.02), d = mode === 'in' ? 1 : 0.5; flyTo(new THREE.Vector3(c.x + 30000 * d, 235000 * d, c.z + 265000 * d), c); }
  function set(o, fly) { Object.assign(S, o); paint(); rerender(); if (fly && shown) view(S.mode); }
  let saved = null;
  function show(on) {
    if (on === shown) return; shown = on; grp.visible = on; setScale(on ? 2 : 0); if (lrt?.group) { if (on) { saved = lrt.group.visible; lrt.group.visible = false; } else if (saved != null) lrt.group.visible = saved; }
    if (on) { applyMaps(); paint(); view(S.mode); }
  }
  // ---- クリックで選ぶ ----
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(e) {
    if (!shown) return false; const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, getCamera());
    if (S.mode === 'club' && lastFan) { const h = ray.intersectObjects(venuePins.filter(q => q.visible), false)[0]; if (h) { const F = lastFan.list[venuePins.indexOf(h.object)]; if (F) { set({ combo: lastFan.list.length === 1 ? 'all' : F.cb.key }, true); return true; } } }
    if (S.mode === 'spot' && pin.count) { const h = ray.intersectObject(pin, false)[0]; if (h) { set({ spot: pinIdx[h.instanceId] }); return true; } }
    if (S.mode === 'in') { const h = ray.intersectObjects(pillars.filter(p => p.visible), false)[0] ?? ray.intersectObjects(fills.filter(f => f?.visible), false)[0]; if (h && h.object.userData.pref !== TI) { set({ pref: S.pref === h.object.userData.pref ? -1 : h.object.userData.pref }); return true; } }
    if (prism.visible) { const h = ray.intersectObject(prism, false)[0]; if (h && cellCity[h.instanceId] >= 0) { set({ city: cellCity[h.instanceId] }); return true; } }
    return true;   // 県全域の表示中は、街の建物の選択には進ませない
  }
  // 札どうしが画面の上で重ならないように、大きい札 (人数の多い場所) から順に置き、重なる札は隠す。いま見えている札を少し優先して、ちらつきを抑える
  const lv = new THREE.Vector3(), lb = [];
  function declutter(cam, dt) {
    const W = canvas.clientWidth || 1200, H = canvas.clientHeight || 800, tf = 2 * Math.tan((cam.fov ?? 40) * Math.PI / 360); cam.updateMatrixWorld(); lb.length = 0;
    const L = labels.children.map(s => { lv.copy(s.position).applyMatrix4(cam.matrixWorldInverse); const dep = -lv.z, h = s.scale.y / Math.max(1, dep) / tf * H, w = h * s.userData.asp; lv.applyMatrix4(cam.projectionMatrix); return { s, on: dep > 0, x: (lv.x + 1) / 2 * W, y: (1 - lv.y) / 2 * H, w, h, p: s.userData.k * (s.userData.show ? 1.12 : 1) }; }).sort((a, b) => b.p - a.p);
    for (const q of L) { let ok = q.on; if (ok) for (const b of lb) if (Math.abs(b.x - q.x) < (b.w + q.w) / 2 + 3 && q.y - q.h < b.y + 2 && q.y > b.y - b.h - 2) { ok = false; break; } if (ok) lb.push(q); const u = q.s.userData, o = u.o ?? (ok ? 1 : 0); u.show = ok; u.o = ok ? Math.min(1, o + dt * 5) : Math.max(0, o - dt * 5); q.s.material.opacity = u.o; q.s.visible = u.o > 0.01; }
  }
  let playAcc = 0; const tmp = new THREE.Vector3();
  function tick(dt) {
    if (!shown) return; flowTex.offset.x = (flowTex.offset.x - dt * 0.55) % 1;
    if (anim.live) { const k = Math.min(1, dt * 6); let mv = 0; for (let c = 0; c < NC; c++) { const d = anim.ct[c] - anim.ch[c]; anim.ch[c] += d * k; mv = Math.max(mv, Math.abs(d)); for (let j = 0; j < 3; j++) anim.cc[c * 3 + j] += (anim.cct[c * 3 + j] - anim.cc[c * 3 + j]) * k; } for (let i = 0; i < NG; i++) { const d = anim.gt[i] - anim.gh[i]; anim.gh[i] += d * k; mv = Math.max(mv, Math.abs(d)); } writeInst(); if (mv < 8) { anim.ch.set(anim.ct); anim.cc.set(anim.cct); anim.gh.set(anim.gt); writeInst(); anim.live = 0; } }
    const cam = getCamera(); for (const s of labels.children) { const d = cam.position.distanceTo(s.position) * 0.04 * s.userData.k; s.scale.set(d * s.userData.asp, d, 1); } declutter(cam, dt);
    // 画面の 1 px が地面で何 m にあたるか。線の最小の太さと、箱のすき間 (遠くでは隣と接するまで広げ、まばらなマスは消す) に使う
    uPx.value = 2 * Math.tan((cam.fov ?? 40) * Math.PI / 360) / Math.max(200, canvas.clientHeight || 800); cam.getWorldDirection(tmp); const pxm = Math.max(1, cam.position.y) / Math.max(0.25, -tmp.y) * uPx.value, farT = cell => Math.min(1, Math.max(0, (4.5 - cell / pxm) / 3));
    uGW.value = 0.78 + 0.2 * farT(CW); for (const m of Object.values(fabric)) { const t = farT(m.userData.cell); m.userData.uW.value = 0.52 + 0.46 * t; m.userData.uCut.value = m.userData.cut * t; }
    if (S.play) { playAcc += dt; if (playAcc > 1.6) { playAcc = 0; S.month = (S.month + 1) % 12; paint(); softRender(); } }
  }
  // テーマの通知は、線の太さのスライダーや県全域への出入りでも届く。明暗が変わったときだけ塗り直す
  onTheme(t => { const d = new THREE.Color(t.bg).getHSL({}).l < 0.3 && !t.real; if (d === S.dark) return; S.dark = d; applyMaps(); if (shown) paint(); });
  const caption = () => ({ title: S.mode === 'season' || S.mode === 'club' ? cur.title : `${MODES.find(q => q[0] === S.mode)[1]}: ${cur.title}`, when: S.mode === 'season' ? `${isoOf(S.ps)}〜${isoOf(S.pe)}` : S.mode === 'club' ? '試合日の平均・県全域' : `${clsName()}・${monName()}`, max: cur.max, unit: cur.unit, stops: cur.stops, ticks: cur.ticks });
  return { html, bind, show, pick, tick, set, caption, shown: () => shown };
}
// 県全域の表示は、観光タブを初めて開いたときに作る (地図の画像・地形・柱・帯を起動時に作らない)。状態 S だけは先に持つ
export function initPref(ctx) {
  const S = { mode: 'in', cls: 1, month: -1, pref: -1, city: -1, spot: -1, layer: 'city', home: 1, arcs: true, play: false, dark: false, gf: 0, path: 'arc', bus: true, ps: -1, pe: -1, combo: 'all', link: 'same', cz: 'pref', cmet: 'g', fab: 'pop', water: true, net: true };
  let api = null; const need = () => api ??= build(ctx, S);
  return { html: () => need().html(), bind: (el, rr, cap) => need().bind(el, rr, cap), show: on => { if (on || api) need().show(on); }, pick: e => api ? api.pick(e) : false, tick: dt => { api?.tick(dt); }, set: (o, fly) => { if (api) api.set(o, fly); else Object.assign(S, o); }, caption: () => need().caption(), state: S, shown: () => !!api && api.shown(),
    exportState: () => ({ mode: S.mode, cls: S.cls, month: S.month, pref: S.pref, city: S.city, spot: S.spot, layer: S.layer, home: S.home, arcs: S.arcs, gf: S.gf, path: S.path, bus: S.bus, ps: S.ps, pe: S.pe, combo: S.combo, link: S.link, cz: S.cz, cmet: S.cmet, fab: S.fab, water: S.water, net: S.net }) };
}
