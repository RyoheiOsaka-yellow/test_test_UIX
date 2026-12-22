// 人流データの見せ方の部品 (src/gps.js から使う)
//   glassMaterial : 柱とタイル。光の当たり方で色が変わらない (凡例の色と合う) 半透明の材質。柱には凡例の目盛りの高さに横線を入れる
//   initRings     : 会場のまわりの輪。人数 ÷ 収容人数を 1 周の長さで示す (柱にすると画面からはみ出すため)
//   initTags      : 人数の多い場所と会場の名札
//   initDots      : 1 粒 = N 人の点。建物の上・道・会場に置く
import * as THREE from 'three';
import { topOf } from './cityplus.js';

export function glassMaterial({ column }) {
  const u = { uTick: { value: [0, 0, 0, 0] }, uCap: { value: 1e9 }, uAlpha: { value: 1 }, uInk: { value: 0 } };
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: column });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL, vS, vN; attribute float aA; varying float vA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA; vS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vL = position; vN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL, vS, vN; varying float vA; uniform float uTick[4], uCap, uAlpha, uInk;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 p = vec3(vL.x + 0.5, vL.y, vL.z + 0.5) * vS, q = min(p, vS - p), w = fwidth(p) * 1.2 + 0.001; bool top = vN.y > 0.5;
        float ex = 1.0 - smoothstep(0.0, w.x, q.x), ez = 1.0 - smoothstep(0.0, w.z, q.z), ey = 1.0 - smoothstep(0.0, w.y, vS.y - p.y);
        ${column ? `float e = top ? max(ex, ez) : max(ey, abs(vN.x) > 0.5 ? ez : ex), k = 0.0; if (!top) for (int i = 0; i < 4; i++) k = max(k, (1.0 - smoothstep(0.0, max(0.6, w.y), abs(p.y - uTick[i]))) * step(uTick[i], vS.y - 1.0));
        float g = vL.y; diffuseColor.a *= top ? 0.98 : mix(0.42, 0.9, g * g); diffuseColor.rgb *= top ? 1.06 : (abs(vN.x) > 0.5 ? 0.9 : 1.0);
        vec3 ink = mix(vec3(1.0), diffuseColor.rgb * 0.35, uInk); diffuseColor.rgb = mix(diffuseColor.rgb, ink, max(e * 0.65, k * 0.55)); diffuseColor.a = max(diffuseColor.a, max(e, k) * 0.9);
        if (vS.y > uCap - 0.5 && (top || p.y > vS.y - 7.0)) diffuseColor = vec4(mix(vec3(1.0), diffuseColor.rgb * 0.2, uInk * 0.9), 1.0);`   // 上限を超えた柱は、上の端に帯を付ける
    : `float e = max(ex, ez), d = min(q.x, q.z) / min(vS.x, vS.z); diffuseColor.a = min(1.0, diffuseColor.a * (0.86 + 0.3 * (1.0 - smoothstep(0.0, 0.16, d))) + e * 0.25); if (!top) diffuseColor.a *= 0.4;`}
        diffuseColor.a *= uAlpha${column ? '' : ' * vA'}; }`);
  };
  m.customProgramCacheKey = () => 'gpsglass' + column; m.userData.u = u; return m;
}

// ---- 会場の輪 ----
export function initRings(scene, models, baseY) {
  const rings = new Map(), group = new THREE.Group(); group.name = 'gps-rings'; scene.add(group);
  for (const m of models) {
    const R = Math.hypot(m.L || 100, m.W || 100) / 2 + 12, W = Math.max(9, R * 0.13), g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
    const mt = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uF: { value: 0 }, uC: { value: new THREE.Color() }, uB: { value: new THREE.Color('#ffffff') }, uI: { value: new THREE.Color('#1a2340') }, uR: { value: R }, uW: { value: W }, uS: { value: (R + W) * 2.1 } },
      vertexShader: 'varying vec2 vP; uniform float uS; void main() { vP = position.xz * uS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x * uS, 0.0, position.z * uS, 1.0); }',
      fragmentShader: `varying vec2 vP; uniform float uF, uR, uW; uniform vec3 uC, uB, uI;
        void main() { float r = length(vP), a = fract(atan(vP.x, -vP.y) / 6.2831853 + 1.0), w = fwidth(r) + 0.01, in0 = smoothstep(uR - w, uR, r) * (1.0 - smoothstep(uR + uW, uR + uW + w, r)); if (in0 < 0.01) discard;
          float on = step(a, uF), arc = 6.2831853 * r, q = fract(a * 4.0 + 0.5) - 0.5, tk = (1.0 - smoothstep(0.7, 0.7 + w, abs(q) / 4.0 * arc)), t2 = fract(a * 20.0 + 0.5) - 0.5, ts = (1.0 - smoothstep(0.35, 0.35 + w, abs(t2) / 20.0 * arc)) * step(uR + uW * 0.62, r), ed = 1.0 - smoothstep(0.0, w * 1.3, min(r - uR, uR + uW - r));
          vec3 c = mix(uB, uC, on); float al = mix(0.42, 0.95, on); c = mix(c, uI, max(max(tk, ts * 0.7), ed * 0.7)); al = max(al, max(tk, max(ts, ed)) * 0.85); gl_FragColor = vec4(c, al * in0); }` });
    const o = new THREE.Mesh(g, mt); o.position.set(m.x, (baseY(m.id) ?? 0) + 0.8, -m.y); o.renderOrder = 6; o.visible = false; o.frustumCulled = false; group.add(o); rings.set(m.id, { o, m, R: R + W });
  }
  return { rings, hide: () => rings.forEach(q => { q.o.visible = false; }), set: (id, f, color, dark) => { const q = rings.get(id); if (!q) return; const U = q.o.material.uniforms; q.o.visible = true; U.uF.value = Math.min(1, f); U.uC.value.setRGB(color[0] / 255, color[1] / 255, color[2] / 255, THREE.SRGBColorSpace); U.uB.value.set(dark ? '#33415f' : '#ffffff'); U.uI.value.set(dark ? '#dfe9ff' : '#1a2340'); } };
}

// ---- 名札 (画面の上で一定の大きさ) ----
export function initTags(scene, max = 6) {
  const group = new THREE.Group(), pool = [], cache = new Map(), dpr = 2; group.name = 'gps-tags'; scene.add(group);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 6), 3)); const lm = new THREE.LineBasicMaterial({ color: '#1a2340', transparent: true, opacity: 0.75, depthTest: false }), line = new THREE.LineSegments(lg, lm); line.frustumCulled = false; line.renderOrder = 58; group.add(line);
  for (let i = 0; i < max; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false })); s.center.set(0.5, 0); s.renderOrder = 60 + i; s.visible = false; group.add(s); pool.push(s); }
  const F = 'system-ui, "Hiragino Sans", "Noto Sans JP", "Noto Sans CJK JP", sans-serif';
  function tex(t, dark) {   // t = { title, big, unit, sub, color, strong }
    const key = [t.title, t.big, t.unit, t.sub, t.color, t.strong, dark].join('|'); let e = cache.get(key); if (e) { cache.delete(key); cache.set(key, e); return e; }
    const c = document.createElement('canvas'), x = c.getContext('2d'), k = t.strong ? 1.12 : 1, f1 = `600 ${11 * k}px ${F}`, f2 = `700 ${17 * k}px ${F}`, f3 = `500 ${10.5 * k}px ${F}`; x.font = f1; const w1 = x.measureText(t.title).width; x.font = f2; const wb = x.measureText(t.big).width; x.font = f3; const wu = x.measureText(t.unit).width, ws = t.sub ? x.measureText(t.sub).width : 0;
    const W = Math.ceil(Math.max(w1, wb + wu + 3, ws) + 22), H = Math.ceil((t.sub ? 54 : 40) * k); c.width = W * dpr; c.height = (H + 2) * dpr; x.scale(dpr, dpr); x.fillStyle = dark ? 'rgba(12,18,34,0.9)' : 'rgba(255,255,255,0.94)'; x.strokeStyle = dark ? 'rgba(160,190,240,0.5)' : 'rgba(26,35,64,0.35)'; x.lineWidth = 1; x.beginPath(); x.roundRect(1, 1, W - 2, H - 2, 6); x.fill(); x.stroke();
    x.fillStyle = t.color; x.beginPath(); x.roundRect(5, 6, 3.5, H - 12, 1.7); x.fill(); const ink = dark ? '#f2f6ff' : '#16203a', sub = dark ? '#a9b9d8' : '#54617c';
    x.textBaseline = 'alphabetic'; x.fillStyle = sub; x.font = f1; x.fillText(t.title, 14, 14.5 * k); x.fillStyle = ink; x.font = f2; x.fillText(t.big, 14, 32 * k); x.fillStyle = sub; x.font = f3; x.fillText(t.unit, 14 + wb + 3, 32 * k); if (t.sub) x.fillText(t.sub, 14, 46.5 * k);
    const T = new THREE.CanvasTexture(c); T.colorSpace = THREE.SRGBColorSpace; T.generateMipmaps = false; T.minFilter = THREE.LinearFilter; e = { T, W, H: H + 2 }; cache.set(key, e); if (cache.size > 60) { const [k0, e0] = cache.entries().next().value; if (!pool.some(p => p.visible && p.material.map === e0.T)) { cache.delete(k0); e0.T.dispose(); } } return e;
  }
  let list = [];
  return {
    set(l, dark) { list = l.slice(0, max); lm.color.set(dark ? '#cfe0ff' : '#1a2340'); const P = lg.attributes.position.array; P.fill(0);
      pool.forEach((s, i) => { const t = list[i]; s.visible = !!t; if (!t) return; const e = tex(t, dark); if (s.material.map !== e.T) { const had = !!s.material.map; s.material.map = e.T; if (!had) s.material.needsUpdate = true; } s.userData = e; s.position.set(t.x, t.y1, -t.y); P.set([t.x, t.y0, -t.y, t.x, t.y1, -t.y], i * 6); }); lg.attributes.position.needsUpdate = true; line.visible = list.length > 0; },
    size(cam, hpx) { const k = cam.isPerspectiveCamera ? 2 * Math.tan(cam.fov * Math.PI / 360) / cam.zoom / hpx : (cam.top - cam.bottom) / cam.zoom / hpx; for (const s of pool) if (s.visible) s.scale.set(s.userData.W * k, s.userData.H * k, 1); },
    get list() { return list; },
  };
}

// ---- 粒: 1 粒 = unit 人 ----
// 置き場所は、メッシュ (スロット) × 群れ (0〜3 = 建物の用途、4 = 道、5 = 会場) ごとに順位を付けて先に決めておき、人数ぶんの順位までを出す。時刻や日を変えても、残る粒は動かない
export const DG = 6;
export function initDots({ scene, nSlot, place, colors }) {
  const val = new Float32Array(Math.max(1, nSlot * DG) * 4), tex = new THREE.DataTexture(val, DG, Math.max(1, nSlot), THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const mt = new THREE.ShaderMaterial({ uniforms: { uV: { value: tex }, uPx: { value: 900 }, uIn: { value: new THREE.Color(colors.in) }, uOut: { value: new THREE.Color(colors.out) }, uEdge: { value: 0.55 } },
    vertexShader: `attribute vec3 meta; uniform sampler2D uV; uniform float uPx; uniform vec3 uIn, uOut; varying vec3 vC; void main() { vec4 v = texelFetch(uV, ivec2(int(meta.x), int(meta.y)), 0); float r = fract(meta.z), k = clamp(v.x - floor(meta.z), 0.0, 1.0); vC = r < v.y ? uOut : uIn;
      vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(uPx * 6.0 / gl_Position.w, 2.6, 15.0) * (0.35 + 0.65 * k); if (k <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: 'varying vec3 vC; uniform float uEdge; void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; float d = dot(p, p); if (d > 1.0) discard; float l = 1.0 - d; gl_FragColor = vec4(vC * mix(uEdge, 1.12, smoothstep(0.0, 0.55, l)), 1.0); }' });
  let pts = null, cap = new Int32Array(nSlot * DG), total = 0;
  function build(need) {
    total = 0; for (let g = 0; g < need.length; g++) { cap[g] = Math.max(cap[g], need[g] > 0 ? Math.ceil(need[g] * 1.3) + 2 : 0); total += cap[g]; }
    const P = new Float32Array(total * 3), M = new Float32Array(total * 3); let o = 0;
    for (let s = 0; s < nSlot; s++) for (let u = 0; u < DG; u++) { const n = cap[s * DG + u]; if (!n) continue; const q = place(s, u, n); for (let k = 0; k < n; k++) { P[o * 3] = q[k * 3]; P[o * 3 + 1] = q[k * 3 + 1]; P[o * 3 + 2] = -q[k * 3 + 2]; M[o * 3] = u; M[o * 3 + 1] = s; M[o * 3 + 2] = k + Math.abs(Math.sin((k + 1) * 12.9898 + s * 4.1 + u) * 43758.5453) % 1 * 0.998; o++; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('meta', new THREE.BufferAttribute(M, 3)); if (pts) { pts.geometry.dispose(); pts.geometry = g; } else { pts = new THREE.Points(g, mt); pts.name = 'gps-dots'; pts.frustumCulled = false; pts.renderOrder = 7; scene.add(pts); }
  }
  return {
    hide() { if (pts) pts.visible = false; },
    // need[s * DG + u] = 粒の数 (小数のままでよい。端数は小さい粒になる)、share[s] = 県外の割合
    set(need, share, dark) { let grow = !pts; for (let g = 0; g < need.length && !grow; g++) if (need[g] > cap[g]) grow = true; if (grow) build(need); for (let g = 0; g < need.length; g++) { val[g * 4] = need[g]; val[g * 4 + 1] = share[(g / DG) | 0]; } tex.needsUpdate = true; pts.visible = true; const C = dark ? colors.dark : colors; mt.uniforms.uIn.value.set(C.in); mt.uniforms.uOut.value.set(C.out); mt.uniforms.uEdge.value = dark ? 0.8 : 0.55; },
    size(hpx, fov) { mt.uniforms.uPx.value = hpx / (2 * Math.tan(fov * Math.PI / 360)); }, get total() { return total; }, get mesh() { return pts; },
  };
}
// 建物の上に粒を置く: 屋上の面の中に散らし、いっぱいになったら上へ重ねる
export function roofPlacer({ pos, idx, starts, meta }) {
  const tops = new Map();
  const top = i => { let t = tops.get(i); if (t !== undefined) return t; const q = topOf(pos, idx, starts[i], starts[i + 1], meta[i].z[1]); let A = 0; const cum = []; for (const T of q.top) { A += Math.abs((T[1][0] - T[0][0]) * (T[2][1] - T[0][1]) - (T[2][0] - T[0][0]) * (T[1][1] - T[0][1])) / 2; cum.push(A); } t = A > 4 ? { T: q.top, cum, A } : null; tops.set(i, t); return t; };
  return (i, k, R, out, o) => {   // k = その建物での順番
    const m = meta[i], t = top(i), h = m.z[1] - m.z[0], lift = m.a < 330 && h < 11.5 ? 3.6 : 1.8, A = t ? t.A : Math.max(20, m.a * 0.6), per = Math.max(2, Math.floor(A / 30)), y = m.z[1] + lift + Math.floor(k / per) * 4.4 + R() * 0.8;
    if (t) { const r = R() * t.A; let j = 0; while (j < t.cum.length - 1 && t.cum[j] < r) j++; let a = R(), b = R(); if (a + b > 1) { a = 1 - a; b = 1 - b; } const T = t.T[j]; out[o] = T[0][0] + (T[1][0] - T[0][0]) * a + (T[2][0] - T[0][0]) * b; out[o + 2] = T[0][1] + (T[1][1] - T[0][1]) * a + (T[2][1] - T[0][1]) * b; }
    else { out[o] = m.c[0] / 10 + (R() - 0.5) * (m.bb[2] - m.bb[0]) / 20; out[o + 2] = m.c[1] / 10 + (R() - 0.5) * (m.bb[3] - m.bb[1]) / 20; }
    out[o + 1] = y;
  };
}
