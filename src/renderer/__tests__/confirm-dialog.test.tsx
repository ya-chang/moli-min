// 回归测试（2026-12-12）：卸载/删除类操作的确认框。
// 根因：window.confirm 在本应用 webview 返回值恒为 true，点「取消」仍会执行
// 卸载/删除；改为应用内确认框后，必须「确定」才执行、「取消」中止。

import { describe, expect, it, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ConfirmHost } from '../components/ui/ConfirmHost'
import { confirmAction, useConfirmStore } from '../stores/confirmStore'

beforeEach(() => {
  useConfirmStore.setState({ pending: null })
})

describe('应用内确认框', () => {
  it('取消返回 false、确定返回 true', async () => {
    render(<ConfirmHost />)
    const first = confirmAction('真的卸载吗？', { danger: true })
    await waitFor(() => expect(screen.getByText('真的卸载吗？')).toBeTruthy())
    fireEvent.click(screen.getByText('取消'))
    await expect(first).resolves.toBe(false)

    const second = confirmAction('再来一次？')
    await waitFor(() => expect(screen.getByText('再来一次？')).toBeTruthy())
    fireEvent.click(screen.getByText('确定'))
    await expect(second).resolves.toBe(true)
  })

  it('Esc 与点遮罩等于取消', async () => {
    render(<ConfirmHost />)
    const byEsc = confirmAction('Esc 测试')
    await waitFor(() => expect(screen.getByText('Esc 测试')).toBeTruthy())
    fireEvent.keyDown(document, { key: 'Escape' })
    await expect(byEsc).resolves.toBe(false)

    const byOverlay = confirmAction('遮罩测试')
    await waitFor(() => expect(screen.getByText('遮罩测试')).toBeTruthy())
    const overlay = document.querySelector('.confirm-host__overlay')
    expect(overlay).toBeTruthy()
    fireEvent.mouseDown(overlay as Element)
    await expect(byOverlay).resolves.toBe(false)
  })

  it('新确认框顶掉旧的：旧请求按取消结掉，不悬挂', async () => {
    const oldAsk = confirmAction('旧问题')
    const newAsk = confirmAction('新问题')
    await expect(oldAsk).resolves.toBe(false)
    useConfirmStore.getState().answer(true)
    await expect(newAsk).resolves.toBe(true)
  })
})
