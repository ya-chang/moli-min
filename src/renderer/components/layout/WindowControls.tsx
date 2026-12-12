// src/renderer/components/layout/WindowControls.tsx
// 右上角窗口控制按钮（2026-12-12）：最小化 / 最大化 / 关闭，按 Windows 惯例放右上角。
// 与 ContactList 的 window-controls 模式一致；拖拽区里的按钮用 stopDrag 挡住
// mousedown，避免点按钮变成拖窗口。给「我的角色」「朋友圈」页复用。

import type { MouseEvent, JSX } from 'react'
import { MinimizeIcon, MaximizeIcon, CloseIcon } from '../icons/Icons'
import './WindowControls.css'

const stopDrag = (e: MouseEvent): void => e.stopPropagation()

export function WindowControls(): JSX.Element {
  return (
    <div className="window-controls">
      <button
        type="button"
        className="window-control-btn"
        onClick={() => window.electronAPI?.minimize()}
        onMouseDown={stopDrag}
        title="最小化"
        aria-label="最小化"
      >
        <MinimizeIcon size={12} />
      </button>
      <button
        type="button"
        className="window-control-btn"
        onClick={() => window.electronAPI?.maximize()}
        onMouseDown={stopDrag}
        title="最大化"
        aria-label="最大化"
      >
        <MaximizeIcon size={12} />
      </button>
      <button
        type="button"
        className="window-control-btn window-control-btn--close"
        onClick={() => window.electronAPI?.close()}
        onMouseDown={stopDrag}
        title="关闭"
        aria-label="关闭窗口"
      >
        <CloseIcon size={12} />
      </button>
    </div>
  )
}
