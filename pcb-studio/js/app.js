import { G, LAYERS, snap, padWorld, compBox, boxOverlap, ratsnest, ROLES, netRole, serialize, deserialize, sameSide } from './core.js';
import { PARTS, PART, CATS, alternatives } from './library.js';
import { PRESETS, generateGPU, emptyBoard } from './templates.js';
import { Router } from './router.js';
import { planLayout, anneal, resyncPlan } from './placer.js';
import { draw, toWorld, flipOf } from './render.js';
import { exportKicad, importKicad, kicadProject, packPart, unpackPart } from './kicad.js';
import { planePlan } from './planes.js';
import { electrical } from './electrical.js';
import { coolerCheck, recommend, CEM, LIMIT } from './cooler.js';
import { View3D, heightOf } from './view3d.js';
import { mateCheck } from './mate.js';
import { PAIR, STACK } from './rules.js';
import { vrmParams, vrmSim, spiceNetlist, PDN } from './pdn.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cv = $('cv'), ctx = cv.getContext('2d');

const S = {
  board: null, router: null, view: { x: 0, y: 0, z: 3, flip: 1 }, cw: 0, ch: 0, dpr: 1,
  sel: new Set(), hiNet: null, hiGroup: null, layerVis: [true, true, true, true],
  show: { rats: true, zones: true, flow: !matchMedia('(prefers-reduced-motion: reduce)').matches, pvias: true, far: true, labels: true }, style: 'real', finish: 'black', xray: false, time: 0,
  cool: { on: false, base: 3.2, fin: 28, fans: 3, cut: true, step: false, mem: 2.1, vrm: 2.4, ind: 5.3, backOn: false, back: 3, heat: false, amb: 35, eff: 0.9, memW: 2.7, kPad: 6, pipes: 6, fanPos: 'even', rpm: 1, solid: false, color: 'black', type: 'air', flow: 1.5, flowDir: 'psu' }, coolInfo: null,
  rats: [], zones: [], regions: null, issues: [], ghost: null, wire: null, marquee: null, hoverPad: null,
};
let tool = 'select', dirty = true, liveRoute = true, pinNet = null, pinGroup = null;
let v3 = null, v3on = false, ioKind = 'json';
let redo = [];
// 自動レイアウトの記録（巻き戻し用）と、段階ごとの一時停止
let stageProg = 0;
let rec = null, recPos = 0, replay = false, stepWait = false, stepGo = false, phase = '', curStage = '', userCam = false;
let man = null, resume = null, manT = 0;   // 手配線の途中状態 / 途中の時点からの作り直し
const opts = { regions: true, pack: true, tune: true, step: false, effort: 1, thermal: false };
let undo = [], run = null, playing = false, speed = 1, t0 = 0, elapsed = 0;

// ───────── 基板の入れ替え・再計算 ─────────
// センサー基板どうしの相手：編集した内容を覚えておき、もう一方を開いたときに 3D でつないで見せる
const mates = {}, OTHER = { sensor: 'sensorhead', sensorhead: 'sensor' };
function mateBoard() {
  const k = S.board.meta && OTHER[S.board.meta.kind]; if (!k) return null;
  if (!mates[k]) { const b = generateGPU(PRESETS[k]); new Router(b).routeAllSync(); mates[k] = b; }
  return mates[k];
}
function setBoard(b, route = true) {
  if (S.board && S.board.meta && OTHER[S.board.meta.kind]) mates[S.board.meta.kind] = S.board;
  // 高さの手入力は基板ごとに持つ：いったん既定に戻してから、この基板の値を当てる
  for (const p of PARTS) { p.ht = p.ht0; p.htOk = p.htOk0; p.htUser = false; }
  for (const [id, v] of Object.entries((b.meta && b.meta.heights) || {})) if (PART[id]) { PART[id].ht = v; PART[id].htUser = true; }
  dropRec(); S.board = b; S.sel.clear(); S.hiNet = pinNet = null; S.hiGroup = pinGroup = null; S.ghost = null; S.wire = null;
  S.router = new Router(b); S.router.restoreManual(b.manual);
  man = null; resume = null; document.body.classList.remove('resume', 'mid');
  if (route) S.router.routeAllSync();
  fit(); refreshAll();
}
function refresh() {
  S.rats = S.show.rats ? ratsnest(S.board) : []; renderWireLegend(); S.zones = v3on ? [] : zones(); dirty = true;
  if (v3on) { let t = 0, r = 0; for (const n of S.board.nets.values()) if (n.cls !== 'plane' && n.pins.length > 1) { t++; if (n.route && n.route.segs.length) r++; } v3.pour = t ? r / t : 0; }
}
function refreshAll() { refresh(); renderInspector(); renderStats(); renderNets(); renderLegend(); renderBom(); renderGuide(); if (v3on) { v3.heat = S.cool.on && S.cool.heat && S.coolInfo ? S.coolInfo.heat.T : null; v3.setBoard(S.board, S); v3.setMate(mateBoard()); renderViews(); v3.setCooler(S.cool.on ? S.coolInfo : null); } }
function zones() {
  const b = S.board, out = [];
  const gpu = b.comps.find(c => c.part.family === 'gpu');
  const width = { VCORE: Math.max(8, Math.min(18, (gpu ? gpu.part.val : 300) / 40)), VMEM: 6, '+12V': 6, '+12V_IN': 7, '+1V8': 3.5, '+PEX': 3.5 };
  for (const name of Object.keys(width)) {
    const n = b.nets.get(name); if (!n || n.cls !== 'plane') continue;
    const w = width[name], nodes = [], seen = new Set();
    for (const p of n.pins) {
      const c = p.c; if (seen.has(c)) continue; seen.add(c);
      if (c.part.pads.length > 60) { // 大型 BGA は面で受ける
        const B = compBox(c, -Math.min(w / 2, c.part.w / 4));
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) nodes.push({ x: B.x0 + (B.x1 - B.x0) * i / 2, y: B.y0 + (B.y1 - B.y0) * j / 2 });
      } else { // 2 端子で相手側が別の電源、または電源コネクタ → このレールへの供給元
        const other = c.part.pads.length === 2 ? Object.values(c.padNet).find(x => x !== name) : null;
        nodes.push({ x: c.x, y: c.y, src: (other && other !== 'GND' && !(name === '+12V_IN')) || /^pwrconn/.test(c.part.family) });
      }
    }
    if (nodes.length < 2) continue;
    const edges = [], d = new Float64Array(nodes.length).fill(1e18), from = new Int32Array(nodes.length), inT = new Uint8Array(nodes.length);
    let cur = 0; inT[0] = 1;
    for (let k = 1; k < nodes.length; k++) {
      let bi = -1;
      for (let i = 0; i < nodes.length; i++) {
        if (inT[i]) continue;
        const q = (nodes[i].x - nodes[cur].x) ** 2 + (nodes[i].y - nodes[cur].y) ** 2;
        if (q < d[i]) { d[i] = q; from[i] = cur; }
        if (bi < 0 || d[i] < d[bi]) bi = i;
      }
      inT[bi] = 1; edges.push([from[bi], bi]); cur = bi;
    }
    // 供給元から木をたどって、電流の向き（供給元 → 負荷）を決める
    const adj = nodes.map(() => []), flow = [], vis = new Uint8Array(nodes.length);
    for (const [i, j] of edges) { adj[i].push(j); adj[j].push(i); }
    let q = nodes.map((nd, i) => (nd.src ? i : -1)).filter(i => i >= 0);
    for (const i of q) vis[i] = 1;
    while (q.length) { const nx2 = []; for (const i of q) for (const j of adj[i]) if (!vis[j]) { vis[j] = 1; flow.push([i, j]); nx2.push(j); } q = nx2; }
    out.push({ name, w, nodes, edges, flow });
  }
  return out;
}
function fit() {
  const b = S.board; if (v3on) v3.frameAll();
  S.view.z = Math.max(0.5, Math.min((S.cw - 24) / (b.w + 10), (S.ch - 90) / (b.gridH + 12)));
  S.view.x = b.w / 2 - 1; S.view.y = b.gridH / 2 + 3; dirty = true;
}
function pushUndo(keepRedo) { undo.push(JSON.stringify(serialize(S.board))); if (undo.length > 30) undo.shift(); if (!keepRedo) redo = []; }
function restore(from, to, msg) {
  if (run || blocked()) return;
  const snap2 = from.pop(); if (!snap2) return toast(from === undo ? 'これ以上戻せません' : 'やり直す操作がありません');
  to.push(JSON.stringify(serialize(S.board)));
  const v = { ...S.view };
  setBoard(deserialize(JSON.parse(snap2), PART)); S.view = v; toast(msg);
}
const doUndo = () => restore(undo, redo, '元に戻しました');
const doRedo = () => restore(redo, undo, 'やり直しました');
// 変更を確定：グリッドを作り直し、影響を受けたネットを再配線する
function commit(nets = []) {
  if ((run || resume) && phase !== 'routed') { for (const c of S.board.comps) { c.x = snap(c.x); c.y = snap(c.y); } refresh(); renderInspector(); if (v3on) v3.paint(S, true); return; }   // 配線前の段階では位置だけ反映
  if (!run) dropRec();
  const R = S.router, b = S.board, set = new Set(nets);
  for (const n of set) R.ripNet(n);
  for (const n of R.rebuild()) { R.ripNet(n); set.add(n); }
  const list = [...set].filter(n => b.nets.get(n.name) === n);
  if (liveRoute) {
    for (const _ of R.routeMany(list));
  }
  if (liveRoute && list.length) {
    const fails = list.filter(n => n.route && n.route.fails.length).length;
    toast(`${list.length} 本を再配線${fails ? `（${fails} 本は未完了）` : ''}`);
  }
  refreshAll();
}
const netsOfSel = () => { const s = new Set(); for (const c of S.sel) for (const n of S.board.netsOf(c)) if (n.cls !== 'plane') s.add(n); return s; };

// ───────── ヒットテスト ─────────
const nearSide = () => (v3on ? v3.side() : S.view.flip < 0 ? 'B' : 'T');
function compAt(w, sx, sy) {
  if (v3on && sx != null) { const c = v3.pick(sx, sy); if (c) return c; }
  let best = null, ba = 1e18;
  for (const c of S.board.comps) {
    const near = c.side === nearSide() || c.part.th;
    if (!near && (v3on || !S.show.far)) continue;
    const B = compBox(c, 0.2);
    if (w.x < B.x0 || w.x > B.x1 || w.y < B.y0 || w.y > B.y1) continue;
    const a = c.part.w * c.part.h * (near ? 1 : 1e6);
    if (a < ba) { ba = a; best = c; }
  }
  return best;
}
function padAt(w) {
  for (const c of S.board.comps) {
    if (c.side !== nearSide() && !c.part.th) continue;
    const B = compBox(c, 0.5);
    if (w.x < B.x0 || w.x > B.x1 || w.y < B.y0 || w.y > B.y1) continue;
    for (const pad of c.part.pads) {
      const p = padWorld(c, pad);
      if (Math.abs(w.x - p.x) <= p.w / 2 + 0.15 && Math.abs(w.y - p.y) <= p.h / 2 + 0.15) return { c, pad, p };
    }
  }
  return null;
}
function netAt(w) {
  const hit = padAt(w);
  if (hit) { const nm = hit.c.padNet[hit.pad.n]; return { net: nm ? S.board.nets.get(nm) : null, hit }; }
  const order = (nearSide() === 'B' ? [3, 2, 1, 0] : [0, 1, 2, 3]).filter(l => S.layerVis[l]);
  return { net: S.router.netAt(w.x, w.y, order), hit: null };
}

// ───────── ポインタ操作（2D・3D 共通）─────────
const ptrs = new Map(), cv3 = $('cv3');
let drag = null, pinch = null, lastPaint = 0;
const evPos = e => { const r = cv.parentElement.getBoundingClientRect(); return { sx: e.clientX - r.left, sy: e.clientY - r.top }; };
const toW = (sx, sy) => (v3on ? v3.point(sx, sy) : toWorld(S, sx, sy)) || { x: -9999, y: -9999 };
const editable = () => !run || stepWait;
// 再生位置が途中のあいだは編集できない
function blocked(quiet) {
  if (run || !rec || recPos >= rec.frames.length - 1) return false;
  if (!quiet) toast('再生位置が途中です。シークバーを右端まで進めると編集できます');
  return true;
}
let touchTip = false;
function onDown(e) {
  e.currentTarget.setPointerCapture(e.pointerId);
  const { sx, sy } = evPos(e); ptrs.set(e.pointerId, { sx, sy });
  if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.sx - b.sx, a.sy - b.sy), z: S.view.z, cx: (a.sx + b.sx) / 2, cy: (a.sy + b.sy) / 2 };
    const d = drag; drag = null; if (d && d.kind === 'move' && d.moved) commit(d.nets); return;   // 部品を動かしている途中で 2 本目の指が触れたら、そこで確定する
  }
  if (ptrs.size > 2) return;
  const w = toW(sx, sy), alt = e.button === 1 || e.button === 2;
  const nav = () => { drag = v3on ? { kind: alt || e.shiftKey ? 'pan3' : 'orbit', sx, sy, lx: sx, ly: sy, click: !alt } : { kind: 'pan', sx, sy, vx: S.view.x, vy: S.view.y, click: !alt }; };
  if (alt || !editable() || blocked(true)) { nav(); return; }
  if (S.ghost && e.pointerType === 'touch') { S.ghost.x = snap(w.x); S.ghost.y = snap(w.y); }   // 指では、触れた位置に置く
  if (S.ghost) { placeGhost(e.shiftKey); return; }
  // 指での操作：1 本指は視点の回転、軽く触れると選択。選んだ部品だけ、もう一度触れて動かせる
  if (e.pointerType === 'touch') { const hit = compAt(w, sx, sy); if (tool !== 'select' || !hit || !S.sel.has(hit)) { nav(); drag.touch = true; return; } }
  if (tool === 'wire') { wireClick(w, e.altKey); return; }
  if (tool === 'route') { routeClick(w, e.altKey); return; }
  const c = compAt(w, sx, sy);
  if (c) {
    if (e.shiftKey) { S.sel.has(c) ? S.sel.delete(c) : S.sel.add(c); }
    else if (!S.sel.has(c)) { S.sel.clear(); S.sel.add(c); }
    drag = { kind: 'move', w0: w, orig: new Map([...S.sel].map(k => [k, { x: k.x, y: k.y }])), moved: false };
    renderInspector(); dirty = true; return;
  }
  if (e.shiftKey && !v3on) { drag = { kind: 'marquee', sx, sy }; return; }
  nav();
}
function onMove(e) {
  const { sx, sy } = evPos(e);
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { sx, sy });
  if (pinch && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a.sx - b.sx, a.sy - b.sy);
    if (v3on) { v3.zoom(pinch.d / d); pinch.d = d; } else S.view.z = Math.max(0.5, Math.min(60, pinch.z * d / pinch.d));
    const cx = (a.sx + b.sx) / 2, cy = (a.sy + b.sy) / 2;   // 2 本指でずらすと平行移動
    if (v3on) v3.pan(cx - pinch.cx, cy - pinch.cy); else { S.view.x -= (cx - pinch.cx) / S.view.z / flipOf(S); S.view.y -= (cy - pinch.cy) / S.view.z; } pinch.cx = cx; pinch.cy = cy; userCam = true;
    dirty = true; return;
  }
  const w = toW(sx, sy);
  if (S.ghost) { S.ghost.x = snap(w.x); S.ghost.y = snap(w.y); dirty = true; }
  if (S.wire) { S.wire.to = w; dirty = true; }
  if (man && !drag && performance.now() - manT > 45) { // 手配線の経路プレビュー
    manT = performance.now();
    const path = S.router.manualPath(man.net, man.l, man.ix, man.iy, Math.round(w.x / G), Math.round(w.y / G), 25000), R = S.router;
    S.manPrev = path ? { l: man.l, pts: path.map(k => { const q = k % R.plane; return [(q % R.nx) * G, ((q / R.nx) | 0) * G]; }) } : null; dirty = true;
  }
  if (!drag) { hover(w, sx, sy); return; }
  if (Math.hypot(sx - drag.sx, sy - drag.sy) > (e.pointerType === 'touch' ? 9 : 3)) drag.click = false;
  if (drag.kind === 'orbit' || drag.kind === 'pan3') {
    v3[drag.kind === 'orbit' ? 'orbit' : 'pan'](sx - drag.lx, sy - drag.ly); drag.lx = sx; drag.ly = sy; userCam = true;
  } else if (drag.kind === 'pan') {
    S.view.x = drag.vx - (sx - drag.sx) / S.view.z / flipOf(S); S.view.y = drag.vy - (sy - drag.sy) / S.view.z; dirty = true;
  } else if (drag.kind === 'move') {
    const dx = snap(w.x - drag.w0.x), dy = snap(w.y - drag.w0.y);
    if (!drag.moved && (dx || dy)) { drag.moved = true; pushUndo(); drag.nets = netsOfSel(); for (const n of drag.nets) S.router.ripNet(n); }
    if (drag.moved) {
      for (const [c, o] of drag.orig) { c.x = o.x + dx; c.y = o.y + dy; }
      refresh();
      if (v3on && performance.now() - lastPaint > 140) { v3.paint(S, true); lastPaint = performance.now(); }
    }
  } else if (drag.kind === 'marquee') { S.marquee = { x0: drag.sx, y0: drag.sy, x1: sx, y1: sy }; dirty = true; }
}
function endPtr(e) {
  ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null;
  if (!drag) return;
  const d = drag; drag = null;
  if (d.kind === 'move' && d.moved) commit(d.nets);
  else if (d.kind === 'marquee' && S.marquee) {
    const a = toWorld(S, S.marquee.x0, S.marquee.y0), b = toWorld(S, S.marquee.x1, S.marquee.y1);
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    S.sel.clear();
    for (const c of S.board.comps) if ((c.side === nearSide() || c.part.th) && c.x >= x0 && c.x <= x1 && c.y >= y0 && c.y <= y1) S.sel.add(c);
    S.marquee = null; renderInspector(); dirty = true;
  } else if (d.touch && d.click && editable() && tool !== 'select') { const w = toW(d.sx, d.sy); if (tool === 'wire') wireClick(w, false); else routeClick(w, false); dirty = true;
  } else if (d.touch && d.click && editable() && compAt(toW(d.sx, d.sy), d.sx, d.sy)) {
    const c = compAt(toW(d.sx, d.sy), d.sx, d.sy); S.sel.clear(); S.sel.add(c); if (!touchTip) { touchTip = true; toast('選んだ部品に触れてずらすと、移動できます'); } renderInspector(); dirty = true;
  } else if (d.click && d.kind !== 'move' && editable()) {
    const { net } = netAt(toW(d.sx, d.sy));
    pinNet = net && net.cls !== 'plane' ? net : null; S.hiNet = pinNet;
    if (S.sel.size) { S.sel.clear(); renderInspector(); }
    dirty = true;
  }
}
function onWheel(e) {
  e.preventDefault();
  if (v3on) { v3.zoom(Math.exp(e.deltaY * 0.0012)); userCam = true; return; }
  const { sx, sy } = evPos(e), w = toWorld(S, sx, sy);
  S.view.z = Math.max(0.5, Math.min(60, S.view.z * Math.exp(-e.deltaY * 0.0015)));
  const w2 = toWorld(S, sx, sy);
  S.view.x += (w.x - w2.x) * flipOf(S); S.view.y += w.y - w2.y; dirty = true;
}
for (const el of [cv, cv3]) {
  el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', endPtr); el.addEventListener('pointercancel', endPtr);
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('pointerleave', () => { $('tip').hidden = true; if (!pinNet && S.hiNet) { S.hiNet = null; dirty = true; } });
}

function hover(w, sx, sy) {
  const tip = $('tip');
  if (!editable()) { tip.hidden = true; return; }
  const { net, hit } = netAt(w);
  const hp = (tool === 'wire' || tool === 'route') && hit ? hit.p : null;
  if (hp !== S.hoverPad) { S.hoverPad = hp; dirty = true; }
  const h = net && net.cls !== 'plane' ? net : null;
  const want = h || pinNet;
  if (want !== S.hiNet) { S.hiNet = want; dirty = true; }
  let html = '';
  if (hit) html = `<b>${esc(hit.c.ref)}</b> ピン ${esc(hit.pad.n)}<br>${net ? esc(net.name) : '未接続'}`;
  else if (net) html = `<b>${esc(net.name)}</b>`;
  if (net && net.cls !== 'plane' && net.route) html += `<br>${net.pins.length} ピン・${net.route.len.toFixed(1)} mm・ビア ${net.route.vias.length}${net.route.tuned ? '・等長調整済' : ''}${net.route.manual ? '・手配線' : ''}${net.cls === 'diff' ? '<br>差動ペア' : ''}`;
  else if (net && net.cls === 'plane') html += '<br>電源プレーン（内層ベタ）';
  if (!html || (v3on && !hit)) { const c = compAt(w, sx, sy); if (c) html = `<b>${esc(c.ref)}</b> ${esc(c.part.pn)}<br>${esc(c.part.name)}`; }
  tip.hidden = !html;
  if (html) { tip.innerHTML = html; tip.style.left = Math.min(S.cw - 190, sx + 14) + 'px'; tip.style.top = Math.max(4, sy - 8) + 'px'; }
}

// ───────── 編集操作 ─────────
function rotateSel() {
  if (S.ghost) { S.ghost.rot = (S.ghost.rot + 90) % 360; dirty = true; return; }
  if (!S.sel.size || !editable() || blocked()) return;
  pushUndo(); const nets = netsOfSel(); for (const c of S.sel) c.rot = (c.rot + 90) % 360; commit(nets);
}
function flipSel() {
  if (!S.sel.size || !editable() || blocked()) return;
  pushUndo(); const nets = netsOfSel();
  for (const c of S.sel) if (!c.part.th) c.side = c.side === 'T' ? 'B' : 'T';
  commit(nets);
}
function deleteSel() {
  if (!S.sel.size || run || blocked()) return;
  pushUndo(); const nets = netsOfSel(); for (const n of nets) S.router.ripNet(n);
  for (const c of S.sel) S.board.remove(c);
  S.sel.clear(); commit(nets);
}
function startPlace(part) {
  if (blocked()) return;
  setTool('select'); S.sel.clear();
  setSheet(''); S.ghost = { part, x: snap(S.view.x), y: snap(S.view.y), rot: 0, side: nearSide(), padNet: {} };
  toast(`${part.pn} を配置：基板上をクリック（R で回転、Esc で中止）`); dirty = true; renderInspector();
}
function placeGhost(keep) {
  const g = S.ghost; pushUndo();
  const c = S.board.add(g.part, g.x, g.y, { rot: g.rot, side: g.part.th ? 'T' : g.side, group: 'grp_misc' });
  if (!keep) { S.ghost = null; S.sel.clear(); S.sel.add(c); }
  commit([]);
}
function wireClick(w, alt) {
  const hit = padAt(w), b = S.board;
  if (!hit) { S.wire = null; dirty = true; return; }
  if (alt) { // ピンを切り離す
    const nm = hit.c.padNet[hit.pad.n]; if (!nm) return;
    pushUndo(); const n = b.nets.get(nm); S.router.ripNet(n); b.disconnect(hit.c, hit.pad.n); commit([n]); return;
  }
  if (!S.wire) { S.wire = { c: hit.c, pad: hit.pad.n, from: hit.p, to: w }; dirty = true; return; }
  const A = S.wire; S.wire = null;
  if (A.c === hit.c && A.pad === hit.pad.n) { dirty = true; return; }
  pushUndo();
  const na = A.c.padNet[A.pad], nb = hit.c.padNet[hit.pad.n];
  let target = na || nb || b.newNetName();
  if (na && nb && na !== nb) { // 2 つのネットを統合
    const keep = b.nets.get(na).cls === 'plane' ? na : b.nets.get(nb).cls === 'plane' ? nb : na, gone = keep === na ? nb : na;
    const g = b.nets.get(gone); S.router.ripNet(g);
    for (const p of [...g.pins]) b.connect(p.c, p.p, keep, b.nets.get(keep).cls);
    target = keep;
  }
  const cls = b.nets.has(target) ? b.nets.get(target).cls : 'signal';
  b.connect(A.c, A.pad, target, cls); b.connect(hit.c, hit.pad.n, target, cls);
  commit([b.nets.get(target)]);
}
// ───────── 手配線 ─────────
// パッドから始め、クリックした点まで今の層で経路を引く。1〜4 キーで層を替える（その場にビア）。
const LNAME = ['L1 表層', '内層（横）', '内層（縦）', '裏層'];
function manStatus() { $('status').textContent = man ? `手配線 ${man.net.name}｜${LNAME[man.l]}｜クリックで確定、同じネットのパッドで接続、1〜4 で層替え（ビア）、Backspace で一手戻す、Esc で終了` : '手配線：始点のパッドをクリック。引いた線の上をクリックすると途中から続け、Alt+クリックでその区間を消します。'; }
function afterMan() { refresh(); renderStats(); renderNets(); renderGuide(); if (v3on) v3.paint(S); dirty = true; }
function endMan() { S.man = man = null; S.manPrev = null; dirty = true; if (tool === 'route') manStatus(); }
function routeClick(w, alt) {
  const R = S.router, hit = padAt(w), vis = (nearSide() === 'B' ? [3, 2, 1, 0] : [0, 1, 2, 3]);
  if (!man) {
    const tr = !hit || alt ? R.manualSegAt(w.x, w.y, vis) : null;
    if (alt) { // 手配線の一部を消す
      if (!tr) return toast('Alt+クリックは、手で引いた配線の上で使います（その区間を消します）');
      pushUndo(); dropRec(); tr.net.route.segs.splice(tr.si, 1); R.manualRebuild(tr.net);
      if (!tr.net.route.segs.length && !tr.net.route.vias.length) R.ripNet(tr.net);
      toast(`${tr.net.name} の一部を消しました。線の端やパッドをクリックすると引き直せます`); afterMan(); return;
    }
    if (!hit && tr) { // 引いてある手配線の途中から続ける
      pushUndo(); dropRec();
      S.man = man = { net: tr.net, l: tr.l, ix: Math.round(tr.x / G), iy: Math.round(tr.y / G), steps: [] };
      pinNet = S.hiNet = tr.net; manStatus(); afterMan(); return;
    }
    if (!hit) return toast('始点にするパッド（または手で引いた配線）をクリックしてください');
    const nm = hit.c.padNet[hit.pad.n], net = nm && S.board.nets.get(nm);
    if (!net) return toast('このパッドはどこにもつながっていません。先に「結線」でつないでください');
    if (net.cls === 'plane') return toast('電源・GND は内層プレーンで接続するため、手配線の対象外です');
    pushUndo(); dropRec(); R.manualBegin(net);
    S.man = man = { net, l: hit.p.th ? (nearSide() === 'B' ? 3 : 0) : hit.c.side === 'B' ? 3 : 0, ix: Math.round(hit.p.x / G), iy: Math.round(hit.p.y / G), steps: [] };
    pinNet = S.hiNet = net; manStatus(); afterMan(); return;
  }
  let ix = Math.round(w.x / G), iy = Math.round(w.y / G), endPad = false;
  if (hit && hit.c.padNet[hit.pad.n] === man.net.name) { ix = Math.round(hit.p.x / G); iy = Math.round(hit.p.y / G); endPad = !(ix === man.ix && iy === man.iy); }
  if (ix === man.ix && iy === man.iy) return;
  const path = R.manualPath(man.net, man.l, man.ix, man.iy, ix, iy);
  if (!path) return toast('この層ではそこへ通れません（他の配線・パッドとの間隔が足りません）。1〜4 キーで層を替えられます');
  manStep(); R.manualAdd(man.net, path); man.ix = ix; man.iy = iy; S.manPrev = null;
  if (endPad) { const left = man.net.route.fails.length; toast(left ? `接続しました（このネットは残り ${left} ピン）` : `${man.net.name} を接続しました（${man.net.route.len.toFixed(1)} mm）`); endMan(); }
  afterMan();
}
const manStep = () => man.steps.push({ segs: man.net.route.segs.length, vias: man.net.route.vias.length, ix: man.ix, iy: man.iy, l: man.l });
// 手配線の直前の一手を取り消す
function manBack() {
  if (!man) return;
  const st = man.steps.pop(); if (!st) return toast('これ以上戻せません（Esc で手配線を終了）');
  const r = man.net.route; r.segs.length = st.segs; r.vias.length = st.vias; S.router.manualRebuild(man.net);
  man.ix = st.ix; man.iy = st.iy; man.l = st.l; S.manPrev = null; manStatus(); afterMan();
}
function manLayer(l) {
  if (!man || l === man.l) return;
  manStep();
  if (!S.router.manualVia(man.net, man.ix, man.iy)) { man.steps.pop(); return toast('ここにはビアを打てません（パッドや他のビアが近すぎます）。少し先まで引いてから層を替えてください'); }
  man.l = l; S.manPrev = null; manStatus(); afterMan();
}
function ripPinned() {
  if (!pinNet || !pinNet.route || run || blocked()) return;
  pushUndo(); dropRec(); const n = pinNet; S.router.ripNet(n); endMan(); refreshAll(); toast(`${n.name} の配線を消しました（「自動配線」で引き直せます）`);
}

function swapPart(newPart, all) {
  const b = S.board, base = [...S.sel][0]; if (!base || run || blocked()) return;
  pushUndo();
  const targets = all ? b.comps.filter(c => c.part === base.part) : [...S.sel].filter(c => c.part.family === newPart.family);
  const nets = new Set();
  for (const c of targets) {
    for (const n of b.netsOf(c)) if (n.cls !== 'plane') nets.add(n);
    for (const p of Object.keys(c.padNet)) if (!newPart.padMap[p]) b.disconnect(c, p);
    c.part = newPart;
  }
  commit(nets); toast(`${targets.length} 個を ${newPart.pn} に置換`);
}
function setTool(t) {
  tool = t; S.wire = null; S.hoverPad = null; if (man) endMan(); S.manPrev = null;
  if (t === 'route') manStatus();
  for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === t);
  cv.style.cursor = cv3.style.cursor = t === 'select' ? 'default' : 'crosshair'; dirty = true;
}

// ───────── 自動レイアウトの再生 ─────────
const STAGES = [['scatter', '計画・整列'], ['anneal', '焼きなまし'], ['route', '配線'], ['flip', '裏面確認'], ['top', '表面へ']];
function stage(id, text) {
  for (const el of document.querySelectorAll('#stages li')) {
    const i = STAGES.findIndex(s => s[0] === el.dataset.s), k = STAGES.findIndex(s => s[0] === id);
    el.className = i < k ? 'done' : i === k ? 'on' : '';
  }
  curStage = id;
  if (text != null) $('status').textContent = text;
}
// 段階の合間で止めて、手直しを受け付ける
function* gate(next) {
  if (!opts.step) return;
  stepWait = true; stepGo = false; document.body.classList.add('waiting');
  $('status').textContent = `一時停止中：部品をつかんで手直しできます。「次の段階へ」で ${next} に進みます。`;
  while (!stepGo) yield;
  stepWait = false; document.body.classList.remove('waiting');
}
// rest=true なら、すでに引けている配線は残して未完了のネットだけを引く
function* routeStage(nets, rest) {
  const R = S.router;
  R.tune = opts.tune;
  if (rest) { for (const n of R.rebuild()) R.ripNet(n); nets = [...S.board.nets.values()].filter(n => n.cls !== 'plane' && (!n.route || n.route.fails.length || (!n.route.segs.length && !n.route.vias.length && n.pins.length > 1))); }
  else { R.ripAll(true); for (const n of R.rebuild()) R.ripNet(n); }
  refresh();
  let k = 0;
  for (const ev of R.routeMany(nets || [...S.board.nets.values()])) {
    const what = ev.phase === 'route' ? 'route' : ev.phase === 'ripup' ? '引き剥がし再配線' : ev.phase === 'tune' ? '等長化（ミアンダ挿入）' : '再配線';
    stage('route', `route | ${ev.i}/${ev.total} ${what} ${ev.key || ev.net.name}`);
    stageProg = ev.i / ev.total;
    if (++k % Math.max(1, Math.round(speed)) === 0) { refresh(); yield; if (speed < 1) yield; }
  }
  phase = 'routed'; refresh(); if (v3on) v3.paint(S);
}
function* flipStage() {
  const ease = t => (1 - Math.cos(Math.PI * t)) / 2;
  stage('flip', '基板を裏返して裏面の部品と配線を確認');
  if (v3on) {
    const e0 = v3.el;
    for (let t = 0; t < 1; t += 0.014 * speed) { v3.el = e0 - 2 * Math.abs(e0) * ease(t); v3.dirty = true; stageProg = t; yield; }
    for (let t = 0; t < 1; t += 0.012 * speed) yield;
    stage('top', '表面に戻る');
    for (let t = 0; t < 1; t += 0.014 * speed) { v3.el = e0 - 2 * Math.abs(e0) * (1 - ease(t)); v3.dirty = true; stageProg = t; yield; }
    v3.el = e0; v3.dirty = true; return;
  }
  for (let t = 0; t < 1; t += 0.014 * speed) { S.view.flip = 1 - 2 * ease(t); stageProg = t; dirty = true; yield; }
  S.view.flip = -1; dirty = true;
  for (let t = 0; t < 1; t += 0.012 * speed) yield;
  stage('top', '表面に戻る');
  for (let t = 0; t < 1; t += 0.014 * speed) { S.view.flip = -1 + 2 * ease(t); stageProg = t; dirty = true; yield; }
  S.view.flip = 1; dirty = true;
}
function* annealStage(an) {
  for (let done = false; !done;) {
    let ev = null;
    for (let i = 0; i < Math.max(1, Math.round(speed)); i++) { const r = an.next(); if (r.done) { done = true; break; } ev = r.value; }
    if (ev) {
      stage('anneal', ev.legal ? `legalize: 重なり解消 ${ev.legal} 回目 | overlap ${ev.overlap.toFixed(2)} mm²`
        : `anneal: move ${ev.move}/${ev.total} | T ${ev.T.toFixed(3)} | cost ${Math.round(ev.cost)} | overlap ${ev.overlap.toFixed(2)} mm²`);
      stageProg = ev.move / ev.total;
    }
    refresh(); yield;
  }
}
// 巻き戻した時点から続きを実行する
function* continueRun(info) {
  const b = S.board;
  if (info.st === 'scatter' || info.st === 'anneal') {
    phase = 'place';
    if (info.plan) {
      resyncPlan(info.plan);
      S.regions = [...info.plan.regions].map(([g, r]) => ({ ...r, label: (b.group(g.split('#')[0]) || {}).label || g, color: (b.group(g.split('#')[0]) || {}).color || '#fff' }));
      yield* annealStage(anneal(b, info.seed, 60, info.plan, opts.effort, info.st === 'anneal' ? info.frac : 0));
    }
    yield* gate('配線');
    S.regions = null;
    yield* routeStage();
  } else { phase = 'routed'; yield* routeStage(null, true); }
  yield* gate('裏面確認');
  yield* flipStage();
}
// シークバーで戻した時点を「今の状態」にして、そこから編集・再開できるようにする
function adopt() {
  if (!rec || run || recPos >= rec.frames.length - 1) return;
  const i = recPos, f = rec.frames[i], info = { st: f.st, frac: f.p || 0, plan: rec.plan, seed: rec.seed };
  showFrame(rec.frames.length - 1); pushUndo(); showFrame(i);
  rec = null; replay = false; S.router.log = null; document.body.classList.remove('hasrec', 'mid'); $('seek').disabled = true;
  const R = S.router, placing = info.st === 'scatter' || info.st === 'anneal' || info.st === '';
  for (const c of S.board.comps) { c.x = snap(c.x); c.y = snap(c.y); }
  if (placing) { for (const n of S.board.nets.values()) n.route = null; R.rebuild(); phase = 'place'; }
  else { for (const n of R.rebuild()) R.ripNet(n); for (const n of S.board.nets.values()) if (n.cls !== 'plane' && n.route) R.connectivity(n); phase = 'routed'; }
  resume = info; document.body.classList.add('resume');
  refreshAll();
  $('status').textContent = placing ? 'この時点から作り直し中：部品を動かして「続きを実行」を押すと、ここから焼きなまし → 配線を行います。' : 'この時点から作り直し中：配線は途中までです。手直しして「続きを実行」を押すと、残りを配線します。';
}
function* autoLayout(seed) {
  const b = S.board;
  S.router.ripAll(); S.sel.clear(); S.hiNet = pinNet = null;
  const plan = planLayout(b, seed, opts.pack, opts.regions, opts.thermal), tg = plan.targets;
  if (rec) { rec.plan = plan; rec.seed = seed; }
  S.regions = [...plan.regions].map(([g, r]) => ({ ...r, label: (b.group(g.split('#')[0]) || {}).label || g, color: (b.group(g.split('#')[0]) || {}).color || '#fff' }));
  const from = new Map([...tg.keys()].map(c => [c, { x: c.x, y: c.y }]));
  const pi = plan.info;
  stage('scatter', pi.blocks + pi.facing ? `plan: 電源の流れで領域を割り当て → 相ブロック ${pi.blocks} 個を列に整列${pi.split ? `（うち ${pi.split} 個は GPU の反対側）` : ''}・${pi.facing} ブロックを GPU のボール正面へ・裏面コンデンサ ${pi.grid} 個を格子に (seed ${seed})`
    : `scatter: 各ブロックを、配線が望む位置の周りへ散布 (seed ${seed})`);
  for (let t = 0; t < 1; t += 0.014 * speed) {
    const e = t * t * (3 - 2 * t);
    for (const [c, p] of tg) { const o = from.get(c); c.x = o.x + (p.x - o.x) * e; c.y = o.y + (p.y - o.y) * e; if (t > 0.5) c.rot = p.rot; }
    stageProg = t; refresh(); yield;
  }
  for (const [c, p] of tg) { c.x = p.x; c.y = p.y; c.rot = p.rot; }
  refresh(); for (let t = 0; t < 1; t += 0.03 * speed) yield;
  yield* gate('焼きなまし');
  resyncPlan(plan);
  yield* annealStage(anneal(b, seed, 60, plan, opts.effort));
  yield* gate('配線');
  S.regions = null;
  yield* routeStage();
  yield* gate('裏面確認');
  yield* flipStage();
}
function* routeOnly() { yield* routeStage(); }
function play(gen) {
  if (run || blocked()) return;
  setSheet(''); pushUndo(); S.ghost = null; setTool('select'); dropRec(); startRec(); resume = null; document.body.classList.remove('resume', 'mid'); phase = 'place'; userCam = false; replay = false;
  run = gen; playing = true; elapsed = 0;
  document.body.classList.add('running'); $('btnPause').textContent = '一時停止';
}
function finish(msg) {
  run = null; playing = false; stepWait = false; phase = ''; resume = null; S.regions = null; document.body.classList.remove('running', 'waiting');
  S.view.flip = S.view.flip < 0 ? -1 : 1;
  for (const c of S.board.comps) { c.x = snap(c.x); c.y = snap(c.y); }
  for (const n of S.router.rebuild()) S.router.ripNet(n);
  stage('', msg); for (const el of document.querySelectorAll('#stages li')) el.className = msg.startsWith('完了') ? 'done' : '';
  refreshAll();
  if (rec) { // 記録を閉じて、シークバーで巻き戻せるようにする
    S.router.log = null; recFrame(); rec.applied = rec.log.length / 2; recPos = rec.frames.length - 1;
    const sk = $('seek'); sk.max = recPos; sk.value = recPos; sk.disabled = false; document.body.classList.add('hasrec');
  }
}
function startRec() {
  rec = { comps: S.board.comps.filter(c => !c.fixed), frames: [], log: [], base: new Map([...S.board.nets.values()].map(n => [n, n.route])), applied: 0 };
  S.router.log = rec.log; recPos = 0; $('seek').disabled = true; $('seek').value = 0; $('seek').max = 1000;
}
function dropRec() { if (!rec) return; document.body.classList.remove('mid'); rec = null; replay = false; if (S.router) S.router.log = null; document.body.classList.remove('hasrec'); $('seek').disabled = true; }
function recFrame() {
  const pos = new Float32Array(rec.comps.length * 3);
  rec.comps.forEach((c, i) => { pos[3 * i] = c.x; pos[3 * i + 1] = c.y; pos[3 * i + 2] = c.rot; });
  rec.frames.push({ st: curStage, text: $('status').textContent, pos, log: rec.log.length / 2, el: v3 ? v3.el : 0, flip: S.view.flip, reg: S.regions, t: elapsed, p: stageProg });
}
// 記録した時点の状態を表示する（配置と、その時点までに引かれた配線）
function showFrame(i) {
  const f = rec.frames[i]; recPos = i;
  rec.comps.forEach((c, j) => { c.x = f.pos[3 * j]; c.y = f.pos[3 * j + 1]; c.rot = f.pos[3 * j + 2]; });
  if (f.log < rec.applied) { for (const n of S.board.nets.values()) n.route = rec.base.get(n) || null; rec.applied = 0; }
  for (let k = rec.applied; k < f.log; k++) rec.log[2 * k].route = rec.log[2 * k + 1];
  rec.applied = f.log;
  stage(f.st, f.text); S.regions = f.reg; S.sel.clear();
  if (i === rec.frames.length - 1) for (const el of document.querySelectorAll('#stages li')) el.className = 'done';
  if (v3on) v3.el = f.el; else S.view.flip = f.flip;
  $('seek').value = i; clock(f.t); document.body.classList.toggle('mid', i < rec.frames.length - 1);
  refresh();
  if (v3on && (performance.now() - lastPaint > 90 || i === rec.frames.length - 1)) { v3.paint(S); lastPaint = performance.now(); }
}
function clock(ms) { const s2 = Math.floor(ms / 1000); $('clock').textContent = `${Math.floor(s2 / 60)}:${String(s2 % 60).padStart(2, '0')}`; }

// ───────── 3D 表示・保存読込 ─────────
function toggle3d(quiet) {
  if (!v3) v3 = new View3D(cv3);
  if (!v3.ok) { if (!quiet) toast('3D ライブラリを読み込めませんでした（ネットワークを確認してください）'); return; }
  v3on = !v3on;
  cv3.hidden = !v3on; $('explodeWrap').hidden = !v3on; $('btn3d').setAttribute('aria-pressed', v3on); $('tip').hidden = true; S.sel.clear();
  if (v3on) v3.style = S.style, v3.finish = S.finish, v3.resize(S.cw, S.ch, S.dpr), v3.setLite(!!S.lite), v3.setBack(S.back || 'dark');
  if (!S.board) return;
  renderViews(); refresh(); if (v3on) { v3.setBoard(S.board, S); v3.setMate(mateBoard()); }
  renderInspector();
}
const saveData = () => ({ ...serialize(S.board), custom: [...new Set(S.board.comps.map(c => c.part))].filter(p => p.cat === 'kicad').map(packPart) });
function loadText(text) {
  const t = text.trim();
  if (blocked()) return;
  let b;
  if (t.startsWith('(kicad_pcb')) b = importKicad(t, p => { PART[p.id] = p; });
  else { const d = JSON.parse(t); for (const p of d.custom || []) PART[p.id] = unpackPart(p); b = deserialize(d, PART); }
  pushUndo(); setBoard(b);
  const st = S.router.stats();
  toast(`読み込みました：${b.comps.length} 部品・配線 ${st.routed}/${st.total}`);
  stage('', t.startsWith('(kicad_pcb') ? 'KiCad 基板を取り込み、このツールのグリッドで再配線しました（元の配線は使いません）。' : '読み込みました。');
}
async function saveFile() {
  const kicad = ioKind !== 'json', text = $('ioText').value, msg = $('ioMsg');
  const base = ioKind === 'pro' ? 'gpu-board.kicad_pro' : ioKind === 'spice' ? 'vcore-vrm.cir' : ioKind === 'obj' ? 'gpu-board.obj' : 'gpu-board.kicad_pcb';
  const dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
  if (ioKind === 'report') {
    if (dl) { try { await dl.save({ filename: 'gpu-board-report.html', data: text }); msg.textContent = '保存しました。'; } catch (err) { msg.textContent = err && err.code === 'declined' ? '保存を取り消しました。' : 'この画面では保存できません。「コピー」を使ってください。'; } return; }
    const a2 = document.createElement('a'); a2.href = URL.createObjectURL(new Blob([text], { type: 'text/html' })); a2.download = 'gpu-board-report.html'; document.body.appendChild(a2); a2.click(); a2.remove(); msg.textContent = '保存を開始しました。'; return;
  }
  if (dl) {
    try { await dl.save({ filename: kicad ? base + '.txt' : 'gpu-board.json', data: text }); msg.textContent = kicad ? '保存しました。ファイル名末尾の .txt を外して使ってください。' : '保存しました。'; }
    catch (err) { msg.textContent = err && err.code === 'declined' ? '保存を取り消しました。' : 'この画面では保存できません。「コピー」を使ってください。'; }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = kicad ? base : 'gpu-board.json';
  document.body.appendChild(a); a.click(); a.remove(); msg.textContent = '保存を開始しました。始まらない場合は「コピー」を使ってください。';
}

// ───────── 案の記録と比較 ─────────
function metrics() {
  const b = S.board, st = S.router.stats(), ms = S.router.matchStats(), el = electrical(b), vc = el.find(e => e.name === 'VCORE'), k = S.coolInfo;
  return [
    ['配線長', st.len, 'mm', 0, -1], ['ビア', st.vias, '個', 0, -1], ['未接続', st.fails + st.pFail, '箇所', 0, -1],
    ['等長（±1mm 以内）', ms.groups ? ms.good : null, `/ ${ms.groups} 組`, 0, 1], ['問題', S.issues.length, '件', 0, -1],
    ['差動の長さの差（最大）', S.rules && S.rules.pairs.some(p => p.ok) ? Math.max(...S.rules.pairs.filter(p => p.ok).map(p => p.skew)) : null, 'mm', 2, -1], ['スイッチ節点の損失（最大の相）', S.rules && S.rules.power.some(p => p.pour) ? Math.max(...S.rules.power.filter(p => p.pour).map(p => p.loss)) : null, 'W', 2, -1],
    ['VCORE 電圧降下', vc ? vc.mV : null, 'mV', 1, -1], ['VCORE 損失', vc ? vc.loss : null, 'W', 1, -1],
    ['出力リップル', S.pdn ? S.pdn.ripple * 1e3 : null, 'mV', 1, -1], ['負荷急変の電圧低下', S.pdn ? S.pdn.droop * 1e3 : null, 'mV', 1, -1],
    ['GPU 温度', k ? k.heat.gpu : null, '℃', 0, -1], ['ベースプレート最高', k ? k.heat.tBase : null, '℃', 0, -1], ['DrMOS 温度', k ? k.heat.drmos : null, '℃', 0, -1], ['VRM 発熱密度', k ? k.heat.dens : null, 'W/cm²', 2, -1],
    ['切り欠き', k ? k.cuts.length : null, 'か所', 0, -1], ['部品面の高さ', k ? k.front : null, 'mm', 1, -1],
  ];
}
// 記録した案と今の状態を並べる。better: 1=増えるほど良い、-1=減るほど良い
function compareRows(cls) {
  if (!S.base) return '';
  const now = metrics();
  return now.map(([name, v, unit, dp, better], i) => {
    const a = S.base.rows[i][1]; if (a == null && v == null) return '';
    const f = x => (x == null ? '—' : x.toFixed(dp)), d = a != null && v != null ? v - a : null;
    const tag = d == null || Math.abs(d) < 10 ** -dp / 2 ? '' : `<span class="${(d * better > 0 ? cls.good : cls.bad)}">${d > 0 ? '+' : ''}${d.toFixed(dp)}</span>`;
    return `<tr><th>${name}</th><td class="num">${f(a)}</td><td class="num">${f(v)} ${unit}</td><td class="num">${tag}</td></tr>`;
  }).join('');
}
function renderCompare() {
  $('compare').innerHTML = S.base ? `<table class="elec"><tr><th></th><th>${esc(S.base.label)}</th><th>現在</th><th>差</th></tr>${compareRows({ good: 'pill good', bad: 'pill bad' })}</table><p class="dim">冷却機構をオフにしている案は、温度などの項目が空欄になります。</p>` : '<p class="dim">いまの状態を記録しておくと、設定や配置を変えたあとに数値の差を見比べられます。</p>';
}

// ───────── レポート（1 ページの HTML）─────────
function snapshot(maxW) {   // 基板の画像：3D の現在の見た目と、表面の銅箔
  const out = {};
  try {
    if (v3on && v3.ok) { const cool = v3.cool, was = cool && cool.visible; if (cool) cool.visible = false; v3.fans = was ? [] : v3.fans; v3.render(); out.view = cv3.toDataURL('image/jpeg', 0.85); if (cool) { cool.visible = was; v3.setCooler(S.cool.on ? S.coolInfo : null); } }   // 画像は冷却機構を外した状態で撮る
    const src = v3 && v3.planes ? v3.planes[0].cv : null;
    if (src) { const c = document.createElement('canvas'); c.width = maxW; c.height = Math.round(maxW * src.height / src.width); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); out.top = c.toDataURL('image/jpeg', 0.85); }
  } catch (err) { /* 画像が取れなくても本文は出す */ }
  return out;
}
function buildReport() {
  const b = S.board, st = S.router.stats(), ms = S.router.matchStats(), plan = planePlan(b), el = electrical(b), k = S.coolInfo, img = snapshot(1500);
  const fam = f => b.comps.filter(c => c.part.family === f), gpu = fam('gpu')[0];
  const kind = b.meta && PRESETS[b.meta.kind] && PRESETS[b.meta.kind].kind ? PRESETS[b.meta.kind].label : b.meta && b.meta.kind === 'gpu' ? (PRESETS[$('gPreset').value] || {}).label || 'GPU 基板' : b.meta && b.meta.kind === 'kicad' ? 'KiCad から取り込み' : '基板';
  const row = (a, v) => `<tr><th>${a}</th><td>${v}</td></tr>`, ok = (c, t) => `<span class="${c ? 'ok' : 'ng'}">${t}</span>`;
  const bom = new Map(); for (const c of b.comps) bom.set(c.part, (bom.get(c.part) || 0) + 1);
  const d = new Date(), date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>基板レポート ${esc(kind)}</title>
<style>body{font:14px/1.6 "Hiragino Sans","Noto Sans JP",system-ui,sans-serif;color:#1b1f23;max-width:960px;margin:24px auto;padding:0 20px}h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:26px 0 8px;border-bottom:2px solid #1b1f23;padding-bottom:3px}
table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;padding:4px 10px 4px 0;border-bottom:1px solid #d9dde1;vertical-align:top}th{font-weight:600;white-space:nowrap;color:#4a5560}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:0 28px}.ok{color:#0a7a45;font-weight:600}.ng{color:#b3261e;font-weight:600}.dim{color:#5c6770;font-size:12px}img{max-width:100%;border:1px solid #d9dde1;border-radius:4px;margin:6px 0}img.view{width:100%;aspect-ratio:16/9;object-fit:cover}
.num{font-family:ui-monospace,Menlo,monospace}@media(max-width:640px){.cols{grid-template-columns:1fr}}@media print{body{margin:0}h2{break-after:avoid}}</style></head><body>
<h1>基板レポート：${esc(kind)}</h1><div class="dim">${date}　GPU基板スタジオで作成。数値は概算を含みます（末尾の前提を参照）。</div>
${img.view ? `<img class="view" alt="基板の 3D 表示" src="${img.view}">` : ''}
<h2>構成と結果</h2><div class="cols"><table>
${row('基板', `${b.w} × ${b.h} mm・${plan.copper} 層（信号 4・GND ${plan.gnd}・電源 ${plan.power}）`)}
${row('部品', `${b.comps.length} 点・${bom.size} 品種`)}
${gpu ? row('GPU', `${esc(gpu.part.pn)}（${gpu.part.val} W）`) : ''}
${fam('vram').length ? row('メモリ', `${esc(fam('vram')[0].part.pn)} × ${fam('vram').length} = ${fam('vram').reduce((q, c) => q + c.part.val, 0)} GB`) : ''}
${fam('drmos').length ? row('VRM', `${fam('drmos').filter(c => c.group === 'grp_vcore').length} 相（Vcore）・${esc(fam('drmos')[0].part.pn)}`) : ''}
</table><table>
${row('配線', `${st.routed} / ${st.total} 本 ${ok(st.routed === st.total, st.routed === st.total ? '完了' : '未完了あり')}`)}
${row('配線長 / ビア', `${Math.round(st.len).toLocaleString()} mm / ${st.vias}`)}
${st.pPins ? row('プレーン接続', `${(st.pPins - st.pFail).toLocaleString()} / ${st.pPins.toLocaleString()} ピン ${ok(!st.pFail, st.pFail ? `未接続 ${st.pFail}` : 'すべて接続')}`) : ''}
${ms.groups ? row('等長グループ', `${ms.good} / ${ms.groups} 組が ±1mm 以内${ms.good === ms.groups ? '' : `（最大差 ${ms.worst.toFixed(1)} mm）`}`) : ''}
${row('検査', ok(!S.issues.length, S.issues.length ? `問題 ${S.issues.length} 件` : '問題なし'))}
</table></div>
${S.base ? `<h2>記録した案との比較</h2><table><tr><th></th><th>${esc(S.base.label)}</th><th>現在</th><th>差</th></tr>${compareRows({ good: 'ok', bad: 'ng' })}</table>` : ''}
${S.issues.length ? `<h2>検査で見つかった問題</h2><table>${S.issues.slice(0, 40).map(q => `<tr><td>${esc(q.t)}</td><td class="num">X ${q.x.toFixed(1)} / Y ${q.y.toFixed(1)} mm・${q.side === 'B' ? '裏面' : '表面'}</td></tr>`).join('')}</table>${S.issues.length > 40 ? `<div class="dim">ほか ${S.issues.length - 40} 件</div>` : ''}` : ''}
${el.length ? `<h2>電源経路の概算（2oz プレーン 1 層あたり）</h2><table><tr><th>レール</th><th>電流</th><th>経路（長さ × 幅）</th><th>電圧降下</th><th>損失</th><th>必要なプレーン</th></tr>${el.map(e => `<tr><td>${esc(e.name)}</td><td class="num">${Math.round(e.I)} A</td><td class="num">${e.L.toFixed(0)} × ${e.W.toFixed(0)} mm</td><td class="num">${e.mV.toFixed(1)} mV（${e.pct.toFixed(1)}%）</td><td class="num">${e.loss.toFixed(1)} W</td><td>${Math.max(1, Math.ceil(e.pct / 2))} 層</td></tr>`).join('')}</table>` : ''}
<h2>冷却機構と熱の概算</h2>${k ? `<div class="cols"><table>
${row('ベースプレート下面', S.cool.step ? `全体 ${k.und.base.toFixed(1)}・メモリ ${k.und.mem.toFixed(1)}・VRM ${k.und.vrm.toFixed(1)}・インダクタ ${k.und.ind.toFixed(1)} mm` : `${k.und.base.toFixed(1)} mm（段差なし）`)}
${row('干渉', ok(!k.hits.length, k.hits.length ? `${k.hits.length} 個` : 'なし') + `・切り欠き ${k.cuts.length} か所（面積の ${k.cutPct.toFixed(0)}%）`)}
${row('部品面の高さ', `${k.front.toFixed(1)} mm ＝ ${k.slots} スロット`)}
${row('裏面の張り出し', `${k.rear.toFixed(1)} mm ${ok(k.rear <= CEM.secondary, k.rear <= CEM.secondary ? '規格内' : `規格 ${CEM.secondary} mm を超過`)}`)}
</table><table>
${row('発熱', `合計 ${k.heat.Q.toFixed(0)} W（VRM の損失 ${k.heat.loss.toFixed(0)} W）`)}
${row('ベースプレート', `GPU の真上 ${k.heat.tBase.toFixed(0)}℃・平均 ${k.heat.tAvg.toFixed(0)}℃（ヒートパイプ ${k.heat.pipes} 本）`)}
${[['gpu', 'GPU'], ['vram', 'メモリ'], ['drmos', 'DrMOS'], ['ind', 'インダクタ']].map(([key, name]) => k.heat[key] == null ? '' : row(name, `${k.heat[key].toFixed(0)}℃ ${ok(k.heat[key] <= LIMIT[key], `目安 ${LIMIT[key]}℃`)}`)).join('')}
</table></div><div class="dim">前提：ケース内 ${k.heat.amb}℃、VRM 効率 ${(k.heat.eff * 100).toFixed(0)}%、メモリ ${k.heat.memW} W/枚、サーマルパッド ${k.heat.kPad} W/mK、フィン ${k.fin} mm・ファン ${k.fans} 基。高さが概算のままの部品 ${k.unknown} 種。</div>` : '<div class="dim">冷却機構を表示していないため、この項目は計算していません（右パネルの「冷却機構を重ねて表示」をオンにしてからレポートを作成してください）。</div>'}
${img.top ? `<h2>表面の銅箔とシルク</h2><img alt="表面の銅箔" src="${img.top}">` : ''}
<h2>部品表（BOM）</h2><table><tr><th>数量</th><th>型番</th><th>メーカー・品名</th><th>パッケージ</th><th>高さ</th><th>型番の確認</th></tr>
${[...bom].sort((a, c) => c[1] - a[1]).map(([p, n]) => `<tr><td class="num">${n}</td><td class="num">${esc(p.pn)}</td><td>${esc(p.mfr)}・${esc(p.name)}</td><td>${esc(p.pkg)}</td><td class="num">${heightOf(p).toFixed(2)} mm${p.htUser ? '（手入力）' : p.htOk ? '' : '（概算）'}</td><td>${p.ok ? '出典確認' : '未確認'}</td></tr>`).join('')}</table>
<h2>前提と制約</h2><div class="dim">フットプリントは 0.5mm グリッド向けの概念モデルで、実ピン配置とは異なります。配線はクリアランス 0.2mm・配線幅 0.15mm・ビア 0.45/0.2mm のルールで自動生成したものです。
電源経路は一様に広がる平面電流を仮定した概算、熱は一様な温度のベースプレートと強制空冷のフィンを仮定した概算で、実測と合わせたものではありません。製造用データではありません。</div>
</body></html>`;
}

// ───────── パネル描画 ─────────
function renderLibrary() {
  const q = $('libq').value.trim().toLowerCase();
  let html = '';
  for (const [cat, label] of CATS) {
    const list = PARTS.filter(p => p.cat === cat && !p.old && (!q || `${p.name} ${p.mfr} ${p.pn} ${p.pkg} ${p.spec}`.toLowerCase().includes(q)));
    if (!list.length) continue;
    html += `<details ${q || cat === 'drmos' ? 'open' : ''}><summary>${label}<span class="n">${list.length}</span></summary>`;
    for (const p of list) html += `<div class="part" title="${esc(p.note || '')}">
      <div class="pt"><span class="pn">${esc(p.pn)}</span><span class="badge ${p.ok ? 'ok' : 'un'}">${p.ok ? '出典確認' : '未確認'}</span></div>
      <div class="pd">${esc(p.mfr)}・${esc(p.name)}</div>
      <div class="pd dim">${esc(p.pkg)}・${esc(p.spec)}・高さ ${heightOf(p).toFixed(2)}mm${p.htOk ? '' : '（概算）'}・搭載例: ${esc(p.seen)}</div>
      <button class="mini" data-place="${p.id}">基板に配置</button></div>`;
    html += '</details>';
  }
  $('lib').innerHTML = html || '<p class="dim">該当する部品がありません。</p>';
}
function fillGen() {
  const opt = (fam, sel) => PARTS.filter(p => fam.includes(p.family)).map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.mfr)} ${esc(p.pn)}</option>`).join('');
  const p = PRESETS[$('gPreset').value];
  for (const id of ['gGpu', 'gVram', 'gDrmos', 'gInd', 'gCtl', 'gConn', 'gNVram', 'gVcore', 'gVmem', 'gNConn']) $(id).disabled = p.kind;
  if (p.kind) return;   // センサー基板は部品の選択肢なし（生成後に部品を差し替える）
  $('gGpu').innerHTML = opt(['gpu'], p.gpu); $('gVram').innerHTML = opt(['vram'], p.vram);
  $('gDrmos').innerHTML = opt(['drmos'], p.drmos); $('gInd').innerHTML = opt(['ind'], p.ind);
  $('gCtl').innerHTML = opt(['ctl'], p.ctl); $('gConn').innerHTML = opt(['pwrconn', 'pwrconn8'], p.conn);
  $('gNVram').value = p.nVram; $('gVcore').value = p.vcore; $('gVmem').value = p.vmem; $('gNConn').value = p.nConn;
}
function genFromForm() {
  if (run || blocked()) return;
  setSheet('');
  const p = PRESETS[$('gPreset').value], num = (id, lo, hi) => Math.max(lo, Math.min(hi, parseInt($(id).value, 10) || lo));
  pushUndo();
  if (p.kind) { setBoard(generateGPU(p)); stage('', p.kind === 'sensorhead' ? 'センサー側の基板を生成しました。レンズマウントは 3D 表示にだけ描きます。' : 'センサー基板を生成しました。光学センサーはフレックスケーブルの先（3D 表示）にあります。'); toast(`${S.board.comps.length} 部品の基板を生成・配線しました`); return; }
  setBoard(generateGPU({ ...p, gpu: $('gGpu').value, vram: $('gVram').value, drmos: $('gDrmos').value, ind: $('gInd').value, ctl: $('gCtl').value, conn: $('gConn').value,
    nVram: num('gNVram', 1, 18), vcore: num('gVcore', 2, 24), vmem: num('gVmem', 1, 8), nConn: num('gNConn', 1, 3) }));
  stage('', '生成しました。部品をドラッグすると配線が追従します。'); toast(`${S.board.comps.length} 部品の基板を生成・配線しました`);
}
function renderInspector() {
  { const el = $('selbar'), c = S.sel.size ? [...S.sel][0] : null; el.hidden = !c; if (c) $('selname').textContent = S.sel.size > 1 ? `${S.sel.size} 個を選択中` : `${c.ref} ${c.part.pn.split(' ')[0]}`; }
  const el = $('insp'), sel = [...S.sel];
  if (S.ghost) { el.innerHTML = `<p class="dim">配置中: <b>${esc(S.ghost.part.pn)}</b><br>クリックで確定、Shift+クリックで連続配置。</p>`; return; }
  if (!sel.length) { el.innerHTML = '<p class="dim">部品をクリックすると詳細と代替部品を表示します。Shift+ドラッグで範囲選択。</p>'; return; }
  const c = sel[0], p = c.part, same = sel.every(x => x.part.family === p.family);
  const alts = alternatives(p);
  let h = sel.length > 1 ? `<div class="ih">${sel.length} 個を選択</div>` : `<div class="ih"><span class="pn">${esc(c.ref)}</span> ${esc(p.pn)} <span class="badge ${p.ok ? 'ok' : 'un'}">${p.ok ? '出典確認' : '未確認'}</span></div>`;
  if (sel.length === 1) {
    const g = S.board.group(c.group);
    h += `<dl><dt>品名</dt><dd>${esc(p.mfr)}・${esc(p.name)}</dd><dt>パッケージ</dt><dd>${esc(p.pkg)}</dd><dt>仕様</dt><dd>${esc(p.spec)}</dd><dt>高さ</dt><dd><input type="number" id="htIn" value="${heightOf(p).toFixed(2)}" min="0.1" max="40" step="0.05" aria-label="部品の高さ (mm)" style="width:5.2em"> mm（${p.htUser ? '手入力' : p.htOk ? '出典確認' : '概算'}）${p.htUser ? ' <button class="mini" data-act="htReset">既定に戻す</button>' : ''}</dd>
      <dt>搭載例</dt><dd>${esc(p.seen)}</dd><dt>位置</dt><dd class="num">X ${c.x.toFixed(1)} / Y ${c.y.toFixed(1)} mm・${c.rot}°・${c.side === 'T' ? '表面' : '裏面'}</dd>
      <dt>グループ</dt><dd>${g ? esc(g.label) : '-'}</dd></dl>${p.note ? `<p class="dim">${esc(p.note)}</p>` : ''}`;
  }
  h += `<div class="row"><button class="mini" data-act="rot">90°回転</button><button class="mini" data-act="flip">表裏</button>
    <button class="mini" data-act="lock">${c.fixed ? '固定を解除' : '位置を固定'}</button><button class="mini warn" data-act="del">削除</button></div>`;
  if (same && alts.length > 1) {
    h += `<label class="fl" for="alt">代替部品に置換</label><select id="alt">${alts.map(a => `<option value="${a.id}" ${a === p ? 'selected' : ''}>${esc(a.mfr)} ${esc(a.pn)}（${esc(a.spec)}）</option>`).join('')}</select>
      <label class="ck"><input type="checkbox" id="altAll" checked> 同じ型番 ${S.board.comps.filter(x => x.part === p).length} 個をまとめて置換</label>`;
  }
  if (sel.length === 1) {
    const sig = Object.entries(c.padNet).map(([pad, nm]) => [pad, S.board.nets.get(nm)]).filter(([, n]) => n && n.cls !== 'plane');
    const planes = {};
    for (const nm of Object.values(c.padNet)) { const n = S.board.nets.get(nm); if (n && n.cls === 'plane') planes[nm] = (planes[nm] || 0) + 1; }
    h += `<div class="sub">信号ピン ${sig.length}</div><div class="pins">${sig.slice(0, 60).map(([pad, n]) => `<button class="pin" data-net="${esc(n.name)}"><span>${esc(pad)}</span>${esc(n.name)}${n.route && n.route.fails.length ? ' ⚠' : ''}</button>`).join('') || '<span class="dim">なし</span>'}</div>
      <div class="sub">電源プレーン</div><div class="dim">${Object.entries(planes).map(([k, v]) => `${esc(k)}×${v}`).join('、') || 'なし'}</div>`;
  }
  el.innerHTML = h;
}
function renderStats() {
  const b = S.board, st = S.router.stats(), issues = [];
  let off = 0, ov = 0;
  for (let i = 0; i < b.comps.length; i++) {
    const c = b.comps[i], B = compBox(c), A = compBox(c, -0.05);
    if (c.part.family !== 'pcie' && !(c.fixed && /^(dp|hdmi)$/.test(c.part.family)) && (B.x0 < 0 || B.y0 < 0 || B.x1 > b.w || B.y1 > b.h)) { off++; issues.push({ t: `基板外: ${c.ref}`, x: c.x, y: c.y, side: c.side }); }
    for (let j = i + 1; j < b.comps.length; j++) { const o = b.comps[j]; if (sameSide(c, o) && boxOverlap(A, compBox(o, -0.05)) > 0) { ov++; issues.push({ t: `重なり: ${c.ref} と ${o.ref}`, x: (c.x + o.x) / 2, y: (c.y + o.y) / 2, side: c.side }); } }
  }
  for (const n of b.nets.values()) {
    if (n.cls === 'plane' || n.pins.length < 2) continue;
    const bad = n.route ? n.route.fails : n.pins.map((_, i) => i).slice(1);
    for (const i of bad) { const p = n.pins[i], q = padWorld(p.c, p.c.part.padMap[p.p]); issues.push({ t: `未接続: ${n.name}（${p.c.ref}）`, x: q.x, y: q.y, side: p.c.side }); }
  }
  for (const n of b.nets.values()) if (n.cls === 'plane' && n.route) for (const i of n.route.fails) { const p = n.pins[i], q = padWorld(p.c, p.c.part.padMap[p.p]); issues.push({ t: `プレーン未接続: ${n.name}（${p.c.ref}）`, x: q.x, y: q.y, side: p.c.side }); }
  // 冷却機構との干渉
  S.coolInfo = S.cool.on ? coolerCheck(b, S.cool) : null;
  if (S.coolInfo) {
    for (const q of S.coolInfo.hits) issues.push({ t: `冷却機構と干渉: ${q.c.ref}（高さ ${q.h.toFixed(1)} mm）`, x: q.c.x, y: q.c.y, side: 'T' });
    for (const q of S.coolInfo.hitsB) issues.push({ t: `バックプレートと干渉: ${q.c.ref}（高さ ${q.h.toFixed(1)} mm）`, x: q.c.x, y: q.c.y, side: 'B' });
  }
  renderCool();
  S.issues = issues; renderCompare();
  const pads = b.comps.reduce((s, c) => s + c.part.pads.length, 0);
  const fam = f => b.comps.filter(c => c.part.family === f);
  const gpu = fam('gpu')[0], dm = fam('drmos').filter(c => c.group === 'grp_vcore');
  const amps = dm.reduce((s, c) => s + (c.part.val || 0), 0), need = gpu ? gpu.part.val / 1.0 : 0;
  const gb = fam('vram').reduce((s, c) => s + c.part.val, 0);
  const pin = [...fam('pwrconn'), ...fam('pwrconn8')].reduce((s, c) => s + c.part.val, 0) + (fam('pcie').length ? 75 : 0);
  const rows = [], row = (k, v, cls = '') => rows.push(`<tr class="${cls}"><th>${k}</th><td>${v}</td></tr>`);
  const pill = (ok, t) => `<span class="pill ${ok ? 'good' : 'bad'}">${t}</span>`;
  row('部品 / パッド', `${b.comps.length} / ${pads.toLocaleString()}`);
  row('配線ネット', `${st.routed} / ${st.total} ${pill(st.routed === st.total, st.total ? Math.round(st.routed / st.total * 100) + '%' : '-')}`);
  row('未接続', `${st.fails} 箇所 ${pill(!st.fails, st.fails ? '要対応' : 'OK')}`);
  row('配線長 / ビア', `${Math.round(st.len).toLocaleString()} mm / ${st.vias}`);
  if (st.pPins) row('プレーン接続', `${(st.pPins - st.pFail).toLocaleString()} / ${st.pPins.toLocaleString()} ピン（ビア ${st.pVias.toLocaleString()}）${pill(!st.pFail, st.pFail ? '未接続 ' + st.pFail : 'OK')}`);
  const plan = planePlan(b);
  if (plan.rails.length) row('層構成', `<span title="${esc(plan.stack.join(' / '))}">${plan.copper} 層（信号 4・GND ${plan.gnd}・電源 ${plan.power}）</span>`);
  const ms = S.router.matchStats();
  if (ms.groups) row('等長グループ', `${ms.good} / ${ms.groups} 組が ±1mm 以内 ${pill(ms.good === ms.groups, ms.good === ms.groups ? 'OK' : `最大差 ${ms.worst.toFixed(1)}mm`)}`);
  row('部品の重なり', `${ov} 組 ${pill(!ov, ov ? '要対応' : 'OK')}`);
  row('基板外', `${off} 個 ${pill(!off, off ? '要対応' : 'OK')}`);
  if (!gpu) { S.pdn = null; S.pdnKey = ''; }
  { const q = S.router.rules(), P = q.pairs.filter(p => p.ok), bad = P.filter(p => p.skew > PAIR.skew), avg = P.length ? P.reduce((a, p) => a + p.coupled, 0) / P.length : 0, W = q.power, wb = W.filter(p => !p.ok), sw = W.filter(p => p.pour).sort((a, c) => c.loss - a.loss)[0], tr = W.filter(p => !p.pour), n1 = v => v.toFixed(1); S.rules = q;
    if (P.length) row('差動の組', `${P.length} 組・長さの差 最大 ${Math.max(...P.map(p => p.skew)).toFixed(2)} mm ${pill(!bad.length, bad.length ? `${bad.length} 組が ${PAIR.skew}mm 超` : `${PAIR.skew}mm 以内`)}<br><span class="dim">並走している割合 平均 ${Math.round(avg * 100)}%（間隔 ${PAIR.gap.toFixed(2)} mm）</span>`);
    row('インピーダンス', `単線 ${n1(q.z.out)} Ω・差動 ${n1(q.z.dOut)} Ω（表裏）／${n1(q.z.dIn)} Ω（内層）<br><span class="dim">近似式による概算。表裏の絶縁層 ${STACK.hOut.toFixed(2)} mm、内層 ${STACK.hIn.toFixed(2)} mm、比誘電率 ${STACK.er} で作る前提</span>`);
    if (tr.length) row('電源配線の幅', `${tr.filter(p => p.ok).length} / ${tr.length} 本が必要幅を満たす ${pill(tr.every(p => p.ok), tr.every(p => p.ok) ? 'OK' : '細い区間あり')}<br><span class="dim">温度上昇 ${STACK.dT}℃ までの幅（IPC-2221）と比較。電流は枝ごとに見積もり、3mm 以下のくびれは許容${tr.filter(p => !p.ok).map(p => `<br>${esc(p.name)}：細い区間が ${n1(p.neck)} mm 続く`).join('')}</span>`);
    if (sw) row('スイッチ節点の面', `最大の損失 ${sw.loss.toFixed(2)} W（${esc(sw.name)}・${n1(sw.I)} A・${sw.layers} 層の銅を並列・表だけなら ${sw.one.toFixed(2)} W） ${pill(sw.loss <= 0.5, sw.loss <= 0.5 ? '目安 0.5W 以内' : '目安 0.5W 超')}`);
    for (const p of bad) { const c = p.p.pins[0], w = padWorld(c.c, c.c.part.padMap[c.p]); issues.push({ t: `差動の長さの差 ${p.skew.toFixed(2)}mm: ${p.name}`, x: w.x, y: w.y, side: c.c.side }); } }
  { const mb = mateBoard(), m = mb && mateCheck(S.board, mb);
    if (m) row('ケーブルの対応', `${m.good} / ${m.total} 本が一致 ${pill(m.good === m.total, m.good === m.total ? 'OK' : m.flipped ? '並びが逆順' : '要対応')}<br><span class="dim">${m.good === m.total ? `まっすぐなケーブルで相手の基板の同じ番号につながります。端子は${m.sameSide ? '同じ面' : '表と裏'}にあるため、コネクタの接点の向きが同じなら、接点が両端で${m.sameSide ? '同じ面' : '反対の面'}に出るケーブルが必要です` : m.pairs.filter(p => !p.ok).slice(0, 4).map(p => `${p.a} 番 ${esc(p.na)} ↔ ${p.b || '—'} 番 ${esc(p.nb)}`).join('<br>') + (m.flipped ? '<br>どちらかの端子を反対の面に移すと直ります' : '')}</span>`); }
  if (gpu) {
    row('Vcore VRM', `${dm.length} 相 × 定格 = ${amps} A`);
    row('GPU 想定電流', `約 ${Math.round(need)} A（${gpu.part.val} W ÷ 1.0 V の概算）`);
    row('VRM 余裕率', `${need ? (amps / need).toFixed(2) : '-'} 倍 ${pill(amps >= need * 1.3, amps >= need * 1.3 ? '十分' : '不足気味')}`);
    const vp = vrmParams(S.board), vk = vp ? [vp.N, vp.L, vp.cBulk, vp.cMlcc, vp.i2, PDN.rLL, PDN.fsw, PDN.rAC].join() : '';
    if (vk !== S.pdnKey) { S.pdnKey = vk; S.pdn = vp ? vrmSim(S.board) : null; }
    if (S.pdn) {
      const q = S.pdn, w = q.wave, i0 = Math.floor((q.tStep - 5e-6) / q.waveDt), i1 = Math.min(w.length, Math.floor((q.tStep + 25e-6) / q.waveDt));
      let lo = 1e9, hi = -1e9; for (let i = i0; i < i1; i++) { lo = Math.min(lo, w[i]); hi = Math.max(hi, w[i]); } lo -= 0.002; hi += 0.002;
      const W = 240, H = 46; let pts = ''; for (let i = i0; i < i1; i++) pts += ((i - i0) / (i1 - i0) * W).toFixed(1) + ',' + (H - 3 - (w[i] - lo) / (hi - lo) * (H - 6)).toFixed(1) + ' ';
      row('出力リップル', `${(q.ripple * 1e3).toFixed(1)} mV（${q.N} 相・${(q.L * 1e9).toFixed(0)} nH・${q.fsw / 1e3} kHz） ${pill(q.ripple <= 0.01, q.ripple <= 0.01 ? '10mV 以内' : '大きめ')}`);
      row('負荷急変', `${q.i1.toFixed(0)} → ${q.i2.toFixed(0)} A で ${(q.droop * 1e3).toFixed(1)} mV 低下 ${pill(q.droop <= 0.05, q.droop <= 0.05 ? '50mV 以内' : '大きめ')}（うちロードラインぶん ${((q.vout - q.vTarget) * 1e3).toFixed(0)} mV）<br><svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="負荷が急に増えたときの出力電圧の波形"><rect width="${W}" height="${H}" fill="none" stroke="currentColor" stroke-opacity=".25"/><line x1="${(5 / 30 * W).toFixed(1)}" y1="0" x2="${(5 / 30 * W).toFixed(1)}" y2="${H}" stroke="currentColor" stroke-opacity=".3" stroke-dasharray="3 3"/><polyline fill="none" stroke="#5ec8f2" stroke-width="1.2" points="${pts}"/></svg><span class="dim">出力電圧（${(lo * 1e3).toFixed(0)}〜${(hi * 1e3).toFixed(0)} mV）。破線が負荷急変の時点、横幅 30µs。出力コンデンサ：バルク ${q.nBulk} 個・MLCC ${q.nMlcc} 個。負荷の変化は 500A/µs。制御は簡易モデル（比例制御・ロードライン ${(q.rLL * 1e3).toFixed(2)} mΩ・応答の遅れ・電圧が下がりすぎたら全相オン）</span>`);
    }
    row('入力電力', `${pin} W 供給可 / GPU ${gpu.part.val} W ${pill(pin >= gpu.part.val * 1.05, pin >= gpu.part.val * 1.05 ? 'OK' : '不足')}`);
    row('VRAM', `${fam('vram').length} 枚 = ${gb} GB`);
    for (const c of fam('ctl')) { const n = Object.keys(c.padNet).filter(k => k.startsWith('PWM')).length; if (n > c.part.val) row('コントローラ', `${esc(c.part.pn)} は最大 ${c.part.val} 相（${n} 相接続）${pill(false, '位相ダブラ要')}`); }
  }
  const el = electrical(b);
  const elec = el.length ? `<div class="sub">電源経路の概算（2oz プレーン 1 層あたり）</div><table class="elec"><tr><th>レール</th><th>電流</th><th>経路</th><th>降下</th><th>損失</th></tr>${el.map(e => {
    const need = Math.ceil(e.pct / 2);
    return `<tr><td>${esc(e.name)}</td><td class="num">${Math.round(e.I)} A</td><td class="num">${e.L.toFixed(0)}×${e.W.toFixed(0)} mm</td><td class="num">${e.mV.toFixed(1)} mV<br><span class="dim">${e.pct.toFixed(1)}%</span></td><td class="num">${e.loss.toFixed(1)} W${need > 1 ? `<br><span class="pill bad">${need} 層必要</span>` : '<br><span class="pill good">1 層で可</span>'}</td></tr>`;
  }).join('')}</table><p class="dim">経路は供給元（インダクタ等）から負荷までの平均距離 × 有効幅。降下 2% 以内を目安に必要なプレーン枚数を示します。銅箔温度・ビア・リターン経路は含みません。</p>` : '';
  $('stats').innerHTML = `<table>${rows.join('')}</table>` + elec + (issues.length
    ? `<div class="sub">問題 ${issues.length} 件（クリックでその場所へ）</div><div class="pins">${issues.slice(0, 30).map((q, i) => `<button class="pin bad" data-issue="${i}">${esc(q.t)}</button>`).join('')}</div>`
    : '<div class="sub ok">配置・接続の問題は見つかりません</div>');
}
function renderCool() {
  const k = S.coolInfo, el = $('coolInfo');
  if (!S.cool.on) { el.innerHTML = '<p class="dim">表示すると、ベースプレート・フィン・ファンを半透明で重ね、部品の高さとの干渉を調べます。</p>'; return; }
  if (!k) { el.innerHTML = '<p class="dim">GPU のある基板で使えます。</p>'; return; }
  const pill = (ok, t) => `<span class="pill ${ok ? 'good' : 'bad'}">${t}</span>`, pad = (q, name) => q ? `<tr><th>${name}</th><td>${q.n} 個・隙間 ${q.min.toFixed(1)}${q.max - q.min > 0.05 ? '〜' + q.max.toFixed(1) : ''} mm ${pill(!q.bad, q.bad ? 'パッドでは届かない' : 'サーマルパッドで接触')}</td></tr>` : '';
  el.innerHTML = `<table><tr><th>干渉</th><td>${k.hits.length} 個 ${pill(!k.hits.length, k.hits.length ? '要対応' : 'なし')}</td></tr>
    <tr><th>下面の高さ</th><td class="num">${S.cool.step ? `全体 ${k.und.base.toFixed(1)}・メモリ ${k.und.mem.toFixed(1)}・VRM ${k.und.vrm.toFixed(1)}・インダクタ ${k.und.ind.toFixed(1)} mm` : `${k.und.base.toFixed(1)} mm（段差なし）`}</td></tr>
    <tr><th>切り欠き</th><td>${k.cuts.length} か所・面積の ${k.cutPct.toFixed(0)}%（うちコネクタ ${k.cuts.filter(q => q.access).length}）</td></tr>
    ${pad(k.vram, 'メモリ')}${pad(k.drmos, 'DrMOS')}${pad(k.ind, 'インダクタ')}
    <tr><th>GPU 受熱面</th><td>${k.und.base - k.gpuTop > 0.05 ? `銅の台座 ${(k.und.base - k.gpuTop).toFixed(1)} mm` : '直接接触'}</td></tr>
    <tr><th>部品面の高さ</th><td>${k.front.toFixed(1)} mm ＝ ${k.slots} スロット<br><span class="dim">規格の上限：2 スロット ${CEM.primary[1].toFixed(2)}、3 スロット ${CEM.primary[2].toFixed(2)} mm</span></td></tr>
    <tr><th>裏面</th><td>部品の最大 ${k.maxB.toFixed(2)} mm${k.backOn ? `・バックプレートまで ${k.back.toFixed(1)} mm ${pill(!k.hitsB.length, k.hitsB.length ? `干渉 ${k.hitsB.length} 個` : '干渉なし')}` : ''}<br>
      張り出し ${k.rear.toFixed(1)} mm ${pill(k.rear <= CEM.secondary, k.rear <= CEM.secondary ? '規格内' : `規格 ${CEM.secondary} mm を超過`)}</td></tr>
    <tr><th>カード全厚</th><td>${k.thickness.toFixed(1)} mm</td></tr></table>
    <div class="sub">熱の概算（ケース内 ${k.heat.amb}℃）</div>
    <table><tr><th>発熱</th><td>合計 ${k.heat.Q.toFixed(0)} W（うち VRM の損失 ${k.heat.loss.toFixed(0)} W・効率 ${(k.heat.eff * 100).toFixed(0)}%）</td></tr>
    <tr><th>VRM の発熱密度</th><td>${k.heat.dens.toFixed(2)} W/cm²（局所の上乗せ ${k.heat.local.toFixed(0)}℃）</td></tr>
    ${k.heat.liquid ? `<tr><th>水冷</th><td>流量 ${k.heat.flow.toFixed(1)} L/分・ラジエーター ${k.fans * 120}mm（${k.heat.Rrad.toFixed(3)} K/W）<br>冷却水 入口 ${k.heat.tIn.toFixed(1)}℃ → 出口 ${k.heat.tOut.toFixed(1)}℃・全体の熱抵抗 ${k.heat.Rsink.toFixed(3)} K/W</td></tr>` : `<tr><th>ヒートシンク</th><td>フィン面積 ${k.heat.A.toFixed(2)} m²・ヒートパイプ ${k.heat.pipes} 本・熱抵抗 ${k.heat.Rsink.toFixed(3)} K/W</td></tr>`}
    <tr><th>ベースプレート</th><td>GPU の真上 ${k.heat.tBase.toFixed(0)}℃・平均 ${k.heat.tAvg.toFixed(0)}℃・最低 ${k.heat.tMin.toFixed(0)}℃<br>${(() => { const p = k.heat.prof, lo = Math.min(k.heat.amb, ...p), hi = Math.max(...p) + 1, W = 240, H = 44, X = i => (i + 0.5) / p.length * W, Y = v => H - 4 - (v - lo) / (hi - lo) * (H - 8);
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="基板の長手方向の温度分布"><rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="currentColor" stroke-opacity=".25"/>${k.heat.fan.xs.map(fx => `<rect x="${((fx - k.heat.fan.rad - k.heat.x0) / (p.length * k.heat.dx) * W).toFixed(1)}" y="1" width="${(2 * k.heat.fan.rad / (p.length * k.heat.dx) * W).toFixed(1)}" height="${H - 2}" fill="currentColor" fill-opacity=".08"/>`).join('')}<polyline fill="none" stroke="#f07272" stroke-width="2" points="${p.map((v, i) => X(i).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ')}"/></svg>`; })()}<span class="dim">ブラケット側 → 電源コネクタ側の温度。薄い帯はファンの位置</span></td></tr>
    ${[['gpu', 'GPU'], ['vram', 'メモリ（最高）'], ['drmos', 'DrMOS（最高）'], ['ind', 'インダクタ（最高）']].map(([key, name]) => k.heat[key] == null ? '' : `<tr><th>${name}</th><td>${k.heat[key].toFixed(0)}℃ ${pill(k.heat[key] <= LIMIT[key], k.heat[key] <= LIMIT[key] ? `目安 ${LIMIT[key]}℃ 以内` : `目安 ${LIMIT[key]}℃ を超過`)}</td></tr>`).join('')}
    ${k.heat.open ? `<tr><th>非接触</th><td>${k.heat.open} 個がベースプレートに触れていません（切り欠きの中、または隙間が 3mm 超）</td></tr>` : ''}</table>
    <p class="dim">${k.unknown ? `高さが概算のままの部品が ${k.unknown} 種あります（部品を選ぶと確認状況が出ます）。` : '対象の部品はすべて出典で確認した高さです。'}規格値は PCIe CEM 4.0 によります。裏面がこれを超えると隣のスロットに張り出します。</p>`;
}
function focusAt(x, y, z) { S.view.x = x; S.view.y = y; if (z) S.view.z = z; if (v3on) v3.focus(x, y, Math.max(95, Math.min(v3.dist, 4200 / (z || 9)))); dirty = true; }
function showTab(k) { for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', b.dataset.tab === k); $('tabGuide').hidden = k !== 'guide'; $('tabLib').hidden = k !== 'lib'; $('tabGen').hidden = k !== 'gen'; }
function renderNets() {
  const q = $('netq').value.trim().toLowerCase();
  const all = [...S.board.nets.values()].filter(n => n.cls !== 'plane' && n.pins.length > 1);
  const list = all.filter(n => !q || n.name.toLowerCase().includes(q))
    .sort((a, b2) => ((b2.route ? b2.route.fails.length : 9) - (a.route ? a.route.fails.length : 9)) || ((b2.route ? b2.route.len : 0) - (a.route ? a.route.len : 0)));
  const cls = { signal: '信号', diff: '差動', power: '電源' };
  $('nets').innerHTML = `<table>${list.slice(0, 50).map(n => {
    const r = n.route, bad = !r || r.fails.length;
    return `<tr><td><button class="pin${bad ? ' bad' : ''}" data-netfocus="${esc(n.name)}">${esc(n.name)}</button></td><td class="dim">${cls[n.cls] || ''}</td><td class="num">${r ? r.len.toFixed(1) : '-'}</td><td class="dim">${bad ? '未完了' : r.tuned ? '等長' : r.vias.length ? 'ビア' + r.vias.length : ''}</td></tr>`;
  }).join('')}</table>`;
  $('netN').textContent = `${list.length} / ${all.length} 本${list.length > 50 ? '（上位 50 本を表示）' : ''}`;
}
// 未配線の線の凡例。役割ごとの残り本数を示し、押すとその役割だけを表示する
let wlKey = '';
function renderWireLegend() {
  const cnt = new Map(); for (const r of S.rats) { const k = netRole(r.net); cnt.set(k, (cnt.get(k) || 0) + 1); }
  if (S.ratRole && !cnt.get(ROLES.find(r => r.id === S.ratRole))) S.ratRole = null;
  if (S.ratRole) S.rats = S.rats.filter(r => netRole(r.net).id === S.ratRole);
  const key = S.ratRole + '|' + !!S.roleWires + '|' + ROLES.map(r => cnt.get(r) || 0).join(',');
  if (key === wlKey) return; wlKey = key;
  const el = $('wlegend'), use = ROLES.filter(r => cnt.get(r) || S.roleWires);
  el.hidden = !use.length;
  el.innerHTML = use.length ? `<span>${S.roleWires ? '配線の役割' : '未配線の線'}</span>` + use.map(r => `<button data-r="${r.id}" aria-pressed="${S.ratRole === r.id}" ${cnt.get(r) ? '' : 'disabled'} title="${r.label}の未配線の線だけを表示"><i style="background:${r.color};box-shadow:0 0 6px ${r.color}"></i>${r.label}${cnt.get(r) ? ` <span>未配線 ${cnt.get(r)}</span>` : ''}</button>`).join('') : '';
}
// 見どころの視点ボタン
function renderViews() {
  const el = $('views'); el.hidden = !v3on; if (!v3on) return;
  const html = v3.views().map(v => `<button data-view="${v.id}">${v.t}</button>`).join(''); if (el.firstElementChild.innerHTML !== html) el.firstElementChild.innerHTML = html;
}
async function saveFileBlob(blob, name) {
  const dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
  if (dl) return dl.save({ filename: name, data: blob });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
// 紹介映像の場面：見どころの視点と、いまの設計から取った数値の字幕
function tourShots() {
  const b = S.board, V = Object.fromEntries(v3.views().map(v => [v.id, v])), fam = f => b.comps.filter(c => c.part.family === f), st = S.router.stats(), pl = planePlan(b), L = [], gpu = fam('gpu')[0], mem = fam('vram'), num = n => Math.round(n).toLocaleString('ja-JP');
  const name = b.meta && PRESETS[b.meta.kind] && PRESETS[b.meta.kind].kind ? PRESETS[b.meta.kind].label : b.meta && b.meta.kind === 'gpu' ? 'グラフィックスカード基板' : '基板';
  if (gpu) {
    const ph = b.comps.filter(c => c.part.family === 'drmos' && c.group === 'grp_vcore'), gb = mem.reduce((a, c) => a + (c.part.val || 0), 0);
    L.push({ view: V.gpu, len: 1.1, title: gpu.part.name, sub: `${gpu.part.pkg}・${gpu.part.spec}` });
    if (mem.length) L.push({ view: { ...V.gpu, d: V.gpu.d * 1.12, az: -1.15, el: 0.46 }, title: `メモリ ${mem.length} 枚${gb ? `・${gb} GB` : ''}`, sub: `${mem[0].part.mfr} ${mem[0].part.pn}` });
    if (V.vrm) L.push({ view: V.vrm, len: 1.1, title: `電源 ${ph.length} 相`, sub: `${ph[0] ? ph[0].part.pn + '・' : ''}定格の合計 ${num(ph.reduce((a, c) => a + (c.part.val || 0), 0))} A` });
  } else { if (V.ic) L.push({ view: V.ic, len: 1.1, title: b.comps.find(c => /^(bridge|imgsensor)$/.test(c.part.family)).part.name, sub: b.comps.find(c => /^(bridge|imgsensor)$/.test(c.part.family)).part.spec }); if (V.fpc) L.push({ view: V.fpc, title: 'フレックスケーブル接続', sub: '22 ピン・0.5 mm ピッチ' }); }
  L.push({ len: 1.1, title: `配線 ${num(st.routed)} 本`, sub: `総延長 ${num(st.len)} mm・部品 ${b.comps.length} 点` });
  L.push({ len: 1.5, explode: true, el: 0.42, wide: true, title: `${pl.copper} 層基板`, sub: '表裏と内層の信号配線（電源・GND の層は省略）' });
  L.push({ len: 1.5, cool: true, wide: true, title: name, sub: `${Math.round(b.w)} × ${Math.round(b.h)} mm` }); return L;
}
// スマートフォン：下から出る引き出し（作り方・部品・生成・検査）
function setSheet(k) {
  document.body.dataset.sheet = k; if (k && k !== 'right') showTab(k);
  for (const q of document.querySelectorAll('[data-sheet]')) if (q.tagName === 'BUTTON') q.setAttribute('aria-pressed', q.dataset.sheet === k); const m = document.querySelector('#bar .menu'); if (m) m.open = false;
}
async function saveVideo() {
  if (!v3on || v3.busy || run) return; const btn = $('btnVid'), t0 = btn.textContent, at = performance.now();
  try {
    const tall = $('vidDir').value === 'tall';
    const r = await v3.video($('vidKind').value, +$('vidSec').value, p => { const left = (performance.now() - at) / p * (1 - p) / 1000; btn.textContent = `中止（${Math.round(p * 100)}%${p > 0.04 ? '・残り約 ' + Math.ceil(left) + ' 秒' : ''}）`; }, { w: tall ? 1080 : 1920, h: tall ? 1920 : 1080, shots: $('vidKind').value === 'tour' ? tourShots() : null, captions: $('vidCap').checked });
    if (!r) toast('動画の作成を中止しました'); else { await saveFileBlob(r.blob, `gpu-kiban-${$('vidKind').value}.${r.ext}`); toast(`動画を保存しました（${r.ext.toUpperCase()}・${(r.blob.size / 1e6).toFixed(1)} MB）`); }
  } catch (err) { toast(err && err.code === 'declined' ? '保存を取り消しました' : err && err.code === 'no_encoder' ? 'このブラウザは動画の書き出しに対応していません（新しい Chrome・Edge・Safari で使えます）' : '動画を作成できませんでした'); }
  btn.textContent = t0;
}
async function savePhoto() {
  if (!v3on || v3.busy) return; const btn = $('btnPhoto'), t0 = btn.textContent; btn.disabled = true;
  try {
    const blob = await v3.photo(v3.small ? 2560 : 3840, v3.small ? 40 : 64, p => { btn.textContent = `描画中 ${Math.round(p * 100)}%`; }); if (!blob) throw new Error('空の画像');
    await saveFileBlob(blob, 'gpu-kiban.png'); toast('画像を保存しました');
  } catch (err) { toast(err && err.code === 'declined' ? '保存を取り消しました' : '画像を保存できませんでした'); }
  btn.textContent = t0; btn.disabled = false;
}
function renderLegend() {
  const b = S.board, cnt = {};
  for (const c of b.comps) cnt[c.group] = (cnt[c.group] || 0) + 1;
  $('legend').innerHTML = b.groups.filter(g => cnt[g.id]).map(g => `<button data-g="${g.id}" aria-pressed="${pinGroup === g.id}" title="${esc(g.label)}・${cnt[g.id]} 部品"><i style="background:${g.color}"></i>${esc(g.id)} (${g.kind})</button>`).join('')
    + '<button disabled><i style="background:#b4bac0"></i>fixed</button>';
}
// 「作り方」ガイド：いまの状態から各ステップの進み具合を示す
function renderGuide() {
  const b = S.board, st = S.router.stats(), iss = S.issues || [];
  const ov = iss.filter(q => /^(重なり|基板外)/.test(q.t)).length, un = iss.length - ov;
  const kind = b.meta && PRESETS[b.meta.kind] && PRESETS[b.meta.kind].kind ? PRESETS[b.meta.kind].label : b.meta && b.meta.kind === 'gpu' ? (PRESETS[$('gPreset').value] || {}).label || 'GPU 基板' : b.meta && b.meta.kind === 'kicad' ? 'KiCad から取り込み' : '空の基板';
  const steps = [
    ['構成を決める', `${kind}・${b.comps.length} 部品・${b.w}×${b.h} mm`, b.comps.length > 0, [['構成を選んで生成', 'tab:gen']]],
    ['部品を選ぶ', '基板上の部品をクリックすると、右のパネルで代替部品にまとめて置換できます。', b.comps.length > 0, [['ライブラリから追加', 'tab:lib']]],
    ['配置する', ov ? `重なり・基板外 ${ov} 件` : '重なりなし。部品はつかんで動かせます（R で回転、F で表裏）', b.comps.length > 0 && !ov, [['自動レイアウト', 'btnPlay'], ['段階ごとに止めて進める', 'step']]],
    ['配線する', st.total ? `${st.routed} / ${st.total} 本・プレーン接続 ${st.pPins - st.pFail} / ${st.pPins}` : '結線ツールでパッド同士をつなぐとネットができます', st.total > 0 && st.routed === st.total, [['自動配線', 'btnRoute']]],
    ['検査する', un + ov ? `問題 ${un + ov} 件` : '問題は見つかりません', b.comps.length > 0 && !(un + ov), un + ov ? [['最初の問題へ', 'issue']] : []],
    ['書き出す', 'KiCad (.kicad_pcb と設計ルール) または JSON', null, [['保存・読込', 'btnIO']]],
  ];
  $('guide').innerHTML = steps.map(([t, d, ok, acts], i) => `<li class="${ok === true ? 'ok' : ok === false ? 'todo' : ''}"><div class="gh"><b>${i + 1}</b>${t}${ok === true ? '<span class="pill good">済</span>' : ok === false ? '<span class="pill bad">未</span>' : ''}</div><div class="dim">${esc(d)}</div><div class="row">${acts.map(([l, go]) => `<button class="mini" data-go="${go}">${l}</button>`).join('')}</div></li>`).join('');
}
function renderBom() {
  const m = new Map();
  for (const c of S.board.comps) m.set(c.part, (m.get(c.part) || 0) + 1);
  const rows = [...m].sort((a, b) => b[1] - a[1]).map(([p, n]) => `<tr><td class="num">${n}</td><td><span class="pn">${esc(p.pn)}</span><br><span class="dim">${esc(p.mfr)}・${esc(p.name)}</span></td></tr>`);
  $('bom').innerHTML = `<table>${rows.join('')}</table>`; $('bomN').textContent = `${m.size} 品種 / ${S.board.comps.length} 点`;
}
function renderLayers() {
  $('layers').innerHTML = LAYERS.map(l => `<label class="ck"><input type="checkbox" data-layer="${l.id}" id="ly${l.id}" checked><i style="background:${l.color}"></i>${l.label}</label>`).join('')
    + [['rats', '未配線（ラッツネスト）'], ['zones', '電源プレーン領域'], ['flow', '電流の流れ'], ['pvias', 'プレーン接続ビア'], ['far', '反対面の部品'], ['labels', '部品ラベル']].map(([k, t]) => `<label class="ck"><input type="checkbox" data-show="${k}" id="sh_${k}" checked>${t}</label>`).join('');
  for (const k of Object.keys(S.show)) { const e = $('sh_' + k); if (e) e.checked = S.show[k]; }
}
let toastT = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600); }

// ───────── イベント配線 ─────────
document.addEventListener('click', e => {
  for (const m of document.querySelectorAll('details.menu[open]')) if (!m.contains(e.target)) m.open = false;   // メニューの外を押したら閉じる
  const t = e.target.closest('button, [data-tab]'); if (!t) return;
  const d = t.dataset;
  if (d.tool) setTool(d.tool);
  else if (d.place) { if (!run) startPlace(PART[d.place]); }
  else if (d.net) { pinNet = S.board.nets.get(d.net) || null; S.hiNet = pinNet; dirty = true; }
  else if (d.netfocus) {
    const n = S.board.nets.get(d.netfocus); if (!n) return;
    pinNet = S.hiNet = n;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of n.pins) { const q = padWorld(p.c, p.c.part.padMap[p.p]); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    focusAt((x0 + x1) / 2, (y0 + y1) / 2, Math.max(2.5, Math.min(26, (S.cw - 60) / (x1 - x0 + 16), (S.ch - 160) / (y1 - y0 + 16))));
  }
  else if (d.issue) { const q = S.issues[+d.issue]; if (q) { if ((q.side === 'B') !== (nearSide() === 'B')) $('btnBack').click(); focusAt(q.x, q.y, Math.max(S.view.z, 9)); } }
  else if (d.g) { pinGroup = pinGroup === d.g ? null : d.g; S.hiGroup = pinGroup; renderLegend(); dirty = true; }
  else if (d.tab) showTab(d.tab);
  else if (d.go) {
    if (d.go.startsWith('tab:')) showTab(d.go.slice(4));
    else if (d.go === 'step') { opts.step = true; $('oStep').checked = true; $('btnPlay').click(); }
    else if (d.go === 'issue') { const q = document.querySelector('[data-issue]'); if (q) q.click(); }
    else $(d.go).click();
  }
  else if (t.id === 'btnNext') stepGo = true;
  else if (t.id === 'cAuto') { // 段差のおすすめ値を入れる
    const r = recommend(S.board); Object.assign(S.cool, r, { step: true, on: true });
    $('cOn').checked = $('cStep').checked = true; $('cStepBox').hidden = false;
    for (const [id, key] of [['cBase', 'base'], ['cMem', 'mem'], ['cVrm', 'vrm'], ['cInd', 'ind'], ['cPipes', 'pipes'], ['cRpm', 'rpm']]) { $(id).value = S.cool[key]; $(id + 'V').textContent = id === 'cPipes' ? S.cool[key] + ' 本' : id === 'cFlow' ? S.cool[key].toFixed(1) + ' L/分' : id === 'cRpm' ? Math.round(S.cool[key] * 100) + '%' : S.cool[key].toFixed(1) + ' mm'; }
    refreshAll(); toast(`段差を設定：全体 ${r.base}・メモリ ${r.mem}・VRM ${r.vrm}・インダクタ ${r.ind} mm`);
  }
  else if (t.id === 'btnAdopt') adopt();
  else if (t.id === 'btnMark') { const d = new Date(); S.base = { label: `記録 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, rows: metrics() }; renderCompare(); toast('いまの状態を比較用に記録しました'); }
  else if (t.id === 'btnUnmark') { S.base = null; renderCompare(); }
  else if (t.id === 'btnResume') { if (resume && !run) { const info = resume; play(continueRun(info)); } }
  else if (t.id === 'btnReplay') {
    if (!rec || run) return;
    replay = !replay; if (replay && recPos >= rec.frames.length - 1) showFrame(0);
    t.textContent = replay ? '⏸' : '▶';
  }
  else if (d.act === 'rot') rotateSel(); else if (d.act === 'flip') flipSel(); else if (d.act === 'del') deleteSel();
  else if (d.act === 'htReset') { const p = [...S.sel][0].part; p.ht = p.ht0; p.htOk = p.htOk0; p.htUser = false; if (S.board.meta.heights) delete S.board.meta.heights[p.id]; refreshAll(); }
  else if (d.act === 'lock') { for (const c of S.sel) c.fixed = !c.fixed; renderInspector(); }
  else if (t.id === 'btnUndo') doUndo();
  else if (t.id === 'btnRedo') doRedo();
  else if (t.id === 'btnRoute') { if (!run) { play(routeOnly()); } }
  else if (t.id === 'btnUnroute') { if (!run) { pushUndo(); S.router.ripAll(); refreshAll(); toast('配線をすべて消去しました'); } }
  else if (t.id === 'btnBack' && v3on) { v3.el = -v3.el; v3.dirty = true; S.sel.clear(); renderInspector(); dirty = true; }
  else if (t.id === 'btnBack') { if (!run) { S.view.flip = S.view.flip < 0 ? 1 : -1; S.sel.clear(); renderInspector(); t.setAttribute('aria-pressed', S.view.flip < 0); dirty = true; } }
  else if (t.id === 'btnFit') { if (v3on) v3.frameAll(); else fit(); }
  else if (t.id === 'btnPlay') play(autoLayout(parseInt($('seed').value, 10) || 1));
  else if (t.id === 'btnPause') { if (run) { playing = !playing; t.textContent = playing ? '一時停止' : '再開';  } }
  else if (t.id === 'btnStop') { if (run) finish('中止しました。ここから手動で調整できます。'); }
  else if (t.id === 'btnGen') genFromForm();
  else if (t.id === 'btnEmpty') { if (!run) { pushUndo(); setBoard(emptyBoard()); toast('空の基板を作成しました。ライブラリから部品を配置してください'); } }
  else if (t.id === 'btn3d') toggle3d();
  else if (t.id === 'btnPhoto') savePhoto();
  else if (t.dataset.sheet != null) setSheet(document.body.dataset.sheet === t.dataset.sheet ? '' : t.dataset.sheet);
  else if (t.id === 'btnVid') { if (v3 && v3.busy) v3.stop = true; else saveVideo(); }
  else if (t.dataset.view) { if (v3on) { userCam = true; v3.goTo(t.dataset.view); } }
  else if (t.id === 'btnXray') { S.xray = !S.xray; t.setAttribute('aria-pressed', S.xray); dirty = true; if (!v3on) toast('透視は 3D 表示で使えます'); }
  else if (t.id === 'btnRole') { S.roleWires = !S.roleWires; t.setAttribute('aria-pressed', S.roleWires); wlKey = ''; refresh(); if (v3on) v3.sync(S); }
  else if (t.id === 'btnStyle') { S.style = S.style === 'real' ? 'design' : 'real'; t.setAttribute('aria-pressed', S.style === 'real'); dirty = true; if (v3on) { v3.style = S.style; v3.sync(); } }
  else if (t.id === 'ioReport') { ioKind = 'report'; $('ioText').value = buildReport(); $('ioMsg').textContent = `レポート（HTML・${Math.round($('ioText').value.length / 1024)} KB）。「ファイルに保存」して、ブラウザで開いてください。`; }
  else if (t.id === 'ioSpice') { ioKind = 'spice'; $('ioText').value = spiceNetlist(S.board); $('ioMsg').textContent = 'Vcore 電源の SPICE ネットリスト。ngspice なら「ngspice -b vcore-vrm.cir」で実行でき、結果の vhi・vlo・vmin がこの画面の概算と比べられます。'; }
  else if (t.id === 'ioObj') { if (!v3on) { $('ioMsg').textContent = '3D 表示に切り替えてから押してください。'; return; } ioKind = 'obj'; $('ioText').value = v3.exportObj(); $('ioMsg').textContent = `3D モデル（OBJ 形式・${Math.round($('ioText').value.length / 1024)} KB・単位 mm）。FreeCAD や Blender で読み込めます。冷却機構は表示中のときだけ含まれます。`; }
  else if (t.id === 'ioPro') { ioKind = 'pro'; $('ioText').value = kicadProject(); $('ioMsg').textContent = 'KiCad の設計ルール。gpu-board.kicad_pro として .kicad_pcb と同じフォルダに置いてください。'; }
  else if (t.id === 'btnIO' || t.id === 'ioJson') { ioKind = 'json'; $('ioText').value = JSON.stringify(saveData()); $('ioMsg').textContent = 'JSON を表示中'; if (!$('io').open) $('io').showModal(); }
  else if (t.id === 'ioKicad') { ioKind = 'kicad'; $('ioText').value = exportKicad(S.board); $('ioMsg').textContent = `KiCad 形式を表示中（${Math.round($('ioText').value.length / 1024)} KB）。開いたら B キーでゾーンを塗りつぶしてください。`; }
  else if (t.id === 'ioSave') saveFile();
  else if (t.id === 'ioCopy') { navigator.clipboard.writeText($('ioText').value).then(() => { $('ioMsg').textContent = 'コピーしました'; }, () => { $('ioText').select(); $('ioMsg').textContent = '選択しました。Ctrl+C でコピーしてください'; }); }
  else if (t.id === 'ioLoad') { if (run) return; try { loadText($('ioText').value); $('io').close(); } catch (err) { $('ioMsg').textContent = '読み込めません: ' + err.message; } }
  else if (t.id === 'ioClose') $('io').close();
});
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.layer) { S.layerVis[+d.layer] = t.checked; dirty = true; }
  else if (d.show) { S.show[d.show] = t.checked; refresh(); }
  else if (t.id === 'alt') swapPart(PART[t.value], $('altAll').checked);
  else if (t.id === 'gPreset') fillGen();
  else if (t.id === 'speed') speed = parseFloat(t.value);
  else if (t.id === 'live') liveRoute = t.checked;
  else if (t.id === 'oRegions') opts.regions = t.checked; else if (t.id === 'oPack') opts.pack = t.checked; else if (t.id === 'oTune') opts.tune = t.checked; else if (t.id === 'oStep') opts.step = t.checked;
  else if (t.id === 'oEffort') opts.effort = parseFloat(t.value);
  else if (t.id === 'oThermal') opts.thermal = t.checked;
  else if (t.id === 'pRll' || t.id === 'pFsw' || t.id === 'pRac') { const v = parseFloat(t.value); if (!(v >= 0)) return; if (t.id === 'pRll') PDN.rLL = Math.min(1, v) * 1e-3; else if (t.id === 'pRac') PDN.rAC = Math.min(1.5, v) * 1e-3; else PDN.fsw = Math.max(300, Math.min(1000, v)) * 1e3; renderStats(); renderCompare(); }
  else if (/^t(Amb|Eff|Mem|K|Rjc)$/.test(t.id)) { // 熱の前提
    const v = parseFloat(t.value); if (!(v > 0)) return;
    if (t.id === 'tAmb') S.cool.amb = v; else if (t.id === 'tEff') S.cool.eff = Math.min(0.99, Math.max(0.5, v / 100)); else if (t.id === 'tMem') S.cool.memW = v; else if (t.id === 'tRjc') S.cool.rjc = Math.min(0.2, v); else S.cool.kPad = v;
    refreshAll();
  }
  else if (t.id === 'htIn') { // 高さの手入力（同じ型番の部品すべてに効く）
    const p = [...S.sel][0].part, v = parseFloat(t.value);
    if (v > 0 && v <= 40) { p.ht = v; p.htUser = true; (S.board.meta.heights = S.board.meta.heights || {})[p.id] = v; refreshAll(); toast(`${p.pn} の高さを ${v} mm にしました（この基板に保存されます）`); }
  }
  else if (t.id === 'cHeat') { S.cool.heat = t.checked; refreshAll(); }
  else if (t.id === 'cOn') { S.cool.on = t.checked; refreshAll(); }
  else if (t.id === 'cCut') { S.cool.cut = t.checked; refreshAll(); }
  else if (t.id === 'cSolid') { S.cool.solid = t.checked; refreshAll(); }
  else if (t.id === 'cColor') { S.cool.color = t.value; refreshAll(); }
  else if (t.id === 'back') { S.back = t.value; if (v3on) v3.setBack(S.back); }
  else if (t.id === 'dof') { if (v3on) { v3.dof = t.checked ? 0.0045 : 0; v3.dirty = true; } }
  else if (t.id === 'cStep') { S.cool.step = t.checked; $('cStepBox').hidden = !t.checked; refreshAll(); }
  else if (t.id === 'cBack') { S.cool.backOn = t.checked; refreshAll(); }
  else if (t.id === 'cFans') { S.cool.fans = +t.value; refreshAll(); }
  else if (t.id === 'cFanPos') { S.cool.fanPos = t.value; refreshAll(); }
  else if (t.id === 'cType') { S.cool.type = t.value; for (const id of ['cFin', 'cPipes', 'cFanPos']) $(id).disabled = t.value === 'liquid'; for (const id of ['cFlow', 'cFlowDir']) $(id).disabled = t.value !== 'liquid'; refreshAll(); }
  else if (t.id === 'cFlowDir') { S.cool.flowDir = t.value; refreshAll(); }
  else if (t.id === 'quality') { S.lite = t.value === 'lite'; if (v3on) v3.setLite(S.lite); dirty = true; }
  else if (t.id === 'finish') { S.finish = t.value; if (v3on) { v3.finish = S.finish; v3.paint(S); } }
  else if (t.id === 'ioFile' && t.files[0]) { const fr = new FileReader(); fr.onload = () => { try { loadText(String(fr.result)); $('io').close(); } catch (err) { $('ioMsg').textContent = '読み込めません: ' + err.message; } t.value = ''; }; fr.readAsText(t.files[0]); }
});
$('libq').addEventListener('input', renderLibrary);
$('netq').addEventListener('input', renderNets);
for (const [id, key] of [['cBase', 'base'], ['cFin', 'fin'], ['cMem', 'mem'], ['cVrm', 'vrm'], ['cInd', 'ind'], ['cBackGap', 'back'], ['cPipes', 'pipes'], ['cRpm', 'rpm'], ['cFlow', 'flow']]) $(id).addEventListener('input', e => { S.cool[key] = parseFloat(e.target.value); $(id + 'V').textContent = id === 'cPipes' ? S.cool[key] + ' 本' : id === 'cFlow' ? S.cool[key].toFixed(1) + ' L/分' : id === 'cRpm' ? Math.round(S.cool[key] * 100) + '%' : S.cool[key].toFixed(1) + ' mm'; if (S.cool.on) { renderStats(); if (v3on) { v3.heat = S.cool.heat && S.coolInfo ? S.coolInfo.heat.T : null; v3.setCooler(S.coolInfo); } dirty = true; } });
$('seek').addEventListener('input', e => { if (rec && !run) { replay = false; $('btnReplay').textContent = '▶'; showFrame(+e.target.value); } });
$('explode').addEventListener('input', e => { if (v3) { v3.explode = parseFloat(e.target.value); v3.sync(); } });
document.addEventListener('keydown', e => {
  if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  const k = e.key.toLowerCase();
  if (man && /^[1-4]$/.test(k)) { manLayer(+k - 1); return; }
  if (man && (k === 'backspace' || ((e.ctrlKey || e.metaKey) && k === 'z'))) { e.preventDefault(); manBack(); return; }
  if ((e.ctrlKey || e.metaKey) && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); doRedo(); }
  else if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); doUndo(); }
  else if (k === 'r') rotateSel(); else if (k === 'f') flipSel();
  else if (k === 'delete' || k === 'backspace') { e.preventDefault(); if (!S.sel.size && pinNet) ripPinned(); else deleteSel(); }
  else if (k === 'x') setTool('route');
  else if (k === 't') $('btnXray').click();
  else if (k === 'enter' && man) endMan();
  else if (k === 'v') setTool('select'); else if (k === 'w') setTool('wire');
  else if (k === 'b') $('btnBack').click();
  else if (k === '3') toggle3d();
  else if (k === ' ' && run) { e.preventDefault(); $('btnPause').click(); }
  else if (k === 'escape' && man) endMan();
  else if (k === 'escape') { S.ghost = null; S.wire = null; S.sel.clear(); pinNet = S.hiNet = null; renderInspector(); dirty = true; }
});

function resize() {
  const r = cv.parentElement.getBoundingClientRect();
  S.dpr = Math.min(2, window.devicePixelRatio || 1); S.cw = Math.max(50, r.width); S.ch = Math.max(50, r.height);
  cv.width = Math.round(S.cw * S.dpr); cv.height = Math.round(S.ch * S.dpr); dirty = true;
  if (v3on) v3.resize(S.cw, S.ch, S.dpr);
}
new ResizeObserver(() => { const first = !S.cw; resize(); if (first && S.board) fit(); }).observe(cv.parentElement);

let frameNo = 0;
const CAM = { scatter: -0.55, anneal: -0.15, route: 0.4, flip: 0.4, top: -0.3 };
function frame(now) {
  if (run && playing) {
    if (!stepWait) { elapsed += 1000 / 60; clock(elapsed); }
    let r;
    try { r = run.next(); } catch (err) { console.error(err); r = { done: true }; }
    if (r.done) finish('完了。部品をつかんで調整できます。シークバーで作成の過程を巻き戻せます。');
    else if (rec && !stepWait) { recFrame(); $('seek').value = (Math.max(0, STAGES.findIndex(q => q[0] === curStage)) + Math.min(1, stageProg)) * 200; }
    if (v3on && !userCam && run && CAM[curStage] != null) { v3.az += (CAM[curStage] - v3.az) * 0.025; v3.dirty = true; }   // 段階ごとに見る角度を変える
    dirty = true;
  } else if (replay && rec) {
    const n = Math.min(rec.frames.length - 1, recPos + Math.max(1, Math.round(speed)));
    showFrame(n);
    if (n >= rec.frames.length - 1) { replay = false; $('btnReplay').textContent = '▶'; refreshAll(); }
  }
  S.time = now / 1000;
  if (S.show.flow && S.show.zones && !v3on && !document.hidden && (frameNo++ & 1)) dirty = true;
  if (v3on) {
    if (dirty) { dirty = false; v3.xray = man && man.l !== (v3.side() === 'B' ? 3 : 0) ? man.l : S.xray ? 'all' : null; v3.sync(S); }
    if (run && playing && now - v3.texAt > 450) v3.paint(S);
    v3.step();
    if (!v3.busy) { if (v3.dirty || (v3.spinning && !document.hidden)) v3.render(); else v3.refine(); }
  } else if (dirty) { dirty = false; draw(ctx, S); }
  requestAnimationFrame(frame);
}

// ───────── 起動 ─────────
$('stages').innerHTML = STAGES.map(([id, t]) => `<li data-s="${id}">${t}</li>`).join('');
$('gPreset').innerHTML = Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join('');
$('gPreset').value = 'highend';
fillGen(); renderLibrary(); renderLayers(); resize();
toggle3d(true);
setBoard(generateGPU(PRESETS.highend));
stage('', 'リファレンス配置を表示中。部品はつかんで動かせます。「自動レイアウト」で 計画・整列 → 焼きなまし → 配線 → 裏面確認 を実行します。');
requestAnimationFrame(frame);
window.__pcb = { S, play, autoLayout, get v3() { return v3; } };
$('wlegend').addEventListener('click', e => { const t = e.target.closest('button[data-r]'); if (!t) return; S.ratRole = S.ratRole === t.dataset.r ? null : t.dataset.r; refresh(); if (v3on) v3.sync(S); });
