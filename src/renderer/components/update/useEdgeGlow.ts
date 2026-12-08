// src/renderer/components/update/useEdgeGlow.ts
// p25 边缘光运行时：完整移植 edge-glow.frag，画布按窗口自适应，premultipliedAlpha:true。
// 用于更新检查弹窗与模型流式输出时的边缘微光。WebGL1 不可用时返回 false（CSS 降级）。

import { useEffect, useRef, useState } from 'react'
import { createProgram, bindQuad, dprCaps, safeGetContext } from '../../anim/gl'
import { addTick } from '../../anim/spring'
import { prefersReducedMotion } from '../../anim/reduced'
import {
  EDGE_FRAG, EDGE_VERT, layerWeights, paletteFloats, perimeter
} from '../../anim/edgeGlow'

export interface EdgeGlowHandle {
  canvasRef: React.RefObject<HTMLCanvasElement | null>
  supported: boolean
}

/** @param active 是否绘制边缘微光 @param palette 调色板名 @param stream 是否处于流式（提高呼吸起伏） */
export function useEdgeGlow(active: boolean, palette = 'apple', stream = false): EdgeGlowHandle {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [supported, setSupported] = useState(false)
  const activeRef = useRef(active)
  const streamRef = useRef(stream)
  activeRef.current = active
  streamRef.current = stream

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const gl = safeGetContext(canvas, 'webgl', { premultipliedAlpha: true, alpha: true }) as WebGLRenderingContext | null
    if (!gl) { setSupported(false); return }
    const prog = createProgram(gl, EDGE_VERT, EDGE_FRAG)
    if (!prog) { setSupported(false); return }
    setSupported(true)
    bindQuad(gl, prog.program)

    const u = prog.u
    const t0 = performance.now()
    const stop = addTick(() => {
      if (!gl || !activeRef.current) return true
      const dpr = dprCaps()
      const cssW = canvas.clientWidth || canvas.parentElement?.clientWidth || 1
      const cssH = canvas.clientHeight || canvas.parentElement?.clientHeight || 1
      const w = Math.max(1, Math.round(cssW * dpr))
      const h = Math.max(1, Math.round(cssH * dpr))
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
      const R = 18 * dpr
      const L = perimeter(w / 2, h / 2, R) * 2
      const t = (performance.now() - t0) / 1000
      const reduced = prefersReducedMotion()
      const noise = reduced ? 0 : 0.6
      const speed = reduced ? 0 : 0.55
      const rev = reduced ? L : t * speed * 140 * dpr

      gl.viewport(0, 0, w, h)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(u('uRes'), w, h)
      gl.uniform4f(u('uRect'), w / 2, h / 2, w / 2, h / 2)
      gl.uniform1f(u('uRad'), R)
      gl.uniform3fv(u('uPal'), paletteFloats(palette))
      gl.uniform4f(u('uA'), t, speed, rev, 0)
      gl.uniform4f(u('uB'), 0, streamRef.current ? 0.45 : 0.12, 1, noise)
      gl.uniform4f(u('uC'), 0, 0, 0.25, 1)
      const weights = layerWeights(4, 1)
      gl.uniform4f(u('uW'), weights[0], weights[1], weights[2], weights[3])
      gl.uniform4f(u('uSig'), 8 * dpr, 9 * dpr, 26 * dpr, 70 * dpr)
      gl.uniform2f(u('uD'), 0, 0)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      return true
    })
    return () => stop()
  }, [palette])

  return { canvasRef, supported }
}
