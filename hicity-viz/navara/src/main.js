/* HICity × 大田区 デジタルツイン — Navara版 本体 */
import ThreeView, { Color, MeshDesc } from '@navaramap/three';
import { DefaultPlugin } from '@navaramap/three-default-plugin';
import * as T from 'three';
import { buildOverlay, setGain, Path, undelta } from './overlay.js';
import * as UI from './ui.js';
import * as F from './facts.js';
import { buildRouter } from './route.js';

const $ = i => document.getElementById(i), C = globalThis.__CITY, status = t => { $('status').textContent = t; };
const [LON0, LAT0, H0] = C.origin, RAD = Math.PI / 180;
const AS = 'https://assets.cms.plateau.reearth.io/assets/', P = AS;
const URLS = {
  tex: P + 'a9/ea2016-3ecc-4dc4-84f8-488b13f2816b/13111_ota-ku_pref_2025_citygml_1_op_bldg_3dtiles_13111_ota-ku_lod2/tileset.json',
  plain: P + '1b/e7ae85-9dbb-4b17-af10-86da7641d370/13111_ota-ku_pref_2025_citygml_1_op_bldg_3dtiles_13111_ota-ku_lod2_no_texture/tileset.json',
  brid: P + 'b1/7b541e-8776-43ec-99ab-832332d7977e/13111_ota-ku_pref_2025_citygml_1_op_brid_3dtiles_lod2/tileset.json',
  sTex: P + 'e3/6b15f6-43f5-442f-abb8-dea27f5b16c3/13109_shinagawa-ku_pref_2025_citygml_1_op_bldg_3dtiles_13109_shinagawa-ku_lod2/tileset.json',
  sPlain: P + 'be/403449-37a8-4dbb-a756-c3d4e6639f5d/13109_shinagawa-ku_pref_2025_citygml_1_op_bldg_3dtiles_13109_shinagawa-ku_lod2_no_texture/tileset.json',
  fl: P + '6d/4ea24a-c84f-4d6e-ae51-576f18631bf6/13111_ota-ku_pref_2025_citygml_1_op_fld_natl_tamagawa_tamagawa-asakawa-etc_3dtiles_l2_no_texture/tileset.json',
  ht: P + '13/fc7ba0-69a1-4382-a2f9-09c574e5ab29/13111_ota-ku_pref_2025_citygml_1_op_htd_13_2_3dtiles_no_texture/tileset.json',
  shel: P + 'b5/5e1119-c45e-49b2-86ed-07ae640c497e/13111_tokyo23ku-ota-ku_pref_2023_shelter.geojson',
};
const FL_D = '多摩川水系多摩川・浅川・大栗川（国管理区間）_L2（想定最大規模）_浸水深', HT_D = '高潮浸水想定_東京都高潮浸水想定区域図（令和6年12月19日）_浸水深';
const HIC_IDS = new Set(['54e8d8bc-f9d9-4668-93e9-be8aedf7849b', '8790a983-c786-4a06-989a-fc5793016a8a', 'a83102bf-b0f3-4d7f-a15e-ac23bff7e666', 'a8638110-4155-4f90-a7e9-873395e8d362', 'fa0363fd-f301-4504-9287-66d21863e953', '26aebb7c-c885-412c-a4cb-0f6c48a81aa6'].map(s => 'bldg_' + s));
const css = s => new Color().setStyle(s);

// ---- 座標変換(ENU ⇔ 緯度経度・ECEF)
const A = 6378137, E2 = 0.00669437999014, la0 = LAT0 * RAD, lo0 = LON0 * RAD, N0 = A / Math.sqrt(1 - E2 * Math.sin(la0) ** 2), M0 = A * (1 - E2) / (1 - E2 * Math.sin(la0) ** 2) ** 1.5;
const toLL = (x, y) => { const lat = LAT0 + y / (M0 + H0) / RAD; return [LON0 + x / ((N0 + H0) * Math.cos(lat * RAD)) / RAD, lat]; };
const toENU = (lon, lat) => [(lon - LON0) * RAD * (N0 + H0) * Math.cos(lat * RAD), (lat - LAT0) * RAD * (M0 + H0)];
const ENU = new T.Matrix4().makeBasis(new T.Vector3(-Math.sin(lo0), Math.cos(lo0), 0), new T.Vector3(-Math.sin(la0) * Math.cos(lo0), -Math.sin(la0) * Math.sin(lo0), Math.cos(la0)), new T.Vector3(Math.cos(la0) * Math.cos(lo0), Math.cos(la0) * Math.sin(lo0), Math.sin(la0)));
ENU.setPosition((N0 + H0) * Math.cos(la0) * Math.cos(lo0), (N0 + H0) * Math.cos(la0) * Math.sin(lo0), (N0 * (1 - E2) + H0) * Math.sin(la0));

const S = { mode: 'line', base: 'none', metric: 'use', t: 630, playing: false, speed: 60, day: '0918', groups: ['visitor', 'staff', 'robot', 'mobility'], pmode: 'kf', sc: 'mid', month: -1, xray: false, plans: false, explode: 0, hz: 'off', tour: false, train: 0,
  on: { roads: true, rail: true, trains: true, shin: true, stations: true, zones: false, people: false, mesh: false, riders: false, bus: false, water: true, labels: true, bld: true } };

(async () => {
  status('地図エンジンを準備しています…');
  const view = new ThreeView({ container: $('map'), shadow: true, pixelRatio: Math.min(devicePixelRatio || 1, 2), backgroundColor: css('#060a13') });
  const plugin = new DefaultPlugin(); view.addPlugin(plugin); await view.init();
  const O = buildOverlay(C);
  class OverlayDesc extends MeshDesc { createMesh() { return O.root; } getPassKey() { return 'transparent'; } disposeMesh() { this._instance = undefined; } }
  view.registerMesh('overlay', OverlayDesc);
  const overlay = view.addMesh({ overlay: {}, matrixWorld: ENU, lit: false });
  const dirty = () => { try { overlay.ref?.emit?.('needsUpdate'); } catch { /* 描画要求のみ */ } overlay.update({ visible: true }); };

  // ---- 光・空・効果
  const sc = plugin.addDefaultPhotorealScene(); const amb = view.addLight({ ambient: { intensity: 0.5 } });
  const bloom = view.addEffect({ selectiveBloom: { strength: .9, radius: .7, threshold: .5 } });
  const wins = view.addEffect({ buildingWindows: { litRatio: .5, groundHeight: H0, intensity: 0 } });
  const ol = view.addEffect({ selectiveOutline: { color: css('#86a8e8'), thickness: .5, edgeStrength: 1, innerEdges: true, innerEdgeThreshold: .5, innerEdgeFadeDistance: [2600, 7000] } });
  // ---- 地形・写真・地図
  const terr = view.addSource({ type: 'quantized-mesh', url: 'https://terrain.reearth.land/cesium-mesh/ellipsoid/{z}/{x}/{y}.terrain', maxZoom: 18, requestVertexNormals: true, requestWaterMask: true });
  const ground = view.addLayer({ type: 'terrain', source: terr, terrain: { receiveShadow: true } });
  const ras = {}; for (const [k, u, mz] of [['photo', 'https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg', 18], ['map', 'https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', 18]]) ras[k] = { src: view.addSource({ type: 'raster-tile', url: u, maxZoom: mz }) };
  // ---- 建物(必要になったものだけ読み込む)
  const bl = {}; const picked = { id: null };
  const useC = Object.fromEntries(Object.entries(F.USE_COLOR).map(([k, c]) => [k, css(c)])), rampC = ['#22406e', '#2b7a9b', '#39c0a5', '#f3d34a', '#ff8a4c', '#ff4f6d'].map(c => css(c)), none = css('#26344f'), dk = css('#0b1322'), hot = css('#ffd27a'), white = css('#ffffff'), stone = css('#c9c6bf');
  const depthC = d => d == null ? none : rampC[d < .5 ? 0 : d < 1 ? 1 : d < 3 ? 2 : d < 5 ? 3 : d < 10 ? 4 : 5];
  const HB = [10, 20, 31, 60, 100], hC = h => rampC[HB.findIndex(b => h < b) < 0 ? 5 : HB.findIndex(b => h < b)];
  function bld(kind) {
    if (bl[kind]) return bl[kind];
    // 大田区の建物に加え、大井町駅のある品川区の建物と、橋・高架(大田区)も読み込む
    return bl[kind] = [URLS[kind], URLS[kind === 'tex' ? 'sTex' : 'sPlain'], URLS.brid].map((u, i) => mkBld(u, kind === 'tex', i === 2));
  }
  function mkBld(url, real, bridge) {
    const l = view.addLayer({ type: '3d-tiles', source: view.addSource({ type: '3d-tiles', url }), model: { castShadow: real, receiveShadow: real, metalness: 0, roughness: 1, maxSse: 12, ...(real ? { effectIds: bridge ? [] : [wins.id, bloom.id] } : { effectIds: [ol.id] }) } });
    const ev = ({ evaluator }) => evaluator.evaluate(({ properties: p }) => {
      if (S.plans && HIC_IDS.has(p?.gml_id)) return { show: false };
      if (picked.id && p?.gml_id === picked.id) return { show: true, color: hot };
      if (real) return { show: true, color: bridge ? stone : white };
      if (S.mode !== 'data' || bridge) return { show: true, color: bridge && S.mode === 'data' ? none : dk };
      if (S.metric === 'use') return { show: true, color: useC[p?.['bldg:usage']] ?? useC['不明'] };
      if (S.metric === 'h') return { show: true, color: hC(p?.['bldg:measuredHeight'] ?? 3) };
      return { show: true, color: depthC(p?.[S.metric === 'fl' ? FL_D : HT_D]) };
    }, { filters: ['gml_id', 'bldg:usage', 'bldg:measuredHeight', FL_D, HT_D] });
    l.on('featureCreated', ev); l.on('featureUpdated', ev);
    l.on('tilesetLoaded', () => status('')); return l;
  }
  const hz = {}; function hazard(k) { S.hz = k; for (const [q, l] of Object.entries(hz)) l.update({ model: { show: q === k } }); if (k !== 'off' && !hz[k]) hz[k] = view.addLayer({ type: '3d-tiles', source: view.addSource({ type: '3d-tiles', url: URLS[k] }), model: { color: css(k === 'fl' ? '#3fa9ff' : '#5f8bff'), transparent: true, opacity: .42, maxSse: 16 } }); document.querySelectorAll('[data-hz]').forEach(b => b.classList.toggle('on', b.dataset.hz === k && k !== 'off')); }
  let shel; async function shelters(on) {
    if (!shel && on) {
      shel = new T.Group(); O.root.add(shel); const z = new Map(C.mesh.c.map(c => [c[0] + ',' + c[1], c[2]]));
      try {
        const d = await (await fetch(URLS.shel)).json(), p = [];
        for (const f of d.features) { const g = f.geometry; if (g?.type !== 'Point') continue; const [x, y] = toENU(...g.coordinates), h = (z.get(Math.floor(x / C.mesh.cell) + ',' + Math.floor(y / C.mesh.cell)) ?? 0) + 6; p.push(x, y, h); const n = f.properties?.['名称'] ?? f.properties?.name; if (n) addLabel({ k: 'shel', t: String(n), p: new T.Vector3(x, y, h + 4), c: '#7dff9b', far: 1500 }); }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); const m = new T.Points(g, new T.PointsMaterial({ color: new T.Color('#7dff9b').multiplyScalar(S.mode === 'real' ? .25 : 1), size: 9, sizeAttenuation: false, transparent: true, depthWrite: false })); m.renderOrder = 6; m.frustumCulled = false; shel.add(m);
      } catch { O.root.remove(shel); shel = null; $('shel').checked = false; status('避難施設を読み込めませんでした。通信状況を確認してください'); setTimeout(() => status(''), 4000); return; }
    }
    if (shel) shel.visible = on; S.on.shel = on; dirty();
  }

  // ---- 表示モード
  let zoneOn = false;
  function applyMode() {
    const real = S.mode === 'real', night = darkness();
    for (const k of ['sky', 'stars', 'skyLightProbe', 'sun', 'aerialPerspective', 'lensFlare', 'toneMapping']) sc[k]?.update({ visible: real });
    amb.update({ ambient: { intensity: real ? .06 + .02 * night : S.mode === 'data' ? 2.6 : 1.6 } });
    ol.update({ visible: !real, selectiveOutline: { color: css(S.mode === 'data' ? '#0a1020' : S.xray ? '#3c5590' : '#6f91d6'), innerEdgeFadeDistance: S.mode === 'data' ? [700, 1800] : [900, 3600] } }); wins.update({ visible: real }); bloom.update({ visible: real && night > .05 });
    const want = real ? 'tex' : 'plain'; bld(want);
    for (const [k, ls] of Object.entries(bl)) for (const l of ls) l.update({ model: { show: k === want && S.on.bld, transparent: S.xray, opacity: S.xray ? (real ? .3 : .2) : 1 } });
    for (const k of ['photo', 'map']) { const on = S.base === k; if (on && !ras[k].l) ras[k].l = view.addLayer({ type: 'raster', source: ras[k].src, raster: { show: true, opacity: 1 } }); ras[k].l?.update({ raster: { show: on, opacity: S.mode === 'line' ? .45 : S.mode === 'data' && k === 'map' ? .5 : 1 } }); }
    view.globe.color = css(real ? '#5d6b5f' : '#080d18'); view.globe.transparent = S.xray; view.globe.opacity = S.xray ? .5 : 1;
    ground.update({ terrain: { lit: real, waterMaskColor: css(real ? '#17364d' : '#04101f'), waveExaggeration: real ? 1 : 0, waveStrength: real ? 1.5 : 0 } });
    applyLight(); $('dataSel').hidden = S.mode !== 'data'; legend(); seg('mode', S.mode); seg('base', S.base);
    for (const l of Object.values(bl).flat()) l.forceUpdate?.(); applyLayers();
  }
  function darkness() { const h = S.t / 60, e = Math.cos((h - 11.7) / 24 * 2 * Math.PI) * .82 + .1; return Math.min(1, Math.max(0, (.12 - e) / .3)); }
  function applyLight() {
    if (S.mode === 'real') { const d = new Date('2026-05-15T00:00:00+09:00'); d.setMinutes(d.getMinutes() + S.t); view.atmosphere.date = d; const n = darkness(); view.toneMappingExposure = 5.2; wins.update({ visible: n > .03, buildingWindows: { intensity: n } }); bloom.update({ visible: n > .05 }); setGain(.25); }
    else { view.toneMappingExposure = 1; setGain(1); }
  }
  const LAY = [['bld', '建物(PLATEAU)', '#86a8e8'], ['stations', '駅', '#ffd27a'], ['rail', '鉄道', '#4fc3f7'], ['trains', '電車(本数は概略)', '#cfe3ff'], ['shin', '新空港線(計画)', '#ff3b4e'], ['roads', '道路', '#a78bfa'], ['bus', 'バス路線(4系統)', '#6ee7a0'], ['water', '水際・空港・区界', '#2f7fb8'], ['zones', 'HICity ゾーン別来訪', '#ff6fae'], ['people', 'HICity 人の動き', '#ffb347'], ['mesh', '推計滞在人口メッシュ', '#fb923c'], ['riders', '駅の乗降人員', '#ffffff'], ['labels', '名称', '#e8eefb']];
  $('layers').innerHTML = LAY.map(([k, t, c]) => `<label class="chk"><input type="checkbox" data-l="${k}"><i style="background:${c}"></i>${t}</label>`).join('');
  function applyLayers() {
    const o = S.on, L = O.L; L.stations.visible = o.stations; L.rail.visible = o.rail; L.trains.visible = o.trains; for (const k of ['shin1', 'shin2', 'shinst']) L[k].visible = o.shin; L.shintrain.visible = o.shin && !!$('shinrun')?.checked;
    L.roads.visible = o.roads && (S.mode !== 'real' || S.base === 'none'); L.bus.visible = o.bus; L.water.visible = L.airport.visible = o.water && S.mode !== 'real'; L.boundary.visible = o.water; L.zones.visible = o.zones; L.mesh.visible = o.mesh; L.riders.visible = o.riders;
    L.people.visible = o.people && S.pmode === 'kf'; L.crowd.visible = o.people && S.pmode === 'now'; L.heat.visible = o.people && S.pmode === 'kf' && ($('heat')?.checked ?? true); L.plans.visible = S.plans;
    document.querySelectorAll('[data-l]').forEach(c => { c.checked = o[c.dataset.l]; }); $('xray').checked = S.xray; $('plans').checked = S.plans; $('planOpt').hidden = !S.plans; $('b-mesh')?.classList.toggle('on', o.mesh);
    if (zoneOn !== o.zones) zoneOn = o.zones; tick(true); dirty();
  }
  const setExplode = v => { S.explode = v; $('explode').value = v; O.setExplode(v); tick(); dirty(); };
  const lay = (k, v) => { S.on[k] = v; applyLayers(); };
  function setPlans(v) { if (S.plans === v) return; S.plans = v; if (v && !S.explode) setExplode(.5); for (const l of Object.values(bl).flat()) l.forceUpdate?.(); applyLayers(); }
  function setXray(v) { if (S.xray === v) return; S.xray = v; O.setXray(v); applyMode(); }
  function legend() {
    const g = $('legend'), row = (c, t) => `<div><i style="background:${c}"></i>${t}</div>`; if (S.mode !== 'data') { g.style.display = 'none'; return; } g.style.display = 'block';
    const rc = ['#22406e', '#2b7a9b', '#39c0a5', '#f3d34a', '#ff8a4c', '#ff4f6d'];
    g.innerHTML = S.metric === 'use' ? Object.entries(F.USE_COLOR).slice(0, 12).map(([k, c]) => row(c, k)).join('') : S.metric === 'h' ? ['10m未満', '10〜20m', '20〜31m', '31〜60m', '60〜100m', '100m以上'].map((t, i) => row(rc[i], t)).join('') : ['0.5m未満', '0.5〜1m', '1〜3m', '3〜5m', '5〜10m', '10m以上'].map((t, i) => row(rc[i], t)).join('') + row('#26344f', '浸水想定なし');
  }

  // ---- カメラ
  const cam = (x, y, z, dist, heading, pitch) => { const h = heading * RAD, p = pitch * RAD, cx = x - Math.sin(h) * Math.cos(p) * dist, cy = y - Math.cos(h) * Math.cos(p) * dist, cz = z - Math.sin(p) * dist, [lng, lat] = toLL(cx, cy); return { lng, lat, height: H0 + cz - (cx * cx + cy * cy) / 2 / A, heading, pitch, roll: 0 }; };
  let flyT = 0; const go = (a, ms = 2200) => { const c = cam(...a); flyT = performance.now() + ms; if (matchMedia('(prefers-reduced-motion:reduce)').matches || !ms) view.setCamera(c); else view.flyTo(c, { duration: ms }); };
  const st = k => C.stations[k].c, s1 = O.paths.shin1, s2 = O.paths.shin2, kd = C.shin1.s[0][1], at = (p, d) => p.at(d);
  const VIEWS = {
    home: [20, 0, 10, 620, 28, -34], city: [-3200, 1500, 0, 9000, 60, -38], hicTop: [25, 5, 28, 440, 330, -30],
    tenku: [...st('tenku'), 260, 320, -32], otorii: [...st('otorii'), 260, 20, -34], keikyu: [st('keikyu')[0], st('keikyu')[1], 8, 330, 300, -28], kamata: [(st('kamata')[0] + at(O.paths.tamagawadn, 40).x) / 2, (st('kamata')[1] + at(O.paths.tamagawadn, 40).y) / 2, -4, 400, 20, -36], omori: [...st('omori'), 330, 60, -34], oimachi: [st('oimachi')[0], st('oimachi')[1], -5, 340, 40, -32],
    t3: [...st('t3'), 420, 330, -34], t12: [...st('t12'), 620, 330, -38], kojiya: [...st('kojiya'), 300, 20, -34], anamori: [...st('anamori'), 280, 20, -34], heiwa: [...st('heiwa'), 320, 60, -34], omorimachi: [...st('omorimachi'), 300, 60, -34], umeyashiki: [...st('umeyashiki'), 300, 60, -34], showa: [...st('showa'), 320, 60, -34],
  };
  const v3 = (p, dz = 0) => [p.x, p.y, p.z + dz];
  Object.assign(VIEWS, { 'shin-all': [...v3(at(s1, 1150)), 2700, 15, -42], 'shin-portal': [...v3(at(s1, C.shin1.sec[1][1] + 70)), 230, 40, -26], 'shin-kamata': [...v3(at(s1, kd - 12), 6), 280, 320, -26], 'shin-new': [...v3(at(s1, s1.len - 70), 8), 300, 335, -26], 'shin-2': [...v3(at(s2, s2.len * .5)), 2100, 350, -40] });
  function goTo(k, ms) { const under = k.startsWith('shin') || C.stations[k]; if (under && S.mode !== 'real') setXray(true); if (k.startsWith('shin')) S.on.shin = true; S.on.stations = true; applyLayers(); go(VIEWS[k], ms); }

  // ---- ラベル(HTML)
  const box = $('labels'), addLabel = l => { const e = document.createElement(l.go ? 'button' : 'div'); e.className = 'lb' + (l.go ? ' go' : '') + (l.k === 'station' ? ' st' : l.k === 'shin' ? ' sh' : ''); e.style.color = l.c; e.style.display = 'none'; if (l.go) e.onclick = () => { stopTour(); tab('sta'); goTo(l.go); }; if (l.zone) { e.className += ' go zn'; e.onclick = () => zoneCard(l.zone); } box.appendChild(e); l.e = e; l.tx = ''; els.push(l); return l; }, els = []; O.labels.forEach(addLabel);
  const VP = new T.Matrix4(), v = new T.Vector4(), ENUI = ENU.clone().invert(), eye = new T.Vector3();
  function drawLabels() {
    const c = view.camera.raw; c.updateMatrixWorld(); VP.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).multiply(ENU); eye.setFromMatrixPosition(c.matrixWorld).applyMatrix4(ENUI);
    const W = innerWidth, H = innerHeight, used = [], L = S.on; const cand = [];
    for (const l of els) {
      let on = L.labels; const k = l.k;
      if (k === 'station') on &&= L.stations; else if (k === 'level') on &&= L.stations && S.xray; else if (k === 'stop') on &&= L.rail; else if (k === 'shin') on &&= L.shin; else if (k === 'zone') on &&= L.zones; else if (k === 'riders') on &&= L.riders; else if (k === 'shel') on &&= !!L.shel;
      const d = on ? eye.distanceTo(l.p) : 1e9; if (d > l.far || (k === 'station' && !l.big && d > 4200)) { if (l.vis) { l.e.style.display = 'none'; l.vis = false; } continue; }
      v.set(l.p.x, l.p.y, l.p.z, 1).applyMatrix4(VP); if (v.w <= 0) { if (l.vis) { l.e.style.display = 'none'; l.vis = false; } continue; }
      l.sx = (v.x / v.w * .5 + .5) * W; l.sy = (-v.y / v.w * .5 + .5) * H; l.d = d; l.pr = (k === 'shin' ? 0 : k === 'station' ? (l.big ? 1 : 2) : k === 'zone' || k === 'riders' ? 1 : 4) * 1e5 + d; cand.push(l);
    }
    cand.sort((a, b) => a.pr - b.pr);
    for (const l of cand) {
      const [t, s] = l.t.split('|'), sub = l.val ?? s, html = `<b>${t}</b>${l.val ? `<span class="v">${l.val.split('|').join('<br>')}</span>` : ''}${l.sub && l.d < 700 ? `<small>${l.sub}</small>` : ''}${s ? `<small>${s}</small>` : ''}`; void sub;
      if (html !== l.tx) { l.e.innerHTML = l.tx = html; l.w = 0; } if (!l.w) { l.e.style.display = ''; l.w = l.e.offsetWidth; l.h = l.e.offsetHeight; }
      const x = l.sx - l.w / 2, y = l.sy - l.h, ok = x > -60 && x < W && y > -20 && y < H && !used.some(u => x < u[2] && x + l.w > u[0] && y < u[3] && y + l.h > u[1]);
      if (ok) { used.push([x - 3, y - 1, x + l.w + 3, y + l.h + 1]); l.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; } if (ok !== !!l.vis || l.e.style.display === (ok ? 'none' : '')) { l.e.style.display = ok ? '' : 'none'; l.vis = ok; }
    }
  }

  // ---- 時刻
  let lastCam = '', lastMesh = -9, lastLight = -9, crowdT = 0;
  const hhmm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0');
  function tick(force) {
    const h = S.t / 60; $('clock').textContent = hhmm(S.t); $('time').value = Math.floor(S.t);
    let msg = '';
    if (O.L.trains.visible || O.L.shintrain.visible) { const k = O.setTrains(S.t * 60 * 0 + S.train, h); msg = `運行中 約${k}本`; }
    if (O.L.people.visible) { const c = O.setPeople(S.day, S.t * 60, S.groups.map(g => g[0])); msg = `館内 ${c.v + c.s + c.r + c.m}件`; for (const [g, k] of [['visitor', 'v'], ['staff', 's'], ['robot', 'r'], ['mobility', 'm']]) { const e = $('c-' + g); if (e) e.textContent = S.groups.includes(g) ? c[k] : ''; } }
    if (O.L.crowd.visible) { const r = O.setCrowd(h, F.FORECAST[S.sc], crowdT); msg = `館内 約${Math.round(r.sum / 10) * 10}人`; const e = $('nowsum'); if (e) { e.innerHTML = `約${(Math.round(r.sum / 10) * 10).toLocaleString()}人<small>${hhmm(S.t)} の館内(推計)</small>`; $('nowz').innerHTML = '<table>' + Object.entries(r).filter(x => x[0] !== 'sum').sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td><b style="color:${F.ZTYPE[F.ZONES[k].t]}">${k}</b> ${F.ZONES[k].f}</td><td class="n">${Math.round(v)}人</td></tr>`).join('') + '</table>'; } }
    if (force || Math.abs(S.t - lastMesh) >= 4) { lastMesh = S.t; if (O.L.mesh.visible || force) { const s = O.setMesh(h), e = $('tsum'); if (e) { e.innerHTML = `約${(s / 1e4).toFixed(1)}万人`; $('tnow').textContent = hhmm(S.t); } if (O.L.mesh.visible) msg = `区内 約${(s / 1e4).toFixed(1)}万人`; } if ($('hr')) $('hr').innerHTML = UI.hourly(C.heat.hourly[S.day], S.groups, Math.floor(h)); }
    if (S.mode === 'real' && Math.abs(S.t - lastLight) >= 3) { lastLight = S.t; applyLight(); }
    $('cnt').textContent = msg;
  }
  let prev = performance.now(), idle = 0;
  function loop(now) {
    const dt = Math.min((now - prev) / 1000, .1); prev = now;
    if (S.playing) { S.t = (S.t + dt * S.speed / 60) % 1440; S.train += dt * Math.min(S.speed, 12); crowdT += dt; tick(); dirty(); }
    const m = view.camera.raw.matrixWorld.elements, key = innerWidth + 'x' + innerHeight + m[12].toFixed(1) + m[13].toFixed(1) + m[8].toFixed(4) + m[9].toFixed(4); if (key !== lastCam || S.playing || idle++ % 20 === 0) { lastCam = key; drawLabels(); }
    requestAnimationFrame(loop);
  }

  // ---- UI
  const seg = (id, v) => $(id)?.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
  const onSeg = (id, f) => $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b) f(b.dataset.v); });
  const tab = t => { document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === t)); document.querySelectorAll('.tab').forEach(d => d.classList.toggle('on', d.id === 't-' + t)); };
  const R = buildRouter(C);
  $('t-sta').innerHTML = UI.sta(); $('t-ppl').innerHTML = UI.ppl(); $('t-town').innerHTML = UI.town(C); $('t-route').innerHTML = UI.route(R.names);
  const drawHic = () => { $('t-hic').innerHTML = UI.hic(S.sc); $('mon').value = S.month; }; drawHic();
  $('t-hic').addEventListener('click', e => { const b = e.target.closest('#scn button'), z = e.target.closest('tr[data-z]'); if (b) { S.sc = b.dataset.v; drawHic(); tick(true); } if (z) { S.on.zones = true; applyLayers(); zoneCard(z.dataset.z); } });
  $('t-hic').addEventListener('input', e => { if (e.target.id !== 'mon') return; S.month = +e.target.value; $('monl').textContent = S.month < 0 ? '令和7年度 月平均' : `令和7年度 ${F.MONTHS[S.month]}`; O.setZones(S.month); if (!S.on.zones) lay('zones', true); dirty(); });
  document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => { tab(b.dataset.t); if (b.dataset.t === 'ppl' && !S.on.people) { setPlans(true); lay('people', true); if (!S.tour) go(VIEWS.hicTop); } }; });
  onSeg('mode', v => { S.mode = v; S.base = v === 'real' ? 'photo' : 'none'; if (v === 'real') setXray(false); applyMode(); }); onSeg('base', v => { S.base = v; applyMode(); }); $('metric').onchange = e => { S.metric = e.target.value; applyMode(); };
  $('xray').onchange = e => setXray(e.target.checked); $('plans').onchange = e => { setPlans(e.target.checked); if (e.target.checked) go(VIEWS.hicTop); };
  $('explode').oninput = e => setExplode(+e.target.value);
  $('floors').innerHTML = [['Fndn', '基礎'], ['1FL', '1F'], ['2FL', '2F'], ['3FL', '3F'], ['RFL', 'RF']].map(([k, t]) => `<button class="on" data-f="${k}">${t}</button>`).join('');
  $('floors').onclick = e => { const f = e.target.dataset?.f; if (!f) return; const g = O.floors[f]; g.visible = !g.visible; e.target.classList.toggle('on', g.visible); for (const h of O.L.heat.children) if (h.userData.fl === f) h.visible = g.visible; dirty(); };
  $('layers').onchange = e => { const k = e.target.dataset.l; if (k) lay(k, e.target.checked); if (k === 'people' && e.target.checked) { setPlans(true); go(VIEWS.hicTop); } };
  document.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => { stopTour(); goTo(b.dataset.go); }; });
  $('shinrun').onchange = e => { if (e.target.checked) { S.on.shin = true; play(true); go(VIEWS['shin-all']); setXray(true); } applyLayers(); };
  onSeg('pmode', v => { S.pmode = v; seg('pmode', v); $('pp-kf').hidden = v !== 'kf'; $('pp-now').hidden = v !== 'now'; S.on.people = true; applyLayers(); }); seg('pmode', 'kf');
  onSeg('day', v => { S.day = v; seg('day', v); tick(true); dirty(); }); seg('day', S.day);
  $('grp').onchange = () => { S.groups = [...document.querySelectorAll('[data-g]:checked')].map(i => i.dataset.g); O.setHeat(S.groups); tick(true); dirty(); }; $('heat').onchange = applyLayers;
  $('b-mesh').onclick = () => { lay('mesh', !S.on.mesh); if (S.on.mesh) go(VIEWS.city); }; document.querySelectorAll('[data-hz]').forEach(b => { b.onclick = () => { hazard(b.dataset.hz); if (b.dataset.hz !== 'off') go([-1800, 300, 0, 3600, 40, -36]); }; }); $('shel').onchange = e => shelters(e.target.checked);
  const play = v => { S.playing = v; $('play').textContent = v ? '停止' : '再生'; $('play').setAttribute('aria-pressed', v); }; $('play').onclick = () => play(!S.playing);
  $('time').oninput = e => { S.t = +e.target.value; tick(true); dirty(); }; const SP = [10, 60, 300, 900]; $('speed').onclick = () => { S.speed = SP[(SP.indexOf(S.speed) + 1) % SP.length]; $('speed').textContent = '×' + S.speed; };
  document.querySelectorAll('#mob button').forEach(b => { b.onclick = () => { for (const k of ['left', 'right']) $(k).classList.toggle('on', k === b.dataset.m && !$(k).classList.contains('on')); }; });
  // 経路
  const RL = new T.Group(); O.root.add(RL); let rv = 1;
  function drawRoute(res) { RL.clear(); if (!res) return dirty(); const v = [], push = (a, b) => v.push(...a, ...b); const pos = n => n === R.HIC ? [0, 0, 6] : n.startsWith('蒲田新駅') ? v3(at(s1, s1.len - 80)) : C.stops[n];
    for (const l of res.legs) { const cand = l.l === 'walk' ? [] : [l.l + 'dn']; let done = false; if (l.l !== 'walk') { const p = O.paths[cand[0]], ss = C.lines.find(x => x.id === l.l)?.d.dn.s ?? [], a = ss.find(x => x[0] === l.fr), b = ss.find(x => x[0] === l.to); if (a && b) { const [d0, d1] = [a[1], b[1]].sort((x, y) => x - y); let q; for (let d = d0; d <= d1; d += 12) { const w = p.at(d); if (q) push(q, [w.x, w.y, w.z + 3]); q = [w.x, w.y, w.z + 3]; } done = true; } } if (!done && pos(l.fr) && pos(l.to)) push(pos(l.fr), pos(l.to)); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); for (let i = 0; i < 1; i++) { const m = new T.LineSegments(g, new T.LineBasicMaterial({ color: new T.Color('#fff04a').multiplyScalar(S.mode === 'real' ? .25 : 1), transparent: true, depthTest: false })); m.renderOrder = 20; m.frustumCulled = false; RL.add(m); } dirty(); }
  function doRoute() { const a = $('ra').value, b = $('rb').value; if (a === b) { $('rout').innerHTML = '<p class="note">出発と到着に別の場所を選んでください。</p>'; return; } const rs = [0, 1, 2].map(p => R.solve(a, b, p)), nm = ['現在', '第1期 開業後', '第2期 開業後(構想)'];
    $('rout').innerHTML = rs.map((r, i) => { if (!r) return ''; const df = i ? Math.round(rs[0].t) - Math.round(r.t) : 0; return `<h2 ${i ? 'style="color:#ffb3ba"' : ''}>${nm[i]}</h2><div class="big">約${Math.round(r.t)}分<small>${i ? (df > 0 ? `${df}分 短縮` : '変化なし') : ''}</small></div><table>${r.legs.map(l => `<tr><td><b style="color:${R.COL[l.l]}">${R.label(l.l, l, i)}</b><br>${l.fr} → ${l.to}</td><td class="n">${Math.max(1, Math.round(l.t))}分${l.w > .5 ? `<br><small style="color:var(--mut)">待ち・乗換 ${Math.round(l.w)}分</small>` : ''}</td></tr>`).join('')}</table>`; }).join('') + '<p class="note">線路の実延長 ÷ 表定速度 + 運転間隔の半分 + 乗換徒歩で計算した目安です。公表されている短縮効果(自由が丘→京急蒲田付近 37分→15分)とおおむね合う速度に設定しています。時刻表検索ではありません。特急などの通過運転は含みません。</p>'; drawRoute(rs[rv > 1 ? 1 : 0]); }
  $('ra').value = '自由が丘'; $('rb').value = R.HIC; $('rgo').onclick = doRoute; $('rswap').onclick = () => { const a = $('ra').value; $('ra').value = $('rb').value; $('rb').value = a; doRoute(); };
  // カード
  const card = $('card'), closeCard = () => { card.classList.remove('on'); if (picked.id) { picked.id = null; for (const l of Object.values(bl).flat()) l.forceUpdate?.(); } };
  card.addEventListener('click', e => { if (e.target.closest('.x')) closeCard(); if (e.target.dataset?.plan) { setPlans(true); go(VIEWS.hicTop); } });
  const dl = r => `<dl class="kv">${r.filter(x => x[1] !== undefined && x[1] !== null && x[1] !== '').map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`, esc = s => String(s).replace(/[<&]/g, c => c === '<' ? '&lt;' : '&amp;');
  function showCard(p) { picked.id = p.gml_id; for (const l of Object.values(bl).flat()) l.forceUpdate?.(); const hic = HIC_IDS.has(p.gml_id), d = k => p[k] == null ? '想定なし' : `${(+p[k]).toFixed(1)}m`; card.innerHTML = `<button class="x" aria-label="閉じる">×</button><h3>${esc(p['gml:name'] || (hic ? '羽田イノベーションシティ' : p['bldg:usage'] && p['bldg:usage'] !== '不明' ? p['bldg:usage'] : '建物'))}</h3>` + dl([['用途', p['bldg:usage'] && esc(p['bldg:usage'])], ['高さ', p['bldg:measuredHeight'] && (+p['bldg:measuredHeight']).toFixed(1) + 'm'], ['階数', p['bldg:storeysAboveGround'] && `地上${p['bldg:storeysAboveGround']}階` + (p['bldg:storeysBelowGround'] ? `・地下${p['bldg:storeysBelowGround']}階` : '')], ['構造', p['uro:BuildingDetailAttribute_uro:fireproofStructureType'] && esc(p['uro:BuildingDetailAttribute_uro:fireproofStructureType'])], ['所在地', p['bldg:address'] && esc(p['bldg:address'])], ['多摩川の洪水', d(FL_D)], ['高潮', d(HT_D)]]) + `<p class="note">PLATEAU 大田区 2025年度の属性</p>` + (hic ? '<button class="btn" data-plan="1">館内図面を見る</button>' : ''); card.classList.add('on'); }
  view.on('featureClick', i => { const p = i?.properties; if (p?.gml_id) showCard(p); else closeCard(); });
  function zoneCard(k) { const z = F.ZONES[k]; card.innerHTML = `<button class="x" aria-label="閉じる">×</button><h3>ゾーン${k}</h3>` + dl([['施設', z.f], ['利用の型', z.t], ['令和7年度', z.v.toLocaleString() + '人(60分以上滞在)'], ['令和6年度', z.p.toLocaleString() + '人']]) + `<svg viewBox="0 0 340 66" width="100%">${z.m.map((v, i) => { const h = v / Math.max(...z.m) * 44; return `<rect x="${i * 28 + 4}" y="${50 - h}" width="22" height="${h}" rx="2" fill="${F.ZTYPE[z.t]}"/><text x="${i * 28 + 15}" y="63" text-anchor="middle">${F.MONTHS[i]}</text>`; }).join('')}</svg>`; card.classList.add('on'); }
  // 自動ツアー
  let tourId = 0; const wait = ms => new Promise(r => setTimeout(r, ms));
  function stopTour() { if (!S.tour) return; S.tour = false; tourId++; $('cap').style.display = 'none'; $('tour').setAttribute('aria-pressed', 'false'); $('tour').textContent = '自動ツアー'; }
  async function tour() {
    S.tour = true; const id = ++tourId; $('tour').setAttribute('aria-pressed', 'true'); $('tour').textContent = 'ツアー停止'; closeCard(); play(true); const say = t => { $('cap').textContent = t; $('cap').style.display = 'block'; };
    const steps = [
      [() => { setXray(false); setPlans(false); S.on.people = S.on.mesh = S.on.riders = false; S.on.zones = false; applyLayers(); go(VIEWS.home, 3000); }, '羽田イノベーションシティ。令和7年度の来訪者は延べ約388万人です', 6500],
      [() => { S.on.zones = true; applyLayers(); go([25, 0, 20, 480, 350, -40], 3000); }, 'ゾーン別では Zepp Haneda のあるHが最多。年間26.7万人が60分以上滞在', 7000],
      [() => { S.on.zones = false; S.on.people = true; S.t = 660; setPlans(true); go(VIEWS.hicTop, 3000); }, '館内の人とロボットの動き(2020年9月の実測)', 8000],
      [() => { S.on.people = false; setPlans(false); goTo('tenku', 3000); }, '天空橋駅。京急とモノレールの地下ホームがHICityに直結', 7000],
      [() => goTo('shin-2', 3500), '赤い線が新空港線。第2期は大鳥居の手前で京急空港線へ合流する構想', 7500],
      [() => goTo('shin-new', 3200), '蒲田新駅(仮称)。京急蒲田駅のそばの地下に計画されています', 7500],
      [() => goTo('shin-kamata', 3200), '東急多摩川線の蒲田駅は地下へ。開業は令和20年代前半の予定', 7500],
      [() => { setXray(false); S.on.mesh = true; applyLayers(); go(VIEWS.city, 4000); }, '大田区全体の推計滞在人口。昼は業務地、夜は住宅地に人が集まります', 9000],
      [() => { S.on.mesh = false; applyLayers(); go(VIEWS.home, 3500); }, '', 3600]];
    for (const [f, t, ms] of steps) { if (id !== tourId) return; f(); if (t) say(t); else $('cap').style.display = 'none'; await wait(ms); } if (id === tourId) stopTour();
  }
  $('tour').onclick = () => S.tour ? stopTour() : tour(); $('map').addEventListener('pointerdown', stopTour); addEventListener('keydown', e => { if (e.key === 'Escape') { stopTour(); closeCard(); } });

  view.setCamera(cam(...VIEWS.home)); tab('hic'); applyMode(); play(true); requestAnimationFrame(loop);
  setTimeout(() => status(''), 25000); globalThis.__app = { view, O, S, go, goTo, VIEWS, applyMode, applyLayers, setXray, setPlans, tab, hazard, R, bl, play, cam, toENU, Path, undelta, showCard };
})().catch(e => { console.error(e); status('起動に失敗しました: ' + e.message); });
