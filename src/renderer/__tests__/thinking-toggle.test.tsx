// 思考过程开关（1.7.0）：设置面板「显示思考过程」开关写 settings.json，启动时恢复

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SettingsPanel } from '../components/settings/SettingsPanel'
import { useUIStore } from '../stores/uiStore'

const invoke = vi.fn()

beforeEach(() => {
  vi.restoreAllMocks()
  invoke.mockReset()
  invoke.mockImplementation((channel: string) => {
    if (channel === 'settings:get') {
      return Promise.resolve({ theme: 'default', fontSize: 14, showThinking: true })
    }
    return Promise.resolve(null)
  })
  window.electronAPI = {
    invoke,
    send: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    minimize: vi.fn(),
    maximize: vi.fn(),
    close: vi.fn()
  }
  useUIStore.setState({ showThinking: true })
})

describe('设置面板 · 显示思考过程开关', () => {
  it('面板里有开关且反映当前状态，切换后写入 settings:update', async () => {
    render(<SettingsPanel onClose={() => {}} />)
    const toggle = await screen.findByLabelText('显示思考过程')
    await waitFor(() => expect((toggle as HTMLInputElement).checked).toBe(true))

    fireEvent.click(toggle)
    expect(useUIStore.getState().showThinking).toBe(false)

    await waitFor(() => {
      const call = invoke.mock.calls.find(([channel]) => channel === 'settings:update')
      expect(call).toBeTruthy()
      expect(call?.[1]).toMatchObject({ showThinking: false })
    }, { timeout: 2000 })
  })
})
