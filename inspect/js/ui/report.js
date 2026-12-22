// 検査成績書（受入検査）
//   パターン A（一覧表式）: 寸法 / 幾何公差 / 表面粗さ / ねじ・外観 の区分ごとに、サプライヤー検査表の値と当社実測を並べる
//   パターン B（図面記入式）: 元図面に実寸法を直接書き込んだものを、個体ごとに 1 枚の成績書にする
import { h, fmt, STATUS_JA, valFmt } from 'inspect/ui/common.js';
import { evaluate, partSummary, vendorCheck, aiFinding, timeEstimate, worst } from 'inspect/inspect/judge.js';
import { INSTRUMENTS, methodPlan, instText, gaugeFallbacks } from 'inspect/inspect/method.js';

export const GDT_SYM = { pos: '⌖', perp: '⟂', flat: '⏥', para: '∥', runout: '↗', coax: '◎' };
export const GDT_JA = { pos: '位置度', perp: '直角度', flat: '平面度', para: '平行度', runout: '振れ', coax: '同軸度' };
const SECTIONS = [
  { id: 'dim', title: '寸法（径・長さ・角度・R・面取り）', test: it => !['gdt', 'ra', 'thread', 'visual'].includes(it.kind) },
  { id: 'gdt', title: '幾何公差（直角度・平行度・同軸度・位置度・平面度・振れ）', test: it => it.kind === 'gdt', always: true },
  { id: 'ra', title: '表面粗さ', test: it => it.kind === 'ra' },
  { id: 'etc', title: 'ねじ・外観', test: it => it.kind === 'thread' || it.kind === 'visual' },
];
// scope: 'all' = 全項目（初品）/ 'req' = 図面の赤番号 + 幾何公差（納品用）
export const scopeItems = (part, scope) => scope === 'req' ? part.items.filter(it => !it.extra || it.kind === 'gdt') : part.items;
const tolText = it => { if (!it.tol) return '—'; if (it.kind === 'gdt' || it.kind === 'ra' || it.max) return `${it.tol[0] || it.nominal} 以下`; return (it.tolLabel ? it.tolLabel + ' (' : '') + fmt.tol(it.tol) + (it.tolLabel ? ')' : ''); };
const specText = it => it.kind === 'gdt' ? `${GDT_SYM[it.gdt] || ''} ${it.tol[0]}${it.datum ? ' | ' + it.datum.replace(/\|/g, ' | ') : ''}` : it.kind === 'ra' ? `Ra ${it.tol[0]}` : typeof it.nominal === 'number' ? (it.kind === 'dia' ? 'φ' : it.kind === 'radius' ? 'R' : it.kind === 'chamfer' ? 'C' : '') + it.nominal + (it.unit === '°' ? '°' : '') : it.nominal;
const mark = s => s === 'ng' ? ' ✗' : s === 'warn' ? ' △' : s === 'ok' ? ' ✓' : '';
const hasSupplier = part => part.pieces.some(p => p.vendor && Object.keys(p.vendor).length);
const noText = it => (it.extra ? '＋' : '') + it.no;
function header(part, title, sub) { const today = new Date().toLocaleDateString('ja-JP'); return h('div', {}, h('div', { class: 'rh' }, h('div', {}, h('div', { class: 'co' }, '株式会社 BANTEC　品質管理部'), h('div', { class: 'small muted' }, sub)), h('div', { class: 'meta' }, `報告書 No. IR-${part.drawingNo}-${part.lot.replace(/[\s（）()]/g, '').slice(0, 8)}`, h('br'), `発行日 ${today}　作成: ANGLEX INSPECT（自動生成・検査員確認）`)), h('h1', {}, title)); }
function infoTable(part, extra = []) { return h('table', { class: 'info' }, h('tr', {}, h('td', { class: 'k' }, '品名'), h('td', {}, part.name), h('td', { class: 'k' }, '図番 / Rev'), h('td', {}, `${part.drawingNo} / ${part.rev}`), h('td', { class: 'k' }, '顧客'), h('td', {}, part.customer)), h('tr', {}, h('td', { class: 'k' }, '材質'), h('td', {}, part.material), h('td', { class: 'k' }, '工程 / 表面処理'), h('td', {}, `${part.process} / ${part.finish}`), h('td', { class: 'k' }, 'サプライヤー'), h('td', {}, part.country && part.country !== '—' ? `${part.vendor}（${part.country}）` : part.vendor)), h('tr', {}, h('td', { class: 'k' }, 'ロット'), h('td', {}, `${part.lot}　数量 ${part.qty}`), h('td', { class: 'k' }, '受入日'), h('td', {}, fmt.date(part.received)), ...extra)); }

// ---------------- パターン A: 一覧表式 ----------------
export function renderReport(part, { findings = true, scope = 'all' } = {}) {
  const S = partSummary(part); const te = timeEstimate(part); const today = new Date().toLocaleDateString('ja-JP'); const items = scopeItems(part, scope); const sup = hasSupplier(part);
  const sums = items.map(it => S.items.find(x => x.item.no === it.no)); const ngN = sums.filter(s => s.status === 'ng').length, warnN = sums.filter(s => s.status === 'warn').length;
  const lotCls = S.lot === 'cond' ? 'cond' : S.lot; const lotBig = { ok: '合 格', ng: '不 合 格', cond: '条件付', partial: '判定中', na: '未測定' }[S.lot];
  const scoped = part.items.some(i => i.extra);
  const head = header(part, '受 入 検 査 成 績 書', `受入検査成績書 — パターン A（一覧表式）${scoped ? (scope === 'req' ? ' ・ 納品用（図面の赤番号 + 幾何公差）' : ' ・ 初品用（全箇所）') : ''}`);
  const info = infoTable(part, [h('td', { class: 'k' }, '検査対象'), h('td', {}, part.pieces.map(p => p.sn).join(' / '))]);
  const lot = h('div', { class: 'lot ' + lotCls }, h('span', { class: 'big' }, lotBig), h('div', {}, h('div', {}, S.lotText), h('div', { class: 'small muted' }, `記載 ${items.length} 項目（寸法 ${items.filter(SECTIONS[0].test).length} ・ 幾何公差 ${items.filter(SECTIONS[1].test).length} ・ 粗さ ${items.filter(SECTIONS[2].test).length} ・ ねじ外観 ${items.filter(SECTIONS[3].test).length}） ・ 不合格 ${ngN} ・ 注意 ${warnN}`)));
  const ncol = 5 + part.pieces.length * (sup ? 2 : 1) + 2;
  const thead = h('thead', {}, h('tr', {}, h('th', { rowspan: sup ? 2 : 1 }, 'No'), h('th', { rowspan: sup ? 2 : 1 }, '検査項目'), h('th', { rowspan: sup ? 2 : 1 }, '図面指示'), h('th', { rowspan: sup ? 2 : 1 }, '許容差'), h('th', { rowspan: sup ? 2 : 1 }, '計測器'), ...part.pieces.map(p => h('th', { colspan: sup ? 2 : 1 }, `No.${p.no}　${p.sn}`)), h('th', { rowspan: sup ? 2 : 1 }, '判定'), h('th', { rowspan: sup ? 2 : 1 }, sup ? 'ｻﾌﾟﾗｲﾔｰ照合' : '備考')), sup ? h('tr', {}, ...part.pieces.flatMap(() => [h('th', { class: 'sup' }, 'ｻﾌﾟﾗｲﾔｰ'), h('th', {}, '当社')])) : null);
  const tbody = h('tbody', {});
  for (const sec of SECTIONS) { const list = items.filter(sec.test); if (!list.length && !sec.always) continue; tbody.append(h('tr', { class: 'sec' }, h('td', { colspan: ncol }, `■ ${sec.title}${list.length ? `　${list.length} 項目` : ''}`))); if (!list.length) { tbody.append(h('tr', {}, h('td', { colspan: ncol, class: 'l muted' }, '図面に幾何公差の指示なし'))); continue; }
    for (const it of list) { const sum = S.items.find(x => x.item.no === it.no); const vc = part.pieces.map(p => vendorCheck(it, p.m[it.no], p.vendor?.[it.no])); const vflag = vc.filter(v => v.flag).length; const noSup = part.pieces.every(p => p.vendor?.[it.no] == null);
      tbody.append(h('tr', {}, h('td', {}, noText(it)), h('td', { class: 'l' + (it.critical ? ' crit' : '') }, (it.critical ? '★ ' : '') + (it.kind === 'gdt' ? `${GDT_JA[it.gdt] || ''}（${it.label.replace(/\s*(直角度|平行度|同軸度|位置度|平面度|振れ)$/, '')}）` : it.label) + (it.qty ? ` ×${it.qty}` : '') + (it.gen ? '（一般公差）' : '')), h('td', { class: it.kind === 'gdt' ? 'gd' : '' }, specText(it)), h('td', {}, tolText(it)), h('td', { class: 'l' }, instText(it, part.pieces)),
        ...part.pieces.flatMap((p, i) => { const r = evaluate(it, p.m[it.no]); const own = h('td', { class: r.status === 'ng' ? 'ng' : r.status === 'warn' ? 'warn' : '' }, valFmt(it, p.m[it.no]) + mark(r.status)); if (!sup) return [own]; const sv = p.vendor?.[it.no]; const rs = evaluate(it, sv); return [h('td', { class: 'sup' + (vc[i].flag ? ' diff' : '') + (rs.status === 'ng' ? ' ng' : '') }, sv == null ? '—' : valFmt(it, sv, true)), own]; }),
        h('td', { class: sum.status === 'ng' ? 'ng' : sum.status === 'warn' ? 'warn' : '' }, STATUS_JA[sum.status]), h('td', { class: 'l' + (vflag ? ' ng' : '') }, !sup ? '' : vflag ? `不一致 ${vflag} 件` : noSup ? '記載なし' : '一致'))); } }
  const table = h('table', { class: 'res' }, thead, tbody);
  const notes = h('div', { class: 'notes' });
  if (findings) { const list = sums.filter(i => i.status === 'ng' || i.status === 'warn'); if (list.length) { notes.append(h('h3', {}, '所見（AI 自動生成 — 検査員が確認・編集）')); for (const i of list) { const f = aiFinding(part, i.item, i); if (!f) continue; notes.append(h('div', {}, h('b', {}, `No.${i.item.no} ${i.item.label}: `), `${STATUS_JA[i.status]}（${i.results.map((r, k) => `No.${k + 1} ${r.dev != null ? fmt.dev(r.dev) : r.text}`).join(' / ')}）。`, f.trend ? ' ' + f.trend : '', ' 推定原因: ' + f.causes[0] + '。 対応: ' + f.actions[0] + '。')); } } }
  const vend = sums.flatMap(i => part.pieces.map(p => ({ i, p, v: vendorCheck(i.item, p.m[i.item.no], p.vendor?.[i.item.no]) })).filter(x => x.v.flag)); if (vend.length) { notes.append(h('h3', {}, 'サプライヤー検査表との不一致')); for (const x of vend) notes.append(h('div', {}, `No.${x.i.item.no} ${x.i.item.label} / 個体 ${x.p.sn}: 当社 ${valFmt(x.i.item, x.p.m[x.i.item.no])} ・ サプライヤー ${valFmt(x.i.item, x.p.vendor[x.i.item.no], true)} — ${x.v.text}`)); notes.append(h('div', { class: 'muted' }, '※ サプライヤー側の測定方法・基準の取り方・温度条件の確認を依頼')); }
  notes.append(h('h3', {}, '計測器'), h('div', {}, methodPlan({ items }).map(m => `${m.label} ${m.items.length} 項目`).join(' ／ ')), ...gaugeFallbacks(items, part.pieces).map(it => h('div', {}, `※ No.${it.no} ${it.label}: 三次元測定機の代わりに栓ゲージで判定した個体あり`)));
  if (scoped) notes.append(h('h3', {}, '番号について'), h('div', {}, `No.1〜${part.items.filter(i => !i.extra).length} は図面の赤番号（納品時データ添付の対象）。「＋」付きは図面に番号のない指示へ AI が付番したもの。幾何公差は赤番号が無くても成績書に必ず記載します。測定値はサンプル（架空）です。`));
  if (part.notes) { notes.append(h('h3', {}, '図面読取の要確認事項')); for (const n of part.notes.filter(n => n.lv === 'warn')) notes.append(h('div', {}, '・' + n.text)); }
  notes.append(h('h3', {}, '検査工数（試算）'), h('div', {}, `従来（手作業で図面と照合・記入）: 約 ${fmt.min(te.manual.total)} → 本システム: 約 ${fmt.min(te.tool.total)}（削減 ${Math.round(te.ratio * 100)}%）。測定時間は従来・本システムとも同じ値で含む。差は照合・判定・図面記入・成績書作成の工数。前提値は案件一覧の試算で変更可。`));
  const sig = h('div', { class: 'sig' }, h('div', {}, '検査員'), h('div', {}, '確認'), h('div', {}, '承認'), h('div', {}, '顧客受領'));
  const foot = h('div', { class: 'foot' }, h('span', {}, 'ANGLEX INSPECT prototype — 測定値はサンプル（架空）です'), h('span', {}, `${part.drawingNo} / ${part.lot} / ${today}`));
  return h('div', { class: 'report' }, head, info, lot, table, notes, sig, foot);
}

// ---------------- パターン B: 図面記入式（個体ごとに 1 枚） ----------------
// drawingHTML: 実寸法を書き込んだ図面の SVG 文字列（main が個体ごとに生成して渡す）
export function renderDrawingReport(part, { piece, drawingHTML, scope = 'all', supplier = true } = {}) {
  const today = new Date().toLocaleDateString('ja-JP'); const items = scopeItems(part, scope); const res = items.map(it => ({ it, r: evaluate(it, piece.m[it.no]) })); const st = worst(res.map(x => x.r.status));
  const ng = res.filter(x => x.r.status === 'ng'), warn = res.filter(x => x.r.status === 'warn'), na = res.filter(x => x.r.status === 'na');
  const verdict = na.length === res.length ? ['na', '未測定'] : ng.length ? ['ng', '不 合 格'] : na.length ? ['partial', '判定中'] : ['ok', '合 格'];
  const head = header(part, '受 入 検 査 成 績 書（図面記入式）', `パターン B — 元図面に実寸法を記入 ・ 個体 ${piece.sn}`);
  const info = infoTable(part, [h('td', { class: 'k' }, '個体'), h('td', {}, h('b', {}, `No.${piece.no}　${piece.sn}`))]);
  const lot = h('div', { class: 'lot ' + verdict[0] }, h('span', { class: 'big' }, verdict[1]), h('div', {}, h('div', {}, `この個体: 記入 ${res.length - na.length} / ${res.length} 項目 ・ 不合格 ${ng.length} ・ 注意 ${warn.length}`), ng.length ? h('div', { class: 'small', style: { color: 'var(--bad)' } }, '不合格: ' + ng.map(x => `No.${x.it.no} ${x.it.label}（${valFmt(x.it, piece.m[x.it.no])}）`).join(' ／ ')) : h('div', { class: 'small muted' }, '全項目が許容差内')));
  const dwg = h('div', { class: 'rep-dwg' }); dwg.innerHTML = drawingHTML;
  const plan = methodPlan({ items }); const codes = [...plan, ...(gaugeFallbacks(items, [piece]).length && !plan.some(m => m.id === 'pin') ? [INSTRUMENTS.pin] : [])].map(m => `${m.code} = ${m.label}`).join('　');
  const legend = h('div', { class: 'rep-legend' }, h('span', { class: 'own' }, '赤字 = 当社の実測値'), supplier ? h('span', { class: 'supl' }, '青字（S）= サプライヤー検査表の値') : null, h('span', {}, '✓ 合格　△ 公差帯の端　✗ 不合格（丸囲み）'), h('span', { class: 'muted' }, '計測器: ' + codes));
  // 幾何公差・粗さ・ねじ・外観は図面の記入に加えて一覧でも示す
  const side = SECTIONS.slice(1).map(sec => ({ sec, list: res.filter(x => sec.test(x.it)) })).filter(x => x.list.length || x.sec.always);
  const tb = h('tbody', {}); for (const { sec, list } of side) { tb.append(h('tr', { class: 'sec' }, h('td', { colspan: supplier ? 7 : 6 }, `■ ${sec.title}`))); if (!list.length) { tb.append(h('tr', {}, h('td', { colspan: supplier ? 7 : 6, class: 'l muted' }, '図面に幾何公差の指示なし'))); continue; } for (const { it, r } of list) { const sv = piece.vendor?.[it.no]; tb.append(h('tr', {}, h('td', {}, noText(it)), h('td', { class: 'l' + (it.critical ? ' crit' : '') }, (it.critical ? '★ ' : '') + it.label), h('td', { class: it.kind === 'gdt' ? 'gd' : '' }, specText(it)), h('td', { class: 'l' }, instText(it, [piece])), supplier ? h('td', { class: 'sup' }, sv == null ? '—' : valFmt(it, sv, true)) : null, h('td', { class: r.status === 'ng' ? 'ng' : r.status === 'warn' ? 'warn' : '' }, valFmt(it, piece.m[it.no]) + mark(r.status)), h('td', { class: r.status === 'ng' ? 'ng' : '' }, STATUS_JA[r.status]))); } }
  const table = h('table', { class: 'res' }, h('thead', {}, h('tr', {}, h('th', {}, 'No'), h('th', {}, '検査項目'), h('th', {}, '図面指示'), h('th', {}, '計測器'), supplier ? h('th', { class: 'sup' }, 'サプライヤー') : null, h('th', {}, '当社'), h('th', {}, '判定'))), tb);
  const sig = h('div', { class: 'sig' }, h('div', {}, '検査員'), h('div', {}, '確認'), h('div', {}, '承認'), h('div', {}, '顧客受領'));
  const foot = h('div', { class: 'foot' }, h('span', {}, 'ANGLEX INSPECT prototype — 測定値はサンプル（架空）です'), h('span', {}, `${part.drawingNo} / ${piece.sn} / ${today}`));
  return h('div', { class: 'report repB' }, head, info, lot, dwg, legend, h('h3', { class: 'rep-h3' }, '幾何公差・表面粗さ・ねじ・外観（図面記入の控え）'), table, sig, foot);
}
