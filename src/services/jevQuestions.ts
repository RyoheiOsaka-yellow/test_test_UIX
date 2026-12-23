import type { DecisionResult, EvidenceItem, Grade, InspectionState, LineDecision, LineDecisionResult, LineState, ObjectDecision } from '@/types/inspection'
import type { JevPhotoQuestion, JevProfile } from '@/profiles/jev'
import { actionFor } from './decisionActions'
import { simulateLineDecision, simulateObjectDecision } from './decisionEngine'
import { gradeFromSeverity } from './grading'
import { JEV_MODEL, type JevChoiceAnswer, type JevNoulAnswer, type JevRequest, type JevResponse, type JevScoreAnswer } from './jevClient'

/**
 * 検査の状態を Jev への質問に変え、答えを判断に変える。通信を含まない純関数。
 */

/**
 * 人を介さずに処置してよい確率。公式の指針は「0.67 を下回ると 3 回に 1 回以上外れる」。
 * 間違えたときの損失で決める値なので、自社のデータで見直す前提の仮の値。
 */
export const AUTO_MIN_PROBABILITY: Partial<Record<ObjectDecision, number>> = { PASS: 0.8, REJECT: 0.8 }
/** ライン減速・停止を自動で勧めてよい確率 */
const LINE_MIN_PROBABILITY = 0.8
/** 「判断できる材料がある」がこれを下回ったら人に回す */
const ENOUGH_MIN = 0.3

type Core = Omit<DecisionResult, 'latencyMs' | 'engine'>
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const p2 = (v: number) => Math.round(v * 1000) / 1000

/** A〜E の 5 段階評価（0〜4）を異常度に直す。段階の中央が各グレードの帯の中央に来る */
const LEVEL_SEVERITY = [0.07, 0.22, 0.42, 0.67, 0.92]
export function severityFromLevels(probabilities: Record<string, number>): number {
  let s = 0
  let sum = 0
  LEVEL_SEVERITY.forEach((v, i) => {
    const p = probabilities[String(i)] ?? 0
    s += v * p
    sum += p
  })
  return sum > 0 ? clamp01(s / sum) : 0.5
}

/** 確率の低い自動処置を人の確認に変える */
function guard(choice: ObjectDecision, p: number): { decision: ObjectDecision; uncertain: boolean } {
  const min = AUTO_MIN_PROBABILITY[choice]
  return min !== undefined && p < min ? { decision: 'HUMAN_REVIEW', uncertain: true } : { decision: choice, uncertain: false }
}

// --- 観察（文字）で聞く ----------------------------------------------------

export function buildTextRequest(s: InspectionState, jev: JevProfile, options: readonly ObjectDecision[]): JevRequest {
  const steady = s.evidence && s.evidence.samples >= 3 ? (s.evidence.stability >= 0.7 ? 'steady' : s.evidence.stability >= 0.4 ? 'varies somewhat' : 'varies a lot') : 'only one or two readings'
  return {
    model: JEV_MODEL,
    state: {
      purpose: jev.purpose,
      observation: {
        ...jev.observe(s),
        repeated_readings: steady,
        attempt: (s.previousFailures ?? 0) > 0 ? 'second and last measurement' : 'first measurement',
      },
    },
    questions: {
      action: { type: 'choice', instructions: jev.action, criteria: Object.fromEntries(options.map((o) => [o, jev.options[o]])) },
      severity: { type: 'score', instructions: 'How bad is what `observation` describes?', criteria: [...jev.levels] },
      enough: { type: 'noul', instructions: 'Is `observation` clear enough to decide without a person looking?' },
    },
  }
}

export function readTextResponse(r: JevResponse, s: InspectionState, options: readonly ObjectDecision[]): Core {
  const action = r.answers.action as JevChoiceAnswer
  const level = r.answers.severity as JevScoreAnswer
  const enough = (r.answers.enough as JevNoulAnswer).noul
  const local = simulateObjectDecision(s, options)
  const chosen = action.choice as ObjectDecision
  const p = action.probabilities[chosen] ?? 0
  let { decision, uncertain } = guard(chosen, p)
  if (enough < ENOUGH_MIN && (decision === 'PASS' || decision === 'REJECT')) [decision, uncertain] = ['HUMAN_REVIEW', true]
  const severity = severityFromLevels(level.probabilities)
  return {
    decision,
    confidence: clamp01(action.confidence),
    // Jev は理由の文章を返さない。計算側の理由と結論が同じときだけそれを示す
    reason: uncertain ? 'JEV_UNCERTAIN' : local.decision === decision ? local.reason : 'JEV_DECISION',
    grade: gradeFromSeverity(severity),
    severity,
    optionScores: action.probabilities as DecisionResult['optionScores'],
    evidence: [
      { key: 'jev_p', label: 'Jev が選んだ答えの確率', value: p2(p) },
      { key: 'jev_enough', label: '材料が足りている確率（Jev）', value: p2(enough) },
      ...(local.evidence ?? []).filter((e) => e.key !== 'margin'),
    ],
    action: actionFor(decision),
    shadow: { decision: local.decision, grade: local.grade },
  }
}

// --- 切り抜き画像で聞く ------------------------------------------------------

const PHOTO_OPTIONS = ['in_place', 'misplaced', 'missing', 'cannot_tell'] as const
type PhotoOption = (typeof PHOTO_OPTIONS)[number]

/** 画像の各状態を異常度に直す（あり = 0、ずれ・見えない = 人の確認の帯、なし = 1） */
const PHOTO_SEVERITY: Record<PhotoOption, number> = { in_place: 0, misplaced: 0.65, cannot_tell: 0.65, missing: 1 }

export function buildPhotoRequest(jpegBase64: string, photo: JevPhotoQuestion, purpose: string, ref: string = crypto.randomUUID()): JevRequest {
  return {
    model: JEV_MODEL,
    state: { purpose, photo: ref },
    assets: { [ref]: { type: 'image', format: 'jpg', data_base64: jpegBase64 } },
    questions: {
      condition: { type: 'choice', instructions: photo.instructions, criteria: Object.fromEntries(PHOTO_OPTIONS.map((o) => [o, photo[o]])) },
      visible: { type: 'noul', instructions: photo.visible },
    },
  }
}

export function readPhotoResponse(r: JevResponse): Core {
  const a = r.answers.condition as JevChoiceAnswer
  const visible = (r.answers.visible as JevNoulAnswer).noul
  const pr = (o: PhotoOption) => a.probabilities[o] ?? 0
  const choice = a.choice as PhotoOption
  const wanted: ObjectDecision = choice === 'in_place' ? 'PASS' : choice === 'missing' ? 'REJECT' : 'HUMAN_REVIEW'
  let { decision, uncertain } = guard(wanted, pr(choice))
  if (visible < ENOUGH_MIN && decision !== 'HUMAN_REVIEW') [decision, uncertain] = ['HUMAN_REVIEW', true]
  const severity = clamp01(PHOTO_OPTIONS.reduce((s, o) => s + PHOTO_SEVERITY[o] * pr(o), 0))
  const evidence: EvidenceItem[] = [
    { key: 'jev_in_place', label: '正しく付いている確率（Jev）', value: p2(pr('in_place')) },
    { key: 'jev_misplaced', label: 'ずれ・破損の確率（Jev）', value: p2(pr('misplaced')) },
    { key: 'jev_missing', label: '付いていない確率（Jev）', value: p2(pr('missing')) },
    { key: 'jev_cannot_tell', label: '見えない確率（Jev）', value: p2(pr('cannot_tell')) },
    { key: 'jev_visible', label: '対象が見えている確率（Jev）', value: p2(visible) },
  ]
  return {
    decision,
    confidence: clamp01(a.confidence),
    reason: uncertain ? 'JEV_UNCERTAIN' : { in_place: 'ATTR_OK', misplaced: 'ATTR_MISALIGNED', missing: 'ATTR_MISSING', cannot_tell: 'ATTR_AMBIGUOUS' }[choice],
    grade: gradeFromSeverity(severity),
    severity,
    optionScores: { PASS: pr('in_place'), REJECT: pr('missing'), HUMAN_REVIEW: clamp01(pr('misplaced') + pr('cannot_tell')) },
    evidence,
    action: actionFor(decision),
    reading: { attribute: pr('in_place') },
  }
}

/** 画像で判断するはずが Jev に聞けなかったとき。注入値で埋め合わせず、人に回す */
export function photoUnavailable(): Core {
  return { decision: 'HUMAN_REVIEW', confidence: 0, reason: 'JEV_UNAVAILABLE', grade: gradeFromSeverity(0.65) as Grade, severity: 0.65, evidence: [], action: actionFor('HUMAN_REVIEW'), reading: { attribute: 0.5 } }
}

// --- ライン全体 --------------------------------------------------------------

const LINE_CRITERIA: Record<LineDecision, string> = {
  NORMAL: 'Rejects are at the usual level and nothing else in `line` is unusual. Keep running.',
  WATCH: 'Rejects are somewhat above the usual level, or borderline passes have increased. Keep running and watch closely.',
  SLOW_LINE: 'Rejects are far above the usual level. Slow the line down while the cause is found.',
  STOP_LINE: 'So many items are rejected that running on would waste most of the production. Stop the line.',
  HUMAN_REVIEW: 'The camera image is unreliable, so the reject figures cannot be trusted. A person should check.',
}

export function buildLineRequest(s: LineState, options: readonly LineDecision[]): JevRequest {
  const times = s.rejectRate / Math.max(1e-6, s.normalRate)
  const rejects = times < 1.5 ? 'about the usual level' : times < 3 ? 'about twice the usual level' : times < 6 ? 'several times the usual level' : 'far more than six times the usual level'
  const gain = s.marginalBaseline === undefined ? null : (s.marginalRate ?? 0) - s.marginalBaseline
  return {
    model: JEV_MODEL,
    state: {
      line: {
        rejects_in_the_last_minute: `${rejects} (${Math.round(s.rejectRate * 100)} of 100 items; usual is ${Math.round(s.normalRate * 100)})`,
        borderline_passes: gain === null ? 'not enough history to compare' : gain >= 0.2 ? 'clearly more than usual' : 'about as many as usual',
        camera: s.cameraConfidence < 0.7 ? 'image quality is poor' : s.cameraConfidence < 0.9 ? 'image quality is slightly reduced' : 'working normally',
        earlier_checks: s.previousFailures > 0 ? 'the line was already flagged at the previous check' : 'the line was normal at the previous check',
      },
    },
    questions: { action: { type: 'choice', instructions: 'What should be done with the production line in `line`?', criteria: Object.fromEntries(options.map((o) => [o, LINE_CRITERIA[o]])) } },
  }
}

export function readLineResponse(r: JevResponse, s: LineState, options: readonly LineDecision[]): Omit<LineDecisionResult, 'latencyMs' | 'engine'> {
  const a = r.answers.action as JevChoiceAnswer
  const local = simulateLineDecision(s, options)
  let decision = a.choice as LineDecision
  const p = a.probabilities[decision] ?? 0
  const uncertain = (decision === 'SLOW_LINE' || decision === 'STOP_LINE') && p < LINE_MIN_PROBABILITY && options.includes('HUMAN_REVIEW')
  if (uncertain) decision = 'HUMAN_REVIEW'
  return { decision, confidence: clamp01(a.confidence), reason: uncertain ? 'JEV_UNCERTAIN' : local.decision === decision ? local.reason : 'JEV_DECISION', grade: local.grade }
}
