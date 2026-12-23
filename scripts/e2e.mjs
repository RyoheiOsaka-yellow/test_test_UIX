/**
 * 実ブラウザでの通し確認。全プロファイルを動かし、判定・画像・確認・分析・書き出しまでを見る。
 *   npm run test:e2e                （npm run build 済みの dist/ を配信して確認）
 *   npm run test:e2e -- --shots dir （画面も保存）
 * テスト用 Chromium は H.264 を再生できないため、映像だけ WebM に変換したもの（.cache/webm）へ差し替える。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const arg = (k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null)
const shots = arg('--shots')
const only = arg('--only')?.split(',')
if (shots) mkdirSync(shots, { recursive: true })
mkdirSync('.cache/webm', { recursive: true })
for (const d of readdirSync('public/demo')) {
  const src = `public/demo/${d}/video.mp4`
  const out = `.cache/webm/${d}.webm`
  if (existsSync(out) && statSync(out).mtimeMs >= statSync(src).mtimeMs) continue
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', src, '-an', '-c:v', 'libvpx', '-b:v', '1200k', '-deadline', 'realtime', '-cpu-used', '8', out])
}

const server = await preview({ preview: { port: Number(process.env.PORT ?? 4179), strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
const BASE = `http://127.0.0.1:${process.env.PORT ?? 4179}/`
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined),
  args: ['--autoplay-policy=no-user-gesture-required'],
})

async function open(viewport, hash = '') {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort())
  await page.route('**/video.mp4', (route) => {
    const file = `.cache/webm/${route.request().url().split('/').at(-2)}.webm`
    if (!existsSync(file)) return route.fulfill({ status: 404 })
    const buf = readFileSync(file)
    if (route.request().method() === 'HEAD') return route.fulfill({ status: 200, contentType: 'video/webm' })
    const m = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? '')
    const a = m ? Number(m[1]) : 0
    const b = m && m[2] ? Number(m[2]) : buf.length - 1
    return route.fulfill({ status: 206, contentType: 'video/webm', headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${buf.length}` }, body: buf.subarray(a, b + 1) })
  })
  await page.goto(BASE + hash)
  return { page, errors, ctx }
}

const PROFILES = {
  'ボトルキャップ検査': 14, '小包ラベル検査': 14, '基板実装検査': 14, '充填量検査': 14, '転倒検知': 14,
  '横断歩道 安全監視': 24, '路面損傷スキャン': 18, 'トマト収穫判定': 14, 'ジャガイモ計数・選別': 9,
}
const failures = []
const check = (ok, what) => {
  if (!ok) failures.push(what)
  return ok ? 'ok' : 'NG'
}

async function runProfile(name, seconds) {
  const { page, errors, ctx } = await open({ width: 1440, height: 900 })
  await page.getByRole('button', { name, exact: true }).click()
  await page.getByRole('button', { name: /検査を開始|^再開$|^開始$/ }).first().click()
  await page.waitForTimeout(seconds * 1000)
  const kpi = await page.locator('section[aria-label="集計"]').innerText()
  const total = Number(kpi.split('\n')[1].replace(/,/g, ''))
  if (shots) await page.screenshot({ path: `${shots}/live-${name}.png` })
  await page.getByRole('tab', { name: '分析' }).click()
  await page.waitForTimeout(1200)
  if (shots) await page.screenshot({ path: `${shots}/analysis-${name}.png` })
  const imgs = await page.locator('table svg[role=img]').count()
  const a = check(total > 0, `${name}: 判定が 0 件`)
  const b = check(imgs > 0, `${name}: 切り抜き画像が無い`)
  const c = check(!errors.length, `${name}: ${errors[0]}`)
  console.log(`${name}  判定 ${total}（${a}）  画像 ${imgs}（${b}）  エラー ${errors.length}（${c}）`)
  await ctx.close()
}

async function runFlow() {
  const { page, errors, ctx } = await open({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'センサーノイズ' }).click()
  await page.getByRole('button', { name: '検査を開始' }).click()
  const pending = () => page.locator('h2:has-text("確認待ち") .num').innerText().then(Number)
  await page.getByRole('tab', { name: /確認/ }).click()
  await page.waitForFunction(() => Number(document.querySelector('section[aria-label="人の確認"] h2 .num')?.textContent) >= 4, null, { timeout: 40000 })
  // ライブ画面を離れても検査が続くこと
  const n0 = await pending()
  if (shots) await page.screenshot({ path: `${shots}/review-one.png` })
  await page.keyboard.press('a')
  await page.keyboard.press('r')
  await page.waitForTimeout(150)
  await page.getByRole('tab', { name: 'ライブ' }).click()
  await page.getByRole('button', { name: '一時停止' }).click()
  await page.getByRole('tab', { name: /確認/ }).click()
  const paused = await pending()
  await page.keyboard.press('a')
  await page.waitForTimeout(100)
  check((await pending()) === paused - 1, '確認: A キーで 1 件減らない')
  await page.keyboard.press('z')
  await page.waitForTimeout(100)
  check((await pending()) === paused, '確認: 取り消しで戻らない')
  await page.getByRole('button', { name: 'まとめて' }).click()
  await page.locator('button[aria-pressed] svg[role=img]').first().click()
  if (shots) await page.screenshot({ path: `${shots}/review-bulk.png` })
  await page.getByRole('button', { name: /件で確定/ }).click()
  await page.waitForTimeout(150)
  const after = await page.locator('section[aria-label="人の確認"]').innerText()
  check(/確認待ち\s*(0|\d+)\s*件/.test(after), '確認: まとめて確定できない')

  await page.getByRole('tab', { name: '分析' }).click()
  await page.waitForTimeout(300)
  await page.locator('#threshold-C').fill('0.42')
  await page.locator('#threshold-note').fill('テスト')
  await page.waitForTimeout(100)
  if (shots) await page.screenshot({ path: `${shots}/analysis-draft.png`, fullPage: false })
  await page.getByRole('button', { name: '適用する' }).click()
  check((await page.getByText('変更履歴 1件').count()) === 1, '分析: 境界の変更が履歴に残らない')
  for (const [btn, ext] of [['レポート', '.html'], ['記録CSV', '.csv']]) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.getByRole('button', { name: btn }).click()])
    const path = shots ? `${shots}/${ext === '.html' ? 'report.html' : 'records.csv'}` : null
    if (path) await dl.saveAs(path)
    check(dl.suggestedFilename().endsWith(ext), `書き出し: ${btn}`)
  }
  check(!errors.length, `操作の通し: ${errors[0]}`)
  console.log(`確認・分析の通し  確認待ち ${n0}→  エラー ${errors.length}`)
  await ctx.close()
}

async function runPhone() {
  const { page, errors, ctx } = await open({ width: 390, height: 844 })
  await page.getByRole('button', { name: '検査を開始' }).click()
  await page.waitForTimeout(7000)
  for (const [tab, id] of [['ライブ', 'live'], [/確認/, 'review'], ['分析', 'analysis']]) {
    await page.getByRole('tab', { name: tab }).click()
    await page.waitForTimeout(500)
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth || document.getElementById('root').scrollWidth - innerWidth)
    check(over <= 0, `スマホ幅: ${id} が横に ${over}px はみ出す`)
    if (shots) await page.screenshot({ path: `${shots}/phone-${id}.png` })
  }
  check(!errors.length, `スマホ幅: ${errors[0]}`)
  console.log(`スマホ幅  エラー ${errors.length}`)
  await ctx.close()
}

const jobs = [...Object.entries(PROFILES).filter(([n]) => !only || only.some((o) => n.includes(o))).map(([n, s]) => () => runProfile(n, s)), ...(!only || only.includes('通し') ? [runFlow, runPhone] : [])]
// 同時に 4 画面まで（それ以上は描画が詰まって結果が不安定になる）
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) await j().catch((e) => failures.push(String(e).slice(0, 400)))
  }),
)
await browser.close()
await new Promise((r) => server.httpServer.close(r))
console.log(failures.length ? `\n失敗 ${failures.length} 件\n- ${failures.join('\n- ')}` : '\nすべて合格')
process.exit(failures.length ? 1 : 0)
