// 表面仕上げマテリアル: テクスチャ画像を使わず、フラグメントシェーダで加工目を計算する（どれだけ拡大しても粗くならない）
//  - 旋削（円筒 = 送り目 / 端面 = 同心円）、フライス（正面削り = 円弧 / 側面 = 縦目）、ねじ面、めっき面
//  - 加工目に直交する方向へ反射が伸びる異方性反射。目が画素より細かくなる距離では法線の揺れを消し、その分を粗さに移す
//  - aOcc（occlusion.js が形状から焼き込む遮蔽: xyz = 開いている方向, w = 開口率）で、穴の奥・段の隅の映り込みを落とす
// 頂点属性 aFin = (加工の種類, 中心x, 中心z, 予備)。種類は FIN を参照
import * as THREE from 'three';
export const FIN = { none: 0, cyl: 1, polar: 2, mill: 3, thread: 4 };
const cache = new Map();
const VERT_PARS = `
attribute vec4 aFin; attribute vec4 aOcc; varying vec4 vFin; varying vec4 vOcc; varying vec3 vObj; varying vec3 vObjN;
`;
const FRAG_PARS = `
uniform mat3 normalMatrix; uniform vec4 uMark; /* 送りピッチ[mm], 目の深さ（傾き）, うねり, 正面フライス半径[mm] */ uniform float uFloor;
varying vec4 vFin; varying vec4 vOcc; varying vec3 vObj; varying vec3 vObjN;
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h11(i), h11(i + 1.0), f); }
float d1(float x) { float i = floor(x), f = fract(x); return (h11(i + 1.0) - h11(i)) * 6.0 * f * (1.0 - f); }
float vis1(float fw, float lam) { return 1.0 - smoothstep(0.22, 0.62, fw / lam); }
`;
const FRAG_MARKS = `
{
  float fm = floor(vFin.x + 0.5); vec3 oN = normalize(vObjN); vec3 oT = vec3(0.0, 1.0, 0.0); float s = vObj.y; float lam = uMark.x, amp = uMark.y, wav = uMark.z;
  if (fm > 1.5 && fm < 2.5) { vec2 rr = vObj.xz - vFin.yz; float l = max(length(rr), 1e-4); oT = vec3(rr.x / l, 0.0, rr.y / l); s = l; }
  else if (fm > 2.5 && fm < 3.5) { if (abs(oN.y) > 0.7) { float q = sqrt(max(uMark.w * uMark.w - vObj.z * vObj.z, 1.0)); oT = normalize(vec3(1.0, 0.0, vObj.z / q)); s = vObj.x - q; lam *= 2.6; } else { oT = normalize(vec3(oN.z, 0.0, -oN.x) + vec3(1e-5)); s = dot(vObj, oT); lam *= 1.8; amp *= 0.7; } }
  else if (fm > 3.5) { amp *= 0.35; wav *= 0.4; }
  if (fm < 0.5) { amp = 0.0; wav = 0.0; }
  oT = oT - oN * dot(oT, oN); float tl = length(oT); if (tl < 1e-3) { oT = normalize(cross(oN, vec3(0.31, 0.17, 0.93))); amp = 0.0; } else oT /= tl;
  vec3 vT = normalize(normalMatrix * oT); vT = normalize(vT - normal * dot(vT, normal));
  #ifdef USE_ANISOTROPY
    tbn = mat3(vT, cross(normal, vT), normal);
  #endif
  float fw = max(fwidth(s), 1e-6); if (fw > 4.0) fw = 4.0;
  float k0 = s / lam; float id = floor(k0); float v0 = vis1(fw, lam), v1 = vis1(fw, 0.55);
  float slope = (fract(k0) - 0.5) * 2.0 * amp * (0.65 + 0.7 * h11(id + 7.0)) * v0 + d1(s / 0.55 + 11.3) * wav * v1;
  normal = normalize(normal + vT * slope);
  roughnessFactor = clamp(roughnessFactor * (1.0 + (n1(s / 0.8 + 5.0) - 0.5) * 0.05 * v1 * step(0.5, fm)) + (1.0 - v0) * amp * 0.55, 0.06, 1.0);
}
`;
const FRAG_OCC = `
{
  float ao = clamp(vOcc.w, 0.0, 1.0); float so = 1.0; vec3 bn = vOcc.xyz; float bl = length(bn);
  if (bl > 1e-3) { vec3 wR = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix); float aV = acos(sqrt(clamp(1.0 - ao, 0.0, 1.0))); float aS = 0.34 + material.roughness * 0.8; float d = acos(clamp(dot(bn / bl, wR), -1.0, 1.0)); so = 1.0 - smoothstep(aV - aS * 0.55, aV + aS * 0.65, d); so = mix(ao, so, 0.72); }
  reflectedLight.indirectDiffuse *= ao; vec3 occ = mix(vec3(uFloor) * (0.35 + 0.65 * ao) * mix(vec3(1.0), material.specularColor, 0.6), vec3(1.0), so); reflectedLight.indirectSpecular *= occ; reflectedLight.directSpecular *= smoothstep(0.15, 0.75, ao);
}
`;
function machined(m, { feed = 0.16, amp = 0.09, wave = 0.012, cutter = 48, floor = 0.26 } = {}) {
  m.onBeforeCompile = sh => { sh.uniforms.uMark = { value: new THREE.Vector4(feed, amp, wave, cutter) }; sh.uniforms.uFloor = { value: floor };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS).replace('#include <begin_vertex>', '#include <begin_vertex>\nvFin = aFin; vOcc = aOcc; vObj = position; vObjN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_MARKS).replace('#include <aomap_fragment>', FRAG_OCC); };
  m.customProgramCacheKey = () => 'machined-v2'; return m;
}
// 材質コード → マテリアル（金属の反射率は実測値に近い F0）
export function finishMaterial(code = 'AL') {
  if (cache.has(code)) return cache.get(code); let m; const P = o => new THREE.MeshPhysicalMaterial({ metalness: 1, envMapIntensity: 1, ...o });
  switch (code) {
    case 'AL': m = machined(P({ color: new THREE.Color().setRGB(0.845, 0.85, 0.86), roughness: 0.28, anisotropy: 0.44 }), { feed: 0.16, amp: 0.085, wave: 0.002 }); break;
    case 'S45C': m = machined(P({ color: new THREE.Color().setRGB(0.60, 0.605, 0.615), roughness: 0.2, anisotropy: 0.4 }), { feed: 0.07, amp: 0.05, wave: 0.002 }); break;
    case 'SUS': m = machined(P({ color: new THREE.Color().setRGB(0.66, 0.655, 0.645), roughness: 0.26, anisotropy: 0.45 }), { feed: 0.12, amp: 0.07, wave: 0.002 }); break;
    case 'EZ': m = machined(P({ color: new THREE.Color().setRGB(0.70, 0.725, 0.765), roughness: 0.33 }), { amp: 0, wave: 0 }); break;
    case 'THREAD': m = machined(P({ color: new THREE.Color().setRGB(0.58, 0.585, 0.595), roughness: 0.25, anisotropy: 0.3 }), { feed: 0.07, amp: 0.05, wave: 0.003 }); break;
    case 'GHOST': m = new THREE.MeshStandardMaterial({ color: 0x8b98a5, transparent: true, opacity: 0.28, roughness: 0.8, depthWrite: false }); break;
    default: m = machined(P({ color: 0xb0b4b8, roughness: 0.4 }), {});
  }
  m.userData.finish = code; cache.set(code, m); return m;
}
// 断面のハッチング材質（JIS の断面表示と同じ 45° 細線）。線幅は画素基準で一定
export function hatchMaterial({ spacing = 1.6 } = {}) {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uSp: { value: spacing } }, vertexShader: 'attribute vec2 uv2d; varying vec2 vP; void main(){ vP = uv2d; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uSp; varying vec2 vP; void main(){ float q = (vP.x + vP.y) * 0.70710678 / uSp; float f = fwidth(q); float d = abs(fract(q) - 0.5); float w = max(0.03, f * 0.6); float ln = 1.0 - smoothstep(w, w + f, d); ln *= 1.0 - smoothstep(0.35, 0.8, f); vec3 c = mix(vec3(0.80, 0.70, 0.50), vec3(0.23, 0.17, 0.09), ln * 0.85); gl_FragColor = vec4(c, 1.0); }' });
}
