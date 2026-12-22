/**
 * Vite のビルド結果を1つの HTML にまとめる（JS / CSS / デモ動画 / 追跡結果を埋め込み）。
 *   npm run build:single  →  dist/jev-visual-inspection.html
 * public/demo/<プロファイル>/ にある video.mp4（無ければ video.webm）と detections.json を
 * プロファイルごとに埋め込む。サーバー不要でそのまま開ける。
 * 公開ページ用に、映像を別ファイルに分けた dist/artifact/ も作る。
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('../', import.meta.url).pathname
const dist = join(root, 'dist')
let html = readFileSync(join(dist, 'index.html'), 'utf8')
const assets = join(dist, 'assets')

for (const file of readdirSync(assets)) {
  const content = readFileSync(join(assets, file), 'utf8')
  if (file.endsWith('.js')) {
    const safe = content.replace(/<\/script/gi, '<\\/script')
    html = html.replace(new RegExp(`<script[^>]*src="[^"]*${file}"[^>]*></script>`), () => `<script type="module">\n${safe}\n</script>`)
  } else if (file.endsWith('.css')) {
    html = html.replace(new RegExp(`<link[^>]*href="[^"]*${file}"[^>]*>`), () => `<style>\n${content}\n</style>`)
  }
}
html = html.replace(/<link rel="icon"[^>]*>\s*/, '')
const base = html

// プロファイルごとのデモ資産
const demoRoot = join(root, 'public/demo')
const profiles = {}
let embeddedBytes = 0
if (existsSync(demoRoot)) {
  for (const dir of readdirSync(demoRoot)) {
    const p = join(demoRoot, dir)
    if (!statSync(p).isDirectory()) continue
    const entry = {}
    const video = [
      ['video.mp4', 'video/mp4'],
      ['video.webm', 'video/webm'],
    ].find(([f]) => existsSync(join(p, f)))
    if (video) {
      const buf = readFileSync(join(p, video[0]))
      entry.videoDataUrl = `data:${video[1]};base64,${buf.toString('base64')}`
      embeddedBytes += buf.length
    }
    if (existsSync(join(p, 'detections.json'))) entry.detections = JSON.parse(readFileSync(join(p, 'detections.json'), 'utf8'))
    if (Object.keys(entry).length) profiles[dir] = entry
  }
}
if (Object.keys(profiles).length) {
  const json = JSON.stringify({ profiles }).replace(/<\/script/gi, '<\\/script')
  html = html.replace('<script type="module">', () => `<script>window.__JEV_EMBEDDED__=${json}</script>\n<script type="module">`)
}

writeFileSync(join(dist, 'jev-visual-inspection.html'), html)

// 公開ページ用: 映像と追跡結果は別ファイルにし、選んだ検査だけを読み込む（最初の読込が軽くなる）
const site = join(dist, 'artifact')
rmSync(site, { recursive: true, force: true })
mkdirSync(site, { recursive: true })
const manifest = {}
const siteFiles = ['index.html']
for (const [id, entry] of Object.entries(profiles)) {
  if (!entry.videoDataUrl) continue
  const dir = join(site, 'demo', id)
  mkdirSync(dir, { recursive: true })
  for (const f of ['video.mp4', 'detections.json', 'CREDIT.txt']) {
    copyFileSync(join(demoRoot, id, f), join(dir, f))
    siteFiles.push(`demo/${id}/${f}`)
  }
  manifest[id] = { videoUrl: `demo/${id}/video.mp4` }
}
const about =
  '工場・農産物・安全の映像を AI 外観検査として動かして試せる日本語のデモ。検査を選んで開始すると、映像の上に追跡枠と A〜E のグレードが出る。迷った対象を画像で確認し、合否の境界を過去の記録で試算し、レポートや CSV を保存できる。暗い背景の監視ダッシュボード。'
writeFileSync(
  join(site, 'index.html'),
  base
    .replace(/<\/title>/, `</title>\n    <meta name="claude:search" content="${about}">`)
    .replace('<script type="module">', () => `<script>window.__JEV_EMBEDDED__=${JSON.stringify({ profiles: manifest })}</script>\n<script type="module">`),
)
writeFileSync(join(dist, 'artifact-files.json'), JSON.stringify(siteFiles.map((f) => ({ as: f, path: join(site, f) })), null, 1))
console.log(
  'wrote dist/jev-visual-inspection.html (%d KB) · profiles: %s · video bytes %d KB',
  Math.round(html.length / 1024),
  Object.keys(profiles).join(', ') || 'none',
  Math.round(embeddedBytes / 1024),
)
