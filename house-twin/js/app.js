/* 住まいの空調ツイン：状態・描画ループ・操作。
   3Dの形は house3d.js、熱の計算は model.js。ここは「いつ・どの仕様・どの視点か」を束ねる。 */
(function () {
  'use strict';
  var H = window.HOUSE, M = window.MODEL, NZ = M.NZ, $ = function (id) { return document.getElementById(id); };
  var W = H.W, D = H.D, wX = function (x) { return x - W / 2; }, wZ = function (y) { return y - D / 2; }, GAP = D + 1.1;
  var store = { get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  // ------------------------------------------------------------ 状態
  var saved = store.get('houseTwin.v1') || {};
  var S = {
    city: window.WX_SETS[saved.city] ? saved.city : 'nerima', t: 0, playing: false, speed: 10, view: 'open', zh: 0.1, cmp: 'side', wipe: 0.5, col: 'slice', flow: true, lab: true, ppl: true, fur: true, cut: true, sun: true,
    ax: 'y', sec: { y: 4.8, x: 3.7 }, sel: 'ldk', scene: 'coldAM', show: -1,
    A: Object.assign(M.defaults(), saved.A || {}), B: Object.assign(M.defaults(), { ins: 'g6', win: 'resin', vent: 'hx1', hvac: 'whole' }, saved.B || {}),
    shared: Object.assign({ setC: 26, setH: 21, doors: 'closed', price: 31 }, saved.shared || {})
  };
  var wx = null, RUN = { A: null, B: null }, ST = { A: null, B: null }, days = {}, X3;
  function persist() { store.set('houseTwin.v1', { city: S.city, A: S.A, B: S.B, shared: S.shared }); }
  function params(k) { return Object.assign({}, S[k], S.shared); }

  // ------------------------------------------------------------ 色
  var STOPS = [[0, 43, 58, 159], [0.15, 42, 127, 214], [0.3, 43, 196, 216], [0.45, 63, 198, 107], [0.6, 200, 217, 58], [0.72, 247, 208, 44], [0.85, 242, 128, 42], [1, 212, 42, 42]], LUT = new Uint8Array(768);
  (function () { for (var i = 0; i < 256; i++) { var t = i / 255, k = 0; while (k < STOPS.length - 2 && t > STOPS[k + 1][0]) k++; var a = STOPS[k], b = STOPS[k + 1], f = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); for (var c = 0; c < 3; c++) LUT[i * 3 + c] = Math.round(a[c + 1] + (b[c + 1] - a[c + 1]) * f); } })();
  var RANGE = { lo: 6, hi: 28 };
  function setRange() { var r = wx.run[Math.floor(S.t) % 8760]; RANGE = r < 13 ? { lo: 6, hi: 28 } : r > 22 ? { lo: 20, hi: 38 } : { lo: 12, hi: 32 }; X3.shared.uRange.value.set(RANGE.lo, RANGE.hi); }
  function lutRgb(T, R) { R = R || RANGE; var i = clamp(Math.round((Math.floor(T) + 0.5 - R.lo) / (R.hi - R.lo) * 255), 0, 255) * 3; return [LUT[i], LUT[i + 1], LUT[i + 2]]; }
  function lutCss(T, R) { return 'rgb(' + lutRgb(T, R).join(',') + ')'; }
  function feel(st, z) { return 0.5 * (st.Ta[z] + st.Tm[z]); }
  function comfort(T, heat) { return heat ? (T < 15 ? ['寒い', '#3b7fd0'] : T < 18.5 ? ['ひんやり', '#4fb3cf'] : T <= 26 ? ['快適', '#3fae6b'] : ['暑め', '#e8963a']) : (T < 21 ? ['冷えすぎ', '#4fb3cf'] : T <= 28 ? ['快適', '#3fae6b'] : T <= 30.5 ? ['暑め', '#e8963a'] : ['暑い', '#d8402f']); }

  // ------------------------------------------------------------ three.js
  var renderer, scene, camera, wcam, controls, sun, hemi, amb, sky, shadowDirty = true, lightKey = '';
  function initScene() {
    renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true }); renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
    renderer.localClippingEnabled = true; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.setScissorTest(true); renderer.autoClear = true;
    scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(32, 1, 0.3, 260); wcam = new THREE.PerspectiveCamera(66, 1, 0.05, 200);
    controls = new THREE.OrbitControls(camera, $('gl')); controls.enableDamping = true; controls.dampingFactor = 0.12; controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 3; controls.maxDistance = 70; controls.screenSpacePanning = true;
    controls.addEventListener('start', function () { camTween = null; });
    hemi = new THREE.HemisphereLight(0xeaf2fb, 0xcabfae, 0.7); scene.add(hemi); amb = new THREE.AmbientLight(0xffffff, 0.3); scene.add(amb);
    sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.5; var c = sun.shadow.camera; c.left = c.bottom = -11; c.right = c.top = 11; c.near = 1; c.far = 80; scene.add(sun); scene.add(sun.target);
    sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() } }, vertexShader: 'varying vec3 p; void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p; uniform vec3 a,b; void main(){gl_FragColor=vec4(mix(b,a,pow(clamp(p.y*1.4,0.,1.),.6)),1.);}' })); scene.add(sky);
    X3 = window.House3D(scene); X3.setLut(LUT); buildFlow();
  }
  var dark = false;
  function readTheme() { var t = document.documentElement.getAttribute('data-theme'); dark = t ? t === 'dark' : !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); }
  function mixc(a, b, t) { return new THREE.Color(a).lerp(new THREE.Color(b), clamp(t, 0, 1)); }
  function setLight() { // 俯瞰は撮影用の柔らかい光、単階・外観・歩くは実際の太陽
    var st = ST.B, v = S.view, alt = st.sun.alt, az = st.sun.az - H.rot * Math.PI / 180, day = clamp((alt + 0.08) / 0.4, 0, 1), dn = clamp(st.sp.dn / 700, 0, 1), ground = v === 'ext' || v === 'walk', real = S.sun && alt > 0.05 && (ground || v === 'f1' || v === 'f2' || v === 'sec'), nx = Math.sin(az) * Math.cos(alt), nz = -Math.cos(az) * Math.cos(alt), ny = Math.sin(alt);
    if (real) { sun.position.set(nx * 34, ny * 34 + 2, nz * 34); var warm = clamp(1 - alt / 0.5, 0, 1); sun.color.copy(mixc(0xfff6e6, 0xffc48a, warm)); sun.intensity = (0.4 + 1.9 * dn) * (v === 'ext' ? 0.85 : 0.9); }
    else { sun.position.set(-9, 26, 13); sun.color.set(ground ? 0x9fb6dc : 0xfffaf2); sun.intensity = ground ? 0.12 : 0.72; }
    sun.target.position.set(0, 2, v === 'open' ? -GAP / 2 : 0); sun.position.add(sun.target.position);
    if (ground) { hemi.intensity = 0.14 + (v === 'walk' ? 0.8 : 0.56) * day; amb.intensity = v === 'walk' ? 0.55 : 0.1; renderer.toneMappingExposure = v === 'walk' ? 1.05 : 0.98; } else { hemi.intensity = 0.62; amb.intensity = 0.42; renderer.toneMappingExposure = 1.0; }
    var u = sky.material.uniforms;
    if (ground || v === 'sec') { var cl = wx.sky[Math.floor(S.t / 24) % 365]; u.a.value.copy(mixc(0x0c1626, cl ? 0xaebccb : 0x6ea6dc, day)); u.b.value.copy(mixc(0x1f2d42, cl ? 0xd9dfe4 : 0xdcebf5, day)); if (!cl && alt > -0.1 && alt < 0.22) u.b.value.lerp(new THREE.Color(0xf3bd8c), 0.55 * (1 - Math.abs(alt - 0.05) / 0.17)); }
    else { u.a.value.set(dark ? 0x1a2128 : 0xe9e6df); u.b.value.set(dark ? 0x232c34 : 0xdedad1); }
    var k = [v, real, sun.position.x.toFixed(1), sun.position.y.toFixed(1), sun.position.z.toFixed(1)].join(); if (k !== lightKey) { lightKey = k; shadowDirty = true; }
    X3.north.material.color.setScalar(ground ? 0.25 + 0.75 * day : 1);
    X3.glass.forEach(function (g) { var z = g.userData.zone, zz = H.zones[z], h = Math.floor(S.t) % 24, on = v === 'ext' && day < 0.35 && (M.occupied(zz.id, h, true) || /hall|senmen/.test(zz.id)) && h > 5 && h < 23, m = g.material; m.emissive.set(on ? 0xffc873 : 0x000000); m.emissiveIntensity = on ? 0.95 * (1 - day) : 0; m.opacity = on ? 0.75 : v === 'ext' ? 0.5 : 0.26; });
  }

  // ------------------------------------------------------------ 視点
  var VIEWS = { open: { t: [0, 0.4, -GAP / 2], w: 10.4, h: 16.8, d: [0.24, 1, 0.52] }, f1: { t: [0, 0.8, 0], w: 10.4, h: 8.4, d: [0.26, 1, 0.62] }, f2: { t: [0, H.gl + H.fl2 + 0.7, 0], w: 10.4, h: 8.4, d: [0.26, 1, 0.62] }, ext: { t: [0, 4.0, 0], w: 13.0, h: 9, up: 8.6, d: [0.55, 0.32, 1] }, sec: { t: [0, 4.2, 0], w: 11, h: 7, up: 8.8, d: [0.1, 0.1, 1] } };
  var camTween = null, focused = null;
  function vps() { var st = $('stage'), w = st.clientWidth, h = st.clientHeight; if (S.cmp === 'A' || S.cmp === 'B') return [{ x: 0, y: 0, w: w, h: h, k: S.cmp, cx: 0, cw: w }]; if (S.cmp === 'wipe') { var s = Math.round(w * S.wipe); return [{ x: 0, y: 0, w: w, h: h, k: 'A', cx: 0, cw: s }, { x: 0, y: 0, w: w, h: h, k: 'B', cx: s, cw: w - s }]; } return w >= h * 0.95 ? [{ x: 0, y: 0, w: w / 2, h: h, k: 'A', cx: 0, cw: w / 2 }, { x: w / 2, y: 0, w: w / 2, h: h, k: 'B', cx: w / 2, cw: w / 2 }] : [{ x: 0, y: 0, w: w, h: h / 2, k: 'A', cx: 0, cw: w }, { x: 0, y: h / 2, w: w, h: h / 2, k: 'B', cx: 0, cw: w }]; }
  function flyTo(t, d, w, h, anim, tall) {
    var vp = vps()[0]; if (!vp.w || !vp.h) return; var f = Math.tan(camera.fov * Math.PI / 360), n = new THREE.Vector3(d[0], d[1], d[2]).normalize(), ty = Math.sqrt(1 - n.y * n.y), hh = h * n.y + (tall || 1.6) * ty, H0 = $('stage').clientHeight, pt = vp.h < H0 * 0.8 ? 0.2 : 0.13, pb = S.show >= 0 ? Math.min(0.42, 190 / H0) : 0.07, dist = Math.max(hh / 2 / f / (1 - pt - pb), w / 2 / f / (vp.w / vp.h) * 1.04) * 1.04, side = new THREE.Vector3(0, 1, 0).cross(n).normalize(), tg = new THREE.Vector3(t[0], t[1], t[2]).addScaledVector(n.clone().cross(side), (pt - pb) * dist * f), p = tg.clone().add(n.multiplyScalar(dist));
    if (!anim || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { camera.position.copy(p); controls.target.copy(tg); controls.update(); camTween = null; } else camTween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: p, t1: tg, s: 0 };
  }
  function frameView(anim) { focused = null; if (S.view === 'walk') return; var v = VIEWS[S.view], d = v.d; if (S.view === 'sec' && S.ax === 'x') d = [1, 0.1, 0.1]; flyTo(v.t, d, S.view === 'sec' && S.ax === 'x' ? 8.6 : v.w, v.h, anim, v.up); }
  function focusRoom(id) { var z = H.zones[H.zoneIndex[id]], x1 = 99, x2 = -99, y1 = 99, y2 = -99; z.rects.forEach(function (r) { x1 = Math.min(x1, r[0]); x2 = Math.max(x2, r[2]); y1 = Math.min(y1, r[1]); y2 = Math.max(y2, r[3]); }); if (S.view === 'sec' || S.view === 'ext' || S.view === 'walk' || (S.view === 'f1' && z.fl === 2) || (S.view === 'f2' && z.fl === 1)) setView(z.fl === 1 ? 'f1' : 'f2', true); var g = X3.G.f[z.fl].position; focused = id; flyTo([wX((x1 + x2) / 2), g.y + 0.6, wZ((y1 + y2) / 2) + g.z], [0.3, 1, 0.75], x2 - x1 + 1.6, y2 - y1 + 1.8, true); }
  function applyView() {
    var v = S.view, G = X3.G, fullH = v === 'ext' || v === 'sec' || v === 'walk', cut = S.cut && !fullH, all = S.col === 'all' && v !== 'ext';
    G.f[1].visible = v !== 'f2'; G.f[2].visible = v !== 'f1'; G.roof.visible = fullH; G.site.visible = fullH;
    G.f[2].position.set(0, v === 'open' ? H.gl : X3.FLY[2], v === 'open' ? -GAP : 0);
    [1, 2].forEach(function (fl) { var s = function (n) { return G.sub[fl + n] || { visible: 0 }; }; s('high').visible = s('rail').visible = !cut; s('cap').visible = cut; s('ceil').visible = fullH; s('ghost').visible = !fullH && v !== 'open'; s('furn').visible = S.fur && v !== 'ext'; X3.slice[fl].visible = S.col === 'slice' && (!fullH || v === 'walk'); X3.slice[fl].material.uniforms.uZ.value = v === 'walk' ? 0.05 : S.zh; });
    if (G.sub['1stair']) G.sub['1stair'].visible = true;
    X3.shared.uHeat.value = all ? 0.9 : 0; X3.fh.visible = false; X3.sec.grp.visible = v === 'sec';
    if (v === 'sec') X3.setSection(S.ax, S.sec[S.ax]); else X3.noClip();
    [1, 2].forEach(function (fl) { X3.secMat[fl].uniforms.uAl.value = S.col === 'none' ? 0 : 0.88; });
    controls.enabled = v !== 'walk'; shadowDirty = true; X3.G.f[1].updateMatrixWorld(true); X3.G.f[2].updateMatrixWorld(true);
    $('segCol').children[0].textContent = v === 'sec' ? '断面に色' : '床に色'; $('slZ').hidden = fullH || S.col !== 'slice'; $('segAx').hidden = $('slS').hidden = v !== 'sec'; $('walkui').hidden = v !== 'walk'; $('legend').hidden = S.col === 'none' && !S.lab || v === 'ext'; $('segCol').hidden = v === 'ext';
    $('rS').max = S.ax === 'y' ? 6.6 : 8.9; $('rS').value = S.sec[S.ax]; $('oS').textContent = secText(); $('rZ').value = S.zh; $('oZ').textContent = zText();
    ['cTop', 'cRot', 'zIn', 'zOut'].forEach(function (i) { $(i).disabled = v === 'walk'; $(i).style.opacity = v === 'walk' ? 0.35 : 1; });
    $('tip').hidden = true;
  }
  function zText() { var c = Math.round(S.zh * 100); return (c <= 25 ? '足もと' : c <= 90 ? '座った顔' : c <= 170 ? '立った顔' : '天井近く') + ' ' + c + 'cm'; }
  function secText() { var p = S.sec[S.ax], hit = {}; H.zones.forEach(function (z) { z.rects.forEach(function (r) { if (S.ax === 'y' ? p > r[1] && p < r[3] : p > r[0] && p < r[2]) hit[z.id] = 1; }); }); return hit.ldk && S.ax === 'y' ? (p > 4.06 ? 'リビング' : 'キッチン') : hit.wa && hit.ldk ? '和室〜LDK' : hit.wa ? '和室・水まわり' : hit.hall1 && !hit.ldk ? '玄関・階段' : hit.senmen ? '洗面〜LDK' : hit.bath ? '浴室〜LDK' : 'LDK'; }
  function setView(v, noFrame) { if (v === S.view && !noFrame) { frameView(true); return; } if (v === 'walk' && S.view !== 'walk') walkEnter(); S.view = v; applyView(); syncAll(); if (!noFrame) frameView(true); if (v === 'walk') $('gl').focus({ preventScroll: true }); }

  // ------------------------------------------------------------ 温度場
  var lastT = -1, volKey = '';
  function updateFields(dt, force) {
    ['A', 'B'].forEach(function (k) { ST[k] = M.stateAt(RUN[k], wx, S.t); });
    if (force || Math.abs(S.t - lastT) > 1 / 120) { lastT = S.t; ['A', 'B'].forEach(function (k) { [1, 2].forEach(function (fl) { M.computeVolume(RUN[k], ST[k], fl, X3.vol[k + fl].tgt); }); }); }
    ['A', 'B'].forEach(function (k) { if (!force && S.cmp !== k && (S.cmp === 'A' || S.cmp === 'B')) return; [1, 2].forEach(function (fl) { X3.vol[k + fl].ease(force === 2 ? 1 : 1 - Math.exp(-dt * 6)); }); });
  }

  // ------------------------------------------------------------ 気流：細い帯の軌跡
  var NP = 420, TR = 14, flows = {}, flowMat;
  function buildFlow() {
    flowMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uCut: { value: new THREE.Vector4(0, 0, 0, 1) }, uAsp: { value: 1 }, uPx: { value: 0.004 } },
      vertexShader: 'attribute vec3 tan; attribute float side; attribute vec4 col; uniform float uAsp,uPx; varying vec4 vC; varying float vS; varying float vD; uniform vec4 uCut; void main(){ vD=dot((modelMatrix*vec4(position,1.)).xyz,uCut.xyz)+uCut.w; vec4 a=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); vec4 b=projectionMatrix*viewMatrix*modelMatrix*vec4(position+tan,1.); vec2 d=(b.xy/b.w-a.xy/a.w)*vec2(uAsp,1.); float l=length(d); d=l>1e-6?d/l:vec2(1.,0.); vec2 n=vec2(-d.y/uAsp,d.x); float w=clamp(0.018*projectionMatrix[1][1]/a.w,uPx,uPx*3.2)*(0.35+0.65*col.a); a.xy+=n*side*w*a.w; gl_Position=a; vC=vec4(col.rgb,col.a*smoothstep(0.35,1.1,a.w)); vS=side; }',
      fragmentShader: 'varying vec4 vC; varying float vS; varying float vD; void main(){ if(vD<-0.25) discard; float e=1.-vS*vS; gl_FragColor=vec4(mix(vC.rgb,vec3(1.),0.35*e*e),vC.a*smoothstep(0.,.55,e)); }' });
    ['A', 'B'].forEach(function (k) { [1, 2].forEach(function (fl) {
      var nv = NP * TR * 2, g = new THREE.BufferGeometry(), F = { k: k, fl: fl, pos: new Float32Array(nv * 3), tan: new Float32Array(nv * 3), col: new Float32Array(nv * 4), h: new Float32Array(NP * TR * 3), v: new Float32Array(NP * 3), life: new Float32Array(NP), max: new Float32Array(NP), typ: new Uint8Array(NP), zone: new Int8Array(NP), rgb: new Float32Array(NP * 3), src: [], tot: 0, active: 0, acc: 0 }, side = new Float32Array(nv), ix = [];
      for (var i = 0; i < NP; i++) for (var j = 0; j < TR; j++) { var q = (i * TR + j) * 2; side[q] = -1; side[q + 1] = 1; if (j < TR - 1) ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      g.setAttribute('position', new THREE.BufferAttribute(F.pos, 3)); g.setAttribute('tan', new THREE.BufferAttribute(F.tan, 3)); g.setAttribute('col', new THREE.BufferAttribute(F.col, 4)); g.setAttribute('side', new THREE.BufferAttribute(side, 1)); g.setIndex(ix);
      F.m = new THREE.Mesh(g, flowMat); F.m.frustumCulled = false; F.m.renderOrder = 7; X3.G.f[fl].add(F.m); flows[k + fl] = F;
    }); });
  }
  function flowSources(k, fl) {
    var st = ST[k], p = RUN[k].p, src = [];
    if (p.hvac === 'whole') H.zones.forEach(function (z, i) { if (z.fl !== fl || Math.abs(st.Q[i]) < 25) return; (z.id === 'ldk' ? [[3.6, 4.8], [7.3, 5.0], [7.4, 2.95]] : [z.label]).forEach(function (c) { src.push({ t: 2, x: c[0], y: c[1], z: z.ch - 0.08, zone: i, heat: st.Q[i] > 0, w: (Math.min(1, Math.abs(st.Q[i]) / 900) + 0.3) * 0.6 }); }); });
    else H.acUnits.forEach(function (u) { var i = H.zoneIndex[u.zone]; if (H.zones[i].fl !== fl || Math.abs(st.Q[i]) < 30) return; src.push({ t: 1, x: u.x + u.dir[0] * 0.13, y: u.y + u.dir[1] * 0.13, z: 2.02, dx: u.dir[0], dy: u.dir[1], zone: i, heat: st.Q[i] > 0, w: 1.7 * (0.45 + 0.55 * Math.min(1, Math.abs(st.Q[i]) / ((st.Q[i] > 0 ? u.capH : u.capC) * 1000))) }); });
    if (st.fh && fl === 1) H.floorHeat.forEach(function (r) { src.push({ t: 3, r: r, zone: H.zoneIndex.ldk, heat: true, w: (r[2] - r[0]) * (r[3] - r[1]) / 5 }); });
    H.openings.forEach(function (o) { if (o.fl !== fl || o.kind !== 'win' || o.zone == null) return; var dT = st.Ta[o.zone] - st.To, A = (o.top - o.sill) * (Math.abs(o.x2 - o.x1) + Math.abs(o.y2 - o.y1)), s = M.WIN[p.win].u * dT * Math.sqrt(A) / 40; if (s > 0.35) src.push({ t: 4, o: o, zone: o.zone, heat: false, w: Math.min(1.3, s) * 0.42 }); });
    return src;
  }
  function spawn(F, i, s) {
    var b = i * TR * 3, x, y, z, vx = 0, vy = 0, vz = 0, r = Math.random, c;
    if (s.t === 1) { var sp = (r() - 0.5) * 0.66, sw = (r() - 0.5) * 1.0, v0 = 1.9 + r() * 0.5; x = s.x + s.dy * sp; y = s.y + s.dx * sp; z = s.z; vx = (s.dx + s.dy * sw) * v0; vy = (s.dy + s.dx * sw) * v0; vz = s.heat ? -1.45 - r() * 0.5 : -0.2 - r() * 0.3; F.max[i] = 3.4 + r() * 2; }
    else if (s.t === 2) { var an = r() * 6.283; x = s.x + Math.cos(an) * 0.1; y = s.y + Math.sin(an) * 0.1; z = s.z; vx = Math.cos(an) * (0.45 + r() * 0.45); vy = Math.sin(an) * (0.45 + r() * 0.45); vz = s.heat ? -0.85 : -0.4; F.max[i] = 3.6 + r() * 2; }
    else if (s.t === 3) { x = s.r[0] + r() * (s.r[2] - s.r[0]); y = s.r[1] + r() * (s.r[3] - s.r[1]); z = 0.03; vz = 0.14 + r() * 0.12; F.max[i] = 3 + r() * 1.6; }
    else { var o = s.o, hz = o.y1 === o.y2, tt = r(), ix = hz ? 0 : (o.ori === 'W' ? 1 : -1), iy = hz ? (o.ori === 'N' ? 1 : -1) : 0; x = (hz ? o.x1 + (o.x2 - o.x1) * tt : o.x1) + ix * 0.16; y = (hz ? o.y1 : o.y1 + (o.y2 - o.y1) * tt) + iy * 0.16; z = o.sill + (o.top - o.sill) * (0.35 + 0.6 * r()); vz = -0.42 - r() * 0.25; vx = ix * 0.07; vy = iy * 0.07; F.max[i] = 3.4 + r() * 1.6; }
    for (var k = 0; k < TR; k++) { F.h[b + k * 3] = x; F.h[b + k * 3 + 1] = y; F.h[b + k * 3 + 2] = z; }
    F.v[i * 3] = vx; F.v[i * 3 + 1] = vy; F.v[i * 3 + 2] = vz; F.life[i] = 0; F.typ[i] = s.t + (s.heat ? 8 : 0); F.zone[i] = s.zone;
    c = s.t === 4 ? [0.24, 0.5, 0.95] : s.heat ? (s.t === 3 ? [1, 0.62, 0.15] : [0.98, 0.36, 0.12]) : [0.08, 0.5, 0.98]; F.rgb[i * 3] = c[0]; F.rgb[i * 3 + 1] = c[1]; F.rgb[i * 3 + 2] = c[2];
  }
  function stepFlow(F, dt, refresh) {
    if (refresh) { F.src = flowSources(F.k, F.fl); F.tot = 0; F.src.forEach(function (s) { F.tot += s.w; }); F.active = Math.min(NP, Math.round(F.tot * 90)); }
    F.acc += dt; var shift = F.acc > 0.045; if (shift) F.acc = 0; var h = F.h, v = F.v, i, k, n = F.src.length ? F.active : 0;
    for (i = 0; i < NP; i++) {
      var b = i * TR * 3, alive = F.max[i] > 0 && F.life[i] < F.max[i];
      if (!alive) { if (i >= n) { if (F.max[i]) { F.max[i] = 0; for (k = 0; k < TR * 2; k++) F.col[(i * TR * 2 + k) * 4 + 3] = 0; } continue; } var rr = Math.random() * F.tot, s = F.src[0]; for (k = 0; k < F.src.length; k++) { rr -= F.src[k].w; if (rr <= 0) { s = F.src[k]; break; } } var first = !F.max[i]; spawn(F, i, s); if (first) F.life[i] = -Math.random() * 3; }
      F.life[i] += dt; if (F.life[i] < 0) { for (k = 0; k < TR * 2; k++) F.col[(i * TR * 2 + k) * 4 + 3] = 0; continue; }
      var t = F.typ[i] & 7, heat = F.typ[i] & 8, x = h[b], y = h[b + 1], z = h[b + 2], vx = v[i * 3], vy = v[i * 3 + 1], vz = v[i * 3 + 2], ch = H.zones[F.zone[i]].ch, a = Math.sin(x * 2.1 + S.t * 0.3 + i) * 0.35, e = Math.cos(y * 2.3 - i) * 0.35;
      if (t < 3) { var dr = Math.exp(-dt * 0.7); vx = vx * dr + a * dt * 0.6; vy = vy * dr + e * dt * 0.6; vz = vz * Math.exp(-dt * 1.1) + (heat ? 0.42 : -0.28) * dt * (F.life[i] > 0.5 ? 1 : 0.2); }
      else if (t === 3) { vx += a * 0.3 * dt; vy += e * 0.3 * dt; }
      else if (z < 0.15) { vz = 0; z = 0.13; var sp = Math.sqrt(vx * vx + vy * vy) || 1, tg = 0.32 * Math.exp(-F.life[i] * 0.3); vx += (vx / sp * tg - vx) * Math.min(1, dt * 3) + a * dt * 0.12; vy += (vy / sp * tg - vy) * Math.min(1, dt * 3) + e * dt * 0.12; }
      var nx = x + vx * dt, ny = y + vy * dt, nz = z + vz * dt;
      if (H.zoneAt(F.fl, nx, y) !== F.zone[i]) { vx *= -0.35; nx = x; } if (H.zoneAt(F.fl, nx, ny) !== F.zone[i]) { vy *= -0.35; ny = y; }
      if (nz < 0.05) { nz = 0.05; vz = Math.abs(vz) * 0.2; } if (nz > ch - 0.05) { nz = ch - 0.05; vz = -Math.abs(vz) * 0.2; }
      if (shift) for (k = (TR - 1) * 3 + 2; k > 2; k--) h[b + k] = h[b + k - 3];
      h[b] = nx; h[b + 1] = ny; h[b + 2] = nz; v[i * 3] = vx; v[i * 3 + 1] = vy; v[i * 3 + 2] = vz;
      var lf = F.life[i] / F.max[i], al = Math.min(1, lf * 7) * Math.min(1, (1 - lf) * 2.2) * (t === 3 ? 0.6 : t === 4 ? 0.7 : 0.95);
      for (k = 0; k < TR; k++) {
        var c = b + k * 3, p = b + Math.max(0, k - 1) * 3, q = b + Math.min(TR - 1, k + 1) * 3, tx = h[p] - h[q], ty = h[p + 2] - h[q + 2], tz = h[p + 1] - h[q + 1], aa = al * (1 - k / (TR - 1));
        for (var m = 0; m < 2; m++) { var o = (i * TR + k) * 2 + m; F.pos[o * 3] = wX(h[c]); F.pos[o * 3 + 1] = h[c + 2]; F.pos[o * 3 + 2] = wZ(h[c + 1]); F.tan[o * 3] = tx; F.tan[o * 3 + 1] = ty; F.tan[o * 3 + 2] = tz; F.col[o * 4] = F.rgb[i * 3]; F.col[o * 4 + 1] = F.rgb[i * 3 + 1]; F.col[o * 4 + 2] = F.rgb[i * 3 + 2]; F.col[o * 4 + 3] = aa; }
      }
    }
    var at = F.m.geometry.attributes; at.position.needsUpdate = at.tan.needsUpdate = at.col.needsUpdate = true;
  }

  // ------------------------------------------------------------ 歩く
  var WK = { x: 4.0, y: 5.9, fl: 1, z: 0, yaw: 0.6, pitch: -0.12, keys: {}, st: false }, segs = { 1: [], 2: [] };
  (function () { [1, 2].forEach(function (fl) { H.walls(fl).concat(H.extraWalls.filter(function (e) { return e.fl === fl && !e.z0; })).forEach(function (s) { var hz = Math.abs(s.y1 - s.y2) < 1e-6, c = hz ? s.y1 : s.x1, a = hz ? s.x1 : s.y1, b = hz ? s.x2 : s.y2, cuts = H.openings.filter(function (o) { return o.fl === fl && /door|slide|open/.test(o.kind) && (Math.abs(o.y1 - o.y2) < 1e-6) === hz && Math.abs((hz ? o.y1 : o.x1) - c) < 0.01 && (hz ? o.x1 : o.y1) >= a - 0.01 && (hz ? o.x2 : o.y2) <= b + 0.01; }).map(function (o) { return hz ? [o.x1, o.x2] : [o.y1, o.y2]; }).sort(function (p, q) { return p[0] - q[0]; }), cur = a; cuts.concat([[b, b]]).forEach(function (k) { if (k[0] > cur + 0.01) segs[fl].push(hz ? [cur, c, k[0], c] : [c, cur, c, k[0]]); cur = k[1]; }); }); }); })();
  function blocked(fl, x, y) { var r = 0.2, s = segs[fl]; for (var i = 0; i < s.length; i++) { var q = s[i], px = clamp(x, q[0], q[2]), py = clamp(y, q[1], q[3]); if ((x - px) * (x - px) + (y - py) * (y - py) < r * r) return true; } return H.zoneAt(fl, x, y) < 0; }
  function walkEnter() { var z = H.zones[H.zoneIndex[S.sel]]; if (WK.used && WK.last === S.sel) return; WK.used = 1; WK.last = S.sel; walkTo(z.fl, z.id === 'ldk' ? 4.9 : z.label[0], z.id === 'ldk' ? 3.6 : z.label[1]); if (z.id === 'ldk') { WK.yaw = 2.55; } }
  function walkTo(fl, x, y) { if (H.zoneAt(fl, x, y) < 0) return; if (fl === 1 && x > 1.82 && x < 2.73 && y < 1.82) return; for (var r = 0; r < 0.9; r += 0.1) for (var a = 0; a < 8; a++) { var X = x + Math.cos(a * 0.785) * r, Y = y + Math.sin(a * 0.785) * r; if (!blocked(fl, X, Y)) { WK.x = X; WK.y = Y; WK.fl = fl; WK.st = false; WK.z = fl === 1 ? 0 : H.fl2; if (H.stairAt(X, Y) !== null && !(fl === 1 && X < 1.82 && Y > 1.6)) { WK.x = fl === 1 ? 1.36 : 2.27; WK.y = 2.2; } return; } } }
  function stepWalk(dt) {
    var k = WK.keys, f = (k.f ? 1 : 0) - (k.b ? 1 : 0), s = (k.r ? 1 : 0) - (k.l ? 1 : 0); WK.yaw += ((k.tr ? 1 : 0) - (k.tl ? 1 : 0)) * dt * 1.7;
    if (f || s) {
      var l = Math.sqrt(f * f + s * s), sp = 1.7 * dt / l, dx = (Math.sin(WK.yaw) * f + Math.cos(WK.yaw) * s) * sp, dy = (-Math.cos(WK.yaw) * f + Math.sin(WK.yaw) * s) * sp;
      [[dx, 0], [0, dy]].forEach(function (d) {
        var x = WK.x + d[0], y = WK.y + d[1], inS = x > 0.91 && x < 2.73 && y > 0 && y < 1.82;
        if (WK.st) { // 階段の中
          if (inS) { if (x < 1.09 || x > 2.55 || y < 0.18) return; if (y > 0.8 && Math.abs(x - 1.82) < 0.2) return; WK.x = x; WK.y = y; }
          else if (y >= 1.82) { var up = x > 1.82; if (up === (WK.z > H.fl2 / 2)) { WK.st = false; WK.fl = up ? 2 : 1; WK.x = x; WK.y = y; } }
        } else if (inS && WK.y >= 1.8 && ((WK.fl === 1 && x > 1.05 && x < 1.68) || (WK.fl === 2 && x > 1.98 && x < 2.6))) { WK.st = true; WK.x = x; WK.y = y; }
        else if (!inS && !blocked(WK.fl, x, y)) { WK.x = x; WK.y = y; }
      });
    }
    var tz = WK.st ? H.stairAt(WK.x, WK.y) : WK.fl === 1 ? 0 : H.fl2; if (tz === null) tz = WK.z; WK.z += (tz - WK.z) * (1 - Math.exp(-dt * 9));
    var zf = WK.st ? (WK.z > H.fl2 * 0.55 ? 2 : 1) : WK.fl; WK.zone = H.zoneAt(zf, WK.x, WK.y); WK.vf = zf;
    wcam.position.set(wX(WK.x), H.gl + WK.z + 1.52, wZ(WK.y)); wcam.rotation.set(WK.pitch, -WK.yaw, 0, 'YXZ');
  }
  function drawMini() {
    var c = $('mini'), x = c.getContext('2d'), s = 352 / (W + 0.8), P = function (u) { return (u + 0.4) * s; }, fl = WK.vf || 1; x.clearRect(0, 0, 352, 272); x.save(); x.translate(0, 0);
    H.zones.forEach(function (z, i) { if (z.fl !== fl) return; x.fillStyle = lutCss(feel(ST[S.cmp === 'A' ? 'A' : 'B'], i)); z.rects.forEach(function (r) { x.fillRect(P(r[0]), P(r[1]), (r[2] - r[0]) * s + 0.5, (r[3] - r[1]) * s + 0.5); }); });
    x.strokeStyle = '#26323b'; x.lineWidth = 4; segs[fl].forEach(function (q) { x.beginPath(); x.moveTo(P(q[0]), P(q[1])); x.lineTo(P(q[2]), P(q[3])); x.stroke(); });
    x.translate(P(WK.x), P(WK.y)); x.rotate(WK.yaw); x.fillStyle = 'rgba(20,32,42,.28)'; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 62, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); x.fill(); x.fillStyle = '#14202a'; x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 9, 0, 7); x.fill(); x.stroke(); x.restore();
    x.fillStyle = css('--ink'); x.font = '600 22px Barlow, sans-serif'; x.fillText(fl + 'F', 312, 262);
  }

  // ------------------------------------------------------------ ラベル
  var lbs = {}, v3 = new THREE.Vector3();
  function buildLabels() { ['A', 'B'].forEach(function (k) { H.zones.forEach(function (z, i) { var e = document.createElement('div'); e.className = 'lb'; e.hidden = true; e.textContent = z.name; var b = document.createElement('b'); e.appendChild(b); $('labels').appendChild(e); lbs[k + i] = { e: e, b: b, txt: '', col: '' }; }); }); }
  var LP = { hall2: 3, wc1: 1, wc2: 1, cl: 1, fcl: 1, bath: 2, senmen: 2, hall1: 2, wa: 3, ldk: 5, r1: 5, r2: 4, r3: 4 }, order = H.zones.map(function (z, i) { return i; }).sort(function (a, b) { return LP[H.zones[b].id] - LP[H.zones[a].id]; });
  function placeLabels(vp, cam) {
    var st = ST[vp.k], used = [], v = S.view, base = v === 'open' || v === 'f1' || v === 'f2' || v === 'sec';
    order.forEach(function (i) {
      var z = H.zones[i], L = lbs[vp.k + i], show = S.lab && base && !(v === 'f1' && z.fl === 2) && !(v === 'f2' && z.fl === 1), lx = z.label[0], ly = z.label[1], hy = S.cut ? 1.25 : 1.5;
      if (show && v === 'sec') { var p = S.sec[S.ax], r = null; z.rects.forEach(function (q) { if (S.ax === 'y' ? p > q[1] && p < q[3] : p > q[0] && p < q[2]) if (!r || (S.ax === 'y' ? q[2] - q[0] > r[2] - r[0] : q[3] - q[1] > r[3] - r[1])) r = q; }); if (!r) show = false; else { lx = S.ax === 'y' ? (r[0] + r[2]) / 2 : p; ly = S.ax === 'y' ? p : (r[1] + r[3]) / 2; hy = 1.35; } }
      if (show) {
        var g = X3.G.f[z.fl].position; v3.set(wX(lx), g.y + hy, wZ(ly) + g.z).project(cam); var sx = vp.x + (v3.x * 0.5 + 0.5) * vp.w, sy = vp.y + (0.5 - v3.y * 0.5) * vp.h;
        if (v3.z > 1 || sx < vp.cx + 26 || sx > vp.cx + vp.cw - 26 || sy < vp.y + (vp.y ? 34 : 118) || sy > vp.y + vp.h - 20) show = false;
        else { for (var q = 0; q < used.length; q++) if (Math.abs(used[q][0] - sx) < 62 && Math.abs(used[q][1] - sy) < 34) { show = z.id === S.sel; break; }
          if (show) { used.push([sx, sy]); L.e.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px) translate(-50%,-50%)'; var T = feel(st, i), tx = T.toFixed(1) + '℃', cc = lutCss(T); if (tx !== L.txt) { L.txt = tx; L.b.textContent = tx; } if (cc !== L.col) { L.col = cc; L.e.style.setProperty('--c', cc); } L.e.classList.toggle('sel', z.id === S.sel); } }
      }
      if (L.e.hidden === show) L.e.hidden = !show;
    });
  }

  // ------------------------------------------------------------ 計算
  function loadCity() {
    wx = M.weatherFromData(window.WX_SETS[S.city]); var cold = 0, hot = 0, cm = 99, hm = -99; days.mean = [];
    for (var d = 0; d < 365; d++) { var lo = 99, hi = -99, I = 0, mn = 0; for (var h = 0; h < 24; h++) { var T = wx.T[d * 24 + h]; mn += T / 24; if (T < lo) lo = T; if (T > hi) hi = T; I += wx.I[d * 24 + h]; } days.mean.push(mn); if ((d < 59 || d > 340) && lo < cm && I > 2200) { cm = lo; cold = d; } if (d > 180 && d < 250 && hi > hm) { hm = hi; hot = d; } }
    days.cold = cold; days.hot = hot; days.mild = 109;
  }
  var runTimer = 0;
  function rerun(which) { $('busy').hidden = false; clearTimeout(runTimer); runTimer = setTimeout(function () { (which || ['A', 'B']).forEach(function (k) { RUN[k] = M.simulate(wx, params(k)); }); if (!RUN.A || !RUN.B) ['A', 'B'].forEach(function (k) { RUN[k] = RUN[k] || M.simulate(wx, params(k)); }); $('busy').hidden = true; setRange(); drawLegend(); updateFields(0.016, 1); renderResults(); renderSpecs(); drawChart(); drawYear(); renderNow(true); renderRoom(); if (S.show >= 0) renderCap(); persist(); }, 30); }

  // ------------------------------------------------------------ パネル
  var SCENES = [
    { id: 'coldAM', label: '真冬の朝', day: 'cold', h: 6.5, view: 'open', zh: 0.1, note: '起きてすぐ。暖房していない洗面所・トイレ・廊下の冷え込みと、LDKの足もとを見比べてください。' },
    { id: 'coldPM', label: '冬の入浴どき', day: 'cold', h: 20.5, view: 'f1', zh: 0.6, note: 'LDKと洗面所（脱衣）・浴室の温度差が、入浴時のヒートショックの目安になります。' },
    { id: 'winSun', label: '冬の陽だまり', day: 'cold', h: 11, view: 'f1', zh: 0.1, note: '南の掃き出し窓から入る日ざしで、床がどこまで暖まるか。' },
    { id: 'hotPM', label: '真夏の午後', day: 'hot', h: 14.5, view: 'open', zh: 1.5, note: '日ざしと屋根からの熱で、冷房していない2階がどこまで上がるか。' },
    { id: 'hotNight', label: '熱帯夜', day: 'hot', h: 23.5, view: 'f2', zh: 0.6, note: '寝室の冷房と、廊下・トイレに出たときの温度差。' },
    { id: 'secW', label: '上下の温度差', day: 'cold', h: 7.2, view: 'sec', zh: 0.1, note: '家を縦に切った断面。暖かい空気が上にたまり、足もとが冷える様子を見られます。' }
  ];
  var PRESETS = [
    { label: '断熱を強化', p: { ins: 'g6', win: 'resin', vent: 'ex3', hvac: 'room' } }, { label: '全館空調にする', p: { ins: 'std', win: 'pair', vent: 'ex3', hvac: 'whole' } },
    { label: '断熱強化＋全館空調', p: { ins: 'g6', win: 'resin', vent: 'hx1', hvac: 'whole' } }, { label: '最高等級＋全館空調', p: { ins: 'g7', win: 'triple', vent: 'hx1', hvac: 'whole' } }, { label: '床暖房を足す', p: { ins: 'std', win: 'pair', vent: 'ex3', hvac: 'roomfh' } } ];
  var FIELDS = [['ins', '断熱', M.INS], ['win', '窓', M.WIN], ['vent', '換気', M.VENT], ['hvac', '空調', M.HVAC]];
  var SHORT = { std: '図面仕様', g6: '等級6相当', g7: '等級7相当', pair: 'Low-E複層', resin: '樹脂Low-E', triple: 'トリプル', ex3: '第3種', hx1: '熱交換', room: '各室エアコン', roomfh: '＋床暖房', whole: '全館空調' };
  var syncs = []; function syncAll() { syncs.forEach(function (f) { f(); }); }
  function seg(id, get, set) { var el = $(id); function sync() { [].forEach.call(el.children, function (b) { var on = String(b.dataset.v) === String(get()); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); } el.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; set(b.dataset.v); syncAll(); }); syncs.push(sync); sync(); }
  function renderSpecs() {
    ['A', 'B'].forEach(function (k) {
      var box = $('spec' + k); if (!box.firstChild) FIELDS.forEach(function (f) { var lb = document.createElement('label'), s = document.createElement('select'); lb.textContent = f[1]; s.dataset.f = f[0]; s.id = 'sel' + k + f[0]; s.setAttribute('aria-label', k + ' ' + f[1]); Object.keys(f[2]).forEach(function (key) { var o = document.createElement('option'); o.value = key; o.textContent = SHORT[key]; s.appendChild(o); }); s.addEventListener('change', function () { S[k][f[0]] = s.value; rerun([k]); }); lb.appendChild(s); box.appendChild(lb); });
      [].forEach.call(box.querySelectorAll('select'), function (s) { s.value = S[k][s.dataset.f]; });
      $('tag' + k).textContent = k + ' ' + SHORT[S[k].ins] + '・' + (S[k].hvac === 'roomfh' ? 'エアコン＋床暖房' : SHORT[S[k].hvac]);
    });
    $('oSetC').textContent = S.shared.setC + '℃'; $('oSetH').textContent = S.shared.setH + '℃'; $('oPrice').textContent = S.shared.price + '円';
    [].forEach.call($('presets').children, function (c, i) { var p = PRESETS[i].p; c.classList.toggle('on', FIELDS.every(function (f) { return S.B[f[0]] === p[f[0]]; })); });
  }
  function yen(v) { return Math.round(v / 100) * 100; } function fmt(v) { return Math.round(v).toLocaleString('ja-JP'); } function sgn(v) { return (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1); }
  function renderResults() {
    var a = RUN.A, b = RUN.B, mx = Math.max(a.sum.kwh, b.sum.kwh), bars = '';
    [['A', a], ['B', b]].forEach(function (r) { var s = r[1].sum, sp = function (v, c) { return '<span style="width:' + (v / mx * 100) + '%;background:' + c + '"></span>'; }; bars += '<div class="bar"><span class="tag ' + r[0] + '">' + r[0] + '</span><div class="track" role="img" aria-label="' + r[0] + ' 年間 ' + fmt(s.kwh) + ' kWh">' + sp(s.heat, '#e0703a') + sp(s.cool, '#3f8fd0') + sp(s.fh, '#e3b23c') + sp(s.aux, '#9aa3ab') + '</div><b>' + fmt(s.kwh) + ' kWh</b></div>'; }); $('bars').innerHTML = bars;
    var sa = a.sum, sb = b.sum, f1 = function (v) { return v.toFixed(1) + '℃'; }, row = function (n, x, y) { return '<tr><th>' + n + '</th><td class="A">' + x + '</td><td class="B">' + y + '</td></tr>'; };
    $('res').innerHTML = '<thead><tr><th></th><th>A</th><th>B</th></tr></thead>' + row('年間の電気代', fmt(yen(sa.cost)) + '円', fmt(yen(sb.cost)) + '円') + row('外皮性能 UA値', a.env.UA.toFixed(2), b.env.UA.toFixed(2)) + row('冬の夜 LDKと洗面所の差', f1(sa.dShock), f1(sb.dShock)) + row('冬の朝5時 寝室', f1(sa.wake), f1(sb.wake)) + row('冬の朝5時 洗面所', f1(sa.wakeS), f1(sb.wakeS)) + row('冬のトイレ 最低', f1(sa.wcMin), f1(sb.wcMin)) + row('夏の夜8時 2階洋室3', f1(sa.hot2), f1(sb.hot2)) + row('家じゅう18〜28℃の時間', Math.round(sa.comf * 100) + '%', Math.round(sb.comf * 100) + '%');
    var dc = yen(sb.cost) - yen(sa.cost), dm = Math.round(Math.abs(dc) / 120) * 10;
    $('verdict').innerHTML = Math.abs(dc) < 100 && Math.abs(sb.wakeS - sa.wakeS) < 0.05 ? 'AとBが同じ仕様です。Bの断熱・窓・換気・空調を変えると差が出ます。' : 'Bは年間 <b>' + fmt(Math.abs(dc)) + '円</b>（月あたり約' + fmt(dm) + '円）' + (dc > 0 ? '多く' : '少なく') + 'かかる見込み。冬の朝5時の洗面所は <b>' + sgn(sb.wakeS - sa.wakeS) + '℃</b>、家じゅう快適な時間は ' + Math.round(sa.comf * 100) + '% → <b>' + Math.round(sb.comf * 100) + '%</b>。';
  }
  var nowKey = '';
  function renderNow(force) {
    var a = ST.A, b = ST.B, key = Math.round(S.t * 6) + S.sel; if (!force && key === nowKey) return; nowKey = key;
    var h = '<thead><tr><th></th><th>A</th><th>B</th></tr></thead>'; ['ldk', 'wa', 'senmen', 'bath', 'wc1', 'hall1', 'r1', 'r2', 'r3', 'hall2'].forEach(function (id) { var i = H.zoneIndex[id], z = H.zones[i]; h += '<tr><th>' + (id === S.sel ? '▸ ' : '') + z.fl + 'F ' + z.name + '</th><td class="A">' + feel(a, i).toFixed(1) + '℃</td><td class="B">' + feel(b, i).toFixed(1) + '℃</td></tr>'; });
    $('now').innerHTML = h + '<tr><th>いまの空調の電力</th><td class="A">' + (a.E * 1000).toFixed(0) + ' W</td><td class="B">' + (b.E * 1000).toFixed(0) + ' W</td></tr>'; if (!$('room').hidden) renderRoom();
  }
  var roomOpen = false;
  function renderRoom() {
    var el = $('room'); el.hidden = !roomOpen; if (!roomOpen || !ST.A) return; var i = H.zoneIndex[S.sel], z = H.zones[i], c = z.id === 'ldk' ? [5.0, 4.2] : z.label, at = function (k, h) { return M.sampleVolume(X3.vol[k + z.fl].tgt, c[0], c[1], h).toFixed(1) + '℃'; }, cf = function (k) { var q = comfort(feel(ST[k], i), ST[k].heat); return '<span style="color:' + q[1] + '">● </span>' + q[0]; }, w = function (k) { var q = ST[k].Q[i]; return Math.abs(q) < 20 ? '停止' : (q > 0 ? '暖房 ' : '冷房 ') + (Math.abs(q) / 1000).toFixed(1) + 'kW'; };
    el.innerHTML = '<button class="x" type="button" aria-label="閉じる">×</button><h3>' + z.full + '</h3><span class="note">' + z.fl + '階・' + M.buildNet().area[i].toFixed(1) + '㎡' + (z.tatami ? '（' + z.tatami + '帖）' : '') + '・天井高 ' + (z.ch * 1000).toLocaleString() + 'mm</span><table><tr><th></th><td class="A">A</td><td class="B">B</td></tr><tr><th>頭の高さ</th><td>' + at('A', 1.5) + '</td><td>' + at('B', 1.5) + '</td></tr><tr><th>足もと</th><td>' + at('A', 0.1) + '</td><td>' + at('B', 0.1) + '</td></tr><tr><th>体感の目安</th><td>' + cf('A') + '</td><td>' + cf('B') + '</td></tr><tr><th>空調</th><td>' + w('A') + '</td><td>' + w('B') + '</td></tr></table><div class="btns"><button class="btn" type="button" data-a="zoom">' + (focused === S.sel ? '全体に戻る' : '部屋に寄る') + '</button><button class="btn" type="button" data-a="walk">中を歩く</button></div>';
  }
  var WD = ['日', '月', '火', '水', '木', '金', '土'], MD = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  function dateOf(t) { var d = Math.floor(t / 24) % 365, m = 0, dd = d; while (dd >= MD[m]) { dd -= MD[m]; m++; } return { doy: d, m: m + 1, d: dd + 1, wd: WD[(d + 3) % 7], h: t % 24 }; }
  function p2(n) { return ('0' + n).slice(-2); }
  var hudKey = '';
  function renderHud() {
    var dt = dateOf(S.t), hh = Math.floor(dt.h), mm = Math.floor((dt.h - hh) * 12 + 0.01) * 5, h = Math.floor(S.t) % 8760, key = [dt.doy, hh, mm, S.city].join(); if (key === hudKey) return; hudKey = key;
    $('hud').innerHTML = '<b>' + dt.m + '月' + dt.d + '日(' + dt.wd + ') ' + p2(hh) + ':' + p2(mm) + '</b><span>外気 ' + ST.B.To.toFixed(1) + '℃</span><span>' + (['晴れ', 'くもり', '雨'][wx.sky[dt.doy]] || '') + '</span><span>日射 ' + Math.round(wx.I[h]) + ' W/m²</span><span>' + wx.short + ' 2025年</span>';
    var ds = '2025-' + p2(dt.m) + '-' + p2(dt.d); if ($('date').value !== ds) $('date').value = ds; $('tslider').value = dt.h; $('yslider').value = dt.doy;
  }
  function drawLegend() { var x = $('lg').getContext('2d'), n = RANGE.hi - RANGE.lo, t = ''; for (var i = 0; i < n; i++) { x.fillStyle = lutCss(RANGE.hi - 1 - i + 0.5); x.fillRect(0, Math.round(i * 130 / n), 20, Math.ceil(130 / n)); } for (var k = RANGE.hi; k >= RANGE.lo; k -= n / 2 > 9 ? (n % 4 ? n / 2 : n / 4) : n / 2) t += '<span>' + Math.round(k) + '</span>'; $('lgTicks').innerHTML = t; }
  function css(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function fit(c) { var dpr = Math.min(2, window.devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); } var x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h); return { x: x, w: w, h: h }; }
  var CL = 34, CR = 10;
  function drawChart() {
    if (!RUN.A || !RUN.B) return; var f = fit($('chart')), x = f.x, w = f.w, h = f.h; if (!w) return;
    var d0 = Math.floor(S.t / 24) * 24, zi = H.zoneIndex[S.sel], z = H.zones[zi], T = 18, Bm = 16, lo = 99, hi = -99, i, k, val = function (R, q) { q = ((d0 + q) % 8760) * NZ + zi; return 0.5 * (R.Ta[q] + R.Tm[q]); }, wd = (d0 / 24 + 3) % 7, week = wd > 0 && wd < 6;
    for (i = 0; i <= 24; i++) [val(RUN.A, i), val(RUN.B, i), wx.T[(d0 + i) % 8760]].forEach(function (v) { lo = Math.min(lo, v); hi = Math.max(hi, v); }); lo = Math.floor(lo / 2) * 2; hi = Math.ceil(hi / 2) * 2; if (hi - lo < 6) hi = lo + 6;
    var X = function (q) { return CL + (w - CL - CR) * q / 24; }, Y = function (v) { return T + (h - T - Bm) * (1 - (v - lo) / (hi - lo)); };
    x.fillStyle = css('--panel2'); for (i = 0; i < 24; i++) if (M.occupied(z.id, i, week)) x.fillRect(X(i), T, X(i + 1) - X(i) + 0.5, h - T - Bm);
    x.font = '11px Barlow, sans-serif'; x.strokeStyle = css('--line'); x.textAlign = 'right'; x.textBaseline = 'middle'; var sp = Math.max(2, Math.ceil((hi - lo) / 8) * 2); x.fillStyle = css('--mute'); for (var g = Math.ceil(lo / sp) * sp; g <= hi; g += sp) { x.beginPath(); x.moveTo(CL, Y(g) + 0.5); x.lineTo(w - CR, Y(g) + 0.5); x.stroke(); x.fillText(g + '°', CL - 5, Y(g)); }
    x.textAlign = 'center'; x.textBaseline = 'top'; for (i = 0; i <= 24; i += w < 420 ? 6 : 3) x.fillText(i + '時', Math.min(X(i), w - 14), h - Bm + 3);
    function line(fn, col, lw, dash) { x.beginPath(); for (var q = 0; q <= 24; q++) x[q ? 'lineTo' : 'moveTo'](X(q), Y(fn(q))); x.strokeStyle = col; x.lineWidth = lw; x.setLineDash(dash || []); x.stroke(); x.setLineDash([]); }
    line(function (q) { return wx.T[(d0 + q) % 8760]; }, css('--mute'), 1.5, [4, 3]); line(function (q) { return val(RUN.A, q); }, css('--a'), 2.3); line(function (q) { return val(RUN.B, q); }, css('--b'), 2.3);
    var q0 = S.t - d0, cx = X(q0), at = function (R) { var a = Math.floor(q0), fr = q0 - a; return val(R, a) * (1 - fr) + val(R, a + 1) * fr; }; x.strokeStyle = css('--ink'); x.lineWidth = 1.5; x.beginPath(); x.moveTo(cx, T - 2); x.lineTo(cx, h - Bm); x.stroke(); [['A', '--a'], ['B', '--b']].forEach(function (r) { x.fillStyle = css(r[1]); x.beginPath(); x.arc(cx, Y(at(RUN[r[0]])), 4, 0, 7); x.fill(); });
    x.textAlign = 'left'; x.font = '12px "Zen Kaku Gothic New", sans-serif'; x.fillStyle = css('--ink'); x.fillText(z.fl + '階 ' + (w < 560 ? z.name : z.full + 'の1日') + (w > 700 ? '（濃い帯は在室の時間）' : ''), CL, 1); var lx = w - CR; x.textAlign = 'right'; [['┄ 外気', '--mute', 50], ['━ B', '--b', 32], ['━ A', '--a', 0]].forEach(function (l) { x.fillStyle = css(l[1]); x.fillText(l[0], lx, 1); lx -= l[2]; });
  }
  function drawYear() { // 1年の外気温の帯
    if (!wx) return; var f = fit($('year')), x = f.x, w = f.w, L = CL, bw = (w - CL - CR) / 365, R = { lo: 0, hi: 34 }, i, m = 0; if (!w) return; for (i = 0; i < 365; i++) { x.fillStyle = lutCss(days.mean[i], R); x.fillRect(L + i * bw, 0, bw + 0.6, 12); } x.font = '11px Barlow, sans-serif'; x.fillStyle = css('--mute'); x.textBaseline = 'top'; x.textAlign = 'left'; for (i = 0; i < 12; i++) { if (w > 460 || i % 2 === 0) x.fillText((i + 1) + '月', L + m * bw + 2, 16); m += MD[i]; } var px = L + (Math.floor(S.t / 24) % 365 + 0.5) * bw; x.fillStyle = css('--ink'); x.fillRect(px - 1.5, -1, 3, 15); x.beginPath(); x.moveTo(px - 5, 18); x.lineTo(px + 5, 18); x.lineTo(px, 12); x.fill(); }
  function setTime(t, keep) { S.t = ((t % 8760) + 8760) % 8760; if (!keep) S.scene = ''; syncScenes(); setRange(); drawLegend(); drawChart(); drawYear(); }
  function syncScenes() { [].forEach.call($('scenes').children, function (c, i) { c.classList.toggle('on', SCENES[i].id === S.scene); }); var s = SCENES.filter(function (q) { return q.id === S.scene; })[0]; $('sceneNote').textContent = s ? s.note : '時刻や日付は、下のグラフと色の帯をなぞって動かせます。'; }
  function setPlay(b) { S.playing = b; $('play').textContent = b ? '❚❚' : '▶'; }
  function goScene(s, view) { S.scene = s.id; S.zh = s.zh; setPlay(false); setTime(days[s.day] * 24 + s.h, true); if (S.view === 'walk' && !view) { applyView(); } else { S.view = view || s.view; applyView(); frameView(true); } syncAll(); }

  // ------------------------------------------------------------ プレゼン（お客様に見せる順番）
  var SHOW = [
    { h: function () { return 'この図面の家を、そのまま立ち上げました'; }, p: function () { return '延床112.20㎡、木造2階建て。窓24か所・階段・天井高まで図面から読み取っています。この家で1年間暮らしたときの温度を計算しています。'; }, go: function () { S.cmp = 'B'; S.col = 'slice'; setTime(days.mild * 24 + 10.5); jump('ext'); } },
    { h: function () { return '真冬の朝6時半、起きた直後の家の中'; }, p: function () { var i = H.zoneIndex.senmen; return '外は' + ST.A.To.toFixed(1) + '℃。洗面所は A <b>' + feel(ST.A, i).toFixed(1) + '℃</b> に対して B <b>' + feel(ST.B, i).toFixed(1) + '℃</b>。青いほど冷えています。'; }, go: function () { S.cmp = 'side'; S.col = 'slice'; goScene(SCENES[0]); } },
    { h: function () { return '床から天井まで、縦に切って見る'; }, p: function () { return '人が感じる寒さは足もとで決まります。暖かい空気が上にたまっていないか、AとBの境目を左右に動かして比べられます。'; }, go: function () { S.cmp = 'wipe'; S.wipe = 0.5; S.ax = 'y'; S.sec.y = 4.8; goScene(SCENES[5]); } },
    { h: function () { var a = RUN.A.sum, b = RUN.B.sum; return '冬の夜、LDKと脱衣室の温度差は ' + a.dShock.toFixed(1) + '℃ と ' + b.dShock.toFixed(1) + '℃'; }, p: function () { return '入浴どきの1階です。暖かい部屋から寒い脱衣室へ移るときの差が小さいほど、体への負担が減ります（冬3か月の平均）。'; }, go: function () { S.cmp = 'side'; S.col = 'slice'; goScene(SCENES[1]); } },
    { h: function () { return '真夏の午後、冷房していない2階'; }, p: function () { var i = H.zoneIndex.r3; return '外は' + ST.A.To.toFixed(1) + '℃。洋室3は A <b>' + feel(ST.A, i).toFixed(1) + '℃</b>、B <b>' + feel(ST.B, i).toFixed(1) + '℃</b>。帰宅してから冷やすか、一日じゅう保つかの違いが出ます。'; }, go: function () { S.cmp = 'side'; S.col = 'all'; goScene(SCENES[3], 'f2'); } },
    { h: function () { var dc = yen(RUN.B.sum.cost) - yen(RUN.A.sum.cost); return '1年の電気代は、Bのほうが ' + fmt(Math.abs(dc)) + '円' + (dc > 0 ? '多い' : '少ない') + '見込み'; }, p: function () { var a = RUN.A.sum, b = RUN.B.sum; return '家じゅうが18〜28℃に収まる時間は <b>' + Math.round(a.comf * 100) + '%</b> から <b>' + Math.round(b.comf * 100) + '%</b> に。電気代と快適さの両方を見て、仕様を選んでいただけます（いずれも推計）。'; }, go: function () { S.cmp = 'side'; S.col = 'all'; setTime(days.cold * 24 + 21); jump('open'); } } ];
  function jump(v) { S.view = v; applyView(); syncAll(); frameView(true); }
  function showStep(i) { if (i < 0) return; if (i >= SHOW.length) return showEnd(); S.show = i; roomOpen = false; renderRoom(); $('app').classList.add('full'); setPlay(false); SHOW[i].go(); updateFields(0.016, 1); renderCap(); $('cap').hidden = false; $('hud').hidden = true; onResize(); $('capF').focus({ preventScroll: true }); }
  function renderCap() { var s = SHOW[S.show]; $('capH').textContent = s.h(); $('capP').innerHTML = s.p(); $('capN').textContent = (S.show + 1) + ' / ' + SHOW.length; $('capB').disabled = S.show === 0; $('capF').textContent = S.show === SHOW.length - 1 ? '仕様を選ぶ' : '次へ'; }
  function showEnd() { S.show = -1; $('cap').hidden = true; $('hud').hidden = false; $('app').classList.remove('full'); S.col = 'slice'; applyView(); syncAll(); onResize(); }

  // ------------------------------------------------------------ 指した場所の温度
  var ray = new THREE.Raycaster(), mouse = null;
  function pick(px, py, z) { // 画面の点 → {fl,x,y,zone,k}
    var vp = vps().filter(function (v) { return px >= v.cx && px < v.cx + v.cw && py >= v.y && py < v.y + v.h; })[0]; if (!vp || S.view === 'ext') return null; var cam = S.view === 'walk' ? wcam : camera; cam.aspect = vp.w / vp.h; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); ray.setFromCamera({ x: (px - vp.x) / vp.w * 2 - 1, y: 1 - (py - vp.y) / vp.h * 2 }, cam); var o = ray.ray.origin, d = ray.ray.direction;
    if (S.view === 'sec') { var ax = S.ax === 'x', t0 = ax ? (wX(S.sec.x) - o.x) / d.x : (wZ(S.sec.y) - o.z) / d.z; if (t0 <= 0) return null; var X = o.x + d.x * t0 + W / 2, Y = o.z + d.z * t0 + D / 2, h = o.y + d.y * t0; if (ax) X = S.sec.x; else Y = S.sec.y; var fl0 = h > X3.FLY[2] ? 2 : 1, hz = h - X3.FLY[fl0], zi0 = H.zoneAt(fl0, X, Y); return zi0 >= 0 && hz > 0 && hz < H.zones[zi0].ch ? { fl: fl0, x: X, y: Y, z: hz, zone: zi0, k: vp.k } : null; }
    var best = null; [2, 1].forEach(function (fl) { var g = X3.G.f[fl]; if (best || !g.visible || (S.view === 'walk' && fl !== WK.vf)) return; var t = (g.position.y + z - o.y) / d.y; if (t <= 0 || t > 90) return; var x = o.x + d.x * t + W / 2, y = o.z + d.z * t - g.position.z + D / 2, zi = H.zoneAt(fl, x, y); if (zi >= 0) best = { fl: fl, x: x, y: y, z: z, zone: zi, k: vp.k }; }); return best;
  }
  function updateTip() {
    var el = $('tip'); if (!mouse || mouse.down || S.view === 'walk' || S.view === 'ext' || !$('disp').hidden) { el.hidden = true; return; } var z = S.col === 'slice' ? S.zh : 0.1, p = pick(mouse.x, mouse.y, z); if (!p) { el.hidden = true; return; }
    var a = M.sampleVolume(X3.vol['A' + p.fl].tgt, p.x, p.y, p.z), b = M.sampleVolume(X3.vol['B' + p.fl].tgt, p.x, p.y, p.z), st = $('stage'); el.innerHTML = H.zones[p.zone].name + '・床から' + Math.round(p.z * 100) + 'cm<br>A <b>' + a.toFixed(1) + '℃</b>　B <b>' + b.toFixed(1) + '℃</b>'; el.hidden = false; var w = el.offsetWidth, tx = mouse.x + 16, ty = mouse.y + 16; if (tx + w > st.clientWidth - 8) tx = mouse.x - w - 12; if (ty + 50 > st.clientHeight) ty = mouse.y - 56; el.style.transform = 'translate(' + tx + 'px,' + ty + 'px)';
  }

  // ------------------------------------------------------------ 操作
  function onResize() { requestAnimationFrame(function () { frameView(false); drawChart(); drawYear(); }); }
  function openDlg(id) { var d = $(id); if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  function closeDlg(id) { var d = $(id); if (d.close) d.close(); else d.removeAttribute('open'); }
  function setCmp(v) { S.cmp = v; focused ? focusRoom(focused) : frameView(true); }
  function initUI() {
    var cs = $('city'); Object.keys(window.WX_SETS).forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = '気象：' + window.WX_SETS[k].name; cs.appendChild(o); }); cs.value = S.city;
    cs.addEventListener('change', function () { S.city = cs.value; loadCity(); var s = SCENES.filter(function (q) { return q.id === S.scene; })[0]; if (s) S.t = days[s.day] * 24 + s.h; hudKey = ''; rerun(); });
    SCENES.forEach(function (s) { var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = s.label; b.addEventListener('click', function () { goScene(s); }); $('scenes').appendChild(b); });
    PRESETS.forEach(function (s) { var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = s.label; b.addEventListener('click', function () { Object.assign(S.B, s.p); rerun(['B']); }); $('presets').appendChild(b); });
    document.querySelectorAll('.step button').forEach(function (b) { b.addEventListener('click', function () { var k = b.dataset.k, l = { setC: [22, 30], setH: [16, 26], price: [20, 50] }[k]; S.shared[k] = clamp(S.shared[k] + (+b.dataset.d), l[0], l[1]); renderSpecs(); rerun(); }); });
    seg('segDoors', function () { return S.shared.doors; }, function (v) { S.shared.doors = v; rerun(); });
    seg('segView', function () { return S.view; }, function (v) { setView(v); }); seg('segCmp', function () { return S.cmp; }, setCmp); seg('segCol', function () { return S.col; }, function (v) { S.col = v; applyView(); });
    seg('segAx', function () { return S.ax; }, function (v) { S.ax = v; applyView(); frameView(true); }); seg('segSpeed', function () { return S.speed; }, function (v) { S.speed = +v; });
    $('rZ').addEventListener('input', function () { S.zh = +$('rZ').value; $('oZ').textContent = zText(); [1, 2].forEach(function (fl) { X3.slice[fl].material.uniforms.uZ.value = v === 'walk' ? 0.05 : S.zh; }); });
    $('rS').addEventListener('input', function () { S.sec[S.ax] = +$('rS').value; $('oS').textContent = secText(); X3.setSection(S.ax, S.sec[S.ax]); });
    $('btnDisp').addEventListener('click', function () { var h = $('disp').hidden; $('disp').hidden = !h; $('btnDisp').classList.toggle('on', h); $('btnDisp').setAttribute('aria-expanded', h); });
    document.querySelectorAll('#disp input').forEach(function (c) { var f = function () { c.checked = S[c.dataset.k]; }; syncs.push(f); f(); c.addEventListener('change', function () { S[c.dataset.k] = c.checked; applyView(); }); });
    $('play').addEventListener('click', function () { setPlay(!S.playing); }); $('dPrev').addEventListener('click', function () { setTime(S.t - 24); }); $('dNext').addEventListener('click', function () { setTime(S.t + 24); });
    $('date').addEventListener('change', function () { var p = $('date').value.split('-'); if (p.length < 3) return; var d = +p[2] - 1; for (var m = 0; m < +p[1] - 1; m++) d += MD[m]; setTime(Math.min(364, d) * 24 + (S.t % 24)); });
    $('tslider').addEventListener('input', function () { setTime(Math.floor(S.t / 24) * 24 + Math.min(23.95, +$('tslider').value)); }); $('yslider').addEventListener('input', function () { setTime(+$('yslider').value * 24 + (S.t % 24)); });
    $('btnAbout').addEventListener('click', function () { openDlg('about'); }); $('aboutX').addEventListener('click', function () { closeDlg('about'); }); $('btnHelp').addEventListener('click', function () { openDlg('help'); }); $('helpX').addEventListener('click', function () { closeDlg('help'); });
    $('btnPanel').addEventListener('click', function () { $('app').classList.toggle('full'); onResize(); });
    $('btnShow').addEventListener('click', function () { showStep(0); }); $('capF').addEventListener('click', function () { showStep(S.show + 1); }); $('capB').addEventListener('click', function () { showStep(S.show - 1); }); $('capX').addEventListener('click', showEnd);
    function dolly(k) { camTween = null; var o = camera.position.clone().sub(controls.target), t = controls.target.clone().add(o.multiplyScalar(k)); camTween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: t, t1: controls.target.clone(), s: 0.3 }; }
    $('zIn').addEventListener('click', function () { dolly(0.78); }); $('zOut').addEventListener('click', function () { dolly(1.28); });
    $('cTop').addEventListener('click', function () { var v = VIEWS[S.view === 'ext' || S.view === 'sec' ? 'f1' : S.view]; if (S.view === 'ext' || S.view === 'sec') setView('open', true); flyTo(VIEWS[S.view].t, [0, 1, 0.001], v.w, VIEWS[S.view].h, true); });
    $('cRot').addEventListener('click', function () { var o = camera.position.clone().sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2); camTween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: controls.target.clone().add(o), t1: controls.target.clone(), s: 0, orb: true }; });
    $('cRes').addEventListener('click', function () { if (S.view === 'walk') { WK.pitch = -0.12; walkTo(1, 4.9, 3.6); WK.yaw = 2.55; } else frameView(true); renderRoom(); });
    $('cFull').addEventListener('click', function () { var e = document.documentElement; try { var p = document.fullscreenElement ? document.exitFullscreen() : e.requestFullscreen(); if (p && p.catch) p.catch(function () { $('app').classList.toggle('full'); onResize(); }); } catch (err) { $('app').classList.toggle('full'); onResize(); } });
    $('room').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; if (b.className === 'x') roomOpen = false; else if (b.dataset.a === 'zoom') { focused === S.sel ? frameView(true) : focusRoom(S.sel); } else { roomOpen = false; WK.last = ''; setView('walk'); } renderRoom(); });
    // 重ねて比べる：境目
    var wp = $('wipe'), wd = false; wp.addEventListener('pointerdown', function (e) { wd = true; wp.setPointerCapture(e.pointerId); }); wp.addEventListener('pointermove', function (e) { if (wd) { var r = $('stage').getBoundingClientRect(); S.wipe = clamp((e.clientX - r.left) / r.width, 0.04, 0.96); } }); wp.addEventListener('pointerup', function () { wd = false; }); wp.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { S.wipe = clamp(S.wipe + (e.key === 'ArrowLeft' ? -0.04 : 0.04), 0.04, 0.96); e.stopPropagation(); e.preventDefault(); } });
    // 3Dの上
    var cv = $('gl'), dn = null; function loc(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    cv.addEventListener('pointerdown', function (e) { var p = loc(e); dn = { x: p.x, y: p.y, lx: p.x, ly: p.y, id: e.pointerId }; if (mouse) mouse.down = true; if (S.view === 'walk') cv.setPointerCapture(e.pointerId); if (!$('disp').hidden) $('btnDisp').click(); });
    cv.addEventListener('pointermove', function (e) { var p = loc(e); if (e.pointerType === 'mouse') mouse = { x: p.x, y: p.y, down: !!dn }; if (dn && S.view === 'walk' && e.pointerId === dn.id) { WK.yaw -= (p.x - dn.lx) * 0.005; WK.pitch = clamp(WK.pitch + (p.y - dn.ly) * 0.004, -1.2, 1.1); dn.lx = p.x; dn.ly = p.y; } });
    cv.addEventListener('pointerleave', function () { mouse = null; });
    window.addEventListener('pointerup', function (e) {
      if (!dn) return; var d = dn; dn = null; if (mouse) mouse.down = false; if (e.target !== cv) return; var p = loc(e); if (Math.abs(p.x - d.x) + Math.abs(p.y - d.y) > 6) return; var q = pick(p.x, p.y, S.view === 'walk' ? 0 : 0.02); if (!q) return;
      if (S.view === 'walk') { WK.goal = { x: q.x, y: q.y, fl: q.fl }; return; } S.sel = H.zones[q.zone].id; roomOpen = true; drawChart(); renderNow(true); renderRoom(); });
    cv.addEventListener('dblclick', function () { if (S.view !== 'walk' && S.view !== 'ext') { focusRoom(S.sel); renderRoom(); } });
    document.querySelectorAll('.pad button').forEach(function (b) { var k = b.dataset.w; ['pointerdown'].forEach(function (n) { b.addEventListener(n, function (e) { WK.keys[k] = 1; WK.goal = null; b.setPointerCapture(e.pointerId); e.preventDefault(); }); }); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { b.addEventListener(n, function () { WK.keys[k] = 0; }); }); });
    $('mini').addEventListener('click', function (e) { var r = $('mini').getBoundingClientRect(), s = (W + 0.8) / r.width; WK.goal = null; walkTo(WK.vf || 1, (e.clientX - r.left) * s - 0.4, (e.clientY - r.top) * s - 0.4); });
    var KM = { w: 'f', ArrowUp: 'f', s: 'b', ArrowDown: 'b', a: 'l', d: 'r', ArrowLeft: 'tl', ArrowRight: 'tr', q: 'tl', e: 'tr' }, VK = ['open', 'f1', 'f2', 'sec', 'ext', 'walk'], CK = ['side', 'wipe', 'A', 'B'], HK = ['slice', 'all', 'none'];
    window.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return; var tg = e.target.tagName; if (tg === 'SELECT' || tg === 'INPUT') return; var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (S.show >= 0 && (k === 'ArrowRight' || k === 'ArrowLeft')) { showStep(S.show + (k === 'ArrowRight' ? 1 : -1)); e.preventDefault(); return; }
      if (S.view === 'walk' && KM[k]) { WK.keys[KM[k]] = 1; WK.goal = null; e.preventDefault(); return; }
      if (k === ' ') { if (tg === 'BUTTON') return; setPlay(!S.playing); e.preventDefault(); } else if (k >= '1' && k <= '6') setView(VK[+k - 1]); else if (k === 'c') { setCmp(CK[(CK.indexOf(S.cmp) + 1) % 4]); syncAll(); } else if (k === 'h') { S.col = HK[(HK.indexOf(S.col) + 1) % 3]; applyView(); syncAll(); } else if (k === 'f') { S.flow = !S.flow; syncAll(); } else if (k === 'Escape') { if (S.show >= 0) showEnd(); else if (roomOpen) { roomOpen = false; renderRoom(); } else if (S.view === 'walk') setView('open'); else frameView(true); } else if (k === '?') openDlg('help');
    });
    window.addEventListener('keyup', function (e) { var k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (KM[k]) WK.keys[KM[k]] = 0; }); window.addEventListener('blur', function () { WK.keys = {}; });
    var rs = 0; window.addEventListener('resize', function () { clearTimeout(rs); rs = setTimeout(onResize, 80); });
    if (window.matchMedia) { var mq = matchMedia('(prefers-color-scheme: dark)'), th = function () { readTheme(); drawChart(); drawYear(); }; if (mq.addEventListener) mq.addEventListener('change', th); new MutationObserver(th).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); }
    fillAbout(); syncScenes();
  }
  function fillAbout() {
    var nw = H.openings.filter(function (o) { return o.kind === 'win'; }).length, tb = function (id, r) { $(id).innerHTML = r.map(function (q) { return '<tr><th>' + q[0] + '</th><td>' + q[1] + '</td></tr>'; }).join(''); };
    tb('tblDraw', [['規模', '1階 57.96㎡／2階 54.24㎡／延床 112.20㎡（モデルの床面積も一致）'], ['高さ', 'GL→1階FL 561、1階FL→2階FL 2,950、2階FL→軒高 2,759、最高高さ 8,468、屋根 6寸勾配・軒の出 300'], ['天井高', '1階 LDK・和室・ホール 2,500／水まわり 2,400、2階 2,400、床の間 1,100、キッチン腰壁 1,100、バルコニー手すり壁 1,150'], ['断熱', '天井・壁：高性能グラスウール16K 90mm、床：押出法ポリスチレンフォーム 60mm'], ['窓', 'APW310・遮熱Low-E複層ガラス、' + nw + 'か所（建具符号・呼称寸法・取付高さどおり）'], ['換気', '24時間換気（排気ファン＋自然給気）＝第3種'], ['設備', 'シート式床暖房（リビング・ダイニング・キッチンの3面）、エコキュート、室外機、ポーチ袖壁の通風小窓、物干金物'], ['階段', '15段上がり（直進4・回り6・直進4の踏面）'], ['方位', '真北マークより、南面は真南から西へ約25°']]);
    tb('tblAssume', [['熱貫流率（図面仕様）', '外壁 0.50／天井 0.40／床 0.48／窓 2.33／玄関ドア 2.33 W/㎡K（木部の熱橋込みの概算）'], ['等級6相当・7相当', '外壁 0.32・0.20／天井 0.17・0.12／床 0.34・0.24、窓 1.5（樹脂Low-E）・0.9（トリプル）'], ['換気・すき間', '換気 0.5回/h、すき間 0.15回/h（強化時 0.07・0.04）、熱交換効率 80%'], ['エアコン', 'LDK 5.6kW、洋室1 2.5kW、洋室2・3 2.2kW。COPは外気温で変化（冷房 約2.5〜6.5、暖房 約2.0〜5.5）'], ['全館空調', '冷房7.1kW／暖房8.0kW を面積按分、24時間連続、送風 60W、ダクト等の損失 12%'], ['床暖房', '電気シート式 1.5kW（COP=1）、LDK在室時に運転'], ['夏の日よけ', '日平均22℃超の日はカーテン等で日射を45%カット'], ['表示用', '家具・人・植栽・アプローチ・収納ユニットの高さ']]);
  }

  // ------------------------------------------------------------ ループ
  var last = 0, frame = 0, slow = 0, tmp = new THREE.Vector3();
  function tick(now) {
    requestAnimationFrame(tick); var raw = (now - last) / 1000 || 0.016, dt = Math.min(0.1, raw); last = now; frame++; if (document.hidden || !RUN.A || !RUN.B || !$('stage').clientWidth || !$('stage').clientHeight) return;
    if (raw > 0.045 && raw < 1) { if (++slow > 40 && renderer.getPixelRatio() > 0.8) { renderer.setPixelRatio(Math.max(0.75, renderer.getPixelRatio() * 0.8)); slow = 0; } } else slow = Math.max(0, slow - 1); // 重い端末では解像度を下げる
    if (S.playing) { var d0 = Math.floor(S.t / 24); S.t = (S.t + dt * S.speed / 60) % 8760; if (Math.floor(S.t / 24) !== d0) { setRange(); drawLegend(); drawYear(); if (S.scene) { S.scene = ''; syncScenes(); } } if (frame % 4 === 0) drawChart(); }
    if (camTween) { var c = camTween; c.s = Math.min(1, c.s + dt / 0.75); var e = c.s * c.s * (3 - 2 * c.s); controls.target.lerpVectors(c.t0, c.t1, e); if (c.orb) { var o = c.p0.clone().sub(c.t0).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2 * e); camera.position.copy(c.t0).add(o); } else camera.position.lerpVectors(c.p0, c.p1, e); if (c.s >= 1) camTween = null; }
    var cp = X3.clip[0]; flowMat.uniforms.uCut.value.set(cp.normal.x, cp.normal.y, cp.normal.z, cp.constant); updateFields(dt, 0); renderHud(); renderNow(false); setLight();
    var walk = S.view === 'walk', cam = walk ? wcam : camera;
    if (walk) { var g = WK.goal; if (g) { var dx = g.x - WK.x, dy = g.y - WK.y, L = Math.sqrt(dx * dx + dy * dy); if (g.fl !== WK.fl || L < 0.12 || WK.st) WK.goal = null; else { var bx = WK.x, by = WK.y, sp = Math.min(L, 1.7 * dt), ny = { f: 0 }; [[dx / L * sp, 0], [0, dy / L * sp]].forEach(function (q) { if (!blocked(WK.fl, WK.x + q[0], WK.y + q[1]) && H.stairAt(WK.x + q[0], WK.y + q[1]) === null) { WK.x += q[0]; WK.y += q[1]; } }); if (Math.abs(WK.x - bx) + Math.abs(WK.y - by) < 0.002) WK.goal = null; } } stepWalk(dt); if (frame % 5 === 0) drawMini(); } else controls.update();
    var open = function (d) { if (d.ent) return 0; if (walk) { if (d.o.fl === WK.vf && Math.abs(d.x - WK.x) + Math.abs(d.y - WK.y) < 1.15) return 1; } return d.o.fixed ? (d.o.open ? 1 : 0) : (S.shared.doors === 'open' || d.o.open) ? 1 : 0; };
    if (X3.updateDoors(open, S.cut && !walk && S.view !== 'ext' && S.view !== 'sec', 1 - Math.exp(-dt * 7))) shadowDirty = true;
    X3.acs.forEach(function (a) { a.visible = S.view !== 'ext'; });
    var hr = Math.floor(S.t) % 24, wd = (Math.floor(S.t / 24) + 3) % 7, week = wd > 0 && wd < 6, showP = S.ppl && S.view !== 'ext'; X3.people.forEach(function (p) { var v = showP && M.occupied(p.id, hr, week); if (v && walk) { v = p.fl !== WK.vf || Math.abs(p.x - WK.x) + Math.abs(p.y - WK.y) > 0.7; } if (p.g.visible !== v) { p.g.visible = v; shadowDirty = true; } });
    if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    var stg = $('stage'), w = stg.clientWidth, h = stg.clientHeight, vl = vps(), refresh = frame % 18 === 1, pr = renderer.getPixelRatio(), dom = renderer.domElement; if (dom.width !== Math.floor(w * pr) || dom.height !== Math.floor(h * pr)) renderer.setSize(w, h, false);
    var fOn = S.flow && S.view !== 'ext', shown = {};
    vl.forEach(function (vp) {
      shown[vp.k] = 1; cam.aspect = vp.w / vp.h; if (walk) cam.fov = cam.aspect < 0.9 ? 82 : 66; cam.updateProjectionMatrix(); flowMat.uniforms.uAsp.value = cam.aspect; flowMat.uniforms.uPx.value = 2.0 / vp.h;
      renderer.setViewport(vp.x, h - vp.y - vp.h, vp.w + 1, vp.h); renderer.setScissor(vp.cx, h - vp.y - vp.h, vp.cw + 2, vp.h);
      [1, 2].forEach(function (fl) { X3.U[fl].uVol.value = X3.vol[vp.k + fl].tex; X3.slice[fl].material.uniforms.uVol.value = X3.vol[vp.k + fl].tex; X3.secMat[fl].uniforms.uVol.value = X3.vol[vp.k + fl].tex; ['A', 'B'].forEach(function (k) { flows[k + fl].m.visible = fOn && k === vp.k && X3.G.f[fl].visible; }); if (fOn && X3.G.f[fl].visible) stepFlow(flows[vp.k + fl], dt, refresh); });
      var hv = RUN[vp.k].p.hvac, st = ST[vp.k]; X3.acs.forEach(function (a) { a.visible = hv !== 'whole' && S.view !== 'ext'; }); X3.diffs.forEach(function (a) { a.visible = hv === 'whole' && (walk || S.view === 'sec'); }); X3.fh.visible = hv === 'roomfh' && st.fh && S.view !== 'ext' && S.col !== 'all';
      X3.people.forEach(function (p) { if (p.g.visible) p.m.color.set(comfort(M.sampleVolume(X3.vol[vp.k + p.fl].tgt, p.x, p.y, 0.6), st.heat)[1]).convertSRGBToLinear(); });
      renderer.render(scene, cam); placeLabels(vp, cam);
      var wt = $('wt' + vp.k); if (walk && WK.zone >= 0) { var V = X3.vol[vp.k + WK.vf].tgt, lh = WK.st ? 0 : 0, T1 = M.sampleVolume(V, WK.x, WK.y, 1.5), T0 = M.sampleVolume(V, WK.x, WK.y, 0.1), cf = comfort((T1 + T0) / 2, st.heat); if (frame % 6 === 0) wt.innerHTML = (w < 700 ? H.zones[WK.zone].name : H.zones[WK.zone].full) + '<b>' + T1.toFixed(1) + '℃</b>足もと ' + T0.toFixed(1) + '℃・' + cf[0]; wt.style.left = (vp.cx + vp.cw / 2) + 'px'; wt.style.top = (vp.y + (vp.y ? 42 : w < 700 ? 128 : 98)) + 'px'; wt.hidden = !wt.innerHTML || vp.cw < 130; } else wt.hidden = true;
    });
    ['A', 'B'].forEach(function (k) { if (!shown[k]) { H.zones.forEach(function (z, i) { if (!lbs[k + i].e.hidden) lbs[k + i].e.hidden = true; }); $('wt' + k).hidden = true; } });
    var two = S.cmp === 'side', dv = $('divider'), side = two && vl[1].x > 0; dv.hidden = !two; if (two) dv.style.cssText = side ? 'left:' + (w / 2 - 1.5) + 'px;top:0;width:3px;height:100%' : 'left:0;top:' + (h / 2 - 1.5) + 'px;height:3px;width:100%';
    var wp = $('wipe'); wp.hidden = S.cmp !== 'wipe'; if (!wp.hidden) wp.style.left = (w * S.wipe) + 'px';
    var narrow = w < 700, top = $('bar2h') || 0, ty = narrow ? 96 : 94; ['A', 'B'].forEach(function (k, i) { var t = $('tag' + k), vp = vl.filter(function (v) { return v.k === k; })[0]; t.hidden = !vp || (S.view === 'ext' && S.cmp === 'B' && S.show >= 0) || (walk && narrow && S.cmp !== 'side'); if (!vp) return; if (S.cmp === 'wipe') { t.style.top = ty + 'px'; t.style.left = i ? '' : '10px'; t.style.right = i ? '10px' : ''; } else { t.style.right = ''; t.style.left = (vp.cx + 10) + 'px'; t.style.top = (vp.y ? vp.y + 8 : ty) + 'px'; } if (roomOpen && k === (vl[0] && vl[0].k)) t.hidden = !narrow; });
    if (frame % 2 === 0) updateTip();
  }

  function init() {
    readTheme(); M.buildNet(); loadCity(); initScene(); buildLabels(); S.t = days.cold * 24 + 6.5; setRange(); initUI(); renderSpecs(); drawLegend(); applyView(); frameView(false); rerun(); requestAnimationFrame(tick);
    window.__house = { S: S, X3: X3, RUN: RUN, ST: ST, WK: WK, camera: camera, controls: controls, setTime: setTime, setView: setView, applyView: applyView, frameView: frameView, showStep: showStep, walkTo: walkTo, renderer: renderer, frames: function () { return frame; } };
  }
  init();
})();
