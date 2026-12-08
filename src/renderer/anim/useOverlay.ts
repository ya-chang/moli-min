// src/renderer/anim/useOverlay.ts
// p30 弹窗与抽屉七法通用逻辑：代次计时器 + Esc 关最上层 + 关闭后回焦触发按钮。
// 源码依据：弹窗与抽屉七法/index.html:609-638(align/nextZ/focusLast/closeLayer)、
//   681-695(showSnack 5s)、1018-1028(Esc 关最上层)。

import { useCallback, useEffect, useRef } from 'react'
import { createGenTimer } from './timers'

export interface OverlayControl {
  /** Esc / 关闭时回焦的触发按钮 ref */
  triggerRef: React.RefObject<HTMLElement | null>
  /** 注册触发按钮（组件内 setTrigger(el)） */
  setTrigger: (el: HTMLElement | null) => void
  /** 带代次的延时；切视图 reset() 后旧回调失效 */
  after: (fn: () => void, ms: number) => number
  reset: () => number
  clear: () => void
  timerCount: () => number
  /** 关闭并回焦 */
  close: (done: () => void) => void
}

export function useOverlay(): OverlayControl {
  const timerRef = useRef(createGenTimer())
  const trigger = useRef<HTMLElement | null>(null)
  const setTrigger = useCallback((el: HTMLElement | null) => { trigger.current = el }, [])

  const after = useCallback((fn: () => void, ms: number) => timerRef.current.after(fn, ms), [])
  const reset = useCallback(() => timerRef.current.reset(), [])
  const clear = useCallback(() => timerRef.current.clear(), [])
  const timerCount = useCallback(() => timerRef.current.size(), [])

  const close = useCallback((done: () => void) => {
    done()
    // p30:623-627 —— 最上层关闭后焦点回到触发按钮（下一帧，等 DOM 移除完成）
    requestAnimationFrame(() => {
      const el = trigger.current
      if (el && document.contains(el)) {
        try { el.focus({ preventScroll: true }) } catch { el.focus() }
      }
    })
  }, [])

  useEffect(() => () => clear(), [clear])

  return { triggerRef: trigger, setTrigger, after, reset, clear, timerCount, close }
}

/** p30:1018-1028 —— Esc 只关最上层；用栈式注册，最后注册者先响应 */
export function useEscapeStack(active: boolean, onEscape: () => void): void {
  useEffect(() => {
    if (!active) return
    const handler = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onEscape()
      }
    }
    // capture 阶段注册：先于下层组件响应
    document.addEventListener('keydown', handler, true)
    return () => document.removeEventListener('keydown', handler, true)
  }, [active, onEscape])
}

/** p30:609-619 —— CSS 变量钉在所属面板矩形内（遮罩只覆盖面板，不压整窗） */
export function pinOverlayVars(el: HTMLElement | null, rect: DOMRect): void {
  if (!el) return
  el.style.setProperty('--pl', `${rect.left}px`)
  el.style.setProperty('--pw', `${rect.width}px`)
  el.style.setProperty('--ph', `${rect.height}px`)
  el.style.setProperty('--px', `${rect.left}px`)
  el.style.setProperty('--py', `${rect.top}px`)
  el.style.setProperty('--pbot', `${Math.max(0, window.innerHeight - rect.bottom)}px`)
}
