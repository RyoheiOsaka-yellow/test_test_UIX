// 3D 内のコンテキストバー: 触った部材／部品の横に「足りないものを足す」操作を出す
// （同じ部材を隣に追加 / 穴 / 溶接 / ファミリ固有の追加（方杖・アンカー・配管…） / 関連寸法の微調整 / 軸ロック移動 / 単独表示 / ズレ補正）
import { $, h, toast, promptDialog, confirmDialog } from './common.js';
import { partLabel } from './labels.js';
import * as THREE from 'three';
import { weldInstructionDialog, cutInstructionDialog, holeInstructionDialog, openAlign } from './review.js';
import { detectMisalignment } from '../bim/review.js';
import { cadRole } from '../viewer/scene.js';
import { openExplode } from './explode.js';
import { checkParams } from '../bim/validate.js';

// 部品の役割 → 関係する寸法パラメータ（名前のヒューリスティック）
const RELATED = { column: /^(H|L|colSpec|spec|t)$/, beam: /^(W|L|beamSpec|spec|overhang|B)$/, base: /^(base|anchor|t|W|H)/, brace: /^(brace|A|H|L)/, support: /^(L|A|spec|rodM|rodL|t|B)$/, pipe: /^(pipes|pipeKind|ubolt|od|nominal)$/, ubolt: /^(pipes|ubolt|od)$/, anchor: /^anchor/, rod: /^(rod|d|L)/, band: /^(od|t|B|d|L1|L2)$/, plate: /^(t|W|H|cols|rows|pitch|holeD|slot)/, steel: /^(spec|L|W|H|A|t)$/ };

// 元に戻す・やり直すのあと: 帯を同じ場所で作り直す（古い寸法が残らないように）
export function refreshContextBar(app) { const c = app.ctx, el = document.querySelector('.ctx-bar'); if (!c || !el) return; const at = [el.style.left, el.style.top]; const inst = app.model.getInstance(c.inst.id); if (!inst) { hideContextBar(app); return; } const n = app.instanceParts(inst).length; const idx = c.partIndex != null && c.partIndex < n ? c.partIndex : null; showContextBar(app, { inst, partIndex: idx }); const b = document.querySelector('.ctx-bar'); if (b) { [b.style.left, b.style.top] = at; } }
export function hideContextBar(app) { const el = document.querySelector('.ctx-bar'); if (el) el.remove(); app.ctx = null; app.hideAttachGhost?.(); }

export function showContextBar(app, { inst, partIndex = null, part = null, x = 0, y = 0, anchor = null, avoid = null }) {
  if (app.v3) return; /* v3 は文字の帯を出さない（見えない帯が Esc を 1 回ぶん食わないように、状態も持たない） */ if (app.v3 && partIndex == null && part == null) return; // v3: 部材を選んだときは輪（ハロー）と取っ手を出すので、文字の帯は出さない
  hideContextBar(app); const stage = $('#d3stage') || $('#stage'); if (!stage || !inst) return; const editable = app.role() === 'A';
  const fam = app.model.familyOf(inst); const type = app.model.getType(inst.typeId); const p = app.model.resolved(inst); const parts = app.instanceParts(inst); const pt = part || (partIndex != null ? parts[partIndex] : null);
  const role = pt ? cadRole(pt) : null; app.ctx = { inst, partIndex, part: pt };
  const bar = h('div', { class: 'ctx-bar', onClick: e => e.stopPropagation() });
  bar.append(h('div', { class: 'ctx-head' }, h('b', {}, inst.mark), ' ', h('span', { class: 'muted' }, type.name), pt ? h('span', { class: 'chip', style: { marginLeft: '6px' } }, `${partLabel(pt)}${pt.spec ? ' ' + pt.spec : ''}`) : h('span', { class: 'chip ghost', style: { marginLeft: '6px' } }, '部材全体（もう一度クリックで部品を選択）'), h('button', { class: 'icon-btn', title: '閉じる', 'aria-label': '閉じる', onClick: () => hideContextBar(app) }, '✕')));
  const row1 = h('div', { class: 'ctx-row' });
  // 1) 足す
  row1.append(h('button', { class: 'btn sm primary', disabled: !editable, title: '同じタイプの部材を隣（X 方向）に追加', onClick: () => app.addAdjacent(inst.id) }, '＋ 同じ部材を隣に'));
  row1.append(h('button', { class: 'btn sm', disabled: !editable, title: 'この部品に穴を追加（面・径・ピッチ・端あき）', onClick: () => holeInstructionDialog(app, inst, { id: 'hole:manual', partIndex: partIndex ?? parts.findIndex(q => ['member', 'plate'].includes(q.kind) && !q.ref), hole: pt?.holes?.[0] || null }) }, '＋ 穴'));
  row1.append(h('button', { class: 'btn sm', disabled: !editable, title: '端部溶接／脚長・工場/現場を指示', onClick: () => weldInstructionDialog(app, inst, { id: 'weld:manual' }) }, '＋ 溶接'));
  if (fam.id === 'wire_frame') row1.append(h('button', { class: 'btn sm', 'data-act': 'wire', disabled: !editable, title: '骨格の線を足す・直す（部材と端部は自動で組み直します）', onClick: () => import('./skeleton.js').then(x => x.openWireDialog(app, { inst })) }, '基準線を編集'), h('button', { class: 'btn sm', 'data-act': 'wire-draw', disabled: !editable, title: '3D の中をクリックして線を引き足す', onClick: () => { hideContextBar(app); import('./wireDraw.js').then(x => x.startWireDraw(app, { inst })); } }, '線を引き足す'));
  if (parts.some(q => q.kind === 'member' && !q.ref)) row1.append(h('button', { class: 'btn sm', 'data-act': 'cut', disabled: !editable, title: '端部を斜め切りにする（始端・終端、向きと角度）', onClick: () => cutInstructionDialog(app, inst, { partIndex }) }, '斜め切り'));
  const adds = familyAdds(app, inst, fam, p); if (adds.length && editable) { const pop = h('div', { class: 'ctx-pop' }, ...adds.map(a => h('button', { class: 'btn sm', onClick: () => { a.run(); hideContextBar(app); } }, a.label))); row1.append(h('div', { class: 'ctx-menu' }, h('button', { class: 'btn sm', onClick: e => { e.stopPropagation(); pop.classList.toggle('open'); } }, '＋ 足す ▾'), pop)); }
  bar.append(row1);
  // 2) 関連寸法（±5mm ステッパー）
  const rel = fam.params.filter(d => ['length', 'number', 'int'].includes(d.type) && (!role || !RELATED[role] || RELATED[role].test(d.key))).slice(0, 5);
  if (rel.length) { const row2 = h('div', { class: 'ctx-row dims' }, h('span', { class: 'muted small' }, '寸法')); for (const d of rel) { const cur = p[d.key]; const inp = h('input', { type: 'number', value: cur, step: d.type === 'int' ? 1 : 5, disabled: !editable, title: `${d.label}（${d.scope === 'instance' ? 'インスタンス' : 'タイプ: 同タイプ全てに反映'}）` }); const apply = v => { const c = checkParams(fam, { ...type.params, ...inst.params }, { [d.key]: v }, { model: app.model }); if (c.problem) { toast(c.problem + '。元の値に戻しました', 'warn', 6000); inp.value = cur; return; } v = c.patch[d.key]; if (d.scope === 'instance') { app.model.updateInstance(inst.id, { params: { [d.key]: v } }); app.rebuildInstance(inst); } else { app.model.updateType(type.id, { [d.key]: v }); app.rebuildInstancesOfType(type.id); } app.refreshProps(); };
      // 入れる前の確かめ: 空・数でない入力は元の値へ戻す。下限（定義があればその値、なければ 0。もともとマイナスの寸法は下限なし）より小さくしない。− を押し続けても 0 より下へ行かない
      const dname = d.label.replace(/（.*?）/, ''); const lo = Number.isFinite(d.min) ? d.min : (typeof cur === 'number' && cur < 0 ? -Infinity : 0); const hi = Number.isFinite(d.max) ? d.max : Infinity; let last = cur;
      const tryApply = raw => { const s = String(raw).trim(); let v = +s; if (s === '' || !Number.isFinite(v)) { inp.value = last; toast('数を入れてください。元の値に戻しました', 'warn'); return; } if (d.type === 'int') v = Math.round(v); if (v < lo) { v = lo; toast(`「${dname}」は ${lo} より小さくできません`, 'warn'); } else if (v > hi) { v = hi; toast(`「${dname}」は ${hi} より大きくできません`, 'warn'); } inp.value = v; if (v === last) return; last = v; apply(v); };
      inp.addEventListener('change', () => tryApply(inp.value)); row2.append(h('label', { class: 'ctx-dim' }, h('span', {}, d.label.replace(/（.*?）/, '')), h('button', { class: 'tiny', disabled: !editable, title: d.type === 'int' ? '1 減らす' : '5 mm 減らす', 'aria-label': `${d.label.replace(/（.*?）/, '')}を${d.type === 'int' ? '1' : '5 mm'} 減らす`, onClick: () => tryApply((Number.isFinite(+inp.value) && inp.value !== '' ? +inp.value : +last) - (d.type === 'int' ? 1 : 5)) }, '−'), inp, h('button', { class: 'tiny', disabled: !editable, title: d.type === 'int' ? '1 増やす' : '5 mm 増やす', 'aria-label': `${d.label.replace(/（.*?）/, '')}を${d.type === 'int' ? '1' : '5 mm'} 増やす`, onClick: () => tryApply((Number.isFinite(+inp.value) && inp.value !== '' ? +inp.value : +last) + (d.type === 'int' ? 1 : 5)) }, '＋'), h('span', { class: 'scope' }, d.scope === 'instance' ? 'I' : 'T'))); } bar.append(row2); }
  // 3) 移動（軸ロック）・表示
  const row3 = h('div', { class: 'ctx-row' });
  if (editable) { row3.append(h('span', { class: 'muted small' }, '移動'), ...[['x', 'X'], ['y', 'Y（上下）'], ['z', 'Z'], ['all', '自由']].map(([a, l]) => h('button', { class: 'btn sm' + (app.gizmoAxis === a && app.gizmoMode === 'translate' ? ' on' : ''), title: `${l} 方向だけに 5mm 刻みで移動。移動後に 10mm 以内の隙間は自動で密着`, onClick: () => { app.setGizmoAxis(a); bar.querySelectorAll('.ctx-row:nth-child(3) .btn').forEach(b => b.classList.remove('on')); } }, l))); }
  row3.append(h('button', { class: 'btn sm' + (app.isolated && app.isolated.instId === inst.id ? ' on' : ''), title: 'この部品だけ表示', disabled: partIndex == null, onClick: () => { app.isolatePart(app.isolated && app.isolated.instId === inst.id ? null : { instId: inst.id, index: partIndex }); } }, '単独表示'), h('button', { class: 'btn sm', onClick: () => app.viewer.focusOn(app.groups.get(inst.id)) }, '中央へ'), h('button', { class: 'btn sm', onClick: () => openExplode(app) }, '分解図'));
  // 取付先へスナップ（配管を持つ他の部材へ）
  const targets = app.model.instances.filter(i => i.id !== inst.id).map(i => ({ i, refs: app.pipeRefsOf(i), d: Math.hypot(...i.pos.map((v, k) => v - inst.pos[k])) })).filter(t => t.refs.length).sort((a, b) => a.d - b.d).slice(0, 6);
  const fits = app.pipeFitParam(inst); // 口径パラメータ（pipes / od / nominal）があれば、取付と同時に口径も合わせる
  if (targets.length && editable) { const pop = h('div', { class: 'ctx-pop' }, fits ? h('div', { class: 'muted small', style: { padding: '2px 6px' } }, `取付先の口径に「${fits.label}」も合わせます（Uボルト穴ピッチ・配管位置が同時に揃う）`) : null, ...targets.map(({ i, d, refs }) => h('button', { class: 'btn sm', title: 'ホバーで結果をプレビュー（半透明）、クリックで確定', onMouseenter: () => app.previewAttach(inst.id, i.id), onMouseleave: () => app.hideAttachGhost(), onClick: () => { app.attachTo(inst.id, i.id); hideContextBar(app); } }, `${i.mark} ${app.model.getType(i.typeId).name} — 配管 ${[...new Set(refs.map(r => r.nominal || Math.round(r.od) + 'φ'))].join('/')}（${Math.round(d / 100) / 10} m）`))); row3.append(h('div', { class: 'ctx-menu' }, h('button', { class: 'btn sm', title: '選んだ部材の配管へ、向きを合わせて取り付ける（空いている位置へ）。口径パラメータがあれば同時に合わせる', onClick: e => { e.stopPropagation(); pop.classList.toggle('open'); } }, (fits ? '配管へ取付（口径も合わせる）' : '配管へ取付') + ' ▾'), pop));
    const apop = h('div', { class: 'ctx-pop' }, h('div', { class: 'muted small', style: { padding: '2px 6px' } }, '配管に沿って n 体を等間隔に（先頭はこの部材、残りは複製）。本数と重量・見積が一度に出ます'), ...targets.map(({ i, d, refs }) => h('button', { class: 'btn sm', onClick: () => { hideContextBar(app); app.arrayAlongPipe(inst.id, i.id); } }, `${i.mark} 配管 ${[...new Set(refs.map(r => r.nominal || Math.round(r.od) + 'φ'))].join('/')}（${Math.round(d / 100) / 10} m）`))); row3.append(h('div', { class: 'ctx-menu' }, h('button', { class: 'btn sm', title: 'サポート間隔を指定して配管上に等ピッチで配置', onClick: e => { e.stopPropagation(); apop.classList.toggle('open'); } }, '等ピッチ配置 ▾'), apop)); }
  // 逆方向: この部材が配管（支持対象）なら、近くの支持金具をこの配管へ呼び寄せる
  const myRefs = app.pipeRefsOf(inst).filter(r => !r.pt.ref);
  if (myRefs.length && editable) { const sup = app.model.instances.filter(i => i.id !== inst.id && app.pipeFitParam(i)).map(i => ({ i, d: Math.hypot(...i.pos.map((v, k) => v - inst.pos[k])) })).sort((a, b) => a.d - b.d).slice(0, 6); if (sup.length) { const pop = h('div', { class: 'ctx-pop' }, h('div', { class: 'muted small', style: { padding: '2px 6px' } }, `この配管 ${[...new Set(myRefs.map(r => r.nominal))].join('/')} に合わせて支持金具を取り付けます`), ...sup.map(({ i, d }) => h('button', { class: 'btn sm', title: 'ホバーで結果をプレビュー（半透明）、クリックで確定', onMouseenter: () => app.previewAttach(i.id, inst.id), onMouseleave: () => app.hideAttachGhost(), onClick: () => { app.attachTo(i.id, inst.id); hideContextBar(app); } }, `${i.mark} ${app.model.getType(i.typeId).name}（${Math.round(d / 100) / 10} m）`))); row3.append(h('div', { class: 'ctx-menu' }, h('button', { class: 'btn sm', title: '選んだ支持金具の口径をこの配管に合わせ、ここへ取り付ける', onClick: e => { e.stopPropagation(); pop.classList.toggle('open'); } }, '支持金具をここへ ▾'), pop)); } }
  let alerts = []; try { alerts = detectMisalignment(app).filter(a => a.instIds.includes(inst.id)); } catch { }
  if (alerts.length) row3.append(h('button', { class: 'btn sm danger', title: alerts.map(a => a.label).join('\n'), onClick: () => openAlign(app) }, `ズレ ${alerts.length} → 補正`));
  bar.append(row3);
  // 位置: クリック位置の右下。はみ出しは補正
  stage.append(bar); const r0 = stage.getBoundingClientRect(); /* 使える高さは、画面の下の道具の列・指示の入力欄の上まで（帯がボタンに被さって押せなくなるのを防ぐ） */
  const floor = [...stage.querySelectorAll('.d3-toolbar,.instr-box')].filter(e => e.offsetWidth && getComputedStyle(e).visibility !== 'hidden').map(e => e.getBoundingClientRect().top - r0.top).filter(t => t > r0.height * 0.5).reduce((a, b) => Math.min(a, b), r0.height); const r = { width: r0.width, height: floor };
  const dims = bar.querySelector('.ctx-row.dims'); if (dims && bar.offsetHeight > Math.min(r.height - 16, r.height * 0.62)) { /* 低い画面では、寸法の列をたたんでおく（押すと開く） */ const d = h('details', { class: 'ctx-fold' }, h('summary', {}, '寸法を変える')); dims.replaceWith(d); d.append(dims); d.addEventListener('toggle', () => { const t = parseFloat(bar.style.top) || 0; if (t + bar.offsetHeight > r.height - 8) bar.style.top = Math.max(8, r.height - bar.offsetHeight - 8) + 'px'; }); }
  const bw = bar.offsetWidth, bh = bar.offsetHeight; let left = x + 14, top = y + 14; if (anchor === 'center') { /* 中央へ寄せた部材の外側に置く（部材に被せない）: 右 → 左 → 下 → 上 の順で収まる場所、なければ下に寄せて収める */
    const a = avoid || { x0: r.width / 2 - 40, y0: r.height / 2 - 40, x1: r.width / 2 + 40, y1: r.height / 2 + 40 }; const cx = (a.x0 + a.x1) / 2, cy = (a.y0 + a.y1) / 2; const M = 8, G = 14;
    const cands = [[a.x1 + G, cy - bh / 2], [a.x0 - G - bw, cy - bh / 2], [cx - bw / 2, a.y1 + G], [cx - bw / 2, a.y0 - G - bh]]; let pick = null;
    for (const [l, t] of cands) { if (l >= M && t >= M && l + bw <= r.width - M && t + bh <= r.height - M) { pick = [l, t]; break; } }
    if (!pick) pick = [Math.max(M, Math.min(r.width - bw - M, cx - bw / 2)), Math.max(M, Math.min(r.height - bh - M, a.y1 + G))];
    bar.style.left = Math.round(pick[0]) + 'px'; bar.style.top = Math.round(pick[1]) + 'px'; return bar; } if (left + bw > r.width - 8) left = Math.max(8, x - bw - 14); if (top + bh > r.height - 8) top = y - bh - 14 >= 8 ? y - bh - 14 : Math.max(8, r.height - bh - 8); /* 下にはみ出すときはカーソルの上へ（カーソルの真下に被せない: ダブルクリックが届くように） */ if (top + bh > r.height - 8) top = Math.max(8, r.height - bh - 8); bar.style.left = left + 'px'; bar.style.top = top + 'px';
}

// ファミリ固有の「足す」: bool を ON / 個数 +1 / 配管を追加 / 段数 +1 など
function familyAdds(app, inst, fam, p) {
  const out = []; const set = (k, v, label) => ({ label, run: () => { const d = fam.params.find(x => x.key === k); if (d?.scope === 'instance') { app.model.updateInstance(inst.id, { params: { [k]: v } }); app.rebuildInstance(inst); } else { app.model.updateType(inst.typeId, { [k]: v }); app.rebuildInstancesOfType(inst.typeId); } app.refreshProps(); toast(label + ' — 反映しました', 'ok'); } });
  for (const d of fam.params) {
    if (d.type === 'bool' && !p[d.key]) out.push(set(d.key, true, `${d.label} を追加`));
    else if (d.type === 'int' && /n$|N$|cols|rows|count|段|本数|個数/.test(d.key + d.label)) out.push(set(d.key, (+p[d.key] || 0) + 1, `${d.label} を +1（${p[d.key]} → ${(+p[d.key] || 0) + 1}）`));
    else if (d.key === 'pipes') out.push({ label: '配管（Uボルト）を追加…', run: async () => { const r = await promptDialog('配管を追加', [{ key: 'size', label: '呼び径（例: 50A / 50A@300）', value: '50A' }]); if (!r || !r.size) return; const cur = String(p.pipes || '').trim(); const v = cur ? cur + ',' + r.size.trim() : r.size.trim(); set('pipes', v, `配管 ${r.size} を追加`).run(); } });
    else if (d.key === 'baseFix' && p.baseFix === 'weld') out.push(set('baseFix', 'bolt', 'ベースをボルト止めに（アンカー＋ボルト）'));
    else if (d.key === 'base' && p.base === false) out.push(set('base', true, 'ベースプレートを追加'));
  }
  if (fam.id === 'member' || fam.id === 'plate') out.push({ label: '端部溶接を追加（両端 全周）', run: () => { app.model.updateInstance(inst.id, { params: { welds: 'start:6; end:6' } }); app.rebuildInstance(inst); app.refreshProps(); toast('端部溶接 ▷6 を追加しました', 'ok'); } });
  out.push({ label: '接合（溶接／ボルト）を別の部材と定義…', run: () => $('#btnJoint')?.click() });
  return out.slice(0, 10);
}

// ---- 複数選択バー（Shift+クリックで 2 体以上）: 整列 / 配管へ取付 / 複製 / 削除 ----
export function hideMultiBar(app) { document.querySelector('.multi-bar')?.remove(); }
export function showMultiBar(app) {
  hideMultiBar(app); const stage = $('#d3stage') || $('#stage'); if (!stage) return; const ids = app.selectedIds(); if (ids.length < 2) return; const editable = app.role() === 'A';
  const marks = ids.map(id => app.model.getInstance(id)?.mark).filter(Boolean);
  const bar = h('div', { class: 'multi-bar', onClick: e => e.stopPropagation() });
  bar.append(h('div', { class: 'mb-head' }, h('b', {}, `選択 ${ids.length} 体`), h('span', { class: 'muted small' }, marks.join(', ')), h('span', { class: 'muted small' }, '（Shift+クリックで追加／解除。移動ギズモ・矢印はまとめて動きます）'), h('button', { class: 'icon-btn', title: '選択解除', 'aria-label': '選択解除', onClick: () => app.select(null) }, '✕')));
  const row = h('div', { class: 'ctx-row' });
  if (editable) {
    const apop = h('div', { class: 'ctx-pop' }, h('button', { class: 'btn sm', onClick: () => app.alignSelected('x') }, 'X 方向に並べる（200mm 間隔）'), h('button', { class: 'btn sm', onClick: () => app.alignSelected('z') }, 'Z 方向に並べる（200mm 間隔）'), h('button', { class: 'btn sm', onClick: () => app.alignSelected('y') }, `高さを ${marks[0]} に揃える`));
    row.append(h('div', { class: 'ctx-menu' }, h('button', { class: 'btn sm', onClick: e => { e.stopPropagation(); apop.classList.toggle('open'); } }, '整列 ▾'), apop));
    const targets = app.model.instances.filter(i => !ids.includes(i.id)).map(i => ({ i, refs: app.pipeRefsOf(i) })).filter(t => t.refs.length).slice(0, 8);
    if (targets.length) { const tpop = h('div', { class: 'ctx-pop' }, ...targets.map(({ i, refs }) => h('button', { class: 'btn sm', onClick: () => { app.attachSelectedTo(i.id); } }, `${i.mark} ${app.model.getType(i.typeId).name} — 配管 ${[...new Set(refs.map(r => r.nominal || Math.round(r.od) + 'φ'))].join('/')}`))); row.append(h('div', { class: 'ctx-menu' }, h('button', { class: 'btn sm', title: '選択した部材をまとめて同じ配管へ（口径も合わせ、重ならない位置に順に取付）', onClick: e => { e.stopPropagation(); tpop.classList.toggle('open'); } }, '配管へ取付 ▾'), tpop)); }
    row.append(h('button', { class: 'btn sm', onClick: () => app.duplicateSelected() }, '複製'), h('button', { class: 'btn sm danger', onClick: async () => { if (await confirmDialog(`${ids.length} 体（${marks.join(', ')}）を削除しますか？（Ctrl+Z で戻せます）`, { ok: '削除する', cancel: 'やめる', danger: true })) app.removeInstances(ids); } }, '削除'));
  }
  row.append(h('button', { class: 'btn sm', title: '選択した部材全体を画面中央へ', onClick: () => { const box = new THREE.Box3(); for (const id of ids) { const gg = app.groups.get(id); if (gg) box.expandByObject(gg); } if (box.isEmpty()) return; const c = box.getCenter(new THREE.Vector3()); const v = app.viewer; v.animateTo(v.camera.position.clone().add(c.clone().sub(v.controls.target)), c, { ms: 380 }); } }, '中央へ'));
  bar.append(row); stage.append(bar);
}
