// src/renderer/anim/useDeleteFx.ts
// p29 删除的四种手法 —— 长按 480ms 菜单 / 灰飞 / 星尘 / 左滑删除。
// 源码依据：删除的四种手法/index.html
//   429-459(长按 480ms + 8px 取消)、524-531(rng)、532-602(粒子/frame/spawn)、
//   661-713(左滑 160/阈值 70/红 #FF3B30)。
// 全部走全局唯一 rAF；粒子结束即注销；reduced-motion 下跳过动画直接提交。

import { useCallback, useEffect, useRef, useState } from 'react'
import { addTick } from './spring'
import { createCanvasFx, drawParticles, spawnDust, spawnStardust, type Particle } from './canvas'
import { createGenTimer } from './timers'
import { useReducedMotion } from './reduced'

export interface DeleteFxHandle {
  canvasRef: React.RefObject<HTMLCanvasElement | null>
  showMenu: boolean
  slideX: number
  dissolving: boolean
  onPointerDown: (e: React.PointerEvent) => void
  onPointerMove: (e: React.PointerEvent) => void
  onPointerUp: () => void
  onContextMenu: (e: React.MouseEvent) => void
  menuDelete: () => void
  menuCancel: () => void
  /** 左滑到位后点红色删除按钮 */
  swipeDelete: () => void
  /** p29 元素消散：720 颗星尘、版面不重排 */
  elementDissolve: () => void
  /** 立即取消动画（撤销时调用） */
  cancelFx: () => void
}

type Rect = { x: number; y: number; w: number; h: number }

export function useDeleteFx(
  getRect: () => Rect,
  onCommit: (mode: 'dust' | 'element' | 'swipe') => void
): DeleteFxHandle {
  const reduced = useReducedMotion()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const partsRef = useRef<Particle[]>([])
  const stopRef = useRef<(() => void) | null>(null)
  const gen = useRef(createGenTimer())
  const pressTimer = useRef(0)
  const origin = useRef<{ x: number; y: number } | null>(null)
  const moved = useRef(false)
  const slideStart = useRef<number | null>(null)
  const slideBase = useRef(0)

  const [showMenu, setShowMenu] = useState(false)
  const [slideX, setSlideX] = useState(0)
  const [dissolving, setDissolving] = useState(false)

  useEffect(() => () => {
    if (pressTimer.current) window.clearTimeout(pressTimer.current)
    if (stopRef.current) stopRef.current()
    gen.current.clear()
  }, [])

  const clearFx = useCallback(() => {
    if (stopRef.current) { stopRef.current(); stopRef.current = null }
    partsRef.current = []
    const canvas = canvasRef.current
    if (canvas) {
      // 画布在 jsdom 下可能拿不到 2D 上下文，忽略即可
      const fx = createCanvasFx(canvas)
      fx.clear()
    }
    setDissolving(false)
  }, [])

  const runFx = useCallback((spawn: (r: Rect) => Particle[], commitDelay: number, mode: 'dust' | 'element') => {
    if (reduced) { onCommit(mode); return }
    setDissolving(true)
    const canvas = canvasRef.current
    const fx = canvas ? createCanvasFx(canvas) : null
    const ctx = fx?.fit() ?? null
    if (ctx && fx) {
      partsRef.current = spawn(getRect())
      if (stopRef.current) stopRef.current()
      stopRef.current = addTick(() => {
        if (!fx.ctx) return false
        return drawParticles(fx.ctx, partsRef.current, performance.now(), fx.cssW, fx.cssH)
      })
    }
    gen.current.after(() => {
      onCommit(mode)
      clearFx()
    }, commitDelay)
  }, [reduced, onCommit, getRect, clearFx])

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (e.button && e.button !== 0) return
    origin.current = { x: e.clientX, y: e.clientY }
    moved.current = false
    slideStart.current = e.clientX
    if (pressTimer.current) window.clearTimeout(pressTimer.current)
    if (reduced) return
    // p29:436-441 —— 长按 480ms 弹删除/取消菜单
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = 0
      if (moved.current) return
      setShowMenu(true)
    }, 480)
  }, [reduced])

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!origin.current) return
    // p29:445 —— 移动超 8px 取消长按（此时可能转为左滑）
    if (Math.abs(e.clientX - origin.current.x) > 8 || Math.abs(e.clientY - origin.current.y) > 8) {
      moved.current = true
      if (pressTimer.current) { window.clearTimeout(pressTimer.current); pressTimer.current = 0 }
    }
    if (slideStart.current === null) return
    const dx = e.clientX - slideStart.current
    let x = slideBase.current + dx
    if (x > 0) x *= 0.15
    if (x < -160) x = -160 + (x + 160) * 0.22
    setSlideX(Math.max(-196, x))
  }, [])

  const onPointerUp = useCallback(() => {
    if (pressTimer.current) { window.clearTimeout(pressTimer.current); pressTimer.current = 0 }
    origin.current = null
    if (slideStart.current === null) return
    slideStart.current = null
    // p29:692-696 —— 阈值 70px：松手停在 -160 的操作位，否则回弹
    if (slideX < -70) {
      setSlideX(-160)
      slideBase.current = -160
    } else {
      setSlideX(0)
      slideBase.current = 0
    }
  }, [slideX])

  const onContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    setShowMenu(true)
  }, [])

  const menuDelete = useCallback(() => {
    setShowMenu(false)
    // p29:611 —— 灰飞 rng(7)、5px 网格、8% 跳过、延迟 x/w*400、600–900ms
    runFx((r) => spawnDust(r, 7), 1500, 'dust')
  }, [runFx])

  const menuCancel = useCallback(() => setShowMenu(false), [])

  // p29 元素消散：720 颗星尘（金/白/浅蓝），选中 0.3s 后起飞，本体 0.6s 淡出，版面不重排
  const elementDissolve = useCallback(() => {
    setShowMenu(false)
    runFx((r) => spawnStardust(r, 2000), 1300, 'element')
  }, [runFx])

  const swipeDelete = useCallback(() => {
    // p24:07 + p29:702 —— 左滑点删除：整行滑出后合拢（这里直接提交，撤销由 ChatWindow 兜底）
    if (reduced) { onCommit('swipe'); return }
    gen.current.after(() => onCommit('swipe'), 300)
  }, [reduced, onCommit])

  const cancelFx = useCallback(() => {
    gen.current.reset()
    clearFx()
    setSlideX(0)
    slideBase.current = 0
    setShowMenu(false)
  }, [clearFx])

  return {
    canvasRef, showMenu, slideX, dissolving,
    onPointerDown, onPointerMove, onPointerUp, onContextMenu,
    menuDelete, menuCancel, swipeDelete, elementDissolve, cancelFx
  }
}
