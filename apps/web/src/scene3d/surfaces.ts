/**
 * Ship surfaces for rendering, built from the same functions the engines
 * integrate. Ship (x, y, z) maps to three.js (X, Y, Z) = (x, z, y).
 */

import * as THREE from 'three';
import {
  bodyKeelZ, bodyY, bulbShape, bulbY, clipHalfPlane, formLandmarks, halfBreadthAt, hullStationAt,
  skegY, stemX, type HullEntityData, type HullGeometry, type P2, type ShipFormParams, type SpaceGeometry,
} from '@dock/shared';

export interface HullShape {
  /** outer half-breadth, below the deck */
  y: (x: number, z: number) => number;
  /** lowest point of the section */
  keel: (x: number) => number;
  /** forward end of the waterline at height z */
  bow: (z: number) => number;
  xAft: number;
  xFwd: number;
  depth: number;
  form: ShipFormParams | null;
  hull: HullGeometry;
}

export function hullShape(data: HullEntityData): HullShape {
  const hull = data.geometry;
  const st = hull.stations;
  const depth = Math.max(...st.map((s) => s.offsets[s.offsets.length - 1]?.z ?? 0));
  const xAft = st[0].x;
  const xFwd = st[st.length - 1].x;
  const cache = new Map<number, ReturnType<typeof hullStationAt>>();
  const at = (x: number) => {
    const k = Math.round(x * 1000);
    let s = cache.get(k);
    if (!s) {
      if (cache.size > 3000) cache.clear();
      cache.set(k, (s = hullStationAt(hull, x)));
    }
    return s;
  };
  const y = (x: number, z: number) => {
    if (x < xAft || x > xFwd) return 0;
    const s = at(x);
    const o = s.offsets;
    if (!o.length || z < o[0].z) return 0;
    return halfBreadthAt(s, Math.min(z, o[o.length - 1].z));
  };
  const form = data.form ?? null;
  return {
    y,
    keel: (x) => {
      const o = at(x).offsets;
      const i = o.findIndex((q) => q.y > 1e-4);
      return i < 0 ? depth : i > 0 && o[i].y > 0.01 ? o[i - 1].z : o[i].z;
    },
    bow: (z) => {
      if (form) return stemX(form, z);
      for (let i = st.length - 1; i > 0; i--) if (y(st[i].x, z) > 0.02) return st[Math.min(st.length - 1, i + 1)].x;
      return xFwd;
    },
    xAft,
    xFwd,
    depth,
    form,
    hull,
  };
}

// ---------------------------------------------------------------------------
// Mesh helpers
// ---------------------------------------------------------------------------

type V3 = [number, number, number];

export class MeshBuilder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];

  vertex(p: V3, n: V3, u = 0, v = 0): number {
    this.pos.push(...p);
    this.nor.push(...n);
    this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }

  /** Triangle wound to agree with its vertex normals; slivers are dropped. */
  tri(a: number, b: number, c: number): void {
    const P = this.pos;
    const N = this.nor;
    const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]);
    const e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
    const f = [
      e1[1] * e2[2] - e1[2] * e2[1],
      e1[2] * e2[0] - e1[0] * e2[2],
      e1[0] * e2[1] - e1[1] * e2[0],
    ];
    if (Math.hypot(f[0], f[1], f[2]) < 1e-9) return;
    let d = 0;
    for (let k = 0; k < 3; k++) d += f[k] * (N[a * 3 + k] + N[b * 3 + k] + N[c * 3 + k]);
    if (d >= 0) this.idx.push(a, b, c);
    else this.idx.push(a, c, b);
  }

  /** Quad grid; `fn(i, j)` gives position and normal. */
  grid(nu: number, nv: number, fn: (i: number, j: number) => { p: V3; n: V3; uv?: [number, number] }) {
    const base = this.pos.length / 3;
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        const q = fn(i, j);
        this.vertex(q.p, q.n, q.uv?.[0] ?? i / nu, q.uv?.[1] ?? j / nv);
      }
    }
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = base + i * (nv + 1) + j;
        this.tri(a, a + 1, a + nv + 1);
        this.tri(a + 1, a + nv + 2, a + nv + 1);
      }
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

const norm = (x: number, y: number, z: number): V3 => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};

/** Outward normal of the surface y = f(x, z), in three.js axes. */
function surfaceNormal(
  f: (x: number, z: number) => number,
  x: number,
  z: number,
  side: number,
  dir: number,
): V3 {
  const h = 0.03;
  const y = f(x, z);
  const yx = f(x + dir * h, z);
  const fx = ((yx - y) / h) * dir;
  const fz = (f(x, z + h) - y) / h;
  return norm(-fx, -fz, side);
}

const ease = (t: number) => t * t * (3 - 2 * t);

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

export function buildShell(s: HullShape): THREE.BufferGeometry {
  const m = new MeshBuilder();
  if (!s.form) {
    genericShell(m, s);
    return m.build();
  }
  const p = s.form;
  const mark = formLandmarks(p);
  const D = p.depth;
  const xf = p.entranceStart * p.lpp;
  const f = (x: number, z: number) => bodyY(p, x, z);

  for (const side of [1, -1]) {
    // run and midbody: rows follow the rising keel
    const na = 96;
    const nz = 44;
    m.grid(na, nz, (i, j) => {
      const x = mark.transomX + (xf - mark.transomX) * (i / na);
      const zk = x < p.runEnd * p.lpp ? bodyKeelZ(p, x) : 0;
      if (j === 0) return { p: [x, zk, 0], n: [0, -1, 0] };
      const t = (j - 1) / (nz - 1);
      const z = zk + (D - zk) * (0.35 * t * t + 0.65 * t ** 1.6);
      return { p: [x, z, side * f(x, z)], n: surfaceNormal(f, x, z, side, 1) };
    });
    // entrance: columns run from the parallel body to the stem at each height
    const nf = 72;
    m.grid(nf, nz, (i, j) => {
      const t = Math.max(0, (j - 1) / (nz - 1));
      const z = D * (0.35 * t * t + 0.65 * t ** 1.6);
      const u = i / nf;
      const x = xf + (stemX(p, z) - xf) * (1 - (1 - u) ** 1.7);
      if (j === 0) return { p: [x, 0, 0], n: [0, -1, 0] };
      const xn = Math.min(x, stemX(p, z) - 0.05);
      return { p: [x, z, side * (i === nf ? 0 : f(x, z))], n: surfaceNormal(f, xn, z, side, -1) };
    });
    // skeg
    const ns = 48;
    const x1 = p.runEnd * p.lpp * 0.985;
    const sk = (x: number, z: number) => skegY(p, x, z);
    m.grid(ns, 26, (i, j) => {
      const x = mark.sternPostX + (x1 - mark.sternPostX) * ease(i / ns) + 1e-6;
      const top = bodyKeelZ(p, x) + 0.5;
      const z = (top * Math.max(0, j - 1)) / 25;
      if (j === 0) return { p: [x, 0, 0], n: [0, -1, 0] };
      return { p: [x, z, side * sk(x, z)], n: surfaceNormal(sk, x, z, side, 1) };
    });
  }
  // stern frame closing the skeg
  const xs = mark.sternPostX + 1e-6;
  m.grid(26, 1, (i, j) => {
    const z = ((bodyKeelZ(p, xs) + 0.4) * i) / 26;
    return { p: [xs, z, (j ? 1 : -1) * skegY(p, xs, z)], n: [-1, 0, 0] };
  });
  // transom
  m.grid(20, 1, (i, j) => {
    const x = mark.transomX;
    const z = bodyKeelZ(p, x) + ((D - bodyKeelZ(p, x)) * i) / 20;
    return { p: [x, z, (j ? 1 : -1) * f(x, z)], n: [-1, 0, 0] };
  });
  const bulb = bulbShape(p);
  if (bulb) {
    const r = (e: number) => Math.sqrt(Math.max(0, 1 - e ** 2.6));
    m.grid(30, 40, (i, j) => {
      const e = 1 - (1 - i / 30) ** 2;
      const a = (j / 40) * Math.PI * 2;
      const k = r(e);
      const kn = Math.max(k, 0.05);
      return {
        p: [bulb.cx + e * bulb.a, bulb.cz + bulb.c * k * Math.sin(a), bulb.b * k * Math.cos(a)],
        n: norm(
          (1.3 * e ** 1.6) / bulb.a,
          (kn * Math.sin(a)) / bulb.c,
          (kn * Math.cos(a)) / bulb.b,
        ),
      };
    });
  }
  return m.build();
}

function genericShell(m: MeshBuilder, s: HullShape) {
  const xs = s.hull.stations.map((q) => q.x);
  for (const side of [1, -1]) {
    m.grid(xs.length - 1, 30, (i, j) => {
      const x = xs[i];
      const z = (s.depth * Math.max(0, j - 1)) / 29;
      if (j === 0) return { p: [x, 0, 0], n: [0, -1, 0] };
      return { p: [x, z, side * s.y(x, z)], n: surfaceNormal(s.y, x, z, side, x > 0.5 * s.xFwd ? -1 : 1) };
    });
  }
}

/** Horizontal plate at height z following the shell, inset by `gap`. */
export function buildPlate(
  s: HullShape, x0: number, x1: number, z: number, gap: number, up = 1, y?: (x: number) => number,
): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const n = Math.max(4, Math.ceil((x1 - x0) / 1.2));
  const half = y ?? ((x: number) => s.y(x, z));
  m.grid(n, 1, (i, j) => {
    const x = x0 + ((x1 - x0) * i) / n;
    const h = Math.max(0, half(x) - gap);
    return { p: [x, z, (j ? 1 : -1) * h], n: [0, up, 0], uv: [x / 6, ((j ? 1 : -1) * h) / 6] };
  });
  return m.build();
}

/** Transverse plate filling the section at x between two heights. */
export function addTransverse(
  m: MeshBuilder, s: HullShape, x: number, z0: number, z1: number, gap: number, inner = 0,
) {
  const lo = Math.max(z0, s.keel(x) + 0.02);
  if (lo >= z1) return;
  const n = 14;
  const span = (z: number) => Math.max(0, s.y(x, z) - gap);
  for (const face of [1, -1]) {
    if (inner > 0) {
      // ring frame: two bands along the sides
      for (const side of [1, -1]) {
        m.grid(n, 1, (i, j) => {
          const z = lo + ((z1 - lo) * i) / n;
          return { p: [x, z, side * Math.max(0, span(z) - (j ? inner : 0))], n: [face, 0, 0] };
        });
      }
    } else {
      m.grid(n, 1, (i, j) => {
        const z = lo + ((z1 - lo) * i) / n;
        return {
          p: [x, z, (j ? 1 : -1) * span(z)], n: [face, 0, 0],
          uv: [((j ? 1 : -1) * span(z)) / 4, z / 4],
        };
      });
    }
  }
}

/** Patch lying on the hull surface, for marks and lettering. */
export function buildDecal(
  s: HullShape, side: 1 | -1, x0: number, x1: number, z0: number, z1: number,
): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const nx = Math.max(2, Math.ceil((x1 - x0) / 0.8));
  const nz = Math.max(4, Math.ceil((z1 - z0) / 0.5));
  // the analytic body reads smoother than the faceted table
  const y = s.form ? (x: number, z: number) => Math.max(bodyY(s.form!, x, z), bulbY(s.form!, x, z)) : s.y;
  m.grid(nx, nz, (i, j) => {
    const x = x0 + ((x1 - x0) * i) / nx;
    const z = z0 + ((z1 - z0) * j) / nz;
    const n = surfaceNormal(y, x, z, side, x > 60 ? -1 : 1);
    const o = 0.035;
    return {
      p: [x + n[0] * o, z + n[1] * o, side * y(x, z) + n[2] * o],
      n,
      // text reads left to right seen from outside on either side
      uv: [side > 0 ? i / nx : 1 - i / nx, j / nz],
    };
  });
  return m.build();
}

// ---------------------------------------------------------------------------
// Tanks and holds: the box ∩ hull solid
// ---------------------------------------------------------------------------

export interface SolidBox { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }

export interface SpaceSolid {
  box: SolidBox;
  geometry: THREE.BufferGeometry;
  edges: THREE.BufferGeometry;
  xs: number[];
  /** section polygons (y, z), starboard side up then port side down */
  sections: P2[][];
}

export function buildSpaceSolid(s: HullShape | null, b: SolidBox, inset: number): SpaceSolid {
  const n = Math.max(2, Math.ceil((b.x1 - b.x0) / 1.4));
  const nz = 14;
  const hy = (x: number, z: number) => (s ? s.y(x, z) - inset : Infinity);
  const hi = (x: number, z: number) => Math.min(b.y1 - inset * 0.3, hy(x, z));
  const lo = (x: number, z: number) => Math.max(b.y0 + inset * 0.3, -hy(x, z));
  const z1 = b.z1 - inset * 0.3;

  const xs: number[] = [];
  const zs: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const x = b.x0 + inset * 0.3 + ((b.x1 - b.x0 - inset * 0.6) * i) / n;
    let start = -1;
    for (let k = 0; k <= 60; k++) {
      const z = b.z0 + inset * 0.6 + ((z1 - b.z0 - inset * 0.6) * k) / 60;
      if (hi(x, z) - lo(x, z) > 0.03) {
        start = z;
        break;
      }
    }
    if (start < 0 || start > z1 - 0.05) continue;
    xs.push(x);
    zs.push(Array.from({ length: nz + 1 }, (_, j) => start + (z1 - start) * (j / nz) ** 1.6));
  }
  const m = new MeshBuilder();
  const lines: number[] = [];
  const sections: P2[][] = xs.map((x, i) => [
    ...zs[i].map((z) => ({ y: hi(x, z), z })),
    ...[...zs[i]].reverse().map((z) => ({ y: lo(x, z), z })),
  ]);
  if (xs.length > 1) {
    const N = xs.length - 1;
    const side = (fn: typeof hi, sgn: number) =>
      m.grid(N, nz, (i, j) => {
        const [x, z] = [xs[i], zs[i][j]];
        const e = 0.1;
        const d = (fn(x, z + e) - fn(x, z)) / e;
        const dx = (fn(xs[Math.min(N, i + 1)], z) - fn(xs[Math.max(0, i - 1)], z)) /
          Math.max(0.1, xs[Math.min(N, i + 1)] - xs[Math.max(0, i - 1)]);
        return { p: [x, z, fn(x, z)], n: norm(-dx * sgn, Number.isFinite(d) ? -d * sgn : 0, sgn) };
      });
    side(hi, 1);
    side(lo, -1);
    for (const [j, ny] of [[0, -1], [nz, 1]] as const) {
      m.grid(N, 1, (i, k) => {
        const z = zs[i][j];
        return { p: [xs[i], z, k ? hi(xs[i], z) : lo(xs[i], z)], n: [0, ny, 0] };
      });
    }
    for (const [i, nx] of [[0, -1], [N, 1]] as const) {
      m.grid(nz, 1, (j, k) => {
        const z = zs[i][j];
        return { p: [xs[i], z, k ? hi(xs[i], z) : lo(xs[i], z)], n: [nx, 0, 0] };
      });
    }
    const seg = (a: V3, c: V3) => lines.push(...a, ...c);
    for (const i of [0, N]) {
      const q = sections[i];
      q.forEach((p1, k) => {
        const p2 = q[(k + 1) % q.length];
        seg([xs[i], p1.z, p1.y], [xs[i], p2.z, p2.y]);
      });
    }
    for (const j of [0, nz]) {
      for (const fn of [hi, lo]) {
        for (let i = 0; i < N; i++) {
          seg([xs[i], zs[i][j], fn(xs[i], zs[i][j])], [xs[i + 1], zs[i + 1][j], fn(xs[i + 1], zs[i + 1][j])]);
        }
      }
    }
  }
  const edges = new THREE.BufferGeometry();
  edges.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  return { box: b, geometry: m.build(), edges, xs, sections };
}

/** Free surface u·p = level inside a solid, as a strip of section chords. */
export function surfaceStrip(
  solid: SpaceSolid,
  u: { x: number; y: number; z: number },
  level: number,
): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const rows: [number, V3, V3][] = [];
  solid.xs.forEach((x, i) => {
    const c = level - u.x * x;
    const q = solid.sections[i];
    let a: P2 | null = null;
    let b: P2 | null = null;
    for (let k = 0; k < q.length; k++) {
      const p1 = q[k];
      const p2 = q[(k + 1) % q.length];
      const d1 = u.y * p1.y + u.z * p1.z - c;
      const d2 = u.y * p2.y + u.z * p2.z - c;
      if (d1 * d2 > 0 || Math.abs(d1 - d2) < 1e-12) continue;
      const t = d1 / (d1 - d2);
      const p = { y: p1.y + (p2.y - p1.y) * t, z: p1.z + (p2.z - p1.z) * t };
      if (!a || p.y < a.y) a = p;
      if (!b || p.y > b.y) b = p;
    }
    if (a && b && b.y - a.y > 1e-3) rows.push([i, [x, a.z, a.y], [x, b.z, b.y]]);
  });
  const n: V3 = [u.x, u.z, u.y];
  for (let r = 0; r < rows.length - 1; r++) {
    if (rows[r + 1][0] !== rows[r][0] + 1) continue;
    const v = [rows[r][1], rows[r][2], rows[r + 1][1], rows[r + 1][2]].map((p) =>
      m.vertex(p, n, p[0] / 5, p[2] / 5));
    m.tri(v[0], v[1], v[2]);
    m.tri(v[1], v[3], v[2]);
  }
  return m.build();
}

/** Sections of a plain box, in the shape the conformal solver expects. */
export function boxSpace(b: SolidBox): SpaceGeometry {
  const n = Math.max(1, Math.ceil((b.x1 - b.x0) / 3));
  const xs = Array.from({ length: n + 1 }, (_, i) => b.x0 + ((b.x1 - b.x0) * i) / n);
  const poly: P2[] = [
    { y: b.y0, z: b.z0 }, { y: b.y1, z: b.z0 }, { y: b.y1, z: b.z1 }, { y: b.y0, z: b.z1 },
  ];
  const A = (b.y1 - b.y0) * (b.z1 - b.z0);
  return {
    xs, polys: xs.map(() => poly), areas: xs.map(() => A), capacity: A * (b.x1 - b.x0),
    cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, cz: (b.z0 + b.z1) / 2,
  };
}

// ---------------------------------------------------------------------------
// Section cuts
// ---------------------------------------------------------------------------

export type CutAxis = 'x' | 'y' | 'z';

/** Closed outline of the hull in a cutting plane, in three.js coordinates. */
export function cutOutline(s: HullShape, axis: CutAxis, at: number): V3[] {
  const pts: V3[] = [];
  if (axis === 'x') {
    const zk = s.keel(at);
    const N = 48;
    const row = (k: number) => zk + (s.depth - zk) * (k / N) ** 1.8;
    for (let k = 0; k <= N; k++) pts.push([at, row(k), s.y(at, row(k))]);
    for (let k = N; k >= 0; k--) pts.push([at, row(k), -s.y(at, row(k))]);
    return pts;
  }
  const N = 160;
  if (axis === 'z') {
    const end = s.bow(at);
    const port: V3[] = [];
    for (let k = 0; k <= N; k++) {
      const x = s.xAft + (end - s.xAft) * (1 - (1 - k / N) ** 1.4);
      const y = s.y(x, at);
      if (y <= 0 && k < N) continue;
      pts.push([x, at, y]);
      port.push([x, at, -y]);
    }
    return [...pts, ...port.reverse()];
  }
  if (s.form && Math.abs(at) < 0.35) return centreProfile(s, at);
  const y = Math.abs(at);
  const low: V3[] = [];
  for (let k = 0; k <= N; k++) {
    const x = s.xAft + ((s.xFwd - s.xAft) * k) / N;
    if (s.y(x, s.depth) < y) continue;
    let lo = 0;
    let hi = s.depth;
    if (s.y(x, 0.01) < y) {
      for (let i = 0; i < 60; i++) {
        const z = (s.depth * i) / 60;
        if (s.y(x, z) >= y) {
          hi = z;
          lo = Math.max(0, z - s.depth / 60);
          break;
        }
      }
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (s.y(x, mid) >= y) hi = mid;
        else lo = mid;
      }
    } else hi = 0;
    low.push([x, hi, at]);
  }
  const top = [...low].reverse().map(([x]): V3 => [x, s.depth, at]);
  return [...low, ...top];
}

/** Centreline profile: counter, skeg, keel, bulb and stem in one outline. */
function centreProfile(s: HullShape, at: number): V3[] {
  const p = s.form!;
  const m = formLandmarks(p);
  const out: V3[] = [];
  for (let i = 0; i <= 14; i++) {
    const x = m.transomX + (m.sternPostX - m.transomX) * (i / 14);
    out.push([x, bodyKeelZ(p, x), at]);
  }
  out.push([m.sternPostX, 0, at]);
  const bulb = bulbShape(p);
  if (bulb) {
    out.push([bulb.cx, 0, at]);
    const r = (e: number) => bulb.c * Math.sqrt(Math.max(0, 1 - e ** 2.6));
    for (let i = 0; i <= 20; i++) {
      const e = 1 - (1 - i / 20) ** 2;
      const x = bulb.cx + e * bulb.a;
      const z = bulb.cz - r(e);
      if (z < bodyKeelZ(p, x) || x > stemX(p, z)) out.push([x, z, at]);
    }
    for (let i = 20; i >= 0; i--) {
      const e = 1 - (1 - i / 20) ** 2;
      const x = bulb.cx + e * bulb.a;
      const z = bulb.cz + r(e);
      if (x > stemX(p, z)) out.push([x, z, at]);
    }
  }
  const last = bulb ? out[out.length - 1][1] : 0;
  for (let i = 0; i <= 30; i++) {
    const z = last + ((p.depth - last) * i) / 30;
    out.push([stemX(p, z), z, at]);
  }
  out.push([m.transomX, p.depth, at]);
  return out;
}

/** Cut face of a solid below a level plane, for filled section patches. */
export function cutPatch(
  solid: SpaceSolid, axis: CutAxis, at: number,
  u: { x: number; y: number; z: number }, level: number,
): THREE.BufferGeometry | null {
  const b = solid.box;
  const m = new MeshBuilder();
  const fan = (poly: V3[], n: V3) => {
    if (poly.length < 3) return;
    const v = poly.map((p) => m.vertex(p, n));
    for (let i = 1; i < v.length - 1; i++) m.tri(v[0], v[i], v[i + 1]);
  };
  if (axis === 'x') {
    if (at < b.x0 || at > b.x1 || !solid.xs.length) return null;
    let i = 0;
    solid.xs.forEach((x, k) => {
      if (Math.abs(x - at) < Math.abs(solid.xs[i] - at)) i = k;
    });
    // convex in practice; a fan from the first point is enough for these spaces
    const q = clipHalfPlane(solid.sections[i], u.y, u.z, level - u.x * at);
    fan(q.map((p): V3 => [at, p.z, p.y]), [1, 0, 0]);
  } else {
    const rows = solid.xs.map((x, i) => {
      const q = clipHalfPlane(solid.sections[i], u.y, u.z, level - u.x * x);
      let lo = Infinity;
      let hi = -Infinity;
      for (let k = 0; k < q.length; k++) {
        const p1 = q[k];
        const p2 = q[(k + 1) % q.length];
        const [a, c, v1, v2] = axis === 'y' ? [p1.y, p2.y, p1.z, p2.z] : [p1.z, p2.z, p1.y, p2.y];
        if ((a - at) * (c - at) > 0) continue;
        const t = Math.abs(c - a) < 1e-12 ? 0 : (at - a) / (c - a);
        const v = v1 + (v2 - v1) * t;
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      return hi > lo ? ([x, lo, hi] as const) : null;
    });
    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[i];
      const c = rows[i + 1];
      if (!a || !c) continue;
      const P = (x: number, v: number): V3 => (axis === 'y' ? [x, v, at] : [x, at, v]);
      fan([P(a[0], a[1]), P(c[0], c[1]), P(c[0], c[2]), P(a[0], a[2])], axis === 'y' ? [0, 0, 1] : [0, 1, 0]);
    }
  }
  return m.idx.length ? m.build() : null;
}
