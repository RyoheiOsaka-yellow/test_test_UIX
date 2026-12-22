/** Sky, sea and dry dock. The still-water plane is always world Y = 0. */

import * as THREE from 'three';
import type { HullShape } from './surfaces.js';

export type EnvironmentKind = 'day' | 'dusk' | 'dock' | 'studio';

const SKY_GLSL = /* glsl */ `
  uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uSunColor;
  float hash21(vec2 p){ p=fract(p*vec2(123.34,345.45)); p+=dot(p,p+34.345); return fract(p.x*p.y); }
  float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.; a*=.5; } return s; }
  vec3 skyColor(vec3 d, float clouds){
    float h=max(d.y,0.);
    vec3 c=mix(uHorizon,uZenith,pow(smoothstep(0.,.75,h),.6));
    float sd=max(dot(d,uSunDir),0.);
    c+=uSunColor*(.22*pow(sd,8.)+.35*pow(sd,64.));
    if(clouds>0. && d.y>.015){
      vec2 q=d.xz/(d.y+.12)*1.1; float n=fbm(q*1.4);
      float m=smoothstep(.5,.82,n)*smoothstep(.015,.2,d.y)*clouds;
      c=mix(c,mix(uHorizon*1.06,vec3(1.)*(.55+.6*max(uSunColor.r,.2)),.55),m*.75);
    }
    if(d.y<0.) c=mix(uHorizon,uGround,smoothstep(0.,.12,-d.y));
    return c;
  }`;

interface Palette {
  zenith: number; horizon: number; ground: number; sun: number; sunDir: [number, number, number];
  sunIntensity: number; hemi: number; env: number; exposure: number; clouds: number;
  deep: number; shallow: number;
}

const PALETTES: Record<EnvironmentKind, Palette> = {
  day: { zenith: 0x2f6fb0, horizon: 0xbfd6e6, ground: 0x16374a, sun: 0xfff1d8, sunDir: [0.45, 0.62, 0.6], sunIntensity: 3.1, hemi: 0.35, env: 0.62, exposure: 0.92, clouds: 1, deep: 0x04283a, shallow: 0x0d5566 },
  dusk: { zenith: 0x1a2a50, horizon: 0xe79a6a, ground: 0x101a28, sun: 0xffb070, sunDir: [0.75, 0.16, 0.55], sunIntensity: 2.9, hemi: 0.3, env: 0.75, exposure: 0.95, clouds: 0.9, deep: 0x07182a, shallow: 0x173a50 },
  dock: { zenith: 0x6f8fae, horizon: 0xcdd8df, ground: 0x6c7074, sun: 0xfff6e6, sunDir: [0.35, 0.8, 0.5], sunIntensity: 2.7, hemi: 0.5, env: 0.6, exposure: 0.88, clouds: 0.8, deep: 0, shallow: 0 },
  studio: { zenith: 0x24364c, horizon: 0x1b2a3c, ground: 0x0c1420, sun: 0xffffff, sunDir: [0.4, 0.75, 0.55], sunIntensity: 2.6, hemi: 2.2, env: 2.6, exposure: 1, clouds: 0, deep: 0x123a5c, shallow: 0x2f7fb8 },
};

export class Environment {
  readonly group = new THREE.Group();
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  kind: EnvironmentKind = 'day';
  exposure = 1;
  private hemi = new THREE.HemisphereLight(0xffffff, 0x334455, 0.4);
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private sea: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private dock: THREE.Group | null = null;
  private grid: THREE.Group;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private hullTex: THREE.DataTexture | null = null;
  private waterOn = true;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene) {
    const skyU = {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uClouds: { value: 1 },
    };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(4200, 40, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, uniforms: skyU,
        vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `varying vec3 vD; uniform float uClouds; ${SKY_GLSL}
          void main(){ vec3 d=normalize(vD); vec3 c=skyColor(d,uClouds);
            c+=uSunColor*smoothstep(.99955,.9998,dot(d,uSunDir))*6.;
            gl_FragColor=vec4(c,1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.sky.renderOrder = -10;

    this.sea = new THREE.Mesh(
      seaGeometry(),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          ...skyU,
          uTime: { value: 0 },
          uDeep: { value: new THREE.Color() },
          uShallow: { value: new THREE.Color() },
          uAlpha: { value: 0.86 },
          uShipInv: { value: new THREE.Matrix4() },
          uHull: { value: null },
          uRange: { value: new THREE.Vector4(0, 1, 0, 1) },
          uHalfMax: { value: 10 },
          uMask: { value: 1 },
          uSwell: { value: new THREE.Vector3(0, 0.1, 0) },
          uFlat: { value: 0 },
          uCut: { value: new THREE.Vector4(0, 0, 0, 1) },
        },
        vertexShader: /* glsl */ `
          varying vec3 vW; varying float vSl; uniform vec3 uSwell; uniform float uTime;
          void main(){
            vec4 w=modelMatrix*vec4(position,1.);
            float f=exp(-length(w.xz-vec2(60.,0.))/900.);
            float ph=uSwell.y*w.z+uSwell.z;
            w.y+=uSwell.x*cos(ph)*f; vSl=-uSwell.x*uSwell.y*sin(ph)*f;
            vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vW; varying float vSl;
          uniform float uTime,uAlpha,uHalfMax,uMask,uFlat,uClouds; uniform vec3 uDeep,uShallow;
          uniform mat4 uShipInv; uniform vec4 uCut; uniform sampler2D uHull; uniform vec4 uRange;
          ${SKY_GLSL}
          vec2 wave(vec2 p,vec2 d,float k,float a,float s){ return d*k*a*cos(dot(p,d)*k+uTime*s); }
          void main(){
            vec3 p=(uShipInv*vec4(vW,1.)).xyz;
            float foam=0.;
            // the sea closes over any part of the hull that has been cut away
            if(uMask>.5&&dot(uCut.xyz,vW)+uCut.w>=0.){
              vec2 uv=vec2((p.x-uRange.x)/(uRange.y-uRange.x),(p.y-uRange.z)/(uRange.w-uRange.z));
              if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){
                float hb=texture2D(uHull,uv).r*uHalfMax; float d=abs(p.z)-hb;
                if(hb>.02&&d<0.) discard;
                if(hb>.02) foam=smoothstep(.75,.0,d);
              }
            }
            vec3 V=normalize(cameraPosition-vW); float dist=length(cameraPosition-vW);
            if(uFlat>.5){
              vec2 g=abs(fract(vW.xz/10.-.5)-.5)/fwidth(vW.xz/10.);
              float line=1.-min(min(g.x,g.y),1.);
              float fade=smoothstep(420.,60.,length(vW.xz-vec2(60.,0.)));
              vec3 c=mix(uDeep,uShallow,.35+.5*line+foam);
              gl_FragColor=vec4(c,(.34+.3*line+.45*foam)*fade);
            } else {
              vec2 q=vW.xz; float fade=1./(1.+dist*dist/90000.);
              vec2 s=wave(q,vec2(.94,.34),.16,.13,1.1)+wave(q,vec2(.5,-.86),.27,.07,1.5)+wave(q,vec2(-.2,.98),.5,.035,2.1)
                    +wave(q,vec2(.8,.6),.95,.018,2.9)+wave(q,vec2(-.9,.42),1.7,.009,4.);
              float e=.35; float t=uTime*.35;
              float n0=fbm(q*.33+t); vec2 gn=vec2(fbm((q+vec2(e,0.))*.33+t)-n0,fbm((q+vec2(0.,e))*.33+t)-n0)/e;
              s=(s+gn*.34)*fade; s.y+=vSl;
              vec3 N=normalize(vec3(-s.x,1.,-s.y)); bool under=!gl_FrontFacing&&cameraPosition.y<0.;
              float ndv=max(dot(N,V),.02);
              float F=.02+.98*pow(1.-ndv,5.); F=min(F,.88);
              vec3 R=reflect(-V,N); R.y=abs(R.y);
              vec3 refl=skyColor(normalize(R),0.);
              vec3 body=mix(uDeep,uShallow,.18+.5*pow(ndv,2.)+.12*n0);
              vec3 c=mix(body,refl,F);
              float sp=pow(max(dot(R,uSunDir),0.),420.)*fade; c+=uSunColor*sp*3.2;
              float fo=foam*smoothstep(.32,.72,fbm(q*1.7+vec2(uTime*.4,0.))+foam*.35);
              c=mix(c,vec3(.86,.92,.94),fo*.8);
              float a=mix(uAlpha,1.,max(F,fo));
              float hz=smoothstep(700.,3300.,dist); c=mix(c,uHorizon,hz*.92); a=mix(a,1.,hz);
              if(under){ c=mix(uShallow*1.3,uHorizon,.25); a=.55; }
              gl_FragColor=vec4(c,a);
            }
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.sea.renderOrder = 5;
    this.sea.frustumCulled = false;
    Object.assign(this.sea.material.uniforms, skyU);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = -90; c.right = 90; c.top = 60; c.bottom = -60; c.near = 10; c.far = 420;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.08;
    this.grid = studioFloor();
    this.group.add(this.sky, this.sea, this.sun, this.sun.target, this.hemi, this.grid);
    scene.add(this.group);
  }

  /** Half-breadth table used to keep the sea out of the hull. */
  setHull(s: HullShape) {
    const W = 256;
    const H = 64;
    const x0 = s.xAft - 1;
    const x1 = s.xFwd + 4;
    const z0 = -0.5;
    const z1 = s.depth + 0.2;
    let max = 1;
    const v = new Float32Array(W * H);
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const y = s.y(x0 + ((x1 - x0) * (i + 0.5)) / W, z0 + ((z1 - z0) * (j + 0.5)) / H);
        v[j * W + i] = y;
        max = Math.max(max, y);
      }
    }
    const d = new Uint16Array(W * H);
    v.forEach((y, i) => (d[i] = THREE.DataUtils.toHalfFloat(y / max)));
    this.hullTex?.dispose();
    const t = new THREE.DataTexture(d, W, H, THREE.RedFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    this.hullTex = t;
    const u = this.sea.material.uniforms;
    u.uHull.value = t;
    (u.uRange.value as THREE.Vector4).set(x0, x1, z0, z1);
    u.uHalfMax.value = max;
    if (this.dock) {
      this.group.remove(this.dock);
      disposeTree(this.dock);
      this.dock = null;
      if (this.kind === 'dock') this.set('dock', s);
    }
  }

  set(kind: EnvironmentKind, s: HullShape | null) {
    this.kind = kind;
    const p = PALETTES[kind];
    const u = this.sky.material.uniforms;
    (u.uSunDir.value as THREE.Vector3).set(...p.sunDir).normalize();
    (u.uZenith.value as THREE.Color).set(p.zenith);
    (u.uHorizon.value as THREE.Color).set(p.horizon);
    (u.uGround.value as THREE.Color).set(p.ground);
    (u.uSunColor.value as THREE.Color).set(p.sun).multiplyScalar(kind === 'studio' ? 0.05 : 0.8);
    u.uClouds.value = p.clouds;
    const w = this.sea.material.uniforms;
    (w.uDeep.value as THREE.Color).set(p.deep);
    (w.uShallow.value as THREE.Color).set(p.shallow);
    w.uFlat.value = kind === 'studio' ? 1 : 0;
    this.sun.color.set(p.sun);
    this.sun.intensity = p.sunIntensity;
    this.sun.position.set(60, 0, 0).addScaledVector(u.uSunDir.value as THREE.Vector3, 200);
    this.sun.target.position.set(60, 5, 0);
    this.hemi.intensity = p.hemi;
    this.hemi.color.set(kind === 'studio' ? 0xb8cbe2 : p.horizon);
    this.hemi.groundColor.set(p.ground);
    this.exposure = p.exposure;
    this.grid.visible = kind === 'studio';
    if (kind === 'dock' && !this.dock && s) {
      this.dock = buildDock(s);
      this.group.add(this.dock);
    }
    if (this.dock) this.dock.visible = kind === 'dock';
    this.applyWater();

    // image-based light from the same sky the sea reflects
    const bake = new THREE.Scene();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), this.sky.material);
    bake.add(dome);
    const tone = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.envRT?.dispose();
    this.envRT = pm.fromScene(bake, 0.02);
    pm.dispose();
    dome.geometry.dispose();
    this.renderer.toneMapping = tone;
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = p.env;
  }

  setWater(on: boolean) {
    this.waterOn = on;
    this.applyWater();
  }

  /** Lower opacity lets the underwater hull read through the surface. */
  setClarity(alpha: number) {
    this.sea.material.uniforms.uAlpha.value = alpha;
  }

  setCut(p: THREE.Plane | null) {
    const v = this.sea.material.uniforms.uCut.value as THREE.Vector4;
    if (p) v.set(p.normal.x, p.normal.y, p.normal.z, p.constant);
    else v.set(0, 0, 0, 1);
  }

  setSwell(amplitude: number, k: number, phase: number) {
    (this.sea.material.uniforms.uSwell.value as THREE.Vector3).set(amplitude, k, phase);
  }

  private applyWater() {
    this.sea.visible = this.waterOn && this.kind !== 'dock';
  }

  update(time: number, ship: THREE.Object3D, camera: THREE.Camera) {
    this.sky.position.copy(camera.position);
    const u = this.sea.material.uniforms;
    u.uTime.value = time;
    (u.uShipInv.value as THREE.Matrix4).copy(ship.matrixWorld).invert();
    if (this.dock) this.dock.position.y = ship.position.y;
    this.grid.position.y = ship.position.y - 0.05;
  }

  dispose() {
    this.envRT?.dispose();
    this.hullTex?.dispose();
    disposeTree(this.group);
    this.scene.remove(this.group);
  }
}

/** Polar grid: fine around the ship, coarse to the horizon. */
function seaGeometry(): THREE.BufferGeometry {
  const R = 72;
  const A = 120;
  const pos: number[] = [60, 0, 0];
  const idx: number[] = [];
  for (let r = 1; r <= R; r++) {
    const rad = r <= 50 ? r * 3 : 150 * Math.pow(4000 / 150, (r - 50) / (R - 50));
    for (let a = 0; a < A; a++) {
      const t = (a / A) * Math.PI * 2;
      pos.push(60 + Math.cos(t) * rad, 0, Math.sin(t) * rad);
    }
  }
  for (let a = 0; a < A; a++) idx.push(0, 1 + ((a + 1) % A), 1 + a);
  for (let r = 0; r < R - 1; r++) {
    for (let a = 0; a < A; a++) {
      const p = 1 + r * A + a;
      const q = 1 + r * A + ((a + 1) % A);
      idx.push(p, q, p + A, q, q + A, p + A);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

function studioFloor(): THREE.Group {
  const g = new THREE.Group();
  const line = (step: number, color: number, opacity: number) => {
    const v: number[] = [];
    for (let x = -40; x <= 160; x += step) v.push(x, 0, -50, x, 0, 50);
    for (let z = -50; z <= 50; z += step) v.push(-40, 0, z, 160, 0, z);
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.add(new THREE.LineSegments(b, new THREE.LineBasicMaterial({ color, transparent: true, opacity })));
  };
  line(2, 0x3c5674, 0.16);
  line(10, 0x5f86b0, 0.4);
  return g;
}

export function noiseTexture(base: [number, number, number], spread: number, joint = 0): THREE.CanvasTexture {
  const n = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const c = cv.getContext('2d')!;
  const im = c.createImageData(n, n);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n * n; i++) {
    const d = (rnd() - 0.5) * spread;
    for (let k = 0; k < 3; k++) im.data[i * 4 + k] = base[k] + d;
    im.data[i * 4 + 3] = 255;
  }
  c.putImageData(im, 0, 0);
  c.globalAlpha = 0.07;
  for (let i = 0; i < 40; i++) {
    c.fillStyle = rnd() > 0.5 ? '#000' : '#fff';
    c.beginPath();
    c.ellipse(rnd() * n, rnd() * n, 8 + rnd() * 40, 6 + rnd() * 22, rnd() * 3, 0, 7);
    c.fill();
  }
  if (joint) {
    c.globalAlpha = 0.45;
    c.strokeStyle = '#1c1f22';
    c.lineWidth = joint;
    c.strokeRect(0, 0, n, n);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Graving dock: floor, stepped walls, keel blocks, gate and goliath crane. */
function buildDock(s: HullShape): THREE.Group {
  const g = new THREE.Group();
  const L = s.xFwd - s.xAft;
  const x0 = s.xAft - 18;
  const x1 = s.xFwd + 18;
  const len = x1 - x0;
  const half = Math.max(s.y(s.xFwd * 0.5, s.depth), 8) + 8;
  const floor = -1.8;
  const top = 5.2;
  const conc = noiseTexture([148, 150, 150], 26, 3);
  const mat = (rx: number, ry: number) => {
    const t = conc.clone();
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 });
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.receiveShadow = true;
    b.castShadow = true;
    g.add(b);
    return b;
  };
  const cx = (x0 + x1) / 2;
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(len, half * 2), mat(len / 6, half / 3));
  fl.rotation.x = -Math.PI / 2;
  fl.position.set(cx, floor, 0);
  fl.receiveShadow = true;
  g.add(fl);
  const wallM = mat(len / 6, 1);
  const quay = mat((len + 160) / 7, 120 / 7);
  const quayBox = [wallM, wallM, quay, wallM, wallM, wallM];
  const land = new THREE.Mesh(new THREE.RingGeometry(half + 100, 3600, 48), new THREE.MeshStandardMaterial({ color: 0x8c9290, roughness: 1 }));
  land.rotation.x = -Math.PI / 2;
  land.position.set(cx, top - 0.3, 0);
  g.add(land);
  // fabrication halls and blocks waiting on the quay, for scale
  const hall = new THREE.MeshStandardMaterial({ color: 0xa9b4ba, roughness: 0.8, metalness: 0.2 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x5f7482, roughness: 0.8 });
  for (const [x, z, w, h, d] of [[-10, -105, 70, 26, 38], [75, -112, 80, 32, 44], [165, -100, 60, 22, 36], [20, 118, 90, 24, 40], [130, 112, 60, 18, 34]]) {
    box(w, h, d, x, top + h / 2, z, hall).castShadow = false;
    box(w + 1, 1.2, d + 1, x, top + h + 0.6, z, roof).castShadow = false;
    box(w * 0.25, h * 0.75, 0.4, x, top + h * 0.375, z - Math.sign(z) * (d / 2 + 0.1), roof).castShadow = false;
  }
  const primer = new THREE.MeshStandardMaterial({ color: 0x8f4a3a, roughness: 0.8 });
  for (const [x, z] of [[10, -36], [26, -35], [112, -36], [96, -37]]) box(11, 5.5, 8, x, top + 2.75 + 0.8, z, primer);
  const steps = 3;
  const sh = (top - floor) / steps;
  for (const side of [1, -1]) {
    for (let i = 0; i < steps; i++) {
      const z = side * (half + i * 1.1 + 60);
      const w = box(len + 160, sh, 120, cx, floor + sh * (i + 0.5), z, quayBox as unknown as THREE.Material);
      w.castShadow = false;
    }
    const cop = new THREE.MeshStandardMaterial({ color: 0xd2a53c, roughness: 0.7 });
    box(len, 0.14, 0.35, cx, top + 0.07, side * (half + 2 * 1.1 + 0.18), cop).castShadow = false;
    const rail = new THREE.MeshStandardMaterial({ color: 0x4a4f55, metalness: 0.6, roughness: 0.5 });
    box(len + 100, 0.16, 0.3, cx, top + 0.08, side * (half + 9), rail).castShadow = false;
  }
  const gate = new THREE.MeshStandardMaterial({ color: 0x5d6f63, metalness: 0.4, roughness: 0.6 });
  box(3, top - floor, half * 2 + 8, x0 - 1.5, (top + floor) / 2, 0, gate);
  box(80, top - floor, half * 2 + 12, x1 + 40, (top + floor) / 2, 0, quayBox as unknown as THREE.Material).castShadow = false;

  // keel and bilge blocks
  const n = Math.floor((L * 0.86) / 1.5);
  const blocks = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.9, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x8a7a62, roughness: 0.95 }),
    n * 3,
  );
  const M = new THREE.Matrix4();
  let k = 0;
  for (let i = 0; i < n; i++) {
    const x = s.xAft + L * 0.075 + i * 1.5;
    if (s.keel(x) < 0.05) M.compose(new THREE.Vector3(x, floor / 2, 0), new THREE.Quaternion(), new THREE.Vector3(1, -floor - 0.02, 2));
    else M.makeScale(0, 0, 0);
    blocks.setMatrixAt(k++, M);
    for (const side of [1, -1]) {
      const y = s.y(x, 0.05) - 1.6;
      if (i % 3 === 0 && y > 3 && s.keel(x) < 0.05) {
        M.compose(new THREE.Vector3(x, floor / 2, side * y), new THREE.Quaternion(), new THREE.Vector3(1.2, -floor - 0.02, 1.8));
      } else M.makeScale(0, 0, 0);
      blocks.setMatrixAt(k++, M);
    }
  }
  blocks.castShadow = blocks.receiveShadow = true;
  g.add(blocks);

  // goliath crane
  const crane = new THREE.MeshStandardMaterial({ color: 0xc9702c, roughness: 0.55, metalness: 0.2 });
  const cz = half + 9;
  const cX = s.xAft - 28;
  const H = 50;
  for (const side of [1, -1]) {
    for (const dx of [-7, 7]) {
      const leg = box(1.8, H, 1.8, cX + dx * 0.72, top + H / 2, side * cz, crane);
      leg.rotation.z = (dx > 0 ? 1 : -1) * 0.09;
    }
    box(18, 1.6, 2.4, cX, top + 1.2, side * cz, crane);
    box(9, 1.4, 1.6, cX, top + H * 0.55, side * cz, crane);
  }
  for (const dx of [-3.4, 3.4]) box(1.8, 4.2, cz * 2 + 12, cX + dx, top + H + 1.6, 0, crane);
  const cab = new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.6 });
  box(8, 3, 6, cX, top + H + 5, -8, cab);
  box(2, 2.4, 2.4, cX + 5.4, top + H - 2.2, -13, cab);
  const rope = new THREE.MeshStandardMaterial({ color: 0x22262a });
  for (const dz of [-1, 1]) box(0.12, 20, 0.12, cX, top + H - 10, -8 + dz, rope);
  box(2.2, 1.6, 3, cX, top + H - 20.6, -8, new THREE.MeshStandardMaterial({ color: 0xd9b13a, roughness: 0.5 }));
  return g;
}

export function disposeTree(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    m.geometry?.dispose();
    const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    for (const q of mats) {
      for (const v of Object.values(q)) if (v instanceof THREE.Texture && !v.userData.shared) v.dispose();
      q.dispose();
    }
  });
}
