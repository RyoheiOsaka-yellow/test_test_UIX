/* 住まいの空調ツイン：3D表示と操作。
   house.js（図面データ）→ 壁・開口・階段・屋根を自動で立ち上げ、model.js の年間計算を時刻ごとに色・気流として重ねる。 */
(function () {
  'use strict';
  var H = window.HOUSE, M = window.MODEL, NZ = M.NZ, $ = function (id) { return document.getElementById(id); };
  var W = H.W, D = H.D, CUT = 1.2, FLY = { 1: H.gl, 2: H.gl + H.fl2 };
  var store = { get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };

  // ------------------------------------------------------------ 状態
  var saved = store.get('houseTwin.v1') || {};
  var S = {
    city: saved.city || 'nerima', t: 20 * 24 + 6.5, playing: false, speed: 10, view: 'open', zh: 0.1, cmp: true, flow: true, heat: true, cut: true, sel: 'ldk', scene: 'coldAM',
    A: Object.assign(M.defaults(), saved.A || {}), B: Object.assign(M.defaults(), { ins: 'g6', win: 'resin', vent: 'hx1', hvac: 'whole' }, saved.B || {}),
    shared: Object.assign({ setC: 26, setH: 21, doors: 'closed', price: 31 }, saved.shared || {})
  };
  var wx = null, RUN = { A: null, B: null }, ST = { A: null, B: null }, days = {};
  function persist() { store.set('houseTwin.v1', { city: S.city, A: S.A, B: S.B, shared: S.shared }); }
  function params(k) { return Object.assign({}, S[k], S.shared); }

  // ------------------------------------------------------------ 色
  var STOPS = [[0, 43, 58, 159], [0.15, 42, 127, 214], [0.3, 43, 196, 216], [0.45, 63, 198, 107], [0.6, 200, 217, 58], [0.72, 247, 208, 44], [0.85, 242, 128, 42], [1, 212, 42, 42]];
  var LUT = new Uint8Array(256 * 3);
  (function () { for (var i = 0; i < 256; i++) { var t = i / 255, k = 0; while (k < STOPS.length - 2 && t > STOPS[k + 1][0]) k++; var a = STOPS[k], b = STOPS[k + 1], f = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))); for (var c = 0; c < 3; c++) LUT[i * 3 + c] = Math.round(a[c + 1] + (b[c + 1] - a[c + 1]) * f); } })();
  var RANGE = { lo: 6, hi: 28 };
  function setRange() { var r = wx.run[Math.floor(S.t) % 8760]; RANGE = r < 13 ? { lo: 6, hi: 28 } : r > 22 ? { lo: 20, hi: 38 } : { lo: 12, hi: 32 }; }
  function lutCss(T) { var i = Math.max(0, Math.min(255, Math.round((Math.floor(T) + 0.5 - RANGE.lo) / (RANGE.hi - RANGE.lo) * 255))); return 'rgb(' + LUT[i * 3] + ',' + LUT[i * 3 + 1] + ',' + LUT[i * 3 + 2] + ')'; }

  // ------------------------------------------------------------ three.js
  var renderer, scene, camera, controls, sunLight, hemi, G = {}, doorObjs = [], acObjs = [], selLine, fhLines;
  var FG = M.fieldGrid(), SC = 5, PW = FG.nx * SC, PH = FG.ny * SC, fields = {}, mask = {};
  function wX(x) { return x - W / 2; } function wZ(y) { return y - D / 2; }

  function Batch() { this.p = []; this.n = []; this.c = []; this.i = []; }
  Batch.prototype.box = function (x1, y1, z1, x2, y2, z2, col) { // x,y は平面座標、z は高さ
    if (x2 - x1 < 1e-4 || y2 - y1 < 1e-4 || z2 - z1 < 1e-4) return;
    var X1 = wX(x1), X2 = wX(x2), Z1 = wZ(y1), Z2 = wZ(y2), c = new THREE.Color(col), self = this;
    function quad(a, b, cc, d, nx, ny, nz) { var s = self.p.length / 3; [a, b, cc, d].forEach(function (v) { self.p.push(v[0], v[1], v[2]); self.n.push(nx, ny, nz); self.c.push(c.r, c.g, c.b); }); self.i.push(s, s + 1, s + 2, s, s + 2, s + 3); }
    quad([X1, z2, Z2], [X2, z2, Z2], [X2, z2, Z1], [X1, z2, Z1], 0, 1, 0);
    quad([X1, z1, Z1], [X2, z1, Z1], [X2, z1, Z2], [X1, z1, Z2], 0, -1, 0);
    quad([X1, z1, Z2], [X2, z1, Z2], [X2, z2, Z2], [X1, z2, Z2], 0, 0, 1);
    quad([X2, z1, Z1], [X1, z1, Z1], [X1, z2, Z1], [X2, z2, Z1], 0, 0, -1);
    quad([X2, z1, Z2], [X2, z1, Z1], [X2, z2, Z1], [X2, z2, Z2], 1, 0, 0);
    quad([X1, z1, Z1], [X1, z1, Z2], [X1, z2, Z2], [X1, z2, Z1], -1, 0, 0);
  };
  Batch.prototype.mesh = function (mat) {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i);
    return new THREE.Mesh(g, mat);
  };

  var COL = { ext: 0xf4f1e9, int: 0xfaf8f3, accent: 0xc3ccd0, found: 0x9b9d9c, slab: 0xe6e1d6, wood: 0xd9c4a1, tatami: 0xb9c58f, tile: 0xb9bbb9, wet: 0xd3dce0, frame: 0xfbfbfb, leaf: 0xc9a77a, entrance: 0x4a3a2c, cap: 0x39424a, stair: 0xcdb58e, roof: 0x2c2e31, ac: 0xffffff };
  var matSolid, matGlass;

  function buildHouse() {
    matSolid = new THREE.MeshLambertMaterial({ vertexColors: true });
    matGlass = new THREE.MeshLambertMaterial({ color: 0x9fc9de, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide });
    var bt = {};
    function B(fl, lvl, glass) { var k = fl + lvl + (glass ? 'g' : 's'); return bt[k] || (bt[k] = new Batch()); }
    function add(fl, x1, y1, x2, y2, z1, z2, col, o) { // 腰高で上下に分けて積む
      o = o || {};
      if (o.whole) { B(fl, o.whole, o.glass).box(x1, y1, z1, x2, y2, z2, col); return; }
      if (z1 < CUT) B(fl, 'low', o.glass).box(x1, y1, z1, x2, y2, Math.min(z2, CUT), col);
      if (z2 > CUT) B(fl, 'high', o.glass).box(x1, y1, Math.max(z1, CUT), x2, y2, z2, col);
      if (o.cap && z1 < CUT && z2 > CUT) B(fl, 'cap').box(x1, y1, CUT, x2, y2, CUT + 0.012, COL.cap);
    }
    function isAccent(s) { // 立面図で横張りサイディングになっている面
      if (!s.ext) return false;
      var hz = s.y1 === s.y2;
      return (hz && Math.abs(s.y1 - 6.825) < 0.01) || (!hz && Math.abs(s.x1 - 5.46) < 0.01 && s.y1 >= 5.0) || (!hz && Math.abs(s.x1 - 1.82) < 0.01 && s.y1 >= 6.3) || (!hz && Math.abs(s.x1 - 2.73) < 0.01 && s.y1 >= 6.3);
    }
    function wall(s, hFull, t, col) {
      var hz = Math.abs(s.y1 - s.y2) < 1e-6, a = hz ? Math.min(s.x1, s.x2) : Math.min(s.y1, s.y2), b = hz ? Math.max(s.x1, s.x2) : Math.max(s.y1, s.y2), c = hz ? s.y1 : s.x1;
      var ops = H.openings.filter(function (o) { if (o.fl !== s.fl) return false; var oh = Math.abs(o.y1 - o.y2) < 1e-6; if (oh !== hz) return false; var oc = hz ? o.y1 : o.x1, oa = hz ? o.x1 : o.y1, ob = hz ? o.x2 : o.y2; return Math.abs(oc - c) < 0.01 && oa >= a - 0.01 && ob <= b + 0.01; })
        .map(function (o) { return { a: hz ? o.x1 : o.y1, b: hz ? o.x2 : o.y2, o: o }; }).sort(function (p, q) { return p.a - q.a; });
      function piece(p, q, z1, z2, cc, opt) { if (hz) add(s.fl, p, c - t / 2, q, c + t / 2, z1, z2, cc, opt); else add(s.fl, c - t / 2, p, c + t / 2, q, z1, z2, cc, opt); }
      var cur = a - t / 2;
      ops.forEach(function (op) {
        var o = op.o, top = Math.min(o.top, hFull);
        piece(cur, op.a, 0, hFull, col, { cap: 1 });
        if (o.sill > 0.02) piece(op.a, op.b, 0, o.sill, col, { cap: 1 });
        if (top < hFull) piece(op.a, op.b, top, hFull, col);
        if (o.kind === 'win') {
          var f = 0.045, tf = t + 0.03;
          function fr(p, q, z1, z2) { if (hz) add(s.fl, p, c - tf / 2, q, c + tf / 2, z1, z2, COL.frame); else add(s.fl, c - tf / 2, p, c + tf / 2, q, z1, z2, COL.frame); }
          fr(op.a, op.a + f, o.sill, top); fr(op.b - f, op.b, o.sill, top); fr(op.a, op.b, o.sill, o.sill + f); fr(op.a, op.b, top - f, top);
          if (op.b - op.a > 1.2 || /上下/.test(o.type)) { if (/上下/.test(o.type)) fr(op.a, op.b, (o.sill + top) / 2 - 0.02, (o.sill + top) / 2 + 0.02); else fr((op.a + op.b) / 2 - 0.025, (op.a + op.b) / 2 + 0.025, o.sill, top); }
          if (hz) add(s.fl, op.a + f, c - 0.012, op.b - f, c + 0.012, o.sill + f, top - f, 0, { glass: 1 }); else add(s.fl, c - 0.012, op.a + f, c + 0.012, op.b - f, o.sill + f, top - f, 0, { glass: 1 });
        } else if (o.kind === 'closet' || o.kind === 'entrance') {
          var lc = o.kind === 'entrance' ? COL.entrance : COL.leaf;
          if (hz) add(s.fl, op.a, c - 0.03, op.b, c + 0.03, 0, top, lc); else add(s.fl, c - 0.03, op.a, c + 0.03, op.b, 0, top, lc);
        } else if (o.kind === 'door' || o.kind === 'slide') doorObjs.push(makeDoor(o, hz, c, op.a, op.b, top));
        cur = op.b;
      });
      piece(cur, b + t / 2, 0, hFull, col, { cap: 1 });
    }
    [1, 2].forEach(function (fl) {
      var extH = fl === 1 ? H.fl2 - 0.25 : H.eave, intH = fl === 1 ? H.fl2 - 0.25 : 2.4;
      H.walls(fl).forEach(function (s) { wall(s, s.ext ? extH : intH, s.ext ? H.tExt : H.tInt, isAccent(s) ? COL.accent : (s.ext ? COL.ext : COL.int)); });
      if (fl === 2) H.walls(2).filter(function (s) { return s.ext; }).forEach(function (s) { var hz = s.y1 === s.y2, t = H.tExt, c = isAccent(s) ? COL.accent : COL.ext; // 2階床の小口を外壁で包む
        if (hz) add(2, s.x1 - t / 2, s.y1 - t / 2, s.x2 + t / 2, s.y1 + t / 2, -0.25, 0, c, { whole: 'low' }); else add(2, s.x1 - t / 2, s.y1 - t / 2, s.x1 + t / 2, s.y2 + t / 2, -0.25, 0, c, { whole: 'low' }); });
      H.extraWalls.filter(function (e) { return e.fl === fl; }).forEach(function (e) { wall({ fl: fl, x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2 }, e.h, e.ext ? H.tExt : H.tInt, e.ext ? COL.accent : COL.int); });
      // 床（仕上げ別）
      H.zones.filter(function (z) { return z.fl === fl; }).forEach(function (z) {
        var col = z.id === 'wa' ? COL.tatami : (z.id === 'bath' || z.id === 'senmen' || z.id === 'wc1' || z.id === 'wc2') ? COL.wet : COL.wood;
        z.rects.forEach(function (r, ri) {
          if (z.id === 'hall2' && ri === 0) return; // 階段の吹き抜け
          add(fl, r[0], r[1], r[2], r[3], fl === 1 ? -0.12 : -0.25, 0, col, { whole: 'low' });
        });
      });
    });
    add(1, 0.08, 3.9, 1.82, 5.46, 0, 0.004, COL.tile, { whole: 'low' });                 // 玄関土間（タイル）
    add(1, 0, 5.46, 1.82, 6.37, -0.2, -0.05, COL.tile, { whole: 'low' });               // ポーチ
    add(1, 0.2, 6.37, 1.62, 6.67, -0.38, -0.22, COL.tile, { whole: 'low' });            // ポーチ階段
    add(1, 0.2, 6.67, 1.62, 6.97, -0.56, -0.4, COL.tile, { whole: 'low' });
    add(1, 0, 6.21, 0.16, 6.37, -0.2, H.fl2 - 0.25, COL.ext, { cap: 1 }); add(2, 5.46 - 0.08, 6.37 - 0.08, 9.1 + 0.08, 6.37 + 0.08, -0.25, 0, COL.accent, { whole: 'low' }); add(2, 9.1 - 0.08, 5.005, 9.1 + 0.08, 6.37, -0.25, 0, COL.accent, { whole: 'low' });                // ポーチ角の柱
    add(2, 5.46, 5.005, 9.1, 6.37, -0.25, -0.02, 0xbfc3c4, { whole: 'low' });           // バルコニー床（防水）
    add(2, 1.82, 6.37, 2.73, 6.825, -0.25, H.eave, COL.accent, { cap: 1 });              // 図面×印の箱
    // 基礎
    H.walls(1).filter(function (s) { return s.ext; }).forEach(function (s) { var hz = s.y1 === s.y2, t = 0.19; if (hz) add(1, s.x1 - t / 2, s.y1 - t / 2, s.x2 + t / 2, s.y1 + t / 2, -H.gl, -0.002, COL.found, { whole: 'low' }); else add(1, s.x1 - t / 2, s.y1 - t / 2, s.x1 + t / 2, s.y2 + t / 2, -H.gl, -0.002, COL.found, { whole: 'low' }); });
    // 階段（15段上がり。回り部分は矩形で近似）
    var rise = H.fl2 / 15, tr = [[0.91, 1.62, 1.82, 1.82], [0.91, 1.42, 1.82, 1.62], [0.91, 1.22, 1.82, 1.42], [0.91, 1.02, 1.82, 1.22], [0.91, 0.82, 1.82, 1.02], [0.91, 0.41, 1.82, 0.82], [0.91, 0, 1.365, 0.41], [1.365, 0, 1.82, 0.41], [1.82, 0, 2.275, 0.41], [2.275, 0, 2.73, 0.41], [1.82, 0.41, 2.73, 0.82], [1.82, 0.82, 2.73, 1.15], [1.82, 1.15, 2.73, 1.48], [1.82, 1.48, 2.73, 1.82]];
    tr.forEach(function (r, i) { var h = rise * (i + 1); add(1, r[0] + 0.06, r[1], r[2] - 0.06, r[3], h - (i < 5 ? h : rise * 1.2), h, COL.stair); });
    // 造作・設備
    H.fixtures.forEach(function (f) {
      if (f.t === 'box') add(f.fl, f.b[0], f.b[1], f.b[2], f.b[3], f.b[4], f.b[5], f.c, f.b[5] > 1.3 && f.b[4] < 1 ? null : { whole: f.b[4] >= CUT ? 'high' : 'low' });
      else if (f.t === 'tub') { var b = f.b; add(f.fl, b[0], b[1], b[2], b[3], 0, 0.5, 0xf5f6f6, { whole: 'low' }); add(f.fl, b[0] + 0.08, b[1] + 0.08, b[2] - 0.08, b[3] - 0.08, 0.5, 0.505, 0xa9d3e6, { whole: 'low' }); }
      else if (f.t === 'toilet') { add(f.fl, f.x - 0.19, f.y - 0.42, f.x + 0.19, f.y - 0.22, 0, 0.78, 0xf6f6f4, { whole: 'low' }); add(f.fl, f.x - 0.18, f.y - 0.22, f.x + 0.18, f.y + 0.3, 0, 0.4, 0xf6f6f4, { whole: 'low' }); }
    });
    // 畳の目地
    [[2.73, 0.91, 5.46, 0.915], [2.73, 1.82, 5.46, 1.825], [3.64, 0, 3.645, 0.91], [4.55, 0.91, 4.555, 1.82], [3.64, 1.82, 3.645, 2.73]].forEach(function (r) { add(1, r[0], r[1], r[2], r[3], 0, 0.003, 0x7f8d58, { whole: 'low' }); });

    [1, 2].forEach(function (fl) {
      var g = new THREE.Group(); g.position.y = FLY[fl]; G['f' + fl] = g; scene.add(g);
      ['low', 'high', 'cap'].forEach(function (lv) {
        var sub = new THREE.Group(); G['f' + fl + lv] = sub; g.add(sub);
        if (bt[fl + lv + 's']) sub.add(bt[fl + lv + 's'].mesh(matSolid));
        if (bt[fl + lv + 'g']) { var gm = bt[fl + lv + 'g'].mesh(matGlass); gm.renderOrder = 5; sub.add(gm); }
      });
    });
    doorObjs.forEach(function (d) { G['f' + d.o.fl].add(d.pivot); });
    // 空調機（想定位置）
    H.acUnits.forEach(function (u) {
      var z = H.zones[H.zoneIndex[u.zone]], m = new THREE.Mesh(new THREE.BoxGeometry(u.dir[0] ? 0.24 : 0.8, 0.28, u.dir[0] ? 0.8 : 0.24), new THREE.MeshLambertMaterial({ color: COL.ac }));
      m.position.set(wX(u.x - u.dir[0] * 0.02), 2.12, wZ(u.y - u.dir[1] * 0.02)); G['f' + z.fl].add(m); acObjs.push(m);
    });
    buildRoof(); buildSite();
  }

  function makeDoor(o, hz, c, a, b, top) {
    var pivot = new THREE.Group(), len = b - a, slide = o.kind === 'slide';
    var m = new THREE.Mesh(new THREE.BoxGeometry(slide ? len : len, 1, 0.035), new THREE.MeshLambertMaterial({ color: COL.leaf }));
    m.position.set(len / 2, 0.5, 0); pivot.add(m);
    var hingeAt = o.hinge ? b : a;
    if (slide) hingeAt = a;
    if (hz) { pivot.position.set(wX(hingeAt), 0, wZ(c)); pivot.rotation.y = (!slide && o.hinge) ? Math.PI : 0; }
    else { pivot.position.set(wX(c), 0, wZ(hingeAt)); pivot.rotation.y = (!slide && o.hinge) ? Math.PI / 2 : -Math.PI / 2; }
    return { o: o, pivot: pivot, leaf: m, base: pivot.rotation.y, len: len, top: top, slide: slide, hz: hz, px: pivot.position.x, pz: pivot.position.z };
  }
  function setDoors(p, cutNow) {
    doorObjs.forEach(function (d) {
      var open = d.o.fixed ? d.o.open : (p.doors === 'open' ? true : d.o.open), h = cutNow ? Math.min(CUT, d.top) : d.top;
      d.leaf.scale.y = h; d.leaf.position.y = h / 2;
      if (d.slide) { var sh = open ? d.len * 0.92 : 0; d.pivot.position.x = d.px + (d.hz ? -sh : 0); d.pivot.position.z = d.pz + (d.hz ? 0 : -sh); if (d.o.id === '1WD4') { d.leaf.scale.x = open ? 0.34 : 1; d.leaf.position.x = open ? d.len * 0.92 + d.len * 0.17 : d.len / 2; } }
      else d.pivot.rotation.y = d.base + (open ? 1.45 * d.o.side * (d.o.hinge ? -1 : 1) : 0);
    });
  }

  function buildRoof() {
    var g = new THREE.Group(); G.roof = g; scene.add(g);
    var mr = new THREE.MeshLambertMaterial({ color: COL.roof }), mw = new THREE.MeshLambertMaterial({ color: COL.ext }), eY = H.gl + H.fl2 + H.eave, o = H.eaveOut, p = H.pitch, t = 0.14;
    function block(x1, x2, y1, y2, accentGable) {
      var yr = (y1 + y2) / 2, rise = (yr - y1) * p, sh = new THREE.Shape(), P = function (y, h) { return [-(y - D / 2), h]; };
      var pts = [P(y1 - o, eY - o * p), P(yr, eY + rise), P(y2 + o, eY - o * p), P(y2 + o, eY - o * p + t), P(yr, eY + rise + t), P(y1 - o, eY - o * p + t)];
      sh.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
      var geo = new THREE.ExtrudeGeometry(sh, { depth: x2 - x1 + 2 * o, bevelEnabled: false }); geo.rotateY(Math.PI / 2); geo.translate(wX(x1 - o), 0, 0);
      g.add(new THREE.Mesh(geo, mr));
      [x1, x2 - H.tExt].forEach(function (xx, k) { // 妻壁
        var tri = new THREE.Shape(); tri.moveTo(-(y1 - D / 2), eY - 0.02); tri.lineTo(-(yr - D / 2), eY + rise - 0.02); tri.lineTo(-(y2 - D / 2), eY - 0.02);
        var tg = new THREE.ExtrudeGeometry(tri, { depth: H.tExt, bevelEnabled: false }); tg.rotateY(Math.PI / 2); tg.translate(wX(xx - (k ? 0 : H.tExt / 2) + (k ? H.tExt / 2 : 0)), 0, 0);
        g.add(new THREE.Mesh(tg, mw));
      });
      var cl = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, 0.04, y2 - y1), new THREE.MeshLambertMaterial({ color: 0xf2f0ea })); cl.position.set(wX((x1 + x2) / 2), eY - 0.3, wZ((y1 + y2) / 2)); g.add(cl); // 天井
    }
    block(0, 5.46, 0, 6.825); block(5.46, 9.1, 0, 5.005);
  }

  function buildSite() {
    var g = new THREE.Group(); G.site = g; scene.add(g);
    var c = document.createElement('canvas'); c.width = c.height = 512; var x = c.getContext('2d');
    x.fillStyle = '#b4bca9'; x.fillRect(0, 0, 512, 512); x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 1;
    for (var i = 0; i <= 512; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.moveTo(0, i); x.lineTo(512, i); x.stroke(); }
    var tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(4, 4);
    var gm = new THREE.Mesh(new THREE.PlaneGeometry(64, 64), new THREE.MeshLambertMaterial({ map: tex })); gm.rotation.x = -Math.PI / 2; gm.position.y = -0.01; g.add(gm);
    // 方位（真北）
    var nc = document.createElement('canvas'); nc.width = nc.height = 128; var n = nc.getContext('2d'); n.translate(64, 64);
    n.fillStyle = 'rgba(30,41,50,.78)'; n.beginPath(); n.moveTo(0, -54); n.lineTo(16, 6); n.lineTo(0, -4); n.lineTo(-16, 6); n.closePath(); n.fill(); n.font = '600 34px Barlow, sans-serif'; n.textAlign = 'center'; n.fillText('N', 0, 46);
    var nm = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(nc), transparent: true, depthWrite: false })); nm.rotation.x = -Math.PI / 2; nm.rotation.z = H.rot * Math.PI / 180; nm.position.set(wX(W) + 1.6, 0.02, wZ(D) + 0.4); g.add(nm); G.north = nm;
  }

  // ------------------------------------------------------------ 温度の床（A/B × 1F/2F）
  function buildHeat() {
    [1, 2].forEach(function (fl) {
      var mk = new Uint8Array(PW * PH);
      for (var j = 0; j < PH; j++) for (var i = 0; i < PW; i++) { var x = (i + 0.5) / SC * FG.c, y = (j + 0.5) / SC * FG.c, z = H.zoneAt(fl, x, y); mk[j * PW + i] = (z >= 0 && !(fl === 2 && x > 0.91 && x < 2.73 && y < 1.82)) ? 1 : 0; }
      mask[fl] = mk;
      ['A', 'B'].forEach(function (k) {
        var cv = document.createElement('canvas'); cv.width = PW; cv.height = PH; var ctx = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
        fields[k + fl] = { fl: fl, k: k, cv: cv, ctx: ctx, img: ctx.createImageData(PW, PH), tex: tex, cur: null, tgt: new Float32Array(FG.nx * FG.ny), fill: new Float32Array(FG.nx * FG.ny), dirty: true };
      });
      var pm = new THREE.Mesh(new THREE.PlaneGeometry(FG.nx * FG.c, FG.ny * FG.c), new THREE.MeshBasicMaterial({ map: fields['A' + fl].tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      pm.rotation.x = -Math.PI / 2; pm.position.set(wX(FG.nx * FG.c / 2), 0.012, wZ(FG.ny * FG.c / 2)); pm.renderOrder = 2; G['f' + fl].add(pm); G['heat' + fl] = pm;
    });
  }
  function paintField(F) {
    var nx = FG.nx, ny = FG.ny, v = F.cur, fl = F.fill, d = F.img.data, mk = mask[F.fl], lo = RANGE.lo, sp = RANGE.hi - RANGE.lo, i, j;
    for (i = 0; i < nx * ny; i++) fl[i] = v[i];
    for (var pass = 0; pass < 3; pass++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) { // 壁の下まで色を延ばす
      var q = j * nx + i; if (fl[q] === fl[q]) continue; var s = 0, c = 0;
      if (i > 0 && fl[q - 1] === fl[q - 1]) { s += fl[q - 1]; c++; } if (i < nx - 1 && fl[q + 1] === fl[q + 1]) { s += fl[q + 1]; c++; }
      if (j > 0 && fl[q - nx] === fl[q - nx]) { s += fl[q - nx]; c++; } if (j < ny - 1 && fl[q + nx] === fl[q + nx]) { s += fl[q + nx]; c++; }
      if (c) fl[q] = s / c + 1e-7 * pass;
    }
    for (j = 0; j < PH; j++) {
      var gy = (j + 0.5) / SC - 0.5, j0 = Math.max(0, Math.min(ny - 2, Math.floor(gy))), fy = Math.max(0, Math.min(1, gy - j0));
      for (i = 0; i < PW; i++) {
        var o = (j * PW + i) * 4; if (!mk[j * PW + i]) { d[o + 3] = 0; continue; }
        var gx = (i + 0.5) / SC - 0.5, i0 = Math.max(0, Math.min(nx - 2, Math.floor(gx))), fx = Math.max(0, Math.min(1, gx - i0)), b = j0 * nx + i0;
        var a00 = fl[b], a10 = fl[b + 1], a01 = fl[b + nx], a11 = fl[b + nx + 1], ref = a00 === a00 ? a00 : a10 === a10 ? a10 : a01 === a01 ? a01 : a11;
        if (ref !== ref) { d[o + 3] = 0; continue; }
        if (a00 !== a00) a00 = ref; if (a10 !== a10) a10 = ref; if (a01 !== a01) a01 = ref; if (a11 !== a11) a11 = ref;
        var T = (a00 * (1 - fx) + a10 * fx) * (1 - fy) + (a01 * (1 - fx) + a11 * fx) * fy, fr = T - Math.floor(T);
        var li = Math.max(0, Math.min(255, Math.round((Math.floor(T) + 0.5 - lo) / sp * 255))) * 3, k = (fr < 0.07 || fr > 0.93) ? 0.86 : 1;
        d[o] = LUT[li] * k; d[o + 1] = LUT[li + 1] * k; d[o + 2] = LUT[li + 2] * k; d[o + 3] = 236;
      }
    }
    F.ctx.putImageData(F.img, 0, 0); F.tex.needsUpdate = true;
  }
  var lastFieldT = -1, fieldKey = '';
  function updateFields(dt, force) {
    var key = S.zh + '|' + RANGE.lo, need = force || Math.abs(S.t - lastFieldT) > 1 / 40 || key !== fieldKey;
    if (need) {
      lastFieldT = S.t; fieldKey = key;
      ['A', 'B'].forEach(function (k) { if (!RUN[k]) return; ST[k] = M.stateAt(RUN[k], wx, S.t); [1, 2].forEach(function (fl) { M.computeField(RUN[k], ST[k], fl, S.zh, fields[k + fl].tgt); fields[k + fl].dirty = true; }); });
    }
    var a = force ? 1 : 1 - Math.exp(-dt * 5);
    Object.keys(fields).forEach(function (id) {
      var F = fields[id]; if (!RUN[F.k]) return;
      if (!F.cur || force) { F.cur = Float32Array.from(F.tgt); F.dirty = false; paintField(F); return; }
      if (!F.dirty) return; var mx = 0;
      for (var i = 0; i < F.cur.length; i++) { var tg = F.tgt[i]; if (tg !== tg) { F.cur[i] = NaN; continue; } var c = F.cur[i]; if (c !== c) c = tg; var dv = (tg - c) * a; F.cur[i] = c + dv; if (Math.abs(tg - c) > mx) mx = Math.abs(tg - c); }
      if (mx < 0.02) F.dirty = false;
      paintField(F);
    });
  }

  // ------------------------------------------------------------ 気流（粒子の軌跡）
  var NP = 900, TR = 8, flows = {};
  function buildFlow() {
    ['A', 'B'].forEach(function (k) {
      [1, 2].forEach(function (fl) {
        var geo = new THREE.BufferGeometry(), pos = new Float32Array(NP * (TR - 1) * 2 * 3), col = new Float32Array(NP * (TR - 1) * 2 * 4);
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
        var ln = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })); ln.frustumCulled = false; ln.renderOrder = 6; G['f' + fl].add(ln);
        flows[k + fl] = { k: k, fl: fl, ln: ln, pos: pos, col: col, hist: new Float32Array(NP * TR * 3), vel: new Float32Array(NP * 3), life: new Float32Array(NP), max: new Float32Array(NP), typ: new Uint8Array(NP), zone: new Int8Array(NP), rgb: new Float32Array(NP * 3), src: [] };
      });
    });
  }
  function flowSources(k, fl) { // いま動いている気流の出どころ
    var st = ST[k], R = RUN[k], src = [], p = R.p; if (!st) return src;
    if (p.hvac === 'whole') {
      H.zones.forEach(function (z, i) { if (z.fl !== fl || Math.abs(st.Q[i]) < 25) return; src.push({ t: 2, x: z.label[0], y: z.label[1], z: z.ch - 0.08, zone: i, heat: st.Q[i] > 0, w: Math.min(1, Math.abs(st.Q[i]) / 900) + 0.25 }); });
    } else H.acUnits.forEach(function (u) { var i = H.zoneIndex[u.zone]; if (H.zones[i].fl !== fl || Math.abs(st.Q[i]) < 30) return; src.push({ t: 1, x: u.x + u.dir[0] * 0.15, y: u.y + u.dir[1] * 0.15, z: 2.05, dx: u.dir[0], dy: u.dir[1], zone: i, heat: st.Q[i] > 0, w: 1.6 * (0.4 + 0.6 * Math.min(1, Math.abs(st.Q[i]) / ((st.Q[i] > 0 ? u.capH : u.capC) * 1000))) }); });
    if (st.fh && fl === 1) H.floorHeat.forEach(function (r) { src.push({ t: 3, r: r, zone: H.zoneIndex.ldk, heat: true, w: (r[2] - r[0]) * (r[3] - r[1]) / 9 }); });
    H.openings.forEach(function (o) { // 冬の窓ぎわの冷気（コールドドラフト）
      if (o.fl !== fl || o.kind !== 'win' || o.zone == null) return; var dT = st.Ta[o.zone] - st.To, A = (o.top - o.sill) * (Math.abs(o.x2 - o.x1) + Math.abs(o.y2 - o.y1)), s = M.WIN[p.win].u * dT * Math.sqrt(A) / 40;
      if (s > 0.25) src.push({ t: 4, o: o, zone: o.zone, heat: false, w: Math.min(1.2, s) * 0.5 });
    });
    return src;
  }
  function spawn(F, i, s) {
    var h = F.hist, b = i * TR * 3, x, y, z, vx = 0, vy = 0, vz = 0, r = Math.random, c;
    if (s.t === 1) { var sp = (r() - 0.5) * 0.7; x = s.x + s.dy * sp; y = s.y + s.dx * sp; z = s.z; var sw = (r() - 0.5) * 1.1, v0 = 2.1 + r() * 0.6; vx = (s.dx + s.dy * sw) * v0; vy = (s.dy + s.dx * sw) * v0; vz = s.heat ? -1.5 - r() * 0.5 : -0.25 - r() * 0.3; F.max[i] = 3.2 + r() * 2; }
    else if (s.t === 2) { var an = r() * 6.283; x = s.x + Math.cos(an) * 0.1; y = s.y + Math.sin(an) * 0.1; z = s.z; vx = Math.cos(an) * (0.5 + r() * 0.5); vy = Math.sin(an) * (0.5 + r() * 0.5); vz = s.heat ? -0.9 : -0.45; F.max[i] = 3.5 + r() * 2; }
    else if (s.t === 3) { x = s.r[0] + r() * (s.r[2] - s.r[0]); y = s.r[1] + r() * (s.r[3] - s.r[1]); z = 0.03; vz = 0.16 + r() * 0.14; F.max[i] = 2.6 + r() * 1.6; }
    else { var o = s.o, hz = o.y1 === o.y2, tt = r(), inx = hz ? 0 : (o.ori === 'W' ? 1 : -1), iny = hz ? (o.ori === 'N' ? 1 : -1) : 0; x = (hz ? o.x1 + (o.x2 - o.x1) * tt : o.x1) + inx * 0.14; y = (hz ? o.y1 : o.y1 + (o.y2 - o.y1) * tt) + iny * 0.14; z = o.sill + (o.top - o.sill) * (0.3 + 0.6 * r()); vz = -0.5 - r() * 0.3; vx = inx * 0.08; vy = iny * 0.08; F.max[i] = 2.4 + r() * 1.4; F.vel[i * 3] = vx; }
    for (var k = 0; k < TR; k++) { h[b + k * 3] = x; h[b + k * 3 + 1] = y; h[b + k * 3 + 2] = z; }
    F.vel[i * 3] = vx; F.vel[i * 3 + 1] = vy; F.vel[i * 3 + 2] = vz; F.life[i] = 0; F.typ[i] = s.t + (s.heat ? 8 : 0); F.zone[i] = s.zone;
    c = s.t === 4 ? [0.35, 0.62, 0.95] : s.heat ? (s.t === 3 ? [1, 0.72, 0.25] : [1, 0.45, 0.2]) : [0.2, 0.62, 1];
    F.rgb[i * 3] = c[0]; F.rgb[i * 3 + 1] = c[1]; F.rgb[i * 3 + 2] = c[2];
  }
  var flowClock = 0;
  function stepFlow(F, dt, refresh) {
    if (refresh) { F.src = flowSources(F.k, F.fl); var tot = 0; F.src.forEach(function (s) { tot += s.w; }); F.tot = tot; F.active = Math.min(NP, Math.round(tot * 230)); }
    var h = F.hist, v = F.vel, pos = F.pos, col = F.col, n = F.active || 0, src = F.src, i, k;
    for (i = 0; i < NP; i++) {
      var b = i * TR * 3, alive = F.life[i] < F.max[i] && F.max[i] > 0;
      if (i >= n || !src.length) { if (!alive) { F.max[i] = 0; for (k = 0; k < (TR - 1) * 8; k++) col[i * (TR - 1) * 8 + k] = 0; continue; } }
      else if (!alive) { var rr = Math.random() * F.tot, s = src[0]; for (k = 0; k < src.length; k++) { rr -= src[k].w; if (rr <= 0) { s = src[k]; break; } } spawn(F, i, s); if (F.max[i] > 0 && refresh) F.life[i] = Math.random() * F.max[i] * 0.6; }
      var t = F.typ[i] & 7, heat = F.typ[i] & 8, x = h[b], y = h[b + 1], z = h[b + 2], vx = v[i * 3], vy = v[i * 3 + 1], vz = v[i * 3 + 2], ch = H.zones[F.zone[i]].ch;
      F.life[i] += dt;
      if (t === 1 || t === 2) { var dr = Math.exp(-dt * 0.75); vx *= dr; vy *= dr; vz = vz * Math.exp(-dt * 1.1) + (heat ? 0.42 : -0.3) * dt * (F.life[i] > 0.5 ? 1 : 0.2); vx += (Math.random() - 0.5) * 0.5 * dt; vy += (Math.random() - 0.5) * 0.5 * dt; }
      else if (t === 3) { vx += (Math.random() - 0.5) * 0.25 * dt; vy += (Math.random() - 0.5) * 0.25 * dt; vz *= Math.exp(-dt * 0.25); }
      else { if (z < 0.14) { var o = null; vz = 0; var sp = 0.34 * Math.exp(-F.life[i] * 0.35); var ax = Math.abs(v[i * 3]) > 0.01 || Math.abs(vy) > 0.01; if (ax) { var nn = Math.sqrt(vx * vx + vy * vy) || 1; vx = vx / nn * sp; vy = vy / nn * sp; } z = 0.14; } }
      var nx2 = x + vx * dt, ny2 = y + vy * dt, nz2 = z + vz * dt;
      if (H.zoneAt(F.fl, nx2, y) !== F.zone[i]) { vx = -vx * 0.35; nx2 = x; } if (H.zoneAt(F.fl, nx2, ny2) !== F.zone[i]) { vy = -vy * 0.35; ny2 = y; }
      if (nz2 < 0.05) { nz2 = 0.05; vz = Math.abs(vz) * 0.2; var hs = Math.sqrt(vx * vx + vy * vy); if (hs < 0.3 && (t === 1 || t === 2)) { var an = Math.random() * 6.283; vx += Math.cos(an) * 0.3; vy += Math.sin(an) * 0.3; } } if (nz2 > ch - 0.05) { nz2 = ch - 0.05; vz = -Math.abs(vz) * 0.2; }
      for (k = TR - 1; k > 0; k--) { h[b + k * 3] = h[b + (k - 1) * 3]; h[b + k * 3 + 1] = h[b + (k - 1) * 3 + 1]; h[b + k * 3 + 2] = h[b + (k - 1) * 3 + 2]; }
      h[b] = nx2; h[b + 1] = ny2; h[b + 2] = nz2; v[i * 3] = vx; v[i * 3 + 1] = vy; v[i * 3 + 2] = vz;
      var lf = F.life[i] / F.max[i], al = Math.min(1, lf * 6) * Math.max(0, 1 - lf) * (t === 3 ? 0.6 : 0.95), r = F.rgb[i * 3], g = F.rgb[i * 3 + 1], bl = F.rgb[i * 3 + 2];
      for (k = 0; k < TR - 1; k++) {
        var o6 = (i * (TR - 1) + k) * 6, o8 = (i * (TR - 1) + k) * 8, a1 = al * (1 - k / (TR - 1)), a2 = al * (1 - (k + 1) / (TR - 1));
        pos[o6] = wX(h[b + k * 3]); pos[o6 + 1] = h[b + k * 3 + 2]; pos[o6 + 2] = wZ(h[b + k * 3 + 1]); pos[o6 + 3] = wX(h[b + k * 3 + 3]); pos[o6 + 4] = h[b + k * 3 + 5]; pos[o6 + 5] = wZ(h[b + k * 3 + 4]);
        col[o8] = r; col[o8 + 1] = g; col[o8 + 2] = bl; col[o8 + 3] = a1; col[o8 + 4] = r; col[o8 + 5] = g; col[o8 + 6] = bl; col[o8 + 7] = a2;
      }
    }
    F.ln.geometry.attributes.position.needsUpdate = true; F.ln.geometry.attributes.color.needsUpdate = true;
  }

  // ------------------------------------------------------------ 視点・表示モード
  var VIEWS = { open: { tgt: [0, 0.6, -(D + 1.0) / 2], R: 8.7, dir: [0.28, 1.0, 0.62] }, f1: { tgt: [0, 0.8, 0], R: 6.3, dir: [0.3, 1.0, 0.6] }, f2: { tgt: [0, H.gl + H.fl2 + 0.5, 0], R: 6.3, dir: [0.3, 1.0, 0.6] }, ext: { tgt: [0, 3.6, 0], R: 8.2, dir: [0.62, 0.42, 0.95] } };
  var camTween = null;
  function vpList() { var st = $('stage'), w = st.clientWidth, h = st.clientHeight; if (!S.cmp) return [{ x: 0, y: 0, w: w, h: h, k: 'B' }]; return w >= h * 1.05 ? [{ x: 0, y: 0, w: w / 2, h: h, k: 'A' }, { x: w / 2, y: 0, w: w / 2, h: h, k: 'B' }] : [{ x: 0, y: 0, w: w, h: h / 2, k: 'A' }, { x: 0, y: h / 2, w: w, h: h / 2, k: 'B' }]; }
  function frameView(anim) {
    var v = VIEWS[S.view], vp = vpList()[0], asp = vp.w / vp.h, fov = camera.fov * Math.PI / 180, dist = v.R / Math.sin(fov / 2) / Math.min(1, asp * 0.95) * 0.72;
    var d = new THREE.Vector3(v.dir[0], v.dir[1], v.dir[2]).normalize(), tg = new THREE.Vector3(v.tgt[0], v.tgt[1], v.tgt[2]), pos = tg.clone().add(d.multiplyScalar(dist));
    if (!anim) { camera.position.copy(pos); controls.target.copy(tg); controls.update(); return; }
    camTween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: tg, s: 0 };
  }
  function applyView() {
    var v = S.view, cut = S.cut && v !== 'ext';
    G.f1.visible = true; G.f2.visible = v !== 'f1'; G.roof.visible = v === 'ext';
    G.f2.position.set(0, v === 'open' ? H.gl : FLY[2], v === 'open' ? -(D + 1.0) : 0);
    G.f1high.visible = !cut || v === 'f2'; G.f2high.visible = !cut; G.f1cap.visible = cut && v !== 'f2'; G.f2cap.visible = cut;
    G.heat1.visible = S.heat && v !== 'ext' && v !== 'f2'; G.heat2.visible = S.heat && v !== 'ext';
    acObjs.forEach(function (m) { m.visible = v !== 'ext'; });
    $('tCut').hidden = v === 'ext'; $('segZ').hidden = v === 'ext' || !S.heat;
  }

  // ------------------------------------------------------------ ラベル
  var lbs = {};
  function buildLabels() { ['A', 'B'].forEach(function (k) { H.zones.forEach(function (z, i) { var e = document.createElement('div'); e.className = 'lb'; e.innerHTML = z.name + '<b></b>'; $('labels').appendChild(e); lbs[k + i] = { e: e, b: e.querySelector('b'), txt: '' }; }); }); }
  var v3 = new THREE.Vector3();
  function placeLabels(vp) {
    H.zones.forEach(function (z, i) {
      var L = lbs[vp.k + i], st = ST[vp.k], show = st && S.view !== 'ext' && !(S.view === 'f1' && z.fl === 2) && !(S.view === 'f2' && z.fl === 1);
      if (show) {
        var g = G['f' + z.fl]; v3.set(wX(z.label[0]) + g.position.x, g.position.y + (S.cut ? CUT + 0.1 : 1.4), wZ(z.label[1]) + g.position.z).project(camera);
        var sx = vp.x + (v3.x * 0.5 + 0.5) * vp.w, sy = vp.y + (1 - (v3.y * 0.5 + 0.5)) * vp.h;
        if (v3.z > 1 || sx < vp.x + 14 || sx > vp.x + vp.w - 14 || sy < vp.y + 40 || sy > vp.y + vp.h - 8) show = false;
        else { L.e.style.left = sx.toFixed(1) + 'px'; L.e.style.top = sy.toFixed(1) + 'px'; var T = 0.5 * (st.Ta[i] + st.Tm[i]), tx = T.toFixed(1) + '℃'; if (tx !== L.txt) { L.txt = tx; L.b.textContent = tx; } L.e.classList.toggle('sel', z.id === S.sel); }
      }
      L.e.hidden = !show;
    });
  }

  // ------------------------------------------------------------ 計算
  function loadCity() {
    wx = M.weatherFromData(window.WX_SETS[S.city]);
    var cold = 0, hot = 0, cm = 99, hm = -99;
    for (var d = 0; d < 365; d++) { var lo = 99, hi = -99, I = 0; for (var h = 0; h < 24; h++) { var T = wx.T[d * 24 + h]; if (T < lo) lo = T; if (T > hi) hi = T; I += wx.I[d * 24 + h]; } if ((d < 59 || d > 340) && lo < cm && I > 2200) { cm = lo; cold = d; } if (d > 180 && d < 250 && hi > hm) { hm = hi; hot = d; } }
    days = { cold: cold, hot: hot, mild: 109 };
  }
  var runTimer = 0;
  function rerun(which) {
    $('busy').hidden = false; clearTimeout(runTimer);
    runTimer = setTimeout(function () {
      (which || ['A', 'B']).forEach(function (k) { RUN[k] = M.simulate(wx, params(k)); });
      $('busy').hidden = true; setRange(); updateFields(0, true); Object.keys(flows).forEach(function (id) { stepFlow(flows[id], 0.016, true); });
      renderResults(); renderSpecs(); drawChart(); renderNow(true); persist();
    }, 30);
  }

  // ------------------------------------------------------------ UI
  var SCENES = [
    { id: 'coldAM', label: '真冬の朝', day: 'cold', h: 6.5, view: 'open', zh: 0.1, note: '起きてすぐ。暖房を入れていない洗面所・トイレ・廊下の冷え込みと、LDKの足もとを見比べてください。' },
    { id: 'coldPM', label: '冬の入浴どき', day: 'cold', h: 20.5, view: 'f1', zh: 0.6, note: 'LDKと洗面所（脱衣）・浴室の温度差が、入浴時のヒートショックの目安になります。' },
    { id: 'hotPM', label: '真夏の午後', day: 'hot', h: 14.5, view: 'open', zh: 1.5, note: '西日と屋根からの熱で、冷房していない2階がどこまで上がるか。' },
    { id: 'hotNight', label: '熱帯夜', day: 'hot', h: 23.5, view: 'f2', zh: 0.6, note: '寝室の冷房と、廊下・トイレに出たときの温度差。' },
    { id: 'mild', label: '春の日中', day: 'mild', h: 13, view: 'open', zh: 0.6, note: '空調なしでも日射だけで暖まる南側と、北側の差。' }
  ];
  var PRESETS = [
    { label: '断熱を強化', p: { ins: 'g6', win: 'resin', vent: 'ex3', hvac: 'room' } },
    { label: '全館空調にする', p: { ins: 'std', win: 'pair', vent: 'ex3', hvac: 'whole' } },
    { label: '断熱強化＋全館空調', p: { ins: 'g6', win: 'resin', vent: 'hx1', hvac: 'whole' } },
    { label: '最高等級＋全館空調', p: { ins: 'g7', win: 'triple', vent: 'hx1', hvac: 'whole' } },
    { label: '床暖房を足す', p: { ins: 'std', win: 'pair', vent: 'ex3', hvac: 'roomfh' } }
  ];
  var FIELDS = [['ins', '断熱', M.INS], ['win', '窓', M.WIN], ['vent', '換気', M.VENT], ['hvac', '空調', M.HVAC]];
  var SHORT = { std: '図面仕様', g6: '等級6相当', g7: '等級7相当', pair: 'Low-E複層（図面）', resin: '樹脂Low-E複層', triple: 'トリプル', ex3: '第3種（図面）', hx1: '第1種 熱交換', room: '各室エアコン', roomfh: 'エアコン＋床暖房', whole: '全館空調' };
  function seg(id, get, set) { var el = $(id); function sync() { [].forEach.call(el.children, function (b) { b.classList.toggle('on', String(b.dataset.v) === String(get())); b.setAttribute('aria-pressed', String(b.dataset.v) === String(get())); }); } el.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; set(b.dataset.v); sync(); }); sync(); return sync; }
  function tgl(id, key, fn) { var el = $(id); function sync() { el.classList.toggle('on', !!S[key]); el.setAttribute('aria-pressed', !!S[key]); } el.addEventListener('click', function () { S[key] = !S[key]; sync(); fn && fn(); }); sync(); return sync; }
  var syncView, syncZ;
  function renderSpecs() {
    ['A', 'B'].forEach(function (k) {
      var box = $('spec' + k); if (!box.firstChild) {
        FIELDS.forEach(function (f) { var lb = document.createElement('label'); lb.textContent = f[1]; var s = document.createElement('select'); s.dataset.f = f[0]; s.setAttribute('aria-label', k + ' ' + f[1]); Object.keys(f[2]).forEach(function (key) { var o = document.createElement('option'); o.value = key; o.textContent = SHORT[key]; s.appendChild(o); }); s.addEventListener('change', function () { S[k][f[0]] = s.value; rerun([k]); }); lb.appendChild(s); box.appendChild(lb); });
      }
      [].forEach.call(box.querySelectorAll('select'), function (s) { s.value = S[k][s.dataset.f]; });
    });
    $('oSetC').textContent = S.shared.setC + '℃'; $('oSetH').textContent = S.shared.setH + '℃'; $('oPrice').textContent = S.shared.price + '円';
    var tA = FIELDS.map(function (f) { return SHORT[S.A[f[0]]]; }), tB = FIELDS.map(function (f) { return SHORT[S.B[f[0]]]; });
    $('tagA').textContent = 'A ' + tA[0] + '・' + tA[3]; $('tagB').textContent = 'B ' + tB[0] + '・' + tB[3];
    [].forEach.call($('presets').children, function (c, i) { var p = PRESETS[i].p; c.classList.toggle('on', FIELDS.every(function (f) { return S.B[f[0]] === p[f[0]]; })); });
  }
  function yen(v) { return Math.round(v / 100) * 100; }
  function fmt(v) { return Math.round(v).toLocaleString('ja-JP'); }
  function renderResults() {
    var a = RUN.A, b = RUN.B; if (!a || !b) return;
    var mx = Math.max(a.sum.kwh, b.sum.kwh), bars = '';
    [['A', a], ['B', b]].forEach(function (r) { var s = r[1].sum; bars += '<div class="bar"><span class="tag ' + r[0] + '">' + r[0] + '</span><div class="track" role="img" aria-label="' + r[0] + ' 年間 ' + fmt(s.kwh) + ' kWh"><span style="width:' + (s.heat / mx * 100) + '%;background:#e0703a"></span><span style="width:' + (s.cool / mx * 100) + '%;background:#3f8fd0"></span><span style="width:' + (s.fh / mx * 100) + '%;background:#e3b23c"></span><span style="width:' + (s.aux / mx * 100) + '%;background:#9aa3ab"></span></div><b>' + fmt(s.kwh) + ' kWh</b></div>'; });
    $('bars').innerHTML = bars;
    function row(n, fa, fb) { return '<tr><th>' + n + '</th><td class="A">' + fa + '</td><td class="B">' + fb + '</td></tr>'; }
    var sa = a.sum, sb = b.sum, f1 = function (v) { return v.toFixed(1) + '℃'; };
    $('res').innerHTML = '<thead><tr><th></th><th>A</th><th>B</th></tr></thead>' +
      row('年間の電気代', fmt(yen(sa.cost)) + '円', fmt(yen(sb.cost)) + '円') +
      row('外皮性能 UA値', a.env.UA.toFixed(2), b.env.UA.toFixed(2)) +
      row('冬の夜 LDKと洗面所の差', sa.dShock.toFixed(1) + '℃', sb.dShock.toFixed(1) + '℃') +
      row('冬の朝5時 寝室', f1(sa.wake), f1(sb.wake)) +
      row('冬の朝5時 洗面所', f1(sa.wakeS), f1(sb.wakeS)) +
      row('冬のトイレ 最低', f1(sa.wcMin), f1(sb.wcMin)) +
      row('夏の夜8時 2階洋室3', f1(sa.hot2), f1(sb.hot2)) +
      row('家じゅう18〜28℃の時間', Math.round(sa.comf * 100) + '%', Math.round(sb.comf * 100) + '%');
    var dc = yen(sb.cost) - yen(sa.cost), dm = Math.round(Math.abs(dc) / 12 / 10) * 10, tx;
    tx = 'Bは年間 <b>' + fmt(Math.abs(dc)) + '円</b>（月あたり約' + fmt(dm) + '円）' + (dc > 0 ? '多く' : '少なく') + 'かかる見込みで、冬の朝5時の洗面所は <b>' + (sb.wakeS - sa.wakeS >= 0 ? '+' : '') + (sb.wakeS - sa.wakeS).toFixed(1) + '℃</b>、家じゅう快適な時間は ' + Math.round(sa.comf * 100) + '% → <b>' + Math.round(sb.comf * 100) + '%</b>。';
    if (Math.abs(dc) < 100 && Math.abs(sb.wakeS - sa.wakeS) < 0.05) tx = 'AとBが同じ仕様です。Bの断熱・窓・換気・空調を変えると差が出ます。';
    $('verdict').innerHTML = tx;
  }
  var nowKey = '';
  function renderNow(force) {
    var a = ST.A, b = ST.B; if (!a || !b) return; var key = Math.round(S.t * 6) + S.sel; if (!force && key === nowKey) return; nowKey = key;
    var ids = ['ldk', 'senmen', 'wc1', 'hall1', 'r1', 'r3', 'hall2']; if (ids.indexOf(S.sel) < 0) ids.unshift(S.sel);
    var h = '<thead><tr><th></th><th>A</th><th>B</th></tr></thead>';
    ids.forEach(function (id) { var i = H.zoneIndex[id], z = H.zones[i], ta = 0.5 * (a.Ta[i] + a.Tm[i]), tb = 0.5 * (b.Ta[i] + b.Tm[i]); h += '<tr><th>' + (id === S.sel ? '▸ ' : '') + (z.fl + 'F ') + z.name + '</th><td class="A">' + ta.toFixed(1) + '℃</td><td class="B">' + tb.toFixed(1) + '℃</td></tr>'; });
    h += '<tr><th>いまの空調の電力</th><td class="A">' + (a.E * 1000).toFixed(0) + ' W</td><td class="B">' + (b.E * 1000).toFixed(0) + ' W</td></tr>';
    $('now').innerHTML = h;
  }
  var WD = ['日', '月', '火', '水', '木', '金', '土'], MD = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  function dateOf(t) { var d = Math.floor(t / 24) % 365, m = 0, dd = d; while (dd >= MD[m]) { dd -= MD[m]; m++; } return { doy: d, m: m + 1, d: dd + 1, wd: WD[(d + 3) % 7], h: t % 24 }; }
  var hudKey = '';
  function renderHud() {
    var dt = dateOf(S.t), hh = Math.floor(dt.h), mm = Math.floor((dt.h - hh) * 60 / 5) * 5, h = Math.floor(S.t) % 8760, key = dt.doy + ':' + hh + ':' + mm; if (key === hudKey) return; hudKey = key;
    var To = ST.B ? ST.B.To : wx.T[h], sky = ['晴れ', 'くもり', '雨'][wx.sky[Math.floor(h / 24)]] || '';
    $('hud').innerHTML = '<b>' + dt.m + '月' + dt.d + '日(' + dt.wd + ') ' + ('0' + hh).slice(-2) + ':' + ('0' + mm).slice(-2) + '</b><span>外気 ' + To.toFixed(1) + '℃</span><span>' + sky + '</span><span>日射 ' + Math.round(wx.I[h]) + ' W/m²</span><span>' + wx.short + ' 2025年</span>';
    var ds = '2025-' + ('0' + dt.m).slice(-2) + '-' + ('0' + dt.d).slice(-2); if ($('date').value !== ds) $('date').value = ds;
    $('tslider').value = dt.h;
  }
  function drawLegend() {
    var c = $('lg'), x = c.getContext('2d'), n = RANGE.hi - RANGE.lo;
    for (var i = 0; i < n; i++) { x.fillStyle = lutCss(RANGE.hi - 1 - i + 0.5); x.fillRect(0, Math.round(i * 150 / n), 26, Math.ceil(150 / n)); }
    var t = ''; for (var k = 0; k < 6; k++) t += '<span>' + Math.round(RANGE.hi - (RANGE.hi - RANGE.lo) * k / 5) + '</span>'; $('lgTicks').innerHTML = t;
    $('lgTitle').textContent = (S.zh < 0.3 ? '足もと' : S.zh < 1 ? '座位' : '頭') + ' ℃';
  }
  function css(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function drawChart() {
    var c = $('chart'), dpr = Math.min(2, window.devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (!w || !RUN.A || !RUN.B) return;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    var x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
    var d0 = Math.floor(S.t / 24) * 24, zi = H.zoneIndex[S.sel], z = H.zones[zi], L = 34, Rm = 10, T = 18, Bm = 18, lo = 99, hi = -99, i, k;
    function val(R, hh) { var q = ((d0 + hh) % 8760) * NZ + zi; return 0.5 * (R.Ta[q] + R.Tm[q]); }
    for (i = 0; i <= 24; i++) { var vs = [val(RUN.A, i), val(RUN.B, i), wx.T[(d0 + i) % 8760]]; for (k = 0; k < 3; k++) { if (vs[k] < lo) lo = vs[k]; if (vs[k] > hi) hi = vs[k]; } }
    lo = Math.floor(lo / 2) * 2 - 0; hi = Math.ceil(hi / 2) * 2 + 0; if (hi - lo < 6) hi = lo + 6;
    var X = function (hh) { return L + (w - L - Rm) * hh / 24; }, Y = function (v) { return T + (h - T - Bm) * (1 - (v - lo) / (hi - lo)); };
    x.font = '11px Barlow, sans-serif'; x.fillStyle = css('--mute'); x.strokeStyle = css('--line'); x.lineWidth = 1; x.textAlign = 'right'; x.textBaseline = 'middle';
    var stp = Math.max(2, Math.ceil((hi - lo) / 4 / 2) * 2); for (var g = Math.ceil(lo / stp) * stp; g <= hi; g += stp) { x.beginPath(); x.moveTo(L, Y(g) + 0.5); x.lineTo(w - Rm, Y(g) + 0.5); x.stroke(); x.fillText(g + '°', L - 5, Y(g)); }
    x.textAlign = 'center'; x.textBaseline = 'top'; for (i = 0; i <= 24; i += 3) x.fillText(i + '時', X(i), h - Bm + 4);
    function line(fn, col, lw, dash) { x.beginPath(); for (var q = 0; q <= 24; q++) { if (q) x.lineTo(X(q), Y(fn(q))); else x.moveTo(X(q), Y(fn(q))); } x.strokeStyle = col; x.lineWidth = lw; x.setLineDash(dash || []); x.stroke(); x.setLineDash([]); }
    line(function (q) { return wx.T[(d0 + q) % 8760]; }, css('--mute'), 1.5, [4, 3]);
    line(function (q) { return val(RUN.A, q); }, css('--a'), 2.2); line(function (q) { return val(RUN.B, q); }, css('--b'), 2.2);
    var cx = X(S.t - d0); x.strokeStyle = css('--ink'); x.lineWidth = 1.5; x.beginPath(); x.moveTo(cx, T - 4); x.lineTo(cx, h - Bm); x.stroke();
    x.textAlign = 'left'; x.textBaseline = 'top'; x.font = '12px "Zen Kaku Gothic New", sans-serif'; x.fillStyle = css('--ink'); x.fillText(w < 520 ? z.fl + '階 ' + z.name + ' の1日' : z.fl + '階 ' + z.full + ' の1日（体感に近い温度）', L, 1);
    var lx = w - Rm; x.textAlign = 'right'; x.fillStyle = css('--mute'); x.fillText('┄ 外気', lx, 1); lx -= 50; x.fillStyle = css('--b'); x.fillText('━ B', lx, 1); lx -= 34; x.fillStyle = css('--a'); x.fillText('━ A', lx, 1);
  }
  function setTime(t, keepScene) { S.t = ((t % 8760) + 8760) % 8760; if (!keepScene) { S.scene = ''; syncScenes(); } var lo = RANGE.lo; setRange(); if (RANGE.lo !== lo) drawLegend(); drawChart(); }
  function syncScenes() { [].forEach.call($('scenes').children, function (c, i) { c.classList.toggle('on', SCENES[i].id === S.scene); }); var sc = SCENES.filter(function (s) { return s.id === S.scene; })[0]; $('sceneNote').textContent = sc ? sc.note : 'グラフをドラッグすると時刻を動かせます。'; }
  function goScene(sc) { S.scene = sc.id; S.view = sc.view; S.zh = sc.zh; S.playing = false; $('play').textContent = '▶'; setTime(days[sc.day] * 24 + sc.h, true); syncScenes(); syncView(); syncZ(); applyView(); frameView(true); drawLegend(); updateFields(0, true); }

  function initUI() {
    var cs = $('city'); Object.keys(window.WX_SETS).forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = '気象：' + window.WX_SETS[k].name; cs.appendChild(o); }); cs.value = S.city;
    cs.addEventListener('change', function () { S.city = cs.value; loadCity(); var sc = SCENES.filter(function (s) { return s.id === S.scene; })[0]; if (sc) S.t = days[sc.day] * 24 + sc.h; hudKey = ''; rerun(); });
    SCENES.forEach(function (sc) { var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = sc.label; b.addEventListener('click', function () { goScene(sc); }); $('scenes').appendChild(b); });
    PRESETS.forEach(function (ps) { var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = 'B：' + ps.label; b.addEventListener('click', function () { Object.assign(S.B, ps.p); rerun(['B']); }); $('presets').appendChild(b); });
    document.querySelectorAll('.step button').forEach(function (b) { b.addEventListener('click', function () { var k = b.dataset.k, lim = { setC: [22, 30], setH: [16, 26], price: [20, 50] }[k]; S.shared[k] = Math.max(lim[0], Math.min(lim[1], S.shared[k] + (+b.dataset.d))); renderSpecs(); rerun(); }); });
    seg('segDoors', function () { return S.shared.doors; }, function (v) { S.shared.doors = v; rerun(); });
    syncView = seg('segView', function () { return S.view; }, function (v) { S.view = v; applyView(); frameView(true); });
    syncZ = seg('segZ', function () { return S.zh; }, function (v) { S.zh = +v; drawLegend(); });
    seg('segSpeed', function () { return S.speed; }, function (v) { S.speed = +v; });
    tgl('tCmp', 'cmp', function () { frameView(true); }); tgl('tFlow', 'flow'); tgl('tHeat', 'heat', applyView); tgl('tCut', 'cut', applyView);
    $('play').addEventListener('click', function () { S.playing = !S.playing; $('play').textContent = S.playing ? '❚❚' : '▶'; });
    $('dPrev').addEventListener('click', function () { setTime(S.t - 24); }); $('dNext').addEventListener('click', function () { setTime(S.t + 24); });
    $('date').addEventListener('change', function () { var p = $('date').value.split('-'); if (p.length < 3) return; var d = +p[2] - 1; for (var m = 0; m < +p[1] - 1; m++) d += MD[m]; setTime(d * 24 + (S.t % 24)); });
    $('tslider').addEventListener('input', function () { setTime(Math.floor(S.t / 24) * 24 + Math.min(23.99, +$('tslider').value)); });
    $('btnAbout').addEventListener('click', function () { var d = $('about'); if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }); $('aboutX').addEventListener('click', function () { $('about').close ? $('about').close() : $('about').removeAttribute('open'); });
    var rows = [['規模', '1階 57.96㎡／2階 54.24㎡／延床 112.20㎡（モデルの床面積も一致）'], ['高さ', 'GL→1階FL 561、1階FL→2階FL 2,950、2階FL→軒高 2,759、最高高さ 8,468、屋根 6寸勾配・軒の出 300'], ['天井高', '1階 LDK・和室・ホール 2,500／水まわり 2,400、2階 2,400'], ['断熱', '天井・壁：高性能グラスウール16K 90mm、床：押出法ポリスチレンフォーム 60mm'], ['窓', 'アルミ樹脂複合サッシ・遮熱Low-E複層ガラス、' + H.openings.filter(function (o) { return o.kind === 'win'; }).length + '窓（呼称寸法どおり）'], ['換気', '24時間換気（排気ファン＋自然給気）＝第3種'], ['設備', 'LDKにシート式床暖房、室内建具 ' + H.openings.filter(function (o) { return o.kind !== 'win'; }).length + ' か所、階段15段上がり'], ['方位', '真北マークより、南面は真南から西へ約25°']];
    $('tblDraw').innerHTML = rows.map(function (r) { return '<tr><th>' + r[0] + '</th><td>' + r[1] + '</td></tr>'; }).join('');
    var as = [['熱貫流率（図面仕様）', '外壁 0.50／天井 0.40／床 0.48／窓 2.33／玄関ドア 2.33 W/㎡K（木部の熱橋込みの概算）'], ['等級6相当・7相当', '外壁 0.32・0.20／天井 0.17・0.12／床 0.34・0.24、窓 1.5（樹脂Low-E）・0.9（トリプル）'], ['換気・すき間', '換気 0.5回/h、すき間 0.15回/h（強化時 0.07・0.04）、熱交換効率 80%'], ['エアコン', 'LDK 5.6kW、洋室1 2.5kW、洋室2・3 2.2kW。COPは外気温で変化（冷房 約2.5〜6.5、暖房 約2.0〜5.5）'], ['全館空調', '冷房7.1kW／暖房8.0kW を面積按分、24時間連続、送風 60W、ダクト等の損失 12%'], ['床暖房', '電気シート式 1.5kW（COP=1）、LDK在室時に運転'], ['夏の日よけ', '日平均22℃超の日はカーテン等で日射を45%カット']];
    $('tblAssume').innerHTML = as.map(function (r) { return '<tr><th>' + r[0] + '</th><td>' + r[1] + '</td></tr>'; }).join('');
    syncScenes();
    // グラフをドラッグして時刻を動かす／3Dで部屋を選ぶ
    var cv = $('gl'), down = null, ray = new THREE.Raycaster();
    cv.addEventListener('pointerdown', function (e) { down = { x: e.clientX, y: e.clientY }; });
    cv.addEventListener('pointerup', function (e) {
      if (!down || Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 6 || S.view === 'ext') return;
      var r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, vp = vpList().filter(function (v) { return px >= v.x && px < v.x + v.w && py >= v.y && py < v.y + v.h; })[0]; if (!vp) return;
      camera.aspect = vp.w / vp.h; camera.updateProjectionMatrix(); ray.setFromCamera({ x: (px - vp.x) / vp.w * 2 - 1, y: -((py - vp.y) / vp.h * 2 - 1) }, camera);
      var best = null; [2, 1].forEach(function (fl) { var g = G['f' + fl]; if (best || !g.visible || (fl === 1 && S.view === 'f2')) return; var t = (g.position.y - ray.ray.origin.y) / ray.ray.direction.y; if (t <= 0) return; var p = ray.ray.at(t, new THREE.Vector3()), zi = H.zoneAt(fl, p.x - g.position.x + W / 2, p.z - g.position.z + D / 2); if (zi >= 0 && !(fl === 2 && H.zones[zi].id === 'hall2' && p.x + W / 2 > 0.91 && p.x + W / 2 < 2.73 && p.z - g.position.z + D / 2 < 1.82 && S.view === 'f2')) best = zi; });
      if (best != null) { S.sel = H.zones[best].id; drawChart(); renderNow(true); }
    });
  }

  // ------------------------------------------------------------ ループ
  var last = 0, frame = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    var dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now; frame++;
    if (document.hidden || !RUN.A || !RUN.B) return;
    if (S.playing) { var d0 = Math.floor(S.t / 24); S.t = (S.t + dt * S.speed / 60) % 8760; if (Math.floor(S.t / 24) !== d0) { setRange(); drawLegend(); } if (frame % 6 === 0) drawChart(); }
    if (camTween) { camTween.s = Math.min(1, camTween.s + dt / 0.7); var e = camTween.s * camTween.s * (3 - 2 * camTween.s); camera.position.lerpVectors(camTween.p0, camTween.p1, e); controls.target.lerpVectors(camTween.t0, camTween.t1, e); if (camTween.s >= 1) camTween = null; }
    controls.update(); updateFields(dt, false); renderHud(); renderNow(false);
    // 太陽と空
    var st = ST.B, alt = st.sun.alt, az = st.sun.az - H.rot * Math.PI / 180, day = Math.max(0, Math.min(1, (alt + 0.1) / 0.35));
    sunLight.position.set(Math.sin(az) * Math.cos(alt) * 30, Math.max(0.15, Math.sin(alt)) * 30, -Math.cos(az) * Math.cos(alt) * 30);
    sunLight.intensity = 0.3 + 0.28 * day * Math.min(1, 0.35 + st.sp.dn / 600); hemi.intensity = 0.62 + 0.06 * day;
    var dark = css('--stage') === '#1a2026', cN = new THREE.Color(dark ? 0x10151a : 0xa9b4bf), cD = new THREE.Color(dark ? 0x27313a : 0xdfe7ec); renderer.setClearColor(cN.lerp(cD, day), 1);
    var refresh = frame % 20 === 0;
    var stg = $('stage'), w = stg.clientWidth, h = stg.clientHeight, vps = vpList();
    if (renderer.domElement.width !== Math.round(w * renderer.getPixelRatio()) || renderer.domElement.height !== Math.round(h * renderer.getPixelRatio())) renderer.setSize(w, h, false);
    renderer.setScissorTest(true);
    var shown = {};
    vps.forEach(function (vp) {
      shown[vp.k] = 1;
      camera.aspect = vp.w / vp.h; camera.updateProjectionMatrix();
      renderer.setViewport(vp.x, h - vp.y - vp.h, vp.w, vp.h); renderer.setScissor(vp.x, h - vp.y - vp.h, vp.w, vp.h);
      [1, 2].forEach(function (fl) { G['heat' + fl].material.map = fields[vp.k + fl].tex; ['A', 'B'].forEach(function (k) { flows[k + fl].ln.visible = S.flow && k === vp.k && S.view !== 'ext'; }); });
      if (S.flow && S.view !== 'ext') [1, 2].forEach(function (fl) { stepFlow(flows[vp.k + fl], dt, refresh); });
      setDoors(RUN[vp.k].p, S.cut && S.view !== 'ext');
      renderer.render(scene, camera); placeLabels(vp);
    });
    ['A', 'B'].forEach(function (k) { if (!shown[k]) H.zones.forEach(function (z, i) { lbs[k + i].e.hidden = true; }); });
    var two = vps.length === 2, side = two && vps[1].x > 0, dv = $('divider'); dv.hidden = !two;
    if (two) { dv.style.cssText = side ? 'left:' + (w / 2 - 1) + 'px;top:0;width:2px;height:100%' : 'left:0;top:' + (h / 2 - 1) + 'px;height:2px;width:100%'; }
    var ta = $('tagA'), tb = $('tagB'); ta.hidden = !two; tb.hidden = false;
    if (two) { ta.style.cssText = side ? 'left:10px;top:52px' : 'left:10px;top:52px'; tb.style.cssText = side ? 'left:' + (w / 2 + 10) + 'px;top:52px' : 'left:10px;top:' + (h / 2 + 8) + 'px'; } else tb.style.cssText = 'left:10px;top:52px';
  }

  function init() {
    var cv = $('gl');
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: false }); renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.autoClear = true;
    scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(32, 1, 0.3, 200);
    controls = new THREE.OrbitControls(camera, cv); controls.enableDamping = true; controls.dampingFactor = 0.12; controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 4; controls.maxDistance = 70;
    hemi = new THREE.HemisphereLight(0xffffff, 0xb8b2a6, 0.9); scene.add(hemi); sunLight = new THREE.DirectionalLight(0xfff4e0, 0.8); scene.add(sunLight);
    buildHouse(); buildHeat(); buildFlow(); buildLabels();
    loadCity(); S.t = days.cold * 24 + 6.5; setRange();
    initUI(); renderSpecs(); drawLegend(); applyView(); frameView(false);
    window.addEventListener('resize', function () { frameView(false); drawChart(); });
    rerun(); requestAnimationFrame(tick);
    window.__house = { camera: camera, controls: controls, S: S, G: G, RUN: RUN, ST: ST, setTime: setTime, applyView: applyView, frameView: frameView };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
