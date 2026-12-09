// 手計算の構造計算書（PDF・文字）を読み込み、条件・配管の重さ・検定を ANGLEX の強度計算と並べて見せる。
// 「計算書と比べる」の上の段と、強度計算書 PDF の章に使う。読み取りと突き合わせの中身は import/calcsheet.js。
import { h, toast } from './common.js';
import { settingsOf, khOf } from '../bim/strength.js';
import { linesOf, linesOfText, readCalcSheet, calcConditions, matchCalc, STATUS_LABEL, calcSummaryLine } from '../import/calcsheet.js';
import { namingOf } from '../core/naming.js';

// 手計算の計算書の例（ポンプユニット架台・2 段）。計算書に出てくる行の形をそのまま文字にしたもの。読み取りの確認と、サンプルの突き合わせに使う
export const SAMPLE_CALC_TEXT = `1.計算条件
2.各部材は配管に拘束されており、局部座屈は生じないものとして曲げ応力度、圧縮応力度の低減は考慮しない。
3.鉛直荷重については固定法、水平荷重についてはD値法を用いて計算した。
5.水平震度は1.5で計算を行った。
SS400 fc=ft=fb=156 fs=90.4 長期×1.5
4.荷重表
上段架構 本 上段架構 本
梁 H100*100*6*8 16.9 1.15 3 58.3
梁 [-100*50*5*7.5 9.36 3.74 2 70.0
小梁 L-65*65*6 5.91 1.15 4 27.2
柱 H100*100*6*8 16.9 0.7 6 71.0
SGP150A（満水時） 38.7 1.51 1.2 70.1
SGP100A（満水時） 20.9 1.51 1.2 37.9
合計 kg 334.5
中段架構 本 中段架構 本
梁 H100*100*6*8 16.9 0.6 3 30.4
梁 [-100*50*5*7.5 9.36 3.74 2 70.0
小梁 L-65*65*6 5.91 0.6 4 14.2
L50*50*6 4.43 0.55 4 9.7
柱 H100*100*6*8 16.9 0.475 6 48.2
SGP200A（満水時） 63.2 3.38 1.2 256.3
SGP65A（満水時） 11.09 1 1.2 13.3
SGP50A（満水時） 6.87 1 1.2 8.2
合計 kg 450.4
小梁B1、B2についての検討
安全側にみて単純ばりの集中荷重として検討する。
B2 B1
曲げの検討
σb=M/Z=17.6N/mm2<fb=156N/mm2 OK σb=M/Z=14.9N/mm2<fb=156N/mm2 OK
せん断の検討
τ=(P/2+wL/2）/A τ=(P/2+wL/2）/A
=27.9N/mm2<fs=90.4N/mm2 =43.6N/mm2<fs=90.4N/mm2
たわみの検討
=0.02cm<L/300=0.38cm OK =0.005cm<L/300=0.2cm OK
11.大梁G1～G4の検討
①曲げ応力度の検定
大梁G1～G4（[-100*50*5*7.5）に加わる曲げ応力で最大の
短期M=0.48kN･mで検定する。
σb=M/Zx=12.7N/mm2<fb=156×1.5=235N/mm2 OK
②せん断応力度の検定
大梁G1～G4（[-100*50*5*7.5）に加わるせん断応力で最大の
短期Q=0.42kNで検定する。
τ=Q/A=35.2N/mm2<fs=90.4N/mm2 OK
12.大梁G5～G8の検討
①曲げ応力度の検定
大梁G5～G8（H-100*100*6*8）に加わる曲げ応力で最大の
短期M=0.6kN･mで検定する。
σb=M/Zx=7.94N/mm2<fb=156×1.5=235N/mm2 OK
②せん断応力度の検定
大梁G5～G8（H-100*100*6*8）に加わるせん断応力で最大の
短期Q=1.87kNで検定する。
τ=Q/A=3.31N/mm2<fs=90.4N/mm2 OK
13.柱の検討
上段架構と中段架構の合力が加わるC2柱で検討する。
①長期
長期曲げ応力M=0.127kN･m、長期軸力N=1.92kNとする。
σc=N/A=0.89N/mm2
σb=M/Zy=4.75N/mm2
σc/fc+σb/fb
=0.89/156+4.75/156＝0.035＜1 OK
①短期
短期曲げ応力M=1.39kN･m、短期軸力N=2.91kNとする。
σc=N/A=1.32N/mm2
σb=M/Zx=18.4N/mm2
σc/fc+σb/fb
=1.32/156×1.5+18.4/156×1.5＝0.085＜1 OK`;

const rr = r => (Math.round(r * 100) / 100).toFixed(2); const r3 = r => (Math.round(r * 1000) / 1000).toFixed(3);
const lvl = r => r > 1 ? 'ng' : r >= 0.8 ? 'warn' : 'ok';
const ST_CLS = { same: 'ok', near: 'warn', check: 'ng', flip: 'ng', none: 'warn' };
const KIND = { bend: '曲げ', shear: 'せん断', defl: 'たわみ', comb: '圧縮＋曲げ' }; const TERM = { long: '長期', short: '短期' };
const pack = (name, calc, extra = {}) => ({ name, at: new Date().toISOString(), cond: calc.cond, notes: calc.notes, pipes: calc.pipes, steels: calc.steels, checks: calc.checks, totals: calc.totals, ...extra });

export function sampleCalc(rules) { return pack('手計算の計算書の例（ポンプユニット架台）', readCalcSheet(linesOfText(SAMPLE_CALC_TEXT), rules), { sample: true }); }
export function readCalcText(text, name = '貼り付けた文字', rules) { const calc = readCalcSheet(linesOfText(text), rules); if (!calc.checks.length) throw new Error('検定の行（σb < fb、τ < fs など）が見つかりませんでした'); return pack(name, calc); }
export async function importCalcFile(app, file) {
  const rules = namingOf(app.project); let lines;
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') { const { parsePDF } = await import('../import/pdf.js'); const pdf = await parsePDF(await file.arrayBuffer(), { maxPages: 40, scale: 0.4 }); if (pdf.rasterOnly) throw new Error('この PDF には文字が入っていません（画像だけの PDF は読めません）'); lines = linesOf(pdf.items); }
  else lines = linesOfText(await file.text());
  const calc = readCalcSheet(lines, rules); if (!calc.checks.length) throw new Error('検定の行（σb < fb、τ < fs など）が見つかりませんでした。式が文字で入っている計算書かどうかを確かめてください');
  app.project.strengthCalc = pack(file.name, calc); app.scheduleAutosave?.(); return app.project.strengthCalc;
}
// 今の条件（比べるための形）
const nowCond = s => ({ KH: khOf(s), seismic: s.seismic, kvRatio: s.kvRatio, pipeAccessory: s.pipeAccessory, contents: s.contents, noReduce: s.noReduce, F: s.F, angleMethod: s.angleMethod });
export function applyCalcConditions(app) { const calc = app.project.strengthCalc; if (!calc) return false; const { patch } = calcConditions(calc, nowCond(settingsOf(app.project))); app.project.strengthPrev = { v: app.project.strength ? JSON.parse(JSON.stringify(app.project.strength)) : null }; app.project.strength = { ...(app.project.strength || {}), ...patch }; app.scheduleAutosave?.(); return true; }
export function revertCalcConditions(app) { if (!app.project.strengthPrev) return false; app.project.strength = app.project.strengthPrev.v; app.project.strengthPrev = null; app.scheduleAutosave?.(); return true; }
// いちばんよく当てはまる支持金具（計算書の検定に相手が見つかった数が多いもの）
export function bestMatch(app, strengthOf, calc = app.project.strengthCalc) { if (!calc) return null; let best = null; for (const inst of app.model.instances) { const res = strengthOf(app, inst); const mt = matchCalc(calc, res); if (!mt) continue; if (!best || mt.matched > best.mt.matched) best = { inst, res, mt }; } return best; }
export function calcLine(app, strengthOf) { const calc = app.project.strengthCalc; if (!calc) return ''; const b = bestMatch(app, strengthOf, calc); return b ? calcSummaryLine(b.mt, calc.sample ? '計算書の例' : calc.name) : `${calc.name}: 当てはまる支持金具がありません`; }

const refCell = c => c.kind === 'comb' ? [h('b', {}, r3(c.ratio)), h('div', { class: 'st-det' }, `${c.sigmaC != null ? `σc ${c.sigmaC}` : ''}${c.sigmaB != null ? `、σb ${c.sigmaB}${c.axis ? `（M/Z${c.axis}）` : ''}` : ''}${c.M != null ? `、M ${c.M} kN·m` : ''}${c.N != null ? `、N ${c.N} kN` : ''}`)] : [h('b', {}, `${c.value} / ${c.limit} ${c.unit}`), h('div', { class: 'st-det' }, `検定比 ${r3(c.ratio)}${c.M != null ? `、M ${c.M} kN·m` : ''}${c.Q != null ? `、Q ${c.Q} kN` : ''}${c.axis ? `（M/Z${c.axis}）` : ''}`)];
const nowCell = r => { const n = r.now; if (!n) return [h('span', { class: 'st-det' }, r.n ? 'この項目の値がありません' : '当てはまる部材がありません')]; return r.kind === 'comb' ? [h('b', { class: 'st-' + lvl(n.ratio) }, r3(n.ratio)), h('div', { class: 'st-det' }, `σc ${n.sigmaC}、σb ${n.sigmaB}、M ${n.M} kN·m、N ${n.N} kN`)] : [h('b', { class: 'st-' + lvl(n.ratio) }, `${n.value} / ${n.limit} ${n.unit}`), h('div', { class: 'st-det' }, `検定比 ${r3(n.ratio)}${n.M != null ? `、M ${n.M} kN·m` : ''}${n.Q != null ? `、Q ${n.Q} kN` : ''}`)]; };

// 「計算書と比べる」の上の段
export function calcBlock(app, { strengthOf, redraw = () => { }, canEdit = true } = {}) {
  const box = h('div', { id: 'ccBox', class: 'st-extra' }); const calc = app.project.strengthCalc; const put = (...els) => box.append(...els.filter(Boolean));
  const file = h('input', { type: 'file', accept: '.pdf,.txt', style: { display: 'none' }, id: 'ccFile', onChange: async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const t = toast('計算書を読んでいます…', 'info', 60000); try { const c = await importCalcFile(app, f); t.remove?.(); toast(`計算書を読み込みました（検定 ${c.checks.length} 行、配管 ${c.pipes.length} 行）`, 'ok'); redraw(); } catch (err) { t.remove?.(); toast('読み込めませんでした: ' + err.message, 'bad', 7000); } } });
  put(h('div', { class: 'st-sub', style: { marginTop: 0 } }, '手計算の構造計算書（PDF）と比べる'),
    h('p', { class: 'st-note', style: { marginTop: '2px' } }, '計算書の PDF から、条件（水平震度・割増・低減の有無）、配管の重さ、検定の行（σb < fb など）を読み取ります。計算書は「小梁」「大梁」「柱」のようにまとめて検定するので、ANGLEX 側も同じ鋼材・同じ向きの部材を集めて、いちばん厳しい値と比べます'),
    h('div', { class: 'st-cmpbar' }, h('button', { class: 'btn primary', id: 'ccLoad', disabled: !canEdit, onClick: () => file.click() }, '計算書を読み込む（PDF・文字）'), h('button', { class: 'btn', id: 'ccSample', disabled: !canEdit, onClick: () => { app.project.strengthCalc = sampleCalc(namingOf(app.project)); app.scheduleAutosave?.(); toast('計算書の例（ポンプユニット架台）を入れました', 'ok'); redraw(); } }, '計算書の例で試す'), calc ? h('button', { class: 'btn', id: 'ccClear', disabled: !canEdit, onClick: () => { app.project.strengthCalc = null; app.scheduleAutosave?.(); redraw(); } }, '外す') : null, file));
  if (!calc) return box;
  const s = settingsOf(app.project); const cc = calcConditions(calc, nowCond(s)); const best = bestMatch(app, strengthOf, calc);
  put(h('p', { class: 'st-note', id: 'ccName' }, `読み込んだ計算書: ${calc.name}${calc.sample ? '（例。数字は架台の検定の値だけで、案件の名前は入っていません）' : ''}`));
  // 1) 条件
  put(h('div', { class: 'st-sub' }, '1. 計算の条件'), h('table', { class: 'grid st-chk', id: 'ccCond' }, h('thead', {}, h('tr', {}, ['項目', '計算書', 'ANGLEX の今の条件', ''].map(x => h('th', {}, x)))), h('tbody', {}, cc.rows.map(r => h('tr', { 'data-k': r.key, 'data-same': r.same ? '1' : '0' }, h('td', {}, r.label), h('td', {}, r.ref), h('td', {}, r.cur), h('td', {}, h('span', { class: 'st-badge ' + (r.same ? 'ok' : 'warn') }, r.same ? '同じ' : '違う')))))),
    h('div', { class: 'st-cmpbar' }, h('button', { class: 'btn ' + (cc.same ? '' : 'primary'), id: 'ccApply', disabled: !canEdit || cc.same, onClick: () => { applyCalcConditions(app); toast('強度計算の条件を、計算書に合わせました', 'ok'); redraw(); } }, cc.same ? '条件は計算書と同じです' : '計算書の条件に合わせる'), app.project.strengthPrev ? h('button', { class: 'btn', id: 'ccRevert', disabled: !canEdit, onClick: () => { revertCalcConditions(app); toast('合わせる前の条件に戻しました', 'ok'); redraw(); } }, '合わせる前に戻す') : null));
  if (!best) { put(h('div', { class: 'st-warnbox' }, '⚠ 計算できる支持金具がないので、検定は比べられません')); return box; }
  const { inst, res, mt } = best; const fam = app.model.familyOf(inst);
  put(h('p', { class: 'st-note', id: 'ccSum' }, `比べる相手: ${inst.mark}　${fam.name}。${calcSummaryLine(mt, '結果')}`));
  // 2) 配管の重さ
  if (mt.loads.length) put(h('div', { class: 'st-sub' }, '2. 配管の重さ'), h('table', { class: 'grid st-chk', id: 'ccLoads' }, h('thead', {}, h('tr', {}, ['配管', '計算書（kg/m × m × 割増）', '計算書 kg', 'ANGLEX kg', '差 kg', ''].map(x => h('th', {}, x)))), h('tbody', {}, mt.loads.map(l => h('tr', { 'data-nominal': l.nominal, 'data-status': l.status }, h('td', {}, `${l.level ? l.level + ' ' : ''}SGP ${l.nominal}`), h('td', {}, `${l.ref.kgm} × ${l.ref.length} × ${l.ref.acc}`), h('td', { style: { textAlign: 'right' } }, String(l.ref.kg)), h('td', { style: { textAlign: 'right' } }, l.kg == null ? '—' : `${l.kg}${l.viaExtra ? '（配管のほかの荷重として）' : ''}`), h('td', { style: { textAlign: 'right' } }, l.diff == null ? '—' : (l.diff >= 0 ? '+' : '−') + Math.abs(l.diff)), h('td', {}, h('span', { class: 'st-badge ' + ST_CLS[l.status] }, l.status === 'none' ? 'ANGLEX に載っていない' : STATUS_LABEL[l.status])))))),
    mt.loads.some(l => l.status === 'none') ? h('p', { class: 'st-note' }, '「ANGLEX に載っていない」配管は、型の配管に足すか、内訳の「配管のほかの荷重」に重さを入れると、計算に入ります') : null);
  // 3) 検定
  put(h('div', { class: 'st-sub' }, '3. 部材の検定'), h('table', { class: 'grid st-chk', id: 'ccChecks' }, h('thead', {}, h('tr', {}, ['計算書の項目', '鋼材', '計算書（値 / 許容）', 'ANGLEX（同じ鋼材の部材でいちばん厳しい値）', '検定比の差', '結果'].map(x => h('th', {}, x)))), h('tbody', {}, mt.rows.map(r => h('tr', { 'data-kind': r.kind, 'data-term': r.term, 'data-name': r.name, 'data-status': r.status },
    h('td', {}, h('b', {}, `${r.title.replace(/\s.*$/, '')}${r.name ? ' ' + r.name : ''}`), h('div', { class: 'st-det' }, `${KIND[r.kind]}（${TERM[r.term] || ''}）${r.span ? `・スパン ${r.span} mm` : ''}`)), h('td', {}, r.spec || '—'), h('td', {}, ...refCell(r)), h('td', {}, ...nowCell(r), r.now ? h('div', { class: 'st-det' }, `${r.part}（${r.n} 本のうち）`) : null), h('td', { style: { textAlign: 'right', whiteSpace: 'nowrap' } }, r.diff == null ? '—' : (r.diff >= 0 ? '+' : '−') + r3(Math.abs(r.diff))), h('td', {}, h('span', { class: 'st-badge ' + ST_CLS[r.status] }, STATUS_LABEL[r.status]), ...r.why.map(w => h('div', { class: 'st-det', 'data-why': '1' }, w))))))));
  // 4) 計算書にない照査
  if (mt.others.length) put(h('div', { class: 'st-sub' }, '4. 計算書にない照査（ANGLEX だけが計算しているもの）'), h('table', { class: 'grid st-chk', id: 'ccOthers' }, h('thead', {}, h('tr', {}, ['部位', '数', 'いちばん厳しい項目', '検定比', '判定'].map(x => h('th', {}, x)))), h('tbody', {}, mt.others.map(o => h('tr', { 'data-scope': o.scope }, h('td', {}, h('b', {}, o.label)), h('td', { style: { textAlign: 'right' } }, String(o.n)), h('td', {}, o.item ? `${o.item.label}${o.item.caseName ? `（${o.item.caseName}）` : ''}` : '—', o.item?.detail ? h('div', { class: 'st-det' }, o.item.detail) : null), h('td', { style: { textAlign: 'right' } }, h('b', { class: 'st-' + lvl(o.ratio) }, rr(o.ratio))), h('td', {}, h('span', { class: 'st-badge ' + lvl(o.ratio) }, o.ratio > 1 ? 'NG' : 'OK')))))));
  // 5) 読み方
  put(h('details', { style: { margin: '8px 0 4px' } }, h('summary', { style: { cursor: 'pointer', fontSize: '12.5px' } }, '数字が合わないときの見方'), h('ul', { class: 'st-note', id: 'ccNotes' }, [...calc.notes.map(n => '計算書: ' + n), 'ANGLEX: 架台を 1 つの立体の骨組みとして解いています。土台とアンカーの位置まで入っているので、柱脚は完全な固定にはなりません。部材の自重は、すべての部材（土台・受け材を含む）を入れています', '検定比は、どちらも 1.00 以下なら OK です。差が大きい行は、まず曲げモーメント・軸力（M・N）が近いかを見てください。近ければ、断面係数の取り方（強い軸か弱い軸か、1 方向か 2 方向か）の違いです', '結果は参考値です。設計者による確認が必要です'].map(t => h('li', {}, t)))));
  return box;
}

// 強度計算書 PDF の章
export function calcPdfSections(app, strengthOf, n, col) {
  const calc = app.project.strengthCalc; if (!calc) return []; const best = bestMatch(app, strengthOf, calc); const s = settingsOf(app.project); const cc = calcConditions(calc, nowCond(s)); const out = [];
  out.push({ heading: `${n}. 手計算の計算書との突き合わせ（${calc.sample ? '計算書の例' : calc.name}）`, text: best ? `比べる相手: ${best.inst.mark}　${app.model.familyOf(best.inst).name}\n${calcSummaryLine(best.mt, '結果')}` : '計算できる支持金具がありません', table: { cols: [col('条件', 50), col('計算書', 70), col('ANGLEX', 50), col('', 14)], rows: cc.rows.map(r => [r.label, r.ref, r.cur, r.same ? '同じ' : '違う']) } });
  if (!best) return out; const mt = best.mt;
  if (mt.loads.length) out.push({ table: { cols: [col('配管', 30), col('計算書（kg/m × m × 割増）', 50), col('計算書 kg', 20, 'right'), col('ANGLEX kg', 24, 'right'), col('差 kg', 16, 'right'), col('', 30)], rows: mt.loads.map(l => [`${l.level ? l.level + ' ' : ''}SGP ${l.nominal}`, `${l.ref.kgm} × ${l.ref.length} × ${l.ref.acc}`, l.ref.kg, l.kg == null ? '—' : l.kg, l.diff == null ? '—' : (l.diff >= 0 ? '+' : '−') + Math.abs(l.diff), l.status === 'none' ? 'ANGLEX に載っていない' : STATUS_LABEL[l.status]]) } });
  out.push({ table: { cols: [col('計算書の項目', 34), col('鋼材', 30), col('計算書（値 / 許容）', 36), col('計算書の検定比', 18, 'right'), col('ANGLEX（値 / 許容）', 36), col('ANGLEX の検定比', 18, 'right'), col('結果', 14), col('見方', 70)],
    rows: mt.rows.map(r => [`${r.title.replace(/\s.*$/, '')}${r.name ? ' ' + r.name : ''} ${KIND[r.kind]}（${TERM[r.term] || ''}）`, r.spec || '—', r.kind === 'comb' ? `M ${r.M ?? '—'} kN·m、N ${r.N ?? '—'} kN` : `${r.value} / ${r.limit} ${r.unit}`, r3(r.ratio), r.now ? (r.kind === 'comb' ? `M ${r.now.M} kN·m、N ${r.now.N} kN` : `${r.now.value} / ${r.now.limit} ${r.now.unit}`) : '—', r.now ? r3(r.now.ratio) : '—', STATUS_LABEL[r.status], r.why.join(' ')]) } });
  if (mt.others.length) out.push({ text: '計算書にない照査（ANGLEX だけが計算しているもの）', table: { cols: [col('部位', 70), col('数', 10, 'right'), col('いちばん厳しい項目', 80), col('検定比', 16, 'right'), col('判定', 12)], rows: mt.others.map(o => [o.label, o.n, o.item ? `${o.item.label}${o.item.caseName ? `（${o.item.caseName}）` : ''}` : '—', rr(o.ratio), o.ratio > 1 ? 'NG' : 'OK']) } });
  return out;
}
