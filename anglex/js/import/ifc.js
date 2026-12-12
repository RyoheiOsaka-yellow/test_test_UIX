// IFC 読込: web-ifc（WASM）でジオメトリ＋プロパティ抽出。IfcMember / IfcPlate / IfcBeam / IfcColumn / IfcPipeSegment / IfcMechanicalFastener をサポート部材候補に
import * as THREE from 'three';
let ifcApi = null;
const WEBIFC_WASM = 'https://cdn.jsdelivr.net/npm/web-ifc@0.0.66/web-ifc.wasm'; /* オフライン版ではこの URL が同梱データに置き換わる */
const WEBIFC_JS = 'https://cdn.jsdelivr.net/npm/web-ifc@0.0.66/web-ifc-api.js';
// オフライン版では URL が data: に置き換わる。数 MB の data: URL を直接 import / WASM 読込に渡すとブラウザが落ちることがあるため、Blob URL に移してから使う
async function blobUrl(url, type) { if (!url.startsWith('data:')) return url; const buf = await (await fetch(url)).arrayBuffer(); return URL.createObjectURL(new Blob([buf], { type })); }
export async function loadWebIfc() { if (ifcApi) return ifcApi; const jsUrl = await blobUrl(WEBIFC_JS, 'text/javascript'), wasmUrl = await blobUrl(WEBIFC_WASM, 'application/wasm'); const mod = await import(/* @vite-ignore */ jsUrl); const api = new mod.IfcAPI(); await api.Init(() => wasmUrl, true); ifcApi = { api, mod }; return ifcApi; }
export async function parseIFC(arrayBuffer, { onProgress = null } = {}) {
  const { api, mod } = await loadWebIfc(); const modelID = api.OpenModel(new Uint8Array(arrayBuffer), { COORDINATE_TO_ORIGIN: true });
  const group = new THREE.Group(); group.name = 'IFC'; const elements = []; const matCache = new Map();
  api.StreamAllMeshes(modelID, mesh => {
    const expressID = mesh.expressID; const placed = mesh.geometries; const sub = new THREE.Group(); sub.userData.expressID = expressID;
    for (let i = 0; i < placed.size(); i++) { const pg = placed.get(i); const geom = api.GetGeometry(modelID, pg.geometryExpressID); const verts = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize()); const idx = api.GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize());
      const g = new THREE.BufferGeometry(); const pos = new Float32Array(verts.length / 2), nor = new Float32Array(verts.length / 2); for (let k = 0; k < verts.length; k += 6) { pos.set([verts[k], verts[k + 1], verts[k + 2]], k / 2); nor.set([verts[k + 3], verts[k + 4], verts[k + 5]], k / 2); } g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
      const c = pg.color; const key = [c.x, c.y, c.z, c.w].map(v => Math.round(v * 100)).join(','); if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color: new THREE.Color(c.x, c.y, c.z), transparent: c.w < 1, opacity: c.w, roughness: 0.7, metalness: 0.2 })); const m = new THREE.Mesh(g, matCache.get(key)); const M = new THREE.Matrix4().fromArray(pg.flatTransformation); m.applyMatrix4(M); m.castShadow = m.receiveShadow = true; sub.add(m); geom.delete(); }
    sub.scale.setScalar(1000); // m → mm
    group.add(sub);
  });
  // 要素属性
  const typeNames = {}; for (const [k, v] of Object.entries(mod)) if (typeof v === 'number' && /^IFC[A-Z]+$/.test(k)) typeNames[v] = k;
  const supportTypes = ['IFCMEMBER', 'IFCPLATE', 'IFCBEAM', 'IFCCOLUMN', 'IFCPIPESEGMENT', 'IFCMECHANICALFASTENER', 'IFCDISCRETEACCESSORY', 'IFCELEMENTASSEMBLY', 'IFCBUILDINGELEMENTPROXY', 'IFCFLOWSEGMENT'];
  // 長さの単位（ファイルの数値 → mm）。断面定義の寸法を読むのに使う
  let unit = 1000; try { const si = api.GetLineIDsWithType(modelID, mod.IFCSIUNIT); for (let i = 0; i < si.size(); i++) { const u = api.GetLine(modelID, si.get(i)); if (u.UnitType?.value === 'LENGTHUNIT') { unit = { MILLI: 1, CENTI: 10, DECI: 100 }[u.Prefix?.value] || 1000; } } const cb = mod.IFCCONVERSIONBASEDUNIT ? api.GetLineIDsWithType(modelID, mod.IFCCONVERSIONBASEDUNIT) : null; for (let i = 0; cb && i < cb.size(); i++) { const u = api.GetLine(modelID, cb.get(i)); if (u.UnitType?.value === 'LENGTHUNIT') { const nm = String(u.Name?.value || '').toUpperCase(); if (/INCH/.test(nm)) unit = 25.4; else if (/FOOT|FEET/.test(nm)) unit = 304.8; } } } catch { }
  // 断面定義（IfcIShapeProfileDef など）の数値。表示用の三角形より正確なので、立体から部材へ変換するときの照合に使う
  const profileOf = line => { try { const rep = line.Representation?.value; if (!rep) return null; const pds = api.GetLine(modelID, rep); for (const rr of pds.Representations || []) { const sr = api.GetLine(modelID, rr.value); for (const it of sr.Items || []) { let item = api.GetLine(modelID, it.value); for (let guard = 0; item && guard < 8; guard++) { const tn = typeNames[item.type] || ''; if (tn === 'IFCEXTRUDEDAREASOLID') { const pr = api.GetLine(modelID, item.SweptArea.value); const dims = {}; for (const [k, v] of Object.entries(pr)) if (v && typeof v.value === 'number' && k !== 'Position') dims[k] = Math.round(v.value * unit * 1000) / 1000; return { type: typeNames[pr.type] || '', name: pr.ProfileName?.value || '', depth: (item.Depth?.value || 0) * unit, dims }; } if (/BOOLEAN/.test(tn) && item.FirstOperand) item = api.GetLine(modelID, item.FirstOperand.value); else if (tn === 'IFCMAPPEDITEM') { const map = api.GetLine(modelID, item.MappingSource.value); const mr = api.GetLine(modelID, map.MappedRepresentation.value); item = mr.Items?.[0] ? api.GetLine(modelID, mr.Items[0].value) : null; } else break; } } } } catch { } return null; };
  const relIdx = relIndex(api, modelID);
  for (const tn of supportTypes) { const code = mod[tn]; if (!code) continue; const ids = api.GetLineIDsWithType(modelID, code); for (let i = 0; i < ids.size(); i++) { const id = ids.get(i); try { const line = api.GetLine(modelID, id); const props = await propsOf(api, modelID, id, relIdx); elements.push({ expressID: id, ifcType: tn, name: line.Name?.value || '', objectType: line.ObjectType?.value || '', tag: line.Tag?.value || '', props, profile: profileOf(line) }); } catch (e) { } } }
  const project = (() => { try { const ids = api.GetLineIDsWithType(modelID, mod.IFCPROJECT); return ids.size() ? api.GetLine(modelID, ids.get(0)).Name?.value : null; } catch { return null; } })();
  api.CloseModel(modelID);
  return { group, elements, project, typeNames, unit };
}
// 要素 → プロパティセットの対応表を 1 回だけ作る（以前は要素ごとに全部の関係を読み直していて、要素数 × 関係数の時間がかかり、大きい IFC で止まって見えた）
function relIndex(api, modelID) { const map = new Map(); try { const rels = api.GetLineIDsWithType(modelID, 160246688 /* IFCRELDEFINESBYPROPERTIES */); for (let i = 0; i < rels.size(); i++) { try { const rel = api.GetLine(modelID, rels.get(i)); const def = rel.RelatingPropertyDefinition?.value; if (def == null) continue; for (const o of [].concat(rel.RelatedObjects || [])) { if (o?.value == null) continue; let a = map.get(o.value); if (!a) map.set(o.value, a = []); a.push(def); } } catch (e) { } } } catch (e) { } return map; }
async function propsOf(api, modelID, id, idx = null) { const out = {}; try { for (const def of (idx || relIndex(api, modelID)).get(id) || []) { try { const pset = api.GetLine(modelID, def); if (!pset.HasProperties) continue; for (const h of pset.HasProperties) { const pr = api.GetLine(modelID, h.value); if (pr.Name && pr.NominalValue) out[pr.Name.value] = pr.NominalValue.value; } } catch (e) { } } } catch (e) { } return out; }
