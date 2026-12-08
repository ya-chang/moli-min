// src/renderer/anim/spring.ts
// 全局唯一 Spring 类 + 唯一 rAF loop。
// 源码依据：p24/PageMotion-Pack/demo/index.html:147-157（Spring 类 + tracker + 全局 loop）
// 差异：标本 loop 永久运行；本项目按"idle 后停止"要求改为 ticks 空集时取消 rAF。

export type TickFn = (dt: number) => boolean | void

const ticks = new Set<TickFn>()
let rafId = 0
let lastNow = 0
let tickSeq = 0

function frame(now: number): void {
  // p24:157 —— dt 上限 0.032，防止切后台回来后弹簧爆走
  const dt = Math.min(0.032, (now - lastNow) / 1000)
  lastNow = now
  for (const fn of Array.from(ticks)) {
    let keep: boolean | void = true
    try {
      keep = fn(dt)
    } catch (err) {
      console.error('[anim] tick 异常，已注销:', err)
      keep = false
    }
    if (keep === false) ticks.delete(fn)
  }
  if (ticks.size > 0) {
    rafId = requestAnimationFrame(frame)
  } else {
    // idle：没有任何订阅者时彻底停掉 rAF
    rafId = 0
  }
}

/** 注册一个每帧回调；回调返回 false 即注销。返回显式注销函数。 */
export function addTick(fn: TickFn): () => void {
  ticks.add(fn)
  tickSeq += 1
  if (!rafId) {
    lastNow = performance.now()
    rafId = requestAnimationFrame(frame)
  }
  let active = true
  return () => {
    if (!active) return
    active = false
    ticks.delete(fn)
    if (ticks.size === 0 && rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
  }
}

/** 仅供测试：当前订阅数与 rAF 是否在运行 */
export function animStats(): { ticks: number; running: boolean; seq: number } {
  return { ticks: ticks.size, running: rafId !== 0, seq: tickSeq }
}

/** p24:148-154 —— 阻尼弹簧（stiffness k / damping c） */
export class Spring {
  x: number
  v: number
  t: number
  k: number
  c: number

  constructor(x = 0, k = 260, c = 24) {
    this.x = x
    this.v = 0
    this.t = x
    this.k = k
    this.c = c
  }

  to(t: number, v?: number): this {
    this.t = t
    if (v !== undefined) this.v = v
    return this
  }

  set(x: number): this {
    this.x = x
    this.t = x
    this.v = 0
    return this
  }

  step(dt: number): void {
    const f = -this.k * (this.x - this.t) - this.c * this.v
    this.v += f * dt
    this.x += this.v * dt
  }

  get idle(): boolean {
    return Math.abs(this.x - this.t) < 0.05 && Math.abs(this.v) < 0.05
  }
}

/** p24:159-165 —— 最近 100ms 速度估计 */
export function tracker(): {
  add: (x: number, y: number) => void
  vel: () => [number, number]
  reset: () => void
} {
  let pts: Array<[number, number, number]> = []
  return {
    add(x: number, y: number): void {
      const t = performance.now()
      pts.push([x, y, t])
      pts = pts.filter((p) => t - p[2] < 100)
    },
    vel(): [number, number] {
      if (pts.length < 2) return [0, 0]
      const a = pts[0]
      const b = pts[pts.length - 1]
      const dt = Math.max(1, b[2] - a[2]) / 1000
      return [(b[0] - a[0]) / dt, (b[1] - a[1]) / dt]
    },
    reset(): void {
      pts = []
    }
  }
}

export const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x))

/** p14:88 —— ease 曲线（形变菜单分段帧复用） */
export const ease = (x: number, a: number, b: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

/** p14:89 —— easeOut 曲线 */
export const easeOut = (x: number, a: number, b: number): number =>
  1 - Math.pow(1 - clamp((x - a) / (b - a), 0, 1), 3)

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t
