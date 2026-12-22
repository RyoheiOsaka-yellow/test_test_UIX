// 計測器の割当ルール。BANTEC 様の運用（外径 = マイクロメータ、内径 = ピンゲージ／栓ゲージ、一般公差 = ノギス、
// 厳しい寸法 = 画像測定器／三次元測定機）を上から順に当てはめる。src: 'user' = ご指定、'assumed' = 当方で補った仮ルール（要確認）
// tightBore: ピンゲージは 0.01 mm 刻みなので、公差幅 0.05 mm 以下では刻みが公差幅の 1/5 以上になり粗い（しきい値は仮）
export const METHOD_CFG = { tightBand: 0.03, tightBore: 0.05 };
export const INSTRUMENTS = {
  mic: { label: 'マイクロメータ', code: 'M', auto: false },
  pin: { label: 'ピンゲージ / 栓ゲージ', code: 'PG', auto: false, gauge: true },
  cal: { label: 'ノギス', code: 'N', auto: false },
  vis: { label: '画像測定器', code: '画', auto: true },
  cmm: { label: '三次元測定機', code: '3D', auto: true },
  hg: { label: 'ハイトゲージ / デプスゲージ', code: 'H', auto: false },
  ra: { label: '表面粗さ計', code: 'Ra', auto: false },
  thr: { label: 'ねじゲージ', code: 'TG', auto: false, gauge: true },
  eye: { label: '目視', code: '目', auto: false },
};
export const ORDER = ['mic', 'pin', 'cal', 'hg', 'vis', 'cmm', 'thr', 'ra', 'eye'];
export const isInner = it => it.inner ?? (/seat|through|groove|mount|cbore|dowel|hole|slot|tap|bore/i.test(it.key || '') && !/j1|j2|mid|end|boss|relief|pitch|Pos|Depth|W$|Y$/.test(it.key || ''));
const band = it => (it.tol && typeof it.nominal === 'number') ? it.tol[0] - it.tol[1] : null;
const profile = it => ['radius', 'angle', 'chamfer'].includes(it.kind) || !!it.prof || /pitch/i.test(it.key || '');
export const RULES = [
  { id: 'thread', src: 'assumed', name: 'ねじ', text: 'ねじゲージ（通り・止まり）で判定', test: it => it.kind === 'thread', use: () => 'thr' },
  { id: 'visual', src: 'assumed', name: '外観・注記', text: '目視・指触で確認', test: it => it.kind === 'visual', use: () => 'eye' },
  { id: 'ra', src: 'assumed', name: '表面粗さ', text: '表面粗さ計で測る', test: it => it.kind === 'ra', use: () => 'ra' },
  { id: 'gdt', src: 'assumed', name: '幾何公差（直角度・平行度・同軸度 など）', text: '三次元測定機でデータムを取って測る', test: it => it.kind === 'gdt', use: () => 'cmm' },
  { id: 'bore', src: 'user', name: 'はめあい内径（公差が厳しいもの）', text: cfg => `公差幅 ${cfg.tightBore} mm 以下の内径は三次元測定機を優先。測定機が使えないときは栓ゲージ（通り・止まり）で代替`, test: (it, cfg) => it.kind === 'dia' && isInner(it) && !it.gen && !profile(it) && band(it) != null && band(it) <= cfg.tightBore + 1e-9, use: () => 'cmm' },
  { id: 'tight', src: 'user', name: '寸法が厳しいもの', text: cfg => `公差幅 ${cfg.tightBand} mm 以下は画像測定器（輪郭・位置）または三次元測定機`, test: (it, cfg) => !it.gen && band(it) != null && band(it) <= cfg.tightBand + 1e-9, use: it => profile(it) ? 'vis' : 'cmm' },
  { id: 'profile', src: 'assumed', name: 'R・角度・面取り・穴ピッチ・細部の溝', text: '手工具で当てられない輪郭形状は画像測定器', test: it => profile(it), use: () => 'vis' },
  { id: 'general', src: 'user', name: '一般公差', text: 'ノギスで測る', test: it => !!it.gen, use: () => 'cal' },
  { id: 'inner', src: 'user', name: '内径（上記以外）', text: 'ピンゲージ／栓ゲージで、はめあい公差内に収まっているかを見る', test: it => it.kind === 'dia' && isInner(it), use: () => 'pin' },
  { id: 'outer', src: 'user', name: '外径', text: 'マイクロメータで測る', test: it => it.kind === 'dia', use: () => 'mic' },
  { id: 'length', src: 'assumed', name: '長さ・深さ（個別公差つき）', text: 'ハイトゲージ／デプスゲージで測る', test: () => true, use: () => 'hg' },
];
export function assignMethod(it, cfg = METHOD_CFG) { for (const r of RULES) if (r.test(it, cfg)) { const id = r.use(it, cfg); return { id, rule: r.id, src: r.src, why: r.name + ' → ' + INSTRUMENTS[id].label }; } return { id: 'cal', rule: 'general', src: 'assumed', why: '' }; }
const CH = { dia: 'DIA', angle: 'ANGLE', radius: 'RAD', chamfer: 'CHAMFER' }, GCH = { pos: 'POS', perp: 'PERP', flat: 'FLAT', para: 'PARA', runout: 'RUNOUT', coax: 'COAX' };
// 部品の全項目に計測器を割り当てる。測定機（画像・三次元）の項目だけが CSV 取込の対象（it.cmm）になる
export function applyMethods(part, cfg = METHOD_CFG) { for (const it of part.items) { if (it.cmm0 === undefined) it.cmm0 = it.cmm ?? null; const m = assignMethod(it, cfg); it.method = m; const ins = INSTRUMENTS[m.id]; it.inst = ins.label + (it.instNote ? `（${it.instNote}）` : ''); it.cmm = ins.auto ? (it.cmm0 || `F${it.no}/${it.kind === 'gdt' ? GCH[it.gdt] : CH[it.kind] || 'DIST'}`) : null; } return part; }
export function methodPlan(part) { const out = []; for (const id of ORDER) { const items = part.items.filter(i => i.method?.id === id); if (items.length) out.push({ id, ...INSTRUMENTS[id], items }); } return out; }
// 穴用の限界ゲージ寸法: 通り側 = 最小許容寸法、止まり側 = 最大許容寸法
export function gaugeSizes(it) { if (!it.tol || typeof it.nominal !== 'number') return null; return { go: it.nominal + it.tol[1], nogo: it.nominal + it.tol[0] }; }
// 実際に使った計測器: 三次元測定機の項目でも、GO / NOGO で記入された値は栓ゲージとして記録する
export const usedInstrument = (it, v) => INSTRUMENTS[it.method.id === 'cmm' && it.kind === 'dia' && isGaugeValue(v) ? 'pin' : it.method.id];
// 成績書に載せる計測器名。個体によって測り方が違うときは併記する
export function instText(it, pieces = []) { const used = [...new Set(pieces.filter(p => p.m[it.no] != null).map(p => usedInstrument(it, p.m[it.no])))]; if (!used.length || (used.length === 1 && used[0] === INSTRUMENTS[it.method.id])) return it.inst; return used.map(u => u.label).join(' / '); }
export const gaugeFallbacks = (items, pieces) => items.filter(it => it.method.id === 'cmm' && pieces.some(p => p.m[it.no] != null && usedInstrument(it, p.m[it.no]) !== INSTRUMENTS.cmm));
export const isGaugeValue = v => typeof v === 'string' && /^(GO|NOGO|OK|NG)/i.test(v);
