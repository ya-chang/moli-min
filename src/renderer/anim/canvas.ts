// src/renderer/anim/canvas.ts
// Canvas 2D DPR≤2 适配 + 粒子系统参数化工具。
// 源码依据：p29/删除的四种手法/index.html:512-519(fitCanvas)、524-550(rng/frame)、556-602(spawnDust/spawnStardust)

import { safeGetContext } from './gl'

export interface Particle {
  x: number
  y: number
  dx: number
  dy: number
  dur: number
  t0: number
  alpha: number
  color: string
  rx: number
  ry: number
  rot: number
  shape: 'dot' | 'ellipse'
}

export interface CanvasFx {
  ctx: CanvasRenderingContext2D | null
  cssW: number
  cssH: number
  /** 按 DPR≤2 重设画布并 setTransform；返回 2D 上下文（测试环境可能为 null） */
  fit: () => CanvasRenderingContext2D | null
  clear: () => void
  /** 代次编号：切视图 epoch++ 使旧粒子的 setTimeout/rAF 全部失效 */
  epoch: () => number
  bump: () => number
}

export function createCanvasFx(canvas: HTMLCanvasElement): CanvasFx {
  let epoch = 0
  let cssW = canvas.clientWidth || canvas.width || 1
  let cssH = canvas.clientHeight || canvas.height || 1
  let ctx: CanvasRenderingContext2D | null = null

  const fit = (): CanvasRenderingContext2D | null => {
    cssW = canvas.clientWidth || cssW
    cssH = canvas.clientHeight || cssH
    const dpr = Math.min(2, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1)
    canvas.width = Math.round(cssW * dpr)
    canvas.height = Math.round(cssH * dpr)
    canvas.style.width = `${cssW}px`
    canvas.style.height = `${cssH}px`
    ctx = safeGetContext(canvas, '2d') as CanvasRenderingContext2D | null
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    return ctx
  }

  return {
    get ctx() { return ctx },
    get cssW() { return cssW },
    get cssH() { return cssH },
    fit,
    clear: () => { if (ctx) ctx.clearRect(0, 0, cssW, cssH) },
    epoch: () => epoch,
    bump: () => ++epoch
  }
}

/** p29:524-531 —— mulberry32 定种子随机 */
export function rng(seed: number): () => number {
  return function (): number {
    seed |= 0
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface FxRect { x: number; y: number; w: number; h: number }

/** p29:556-578 —— 灰飞消散：5px 网格、8% 跳过、五色 palette、延迟 x/w*400、时长 600–900ms */
export function spawnDust(rect: FxRect, seed: number): Particle[] {
  const rand = rng(seed || 7)
  const step = 5
  const cols = Math.max(1, Math.floor(rect.w / step))
  const rows = Math.max(1, Math.floor(rect.h / step))
  const palette = ['#5f8fe8', '#7aa7ff', '#9cc0ff', '#c3d7ff', '#e2eeff']
  const now = performance.now()
  const out: Particle[] = []
  for (let iy = 0; iy < rows; iy++) {
    for (let ix = 0; ix < cols; ix++) {
      if (rand() < 0.08) continue
      const x = ix * step + rand() * step
      const y = iy * step + rand() * step
      const delay = (x / rect.w) * 400 + rand() * 30
      const dur = 600 + rand() * 300
      const isWhite = rand() < 0.18
      out.push({
        x: rect.x + x, y: rect.y + y,
        dx: 40 + rand() * 50, dy: -(8 + rand() * 34),
        dur, t0: now + delay, alpha: 0.75 + rand() * 0.25,
        color: isWhite ? '#f7f2e8' : palette[Math.min(4, Math.floor((x / rect.w) * 5))],
        rx: 2.5 + rand() * 1.7, ry: 1.3 + rand() * 1.1, rot: rand() * Math.PI, shape: 'ellipse'
      })
    }
  }
  return out
}

/** p29:580-602 —— 元素消散：30×24=720 上限、金/白/浅蓝、从下往上 */
export function spawnStardust(rect: FxRect, seed: number): Particle[] {
  const rand = rng(seed || 13)
  const cols = 30
  const rows = 24
  const palette = ['#e8b25c', '#f6efe2', '#a9c8ff']
  const now = performance.now()
  const out: Particle[] = []
  for (let iy = 0; iy < rows; iy++) {
    for (let ix = 0; ix < cols; ix++) {
      if (rand() < 0.06) continue
      const x = ((ix + 0.5) / cols) * rect.w + (rand() - 0.5) * 4
      const y = ((iy + 0.5) / rows) * rect.h + (rand() - 0.5) * 4
      const delay = (1 - y / rect.h) * 320 + rand() * 90
      const dur = 500 + rand() * 500
      out.push({
        x: rect.x + x, y: rect.y + y,
        dx: (rand() - 0.5) * 26, dy: -(14 + rand() * 46),
        dur, t0: now + delay, alpha: 0.7 + rand() * 0.3,
        color: palette[Math.floor(rand() * palette.length)],
        rx: 1.4 + rand() * 1.7, ry: 1.4 + rand() * 1.7, rot: 0, shape: 'dot'
      })
    }
  }
  return out
}

/** p29:532-550 —— 单帧绘制粒子；返回 false 表示粒子全部结束（供 rAF 注销） */
export function drawParticles(ctx: CanvasRenderingContext2D, parts: Particle[], now: number, cssW: number, cssH: number): boolean {
  ctx.clearRect(0, 0, cssW, cssH)
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]
    if (now < p.t0) continue
    const t = (now - p.t0) / p.dur
    if (t >= 1) {
      parts.splice(i, 1)
      continue
    }
    // p29:539 缓动 1-(1-p)^2.1
    const e = 1 - Math.pow(1 - t, 2.1)
    const x = p.x + p.dx * e
    const y = p.y + p.dy * e
    const a = t < 0.5 ? 1 : Math.max(0, 1 - (t - 0.5) / 0.5)
    ctx.save()
    ctx.globalAlpha = a * p.alpha
    ctx.fillStyle = p.color
    ctx.translate(x, y)
    ctx.rotate(p.rot)
    ctx.beginPath()
    if (p.shape === 'dot') ctx.arc(0, 0, p.rx, 0, Math.PI * 2)
    else ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  if (parts.length === 0) {
    ctx.clearRect(0, 0, cssW, cssH)
    return false
  }
  return true
}
