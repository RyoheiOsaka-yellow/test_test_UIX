import * as THREE from 'three';
import { ROWS, LUT_ROWS } from './colormaps.js';

const VIS_GLSL = `
  uniform sampler2D uVis;
  float visOf(float id) { return texture2D(uVis, vec2((mod(id, 256.0) + 0.5) / 256.0, (floor(id / 256.0) + 0.5) / 256.0)).r; }
`;

/** 256×256 R8 texture: element id → visible (1) / hidden (0). Index 65535 = unassigned points. */
export function createVisibilityTexture() {
  const data = new Uint8Array(256 * 256).fill(255);
  const tex = new THREE.DataTexture(data, 256, 256, THREE.RedFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.NearestFilter; tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true;
  return tex;
}

export function createPointMaterial(lut, visTex) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uLut: { value: lut },
      uVis: { value: visTex },
      uMode: { value: 0 },          // 0 lidar(intensity×height) 1 elevation 2 intensity 3 class 4 deviation 5 realistic
      uRow: { value: 0 },           // colormap row for modes 0/1
      uSize: { value: 2.0 },
      uMinPx: { value: 1.8 },
      uMaxPx: { value: 5.0 },
      uHMin: { value: -2 },
      uHMax: { value: 40 },
      uHeightMix: { value: 0.3 },
      uGain: { value: 1.0 },
      uSelected: { value: -1 },
      uDevRange: { value: 50 },
      uViewportH: { value: 800 },
      uPixelRatio: { value: 1 },
      uClsMask: { value: new Float32Array(32).fill(1) },
      uSpacing: { value: new Float32Array(32).fill(0.5) }, // nominal sample spacing (m) per class → splat radius
      uTanHalfFov: { value: 0.4877 },
      uOpacity: { value: 1 },
      uSurfel: { value: 1 },   // 1 = normal-oriented elliptical splats
      uHasRgb: { value: 0 },
      uLodScale: { value: 1 },
      uShade: { value: 0.5 },  // normal-based shading amount
      // accumulation ("X-ray") rendering: additive gaussian splats. Each point carries the screen area it
      // represents (sample spacing² × pixels-per-metre²), so a surface accumulates a weight equal to its
      // coverage (≈ number of overlapping layers × class opacity) whatever the sampling density, distance or LOD
      uAccum: { value: 0 },
      // surface splatting (solid style): 0 = plain opaque splats, 1 = depth prepass, 2 = blend pass (gaussian-weighted
      // average of every splat lying within a few centimetres of the front surface found by the prepass)
      uSplat: { value: 0 },
      tFront: { value: null },
      uBase: { value: 1 },     // base surfaces are drawn: synthesised facade points are then redundant
      uNearFar: { value: new THREE.Vector2(1, 7000) },
      uClsW: { value: new Float32Array(32).fill(1) },
      uClsK: { value: new Float32Array(32).fill(1) },
      uClsMax: { value: new Float32Array(32).fill(6) }, // largest splat (px): big for continuous surfaces, small for sparse see-through classes  // splat width relative to the sample spacing (smooth fill vs crisp dots)
      uFog: { value: 0.0 },
      uFogStart: { value: 300 },
      // scan sweep: an expanding ring that brightens points; points beyond uRevealR are hidden
      uSweepC: { value: new THREE.Vector3() },
      uSweepR: { value: -1e6 },
      uSweepW: { value: 14 },
      uSweepK: { value: 0 },
      uRevealR: { value: 1e9 },
    },
    vertexShader: /* glsl */ `
      attribute float intensity;
      attribute float cls;
      attribute float dev;
      attribute float elem;
      attribute vec3 rgb;
      attribute float sp;          // nominal spacing of a measured point in 2 cm steps (0 = class default)
      uniform float uHasRgb;
      uniform sampler2D uLut;
      uniform float uMode, uRow, uSize, uMinPx, uMaxPx, uHMin, uHMax, uHeightMix, uGain, uSelected, uDevRange, uViewportH, uPixelRatio;
      uniform float uClsMask[32];
      uniform float uSpacing[32];
      uniform float uTanHalfFov;
      uniform float uShade, uLodScale;
      uniform float uClsW[32];
      uniform float uClsK[32];
      uniform float uClsMax[32];
      uniform float uSplat, uBase;
      uniform float uAccum, uFog, uFogStart, uSweepR, uSweepW, uSweepK, uRevealR;
      uniform vec3 uSweepC;
      varying vec3 vColor;
      varying vec3 vNv;
      varying float vSize;
      varying float vHide;
      varying float vAlpha;
      varying float vViewZ;
      varying float vPpm;
      #include <clipping_planes_pars_vertex>
      ${VIS_GLSL}
      vec3 lut(float row, float t) { return texture2D(uLut, vec2(clamp(t, 0.002, 0.998), (row + 0.5) / ${LUT_ROWS}.0)).rgb; }
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
        int ci = int(cls + 0.5);
        float sweepD = length(position.xz - uSweepC.xz);
        vHide = (uClsMask[ci] < 0.5 || visOf(elem) < 0.5 || sweepD > uRevealR) ? 1.0 : 0.0;
        float hN = clamp((position.y - uHMin) / (uHMax - uHMin), 0.0, 1.0);
        float I = clamp(intensity * uGain, 0.0, 1.0);
        float devMm = dev * 255.0 - 128.0;
        bool measuredPt = sp > 0.5;    // survey return, as opposed to a synthesised one
        float spacing = measuredPt ? sp * 0.02 : uSpacing[ci];
        vec3 c;
        if (uMode < 0.5) c = lut(uRow, 0.09 + 0.91 * clamp(mix(I, hN, uHeightMix) * 1.08, 0.0, 1.0));
        else if (uMode < 1.5) c = lut(uRow, 0.06 + 0.94 * hN);
        else if (uMode < 2.5) c = vec3(pow(I, 0.8));
        else if (uMode < 3.5) c = lut(${ROWS.classes}.0, (cls + 0.5) / 32.0) * (0.75 + 0.5 * I);
        else if (uMode < 4.5) {
          bool structural = !measuredPt && (ci == 17 || ci == 20 || ci == 21 || ci == 22 || ci == 23 || ci == 27 || ci == 29 || ci == 25);
          c = structural ? lut(${ROWS.deviation}.0, 0.5 + devMm / (2.0 * uDevRange)) : vec3(0.16, 0.17, 0.2);
        }
        else if (uMode > 5.5) c = (measuredPt ? vec3(0.42, 0.88, 1.0) : vec3(1.0, 0.56, 0.16)) * (0.3 + 0.9 * I);
        else c = uHasRgb > 0.5 && dot(rgb, vec3(1.0)) > 0.004 ? (uSplat > 0.5 ? pow(rgb, vec3(1.75)) * 1.05 : rgb) : lut(${ROWS.realistic}.0, (cls + 0.5) / 32.0) * (0.55 + 0.9 * I);
        float sel = step(abs(elem - uSelected), 0.5);
        c = mix(c, vec3(1.0, 0.72, 0.18), sel * (uMode > 3.5 && uMode < 4.5 ? 0.0 : 0.9));
        // surfel normal in view space (zero when the point has no normal → disc, unshaded)
        vec3 nv = vec3(0.0);
        if (dot(normal, normal) > 0.05) {
          nv = normalize(normalMatrix * normal);
          if (nv.z < 0.0) nv = -nv; // orientation is ambiguous: face the camera
          float lam = 0.45 + 0.55 * abs(dot(nv, normalize(vec3(0.35, 0.75, 0.6))));
          c *= mix(1.0, lam, uShade * (1.0 - 0.6 * uAccum));
        }
        vNv = nv;
        float dist = max(1.0, -mvPosition.z);
        float ppm = uViewportH / (2.0 * uTanHalfFov * dist);          // CSS pixels per metre at this depth
        float fog = exp(-max(0.0, dist - uFogStart) * uFog * 0.0006);
        float band = uSweepK * exp(-pow((sweepD - uSweepR) / uSweepW, 2.0));
        c = mix(c, vec3(0.7, 1.0, 1.0), clamp(band, 0.0, 0.85));
        float px, alpha = 1.0;
        if (uAccum > 0.5) {
          // gaussian splat ~1.7× the local sample spacing; energy per point = ppm² / ρ0 spread over the kernel
          float sps = spacing * uLodScale;
          bool hasN = dot(normal, normal) > 0.05;
          float spx = sps * ppm;                                         // spacing in pixels = side of the area this point stands for
          px = clamp(spx * (hasN ? uClsK[ci] : 0.6) * uSize * 0.5, 1.3, hasN ? uClsMax[ci] : 5.0) * (1.0 + sel * 0.6);
          float kernel = px > 2.5 ? 0.288 : 1.0;                       // ∫ exp(-10 r²) over the unit sprite, or a flat square
          float wgt = uClsW[ci];
          if (ci == 21 && !measuredPt) wgt *= 0.35;                      // where the survey holds the parapet, synthesised faces only fill in
          if (ci == 21 && normal.y > 0.9) wgt *= 0.22;                   // parapet copings are sampled far denser than the faces
          if (px <= 2.5 && hasN) wgt *= max(abs(nv.z), 0.2);            // projected area (large splats get this from the ellipse)
          alpha = wgt * spx * spx / (kernel * px * px);
          alpha = min(alpha, 3.0) * fog * (1.0 + 2.5 * band) * (1.0 + 2.0 * sel);
        } else {
          // distance-attenuated size, and a splat that covers the nominal sample spacing so surfaces close up
          px = uSize * uViewportH / dist * 0.45;
          bool hasN = dot(normal, normal) > 0.05;
          float cap = hasN ? max(uMaxPx * 1.7, min(uClsMax[ci], 120.0)) : uMaxPx * 1.7; // continuous surfaces may grow to close up
          float splat = spacing * uLodScale * (hasN ? uClsK[ci] * 0.85 : 0.62) * ppm * uSize * 0.5;
          px = clamp(max(min(px, uMaxPx * 1.7), min(splat, cap)), uMinPx, cap) * (1.0 + sel * 0.8);
          if (uSplat > 0.5) { // overlapping splats: diameter ≈ 2 × spacing closes the surface, weights hide the overlap
            float k = hasN ? (ci == 6 || ci == 26 ? 1.7 : ci == 5 || ci == 3 || ci == 30 ? 1.5 : ci == 20 ? 1.7 : 2.0) : 0.75;
            px = clamp(spacing * uLodScale * k * ppm * uSize * 0.5, uMinPx, hasN ? 230.0 : 14.0) * (1.0 + sel * 0.2);
            // close to the camera the base surface carries the shape: keep the returns themselves small and crisp
            float capPx = ci == 17 || ci == 11 || ci == 20 ? 4.0 : (ci == 6 || ci == 26) && !measuredPt ? 2.2 : ci == 22 || ci == 23 || ci == 27 || ci == 21 ? 3.0 : ci == 2 || ci == 9 ? 9.0 : ci == 6 ? (normal.y > 0.5 ? mix(6.0, 60.0, smoothstep(50.0, 130.0, dist)) : 6.0) : hasN ? 9.0 : 5.0;
            if (uBase > 0.5 && !measuredPt && (ci == 6 || ci == 26)) vHide = 1.0;
            px = min(px, max(capPx, uMinPx));
            if (uSplat < 1.5) px = max(uMinPx, px * 0.8);
          }
          c *= fog;
        }
        vColor = c;
        vAlpha = alpha;
        vViewZ = mvPosition.z; vPpm = ppm;
        vSize = px;
        gl_PointSize = px * uPixelRatio;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity, uSurfel, uAccum, uSplat;
      uniform highp sampler2D tFront;
      uniform vec2 uNearFar;
      uniform mat4 projectionMatrix;
      varying float vViewZ;
      varying float vPpm;
      varying vec3 vColor;
      varying float vSize;
      varying float vHide;
      varying float vAlpha;
      varying vec3 vNv;
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        if (vHide > 0.5) discard;
        float r2 = 0.0;
        float depth = gl_FragCoord.z;
        float zv = vViewZ;
        if (vSize > 2.5) {
          vec2 d = gl_PointCoord - 0.5;
          vec2 a = vec2(vNv.x, -vNv.y); // projected normal (PointCoord y points down)
          float la = length(a);
          if (uSurfel > 0.5 && vNv.z > 0.0 && uAccum < 0.5) {
            // true surfel depth: the fragment lies on the tangent plane, not at the sprite centre. Coplanar
            // splats then share one continuous depth, so EDL shades the surface instead of outlining every disc.
            vec2 off = vec2(d.x, -d.y) * vSize / vPpm;                 // view-space offset (m)
            float z = vViewZ - dot(vNv.xy, off) / max(vNv.z, 0.18);
            zv = z;
            depth = clamp((projectionMatrix[2][2] * z + projectionMatrix[3][2]) / (-z) * 0.5 + 0.5, 0.0, 1.0);
          }
          if (uSurfel > 0.5 && la > 0.03) {
            // ellipse: the disc on the tangent plane foreshortens along the projected normal by |n.z|
            a /= la;
            float cosv = max(abs(vNv.z), 0.18);
            float u = dot(d, a) / cosv, v = dot(d, vec2(-a.y, a.x));
            r2 = u * u + v * v;
          } else r2 = dot(d, d);
          if (r2 > 0.25) discard;
        }
        if (uAccum > 0.5) {
          float w = vAlpha * (vSize > 2.5 ? exp(-10.0 * r2) : 1.0);
          gl_FragColor = vec4(vColor * w, w); // additive: rgb accumulates colour × weight, alpha the weight
        } else if (uSplat > 1.5) {
          float zf = texelFetch(tFront, ivec2(gl_FragCoord.xy), 0).x * 2.0 - 1.0;
          float front = 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - zf * (uNearFar.y - uNearFar.x));
          if (-zv > front + max(0.14, front * 0.006)) discard; // behind the visible surface
          float w = vSize > 2.5 ? exp(-14.0 * r2) : 0.7;
          gl_FragColor = vec4(vColor * w, w);
        } else gl_FragColor = vec4(vColor, uOpacity);
        gl_FragDepth = depth;
      }
    `,
    clipping: true,
    transparent: false,
    depthWrite: true,
  });
  return mat;
}

/** Switch a point material between opaque (depth-tested, EDL) and additive accumulation rendering. */
export function setAccumulation(mat, on) {
  mat.uniforms.uAccum.value = on ? 1 : 0;
  mat.transparent = on;
  mat.depthTest = !on;
  mat.depthWrite = !on;
  mat.blending = on ? THREE.CustomBlending : THREE.NormalBlending;
  mat.blendEquation = THREE.AddEquation;
  mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneFactor;
  mat.blendSrcAlpha = THREE.OneFactor; mat.blendDstAlpha = THREE.OneFactor;
  mat.needsUpdate = true;
}

/** State for the two surface-splatting passes (no recompilation: only uniforms and blend state change). */
export function setSplatPass(mat, pass, front = null, near = 1, far = 7000) {
  mat.uniforms.uSplat.value = pass; mat.uniforms.tFront.value = pass === 2 ? front : null; mat.uniforms.uNearFar.value.set(near, far);
  const blend = pass === 2;
  mat.depthTest = !blend; mat.depthWrite = !blend; mat.colorWrite = pass !== 1;
  mat.blending = blend ? THREE.CustomBlending : THREE.NormalBlending;
  mat.blendEquation = THREE.AddEquation; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneFactor; mat.blendSrcAlpha = THREE.OneFactor; mat.blendDstAlpha = THREE.OneFactor;
  mat.uniformsNeedUpdate = true;
}

/** Opaque base surfaces under the points in the solid style: dark, tone-matched to the active colour ramp, so that
 *  gaps between returns show the surface behind them instead of the void. Facades get floor bands and mullions. */
export function createBaseMaterial(lut, visTex, pointMat) {
  const u = pointMat.uniforms;
  return new THREE.ShaderMaterial({
    uniforms: { uLut: { value: lut }, uVis: { value: visTex }, uMode: u.uMode, uRow: u.uRow, uHMin: u.uHMin, uHMax: u.uHMax, uHeightMix: u.uHeightMix, uGain: u.uGain, uFog: u.uFog, uFogStart: u.uFogStart, uClsMask: u.uClsMask, uSeqMax: { value: 1e9 }, uRevealR: u.uRevealR, tRoad: { value: null } },
    vertexShader: /* glsl */ `
      attribute vec2 aUv; varying vec2 vUv2;
      attribute float aSeq, aElem; attribute vec4 aSurf; // class, wall coordinate (m), height above the wall foot (m), storey height (m)
      varying vec4 vSurf; varying vec3 vVp; varying float vSeq, vY; varying vec2 vXz;
      #include <clipping_planes_pars_vertex>
      ${VIS_GLSL}
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition; vVp = mvPosition.xyz; vUv2 = aUv; vSurf = aSurf; vY = position.y; vXz = position.xz;
        vSeq = visOf(aElem) < 0.5 ? 1e12 : aSeq;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tRoad; varying vec2 vUv2;
      uniform sampler2D uLut; uniform float uMode, uRow, uHMin, uHMax, uHeightMix, uGain, uFog, uFogStart, uSeqMax, uRevealR; uniform float uClsMask[32];
      varying vec4 vSurf; varying vec3 vVp; varying float vSeq, vY; varying vec2 vXz;
      #include <clipping_planes_pars_fragment>
      vec3 lut(float row, float t) { return texture2D(uLut, vec2(clamp(t, 0.002, 0.998), (row + 0.5) / ${LUT_ROWS}.0)).rgb; }
      // paint is sampled every ~0.2 m: steepen the edge between asphalt and paint without touching the asphalt texture
      float roadI(float r) { return mix(min(r, 0.3), max(r, 0.72), smoothstep(0.3, 0.44, r)); }
      float line(float x, float period, float w) { float d = fwidth(x) + 1e-4; float f = mod(x, period); return (1.0 - smoothstep(w, w + d, f)) * clamp(period / (d * 4.0), 0.0, 1.0); }
      void main() {
        #include <clipping_planes_fragment>
        int ci = int(vSurf.x + 0.5);
        if (vSeq > uSeqMax || uClsMask[ci] < 0.5 || length(vXz) > uRevealR) discard;
        vec3 n = normalize(cross(dFdx(vVp), dFdy(vVp)));
        float lam = 0.5 + 0.5 * abs(dot(n, normalize(vec3(0.35, 0.75, 0.6))));
        float I = ci == 17 ? 0.13 : ci == 11 ? 0.12 : ci == 2 ? 0.17 : ci == 9 ? 0.05 : ci == 6 ? 0.2 : ci == 22 ? 0.36 : ci == 27 ? 0.38 : ci == 21 ? 0.46 : 0.28;
        if (vUv2.x >= 0.0) I = cameraPosition.y < vY ? 0.24 : roadI(texture2D(tRoad, vUv2).r); // soffit seen from below
        if (ci == 6 && vSurf.w > 0.5) {
          float band = line(vSurf.z, vSurf.w, 0.42), mul = line(vSurf.y, 3.1, 0.22);
          I = mix(0.09, 0.4, max(band, mul * 0.8));
          if (vSurf.z < 0.6) I = 0.3;
        }
        if (ci == 22 || ci == 27) I -= 0.1 * line(vY, 3.0, 0.06);
        I = clamp(I * uGain, 0.0, 1.0);
        float hN = clamp((vY - uHMin) / (uHMax - uHMin), 0.0, 1.0); vec3 c;
        if (uMode < 0.5) c = lut(uRow, 0.09 + 0.91 * clamp(mix(I, hN, uHeightMix) * 1.08, 0.0, 1.0));
        else if (uMode < 1.5) c = lut(uRow, 0.06 + 0.94 * hN);
        else if (uMode < 2.5) c = vec3(pow(I, 0.8));
        else if (uMode < 3.5) c = lut(${ROWS.classes}.0, (vSurf.x + 0.5) / 32.0) * (0.4 + 0.5 * I);
        else if (uMode < 4.5) c = vec3(0.1, 0.105, 0.125);
        else if (uMode < 5.5) c = lut(${ROWS.realistic}.0, (vSurf.x + 0.5) / 32.0) * (0.3 + 0.9 * I);
        else c = vec3(1.0, 0.56, 0.16) * (0.08 + 0.4 * I);
        float fog = exp(-max(0.0, -vVp.z - uFogStart) * uFog * 0.0006);
        gl_FragColor = vec4(c * lam * 0.8 * fog, 1.0);
      }`,
    side: THREE.DoubleSide, clipping: true,
  });
}

/** Translucent BIM faces with per-element sequence (4D) + selection support + flat derivative shading. */
export function createBimFaceMaterial(visTex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uVis: { value: visTex },
      uTint: { value: new THREE.Color(0x5cc8ff) },
      uUseVertexColor: { value: 0 },
      uOpacity: { value: 0.14 },
      uSeqMax: { value: 1e9 },
      uSelected: { value: -1 },
      uHover: { value: -1 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeq;
      attribute float aElem;
      varying vec3 vColor;
      varying float vSeq;
      varying float vElem;
      varying vec3 vViewPos;
      #include <clipping_planes_pars_vertex>
      ${VIS_GLSL}
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
        vColor = color; vSeq = visOf(aElem) < 0.5 ? 1e12 : aSeq; vElem = aElem;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint; uniform float uUseVertexColor, uOpacity, uSeqMax, uSelected, uHover;
      varying vec3 vColor; varying float vSeq; varying float vElem; varying vec3 vViewPos;
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        if (vSeq > uSeqMax) discard;
        vec3 n = normalize(cross(dFdx(vViewPos), dFdy(vViewPos)));
        float shade = 0.55 + 0.45 * abs(n.z);
        vec3 c = mix(uTint, vColor, uUseVertexColor) * shade;
        float a = uOpacity;
        if (abs(vElem - uSelected) < 0.5) { c = vec3(1.0, 0.65, 0.15); a = 0.55; }
        else if (abs(vElem - uHover) < 0.5) { c = mix(c, vec3(1.0), 0.5); a = min(1.0, a + 0.2); }
        gl_FragColor = vec4(c, a);
      }
    `,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    clipping: true,
  });
}

export function createBimEdgeMaterial(visTex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uVis: { value: visTex },
      uTint: { value: new THREE.Color(0xbfefff) },
      uUseVertexColor: { value: 0 },
      uOpacity: { value: 0.75 },
      uSeqMax: { value: 1e9 },
      uSelected: { value: -1 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeq; attribute float aElem;
      varying vec3 vColor; varying float vSeq; varying float vElem;
      #include <clipping_planes_pars_vertex>
      ${VIS_GLSL}
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
        vColor = color; vSeq = visOf(aElem) < 0.5 ? 1e12 : aSeq; vElem = aElem;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint; uniform float uUseVertexColor, uOpacity, uSeqMax, uSelected;
      varying vec3 vColor; varying float vSeq; varying float vElem;
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        if (vSeq > uSeqMax) discard;
        vec3 c = mix(uTint, vColor, uUseVertexColor);
        float a = uOpacity;
        if (abs(vElem - uSelected) < 0.5) { c = vec3(1.0, 0.8, 0.3); a = 1.0; }
        gl_FragColor = vec4(c, a);
      }
    `,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    clipping: true,
  });
}
