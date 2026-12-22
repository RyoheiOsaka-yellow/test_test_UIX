import type { Grade } from '@/types/inspection'
import { useInspectionStore } from '@/services/inspectionStore'
import { GRADE_COLORS, GRADE_ORDER, gradeLabel, type GradeThresholds } from '@/services/grading'

export const gradeEdges = (t: GradeThresholds) => [0, t.B, t.C, t.D, t.E, 1]

/** 5 段階グレードの帯（A 緑 → E 赤）と異常度の位置 */
export function GradeScale({ severity, grade }: { severity?: number; grade?: Grade }) {
  const t = useInspectionStore((s) => s.gradeThresholds)
  const edges = gradeEdges(t)
  return (
    <div>
      <div className="relative flex h-[8px] w-full gap-[2px]">
        {GRADE_ORDER.map((g, i) => (
          <div key={g} className="h-full" style={{ width: `${(edges[i + 1] - edges[i]) * 100}%`, background: GRADE_COLORS[g], opacity: !grade || grade === g ? 1 : 0.25 }} />
        ))}
        {severity !== undefined && (
          <div className="absolute -top-[3px] h-[14px] w-[3px] bg-ink ring-1 ring-bg" style={{ left: `calc(${Math.min(100, Math.max(0, severity * 100))}% - 1px)` }} />
        )}
      </div>
      <div className="mt-[3px] flex text-[11px] leading-none text-ink-3">
        {GRADE_ORDER.map((g, i) => (
          <span key={g} style={{ width: `${(edges[i + 1] - edges[i]) * 100}%` }} className={grade === g ? 'font-bold text-ink' : ''}>
            {g}
          </span>
        ))}
      </div>
    </div>
  )
}

/** グレード章（文字 + 日本語。色だけに頼らない） */
export function GradeBadge({ grade, size = 'md' }: { grade?: Grade; size?: 'sm' | 'md' }) {
  const profile = useInspectionStore((s) => s.profile)
  if (!grade) return null
  const c = GRADE_COLORS[grade]
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-bold leading-none text-bg ${size === 'md' ? 'px-2 py-[5px] text-[13px]' : 'px-1.5 py-[3px] text-[11px]'}`}
      style={{ background: c }}
    >
      <span className={size === 'md' ? 'text-[16px]' : ''}>{grade}</span>
      <span>{gradeLabel(grade, profile)}</span>
    </span>
  )
}
