// src/renderer/anim/useMorphDropdown.ts
// p14 形变菜单驱动：用 openGeo/closeGeo 分段帧把设计空间 960×600 的液滴窗口投影到真实 DOM。
// 所有几何参数来自标本源码（k=40 / spring(t/30,190,15) / stretch=0.28 / blur 末 30% 清除）。
// 帧推进走全局唯一 rAF，展开/收拢完成后自动注销（idle 停 rAF）。

import { useEffect, useRef, useState } from 'react'
import { closeGeo, MORPH_DEFAULT, openGeo, type MorphFrame } from './morphMenu'
import { addTick } from './spring'
import { prefersReducedMotion } from './reduced'

export type MorphPhase = 'closed' | 'opening' | 'open' | 'closing'

export interface MorphDropdownStyle {
  left: number
  top: number
  width: number
  height: number
  borderRadius: number
  opacity: number
  filter: string
  transform: string
}

export interface MorphDropdownResult {
  phase: MorphPhase
  style: MorphDropdownStyle
  /** 菜单"更多"圆点可见度（p14 的 more 通道） */
  dotsOpacity: number
}

const DESIGN = { MX: 560, MY: 360, MW: 320, MH: 270, MR: 40 }
const OPEN_END = 42
const CLOSE_END = 32

function frameToStyle(g: MorphFrame, rest: { left: number; top: number; width: number; height: number }, scale: number): MorphDropdownStyle {
  if (!g.d) {
    return {
      left: rest.left, top: rest.top, width: rest.width, height: rest.height,
      borderRadius: DESIGN.MR * scale,
      opacity: 0, filter: g.blur > 0.3 ? `blur(${g.blur * scale}px)` : 'none',
      transform: g.sq ? `skewY(${(g.sq * 8).toFixed(3)}deg)` : 'none'
    }
  }
  const d = g.d
  const k = scale
  return {
    left: rest.left + (d.x - DESIGN.MX) * k,
    top: rest.top + (d.y - DESIGN.MY) * k,
    width: Math.max(1, d.w * k),
    height: Math.max(1, d.h * k),
    borderRadius: Math.max(2, d.r * k),
    opacity: Math.min(1, Math.max(0, g.o)),
    filter: g.blur > 0.3 ? `blur(${g.blur * k}px)` : 'none',
    transform: g.sq ? `skewY(${(g.sq * 8).toFixed(3)}deg)` : 'none'
  }
}

const CLOSED_STYLE: MorphDropdownStyle = {
  left: 0, top: 0, width: 0, height: 0, borderRadius: 0, opacity: 0, filter: 'none', transform: 'none'
}

/**
 * @param visible 菜单是否应显示
 * @param rest 菜单静止矩形（相对定位父节点，px）
 * @param reduced 是否减少动画（外部 useReducedMotion 结果）
 */
export function useMorphDropdown(
  visible: boolean,
  rest: { left: number; top: number; width: number; height: number },
  reduced: boolean
): MorphDropdownResult {
  const scale = rest.width / DESIGN.MW
  const [tick, setTick] = useState(0)
  const phaseRef = useRef<MorphPhase>('closed')
  const tRef = useRef(0)
  const stopRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    // 系统偏好减少动画：直接跳到终态，不注册任何 rAF
    if (prefersReducedMotion() || reduced) {
      if (stopRef.current) { stopRef.current(); stopRef.current = null }
      phaseRef.current = visible ? 'open' : 'closed'
      tRef.current = visible ? OPEN_END : 0
      setTick((n) => n + 1)
      return
    }

    // 切方向：从 0 帧重启当前分段（标本 toggle() 行为：切视图不串状态）
    phaseRef.current = visible ? 'opening' : 'closing'
    tRef.current = 0
    if (stopRef.current) { stopRef.current(); stopRef.current = null }

    stopRef.current = addTick((dt) => {
      // p14:197 —— clock += dt*30（慢放 0.25× 预留开关）
      tRef.current += dt * 30 * (MORPH_DEFAULT.slow ? 0.25 : 1)
      const t = tRef.current
      if (visible && t >= OPEN_END) {
        phaseRef.current = 'open'
        setTick((n) => n + 1)
        return false // 注销 rAF
      }
      if (!visible && t >= CLOSE_END) {
        phaseRef.current = 'closed'
        setTick((n) => n + 1)
        return false // 注销 rAF
      }
      setTick((n) => n + 1)
      return true
    })

    return () => {
      if (stopRef.current) { stopRef.current(); stopRef.current = null }
    }
  }, [visible, reduced, rest.width])

  const phase = phaseRef.current
  if (reduced || prefersReducedMotion()) {
    return {
      phase,
      style: visible ? {
        ...rest,
        borderRadius: DESIGN.MR * scale,
        opacity: 1,
        filter: 'none',
        transform: 'none'
      } : CLOSED_STYLE,
      dotsOpacity: visible ? 1 : 0
    }
  }

  const t = tRef.current
  // 用 tick 触发重算，避免闭包读到旧 t
  void tick
  if (phase === 'closed' && !visible) {
    return { phase, style: CLOSED_STYLE, dotsOpacity: 0 }
  }
  const g = phase === 'closing' ? closeGeo(t) : openGeo(Math.max(0, t))
  return { phase, style: frameToStyle(g, rest, scale), dotsOpacity: Math.min(1, Math.max(0, g.more)) }
}
