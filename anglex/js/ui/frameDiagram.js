// 骨組みの図: 強度計算（立体の骨組み）の結果を、3D に重ねて描く。曲げモーメント図・軸力図・せん断力図・変形図・反力
//   曲げモーメント図は引張側に描く（u 軸まわりの曲げは v 方向、v 軸まわりの曲げは u 方向の帯）。軸力は青 = 引張・赤 = 圧縮
//   荷重は節点にかけているので、節点の間は、曲げは直線・軸力とせん断は一定。変形は節点の変位を結んだ線（倍率つき）
//   図は 3D の描き直しのたびに作り直す（main.js の _drawLevels から app.frame.draw が呼ばれる）
import * as THREE from 'three';
import { h, toast } from './common.js';
import { strengthOf, strengthModel } from './strength.js';

export const FRAME_KINDS = { M: { label: '曲げモーメント', short: 'M', unit: 'kN·m', k: 1e-6, color: 0xd9641e }, N: { label: '軸力', short: 'N', unit: 'kN', k: 1e-3, color: 0x2563eb, neg: 0xc0392b }, Q: { label: 'せん断力', short: 'Q', unit: 'kN', k: 1e-3, color: 0x7c3aed }, D: { label: '変形', short: 'δ', unit: 'mm', k: 1, color: 0x0f766e }, R: { label: '反力', short: 'R', unit: 'kN', k: 1e-3, color: 0x15803d } };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const fmt = (v, kind) => (kind === 'M' ? r3(v) : r2(v)).toLocaleString('ja-JP', { maximumFractionDigits: 3 });

// 1 つの金具の図のデータ（金具の中の座標。値は表示の単位: kN·m・kN・mm）。画面なしでも使える（テスト・計算書）
// 戻り値: { kind, caseKey, caseName, unit, max, at:{ member, pos }, members:[{ idx, name, max, at }], strips:[{ p0, p1, v0, v1, dir, comp, idx }], lines:[{ pts, idx }], base:[[p0, p1]], reactions:[{ pos, F, M, V, H, type }], size }
export function diagramOf(res, kind = 'M', caseKey = 'worst') {
  if (!res || res.empty || res.error || typeof res.frame !== 'function') return null; const fr = res.frame(); const K = FRAME_KINDS[kind]; if (!K) return null;
  const key = caseKey !== 'worst' && fr.cases.some(c => c.key === caseKey && c.live) ? caseKey : fr.worstCase; const r = fr.result(key); if (!r) return null;
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const p of fr.nodes) for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], p[q]); hi[q] = Math.max(hi[q], p[q]); }
  const out = { kind, caseKey: key, caseName: r.case, asked: caseKey, unit: K.unit, max: 0, at: null, members: [], strips: [], lines: [], base: [], reactions: [], size: Math.max(len(sub(hi, lo)), 1), up: fr.up };
  const up = fr.up;
  for (const m of fr.members) {
    const comps = kind === 'M' ? [['Mu', m.ev, 1], ['Mv', m.eu, -1]] : kind === 'Q' ? [['Vu', m.eu, 1], ['Vv', m.ev, 1]] : kind === 'N' ? [['N', Math.abs(dot(m.ev, up)) >= Math.abs(dot(m.eu, up)) ? m.ev : m.eu, 1]] : [];
    let mmax = 0, mat = null; const note = (v, pos) => { if (Math.abs(v) > mmax) { mmax = Math.abs(v); mat = pos; } };
    m.nd.forEach(([i, j], k) => { const ei = m.ei[k]; const f = r.f[ei]; const p0 = fr.nodes[i], p1 = fr.nodes[j]; out.base.push([p0, p1]);
      if (kind === 'D') { const u0 = r.u[i], u1 = r.u[j]; note(len(u0), p0); note(len(u1), p1); out.lines.push({ idx: m.idx, p0, p1, u0, u1 }); return; }
      if (kind === 'R') return;
      for (const [c, dir, sg] of comps) { const v0 = f.i[c] * K.k * sg, v1 = f.j[c] * K.k * sg; if (Math.abs(v0) < 1e-9 && Math.abs(v1) < 1e-9) continue; out.strips.push({ idx: m.idx, comp: c, p0, p1, v0, v1, dir }); }
      const mag = e => kind === 'M' ? Math.hypot(e.Mu, e.Mv) * K.k : kind === 'Q' ? Math.hypot(e.Vu, e.Vv) * K.k : e.N * K.k; note(mag(f.i), p0); note(mag(f.j), p1); });
    const sign = kind === 'N' && mat ? (() => { let s = 0; m.nd.forEach(([i], k) => { const f = r.f[m.ei[k]]; if (Math.abs(f.i.N) * K.k >= mmax - 1e-9) s = Math.sign(f.i.N); if (Math.abs(f.j.N) * K.k >= mmax - 1e-9) s = Math.sign(f.j.N); }); return s || 1; })() : 1;
    if (kind !== 'R') { out.members.push({ idx: m.idx, name: m.name, max: mmax, sign, at: mat, pin: m.pin }); if (mmax > out.max) { out.max = mmax; out.at = { member: m.name, pos: mat, sign }; } }
  }
  if (kind === 'R') fr.supports.forEach((sp, k) => { const R = r.R[k]; const F = R.slice(0, 3).map(v => v * 1e-3), M = R.slice(3).map(v => v * 1e-6); const V = dot(F, up); const Hv = sub(F, mul(up, V)); const mag = len(F); out.reactions.push({ pos: fr.nodes[sp.nd], F, M, V, H: len(Hv), mag, Mmag: len(M), type: sp.type, kind: sp.kind }); if (mag > out.max) { out.max = mag; out.at = { member: `支持点 ${k + 1}`, pos: fr.nodes[sp.nd], sign: 1 }; } });
  return out;
}
export const diagramText = d => !d ? '' : d.kind === 'D' ? `いちばん大きい変位 ${fmt(d.max, 'D')} mm（${d.at?.member || '—'}）` : d.kind === 'R' ? `いちばん大きい反力 ${fmt(d.max, 'R')} kN` : `いちばん大きい${FRAME_KINDS[d.kind].label} ${fmt(d.max, d.kind)} ${d.unit}${d.kind === 'N' ? (d.at?.sign < 0 ? '（圧縮）' : '（引張）') : ''}（${d.at?.member || '—'}）`;

// ---- 3D に描く ----
const CSS = `.fr-bar{position:absolute;left:0;right:0;margin-inline:auto;top:10px;width:max-content;z-index:40;display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;max-width:min(1040px,calc(100% - 130px));padding:7px 10px;background:rgba(255,253,246,.96);border:1px solid #d8d2c0;border-radius:12px;box-shadow:0 6px 22px rgba(0,0,0,.16);font-size:12px;color:#22221d}
.fr-bar.v3{position:fixed;top:64px;z-index:60}.fr-bar b.t{font-size:12.5px}.fr-bar .seg{display:inline-flex;border:1px solid #cfc8b4;border-radius:8px;overflow:hidden}.fr-bar .seg button{border:0;background:#fff;padding:4px 9px;font:inherit;cursor:pointer;border-right:1px solid #e4decb}.fr-bar .seg button:last-child{border-right:0}.fr-bar .seg button.on{background:#22221d;color:#fff}
.fr-bar select{font:inherit;padding:3px 6px;border:1px solid #cfc8b4;border-radius:7px;background:#fff;max-width:230px}.fr-bar input[type=range]{width:90px}.fr-bar .max{flex:1 1 100%;color:#44443c}.fr-bar .max b{color:#22221d}.fr-bar .leg{display:inline-flex;align-items:center;gap:4px;color:#55554c}.fr-bar .leg i{display:inline-block;width:14px;height:8px;border-radius:2px}
.fr-bar .x{border:1px solid #cfc8b4;background:#fff;border-radius:8px;padding:3px 9px;cursor:pointer;font:inherit}
.v-label.fr-lbl{background:rgba(255,255,255,.94);border:1px solid #c9c2ad;border-radius:6px;padding:1px 6px;font-size:11px;font-weight:600;color:#22221d;white-space:nowrap;pointer-events:none}.v-label.fr-lbl.top{background:#22221d;color:#fff;border-color:#22221d}.v-label.fr-lbl.pin{background:#fff7e0;border-color:#e0b84a;color:#7a5500;font-weight:700}`;
let cssDone = false; const css = () => { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.id = 'frameDiagramCss'; s.textContent = CSS; document.head.append(s); };
const disposeGroup = g => { g?.traverse(o => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); };
const lineMat = (color, opacity = 1) => new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false });
const fillMat = (color, opacity = 0.38) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
const segs = (pts, mat) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); const o = new THREE.LineSegments(g, mat); o.renderOrder = 998; return o; };

function instancesOf(app) { const st = app.frame; const M = strengthModel(app); return M.live.filter(r => !st.instId || r.inst.id === st.instId); }
// いまの設定での図のデータ（金具ごと）。テストと帯の表示に使う
export function frameDiagrams(app) { const st = app.frame; if (!st) return []; return instancesOf(app).map(({ inst, res }) => ({ inst, res, d: diagramOf(res, st.kind, st.caseKey) })).filter(x => x.d); }

function draw(app) {
  const st = app.frame; if (!st || !app.showFrame) return; css(); disposeGroup(st.group); st.group = null; st.labels = [];
  // 図が読めるように、確認の旗と溶接の札は、図を出している間だけ隠す（符号の札は残す）
  for (const c of app.viewer.overlayRoot.children) if (c.element && /\b(alert|weld|st-lbl)\b/.test(c.element.className)) c.visible = false;
  const list = frameDiagrams(app); const root = new THREE.Group(); root.name = 'frameDiagram'; root.userData.noAO = true; /* 陰影（AO）の計算から外す。入れると帯が黒く写る */ st.group = root; app.viewer.overlayRoot.add(root); const K = FRAME_KINDS[st.kind];
  const gmax = Math.max(0, ...list.map(x => x.d.max)); st.max = gmax; st.info = list.map(x => ({ mark: x.inst.mark, text: diagramText(x.d), caseName: x.d.caseName, max: x.d.max, pins: x.res.pins?.ends || 0 }));
  for (const { inst, d } of list) { const g = app.groups.get(inst.id); if (!g) continue; g.updateWorldMatrix(true, false); const grp = new THREE.Group(); grp.matrixAutoUpdate = false; grp.matrix.copy(g.matrixWorld); grp.matrixWorldNeedsUpdate = true; root.add(grp);
    const W = p => new THREE.Vector3(...p).applyMatrix4(g.matrixWorld); const unit = d.size * 0.13 * (st.scale || 1) / (gmax || 1);
    grp.add(segs(d.base.map(([a, b]) => [a, b]).flat(), lineMat(0x33332d, 0.55)));
    if (st.kind === 'D') { const k = gmax > 0 ? d.size * 0.07 * (st.scale || 1) / gmax : 0; st.mag = k; grp.add(segs(d.lines.flatMap(l => [add(l.p0, mul(l.u0, k)), add(l.p1, mul(l.u1, k))]), lineMat(K.color, 1))); }
    else if (st.kind === 'R') { const pts = []; for (const r of d.reactions) { if (r.mag < 1e-6) continue; const L = d.size * 0.22 * (st.scale || 1) * r.mag / (gmax || 1); const dir = mul(r.F, 1 / r.mag); const tail = sub(r.pos, mul(dir, L)); let side = [dir[1], -dir[0], 0]; if (len(side) < 0.2) side = [0, dir[2], -dir[1]]; side = mul(side, 1 / len(side)); const hl = Math.min(L * 0.3, d.size * 0.03); pts.push(tail, r.pos, r.pos, add(sub(r.pos, mul(dir, hl)), mul(side, hl * 0.5)), r.pos, sub(sub(r.pos, mul(dir, hl)), mul(side, hl * 0.5)));
        const o = app.viewer.label(`↑ ${fmt(r.V, 'R')} kN${r.H > 0.005 ? ` ／ 水平 ${fmt(r.H, 'R')} kN` : ''}${r.type === 'fixed' && r.Mmag > 0.0005 ? ` ／ M ${fmt(r.Mmag, 'M')} kN·m` : ''}`, W(tail), 'fr-lbl' + (r.mag >= gmax - 1e-9 ? ' top' : '')); o.userData.frame = true; st.labels.push(o); }
      grp.add(segs(pts, lineMat(K.color, 1))); }
    else { const tris = { pos: [], neg: [] }, edge = { pos: [], neg: [] }; for (const s of d.strips) { const a = add(s.p0, mul(s.dir, s.v0 * unit)), b = add(s.p1, mul(s.dir, s.v1 * unit)); const kk = st.kind === 'N' && (s.v0 + s.v1) < 0 ? 'neg' : 'pos'; tris[kk].push(s.p0, a, b, s.p0, b, s.p1); edge[kk].push(a, b, s.p0, a, s.p1, b); }
      for (const kk of ['pos', 'neg']) { if (!tris[kk].length) continue; const col = kk === 'neg' ? K.neg : K.color; const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(tris[kk].flat(), 3)); const mesh = new THREE.Mesh(geo, fillMat(col)); mesh.renderOrder = 997; grp.add(mesh); grp.add(segs(edge[kk], lineMat(col, 0.95))); } }
    // 値の札: 大きいほうから 8 本（いちばん大きい所は黒）。ピンにした端には「ピン」の札
    if (st.kind !== 'R') { const top = d.members.filter(m => m.at && m.max > gmax * 0.02).sort((a, b) => b.max - a.max).slice(0, 8); for (const m of top) { const o = app.viewer.label(`${K.short} ${fmt(m.max, st.kind)} ${d.unit}${st.kind === 'N' ? (m.sign < 0 ? ' 圧縮' : ' 引張') : ''}`, W(m.at), 'fr-lbl' + (m.max >= gmax - 1e-9 ? ' top' : '')); o.userData.frame = true; o.userData.declutter = true; st.labels.push(o); } }
    const fr = strengthOf(app, inst).frame(); for (const m of fr.members) { if (!m.pin[0] && !m.pin[1]) continue; const first = fr.nodes[m.nd[0][0]], last = fr.nodes[m.nd[m.nd.length - 1][1]]; for (const [on, p, q] of [[m.pin[0], first, last], [m.pin[1], last, first]]) { if (!on) continue; const o = app.viewer.label('ピン', W(add(p, mul(sub(q, p), 0.06))), 'fr-lbl pin'); o.userData.frame = true; st.labels.push(o); } }
  }
  renderBar(app); app.viewer.invalidate();
}

function renderBar(app) {
  const st = app.frame; if (!st) return; css(); const v3 = document.body.dataset.ui === 'v3'; const host = v3 ? document.body : app.viewer?.container?.parentElement; if (!host) return;
  if (!st.bar || !st.bar.isConnected) { st.bar = h('div', { class: 'fr-bar' + (v3 ? ' v3' : ''), id: 'frameBar', role: 'toolbar', 'aria-label': '骨組みの図' }); host.append(st.bar); }
  const M = strengthModel(app); const insts = M.live; const cases = new Map(); for (const { res } of insts) { try { for (const c of res.frame().cases) if (c.live) cases.set(c.key, c.name); } catch { } }
  const K = FRAME_KINDS[st.kind]; const redraw = () => app.drawLevels?.();
  const seg = h('div', { class: 'seg', id: 'frKinds' }, Object.entries(FRAME_KINDS).map(([k, v]) => h('button', { class: st.kind === k ? 'on' : '', 'data-kind': k, title: v.label, onClick: () => { st.kind = k; redraw(); } }, `${v.label}`)));
  const selCase = h('select', { id: 'frCase', title: '荷重の組合せ', onChange: e => { st.caseKey = e.target.value; redraw(); } }, h('option', { value: 'worst', selected: st.caseKey === 'worst' }, '決め手の組合せ（金具ごと）'), [...cases].map(([k, n]) => h('option', { value: k, selected: st.caseKey === k }, n)));
  const selInst = insts.length > 1 ? h('select', { id: 'frInst', title: '図を出す金具', onChange: e => { st.instId = e.target.value || null; redraw(); } }, h('option', { value: '', selected: !st.instId }, `すべての金具（${insts.length}）`), insts.map(({ inst }) => h('option', { value: inst.id, selected: st.instId === inst.id }, inst.mark))) : null;
  const rng = h('input', { type: 'range', id: 'frScale', min: 0.3, max: 3, step: 0.1, value: st.scale || 1, title: '図の大きさ', onInput: e => { st.scale = +e.target.value; redraw(); } });
  const leg = st.kind === 'N' ? [h('span', { class: 'leg' }, h('i', { style: { background: '#2563eb' } }), '引張'), h('span', { class: 'leg' }, h('i', { style: { background: '#c0392b' } }), '圧縮')] : st.kind === 'M' ? [h('span', { class: 'leg' }, h('i', { style: { background: '#d9641e' } }), '引張側に描く')] : st.kind === 'D' ? [h('span', { class: 'leg', id: 'frMag' }, `変位を ${st.mag >= 10 ? Math.round(st.mag) : r2(st.mag || 0)} 倍に拡大`)] : [];
  const info = (st.info || []).filter(x => x.max > 0).sort((a, b) => b.max - a.max)[0];
  st.bar.replaceChildren(...[h('b', { class: 't' }, '骨組みの図'), seg, selCase, selInst, h('span', { class: 'leg' }, '大きさ'), rng, ...leg, h('button', { class: 'x', id: 'frClose', title: '図を消して、元の表示に戻す', onClick: () => closeFrameDiagram(app) }, '閉じる'),
    h('div', { class: 'max', id: 'frMax' }, info ? [h('b', {}, `${info.mark}: `), info.text, `　組合せ: ${info.caseName}`, info.pins ? `　ピンの端 ${info.pins} か所` : ''] : 'この組合せでは、描く値がありません')].filter(Boolean));
}

export function openFrameDiagram(app, { instId = null, kind = 'M', caseKey = 'worst', close = false } = {}) {
  const M = strengthModel(app); if (!M.live.length) { toast('図にできる支持金具がありません。形鋼や吊ボルトを使った部材を置いてください', 'warn'); return null; }
  if (close) document.querySelector('.modal.st-modal')?.closest('.modal-back')?.remove();
  if (!app.frame) { const prev = app.viewer.displayStyle; app.frame = { kind, caseKey, scale: 1, instId: instId && M.live.some(r => r.inst.id === instId) && M.live.length > 1 ? instId : null, prevStyle: prev, group: null, labels: [], bar: null, draw: () => draw(app), close: () => closeFrameDiagram(app) }; if (prev !== 'ghost') app.viewer.setDisplayStyle('ghost'); /* 部材を透かして、図が見えるようにする */ }
  else Object.assign(app.frame, { kind, caseKey, instId: instId && M.live.length > 1 ? instId : app.frame.instId });
  app.showFrame = true; if (app.shell && app.shell.step !== 4) { try { app.shell.goStep(4); } catch { } } else if (!app.shell && app.view !== '3d') { try { app.setView('3d'); } catch { } }
  app.drawLevels?.(); return app.frame;
}
export function closeFrameDiagram(app) { const st = app.frame; if (!st) return; app.showFrame = false; disposeGroup(st.group); st.bar?.remove(); app.frame = null; try { if (st.prevStyle && st.prevStyle !== 'ghost' && app.viewer.displayStyle === 'ghost') app.viewer.setDisplayStyle(st.prevStyle); } catch { } app.drawLevels?.(); app.viewer.invalidate(); }
