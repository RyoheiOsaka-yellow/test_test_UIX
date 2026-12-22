import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { __JEV_KEY_PRESENT__: 'false' },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
})
