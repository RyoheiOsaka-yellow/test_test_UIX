/**
 * Jev 接続モードの通し確認（API キー不要）。
 *   npm run test:jev [-- --shots dir]
 *
 * 公式の OpenAPI と制限（画像 280〜1568px、参照必須、専用ヘッダー）に反する依頼を拒否する偽サーバーを立て、
 * 開発サーバー → 中継 → 偽サーバーの経路を実ブラウザで動かす。
 * 偽サーバーの答えは決め打ちで、Jev の判断の質を確かめるものではない。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer as createHttp } from 'node:http'
import type { AddressInfo } from 'node:net'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { requestErrors, responseErrors } from '../tests/openapi.ts'

const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null
if (shots) mkdirSync(shots, { recursive: true })
const failures: string[] = []
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what)
}

// --- 偽サーバー ---
const seen = { total: 0, images: 0, busy: 0, rejected: [] as string[], sizes: new Set<string>() }
let mode: 'ok' | 'unauthorized' = 'ok'
let savedPhoto = false
/** 応答までの時間。検査を切り替える直前だけ長くして、待っている判断が混ざらないか見る */
let latency = 120
const jpegSize = (b: Buffer): [number, number] | null => {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  for (let i = 2; i < b.length - 9; ) {
    if (b[i] !== 0xff) return null
    const m = b[i + 1]
    if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]
    i += 2 + b.readUInt16BE(i + 2)
  }
  return null
}
const spread = (keys: string[], top: string, p: number) => Object.fromEntries(keys.map((k) => [k, k === top ? p : (1 - p) / (keys.length - 1)]))
const choiceAnswer = (keys: string[], top: string, p: number) => ({ type: 'choice', choice: top, confidence: (p - 1 / keys.length) / (1 - 1 / keys.length), probabilities: spread(keys, top, p) })

const fake = createHttp(async (req, res) => {
  const send = (s: number, b: unknown) => {
    res.writeHead(s, { 'content-type': 'application/json' })
    res.end(JSON.stringify(b))
  }
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const bad = (why: string) => {
    seen.rejected.push(why)
    send(400, { detail: why })
  }
  if (mode === 'unauthorized') return send(401, { detail: 'invalid key' })
  if (req.url !== '/v1/systemone' || req.method !== 'POST') return bad(`宛先 ${req.method} ${req.url}`)
  if (req.headers.authorization !== 'Bearer test-key') return bad('Authorization')
  seen.total++
  if (seen.total % 9 === 4) {
    seen.busy++
    return send(529, { detail: 'overloaded' })
  }
  const body = JSON.parse(Buffer.concat(chunks).toString())
  const errs = requestErrors(body)
  if (errs.length) return bad(errs[0])
  const text = JSON.stringify({ state: body.state, questions: body.questions })
  for (const [ref, a] of Object.entries((body.assets ?? {}) as Record<string, { data_base64: string }>)) {
    if (req.headers['typesafe-danger-zone-images'] !== 'true') return bad('画像ヘッダーが無い')
    if (!text.includes(ref)) return bad('参照されない画像')
    const buf = Buffer.from(a.data_base64, 'base64')
    const size = jpegSize(buf)
    if (!size || Math.min(...size) < 280 || Math.max(...size) > 1568) return bad(`画像の大きさ ${size}`)
    seen.images++
    seen.sizes.add(size.join('x'))
    if (shots && !savedPhoto) {
      savedPhoto = true
      writeFileSync(`${shots}/jev-photo.jpg`, buf)
    }
  }
  const answers: Record<string, unknown> = {}
  for (const [k, q] of Object.entries(body.questions as Record<string, { type: string; criteria: Record<string, string> | string[] }>)) {
    const keys = Object.keys(q.criteria ?? {})
    if (q.type === 'noul') answers[k] = { type: 'noul', noul: 0.92 }
    else if (q.type === 'score') answers[k] = { type: 'score', score: 1, confidence: 0.8, legend: q.criteria && Object.fromEntries((q.criteria as string[]).map((c, i) => [String(i), c])), probabilities: spread(keys, '1', 0.8) }
    else if (k === 'condition') answers[k] = seen.images % 7 === 0 ? choiceAnswer(keys, 'cannot_tell', 0.7) : choiceAnswer(keys, 'in_place', 0.94)
    else answers[k] = choiceAnswer(keys, seen.total % 3 === 0 && keys.includes('HUMAN_REVIEW') ? 'HUMAN_REVIEW' : keys[0], 0.9)
  }
  const out = { model: 'jev-1.16.0', answers, usage: { input_tokens: 420, output_tokens: 40 } }
  const oe = responseErrors(out)
  if (oe.length) failures.push(`偽サーバーの応答が仕様外: ${oe[0]}`)
  setTimeout(() => send(200, out), latency)
})
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r))

process.env.TYPESAFE_API_KEY = 'test-key'
process.env.JEV_API_URL = `http://127.0.0.1:${(fake.address() as AddressInfo).port}/v1/systemone`
const server = await createServer({ server: { port: Number(process.env.PORT ?? 4281), strictPort: true, hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const base = `http://127.0.0.1:${server.config.server.port}`

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), args: ['--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors: string[] = []
page.on('pageerror', (e) => errors.push(e.message))
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort())
await page.route('**/video.mp4', (route) => {
  const f = `.cache/webm/${route.request().url().split('/').at(-2)}.webm`
  if (!existsSync(f)) return route.fulfill({ status: 404 })
  const buf = readFileSync(f)
  if (route.request().method() === 'HEAD') return route.fulfill({ status: 200, contentType: 'video/webm' })
  const m = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? '')
  const a = m ? Number(m[1]) : 0
  const b = m && m[2] ? Number(m[2]) : buf.length - 1
  return route.fulfill({ status: 206, contentType: 'video/webm', headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${buf.length}` }, body: buf.subarray(a, b + 1) })
})
await page.goto(`${base}/`)
const start = async () => page.getByRole('button', { name: /検査を開始|^再開$|^開始$/ }).first().click()
const total = async () => Number((await page.locator('section[aria-label="集計"]').innerText()).split('\n')[1].replace(/,/g, ''))

// 1. 画像で判断
await start()
await page.waitForTimeout(9000)
check(seen.images > 10, `画像が送られていない（${seen.images}件）`)
check((await total()) > 10, '画像検査: 記録が無い')
check((await page.getByText('疑似注入').count()) === 0, '画像検査なのに「疑似注入」と表示')
if (shots) await page.screenshot({ path: `${shots}/jev-live-photo.png` })

// 2. 文字で判断（計算で明らかなものは聞かない）
latency = 600
await page.route('**/parcel-label/detections.json', async (r) => {
  await new Promise((ok) => setTimeout(ok, 1500)) // 追跡データを読み終える前に、前の検査の応答が届く状況を作る
  await r.continue()
})
await page.waitForTimeout(700)
await page.getByRole('button', { name: '小包ラベル検査', exact: true }).click()
await page.waitForTimeout(2200)
check((await total()) === 0, `切り替え前の検査の判断が ${await total()}件混ざった`)
await page.unroute('**/parcel-label/detections.json')
latency = 120
await page.getByRole('button', { name: '充填量検査', exact: true }).click()
await start()
await page.waitForTimeout(12000)
await page.getByRole('tab', { name: '分析' }).click()
const usage = /Jev (\d+)回・計算 (\d+)件/.exec(await page.locator('body').innerText())
check(!!usage && Number(usage[1]) > 0 && Number(usage[2]) > 0, `充填量: 計算と Jev の使い分けが出ない（${usage?.[0]}）`)
await page.getByRole('tab', { name: 'ライブ' }).click()
await page.getByRole('button', { name: '横断歩道 安全監視', exact: true }).click()
await start()
await page.waitForTimeout(11000)
await page.getByRole('tab', { name: '分析' }).click()
await page.waitForTimeout(1200)
check((await page.getByText('Jev と計算の比較').count()) === 1, '比較が出ない')
check((await page.getByText(/で結論が一致/).count()) === 1, '一致率が出ない')
if (shots) await page.screenshot({ path: `${shots}/jev-analysis.png` })

// 3. 認証が切れたら呼ぶのをやめ、画像検査は人に回す
await page.getByRole('tab', { name: 'ライブ' }).click()
mode = 'unauthorized'
await page.getByRole('button', { name: '小包ラベル検査', exact: true }).click()
await start()
await page.waitForTimeout(9000)
check((await page.getByText('Jev を使えません').count()) === 1, '認証エラーが画面に出ない')
const kpi = (await page.locator('section[aria-label="集計"]').innerText()).split('\n')
check(kpi[3] === '0' && kpi[5] === '0' && Number(kpi[1]) > 0, `接続できないのに自動で処置した: ${kpi.slice(0, 8)}`)
if (shots) await page.screenshot({ path: `${shots}/jev-unauthorized.png` })

const html = await (await fetch(`${base}/src/services/jevClient.ts`)).text()
check(!html.includes('test-key'), 'API キーがブラウザ側のコードに出ている')
check(!seen.rejected.length, `仕様外の依頼 ${seen.rejected.length}件: ${seen.rejected[0]}`)
check(!errors.length, `画面のエラー: ${errors[0]}`)
const cross = await fetch(`${base}/api/jev/systemone`, { method: 'POST', headers: { 'sec-fetch-site': 'cross-site' }, body: '{}' })
check(cross.status === 403, `別サイトからの利用を拒否しない（${cross.status}）`)

await browser.close()
await server.close()
fake.close()
console.log(`依頼 ${seen.total}件（画像 ${seen.images}件・大きさ ${[...seen.sizes].slice(0, 4).join(' ')}）、混雑応答からの再試行 ${seen.busy}件、仕様外 ${seen.rejected.length}件`)
console.log(failures.length ? `失敗 ${failures.length}件\n- ${failures.join('\n- ')}` : 'すべて合格')
process.exit(failures.length ? 1 : 0)
