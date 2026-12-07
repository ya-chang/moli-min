import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

const root = resolve(__dirname)

export default defineConfig({
  plugins: [react()],
  root: resolve(root, 'src/renderer'),
  base: './',
  build: {
    // Tauri frontendDist 指向此处产物路径，与 tauri.conf.json 的 build.frontendDist 保持一致
    outDir: resolve(root, 'out/renderer'),
    emptyOutDir: true
  },
  resolve: {
    alias: {
      '@shared': resolve(root, 'src/shared'),
      '@': resolve(root, 'src/renderer')
    }
  },
  server: {
    port: 5173
  }
})
