// src/renderer/components/ui/MorphMenu.tsx
// 液态玻璃形变菜单（2026-12-12）
// 1:1 复刻 interface-specimens p14「液态玻璃形变菜单实验台 · 最简形变菜单（DOM+SVG 滤镜版）」
// 的形变算法：spring(t,k=190,c=15) 弹簧 + 形状 A(按钮内水珠)→M(飞行圆)→B(菜单) 三段
// lerpR 插值（x/y/w/h/r 同步），打开 0–0.35s 飞行+弹簧展开、关闭反向缩回；菜单内容在
// 形状到位前保持 blur(10px) 渐入。goo 滤镜同原版（feGaussianBlur stdDeviation=9 +
// feColorMatrix alpha 22/-10）。原作者画心人（simot0etf），其许可允许学习/修改/商用、
// 转载注明出处。这里按 React 结构改写挂载方式，动画走 rAF 直写 DOM style（与原版一致）。

import { useEffect, useRef, useState, type ReactNode, type JSX } from 'react'
import './MorphMenu.css'

export interface MorphMenuItem {
  key: string
  label: string
  icon?: ReactNode
  onClick: () => void
}

interface MorphMenuProps {
  triggerLabel: string
  triggerIcon: ReactNode
  items: MorphMenuItem[]
  /** 弹出/收起时回调（测试与外层联动用） */
  onOpenChange?: (open: boolean) => void
}

interface Shape {
  x: number
  y: number
  w: number
  h: number
  r: number
}

// p14 原版弹簧函数（k=190, c=15），逐字移植
const spring = (t: number, k = 190, c = 15): number => {
  if (t <= 0) return 0
  const w0 = Math.sqrt(k)
  const z = c / (2 * w0)
  const wd = w0 * Math.sqrt(1 - z * z)
  return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t))
}

const mix = (a: number, b: number, s: number): number => a + (b - a) * s

// p14 原版三段插值（x/y/w/h/r 同步）
const lerpR = (a: Shape, b: Shape, s: number): Shape => ({
  x: mix(a.x, b.x, s),
  y: mix(a.y, b.y, s),
  w: mix(a.w, b.w, s),
  h: mix(a.h, b.h, s),
  r: mix(a.r, b.r, s)
})

const MENU_W = 184
const BTN = 36

export function MorphMenu({ triggerLabel, triggerIcon, items, onOpenChange }: MorphMenuProps): JSX.Element {
  const [open, setOpen] = useState(false)
  // 内容挂载态：关闭动画（0.6s）结束后才卸载菜单内容，
  // 既保留 p14「收起时形状缩回、内容模糊退场」的观感，又保证关闭态下菜单项不在 DOM 里
  const [contentMounted, setContentMounted] = useState(false)
  const openRef = useRef(false)
  const t0Ref = useRef(0)
  const dropRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const unmountTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // 形状三点：A=按钮内水珠，B=菜单（右缘对齐按钮右缘、贴按钮下方），M=飞行中途的圆
  const menuH = items.length * 38 + 16
  const A: Shape = { x: BTN / 2, y: BTN / 2, w: 28, h: 28, r: 14 }
  const B: Shape = { x: BTN - MENU_W / 2, y: BTN + menuH / 2, w: MENU_W, h: menuH, r: 24 }
  const M: Shape = { x: (A.x + B.x) / 2, y: A.y + (B.y - A.y) * 0.45, w: 110, h: 110, r: 55 }

  const setOpenState = (next: boolean): void => {
    openRef.current = next
    t0Ref.current = performance.now()
    setOpen(next)
    if (unmountTimerRef.current) {
      clearTimeout(unmountTimerRef.current)
      unmountTimerRef.current = null
    }
    if (next) {
      setContentMounted(true)
    } else {
      // 等关闭动画（0.6s）走完再卸内容
      unmountTimerRef.current = setTimeout(() => setContentMounted(false), 650)
    }
    onOpenChange?.(next)
  }

  useEffect(() => {
    let raf = 0
    const tick = (now: number): void => {
      const drop = dropRef.current
      const panel = panelRef.current
      const t = (now - t0Ref.current) / 1000
      // p14 原版节奏：打开 0–0.35s 飞到圆，之后弹簧展开；关闭反向，最后缩回按钮
      let g: Shape
      let done: number
      if (openRef.current) {
        const e = Math.min(1, t / 0.35)
        if (t < 0.35) {
          g = lerpR(A, M, 1 - Math.pow(1 - e, 3))
          done = 0
        } else {
          g = lerpR(M, B, spring(t - 0.35))
          done = spring(t - 0.35)
        }
      } else {
        const e = Math.min(1, t / 0.6)
        if (e < 0.4) {
          g = lerpR(B, M, e / 0.4)
        } else {
          g = lerpR(M, A, (e - 0.4) / 0.6)
        }
        done = Math.max(0, 1 - e * 2.5)
        if (e >= 1) g = { ...A, w: 0, h: 0 }
      }
      const style = {
        left: `${g.x - g.w / 2}px`,
        top: `${g.y - g.h / 2}px`,
        width: `${g.w}px`,
        height: `${g.h}px`,
        borderRadius: `${g.r}px`
      }
      if (drop) Object.assign(drop.style, style)
      if (panel) {
        Object.assign(panel.style, style)
        // 内容：形状到位前保持模糊（p14 原版 done→blur 公式逐字移植）
        const k = Math.min(1, Math.max(0, (done - 0.7) / 0.3))
        panel.style.filter = `blur(${(1 - k) * 10}px)`
        panel.style.opacity = String(Math.min(1, done * 2))
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // A/M/B 由 items 数量决定；变化时重挂动画
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length])

  return (
    <div className={`morph-menu ${open ? 'morph-menu--open' : ''}`}>
      <svg className="morph-menu__goo-defs" aria-hidden="true" focusable="false">
        <defs>
          <filter id="morph-goo">
            <feGaussianBlur in="SourceGraphic" stdDeviation="9" result="b" />
            <feColorMatrix in="b" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10" />
          </filter>
        </defs>
      </svg>

      {open && <div className="morph-menu__backdrop" onMouseDown={() => setOpenState(false)} />}

      {/* 形状层（goo 融合）：按钮底形 + 形变液滴。与 p14 一致，按钮图标不进滤镜层 */}
      <div className="morph-menu__goo">
        <div className="morph-menu__btn-shape" />
        <div className="morph-menu__drop" ref={dropRef} />
      </div>

      <button
        type="button"
        className="morph-menu__trigger"
        aria-label={triggerLabel}
        title={triggerLabel}
        aria-expanded={open}
        onClick={() => setOpenState(!open)}
      >
        {triggerIcon}
      </button>

      {/* 注意：panel 不带 aria-label（与触发按钮同名会让 getByLabelText 命中两个节点） */}
      <div
        className="morph-menu__panel"
        ref={panelRef}
        role="menu"
        hidden={!contentMounted}
      >
        <div className="morph-menu__content">
          {contentMounted &&
            items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              className="morph-menu__item"
              onClick={() => {
                setOpenState(false)
                item.onClick()
              }}
            >
              {item.icon ? <span className="morph-menu__item-icon">{item.icon}</span> : null}
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
