import { useEffect, useRef, useState } from 'react'
import type { EventSeverity, InspectionEvent, InspectionEventType } from '@/types/inspection'
import { useInspectionStore } from '@/services/inspectionStore'
import { Panel, formatClock } from './Panel'

const severityTone: Record<EventSeverity, string> = { info: 'text-ink-2', ok: 'text-ink', warn: 'text-yellow', error: 'text-red' }
const typeTone: Partial<Record<InspectionEventType, string>> = { PASS: 'text-green', HUMAN_REVIEW: 'text-violet', HUMAN_OVERRIDE: 'text-violet', LINE_DECISION: 'text-cyan', SYSTEM: 'text-ink-2' }

/** 通過ごとの細かい記録（進入・追跡・計測）を除いた、判断と操作だけ */
const KEY_TYPES = new Set<InspectionEventType>(['PASS', 'REJECT', 'HUMAN_REVIEW', 'RECHECK', 'LINE_DECISION', 'ALERT', 'HUMAN_OVERRIDE', 'SYSTEM'])

export function EventLog() {
  const events = useInspectionStore((s) => s.events)
  const [all, setAll] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  /** 一番下を見ている間だけ自動で追う（読み返し中に動かさない） */
  const stick = useRef(true)

  useEffect(() => {
    const el = bodyRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [events, all])

  const shown = (all ? events : events.filter((e: InspectionEvent) => KEY_TYPES.has(e.type))).slice(-120)
  return (
    <Panel
      title="ログ"
      right={
        <label className="flex items-center gap-1.5 text-[12px] font-normal text-ink-2">
          <input type="checkbox" className="h-3.5 w-3.5 accent-cyan" checked={all} onChange={(e) => setAll(e.target.checked)} />
          進入・計測も表示
        </label>
      }
      className="h-[260px] lg:h-auto"
      bodyClassName="overflow-hidden"
    >
      <div
        ref={bodyRef}
        className="h-full overflow-y-auto py-1"
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
        }}
      >
        {shown.map((e) => (
          <div key={e.seq} className="log-row">
            <span className="text-ink-3">{formatClock(e.timestamp).slice(0, 8)}</span>
            <span className="text-ink-2">{e.objectId ?? ''}</span>
            <span className={`truncate ${typeTone[e.type] ?? severityTone[e.severity]}`} title={e.message}>{e.message.replace(/^#\d+\s/, '')}</span>
          </div>
        ))}
      </div>
    </Panel>
  )
}
