// 3D メッシュ形式（Revit/Rebro/Tfas 等からのエクスポート）: glTF/GLB, OBJ, STL, FBX, 3DM(未対応→案内)
import * as THREE from 'three';
export async function loadMesh(file) {
  const ext = file.name.split('.').pop().toLowerCase(); const buf = await file.arrayBuffer();
  if (ext === 'glb' || ext === 'gltf') { const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'); const l = new GLTFLoader(); const g = await new Promise((res, rej) => l.parse(buf, '', res, rej)); return finish(g.scene, 'glTF', 1000); }
  if (ext === 'obj') { const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js'); const o = new OBJLoader().parse(new TextDecoder().decode(buf)); return finish(zUp(o), 'OBJ', 1, null, MM_Z); }
  if (ext === 'stl') { const { STLLoader } = await import('three/addons/loaders/STLLoader.js'); const geo = new STLLoader().parse(buf); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x9aa4ae, metalness: 0.5, roughness: 0.6 })); return finish(zUp(m), 'STL', 1, null, MM_Z); }
  if (ext === 'fbx') { const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js'); const o = new FBXLoader().parse(buf, ''); return finish(o, 'FBX', 10); }
  if (ext === 'ply') { const { PLYLoader } = await import('three/addons/loaders/PLYLoader.js'); const geo = new PLYLoader().parse(buf); if (!geo.getAttribute('normal')) geo.computeVertexNormals(); const m = geo.index || geo.getAttribute('normal') ? new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x9aa4ae, metalness: 0.5, roughness: 0.6, vertexColors: !!geo.getAttribute('color') })) : new THREE.Points(geo, new THREE.PointsMaterial({ size: 2 })); return finish(zUp(m), 'PLY', 1, null, MM_Z); }
  if (ext === '3mf') { const { ThreeMFLoader } = await import('three/addons/loaders/3MFLoader.js'); const o = new ThreeMFLoader().parse(buf); return finish(o, '3MF', 1, 1); }
  if (ext === 'dae') { const { ColladaLoader } = await import('three/addons/loaders/ColladaLoader.js'); const c = new ColladaLoader().parse(new TextDecoder().decode(buf), ''); return finish(c.scene, 'Collada', 1000, 1000); }
  if (ext === '3ds') { const { TDSLoader } = await import('three/addons/loaders/TDSLoader.js'); const o = new TDSLoader().parse(buf, ''); return finish(o, '3DS', 1); }
  if (['step', 'stp', 'iges', 'igs', 'brep'].includes(ext)) { const o = await loadCad(buf, ext); return finish(o, ext === 'brep' ? 'BREP' : /^i/.test(ext) ? 'IGES' : 'STEP', 1, 1); }
  throw new Error('未対応の3D形式: ' + ext);
}
// STEP / IGES / BREP: OpenCASCADE（WASM, occt-import-js）で面を三角形へ変換して読む。初回のみ約 8 MB の読込
let occtP = null;
const OCCT_JS = 'https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/occt-import-js.js', OCCT_WASM = 'https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/occt-import-js.wasm';
// LGPL ライブラリの差し替え: 利用者が選んだ occt-import-js.js / .wasm を、同梱のものの代わりに使う（ヘルプ → ライセンス）
let occtOverride = null;
export function setOcctOverride(jsUrl, wasmUrl) { occtOverride = jsUrl && wasmUrl ? { js: jsUrl, wasm: wasmUrl } : null; occtP = null; try { delete globalThis.occtimportjs; } catch { globalThis.occtimportjs = undefined; } }
export const occtSource = () => occtOverride ? '利用者が指定したファイル' : (OCCT_JS.startsWith('data:') ? '同梱（オフライン版）' : 'CDN（jsDelivr）');
function loadOcct() { if (occtP) return occtP; const JS = occtOverride?.js || OCCT_JS, WASM = occtOverride?.wasm || OCCT_WASM; occtP = (async () => { if (!globalThis.occtimportjs) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = JS; s.onload = res; s.onerror = () => rej(new Error('STEP 読込ライブラリを取得できません（ネット接続、またはオフライン版をご利用ください）')); document.head.appendChild(s); }); return globalThis.occtimportjs({ locateFile: () => WASM }); })(); occtP.catch(() => { occtP = null; }); return occtP; }
async function loadCad(buf, ext) { const occt = await loadOcct(); const u8 = new Uint8Array(buf); const r = ext === 'brep' ? occt.ReadBrepFile(u8, null) : /^i/.test(ext) ? occt.ReadIgesFile(u8, null) : occt.ReadStepFile(u8, null); if (!r || !r.success) throw new Error('CAD ファイルを解釈できません（形状が空、または未対応の内容）');
  const meshes = r.meshes.map(m => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(m.attributes.position.array, 3)); if (m.attributes.normal) g.setAttribute('normal', new THREE.Float32BufferAttribute(m.attributes.normal.array, 3)); if (m.index) g.setIndex(Array.from(m.index.array)); if (!m.attributes.normal) g.computeVertexNormals(); const col = m.color ? new THREE.Color(m.color[0], m.color[1], m.color[2]) : new THREE.Color(0x9aa4ae); const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: col, metalness: 0.5, roughness: 0.6 })); o.name = m.name || ''; return o; });
  const build = node => { const g = new THREE.Group(); g.name = node.name || ''; for (const k of node.meshes || []) if (meshes[k]) g.add(meshes[k]); for (const ch of node.children || []) g.add(build(ch)); return g; }; const root = r.root ? build(r.root) : new THREE.Group(); if (!r.root) meshes.forEach(m => root.add(m)); /* CAD は Z 上 → ANGLEX は Y 上 */ root.rotation.x = -Math.PI / 2; const wrap = new THREE.Group(); wrap.add(root); wrap.updateMatrixWorld(true); return wrap; }
// OBJ・STL・PLY は単位も上の向きもファイルに書かれていない。CAD（と ANGLEX 自身の書出し）に合わせて「mm・Z が上」で読む。
// 大きさを勝手に 10 倍にしない（40〜550 mm の金具がそのまま入る）。全体が 10 mm に満たないときだけ m 単位とみなして 1000 倍にし、その旨を note で返す
const MM_Z = { mm: true, zUp: true };
function zUp(o) { o.rotation.x = -Math.PI / 2; const wrap = new THREE.Group(); wrap.add(o); wrap.updateMatrixWorld(true); return wrap; } /* Z 上 → ANGLEX は Y 上: (x, y, z) → (x, z, -y) */
function finish(obj, kind, scaleGuess, fixed = null, { mm = false, zUp: wasZ = false } = {}) { obj.traverse(o => { o.userData = {}; /* 取り込んだモデルの userData（ANGLEX 自身が書いた glTF の extras など）は持ち込まない: 参照モデルを部材と取り違えないため */ if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (!o.material || !o.material.isMeshStandardMaterial) o.material = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, metalness: 0.5, roughness: 0.6 }); } });
  const box = new THREE.Box3().setFromObject(obj); const size = box.getSize(new THREE.Vector3()).length(); // 単位推定: 1〜50 なら m とみなし ×1000
  const scale = fixed != null ? fixed : mm ? (size > 0 && size < 10 ? 1000 : 1) : size > 0 && size < 60 ? 1000 : size < 600 ? 10 : 1; /* 単位が決まっている形式（STEP・IGES・BREP・3MF = mm、Collada = m）は推定しない */ obj.scale.setScalar(scale); const names = []; obj.traverse(o => { if (o.name) names.push(o.name); });
  // note: 単位と向きをどう読んだか（読込の通知に出す）。倍率を掛けたときは、掛ける前の大きさも書く
  const sz = Math.round(size * 100) / 100; const note = [fixed != null ? null : scale === 1 ? (mm ? 'mm のまま読みました' : null) : `全体の大きさが ${sz} しかないので、${scale === 1000 ? 'm' : 'cm'} 単位とみなして ${scale} 倍にしました。大きさが違うときは、mm で書き出し直してください`, wasZ ? 'Z を上として読みました' : null].filter(Boolean).join('。');
  return { object: obj, kind, scale, names, note, rawSize: size, zUp: wasZ, bbox: new THREE.Box3().setFromObject(obj) }; }
