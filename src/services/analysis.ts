import type { Grade, InspectionRecord, InspectionState, ObjectDecision, RecordTruth } from '@/types/inspection'
import { OBJECT_DECISION_OPTIONS } from '@/types/inspection'
import { simulateObjectDecision } from './decisionEngine'
import { GRADE_ORDER, normalizeThresholds, type GradeThresholds } from './grading'

/**
 * 記録の集計と、境界を変えたときの再判定（試算）。すべて純関数。
 *
 * 試算は記録に残した構造化状態を同じ規則エンジンに掛け直す。Jev 接続モードの実判断とは
 * 一致しない可能性があるので、画面では「規則エンジンでの試算」と明記する。
 */

export type Outcome = 'PASS' | 'REJECT' | 'HUMAN_REVIEW'

export interface Tally {
  total: number
  pass: number
  reject: number
  review: number
  grades: Record<Grade, number>
  /** 正解が分かる件数 */
  labelled: number
  good: number
  /** 良品なのに不良にした数（過検出） */
  overkill: number
  defect: number
  /** 欠陥なのに合格にした数（見逃し） */
  escape: number
  borderline: number
  /** 境界品を人に見せずに合格にした数 */
  borderlinePassed: number
}

const emptyTally = (): Tally => ({
  total: 0, pass: 0, reject: 0, review: 0, grades: { A: 0, B: 0, C: 0, D: 0, E: 0 },
  labelled: 0, good: 0, overkill: 0, defect: 0, escape: 0, borderline: 0, borderlinePassed: 0,
})

/** 正解: 人の判定があればそれを優先し、無ければ注入・合成の正解 */
export function truthOf(r: InspectionRecord): RecordTruth | undefined {
  if (r.humanOverride === 'PASS') return 'good'
  if (r.humanOverride === 'REJECT') return 'defect'
  return r.truth
}

function add(t: Tally, outcome: Outcome, grade: Grade | undefined, truth: RecordTruth | undefined) {
  t.total++
  if (outcome === 'PASS') t.pass++
  else if (outcome === 'REJECT') t.reject++
  else t.review++
  if (grade) t.grades[grade]++
  if (!truth) return
  t.labelled++
  if (truth === 'good') {
    t.good++
    if (outcome === 'REJECT') t.overkill++
  } else if (truth === 'defect') {
    t.defect++
    if (outcome === 'PASS') t.escape++
  } else {
    t.borderline++
    if (outcome === 'PASS') t.borderlinePassed++
  }
}

/** 記録された自動判断の集計（人の判定で上書きする前） */
export function tallyRecorded(records: readonly InspectionRecord[]): Tally {
  const t = emptyTally()
  for (const r of records) add(t, r.decision.result as Outcome, r.decision.grade, truthOf(r))
  return t
}

/** 状態を境界 t で最終判定まで進める（再検査になったら 2 回目として判定し直す） */
export function redecide(state: InspectionState, t: GradeThresholds): { outcome: Outcome; grade: Grade } {
  let r = simulateObjectDecision(state, OBJECT_DECISION_OPTIONS, t)
  if (r.decision === 'RECHECK') r = simulateObjectDecision({ ...state, previousFailures: (state.previousFailures ?? 0) + 1, previousState: 'recheck' }, OBJECT_DECISION_OPTIONS, t)
  return { outcome: r.decision === 'RECHECK' ? 'HUMAN_REVIEW' : (r.decision as Outcome), grade: r.grade }
}

export interface WhatIf {
  before: Tally
  after: Tally
  changed: Array<{ record: InspectionRecord; from: Outcome; to: Outcome }>
}

/** 現在の境界と案の境界で同じ記録を判定し直して比べる */
export function whatIf(records: readonly InspectionRecord[], current: GradeThresholds, draft: GradeThresholds): WhatIf {
  const before = emptyTally()
  const after = emptyTally()
  const changed: WhatIf['changed'] = []
  for (const r of records) {
    const a = redecide(r.state, current)
    const b = redecide(r.state, draft)
    const truth = truthOf(r)
    add(before, a.outcome, a.grade, truth)
    add(after, b.outcome, b.grade, truth)
    if (a.outcome !== b.outcome) changed.push({ record: r, from: a.outcome, to: b.outcome })
  }
  return { before, after, changed }
}

export interface Suggestion {
  thresholds: GradeThresholds
  reviewBefore: number
  reviewAfter: number
}

/** 提案に必要な正解の最小件数 */
export const MIN_LABELS = { good: 10, notGood: 5 }

/**
 * 見逃し・境界品の素通し・過検出を今より増やさずに、人の確認を最も減らす境界を探す。
 * 正解の付いた記録だけで評価し、良品と良品以外が十分に無ければ提案しない。
 */
export function suggestThresholds(records: readonly InspectionRecord[], current: GradeThresholds): Suggestion | null {
  const labelled = records.filter((r) => truthOf(r)).slice(-400)
  const good = labelled.filter((r) => truthOf(r) === 'good').length
  if (good < MIN_LABELS.good || labelled.length - good < MIN_LABELS.notGood) return null
  const base = whatIf(labelled, current, current).before
  let best: { t: GradeThresholds; review: number; dist: number } | null = null
  for (let c = 0.2; c <= 0.5001; c += 0.05) {
    for (let e = 0.6; e <= 0.9001; e += 0.05) {
      const d = c + (e - c) * 0.5
      const t = normalizeThresholds({ B: Math.min(current.B, c / 2), C: c, D: d, E: e })
      const a = emptyTally()
      for (const r of labelled) {
        const x = redecide(r.state, t)
        add(a, x.outcome, x.grade, truthOf(r))
      }
      if (a.escape > base.escape || a.borderlinePassed > base.borderlinePassed || a.overkill > base.overkill) continue
      const dist = Math.abs(c - current.C) + Math.abs(e - current.E)
      if (!best || a.review < best.review || (a.review === best.review && dist < best.dist)) best = { t, review: a.review, dist }
    }
  }
  if (!best || best.review >= base.review) return null
  return { thresholds: best.t, reviewBefore: base.review, reviewAfter: best.review }
}

/** Jev の判断と、同じ状態を計算で判断した結果を突き合わせる */
export function compareEngines(records: readonly InspectionRecord[]): { compared: number; same: number; pairs: Array<{ rule: ObjectDecision; jev: ObjectDecision; count: number }> } {
  const m = new Map<string, { rule: ObjectDecision; jev: ObjectDecision; count: number }>()
  let compared = 0
  let same = 0
  for (const r of records) {
    const sh = r.decision.shadow
    if (r.decision.engine !== 'jev' || !sh) continue
    compared++
    if (sh.decision === r.decision.result) {
      same++
      continue
    }
    const k = `${sh.decision}>${r.decision.result}`
    const e = m.get(k)
    if (e) e.count++
    else m.set(k, { rule: sh.decision, jev: r.decision.result, count: 1 })
  }
  return { compared, same, pairs: [...m.values()].sort((a, b) => b.count - a.count) }
}

/** 合格以外の理由を多い順に */
export function reasonPareto(records: readonly InspectionRecord[], limit = 6): Array<{ reason: string; count: number; decision: ObjectDecision }> {
  const m = new Map<string, { reason: string; count: number; decision: ObjectDecision }>()
  for (const r of records) {
    if (r.decision.result === 'PASS') continue
    const k = `${r.decision.result}:${r.decision.reason}`
    const e = m.get(k)
    if (e) e.count++
    else m.set(k, { reason: r.decision.reason, count: 1, decision: r.decision.result })
  }
  return [...m.values()].sort((a, b) => b.count - a.count).slice(0, limit)
}

/** 記録を n 等分した区間ごとのグレード構成（時間順） */
export function gradeTimeline(records: readonly InspectionRecord[], buckets = 12): Array<{ from: number; to: number; total: number; grades: Record<Grade, number> }> {
  if (!records.length) return []
  const n = Math.min(buckets, records.length)
  return Array.from({ length: n }, (_, i) => {
    const part = records.slice(Math.floor((i * records.length) / n), Math.floor(((i + 1) * records.length) / n))
    const grades = { A: 0, B: 0, C: 0, D: 0, E: 0 } as Record<Grade, number>
    for (const r of part) if (r.decision.grade) grades[r.decision.grade]++
    return { from: part[0].ts, to: part[part.length - 1].ts, total: part.length, grades }
  })
}

export { GRADE_ORDER }
