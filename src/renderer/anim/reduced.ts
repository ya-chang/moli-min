// src/renderer/anim/reduced.ts
// prefers-reduced-motion 统一检测：JS 逻辑与 CSS 媒体查询双通道。
// CSS 侧已有 global.css 的 @media (prefers-reduced-motion: reduce) 全局降级。

import { useEffect, useState } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia(QUERY).matches
}

/** React hook：随系统偏好变化更新，组件卸载时移除监听。 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(prefersReducedMotion)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(QUERY)
    const onChange = (event: MediaQueryListEvent): void => setReduced(event.matches)
    setReduced(mq.matches)
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    }
    // Safari 旧版
    mq.addListener(onChange)
    return () => mq.removeListener(onChange)
  }, [])

  return reduced
}
