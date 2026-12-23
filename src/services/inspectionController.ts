import type { DecisionEngine, InspectionProfile, LineState, PlaybackRate, RawDetection, ScenarioId, VideoSource } from '@/types/inspection'
import { DEFAULT_GATE, LINE_DECISION_OPTIONS, OBJECT_DECISION_OPTIONS } from '@/types/inspection'
import { GRADE_THRESHOLDS, setGradeThresholds, type GradeThresholds } from './grading'
import { SCENARIOS, scenarioApplies, scenarioText } from '@/data/scenarios'
import { assignConditions, configureTrigger, generateTracks, timelineToTracks, type BottleTrack } from '@/data/demoDetections'
import { PROFILES, photoJudged } from '@/profiles'
import { JEV_PROFILES } from '@/profiles/jev'
import { LINE_DECISION_JA, reasonJa } from '@/i18n/ja'
import { eventBus } from './eventBus'
import { simulationDecisionEngine } from './decisionEngine'
import { JevDecisionEngine, isJevConfigured, isJevPhotoEnabled } from './jevDecisionEngine'
import { emptyReviewStats, inspectionStore } from './inspectionStore'
import { InternalClock, VideoClock, type PlaybackClock } from './playbackClock'
import { VideoDetectionSimulator } from './videoDetectionSimulator'

/**
 * 各層を結線する:
 *   クロック → シミュレータ（映像認識） → バス → ストア（ダッシュボード）
 *                          ↘ 判断エンジン（物体レベル）
 *   ストアの直近統計 → 判断エンジン（ラインレベル、数秒ごと）
 */
export class InspectionController {
  readonly bus = eventBus
  readonly store = inspectionStore
  readonly engine: DecisionEngine
  /** Jev 接続時だけある */
  private jev: JevDecisionEngine | null = null
  readonly simulator: VideoDetectionSimulator
  clock: PlaybackClock = new InternalClock(240)
  /** プロファイルごとの実映像追跡結果（detections.json）。動画が使えるときだけ使う。 */
  private realTracksByProfile = new Map<string, BottleTrack[]>()
  private detach: () => void
  private detachClock: () => void = () => {}
  private lineTimer: number | null = null
  private lineFailures = 0
  /** 利用者が再生を望んでいるか（読込中の操作を取りこぼさないため） */
  private wantPlaying = false
  private lastLineDecision: string | null = null

  constructor() {
    if (isJevConfigured()) {
      this.jev = new JevDecisionEngine()
      this.jev.onUsage = (jevUsage) => this.store.update((s) => (jevUsage.calls > (s.jevUsage?.calls ?? 0) ? { jevUsage, jevProblem: null, status: { ...s.status, jev: 'LIVE' } } : { jevUsage }))
      this.jev.onFailure = (e, stopped) => {
        const why = e.fatal ? 'API キーが認証されませんでした' : e.status === 429 ? '利用上限に達しました' : e.status === 0 ? 'Jev に届きません' : `Jev が ${e.status} を返しました`
        const first = this.store.getState().jevProblem !== why
        this.store.update((s) => ({ engineFallbacks: s.engineFallbacks + 1, jevProblem: why, status: { ...s.status, jev: 'FALLBACK' } }))
        // 同じ理由で毎回ログを埋めない
        if (first || stopped) this.bus.emit('SYSTEM', `${why}。${stopped ? 'このページでは以後 Jev を呼びません。' : ''}計算での判断または人の確認に切り替えます（${e.message}）`, { severity: 'warn' })
      }
    }
    this.engine = this.jev ?? simulationDecisionEngine
    this.simulator = new VideoDetectionSimulator({
      bus: this.bus,
      // 再検査は 1 回まで。2 回目は選択肢に出さない
      decide: (state, key) => this.engine.decideObject(state, state.previousFailures ? OBJECT_DECISION_OPTIONS.filter((o) => o !== 'RECHECK') : OBJECT_DECISION_OPTIONS, key),
    })
    this.detach = this.store.attach(this.bus)
    const initial = this.resolveProfile(this.store.getState().profile.id)
    this.store.update(() => ({ profile: initial }))
    this.jev?.setProfile(initial.id, !!initial.photoJudged)
    this.loadGradeThresholds(this.store.getState().profile.id)
    this.store.update((s) => ({
      mode: isJevConfigured() ? 'JEV_LIVE' : 'SIMULATION',
      status: { ...s.status, jev: isJevConfigured() ? 'LIVE' : 'SIMULATED' },
    }))
    this.loadScenario(this.store.getState().scenario)
    this.bus.emit('SYSTEM', `システム起動 · モード ${isJevConfigured() ? 'JEV接続' : 'シミュレーション'} · 判断 ${this.jev ? 'Jev' : '模擬エンジン'}`)
  }

  /** クロックを動画要素に接続する（無ければ内部クロック）。 */
  async attachVideo(video: HTMLVideoElement | null, source: VideoSource) {
    this.detachClock()
    this.clock.dispose()
    this.clock = video && source.kind === 'video' ? new VideoClock(video) : new InternalClock(240)
    this.clock.setRate(this.store.getState().playbackRate)
    this.detachClock = this.clock.subscribe(() => this.syncClockState())
    this.store.update(() => ({ videoSource: source }))
    this.loadScenario(this.store.getState().scenario)
    // 映像の読込中に押された「開始」を、準備ができた時点で実行する
    if (this.wantPlaying) await this.play()
    this.syncClockState()
  }

  /**
   * プロファイルの映像を使ってよいか判定する。実映像には必ず事前追跡結果（detections.json）が
   * 必要で、無い場合は合成映像に切り替える（実映像の上に合成の枠を出して「検出している」ように
   * 見せることはしない）。
   */
  async resolveVideoSource(profile: InspectionProfile, probed: VideoSource): Promise<VideoSource> {
    if (probed.kind !== 'video') return probed
    await this.loadRealDetections(profile)
    if (this.realTracksByProfile.has(profile.id)) return probed
    this.bus.emit('SYSTEM', `${profile.name}: 追跡結果（detections.json）が無いため合成映像で動かします`, { severity: 'warn' })
    return { kind: 'placeholder' }
  }

  /** 実映像の追跡結果を読み込む（単一HTMLに埋め込まれたもの → /demo/<dir>/detections.json の順） */
  private async loadRealDetections(profile: InspectionProfile) {
    if (this.realTracksByProfile.has(profile.id)) return
    let timeline: RawDetection[] | null = null
    const embedded = window.__JEV_EMBEDDED__?.profiles?.[profile.id]?.detections
    if (embedded && embedded.length) timeline = embedded
    else {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}demo/${profile.mediaDir}/detections.json`)
        if (res.ok) timeline = (await res.json()) as RawDetection[]
      } catch {
        timeline = null
      }
    }
    if (!timeline) return
    const tracks = timelineToTracks(timeline, { minDurationSeconds: profile.minTrackSeconds ?? 0.5, sceneCuts: profile.sceneCuts })
    if (tracks.some((t) => t.source === 'real')) {
      this.realTracksByProfile.set(profile.id, tracks)
      this.bus.emit(
        'SYSTEM',
        `実映像の追跡結果を読込 · ${tracks.length} 個のトラック（${profile.objectLabel}検出: 事前計算 / ${profile.attributeLabel}判定: ${
          profile.trigger.kind === 'state' ? (profile.analyzer === 'crosswalk' ? '場面解析' : '5特徴量の時系列判定') : profile.measurement ? '画素解析で実測' : profile.severityFromArea ? '検出枠の面積から算出' : profile.photoJudged ? 'Jev が画像で判断' : '疑似注入'
        }）`,
      )
    }
  }

  /** Jev に画像を送れるときは、良否を注入する検査を「画像で判断」に切り替える */
  private resolveProfile(id: string): InspectionProfile {
    const p = PROFILES[id]
    return p.truthSource === 'injected' && isJevPhotoEnabled() && JEV_PROFILES[id].photo ? photoJudged(p) : p
  }

  /** 検査プロファイル（物体・属性・トリガー・映像）を切り替える */
  selectProfile(id: string) {
    if (!PROFILES[id] || id === this.store.getState().profile.id) return
    const profile = this.resolveProfile(id)
    this.pause()
    // 前の検査の判断が、切り替え後の集計に混ざらないようにする
    this.simulator.cancel()
    this.lastLineDecision = null
    this.lineFailures = 0
    this.store.resetStatistics()
    this.store.update(() => ({ thresholdLog: [], reviewStats: emptyReviewStats() }))
    this.odoKm = 0
    this.lastOdoTime = 0
    this.store.update((s) => ({ profile, videoSource: null, trackSource: 'synthetic', anomaly: null, scenario: scenarioApplies(profile, s.scenario) ? s.scenario : 'normal' }))
    this.jev?.setProfile(profile.id, !!profile.photoJudged)
    this.loadGradeThresholds(profile.id)
    this.bus.emit('SYSTEM', `検査プロファイル切替: ${profile.name}（${profile.lineName}）`)
    // 映像の再探索は VideoInspection が profile の変化を見て attachVideo() を呼ぶ
  }

  /** グレードしきい値（プロファイルごとに localStorage へ保存。読めなければ既定値） */
  private loadGradeThresholds(profileId: string) {
    let stored: Partial<GradeThresholds> | null = null
    try {
      const raw = localStorage.getItem(`jev.gradeThresholds.${profileId}`)
      stored = raw ? (JSON.parse(raw) as Partial<GradeThresholds>) : null
    } catch {
      stored = null
    }
    const next = setGradeThresholds({ ...GRADE_THRESHOLDS, ...(stored ?? {}) })
    this.store.update(() => ({ gradeThresholds: next }))
  }

  /** 境界を適用する。適用前後の値と理由を履歴とイベントログに残す */
  applyGradeThresholds(next: GradeThresholds, note = '') {
    const s = this.store.getState()
    const before = s.gradeThresholds
    const after = setGradeThresholds(next)
    const diff = (['B', 'C', 'D', 'E'] as const).filter((k) => Math.abs(after[k] - before[k]) > 1e-6)
    if (!diff.length) return
    this.store.update((st) => ({ gradeThresholds: after, thresholdLog: [...st.thresholdLog, { ts: Date.now(), before, after, note }] }))
    try {
      localStorage.setItem(`jev.gradeThresholds.${s.profile.id}`, JSON.stringify(after))
    } catch {
      /* 保存できなくても動作には影響しない */
    }
    this.bus.emit('SYSTEM', `境界を変更 ${diff.map((k) => `${k} ${before[k].toFixed(2)}→${after[k].toFixed(2)}`).join('、')}${note ? `（${note}）` : ''}`, {
      severity: 'warn',
      data: { before, after, note },
    })
  }

  private syncClockState() {
    const playing = this.clock.isPlaying()
    this.store.update((s) => ({
      playing,
      status: { ...s.status, line: playing ? 'RUNNING' : 'PAUSED', vision: playing ? 'ACTIVE' : 'IDLE' },
    }))
  }

  loadScenario(id: ScenarioId) {
    const scenario = SCENARIOS[id]
    const s = this.store.getState()
    const profile = s.profile
    const real = this.realTracksByProfile.get(profile.id)
    const useReal = !!real && s.videoSource?.kind === 'video'
    // 合成トラックは常に左→右に流れるので、動画が無いときは既定ゲートに固定する
    // （合成映像を前提に設計されたプロファイルは自分のトリガーを使う）
    const trigger = useReal || profile.syntheticFeed ? profile.trigger : DEFAULT_GATE
    configureTrigger(trigger)
    const tracks = useReal
      ? assignConditions(real!, scenario)
      : profile.syntheticFeed === 'none'
        ? []
        : generateTracks(scenario, { measurement: profile.measurement })
    this.simulator.load(tracks, scenario, profile, this.clock.currentTime())
    this.store.update(() => ({ scenario: id, trackSource: useReal ? 'real' : 'synthetic', trigger }))
    this.bus.emit(
      'SYSTEM',
      `シナリオ読込: ${scenarioText(scenario.name, profile)}（追跡対象 ${tracks.length} 個 / ${useReal ? '実映像トラック' : '合成トラック'}）`,
    )
  }

  selectScenario(id: ScenarioId) {
    this.clock.seek(0)
    this.store.resetStatistics()
    this.lastLineDecision = null
    this.lineFailures = 0
    this.loadScenario(id)
  }

  runDemo() {
    if (this.store.getState().demoStartedAt === null) {
      this.store.update(() => ({ demoStartedAt: Date.now() }))
    }
    void this.play()
  }

  async play() {
    this.wantPlaying = true
    await this.clock.play()
    this.startLineLoop()
    this.syncClockState()
  }

  pause() {
    this.wantPlaying = false
    this.clock.pause()
    this.syncClockState()
  }

  restart() {
    this.clock.seek(0)
    this.simulator.reset(0, false)
    this.store.resetStatistics()
    this.lastLineDecision = null
    this.lineFailures = 0
    this.bus.emit('SYSTEM', '最初から再開')
    void this.play()
  }

  setRate(rate: PlaybackRate) {
    this.clock.setRate(rate)
    this.store.update(() => ({ playbackRate: rate }))
  }

  /** クロックまでシミュレーションを進める。オーバーレイの描画ループから呼ぶ。 */
  private lastOdoTime = 0
  private odoKm = 0

  tick() {
    const t = this.clock.currentTime()
    this.simulator.update(t)
    const odo = this.store.getState().profile.odometer
    if (odo) {
      // 走査距離（模擬）: 再生時間 × 仮定速度。周回・シークで戻ったら差分を無視する
      const dt = t - this.lastOdoTime
      if (dt > 0 && dt < 1) this.odoKm += (dt / 3600) * odo.kmh
      this.lastOdoTime = t
      const s0 = this.store.getState()
      if (Math.abs(s0.scanDistanceKm - this.odoKm) > 0.001) this.store.update(() => ({ scanDistanceKm: this.odoKm }))
    }
    const cam = this.simulator.cameraConfidence(t)
    const s = this.store.getState()
    const camStatus = cam < 0.75 ? 'DEGRADED' : 'ONLINE'
    if (Math.abs(s.cameraConfidence - cam) > 0.02 || s.status.camera !== camStatus) {
      this.store.update((st) => ({ cameraConfidence: cam, status: { ...st.status, camera: camStatus } }))
    }
    return t
  }

  private startLineLoop() {
    if (this.lineTimer !== null) return
    this.lineTimer = window.setInterval(() => void this.evaluateLine(), 5000)
  }

  private lineBusy = false

  /** 第2階層の判断: ライン全体。構造化した状態と明示的な選択肢を渡す。 */
  private async evaluateLine() {
    const s = this.store.getState()
    if (this.lineBusy || !s.playing || s.profile.lineMonitoring === false) return
    const now = Date.now()
    const stats = this.store.windowStats(now)
    if (stats.total < 6) return
    const scenario = SCENARIOS[s.scenario]
    // 標本が少ないうちは観測値を基準値へ縮約する（事前分布 = 12 件相当）。
    // 序盤の不良1件だけで減速判断にならないようにする。
    const PRIOR_WEIGHT = 12
    const NORMAL_RATE = 0.05
    const smoothedRejectRate = (stats.rejects + NORMAL_RATE * PRIOR_WEIGHT) / (stats.total + PRIOR_WEIGHT)
    const state: LineState = {
      rejectRate: smoothedRejectRate,
      marginalRate: stats.total >= 10 ? stats.marginalRate : 0,
      marginalBaseline: this.marginalBaseline(),
      normalRate: NORMAL_RATE,
      cameraConfidence: s.cameraConfidence,
      lineSpeedBpm: s.kpi.throughputBpm,
      previousFailures: this.lineFailures,
      windowSeconds: 60,
    }
    const run = this.simulator.runId
    this.lineBusy = true
    const result = await this.engine.decideLine(state, LINE_DECISION_OPTIONS).finally(() => (this.lineBusy = false))
    if (run !== this.simulator.runId) return
    if (result.decision !== 'NORMAL') this.lineFailures++
    else this.lineFailures = 0
    const key = `${result.decision}:${result.reason}`
    if (key !== this.lastLineDecision) {
      this.lastLineDecision = key
      this.bus.emit(
        'LINE_DECISION',
        `ライン全体 → ${LINE_DECISION_JA[result.decision]} ${Math.round(result.confidence * 100)}%（${reasonJa(result.reason, s.profile)}）`,
        {
          severity: result.decision === 'NORMAL' ? 'ok' : result.decision === 'WATCH' ? 'warn' : 'error',
          data: { result, state },
        },
      )
    } else {
      this.store.update(() => ({ lineDecision: result }))
    }

    const shouldAlert = smoothedRejectRate >= scenario.alertRejectRate && stats.total >= 10
    if (shouldAlert !== s.lineAlert.active) {
      this.bus.emit(
        'ALERT',
        shouldAlert
          ? `異常警報 · 直近60秒の${s.profile.kpiLabels?.reject ?? '不良'}率 ${(smoothedRejectRate * 100).toFixed(1)}%（しきい値 ${(scenario.alertRejectRate * 100).toFixed(0)}%）`
          : `異常解除 · ${s.profile.kpiLabels?.reject ?? '不良'}率 ${(smoothedRejectRate * 100).toFixed(1)}%`,
        {
          severity: shouldAlert ? 'error' : 'ok',
          data: {
            active: shouldAlert,
            rejectRate: smoothedRejectRate,
            message: shouldAlert ? `${s.profile.kpiLabels?.reject ?? '不良'}率がしきい値を超過` : '',
          },
        },
      )
    }
  }

  /** この検査での普段の B 率（最初の 40 件）。比べる相手が 20 件以上たまるまでは undefined */
  private marginalBaseline(): number | undefined {
    const { records } = this.store.getState()
    if (records.length < 60) return undefined
    return records.slice(0, 40).filter((r) => r.decision.grade === 'B').length / 40
  }

  dispose() {
    this.detach()
    this.detachClock()
    this.clock.dispose()
    if (this.lineTimer !== null) window.clearInterval(this.lineTimer)
  }
}

let controller: InspectionController | null = null
export function getController(): InspectionController {
  if (!controller) controller = new InspectionController()
  return controller
}
