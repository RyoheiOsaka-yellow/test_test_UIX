/** Deck outfit, superstructure, propeller, rudder and internal structure. */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bodyY, formLandmarks, type ErectionBlock } from '@dock/shared';
import { MeshBuilder, addTransverse, buildPlate, type HullShape } from './surfaces.js';

export interface ShipMaterials {
  white: THREE.MeshStandardMaterial;
  deck: THREE.MeshStandardMaterial;
  hatch: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  crane: THREE.MeshStandardMaterial;
  bronze: THREE.MeshStandardMaterial;
  red: THREE.MeshStandardMaterial;
  orange: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  topside: THREE.MeshStandardMaterial;
  structure: THREE.MeshStandardMaterial;
  plate: THREE.MeshStandardMaterial;
  engine: THREE.MeshStandardMaterial;
  rail: THREE.LineBasicMaterial;
}

export function shipMaterials(): ShipMaterials {
  const std = (color: number, roughness = 0.6, metalness = 0.05) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
  return {
    white: std(0xe9e8e2, 0.5), deck: std(0x5c4a3e, 0.85), hatch: std(0x3e6b62, 0.6, 0.1),
    steel: std(0x8d959c, 0.5, 0.5), dark: std(0x23292f, 0.6, 0.2), crane: std(0xd9d4c4, 0.5),
    bronze: std(0xc79a52, 0.28, 0.9), red: std(0x8c2b26, 0.65), orange: std(0xe0632a, 0.45),
    glass: new THREE.MeshStandardMaterial({ color: 0x0f1c26, roughness: 0.12, metalness: 0.6, side: THREE.DoubleSide }),
    topside: std(0x14344f, 0.45, 0.1), structure: std(0xb08f63, 0.8), plate: std(0x8f7a5c, 0.85),
    engine: std(0x5e7f86, 0.5, 0.35),
    rail: new THREE.LineBasicMaterial({ color: 0xdfe3e4, transparent: true, opacity: 0.85 }),
  };
}

type Mat = keyof ShipMaterials;

class Kit {
  readonly group = new THREE.Group();
  readonly rails: number[] = [];
  constructor(private m: ShipMaterials) {}
  add(geo: THREE.BufferGeometry, mat: Mat, x = 0, y = 0, z = 0): THREE.Mesh {
    const o = new THREE.Mesh(geo, this.m[mat]);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    this.group.add(o);
    return o;
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, mat: Mat) {
    return this.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  }
  cyl(r0: number, r1: number, h: number, x: number, y: number, z: number, mat: Mat, seg = 16) {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, seg), mat, x, y, z);
  }
  /** One mesh per material: hundreds of small parts would cost a draw call each. */
  private merge() {
    const by = new Map<THREE.Material, { geo: THREE.BufferGeometry[]; shadow: boolean }>();
    for (const o of [...this.group.children]) {
      if (!(o instanceof THREE.Mesh) || o.name === 'radar') continue;
      o.updateMatrix();
      const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()) as THREE.BufferGeometry;
      g.applyMatrix4(o.matrix);
      const e = by.get(o.material as THREE.Material) ?? { geo: [], shadow: false };
      e.geo.push(g);
      e.shadow ||= o.castShadow;
      by.set(o.material as THREE.Material, e);
      this.group.remove(o);
      o.geometry.dispose();
    }
    for (const [mat, e] of by) {
      const m = new THREE.Mesh(mergeGeometries(e.geo), mat);
      e.geo.forEach((g) => g.dispose());
      m.castShadow = e.shadow;
      m.receiveShadow = true;
      this.group.add(m);
    }
  }
  /** guard rail along a path of deck points */
  rail(path: [number, number, number][], h = 1.05, step = 1.5) {
    for (let i = 0; i < path.length - 1; i++) {
      const [a, b] = [path[i], path[i + 1]];
      for (const f of [0.35, 0.68, 1]) this.rails.push(a[0], a[1] + h * f, a[2], b[0], b[1] + h * f, b[2]);
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const n = Math.max(1, Math.round(l / step));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const p = [0, 1, 2].map((q) => a[q] + (b[q] - a[q]) * t);
        this.rails.push(p[0], p[1], p[2], p[0], p[1] + h, p[2]);
      }
    }
  }
  finish(): THREE.Group {
    this.merge();
    if (this.rails.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.rails, 3));
      this.group.add(new THREE.LineSegments(g, this.m.rail));
    }
    return this.group;
  }
}

/** Row of windows as dark insets on a wall facing ±z or ±x. */
function windows(k: Kit, axis: 'x' | 'z', from: number, to: number, y: number, at: number, w = 0.7, h = 0.75, pitch = 1.7) {
  const n = Math.max(1, Math.floor((to - from) / pitch));
  const geo = axis === 'z' ? new THREE.BoxGeometry(w, h, 0.06) : new THREE.BoxGeometry(0.06, h, w);
  for (let i = 0; i < n; i++) {
    const s = from + ((to - from) * (i + 0.5)) / n;
    k.add(geo, 'glass', axis === 'z' ? s : at, y, axis === 'z' ? at : s).castShadow = false;
  }
}

/** Everything standing on the weather deck, from the vessel's erection list. */
export function buildOutfit(s: HullShape, erections: ErectionBlock[], m: ShipMaterials): THREE.Group {
  const k = new Kit(m);
  const D = s.depth;
  const by = (id: string) => erections.filter((e) => e.id.startsWith(`erection:${id}`));

  // ---- forecastle ----
  const fcl = by('fcl')[0];
  const fclAft = fcl?.x0 ?? Infinity;
  if (fcl && s.form) {
    const p = s.form;
    const h = fcl.z1 - fcl.z0;
    const zz = (z: number) => D + 0.35 * (z - D);
    const y = (x: number, z: number) => bodyY(p, x, zz(z));
    const stem = (z: number) => s.bow(zz(z));
    const b = new MeshBuilder();
    const wall = (z0: number, z1: number, off: number) => {
      for (const side of [1, -1]) {
        b.grid(36, 5, (i, j) => {
          const z = z0 + ((z1 - z0) * j) / 5;
          const u = 1 - (1 - i / 36) ** 1.7;
          const x = fcl.x0 + (stem(z) - fcl.x0) * u;
          const e = 0.05;
          const xn = Math.min(x, stem(z) - 0.08);
          const dy = (y(xn - e, z) - y(xn, z)) / e;
          const l = Math.hypot(dy, 1);
          return { p: [x, z, side * Math.max(0, (i === 36 ? 0 : y(x, z)) - off)], n: [dy / l, 0, side / l] };
        });
      }
    };
    wall(D, fcl.z1 + 1, 0);
    k.add(b.build(), 'topside');
    k.add(buildPlate(s, fcl.x0, stem(fcl.z1) - 0.05, fcl.z1, 0.04, 1, (x) => y(x, fcl.z1)), 'deck');
    const hb = y(fcl.x0, D + 1);
    k.box(0.12, h, hb * 2, fcl.x0, D + h / 2, 0, 'white');
    for (const side of [1, -1]) k.box(0.1, 1.9, 0.8, fcl.x0 - 0.08, D + 1, side * 2.4, 'dark');
    k.rail([[fcl.x0, fcl.z1, -hb], [fcl.x0, fcl.z1, hb]]);
    // windlasses, foremast, anchors
    const wx = fcl.x0 + 4.6;
    for (const side of [1, -1]) {
      const c = k.cyl(0.75, 0.75, 1.5, wx, fcl.z1 + 0.95, side * 2.1, 'steel', 20);
      c.rotation.x = Math.PI / 2;
      k.box(1.8, 0.5, 2.2, wx, fcl.z1 + 0.25, side * 2.1, 'dark');
      const chain = k.cyl(0.12, 0.12, 4.4, wx + 2.6, fcl.z1 + 0.4, side * 2.05, 'dark', 8);
      chain.rotation.z = Math.PI / 2 + 0.05;
      for (const bx of [2.2, 7.4]) {
        for (const q of [-0.35, 0.35]) k.cyl(0.2, 0.2, 0.8, fcl.x0 + bx + q, fcl.z1 + 0.4, side * (y(fcl.x0 + bx, fcl.z1) - 1), 'dark', 10);
      }
      const ax = fcl.x0 + 7.2;
      const ay = s.y(ax, D - 1.4);
      k.box(0.35, 2, 0.5, ax, D - 1.4, side * (ay + 0.3), 'dark');
      const fl = k.box(1.7, 0.5, 0.7, ax, D - 2.3, side * (ay + 0.25), 'dark');
      fl.rotation.y = side * -0.25;
    }
    k.cyl(0.28, 0.16, 9.5, fcl.x0 + 8, fcl.z1 + 4.75, 0, 'white', 12);
    k.box(0.12, 0.12, 2.6, fcl.x0 + 8, fcl.z1 + 7.2, 0, 'white');
  }

  // ---- main deck rails and bulwark line ----
  for (const side of [1, -1]) {
    const path: [number, number, number][] = [];
    const n = 60;
    for (let i = 0; i <= n; i++) {
      const x = s.xAft + 0.3 + ((Math.min(fclAft, s.xFwd - 1) - s.xAft - 0.3) * i) / n;
      path.push([x, D, side * (s.y(x, D) - 0.15)]);
    }
    k.rail(path);
  }
  const ta = s.y(s.xAft + 0.3, D) - 0.15;
  k.rail([[s.xAft + 0.3, D, -ta], [s.xAft + 0.3, D, ta]]);

  // ---- accommodation ----
  for (const e of by('house')) {
    const tiers = Math.max(1, Math.round((e.z1 - e.z0) / 2.7));
    const th = (e.z1 - e.z0) / tiers;
    for (let i = 0; i < tiers; i++) {
      const f = i / Math.max(1, tiers - 1);
      const x0 = e.x0 + 0.5 * f;
      const x1 = e.x1 - 0.6 * f;
      const hb = e.halfBreadth - 0.9 * f;
      const y = e.z0 + th * (i + 0.5);
      k.box(x1 - x0, th - 0.02, hb * 2, (x0 + x1) / 2, y, 0, 'white');
      k.box(x1 - x0 + 1.6, 0.12, hb * 2 + 2, (x0 + x1) / 2, e.z0 + th * (i + 1), 0, 'white');
      for (const side of [1, -1]) windows(k, 'z', x0 + 0.6, x1 - 0.6, y + 0.2, side * (hb + 0.02));
      windows(k, 'x', -hb + 0.6, hb - 0.6, y + 0.2, x1 + 0.02);
      if (i < tiers - 1) {
        const [a, b, c] = [x0 - 0.7, x1 + 0.7, hb + 0.9];
        k.rail([[b, e.z0 + th * (i + 1) + 0.06, -c], [a, e.z0 + th * (i + 1) + 0.06, -c]], 1, 1.6);
        k.rail([[b, e.z0 + th * (i + 1) + 0.06, c], [a, e.z0 + th * (i + 1) + 0.06, c]], 1, 1.6);
        // ladder on the after side
        const ld = k.box(0.12, th * 1.25, 0.8, x0 - 0.5, y + th * 0.5, (i % 2 ? 1 : -1) * (hb - 1.6), 'steel');
        ld.rotation.x = 0.62;
      }
    }
  }
  for (const e of by('bridge')) {
    const h = e.z1 - e.z0;
    const L = e.x1 - e.x0;
    const cx = (e.x0 + e.x1) / 2;
    const hb = Math.min(e.halfBreadth, 7);
    k.box(L, h, hb * 2, cx, e.z0 + h / 2, 0, 'white');
    k.box(L * 0.99 + 0.12, 1.05, hb * 2 + 0.12, cx, e.z0 + h * 0.58, 0, 'glass');
    for (let i = 0; i <= 12; i++) k.box(0.14, 1.1, 0.09, e.x1 + 0.02, e.z0 + h * 0.58, -hb + (2 * hb * i) / 12, 'white');
    k.box(L + 0.8, 0.18, hb * 2 + 0.8, cx, e.z1 + 0.09, 0, 'white');
    for (const side of [1, -1]) {
      const w = e.halfBreadth - hb;
      k.box(2.6, 1.15, w, e.x1 - 1.5, e.z0 + 0.58, side * (hb + w / 2), 'white');
      k.box(2.6, 0.12, w, e.x1 - 1.5, e.z1 - 0.1, side * (hb + w / 2), 'white');
      k.box(0.12, h, 0.12, e.x1 - 0.4, e.z0 + h / 2, side * (e.halfBreadth - 0.1), 'white');
    }
    // radar mast
    const mx = cx - 0.5;
    k.box(1.1, 0.9, 1.1, mx, e.z1 + 0.6, 0, 'white');
    k.cyl(0.42, 0.2, 8, mx, e.z1 + 4.4, 0, 'white', 12);
    k.box(0.2, 0.16, 4.6, mx, e.z1 + 5.6, 0, 'white');
    k.box(0.28, 0.3, 3.4, mx + 0.6, e.z1 + 4.2, 0, 'white').name = 'radar';
    k.box(0.28, 0.3, 2.2, mx + 0.6, e.z1 + 6.6, 0, 'white').name = 'radar';
    k.add(new THREE.SphereGeometry(0.75, 20, 14), 'white', cx - 2.8, e.z1 + 1.3, 3.4);
    k.add(new THREE.SphereGeometry(0.55, 20, 14), 'white', cx - 2.8, e.z1 + 1.1, -3.6);
    for (const q of [-5, 5]) k.cyl(0.05, 0.02, 6, cx - 1.5, e.z1 + 3, q, 'steel', 6);
    k.rail([[e.x0, e.z1 + 0.18, -hb], [e.x1, e.z1 + 0.18, -hb], [e.x1, e.z1 + 0.18, hb], [e.x0, e.z1 + 0.18, hb], [e.x0, e.z1 + 0.18, -hb]], 0.9);
  }
  for (const e of by('funnel')) {
    const h = e.z1 - e.z0;
    const L = e.x1 - e.x0;
    const cx = (e.x0 + e.x1) / 2;
    k.box(L + 1.6, h * 0.42, e.halfBreadth * 2 + 2, cx, e.z0 + h * 0.21, 0, 'white');
    const sh = new THREE.Shape();
    const r = 1.1;
    const [a, b] = [L / 2, e.halfBreadth];
    sh.moveTo(-a + r, -b); sh.lineTo(a - r, -b); sh.quadraticCurveTo(a, -b, a, -b + r);
    sh.lineTo(a, b - r); sh.quadraticCurveTo(a, b, a - r, b); sh.lineTo(-a + r, b);
    sh.quadraticCurveTo(-a, b, -a, b - r); sh.lineTo(-a, -b + r); sh.quadraticCurveTo(-a, -b, -a + r, -b);
    const seg = (z0: number, z1: number, mat: Mat, grow = 1) => {
      const g = new THREE.ExtrudeGeometry(sh, { depth: z1 - z0, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      g.scale(grow, 1, grow);
      k.add(g, mat, cx, z0, 0);
    };
    seg(e.z0 + h * 0.42, e.z1 - 3.6, 'topside');
    seg(e.z1 - 3.6, e.z1 - 1.5, 'white', 1.012);
    seg(e.z1 - 1.5, e.z1, 'dark');
    for (const [dx, dz] of [[-1, 0.7], [-1, -0.7], [0.4, 0.6], [0.4, -0.6]]) k.cyl(0.32, 0.32, 1.6, cx + dx, e.z1 + 0.6, dz, 'dark', 12);
  }

  // ---- free-fall lifeboat and stern gear ----
  const boatX = s.xAft + 3.4;
  const ramp = k.box(8.5, 0.35, 2.4, boatX + 0.8, D + 5.1, 0, 'steel');
  ramp.rotation.z = 0.5;
  const boat = k.add(new THREE.CapsuleGeometry(1.25, 4.6, 8, 18), 'orange', boatX + 0.3, D + 6.6, 0);
  boat.rotation.z = Math.PI / 2 + 0.5;
  for (const q of [-1, 1]) k.box(0.3, 5.4, 0.3, boatX + 3.4, D + 2.7, q, 'steel');
  for (const side of [1, -1]) {
    const w = k.cyl(0.65, 0.65, 1.5, s.xAft + 6.6, D + 0.95, side * 4.6, 'steel', 18);
    w.rotation.x = Math.PI / 2;
    k.box(1.6, 0.4, 2.1, s.xAft + 6.6, D + 0.2, side * 4.6, 'dark');
  }

  // ---- hatches ----
  for (const e of by('hatch')) {
    const L = e.x1 - e.x0;
    const cx = (e.x0 + e.x1) / 2;
    const ch = (e.z1 - e.z0) * 0.62;
    const hb = e.halfBreadth;
    for (const side of [1, -1]) {
      k.box(L, ch, 0.16, cx, e.z0 + ch / 2, side * hb, 'hatch');
      const st = Math.round(L / 1.6);
      for (let i = 0; i <= st; i++) k.box(0.1, ch * 0.92, 0.4, e.x0 + (L * i) / st, e.z0 + ch / 2, side * (hb + 0.22), 'hatch');
      k.box(0.16, ch, hb * 2, side > 0 ? e.x1 : e.x0, e.z0 + ch / 2, 0, 'hatch');
    }
    const panels = 4;
    for (let i = 0; i < panels; i++) {
      const w = L / panels;
      const c = k.box(w - 0.12, e.z1 - e.z0 - ch, hb * 2 + 0.5, e.x0 + w * (i + 0.5), (e.z0 + ch + e.z1) / 2, 0, 'hatch');
      c.name = 'cover';
      for (let j = -3; j <= 3; j++) k.box(w - 0.4, 0.1, 0.14, e.x0 + w * (i + 0.5), e.z1 + 0.05, (j * hb) / 3.6, 'hatch').name = 'cover';
    }
  }

  // ---- cranes ----
  for (const e of by('crane')) {
    const cx = (e.x0 + e.x1) / 2;
    const h = e.z1 - e.z0;
    const r = (e.x1 - e.x0) / 2;
    k.cyl(r * 1.12, r, h * 0.52, cx, e.z0 + h * 0.26, 0, 'crane', 24);
    k.cyl(r * 1.35, r * 1.35, 0.4, cx, e.z0 + h * 0.52, 0, 'dark', 24);
    k.box(3.4, h * 0.46, 3, cx - 0.1, e.z0 + h * 0.76, 0, 'crane');
    k.box(1.5, 1.7, 1.4, cx + 1.4, e.z0 + h * 0.66, 1.7, 'glass');
    const jib = 17.5;
    const dir = cx < s.xFwd / 2 ? 1 : -1;
    const y0 = e.z0 + h * 0.6;
    for (const q of [-0.75, 0.75]) {
      const b = k.box(jib, 0.65, 0.35, cx + dir * (jib / 2 + 0.6), y0 + 0.35, q, 'crane');
      b.rotation.z = -dir * 0.045;
    }
    for (let i = 1; i < 9; i++) k.box(0.25, 0.3, 1.5, cx + dir * (0.6 + (jib * i) / 9), y0 + 0.35, 0, 'crane');
    const tip = new THREE.Vector3(cx + dir * (jib + 0.5), y0 - 0.1, 0);
    const head = new THREE.Vector3(cx, e.z1 - 0.2, 0);
    for (const q of [-0.6, 0.6]) k.rails.push(head.x, head.y, q, tip.x, tip.y, q);
    k.cyl(0.35, 0.35, 0.5, tip.x - dir, y0 - 1.4, 0, 'dark', 12);
  }

  // ---- vents and bollards ----
  for (const x of [31.4, 66, 101, 105]) {
    if (x > fclAft) continue;
    for (const side of [1, -1]) {
      const y = s.y(x, D) - 1.6;
      if (y < 2) continue;
      k.cyl(0.3, 0.3, 1.5, x, D + 0.75, side * y, 'white', 12);
      k.cyl(0.55, 0.45, 0.45, x, D + 1.7, side * y, 'white', 12);
    }
  }
  for (const x of [28, 49, 84, 108]) {
    if (x > fclAft) continue;
    for (const side of [1, -1]) {
      const y = s.y(x, D) - 0.9;
      for (const q of [-0.4, 0.4]) k.cyl(0.2, 0.2, 0.75, x + q, D + 0.38, side * y, 'dark', 10);
    }
  }
  return k.finish();
}

/** Four-bladed propeller with real pitch and skew, on its shaft line. */
export function buildPropeller(diameter: number, m: ShipMaterials, blades = 4, pitchRatio = 0.8): THREE.Group {
  const g = new THREE.Group();
  const R = diameter / 2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.17, R * 0.2, R * 0.5, 24), m.bronze);
  hub.rotation.z = Math.PI / 2;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(R * 0.17, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), m.bronze);
  cap.rotation.z = Math.PI / 2;
  cap.scale.set(1, 1.6, 1);
  cap.position.x = -R * 0.24;
  g.add(hub, cap);
  const b = new MeshBuilder();
  const chord = (r: number) => 0.62 * R * Math.sqrt(Math.max(0, 1 - Math.pow((r - 0.62) / 0.62, 2))) * (r > 0.97 ? Math.sqrt(Math.max(0, (1 - r) / 0.03)) : 1) + 0.02;
  const point = (r: number, c: number, face: number): [number, number, number] => {
    const rad = r * R;
    const pitch = Math.atan((pitchRatio * diameter) / (2 * Math.PI * rad));
    const skew = -0.38 * Math.pow(Math.max(0, r - 0.25), 1.7);
    const s = (c - 0.5) * chord(r);
    const th = face * 0.045 * R * (1.05 - r) * Math.sqrt(Math.max(0, 1 - (2 * c - 1) ** 2)) + face * 0.003;
    const ax = s * Math.sin(pitch) + th * Math.cos(pitch) - 0.1 * rad * 0.6;
    const a = skew + (s * Math.cos(pitch) - th * Math.sin(pitch)) / rad;
    return [ax, rad * Math.cos(a), rad * Math.sin(a)];
  };
  for (const face of [1, -1]) {
    b.grid(18, 12, (i, j) => {
      const r = 0.18 + 0.82 * (i / 18);
      const c = j / 12;
      const e = 0.01;
      const p = point(r, c, face);
      const v = (q: [number, number, number]) => new THREE.Vector3(...q);
      const du = v(point(Math.min(1, r + e), c, face)).sub(v(point(r - e, c, face)));
      const dc = v(point(r, Math.min(1, c + 0.02), face)).sub(v(point(r, Math.max(0, c - 0.02), face)));
      const n = du.cross(dc).normalize();
      if (n.x * face < 0) n.negate();
      return { p, n: [n.x, n.y, n.z] };
    });
  }
  const geo = b.build();
  for (let i = 0; i < blades; i++) {
    const q = new THREE.Mesh(geo, m.bronze);
    q.rotation.x = (i / blades) * Math.PI * 2;
    q.castShadow = true;
    g.add(q);
  }
  return g;
}

/** Semi-balanced rudder with a NACA 0018 section behind the propeller. */
export function buildRudder(s: HullShape, m: ShipMaterials): THREE.Group {
  const g = new THREE.Group();
  if (!s.form) return g;
  const mk = formLandmarks(s.form);
  const c = 0.42 * s.form.draft;
  const x0 = mk.propX - 1.1;
  const top = Math.min(s.keel(x0 - c * 0.5) - 0.25, 0.92 * s.form.draft);
  const bot = Math.max(0.25, mk.shaftZ - mk.propD / 2);
  const t = (u: number) => 0.9 * c * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4);
  const sh = new THREE.Shape();
  const N = 24;
  for (let i = 0; i <= N; i++) {
    const u = (i / N) ** 2;
    if (i === 0) sh.moveTo(0, 0);
    else sh.lineTo(-u * c, t(u));
  }
  for (let i = N; i > 0; i--) sh.lineTo(-((i / N) ** 2) * c, -t((i / N) ** 2));
  const geo = new THREE.ExtrudeGeometry(sh, { depth: top - bot, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  const blade = new THREE.Mesh(geo, m.red);
  blade.position.set(x0, bot, 0);
  const stock = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.6, 16), m.steel);
  stock.position.set(x0 - c * 0.28, top + 1, 0);
  blade.castShadow = true;
  g.add(blade, stock);
  return g;
}

/** Bilge keels along the parallel midbody. */
export function buildBilgeKeels(s: HullShape, m: ShipMaterials): THREE.Group {
  const g = new THREE.Group();
  if (!s.form) return g;
  const p = s.form;
  const r = p.bilgeRadius;
  const x0 = p.lpp * 0.36;
  const x1 = p.lpp * 0.62;
  const o = p.beam / 2 - r + (r * Math.SQRT1_2);
  const z = r - r * Math.SQRT1_2;
  for (const side of [1, -1]) {
    const k = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.06, 0.7), m.red);
    k.position.set((x0 + x1) / 2, z - 0.2, side * (o + 0.2));
    k.rotation.x = (side * Math.PI) / 4;
    g.add(k);
  }
  return g;
}

/** Tank top, watertight bulkheads, web frames, floors and engine room. */
export function buildStructure(
  s: HullShape, o: { bulkheads: number[]; tankTop: number; engineRoom: [number, number] | null }, m: ShipMaterials,
): THREE.Group {
  const g = new THREE.Group();
  const D = s.depth;
  const x0 = o.bulkheads[0] ?? s.xAft;
  const x1 = o.bulkheads[o.bulkheads.length - 1] ?? s.xFwd;
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const q = new THREE.Mesh(geo, mat);
    q.receiveShadow = true;
    g.add(q);
    return q;
  };
  add(buildPlate(s, x0, x1, o.tankTop, 0.12), m.plate);
  const bh = new MeshBuilder();
  for (const x of o.bulkheads) addTransverse(bh, s, x, 0, D, 0.12);
  add(bh.build(), m.structure);
  const fr = new MeshBuilder();
  const step = 3;
  for (let x = Math.ceil(x0 / step) * step; x < x1; x += step) {
    if (o.bulkheads.some((q) => Math.abs(q - x) < 0.5)) continue;
    addTransverse(fr, s, x, o.tankTop, D - 0.1, 0.12, 0.5);
    addTransverse(fr, s, x, 0, o.tankTop, 0.12);
  }
  // after- and fore-peak floors
  for (const x of [1.5, 4, 6.5, 9]) if (x < x0) addTransverse(fr, s, x, 0, D - 0.1, 0.12, 0.45);
  for (let x = x1 + 2.5; x < s.xFwd - 3; x += 2.5) addTransverse(fr, s, x, 0, D - 0.1, 0.12, 0.45);
  add(fr.build(), m.structure);

  if (o.engineRoom && s.form) {
    const mk = formLandmarks(s.form);
    const [a, b] = o.engineRoom;
    const k = new Kit(m);
    const z = o.tankTop;
    const ex = a + (b - a) * 0.42;
    const L = (b - a) * 0.36;
    k.box(L, 1.6, 3, ex, z + 0.8, 0, 'engine');
    k.box(L * 0.96, 2.6, 2.2, ex, z + 2.9, 0, 'engine');
    for (let i = 0; i < 6; i++) k.cyl(0.42, 0.42, 1.5, ex - L * 0.4 + (L * 0.8 * i) / 5, z + 4.8, 0, 'steel', 14);
    k.box(L * 0.94, 0.8, 0.9, ex, z + 4.2, 1.5, 'steel');
    k.cyl(0.8, 0.8, 1.5, ex + L * 0.36, z + 5, 1.9, 'steel', 18);
    const sl = ex - L / 2 - mk.propX;
    const shaft = k.cyl(0.24, 0.24, sl, mk.propX + sl / 2, mk.shaftZ, 0, 'steel', 14);
    shaft.rotation.z = Math.PI / 2;
    for (const side of [1, -1]) {
      k.box(3.6, 1.6, 1.4, ex - 1, z + 4.6 + 0.9, side * 6, 'engine');
      k.box(b - a - 5.6, 0.14, 3.6, a + (b - a - 5) / 2 + 0.2, z + 4.5, side * 6.3, 'plate');
    }
    g.add(k.finish());
  }
  return g;
}
