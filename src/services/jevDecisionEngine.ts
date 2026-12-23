import type { DecisionEngine, DecisionResult, InspectionState, LineDecision, LineDecisionResult, LineState, ObjectDecision } from '@/types/inspection'
import { JEV_PROFILES, type JevProfile } from '@/profiles/jev'
import { simulateLineDecision, simulateObjectDecision } from './decisionEngine'
import { JevError, askJev, type JevRequest, type JevResponse } from './jevClient'
import { buildLineRequest, buildPhotoRequest, buildTextRequest, photoUnavailable, readLineResponse, readPhotoResponse, readTextResponse } from './jevQuestions'
import { snapshotStore } from './snapshotStore'

/** 開発サーバーが API キーを持っているか。キー自体はブラウザに渡らない */
export const isJevConfigured = (): boolean => typeof __JEV_KEY_PRESENT__ !== 'undefined' && __JEV_KEY_PRESENT__ === true
/** 画像を送って判断させるか（Jev の画像機能は試験提供。JEV_IMAGES=off で止められる） */
export const isJevPhotoEnabled = (): boolean => isJevConfigured() && (typeof __JEV_IMAGES__ === 'undefined' || __JEV_IMAGES__ !== false)

export interface JevUsage {
  calls: number
  inputTokens: number
  /** Jev に聞かず計算で決めた数 */
  byRule: number
  model: string | null
}

/**
 * Jev の判断。計算で明らかな対象は聞かない（JevProfile.ask）。
 * 失敗したら: 観察（文字）で聞く検査は規則の判断に退避し、画像で聞く検査は人に回す。
 */
export class JevDecisionEngine implements DecisionEngine {
  readonly kind = 'jev' as const
  private jev: JevProfile = JEV_PROFILES['bottle-cap']
  private photo = false
  /** 認証エラーのように直らない失敗のあとは呼ばない */
  private stopped = false
  private usage: JevUsage = { calls: 0, inputTokens: 0, byRule: 0, model: null }
  onFailure?: (e: JevError, stopped: boolean) => void
  onUsage?: (u: JevUsage) => void

  constructor(private ask: (r: JevRequest) => Promise<JevResponse> = askJev) {}

  setProfile(id: string, photo: boolean) {
    this.jev = JEV_PROFILES[id]
    this.photo = photo && !!this.jev.photo
    this.usage = { ...this.usage, calls: 0, inputTokens: 0, byRule: 0 }
    this.onUsage?.(this.usage)
  }

  private async call(req: JevRequest): Promise<JevResponse> {
    if (this.stopped) throw new JevError(401, '停止中')
    try {
      const r = await this.ask(req)
      this.usage = { ...this.usage, calls: this.usage.calls + 1, inputTokens: this.usage.inputTokens + r.usage.input_tokens, model: r.model }
      this.onUsage?.(this.usage)
      return r
    } catch (e) {
      const err = e instanceof JevError ? e : new JevError(0, String(e))
      const first = err.fatal && !this.stopped
      if (err.fatal) this.stopped = true
      this.onFailure?.(err, first)
      throw err
    }
  }

  async decideObject(state: InspectionState, options: readonly ObjectDecision[], key?: string): Promise<DecisionResult> {
    const t0 = performance.now()
    const done = (r: Omit<DecisionResult, 'latencyMs' | 'engine'>, engine: DecisionResult['engine']): DecisionResult => ({ ...r, engine, latencyMs: performance.now() - t0 })

    if (this.photo) {
      // 切り抜きはこの刻みの最後に撮られるので、1 拍待ってから読む
      await Promise.resolve()
      const image = key ? snapshotStore.takePhoto(key) : undefined
      if (!image) return done(photoUnavailable(), 'rule')
      try {
        return done(readPhotoResponse(await this.call(buildPhotoRequest(image, this.jev.photo!, this.jev.purpose))), 'jev')
      } catch {
        return done(photoUnavailable(), 'rule')
      }
    }

    const local = simulateObjectDecision(state, options)
    if (this.jev.ask === 'unclear' && (local.decision === 'PASS' || local.decision === 'REJECT') && (local.grade === 'A' || local.grade === 'E') && local.confidence >= 0.8) {
      this.usage = { ...this.usage, byRule: this.usage.byRule + 1 }
      this.onUsage?.(this.usage)
      return done(local, 'rule')
    }
    try {
      return done(readTextResponse(await this.call(buildTextRequest(state, this.jev, options)), state, options), 'jev')
    } catch {
      return done(local, 'rule')
    }
  }

  async decideLine(state: LineState, options: readonly LineDecision[]): Promise<LineDecisionResult> {
    const t0 = performance.now()
    try {
      const r = readLineResponse(await this.call(buildLineRequest(state, options)), state, options)
      return { ...r, latencyMs: performance.now() - t0, engine: 'jev' }
    } catch {
      return { ...simulateLineDecision(state, options), latencyMs: performance.now() - t0, engine: 'rule' }
    }
  }
}
