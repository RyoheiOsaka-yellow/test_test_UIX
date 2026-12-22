// 3D 表示の質感まわり：映り込み用のスタジオ照明、角を丸めた部品形状、素材の差し替え、接地影。
import { compBox } from './core.js';

// 撮影スタジオ風の環境（暗い部屋に大きな面光源を並べたもの）。金属・レジスト・樹脂の艶はここの映り込みで出す
export function studioEnv(THREE, renderer) {
  const sc = new THREE.Scene(), add = (w, h, x, y, z, k, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m);
  };
  const rg = new THREE.SphereGeometry(50, 32, 24), rc = [], rp = rg.attributes.position;
  for (let i = 0; i < rp.count; i++) { const h = Math.max(0, Math.min(1, (rp.getY(i) / 50 * 0.5 + 0.15) / 0.65)), k = h * h * (3 - 2 * h); rc.push(0.03 + 0.14 * k, 0.031 + 0.15 * k, 0.035 + 0.17 * k); }
  rg.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3));
  const room = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
  sc.add(room);
  add(22, 8, -8, 22, -20, 5);                    // 奥の大きな面光源（天面の艶）
  add(8, 30, -30, 12, 6, 5, 0xfff1de);            // 左：暖色
  add(8, 30, 30, 10, 2, 4, 0xdcebff);             // 右：寒色
  add(20, 4, 6, 16, 30, 4);                       // 手前の細い光源（縁のハイライト）
  add(30, 10, 0, -28, 0, 0.7);                    // 下からの弱い返し
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(sc, 0.03, 0.1, 200);
  pm.dispose(); sc.traverse(o => { o.geometry && o.geometry.dispose(); o.material && o.material.dispose(); });
  return rt.texture;
}

// 背景：中央がわずかに明るいグラデーション
const BACK = { dark: ['#6a6f77', '#43474c', '#24272a'], light: ['#ffffff', '#e6e8ea', '#b9bdc1'], warm: ['#e9d9c6', '#c2a98f', '#7d6956'], navy: ['#5b6a86', '#37435a', '#1b2230'] };
export function backdrop(THREE, kind = 'dark') {
  const K = BACK[kind] || BACK.dark;
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const x = cv.getContext('2d');
  const g = x.createRadialGradient(256, 235, 20, 256, 256, 390); g.addColorStop(0, K[0]); g.addColorStop(0.55, K[1]); g.addColorStop(1, K[2]);
  x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  const d = x.getImageData(0, 0, 512, 512); let s = 7; for (let i = 0; i < d.data.length; i += 4) { s = (s * 16807) % 2147483647; const n = (s / 2147483647 - 0.5) * 3; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }   // 階調の縞を防ぐ
  x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return t;
}

// 角を丸めた単位箱。丸みは頂点シェーダで mm 単位に直すので、どんな縦横比に伸ばしても同じ半径になる。
// seg: 丸みの分割数。position は角張った箱のままにしてあり、つかむ判定と影はそちらを使う
export function bevelBox(THREE, seg = 2) {
  const pos = [], nor = [], sgn = [], idx = [], N = 2 * seg + 2;
  const F = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
  for (const [n, u, v] of F) {
    const b = pos.length / 3;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const su = i <= seg ? -1 : 1, sv = j <= seg ? -1 : 1, au = Math.tan((i <= seg ? i - seg : i - seg - 1) / seg * Math.PI / 4), av = Math.tan((j <= seg ? j - seg : j - seg - 1) / seg * Math.PI / 4), L = Math.hypot(1, au, av);
      for (let k = 0; k < 3; k++) { const s = n[k] + u[k] * su + v[k] * sv; sgn.push(s); pos.push(s * 0.5); nor.push((n[k] + u[k] * au + v[k] * av) / L); }
      if (i < N - 1 && j < N - 1) { const a = b + i * N + j; idx.push(a, a + N, a + N + 1, a, a + N + 1, a + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('aSign', new THREE.BufferAttribute(new Float32Array(sgn), 3)); g.setIndex(idx);
  g.userData.bevel = true; g.userData.plain = new THREE.BoxGeometry(1, 1, 1);   // 書き出し用の単純な箱
  return g;
}

// 断面（半径, 高さ）を回した形。高さは -0.5〜0.5。折れ目を保つため、辺ごとに頂点を分ける
export function lathe(THREE, prof, seg, turn = 0) {
  const pos = [], nor = [], idx = [], flat = seg <= 12;
  for (let e = 0; e + 1 < prof.length; e++) {
    const [r0, y0] = prof[e], [r1, y1] = prof[e + 1], dl = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / dl, ny = -(r1 - r0) / dl;
    for (let i = 0; i < seg; i++) {
      const b = pos.length / 3, a0 = turn + i / seg * Math.PI * 2, a1 = turn + (i + 1) / seg * Math.PI * 2, am = (a0 + a1) / 2;
      for (const [r, y, a] of [[r0, y0, a0], [r0, y0, a1], [r1, y1, a1], [r1, y1, a0]]) { const q = flat ? am : a; pos.push(r * Math.sin(a), y, r * Math.cos(a)); nor.push(nr * Math.sin(q), ny, nr * Math.cos(q)); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3)); g.setIndex(idx);
  return g;
}

// 部品ごとに粗さ・金属度・粒子感を変えられるようにした素材。aMat = (粗さ, 金属度, 粒子感, 丸みの半径 mm)
export function partMaterial(THREE, bevel, opt = {}) {
  const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 1, metalness: 1 }, opt));
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aMat; varying vec4 vMat; varying vec3 vMm;
      ${bevel ? 'attribute vec3 aSign; vec3 iScale() { return vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); }' : ''}`)
      .replace('#include <beginnormal_vertex>', bevel ? 'vec3 objectNormal = normal * iScale();' : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', `${bevel ? 'vec3 sc_ = iScale(); float r_ = min(aMat.w, 0.49 * min(sc_.x, min(sc_.y, sc_.z))); vec3 transformed = position + (normal - aSign) * r_ / sc_;' : '#include <begin_vertex>'}
      vMat = aMat; vMm = (instanceMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vMat; varying vec3 vMm;
      float h3(vec3 p) { p = fract(p * 0.3183 + vec3(0.11, 0.17, 0.13)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float grain(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float fade_ = 1.0 - smoothstep(0.25, 0.9, length(fwidth(vMm)) * 7.0);   // 遠くではざらつきを消して、ちらつきを防ぐ
      float gr_ = (grain(vMm * 7.0) * 0.6 + grain(vMm * 16.0) * 0.4 - 0.5) * vMat.z * fade_;
      diffuseColor.rgb *= 1.0 + gr_;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vMat.x * (1.0 - gr_ * 0.5), 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y;');
  };
  m.extensions = { derivatives: true };
  m.customProgramCacheKey = () => 'part' + (bevel ? 1 : 0);
  return m;
}

// 接地影：部品の外形のまわりを、高さに応じてぼかして暗くする（基板に載っている感じを出す）
export function drawContact(ctx, b, side, sc, heightOf, on = () => true) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.setTransform(sc, 0, 0, sc, 0, 0);
  ctx.lineJoin = 'round'; ctx.fillStyle = ctx.strokeStyle = '#000';
  const L = b.comps.filter(c => on(c) && (c.side === side || c.part.th) && c.part.family !== 'pcie' && c.part.family !== 'hole').map(c => ({ B: compBox(c), r: c.side === side ? Math.min(3.2, 0.35 + heightOf(c.part) * 0.42) : 0.4 }));
  const K = 6; ctx.globalAlpha = 0.115;
  for (let k = K; k >= 1; k--) for (const { B, r } of L) { const e = r * k / K, w = B.x1 - B.x0, h = B.y1 - B.y0; ctx.lineWidth = 2 * e; ctx.beginPath(); ctx.rect(B.x0, B.y0, w, h); ctx.stroke(); ctx.fill(); }
  ctx.globalAlpha = 1;
}
// 床に落ちる、ぼけた影（基板全体の形）
export function floorShadow(THREE, W, H) {
  const m = 90, cv = document.createElement('canvas'), w = cv.width = Math.ceil(W + 2 * m), h = cv.height = Math.ceil(H + 2 * m), x = cv.getContext('2d'), im = x.createImageData(w, h), big = Math.min(75, W * 0.34), ins = Math.min(W, H) * 0.24;
  let sd = 5; const ss = (a, b, v) => { const u = Math.max(0, Math.min(1, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {   // 外形からの距離で濃さを決め、わずかな雑音で階調の段を消す
    const dx = Math.abs(i - w / 2) - W / 2, dz = Math.abs(j - h / 2) - H / 2, d = Math.hypot(Math.max(dx + ins, 0), Math.max(dz + ins, 0)) + Math.min(Math.max(dx + ins, dz + ins), 0) - ins, v = 1 - ss(-ins, big, d);
    sd = (sd * 16807) % 2147483647; im.data[(j * w + i) * 4 + 3] = Math.max(0, 138 * v * v + (v > 0 ? (sd / 2147483647 - 0.5) * 2 : 0));
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv), q = new THREE.Mesh(new THREE.PlaneGeometry(W + 2 * m, H + 2 * m), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
  q.rotation.x = -Math.PI / 2; q.position.set(W / 2, -21.8, H / 2); q.renderOrder = -2; return q;
}
// 基板の断面：レジスト、銅箔の層、ガラス繊維の層
export function edgeTexture(THREE, finish) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const x = cv.getContext('2d');
  const core = { black: '#4a412f', green: '#8d8a55', ref: '#b9a468', blue: '#8f8a66', red: '#8f7a5a', white: '#cfc6a4' }[finish] || '#b9a468', mask = { black: '#0b0c0e', green: '#0b3a25', ref: '#1e4632', blue: '#0a1f4a', red: '#4a0d10', white: '#c9cbc8' }[finish] || '#1e4632';
  x.fillStyle = core; x.fillRect(0, 0, 256, 64);
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) { x.fillStyle = rnd() > 0.5 ? 'rgba(255,240,200,0.07)' : 'rgba(0,0,0,0.10)'; x.fillRect(rnd() * 256, rnd() * 64, 4 + rnd() * 18, 1); }
  x.fillStyle = '#b87a45'; for (const y of [7, 14, 22, 30, 38, 46, 54]) x.fillRect(0, y, 256, 1.4);
  x.fillStyle = mask; x.fillRect(0, 0, 256, 4); x.fillRect(0, 60, 256, 4);
  const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t;
}
// ファンの羽根：根元から先へひねりながら後ろへ流れる曲面を n 枚まとめた形。外周の細い輪つき
export function fanBlades(THREE, rad, n = 9, H = 9) {
  const pos = [], idx = [], NR = 9, NC = 6;
  for (let k = 0; k < n; k++) for (const th of [0, 0.7]) {
    const b = pos.length / 3;
    for (let i = 0; i <= NR; i++) for (let j = 0; j <= NC; j++) {
      const t = i / NR, u = j / NC, r = rad * (0.25 + 0.68 * t), a = k / n * Math.PI * 2 + t * t * 0.55 + (u - 0.5) * (0.62 - 0.1 * t), pitch = H * (0.95 - 0.45 * t);
      pos.push(r * Math.cos(a), (u - 0.5) * pitch + Math.sin(u * Math.PI) * 0.9 - th, r * Math.sin(a));
      if (i < NR && j < NC) { const q = b + i * (NC + 1) + j; idx.push(q, q + 1, q + NC + 2, q, q + NC + 2, q + NC + 1); }
    }
  }
  const S = 72, b = pos.length / 3, R = rad * 0.94;
  for (let i = 0; i <= S; i++) { const a = i / S * Math.PI * 2; for (const y of [-H * 0.3, H * 0.3]) pos.push(R * Math.cos(a), y, R * Math.sin(a)); if (i < S) idx.push(b + i * 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2, b + i * 2 + 3, b + i * 2 + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// 重ね描き：わずかにずらした画を何十枚も平均して、輪郭・影・ピントのぼけを滑らかにする
export class Accum {
  constructor(THREE, R) {
    this.THREE = THREE; this.R = R; this.n = 0; this.w = this.h = 0;
    const quad = (frag, o) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial(Object.assign({ uniforms: { t: { value: null }, k: { value: 1 } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 v; uniform sampler2D t; uniform float k; void main(){ gl_FragColor = ' + frag + '; }', depthTest: false, depthWrite: false, toneMapped: false }, o))); m.frustumCulled = false; const s = new THREE.Scene(); s.add(m); return { s, u: m.material.uniforms }; };
    this.add = quad('vec4(texture2D(t, v).rgb, 1.0)', { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.out = quad('vec4(texture2D(t, v).rgb * k, 1.0)', { blending: THREE.NoBlending }); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  size(w, h) {
    if (this.w === w && this.h === h) return; this.free(); const T = this.THREE, o = { type: T.HalfFloatType, format: T.RGBAFormat, minFilter: T.NearestFilter, magFilter: T.NearestFilter };
    this.one = new T.WebGLRenderTarget(w, h, o); this.one.texture.encoding = T.sRGBEncoding; this.sum = new T.WebGLRenderTarget(w, h, { ...o, depthBuffer: false }); this.w = w; this.h = h; this.n = 0;
  }
  free() { this.one && this.one.dispose(); this.sum && this.sum.dispose(); this.one = this.sum = null; this.w = this.h = 0; }
  push(scene, cam) {
    const R = this.R, ac = R.autoClear; R.setRenderTarget(this.one); R.render(scene, cam);
    R.setRenderTarget(this.sum); if (!this.n) { R.setClearColor(0, 0); R.clear(); R.setClearColor(0x2c2e31, 1); }
    R.autoClear = false; this.add.u.t.value = this.one.texture; R.render(this.add.s, this.cam); R.autoClear = ac; R.setRenderTarget(null); this.n++;
  }
  show() { this.out.u.t.value = this.sum.texture; this.out.u.k.value = 1 / this.n; this.R.render(this.out.s, this.cam); }
}
export const halton = (i, b) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };

// 角を丸めた板（横 w・縦 d・厚み h）。holes: [[x, z, 半径], …]
export function plate(THREE, w, d, h, r, holes = [], bev = 0.6) {
  const s = new THREE.Shape(), x = w / 2 - bev, y = d / 2 - bev; r = Math.min(r, x, y);
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2); s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  for (const [hx, hz, hr] of holes) { const q = new THREE.Path(); q.absarc(hx, -hz, hr + bev, 0, Math.PI * 2, true); s.holes.push(q); }
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.01, h - 2 * bev), bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 40 });
  g.rotateX(-Math.PI / 2); g.translate(0, -h / 2 + bev, 0); return g;
}
