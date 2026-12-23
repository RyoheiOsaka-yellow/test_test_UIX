import type { InspectionEvent, InspectionRecord } from '@/types/inspection'

/** 書き出し内容の組み立て（保存は saveFile.ts） */
export const fileStamp = (d = new Date()) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function csvEscape(v: unknown): string {
  let s = v === undefined || v === null ? '' : String(v)
  // 表計算ソフトで式として実行されないようにする（数値はそのまま）
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Excel が UTF-8 と認識できるように BOM を付ける */
const csv = (rows: unknown[][]) => '\uFEFF' + rows.map((r) => r.map(csvEscape).join(',')).join('\r\n')

export function eventsJson(events: InspectionEvent[], records: InspectionRecord[]) {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      system: 'JEV Visual Inspection Prototype',
      events: events.map((e) => ({ ...e, timestamp: new Date(e.timestamp).toISOString() })),
      inspections: records,
    },
    null,
    2,
  )
}

export function eventsCsv(events: InspectionEvent[]) {
  return csv([
    ['seq', 'timestamp', 'video_time', 'type', 'object_id', 'severity', 'message'],
    ...events.map((e) => [e.seq, new Date(e.timestamp).toISOString(), e.videoTime?.toFixed(3), e.type, e.objectId, e.severity, e.message]),
  ])
}

export function recordsCsv(records: InspectionRecord[]) {
  return csv([
    ['timestamp', 'object_id', 'video_time', 'object_confidence', 'attribute_confidence', 'alignment', 'measurement', 'decision', 'grade', 'severity', 'decision_confidence', 'reason', 'evidence_samples', 'evidence_stability', 'engine', 'rule_decision', 'action', 'latency_ms', 'human_override', 'truth'],
    ...records.map((r) => [
      r.timestamp,
      r.objectId,
      r.videoTime.toFixed(3),
      r.vision.object.toFixed(3),
      r.vision.attribute.toFixed(3),
      r.vision.alignment.toFixed(3),
      r.measurement?.value.toFixed(4),
      r.decision.result,
      r.decision.grade,
      r.decision.severity?.toFixed(3),
      r.decision.confidence.toFixed(3),
      r.decision.reason,
      r.state.evidence?.samples,
      r.state.evidence?.stability.toFixed(3),
      r.decision.engine,
      r.decision.shadow?.decision,
      r.action,
      r.latencyMs.toFixed(1),
      r.humanOverride,
      r.truth,
    ]),
  ])
}
