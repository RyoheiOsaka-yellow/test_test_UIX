import { describe, expect, test } from 'vitest'
import { PROFILES, PROFILE_ORDER, photoJudged } from '@/profiles'
import { JEV_PROFILES } from '@/profiles/jev'
import { simulateObjectDecision } from '@/services/decisionEngine'
import { gradeFromSeverity } from '@/services/grading'
import { JevError, checkResponse, type JevRequest, type JevResponse } from '@/services/jevClient'
import { JevDecisionEngine } from '@/services/jevDecisionEngine'
import { AUTO_MIN_PROBABILITY, buildLineRequest, buildPhotoRequest, buildTextRequest, readPhotoResponse, readTextResponse, severityFromLevels } from '@/services/jevQuestions'
import { LINE_DECISION_OPTIONS, OBJECT_DECISION_OPTIONS, type InspectionEvent, type InspectionRecord, type InspectionState, type LineState } from '@/types/inspection'
import { playOnce } from './helpers'
import { requestErrors, responseErrors } from './openapi'

/** 各プロファイルを実データで動かし、Jev に渡る状態を集める */
async function statesOf(id: string): Promise<InspectionState[]> {
  const { events } = await playOnce(id, { fps: 30, scenario: 'normal' })
  return events.filter((e: InspectionEvent) => e.type === 'INSPECTION_COMPLETED').map((e) => (e.data as { state: InspectionState }).state)
}
const conf = (p: number[]) => (Math.max(...p) - 1 / p.length) / (1 - 1 / p.length)
const choice = (probabilities: Record<string, number>) => {
  const [top] = Object.entries(probabilities).sort((a, b) => b[1] - a[1])[0]
  return { type: 'choice' as const, choice: top, confidence: conf(Object.values(probabilities)), probabilities }
}
const respond = (answers: JevResponse['answers']): JevResponse => ({ model: 'jev-1.16.0', answers, usage: { input_tokens: 400, output_tokens: 40 } })
const levels = (...p: number[]) => ({ type: 'score' as const, score: p.reduce((s, v, i) => s + v * i, 0), confidence: 0.9, probabilities: Object.fromEntries(p.map((v, i) => [String(i), v])), legend: Object.fromEntries(p.map((_, i) => [String(i), 'x'])) })
const noul = (v: number) => ({ type: 'noul' as const, noul: v })
const fill = (value: number): InspectionState => ({
  objectId: '#1', objectConfidence: 0.95, attributeConfidence: 0.9, inspectionZone: true,
  measurement: { key: 'fill_level', value, target: 0.8, tolerance: 0.04, confidence: 0.95, tiltDeg: 0 },
  evidence: { samples: 20, median: value, spread: 0.005, stability: 0.98, recentRejectRate: 0 },
})

describe('公式仕様への適合', () => {
  test.each(PROFILE_ORDER.filter((id) => id !== 'fill-level'))('%s: 実データから作る依頼が OpenAPI に適合する', async (id) => {
    const states = await statesOf(id)
    expect(states.length).toBeGreaterThan(0)
    for (const s of states) {
      const r = buildTextRequest(s, JEV_PROFILES[id], OBJECT_DECISION_OPTIONS)
      expect(requestErrors(r)).toEqual([])
      expect(JSON.stringify(r)).not.toMatch(/undefined|NaN|unknown/)
    }
  })
  test('計測・画像・ラインの依頼も適合する', () => {
    const line: LineState = { rejectRate: 0.2, normalRate: 0.05, marginalRate: 0.5, marginalBaseline: 0.2, cameraConfidence: 1, lineSpeedBpm: 60, previousFailures: 1, windowSeconds: 60 }
    for (const r of [
      buildTextRequest(fill(0.86), JEV_PROFILES['fill-level'], OBJECT_DECISION_OPTIONS),
      buildPhotoRequest('AAAA', JEV_PROFILES['bottle-cap'].photo!, 'x', 'ref-1'),
      buildLineRequest(line, LINE_DECISION_OPTIONS),
    ])
      expect(requestErrors(r)).toEqual([])
  })
  test('検証に使う応答の見本も適合する（見本が間違っていないこと）', () => {
    expect(responseErrors(respond({ a: choice({ x: 0.9, y: 0.1 }), b: levels(0.1, 0.9), c: noul(0.5) }))).toEqual([])
    expect(responseErrors({ model: 'x', answers: { a: { type: 'choice' } }, usage: { input_tokens: 1, output_tokens: 1 } })).not.toEqual([])
  })
  test('画像は必ず参照される（参照の無い画像は依頼ごと拒否される）', () => {
    const r = buildPhotoRequest('AAAA', JEV_PROFILES['bottle-cap'].photo!, 'x')
    const [ref] = Object.keys(r.assets!)
    expect(JSON.stringify(r.state)).toContain(ref)
  })
})

describe('聞き方', () => {
  test('画像で聞くときは、注入した値も計算の結論も渡さない', () => {
    const r = buildPhotoRequest('AAAA', JEV_PROFILES['bottle-cap'].photo!, JEV_PROFILES['bottle-cap'].purpose, 'ref')
    expect(Object.keys(r.state)).toEqual(['purpose', 'photo'])
  })
  test('計測値は数値でなく言葉で渡す', () => {
    const o = (v: number) => (buildTextRequest(fill(v), JEV_PROFILES['fill-level'], OBJECT_DECISION_OPTIONS).state.observation as { fill_level: string }).fill_level
    expect(o(0.8)).toBe('close to the target')
    expect(o(0.86)).toMatch(/slightly outside .* high side/)
    expect(o(0.6)).toMatch(/far outside .* low side/)
  })
})

describe('答えの読み方', () => {
  const s = fill(0.86)
  const read = (action: Record<string, number>, enough = 0.9, sev = levels(0, 0, 1, 0, 0)) => readTextResponse(respond({ action: choice(action), severity: sev, enough: noul(enough) }), s, OBJECT_DECISION_OPTIONS)
  test('確率が基準未満の自動処置は人に回す', () => {
    const p = AUTO_MIN_PROBABILITY.REJECT!
    expect(read({ PASS: 1 - p - 0.01, REJECT: p + 0.01, RECHECK: 0, HUMAN_REVIEW: 0 }).decision).toBe('REJECT')
    expect(read({ PASS: 0.02, REJECT: p - 0.05, RECHECK: 0.23, HUMAN_REVIEW: 0 })).toMatchObject({ decision: 'HUMAN_REVIEW', reason: 'JEV_UNCERTAIN' })
  })
  test('材料不足と答えたら人に回す', () => {
    expect(read({ PASS: 0.97, REJECT: 0.01, RECHECK: 0.01, HUMAN_REVIEW: 0.01 }, 0.1).decision).toBe('HUMAN_REVIEW')
  })
  test('計算と結論が違えば記録に残る', () => {
    const r = read({ PASS: 0.97, REJECT: 0.01, RECHECK: 0.01, HUMAN_REVIEW: 0.01 })
    expect(r).toMatchObject({ decision: 'PASS', reason: 'JEV_DECISION' })
    expect(r.shadow!.decision).toBe(simulateObjectDecision(s, OBJECT_DECISION_OPTIONS).decision)
  })
  test('5 段階評価がそのまま A〜E になる', () => {
    expect([0, 1, 2, 3, 4].map((i) => gradeFromSeverity(severityFromLevels({ [i]: 1 })))).toEqual(['A', 'B', 'C', 'D', 'E'])
  })
  test('画像: あり→合格、なし→不良、ずれ・見えない→人', () => {
    const photo = (c: Record<string, number>, visible = 0.95) => readPhotoResponse(respond({ condition: choice({ in_place: 0, misplaced: 0, missing: 0, cannot_tell: 0, ...c }), visible: noul(visible) }))
    expect(photo({ in_place: 0.95, missing: 0.05 })).toMatchObject({ decision: 'PASS', grade: 'A' })
    expect(photo({ missing: 0.95, in_place: 0.05 })).toMatchObject({ decision: 'REJECT', grade: 'E' })
    expect(photo({ misplaced: 0.95, in_place: 0.05 })).toMatchObject({ decision: 'HUMAN_REVIEW', grade: 'D' })
    expect(photo({ in_place: 0.95, missing: 0.05 }, 0.1).decision).toBe('HUMAN_REVIEW')
  })
  test('提示していない選択肢・型違いは受け付けない', () => {
    const req = buildTextRequest(s, JEV_PROFILES['fill-level'], ['PASS', 'REJECT'])
    const good = { action: choice({ PASS: 0.9, REJECT: 0.1 }), severity: levels(1, 0, 0, 0, 0), enough: noul(0.9) }
    expect(() => checkResponse(respond(good), req)).not.toThrow()
    expect(() => checkResponse(respond({ ...good, action: choice({ RECHECK: 1, PASS: 0 }) }), req)).toThrow()
    expect(() => checkResponse(respond({ ...good, enough: choice({ yes: 1, no: 0 }) }), req)).toThrow()
  })
})

describe('エンジン', () => {
  const yes = async (r: JevRequest) => respond(Object.fromEntries(Object.entries(r.questions).map(([k, q]) => [k, q.type === 'choice' ? choice(Object.fromEntries(Object.keys(q.criteria).map((c, i, a) => [c, i ? 0.1 / (a.length - 1) : 0.9]))) : q.type === 'score' ? levels(1, 0, 0, 0, 0) : noul(0.9)])))
  test('計算で明らかな対象は Jev に聞かない', async () => {
    let calls = 0
    const e = new JevDecisionEngine((r) => (calls++, yes(r)))
    e.setProfile('fill-level', false)
    expect(await e.decideObject(fill(0.8), OBJECT_DECISION_OPTIONS)).toMatchObject({ engine: 'rule', decision: 'PASS' })
    expect(calls).toBe(0)
    expect(await e.decideObject(fill(0.86), OBJECT_DECISION_OPTIONS)).toMatchObject({ engine: 'jev' })
    expect(calls).toBe(1)
  })
  test('通信できないとき: 文字の検査は計算に、画像の検査は人に回す', async () => {
    const e = new JevDecisionEngine(async () => Promise.reject(new JevError(529, '')))
    e.setProfile('fill-level', false)
    const s = fill(0.86)
    expect(await e.decideObject(s, OBJECT_DECISION_OPTIONS)).toMatchObject({ engine: 'rule', decision: simulateObjectDecision(s, OBJECT_DECISION_OPTIONS).decision })
    e.setProfile('bottle-cap', true)
    expect(await e.decideObject({ ...s, measurement: undefined, attributeConfidence: 0.99 }, OBJECT_DECISION_OPTIONS, 'k')).toMatchObject({ decision: 'HUMAN_REVIEW', reason: 'JEV_UNAVAILABLE' })
  })
  test('認証エラーのあとは呼ばない', async () => {
    let calls = 0
    const e = new JevDecisionEngine(async () => (calls++, Promise.reject(new JevError(401, ''))))
    e.setProfile('fill-level', false)
    for (let i = 0; i < 5; i++) await e.decideObject(fill(0.86), OBJECT_DECISION_OPTIONS)
    expect(calls).toBe(1)
  })
  test('画像で判断した記録に、注入した正解や値が混ざらない', async () => {
    const { completed } = await playOnce('bottle-cap', {
      fps: 30,
      scenario: 'high_reject',
      profile: photoJudged(PROFILES['bottle-cap']),
      decide: async () => ({ ...readPhotoResponse(respond({ condition: choice({ in_place: 0.9, misplaced: 0.04, missing: 0.03, cannot_tell: 0.03 }), visible: noul(0.95) })), latencyMs: 1, engine: 'jev' }),
    })
    expect(completed.length).toBeGreaterThan(20)
    for (const e of completed) {
      const { record } = e.data as { record: InspectionRecord }
      expect(record.truth).toBeUndefined()
      expect(record.vision.attribute).toBe(0.9)
      expect(record.state.attributeConfidence).toBe(0.9)
      expect(record.state.evidence?.median).toBe(0.9)
    }
  })
})
