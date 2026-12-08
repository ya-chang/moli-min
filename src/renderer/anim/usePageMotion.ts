// src/renderer/anim/usePageMotion.ts
// p24 八动效之 02/04/06 —— 下拉刷新、骨架屏、拖拽排序。
// 源码依据：PageMotion-Pack/demo/index.html:209-236(下拉)、266-290(骨架)、311-349(排序)。
// 全部走全局唯一 Spring + 单一 rAF（anim/spring），reduced-motion 下直出。

import { useCallback, useEffect, useRef, useState } from 'react'
import { Spring, addTick, clamp, tracker } from './spring'
import { useReducedMotion } from './reduced'

export interface PullRefreshHandle {
  offset: number
  refreshing: boolean
  onPointerDown: (e: React.PointerEvent) => void
  onPointerMove: (e: React.PointerEvent) => void
  onPointerUp: () => void
}

/** p24:217-236 —— d = 150×(1−e^(−raw/190))，阈值 70，刷新 1.2s */
export function usePullRefresh(onRefresh?: () => void | Promise<void>): PullRefreshHandle {
  const reduced = useReducedMotion()
  const d = useRef(new Spring(0, 220, 22))
  const raw = useRef(0)
  const pulling = useRef(false)
  const loading = useRef(false)
  const y0 = useRef(0)
  const [offset, setOffset] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const unsub = useRef<(() => void) | null>(null)
  const timer = useRef(0)

  useEffect(() => () => {
    if (unsub.current) unsub.current()
    if (timer.current) window.clearTimeout(timer.current)
  }, [])

  const ensureTick = useCallback(() => {
    if (unsub.current) return
    unsub.current = addTick((dt) => {
      if (!pulling.current) d.current.step(dt)
      setOffset(d.current.x)
      if (!pulling.current && !loading.current && d.current.idle) {
        unsub.current?.()
        unsub.current = null
        return false
      }
      return true
    })
  }, [])

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (loading.current || reduced) return
    pulling.current = true
    y0.current = e.clientY
    raw.current = 0
    ensureTick()
  }, [reduced, ensureTick])

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!pulling.current) return
    raw.current = Math.max(0, e.clientY - y0.current)
    // p24:222 —— 越拉越费劲
    d.current.set(150 * (1 - Math.exp(-raw.current / 190)))
  }, [])

  const onPointerUp = useCallback(() => {
    if (!pulling.current) return
    pulling.current = false
    if (d.current.x > 70) {
      loading.current = true
      setRefreshing(true)
      d.current.to(60)
      void onRefresh?.()
      timer.current = window.setTimeout(() => {
        d.current.to(0)
        loading.current = false
        setRefreshing(false)
        ensureTick()
      }, 1200)
    } else {
      d.current.to(0)
      ensureTick()
    }
  }, [onRefresh, ensureTick])

  return { offset, refreshing, onPointerDown, onPointerMove, onPointerUp }
}

/** p24:272-290 —— 骨架屏 1.3s 扫光 + 0.45s 交叉淡入；代次编号防切视图串状态 */
export function useSkeleton(delayMs = 1800): { loading: boolean; reset: () => void } {
  const reduced = useReducedMotion()
  const [loading, setLoading] = useState(true)
  const gen = useRef(0)
  const timer = useRef(0)

  const schedule = useCallback(() => {
    gen.current += 1
    const mine = gen.current
    if (timer.current) window.clearTimeout(timer.current)
    if (reduced) {
      setLoading(false)
      return
    }
    setLoading(true)
    timer.current = window.setTimeout(() => {
      if (mine !== gen.current) return
      setLoading(false)
    }, delayMs)
  }, [delayMs, reduced])

  useEffect(() => {
    schedule()
    return () => { if (timer.current) window.clearTimeout(timer.current) }
  }, [schedule])

  return { loading, reset: schedule }
}

/**
 * p24:316-349 —— 拖拽排序：长按 350ms 触发，浮起 scale 1.03，其他项 spring(k=320,c=26) 让位。
 * 这里返回可绑定到单个 item 的 handler；位移通过 transform 写回，松手由组件提交新顺序。
 */
export function useDragReorder(
  index: number,
  count: number,
  itemHeight: number,
  onReorder: (from: number, to: number) => void
): {
  ref: React.RefObject<HTMLDivElement | null>
  onPointerDown: (e: React.PointerEvent) => void
  onPointerMove: (e: React.PointerEvent) => void
  onPointerUp: () => void
  dragging: boolean
} {
  const reduced = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const y = useRef(new Spring(index * itemHeight, 320, 26))
  const lift = useRef(new Spring(0, 400, 28))
  const drag = useRef<{ from: number; y0: number; off: number } | null>(null)
  const pressOrigin = useRef<{ y0: number } | null>(null)
  const timer = useRef(0)
  const tr = useRef(tracker())
  const [dragging, setDragging] = useState(false)
  const unsub = useRef<(() => void) | null>(null)

  useEffect(() => {
    y.current.to(index * itemHeight)
  }, [index, itemHeight])

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current)
    if (unsub.current) unsub.current()
  }, [])

  const ensureTick = useCallback(() => {
    if (unsub.current) return
    unsub.current = addTick((dt) => {
      if (!(drag.current)) y.current.step(dt)
      lift.current.step(dt)
      const el = ref.current
      if (el) {
        const l = clamp(lift.current.x, 0, 1.2)
        el.style.transform = `translateY(${y.current.x - index * itemHeight}px) scale(${1 + 0.03 * l})`
        el.style.boxShadow = `0 ${2 + 16 * l}px ${8 + 30 * l}px rgba(20,24,34,${0.06 + 0.16 * l})`
        el.style.zIndex = l > 0.02 ? '20' : '1'
      }
      if (!drag.current && y.current.idle && lift.current.idle) {
        unsub.current?.()
        unsub.current = null
        return false
      }
      return true
    })
  }, [index])

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (reduced) return
    const y0 = e.clientY
    const off = y.current.x
    pressOrigin.current = { y0 }
    timer.current = window.setTimeout(() => {
      tr.current.reset()
      tr.current.add(y0, 0)
      drag.current = { from: index, y0, off }
      lift.current.to(1)
      setDragging(true)
      ensureTick()
    }, 350)
  }, [index, reduced, ensureTick])

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    tr.current.add(e.clientY, 0)
    if (!drag.current) {
      // 移动超过 8px 取消长按（与 p29 一致的手势纪律）
      if (pressOrigin.current && Math.abs(e.clientY - pressOrigin.current.y0) > 8 && timer.current) {
        window.clearTimeout(timer.current)
        timer.current = 0
      }
      return
    }
    const next = clamp(drag.current.off + e.clientY - drag.current.y0, 0, Math.max(0, count - 1) * itemHeight)
    y.current.set(next)
    const target = clamp(Math.round(next / itemHeight), 0, count - 1)
    if (target !== drag.current.from) {
      onReorder(drag.current.from, target)
      drag.current.from = target
    }
  }, [count, itemHeight, onReorder])

  const onPointerUp = useCallback(() => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = 0 }
    pressOrigin.current = null
    if (!drag.current) return
    drag.current = null
    setDragging(false)
    lift.current.to(0)
    ensureTick()
  }, [ensureTick])

  return { ref, onPointerDown, onPointerMove, onPointerUp, dragging }
}
