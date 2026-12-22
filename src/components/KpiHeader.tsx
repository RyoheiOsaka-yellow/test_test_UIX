import { useInspectionStore } from '@/services/inspectionStore'
import { GRADE_COLORS, GRADE_ORDER, gradeLabel } from '@/services/grading'
import type { ViewId } from '@/views'

function Kpi({ label, value, unit, tone = 'text-ink', onClick }: { label: string; value: string; unit?: string; tone?: string; onClick?: () => void }) {
  const body = (
    <>
      <span className="label block truncate">{label}</span>
      <span className={`num block text-[24px] leading-tight ${tone}`}>
        {value}
        {unit && <span className="ml-1 text-[11px] text-ink-3">{unit}</span>}
      </span>
    </>
  )
  const cls = 'flex min-w-0 flex-col justify-start bg-panel px-3 py-2 text-left lg:px-4'
  return onClick ? (
    <button className={`${cls} hover:bg-panel-2`} onClick={onClick}>{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export function KpiHeader({ go }: { go: (v: ViewId) => void }) {
  const kpi = useInspectionStore((s) => s.kpi)
  const profile = useInspectionStore((s) => s.profile)
  const n = (v: number) => v.toLocaleString('ja-JP')
  const total = kpi.totalInspected
  const L = profile.kpiLabels
  return (
    <section aria-label="集計" className="grid shrink-0 grid-cols-3 gap-px border border-border bg-border-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_minmax(280px,2fr)_repeat(2,minmax(0,1fr))]">
      <Kpi label={L?.total ?? '検査総数'} value={n(total)} />
      <Kpi label={L?.pass ?? '合格'} value={n(kpi.pass)} tone="text-green" />
      <Kpi label={L?.reject ?? '不良'} value={n(kpi.reject)} tone="text-red" />
      <Kpi label="確認待ち →" value={n(kpi.pendingReview)} tone={kpi.pendingReview ? 'text-violet' : 'text-ink'} onClick={() => go('review')} />
      <div className="order-last col-span-3 bg-panel px-3 py-2 lg:order-none lg:col-span-1 lg:px-4">
        <span className="label">グレード構成</span>
        <div className="mt-1 flex h-[10px] gap-[2px]" aria-hidden>
          {total ? GRADE_ORDER.map((g) => kpi.grades[g] > 0 && <div key={g} style={{ flex: kpi.grades[g], background: GRADE_COLORS[g], minWidth: 3 }} />) : <div className="flex-1 bg-border-2" />}
        </div>
        <div className="mt-1 flex flex-wrap gap-x-3 text-[11.5px] text-ink-2">
          {GRADE_ORDER.map((g) => (
            <span key={g} title={gradeLabel(g, profile)} className="whitespace-nowrap">
              <span className="mr-1 inline-block h-[8px] w-[8px]" style={{ background: GRADE_COLORS[g] }} />
              {g} <span className="num text-ink">{n(kpi.grades[g])}</span>
            </span>
          ))}
        </div>
      </div>
      <Kpi label={L?.yield ?? '良品率'} value={total ? (kpi.yieldRate * 100).toFixed(1) : '—'} unit="%" />
      <Kpi label="処理速度" value={kpi.throughputBpm ? kpi.throughputBpm.toFixed(0) : '—'} unit={L?.throughputUnit ?? '本/分'} />
    </section>
  )
}
