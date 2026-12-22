#!/usr/bin/env node
// Full-resolution reflectance strips for every elevated road and arterial.
//   node tools/bake_roads.mjs <site> <file.f32>...   (x, y, z, raw intensity, class as float32)
// → data/<site>.road: 'RTX1' + uint32 width + uint32 height + raw deflate of 16-level texels
import fs from 'node:fs';
import zlib from 'node:zlib';
import { bakeRoads } from '../src/roadtex.js';

const [site, ...files] = process.argv.slice(2);
const root = new URL('..', import.meta.url).pathname;
const data = JSON.parse(fs.readFileSync(`${root}data/${site}.json`, 'utf8'));
const chunks = files.map((f) => { const b = fs.readFileSync(f); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); });
const n = chunks.reduce((s, c) => s + c.length / 5, 0);
const cloud = { n, coverage: true, pos: new Float32Array(n * 3), inten: new Uint8Array(n), cls: new Uint8Array(n), sp: new Uint8Array(n).fill(6) };
let k = 0;
for (const c of chunks) for (let i = 0; i < c.length; i += 5, k++) {
  cloud.pos[k * 3] = c[i]; cloud.pos[k * 3 + 1] = c[i + 1]; cloud.pos[k * 3 + 2] = c[i + 2];
  const v = Math.pow(Math.min(1, Math.max(0, c[i + 3] / 4200)), 0.62);
  cloud.inten[k] = Math.min(255, (v < 0.42 ? 0.04 + 0.5 * v : 0.25 + (v - 0.42) * 2.4) * 255); cloud.cls[k] = c[i + 4];
}
const { w, h, tex } = bakeRoads(cloud, data);
let cov = 0; for (let i = 0; i < tex.length; i++) { if (tex[i]) { cov++; tex[i] = Math.max(1, Math.round(tex[i] / 17)) * 17; } }
const z = zlib.deflateRawSync(tex, { level: 9 }), head = Buffer.alloc(12);
head.write('RTX1', 0, 'latin1'); head.writeUInt32LE(w, 4); head.writeUInt32LE(h, 8);
fs.writeFileSync(`${root}data/${site}.road`, Buffer.concat([head, z]));
console.log(site, `${n} returns → ${w}×${h}, ${(cov / tex.length * 100).toFixed(0)} % covered, ${(z.length / 1e6).toFixed(2)} MB`);
