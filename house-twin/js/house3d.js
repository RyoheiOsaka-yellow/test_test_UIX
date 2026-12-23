/* 図面データ（house.js）から住宅の3Dを立ち上げる。
   座標：平面 x→three x、平面 y→three z、高さ z→three y。原点は建物中心・各階FL。
   温度は3Dテクスチャ（室温の立体データ）を全材質のシェーダーが直接読むので、床・壁・家具・断面のどこでも同じ値の色になる。 */
(function () {
  'use strict';
  var H = window.HOUSE, M = window.MODEL, W = H.W, D = H.D, CUT = 1.2;
  var FLY = { 1: H.gl, 2: H.gl + H.fl2 }, wX = function (x) { return x - W / 2; }, wZ = function (y) { return y - D / 2; };

  // ------------------------------------------------------------ 仕上げ材（手描きテクスチャ）
  function rng(s) { return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
  function tex(w, h, mx, my, draw) { // mx,my：1枚が何 m 分か
    var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h, rng(7));
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / mx, 1 / my); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t;
  }
  function shade(hex, k) { var c = new THREE.Color(hex), f = function (v) { return Math.max(0, Math.min(255, Math.round(v * 255 * k))); }; return 'rgb(' + f(c.r) + ',' + f(c.g) + ',' + f(c.b) + ')'; }
  function woodTex(base, rows, mx, my, line) {
    return tex(512, 512, mx, my, function (x, w, h, r) {
      var rh = h / rows; for (var j = 0; j < rows; j++) { var off = r() * w; for (var k = 0; k < 2; k++) { var x0 = off + k * w / 2, kk = 0.93 + r() * 0.13; x.fillStyle = shade(base, kk); x.fillRect(x0, j * rh, w / 2, rh); x.fillRect(x0 - w, j * rh, w / 2, rh);
        x.strokeStyle = shade(base, kk * 0.93); x.lineWidth = 1; for (var g = 0; g < 5; g++) { var yy = j * rh + r() * rh; [0, -w].forEach(function (o) { x.beginPath(); x.moveTo(x0 + o, yy); x.bezierCurveTo(x0 + o + w / 6, yy + 3, x0 + o + w / 3, yy - 3, x0 + o + w / 2, yy); x.stroke(); }); }
        if (line) { x.fillStyle = shade(base, 0.72); x.fillRect(x0, j * rh, 1.5, rh); x.fillRect(x0 - w, j * rh, 1.5, rh); } }
        if (line) { x.fillStyle = shade(base, 0.76); x.fillRect(0, j * rh, w, 1.5); } }
    });
  }
  function sidingTex(base, pitch, dark) { // 横張りサイディング
    return tex(256, 256, 1.8, pitch * 8, function (x, w, h, r) { x.fillStyle = shade(base, 1); x.fillRect(0, 0, w, h); for (var i = 0; i < 900; i++) { x.fillStyle = 'rgba(' + (r() > 0.5 ? '255,255,255' : '90,90,90') + ',0.05)'; x.fillRect(r() * w, r() * h, 2 + r() * 14, 1); } for (var j = 0; j < 8; j++) { x.fillStyle = shade(base, dark); x.fillRect(0, j * h / 8, w, 2.5); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(0, j * h / 8 + 3, w, 1.5); } });
  }

  // ------------------------------------------------------------ 温度の色をのせるシェーダー
  var K = M.volumeKernels(), NV = K.nx * K.ny * K.nz;
  var GLSL = 'precision highp sampler3D;\nuniform sampler3D uVol; uniform sampler2D uLut; uniform vec2 uRange; uniform vec3 uOff; uniform float uHeat;\n' +
    'vec2 volAt(vec3 p){ return texture(uVol, vec3((p.x+' + (W / 2).toFixed(4) + ')/' + (K.nx * K.c).toFixed(4) + ', (p.z+' + (D / 2).toFixed(4) + ')/' + (K.ny * K.c).toFixed(4) + ', ((p.y-' + K.z0.toFixed(3) + ')/' + K.dz.toFixed(3) + '+0.5)/' + K.nz.toFixed(1) + ')).rg; }\n' +
    'vec3 heatCol(float T){ float b=floor(T)+0.5, f=fract(T), w=fwidth(T); vec3 c=texture2D(uLut, vec2(clamp((b-uRange.x)/(uRange.y-uRange.x),0.003,0.997),0.5)).rgb; float e=min(f,1.0-f); float l=1.0-smoothstep(w*0.6,w*1.6+0.002,e); return c*(1.0-0.22*l*(1.0-smoothstep(0.25,0.6,w))); }\n';
  function halfTable() { var n = 65 * 128, t = new Uint16Array(n), f = new Float32Array(1), u = new Uint32Array(f.buffer); for (var i = 0; i < n; i++) { f[0] = i / 128 - 10; var x = u[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112, m = (x >> 13) & 0x3ff; t[i] = e <= 0 ? s : s | (e << 10) | m; } return t; }
  var HT = halfTable();
  function VolTex(fl) {
    this.data = new Uint16Array(NV * 2); var zn = M.fieldGrid().zone[fl], N = K.nx * K.ny; for (var i = 0; i < NV; i++) this.data[i * 2 + 1] = zn[i % N] >= 0 ? 0x3C00 : 0;
    var t = this.tex = new THREE.DataTexture3D(this.data, K.nx, K.ny, K.nz); t.format = THREE.RGFormat; t.type = THREE.HalfFloatType; t.internalFormat = 'RG16F'; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    this.cur = null; this.tgt = new Float32Array(NV);
  }
  VolTex.prototype.ease = function (a) { // 目標値へなめらかに近づける
    var c = this.cur, g = this.tgt, d = this.data, i, mx = 0; if (!c) { c = this.cur = Float32Array.from(g); a = 1; }
    for (i = 0; i < NV; i++) { var dv = g[i] - c[i]; if (dv > mx) mx = dv; else if (-dv > mx) mx = -dv; c[i] += dv * a; var q = ((c[i] + 10) * 128) | 0; d[i * 2] = HT[q < 0 ? 0 : q > 8319 ? 8319 : q]; }
    if (mx > 0.004 || a === 1) this.tex.needsUpdate = true;
  };

  // ------------------------------------------------------------ 形状をまとめる箱
  function Batch() { this.p = []; this.n = []; this.u = []; this.i = []; }
  Batch.prototype.quad = function (a, b, c, d, n, uv) { var s = this.p.length / 3, P = [a, b, c, d]; for (var k = 0; k < 4; k++) { this.p.push(P[k][0], P[k][1], P[k][2]); this.n.push(n[0], n[1], n[2]); this.u.push(uv[k][0], uv[k][1]); } this.i.push(s, s + 1, s + 2, s, s + 2, s + 3); };
  Batch.prototype.tri = function (a, b, c, n, uv) { var s = this.p.length / 3, P = [a, b, c]; for (var k = 0; k < 3; k++) { this.p.push(P[k][0], P[k][1], P[k][2]); this.n.push(n[0], n[1], n[2]); this.u.push(uv[k][0], uv[k][1]); } this.i.push(s, s + 1, s + 2); };
  Batch.prototype.box = function (x1, y1, z1, x2, y2, z2) {
    var A = wX(x1), B = wX(x2), C = wZ(y1), E = wZ(y2);
    this.quad([A, z2, E], [B, z2, E], [B, z2, C], [A, z2, C], [0, 1, 0], [[x1, -y2], [x2, -y2], [x2, -y1], [x1, -y1]]);
    this.quad([A, z1, C], [B, z1, C], [B, z1, E], [A, z1, E], [0, -1, 0], [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]);
    this.quad([A, z1, E], [B, z1, E], [B, z2, E], [A, z2, E], [0, 0, 1], [[x1, z1], [x2, z1], [x2, z2], [x1, z2]]);
    this.quad([B, z1, C], [A, z1, C], [A, z2, C], [B, z2, C], [0, 0, -1], [[x2, z1], [x1, z1], [x1, z2], [x2, z2]]);
    this.quad([B, z1, E], [B, z1, C], [B, z2, C], [B, z2, E], [1, 0, 0], [[y2, z1], [y1, z1], [y1, z2], [y2, z2]]);
    this.quad([A, z1, C], [A, z1, E], [A, z2, E], [A, z2, C], [-1, 0, 0], [[y1, z1], [y2, z1], [y2, z2], [y1, z2]]);
  };
  Batch.prototype.geo = function () { var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setIndex(this.i); return g; };

  window.House3D = function (scene) {
    var G = { f: { 1: new THREE.Group(), 2: new THREE.Group() }, sub: {}, roof: new THREE.Group(), site: new THREE.Group() }, self = { G: G, CUT: CUT, FLY: FLY, doors: [], glass: [], boxes: [], vol: {}, U: {} };
    var clip = [new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e4)]; self.clip = clip;
    [1, 2].forEach(function (fl) { G.f[fl].position.y = FLY[fl]; scene.add(G.f[fl]); ['A', 'B'].forEach(function (k) { self.vol[k + fl] = new VolTex(fl); }); });
    scene.add(G.roof); scene.add(G.site);
    // 色の帯
    var lutData = new Uint8Array(256 * 4), lut = new THREE.DataTexture(lutData, 256, 1, THREE.RGBAFormat); lut.minFilter = lut.magFilter = THREE.LinearFilter; self.setLut = function (rgb) { for (var i = 0; i < 256; i++) { lutData[i * 4] = rgb[i * 3]; lutData[i * 4 + 1] = rgb[i * 3 + 1]; lutData[i * 4 + 2] = rgb[i * 3 + 2]; lutData[i * 4 + 3] = 255; } lut.needsUpdate = true; };
    var shared = { uLut: { value: lut }, uRange: { value: new THREE.Vector2(6, 28) }, uHeat: { value: 0 } };
    [1, 2].forEach(function (fl) { self.U[fl] = { uVol: { value: self.vol['A' + fl].tex }, uOff: { value: G.f[fl].position }, uLut: shared.uLut, uRange: shared.uRange, uHeat: shared.uHeat }; });
    self.shared = shared;

    // ---- 材質（階ごとに複製：読む温度データが違うため）
    var T = {
      floor: woodTex(0xd8b98c, 6, 1.8, 0.9, true), cab: woodTex(0xcfae83, 1, 1.2, 1.2, false), leaf: woodTex(0xb98d5e, 1, 0.9, 0.9, false), stair: woodTex(0xc9a475, 2, 1.8, 0.9, false),
      tatami: tex(256, 256, 0.4, 0.4, function (x, w, h, r) { x.fillStyle = '#c3cb9d'; x.fillRect(0, 0, w, h); for (var i = 0; i < h; i += 4) { x.fillStyle = i % 8 ? 'rgba(120,130,80,.28)' : 'rgba(255,255,235,.3)'; x.fillRect(0, i, w, 2); } for (var k = 0; k < w; k += 32) { x.fillStyle = 'rgba(110,120,70,.18)'; x.fillRect(k, 0, 2, h); } }),
      tile: tex(256, 256, 0.6, 0.6, function (x, w, h, r) { for (var j = 0; j < 2; j++) for (var i = 0; i < 2; i++) { x.fillStyle = shade(0xb4aea4, 0.95 + r() * 0.1); x.fillRect(i * 128, j * 128, 128, 128); } x.fillStyle = '#8f8a82'; x.fillRect(0, 0, w, 3); x.fillRect(0, 0, 3, h); x.fillRect(0, 126, w, 3); x.fillRect(126, 0, 3, h); }),
      main: sidingTex(0xf3efe4, 0.228, 0.86), accent: sidingTex(0xc6d2d6, 0.152, 0.72),
      roof: tex(512, 512, 1.82, 1.6, function (x, w, h, r) { for (var j = 0; j < 8; j++) for (var i = 0; i < 6; i++) { x.fillStyle = shade(0x4a4e53, 0.84 + r() * 0.3); var rx = (i + (j % 2) * 0.5) * w / 6; x.fillRect(rx, j * 64, w / 6 + 1, 64); x.fillRect(rx - w, j * 64, w / 6 + 1, 64); } for (j = 0; j < 8; j++) { x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, j * 64, w, 4); for (i = 0; i < 6; i++) { x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(((i + (j % 2) * 0.5) * w / 6) % w, j * 64, 2, 64); } } }),
      wet: tex(128, 128, 0.3, 0.3, function (x, w, h) { x.fillStyle = '#e3e6e5'; x.fillRect(0, 0, w, h); x.fillStyle = '#cfd4d3'; x.fillRect(0, 0, w, 2); x.fillRect(0, 0, 2, h); }),
      grass: tex(512, 512, 5, 5, function (x, w, h, r) { x.fillStyle = '#8fa36c'; x.fillRect(0, 0, w, h); for (var i = 0; i < 9000; i++) { x.fillStyle = shade(0x8fa36c, 0.8 + r() * 0.42); x.fillRect(r() * w, r() * h, 1.6, 4); } }),
      gravel: tex(256, 256, 1, 1, function (x, w, h, r) { x.fillStyle = '#b9b5ac'; x.fillRect(0, 0, w, h); for (var i = 0; i < 1600; i++) { x.fillStyle = shade(0xb9b5ac, 0.78 + r() * 0.4); x.beginPath(); x.arc(r() * w, r() * h, 1.5 + r() * 3, 0, 7); x.fill(); } })
    };
    var DEF = { floor: [T.floor, 0.55], cab: [T.cab, 0.6], leaf: [T.leaf, 0.55], stair: [T.stair, 0.55], tatami: [T.tatami, 0.95], tile: [T.tile, 0.7], main: [T.main, 0.9], accent: [T.accent, 0.85], roof: [T.roof, 0.8], wet: [T.wet, 0.4], gravel: [T.gravel, 1],
      wall: [0xf6f3ec, 0.95], ceil: [0xf4f2ec, 1], found: [0xa3a4a2, 0.95], white: [0xf7f7f5, 0.45], frame: [0xe9ebec, 0.4], steel: [0xb9c0c5, 0.3], dark: [0x23272b, 0.4], door: [0x4a3526, 0.5], cap: [0x3b444c, 0.9], balc: [0xb9bdbe, 0.8], gut: [0xf3f1ea, 0.5],
      sofa: [0x7d8b93, 0.95], cushion: [0xd7a35f, 0.95], rug: [0xd9d2c4, 1], sheet: [0xf2efe8, 0.95], duvet: [0x9fb2bf, 0.95], chair: [0x8f6b47, 0.6], green: [0x5d8a4e, 0.9], pot: [0xe5e0d6, 0.7], water: [0xa8d4e6, 0.1], cloth: [0xe9e2d2, 1], black: [0x15181b, 0.25], cloth2: [0x6e7f8d, 1] };
    var mats = { 0: {}, 1: {}, 2: {} };
    function mat(fl, key) {
      var m = mats[fl][key]; if (m) return m; var d = DEF[key];
      m = new THREE.MeshStandardMaterial({ roughness: d[1], metalness: key === 'steel' ? 0.5 : 0, map: typeof d[0] === 'number' ? null : d[0], color: typeof d[0] === 'number' ? new THREE.Color(d[0]).convertSRGBToLinear() : 0xffffff });
      m.clippingPlanes = clip;
      if (fl && key !== 'cap') heatify(m, fl);
      mats[fl][key] = m; return m;
    }
    function heatify(m, fl) {
      m.onBeforeCompile = function (s) {
        Object.assign(s.uniforms, self.U[fl]);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHW; varying vec3 vHN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHW=(modelMatrix*vec4(position,1.0)).xyz; vHN=normalize(mat3(modelMatrix)*normal);');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL + 'varying vec3 vHW; varying vec3 vHN;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif(uHeat>0.0){ vec2 v=volAt(vHW-uOff+vHN*0.1); float lum=dot(gl_FragColor.rgb,vec3(0.3,0.5,0.2)); gl_FragColor.rgb=mix(gl_FragColor.rgb, heatCol(v.x)*(0.62+0.46*lum), uHeat*smoothstep(0.45,0.55,v.y)); }');
      };
      m.customProgramCacheKey = function () { return 'heat'; };
    }
    var glassMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x9cc3d6).convertSRGBToLinear(), transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: clip });

    // ---- 部材を積む
    var bt = {};
    function B(fl, lv, m) { var k = fl + '|' + lv + '|' + m; return bt[k] || (bt[k] = new Batch()); }
    function add(fl, m, x1, y1, x2, y2, z1, z2, o) { // 腰高で上下に分ける
      o = o || {}; if (x2 - x1 < 1e-4 || y2 - y1 < 1e-4 || z2 - z1 < 1e-4) return;
      if (!o.nocap) self.boxes.push([fl, x1, y1, x2, y2, z1, z2, m]);
      if (o.lv) { B(fl, o.lv, m).box(x1, y1, z1, x2, y2, z2); return; }
      if (z1 < CUT) B(fl, 'low', m).box(x1, y1, z1, x2, y2, Math.min(z2, CUT)); if (z2 > CUT) B(fl, 'high', m).box(x1, y1, Math.max(z1, CUT), x2, y2, z2);
      if (o.cap !== false && z1 < CUT && z2 > CUT) B(fl, 'cap', 'cap').box(x1, y1, CUT, x2, y2, CUT + 0.012);
    }
    function sub(fl, lv) { var k = fl + lv; if (!G.sub[k]) { G.sub[k] = new THREE.Group(); G.f[fl].add(G.sub[k]); } return G.sub[k]; }
    function put(fl, lv, m, geo, x, z, y, ry) { var o = new THREE.Mesh(geo, mat(fl, m)); o.position.set(wX(x), z, wZ(y)); if (ry) o.rotation.y = ry; o.castShadow = o.receiveShadow = true; sub(fl, lv).add(o); return o; }

    // ---- 壁
    function accent(s) { var hz = s.y1 === s.y2, m = (s.y1 + s.y2) / 2; return hz ? Math.abs(s.y1 - 6.825) < 0.01 || (s.fl === 2 && Math.abs(s.y1 - 6.37) < 0.01 && s.x1 > 5) : (Math.abs(s.x1 - 5.46) < 0.01 && m > 5) || (Math.abs(s.x1 - 1.82) < 0.01 && m > 6.3) || (Math.abs(s.x1 - 9.1) < 0.01 && s.balc); }
    function wall(s, h, ext) {
      var hz = Math.abs(s.y1 - s.y2) < 1e-6, a = hz ? s.x1 : s.y1, b = hz ? s.x2 : s.y2, c = hz ? s.y1 : s.x1, z0 = s.z0 || 0, mid = (a + b) / 2, layers;
      if (ext) {
        var before = H.zoneAt(s.fl, hz ? mid : c - 0.2, hz ? c - 0.2 : mid) >= 0, after = H.zoneAt(s.fl, hz ? mid : c + 0.2, hz ? c + 0.2 : mid) >= 0, o = accent(s) ? 'accent' : 'main';
        layers = (before || after) ? [[after ? -0.08 : 0, after ? 0 : 0.08, o, 0.079], [after ? 0 : -0.08, after ? 0.08 : 0, 'wall', 0]] : [[-0.08, 0.08, o, 0.079]];
      } else layers = [[-0.055, 0.055, 'wall', 0.054]];
      var ops = H.openings.filter(function (o) { if (o.fl !== s.fl || (Math.abs(o.y1 - o.y2) < 1e-6) !== hz) return false; return Math.abs((hz ? o.y1 : o.x1) - c) < 0.01 && (hz ? o.x1 : o.y1) >= a - 0.01 && (hz ? o.x2 : o.y2) <= b + 0.01; }).map(function (o) { return { a: hz ? o.x1 : o.y1, b: hz ? o.x2 : o.y2, o: o }; });
      if (s.slot) ops.push({ a: s.slot[0], b: s.slot[1], o: { kind: 'slot', sill: s.slot[2], top: s.slot[3] } });
      ops.sort(function (p, q) { return p.a - q.a; });
      function piece(p, q, z1, z2, l, opt) { if (hz) add(s.fl, l[2], p, c + l[0], q, c + l[1], z1, z2, opt); else add(s.fl, l[2], c + l[0], p, c + l[1], q, z1, z2, opt); }
      layers.forEach(function (l) {
        var cur = a - l[3];
        ops.forEach(function (op) { var top = Math.min(op.o.top, h); piece(cur, op.a, z0, h, l); if (op.o.sill > 0.02) piece(op.a, op.b, z0, op.o.sill, l); if (top < h) piece(op.a, op.b, top, h, l); cur = op.b; });
        piece(cur, b + l[3], z0, h, l);
      });
      ops.forEach(function (op) { if (op.o.kind === 'win') win(op.o, hz, c, op.a, op.b); else if (op.o.kind === 'closet') { [[op.a, (op.a + op.b) / 2 - 0.004], [(op.a + op.b) / 2 + 0.004, op.b]].forEach(function (q) { if (hz) add(s.fl, 'leaf', q[0], c - 0.02, q[1], c + 0.05, 0, op.o.top, { nocap: 1 }); else add(s.fl, 'leaf', c - 0.02, q[0], c + 0.05, q[1], 0, op.o.top, { nocap: 1 }); }); } else if (op.o.kind !== 'open' && op.o.kind !== 'slot') { door(op.o, hz, c, op.a, op.b); jamb(s.fl, hz, c, op.a, op.b, op.o.top); } });
    }
    function jamb(fl, hz, c, a, b, top) { var t = 0.066, w = 0.025; [[a - 0.001, a + w], [b - w, b + 0.001]].forEach(function (q) { if (hz) add(fl, 'leaf', q[0], c - t, q[1], c + t, 0, top, { nocap: 1, cap: false }); else add(fl, 'leaf', c - t, q[0], c + t, q[1], 0, top, { nocap: 1, cap: false }); }); if (hz) add(fl, 'leaf', a, c - t, b, c + t, top - w, top, { nocap: 1 }); else add(fl, 'leaf', c - t, a, c + t, b, top - w, top, { nocap: 1 }); }
    function win(o, hz, c, a, b) {
      var out = (o.ori === 'N' || o.ori === 'W') ? -1 : 1, f = 0.045, z1 = o.sill, z2 = o.top, k0 = c + out * 0.01 - 0.045, k1 = c + out * 0.01 + 0.055;
      function fr(p, q, u1, u2, k) { var p0 = k ? c - 0.02 : k0, p1 = k ? c + 0.025 : k1; if (hz) add(o.fl, 'frame', p, p0, q, p1, u1, u2, { nocap: 1, cap: false }); else add(o.fl, 'frame', p0, p, p1, q, u1, u2, { nocap: 1, cap: false }); }
      fr(a, a + f, z1, z2); fr(b - f, b, z1, z2); fr(a, b, z1, z1 + f); fr(a, b, z2 - f, z2);
      if (/上下/.test(o.type)) fr(a, b, (z1 + z2) / 2 - 0.025, (z1 + z2) / 2 + 0.025, 1); else if (/引違|掃き/.test(o.type)) fr((a + b) / 2 - 0.03, (a + b) / 2 + 0.03, z1, z2, 1);
      if (/ルーバー/.test(o.type)) for (var i = 1; i < 9; i++) fr(a + f, b - f, z1 + (z2 - z1) * i / 9 - 0.006, z1 + (z2 - z1) * i / 9 + 0.006, 1);
      // 額縁（室内側）とカーテン
      if (hz) add(o.fl, 'leaf', a - 0.02, c - out * 0.08 - 0.02, b + 0.02, c - out * 0.08 + 0.02, z1 - 0.025, z1, { nocap: 1, cap: false }); else add(o.fl, 'leaf', c - out * 0.08 - 0.02, a - 0.02, c - out * 0.08 + 0.02, b + 0.02, z1 - 0.025, z1, { nocap: 1, cap: false });
      function cur(p, q, u1, u2, dd) { var e = c - out * (0.13 + (dd || 0)); if (hz) add(o.fl, 'cloth', p, e - 0.02, q, e + 0.02, u1, u2, { nocap: 1, cap: false }); else add(o.fl, 'cloth', e - 0.02, p, e + 0.02, q, u1, u2, { nocap: 1, cap: false }); }
      if (o.blind === 'curtain') { var cw = Math.min(0.26, (b - a) * 0.2), zb = z1 < 0.5 ? 0.03 : z1 - 0.12; for (var n = 0; n < 4; n++) { cur(a - 0.08 + n * cw / 4, a - 0.08 + (n + 0.8) * cw / 4, zb, z2 + 0.1, n % 2 * 0.02); cur(b + 0.08 - (n + 0.8) * cw / 4, b + 0.08 - n * cw / 4, zb, z2 + 0.1, n % 2 * 0.02); } }
      else if (o.blind) cur(a, b, z2 - 0.14, z2 + 0.03);
      if (/シャッター/.test(o.type)) { if (hz) add(o.fl, 'gut', a - 0.06, c + 0.08, b + 0.06, c + 0.24, z2 + 0.02, z2 + 0.3, { nocap: 1, lv: 'high' }); }
      // ガラス：1窓ごとのメッシュ（上下に分割）
      [['low', z1 + f, Math.min(z2 - f, CUT)], ['high', Math.max(z1 + f, CUT), z2 - f]].forEach(function (g) { if (g[2] - g[1] < 0.02) return; var m = new THREE.Mesh(new THREE.PlaneGeometry(b - a - 2 * f, g[2] - g[1]), glassMat.clone()); m.material.clippingPlanes = clip; m.position.set(wX(hz ? (a + b) / 2 : c), (g[1] + g[2]) / 2, wZ(hz ? c : (a + b) / 2)); if (!hz) m.rotation.y = Math.PI / 2; m.renderOrder = 6; m.userData.zone = o.zone; sub(o.fl, g[0]).add(m); self.glass.push(m); });
    }
    function door(o, hz, c, a, b) {
      var len = b - a, dir = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }, h = o.hinge ? b : a, u = o.hinge ? -1 : 1, piv = new THREE.Group(), leaves = [], ent = o.kind === 'entrance', n = o.id === '1WD4' ? 3 : 1;
      if (o.kind === 'slide') { for (var i = 0; i < n; i++) { var g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(hz ? len / n : 0.03, 1, hz ? 0.03 : len / n), mat(o.fl, 'leaf')); g.position.set(wX(hz ? a + len * (i + 0.5) / n : c), 0, wZ(hz ? c : a + len * (i + 0.5) / n)); m.position.y = 0.5; m.castShadow = m.receiveShadow = true; g.add(m); g.userData = { x0: g.position.x, z0: g.position.z, off: (n - 1 - i) * len / n, lane: (i - (n - 1) / 2) * 0.034 }; g.position[hz ? 'z' : 'x'] += n > 1 ? g.userData.lane : 0; G.f[o.fl].add(g); leaves.push(g); }
        self.doors.push({ o: o, hz: hz, len: len, slide: true, leaves: leaves, n: n, cur: -1, x: (hz ? (a + b) / 2 : c), y: (hz ? c : (a + b) / 2) }); return; }
      var leaf = new THREE.Mesh(new THREE.BoxGeometry(len - 0.05, 1, ent ? 0.05 : 0.035), mat(o.fl, ent ? 'door' : o.id === '1UB' ? 'frame' : 'leaf')); leaf.position.set(len / 2, 0.5, 0); leaf.castShadow = leaf.receiveShadow = true; piv.add(leaf);
      [-1, 1].forEach(function (sd) { var kn = new THREE.Mesh(new THREE.BoxGeometry(ent ? 0.03 : 0.11, ent ? 0.5 : 0.02, 0.04), mat(o.fl, 'steel')); kn.position.set(len - 0.13, 0.98, sd * 0.045); piv.add(kn); });
      if (ent) for (var q = 0; q < 5; q++) { var sq = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.056), mat(o.fl, 'water')); sq.position.set(0.2, 0.55 + q * 0.33, 0); piv.add(sq); }
      piv.position.set(wX(hz ? h : c), 0, wZ(hz ? c : h));
      var th0 = hz ? (u > 0 ? 0 : Math.PI) : (u > 0 ? -Math.PI / 2 : Math.PI / 2), v = dir[o.swing] || [0, 1], th1 = Math.atan2(-v[1], v[0]), df = Math.atan2(Math.sin(th1 - th0), Math.cos(th1 - th0));
      G.f[o.fl].add(piv); self.doors.push({ o: o, hz: hz, len: len, piv: piv, leaf: leaf, th0: th0, df: df * 0.96, cur: -1, ent: ent, x: hz ? (a + b) / 2 : c, y: hz ? c : (a + b) / 2 });
    }
    // open(d) → 0..1 の目標。戻り値：動いたか
    self.updateDoors = function (open, cut, a) {
      var moved = false;
      self.doors.forEach(function (d) {
        var t = open(d), c = d.cur < 0 ? t : d.cur + (t - d.cur) * a; if (Math.abs(t - c) < 0.004) c = t; var h = Math.min(cut ? CUT : 9, d.o.top - 0.03); if (c === d.cur && h === d.h) return; d.cur = c; d.h = h; moved = true;
        if (d.slide) d.leaves.forEach(function (g) { var sh = d.n > 1 ? g.userData.off * c : d.len * 0.94 * c * (d.o.slideTo ? 1 : -1); g.position[d.hz ? 'x' : 'z'] = g.userData[d.hz ? 'x0' : 'z0'] + sh; if (d.n === 1) g.position[d.hz ? 'z' : 'x'] = g.userData[d.hz ? 'z0' : 'x0'] + 0.075 * Math.min(1, c * 8); g.children[0].scale.y = h; g.children[0].position.y = h / 2; });
        else { d.piv.rotation.y = d.th0 + d.df * c; d.leaf.scale.y = h; d.leaf.position.y = h / 2; for (var i = 1; i < d.piv.children.length; i++) d.piv.children[i].visible = d.piv.children[i].position.y < h - 0.03; }
      });
      return moved;
    };

    M.buildNet(); // 窓の向き・室の割り当て
    [1, 2].forEach(function (fl) {
      H.walls(fl).forEach(function (s) {
        var h = s.ext ? (fl === 1 ? H.fl2 - 0.25 : H.eave) : (fl === 1 ? 2.7 : 2.4); H.lowWalls.forEach(function (l) { if (fl === 1 && l.x1 === +s.x1.toFixed(4) && l.y1 === +s.y1.toFixed(4) && Math.abs(l.x2 - s.x2) < 0.01 && Math.abs(l.y2 - s.y2) < 0.01) h = l.h; });
        if (s.ext && fl === 1 && Math.abs(s.x1 - 1.82) < 0.01 && Math.abs(s.x2 - 1.82) < 0.01 && s.y2 > 6.4 && s.y1 < 6.3) { wall({ fl: 1, x1: s.x1, y1: s.y1, x2: s.x1, y2: 6.37 }, h, true); wall({ fl: 1, x1: s.x1, y1: 6.37, x2: s.x1, y2: s.y2 }, h, true); return; }
        wall(s, h, s.ext);
      });
      H.extraWalls.forEach(function (e) { if (e.fl === fl) wall(e, e.h, e.ext); });
      // 床と天井
      H.zones.forEach(function (z) {
        if (z.fl !== fl) return; var m = z.id === 'wa' ? 'tatami' : /bath|senmen|wc/.test(z.id) ? 'wet' : 'floor';
        z.rects.forEach(function (r, ri) {
          if (!(z.id === 'hall2' && ri === 0)) add(fl, m, r[0], r[1], r[2], r[3], fl === 1 ? -0.12 : -0.25, 0, { lv: 'low' });
          if (!(z.id === 'hall1' && ri > 1)) add(fl, 'ceil', r[0], r[1], r[2], r[3], z.ch, fl === 1 ? 2.7 : z.ch + 0.06, { lv: 'ceil' });
        });
      });
      if (fl === 2) H.walls(2).forEach(function (s) { if (!s.ext) return; var hz = s.y1 === s.y2, t = 0.0795, m = accent(s) ? 'accent' : 'main'; if (hz) add(2, m, s.x1 - t, s.y1 - t, s.x2 + t, s.y1 + t, -0.25, 0, { lv: 'low' }); else add(2, m, s.x1 - t, s.y1 - t, s.x1 + t, s.y2 + t, -0.25, 0, { lv: 'low' }); });
    });
    // 基礎・玄関・ポーチ・バルコニー
    H.walls(1).concat([{ x1: 0, y1: 5.46, x2: 0, y2: 6.37, ext: true }]).forEach(function (s) { if (!s.ext) return; var hz = s.y1 === s.y2, t = 0.072; if (hz) add(1, 'found', s.x1 - t, s.y1 - t, s.x2 + t, s.y1 + t, -H.gl, -0.002, { lv: 'low' }); else add(1, 'found', s.x1 - t, s.y1 - t, s.x1 + t, s.y2 + t, -H.gl, -0.002, { lv: 'low' }); });
    add(1, 'tile', 0.08, 4.12, 1.74, 5.46, 0, 0.006, { lv: 'low', nocap: 1 }); add(1, 'leaf', 0.08, 4.04, 1.76, 4.14, 0, 0.05, { lv: 'low', nocap: 1 });
    add(1, 'tile', 0.07, 5.5, 1.74, 6.43, -H.gl, -0.05, { lv: 'low' }); add(1, 'tile', 0.07, 6.43, 1.74, 6.75, -H.gl, -0.22, { lv: 'low' }); add(1, 'tile', 0.07, 6.75, 1.74, 7.07, -H.gl, -0.4, { lv: 'low' });
    add(1, 'main', -0.08, 6.29, 1.74, 6.45, 2.32, 2.7, {}); // ポーチの梁
    add(1, 'ceil', 0.08, 5.54, 1.74, 6.29, 2.62, 2.7, { lv: 'high', nocap: 1 });
    add(2, 'balc', 5.54, 5.085, 9.02, 6.29, -0.25, -0.02, { lv: 'low' }); add(2, 'accent', 5.38, 6.291, 9.18, 6.449, -0.25, 0, { lv: 'low' }); add(2, 'accent', 9.021, 5.0, 9.179, 6.37, -0.25, 0, { lv: 'low' });
    add(2, 'frame', 5.4, 6.27, 9.2, 6.47, 1.15, 1.19, { lv: 'low', nocap: 1 }); add(2, 'frame', 9.0, 5.09, 9.2, 6.47, 1.15, 1.19, { lv: 'low', nocap: 1 });
    add(2, 'dark', 1.9, 6.45, 2.65, 6.745, 0, CUT, { lv: 'low', nocap: 1 });
    H.outside.poles.forEach(function (px) { add(2, 'steel', px - 0.02, 5.09, px + 0.02, 5.65, 1.78, 1.82, { lv: 'high', nocap: 1 }); });

    // 階段（踏板＋蹴込み、手すり）
    (function () {
      var P = bt['1|stair|stair'] = new Batch();
      H.treads.forEach(function (t, i) {
        var z = H.riser * (i + 1), zb = Math.max(0, z - (i < 5 ? 9 : 0.42)), ar = 0; for (var q = 0; q < t.length; q++) { var n = t[(q + 1) % t.length]; ar += t[q][0] * n[1] - n[0] * t[q][1]; } var p = ar > 0 ? t.slice().reverse() : t, up = [0, 1, 0], V = function (v, h) { return [wX(v[0]), h, wZ(v[1])]; };
        for (q = 1; q < p.length - 1; q++) { P.tri(V(p[0], z), V(p[q], z), V(p[q + 1], z), up, [p[0], p[q], p[q + 1]]); P.tri(V(p[0], zb), V(p[q + 1], zb), V(p[q], zb), [0, -1, 0], [p[0], p[q + 1], p[q]]); }
        for (q = 0; q < p.length; q++) { var a = p[q], b = p[(q + 1) % p.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.sqrt(dx * dx + dy * dy); P.quad(V(a, zb), V(b, zb), V(b, z), V(a, z), [-dy / l, 0, dx / l], [[0, zb], [l, zb], [l, z], [0, z]]); }
      });
      var rail = [[1.0, 1.82, 0.9], [1.0, 0.89, 0.9 + H.riser * 4.3], [1.0, 0.1, 0.9 + H.riser * 7], [2.64, 0.1, 0.9 + H.riser * 8.6], [2.64, 0.89, 0.9 + H.riser * 10.6], [2.64, 1.82, 0.9 + H.fl2]];
      var pts = rail.map(function (r) { return new THREE.Vector3(wX(r[0]), r[2], wZ(r[1])); }), cv = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.05), rm = new THREE.Mesh(new THREE.TubeGeometry(cv, 80, 0.018, 8), mat(1, 'chair')); rm.castShadow = true; sub(1, 'rail').add(rm);
      add(2, 'chair', 0.93, 1.76, 1.88, 1.88, 1.0, 1.03, { lv: 'low', nocap: 1 }); add(2, 'chair', 1.76, 0.85, 1.88, 1.88, 1.0, 1.03, { lv: 'low', nocap: 1 });
    })();

    // ---- 設備・造作
    var cyl = function (r1, r2, h, n) { return new THREE.CylinderGeometry(r1, r2, h, n || 24); };
    H.fixtures.forEach(function (f) {
      var b = f.b, fl = f.fl, L = { nocap: 1, cap: false }, low = { lv: 'low', nocap: 1 };
      if (f.t === 'box') { add(fl, f.m, b[0], b[1], b[2], b[3], b[4], b[5], { nocap: 1, cap: true }); if (b[2] - b[0] > b[3] - b[1]) for (var x = b[0] + 0.45; x < b[2] - 0.1; x += 0.45) add(fl, 'leaf', x, b[3], x + 0.008, b[3] + 0.004, b[4] + 0.05, b[5] - 0.05, L); else for (var y = b[1] + 0.45; y < b[3] - 0.1; y += 0.45) { var e = b[0] < 1 || (b[0] > 2.7 && b[0] < 5) ? b[2] : b[0]; add(fl, 'leaf', e - 0.003, y, e + 0.003, y + 0.008, b[4] + 0.05, b[5] - 0.05, L); } }
      else if (f.t === 'toilet') { add(fl, 'white', f.x - 0.2, f.y - 0.42, f.x + 0.2, f.y - 0.2, 0, 0.8, low); var s = put(fl, 'low', 'white', cyl(0.19, 0.14, 0.4), f.x, 0.2, f.y + 0.1); s.scale.z = 1.35; var ld = put(fl, 'low', 'frame', cyl(0.2, 0.2, 0.03), f.x, 0.415, f.y + 0.09); ld.scale.z = 1.35; }
      else if (f.t === 'vanity') { add(fl, 'cab', b[0], b[1], b[2], b[3], 0, 0.72, low); add(fl, 'white', b[0], b[1], b[2], b[3], 0.72, 0.8, low); var bo = put(fl, 'low', 'steel', cyl(0.2, 0.16, 0.012), (b[0] + b[2]) / 2, 0.803, b[1] + 0.29); bo.scale.x = 1.25; add(fl, 'steel', b[0] + 0.03, 0.09, b[2] - 0.03, 0.12, 1.0, 1.85, { lv: 'high', nocap: 1 }); add(fl, 'frame', b[0], 0.08, b[2], 0.2, 0.86, 1.0, low); }
      else if (f.t === 'washer') { add(fl, 'white', b[0], b[1], b[2], b[3], 0, 1.0, low); var dr = put(fl, 'low', 'dark', cyl(0.19, 0.19, 0.01), (b[0] + b[2]) / 2, 1.003, (b[1] + b[3]) / 2); dr.receiveShadow = false; }
      else if (f.t === 'tub') { var sh = new THREE.Shape(), rr = function (s2, x1, y1, x2, y2, r) { s2.moveTo(x1 + r, y1); s2.lineTo(x2 - r, y1); s2.quadraticCurveTo(x2, y1, x2, y1 + r); s2.lineTo(x2, y2 - r); s2.quadraticCurveTo(x2, y2, x2 - r, y2); s2.lineTo(x1 + r, y2); s2.quadraticCurveTo(x1, y2, x1, y2 - r); s2.lineTo(x1, y1 + r); s2.quadraticCurveTo(x1, y1, x1 + r, y1); }; var w = b[2] - b[0], dd = b[3] - b[1]; rr(sh, 0, 0, w, dd, 0.03); var ho = new THREE.Path(); rr(ho, 0.09, 0.08, w - 0.09, dd - 0.08, 0.2); sh.holes.push(ho); var tg = new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false }); tg.rotateX(Math.PI / 2); put(fl, 'low', 'white', tg, b[0], 0.5, b[1]); add(fl, 'water', b[0] + 0.09, b[1] + 0.08, b[2] - 0.09, b[3] - 0.08, 0.05, 0.4, low); add(fl, 'steel', 8.8, 1.2, 9.0, 1.5, 0.6, 0.63, low); }
      else if (f.t === 'kitchen') { add(fl, 'cab', b[0], b[1], b[2], b[3], 0.08, 0.82, low); add(fl, 'white', b[0] - 0.02, b[1] - 0.02, b[2], b[3], 0.82, 0.86, low); var k = f.sink; add(fl, 'steel', k[0], k[1], k[2], k[3], 0.86, 0.866, low); add(fl, 'dark', k[0] + 0.04, k[1] + 0.04, k[2] - 0.04, k[3] - 0.08, 0.866, 0.867, low); add(fl, 'steel', k[0] + 0.12, k[3] - 0.06, k[0] + 0.15, k[3] - 0.03, 0.86, 1.12, low); add(fl, 'steel', k[0] + 0.12, k[3] - 0.28, k[0] + 0.15, k[3] - 0.03, 1.1, 1.13, low); k = f.ih; add(fl, 'black', k[0], k[1], k[2], k[3], 0.86, 0.868, low); [[0.16, 0.17], [0.44, 0.17]].forEach(function (q) { var rg = put(fl, 'low', 'steel', new THREE.TorusGeometry(0.09, 0.004, 6, 32), k[0] + q[0], 0.871, k[1] + q[1]); rg.rotation.x = Math.PI / 2; }); add(fl, 'leaf', 6.36, 3.98, 8.1, 4.14, 1.1, 1.13, low); }
      else if (f.t === 'hood') { add(fl, 'steel', b[0], b[1], b[2], b[3], 1.75, 1.82, { lv: 'high', nocap: 1 }); add(fl, 'steel', b[0] + 0.2, b[1] + 0.12, b[2] - 0.2, b[3], 1.82, 2.5, { lv: 'high', nocap: 1 }); }
      else if (f.t === 'fridge') { add(fl, 'steel', b[0], b[1], b[2], b[3], 0.02, 1.8, { nocap: 1 }); add(fl, 'dark', b[0], b[3], b[2], b[3] + 0.003, 0.62, 0.635, L); add(fl, 'dark', (b[0] + b[2]) / 2 - 0.004, b[3], (b[0] + b[2]) / 2 + 0.004, b[3] + 0.003, 0.64, 1.78, L); }
      else if (f.t === 'tokonoma') { add(fl, 'chair', b[0], b[1], b[2], b[3], 0, 0.1, low); var vs = put(fl, 'low', 'pot', cyl(0.05, 0.08, 0.26), 2.55, 0.23, 0.45); vs.castShadow = true; var br = put(fl, 'low', 'green', new THREE.IcosahedronGeometry(0.13, 1), 2.55, 0.48, 0.45); br.scale.y = 1.2; }
      else if (f.t === 'slit') for (var q2 = 0; q2 < 7; q2++) add(fl, 'chair', b[0], b[1] + 0.03 + q2 * 0.095, b[2], b[1] + 0.06 + q2 * 0.095, 0, b[5], { nocap: 1 });
      else if (f.t === 'desk') { add(fl, 'cab', b[0], b[1], b[2], b[3], 0.69, 0.73, low); [[b[1], b[1] + 0.03], [b[3] - 0.03, b[3]]].forEach(function (q) { add(fl, 'cab', b[0], q[0], b[2], q[1], 0, 0.69, low); }); add(fl, 'black', (b[0] + b[2]) / 2 - 0.02, (b[1] + b[3]) / 2 - 0.25, (b[0] + b[2]) / 2 + 0.01, (b[1] + b[3]) / 2 + 0.25, 0.82, 1.14, { lv: 'furn', nocap: 1 }); }
      else if (f.t === 'hanger') { add(fl, 'cab', b[0], b[1], b[2], b[3], 1.88, 1.92, { lv: 'high', nocap: 1 }); add(fl, 'cab', b[0] + 0.05, b[1], b[2], b[3], 0.85, 0.89, low); for (var c2 = 0; c2 < 12; c2++) add(fl, ['cloth2', 'cloth', 'sofa', 'cushion'][c2 % 4], b[0] + 0.12, b[1] + 0.12 + c2 * 0.125, b[2] - 0.1, b[1] + 0.17 + c2 * 0.125, 0.95, 1.75, { lv: 'furn', nocap: 1 }); }
    });

    // ---- 家具（仮置き）
    H.furniture.forEach(function (f) {
      var b = f.b, fl = f.fl, o = { lv: 'furn', nocap: 1 }, A = function (m, x1, y1, x2, y2, z1, z2) { add(fl, m, x1, y1, x2, y2, z1, z2, o); };
      if (f.t === 'sofa') { if (f.face === 'W') { var A0 = A, sx = b[0] + b[2]; A = function (m, x1, y1, x2, y2, z1, z2) { A0(m, sx - x2, y1, sx - x1, y2, z1, z2); }; } A('sofa', b[0], b[1], b[2], b[3], 0.08, 0.4); A('sofa', b[0], b[1], b[0] + 0.2, b[3], 0.4, 0.8); A('sofa', b[0], b[1], b[2], b[1] + 0.16, 0.4, 0.58); A('sofa', b[0], b[3] - 0.16, b[2], b[3], 0.4, 0.58); A('cloth2', b[0] + 0.2, b[1] + 0.18, b[2] + 0.02, (b[1] + b[3]) / 2 - 0.01, 0.4, 0.5); A('cloth2', b[0] + 0.2, (b[1] + b[3]) / 2 + 0.01, b[2] + 0.02, b[3] - 0.18, 0.4, 0.5); A('cushion', b[0] + 0.22, b[1] + 0.22, b[0] + 0.36, b[1] + 0.6, 0.5, 0.82); }
      else if (f.t === 'rug') A('rug', b[0], b[1], b[2], b[3], 0, 0.012);
      else if (f.t === 'lowtable' || f.t === 'zataku' || f.t === 'table') { var h = f.t === 'table' ? 0.72 : 0.36; A('chair', b[0], b[1], b[2], b[3], h - 0.035, h); [[b[0] + 0.05, b[1] + 0.05], [b[2] - 0.1, b[1] + 0.05], [b[0] + 0.05, b[3] - 0.1], [b[2] - 0.1, b[3] - 0.1]].forEach(function (p) { A('chair', p[0], p[1], p[0] + 0.05, p[1] + 0.05, 0, h - 0.035); }); if (f.t === 'zataku') [[4.0, 0.5], [4.0, 1.75]].forEach(function (p) { A('cloth2', p[0], p[1], p[0] + 0.45, p[1] + 0.4, 0, 0.06); }); }
      else if (f.t === 'tv') { A('cab', b[0], b[1], b[2], b[3], 0.05, 0.42); A('black', b[0] + 0.12, b[1] + 0.2, b[0] + 0.16, b[3] - 0.2, 0.5, 1.18); A('dark', b[0] + 0.08, (b[1] + b[3]) / 2 - 0.15, b[0] + 0.22, (b[1] + b[3]) / 2 + 0.15, 0.42, 0.5); }
      else if (f.t === 'chair') { A('chair', b[0], b[1], b[2], b[3], 0.42, 0.45); [[b[0], b[1]], [b[2] - 0.035, b[1]], [b[0], b[3] - 0.035], [b[2] - 0.035, b[3] - 0.035]].forEach(function (p) { A('chair', p[0], p[1], p[0] + 0.035, p[1] + 0.035, 0, 0.42); }); var t = 0.03, k = f.face; if (k === 'S') A('chair', b[0], b[1], b[2], b[1] + t, 0.45, 0.8); if (k === 'N') A('chair', b[0], b[3] - t, b[2], b[3], 0.45, 0.8); if (k === 'E') A('chair', b[0], b[1], b[0] + t, b[3], 0.45, 0.8); if (k === 'W') A('chair', b[2] - t, b[1], b[2], b[3], 0.45, 0.8); }
      else if (f.t === 'bed') { A('chair', b[0], b[1], b[2], b[3], 0.1, 0.26); A('sheet', b[0] + 0.02, b[1] + 0.02, b[2] - 0.02, b[3] - 0.02, 0.26, 0.46); var pl = 0.42, cm = 'sheet', w = f.head === 'E' ? b[3] - b[1] : b[2] - b[0]; if (f.head === 'E') { A('chair', b[2] - 0.04, b[1], b[2], b[3], 0.1, 0.9); A('duvet', b[0] + 0.01, b[1] - 0.01, b[2] - 0.62, b[3] + 0.01, 0.4, 0.53); for (var i = 0; i < 2; i++) A(cm, b[2] - 0.45, b[1] + 0.12 + i * w / 2, b[2] - 0.08, b[1] + w / 2 - 0.1 + i * w / 2, 0.46, 0.57); } else { var n = f.head === 'N'; A('chair', b[0], n ? b[1] : b[3] - 0.04, b[2], n ? b[1] + 0.04 : b[3], 0.1, 0.85); A(n ? 'duvet' : 'cushion', b[0] - 0.01, n ? b[1] + 0.6 : b[1] + 0.01, b[2] + 0.01, n ? b[3] - 0.01 : b[3] - 0.6, 0.4, 0.53); A(cm, b[0] + 0.18, n ? b[1] + 0.08 : b[3] - pl, b[2] - 0.18, n ? b[1] + pl : b[3] - 0.08, 0.46, 0.57); } }
      else if (f.t === 'plant') { put(fl, 'furn', 'pot', cyl(0.14 * f.s, 0.1 * f.s, 0.28 * f.s), f.x, 0.14 * f.s, f.y); var r = rng(f.x * 1000 | 0); for (var g = 0; g < 9; g++) { var lf = put(fl, 'furn', 'green', new THREE.IcosahedronGeometry(0.12 * f.s, 0), f.x + (r() - 0.5) * 0.26 * f.s, (0.42 + r() * 0.62) * f.s, f.y + (r() - 0.5) * 0.26 * f.s, r() * 6); lf.scale.set(0.8, 1.5, 0.8); } }
    });

    // ---- 空調機・吹出口・床暖房の範囲
    self.acs = []; self.diffs = [];
    H.acUnits.forEach(function (u) { var z = H.zones[H.zoneIndex[u.zone]], g = new THREE.Group(), v = u.dir[0] !== 0, bd = new THREE.Mesh(new THREE.BoxGeometry(v ? 0.22 : 0.8, 0.28, v ? 0.8 : 0.22), mat(z.fl, 'white')), lp = new THREE.Mesh(new THREE.BoxGeometry(v ? 0.02 : 0.7, 0.05, v ? 0.7 : 0.02), mat(z.fl, 'dark')); lp.position.set(u.dir[0] * 0.112, -0.09, u.dir[1] * 0.112); g.add(bd); g.add(lp); g.position.set(wX(u.x), 2.12, wZ(u.y)); G.f[z.fl].add(g); self.acs.push(g); });
    H.zones.forEach(function (z) { if (/wc|bath|cl$/.test(z.id) && z.id !== 'fcl') return; var pts = z.id === 'ldk' ? [[3.6, 4.8], [7.3, 5.0], [7.4, 2.95]] : [z.vent || z.label]; pts.forEach(function (p) { var m = new THREE.Mesh(cyl(0.13, 0.13, 0.03), mat(z.fl, 'dark')); m.position.set(wX(p[0]), z.ch - 0.02, wZ(p[1])); G.f[z.fl].add(m); self.diffs.push(m); }); });
    self.fh = new THREE.Group(); G.f[1].add(self.fh);
    H.floorHeat.forEach(function (r) { var pt = []; var n = 0; for (var y = r[1] + 0.06; y < r[3]; y += 0.16, n++) pt.push(new THREE.Vector3(wX(n % 2 ? r[2] - 0.05 : r[0] + 0.05), 0.02, wZ(y)), new THREE.Vector3(wX(n % 2 ? r[0] + 0.05 : r[2] - 0.05), 0.02, wZ(y))); var ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pt), new THREE.LineBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.55, depthWrite: false })); ln.renderOrder = 4; self.fh.add(ln); });

    // ---- 人（在室の目安。色は体感）
    self.people = [];
    [['ldk', 4.8, 4.65, 0.5, 0], ['ldk', 4.8, 5.45, 0.5, 0], ['ldk', 7.16, 4.48, 0.45, 0], ['ldk', 7.7, 2.9, 0, 0], ['r1', 7.55, 2.7, 0.62, 1], ['r1', 7.55, 3.4, 0.62, 1], ['r2', 4.89, 4.2, 0.62, 2], ['r3', 0.61, 5.35, 0.62, 3]].forEach(function (q) {
      var z = H.zones[H.zoneIndex[q[0]]], g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), sit = q[3] > 0 && !q[4]; m.clippingPlanes = clip;
      var bh = sit ? 0.52 : 1.05, bo = new THREE.Mesh(cyl(0.1, 0.17, bh, 20), m), sph = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 10, 0, 6.3, 0, 1.6), m), hd = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 16), m); bo.position.y = bh / 2; sph.position.y = bh - 0.08; sph.scale.y = 0.7; hd.position.y = bh + 0.17; [bo, sph, hd].forEach(function (o) { o.castShadow = true; g.add(o); });
      g.position.set(wX(q[1]), q[3], wZ(q[2])); if (q[4]) { g.scale.set(0.95, 0.95, 0.6); g.rotation.set(q[4] === 1 ? 0 : (q[4] === 2 ? -Math.PI / 2 : Math.PI / 2), 0, q[4] === 1 ? -Math.PI / 2 : 0); g.position.y = 0.6; if (q[4] === 1) { g.scale.set(0.6, 0.95, 0.95); g.position.x = wX(7.35); } else g.position.z = wZ(q[4] === 2 ? 4.7 : 4.7); if (q[4] === 2) g.position.z = wZ(4.75); }
      G.f[z.fl].add(g); self.people.push({ zone: H.zoneIndex[q[0]], id: q[0], fl: z.fl, x: q[1], y: q[2], g: g, m: m, lie: q[4] });
    });

    // ---- まとめてメッシュ化。上部は「見えないが影は落とす」分身も作る
    var ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    Object.keys(bt).forEach(function (k) { var p = k.split('|'), fl = +p[0], g = bt[k].geo(), m = new THREE.Mesh(g, mat(fl, p[2])); m.receiveShadow = true; m.castShadow = p[1] !== 'cap'; sub(fl, p[1]).add(m); if (p[1] === 'high' || p[1] === 'ceil') { var gm = new THREE.Mesh(g, ghost); gm.castShadow = true; gm.renderOrder = -5; sub(fl, 'ghost').add(gm); } });

    // ---- 屋根
    (function () {
      var eY = H.gl + H.fl2 + H.eave, o = H.eaveOut, p = H.pitch, t = 0.13, R = {}; function RB(m) { return R[m] || (R[m] = new Batch()); }
      self.roofs = [[0, 5.46, 0, 6.825], [5.46, 9.1, 0, 5.005]];
      self.roofs.forEach(function (r, bi) {
        var x1 = wX(r[0] - o), x2 = wX(r[1] + (bi ? o : 0.3)), yr = (r[2] + r[3]) / 2, zR = eY + (yr - r[2]) * p; if (bi) x1 = wX(5.46);
        [[r[2] - o, -1], [r[3] + o, 1]].forEach(function (s) {
          var yE = s[0], hE = eY - o * p, L = Math.abs(yr - yE) * Math.sqrt(1 + p * p), n = new THREE.Vector3(0, 1, s[1] * p).normalize(), N = [n.x, n.y, n.z], NN = [0, -n.y, -n.z], a = [x1, hE + t, wZ(yE)], b = [x2, hE + t, wZ(yE)], c = [x2, zR + t, wZ(yr)], d = [x1, zR + t, wZ(yr)], uv = [[x1, L], [x2, L], [x2, 0], [x1, 0]];
          if (s[1] > 0) RB('roof').quad(a, b, c, d, N, uv); else RB('roof').quad(b, a, d, c, N, [uv[1], uv[0], uv[3], uv[2]]);
          var dn = function (q, k) { return [q[0], q[1] - k, q[2]]; };
          if (s[1] > 0) RB('ceil').quad(dn(b, t), dn(a, t), dn(d, t), dn(c, t), NN, uv); else RB('ceil').quad(dn(a, t), dn(b, t), dn(c, t), dn(d, t), NN, uv);
          var fz = [0, 0, s[1]]; if (s[1] > 0) RB('gut').quad(dn(a, 0.17), dn(b, 0.17), b, a, fz, uv); else RB('gut').quad(dn(b, 0.17), dn(a, 0.17), a, b, fz, uv);
          [[a, d, x1, -1], [b, c, x2, 1]].forEach(function (g) { var A1 = g[0], D1 = g[1], q = 0.2, nn = [g[3], 0, 0]; if ((g[3] > 0) === (s[1] > 0)) RB('gut').quad(dn(A1, q), dn(D1, q), D1, A1, nn, uv); else RB('gut').quad(dn(D1, q), dn(A1, q), A1, D1, nn, uv); });
          // 雨樋（軒樋・竪樋）
          var gt = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, x2 - x1, 10), mat(0, 'gut')); gt.rotation.z = Math.PI / 2; gt.position.set((x1 + x2) / 2, hE + 0.02, wZ(yE) + s[1] * 0.055); gt.castShadow = true; G.roof.add(gt);
        });
        RB('dark').quad([x1, zR + t + 0.03, wZ(yr + 0.12)], [x2, zR + t + 0.03, wZ(yr + 0.12)], [x2, zR + t + 0.05, wZ(yr)], [x1, zR + t + 0.05, wZ(yr)], [0, 0.98, 0.2], [[0, 0], [1, 0], [1, 1], [0, 1]]); RB('dark').quad([x2, zR + t + 0.03, wZ(yr - 0.12)], [x1, zR + t + 0.03, wZ(yr - 0.12)], [x1, zR + t + 0.05, wZ(yr)], [x2, zR + t + 0.05, wZ(yr)], [0, 0.98, -0.2], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        [[r[0], -1], [r[1], 1]].forEach(function (g) { if (bi && g[1] < 0) return; var X = wX(g[0]) + g[1] * 0.08, m = !bi && g[1] > 0 ? 'accent' : 'main', A1 = [X, eY - 0.06, wZ(r[2] - 0.08)], B1 = [X, eY - 0.06, wZ(r[3] + 0.08)], C1 = [X, zR, wZ(yr)], uv = [[r[2], eY - H.gl - H.fl2], [r[3], eY - H.gl - H.fl2], [yr, zR - H.gl - H.fl2]]; if (g[1] > 0) RB(m).tri(B1, A1, C1, [1, 0, 0], [uv[1], uv[0], uv[2]]); else RB(m).tri(A1, B1, C1, [-1, 0, 0], uv); });
      });
      Object.keys(R).forEach(function (m) { var o2 = new THREE.Mesh(R[m].geo(), mat(0, m)); o2.castShadow = o2.receiveShadow = true; G.roof.add(o2); });
      var orn = new THREE.Group(); [[0.12, 0.1], [-0.1, -0.12]].forEach(function (q, i) { var to = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.014, 8, 28, 5), mat(0, 'dark')); to.position.set(0, q[1], q[0]); to.rotation.y = Math.PI / 2; to.rotation.x = i * 2; orn.add(to); }); orn.position.set(wX(9.19), eY + 0.75, wZ(2.45)); G.roof.add(orn); // 壁飾り（東立面図）
    })();

    // ---- 外まわり
    (function () {
      function sb(m, x1, y1, x2, y2, z1, z2) { var b = new Batch(); b.box(x1, y1, z1, x2, y2, z2); var o = new THREE.Mesh(b.geo(), mat(0, m)); o.castShadow = o.receiveShadow = true; G.site.add(o); return o; }
      function sm(m, geo, x, z, y) { var o = new THREE.Mesh(geo, mat(0, m)); o.position.set(wX(x), z, wZ(y)); o.castShadow = o.receiveShadow = true; G.site.add(o); return o; }
      var gr = new THREE.Mesh(new THREE.CircleGeometry(46, 64), new THREE.MeshStandardMaterial({ map: T.grass, roughness: 1 })); T.grass.repeat.set(18, 18); gr.rotation.x = -Math.PI / 2; gr.receiveShadow = true; G.site.add(gr);
      sb('gravel', -0.8, -1.3, 9.9, 7.5, 0, 0.02);
      for (var i = 0; i < 5; i++) sb('tile', 0.3, 7.65 + i * 0.75, 1.55, 8.25 + i * 0.75, 0, 0.045);
      var O = H.outside, od = O.outdoor; sb('white', od[0], od[1], od[2], od[3], 0.06, 0.66); var fan = sm('dark', new THREE.TorusGeometry(0.2, 0.012, 8, 32), od[0] + 0.3, 0.36, od[3] + 0.005); var fb = sm('steel', cyl(0.19, 0.19, 0.01), od[0] + 0.3, 0.36, od[3] + 0.002); fb.rotation.x = Math.PI / 2;
      od = O.tank; sb('white', od[0], od[1], od[2], od[3], 0.08, 1.95); sb('found', od[0] - 0.08, od[1] - 0.05, od[2] + 0.08, od[3] + 0.03, 0, 0.08); od = O.heatpump; sb('white', od[0], od[1], od[2], od[3], 0.06, 0.7);
      O.hoods.forEach(function (h) { var z = H.gl + h[2], g = new THREE.CylinderGeometry(0.085, 0.085, 0.1, 16, 1, false, 0, Math.PI), m; if (h[0] === 'N') m = sm('steel', g, h[1], z, -0.09); else if (h[0] === 'W') m = sm('steel', g, -0.09, z, h[1]); else m = sm('steel', g, h[0] === 'E2' ? 5.55 : 9.19, z, h[0] === 'E2' ? 5.4 : h[1]); m.rotation.y = h[0] === 'N' ? Math.PI / 2 : h[0] === 'W' ? Math.PI : 0; G.roof.add(m); });
      // 竪樋
      [[-0.12, -0.12], [9.22, -0.12], [-0.12, 6.42], [9.22, 5.05]].forEach(function (q) { var m = sm('gut', cyl(0.03, 0.03, 6.1, 10), q[0], 3.05, q[1]); G.roof.add(m); });
      // 植栽（イメージ）
      var r = rng(31), leafM = [0x6f9450, 0x5c8246, 0x86a75e].map(function (c) { return new THREE.MeshStandardMaterial({ color: new THREE.Color(c).convertSRGBToLinear(), roughness: 1, flatShading: true }); });
      function tree(x, y, s) { var tk = sm('chair', cyl(0.05 * s, 0.09 * s, 1.7 * s, 8), x, 0.85 * s, y); for (var i2 = 0; i2 < 9; i2++) { var m = new THREE.Mesh(new THREE.IcosahedronGeometry((0.45 + r() * 0.35) * s, 1), leafM[i2 % 3]); m.position.set(wX(x) + (r() - 0.5) * 1.1 * s, (1.7 + r() * 1.3) * s, wZ(y) + (r() - 0.5) * 1.1 * s); m.castShadow = m.receiveShadow = true; G.site.add(m); } }
      tree(-2.6, 8.6, 1.15); tree(12.2, 8.4, 0.95); tree(12.6, -1.6, 1.25); tree(-3.2, -2.2, 1.0);
      for (i = 0; i < 11; i++) { var bs = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26 + r() * 0.12, 1), leafM[i % 3]); bs.position.set(wX(2.4 + i * 0.66), 0.2, wZ(8.1 + r() * 0.2)); bs.castShadow = bs.receiveShadow = true; G.site.add(bs); }
      // 真北
      var nc = document.createElement('canvas'); nc.width = nc.height = 256; var n = nc.getContext('2d'); n.translate(128, 128); n.fillStyle = 'rgba(255,255,255,.92)'; n.beginPath(); n.arc(0, 0, 120, 0, 7); n.fill(); n.fillStyle = '#c8371e'; n.beginPath(); n.moveTo(0, -100); n.lineTo(34, 0); n.lineTo(-34, 0); n.fill(); n.fillStyle = '#6d7880'; n.beginPath(); n.moveTo(0, 60); n.lineTo(34, 0); n.lineTo(-34, 0); n.fill(); n.fillStyle = '#1e2932'; n.font = '700 44px sans-serif'; n.textAlign = 'center'; n.fillText('N', 0, 108);
      var nm = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(nc), transparent: true })); nm.rotation.x = -Math.PI / 2; nm.rotation.z = H.rot * Math.PI / 180; nm.position.set(wX(W) + 1.8, 0.05, wZ(D) - 0.6); G.site.add(nm); self.north = nm;
    })();

    // ---- 温度の面（床からの高さ zh で切った水平面／縦の断面）
    var planeV = 'varying vec3 vP; uniform vec3 uOff; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vP=w.xyz-uOff; gl_Position=projectionMatrix*viewMatrix*w; }';
    function planeMat(fl, slice) { var u = Object.assign({}, self.U[fl], { uZ: { value: 0.1 }, uAl: { value: slice ? 0.86 : 0.94 } }); return new THREE.ShaderMaterial({ uniforms: u, vertexShader: planeV, fragmentShader: GLSL + 'varying vec3 vP; uniform float uZ; uniform float uAl; void main(){ vec3 p=vP;' + (slice ? ' p.y=uZ;' : '') + ' vec2 v=volAt(p); if(v.y<0.5) discard; gl_FragColor=vec4(heatCol(v.x),uAl); }', transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, extensions: { derivatives: true } }); }
    self.slice = {}; self.secMat = {};
    [1, 2].forEach(function (fl) {
      var b = new Batch(); H.zones.forEach(function (z) { if (z.fl === fl) z.rects.forEach(function (r, ri) { if ((z.id === 'hall2' && ri === 0) || (z.id === 'hall1' && ri === 2)) return; if (z.id === 'hall1' && ri === 3) r = [1.82, 0.91, 2.73, 1.82]; b.quad([wX(r[0]), 0, wZ(r[3])], [wX(r[2]), 0, wZ(r[3])], [wX(r[2]), 0, wZ(r[1])], [wX(r[0]), 0, wZ(r[1])], [0, 1, 0], [[0, 0], [0, 0], [0, 0], [0, 0]]); }); });
      var m = new THREE.Mesh(b.geo(), planeMat(fl, true)); m.position.y = 0.014; m.renderOrder = 2; G.f[fl].add(m); self.slice[fl] = m; self.secMat[fl] = planeMat(fl, false);
    });
    // 断面：axis 'y'＝南から見る（東西方向の断面）、'x'＝東から見る
    self.sec = { grp: new THREE.Group(), key: '' }; scene.add(self.sec.grp); self.sec.grp.visible = false;
    var capMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x36414a).convertSRGBToLinear(), side: THREE.DoubleSide, toneMapped: false }), wallCap = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4d5963).convertSRGBToLinear(), side: THREE.DoubleSide, toneMapped: false });
    self.setSection = function (axis, pos) {
      var key = axis + pos.toFixed(3); clip[0].normal.set(axis === 'x' ? -1 : 0, 0, axis === 'y' ? -1 : 0); clip[0].constant = axis === 'x' ? wX(pos) : wZ(pos); if (self.sec.key === key) return; self.sec.key = key;
      var g = self.sec.grp; while (g.children.length) { g.children[0].geometry.dispose(); g.remove(g.children[0]); }
      var ax = axis === 'x', eps = 0.004, C = new Batch(), Cw = new Batch(); function q(b, u1, u2, z1, z2, e) { if (e) { u1 -= 0.004; u2 += 0.004; z1 -= 0.004; z2 += 0.004; } var P = function (u, z) { return ax ? [wX(pos) + e, z, wZ(u)] : [wX(u), z, wZ(pos) + e]; }; b.quad(P(u1, z1), P(u2, z1), P(u2, z2), P(u1, z2), ax ? [1, 0, 0] : [0, 0, 1], [[0, 0], [0, 0], [0, 0], [0, 0]]); }
      self.boxes.forEach(function (b) { var lo = ax ? b[1] : b[2], hi = ax ? b[3] : b[4]; if (pos <= lo || pos >= hi) return; q(/floor|tatami|wet|found|tile|ceil|balc/.test(b[7]) ? C : Cw, ax ? b[2] : b[1], ax ? b[4] : b[3], b[5] + FLY[b[0]], b[6] + FLY[b[0]], eps); });
      H.treads.forEach(function (t, i) { var us = []; for (var k = 0; k < t.length; k++) { var a = t[k], n = t[(k + 1) % t.length], ia = ax ? 0 : 1, iu = ax ? 1 : 0; if ((a[ia] - pos) * (n[ia] - pos) < 0) us.push(a[iu] + (n[iu] - a[iu]) * (pos - a[ia]) / (n[ia] - a[ia])); } if (us.length > 1) { var h = H.riser * (i + 1); q(C, Math.min.apply(0, us), Math.max.apply(0, us), Math.max(0, h - (i < 5 ? 9 : 0.42)) + FLY[1], h + FLY[1], eps); } });
      var eY = H.gl + H.fl2 + H.eave, p = H.pitch, o = H.eaveOut;
      self.roofs.forEach(function (r) {
        var yr = (r[2] + r[3]) / 2, zR = eY + (yr - r[2]) * p;
        if (ax) { if (pos < r[0] - (r[0] ? 0 : o) || pos > r[1] + o) return; [[r[2] - o, eY - o * p, yr, zR], [yr, zR, r[3] + o, eY - o * p]].forEach(function (s) { var X = wX(pos) + eps; C.quad([X, s[1], wZ(s[0])], [X, s[3], wZ(s[2])], [X, s[3] + 0.13, wZ(s[2])], [X, s[1] + 0.13, wZ(s[0])], [1, 0, 0], [[0, 0], [0, 0], [0, 0], [0, 0]]); }); }
        else if (pos > r[2] - o && pos < r[3] + o) { var z = zR - Math.abs(pos - yr) * p; q(C, r[0] - (r[0] ? 0 : o), r[1] + o, z, z + 0.14, eps); }
      });
      if (C.i.length) g.add(new THREE.Mesh(C.geo(), capMat)); if (Cw.i.length) g.add(new THREE.Mesh(Cw.geo(), wallCap));
      [1, 2].forEach(function (fl) { var b = new Batch(); H.zones.forEach(function (z) { if (z.fl !== fl) return; z.rects.forEach(function (r) { if (ax ? (pos <= r[0] || pos >= r[2]) : (pos <= r[1] || pos >= r[3])) return; q(b, ax ? r[1] : r[0], ax ? r[3] : r[2], FLY[fl], FLY[fl] + z.ch, 0); }); }); if (!b.i.length) return; var m = new THREE.Mesh(b.geo(), self.secMat[fl]); m.renderOrder = 3; g.add(m); });
    };
    self.noClip = function () { clip[0].constant = 1e4; };
    self.mat = mat;
    return self;
  };
})();
