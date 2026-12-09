// src/renderer/main.tsx
// 渲染进程入口

import './ipc-bridge'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { bootstrapThemeFromCache } from './lib/pluginTheme'
import './styles/global.css'
import './styles/motion.css'

// 首屏预应用：在 React 渲染前同步套用上次主题的缓存值，避免默认主题闪一下再变。
bootstrapThemeFromCache()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
