// src/renderer/anim/useMorphGlass.ts
// p14 WebGL glass 真实接线：编译 MORPH_VS/MORPH_FS，用程序化背景纹理做 smin 融合与边缘折射。
// 源码依据：p14/液态玻璃形变菜单实验台.html:145-168（glass()/sdRB/smin/tap）
// 背景 T 用离屏 2D canvas 绘制（对齐 p14:129-143 的"画一次背景"思路），不引入任何外部图片/CDN。
// WebGL 不可用（含 jsdom）时返回 supported=false，组件保留 DOM 形变降级。

import { useEffect, useRef, useState } from 'react'
import { createProgram, bindQuad, safeGetContext } from './gl'
import { addTick } from './spring'
import { MORPH_FS, MORPH_VS, packShapes, type RoundRect } from './morphMenu'

export interface MorphGlassHandle {
  canvasRef: React.RefObject<HTMLCanvasElement | null>
  supported: boolean
}

const W = 176
const H = 264

/** 画一次程序化背景（对应 p14 bg canvas），作为折射纹理 T */
function paintBackdrop(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#1c1c1f'
  ctx.fillRect(0, 0, W, H)
  const grad = ctx.createLinearGradient(0, 0, W, H)
  grad.addColorStop(0, 'rgba(244,241,234,.10)')
  grad.addColorStop(1, 'rgba(244,241,234,.02)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = 'rgba(244,241,234,.055)'
  for (let i = 0; i < 8; i++) ctx.fillRect(0, 10 + i * 32, W, 1)
}

export function useMorphGlass(active: boolean, rect: RoundRect | null, k: number): MorphGlassHandle {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const activeRef = useRef(active)
  const rectRef = useRef(rect)
  const kRef = useRef(k)
  activeRef.current = active
  rectRef.current = rect
  kRef.current = k
  const [supported, setSupported] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const gl = safeGetContext(canvas, 'webgl', { premultipliedAlpha: false, alpha: true }) as WebGLRenderingContext | null
    if (!gl) { setSupported(false); return }

    // 程序化背景纹理 T
    const bg = document.createElement('canvas')
    bg.width = W
    bg.height = H
    paintBackdrop(bg)

    const prog = createProgram(gl, MORPH_VS, MORPH_FS)
    if (!prog) { setSupported(false); return }
    setSupported(true)
    bindQuad(gl, prog.program)

    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bg)

    const U = {
      T: prog.u('T'), R: prog.u('R'), N: prog.u('N'),
      B: prog.u('B'), P: prog.u('P'), K: prog.u('K')
    }
    canvas.width = W
    canvas.height = H

    const stop = addTick(() => {
      // 审计 1.0.5：菜单关闭即注销 rAF，不常驻空转
      if (!activeRef.current || !rectRef.current) return false
      // p14:200-205 —— 工具栏胶囊 + 液滴一起 smin 融合；K 为 k=40 按设计空间投影
      const d = rectRef.current
      const shapes = [
        { rect: { x: 88, y: 20, w: 60, h: 16, r: 8 } as RoundRect, layer: 0 },
        { rect: d, layer: 1 }
      ]
      const { B, P } = packShapes(shapes)
      gl.viewport(0, 0, W, H)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.uniform1i(U.T, 0)
      gl.uniform2f(U.R, W, H)
      gl.uniform1i(U.N, shapes.length)
      gl.uniform4fv(U.B, B)
      gl.uniform4fv(U.P, P)
      gl.uniform1f(U.K, kRef.current)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      return true
    })

    return () => {
      stop()
      if (tex) gl.deleteTexture(tex)
      gl.deleteProgram(prog.program)
    }
  }, [active])

  return { canvasRef, supported }
}
