// 表面仕上げマテリアル（プロシージャルテクスチャ）— 溶融亜鉛めっきのスパングル、SUSヘアライン、電気亜鉛、サビ止め、黒皮、塩ビ、ゴム
import * as THREE from 'three';

const cache = new Map();
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }
function canvas(n) { const c = document.createElement('canvas'); c.width = c.height = n; return c; }
function tex(c, repeat = 1) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 8; return t; }

// 溶融亜鉛めっき: スパングル（花模様結晶）。1 枚 = 実寸 130 mm 四方（UV は mm / 130）。
//   実物の構造用めっきに合わせて、結晶は 5〜8 mm・境目はぼかし、結晶ごとの向きの違いは「明るさ・粗さ・わずかな傾き」で出す（境目に溝は付けない。付けるとタイル張りに見える）
function spangle(size = 512, seed = 7) {
  const r = rng(seed); const c = canvas(size), g = c.getContext('2d'); const rc = canvas(size), rg = rc.getContext('2d'); const nc = canvas(size), ng = nc.getContext('2d');
  const G = 24, cs = size / G; const pts = []; for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { const a = r() * Math.PI * 2, tilt = 0.008 + r() * 0.022; pts.push([(x + 0.1 + r() * 0.8) * cs, (y + 0.1 + r() * 0.8) * cs, r(), a, Math.cos(a) * tilt, Math.sin(a) * tilt]); }
  // なめらかな雑音（継ぎ目なし）: 結晶の境目をゆがめ、大きなむらを付ける
  const vn = n => { const v = Array.from({ length: n * n }, () => r()); return (x, y) => { const fx = x / size * n, fy = y / size * n; const x0 = Math.floor(fx), y0 = Math.floor(fy); let tx = fx - x0, ty = fy - y0; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty); const q = (a, b) => v[((b % n + n) % n) * n + ((a % n + n) % n)]; return (q(x0, y0) * (1 - tx) + q(x0 + 1, y0) * tx) * (1 - ty) + (q(x0, y0 + 1) * (1 - tx) + q(x0 + 1, y0 + 1) * tx) * ty; }; };
  const n1 = vn(48), n2 = vn(48), big = vn(5), mid = vn(16), fine = vn(128);
  const img = g.createImageData(size, size), ri = rg.createImageData(size, size), ni = ng.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const wx = x + (n1(x, y) - 0.5) * cs * 0.55, wy = y + (n2(x, y) - 0.5) * cs * 0.55; const gx = Math.floor(wx / cs), gy = Math.floor(wy / cs); let b1 = 1e9, b2 = 1e9, k1 = 0, k2 = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = gx + i, cy = gy + j; const k = ((cy % G + G) % G) * G + ((cx % G + G) % G); const px = pts[k][0] + Math.floor(cx / G) * size, py = pts[k][1] + Math.floor(cy / G) * size; const d = Math.hypot(px - wx, py - wy); if (d < b1) { b2 = b1; k2 = k1; b1 = d; k1 = k; } else if (d < b2) { b2 = d; k2 = k; } }
    const mix = 0.5 * Math.max(0, 1 - (b2 - b1) / 3.2); const A = pts[k1], B = pts[k2]; const L = q => A[q] * (1 - mix) + B[q] * mix; // 境目は 2 つの結晶を混ぜてぼかす
    const fern = Math.sin((x * Math.cos(A[3]) + y * Math.sin(A[3])) * 0.5 + A[2] * 9) * (1 - mix * 2); const o = (y * size + x) * 4;
    const v = 184 + (L(2) - 0.5) * 13 + (big(x, y) - 0.5) * 12 + (mid(x, y) - 0.5) * 8 + (fine(x, y) - 0.5) * 7 + fern * 1.2;
    img.data[o] = v; img.data[o + 1] = v + 2; img.data[o + 2] = v + 5; img.data[o + 3] = 255;
    const ro = 156 + (0.5 - L(2)) * 26 + (big(x, y) - 0.5) * 26 + (fine(x, y) - 0.5) * 22 - fern * 4; ri.data[o] = ri.data[o + 1] = ri.data[o + 2] = ro; ri.data[o + 3] = 255;
    ni.data[o] = 128 + (L(4) + (fine(x, y) - 0.5) * 0.03) * 127; ni.data[o + 1] = 128 + (L(5) + (fine(y, x) - 0.5) * 0.03) * 127; ni.data[o + 2] = 254; ni.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0); rg.putImageData(ri, 0, 0); ng.putImageData(ni, 0, 0);
  const map = tex(c, 1); map.colorSpace = THREE.SRGBColorSpace; return { map, roughnessMap: tex(rc, 1), normalMap: tex(nc, 1) };
}
// SUS304 ヘアライン: 横方向の筋
function hairline(size = 512, seed = 3) {
  const r = rng(seed); const c = canvas(size); const g = c.getContext('2d'); const rc = canvas(size); const rg = rc.getContext('2d');
  g.fillStyle = '#d0d3d6'; g.fillRect(0, 0, size, size); rg.fillStyle = '#6a6a6a'; rg.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i++) { const y = r() * size, w = 40 + r() * 300, v = 170 + r() * 60; g.strokeStyle = `rgba(${v},${v + 2},${v + 5},${0.25 + r() * 0.4})`; g.lineWidth = 0.6 + r(); g.beginPath(); g.moveTo(r() * size, y); g.lineTo(r() * size + w, y); g.stroke();
    const ro = 90 + r() * 70; rg.strokeStyle = `rgba(${ro},${ro},${ro},0.4)`; rg.lineWidth = 1; rg.beginPath(); rg.moveTo(r() * size, y); rg.lineTo(r() * size + w, y); rg.stroke(); }
  const map = tex(c, 2); map.colorSpace = THREE.SRGBColorSpace; return { map, roughnessMap: tex(rc, 2), normalMap: normalFromHeight(rc, 0.5) };
}
// 電気亜鉛めっき: 滑らかな淡青銀 + 微細ノイズ
function noise(size = 256, base = [196, 200, 206], amp = 12, seed = 11) {
  const r = rng(seed); const c = canvas(size); const g = c.getContext('2d'); const img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) { const n = (r() - 0.5) * amp; img.data[i * 4] = base[0] + n; img.data[i * 4 + 1] = base[1] + n; img.data[i * 4 + 2] = base[2] + n; img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0); const map = tex(c, 3); map.colorSpace = THREE.SRGBColorSpace; return { map };
}
// 黒皮（ミルスケール）: 暗灰 + 斑
function millscale(size = 512, seed = 5) {
  const r = rng(seed); const c = canvas(size); const g = c.getContext('2d'); g.fillStyle = '#3b3d40'; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) { const v = 40 + r() * 50; g.fillStyle = `rgba(${v},${v + 2},${v + 6},${0.15 + r() * 0.5})`; g.beginPath(); g.ellipse(r() * size, r() * size, 3 + r() * 30, 2 + r() * 12, r() * 3, 0, 6.3); g.fill(); }
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(120,80,50,${r() * 0.25})`; g.beginPath(); g.ellipse(r() * size, r() * size, 2 + r() * 10, 2 + r() * 6, r() * 3, 0, 6.3); g.fill(); }
  const map = tex(c, 2); map.colorSpace = THREE.SRGBColorSpace; return { map };
}
// ねじ山（円筒のUV v方向に縞）: 法線マップとして使う
export function threadNormalMap(pitchPx = 8, size = 128) {
  const key = 'thread' + pitchPx; if (cache.has(key)) return cache.get(key);
  const c = canvas(size); const g = c.getContext('2d'); const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) { const ph = ((y % pitchPx) / pitchPx) * Math.PI * 2; const ny = Math.sin(ph) * 0.85; const nz = Math.cos(ph) * 0.5 + 0.5;
    for (let x = 0; x < size; x++) { const i = (y * size + x) * 4; img.data[i] = 128; img.data[i + 1] = 128 + ny * 100; img.data[i + 2] = 160 + nz * 90; img.data[i + 3] = 255; } }
  g.putImageData(img, 0, 0); const t = tex(c, 1); cache.set(key, t); return t;
}
// 溶接ビードの波紋（リップル）法線マップ。u = 長さ方向（1 枚に波 WELD_RIPPLES 個）、v = 幅方向（0..1）。
//   溶けた池が固まるときの三日月を重ねた形: 波の前縁が進行方向へ丸く張り出し、間隔と高さは 1 つずつ少し違う
export const WELD_RIPPLES = 16;
export function weldNormalMap(size = 512) {
  const key = 'weldN'; if (cache.has(key)) return cache.get(key);
  const r = rng(97); const N = WELD_RIPPLES; const off = Array.from({ length: N }, () => (r() - 0.5) * 0.34), amp = Array.from({ length: N }, () => 0.7 + r() * 0.6); const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) { const v = y / (size - 1) * 2 - 1; const bow = 0.95 * (1 - v * v); const side = Math.pow(Math.max(0, 1 - v * v), 0.35);
    for (let x = 0; x < size; x++) { const f = x / size * N - bow; let i = Math.floor(f), t = f - i; const e0 = off[(i % N + N) % N], e1 = 1 + off[((i + 1) % N + N) % N]; if (t < e0) { i--; t += 1; } else if (t > e1) { i++; t -= 1; } const k = (i % N + N) % N; const a = off[k], b = 1 + off[(k + 1) % N]; t = Math.min(1, Math.max(0, (t - a) / (b - a))); const h = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.8); H[y * size + x] = h * amp[k] * side + (r() - 0.5) * 0.03; } }
  const c = canvas(size), g = c.getContext('2d'), img = g.createImageData(size, size); const at = (x, y) => H[Math.min(size - 1, Math.max(0, y)) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const dx = (at(x + 1, y) - at(x - 1, y)) * 4.2, dy = (at(x, y + 1) - at(x, y - 1)) * 2.4; const l = Math.hypot(dx, dy, 1), o = (y * size + x) * 4; img.data[o] = (-dx / l * 0.5 + 0.5) * 255; img.data[o + 1] = (-dy / l * 0.5 + 0.5) * 255; img.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[o + 3] = 255; }
  g.putImageData(img, 0, 0); const t = tex(c, 1); t.wrapT = THREE.ClampToEdgeWrapping; cache.set(key, t); return t;
}

// 高さ場（canvas 明度）→ 法線マップ
export function normalFromHeight(srcCanvas, strength = 2.0) {
  const size = srcCanvas.width; const g = srcCanvas.getContext('2d'); const src = g.getImageData(0, 0, size, size).data; const c = canvas(size); const o = c.getContext('2d'); const out = o.createImageData(size, size);
  const H = (x, y) => src[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength; const l = Math.hypot(dx, dy, 1); const i = (y * size + x) * 4; out.data[i] = (-dx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255; }
  o.putImageData(out, 0, 0); return tex(c, 1);
}
// Polyhaven（CC0）PBR テクスチャの非同期ロード。失敗時はプロシージャルのまま。
const PH = 'https://api.polyhaven.com/files/'; const phCache = new Map();
export async function loadPolyhaven(name, { res = '1k', repeat = 1 } = {}) {
  const key = name + res; if (phCache.has(key)) return phCache.get(key);
  const p = (async () => { const r = await fetch(PH + name); if (!r.ok) throw new Error('polyhaven ' + name); const f = await r.json(); const url = (k) => f[k]?.[res]?.jpg?.url; const ld = new THREE.TextureLoader(); ld.setCrossOrigin('anonymous');
    const load = u => new Promise((ok, ng) => u ? ld.load(u, t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 8; ok(t); }, undefined, ng) : ok(null));
    const [map, normalMap, armMap, roughMap] = await Promise.all([load(url('Diffuse')), load(url('nor_gl')), load(url('arm')), load(url('Rough'))]); if (map) map.colorSpace = THREE.SRGBColorSpace; return { map, normalMap, armMap, roughMap }; })();
  phCache.set(key, p); return p;
}
// 既存マテリアルへ Polyhaven マップを適用（アルベドは tint と乗算）
// 写真テクスチャは「画面に出たとき」に初めて取りに行く（wakeTextures）。起動時にまとめて 1.4 MB を落とさない
export function upgradeMaterial(m, name, opts = {}) {
  if (globalThis.__anglexNoPBR || globalThis.__anglexOffline) return m; // オフライン版では写真テクスチャを取りに行かない（外部への通信をしない）
  m.userData.lazyTex = () => upgradeNow(m, name, opts); return m;
}
export function wakeTextures(m) { const f = m?.userData?.lazyTex; if (!f) return; m.userData.lazyTex = null; f(); }
function upgradeNow(m, name, { repeat = 1, normalScale = 0.6, useAlbedo = true } = {}) {
  loadPolyhaven(name, { repeat }).then(t => { if (!m) return; if (useAlbedo && t.map) { m.map = t.map; } if (t.normalMap) { m.normalMap = t.normalMap; m.normalScale = new THREE.Vector2(normalScale, normalScale); } if (t.roughMap) { m.roughnessMap = t.roughMap; } if (t.armMap) { m.aoMap = t.armMap; m.aoMapIntensity = 0.8; } m.needsUpdate = true; }).catch(() => { });
  return m;
}
export const FINISH_COLORS = { HDZ: 0xb9bdc2, HDZ35: 0xb9bdc2, HDZ55: 0xb5b9be, EZ: 0xc6cad0, SUS304: 0xd2d5d9, ZAM: 0xc0c4c8, PAINT: 0x8d4136, PAINT_G: 0x8b9197, BLACK: 0x3d3f42, PVC: 0x9ea3a8, RUBBER: 0x222426, ZINC_PAINT: 0xa9adb1, BOLT: 0xb4b8bd, WELD: 0x6f7378, CONCRETE: 0xa8a39a, GLASS: 0x9ec8e0 };

// finish コード → MeshStandardMaterial（キャッシュ）
// 汚れ・使用感（プロシージャル 3D ノイズ）: ワールド座標ベースで、アルベドをわずかに暗く・粗さをムラにする。軽量描画（__anglexNoPBR）では無効
function addGrunge(m, k = 0.1) {
  if (globalThis.__anglexNoPBR) return m;
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vGrungeP;\nvoid main() {').replace('#include <begin_vertex>', '#include <begin_vertex>\n vGrungeP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vGrungeP;\nfloat gh_(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }\nfloat gn_(vec3 p){ vec3 i=floor(p); vec3 f=fract(p); f=f*f*(3.0-2.0*f); float a=gh_(i), b=gh_(i+vec3(1,0,0)), c=gh_(i+vec3(0,1,0)), d=gh_(i+vec3(1,1,0)), e=gh_(i+vec3(0,0,1)), f2=gh_(i+vec3(1,0,1)), g=gh_(i+vec3(0,1,1)), h2=gh_(i+vec3(1,1,1)); return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y), mix(mix(e,f2,f.x),mix(g,h2,f.x),f.y), f.z); }\nfloat grunge_(vec3 p){ return 0.55*gn_(p*0.012)+0.3*gn_(p*0.05)+0.15*gn_(p*0.2); }\nvoid main() {`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n { float g_ = grunge_(vGrungeP); diffuseColor.rgb *= 1.0 - ${k.toFixed(3)} * smoothstep(0.35, 0.85, g_); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n { float g2_ = grunge_(vGrungeP + 37.0); roughnessFactor = clamp(roughnessFactor + ${(k * 1.6).toFixed(3)} * (g2_ - 0.5), 0.05, 1.0); }`);
  };
  m.customProgramCacheKey = () => 'grunge' + k.toFixed(3); return m;
}
export function finishMaterial(finish = 'HDZ', opts = {}) {
  const key = finish + JSON.stringify(opts); if (cache.has(key)) return cache.get(key);
  let m;
  switch (finish) {
    case 'HDZ': case 'HDZ35': case 'HDZ45': case 'HDZ55': { const t = spangle(512, 7 + (finish.length)); m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, roughnessMap: t.roughnessMap, normalMap: t.normalMap, normalScale: new THREE.Vector2(1, 1), metalness: 0.5, roughness: 0.8, envMapIntensity: 1.1 }); addGrunge(m, 0.1); break; }
    case 'SUS304': case 'SUS': { const t = hairline(); m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, roughnessMap: t.roughnessMap, normalMap: t.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), metalness: 0.95, roughness: 0.36, envMapIntensity: 1.05, anisotropy: 0.6, clearcoat: 0.08, clearcoatRoughness: 0.3 }); break; }
    case 'EZ': { const t = noise(256, [178, 184, 194], 14, 11); m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, bumpMap: t.map, bumpScale: 0.12, metalness: 0.9, roughness: 0.36, envMapIntensity: 1.0, iridescence: globalThis.__anglexNoPBR ? 0 : 0.22, iridescenceIOR: 1.5, iridescenceThicknessRange: [140, 380], clearcoat: 0.12, clearcoatRoughness: 0.35 }); /* 電気亜鉛めっき + クロメート: ごく薄い虹色の膜 */ addGrunge(m, 0.09); break; }
    case 'ZAM': { const t = noise(256, [186, 190, 194], 14, 12); m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, bumpMap: t.map, bumpScale: 0.25, metalness: 0.84, roughness: 0.42, clearcoat: 0.06, clearcoatRoughness: 0.5 }); addGrunge(m, 0.08); break; }
    case 'PAINT_G': { const t = noise(256, [128, 128, 128], 36, 67); m = new THREE.MeshPhysicalMaterial({ color: FINISH_COLORS.PAINT_G, bumpMap: t.map, bumpScale: 0.16, metalness: 0.0, roughness: 0.7, clearcoat: 0.16, clearcoatRoughness: 0.6 }); addGrunge(m, 0.1); break; } /* グレー錆止め塗装 */
    case 'PAINT': { const t = noise(256, [128, 128, 128], 40, 61); m = new THREE.MeshPhysicalMaterial({ color: FINISH_COLORS.PAINT, bumpMap: t.map, bumpScale: 0.18, metalness: 0.0, roughness: 0.66, clearcoat: 0.22, clearcoatRoughness: 0.55 }); addGrunge(m, 0.12); break; } /* サビ止め塗装: 刷毛・吹付けのゆず肌 */
    case 'BLACK': { const t = millscale(); m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: t.map, metalness: 0.55, roughness: 0.78 }); upgradeMaterial(m, 'rusty_metal_04', { repeat: 1, normalScale: 0.6, useAlbedo: false }); addGrunge(m, 0.16); break; }
    case 'PVC': { const t = noise(256, [158, 163, 168], 5, 51); m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, metalness: 0.0, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.5 }); break; }
    case 'RUBBER': { const t = noise(256, [40, 41, 44], 12, 53); m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, bumpMap: t.map, bumpScale: 0.5, metalness: 0.0, roughness: 0.88, sheen: 0.5, sheenRoughness: 0.75, sheenColor: new THREE.Color(0x6a6d72) }); break; }
    case 'BOLT': { const t = noise(256, [190, 194, 200], 14, 31); m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, metalness: 0.92, roughness: 0.34, envMapIntensity: 1.0 }); addGrunge(m, 0.08); break; }
    // ねじ部（縞の法線マップ）: 色と粗さはボルトと同じにして、螺旋で作ったねじ部と並んでも違和感がないようにする
    case 'THREAD': { const t = noise(256, [190, 194, 200], 14, 31); const nm = threadNormalMap(8); nm.anisotropy = 8; m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, metalness: 0.92, roughness: 0.36, envMapIntensity: 1.0, normalMap: nm, normalScale: new THREE.Vector2(0.9, 0.9) }); addGrunge(m, 0.08); break; }
    case 'WELD': { m = new THREE.MeshStandardMaterial({ color: 0xa4a7ab, metalness: 0.82, roughness: 0.4, vertexColors: true, normalMap: weldNormalMap(), normalScale: new THREE.Vector2(1, 1) }); addGrunge(m, 0.1); break; }
    case 'CONCRETE': { const t = noise(256, [178, 176, 171], 14, 21); m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: t.map, bumpMap: t.map, bumpScale: 0.4, metalness: 0, roughness: 0.92 }); addGrunge(m, 0.14); break; }
    case 'PIPE': { const t = noise(256, [42, 125, 140], 9, 57); m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, metalness: 0.25, roughness: 0.48, clearcoat: 0.45, clearcoatRoughness: 0.38 }); addGrunge(m, 0.08); break; } /* 配管（参考）: 塗装した鋼管 */
    // 樹脂（PP の成形品）: つやを抑えた面に、うすい上塗りの照り
    case 'RESIN': case 'RESIN_GRAY': { const base = finish === 'RESIN' ? [232, 229, 220] : [141, 146, 152]; const t = noise(256, base, 5, 41); m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, metalness: 0.0, roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.45, sheen: 0.25, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xffffff) }); break; }
    // 硬質ウレタン（発泡体）: ざらつきを凹凸で出す
    case 'URETHANE': { const t = noise(256, [222, 205, 140], 30, 43); m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: t.map, bumpMap: t.map, bumpScale: 1.4, metalness: 0.0, roughness: 0.96 }); break; }
    // ワイヤロープ: より線の筋
    case 'WIRE': { m = new THREE.MeshStandardMaterial({ color: 0xa4a9af, metalness: 0.9, roughness: 0.38, normalMap: threadNormalMap(8), normalScale: new THREE.Vector2(0.7, 0.7) }); break; }
    // アルミの押出材（レールなど）: アルマイトのつや消し
    case 'ALUMI': { const t = hairline(); m = new THREE.MeshPhysicalMaterial({ color: 0xe4e6e8, roughnessMap: t.roughnessMap, metalness: 0.9, roughness: 0.42, clearcoat: 0.1, clearcoatRoughness: 0.4 }); break; }
    // 鋳鉄（ローラー玉など）
    case 'CAST': { const t = noise(256, [70, 72, 76], 26, 47); m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: t.map, bumpMap: t.map, bumpScale: 0.9, metalness: 0.6, roughness: 0.74 }); addGrunge(m, 0.14); break; }
    case 'GHOST': m = new THREE.MeshStandardMaterial({ color: 0x8b98a5, transparent: true, opacity: 0.28, roughness: 0.8, depthWrite: false }); break;
    default: m = new THREE.MeshStandardMaterial({ color: opts.color || 0xb0b4b8, metalness: 0.7, roughness: 0.5 });
  }
  if (opts.color && finish !== 'PAINT' && finish !== 'PAINT_G') m.color.set(opts.color);
  m.userData.finish = finish; m.side = THREE.FrontSide; cache.set(key, m); return m;
}
// 溶接のあとに塗装・めっきをした姿: 部材と同じ仕上げに、ビードの波目だけを残す（リアル表示で使う。現場溶接には使わない）
export function weldCoatMaterial(finish) {
  const key = 'weldcoat|' + finish; if (cache.has(key)) return cache.get(key); const b = finishMaterial(finish); const m = b.clone(); m.onBeforeCompile = b.onBeforeCompile; m.customProgramCacheKey = b.customProgramCacheKey;
  m.map = null; m.roughnessMap = null; m.bumpMap = null; if (!/^PAINT/.test(finish)) m.color.set(FINISH_COLORS[finish] || 0xb0b4b8).multiplyScalar(0.82); m.roughness = Math.min(1, b.roughnessMap ? b.roughness * 0.62 : b.roughness); m.normalMap = weldNormalMap(); m.normalScale = new THREE.Vector2(0.75, 0.75); m.userData = { finish, coat: true }; cache.set(key, m); return m;
}
// リアル表示の床: 金ごて仕上げのコンクリート。模様は床の座標から計算する（写真の貼り付けではないので、繰り返しの継ぎ目がなく、寄ってもぼけない。通信もしない）。
//   外側は背景に溶けていく（uniforms.fadeC = 中心、fadeR = 溶け始め・溶け終わりの半径 mm）
export function floorMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xb3b7bb, metalness: 0, roughness: 0.72, transparent: true, envMapIntensity: 0.75 }); const u = m.userData.uniforms = { fadeC: { value: new THREE.Vector2(0, 0) }, fadeR: { value: new THREE.Vector2(6000, 16000) } };
  m.onBeforeCompile = sh => { sh.uniforms.fadeC = u.fadeC; sh.uniforms.fadeR = u.fadeR;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vFloorP;\nvoid main() {').replace('#include <begin_vertex>', '#include <begin_vertex>\n vFloorP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vFloorP; uniform vec2 fadeC; uniform vec2 fadeR;
float fh_(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 43.7585); }
float fn_(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(fh_(i), fh_(i+vec2(1,0)), f.x), mix(fh_(i+vec2(0,1)), fh_(i+vec2(1,1)), f.x), f.y); }
float fb_(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * fn_(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.0; a *= 0.5; } return s / 0.9375; }
void main() {`)
      .replace('#include <map_fragment>', `#include <map_fragment>
 float fpx_ = max(length(dFdx(vFloorP.xz)), length(dFdy(vFloorP.xz))); /* 1 画素が何 mm か。細かい模様は、画素より細かくなる前に消す（ちらつき防止） */
 vec2 fq_ = vFloorP.xz; float fcl_ = fb_(fq_ * 0.0007 + 3.0), fmd_ = fb_(fq_ * 0.0045 + 11.0 + fcl_ * 1.5); float fgr_ = (fn_(fq_ * 0.35) - 0.5) * (1.0 - smoothstep(0.8, 2.6, fpx_));
 diffuseColor.rgb *= 0.985 + (fcl_ - 0.5) * 0.16 + (fmd_ - 0.5) * 0.13 * (1.0 - smoothstep(60.0, 200.0, fpx_)) + fgr_ * 0.05;
 diffuseColor.a *= 1.0 - smoothstep(fadeR.x, fadeR.y, distance(vFloorP.xz, fadeC));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + (fcl_ - 0.5) * 0.3 + (fmd_ - 0.5) * 0.18, 0.3, 1.0);'); };
  m.customProgramCacheKey = () => 'floor1'; return m;
}
export function clearMaterialCache() { cache.clear(); dsCache.clear(); }
// 両面描画の材質（回転体など）。仕上げごとに 1 つだけ作って使い回す（以前は部品ごとに複製していた）
const dsCache = new Map();
export function doubleSided(finish) { let m = dsCache.get(finish); if (!m) { m = finishMaterial(finish).clone(); m.side = THREE.DoubleSide; m.userData = { ...m.userData, finish }; dsCache.set(finish, m); } return m; }
export const FINISH_KEYS = ['HDZ', 'HDZ35', 'HDZ55', 'EZ', 'SUS304', 'ZAM', 'PAINT', 'PAINT_G', 'BLACK', 'PVC', 'RUBBER', 'BOLT', 'THREAD', 'WELD', 'CONCRETE', 'PIPE', 'RESIN', 'RESIN_GRAY', 'URETHANE', 'WIRE', 'ALUMI', 'CAST'];
