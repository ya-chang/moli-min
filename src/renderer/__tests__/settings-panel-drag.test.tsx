// 设置面板"一滑整个窗口跟着移动"回归测试。
// 根因：overlay/content 未阻断 mousedown/pointerdown，事件冒泡到 TitleBar/ContactList
// 的 data-tauri-drag-region，被 Tauri 判定为拖动起点。

import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'
import { SettingsPanel } from '../components/settings/SettingsPanel'

const readSrc = (rel: string): string => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8')

beforeEach(() => {
  window.electronAPI = {
    invoke: vi.fn(async () => ({ theme: 'default', fontSize: 14 })),
    send: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    minimize: vi.fn(),
    maximize: vi.fn(),
    close: vi.fn()
  }
})

describe('设置面板滚动 / 窗口拖动隔离', () => {
  it('overlay 阻断 mousedown 冒泡，点击关闭以外的拖动不穿透到 drag-region', () => {
    const parentMouseDown = vi.fn()
    const { container } = render(
      <div onMouseDown={parentMouseDown}>
        <SettingsPanel onClose={vi.fn()} />
      </div>
    )
    const overlay = container.querySelector('[data-settings-overlay]') as HTMLElement
    expect(overlay).not.toBeNull()
    fireEvent.mouseDown(overlay)
    expect(parentMouseDown).not.toHaveBeenCalled()
  })

  it('overlay 与 content 都阻断 pointerdown，触控拖动不冒泡', () => {
    const parentPointerDown = vi.fn()
    const { container } = render(
      <div onPointerDown={parentPointerDown}>
        <SettingsPanel onClose={vi.fn()} />
      </div>
    )
    const overlay = container.querySelector('[data-settings-overlay]') as HTMLElement
    const content = container.querySelector('[data-settings-scroll]') as HTMLElement
    expect(content).not.toBeNull()
    fireEvent.pointerDown(overlay)
    fireEvent.pointerDown(content)
    expect(parentPointerDown).not.toHaveBeenCalled()
  })

  it('设置面板自身三层节点均不带 data-tauri-drag-region', () => {
    const { container } = render(<SettingsPanel onClose={vi.fn()} />)
    expect(container.querySelector('[data-tauri-drag-region]')).toBeNull()
  })

  it('CSS 保留 height:80vh / min-height:0，并设置 pan-y 与 contain', () => {
    const css = readSrc('src/renderer/components/settings/SettingsPanel.css')
    expect(css).toMatch(/\.settings-panel\s*\{[^}]*height:\s*80vh/s)
    expect(css).toMatch(/\.settings-content\s*\{[^}]*min-height:\s*0/s)
    expect(css).toMatch(/\.settings-content\s*\{[^}]*touch-action:\s*pan-y/s)
    expect(css).toMatch(/\.settings-content\s*\{[^}]*overscroll-behavior:\s*contain/s)
  })

  it('TSX 的 overlay 绑定 onMouseDown/onPointerDown 且排除 drag-region', () => {
    const tsx = readSrc('src/renderer/components/settings/SettingsPanel.tsx')
    expect(tsx).toContain('onMouseDown={stopDrag}')
    expect(tsx).toContain('onPointerDown={stopDrag}')
    expect(tsx).toContain("closest?.('[data-tauri-drag-region]')")
  })
})
