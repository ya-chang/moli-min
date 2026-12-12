// 右上角窗口控制按钮（2026-12-12）：我的角色 / 朋友圈 页补最小化/最大化/关闭。

import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { WindowControls } from '../components/layout/WindowControls'

beforeEach(() => {
  window.electronAPI = {
    invoke: vi.fn(),
    send: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    minimize: vi.fn(),
    maximize: vi.fn(),
    close: vi.fn()
  } as unknown as typeof window.electronAPI
})

describe('WindowControls', () => {
  it('渲染最小化/最大化/关闭三个按钮并调用窗口接口', () => {
    render(<WindowControls />)
    fireEvent.click(screen.getByLabelText('最小化'))
    fireEvent.click(screen.getByLabelText('最大化'))
    fireEvent.click(screen.getByLabelText('关闭窗口'))
    expect(window.electronAPI!.minimize).toHaveBeenCalledTimes(1)
    expect(window.electronAPI!.maximize).toHaveBeenCalledTimes(1)
    expect(window.electronAPI!.close).toHaveBeenCalledTimes(1)
  })

  it('鼠标按下不冒泡给拖拽区（stopDrag）', () => {
    const onParentMouseDown = vi.fn()
    render(
      <div onMouseDown={onParentMouseDown}>
        <WindowControls />
      </div>
    )
    fireEvent.mouseDown(screen.getByLabelText('最小化'))
    fireEvent.mouseDown(screen.getByLabelText('最大化'))
    fireEvent.mouseDown(screen.getByLabelText('关闭窗口'))
    expect(onParentMouseDown).not.toHaveBeenCalled()
  })
})
