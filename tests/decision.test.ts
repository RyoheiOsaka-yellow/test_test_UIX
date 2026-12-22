import { describe, expect, test } from 'vitest'
import { redecide, suggestThresholds, tallyRecorded, truthOf, whatIf } from '@/services/analysis'
import { simulateLineDecision, simulateObjectDecision } from '@/services/decisionEngine'
import { recordsCsv } from '@/services/exportLog'
import { GRADE_THRESHOLDS, normalizeThresholds } from '@/services/grading'
import { buildReportHtml } from '@/services/report'
import { EventBus } from '@/services/eventBus'
import { InspectionStore } from '@/services/inspectionStore'
import { PROFILES } from '@/profiles'
import { LINE_DECISION_OPTIONS, OBJECT_DECISION_OPTIONS, type InspectionRecord, type InspectionState, type LineState, type RecordTruth } from '@/types/inspection'
import { playOnce } from './helpers'

const state = (attribute: number, stability = 0.9): InspectionState => ({
  objectId: '#001', objectConfidence: 0.95, attributeConfidence: attribute, alignmentScore: 0.9, inspectionZone: true,
  evidence: { samples: 20, median: attribute, spread: (1 - stability) * 0.25, stability, recentRejectRate: 0 },
})
let n = 0
const record = (attribute: number, truth?: RecordTruth, over: Partial<InspectionRecord> = {}): InspectionRecord => {
  const s = state(attribute)
  const d = simulateObjectDecision(s, OBJECT_DECISION_OPTIONS)
  return {
    key: `t${++n}`, timestamp: new Date(n * 1000).toISOString(), ts: n * 1000, objectId: `#${n}`, videoTime: 0, state: s, truth,
    vision: { object: 0.95, attribute, alignment: 0.9 }, decision: { result: d.decision === 'RECHECK' ? 'HUMAN_REVIEW' : d.decision, confidence: d.confidence, reason: d.reason, engine: 'simulation', grade: d.grade, severity: d.severity },
    action: d.action, latencyMs: 50, ...over,
  }
}

describe('物体の判断', () => {
  test('異常度が上がると合格 → 人 → 不良の順に進み、逆戻りしない', () => {
    const rank = { PASS: 0, HUMAN_REVIEW: 1, REJECT: 2 }
    let prev = 0
    for (let a = 1; a >= 0; a -= 0.01) {
      const r = rank[redecide(state(a), GRADE_THRESHOLDS).outcome]
      // 境界のすぐ近くは不確実として人へ回るので、不良 → 人 の 1 段だけは許す
      expect(r).toBeGreaterThanOrEqual(prev === 2 ? 1 : prev)
      prev = r
    }
    expect(prev).toBe(2)
  })
  test('確信度 0.65 未満で自動処置しない', () => {
    for (let a = 0; a <= 1; a += 0.005)
      for (const st of [0, 0.3, 0.6, 1]) {
        const r = simulateObjectDecision(state(a, st), OBJECT_DECISION_OPTIONS)
        if (r.confidence < 0.65) expect(['HUMAN_REVIEW', 'RECHECK']).toContain(r.decision)
      }
  })
  test('選択肢スコアは合計 1 で、選んだものが最大', () => {
    for (let a = 0; a <= 1; a += 0.05) {
      const r = simulateObjectDecision(state(a), OBJECT_DECISION_OPTIONS)
      const v = Object.values(r.optionScores!)
      expect(v.reduce((x, y) => x + y, 0)).toBeCloseTo(1)
      expect(r.optionScores![r.decision]).toBeCloseTo(Math.max(...v))
    }
  })
})

describe('ラインの判断', () => {
  const line = (o: Partial<LineState>) => simulateLineDecision({ rejectRate: 0.05, normalRate: 0.05, cameraConfidence: 1, lineSpeedBpm: 60, previousFailures: 0, windowSeconds: 60, ...o }, LINE_DECISION_OPTIONS)
  test('B 率は普段より増えたときだけ注視する', () => {
    expect(line({ marginalRate: 0.5 }).decision).toBe('NORMAL')
    expect(line({ marginalRate: 0.5, marginalBaseline: 0.45 }).decision).toBe('NORMAL')
    expect(line({ marginalRate: 0.7, marginalBaseline: 0.45 })).toMatchObject({ decision: 'WATCH', reason: 'MARGINAL_RATE_ELEVATED' })
  })
})

describe('試算と提案', () => {
  test('同じ境界なら差は出ない。境界を緩めると確認が減り、境界品の素通しが増える', () => {
    const rs = [...Array.from({ length: 20 }, () => record(0.95, 'good')), ...Array.from({ length: 6 }, () => record(0.6, 'borderline')), ...Array.from({ length: 6 }, () => record(0.05, 'defect'))]
    expect(whatIf(rs, GRADE_THRESHOLDS, GRADE_THRESHOLDS).changed).toHaveLength(0)
    const w = whatIf(rs, GRADE_THRESHOLDS, normalizeThresholds({ B: 0.15, C: 0.6, D: 0.7, E: 0.8 }))
    expect(w.after.review).toBeLessThan(w.before.review)
    expect(w.after.borderlinePassed).toBe(6)
    expect(w.after.escape).toBe(0)
  })
  test('提案は見逃し・素通し・過検出を増やさない', () => {
    const rs = [...Array.from({ length: 30 }, (_, i) => record(0.7 + i * 0.01, 'good')), ...Array.from({ length: 10 }, (_, i) => record(0.05 + i * 0.03, 'defect'))]
    const s = suggestThresholds(rs, GRADE_THRESHOLDS)!
    const w = whatIf(rs, GRADE_THRESHOLDS, s.thresholds)
    expect(w.after.review).toBeLessThan(w.before.review)
    expect(w.after.escape).toBeLessThanOrEqual(w.before.escape)
    expect(w.after.overkill).toBeLessThanOrEqual(w.before.overkill)
  })
  test('正解が足りないときは提案しない', () => {
    expect(suggestThresholds(Array.from({ length: 50 }, () => record(0.7)), GRADE_THRESHOLDS)).toBeNull()
  })
  test('人の判定が正解として優先される', () => {
    const r = record(0.95, 'good', { humanOverride: 'REJECT' })
    expect(truthOf(r)).toBe('defect')
    expect(tallyRecorded([r]).escape).toBe(1)
  })
  test('境界は順序を保つ', () => {
    const t = normalizeThresholds({ B: 0.9, C: 0.1, D: 0.1, E: 0.1 })
    expect(t.B < t.C && t.C < t.D && t.D < t.E).toBe(true)
  })
})

describe('人の確認', () => {
  test('まとめて判定し、取り消すと件数も集計も元に戻る', async () => {
    const { events } = await playOnce('bottle-cap', { fps: 30, scenario: 'sensor_noise' })
    const bus = new EventBus()
    const store = new InspectionStore()
    store.attach(bus)
    for (const e of events) bus.emit(e.type, e.message, { objectId: e.objectId, videoTime: e.videoTime, data: e.data })
    const before = store.getState()
    expect(before.reviewQueue.length).toBeGreaterThan(3)
    expect(before.kpi.pendingReview).toBe(before.reviewQueue.length)
    expect(before.kpi.pass + before.kpi.reject + before.kpi.pendingReview).toBe(before.kpi.totalInspected)
    store.resolveReviews(before.reviewQueue.map((r) => r.key), 'PASS', bus)
    const done = store.getState()
    expect(done.reviewQueue).toHaveLength(0)
    expect(done.kpi.pass + done.kpi.reject).toBe(done.kpi.totalInspected)
    store.undoReview(bus)
    const back = store.getState()
    expect(back.kpi).toEqual(before.kpi)
    expect(back.reviewStats).toEqual(before.reviewStats)
    expect(back.reviewQueue.map((r) => r.key)).toEqual(before.reviewQueue.map((r) => r.key))
  })
})

describe('書き出し', () => {
  test('CSV は式として実行される値を無害化し、列数がそろう', () => {
    const csv = recordsCsv([record(0.9, 'good', { objectId: '=1+1' }), record(0.1, 'defect')])
    expect(csv).toContain("'=1+1")
    const cols = csv.split('\r\n').map((l) => l.split(',').length)
    expect(new Set(cols).size).toBe(1)
  })
  test('レポートは記録の文字列をエスケープし、模擬であることを明記する', () => {
    const html = buildReportHtml({ profile: PROFILES['bottle-cap'], scenarioName: '<b>x', records: [record(0.05, 'defect', { objectId: '<img src=x>' })], thresholds: { ...GRADE_THRESHOLDS }, thresholdLog: [], duplicatesSkipped: 0, simulated: true, snapshot: () => undefined })
    expect(html).not.toContain('<img src=x>')
    expect(html).toContain('&lt;b&gt;x')
    expect(html).toContain('模擬エンジン')
  })
})
