import type { InspectionProfile, InspectionRecord } from '@/types/inspection'
import { decisionJa, reasonJa } from '@/i18n/ja'
import { reasonPareto, tallyRecorded } from './analysis'
import { GRADE_COLORS, GRADE_ORDER, gradeLabel, type GradeThresholds } from './grading'
import type { ThresholdChange } from './inspectionStore'
import { JEV_MODEL } from './jevClient'
import type { Snapshot } from './snapshotStore'

const esc = (v: unknown) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const time = (ts: number) => new Date(ts).toLocaleString('ja-JP')
const rate = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : '—')

export interface ReportInput {
  profile: InspectionProfile
  scenarioName: string
  records: readonly InspectionRecord[]
  thresholds: GradeThresholds
  thresholdLog: readonly ThresholdChange[]
  duplicatesSkipped: number
  simulated: boolean
  snapshot: (key: string) => Snapshot | undefined
}

/** 1 ファイルで読める検査レポート（印刷を想定した白地の HTML） */
export function buildReportHtml(i: ReportInput): string {
  const { profile: p, records } = i
  const t = tallyRecorded(records)
  const L = { pass: p.kpiLabels?.pass ?? '合格', reject: p.kpiLabels?.reject ?? '不良' }
  const human = records.filter((r) => r.humanOverride)
  const notable = records.filter((r) => (r.humanOverride ?? r.decision.result) !== 'PASS').slice(-24).reverse()
  const row = (a: string, b: string) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`
  const how =
    p.truthSource === 'injected' ? `${p.objectLabel}の位置は実映像の事前追跡、${p.attributeLabel}の良否はデモ用に疑似注入した値です。実際の製品の良否ではありません。`
    : p.truthSource === 'synthetic' ? '合成映像を実際に画素解析して計測した値です。'
    : p.photoJudged ? `${p.objectLabel}の位置は実映像の事前追跡、${p.attributeLabel}の良否は Jev（${JEV_MODEL}、画像機能は試験提供）が切り抜き画像を見て判断した結果です。`
    : `実映像の事前追跡から${p.attributeLabel}を算出した値です。`
  const card = (r: InspectionRecord) => {
    const s = i.snapshot(r.key)
    return `<figure>${s ? `<img src="${s.url}" alt="${esc(r.objectId)}">` : '<div class="noimg">画像なし</div>'}<figcaption><b>${esc(r.objectId)}</b> <i style="background:${r.decision.grade ? GRADE_COLORS[r.decision.grade] : '#ccc'}">${esc(r.decision.grade ?? '—')}</i> ${esc(decisionJa(r.humanOverride ?? r.decision.result, p))}${r.humanOverride ? '（人が判定）' : ''}<br>${esc(reasonJa(r.decision.reason, p))}</figcaption></figure>`
  }
  return `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>検査レポート ${esc(p.name)}</title>
<style>body{font:14px/1.7 "Noto Sans JP","Hiragino Sans","Yu Gothic",sans-serif;color:#17202a;max-width:960px;margin:32px auto;padding:0 20px}h1{font-size:24px;margin:0}h2{font-size:16px;margin:28px 0 8px;border-bottom:2px solid #17202a;padding-bottom:4px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #d5dbe1;padding:6px 8px;text-align:left}th{width:38%;font-weight:500;color:#4a5866}.k{display:flex;flex-wrap:wrap;gap:24px;margin:16px 0}.k div{font-size:12px;color:#4a5866}.k b{display:block;font-size:26px;line-height:1.2;color:#17202a}.bar{display:flex;height:26px;gap:2px}.bar span{display:flex;align-items:center;justify-content:center;font-weight:700;min-width:22px;color:#17202a}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}figure{margin:0;break-inside:avoid}img,.noimg{width:100%;height:120px;object-fit:contain;background:#eef1f4}.noimg{display:flex;align-items:center;justify-content:center;color:#7b8896}figcaption{font-size:12px;line-height:1.5}i{font-style:normal;font-weight:700;padding:0 5px}.note{background:#fff6d6;padding:10px 14px}@media print{body{margin:0}}</style>
<h1>検査レポート：${esc(p.name)}</h1><p>${esc(p.lineName)}・${esc(p.cameraName)}／作成 ${esc(time(Date.now()))}</p>
<p class="note">${i.simulated ? '判断は規則ベースの模擬エンジンによるもので、Jev の実際の判断ではありません。' : ''}${esc(how)} 排出などの処置は実行していません。</p>
${records.length ? `<p>対象期間 ${esc(time(records[0].ts))} 〜 ${esc(time(records[records.length - 1].ts))}</p>` : '<p>記録がありません。</p>'}
<div class="k"><div>${esc(p.kpiLabels?.total ?? '検査数')}<b>${t.total}</b></div><div>自動で${esc(L.pass)}<b>${t.pass}</b></div><div>自動で${esc(L.reject)}<b>${t.reject}</b></div><div>人の確認へ<b>${t.review}</b></div><div>うち人が判定済み<b>${human.length}</b></div></div>
<h2>グレード構成</h2><div class="bar">${GRADE_ORDER.filter((g) => t.grades[g]).map((g) => `<span style="flex:${t.grades[g]};background:${GRADE_COLORS[g]}">${g} ${t.grades[g]}</span>`).join('')}</div><p>${GRADE_ORDER.map((g) => `${g} ${esc(gradeLabel(g, p))}`).join('　')}</p>
<h2>判定の正しさ</h2><table>${t.labelled ? row('正解が分かる件数', `${t.labelled}件（${p.truthSource === 'none' ? '人の判定' : 'デモ用の正解と人の判定'}）`) + row('見逃し（欠陥を合格にした）', `${t.escape} / ${t.defect}件（${rate(t.escape, t.defect)}）`) + row('過検出（良品を不良にした）', `${t.overkill} / ${t.good}件（${rate(t.overkill, t.good)}）`) : row('正解データ', 'なし（人の判定を行うと算出されます）')}</table>
<h2>${esc(L.pass)}以外の主な理由</h2><table>${reasonPareto(records).map((r) => row(`${reasonJa(r.reason, p)}（${decisionJa(r.decision, p)}）`, `${r.count}件`)).join('') || row('該当なし', '')}</table>
<h2>検査条件</h2><table>${row('シナリオ', i.scenarioName)}${row('検出方法', p.detectorNote)}${row('グレード境界（異常度）', GRADE_ORDER.slice(1).map((g) => `${g} ${i.thresholds[g as keyof GradeThresholds].toFixed(2)}`).join(' / '))}${p.duplicateGuard ? row('二重検出として除外', `${i.duplicatesSkipped}件`) : ''}${i.thresholdLog.map((c) => row(`境界の変更 ${time(c.ts)}`, `${(['B', 'C', 'D', 'E'] as const).filter((k) => c.before[k] !== c.after[k]).map((k) => `${k} ${c.before[k].toFixed(2)}→${c.after[k].toFixed(2)}`).join('、')}${c.note ? `（${c.note}）` : ''}`)).join('')}</table>
<h2>${esc(L.pass)}以外の対象（新しい順、最大24件）</h2><div class="g">${notable.map(card).join('') || '<p>該当なし</p>'}</div></html>`
}
