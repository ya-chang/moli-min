// src/renderer/anim/useChatWindowMotion.ts
// p24 八动效之 03/08 —— 大标题滚动收缩 + 侧滑返回视差。
// 源码依据：PageMotion-Pack/demo/index.html:244-264(p=scrollTop/150)、389-412(侧滑视差)。
// 鼠标与触控都成立；reduced-motion 下关闭。

import { useCallback, useRef, useState } from 'react'
import { clamp } from './spring'
import { prefersReducedMotion } from './reduced'

export interface TitleShrink {
  p: number
  onScroll: (scrollTop: number) => void
}

/** p24:248-257 —— p=clamp(scrollTop/150)；字号 40→18，位置连续收缩 */
export function useTitleShrink(): TitleShrink {
  const [p, setP] = useState(0)
  const onScroll = useCallback((scrollTop: number) => {
    if (prefersReducedMotion()) { setP(0); return }
    setP(clamp(scrollTop / 150, 0, 1))
  }, [])
  return { p, onScroll }
}

export interface EdgeBackHandle {
  x: number
  onPointerDown: (e: React.PointerEvent) => void
  onPointerMove: (e: React.PointerEvent) => void
  onPointerUp: () => void
}

/**
 * p24:398-411 —— 当前页 x 跟手；上一页 x=−(宽−x)/3；遮罩 0.4×(1−x/宽)。
 * 松手 x>50% 或 vx>600 完成返回，否则弹回（用 CSS transition，reduced-motion 关闭）。
 */
export function useEdgeBack(width: number, onBack?: () => void): EdgeBackHandle {
  const x0 = useRef<number | null>(null)
  const start = useRef(0)
  const pts = useRef<Array<[number, number]>>([])
  const [x, setX] = useState(0)

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (prefersReducedMotion()) return
    x0.current = e.clientX
    start.current = 0
    pts.current = [[e.clientX, performance.now()]]
  }, [])

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (x0.current === null) return
    const next = clamp(e.clientX - x0.current, 0, width)
    setX(next)
    pts.current.push([e.clientX, performance.now()])
    pts.current = pts.current.filter((p) => performance.now() - p[1] < 100)
  }, [width])

  const onPointerUp = useCallback(() => {
    if (x0.current === null) return
    x0.current = null
    const samples = pts.current
    let vx = 0
    if (samples.length >= 2) {
      const a = samples[0]
      const b = samples[samples.length - 1]
      vx = (b[0] - a[0]) / Math.max(1, b[1] - a[1]) * 1000
    }
    if (onBack && (x > width / 2 || vx > 600)) {
      // 有真实返回动作的页面栈才完成返回
      setX(width)
      onBack()
    } else {
      // 审计 1.0.5：无 onBack 时必须回弹，否则消息区永久偏移 120px 露白
      setX(0)
    }
  }, [x, width, onBack])

  return { x, onPointerDown, onPointerMove, onPointerUp }
}
