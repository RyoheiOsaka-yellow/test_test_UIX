// 多社見積ワークフロー（A社: 見積作成 → B社: 利益上乗せ → C社: 加工工場 原価回答）
// 役割ごとに「編集できる項目」を限定し、受け渡し（ハンドオフ）ごとに改訂を凍結・監査ログを残す。
// このモジュールは純粋ロジック。クライアント（localStorage）でもサーバ（server/server.js）でも同じルールで検証する。
export const ROLES = {
  A: { id: 'A', name: '見積作成（設計・元請）', color: '#1f5f8b', edits: ['model', 'lines.qty', 'lines.desc', 'lines.baseCost', 'lines.rateSet', 'lines.aMarginPct', 'meta', 'rates'], sees: ['lines.baseCost', 'lines.factoryCost', 'lines.bMarginPct', 'lines.price'], handoffTo: ['B', 'C'] },
  B: { id: 'B', name: '販売（商社・代理店）', color: '#8a5a1f', edits: ['lines.bMarginPct', 'lines.bNote', 'meta.customer'], sees: ['lines.baseCost', 'lines.bMarginPct', 'lines.price'], handoffTo: ['C', 'A'] },
  C: { id: 'C', name: '加工工場', color: '#3e6b4a', edits: ['lines.factoryCost', 'lines.leadDays', 'lines.cNote', 'lines.accepted'], sees: ['lines.factoryCost', 'lines.qty', 'lines.desc', 'lines.spec'], handoffTo: ['A', 'B'] },
};
export const STATUS = { draft: 'A社 作成中', to_B: 'B社 確認中（利益設定）', to_C: 'C社 原価見積中', from_C: 'C社 回答済', final: '確定', rejected: '差戻し' };
export function canEdit(role, field) { const r = ROLES[role]; if (!r) return false; return r.edits.some(e => field === e || field.startsWith(e + '.') || (e.endsWith('*') && field.startsWith(e.slice(0, -1)))); }
export function canSee(role, field) { const r = ROLES[role]; if (!r) return false; if (role === 'A') return true; return r.sees.includes(field) || r.edits.includes(field); }

// 見積ドキュメント
export function newEstimate({ projectId, projectName, lines, rates, author, org, branch = null }) {
  const now = new Date().toISOString();
  return { id: 'E' + Date.now().toString(36), no: 'Q-' + (branch ? branch + '-' : '') + new Date().getFullYear() + '-' + String(Math.floor(Math.random() * 9000) + 1000), projectId, projectName, branch, status: 'draft', currentOrg: 'A', revision: 1, createdAt: now, updatedAt: now,
    meta: { customer: '', site: '', deliveryDate: '', terms: '工場渡し / 税別', validity: '30日', notes: '' },
    lines: lines.map((l, i) => ({ id: l.id || 'ln' + i, no: i + 1, desc: l.desc, spec: l.spec || '', params: l.params || null, typeId: l.typeId || null /* 加工指示書で、行から金具を引くのに使う */, family: l.family, marks: l.marks || [], qty: l.qty, unit: l.unit || '台', mass: l.mass || 0, breakdown: l.cost ? { material: l.cost.material, cut: l.cost.cut, hole: l.cost.hole, weld: l.cost.weld, bend: l.cost.bend, assembly: l.cost.assembly, finish: l.cost.finish, fasteners: l.cost.fasteners, outsource: l.cost.outsource || 0 /* 外注の管理費。入れないと内訳の合計が単価に合わない */, overhead: l.cost.overhead, profit: l.cost.profit } : null,
      baseCost: l.unitCost, aMarginPct: 10, factoryCost: null, bMarginPct: 15, leadDays: null, accepted: null, bNote: '', cNote: '' })),
    rates, revisions: [], audit: [{ at: now, who: author, org, action: 'create', note: '見積を作成' }], handoffs: [], tokens: {} };
}
// 単価の決定: C社回答があれば factoryCost、なければ A社の基準原価。 A社マージン → B社マージンの順に乗せる
// 見えない金額は null（NaN にしない）。役割向けに金額を落とした明細（redact の結果）は、原価が無いので、入れてある aPrice をそのまま使う
const fin = v => (typeof v === 'number' ? (Number.isFinite(v) ? v : null) : typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : null);
export function linePrices(l) {
  const qty = fin(l.qty) ?? 0; const factory = fin(l.factoryCost) ?? fin(l.baseCost); const kept = 'aPrice' in l && !('aMarginPct' in l);
  const aPrice = kept ? fin(l.aPrice) : factory != null ? Math.round(factory * (1 + (fin(l.aMarginPct) ?? 0) / 100)) : null;
  const bPrice = aPrice != null && !(kept && !('bMarginPct' in l)) ? Math.round(aPrice * (1 + (fin(l.bMarginPct) ?? 0) / 100)) : null;
  const amt = v => (v != null ? v * qty : null);
  return { factory, aPrice, bPrice, amountFactory: amt(factory), amountA: amt(aPrice), amountB: amt(bPrice) };
}
// 合計。どの明細にも無い金額の列は null（その役割には見えない列）
export function totals(est) { const t = { factory: 0, a: 0, b: 0, mass: 0 }; const seen = {}; const lines = est.lines || []; for (const l of lines) { const p = linePrices(l); for (const [k, v] of [['factory', p.amountFactory], ['a', p.amountA], ['b', p.amountB]]) if (v != null) { t[k] += v; seen[k] = true; } t.mass += (fin(l.mass) ?? 0) * (fin(l.qty) ?? 0); } if (lines.length) for (const k of ['factory', 'a', 'b']) if (!seen[k]) t[k] = null; t.tax = t.b != null ? Math.round(t.b * 0.1) : null; t.bWithTax = t.b != null ? t.b + t.tax : null; t.mass = Math.round(t.mass * 100) / 100; return t; }
// 役割で見える価格列（B社には C社原価を見せない、C社には販売価格を見せない）
export function visibleColumns(role) { return { A: ['baseCost', 'factoryCost', 'aPrice', 'bMarginPct', 'bPrice'], B: ['aPrice', 'bMarginPct', 'bPrice'], C: ['factoryCost', 'leadDays', 'accepted'] }[role] || []; }
// 入れてよい値（明細の項目ごと）。数は「数であること・下限・上限」を見る。空欄（null）にできるのは opt: true の項目だけ
const numRule = (label, min, max, opt = false) => v => { if (v == null || v === '') { if (opt) return null; throw new Error(`${label}を入れてください`); } const n = fin(v); if (n == null) throw new Error(`${label}は数字で入れてください`); if (n < min) throw new Error(`${label}は ${min} 以上の数で入れてください`); if (n > max) throw new Error(`${label}は ${max.toLocaleString('ja-JP')} 以下の数で入れてください`); return n; };
const textRule = (label, max = 2000) => v => { const s = v == null ? '' : String(v); if (typeof v === 'object' && v !== null) throw new Error(`${label}は文字で入れてください`); if (s.length > max) throw new Error(`${label}は ${max} 文字までです`); return s; };
export const LINE_RULES = {
  qty: numRule('数量', 0, 1e6), baseCost: numRule('基準原価', 0, 1e10), factoryCost: numRule('工場単価', 0, 1e10, true),
  aMarginPct: numRule('利益率', -50, 500), bMarginPct: numRule('利益率', -50, 500, true), leadDays: numRule('納期（日）', 0, 3650, true),
  accepted: v => { if (v == null || v === '') return null; if (v === true || v === 'true') return true; if (v === false || v === 'false') return false; throw new Error('受注の可否は「可」「不可」から選んでください'); },
  desc: textRule('品名', 200), bNote: textRule('メモ'), cNote: textRule('メモ'), rateSet: textRule('単価表', 40),
};
const BAD_KEY = k => k === '__proto__' || k === 'constructor' || k === 'prototype';
function metaValue(key, v) { if (key === 'requiredLead') return numRule('希望納期（日）', 0, 3650, true)(v); if (v == null) return null; if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error('数字を確かめてください'); return v; } if (typeof v === 'boolean') return v; if (typeof v === 'object') throw new Error('この項目は文字で入れてください'); return textRule('この項目')(v); }
// 編集の適用（権限検証つき）。値が正しくないときは、何を直せばよいかを書いた Error を投げる（何も変えない）
export function applyEdit(est, { role, who, lineId, field, value }) {
  field = String(field ?? ''); const f = lineId ? 'lines.' + field : field; if (!canEdit(role, f)) throw new Error(`${ROLES[role]?.name || role} は「${field}」を編集できません`);
  if (est.currentOrg !== role) throw new Error(`現在は ${ROLES[est.currentOrg].name} の担当段階です。${ROLES[role].name} は編集できません`);
  const now = new Date().toISOString(); let before;
  if (lineId) { const rule = Object.prototype.hasOwnProperty.call(LINE_RULES, field) ? LINE_RULES[field] : null; if (!rule) throw new Error(`「${field}」は編集できない項目です`); const l = est.lines.find(x => x.id === lineId); if (!l) throw new Error('明細がありません'); value = rule(value); before = l[field]; l[field] = value; }
  else { const seg = field.split('.'); const [a, b] = seg; if (seg.length > 2 || a === 'lines' || seg.some(k => !k || BAD_KEY(k))) throw new Error(`「${field}」は編集できない項目です`); if (a === 'meta') { if (b) value = metaValue(b, value); else if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('見積の条件の形が正しくありません'); if (b && (!est.meta || typeof est.meta !== 'object')) est.meta = {}; } if (b) { before = est[a][b]; est[a][b] = value; } else { before = est[a]; est[a] = value; } }
  est.updatedAt = now; est.audit.push({ at: now, who, org: role, action: 'edit', field: f, lineId, before, after: value }); return est;
}
// 受け渡し: 現段階の内容を改訂として凍結し、次の会社へ
export function handoff(est, { from, to, who, note = '', due = null, review = null }) {
  if (est.currentOrg !== from) throw new Error('受け渡し元が現在の担当と一致しません'); if (!ROLES[from].handoffTo.includes(to)) throw new Error(`${from} → ${to} の受け渡しは定義されていません`);
  const now = new Date().toISOString(); const snap = JSON.parse(JSON.stringify({ lines: est.lines, meta: est.meta, totals: totals(est) }));
  est.revisions.push({ rev: est.revision, org: from, who, at: now, note, snapshot: snap }); est.revision += 1; est.currentOrg = to;
  est.status = to === 'B' ? 'to_B' : to === 'C' ? 'to_C' : (from === 'C' ? 'from_C' : 'draft');
  const token = 'h_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); est.tokens[to] = token; est.handoffs.push({ at: now, from, to, who, note, token, due: due || null }); est.due = due || null;
  est.audit.push({ at: now, who, org: from, action: 'handoff', note: `${ROLES[from].name} → ${ROLES[to].name}` + (note ? '：' + note : '') }); if (review && from === 'A') { est.reviewSummary = { ...review, at: now, by: who }; est.audit.push({ at: now, who, org: from, action: 'review', note: `確認リスト: 確認済 ✓ ${review.ok} / 対応済 ${review.fixed} / 未確認 ${review.open}（${review.items.length} 項目）` }); } est.updatedAt = now; return { est, token };
}
export function finalize(est, { who, org, note = '' }) { if (org !== 'A') throw new Error('確定は A社のみ'); if (est.currentOrg !== 'A') throw new Error(`いまは ${ROLES[est.currentOrg]?.name || est.currentOrg} の担当です。戻ってきてから確定してください`); est.status = 'final'; est.currentOrg = 'A'; est.due = null; const now = new Date().toISOString(); est.audit.push({ at: now, who, org, action: 'finalize', note: '見積を確定' + (note ? '：' + note : '') }); est.updatedAt = now; return est; }
// 打合せの記録（どの会社でも追加可。監査ログにも残す）
/* 打合せの日時は、端末の時刻で書く（ISO の文字列を切ると UTC になり、日本では 9 時間ずれる） */
const localYmdHm = at => { const d = new Date(at); if (isNaN(d)) return String(at || '').slice(0, 16).replace('T', ' '); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
export function addMeeting(est, { who, org, at, minutes = 30, title = '', tool = '', attendees = [] }) { const now = new Date().toISOString(); est.meetings = est.meetings || []; const m = { id: 'M' + Date.now().toString(36), at, minutes, title, tool, attendees, by: who, org, createdAt: now }; est.meetings.push(m); est.audit.push({ at: now, who, org, action: 'meeting', note: `打合せ ${localYmdHm(at)}（${minutes} 分・${tool}）${title ? '：' + title : ''}` }); est.updatedAt = now; return m; }
export function reject(est, { who, org, note }) { if (!ROLES[org]) throw new Error('役割が正しくありません'); if (est.status === 'final') throw new Error('確定した見積は差戻しできません'); if (est.currentOrg !== org) throw new Error(`いまは ${ROLES[est.currentOrg]?.name || est.currentOrg} の担当です。担当の会社だけが差戻しできます`); const now = new Date().toISOString(); est.status = 'rejected'; est.currentOrg = 'A'; est.audit.push({ at: now, who, org, action: 'reject', note: note || '差戻し' }); est.updatedAt = now; return est; }
// 役割向けの表示用フィルタ（見せてはいけない列を落とす）
// 明細で見せない項目。B（販売）: 工場の単価・原価の内訳・基準原価と A の利益率。C（加工工場）: 基準原価・利益率・売値
const HIDDEN = {
  B: ['factoryCost', 'breakdown', 'cNote', 'leadDays', 'leadGuess', 'baseCost', 'aMarginPct', 'costOwn', 'costSub', 'rateSet', 'modelCost', 'learned'],
  C: ['costOwn', 'costSub', 'rateSet', 'baseCost', 'aMarginPct', 'bMarginPct', 'bNote', 'breakdown', 'modelCost', 'learned', 'leadGuess', 'bPrice'],
};
const hiddenFor = role => HIDDEN[role] || [...new Set([...HIDDEN.B, ...HIDDEN.C])]; /* 分からない役割には、いちばん少なく見せる */
// B には A の売値（aPrice）を、原価を消す前に計算して入れる（工場の回答があれば、その単価から）。C には売値を入れない（null）
function redactLine(l, role) { if (!l || typeof l !== 'object') return l; const aPrice = role === 'B' ? linePrices(l).aPrice : null; for (const k of hiddenFor(role)) delete l[k]; l.aPrice = aPrice; return l; }
export function redact(est, role) {
  if (role === 'A') return est; const e = JSON.parse(JSON.stringify(est)); const hide = new Set(hiddenFor(role));
  for (const l of e.lines || []) redactLine(l, role);
  // 受け渡しのときに残した控え（改訂）も同じように落とし、合計は落としたあとの明細から出し直す
  for (const r of e.revisions || []) { const s = r?.snapshot; if (!s) continue; for (const l of s.lines || []) redactLine(l, role); s.totals = totals({ lines: s.lines || [] }); }
  // 変更の記録: 見せない項目の「変更前・変更後」は消す（変えたこと自体は残す）。単価表・モデルの変更も中身は見せない
  for (const a of e.audit || []) { const f = String(a?.field || ''); const k = f.startsWith('lines.') ? f.slice(6).split('.')[0] : f.split('.')[0]; if (f && (hide.has(k) || k === 'rates' || k === 'model')) { delete a.before; delete a.after; } }
  // 共有リンクの合言葉は、自分あてのものだけ
  e.tokens = e.tokens && e.tokens[role] ? { [role]: e.tokens[role] } : {}; for (const hd of e.handoffs || []) if (hd && hd.to !== role) delete hd.token;
  delete e.rates; delete e.rateSet; return e;
}
// 差分（改訂比較）
export function diffRevisions(a, b) { const out = []; const map = new Map(a.lines.map(l => [l.id, l])); for (const l of b.lines) { const o = map.get(l.id); if (!o) { out.push({ lineId: l.id, change: 'added' }); continue; } for (const k of ['qty', 'baseCost', 'factoryCost', 'aMarginPct', 'bMarginPct', 'leadDays', 'accepted']) if (o[k] !== l[k]) out.push({ lineId: l.id, desc: l.desc, field: k, before: o[k], after: l[k] }); } return out; }

// 期限・未回答日数（業務フロー／ダッシュボード用）
export function deadlineInfo(est, now = new Date()) {
  if (!est || est.status === 'final') return null; const last = est.handoffs?.[est.handoffs.length - 1] || null; const since = last ? Math.floor((now - new Date(last.at)) / 86400000) : null;
  /* 期限は日付どうしで比べる（日付だけの文字列をそのまま Date にすると UTC の 0 時になり、日本では 9 時間ずれる） */ const dm = String(est.due || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); const due = dm ? new Date(+dm[1], dm[2] - 1, +dm[3]) : null; const left = due ? Math.round((due - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000) : null;
  return { due: est.due, left, overdue: left != null && left < 0, since, waitingOn: est.currentOrg };
}

// 記録の文から金額を消す（「（金額 +50,000 円）」は丸ごと、そのほかの「12,345 円」「¥12,345」は「—」に）
export const hideMoneyText = s => String(s ?? '').replace(/（金額[^）]*）/g, '').replace(/[¥￥]\s?[-+]?\d[\d,]*|[-+]?\d[\d,]*\s*円/g, '—');
// B社・C社が書き出すプロジェクトには、単価表（自社・外注）と注文の金額（工場の見積額・変更の増減額・記録の中の金額）を入れない
export function projectForRole(d, role) {
  if (role === 'A') return d; const o = JSON.parse(JSON.stringify(d)); o.rates = null; o.ratesSub = null; o.rateSet = null;
  const od = o.order; if (od) { if (od.factory) { od.factory.price = null; od.factory.rate = null; } for (const q of od.factoryQuotes || []) q.price = null; for (const c of od.changes || []) c.costDelta = 0; for (const x of od.history || []) if (x.note) x.note = hideMoneyText(x.note); od.moneyHidden = true; }
  return o;
}
