// Packed survey cloud (.lpc): airborne LiDAR of the Tokyo Metropolitan Government, thinned and
// classified by tools/build_survey.py. Morton-ordered XY on a 4 cm grid, byte planes, raw deflate.
//   header: 'LPC1' + uint32 length + JSON {n, x0, z0, y0, g, gy, sp[8], pal, nd, streams}
// Class byte: bits 0–4 class, bits 5–7 index into the nominal-spacing table.
/** Baked reflectance strips (.road): texels in the layout computed by roadtex.js. */
export async function decodeRoadStrips(buffer) {
  const u8 = new Uint8Array(buffer);
  if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'RTX1') return null;
  return inflateRaw(u8.subarray(12));
}
async function inflateRaw(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
const unspread = (v) => { v &= 0x55555555; v = (v | (v >>> 1)) & 0x33333333; v = (v | (v >>> 2)) & 0x0f0f0f0f; v = (v | (v >>> 4)) & 0x00ff00ff; return (v | (v >>> 8)) & 0xffff; };

export async function decodeSurvey(buffer, progress = () => {}) {
  const u8 = new Uint8Array(buffer);
  if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'LPC1') throw new Error('実測点群データの形式が不正です');
  const hl = new DataView(buffer).getUint32(4, true);
  const h = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl)));
  let off = 8 + hl;
  const parts = h.streams.map(([name, len]) => { const b = u8.subarray(off, off + len); off += len; return [name, b]; });
  const s = Object.fromEntries(await Promise.all(parts.map(async ([name, b]) => [name, await inflateRaw(b)])));
  progress(0.5);
  const n = h.n, pos = new Float32Array(n * 3), inten = new Uint8Array(n), cls = new Uint8Array(n), nrm = new Int8Array(n * 3), rgb = new Uint8Array(n * 3), sp = new Uint8Array(n);
  const dir = [[0, 0, 0]];
  for (let k = 0; k < h.nd; k++) { const a = k + 0.5, ph = Math.acos(1 - a / h.nd), th = Math.PI * (1 + Math.sqrt(5)) * a; dir.push([Math.cos(th) * Math.sin(ph) * 127, Math.cos(ph) * 127, Math.sin(th) * Math.sin(ph) * 127]); }
  dir.push([0, 127, 0]); // exactly horizontal surfaces
  // aerial imagery is dark and hazy: lift it so that the natural-colour mode reads on a black background
  const pal = h.pal.map((v) => Math.max(2, Math.min(255, Math.pow(v / 255, 0.72) * 262)));
  let m = 0, y = 0;
  for (let i = 0; i < n; i++) {
    m = (m + (s.m0[i] | (s.m1[i] << 8) | (s.m2[i] << 16) | (s.m3[i] << 24))) >>> 0;
    const zz = s.y0[i] | (s.y1[i] << 8); y += (zz >>> 1) ^ -(zz & 1);
    pos[i * 3] = h.x0 + unspread(m) * h.g; pos[i * 3 + 1] = h.y0 + y * h.gy; pos[i * 3 + 2] = h.z0 + unspread(m >>> 1) * h.g;
    const c = s.c[i], d = dir[s.n[i]], k = s.k[i] * 3;
    cls[i] = c & 31; sp[i] = Math.min(255, Math.round(h.sp[c >> 5] * 50)); inten[i] = s.i[i] * 8;
    nrm[i * 3] = d[0]; nrm[i * 3 + 1] = d[1]; nrm[i * 3 + 2] = d[2];
    rgb[i * 3] = pal[k]; rgb[i * 3 + 1] = pal[k + 1]; rgb[i * 3 + 2] = pal[k + 2];
  }
  progress(1);
  return { n, pos, inten, cls, nrm, rgb, sp, source: h.source };
}
