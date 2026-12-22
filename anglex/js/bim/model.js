// BIM モデル: ファミリ → タイプ → インスタンス（Revit 流）。レベル・通り芯・接合・ビュー・集計を保持。Undo/Redo・シリアライズ対応
import { FAMILIES, familyById } from './families.js';
import { applyFab, parseFab, parseBent } from './fab.js';
import { applyJointOps } from './jointprep.js';
import { parsePartEdits, applyHoleEdits, applyLenEdits, fabForParts } from './workinst.js';
import { resolveParams } from './params.js';
import { evaluateJoint } from './joints.js';
import { parseExtraHoles, parseExtraCuts } from './review.js';
import { mergeCuts } from '../geo/profiles.js';
import { hasPartFields, remapPartFields, PART_FIELDS } from './partmap.js';

// ---- 金具 1 台の部品。3D・集計・見積はどれもここを通す（同じ形・同じ数になる）----
// 接合の計算結果。画面では j.eval に入っている。無いとき（画面なしの計算）はその場で求める
export function jointEval(model, j) { if (j.eval) return j.eval; try { return evaluateJoint(model, j); } catch { return { parts: [], holes: [] }; } }
export function evaluateJoints(model) { for (const j of model.joints || []) { try { const r = evaluateJoint(model, j); j.eval = r; j.warning = r.warning || null; } catch (e) { j.eval = { parts: [], holes: [] }; j.warning = e.message; } } }
// 接合（ボルト）がこの金具にあける穴
export function jointHolesOf(model, inst) { const out = []; for (const j of model.joints || []) { if (j.a !== inst.id && j.b !== inst.id) continue; for (const hh of (jointEval(model, j).holes || [])) if (hh.instId === inst.id) out.push({ partIndex: hh.partIndex, hole: hh.hole, id: j.id }); } return out; }
// 接合の部品（溶接・接合ボルト）。金具には属さないので、別の行にする
export function jointPartsOf(model) { const out = []; for (const j of model.joints || []) for (const pt of (jointEval(model, j).parts || [])) out.push({ ...pt, jointId: j.id, mark: j.label || '接合' }); return out; }
// 順番: ファミリの部品 → 接合の穴 → 追加の穴 → 追加の斜め切り → 元の穴・長さの修正 → 足した加工 → つなぎ目の処理
// override: 一時的に替える値（partEdits・jointOps を渡すと、その値で作る）。bent: 曲げの見た目（3D 用）も付ける
export function partsOfInstance(model, inst, { override = null, bent = false } = {}) {
  const fam = model.familyOf(inst); const p = override ? resolveParams(fam.params, { ...model.getType(inst.typeId).params, ...inst.params, ...override }) : model.resolved(inst);
  const parts = fam.parts(p, { inst, model }).map(x => ({ ...x, holes: x.holes ? [...x.holes] : x.holes }));
  for (const jh of jointHolesOf(model, inst)) { const pt = parts[jh.partIndex]; if (pt && pt.holes) pt.holes.push({ ...jh.hole, id: jh.id }); }
  if (inst.params?.extraHoles) for (const { partIndex, hole } of parseExtraHoles(inst.params.extraHoles)) { const pt = parts[partIndex]; if (pt && !pt.ref && ['member', 'plate'].includes(pt.kind)) (pt.holes ||= []).push(hole); }
  if (inst.params?.extraCuts) for (const { partIndex, cuts } of parseExtraCuts(inst.params.extraCuts)) { const pt = parts[partIndex]; if (pt && !pt.ref && pt.kind === 'member') pt.cuts = mergeCuts(pt.cuts, cuts); }
  const pe = override && 'partEdits' in override ? parsePartEdits(override.partEdits || '[]') : inst.params?.partEdits ? parsePartEdits(inst) : null;
  if (pe?.length) { try { applyHoleEdits(parts, pe); applyLenEdits(parts, pe); } catch (e) { console.warn('partEdits', e); } }
  if (inst.params?.fab) { try { applyFab(parts, fabForParts(parts, parseFab(inst)), bent ? { bent: parseBent(inst) } : undefined); } catch (e) { console.warn('fab', e); } }
  const jo = override && 'jointOps' in override ? override.jointOps : inst.params?.jointOps; if (jo) { try { applyJointOps(parts, jo); } catch (e) { console.warn('jointOps', e); } }
  return parts;
}
// 同じ形の金具をまとめる鍵のうち、金具ごとの指示の分（足した加工・つなぎ目・修正・追加の穴と斜め切り・接合の穴）。id は外す
export function instanceShapeKey(model, inst) { const q = inst.params || {}; const fab = parseFab(inst).map(({ id, ...f }) => f); const pe = q.partEdits ? parsePartEdits(inst).map(({ id, ...e }) => e) : []; const jh = jointHolesOf(model, inst).map(({ id, ...h }) => h);
  return (fab.length ? '|fab:' + JSON.stringify(fab) : '') + (q.jointOps ? '|jo:' + q.jointOps : '') + (pe.length ? '|pe:' + JSON.stringify(pe) : '') + (q.extraHoles ? '|xh:' + q.extraHoles : '') + (q.extraCuts ? '|xc:' + q.extraCuts : '') + (jh.length ? '|jh:' + JSON.stringify(jh) : ''); }

let seq = 0; export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}`;
export class Emitter { constructor() { this.h = {}; } on(e, f) { (this.h[e] ||= []).push(f); return () => this.off(e, f); } off(e, f) { this.h[e] = (this.h[e] || []).filter(x => x !== f); } emit(e, ...a) { for (const f of this.h[e] || []) f(...a); for (const f of this.h['*'] || []) f(e, ...a); } }

export class Model extends Emitter {
  constructor(data) {
    super();
    this.name = 'プロジェクト'; this.units = 'mm';
    this.levels = [{ id: 'L0', name: 'FL（床）', elev: 0 }, { id: 'L1', name: 'サポート天端', elev: 1500 }, { id: 'L2', name: '天井スラブ下', elev: 2800 }];
    this.grids = [{ id: 'X1', axis: 'x', pos: 0, name: 'X1' }, { id: 'Y1', axis: 'z', pos: 0, name: 'Y1' }];
    this.types = []; this.instances = []; this.joints = []; this.refs = []; this.views = []; this.meta = { createdAt: new Date().toISOString() };
    this.undoStack = []; this.redoStack = []; this._silent = false;
    if (data) this.load(data);
  }
  // ---- タイプ ----
  addType(familyId, name, params = {}) { const fam = familyById(familyId); if (!fam) throw new Error('family ' + familyId); const t = { id: uid('T'), familyId, name: name || `${fam.name} ${this.types.filter(x => x.familyId === familyId).length + 1}`, params: { ...params } }; this.types.push(t); this._changed('type:add', t); return t; }
  getType(id) { return this.types.find(t => t.id === id); }
  updateType(id, params) { const t = this.getType(id); if (!t) return; this._snapshot(); const keep = this._partsBefore(this.instances.filter(i => i.typeId === id)); Object.assign(t.params, params); this._partsAfter(keep); this._changed('type:update', t); }
  // 寸法・鋼材を変えると部品の並びが変わることがある。部品の番号で持っている指示（加工・端の条件など）を、同じ部品へ付け直す
  _partsBefore(insts) { const out = []; for (const i of insts) { if (!hasPartFields(i.params)) continue; try { out.push([i, this.familyOf(i).parts(this.resolved(i), { inst: i, model: this })]); } catch { } } return out; }
  _partsAfter(keep, skip = []) { for (const [i, before] of keep) { try { const r = remapPartFields(i.params, before, this.familyOf(i).parts(this.resolved(i), { inst: i, model: this }), { skip }); if (Object.keys(r.patch).length) i.params = { ...i.params, ...r.patch }; if (r.lost || r.back || r.auto) this.emit('parts:remap', i, r); } catch (e) { console.warn('partmap', e); } } }
  renameType(id, name) { const t = this.getType(id); if (t) { t.name = name; this._changed('type:update', t); } }
  duplicateType(id) { const t = this.getType(id); if (!t) return; const n = { ...t, id: uid('T'), name: t.name + ' (コピー)', params: { ...t.params } }; this.types.push(n); this._changed('type:add', n); return n; }
  // ---- インスタンス ----
  addInstance(typeId, { pos = [0, 0, 0], rot = [0, 0, 0], params = {}, mark, level = 'L0', name } = {}) {
    const t = this.getType(typeId); if (!t) throw new Error('type ' + typeId); const fam = familyById(t.familyId); this._snapshot();
    const inst = { id: uid('I'), typeId, pos: [...pos], rot: [...rot], params: { ...params }, mark: mark || this.nextMark(fam.markPrefix || 'M'), level, name: name || null, tags: [], status: 'confirmed', visible: true };
    this.instances.push(inst); this._changed('instance:add', inst); return inst;
  }
  getInstance(id) { return this.instances.find(i => i.id === id); }
  updateInstance(id, patch) { const i = this.getInstance(id); if (!i) return; this._snapshot(); const ks = Object.keys(patch.params || {}); const shape = ks.some(k => k !== 'partPark' && !PART_FIELDS.includes(k)) || (patch.typeId && patch.typeId !== i.typeId); const keep = shape ? this._partsBefore([i]) : []; if (patch.params) { i.params = { ...i.params, ...patch.params }; delete patch.params; } Object.assign(i, patch); this._partsAfter(keep, ks); this._changed('instance:update', i); }
  removeInstance(id) { const i = this.getInstance(id); if (!i) return; this._snapshot(); this.instances = this.instances.filter(x => x.id !== id); this.joints = this.joints.filter(j => j.a !== id && j.b !== id); this._changed('instance:remove', i); }
  duplicateInstance(id, offset = [0, 0, 300]) { const i = this.getInstance(id); if (!i) return; return this.addInstance(i.typeId, { pos: i.pos.map((v, k) => v + offset[k]), rot: i.rot, params: i.params, level: i.level }); }
  nextMark(prefix) { let n = 1; const used = new Set(this.instances.map(i => i.mark)); while (used.has(`${prefix}-${n}`)) n++; return `${prefix}-${n}`; }
  // 解決済みパラメータ（タイプ値 + インスタンス上書き + 式）
  resolved(inst) { const t = this.getType(inst.typeId); const fam = familyById(t.familyId); return resolveParams(fam.params, { ...t.params, ...inst.params }); }
  familyOf(inst) { return familyById(this.getType(inst.typeId).familyId); }
  // ---- 接合 ----
  addJoint(j) { this._snapshot(); const jj = { id: uid('J'), status: 'confirmed', ...j }; this.joints.push(jj); this._changed('joint:add', jj); return jj; }
  updateJoint(id, patch) { const j = this.joints.find(x => x.id === id); if (!j) return; this._snapshot(); Object.assign(j, patch); this._changed('joint:update', j); }
  removeJoint(id) { this._snapshot(); this.joints = this.joints.filter(j => j.id !== id); this._changed('joint:remove', id); }
  // ---- レベル・通り芯 ----
  addLevel(name, elev) { const l = { id: uid('L'), name, elev }; this.levels.push(l); this.levels.sort((a, b) => a.elev - b.elev); this._changed('level:add', l); return l; }
  addGrid(axis, pos, name) { const g = { id: uid('G'), axis, pos, name: name || (axis === 'x' ? 'X' : 'Y') + (this.grids.filter(x => x.axis === axis).length + 1) }; this.grids.push(g); this._changed('grid:add', g); return g; }
  // 参照モデル（IFC/glTF 等の読込ジオメトリ）
  addRef(ref) { const r = { id: uid('R'), visible: true, ...ref }; this.refs.push(r); this._changed('ref:add', r); return r; }
  // ---- Undo ----
  _snapshot() { if (this._silent) return; this.undoStack.push(this.serialize()); if (this.undoStack.length > 60) this.undoStack.shift(); this.redoStack = []; }
  undo() { if (!this.undoStack.length) return false; this.redoStack.push(this.serialize()); this._silent = true; this.load(this.undoStack.pop()); this._silent = false; this.emit('reload'); return true; }
  redo() { if (!this.redoStack.length) return false; this.undoStack.push(this.serialize()); this._silent = true; this.load(this.redoStack.pop()); this._silent = false; this.emit('reload'); return true; }
  _changed(e, o) { this.emit(e, o); this.emit('change', e, o); }
  // ---- 永続化 ----
  serialize() { return JSON.parse(JSON.stringify({ name: this.name, levels: this.levels, grids: this.grids, types: this.types, instances: this.instances, joints: this.joints, refs: this.refs.map(r => ({ ...r, object: undefined })), meta: this.meta })); }
  load(d) { this.name = d.name || this.name; this.levels = d.levels || this.levels; this.grids = d.grids || this.grids; this.types = d.types || []; this.instances = d.instances || []; this.joints = d.joints || []; this.refs = d.refs || []; this.meta = d.meta || this.meta; }
  // ---- 集計用: 全インスタンスの部品展開 ----
  explodeParts(buildFn) { const rows = []; for (const inst of this.instances) { const fam = this.familyOf(inst); const parts = partsOfInstance(this, inst); /* 接合の穴・追加の穴・斜め切り・足した加工・つなぎ目の処理まで入った形（3D・見積と同じ） */ for (const pt of parts) rows.push({ ...pt, instId: inst.id, mark: inst.mark, typeName: this.getType(inst.typeId).name, family: fam.name }); }
    /* 金具どうしの接合（溶接・接合ボルト）も数に入れる。金具には属さないので instId は null */ for (const pt of jointPartsOf(this)) rows.push({ ...pt, instId: null, typeName: '接合', family: '接合' }); return rows; }
}
