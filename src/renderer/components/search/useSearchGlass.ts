// src/renderer/components/search/useSearchGlass.ts
// p16 液态玻璃搜索框 —— WebGL2 玻璃层运行时。
// 用真实源码裁剪出的 SEARCH_FRAG/SEARCH_VERT（anim/searchGlass.ts），WebGL2 不可用时返回 false 走 CSS 降级。
// 分层：shader(anim/searchGlass) / GL 初始化(anim/gl) / 手势与胶囊弹簧(本文件) / DOM(CSS)。

import { useEffect, useRef, useState } from 'react'
import { createProgram, safeGetContext } from '../../anim/gl'
import { dprCaps } from '../../anim/gl'
import { addTick } from '../../anim/spring'
import { prefersReducedMotion } from '../../anim/reduced'
import {
  CapsuleSpring,
  SEARCH_DEFAULT,
  SEARCH_FRAG,
  SEARCH_UNIFORMS,
  SEARCH_VERT
} from '../../anim/searchGlass'

export interface SearchGlassHandle {
  canvasRef: React.RefObject<HTMLCanvasElement | null>
  /** WebGL2 是否可用；false 时组件渲染 CSS 玻璃降级样式 */
  supported: boolean
  /** 胶囊从顶部下拉成形：gesture 进度 0..1 */
  pull: (progress: number) => void
  /** 收起胶囊 */
  release: () => void
}

/**
 * @param active 搜索栏是否展开
 * @param height CSS 像素高度（用于 dpr 画布尺寸）
 */
export function useSearchGlass(active: boolean, height = 56): SearchGlassHandle {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const glRef = useRef<WebGL2RenderingContext | null>(null)
  const uRef = useRef<Record<string, WebGLUniformLocation | null>>({})
  const blobRef = useRef({
    cx: new CapsuleSpring(0),
    cy: new CapsuleSpring(0),
    bx: new CapsuleSpring(0),
    by: new CapsuleSpring(0),
    k: new CapsuleSpring(SEARCH_DEFAULT.k),
    valid: new CapsuleSpring(0)
  })
  const [supported, setSupported] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const gl = safeGetContext(canvas, 'webgl2', { alpha: true, antialias: false }) as WebGL2RenderingContext | null
    if (!gl) {
      setSupported(false)
      return
    }
    const prog = createProgram(gl, SEARCH_VERT, SEARCH_FRAG)
    if (!prog) {
      setSupported(false)
      return
    }
    glRef.current = gl
    const u: Record<string, WebGLUniformLocation | null> = {}
    SEARCH_UNIFORMS.forEach((name) => { u[name] = prog.u(name) })
    uRef.current = u
    setSupported(true)

    const stop = addTick((dt) => {
      const b = blobRef.current
      const springs = [b.cx, b.cy, b.bx, b.by, b.k, b.valid]
      springs.forEach((s) => s.step(dt))
      const idle = springs.every((s) => s.idle)
      // idle 后仍需保留订阅以等待下一次交互，但画布不再重绘由 active/gesture 控制
      if (!gl || !canvas.clientWidth) return idle ? true : true
      const dpr = dprCaps()
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr))
      const h = Math.max(1, Math.round(height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      gl.viewport(0, 0, w, h)
      gl.uniform2f(u.uRes, w, h)
      gl.uniform4f(u.uBlob, b.cx.x, b.cy.x, b.bx.x, b.by.x)
      gl.uniform1f(u.uEdge, 26 * dpr)
      gl.uniform1f(u.uK, b.k.x)
      gl.uniform1f(u.uHeight, SEARCH_DEFAULT.height * dpr)
      gl.uniform1f(u.uRefract, SEARCH_DEFAULT.refract * dpr)
      gl.uniform1f(u.uHlAmt, SEARCH_DEFAULT.hl)
      gl.uniform1f(u.uAb, SEARCH_DEFAULT.ab)
      gl.uniform1f(u.uDpr, dpr)
      gl.uniform1f(u.uDark, 0)
      gl.uniform1f(u.uCont, SEARCH_DEFAULT.cont)
      gl.uniform1f(u.uValid, b.valid.x)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      return true
    })

    return () => {
      stop()
      glRef.current = null
    }
  }, [height])

  useEffect(() => {
    const b = blobRef.current
    const reduced = prefersReducedMotion()
    if (reduced) {
      // CapsuleSpring.set(om, ze) 是角频率/阻尼设置器；直出终态用 to()+字段落位
      const springs = [b.cx, b.cy, b.bx, b.by, b.k, b.valid]
      const targets = [0, 0, 0, 0, SEARCH_DEFAULT.k, active ? 1 : 0]
      springs.forEach((s, i) => { s.to(targets[i]); s.x = targets[i]; s.v = 0; s.t = targets[i] })
      return
    }
    b.valid.to(active ? 1 : 0)
  }, [active])

  const pull = (progress: number): void => {
    const b = blobRef.current
    const p = Math.min(1, Math.max(0, progress))
    b.cy.to((26 + (height - 34) * p) * dprCaps())
    b.by.to(SEARCH_R * (0.4 + 0.6 * p) * dprCaps())
    b.bx.to(120 * p * dprCaps())
    b.valid.to(p)
  }

  const release = (): void => {
    const b = blobRef.current
    b.cy.to(SEARCH_R * dprCaps())
    b.by.to(SEARCH_R * dprCaps())
    b.bx.to(0)
    b.valid.to(0)
  }

  return { canvasRef, supported, pull, release }
}

const SEARCH_R = 34
