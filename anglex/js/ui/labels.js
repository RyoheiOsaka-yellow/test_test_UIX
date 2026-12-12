// 画面に出す言葉の共通部品: 部品の種類の日本語名・日付（この端末の時刻）・失敗の言い方
// 内部のキー（member / plate など）や英語のエラー文を、そのまま画面に出さないために使う

/* 部品の種類（parts の kind）の日本語名 */
export const KIND_JA = { member: '形鋼', plate: '板', pipe: '配管', bolt: 'ボルト', nut: 'ナット', washer: '座金', anchor: 'アンカー', rod: '吊ボルト', ubolt: 'Uボルト', weld: '溶接', custom: '部品' };
/* 部品の呼び名: 名前があれば名前、なければ種類の日本語名 */
export const partLabel = pt => (pt && (pt.name || KIND_JA[pt.kind])) || '部品';

const pad = n => String(n).padStart(2, '0');
const toDate = s => { if (s instanceof Date) return s; if (s == null || s === '') return null; const d = new Date(s); return isNaN(d) ? null : d; };
/* 日付だけ: 2026/01/31（この端末の時刻で。ISO 文字列を切り出すと日本では 9 時間ずれる） */
export function ymd(s) { const d = toDate(s); return d ? `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}` : ''; }
/* 日付と時刻: 2026/01/31 09:05 */
export function ymdHm(s) { const d = toDate(s); return d ? `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}` : ''; }
/* <input type="date"> に入れる値: 2026-01-31（この端末の日付） */
export function dateInputValue(s = new Date()) { const d = toDate(s); return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : ''; }

/* サーバーやブラウザが返す英語のエラー文を、分かる言葉に直す。知らない文はそのまま返す */
const ERR_JA = [
  [/failed to fetch|networkerror|load failed|network request failed/i, '通信できませんでした。接続を確かめて、もう一度お試しください'],
  [/^unauthorized$|token not found/i, 'サインインが切れました。サインインし直してください'],
  [/^forbidden$/i, 'この役割ではできない操作です'],
  [/^not found$/i, '相手のデータが見つかりません。画面を開き直してください'],
  [/^internal server error$/i, 'サーバーで問題が起きました。少し待って、もう一度お試しください'],
  [/^unknown spec: ?(.*)$/i, '鋼材の仕様「$1」を読めません。仕様の書き方を確かめてください'],
  [/^family (.*)$/i, '部材の種類（$1）が見つかりません'],
  [/^type (.*)$/i, '部材の種類（$1）が見つかりません'],
];
export function errText(e) {
  const m = String((e && e.message) ?? e ?? '').trim(); if (!m) return '原因は分かりません。もう一度お試しください';
  for (const [re, ja] of ERR_JA) { if (re.test(m)) return m.replace(re, ja); }
  return m;
}
/* 「〜できませんでした: 理由」の形にそろえる */
export const failText = (what, e) => `${what}: ${errText(e)}`;
