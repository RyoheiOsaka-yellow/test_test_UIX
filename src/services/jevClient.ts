/**
 * TypeSafe System One API（Jev）の型と通信。
 * 仕様: https://docs.typesafe.ai/api/system-one （OpenAPI は tests/fixtures/typesafe-openapi.json）
 *
 * ブラウザは API キーを持たない。/api/jev/systemone（vite.config.ts の中継、本番では同じ役割の
 * サーバー）へ送り、中継がキーと画像用ヘッダーを付けて転送する。
 */
export type JevQuestion =
  | { type: 'choice'; instructions: string; criteria: Record<string, string> }
  | { type: 'score'; instructions: string; criteria: string[] }
  | { type: 'noul'; instructions: string; criteria?: { true?: string; false?: string } }

export interface JevRequest {
  model: string
  state: Record<string, unknown>
  questions: Record<string, JevQuestion>
  assets?: Record<string, { type: 'image'; format: 'jpg' | 'png'; data_base64: string }>
}

export interface JevChoiceAnswer {
  type: 'choice'
  choice: string
  confidence: number
  probabilities: Record<string, number>
}
export interface JevScoreAnswer {
  type: 'score'
  score: number
  confidence: number
  probabilities: Record<string, number>
}
export interface JevNoulAnswer {
  type: 'noul'
  noul: number
}
export interface JevResponse {
  model: string
  answers: Record<string, JevChoiceAnswer | JevScoreAnswer | JevNoulAnswer>
  usage: { input_tokens: number; output_tokens: number }
}

/** 24 か月の提供が保証された版に固定する（別名の jev-latest は更新で確率の出方が変わりうる） */
export const JEV_MODEL = 'jev-1.16.0'
/** 標準料金（入力 100 万トークンあたり USD）。出力は無料。2027-01-01 以降の額 */
export const JEV_USD_PER_MTOK = 0.042

export class JevError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
  /** 待てば直る可能性がある（混雑・制限・通信） */
  get retryable() {
    return this.status === 0 || this.status === 429 || this.status >= 500
  }
  /** 設定の誤り。繰り返しても直らない */
  get fatal() {
    return this.status === 401 || this.status === 403
  }
}

const TIMEOUT_MS = 6000
const RETRIES = 2
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const probs = (v: unknown): v is Record<string, number> => !!v && typeof v === 'object' && Object.values(v).every(num)

/** 応答が、送った質問に対する答えとして使えるか確かめる */
export function checkResponse(json: unknown, req: JevRequest): JevResponse {
  const r = json as Partial<JevResponse>
  if (!r || typeof r.answers !== 'object' || !r.answers) throw new JevError(502, '応答に answers がありません')
  for (const [k, q] of Object.entries(req.questions)) {
    const a = r.answers[k]
    const ok =
      a?.type === q.type &&
      (a.type === 'noul'
        ? num(a.noul)
        : a.type === 'score'
          ? num(a.score) && num(a.confidence) && probs(a.probabilities)
          : num(a.confidence) && probs(a.probabilities) && q.type === 'choice' && a.choice in q.criteria)
    if (!ok) throw new JevError(502, `質問 ${k} への答えが仕様と違います`)
  }
  return { model: String(r.model ?? req.model), answers: r.answers, usage: { input_tokens: r.usage?.input_tokens ?? 0, output_tokens: r.usage?.output_tokens ?? 0 } }
}

export async function askJev(req: JevRequest, endpoint = '/api/jev/systemone'): Promise<JevResponse> {
  const body = JSON.stringify(req)
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(TIMEOUT_MS) })
      const json = (await res.json().catch(() => null)) as { detail?: unknown } | null
      if (!res.ok) throw new JevError(res.status, `${res.status} ${JSON.stringify(json?.detail ?? '').slice(0, 200)}`)
      return checkResponse(json, req)
    } catch (e) {
      const err = e instanceof JevError ? e : new JevError(0, e instanceof Error && e.name === 'TimeoutError' ? '時間切れ' : '通信エラー')
      if (!err.retryable || attempt >= RETRIES) throw err
      await wait(250 * 2 ** attempt * (0.75 + Math.random() * 0.5))
    }
  }
}
