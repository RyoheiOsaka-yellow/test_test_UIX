import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

export const JEV_DEFAULT_URL = 'https://api.typesafe.ai/v1/systemone'
const MAX_BODY = 8 * 1024 * 1024

/**
 * TypeSafe System One API への中継。TYPESAFE_API_KEY をサーバー側に留め、ブラウザには渡さない。
 * 本番では同じ役割のルート（FastAPI / Express など）に置き換え、利用者の認証と回数制限を付けること。
 */
export function jevProxy(apiKey: string, apiUrl: string): Plugin {
  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.statusCode = status
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(body))
  }
  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'POST') return json(res, 405, { detail: 'POST only' })
    if (!apiKey) return json(res, 401, { detail: 'TYPESAFE_API_KEY が設定されていません' })
    // 別のサイトを開いているだけでキーを使われないようにする
    const site = req.headers['sec-fetch-site']
    if (site && site !== 'same-origin') return json(res, 403, { detail: 'same-origin only' })
    const chunks: Buffer[] = []
    let size = 0
    for await (const c of req) {
      size += (c as Buffer).length
      if (size > MAX_BODY) return json(res, 413, { detail: 'too large' })
      chunks.push(c as Buffer)
    }
    const body = Buffer.concat(chunks).toString('utf8')
    let hasImages = false
    try {
      hasImages = 'assets' in (JSON.parse(body) as object)
    } catch {
      return json(res, 400, { detail: 'invalid JSON' })
    }
    try {
      const upstream = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
          // 画像は試験提供の機能で、依頼ごとに明示が要る
          ...(hasImages ? { 'TypeSafe-Danger-Zone-Images': 'true' } : {}),
        },
        body,
        signal: AbortSignal.timeout(15_000),
      })
      res.statusCode = upstream.status
      res.setHeader('content-type', upstream.headers.get('content-type') ?? 'application/json')
      res.end(await upstream.text())
    } catch (e) {
      json(res, 502, { detail: `TypeSafe に接続できません: ${e instanceof Error ? ((e.cause as Error | undefined)?.message ?? e.message) : String(e)}` })
    }
  }
  return {
    name: 'jev-proxy',
    configureServer: (s) => void s.middlewares.use('/api/jev/systemone', (q, r) => void handle(q, r)),
    configurePreviewServer: (s) => void s.middlewares.use('/api/jev/systemone', (q, r) => void handle(q, r)),
  }
}
