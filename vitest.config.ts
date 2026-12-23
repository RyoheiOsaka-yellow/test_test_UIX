import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { __JEV_KEY_PRESENT__: 'false', __JEV_IMAGES__: 'true' },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
})
