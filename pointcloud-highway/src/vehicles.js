// Solid vehicle models for close views: instanced low-poly bodies (sedan, minivan, truck, bus) with
// glazing, wheels and lights. Positions are written by traffic.js every frame.
import * as THREE from 'three';
import { ROWS, LUT_ROWS } from './colormaps.js';

const BODY = 0, GLASS = 1, WHEEL = 2, HEAD = 3, TAIL = 4, CARGO = 5;

class Shape {
  constructor() { this.p = []; this.k = []; }
  quad(a, b, c, d, k) { for (const v of [a, b, c, a, c, d]) { this.p.push(...v); this.k.push(k); } }
  /** Frustum between two rectangles: [u0,u1,width] at height h0 and h1; kinds for sides / top. */
  hull([a0, a1, aw], h0, [b0, b1, bw], h1, side, top, ends = side) {
    const A = [[a0, h0, -aw / 2], [a1, h0, -aw / 2], [a1, h0, aw / 2], [a0, h0, aw / 2]], B = [[b0, h1, -bw / 2], [b1, h1, -bw / 2], [b1, h1, bw / 2], [b0, h1, bw / 2]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(A[i], A[j], B[j], B[i], i % 2 ? ends : side); }
    this.quad(B[0], B[1], B[2], B[3], top);
  }
  wheels(us, w, r) {
    for (const u of us) for (const s of [-1, 1]) { const v = s * (w / 2 - 0.02), n = 10; for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832; this.p.push(u, r, v, u + Math.cos(a) * r, r + Math.sin(a) * r, v, u + Math.cos(b) * r, r + Math.sin(b) * r, v); this.k.push(WHEEL, WHEEL, WHEEL); } }
  }
  lights(uf, ur, w, h, sz = 0.34) {
    for (const s of [-1, 1]) {
      const v = s * (w / 2 - 0.3);
      this.quad([uf, h - 0.08, v - sz / 2], [uf, h - 0.08, v + sz / 2], [uf, h + 0.08, v + sz / 2], [uf, h + 0.08, v - sz / 2], HEAD);
      this.quad([ur, h + 0.02, v - sz / 2], [ur, h + 0.02, v + sz / 2], [ur, h + 0.17, v + sz / 2], [ur, h + 0.17, v - sz / 2], TAIL);
    }
  }
  geometry() { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(this.k, 1)); return g; }
}
const MODELS = {
  sedan() { const s = new Shape(); s.hull([-2.2, 2.25, 1.66], 0.24, [-2.25, 2.3, 1.78], 0.62, BODY, BODY); s.hull([-2.25, 2.3, 1.78], 0.62, [-2.15, 2.1, 1.68], 0.9, BODY, BODY); s.hull([-1.75, 1.05, 1.6], 0.9, [-1.05, 0.35, 1.3], 1.4, GLASS, BODY); s.wheels([-1.4, 1.4], 1.8, 0.33); s.lights(2.31, -2.27, 1.78, 0.64); return s; },
  van() { const s = new Shape(); s.hull([-2.2, 2.2, 1.62], 0.26, [-2.25, 2.25, 1.74], 0.7, BODY, BODY); s.hull([-2.25, 2.25, 1.74], 0.7, [-2.2, 1.95, 1.7], 1.02, BODY, BODY); s.hull([-2.15, 1.75, 1.66], 1.02, [-2.0, 0.95, 1.46], 1.68, GLASS, BODY); s.hull([-2.0, 0.95, 1.46], 1.68, [-1.9, 0.8, 1.36], 1.8, BODY, BODY); s.wheels([-1.4, 1.4], 1.76, 0.34); s.lights(2.26, -2.27, 1.74, 0.8); return s; },
  truck() { const s = new Shape(); s.hull([-4.9, 4.9, 1.0], 0.62, [-4.9, 4.9, 1.0], 0.9, WHEEL, WHEEL); s.hull([3.0, 5.0, 2.2], 0.5, [3.0, 5.02, 2.24], 1.45, BODY, BODY); s.hull([3.0, 5.02, 2.2], 1.45, [3.05, 4.7, 2.1], 2.35, GLASS, BODY); s.hull([3.05, 4.7, 2.1], 2.35, [3.05, 4.4, 2.0], 2.7, BODY, BODY); s.hull([-4.95, 2.75, 2.42], 0.95, [-4.95, 2.75, 2.42], 3.35, CARGO, CARGO); s.wheels([-3.8, -2.7, 3.9], 2.36, 0.5); s.lights(5.04, -4.98, 2.2, 0.82, 0.4); return s; },
  bus() { const s = new Shape(); s.hull([-5.4, 5.4, 2.44], 0.35, [-5.4, 5.45, 2.48], 1.25, BODY, BODY); s.hull([-5.4, 5.45, 2.48], 1.25, [-5.35, 5.3, 2.4], 2.45, GLASS, BODY); s.hull([-5.35, 5.3, 2.4], 2.45, [-5.3, 5.1, 2.3], 3.1, BODY, BODY); s.wheels([-3.1, 3.0], 2.5, 0.48); s.lights(5.47, -5.43, 2.44, 0.75, 0.42); return s; },
};
export const VEHICLE_KINDS = Object.keys(MODELS);

export function buildVehicleMeshes(counts, lut, pointMat) {
  const u = pointMat.uniforms;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uLut: { value: lut }, uMode: u.uMode, uRow: u.uRow, uHMin: u.uHMin, uHMax: u.uHMax, uHeightMix: u.uHeightMix, uGain: u.uGain, uFog: u.uFog, uFogStart: u.uFogStart, uClsMask: u.uClsMask },
    vertexShader: /* glsl */ `
      attribute float kind; attribute vec4 iPos; attribute vec3 iDir; // x, y, z, grade · heading xz, tone
      varying float vKind, vTone, vY; varying vec3 vVp, vL;
      #include <clipping_planes_pars_vertex>
      void main() {
        vec2 t = iDir.xy; vec3 w = iPos.xyz + vec3(t.x * position.x - t.y * position.z, position.y + iPos.w * position.x, t.y * position.x + t.x * position.z);
        vec4 mvPosition = modelViewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * mvPosition;
        vVp = mvPosition.xyz; vKind = kind; vTone = iDir.z; vY = w.y; vL = position;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uLut; uniform float uMode, uRow, uHMin, uHMax, uHeightMix, uGain, uFog, uFogStart; uniform float uClsMask[32];
      varying float vKind, vTone, vY; varying vec3 vVp, vL;
      #include <clipping_planes_pars_fragment>
      vec3 lut(float row, float t) { return texture2D(uLut, vec2(clamp(t, 0.002, 0.998), (row + 0.5) / ${LUT_ROWS}.0)).rgb; }
      void main() {
        #include <clipping_planes_fragment>
        if (uClsMask[24] < 0.5) discard;
        vec3 n = normalize(cross(dFdx(vVp), dFdy(vVp)));
        float lam = 0.42 + 0.58 * abs(dot(n, normalize(vec3(0.35, 0.75, 0.6)))), fog = exp(-max(0.0, -vVp.z - uFogStart) * uFog * 0.0006);
        if (vKind > 2.5 && vKind < 4.5) { gl_FragColor = vec4((vKind < 3.5 ? vec3(1.0, 0.93, 0.74) : vec3(1.0, 0.1, 0.07)) * fog, 1.0); return; }
        float I = vKind < 0.5 ? 0.26 + 0.42 * vTone : vKind < 1.5 ? 0.07 : vKind < 2.5 ? 0.05 : 0.34 + 0.3 * vTone;
        if (vKind > 0.5 && vKind < 1.5) I += 0.12 * pow(1.0 - abs(n.z), 3.0);
        if (vKind > 4.5) I -= 0.07 * step(mod(vL.x + 40.0, 1.2), 0.05);
        I = clamp(I * uGain, 0.0, 1.0); float hN = clamp((vY - uHMin) / (uHMax - uHMin), 0.0, 1.0); vec3 c;
        if (uMode < 0.5) c = lut(uRow, 0.09 + 0.91 * clamp(mix(I, hN, uHeightMix) * 1.08, 0.0, 1.0));
        else if (uMode < 1.5) c = lut(uRow, 0.06 + 0.94 * hN) * (0.4 + I);
        else if (uMode < 2.5) c = vec3(pow(I, 0.8));
        else if (uMode < 3.5) c = lut(${ROWS.classes}.0, 24.5 / 32.0) * (0.4 + I);
        else if (uMode < 4.5) c = vec3(0.16, 0.17, 0.2) * (0.5 + I);
        else if (uMode < 5.5) c = vec3(0.9, 0.92, 0.95) * I * 1.3;
        else c = vec3(1.0, 0.56, 0.16) * (0.2 + I);
        gl_FragColor = vec4(c * lam * fog, 1.0);
      }`,
    side: THREE.DoubleSide, clipping: true,
  });
  const group = new THREE.Group(), sets = {};
  for (const k of VEHICLE_KINDS) {
    const n = counts[k] || 0; if (!n) continue;
    const g = MODELS[k]().geometry(), pos = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), dir = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    pos.setUsage(THREE.DynamicDrawUsage); dir.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) pos.array[i * 4 + 1] = -1e6;
    g.setAttribute('iPos', pos); g.setAttribute('iDir', dir); g.instanceCount = n;
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.layers.set(3); group.add(m); // BASE_LAYER
    sets[k] = { pos, dir };
  }
  return { group, sets, material: mat, commit() { for (const k in sets) { sets[k].pos.needsUpdate = true; sets[k].dir.needsUpdate = true; } }, dispose() { group.children.forEach((m) => m.geometry.dispose()); mat.dispose(); } };
}
