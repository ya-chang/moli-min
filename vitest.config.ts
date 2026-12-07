// 前端测试配置（新增工程配置，不改产品逻辑）。
// 覆盖率不使用额外 npm 包：由 scripts/coverage.mjs 通过 NODE_V8_COVERAGE 采集 V8 数据生成报告。

import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

const root = resolve(__dirname)

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': resolve(root, 'src/shared'),
      '@': resolve(root, 'src/renderer')
    }
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    exclude: ['node_modules/**', 'out/**', 'src-tauri/**', 'src/main/**', 'src/preload/**'],
    testTimeout: 20000,
    hookTimeout: 20000,
    clearMocks: true,
    pool: 'threads'
  }
})
