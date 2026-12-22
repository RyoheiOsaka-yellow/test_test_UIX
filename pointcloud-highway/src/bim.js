// Builds the BIM overlay (merged face mesh + edge lines) from the structural model.
import * as THREE from 'three';
import { CATEGORY, DECK_T } from './structure.js';
import { resample, framePath, pointInPolygon } from './geom.js';
import { LAT_N, TEX_S, TEX_V } from './roadtex.js';

const roadPath = (road) => framePath(resample(road.pts, 2));
/** Height of the measured road surface at (road index, chainage, lateral offset). */
export function roadSurface(data, roads) {
  const by = new Map(), paths = new Map(); for (const s of roads.strips) { if (!by.has(s.ri)) { by.set(s.ri, []); paths.set(s.ri, roadPath(data.roads[s.ri])); } by.get(s.ri).push(s); }
  return (ri, s, v, y) => {
    const l = by.get(ri); if (!l) return y; const path = paths.get(ri);
    for (const q of l) { if (s < path[q.k0].s - 2 || s > path[q.k1].s + 2) continue; const n = q.k1 - q.k0, f = Math.max(0, Math.min(n - 0.001, ((s - path[q.k0].s) / Math.max(0.1, path[q.k1].s - path[q.k0].s)) * n)), k = f | 0, a = Math.max(0, Math.min(LAT_N - 1.001, ((v / q.half) * 0.5 + 0.5) * (LAT_N - 1))), j = a | 0, g = f - k, h = a - j, Y = (i, m) => q.ys[Math.min(n, i) * LAT_N + m]; return y + (Y(k, j) * (1 - h) + Y(k, j + 1) * h) * (1 - g) + (Y(k + 1, j) * (1 - h) + Y(k + 1, j + 1) * h) * g; }
    return y;
  };
}

class Builder {
  constructor() { this.pos = []; this.col = []; this.seq = []; this.elem = []; this.epos = []; this.ecol = []; this.eseq = []; this.eelem = []; this.ranges = []; }
  begin(e) { this.cur = e; this.triStart = this.pos.length / 9; const c = new THREE.Color(CATEGORY[e.type].color); this.c = [c.r, c.g, c.b]; }
  end() { const n = this.pos.length / 9; if (n > this.triStart) this.ranges.push({ start: this.triStart, end: n, id: this.cur.id }); }
  tri(a, b, c) {
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) { this.col.push(this.c[0], this.c[1], this.c[2]); this.seq.push(this.cur.seq); this.elem.push(this.cur.id); }
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  edge(a, b) {
    this.epos.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    for (let i = 0; i < 2; i++) { this.ecol.push(this.c[0], this.c[1], this.c[2]); this.eseq.push(this.cur.seq); this.eelem.push(this.cur.id); }
  }
  /** Sweep a closed convex 2D section [[v,y],...] along a framed path (v along normal, y up). */
  sweep(path, section, step = 1) {
    const rings = [];
    for (let k = 0; k < path.length; k += step) {
      const p = path[k];
      rings.push(section.map(([v, y]) => [p.x + p.nx * v, p.y + y, p.z + p.nz * v]));
    }
    if (path.length % step !== 1) { const p = path[path.length - 1]; rings.push(section.map(([v, y]) => [p.x + p.nx * v, p.y + y, p.z + p.nz * v])); }
    const m = section.length;
    for (let k = 1; k < rings.length; k++) {
      const A = rings[k - 1], B = rings[k];
      for (let j = 0; j < m; j++) {
        const j2 = (j + 1) % m;
        this.quad(A[j], A[j2], B[j2], B[j]);
        this.edge(A[j], B[j]);
      }
    }
    for (const R of [rings[0], rings[rings.length - 1]]) {
      for (let j = 1; j < m - 1; j++) this.tri(R[0], R[j], R[j + 1]);
      for (let j = 0; j < m; j++) this.edge(R[j], R[(j + 1) % m]);
    }
  }
  box(cx, yBot, cz, tx, tz, l, w, h) {
    const nx = -tz, nz = tx;
    const c = (u, v, y) => [cx + tx * u + nx * v, y, cz + tz * u + nz * v];
    const y0 = yBot, y1 = yBot + h, hl = l / 2, hw = w / 2;
    const v = [c(-hl, -hw, y0), c(hl, -hw, y0), c(hl, hw, y0), c(-hl, hw, y0), c(-hl, -hw, y1), c(hl, -hw, y1), c(hl, hw, y1), c(-hl, hw, y1)];
    this.quad(v[0], v[1], v[2], v[3]); this.quad(v[4], v[7], v[6], v[5]);
    this.quad(v[0], v[4], v[5], v[1]); this.quad(v[1], v[5], v[6], v[2]); this.quad(v[2], v[6], v[7], v[3]); this.quad(v[3], v[7], v[4], v[0]);
    for (let i = 0; i < 4; i++) { this.edge(v[i], v[(i + 1) % 4]); this.edge(v[4 + i], v[4 + ((i + 1) % 4)]); this.edge(v[i], v[4 + i]); }
  }
  cylinder(cx, yBot, cz, r, h, segs = 16) {
    const ring = (y) => Array.from({ length: segs }, (_, i) => [cx + Math.cos((i / segs) * Math.PI * 2) * r, y, cz + Math.sin((i / segs) * Math.PI * 2) * r]);
    const A = ring(yBot), B = ring(yBot + h);
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      this.quad(A[i], A[j], B[j], B[i]);
      this.edge(A[i], A[j]); this.edge(B[i], B[j]);
      if (i % 4 === 0) this.edge(A[i], B[i]);
    }
    for (let i = 1; i < segs - 1; i++) { this.tri(A[0], A[i + 1], A[i]); this.tri(B[0], B[i], B[i + 1]); }
  }
  /** Triangle soup with feature edges (open or creased by more than ~25°). */
  mesh(t) {
    const key = (i) => `${Math.round(t[i] * 50)},${Math.round(t[i + 1] * 50)},${Math.round(t[i + 2] * 50)}`, E = new Map();
    for (let k = 0; k < t.length; k += 9) {
      const p = [0, 3, 6].map((o) => [t[k + o], t[k + o + 1], t[k + o + 2]]), id = [key(k), key(k + 3), key(k + 6)];
      const a = p[1].map((v, i) => v - p[0][i]), b = p[2].map((v, i) => v - p[0][i]);
      let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const L = Math.hypot(...n); if (L < 1e-7) continue; n = n.map((v) => v / L);
      this.tri(p[0], p[1], p[2]);
      for (let i = 0; i < 3; i++) { const j = (i + 1) % 3, q = id[i] < id[j] ? `${id[i]}|${id[j]}` : `${id[j]}|${id[i]}`, o = E.get(q); if (!o) E.set(q, { a: p[i], b: p[j], n, sharp: true }); else if (o.sharp) o.sharp = Math.abs(o.n[0] * n[0] + o.n[1] * n[1] + o.n[2] * n[2]) < 0.9; }
    }
    for (const o of E.values()) if (o.sharp) this.edge(o.a, o.b);
  }
  prism(poly, h, levels, y0 = 0, eh = null) {
    const n = poly.length;
    if (y0 || eh) { // surveyed building: terrain level and per-wall top height
      for (let i = 0; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n], t = y0 + (eh ? eh[i] : h);
        this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], t, b[1]], [a[0], t, a[1]]);
        this.edge([a[0], y0, a[1]], [a[0], t, a[1]]); this.edge([a[0], t, a[1]], [b[0], t, b[1]]); this.edge([a[0], y0, a[1]], [b[0], y0, b[1]]);
        const fl = h / levels; for (let l = 1; l < levels && l * fl < t - y0 - 0.5; l++) this.edge([a[0], y0 + l * fl, a[1]], [b[0], y0 + l * fl, b[1]]);
      }
      const top = y0 + (eh ? eh.slice().sort((p, q) => p - q)[n >> 1] : h);
      try { for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(poly.map(([x, z]) => new THREE.Vector2(x, z)), [])) this.tri([poly[a][0], top, poly[a][1]], [poly[b][0], top, poly[b][1]], [poly[c][0], top, poly[c][1]]); } catch (err) { /* degenerate */ }
      return;
    }
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      this.quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], h, b[1]], [a[0], h, a[1]]);
      this.edge([a[0], 0, a[1]], [a[0], h, a[1]]);
      this.edge([a[0], h, a[1]], [b[0], h, b[1]]);
      this.edge([a[0], 0, a[1]], [b[0], 0, b[1]]);
      const fl = h / levels;
      for (let l = 1; l < levels; l++) this.edge([a[0], l * fl, a[1]], [b[0], l * fl, b[1]]);
    }
    try {
      const pts = poly.map(([x, z]) => new THREE.Vector2(x, z));
      const tris = THREE.ShapeUtils.triangulateShape(pts, []);
      for (const [a, b, c] of tris) this.tri([poly[a][0], h, poly[a][1]], [poly[b][0], h, poly[b][1]], [poly[c][0], h, poly[c][1]]);
    } catch (err) { /* degenerate footprint: walls only */ }
  }
}

export function buildBIM(elements, { includeBuildings = true } = {}) {
  const b = new Builder();
  for (const e of elements) {
    if (e.type === 'building' && !includeBuildings) continue;
    b.begin(e);
    if (e.mesh) b.mesh(e.mesh); else switch (e.type) {
      case 'deck': { const hw = e.width / 2; b.sweep(e.path, [[-hw, -e.thick], [hw, -e.thick], [hw, 0], [-hw, 0]], 2); break; }
      case 'girder': b.sweep(e.path, [[-e.wBot / 2, -DECK_T - e.depth], [e.wBot / 2, -DECK_T - e.depth], [e.wTop / 2, -DECK_T], [-e.wTop / 2, -DECK_T]], 2); break;
      case 'railing': { const o = e.offset, t = e.t / 2; b.sweep(e.path, [[o - t, 0], [o + t, 0], [o + t, e.h], [o - t, e.h]], 2); break; }
      case 'column': if (e.round) b.cylinder(e.x, e.yBot, e.z, e.colW / 2, e.yTop - e.yBot); else b.box(e.x, e.yBot, e.z, e.tx, e.tz, e.colL, e.colW, e.yTop - e.yBot); break;
      case 'cap': b.box(e.x, e.yBot, e.z, e.tx, e.tz, e.l, e.w, e.h); break;
      case 'footing': b.box(e.x, e.yBot, e.z, e.tx, e.tz, e.l, e.w, e.h); break;
      case 'pole': b.box(e.x, e.y, e.z, e.tx, e.tz, 0.3, 0.3, e.h); b.box(e.x - e.nx * 1.2, e.y + e.h - 0.3, e.z - e.nz * 1.2, e.nx, e.nz, 2.4, 0.2, 0.2); break;
      case 'gantry': {
        for (const s of [-1, 1]) b.box(e.x + e.nx * s * e.w / 2, e.y, e.z + e.nz * s * e.w / 2, e.tx, e.tz, 0.45, 0.45, e.h);
        b.box(e.x, e.y + e.h - 1.3, e.z, e.nx, e.nz, e.w, 0.8, 0.9);
        b.box(e.x - e.tx * 0.3, e.y + e.h - 2.2, e.z - e.tz * 0.3, e.nx, e.nz, 3.6, 0.12, 2.2);
        break;
      }
      case 'building': b.prism(e.footprint, e.h, e.levels, e.y0, e.eh); break;
    }
    b.end();
  }
  const faceGeo = new THREE.BufferGeometry();
  faceGeo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  faceGeo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  faceGeo.setAttribute('aSeq', new THREE.Float32BufferAttribute(b.seq, 1));
  faceGeo.setAttribute('aElem', new THREE.Float32BufferAttribute(b.elem, 1));
  faceGeo.computeBoundingSphere();
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(b.epos, 3));
  edgeGeo.setAttribute('color', new THREE.Float32BufferAttribute(b.ecol, 3));
  edgeGeo.setAttribute('aSeq', new THREE.Float32BufferAttribute(b.eseq, 1));
  edgeGeo.setAttribute('aElem', new THREE.Float32BufferAttribute(b.eelem, 1));
  edgeGeo.computeBoundingSphere();
  return { faceGeo, edgeGeo, ranges: b.ranges, triangles: b.pos.length / 9, segments: b.epos.length / 6 };
}

/** Opaque base surfaces for the solid style: terrain, building walls, decks, girders and piers. */
export function buildBase(elements, data, ter, roads = null) {
  const pos = [], surf = [], elem = [], seq = [], uv = [];
  let cu = -1, cw2 = -1;
  const v = (p, e, c, u, h, f) => { pos.push(p[0], p[1], p[2]); surf.push(c, u, h, f); elem.push(e ? e.id : 65535); uv.push(cu, cw2); seq.push(e ? e.seq : -1); };
  const b = new Builder();
  const CLASS = { deck: 17, girder: 23, column: 22, cap: 27, railing: 21 };
  for (const e of elements) {
    if (e.type === 'building') {
      const n = e.footprint.length, y0 = (e.y0 || 0) - 1.5; let u = 0;
      for (let i = 0; i < n; i++) {
        const p = e.footprint[i], q = e.footprint[(i + 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]), h = e.eh ? e.eh[i] : e.h, y1 = (e.y0 || 0) + h - 0.15, f = e.h / e.levels;
        const A = [p[0], y0, p[1]], B = [q[0], y0, q[1]], C = [q[0], y1, q[1]], D = [p[0], y1, p[1]], H = y1 - y0 - 1.5;
        v(A, e, 6, u, -1.5, f); v(B, e, 6, u + L, -1.5, f); v(C, e, 6, u + L, H, f); v(A, e, 6, u, -1.5, f); v(C, e, 6, u + L, H, f); v(D, e, 6, u, H, f); u += L;
      }
      continue;
    }
    const c = CLASS[e.type]; if (!c || e.type === 'railing' || e.type === 'footing') continue;
    b.pos.length = 0; b.epos.length = 0; b.begin(e); const drop = e.type === 'deck' && !e.mesh ? -0.35 : 0;
    if (e.mesh) b.mesh(e.mesh);
    else if (e.type === 'deck') {
      if (roads) continue; /* drawn from the baked strips below */
      const hw = e.width / 2 - 0.1; b.sweep(e.path, [[-hw, drop - 0.05], [hw, drop - 0.05], [hw, drop], [-hw, drop]], 2); }
    else if (e.type === 'girder') b.sweep(e.path, [[-e.wBot / 2 + 0.05, -DECK_T - e.depth + 0.05], [e.wBot / 2 - 0.05, -DECK_T - e.depth + 0.05], [e.wTop / 2 - 0.05, -DECK_T - 0.1], [-e.wTop / 2 + 0.05, -DECK_T - 0.1]], 2);
    else if (e.type === 'cap') b.box(e.x, e.yBot, e.z, e.tx, e.tz, e.l - 0.06, e.w - 0.06, e.h);
    else if (e.round) b.cylinder(e.x, e.yBot, e.z, e.colW / 2 - 0.03, e.yTop - e.yBot); else b.box(e.x, e.yBot, e.z, e.tx, e.tz, e.colL - 0.06, e.colW - 0.06, e.yTop - e.yBot);
    for (let i = 0; i < b.pos.length; i += 3) v([b.pos[i], b.pos[i + 1], b.pos[i + 2]], e, e.mesh && e.type === 'deck' ? 23 : c, 0, 0, 0);
  }
  // parapets as solid walls (their tops carry the measured returns)
  for (const e of elements) if (e.type === 'railing') { b.pos.length = 0; b.epos.length = 0; b.begin(e); const o = e.offset, t = e.t / 2 - 0.03; b.sweep(e.path, [[o - t, -0.3], [o + t, -0.3], [o + t, e.h - 0.05], [o - t, e.h - 0.05]], 2); for (let i = 0; i < b.pos.length; i += 3) v([b.pos[i], b.pos[i + 1], b.pos[i + 2]], e, 21, 0, 0, 0); }
  // road surfaces: measured cross-fall + baked reflectance strips
  if (roads) {
    const deckOf = new Map(); for (const e of elements) if (e.type === 'deck' && e.path) deckOf.set(e.road.id, e);
    for (const s of roads.strips) {
      const road = data.roads[s.ri], path = roadPath(road), e = deckOf.get(road.id) || null;
      const P = (k, a) => { const p = path[k], f = a / (LAT_N - 1), l = (f * 2 - 1) * s.half; return { p: [p.x + p.nx * l, p.y + s.ys[(k - s.k0) * LAT_N + a] - (s.elevated ? 0.015 : 0.03), p.z + p.nz * l], u: (s.x + 1 + (p.s - s.s0) / TEX_S) / roads.w, w: (s.y + 1 + (l + s.half) / TEX_V) / roads.h }; };
      const put = (q) => { cu = q.u; cw2 = q.w; v(q.p, e, s.elevated ? 17 : 11, 0, 0, 0); };
      for (let k = s.k0; k < s.k1; k++) for (let a = 0; a < LAT_N - 1; a++) { const A = P(k, a), B = P(k + 1, a), C = P(k + 1, a + 1), D = P(k, a + 1); put(A); put(B); put(C); put(A); put(C); put(D); }
    }
    cu = -1; cw2 = -1;
  }
  // terrain, 10 m grid, just below the measured ground
  const [cw, ch] = data.site.cropM, g = 10, nx = Math.ceil(cw / g), nz = Math.ceil(ch / g), P = (i, j) => { const x = -cw / 2 + i * g, z = -ch / 2 + j * g; return [x, ter(x, z) - 0.3, z]; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = P(i, j), c = P(i + 1, j), d = P(i + 1, j + 1), f = P(i, j + 1), wet = data.water.some((w) => pointInPolygon(a[0] + g / 2, a[2] + g / 2, w)); for (const q of [a, c, d, a, d, f]) v(q, null, wet ? 9 : 2, 0, 0, 0); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aSurf', new THREE.Float32BufferAttribute(surf, 4));
  geo.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aElem', new THREE.Float32BufferAttribute(elem, 1)); geo.setAttribute('aSeq', new THREE.Float32BufferAttribute(seq, 1));
  geo.computeBoundingSphere();
  return geo;
}

export function elementAtFace(ranges, faceIndex) {
  let lo = 0, hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, r = ranges[mid];
    if (faceIndex < r.start) hi = mid - 1; else if (faceIndex >= r.end) lo = mid + 1; else return r.id;
  }
  return -1;
}
