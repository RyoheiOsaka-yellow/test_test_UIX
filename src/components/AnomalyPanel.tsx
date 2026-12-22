import { decisionJa, reasonJa } from '@/i18n/ja'
import { useInspectionStore } from '@/services/inspectionStore'
import type { ViewId } from '@/views'
import { SnapshotImage } from './SnapshotImage'
import { Panel, formatClock, pct } from './Panel'

/** 最後に「不良」とした対象 */
export function AnomalyPanel({ go }: { go: (v: ViewId) => void }) {
  const a = useInspectionStore((s) => s.anomaly)
  const profile = useInspectionStore((s) => s.profile)
  if (!a) return null
  return (
    <Panel
      title={`直近の${decisionJa('REJECT', profile)}`}
      right={<button className="text-[12px] text-cyan hover:underline" onClick={() => go('analysis')}>履歴を見る</button>}
      className="shrink-0"
      bodyClassName="p-3"
    >
      <div key={a.key} className="flash-red flex gap-3">
        <SnapshotImage recordKey={a.key} alt={`${a.objectId} の切り抜き`} box className="h-[72px] w-[84px] shrink-0" />
        <div className="min-w-0 text-[12px] leading-relaxed text-ink-2">
          <div className="num text-[14px] text-ink">{a.objectId}</div>
          <div className="text-ink">{reasonJa(a.issue, profile)}</div>
          <div className="num">{formatClock(a.timestamp).slice(0, 8)}・{pct(a.confidence)}</div>
        </div>
      </div>
    </Panel>
  )
}
