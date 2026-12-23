import { useSyncExternalStore } from 'react'
import type {
  DecisionResult,
  InspectionEvent,
  InspectionProfile,
  InspectionTrigger,
  StateReading,
  InspectionRecord,
  InspectionState,
  LineDecisionResult,
  Grade,
  ObjectDecision,
  OverlaySettings,
  PlaybackRate,
  ScenarioId,
  VideoSource,
} from '@/types/inspection'
import { DEFAULT_GATE } from '@/types/inspection'
import { GRADE_THRESHOLDS, type GradeThresholds } from './grading'
import { DEFAULT_PROFILE_ID, PROFILES } from '@/profiles'
import { decisionJa } from '@/i18n/ja'
import type { EventBus } from './eventBus'
import type { JevUsage } from './jevDecisionEngine'
import { snapshotStore } from './snapshotStore'

/**
 * Dashboard state, derived from the event stream.
 *
 * Deliberately a tiny external store (useSyncExternalStore) instead of React
 * state so that the 60fps overlay never goes through React, while the
 * dashboard re-renders only on events (a few per second).
 */

export interface KpiState {
  totalInspected: number
  pass: number
  reject: number
  recheck: number
  humanReview: number
  /** Objects currently pending human review. */
  pendingReview: number
  yieldRate: number
  throughputBpm: number
  decisionLatencyMs: number
  /** 5 段階グレードの件数 */
  grades: Record<Grade, number>
}

export interface CurrentObject {
  key?: string
  objectId: string
  objectConfidence: number
  attributeConfidence: number
  alignment: number
  measurement?: { key: string; value: number; target: number; tolerance: number; confidence: number; tiltDeg: number; truth?: number }
  decision?: DecisionResult
  state?: InspectionState
  updatedAt: number
}

export interface AnomalyInfo {
  key: string
  objectId: string
  issue: string
  confidence: number
  action: string
  timestamp: number
}

export interface ReviewItem {
  /** 記録キー（切り抜き画像と InspectionRecord を引く） */
  key: string
  objectId: string
  grade?: Grade
  severity?: number
  attributeConfidence: number
  objectConfidence: number
  jevConfidence: number
  /** 判断の全体（選択肢スコア・根拠） */
  result: DecisionResult
  reason: string
  timestamp: number
}

export interface SeriesPoint {
  /** Wall-clock second (ms since epoch, floored to the second). */
  t: number
  pass: number
  reject: number
  review: number
}

export interface CapPoint {
  t: number
  objectId: string
  attribute: number
  decision: ObjectDecision
  grade?: Grade
  severity?: number
}

export interface LineAlert {
  active: boolean
  rejectRate: number
  since: number
  message: string
}

export interface FactoryStatus {
  camera: 'ONLINE' | 'OFFLINE' | 'DEGRADED'
  vision: 'ACTIVE' | 'IDLE'
  jev: 'SIMULATED' | 'LIVE' | 'FALLBACK'
  line: 'RUNNING' | 'PAUSED' | 'STOPPED'
}

export interface InspectionStoreState {
  profile: InspectionProfile
  /** 現在有効な検査トリガー（合成映像のときは既定ゲート） */
  trigger: InspectionTrigger
  mode: 'SIMULATION' | 'JEV_LIVE'
  engineFallbacks: number
  /** Jev の呼び出し状況（接続時のみ） */
  jevUsage: JevUsage | null
  /** 接続できなくなった理由。直るまで表示する */
  jevProblem: string | null
  scenario: ScenarioId
  videoSource: VideoSource | null
  /** 追跡データの由来: 実映像の事前追跡結果 or 合成 */
  trackSource: 'real' | 'synthetic'
  playing: boolean
  playbackRate: PlaybackRate
  overlay: OverlaySettings
  kpi: KpiState
  events: InspectionEvent[]
  records: InspectionRecord[]
  currentObject: CurrentObject | null
  anomaly: AnomalyInfo | null
  reviewQueue: ReviewItem[]
  series: SeriesPoint[]
  capSeries: CapPoint[]
  lineDecision: LineDecisionResult | null
  lineAlert: LineAlert
  status: FactoryStatus
  cameraConfidence: number
  demoStartedAt: number | null
  /** 計測プロファイル（合成映像）: 計測値と真値の絶対誤差の平均 */
  measurementMeanAbsError: number | null
  measurementSamples: number
  /** 人物プロファイル: 注目人物の最新状態（約 5 Hz でシミュレータが直接更新） */
  livePerson: { objectId: string; reading: StateReading; timestamp: number } | null
  /** 人物プロファイル: 転倒スコアの時系列（直近 60 秒） */
  liveSeries: Array<{ t: number; value: number }>
  /** 追跡を開始した物体の延べ数（検出数） */
  objectsEntered: number
  /** 走査距離 [km]（速度仮定の模擬。車載プロファイルのみ） */
  scanDistanceKm: number
  /** 現在のグレードしきい値（プロファイルごとに操作画面から調整） */
  gradeThresholds: GradeThresholds
  /** 人の確認の結果をグレード別に集計（しきい値の妥当性を見るため） */
  reviewStats: Record<Grade, { pass: number; reject: number }>
  /** 二重検出とみなして計数から除いた数 */
  duplicatesSkipped: number
  /** 直近に確定した判定（判断パネル用。検査中の物体に表示を奪われない） */
  lastDecided: CurrentObject | null
  /** 境界の変更履歴（レポート用） */
  thresholdLog: ThresholdChange[]
  /** 取り消せる人の判定（新しいものが最後） */
  undoStack: UndoEntry[]
}

export interface ThresholdChange {
  ts: number
  before: GradeThresholds
  after: GradeThresholds
  note: string
}

export interface UndoEntry {
  items: ReviewItem[]
  decision: Extract<ObjectDecision, 'PASS' | 'REJECT'>
}

const MAX_EVENTS = 400
const MAX_RECORDS = 2000
const MAX_REVIEW = 1000
const SERIES_WINDOW_S = 60
const CAP_SERIES_MAX = 80

export function initialState(): InspectionStoreState {
  return {
    profile: PROFILES[DEFAULT_PROFILE_ID],
    trigger: DEFAULT_GATE,
    mode: 'SIMULATION',
    engineFallbacks: 0,
    jevUsage: null,
    jevProblem: null,
    scenario: 'normal',
    videoSource: null,
    trackSource: 'synthetic',
    playing: false,
    playbackRate: 1,
    overlay: {
      overlay: true,
      boundingBox: true,
      confidence: true,
      trackingId: true,
      inspectionGate: true,
      jevDecision: true,
    },
    kpi: {
      totalInspected: 0,
      pass: 0,
      reject: 0,
      recheck: 0,
      humanReview: 0,
      pendingReview: 0,
      yieldRate: 0,
      throughputBpm: 0,
      decisionLatencyMs: 0,
      grades: { A: 0, B: 0, C: 0, D: 0, E: 0 },
    },
    events: [],
    records: [],
    currentObject: null,
    anomaly: null,
    reviewQueue: [],
    series: [],
    capSeries: [],
    lineDecision: null,
    lineAlert: { active: false, rejectRate: 0, since: 0, message: '' },
    status: { camera: 'ONLINE', vision: 'IDLE', jev: 'SIMULATED', line: 'PAUSED' },
    cameraConfidence: 1,
    demoStartedAt: null,
    measurementMeanAbsError: null,
    measurementSamples: 0,
    livePerson: null,
    liveSeries: [],
    objectsEntered: 0,
    scanDistanceKm: 0,
    gradeThresholds: { ...GRADE_THRESHOLDS },
    reviewStats: emptyReviewStats(),
    duplicatesSkipped: 0,
    lastDecided: null,
    thresholdLog: [],
    undoStack: [],
  }
}

export const emptyReviewStats = (): Record<Grade, { pass: number; reject: number }> => ({
  A: { pass: 0, reject: 0 },
  B: { pass: 0, reject: 0 },
  C: { pass: 0, reject: 0 },
  D: { pass: 0, reject: 0 },
  E: { pass: 0, reject: 0 },
})

/** 人の判定を反映した最終結果 */
export const finalResult = (r: InspectionRecord): ObjectDecision => r.humanOverride ?? r.decision.result

export class InspectionStore {
  private state: InspectionStoreState = initialState()
  private listeners = new Set<() => void>()
  /** Gate-crossing timestamps for throughput (wall clock, ms). */
  private gateTimes: number[] = []
  private latencyEma: number | null = null

  getState = () => this.state

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private set(patch: Partial<InspectionStoreState>) {
    this.state = { ...this.state, ...patch }
    this.schedule()
  }

  /**
   * 通知は描画 1 回につき 1 度にまとめる。1 秒に数百イベントが出る計数ラインでも
   * 画面の再描画が追いつくようにするため（状態そのものは即座に最新になる）。
   */
  private scheduled = false
  private schedule() {
    if (this.scheduled) return
    if (typeof requestAnimationFrame === 'undefined' || document.hidden) {
      this.listeners.forEach((l) => l())
      return
    }
    this.scheduled = true
    requestAnimationFrame(() => {
      this.scheduled = false
      this.listeners.forEach((l) => l())
    })
  }

  update(fn: (s: InspectionStoreState) => Partial<InspectionStoreState>) {
    this.set(fn(this.state))
  }

  attach(bus: EventBus) {
    return bus.subscribe((event) => this.handleEvent(event))
  }

  resetStatistics() {
    this.gateTimes = []
    this.latencyEma = null
    const s = this.state
    this.set({
      ...initialState(),
      profile: s.profile,
      trigger: s.trigger,
      mode: s.mode,
      engineFallbacks: s.engineFallbacks,
      jevUsage: s.jevUsage,
      jevProblem: s.jevProblem,
      scenario: s.scenario,
      videoSource: s.videoSource,
      trackSource: s.trackSource,
      playing: s.playing,
      playbackRate: s.playbackRate,
      overlay: s.overlay,
      status: s.status,
      demoStartedAt: s.demoStartedAt,
      gradeThresholds: s.gradeThresholds,
      thresholdLog: s.thresholdLog,
    })
    snapshotStore.clear()
  }

  private handleEvent(event: InspectionEvent) {
    const s = this.state
    const events = s.events.length >= MAX_EVENTS ? [...s.events.slice(-MAX_EVENTS + 1), event] : [...s.events, event]
    const patch: Partial<InspectionStoreState> = { events }

    switch (event.type) {
      case 'OBJECT_ENTERED': {
        patch.objectsEntered = s.objectsEntered + 1
        break
      }
      case 'DUPLICATE_SKIPPED': {
        patch.duplicatesSkipped = s.duplicatesSkipped + 1
        break
      }
      case 'ATTRIBUTE_CONFIDENCE': {
        const d = event.data as { attributeConfidence: number; objectConfidence: number; alignment: number; measurement?: CurrentObject['measurement'] }
        patch.currentObject = {
          objectId: event.objectId!,
          attributeConfidence: d.attributeConfidence,
          objectConfidence: d.objectConfidence,
          alignment: d.alignment,
          measurement: d.measurement,
          decision: s.currentObject && s.currentObject.objectId === event.objectId ? s.currentObject.decision : undefined,
          updatedAt: event.timestamp,
        }
        break
      }
      case 'PASS':
      case 'RECHECK':
      case 'REJECT':
      case 'HUMAN_REVIEW': {
        const d = event.data as { decision: DecisionResult; state: InspectionState }
        patch.currentObject = {
          objectId: event.objectId!,
          attributeConfidence: d.state.attributeConfidence,
          objectConfidence: d.state.objectConfidence,
          alignment: d.state.alignmentScore ?? 1,
          measurement: d.state.measurement,
          decision: d.decision,
          state: d.state,
          updatedAt: event.timestamp,
        }
        if (event.type === 'RECHECK') {
          patch.kpi = { ...s.kpi, recheck: s.kpi.recheck + 1 }
        }
        break
      }
      case 'INSPECTION_COMPLETED': {
        const d = event.data as { decision: DecisionResult; state: InspectionState; record: InspectionRecord }
        const kpi = { ...s.kpi, grades: { ...s.kpi.grades } }
        kpi.totalInspected++
        if (d.decision.grade) kpi.grades[d.decision.grade] = (kpi.grades[d.decision.grade] ?? 0) + 1
        if (d.decision.decision === 'PASS') kpi.pass++
        else if (d.decision.decision === 'REJECT') kpi.reject++
        else if (d.decision.decision === 'HUMAN_REVIEW') {
          kpi.humanReview++
          kpi.pendingReview++
        }
        this.gateTimes.push(event.timestamp)
        const cutoff = event.timestamp - 60_000
        while (this.gateTimes.length && this.gateTimes[0] < cutoff) this.gateTimes.shift()
        this.latencyEma =
          this.latencyEma === null ? d.decision.latencyMs : this.latencyEma * 0.8 + d.decision.latencyMs * 0.2
        kpi.decisionLatencyMs = this.latencyEma
        kpi.throughputBpm = this.throughput(event.timestamp)
        kpi.yieldRate = kpi.totalInspected ? kpi.pass / kpi.totalInspected : 0
        patch.kpi = kpi

        const rec = d.record
        if (rec.measurement && typeof rec.measurement.truth === 'number') {
          const err = Math.abs(rec.measurement.value - rec.measurement.truth)
          const n = s.measurementSamples
          patch.measurementMeanAbsError = ((s.measurementMeanAbsError ?? 0) * n + err) / (n + 1)
          patch.measurementSamples = n + 1
        }
        const records = s.records.length >= MAX_RECORDS ? [...s.records.slice(-MAX_RECORDS + 1), d.record] : [...s.records, d.record]
        patch.records = records
        patch.lastDecided = {
          key: d.record.key,
          objectId: event.objectId!,
          attributeConfidence: d.state.attributeConfidence,
          objectConfidence: d.state.objectConfidence,
          alignment: d.state.alignmentScore ?? 1,
          measurement: d.state.measurement,
          decision: d.decision,
          state: d.state,
          updatedAt: event.timestamp,
        }

        patch.series = bump(s.series, event.timestamp, d.decision.decision)
        const capPoint: CapPoint = { t: event.timestamp, objectId: event.objectId!, attribute: d.state.measurement ? d.state.measurement.value : d.state.attributeConfidence, decision: d.decision.decision, grade: d.decision.grade, severity: d.decision.severity }
        // 画像を読めなかった対象に値は無いので、グラフに点を打たない
        if (d.decision.reason !== 'JEV_UNAVAILABLE') patch.capSeries = [...s.capSeries.slice(-CAP_SERIES_MAX + 1), capPoint]

        if (d.decision.decision === 'HUMAN_REVIEW') {
          patch.reviewQueue = [
            ...s.reviewQueue,
            {
              key: d.record.key,
              objectId: event.objectId!,
              grade: d.decision.grade,
              severity: d.decision.severity,
              attributeConfidence: d.state.attributeConfidence,
              objectConfidence: d.state.objectConfidence,
              jevConfidence: d.decision.confidence,
              result: d.decision,
              reason: d.decision.reason,
              timestamp: event.timestamp,
            },
          ].slice(-MAX_REVIEW)
        }
        if (d.decision.decision === 'REJECT') {
          patch.anomaly = {
            key: d.record.key,
            objectId: event.objectId!,
            issue: d.decision.reason,
            confidence: d.decision.confidence,
            action: 'REJECT',
            timestamp: event.timestamp,
          }
        }
        break
      }
      case 'LINE_DECISION': {
        patch.lineDecision = event.data?.result as LineDecisionResult
        break
      }
      case 'ALERT': {
        const d = event.data as { active: boolean; rejectRate: number; message: string }
        patch.lineAlert = { active: d.active, rejectRate: d.rejectRate, since: d.active ? event.timestamp : 0, message: d.message }
        break
      }
      default:
        break
    }
    this.set(patch)
  }

  /** 人物プロファイル: 注目人物の状態を直接更新（イベントログには流さない） */
  updateLivePerson(objectId: string, reading: StateReading) {
    const now = Date.now()
    const series = this.state.liveSeries.filter((p) => p.t >= now - 60_000)
    series.push({ t: now, value: reading.score })
    this.set({ livePerson: { objectId, reading, timestamp: now }, liveSeries: series })
  }

  /** 確認待ちに対する人の判定。まとめて渡せる。取り消しは undoReview() */
  resolveReviews(keys: readonly string[], decision: Extract<ObjectDecision, 'PASS' | 'REJECT'>, bus: EventBus) {
    const s = this.state
    const want = new Set(keys)
    const items = s.reviewQueue.filter((r) => want.has(r.key))
    if (!items.length) return
    const now = Date.now()
    const records = s.records.map((r) =>
      want.has(r.key) && r.decision.result === 'HUMAN_REVIEW' && !r.humanOverride
        ? { ...r, humanOverride: decision, reviewedAt: now, action: decision === 'REJECT' ? 'EJECT_SIMULATED_MANUAL' : 'RELEASE_MANUAL' }
        : r,
    )
    this.applyReview(items, decision, 1)
    this.set({ reviewQueue: s.reviewQueue.filter((r) => !want.has(r.key)), records, undoStack: [...s.undoStack.slice(-49), { items, decision }] })
    const ja = decisionJa(decision, s.profile)
    bus.emit(
      'HUMAN_OVERRIDE',
      items.length === 1 ? `${items[0].objectId} 人の判定 → ${ja}${items[0].grade ? `（JEV グレード ${items[0].grade}）` : ''}` : `${items.length} 件を人が一括判定 → ${ja}`,
      { objectId: items.length === 1 ? items[0].objectId : undefined, data: { decision, keys: items.map((i) => i.key) } },
    )
  }

  /** 直前の人の判定を取り消して確認待ちに戻す */
  undoReview(bus: EventBus) {
    const s = this.state
    const last = s.undoStack[s.undoStack.length - 1]
    if (!last) return
    const back = new Set(last.items.map((i) => i.key))
    const records = s.records.map((r) => (back.has(r.key) ? { ...r, humanOverride: undefined, reviewedAt: undefined, action: 'QUEUE_REVIEW' } : r))
    this.applyReview(last.items, last.decision, -1)
    this.set({ records, undoStack: s.undoStack.slice(0, -1), reviewQueue: [...last.items, ...s.reviewQueue].sort((a, b) => a.timestamp - b.timestamp) })
    bus.emit('HUMAN_OVERRIDE', `人の判定を取り消し（${last.items.length === 1 ? last.items[0].objectId : `${last.items.length} 件`}）`, { data: { undo: true } })
  }

  private applyReview(items: ReviewItem[], decision: 'PASS' | 'REJECT', sign: 1 | -1) {
    const kpi = { ...this.state.kpi }
    const n = items.length * sign
    kpi.pendingReview = Math.max(0, kpi.pendingReview - n)
    if (decision === 'PASS') kpi.pass += n
    else kpi.reject += n
    kpi.yieldRate = kpi.totalInspected ? kpi.pass / kpi.totalInspected : 0
    const reviewStats = { ...this.state.reviewStats }
    for (const it of items) {
      if (!it.grade) continue
      const c = reviewStats[it.grade]
      reviewStats[it.grade] = { pass: c.pass + (decision === 'PASS' ? sign : 0), reject: c.reject + (decision === 'REJECT' ? sign : 0) }
    }
    this.state = { ...this.state, kpi, reviewStats }
  }

  private throughput(now: number): number {
    if (this.gateTimes.length < 2) return this.gateTimes.length * 60
    const span = Math.max(5_000, now - this.gateTimes[0])
    return (this.gateTimes.length / span) * 60_000
  }

  /** Stats over the trailing window, used for line-level decisions. */
  windowStats(now: number, windowMs = 60_000) {
    // 記録は時刻順なので新しい方から見て、窓を外れたら打ち切る
    let total = 0
    let rejects = 0
    let reviews = 0
    let marginal = 0
    const { records } = this.state
    for (let i = records.length - 1; i >= 0 && records[i].ts >= now - windowMs; i--) {
      const r = records[i]
      total++
      if (finalResult(r) === 'REJECT') rejects++
      else if (r.decision.result === 'HUMAN_REVIEW' && !r.humanOverride) reviews++
      if (r.decision.grade === 'B') marginal++
    }
    return { total, rejects, reviews, marginal, rejectRate: total ? rejects / total : 0, reviewRate: total ? reviews / total : 0, marginalRate: total ? marginal / total : 0 }
  }
}

function bump(series: SeriesPoint[], timestamp: number, decision: ObjectDecision): SeriesPoint[] {
  const sec = Math.floor(timestamp / 1000) * 1000
  const cutoff = sec - SERIES_WINDOW_S * 1000
  const next = series.filter((p) => p.t >= cutoff)
  let last = next[next.length - 1]
  if (!last || last.t !== sec) {
    last = { t: sec, pass: 0, reject: 0, review: 0 }
    next.push(last)
  } else {
    last = { ...last }
    next[next.length - 1] = last
  }
  if (decision === 'PASS') last.pass++
  else if (decision === 'REJECT') last.reject++
  else if (decision === 'HUMAN_REVIEW') last.review++
  return next
}

export const inspectionStore = new InspectionStore()
snapshotStore.protectedKeys = () => new Set(inspectionStore.getState().reviewQueue.map((r) => r.key))

export function useInspectionStore<T>(selector: (s: InspectionStoreState) => T): T {
  return useSyncExternalStore(inspectionStore.subscribe, () => selector(inspectionStore.getState()))
}
