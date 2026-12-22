import { LINE_DECISION_JA, reasonJa } from '@/i18n/ja'
import { useInspectionStore } from '@/services/inspectionStore'
import { Panel, decisionColor, pct } from './Panel'

/** 第2階層の Jev: ライン全体の判断（正常 / 注視 / 減速 / 停止） */
export function LineDecisionPanel() {
  const ld = useInspectionStore((s) => s.lineDecision)
  const profile = useInspectionStore((s) => s.profile)
  if (profile.lineMonitoring === false) return null
  return (
    <Panel title="ライン全体の判断" right={<span className="text-[11px] text-ink-3">直近60秒</span>} className="shrink-0" bodyClassName="p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`text-[20px] font-bold ${ld ? (decisionColor[ld.decision] ?? 'text-violet') : 'text-ink-3'}`}>{ld ? LINE_DECISION_JA[ld.decision] : '集計中'}</span>
        {ld && <span className="num text-[12px] text-ink-2">確信度 {pct(ld.confidence)}</span>}
      </div>
      <div className="mt-0.5 text-[12px] text-ink-2">{ld ? reasonJa(ld.reason, profile) : '6件以上の判定がたまると評価します'}</div>
      <ol className="mt-2 grid grid-cols-4 gap-[2px] text-center text-[11.5px]" aria-label="判断の段階">
        {(['NORMAL', 'WATCH', 'SLOW_LINE', 'STOP_LINE'] as const).map((o) => (
          <li key={o} aria-current={ld?.decision === o} className={`py-1 ${ld?.decision === o ? 'bg-ink font-bold text-bg' : 'bg-border-2 text-ink-3'}`}>
            {LINE_DECISION_JA[o]}
          </li>
        ))}
      </ol>
    </Panel>
  )
}
