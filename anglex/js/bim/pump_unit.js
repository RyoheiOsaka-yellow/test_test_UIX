// ポンプユニット架台（2 段）: 奥に背の高い段（上段のヘッダー管を受ける）、手前に低い段（中段のヘッダー管を受ける）、
// 下にポンプを据える土台。寸法は柱の芯々。冷却水ポンプユニットの製作図（架台図・組立図）の形をもとにした型で、
// 全長・スパン数・奥行・高さ・鋼材・配管を変えられる。families.js の末尾で registerPumpUnit() を呼んで登録する。
import { parseSpec, sectionOutline, sectionBox } from '../geo/profiles.js';
import { pipeOD } from '../data/sections.js';

const HOLE_FOR = { M10: 12, M12: 15, M16: 19, M20: 24, M24: 28 };
export const PUMP_UNIT_DEFAULT = { L: 3740, bays: 2, D1: 1150, D2: 600, H1: 1500, H2: 1050 };
const nums = (s, def = []) => { const a = String(s ?? '').split(/[,、\s]+/).map(Number).filter(v => isFinite(v) && v > 0); return a.length ? a : def; };

export function registerPumpUnit({ reg, place, xform, xdir, DIR, P, num, int, sel, bool, spec, uboltFor, uboltR, boltDims }) {
  const text = (key, label, def, extra = {}) => ({ key, label, type: 'text', default: def, scope: 'type', group: '寸法', ...extra });
  reg({
    id: 'pump_unit', name: 'ポンプユニット架台', category: '架台', ifc: 'IfcElementAssembly', markPrefix: 'PU', icon: '⊞',
    params: [
      num('L', '全長 L（柱の芯々）', 3740, { scope: 'instance' }), int('bays', 'スパンの数', 2),
      num('D1', '奥の奥行 D1（上段・柱の芯々）', 1150, { scope: 'instance' }), num('D2', '手前の奥行 D2（中段・柱の芯々。0 にすると 1 段の架台）', 600, { scope: 'instance', min: 0 }),
      num('H1', '上段の高さ H1（床から）', 1500, { scope: 'instance' }), num('H2', '中段の高さ H2（床から）', 1050, { scope: 'instance' }),
      spec('colSpec', '柱・土台・つなぎ梁', 'H-100x100x6x8'), spec('beamSpec', '桁（長手の梁）', 'C-100x50x5x7.5'), spec('subSpec', '小梁・ポンプ受け', 'L-65x65x6'), spec('supSpec', '配管受け', 'L-50x50x6'),
      num('subInset', '小梁の位置（柱の芯から）', 330), num('baseSplit', '土台の中桁の位置（奥の柱の芯から）', 1000),
      text('rails', 'ポンプ受けの位置（スパンごと・柱の芯から）', '267.5,792.5,1077.5,1602.5'), text('pumps', 'ポンプ・配管受けの中心（スパンごと）', '530,1340'),
      bool('drawPumps', 'ポンプを描く（参考の箱）', true), num('supH', '配管受けの高さ（土台の上から）', 350), num('supW', '配管受けの幅', 300),
      text('pipesTop', '上段の配管（スパンごと）', '150A,100A', { group: '配管' }), num('pipeTopZ', '上段の配管の位置（奥の柱の芯から）', 870, { group: '配管' }), text('pipesMid', '中段の配管', '200A', { group: '配管' }), num('pipeMidZ', '中段の配管の位置（中の柱の芯から）', 400, { group: '配管' }), P.ubolt,
      sel('anchorM', 'アンカー', [['M12', 'M12'], ['M16', 'M16'], ['M20', 'M20（ケミカル）']], 'M20'), num('plateT', 'アンカー板の厚さ', 8), num('plateW', 'アンカー板の大きさ', 100), num('anchorE', 'アンカーの位置（柱の芯から）', 100), bool('anchorDraw', 'アンカーを描画', true),
      P.weldSize, P.material, { ...P.finish, default: 'PAINT' }],
    parts(p) {
      const parts = []; const cs = parseSpec(p.colSpec), bs = parseSpec(p.beamSpec), ss = parseSpec(p.subSpec), us = parseSpec(p.supSpec); if (!cs || !bs || !ss || !us) return parts;
      const cb = sectionBox(cs), bb = sectionBox(bs); const hc = cb.h, bc = cb.w; const sA = ss.A || sectionBox(ss).w, uA = us.A || sectionBox(us).w; const ws = p.weldSize || 6;
      const n = Math.max(1, Math.round(p.bays) || 1); const bay = p.L / n; const two = p.D2 >= 200; /* 手前の段がある（2 段）か、奥の段だけ（1 段）か */ const D = p.D1 + (two ? p.D2 : 0); const ox = -p.L / 2, oz = -D / 2; const hb = hc; /* 土台の高さ */ const fin = { finish: p.finish, material: p.material };
      const H1 = Math.max(p.H1, hb + 200), H2 = Math.min(Math.max(p.H2, hb + 200), H1); const split = two ? Math.min(Math.max(p.baseSplit, 2 * bc), D - 2 * bc) : D;
      const r1 = v => Math.round(v * 10) / 10; const mem = (name, sp, length, pl, group, role) => { const m = { kind: 'member', name, spec: sp, length: r1(length), holes: [], ...fin, pl, group, role }; parts.push(m); return m; };
      // 溶接: 部材の端の全周。絵は長い 2 辺だけにして、長さは外周を持たせる（部材が多いので、線の数を抑える）
      const weldEnd = (m, end, group) => { const pts = sectionOutline(parseSpec(m.spec)); let per = 0; const edges = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]); per += len; edges.push({ a, b, len }); } edges.sort((u, v) => v.len - u.len); const use = edges.slice(0, 2); const z = end === 'end' ? m.length : 0; const axis = xdir(m.pl, DIR.Z); const n2 = end === 'end' ? axis.map(v => -v) : axis;
        for (const e of use) { const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], l = Math.hypot(dx, dy) || 1; parts.push({ kind: 'weld', weldType: 'fillet', size: ws, length: r1(per / use.length), from: xform(m.pl, [e.a[0], e.a[1], z]), to: xform(m.pl, [e.b[0], e.b[1], z]), n1: xdir(m.pl, [dy / l, -dx / l, 0]), n2, group, allAround: true, symbol: `○▷${ws}` }); } };
      const weldBoth = (m, group) => { weldEnd(m, 'start', group); weldEnd(m, 'end', group); };
      // 向きの決まり: 断面の高さ方向を上に。梁は上面を yTop にそろえ、幅の中心を柱の芯に置く
      const col = (name, gx, gz, y1) => mem(name, p.colSpec, y1 - hb, place([ox + gx, hb, oz + gz + hc / 2], DIR.Y, DIR.X), '柱', 'column');
      const alongX = (name, sp, x0, x1, gz, yTop, group, flip = false) => { const b = sectionBox(parseSpec(sp)); const cx = (b.x0 + b.x1) / 2; return flip ? mem(name, sp, x1 - x0, place([ox + x1, yTop - b.y1, oz + gz - cx], DIR.NX, DIR.Z), group, 'beam') : mem(name, sp, x1 - x0, place([ox + x0, yTop - b.y1, oz + gz + cx], DIR.X, DIR.NZ), group, 'beam'); };
      const alongZ = (name, sp, gx, z0, z1, yTop, group) => { const b = sectionBox(parseSpec(sp)); const cx = (b.x0 + b.x1) / 2; return mem(name, sp, z1 - z0, place([ox + gx - cx, yTop - b.y1, oz + z0], DIR.Z, DIR.X), group, 'beam'); };
      // 山形鋼: 水平の脚を上に（上面 = yTop）、垂直の脚を下に。面 A が上の面
      const angleZ = (name, sp, A, gx, z0, z1, yTop, group, role = 'support') => mem(name, sp, z1 - z0, place([ox + gx + A / 2, yTop, oz + z0], DIR.Z, DIR.NX), group, role);
      const angleX = (name, sp, A, x0, x1, gz, yTop, group, role = 'support') => mem(name, sp, x1 - x0, place([ox + x0, yTop, oz + gz - A / 2], DIR.X, DIR.Z), group, role);
      const gxs = Array.from({ length: n + 1 }, (_, i) => i * bay); const rows = two ? [0, p.D1, D] : [0, D]; const rowName = two ? ['奥', '中', '手前'] : ['奥', '手前'];
      // --- 土台（上面 = hb）: 長手 2 本は通し、つなぎは柱の列ごと、中桁はスパンごと ---
      const baseL = [alongX('土台 長手（奥）', p.colSpec, -bc / 2, p.L + bc / 2, 0, hb, '土台'), alongX('土台 長手（手前）', p.colSpec, -bc / 2, p.L + bc / 2, D, hb, '土台')];
      for (const [i, gx] of gxs.entries()) weldBoth(alongZ(`土台 つなぎ ${i + 1}`, p.colSpec, gx, bc / 2, D - bc / 2, hb, '土台'), '土台の溶接');
      if (two) for (let i = 0; i < n; i++) weldBoth(alongX(`土台 中桁 ${i + 1}`, p.colSpec, gxs[i] + bc / 2, gxs[i + 1] - bc / 2, split, hb, '土台'), '土台の溶接');
      void baseL;
      // --- 柱: 奥と中は上段まで、手前は中段まで ---
      for (const [i, gx] of gxs.entries()) rows.forEach((gz, r) => { const c = col(`柱 ${rowName[r]}-${i + 1}`, gx, gz, two && r === 2 ? H2 : H1); weldEnd(c, 'start', '柱脚の溶接'); });
      // --- 上段（奥〜中、上面 = H1）と中段（中〜手前、上面 = H2） ---
      // 桁は、柱のフランジの間に入れて、ウェブに突き当てて溶接する（以前はフランジの先の線で止まり、ウェブまで 47 mm あいていた）。桁の幅がフランジの間に入らない鋼材なら、フランジの先に当てる
      const inWeb = cs.kind === 'H' && bb.w <= hc - 2 * cs.t2 - 2; const gEnd = inWeb ? cs.t1 / 2 : bc / 2;
      const level = (tag, z0, z1, yTop, flip0) => { const subs = [];
        for (let i = 0; i < n; i++) { weldBoth(alongX(`${tag} 桁（${z0 === 0 ? '奥' : '中'}）${i + 1}`, p.beamSpec, gxs[i] + gEnd, gxs[i + 1] - gEnd, z0, yTop, tag, flip0), `${tag}の溶接`); weldBoth(alongX(`${tag} 桁（${z1 === D ? '手前' : '中'}）${i + 1}`, p.beamSpec, gxs[i] + gEnd, gxs[i + 1] - gEnd, z1, yTop, tag, false), `${tag}の溶接`); }
        for (const [i, gx] of gxs.entries()) weldBoth(alongZ(`${tag} つなぎ梁 ${i + 1}`, p.colSpec, gx, z0 + hc / 2, z1 - hc / 2, yTop, tag), `${tag}の溶接`);
        const inset = Math.min(p.subInset, bay / 2 - sA); for (let i = 0; i < n; i++) for (const dx of (bay > 2.5 * inset ? [inset, bay - inset] : [bay / 2])) { const s = angleZ(`${tag} 小梁`, p.subSpec, sA, gxs[i] + dx, z0 + bb.w / 2, z1 - bb.w / 2, yTop, tag); s.z0 = z0 + bb.w / 2; s.gx = gxs[i] + dx; s.bay = i; weldBoth(s, `${tag}の溶接`); subs.push(s); }
        return subs; };
      const topSubs = level('上段', 0, p.D1, H1, true); const midSubs = two ? level('中段', p.D1, D, H2, true) : [];
      // --- 配管（参考）と U ボルト。配管は長手方向。小梁の上に載る ---
      const header = (nominal, x0, x1, gz, yTop, subs, group) => { const od = pipeOD(parseInt(nominal), 'SGP') || parseInt(nominal); const M = uboltFor(od, nominal); const R = uboltR(od, nominal); const bd = boltDims(M); const cy = yTop + R - bd.d / 2; parts.push({ kind: 'pipe', name: `配管 ${nominal}`, spec: 'SGP-' + nominal, length: r1(x1 - x0), finish: 'PIPE', pl: place([ox + x0, cy, oz + gz], DIR.X, DIR.Y), ref: true, group, nominal, od, insul: 0 });
        if (p.ubolt) for (const s of subs) { if (s.gx < x0 - 1 || s.gx > x1 + 1) continue; parts.push({ kind: 'ubolt', name: `Uボルト ${M}（${nominal}）`, M, od, nominal, insul: 0, plateT: ss.t || 6, pl: place([ox + s.gx, yTop, oz + gz], DIR.X, DIR.Z), group, holeD: bd.hole, pitch: 2 * R }); for (const sg of [-1, 1]) s.holes.push({ face: 'A', z: r1(gz - s.z0 + sg * R), s: sA / 2, d: bd.hole, kind: 'ubolt' }); } };
      const tops = String(p.pipesTop || '').split(/[,、\s]+/).filter(Boolean).map(s => s.replace(/@.*$/, '')); if (tops.length) for (let i = 0; i < n; i++) { const nom = tops[Math.min(i, tops.length - 1)]; header(nom, gxs[i] + 180, gxs[i + 1] - 180, Math.min(p.pipeTopZ, p.D1 - 120), H1, topSubs.filter(s => s.bay === i), '上段の配管'); }
      const mids = String(p.pipesMid || '').split(/[,、\s]+/).filter(Boolean).map(s => s.replace(/@.*$/, '')); if (mids.length && two) header(mids[0], 180, p.L - 180, p.D1 + Math.min(p.pipeMidZ, p.D2 - 100), H2, midSubs, '中段の配管');
      // --- ポンプ受け（土台の奥の区画）とポンプ（参考の箱）、据付ボルト ---
      const railX = nums(p.rails).filter(v => v < bay); const pumpX = nums(p.pumps).filter(v => v < bay); const railZ0 = bc / 2, railZ1 = split - bc / 2; const pumpD = two ? split : Math.min(split, 1000);
      for (let i = 0; i < n; i++) for (const dx of railX) { const r = angleZ('ポンプ受け', p.subSpec, sA, gxs[i] + dx, railZ0, railZ1, hb, 'ポンプ受け'); for (const hz of [80, pumpD - 80]) { r.holes.push({ face: 'A', z: r1(hz - railZ0), s: sA / 2, d: 20, kind: 'joint' }); if (p.drawPumps) parts.push({ kind: 'bolt', name: 'ボルト M16（ポンプ据付）', M: 'M16', L: 70, pl: place([ox + gxs[i] + dx, hb + 30, oz + hz], DIR.NY, DIR.X), group: 'ポンプ据付' }); } weldBoth(r, '土台の溶接'); }
      if (p.drawPumps) for (let i = 0; i < n; i++) for (const dx of pumpX) parts.push({ kind: 'custom', custom: 'box', name: 'ポンプ（参考）', w: Math.min(420, bay / (pumpX.length + 0.5)), d: Math.min(880, pumpD - 2 * bc), h: 460, pl: place([ox + gxs[i] + dx, hb + 30, oz + pumpD / 2], DIR.Y, DIR.X), ref: true, nonSteel: true, mass: 0, areaM2: 0, finish: 'CAST', group: 'ポンプ' });
      // --- 配管受け（土台の手前の区画）: 2 本の脚と横材の門形。脚は土台に渡した受け材の上 ---
      const supZ = Math.min(split + 440, D - 200); if (two) for (let i = 0; i < n; i++) for (const dx of pumpX) { const xa = gxs[i] + dx - p.supW / 2, xb = gxs[i] + dx + p.supW / 2;
        for (const x of [xa, xb]) { weldBoth(angleZ('配管受け 土台', p.supSpec, uA, x, split + bc / 2, D - bc / 2, hb, '配管受け'), '配管受けの溶接'); const post = mem('配管受け 脚', p.supSpec, p.supH, place([ox + x - uA / 2, hb, oz + supZ + uA / 2], DIR.Y, DIR.X), '配管受け', 'support'); weldEnd(post, 'start', '配管受けの溶接'); }
        const bar = angleX('配管受け 横材', p.supSpec, uA, xa - uA / 2, xb + uA / 2, supZ, hb + p.supH + (us.t || 6), '配管受け'); weldBoth(bar, '配管受けの溶接'); }
      // --- アンカー板（各スパンの内側の四隅）とアンカー ---
      const t = p.plateT, w = p.plateW, e = p.anchorE, hd = HOLE_FOR[p.anchorM] || 24; for (let i = 0; i < n; i++) for (const ax of [gxs[i] + e, gxs[i + 1] - e]) for (const az of [e, D - e]) { parts.push({ kind: 'plate', name: 'アンカー板', spec: `PL-${t}x${w}x${w}`, length: w, holes: [{ face: 'face', z: w / 2, s: w / 2, d: hd, kind: 'anchor' }], ...fin, pl: place([ox + ax - w / 2, 0, oz + az - w / 2], DIR.Z, DIR.X), group: 'ベース', role: 'base' }); if (p.anchorDraw) parts.push({ kind: 'anchor', name: `アンカー ${p.anchorM}`, M: p.anchorM, plateT: t, pl: place([ox + ax, 0, oz + az], DIR.Y, DIR.X), group: 'アンカー', site: true }); }
      return parts;
    },
  });
}
