// src/renderer/components/ui/MorphMenu.tsx
// 液态玻璃形变菜单（2026-12-12）
// 技术改编自 interface-specimens p14「液态玻璃形变菜单实验台·最简形变菜单」，
// 原作者画心人（simot0etf），其许可允许学习/修改/商用、注明出处。
// 要点：SVG goo 滤镜把按钮圆点与下落液滴融成一体，面板从按钮形变展开
// （overshoot 缓动近似弹簧），菜单内容 blur→清晰渐入。
// 玻璃质感（折射高光、内侧模糊）参考 p16 液态玻璃搜索框的视觉思路
// （该包无明确开源许可，仅借鉴思路、未抄代码）。

import { useState, type CSSProperties, type ReactNode, type JSX } from 'react'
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

export function MorphMenu({ triggerLabel, triggerIcon, items, onOpenChange }: MorphMenuProps): JSX.Element {
  const [open, setOpen] = useState(false)

  const setOpenState = (next: boolean): void => {
    setOpen(next)
    onOpenChange?.(next)
  }

  const dropStyle = {
    '--morph-h': `${items.length * 38 + 16}px`
  } as CSSProperties

  return (
    <div className={`morph-menu ${open ? 'morph-menu--open' : ''}`}>
      <svg className="morph-menu__goo-defs" aria-hidden="true" focusable="false">
        <defs>
          {/* p14 的 goo 参数：高斯模糊 9 + alpha 22/-10，把相邻形状熔成液态 */}
          <filter id="morph-goo">
            <feGaussianBlur in="SourceGraphic" stdDeviation="9" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10"
              result="goo"
            />
          </filter>
        </defs>
      </svg>

      {open && <div className="morph-menu__backdrop" onMouseDown={() => setOpenState(false)} />}

      <div className="morph-menu__goo" style={dropStyle}>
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
        {open && <div className="morph-menu__drop" aria-hidden="true" />}
      </div>

      {open && (
        <div className="morph-menu__panel" role="menu" aria-label={triggerLabel}>
          {items.map((item, index) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              className="morph-menu__item"
              style={{ animationDelay: `${60 + index * 35}ms` }}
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
      )}
    </div>
  )
}
