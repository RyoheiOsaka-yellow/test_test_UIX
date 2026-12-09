// 表面仕上げマテリアル（プロシージャルテクスチャ）— 溶融亜鉛めっきのスパングル、SUSヘアライン、電気亜鉛、サビ止め、黒皮、塩ビ、ゴム
import * as THREE from 'three';

const cache = new Map();
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }
function canvas(n) { const c = document.createElement('canvas'); c.width = c.height = n; return c; }
function tex(c, repeat = 1) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 8; return t; }

// 溶融亜鉛めっき: スパングル（花模様結晶）— Voronoi 風セル + 明度差 + 粗さマップ
function spangle(size = 512, seed = 7) {
  const r = rng(seed); const c = canvas(size); const g = c.getContext('2d');
  const rc = canvas(size); const rg = rc.getContext('2d');
  const pts = []; for (let i = 0; i < 140; i++) pts.push([r() * size, r() * size, r(), r() * Math.PI * 2]);
  const img = g.createImageData(size, size), rimg = rg.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let best = 1e18, bi = 0, second = 1e18;
    for (let i = 0; i < pts.length; i++) {
      const dx = Math.abs(x - pts[i][0]), dy = Math.abs(y - pts[i][1]);
      const ddx = Math.min(dx, size - dx), ddy = Math.min(dy, size - dy);
      const d = ddx * ddx + ddy * ddy;
      if (d < best) { second = best; best = d; bi = i; } else if (d < second) second = d;
    }
    const edge = Math.min(1, (Math.sqrt(second) - Math.sqrt(best)) / 3.5); // セル境界で僅かに暗く
    const cell = pts[bi][2]; // セルごとの明度（結晶方位差）
    const fern = 0.5 + 0.5 * Math.sin((x * Math.cos(pts[bi][3]) + y * Math.sin(pts[bi][3])) * 0.35 + cell * 9); // 羽状模様
    const base = 200 + (cell - 0.5) * 22 + fern * 3 - (1 - edge) * 9 + (r() - 0.5) * 4;
    const i4 = (y * size + x) * 4; img.data[i4] = base; img.data[i4 + 1] = base + 2; img.data[i4 + 2] = base + 6; img.data[i4 + 3] = 255;
    const ro = 118 + (0.5 - cell) * 40 + (1 - edge) * 22 + fern * 8; rimg.data[i4] = rimg.data[i4 + 1] = rimg.data[i4 + 2] = ro; rimg.data[i4 + 3] = 255;
  }
  g.putImageData(img, 0, 0); rg.putImageData(rimg, 0, 0);
  const map = tex(c, 1); map.colorSpace = THREE.SRGBColorSpace; return { map, roughnessMap: tex(rc, 1), normalMap: normalFromHeight(rc, 0.9) };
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
// 溶接ビードの波紋（リップル）法線マップ
export function weldNormalMap(size = 256) {
  const key = 'weldN'; if (cache.has(key)) return cache.get(key);
  const c = canvas(size); const g = c.getContext('2d'); const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size; // u: along bead, v: across
    const arc = Math.sin((u * 14 + Math.pow(Math.abs(v - 0.5) * 2, 1.4) * 1.6) * Math.PI * 2); // うろこ状の円弧
    const nx = arc * 0.7 * (0.4 + 0.6 * (1 - Math.abs(v - 0.5) * 2)); const ny = Math.cos((u * 14) * Math.PI * 2) * 0.25;
    const i = (y * size + x) * 4; img.data[i] = 128 + nx * 90; img.data[i + 1] = 128 + ny * 90; img.data[i + 2] = 230; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0); const t = tex(c, 1); cache.set(key, t); return t;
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
export const FINISH_COLORS = { HDZ: 0xb9bdc2, HDZ35: 0xb9bdc2, HDZ55: 0xb5b9be, EZ: 0xc6cad0, SUS304: 0xd2d5d9, ZAM: 0xc0c4c8, PAINT: 0x8c3b2b, PAINT_G: 0x8b9197, BLACK: 0x3d3f42, PVC: 0x9ea3a8, RUBBER: 0x222426, ZINC_PAINT: 0xa9adb1, BOLT: 0xb4b8bd, WELD: 0x6f7378, CONCRETE: 0xa8a39a, GLASS: 0x9ec8e0 };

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
    case 'HDZ': case 'HDZ35': case 'HDZ45': case 'HDZ55': { const t = spangle(512, 7 + (finish.length)); m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: t.map, roughnessMap: t.roughnessMap, normalMap: t.normalMap, normalScale: new THREE.Vector2(0.18, 0.18), metalness: 0.72, roughness: 0.5, envMapIntensity: 1.15, clearcoat: 0.05, clearcoatRoughness: 0.5 }); addGrunge(m, 0.10); break; }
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
    case 'WELD': { m = new THREE.MeshStandardMaterial({ color: 0x8a8e94, metalness: 0.72, roughness: 0.52, vertexColors: true, normalMap: weldNormalMap(), normalScale: new THREE.Vector2(1.2, 1.2) }); break; }
    case 'CONCRETE': { const t = noise(256, [168, 164, 156], 22, 21); m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: t.map, metalness: 0, roughness: 0.95 }); upgradeMaterial(m, 'concrete_floor_02', { repeat: 20, normalScale: 0.7, useAlbedo: true }); break; }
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
export function clearMaterialCache() { cache.clear(); dsCache.clear(); }
// 両面描画の材質（回転体など）。仕上げごとに 1 つだけ作って使い回す（以前は部品ごとに複製していた）
const dsCache = new Map();
export function doubleSided(finish) { let m = dsCache.get(finish); if (!m) { m = finishMaterial(finish).clone(); m.side = THREE.DoubleSide; m.userData = { ...m.userData, finish }; dsCache.set(finish, m); } return m; }
export const FINISH_KEYS = ['HDZ', 'HDZ35', 'HDZ55', 'EZ', 'SUS304', 'ZAM', 'PAINT', 'PAINT_G', 'BLACK', 'PVC', 'RUBBER', 'BOLT', 'THREAD', 'WELD', 'CONCRETE', 'PIPE', 'RESIN', 'RESIN_GRAY', 'URETHANE', 'WIRE', 'ALUMI', 'CAST'];
