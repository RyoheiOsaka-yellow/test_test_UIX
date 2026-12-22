// 3D 表示（three.js）。床と影の上に基板を置き、グループ色の立体部品・接続線・銅箔面を描く。
// つかんで動かすための当たり判定（pick / point）もここで行う。
import { compBox, padWorld, G, netRole, keyOf } from './core.js';
import { mateCheck, fpcAxes, CABLE } from './mate.js';
import { drawLayerTexture, realColor } from './render.js';
import { studioEnv, backdrop, bevelBox, lathe, partMaterial, drawContact, floorShadow, edgeTexture, fanBlades, Accum, halton, plate } from './gfx.js';
import { encode } from './video.js';

const T = 0.8; // 基板厚の半分 (mm)
// 部品の高さ (mm)。ライブラリに実値 (ht) があればそれを使い、なければ種別ごとの概算
export function heightOf(p) {
  if (p.ht) return p.ht;
  const f = p.family;
  if (f === 'gpu') return 2.4; if (f === 'vram') return 1.1;
  if (f === 'ind' || f === 'indin') return Math.min(6, p.w * 0.45); if (f === 'indaux') return 2;
  if (f === 'bulk') return 1.9; if (f === 'bulkin') return 8;
  if (f === 'mlcc' || f === 'res') return p.w > 2 ? 0.8 : 0.5;
  if (f === 'shunt' || f === 'fuse') return 0.7;
  if (f === 'pwrconn') return 10; if (f === 'pwrconn8') return 12;
  if (f === 'dp') return 6; if (f === 'hdmi') return 6.5; if (f === 'fan') return 6;
  if (f === 'flash') return 1.6;
  if (/^kicad/.test(f)) return Math.max(0.5, Math.min(8, Math.min(p.w, p.h) * (p.th ? 0.7 : 0.3)));
  return 0.9;
}
// 部品の天面に入れる刻印・印字
function labelOf(c) {
  const p = c.part, f = p.family;
  if (c.side !== 'T' || p.th) return null;
  // ロット記号ふうの刻印（見た目だけの飾り。部品ごとに決まった文字になる）
  let hs = 0; for (const ch of c.ref + p.id) hs = (hs * 31 + ch.charCodeAt(0)) >>> 0; const lot = `${2400 + hs % 52 + 1} ${'ABCDEFGHJKLM'[hs % 12]}${(hs >> 5) % 90 + 10}`;
  if (f === 'bulkin') return { lines: [(/([\d.]+)\s*µF/.exec(p.spec) || [])[1], (/([\d.]+)V/.exec(p.spec) || ['16V'])[0]], dark: true, k: 0.62, lift: 0 };
  if (f === 'bulk') return { lines: [String((/([\d.]+)\s*µF/.exec(p.spec) || [0, 470])[1]) + 'µ', (/([\d.]+)V/.exec(p.spec) || [''])[0]], dark: true, k: 0.5, lift: 0 };
  if (f === 'shunt') return { lines: ['R002'], dark: true, k: 0.5, lift: 0 };
  const code = () => { const m = /([\d.]+)\s*(nH|µH|uH)/.exec(p.spec || ''); if (!m) return p.pn.slice(0, 5); const v = +m[1]; return m[2] === 'nH' ? 'R' + String(Math.round(v / 10)).padStart(2, '0') : (v + 'R0').replace('.', 'R').slice(0, 3); };
  if (f === 'gpu') return { lines: [p.mfr.toUpperCase(), p.name.replace(p.mfr, '').trim(), lot], dark: true, k: 0.42, lift: 0.8 };
  if (f === 'ind' || f === 'indin' || f === 'indaux') return { lines: [code()], big: true, k: 0.55, lift: 0.25 };
  if (f === 'xtal') return { lines: [(parseFloat(p.spec) || 27).toFixed(3)], dark: true, k: 0.8 };
  if (f === 'imgsensor') return null;
  if (f === 'bridge') return { lines: [p.mfr.toUpperCase(), p.pn.split(' ')[0]], k: 0.6 };
  if (f === 'vram' || f === 'drmos' || f === 'flash' || f === 'ctl' || f === 'ctl8' || f === 'mon' || f === 'mcu' || f === 'buck' || f === 'retimer') return { lines: [p.mfr.split(' ')[0].toUpperCase(), p.pn.split(' ')[0], lot], k: f === 'vram' ? 0.8 : 0.72 };
  if (/^kicad/.test(f) && p.pads.length > 4) return { lines: [p.pn.slice(0, 12)], k: 0.72 };
  return null;
}
const EDGE = [[0, 0, 0, 1, 0, 0], [1, 0, 0, 1, 0, 1], [1, 0, 1, 0, 0, 1], [0, 0, 1, 0, 0, 0], [0, 1, 0, 1, 1, 0], [1, 1, 0, 1, 1, 1], [1, 1, 1, 0, 1, 1], [0, 1, 1, 0, 1, 0], [0, 0, 0, 0, 1, 0], [1, 0, 0, 1, 1, 0], [1, 0, 1, 1, 1, 1], [0, 0, 1, 0, 1, 1]];

export class View3D {
  constructor(canvas) {
    const THREE = window.THREE;
    this.ok = !!THREE; if (!this.ok) return;
    this.THREE = THREE; this.canvas = canvas;
    const R = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    R.setClearColor(0x2c2e31); R.outputEncoding = THREE.sRGBEncoding; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.0;
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = backdrop(THREE); this.scene.environment = studioEnv(THREE, R);   // 背景と、映り込み用の環境
    this.lite = false; this.acc = new Accum(THREE, R); this.still = false; this.dof = 0; this.moved = 0; this.tween = null;
    this.cam = new THREE.PerspectiveCamera(20, 1, 2, 9000);   // 画角を狭めて、真上から見たときの部品の傾きを抑える
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2c30, 0.16));
    const sun = this.sun = new THREE.DirectionalLight(0xfff6ea, 1.15); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3;
    this.scene.add(sun); this.scene.add(sun.target);
    const under = new THREE.DirectionalLight(0xffffff, 0.55); under.position.set(0.3, -1, -0.2); this.scene.add(under);
    const floor = this.floor = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.ShadowMaterial({ opacity: 0.09 }));   // 床は影だけを受ける
    floor.rotation.x = -Math.PI / 2; floor.position.y = -22; floor.receiveShadow = true; this.scene.add(floor);
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.ray = new THREE.Raycaster();
    this.az = -0.5; this.el = 0.72; this.dist = 400; this.target = new THREE.Vector3();
    this.explode = 0; this.board = null; this.texAt = 0; this.style = 'design'; this.pour = 0; this.finish = 'green'; this.xray = null;
    this.small = matchMedia('(max-width: 760px), (pointer: coarse) and (max-height: 500px)').matches;   // スマートフォン：メモリを抑える
    this.maxTex = Math.min(this.small ? 4096 : 8192, R.capabilities.maxTextureSize || 4096); if (this.small) sun.shadow.mapSize.set(2048, 2048);
  }
  setBack(kind) { if (!this.ok || this.back === kind) return; this.back = kind; this.scene.background.dispose(); this.scene.background = backdrop(this.THREE, kind); this.renderer.toneMappingExposure = kind === 'light' ? 1.12 : 1; this.dirty = true; }
  // 描画の質：軽量では影の計算をやめ、解像度を等倍に抑える
  setLite(on) { if (!this.ok || this.lite === on) return; this.lite = on; this.renderer.shadowMap.autoUpdate = !on; this.sun.castShadow = !on; this.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); this.resize(this.w, this.h, this.dpr); }
  resize(w, h, dpr) { if (!this.ok) return; this.w = w; this.h = h; this.dpr = dpr; this.renderer.setPixelRatio(this.lite ? 1 : dpr); this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.dirty = true; }
  // 基板全体が入る視点。aspect: 画面の横 ÷ 縦。縦長の画面では、基板を奥へ向けて大きく見せる
  fit(aspect) {
    const b = this.board, tall = aspect < 0.95, v = { x: b.w / 2, z: b.gridH / 2 + 4, el: tall ? 0.8 : 0.72, az: tall ? -1.12 : -0.5 };
    // センサー基板は、フレックスケーブルの先のセンサーモジュールまで画面に入れる
    const fc = b.meta && /^sensor/.test(b.meta.kind) ? b.comps.find(q => q.part.family === 'fpc') : null; let w = b.w * 1.05;
    if (fc) { const n = fpcAxes(b, fc).out; v.x += n[0] * 32; v.z += n[1] * 32; w = (b.w + 75) * 0.95; }
    v.d = aspect >= 1.3 ? Math.max(w, fc ? 0 : b.gridH * 2.2) * 2.4 : tall ? w * 1.12 / (0.3527 * aspect) : Math.max(w, fc ? 0 : b.gridH * 2.2) * 1.49 / (0.3527 * aspect); return v;
  }
  frameAll() { if (!this.board) return; const v = this.fit(this.cam.aspect); this.target.set(v.x, 0, v.z); this.dist = v.d; this.el = v.el; this.az = v.az; this.dirty = true; }
  side() { return this.el >= 0 ? 'T' : 'B'; }
  orbit(dx, dy) { this.tween = null; this.az -= dx * 0.006; this.el = Math.max(-1.5, Math.min(1.5, this.el + dy * 0.006)); this.dirty = true; }
  pan(dx, dy) { this.tween = null; const k = this.dist / 1450, c = Math.cos(this.az), s = Math.sin(this.az); this.target.x -= (c * dx + s * dy) * k; this.target.z -= (-s * dx + c * dy) * k; this.dirty = true; }
  zoom(f) { this.tween = null; this.dist = Math.max(40, Math.min(4000, this.dist * f)); this.dirty = true; }
  focus(x, y, d) { this.target.set(x, 0, y); if (d) this.dist = d; this.dirty = true; }
  updateCam() {
    const c = this.cam, t = this.target, ce = Math.cos(this.el);
    c.position.set(t.x + this.dist * ce * Math.sin(this.az), t.y + this.dist * Math.sin(this.el), t.z + this.dist * ce * Math.cos(this.az));
    c.up.set(0, 1, 0); c.lookAt(t);
    // 主光源は視点と一緒に回す：どこから見ても、光が基板に正面から映り込んで白くならない
    if (this.sunAt && this.board) { const a = this.az + 0.5, cs = Math.cos(a), sn = Math.sin(a), o = this.sunAt, q = this.sun.target.position; this.sun.position.set(q.x + o.x * cs + o.z * sn, o.y, q.z - o.x * sn + o.z * cs); this.sun.updateMatrixWorld(); }
    // 奥行きの精度：手前の描画限界を基板のすぐ手前まで寄せる。固定値のままだと、基板表面と配線の層（0.01mm 差）が
    // 区別できず、視点を動かすたびにちらつく
    const R = this.board ? Math.hypot(this.board.w, this.board.h) + 80 : 400, near = Math.max(2, this.dist - R), far = this.dist + R * 12;
    if (Math.abs(c.near - near) > near * 0.02 || Math.abs(c.far - far) > far * 0.02) { c.near = near; c.far = far; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
  aim(sx, sy) { this.updateCam(); this.ray.setFromCamera({ x: sx / this.w * 2 - 1, y: -(sy / this.h) * 2 + 1 }, this.cam); }
  // 画面上の点にある部品
  pick(sx, sy) {
    if (!this.ok || !this.board) return null;
    this.aim(sx, sy);
    const hits = this.ray.intersectObjects(this.meshes.map(m => m.mesh));
    for (const h of hits) { const m = this.meshes.find(q => q.mesh === h.object), c = m && m.map[h.instanceId]; if (c) return c; }
    return null;
  }
  // 画面上の点を、見えている側の基板面の座標へ
  point(sx, sy) {
    if (!this.ok || !this.board) return null;
    this.aim(sx, sy);
    const o = this.ray.ray.origin, d = this.ray.ray.direction, y = this.layerY(this.side() === 'T' ? 0 : 3);
    if (Math.abs(d.y) < 1e-6) return null;
    const t = (y - o.y) / d.y; if (t <= 0) return null;
    return { x: o.x + d.x * t, y: o.z + d.z * t };
  }
  layerY(i) { const e = this.explode; return [T + 0.01 + 20 * e, 0.27 + 7 * e, -0.27 - 7 * e, -T - 0.01 - 20 * e][i]; }

  setBoard(b, S) {
    if (!this.ok) return;
    const THREE = this.THREE, first = !this.board || this.board.w !== b.w || this.board.gridH !== b.gridH;
    if (this.board === b && this.nComps === b.comps.length && this.planes) { this.buildLabels(); this.paint(S); this.sync(S); return; }   // 部品数が同じなら描き直すだけ
    this.board = b; this.nComps = b.comps.length; this.flex = null; this.dropMate();
    while (this.root.children.length) { const m = this.root.children.pop(); m.geometry && m.geometry.dispose(); if (m.material) { m.material.map && m.material.map.dispose(); m.material.dispose(); } }
    const W = b.w, H = b.gridH;
    this.sc = Math.max(3, Math.min(8, Math.floor(4096 / Math.max(W, H))));                    // 内層
    this.scOut = Math.max(3, Math.min(20, Math.floor(this.maxTex / Math.max(W, H))));     // 表は高精細に（裏は少し抑える）
    this.slabMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: edgeTexture(THREE, this.finish), roughness: 0.7, metalness: 0, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });   // 断面は層の縞模様
    const slab = new THREE.Mesh(new THREE.BoxGeometry(W, 2 * T - 0.04, b.h), this.slabMat); slab.position.set(W / 2, 0, b.h / 2); slab.castShadow = true; this.root.add(slab);
    if (b.tab) { // カードエッジ：キー溝（x0+11〜13）を避けて 2 枚に分ける
      const t = b.tab;
      for (const [xa, xb] of [[t.x0, t.x0 + keyOf(t)[0]], [t.x0 + keyOf(t)[1], t.x1]]) { const tb = new THREE.Mesh(new THREE.BoxGeometry(xb - xa, 2 * T - 0.04, t.h), this.slabMat); tb.position.set((xa + xb) / 2, 0, b.h + t.h / 2); tb.castShadow = true; this.root.add(tb); }
      const nk = new THREE.Mesh(new THREE.BoxGeometry(keyOf(t)[1] - keyOf(t)[0], 2 * T - 0.04, 1), this.slabMat); nk.position.set(t.x0 + (keyOf(t)[0] + keyOf(t)[1]) / 2, 0, b.h + 0.5); this.root.add(nk);
    }
    this.bracket = null;
    if (b.meta && b.meta.kind === 'gpu') { // ブラケット：コネクタの開口と通気スリットつきの板金
      const sh = new THREE.Shape(); sh.moveTo(-5, -12); sh.lineTo(b.h + 4, -12); sh.lineTo(b.h + 4, 28); sh.lineTo(-5, 28); sh.closePath();
      const hole = (u0, v0, u1, v1) => { const h = new THREE.Path(), r = Math.min(0.9, (v1 - v0) / 2, (u1 - u0) / 2); h.moveTo(u0 + r, v0); h.lineTo(u1 - r, v0); h.quadraticCurveTo(u1, v0, u1, v0 + r); h.lineTo(u1, v1 - r); h.quadraticCurveTo(u1, v1, u1 - r, v1); h.lineTo(u0 + r, v1); h.quadraticCurveTo(u0, v1, u0, v1 - r); h.lineTo(u0, v0 + r); h.quadraticCurveTo(u0, v0, u0 + r, v0); sh.holes.push(h); };
      for (const c of b.comps) if (c.fixed && (c.part.family === 'dp' || c.part.family === 'hdmi') && c.x < 14) { const B = compBox(c), hgt = heightOf(c.part), m = (B.y1 - B.y0) * 0.09; hole(B.y0 + m, T + 0.7, B.y1 - m, T + hgt - 0.5); }
      for (let row = 0; row < 3; row++) for (let u = 4; u + 13 < b.h - 2; u += 16.5) hole(u, 13 + row * 4.4, u + 13, 15.4 + row * 4.4);
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.7, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.15, bevelSegments: 2 });
      geo.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, -3.1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));   // 形状の (u,v,奥行) を 3D の (z,y,x) へ
      const br = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x8b9096, metalness: 0.9, roughness: 0.42, transparent: true, opacity: 0.4, side: THREE.DoubleSide }));
      // 上端の折り返し（ケースへねじ止めする部分）と、コネクタ両脇のねじ
      const fl = new THREE.Mesh(new THREE.BoxGeometry(11, 1, b.h + 9), br.material); fl.position.set(-8.4, 28, (b.h - 1) / 2); br.add(fl);
      for (const c of b.comps) if (c.fixed && (c.part.family === 'dp' || c.part.family === 'hdmi') && c.x < 14) { const B = compBox(c); for (const z of [B.y0 - 1.6, B.y1 + 1.6]) { const q = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 0.9, 20), br.material); q.rotation.z = Math.PI / 2; q.position.set(-3.6, T + 4, z); br.add(q); } }
      this.root.add(br); this.bracket = br;
    }
    this.planes = [];
    for (const kind of ['top', 1, 2, 'bottom']) {
      const outer = typeof kind === 'string', sc = outer ? (kind === 'top' ? this.scOut : Math.min(14, this.scOut)) : this.sc;
      const cv = document.createElement('canvas'); cv.width = Math.round(W * sc); cv.height = Math.round(H * sc);
      const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 8;
      let mat, aux = null, auxCv = null;
      if (outer) { // 表裏は光を受ける素材：凹凸・粗さ・金属度のマップで、レジストの艶と金パッドの反射を出す
        auxCv = document.createElement('canvas'); auxCv.width = Math.round(W * sc / 2); auxCv.height = Math.round(H * sc / 2);
        aux = new THREE.CanvasTexture(auxCv); aux.anisotropy = 4;
        mat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: aux, bumpScale: 0.05, roughnessMap: aux, metalnessMap: aux, roughness: 1, metalness: 1, envMapIntensity: 0.6, side: THREE.DoubleSide, transparent: true, alphaTest: 0.5 });
      } else mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, transparent: true, alphaTest: 0.02, depthWrite: false, toneMapped: false });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat); m.rotation.x = -Math.PI / 2; m.position.set(W / 2, 0, H / 2); m.renderOrder = outer ? 0 : 2; m.receiveShadow = outer;
      this.root.add(m); this.planes.push({ kind, cv, tex, mesh: m, sc, aux, auxCv });
    }
    // 部品：不透明の箱、半透明の箱（固定コネクタ・BGA）、円筒（電解コンデンサ）とその天面
    const n = b.comps.length + 16;
    const mk = (geo, cap, shadow, opt) => {
      const mesh = new THREE.InstancedMesh(geo, partMaterial(THREE, !!geo.userData.bevel, opt), cap); mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.frustumCulled = false; this.root.add(mesh);
      const mat = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); geo.setAttribute('aMat', mat);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);   // 先に用意しておかないと、最初に空だった形の色が反映されない
      return { mesh, map: [], mat };
    };
    this.mBox = mk(bevelBox(THREE, 2), n * 4 + 400, true);
    this.mGlass = mk(bevelBox(THREE, 1), n, true, { transparent: true, opacity: 0.5, depthWrite: false });
    this.mCan = mk(lathe(THREE, [[0, -0.5], [0.47, -0.5], [0.5, -0.47], [0.5, -0.36], [0.47, -0.33], [0.47, -0.31], [0.5, -0.28], [0.5, 0.44], [0.485, 0.475], [0.45, 0.5], [0.415, 0.49], [0, 0.49]], 40), n, true);   // 缶：下のくびれと巻き締めの縁
    this.mCap = mk(lathe(THREE, [[0.5, -0.5], [0.5, 0.5], [0, 0.5]], 32), n * 2, false);
    // 端子・足（金属）、面取りした角柱（インダクタ）、コンデンサ天面の極性マーク
    this.mLeg = mk(bevelBox(THREE, 1), n * 8, false);
    this.mOct = mk(lathe(THREE, [[0, -0.5], [0.5, -0.5], [0.5412, -0.44], [0.5412, 0.36], [0.522, 0.44], [0.47, 0.5], [0, 0.5]], 8, Math.PI / 8), n * 2, true);
    this.mSec = mk(new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 1, false, 0.4, 2.1), n, false);
    this.mGlass.mesh.renderOrder = 3;
    this.meshes = [this.mBox, this.mGlass, this.mCan, this.mOct, this.mLeg];
    this.all = [this.mBox, this.mGlass, this.mCan, this.mCap, this.mLeg, this.mOct, this.mSec];
    // 部品の根元の影（表と裏）と、床のぼけた影
    this.contact = ['T', 'B'].map(side => {
      const cv = document.createElement('canvas'), sc = 4; cv.width = Math.round(W * sc); cv.height = Math.round(H * sc);
      const tex = new THREE.CanvasTexture(cv), m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2; m.position.set(W / 2, 0, H / 2); m.renderOrder = 1; this.root.add(m); return { side, cv, sc, tex, m };
    });
    this.contactKey = ''; this.floorSh = floorShadow(THREE, W, H); this.root.add(this.floorSh);
    // 線：接続線、強調ネット、選択枠、領域
    const line = (max, color, opacity, vc) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 6), 3));
      if (vc) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(max * 6), 3));
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, vertexColors: !!vc, depthTest: false, toneMapped: false })); l.frustumCulled = false; l.renderOrder = 5; this.root.add(l);
      return { l, max, n: 0, pos: g.attributes.position.array, col: vc ? g.attributes.color.array : null };
    };
    this.labSig = null; this.labMesh = null; this.buildLabels();
    this.lRats = line(3000, 0xffffff, 1, true); this.lWire = line(30000, 0xffffff, 1, true);
    // 発光のにじみ：線の両側へ色が消えていく帯を加算合成で重ねる
    { const max = 33000, g = new THREE.BufferGeometry(), idx = new Uint32Array(max * 12);
      for (let i = 0; i < max; i++) idx.set([0, 1, 3, 1, 4, 3, 1, 2, 4, 2, 5, 4].map(v => v + i * 6), i * 12);
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 18), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(max * 18), 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
      m.frustumCulled = false; m.renderOrder = 4.5; this.root.add(m); this.glow = { m, max, n: 0, pos: g.attributes.position.array, col: g.attributes.color.array }; } this.lHi = line(6000, 0xffffff, 1); this.lSel = line(1200, 0xffffff, 1); this.lReg = line(3000, 0xffffff, 0.95, true);
    // 基板の縁
    const o = [[0, 0], [W, 0], [W, b.h]]; if (b.tab) { const t = b.tab; o.push([t.x1, b.h], [t.x1, b.h + t.h], [t.x0, b.h + t.h], [t.x0, b.h]); } o.push([0, b.h]);
    const og = new THREE.BufferGeometry().setFromPoints(o.map(p => new THREE.Vector3(p[0], 0, p[1])));
    this.edge = new THREE.LineLoop(og, new THREE.LineBasicMaterial({ color: 0xb9d2c4, transparent: true, opacity: 0.7 })); this.root.add(this.edge);
    { const c = this.sun.shadow.camera, q = Math.hypot(W, H) / 2 + 30; c.left = -q; c.right = q; c.top = q; c.bottom = -q; c.near = 10; c.far = W * 4 + 400; c.updateProjectionMatrix(); }   // 影の範囲を基板に合わせて絞り、輪郭を細かくする
    this.sunAt = { x: -W * 0.85, y: W * 1.15, z: -W * 0.6 }; this.sun.position.set(W / 2 - W * 0.85, W * 1.15, H / 2 - W * 0.6); this.sun.target.position.set(W / 2, 0, H / 2);
    this.paint(S); this.sync(S);
    if (first) this.frameAll();
  }
  // 冷却機構を半透明で重ねる。info は coolerCheck() の結果（null で消す）
  // 水冷：銅のコールドプレート、透明カバー、流れの表示（粒と羽根車）、チューブ、2〜3 連ファンのラジエーター
  buildLiquid(g, info, alu, y1, fade) {
    const THREE = this.THREE, r = info.rect, W = r.x1 - r.x0, D = r.y1 - r.y0, zc = (r.y0 + r.y1) / 2, h = info.heat;
    const solid = this.solid, mat = (c, o, extra) => solid && o > 0.2 && !(extra && extra.emissive) ? new THREE.MeshStandardMaterial(Object.assign({ color: c, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.2 }, extra)) : new THREE.MeshStandardMaterial(Object.assign({ color: c, transparent: true, opacity: o * fade, depthWrite: false, side: THREE.DoubleSide, roughness: 0.3, metalness: 0.2 }, extra));
    const box = (w, hh, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m); o.position.set(x, y, z); g.add(o); return o; };
    const cu = new THREE.MeshStandardMaterial({ color: 0xb5602f, metalness: 1, roughness: 0.3, transparent: fade < 1, opacity: fade < 1 ? 0.5 : 1, depthWrite: fade === 1 });
    box(W, 4, D, cu, r.x0 + W / 2, y1 + 2, zc);                                  // 銅板
    box(W, 10, D, mat(0xcfeaff, 0.07), r.x0 + W / 2, y1 + 9, zc);                                // 透明カバー
    const lanes = 5, pad = 9, lz = i => r.y0 + pad + (D - 2 * pad) * i / (lanes - 1), xa = r.x0 + 14, xb = r.x1 - 14;
    const water = mat(0x0a86d0, 0.7, { emissive: 0x0a5fb0, emissiveIntensity: 0.55, metalness: 0, roughness: 0.12 });
    for (let i = 0; i < lanes; i++) box(xb - xa, 3, 5, water, (xa + xb) / 2, y1 + 5.6, lz(i));   // 水路
    for (const x of [xa, xb]) box(7, 3, D - 2 * pad + 5, water, x, y1 + 5.6, zc);                // 両端の分配路
    const dir = h.flowDir === 'bracket' ? 1 : -1, xi = dir > 0 ? xa : xb, xo = dir > 0 ? xb : xa;
    // 流れる粒：入口は青、出口は温まった色
    const per = 9, pm = new THREE.InstancedMesh(new THREE.SphereGeometry(1.25, 10, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95 * fade, depthWrite: false }), lanes * per);
    pm.frustumCulled = false; g.add(pm);
    // 流れの表示（羽根車）：出口の手前で回る
    const wheel = new THREE.Group(); wheel.position.set(xo - dir * 16, y1 + 9.5, zc);
    wheel.add(new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 5, 12), mat(0xf2f4f6, 0.95)));
    for (let k = 0; k < 6; k++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(7, 4, 0.9), mat(0xff6b3d, 0.95, { emissive: 0xff5a2a, emissiveIntensity: 0.5 })); const a = k / 6 * Math.PI * 2; bl.position.set(Math.cos(a) * 4.4, 0, Math.sin(a) * 4.4); bl.rotation.y = -a; wheel.add(bl); }
    g.add(wheel);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 6, 32, 1, true), alu(0.8, 0x2a2d31)); ring.position.copy(wheel.position); g.add(ring);
    // 継手とチューブ、ラジエーター
    const nf = info.fans, RL = 120 * nf + 36, rx = r.x0 + W / 2, rz = r.y0 - 120, ry = -8;
    box(RL, 27, 120, alu(0.85, solid ? 0x4a5057 : 0x1d2024), rx, ry + 13.5, rz);
    const fins = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 26, 112), alu(0.5, 0x6d7780), Math.floor((RL - 30) / 3)), M = new THREE.Matrix4();
    for (let i = 0; i < fins.count; i++) { M.makeTranslation(rx - (RL - 30) / 2 + i * 3, ry + 13.5, rz); fins.setMatrixAt(i, M); } fins.frustumCulled = false; g.add(fins);
    const dark = o => mat(solid ? 0x0b0c0e : 0x59616a, o, { roughness: 0.6, metalness: 0 }), rad = 56;
    for (let i = 0; i < nf; i++) {
      const f = new THREE.Group(); f.position.set(rx + (i - (nf - 1) / 2) * 120, ry + 27 + 12.5, rz);
      if (solid) { const m = new THREE.MeshStandardMaterial({ color: 0x0f1113, roughness: 0.46, metalness: 0.1 }); for (const y of [-10.7, 10.7]) { const q = new THREE.Mesh(plate(THREE, 119.5, 119.5, 3.6, 7, [[0, 0, rad + 0.6]], 0.5), m); q.position.set(f.position.x, f.position.y + y, rz); g.add(q); } } else box(120, 25, 120, dark(0.25), f.position.x, f.position.y, rz);
      const rg = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 25, 48, 1, true), dark(0.55)); rg.position.copy(f.position); g.add(rg);
      f.add(new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.27, rad * 0.27, 14, 24), dark(0.9)));
      f.add(new THREE.Mesh(fanBlades(THREE, rad), dark(0.75)));
      g.add(f); this.fans.push(f);
    }
    const hot = new THREE.Color(0xf0521a), cold = new THREE.Color(0x1187e8);
    const tube = (x, col, px) => {
      const fit = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 14, 20), alu(0.95, 0xb9bfc6)); fit.position.set(x, y1 + 14 + 7, zc); g.add(fit);
      const c = new THREE.CatmullRomCurve3([new THREE.Vector3(x, y1 + 28, zc), new THREE.Vector3(x, y1 + 52, zc - 18), new THREE.Vector3((x + px) / 2, y1 + 50, r.y0 - 30), new THREE.Vector3(px, ry + 30, rz + 74), new THREE.Vector3(px, ry + 14, rz + 60)]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 40, 5.5, 12), mat(col.getHex(), solid ? 0.8 : 0.55, { emissive: col.getHex(), emissiveIntensity: 0.35, metalness: 0, roughness: solid ? 0.12 : 0.3 })));
    };
    tube(xi, cold, rx - dir * (RL / 2 - 14)); tube(xo, hot, rx + dir * (RL / 2 - 14));
    this.flowAnim = { pm, lanes, per, lz, xa, xb, dir, y: y1 + 6.2, wheel, speed: h.flow, t: 0, cold, hot, tmp: new THREE.Color(), M: new THREE.Matrix4() };
  }
  // センサー基板：FPC コネクタから伸びるフレックスケーブルと、その先の光学センサーモジュール（別基板）を描く
  buildFlex() {
    const THREE = this.THREE, b = this.board;
    if (this.flex && this.flex.g.parent) { this.root.remove(this.flex.g); this.flex.g.traverse(o => { o.geometry && o.geometry.dispose(); o.material && o.material.dispose(); }); }
    this.flex = null;
    const c = b && b.meta && /^sensor/.test(b.meta.kind) ? b.comps.find(q => q.part.family === 'fpc') : null; if (!c) return;
    const g = new THREE.Group(), key = `${c.x},${c.y},${c.rot},${c.side}`, yT = this.layerY(0);
    // コネクタの長手方向 (ax) と、ケーブルが出ていく向き (out)。基板の中心から遠い側へ出す
    const along = c.rot % 180 ? [0, 1] : [1, 0], nrm = [along[1], -along[0]], sgn = (c.x - b.w / 2) * nrm[0] + (c.y - b.h / 2) * nrm[1] >= 0 ? 1 : -1, out = [nrm[0] * sgn, nrm[1] * sgn];
    const up = c.side === 'T' ? 1 : -1, P = (d, h) => new THREE.Vector3(c.x + out[0] * d, (up > 0 ? this.layerY(0) : this.layerY(3)) + h, c.y + out[1] * d), G0 = this.guest;
    // 相手の基板があるときは、その端子まで。反対面の端子には下（上）からもぐり込む
    const other = G0 ? (this.mate.b.side === 'T' ? 1.2 : -1.2) + (this.mate.b.side === 'T' ? T : -T) + G0.root.position.y - (up > 0 ? T : -T) : 2.9;
    const curve = new THREE.CatmullRomCurve3(G0 ? [P(0.5, up * 1.2), P(6, up * 1.4), P(14, up * 5), P(CABLE * 0.5, up * 8.5), P(CABLE - 14, other + 1.5), P(CABLE - 6, other), P(CABLE - 0.5, other)] : [P(0.5, up * 1.2), P(6, up * 1.4), P(14, up * 6), P(24, up * 11), P(34, up * 8), P(42, up * 3.4), P(47, up * 2.9)]);
    const N = 60, w = 11.5, pos = [], idx = [];
    for (let i = 0; i <= N; i++) { const p = curve.getPoint(i / N); for (const s of [-1, 1]) pos.push(p.x + along[0] * s * w / 2, p.y, p.z + along[1] * s * w / 2); if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); rg.setIndex(idx); rg.computeVertexNormals();
    const rib = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0xa4600f, roughness: 0.32, metalness: 0.1, envMapIntensity: 0.7, side: THREE.DoubleSide })); rib.castShadow = true; g.add(rib);
    // ケーブル上の配線（銅色の細い筋）
    const lp = []; for (let k = -4; k <= 4; k++) for (let i = 0; i < N; i++) { const p = curve.getPoint(i / N), q = curve.getPoint((i + 1) / N), o = k * 1.1; lp.push(p.x + along[0] * o, p.y + 0.06, p.z + along[1] * o, q.x + along[0] * o, q.y + 0.06, q.z + along[1] * o); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lp), 3)); g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xf0c078, transparent: true, opacity: 0.8 })));
    this.root.add(g); this.flex = { g, key }; this.dirty = true;
  }
  // イメージセンサーの上のレンズ：角形のマウント、段つきの鏡筒、奥まった前玉
  buildLens() {
    const THREE = this.THREE, b = this.board, c = b.comps.find(q => q.part.family === 'imgsensor'), key = c ? `${c.x},${c.y},${c.side}` : ''; if ((this.lens ? this.lens.key : '') === key && (!this.lens || this.lens.g.parent)) return;
    if (this.lens && this.lens.g.parent) this.root.remove(this.lens.g); this.lens = null; if (!c) return;
    const g = new THREE.Group(), blk = (o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: 0x1a1c1f, roughness: 0.42, metalness: 0.5, side: THREE.DoubleSide }, o)), put = (geo, m, y) => { const q = new THREE.Mesh(geo, m); q.position.y = y; q.castShadow = q.receiveShadow = true; g.add(q); };
    put(plate(THREE, 17.5, 17.5, 6, 2.5, [[0, 0, 5.8]], 0.5), blk({ metalness: 0.1, roughness: 0.55 }), 3);
    put(lathe(THREE, [[5.2, 5.5], [7.6, 5.5], [7.6, 6.2], [7.2, 6.5], [7.2, 8], [7.6, 8.3], [7.6, 12.6], [7.3, 13], [6.4, 13], [5.6, 11.8], [5.2, 11.8], [5.2, 5.5]], 56), blk(), 0);
    for (let k = 0; k < 40; k++) { const a = k / 40 * Math.PI * 2, q = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3, 0.35), blk()); q.position.set(Math.cos(a) * 7.65, 10.4, Math.sin(a) * 7.65); q.rotation.y = -a; g.add(q); }   // ピントリングのローレット
    put(new THREE.SphereGeometry(9, 40, 12, 0, Math.PI * 2, 0, Math.asin(5.3 / 9)), new THREE.MeshStandardMaterial({ color: 0x1c1440, roughness: 0.03, metalness: 0.9, envMapIntensity: 1.6 }), 11.6 - 9 * Math.cos(Math.asin(5.3 / 9)));   // 前玉（コーティングの紫）
    g.position.set(c.x, this.layerY(0), c.y); this.root.add(g); this.lens = { g, key };
  }
  // 3D モデルを OBJ 形式（文字列）で書き出す。単位 mm、Z が上。配線の模様・文字・発光の線は含めない
  exportObj() {
    if (!this.ok || !this.board) return '';
    const THREE = this.THREE, v = new THREE.Vector3(), M = new THREE.Matrix4();
    const skip = new Set([this.glow && this.glow.m, this.labMesh, this.floorSh, ...this.contact.map(q => q.m), ...this.planes.map(p => p.mesh)]);
    const grp = {};   // 基板・部品・冷却機構・ケーブルの 4 つにまとめる（読み込んだ側で扱いやすいように）
    this.root.updateMatrixWorld(true);
    const emit = (geo0, mat, name) => {
      const geo = geo0.userData.plain || geo0;   // 角を丸めた箱は、単純な箱として書き出す
      const pos = geo.attributes.position, idx = geo.index, tri = idx ? idx.count / 3 : pos.count / 3, range = geo.drawRange;
      const t0 = Math.floor((range.start || 0) / 3), t1 = Math.min(tri, isFinite(range.count) ? t0 + Math.floor(range.count / 3) : tri);
      if (Math.abs(mat.determinant()) < 1e-9 || t1 <= t0) return;
      const q = grp[name] || (grp[name] = { v: [], f: [], n: 0 }), base = q.n;
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mat); q.v.push(`v ${v.x.toFixed(3)} ${(-v.z).toFixed(3)} ${v.y.toFixed(3)}`); }
      for (let t = t0; t < t1; t++) { const a = idx ? idx.getX(t * 3) : t * 3, b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2; q.f.push([a + base, b + base, c + base]); }
      q.n += pos.count;
    };
    const under = (o, g) => { for (let p = o.parent; p; p = p.parent) if (p === g) return true; return false; };
    this.root.traverse(o => {
      if (!o.isMesh || skip.has(o) || !o.visible || (o.parent && !o.parent.visible)) return;
      const name = this.cool && under(o, this.cool) ? 'cooler' : this.flex && under(o, this.flex.g) ? 'flex' : o.isInstancedMesh ? 'parts' : 'board';
      if (o.isInstancedMesh) { for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); emit(o.geometry, M, name); } }
      else emit(o.geometry, o.matrixWorld, name);
    });
    const out = ['# GPU基板スタジオ 3D モデル（単位 mm、Z 上）']; let off = 1;
    for (const [name, q] of Object.entries(grp)) { out.push('o ' + name); for (const l of q.v) out.push(l); for (const f of q.f) out.push(`f ${f[0] + off} ${f[1] + off} ${f[2] + off}`); off += q.n; }
    return out.join('\n') + '\n';
  }
  setCooler(info) {
    const THREE = this.THREE; if (!this.ok || !this.board) return;
    if (this.cool) { this.root.remove(this.cool); this.cool.traverse(o => { o.geometry && o.geometry.dispose(); o.material && o.material.dispose(); }); }
    this.cool = null; this.fans = []; this.flowAnim = null; this.coolInfo = info; this.dirty = true;
    if (!info) return;
    const g = this.cool = new THREE.Group(), r = info.rect, y1 = T + info.top, top = y1 + info.fin;
    const fade = this.heat ? 0.3 : 1;   // 温度の色分け中は、下の部品が見えるように薄くする
    const solid = this.solid = !!info.solid && !this.heat; this.still = solid;
    const alu = (o, c = 0xc3cad1) => solid ? new THREE.MeshStandardMaterial({ color: c, metalness: 0.95, roughness: 0.34, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ color: c, metalness: 0.75, roughness: 0.35, envMapIntensity: 0.6, transparent: true, opacity: o * fade, depthWrite: false, side: THREE.DoubleSide });
    // ベースプレート：2mm の升目のうち、切り欠きにかからない所だけ上下の面を張る
    const P = [], st = 2, cut = (x, z) => info.cuts.some(q => x + st > q.x0 && x < q.x1 && z + st > q.y0 && z < q.y1);
    for (let z = r.y0; z < r.y1 - 0.01; z += st) for (let x = r.x0; x < r.x1 - 0.01; x += st) {
      if (cut(x, z)) continue;
      const xa = Math.min(x + st, r.x1), za = Math.min(z + st, r.y1);
      for (const y of [T + info.und[info.zoneOf(x + st / 2, z + st / 2)], y1]) P.push(x, y, z, xa, y, z, xa, y, za, x, y, z, xa, y, za, x, y, za);
    }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); bg.computeVertexNormals();
    g.add(new THREE.Mesh(bg, alu(0.3)));
    // GPU に当たる受熱面（銅）
    const gB = compBox(info.gpu), cw = (gB.x1 - gB.x0) * 0.5, cd = (gB.y1 - gB.y0) * 0.5;
    const cp = new THREE.Mesh(new THREE.BoxGeometry(cw, Math.max(0.3, info.und.base - info.gpuTop + 0.3), cd), alu(0.75, 0xb5602f)); cp.position.set(info.gpu.x, T + (info.gpuTop + info.und.base) / 2 + 0.15, info.gpu.y); g.add(cp);
    if (info.backOn) { // 裏面のバックプレート
      const bp = new THREE.Mesh(new THREE.BoxGeometry(this.board.w - 2, 1.5, this.board.h - 2), alu(0.32, 0x8d949b)); bp.position.set(this.board.w / 2, -T - info.back - 0.75, this.board.h / 2); g.add(bp);
    }
    if (info.type === 'liquid') { this.buildLiquid(g, info, alu, y1, fade); this.finishCool(g); return; }
    // フィン
    const n = Math.floor((r.x1 - r.x0) / 2), fins = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, info.fin, r.y1 - r.y0), alu(0.13), n), M = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { M.makeTranslation(r.x0 + 1 + i * 2, y1 + info.fin / 2, (r.y0 + r.y1) / 2); fins.setMatrixAt(i, M); }
    fins.frustumCulled = false; g.add(fins);
    // ファン
    const rad = info.heat.fan.rad, dark = (o) => solid ? new THREE.MeshStandardMaterial({ color: info.color === 'white' ? 0x9b9d9c : 0x0b0c0e, roughness: 0.38, metalness: 0.1, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6, transparent: true, opacity: o * fade, depthWrite: false, side: THREE.DoubleSide });
    for (let i = 0; i < info.fans; i++) {
      const f = new THREE.Group(); f.position.set(info.heat.fan.xs[i], top + 7.5, (r.y0 + r.y1) / 2);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 14, 48, 1, true), dark(0.45)); g.add(ring); ring.position.copy(f.position);
      f.add(new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.27, rad * 0.27, 10, 24), dark(0.8)));
      f.add(new THREE.Mesh(fanBlades(THREE, rad), dark(0.6)));
      g.add(f); this.fans.push(f);
    }
    if (solid) this.buildShroud(g, info, top, rad);
    // ヒートパイプ：GPU の上からベースプレートの両端へ伸びる銅管
    for (let i = 0; i < info.heat.pipes; i++) {
      const z = info.gpu.y + (i - (info.heat.pipes - 1) / 2) * 7.5; if (z < r.y0 + 4 || z > r.y1 - 4) continue;
      const pp = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, r.x1 - r.x0 - 8, 16), alu(0.6, 0xb5602f)); pp.rotation.z = Math.PI / 2; pp.position.set((r.x0 + r.x1) / 2, y1 + 3.2, z); g.add(pp);
    }
    this.finishCool(g);
  }
  finishCool(g) {   // 半透明のものは最後に描き、不透明のものは影を落とす
    g.traverse(o => { if (!o.isMesh) return; const t = o.material.transparent; o.renderOrder = t ? 6 : 0; if (!t) o.castShadow = o.receiveShadow = true; });
    this.root.add(g);
  }
  // 完成品表示の外装：ファンの開口をあけた天板、両側面のカバー、縁取り
  buildShroud(g, info, top, rad) {
    const THREE = this.THREE, r = info.rect, L = r.x1 - r.x0, D = r.y1 - r.y0, cx = (r.x0 + r.x1) / 2, cz = (r.y0 + r.y1) / 2, xs = info.heat.fan.xs;
    const pal = { black: [0x0c0e10, 0.46, 0.3, 0xa9afb6], white: [0xb9bbba, 0.42, 0, 0x8b9197], silver: [0x8d9399, 0.32, 0.95, 0x2a2d31] }[info.color] || [0x0c0e10, 0.46, 0.3, 0xa9afb6];
    const body = new THREE.MeshStandardMaterial({ color: pal[0], roughness: pal[1], metalness: pal[2] }), trim = new THREE.MeshStandardMaterial({ color: pal[3], roughness: 0.3, metalness: 1 }), acc = new THREE.MeshStandardMaterial({ color: 0xe59a5c, roughness: 0.4, metalness: 0.5 });
    const add = (geo, m, x, y, z) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); g.add(q); return q; };
    add(plate(THREE, L + 6, D + 5, 4, 7, xs.map(x => [x - cx, 0, rad + 1]), 0.9), body, cx, top + 12.6, cz);
    for (const s of [-1, 1]) {
      const h = Math.min(info.fin * 0.72 + 12, info.fin + 10), w = add(plate(THREE, L + 5, h, 2.6, 3, [], 0.7), body, cx, top + 11 - h / 2, cz + s * (D / 2 + 1.2)); w.rotation.x = Math.PI / 2;
      const t = add(plate(THREE, L * 0.62, 1.6, 0.8, 0.8, [], 0.25), acc, cx - L * 0.12, top + 11 - h * 0.55, cz + s * (D / 2 + 2.7)); t.rotation.x = Math.PI / 2;   // 側面の差し色
    }
    for (const x of xs) { add(new THREE.TorusGeometry(rad + 1.1, 0.7, 12, 96), trim, x, top + 14.6, cz).rotation.x = Math.PI / 2; add(new THREE.CylinderGeometry(rad * 0.2, rad * 0.22, 0.8, 48), trim, x, top + 12.9, cz); }
    for (let i = 0; i + 1 < xs.length; i++) for (const s of [-1, 1]) { const m = (xs[i] + xs[i + 1]) / 2, z = cz + s * D * 0.4, w = add(plate(THREE, 13, 2, 0.7, 0.9, [], 0.25), trim, m, top + 14.8, z); w.rotation.y = s * 0.9; const sc = add(new THREE.CylinderGeometry(1.7, 1.7, 1, 24), trim, m, top + 14.7, cz + s * (D / 2 - 5)); add(new THREE.CylinderGeometry(0.8, 0.8, 0.2, 6), body, m, top + 15.25, sc.position.z); }
  }
  // 刻印のアトラス（1 枚の画像に全部品ぶんを並べる）と、部品ごとの四角形を作る
  buildLabels() {
    const THREE = this.THREE, b = this.board;
    const items = []; for (const c of b.comps) { const l = labelOf(c); if (l) items.push({ c, l }); }
    const sig = this.style + '|' + items.map(q => q.c.part.id).join(',');
    if (sig === this.labSig) return;
    this.labSig = sig; this.labels = items;
    if (this.labMesh) { this.root.remove(this.labMesh); this.labMesh.geometry.dispose(); this.labMesh.material.map.dispose(); this.labMesh.material.dispose(); this.labMesh = null; }
    if (!items.length) return;
    const CW = 256, CH = 128, cols = Math.min(16, items.length), rows = Math.ceil(items.length / cols);
    const cv = document.createElement('canvas'); cv.width = cols * CW; cv.height = rows * CH;
    const ctx = cv.getContext('2d'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const uv = new Float32Array(items.length * 8), idx = [];
    items.forEach((q, i) => {
      const cx = (i % cols) * CW, cy = Math.floor(i / cols) * CH, L = q.l.lines.filter(Boolean), n = L.length;
      ctx.fillStyle = q.l.dark ? 'rgba(40,46,52,0.85)' : this.style === 'real' ? 'rgba(200,205,210,0.8)' : 'rgba(255,255,255,0.9)';
      L.forEach((t, j) => {
        let fs = q.l.big ? 86 : n === 1 ? 56 : n === 3 ? [26, 38, 22][j] : j === 0 ? 34 : 40;
        ctx.font = `700 ${fs}px "IBM Plex Mono", ui-monospace, Menlo, monospace`;
        const w = ctx.measureText(t).width; if (w > CW - 16) { fs *= (CW - 16) / w; ctx.font = `700 ${fs}px "IBM Plex Mono", ui-monospace, Menlo, monospace`; }
        ctx.fillText(t, cx + CW / 2, cy + CH * (n === 1 ? 0.5 : n === 3 ? [0.2, 0.52, 0.84][j] : j === 0 ? 0.3 : 0.7));
      });
      const u0 = cx / cv.width, u1 = (cx + CW) / cv.width, v1 = 1 - cy / cv.height, v0 = 1 - (cy + CH) / cv.height;
      uv.set([u0, v1, u1, v1, u1, v0, u0, v0], i * 8); idx.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4, i * 4 + 3, i * 4 + 2);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(items.length * 12), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 8;
    this.labMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.labMesh.frustumCulled = false; this.labMesh.renderOrder = 4; this.root.add(this.labMesh);
  }
  // 銅箔面のテクスチャを描き直す。outerOnly=true なら表裏だけ（ドラッグ中用）
  paint(S, outerOnly) {
    if (!this.ok || !this.board) return;
    if (!this.isGuest) this.dirty = true;
    if (this.edgeFin !== this.finish || !this.slabMat.map) { this.edgeFin = this.finish; this.slabMat.map && this.slabMat.map.dispose(); this.slabMat.map = edgeTexture(this.THREE, this.finish); }
    for (const p of this.planes) {
      const outer = typeof p.kind === 'string'; if (outerOnly && !outer) continue;
      const opt = { pour: this.pour, finish: this.finish, fast: !!outerOnly };
      drawLayerTexture(p.cv.getContext('2d'), this.board, p.kind, p.sc, opt); p.tex.needsUpdate = true;
      if (outer) {
        const real = this.finish !== 'ref', m = p.mesh.material;
        if (real && !outerOnly) { drawLayerTexture(p.auxCv.getContext('2d'), this.board, p.kind, p.sc / 2, { ...opt, aux: true }); p.aux.needsUpdate = true; }
        const want = real ? p.aux : null;
        if (m.bumpMap !== want) { m.bumpMap = m.roughnessMap = m.metalnessMap = want; m.roughness = real ? 1 : 0.7; m.metalness = real ? 1 : 0.05; m.needsUpdate = true; }
      }
    }
    this.texAt = performance.now(); this.dirty = true;
  }
  // 水平な線分に沿った発光の帯（幅 w mm、中心の明るさ k）
  glowSeg(x0, y, z0, x1, z1, c, w, k) {
    const Gw = this.glow; if (Gw.n >= Gw.max) return;
    let dx = x1 - x0, dz = z1 - z0; const d = Math.hypot(dx, dz); if (d < 1e-6) return;
    const px = -dz / d * w / 2, pz = dx / d * w / 2, i = Gw.n * 18, P = Gw.pos, C = Gw.col;
    P[i] = x0 + px; P[i + 1] = y; P[i + 2] = z0 + pz; P[i + 3] = x0; P[i + 4] = y; P[i + 5] = z0; P[i + 6] = x0 - px; P[i + 7] = y; P[i + 8] = z0 - pz;
    P[i + 9] = x1 + px; P[i + 10] = y; P[i + 11] = z1 + pz; P[i + 12] = x1; P[i + 13] = y; P[i + 14] = z1; P[i + 15] = x1 - px; P[i + 16] = y; P[i + 17] = z1 - pz;
    for (let v = 0; v < 6; v++) { const mid = v === 1 || v === 4 ? k : 0; C[i + v * 3] = c.r * mid; C[i + v * 3 + 1] = c.g * mid; C[i + v * 3 + 2] = c.b * mid; }
    Gw.n++;
  }
  seg(L, x0, y0, z0, x1, y1, z1, c) {
    if (L.n >= L.max) return; const i = L.n * 6;
    L.pos[i] = x0; L.pos[i + 1] = y0; L.pos[i + 2] = z0; L.pos[i + 3] = x1; L.pos[i + 4] = y1; L.pos[i + 5] = z1;
    if (L.col && c) { L.col[i] = L.col[i + 3] = c.r; L.col[i + 1] = L.col[i + 4] = c.g; L.col[i + 2] = L.col[i + 5] = c.b; }
    L.n++;
  }
  wireBox(L, B, y0, y1) { const w = B.x1 - B.x0, d = B.y1 - B.y0, h = y1 - y0; for (const e of EDGE) this.seg(L, B.x0 + e[0] * w, y0 + e[1] * h, B.y0 + e[2] * d, B.x0 + e[3] * w, y0 + e[4] * h, B.y0 + e[5] * d); }
  // 部品・線を現在の状態に合わせる（軽い処理。毎フレーム呼んでよい）
  // 組み立ての見せ方：u = 0（部品なし）〜 1（完成）。基板 → 小さい部品 → IC → 大きい部品 → 冷却機構の順に降りてくる
  setAsm(u) { this.asm = u; this.sync(this.lastS); }
  asmAt(c) {   // 部品 c の進み具合 0〜1
    if (this.asm == null) return 1; const b = this.board;
    if (this.asmB !== b || this.asmN !== b.comps.length) { this.asmB = b; this.asmN = b.comps.length; const k = q => { const f = q.part.family; return (q.side === 'B' ? 0 : q.part.pads.length <= 2 && !/^ind|^bulk/.test(f) ? 1 : f === 'gpu' ? 4 : f === 'vram' ? 3 : /^ind/.test(f) ? 5 : /^bulk/.test(f) ? 5.5 : q.part.th || /^(dp|hdmi|usbc|fpc)$/.test(f) ? 6 : 2) * 1e4 + q.x + q.y * 0.3; }; this.asmO = new Map(b.comps.slice().sort((p, q) => k(p) - k(q)).map((q, i) => [q.id, i / b.comps.length])); }
    const end = this.cool ? 0.66 : 0.88; return Math.max(0, Math.min(1, (this.asm - 0.03 - this.asmO.get(c.id) * (end - 0.12)) / 0.11));
  }
  sync(S) {
    if (S) this.lastS = S;
    { const b0 = this.board, fc = b0 && b0.meta && /^sensor/.test(b0.meta.kind) ? b0.comps.find(q => q.part.family === 'fpc') : null, key = fc ? `${fc.x},${fc.y},${fc.rot},${fc.side}` : ''; if ((this.flex ? this.flex.key : '') !== key && !this.isGuest) this.buildFlex(); if (this.flex) this.flex.g.visible = this.explode < 0.03;
      this.buildLens(); if (this.lens) this.lens.g.visible = this.explode < 0.03 && this.xray == null; if (this.guest) { this.guest.root.visible = this.explode < 0.03; if (this.guest.style !== this.style || this.guest.finish !== this.finish) { this.guest.style = this.style; this.guest.finish = this.finish; this.guest.paint(null); this.guest.sync(null); } } }
    if (!this.ok || !this.board) return;
    const THREE = this.THREE, b = this.board, M = new THREE.Matrix4(), col = new THREE.Color(), dark = new THREE.Color(0x101214), white = new THREE.Color(0xffffff), grey = new THREE.Color(0xb4bac0).convertSRGBToLinear();
    this.planes.forEach((p, i) => { p.mesh.position.y = this.layerY(i); });
    this.edge.position.y = this.layerY(0) + 0.02; this.edge.visible = this.style !== 'real' || this.explode > 0.03;
    // 部品が動いたときだけ接地影を描き直す
    { const key = b.comps.map(c => `${c.x},${c.y},${c.rot}${c.side}${c.part.id}`).join(';'); const landed = this.asm == null ? null : b.comps.filter(c => this.asmAt(c) >= 1), key2 = key + (landed ? '|' + landed.length : ''); if (key2 !== this.contactKey) { this.contactKey = key2; for (const q of this.contact) { drawContact(q.cv.getContext('2d'), b, q.side, q.sc, heightOf, landed ? c => this.asmAt(c) >= 1 : undefined); q.tex.needsUpdate = true; } } }
    for (const q of this.contact) { q.m.position.y = q.side === 'T' ? this.layerY(0) + 0.02 : this.layerY(3) - 0.02; q.m.visible = this.xray == null; q.m.material.opacity = this.finish === 'white' ? 0.5 : 1; }
    this.floorSh.visible = this.explode < 0.5;
    // 透視：基板と部品を薄くして内層を見せる（xray = 'all' または作業中の層番号）
    const x = this.xray, see = x != null;
    this.slabMat.opacity = see ? 0.1 : (1 - this.explode * 0.9); this.slabMat.depthWrite = !see && this.explode < 0.05;
    this.planes.forEach((p, i) => {
      const m = p.mesh.material, outer = typeof p.kind === 'string', on = !see || x === 'all' || x === i;
      if (outer) { const o = see && x !== i ? 0.28 : 1; if (m.opacity !== o) { m.opacity = o; m.alphaTest = o < 1 ? 0.01 : 0.5; m.depthWrite = o === 1; m.needsUpdate = true; } }
      else { m.opacity = on ? 1 : 0.12; p.mesh.visible = see || this.explode > 0.001; }   // 内層は、透視・分解のときだけ描く（ふだんは縁から色が漏れるだけなので）
    });
    for (const m of this.all) { const mt = m.mesh.material, o = see ? (m === this.mGlass ? 0.12 : 0.2) : (m === this.mGlass ? 0.5 : 1); if (mt.opacity !== o) { mt.opacity = o; mt.transparent = o < 1; mt.depthWrite = o === 1; mt.needsUpdate = true; } m.mesh.castShadow = !see && m !== this.mCap && m !== this.mLeg && m !== this.mSec; }
    if (this.cool) { const q = this.asm == null ? 1 : Math.max(0, Math.min(1, (this.asm - 0.7) / 0.24)); this.cool.visible = this.explode < 0.03 && this.xray == null && q > 0; this.cool.position.y = 130 * Math.pow(1 - q, 3); }
    if (this.bracket) { this.bracket.visible = this.explode < 0.03; const o = this.xray != null ? 0.12 : this.style === 'real' ? 1 : 0.4; if (this.bracket.material.opacity !== o) { this.bracket.material.opacity = o; this.bracket.material.depthWrite = o > 0.9; this.bracket.material.transparent = o < 1; this.bracket.material.needsUpdate = true; } }
    this.buildLabels();   // 部品の入れ替えや表示スタイルの変更に追従
    const sel = S ? S.sel : new Set(), hg = S && S.hiGroup;
    for (const m of this.all) { m.k = 0; m.map.length = 0; }
    const metal = new THREE.Color(0xc9ced4).convertSRGBToLinear(), tmp = new THREE.Color();
    // 素材：[粗さ, 金属度, 粒子感, 角の丸み mm]
    const flatM = [0.6, 0, 0, 0.12], plain = this.heat || this.style !== 'real';
    const EPOXY = plain ? flatM : [0.52, 0, 0.35, 0.09], METAL = plain ? [0.4, 0.6, 0, 0.05] : [0.26, 1, 0, 0.06], TIN = plain ? METAL : [0.36, 0.95, 0.12, 0.09], POWDER = plain ? flatM : [0.62, 0.25, 0.9, 0.1], CERAM = plain ? flatM : [0.38, 0, 0.25, 0.08], PLAST = plain ? flatM : [0.45, 0, 0.12, 0.25], DIE = plain ? flatM : [0.13, 0.85, 0, 0.05], ALU = plain ? flatM : [0.44, 0.85, 0.05, 0.1], SUBST = plain ? flatM : [0.4, 0, 0.12, 0.12], PRINT = plain ? flatM : [0.6, 0, 0, 0.03];
    const put = (m, c, x, z, sw, sh, hgt, base, sign, color, mt = EPOXY) => { if (m.k >= m.mesh.instanceMatrix.count) return; m.mat.setXYZW(m.k, mt[0], mt[1], mt[2], mt[3]); M.makeScale(sw, hgt, sh); M.setPosition(x, base + sign * hgt / 2, z); m.mesh.setMatrixAt(m.k, M); m.mesh.setColorAt(m.k, color); m.map[m.k] = c; m.k++; };
    for (const L of [this.lRats, this.lWire, this.lHi, this.lSel, this.lReg, this.glow]) L.n = 0;
    for (const c of b.comps) {
      const f = c.part.family; if (f === 'pcie' || f === 'hole') continue;
      const B = compBox(c), hgt = heightOf(c.part), top = c.side === 'T' || c.part.th, sg = top ? 1 : -1, ap = this.asmAt(c); if (ap <= 0) continue;
      const base = (top ? this.layerY(0) : this.layerY(3)) + sg * 42 * Math.pow(1 - ap, 3);
      const g = b.group(c.group), w = B.x1 - B.x0, d = B.y1 - B.y0;
      const real = this.style === 'real', shell = real && (f === 'dp' || f === 'hdmi');
      const glassy = !real && ((c.fixed && f !== 'gpu') || c.part.pads.length > 60);
      const heatT = this.heat && this.heat.get(c);
      if (this.heat) { if (heatT == null) col.set(0x3a3f45); else { const t = Math.max(0, Math.min(1, (heatT - 40) / 70)); col.setHSL(0.66 * (1 - t), 0.85, 0.5); } col.convertSRGBToLinear(); }   // 温度で色分け（40℃=青 〜 110℃=赤）
      else if (real && hg === c.group && g) col.set(g.color).convertSRGBToLinear();   // 凡例で選んだグループは色で示す
      else if (real) col.set(realColor(c.part)).convertSRGBToLinear();
      else if (c.fixed && f !== 'gpu') col.copy(grey);
      else col.set(g ? g.color : '#9aa3ad').convertSRGBToLinear().lerp(dark, 0.12);
      if (hg && hg !== c.group) col.lerp(dark, 0.75);
      if (sel.has(c)) { col.lerp(white, 0.45); this.wireBox(this.lSel, compBox(c, 0.3), base, base + sg * (hgt + 0.3)); }
      const pads = c.part.pads, dimmed = hg && hg !== c.group;
      if (dimmed) tmp.copy(metal).lerp(dark, 0.75); else tmp.copy(metal);
      const leg = dimmed ? tmp.copy(metal).lerp(dark, 0.75).clone() : metal, shade = k => tmp.copy(col).lerp(dark, k), topY = base + sg * hgt;
      // 部品の向きに合わせて、部品座標 (px, py, pw, ph) の箱を置く
      const loc = (m, px, py, pw, ph, h, y, color, mt, own) => { const p = padWorld(c, { x: px, y: py, w: pw, h: ph }); put(m, own ? c : null, p.x, p.y, p.w, p.h, h, y, sg, color, mt); };
      if (f === 'bulkin') {                                    // 電解コンデンサ：台座＋円筒＋天面＋極性マーク
        const r = Math.min(w, d) * 0.94;
        put(this.mBox, c, c.x, c.y, w, d, 0.9, base, sg, real ? tmp.set(0x1b1d20).convertSRGBToLinear() : shade(0.55), PLAST);
        put(this.mCan, c, c.x, c.y, r, r, hgt - 0.5, base + sg * 0.5, sg, col, ALU);
        put(this.mCap, c, c.x, c.y, r * 0.8, r * 0.8, 0.06, topY - sg * 0.08, sg, real ? tmp.set(0xd6d9dc).convertSRGBToLinear() : tmp.set(0xf4f4f4), real ? [0.42, 0.8, 0, 0] : flatM);
        put(this.mSec, c, c.x, c.y, r * 0.8, r * 0.8, 0.07, topY - sg * 0.07, sg, real ? tmp.set(0x3a2a63).convertSRGBToLinear() : shade(0.25), PRINT);
        for (const pad of pads) { const p = padWorld(c, pad); put(this.mLeg, null, p.x, p.y, p.w * 1.15, p.h * 0.7, 0.3, base, sg, leg, TIN); }
      } else if (f === 'ind' || f === 'indin' || f === 'indaux') { // インダクタ：磁性粉を固めた角柱＋天面のくぼみ＋下から回り込む端子
        put(this.mOct, c, c.x, c.y, w, d, hgt, base, sg, col, POWDER);
        put(this.mOct, c, c.x, c.y, w * 0.62, d * 0.62, 0.25, topY, sg, shade(0.25), POWDER);
        for (const pad of pads) { const p = padWorld(c, pad); put(this.mLeg, null, p.x, p.y, p.w, p.h, 0.5, base, sg, leg, TIN); }
      } else if (pads.length === 2 && !c.part.th && !glassy) {  // チップ部品：本体＋両端の電極＋はんだのすそ
        const horiz = w >= d, e = (horiz ? w : d) * 0.22, body = f === 'bulk' ? PLAST : f === 'shunt' ? METAL : CERAM;
        put(this.mBox, c, c.x, c.y, horiz ? w - 2 * e + 0.1 : w * 0.97, horiz ? d * 0.97 : d - 2 * e + 0.1, hgt, base, sg, col, body);
        for (const s2 of [-1, 1]) {
          put(this.mLeg, null, horiz ? c.x + s2 * (w - e) / 2 : c.x, horiz ? c.y : c.y + s2 * (d - e) / 2, horiz ? e : w, horiz ? d : e, hgt * 1.02, base, sg, leg, TIN);
          if (real) put(this.mLeg, null, horiz ? c.x + s2 * (w - e * 0.6) / 2 : c.x, horiz ? c.y : c.y + s2 * (d - e * 0.6) / 2, horiz ? e * 1.7 : w * 1.08, horiz ? d * 1.08 : e * 1.7, hgt * 0.32, base, sg, leg, [0.22, 1, 0, 0.3]);
        }
        if (real && f === 'bulk') put(this.mBox, null, horiz ? c.x - w * 0.2 : c.x, horiz ? c.y : c.y - d * 0.2, horiz ? w * 0.09 : w * 0.96, horiz ? d * 0.96 : d * 0.09, 0.03, topY, sg, shade(0.75), PRINT);   // 極性の帯
      } else if (!glassy && !c.part.th && pads.length > 2 && pads.length <= 60 && f !== 'drmos' && !shell) { // IC：本体を少し小さくして足を見せる
        const shiny = f === 'xtal' || f === 'usbc', conn = f === 'fpc';
        put(this.mBox, c, c.x, c.y, w * (shiny || conn ? 0.94 : 0.84), d * (shiny || conn ? 0.94 : 0.84), hgt, base, sg, col, shiny ? (plain ? flatM : [0.28, 1, 0.05, 0.3]) : conn ? PLAST : EPOXY);
        for (const pad of pads) { const p = padWorld(c, pad); put(this.mLeg, null, p.x, p.y, Math.max(0.25, p.w), Math.max(0.25, p.h), 0.28, base, sg, leg, TIN); }
        if (f === 'usbc' && real) loc(this.mBox, 0, c.part.h * 0.47 - 0.15, c.part.w * 0.74, 0.5, hgt * 0.5, base + sg * hgt * 0.24, tmp.set(0x08090a), [0.5, 0, 0, 0.6]), loc(this.mBox, 0, c.part.h * 0.47, c.part.w * 0.56, 0.5, hgt * 0.13, base + sg * hgt * 0.43, tmp.set(0x5a6067).convertSRGBToLinear(), PLAST);   // 差し込み口と、中の舌
        if (conn && real) loc(this.mBox, 0, c.part.h * 0.26, c.part.w * 0.88, c.part.h * 0.34, 0.25, topY, tmp.set(0x17191c).convertSRGBToLinear(), PLAST);   // ロックレバー
        if (!shiny && !conn) put(this.mCap, null, c.x - w * 0.3, c.y - d * 0.3, 0.5, 0.5, 0.03, topY, sg, tmp.copy(col).lerp(white, 0.35), PRINT);   // 1 番ピンの印
      } else if (shell) { // 映像コネクタ：金属シェルと、ブラケット側の黒い開口
        const SH = plain ? flatM : [0.3, 1, 0.05, 0.18], th = 0.45, D8 = 0x0b0c0d, out = c.x < b.w / 2 ? -1 : 1, y0 = base + sg * 0.5, H1 = hgt - 0.5, blk = () => tmp.set(D8).convertSRGBToLinear();
        put(this.mBox, c, c.x, c.y, w, d, 0.55, base, sg, leg, SH); put(this.mBox, c, c.x, c.y, w, d, th, topY - sg * th, sg, leg, SH);            // 底と天板
        for (const s2 of [-1, 1]) put(this.mBox, c, c.x, c.y + s2 * (d - th) / 2, w, th, hgt, base, sg, leg, SH);                                  // 側面
        put(this.mBox, c, c.x - out * w * 0.22, c.y, w * 0.54, d - 2 * th, H1 - th, y0, sg, blk(), PLAST);                                          // 奥の樹脂
        put(this.mBox, null, c.x + out * w * 0.2, c.y, w * 0.5, d * 0.7, H1 * 0.24, y0 + sg * H1 * 0.36, sg, blk(), PLAST);                         // 舌
        for (let k = 0; k < 10; k++) for (const s3 of [0, 1]) put(this.mLeg, null, c.x + out * w * 0.24, c.y + (k - 4.5) * d * 0.066, w * 0.36, d * 0.026, 0.06, y0 + sg * (H1 * (s3 ? 0.6 : 0.36) - (s3 ? 0 : 0.06)), sg, tmp.set(0xd8b560).convertSRGBToLinear(), METAL);   // 金色の接点
        for (const s2 of [-1, 1]) put(this.mBox, null, c.x + w * 0.12, c.y + s2 * d * 0.25, w * 0.3, d * 0.09, 0.05, topY, sg, shade(0.55), METAL);   // 板ばね
      } else if (real && (f === 'pwrconn' || f === 'pwrconn8' || f === 'fan')) { // コネクタ：底＋外壁＋仕切りで、実際にくぼんだ穴を作る
        const P0 = c.part, W0 = P0.w, H0 = P0.h, fan = f === 'fan', t = fan ? 0.7 : 0.9, low = hgt * (fan ? 0.3 : 0.38), up = hgt - low, y1 = base + sg * low;
        put(this.mBox, c, c.x, c.y, w, d, low, base, sg, col, PLAST);
        const wall = (px, py, pw, ph, own) => loc(this.mBox, px, py, pw, ph, up, y1, col, PLAST, own);
        wall(0, -H0 / 2 + t / 2, W0, t, true); if (!fan) wall(0, H0 / 2 - t / 2, W0, t, true); else for (const s2 of [-1, 1]) wall(s2 * W0 * 0.38, H0 / 2 - t / 2, W0 * 0.24, t, true);
        wall(-W0 / 2 + t / 2, 0, t, H0, true); wall(W0 / 2 - t / 2, 0, t, H0, true);
        if (!fan) {
          const main = pads.filter(q => !(f === 'pwrconn' && /^S/.test(q.n))), uniq = k => [...new Set(main.map(q => q[k]))].sort((a, b2) => a - b2), xs = uniq('x'), ys = uniq('y');
          const yT0 = main.length === pads.length ? -H0 / 2 : (ys[0] + Math.max(...pads.filter(q => !main.includes(q)).map(q => q.y))) / 2;
          for (let i = 0; i + 1 < xs.length; i++) wall((xs[i] + xs[i + 1]) / 2, (yT0 + H0 / 2) / 2, 0.7, H0 / 2 - yT0);
          for (let i = 0; i + 1 < ys.length; i++) wall(0, (ys[i] + ys[i + 1]) / 2, W0 - t, 0.7);
          if (main.length !== pads.length) wall(0, yT0, W0 - t, 0.7);
          loc(this.mBox, 0, H0 / 2 + 0.55, W0 * 0.2, 1.1, hgt * 0.5, base + sg * hgt * 0.4, col, PLAST);   // 抜け止めの爪
          for (const s2 of [-1, 1]) { loc(this.mLeg, s2 * (W0 / 2 + 0.25), 0, 0.5, H0 * 0.34, hgt * 0.42, base, leg, METAL); loc(this.mLeg, s2 * (W0 / 2 + 0.9), 0, 1.6, H0 * 0.34, 0.3, base, leg, TIN); }   // 両端の固定金具
        }
        for (const pad of pads) loc(this.mLeg, pad.x, pad.y, Math.min(0.9, pad.w * 0.6), Math.min(0.9, pad.h * 0.6), up * (fan ? 0.85 : 0.7), y1, fan ? leg : tmp.set(0xd8b560).convertSRGBToLinear(), METAL);
      } else {
        const glas = glassy ? this.mGlass : this.mBox;
        put(glas, c, c.x, c.y, w, d, hgt, base, sg, col, f === 'gpu' ? SUBST : f === 'imgsensor' ? CERAM : EPOXY);
        if (c.part.th && f !== 'hole') for (const pad of pads) { const p = padWorld(c, pad), ph = f === 'fan' ? hgt * 0.85 : Math.min(3.5, hgt * 0.5); put(this.mLeg, null, p.x, p.y, Math.min(0.8, p.w * 0.5), Math.min(0.8, p.h * 0.5), ph, base, sg, leg, METAL); }  // コネクタのピン
        if (real && f === 'imgsensor') put(this.mBox, null, c.x, c.y, w * 0.72, d * 0.68, 0.06, topY, sg, tmp.set(0x4a3a9c).convertSRGBToLinear(), DIE);   // 受光面
      }
      if (f === 'gpu') {
        const dw = w * 0.46, dd = d * 0.46;
        if (real && !this.heat) {
          put(this.mBox, null, c.x, c.y, dw + 1.6, dd + 1.6, 0.22, topY, sg, tmp.set(0x14171a).convertSRGBToLinear(), [0.35, 0, 0, 0.2]);   // ダイの周囲の樹脂
          put(this.mBox, c, c.x, c.y, dw, dd, 0.8, topY, sg, tmp.set(0x8b939d).convertSRGBToLinear(), DIE);
          // ダイを囲むパスコンと、角の金色の目印
          const cap = (x, z, hz) => { const cw = hz ? 1.1 : 0.6, ch = hz ? 0.6 : 1.1; put(this.mBox, null, x, z, cw, ch, 0.5, topY, sg, tmp.set(0x8a7355).convertSRGBToLinear(), CERAM); for (const s2 of [-1, 1]) put(this.mLeg, null, x + (hz ? s2 * 0.45 : 0), z + (hz ? 0 : s2 * 0.45), hz ? 0.28 : 0.62, hz ? 0.62 : 0.28, 0.52, topY, sg, leg, TIN); };
          for (const row of [3, 4.6]) { for (let q = -dw / 2 + 1; q <= dw / 2 - 1; q += 2.1) for (const s2 of [-1, 1]) cap(c.x + q, c.y + s2 * (dd / 2 + row), true); for (let q = -dd / 2 + 1; q <= dd / 2 - 1; q += 2.1) for (const s2 of [-1, 1]) cap(c.x + s2 * (dw / 2 + row), c.y + q, false); }
          put(this.mLeg, null, B.x0 + 1.8, B.y0 + 1.8, 1.4, 1.4, 0.03, topY, sg, tmp.set(0xd8b560).convertSRGBToLinear(), METAL);
        } else { if (!this.heat) col.set(this.style === 'real' ? 0xc3c9cf : 0x8f979f); put(this.mBox, c, c.x, c.y, dw, dd, 0.8, topY, sg, col, flatM); }
      } else if (f === 'drmos' || f === 'vram') put(this.mCap, null, c.x - w * (f === 'vram' ? 0.4 : 0.3), c.y - d * (f === 'vram' ? 0.4 : 0.3), 0.6, 0.6, 0.03, topY, sg, tmp.copy(col).lerp(white, 0.35), PRINT);
    }
    if (this.labMesh) { // 刻印を部品の天面へ
      const pos = this.labMesh.geometry.attributes.position.array, y0 = this.layerY(0);
      this.labels.forEach((q, i) => {
        const c = q.c, p = c.part, r = c.rot * Math.PI / 180, ux = Math.cos(r), uz = Math.sin(r);
        const wq = Math.min(p.w * q.l.k, p.h * q.l.k * 2) * (p.family === 'gpu' ? 0.46 / 0.42 * 0.9 : 1), hw = wq / 2, hh = wq / 4, y = y0 + heightOf(p) + (q.l.lift || 0) + 0.04 + (this.asm == null ? 0 : this.asmAt(c) <= 0 ? -1e4 : 42 * Math.pow(1 - this.asmAt(c), 3));
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, e], j) => { pos[i * 12 + j * 3] = c.x + ux * hw * a - uz * hh * e; pos[i * 12 + j * 3 + 1] = y; pos[i * 12 + j * 3 + 2] = c.y + uz * hw * a + ux * hh * e; });
      });
      this.labMesh.geometry.attributes.position.needsUpdate = true;
      this.labMesh.material.opacity = see ? 0.15 : 1;
    }
    for (const m of this.all) { m.mesh.count = m.k; m.mesh.instanceMatrix.needsUpdate = true; m.mat.needsUpdate = true; if (m.mesh.instanceColor) m.mesh.instanceColor.needsUpdate = true; }
    if (S) {
      const yT = this.layerY(0) + 0.3, yB = this.layerY(3) - 0.3, hi = S.hiNet;
      const sideY = q => (q.side === 'B' ? yB : yT);
      { const rc = this.roleCol || (this.roleCol = new Map()); if (S.show.rats) for (const r of S.rats) { const role = netRole(r.net); let c = rc.get(role); if (!c) rc.set(role, c = new THREE.Color(role.color).convertSRGBToLinear()); this.seg(this.lRats, r.a.x, yT, r.a.y, r.b.x, yT, r.b.y, c); this.glowSeg(r.a.x, yT, r.a.y, r.b.x, r.b.y, c, 1.8, 0.3); }
        // 配線済みの線を役割の色で光らせる
        if (S.roleWires) for (const n of S.board.nets.values()) {
          if (!n.route || n.route.plane || !n.route.segs.length) continue;
          const role = netRole(n); let c = rc.get(role); if (!c) rc.set(role, c = new THREE.Color(role.color).convertSRGBToLinear());
          for (const s of n.route.segs) { if (S.layerVis && !S.layerVis[s.l]) continue; const y = this.layerY(s.l) + (s.l < 2 ? 0.05 : -0.05), p = s.pts; for (let i = 0; i + 3 < p.length; i += 2) { this.seg(this.lWire, p[i], y, p[i + 1], p[i + 2], y, p[i + 3], c); this.glowSeg(p[i], y, p[i + 1], p[i + 2], p[i + 3], c, 0.9, 0.3); } }
        } }
      if (hi && hi.route) {
        for (const s of hi.route.segs) { const y = this.layerY(s.l) + (s.l < 2 ? 0.06 : -0.06), p = s.pts; for (let i = 0; i + 3 < p.length; i += 2) this.seg(this.lHi, p[i], y, p[i + 1], p[i + 2], y, p[i + 3]); }
        if (!hi.route.plane) for (const v of hi.route.vias) this.seg(this.lHi, v.x, this.layerY(0) + 0.06, v.y, v.x, this.layerY(3) - 0.06, v.y);
      }
      if (hi) for (const r of S.rats) if (r.net === hi) this.seg(this.lHi, r.a.x, yT, r.a.y, r.b.x, yT, r.b.y);
      if (S.manPrev) { const y = this.layerY(S.manPrev.l) + (S.manPrev.l < 2 ? 0.12 : -0.12), q = S.manPrev.pts; for (let i = 0; i + 1 < q.length; i++) this.seg(this.lSel, q[i][0], y, q[i][1], q[i + 1][0], y, q[i + 1][1]); }
      if (S.man) { const m = S.man, y = this.layerY(m.l); this.wireBox(this.lSel, { x0: m.ix * G - 0.3, y0: m.iy * G - 0.3, x1: m.ix * G + 0.3, y1: m.iy * G + 0.3 }, y - 0.3, y + 0.3); }
      if (S.wire) this.seg(this.lHi, S.wire.from.x, yT, S.wire.from.y, S.wire.to.x, yT, S.wire.to.y);
      if (S.ghost) { const g = S.ghost, y = sideY(g); this.wireBox(this.lSel, compBox(g), y, y + (g.side === 'B' ? -1 : 1) * heightOf(g.part)); }
      if (S.hoverPad) { const p = S.hoverPad; this.wireBox(this.lSel, { x0: p.x - p.w / 2 - 0.2, y0: p.y - p.h / 2 - 0.2, x1: p.x + p.w / 2 + 0.2, y1: p.y + p.h / 2 + 0.2 }, yT - 0.25, yT); }
      if (S.regions) for (const r of S.regions) { col.set(r.color).convertSRGBToLinear(); const y = yT + 0.1; for (const [a, c2, e, f2] of [[r.x0, r.y0, r.x1, r.y0], [r.x1, r.y0, r.x1, r.y1], [r.x1, r.y1, r.x0, r.y1], [r.x0, r.y1, r.x0, r.y0]]) this.seg(this.lReg, a, y, c2, e, y, f2, col); }
      if (this.cool && this.cool.visible && this.coolInfo) { const red = new THREE.Color(1, 0.15, 0.1); let y = this.layerY(0); for (const q of [...this.coolInfo.hits, ...this.coolInfo.hitsB]) { const bot = q.c.side === 'B', B = compBox(q.c, 0.4), hh = (q.h + 0.4) * (bot ? -1 : 1); if (bot) y = this.layerY(3); for (const e of EDGE) this.seg(this.lReg, B.x0 + e[0] * (B.x1 - B.x0), y + e[1] * hh, B.y0 + e[2] * (B.y1 - B.y0), B.x0 + e[3] * (B.x1 - B.x0), y + e[4] * hh, B.y0 + e[5] * (B.y1 - B.y0), red); } }   // 干渉している部品を赤枠で
      if (S.issues && !S.regions) for (const q of S.issues) { const y = sideY(q); this.seg(this.lSel, q.x, y, q.y, q.x, y + (q.side === 'B' ? -9 : 9), q.y); }
    }
    { const Gw = this.glow, g = Gw.m.geometry; g.setDrawRange(0, Gw.n * 12); g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; }
    for (const L of [this.lRats, this.lWire, this.lHi, this.lSel, this.lReg]) { L.l.geometry.setDrawRange(0, L.n * 2); L.l.geometry.attributes.position.needsUpdate = true; if (L.col) L.l.geometry.attributes.color.needsUpdate = true; }
    this.dirty = true;
  }
  render() {
    if (!this.ok) return;
    this.updateCam();
    const spin = this.cool && this.cool.visible && !this.still;
    if (spin) for (const f of this.fans) f.rotation.y += 0.22;   // ファンを回す
    const fa = this.flowAnim;
    if (fa && this.cool && this.cool.visible && (spin || !fa.t)) {   // 冷却水の流れ：流量に比例した速さで粒を進め、羽根車を回す
      fa.t += 0.0035 * fa.speed; fa.wheel.rotation.y -= 0.09 * fa.speed * fa.dir;
      for (let l = 0; l < fa.lanes; l++) for (let k = 0; k < fa.per; k++) {
        const u = (fa.t + k / fa.per + l * 0.037) % 1, x = fa.dir > 0 ? fa.xa + (fa.xb - fa.xa) * u : fa.xb - (fa.xb - fa.xa) * u;
        fa.M.makeTranslation(x, fa.y, fa.lz(l)); fa.pm.setMatrixAt(l * fa.per + k, fa.M); fa.pm.setColorAt(l * fa.per + k, fa.tmp.copy(fa.cold).lerp(fa.hot, u));
      }
      fa.pm.instanceMatrix.needsUpdate = true; if (fa.pm.instanceColor) fa.pm.instanceColor.needsUpdate = true;
    }
    this.renderer.render(this.scene, this.cam); this.dirty = false; this.acc.n = 0; this.moved = performance.now();
  }
  get spinning() { return !!(this.cool && this.cool.visible && !this.still); }
  // 1 枚ぶんを重ねる。i: 何枚目か、ap: レンズの半径 (mm)
  sample(i, w, h, ap) {
    const c = this.cam, s = this.sun, t = s.target.position, p0 = s.position.clone(), d = p0.clone().sub(t), L = d.length(), V = this.THREE.Vector3;
    this.updateCam();
    if (ap) { const a = halton(i + 1, 5) * Math.PI * 2, q = Math.sqrt(halton(i + 1, 7)) * ap, u = new V().setFromMatrixColumn(c.matrixWorld, 0), v = new V().setFromMatrixColumn(c.matrixWorld, 1); c.position.addScaledVector(u, Math.cos(a) * q).addScaledVector(v, Math.sin(a) * q); c.lookAt(this.target); c.updateMatrixWorld(); }
    c.setViewOffset(w, h, halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5, w, h);
    // 光源：3 枚に 1 枚は天空のどこかから当てて隙間の暗がり（環境遮蔽）を作り、残りは面光源の広がりぶん揺らして影をぼかす
    const a = halton(i + 1, 11) * Math.PI * 2, q = halton(i + 1, 13);
    if (i % 3 === 2) { const e = Math.sqrt(q); s.position.set(t.x + Math.cos(a) * e * L, t.y + Math.sqrt(1 - q) * L * (this.el < 0 ? -1 : 1) + 1, t.z + Math.sin(a) * e * L); }
    else { const e = Math.sqrt(q) * L * 0.09; s.position.x += Math.cos(a) * e; s.position.z += Math.sin(a) * e; s.position.y += (halton(i + 1, 17) - 0.5) * e; }
    s.updateMatrixWorld();
    this.acc.push(this.scene, c);
    s.position.copy(p0); s.updateMatrixWorld(); c.clearViewOffset(); this.updateCam();
  }
  // 視点が止まっているあいだに呼ぶ：最大 60 枚まで重ねる
  refine() {
    if (!this.ok || !this.board || this.lite || this.busy || this.spinning || document.hidden || this.acc.n >= 60 || performance.now() - this.moved < 260) return;
    const v = this.renderer.getDrawingBufferSize(new this.THREE.Vector2()); this.acc.size(v.x, v.y);
    this.sample(this.acc.n, v.x, v.y, this.dof * this.dist);
    if (this.acc.n >= 5) this.acc.show();
  }
  // 画像として書き出す：画面と同じ縦横比で、長辺 long px、n 枚重ね
  async photo(long = 3840, n = 64, tick) {
    if (!this.ok || this.busy) return null; this.busy = true;
    const R = this.renderer, k = Math.min(long, R.capabilities.maxTextureSize) / Math.max(this.w, this.h), w = Math.round(this.w * k), h = Math.round(this.h * k), A = new Accum(this.THREE, R), keep = this.acc;
    try {
      A.size(w, h); this.acc = A;
      for (let i = 0; i < n; i++) { if (this.cool && !this.still) for (const f of this.fans) f.rotation.y += 0.012; this.sample(i, w, h, this.dof * this.dist); if (i % 4 === 3) { tick && tick((i + 1) / n); await new Promise(q => setTimeout(q)); } }
      R.setPixelRatio(1); R.setSize(w, h, false); A.show();
      return await new Promise(q => R.domElement.toBlob(q, 'image/png'));
    } finally { A.free(); this.acc = keep; keep.n = 0; this.busy = false; R.setPixelRatio(this.lite ? 1 : this.dpr); R.setSize(this.w, this.h, false); this.dirty = true; }
  }
  // 動画：kind = 'turn'（一周）か 'build'（組み立て）。1920×1080・30 コマ/秒
  async video(kind, sec, tick, o = {}) {
    if (!this.ok || this.busy) return null; this.busy = true; this.stop = false; this.tween = null;
    const R = this.renderer, w = o.w || 1920, h = o.h || 1080, asp = w / h, fps = 30, n = Math.round(sec * fps), K = o.samples || 5, A = new Accum(this.THREE, R), keep = this.acc, k0 = { t: this.target.clone(), d: this.dist, el: this.el, az: this.az, ex: this.explode }, b = this.board, sens = !!this.guest, wet = this.cool && this.coolInfo.type === 'liquid';
    try {
      A.size(w, h); this.acc = A; this.frameAll(); R.setPixelRatio(1); R.setSize(w, h, false);
      if (wet) this.target.z -= 70; this.dist = Math.hypot(b.w + (sens ? 75 : 0), b.gridH) * Math.max(wet ? 3 : sens ? 1.9 : 2.05, 1.12 / (0.3527 * asp));
      const all = this.fit(asp), D0 = this.dist, mix = document.createElement('canvas'); mix.width = w; mix.height = h; const mx = mix.getContext('2d'), key = (o.shots || []).map(q => { const v = q.view; return v ? { x: v.x, z: v.y, d: v.d * Math.max(asp > 1.3 ? 0.85 : 1, 0.8 / asp), el: v.el, az: v.az } : { x: this.target.x, z: this.target.z, d: asp < 0.95 ? all.d * (q.wide && this.cool ? 1.12 : 0.98) : q.wide ? Math.max(all.d, D0) * 0.92 : all.d, el: asp < 0.95 ? (q.explode ? 0.6 : 0.86) : q.el || 0.56, az: asp < 0.95 ? -1.12 : -0.5 }; });
      return await encode(o.shots ? mix : R.domElement, w, h, fps, n, i => {
        const u = i / n, e = u * u * (3 - 2 * u); let cap = null; if (o.shots) cap = this.tourAt(u, o.shots, key); else this.el = kind === 'turn' ? 0.5 + 0.08 * Math.sin(u * Math.PI * 2) : 0.62 - 0.12 * e; if (!o.shots) this.az = kind === 'turn' ? -0.5 : -0.95 + 0.6 * e;
        if (kind === 'turn') { const a = -u * Math.PI * 2, x = this.target.x, z = this.target.z, r = this.root; r.rotation.y = a; r.position.set(x - (x * Math.cos(a) + z * Math.sin(a)), 0, z - (-x * Math.sin(a) + z * Math.cos(a))); }   // 視点と照明は固定し、基板の側を回す
        if (kind === 'build') this.setAsm(Math.min(1, u / 0.86));
        A.n = 0; for (let j = 0; j < K; j++) { if (this.cool && this.cool.visible) { for (const f of this.fans) f.rotation.y += 0.22 / K; } this.sample(j * 3 + (j % 2), w, h, 0); } A.show();
        if (o.shots) { mx.drawImage(R.domElement, 0, 0); if (o.captions !== false && cap) caption(mx, w, h, cap); }
      }, tick, () => this.stop);
    } finally { this.root.rotation.y = 0; this.root.position.set(0, 0, 0); A.free(); this.acc = keep; keep.n = 0; this.busy = false; this.target.copy(k0.t); this.dist = k0.d; this.el = k0.el; this.az = k0.az; this.asm = null; this.explode = k0.ex; this.sync(this.lastS); this.resize(this.w, this.h, this.dpr); }
  }
  // 紹介映像の u（0〜1）の瞬間：視点を場面ごとの見どころの間で滑らかに動かし、層の分解と冷却機構の取り付けも進める
  tourAt(u, shots, key) {
    const n = shots.length, W = shots.map(q => q.len || 1), T = W.reduce((a, b) => a + b, 0); let k = 0, t = u * T; while (k < n - 1 && t > W[k]) t -= W[k++]; const p = t / W[k], A = key[k], B = key[Math.min(n - 1, k + 1)], mv = 0.32, sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (6 * x - 15) + 10); };
    const e = k < n - 1 ? sm((p - (1 - mv)) / mv) : 0, L = (a, b) => a + (b - a) * e, drift = (p - 0.5) * 0.16;
    this.target.set(L(A.x, B.x), 0, L(A.z, B.z)); this.dist = Math.exp(L(Math.log(A.d), Math.log(B.d))) * (1 + 0.12 * Math.sin(Math.PI * e)); this.el = L(A.el, B.el); this.az = L(A.az, B.az) + drift * (1 - e) - 0.08 * e;
    const q = shots[k]; this.explode = q.explode ? sm(p / 0.34) * (1 - sm((p - 0.66) / 0.3)) : 0; if (this.explode < 0.0005) this.explode = 0;
    const c = shots.findIndex(z => z.cool); if (this.cool) this.asm = k < c ? 0.695 : k > c ? 1 : 0.695 + 0.3 * Math.min(1, p / 0.55); this.sync(this.lastS);
    return { title: q.title, sub: q.sub, a: Math.min(1, p / 0.12, (1 - p) / (k < n - 1 ? mv * 0.6 : 0.08)), end: k === n - 1 };
  }
  // 見どころへ視点を移す
  views() {
    const b = this.board; if (!b) return []; const of = f => b.comps.filter(f), T1 = c => c.side === 'T';
    const box = L => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const c of L) { const B = compBox(c); x0 = Math.min(x0, B.x0); y0 = Math.min(y0, B.y0); x1 = Math.max(x1, B.x1); y1 = Math.max(y1, B.y1); } return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.max(x1 - x0, (y1 - y0) * 1.4) }; };
    const V = [{ id: 'all', t: '全体', el: 0.6, az: -0.45 }, { id: 'top', t: '真上', el: 1.5, az: 0 }], add = (id, t, L, el, az, k) => { if (L.length) { const q = box(L); V.push({ id, t, x: q.x, y: q.y, d: Math.max(q.s, 14) * k, el, az }); } };
    add('gpu', 'GPU', of(c => c.part.family === 'gpu'), 0.62, -0.62, 5.2);
    add('vrm', '電源部', of(c => c.group === 'grp_vcore' && c.part.family === 'ind' && T1(c)).slice(-8), 0.5, -0.6, 3.1);
    add('pwr', '電源端子', of(c => /^pwrconn/.test(c.part.family)), 0.5, 0.5, 6);
    add('edge', '端子部', of(c => c.part.family === 'pcie'), 0.38, -0.35, 3.2);
    add('ic', '主な IC', of(c => /^(bridge|imgsensor)$/.test(c.part.family)), 0.55, -0.6, 6);
    add('fpc', 'ケーブル端子', of(c => c.part.family === 'fpc' && T1(c)), 0.45, -0.75, 6);
    V.push({ id: 'back', t: '裏面', el: -0.7, az: -0.45 }); return V;
  }
  goTo(id) {
    const v = this.views().find(q => q.id === id); if (!v) return; const from = { x: this.target.x, y: this.target.y, z: this.target.z, d: this.dist, el: this.el, az: this.az };
    let to; if (v.x == null) { this.frameAll(); to = { x: this.target.x, y: 0, z: this.target.z, d: this.dist * (id === 'top' ? 0.9 : 1), el: v.el, az: this.cam.aspect < 0.95 ? (id === 'top' ? -Math.PI / 2 : -1.12) : v.az }; } else to = { x: v.x, y: 0, z: v.y, d: v.d * Math.max(1, 1.1 / this.cam.aspect), el: v.el, az: v.az };
    from.az = to.az + Math.atan2(Math.sin(from.az - to.az), Math.cos(from.az - to.az));   // 近い側から回る
    this.tween = { from, to, t0: performance.now(), ms: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 750 }; this.step();
  }
  step() {
    const w = this.tween; if (!w) return; const u = Math.min(1, (performance.now() - w.t0) / w.ms), e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2, m = k => w.from[k] + (w.to[k] - w.from[k]) * e;
    this.target.set(m('x'), m('y'), m('z')); this.dist = Math.exp(Math.log(w.from.d) + (Math.log(w.to.d) - Math.log(w.from.d)) * e); this.el = m('el'); this.az = m('az'); this.dirty = true; if (u >= 1) this.tween = null;
  }
  // つながる相手の基板を、ケーブルの先に実物大で置く
  dropMate() { const g = this.guest; if (!g) return; this.root.remove(g.root); g.root.traverse(o => { o.geometry && o.geometry.dispose(); if (o.material) { o.material.map && o.material.map.dispose(); o.material.dispose(); } }); this.guest = null; if (this.flex) this.flex.key = ''; }
  setMate(b) {
    if (!this.ok || !this.board || (this.guest && this.guest.board === b) || (!b && !this.guest)) return;
    this.dropMate(); const m = b && mateCheck(this.board, b); if (!m) return; const THREE = this.THREE, g = Object.create(View3D.prototype);
    Object.assign(g, { ok: true, isGuest: true, THREE, renderer: this.renderer, root: new THREE.Group(), sun: new THREE.DirectionalLight(), cam: { aspect: 1.5 }, target: new THREE.Vector3(), explode: 0, board: null, style: this.style, finish: this.finish, pour: 1, xray: null, heat: null, maxTex: Math.min(4096, this.maxTex), texAt: 0, el: 1, contactKey: '' });
    g.setBoard(b, null); g.floorSh.visible = false; g.root.position.set(m.pos[0], m.b.side === m.a.side ? 0 : 6, m.pos[1]); g.root.rotation.y = m.q * Math.PI / 2;
    this.root.add(g.root); this.guest = g; this.mate = m; if (this.flex) this.flex.key = ''; this.dirty = true;
  }
}
// 動画の字幕：左下に見出しと説明。下側をわずかに暗くして読みやすくする
function caption(x, w, h, c) {
  const a = Math.max(0, Math.min(1, c.a)); if (a <= 0 || !c.title) return; const m = Math.min(w, h), F = '"IBM Plex Sans JP", "Hiragino Sans", "Noto Sans JP", sans-serif', X = m * 0.07, Y = h - m * 0.09, mw = w - 2 * X;
  x.save(); const g = x.createLinearGradient(0, h - m * 0.42, 0, h); g.addColorStop(0, 'rgba(8,10,13,0)'); g.addColorStop(1, `rgba(8,10,13,${0.78 * a})`); x.fillStyle = g; x.fillRect(0, h - m * 0.42, w, m * 0.42);
  x.globalAlpha = a; x.textBaseline = 'alphabetic'; const put = (t, wt, px, y, col) => { x.font = `${wt} ${px}px ${F}`; const tw = x.measureText(t).width; if (tw > mw) { px *= mw / tw; x.font = `${wt} ${px}px ${F}`; } x.fillStyle = col; x.fillText(t, X, y); };
  const s = (1 - a) * m * 0.012; put(c.title, 600, m * 0.062, Y - (c.sub ? m * 0.05 : 0) + s, '#ffffff'); if (c.sub) put(c.sub, 400, m * 0.032, Y + s, 'rgba(235,239,243,.86)'); x.fillStyle = '#e59a5c'; x.fillRect(X, Y - (c.sub ? m * 0.128 : m * 0.078), m * 0.055 * a, m * 0.006); x.restore();
}
