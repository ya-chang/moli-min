// src/renderer/__tests__/context-compress-ui.test.tsx
// 2026-12-12：输入栏「压缩上下文」按钮与达到窗口上限自动压缩的 UI 回归测试。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { InputArea } from '../components/chat/InputArea'
import { useChatStore, type Message } from '../stores/chatStore'
import { loadCompressed, clearCompressed, KEEP_RECENT } from '../lib/contextCompress'
import { contextWindowFor } from '../lib/tokenUsage'

const invoke = vi.fn()
// 模拟后端 kv：kv:set 之后 kv:get 要能读到（否则缓存会被空值覆盖，测试出现竞态）
const kvStore = new Map<string, unknown>()

const makeMessages = (count: number, content = '这是一段普通聊天内容'): Message[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `m${i + 1}`,
    characterId: 'char-a',
    role: (i % 2 === 0 ? 'user' : 'assistant') as Message['role'],
    content: `${content} ${i + 1}`,
    type: 'text' as const,
    timestamp: Date.now(),
    status: 'sent' as const
  }))

beforeEach(() => {
  vi.clearAllMocks()
  kvStore.clear()
  invoke.mockImplementation(async (channel: string, ...args: unknown[]) => {
    if (channel === 'kv:get') return kvStore.get(args[0] as string) ?? null
    if (channel === 'kv:set') {
      const [key, value] = args as [string, unknown]
      if (value === null || value === undefined) kvStore.delete(key)
      else kvStore.set(key, value)
      return null
    }
    return null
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
  useChatStore.setState({ messages: [], messagesByCharacter: {}, isLoading: false })
  clearCompressed('char-a')
})

describe('输入栏上下文压缩', () => {
  it('30 条消息时按钮可用；点击后归档最早 10 条并出现「已压缩」标记', async () => {
    useChatStore.setState({ messages: makeMessages(30) })
    render(<InputArea characterId="char-a" />)

    const button = screen.getByLabelText('压缩上下文') as HTMLButtonElement
    expect(button.disabled).toBe(false)

    fireEvent.click(button)
    await waitFor(() => expect(screen.getByText('已压缩')).toBeTruthy())

    const saved = loadCompressed('char-a')
    expect(saved?.removedCount).toBe(30 - KEEP_RECENT)
    expect(saved?.upToId).toBe('m10')

    // 压完只剩保留段，按钮置灰
    expect((screen.getByLabelText('压缩上下文') as HTMLButtonElement).disabled).toBe(true)
  })

  it('消息不足保留段时按钮置灰、不产生压缩状态', () => {
    useChatStore.setState({ messages: makeMessages(15) })
    render(<InputArea characterId="char-a" />)
    const button = screen.getByLabelText('压缩上下文') as HTMLButtonElement
    expect(button.disabled).toBe(true)
    fireEvent.click(button)
    expect(loadCompressed('char-a')).toBeNull()
    expect(screen.queryByText('已压缩')).toBeNull()
  })

  it('占用达到所选窗口上限时自动压缩（无需手动点击）', async () => {
    // 按默认窗口上限反推：构造超出上限的长消息
    const limit = contextWindowFor('', '')
    const perMessage = Math.ceil(limit / 25) + 200
    useChatStore.setState({
      messages: makeMessages(30, '压'.repeat(perMessage))
    })
    render(<InputArea characterId="char-a" />)

    await waitFor(() => expect(loadCompressed('char-a')).not.toBeNull(), { timeout: 3000 })
    expect(loadCompressed('char-a')?.removedCount).toBe(10)
    expect(screen.getByText('已压缩')).toBeTruthy()
  })

  it('未压缩时胶囊显示全量占用（旧口径不变）', () => {
    useChatStore.setState({ messages: makeMessages(10) })
    render(<InputArea characterId="char-a" />)
    // 10 条短消息占用远低于窗口，百分比小但文本含“上下文”
    expect(screen.getByTitle(/当前对话约/).textContent).toContain('上下文')
    expect(screen.queryByText('已压缩')).toBeNull()
  })
})
