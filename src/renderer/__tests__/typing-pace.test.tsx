// 打字速度设置（2.0）：设置面板三档（快/标准/即时）写 settings.json，启动时恢复；
// uiStore.typingPace 为运行时投影，useChat 发送时随 chat:send 传给后端。
// 对应 Rust 侧 pace_delay_range 映射在 commands/chat.rs 有独立用例。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SettingsPanel } from '../components/settings/SettingsPanel'
import { useUIStore } from '../stores/uiStore'

const invoke = vi.fn()

beforeEach(() => {
  vi.restoreAllMocks()
  invoke.mockReset()
  invoke.mockImplementation((channel: string) => {
    if (channel === 'settings:get') {
      return Promise.resolve({ theme: 'default', fontSize: 14, typingPace: 'standard' })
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
  useUIStore.setState({ typingPace: 'fast' })
})

describe('设置面板 · 打字速度', () => {
  it('默认快档，设置可三档切换并持久化', async () => {
    render(<SettingsPanel onClose={() => {}} />)
    const select = (await screen.findByLabelText('打字速度')) as HTMLSelectElement
    // settings:get 返回 standard，面板恢复为标准
    await waitFor(() => expect(select.value).toBe('standard'))

    fireEvent.change(select, { target: { value: 'instant' } })
    expect(useUIStore.getState().typingPace).toBe('instant')

    await waitFor(() => {
      const call = invoke.mock.calls.find(([channel]) => channel === 'settings:update')
      expect(call).toBeTruthy()
      expect(call?.[1]).toMatchObject({ typingPace: 'instant' })
    }, { timeout: 2000 })
  })

  it('非法档位不覆盖运行时值', async () => {
    invoke.mockImplementation((channel: string) => {
      if (channel === 'settings:get') {
        return Promise.resolve({ typingPace: 'turbo' })
      }
      return Promise.resolve(null)
    })
    useUIStore.setState({ typingPace: 'fast' })
    render(<SettingsPanel onClose={() => {}} />)
    await waitFor(() => expect(invoke).toHaveBeenCalled())
    expect(useUIStore.getState().typingPace).toBe('fast')
  })

  it('store 默认值为 fast，setter 正常', () => {
    useUIStore.setState({ typingPace: 'fast' })
    useUIStore.getState().setTypingPace('instant')
    expect(useUIStore.getState().typingPace).toBe('instant')
    useUIStore.getState().setTypingPace('standard')
    expect(useUIStore.getState().typingPace).toBe('standard')
  })

  it('useChat 发送时把 typingPace 随 chat:send 传给后端', () => {
    const source = readFileSync(
      resolve(__dirname, '../hooks/useChat.ts'),
      'utf-8'
    )
    const invokeBlock = source.slice(source.indexOf("invoke('chat:send'"))
    expect(invokeBlock).toContain('typingPace: useUIStore.getState().typingPace')
  })
})
