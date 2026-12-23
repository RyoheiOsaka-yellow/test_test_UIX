import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { JEV_DEFAULT_URL, jevProxy } from './jev-proxy'

export default defineConfig(({ mode, command, isPreview }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env } as Record<string, string | undefined>
  const apiKey = env.TYPESAFE_API_KEY ?? ''
  // 書き出した静的ファイルには中継が無いので、Jev 接続は開発サーバーで動かすときだけ有効にする
  const live = command === 'serve' && !isPreview && apiKey.length > 0
  return {
    plugins: [react(), tailwindcss(), jevProxy(apiKey, env.JEV_API_URL || JEV_DEFAULT_URL)],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    define: {
      // 渡すのは有無だけ。キー自体は決してブラウザに出さない
      __JEV_KEY_PRESENT__: JSON.stringify(live),
      __JEV_IMAGES__: JSON.stringify(env.JEV_IMAGES !== 'off'),
    },
    base: './',
    // キーがあるときは、同じネットワークの他人に使われないよう自分の PC からだけ受け付ける
    server: { port: 5173, host: apiKey ? '127.0.0.1' : true },
  }
})
