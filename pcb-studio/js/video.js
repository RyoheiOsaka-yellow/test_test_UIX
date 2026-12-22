// 動画の書き出し：1 コマずつ高精細に描いて符号化し、MP4（H.264）か WebM（VP9 / VP8）のファイルにまとめる。
// ブラウザの VideoEncoder を使うので、描画に時間がかかっても再生速度は乱れない。
const cat = L => { const n = L.reduce((a, b) => a + b.length, 0), o = new Uint8Array(n); let p = 0; for (const b of L) { o.set(b, p); p += b.length; } return o; };
const str = s => new Uint8Array([...s].map(c => c.charCodeAt(0)));
const be = (v, n) => { const o = new Uint8Array(n); for (let i = n - 1; i >= 0; i--) { o[i] = v % 256; v = Math.floor(v / 256); } return o; };

// ── MP4：frames = [{ data, key }]、desc = avcC ──
export function muxMp4(frames, desc, w, h, fps) {
  const box = (t, ...p) => { const b = cat(p); return cat([be(b.length + 8, 4), str(t), b]); }, full = (t, v, f, ...p) => box(t, be(v, 1), be(f, 3), ...p), N = frames.length, D = 1000;   // 1 コマ = 1000、時間の単位 = fps × 1000
  const mat = cat([be(0x10000, 4), be(0, 4), be(0, 4), be(0, 4), be(0x10000, 4), be(0, 4), be(0, 4), be(0, 4), be(0x40000000, 4)]), zero = n => new Uint8Array(n);
  const ftyp = box('ftyp', str('isom'), be(512, 4), str('isomiso2avc1mp41')), mdat = box('mdat', ...frames.map(f => f.data)); let at = ftyp.length + 8; const off = frames.map(f => { const o = at; at += f.data.length; return o; });
  const avc1 = box('avc1', zero(6), be(1, 2), zero(16), be(w, 2), be(h, 2), be(0x480000, 4), be(0x480000, 4), zero(4), be(1, 2), zero(32), be(24, 2), be(0xffff, 2), box('avcC', desc)), keys = frames.map((f, i) => f.key ? i + 1 : 0).filter(Boolean);
  const stbl = box('stbl', full('stsd', 0, 0, be(1, 4), avc1), full('stts', 0, 0, be(1, 4), be(N, 4), be(D, 4)), full('stss', 0, 0, be(keys.length, 4), ...keys.map(k => be(k, 4))), full('stsc', 0, 0, be(1, 4), be(1, 4), be(1, 4), be(1, 4)), full('stsz', 0, 0, be(0, 4), be(N, 4), ...frames.map(f => be(f.data.length, 4))), full('stco', 0, 0, be(N, 4), ...off.map(o => be(o, 4))));
  const minf = box('minf', full('vmhd', 0, 1, zero(8)), box('dinf', full('dref', 0, 0, be(1, 4), full('url ', 0, 1))), stbl);
  const mdia = box('mdia', full('mdhd', 0, 0, be(0, 4), be(0, 4), be(fps * D, 4), be(N * D, 4), be(0x55c4, 2), be(0, 2)), full('hdlr', 0, 0, be(0, 4), str('vide'), zero(12), str('video\0')), minf), ms = Math.round(N / fps * 1000);
  const trak = box('trak', full('tkhd', 0, 3, be(0, 4), be(0, 4), be(1, 4), be(0, 4), be(ms, 4), zero(8), be(0, 2), be(0, 2), be(0, 2), be(0, 2), mat, be(w * 65536, 4), be(h * 65536, 4)), mdia);
  return cat([ftyp, mdat, box('moov', full('mvhd', 0, 0, be(0, 4), be(0, 4), be(1000, 4), be(ms, 4), be(0x10000, 4), be(0x100, 2), zero(10), mat, zero(24), be(2, 4)), trak)]);
}
// ── WebM ──
export function muxWebm(frames, codec, w, h, fps) {
  const id = x => { const o = []; while (x) { o.unshift(x & 255); x = Math.floor(x / 256); } return new Uint8Array(o); }, len = n => { let k = 1; while (n >= Math.pow(2, 7 * k) - 1) k++; const o = be(n, k); o[0] |= 128 >> (k - 1); return o; };
  const el = (i, ...p) => { const b = cat(p); return cat([id(i), len(b.length), b]); }, u = (i, v) => { let n = 1; while (v >= Math.pow(256, n)) n++; return el(i, be(v, n)); }, f64 = (i, v) => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); return el(i, b); };
  const head = el(0x1A45DFA3, u(0x4286, 1), u(0x42F7, 1), u(0x42F2, 4), u(0x42F3, 8), el(0x4282, str('webm')), u(0x4287, 4), u(0x4285, 2));
  const info = el(0x1549A966, u(0x2AD7B1, 1000000), f64(0x4489, frames.length / fps * 1000), el(0x4D80, str('kiban')), el(0x5741, str('kiban')));
  const tracks = el(0x1654AE6B, el(0xAE, u(0xD7, 1), u(0x73C5, 1), u(0x83, 1), el(0x86, str(codec)), el(0xE0, u(0xB0, w), u(0xBA, h))));
  const cl = []; let cur = null, t0 = 0; frames.forEach((f, i) => { const t = Math.round(i / fps * 1000); if (!cur || f.key || t - t0 > 30000) { cur = { t, b: [] }; t0 = t; cl.push(cur); } cur.b.push(el(0xA3, new Uint8Array([0x81]), be(t - t0, 2), new Uint8Array([f.key ? 0x80 : 0]), f.data)); });
  return cat([head, el(0x18538067, info, tracks, ...cl.map(c => el(0x1F43B675, u(0xE7, c.t), ...c.b)))]);
}
export async function pickCodec(w, h, fps) {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const [codec, kind, name] of [['avc1.640033', 'mp4'], ['avc1.4d0033', 'mp4'], ['avc1.42e033', 'mp4'], ['vp09.00.41.08', 'webm', 'V_VP9'], ['vp8', 'webm', 'V_VP8']]) {
    const cfg = { codec, width: w, height: h, framerate: fps, bitrate: Math.round(w * h * fps * 0.22), ...(kind === 'mp4' ? { avc: { format: 'avc' } } : {}) };
    try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return { cfg, kind, name }; } catch (e) { /* 次の候補へ */ }
  }
  return null;
}
// draw(i) は i コマ目を canvas に描く。戻り値は { blob, ext }
export async function encode(canvas, w, h, fps, n, draw, tick, stopped) {
  const c = await pickCodec(w, h, fps); if (!c) throw Object.assign(new Error('no encoder'), { code: 'no_encoder' });
  const frames = []; let desc = null, bad = null;
  const enc = new VideoEncoder({ output: (k, m) => { const d = new Uint8Array(k.byteLength); k.copyTo(d); frames.push({ data: d, key: k.type === 'key' }); if (m && m.decoderConfig && m.decoderConfig.description) { const q = m.decoderConfig.description; desc = new Uint8Array(q.buffer ? q.buffer.slice(q.byteOffset, q.byteOffset + q.byteLength) : q.slice(0)); } }, error: e => { bad = e; } });
  enc.configure(c.cfg);
  try {
    for (let i = 0; i < n; i++) {
      if (bad) throw bad; if (stopped()) return null;
      await draw(i); const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) }); enc.encode(f, { keyFrame: i % (fps * 2) === 0 }); f.close();
      tick((i + 1) / n); while (enc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 4)); await new Promise(r => setTimeout(r));
    }
    await enc.flush(); if (bad) throw bad;
  } finally { if (enc.state !== 'closed') enc.close(); }
  return c.kind === 'mp4' ? { blob: new Blob([muxMp4(frames, desc, w, h, fps)], { type: 'video/mp4' }), ext: 'mp4' } : { blob: new Blob([muxWebm(frames, c.name, w, h, fps)], { type: 'video/webm' }), ext: 'webm' };
}
