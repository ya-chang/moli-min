// src/renderer/__tests__/render-window.test.tsx
// 2026-12-12：运行内存优化——长会话一次只渲染最近 200 条，
// 「加载更早」按需补 200 条；搜索跳转旧消息自动扩窗。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ChatWindow } from '../components/layout/ChatWindow'
import { useChatStore, type Message } from '../stores/chatStore'
import { useChatSessionStore } from '../stores/chatSessionStore'

const invoke = vi.fn()

const makeMessages = (count: number): Message[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `m${i + 1}`,
    characterId: 'c1',
    role: (i % 2 === 0 ? 'user' : 'assistant') as Message['role'],
    content: `消息内容 ${i + 1}`,
    type: 'text' as const,
    timestamp: 1_700_000_000_000 + i,
    status: 'sent' as const
  }))

beforeEach(() => {
  vi.clearAllMocks()
  invoke.mockResolvedValue(null)
  window.electronAPI = {
    invoke,
    send: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    minimize: vi.fn(),
    maximize: vi.fn(),
    close: vi.fn()
  }
  Element.prototype.scrollIntoView = vi.fn()
  useChatSessionStore.setState({
    currentSession: { id: 'c1', name: '小薇', avatar: '🌸', online: true }
  })
  useChatStore.setState({ messages: [], messagesByCharacter: {}, currentCharacterId: 'c1', isLoading: false })
})

describe('长会话渲染窗口（内存优化）', () => {
  it('500 条只渲染最近 200 条，「加载更早」逐段补满', () => {
    useChatStore.setState({ messages: makeMessages(500) })
    const { container } = render(<ChatWindow />)
    expect(container.querySelectorAll('.message-row').length).toBe(200)

    const loadBtn = screen.getByText(/加载更早的 200 条消息/)
    fireEvent.click(loadBtn)
    expect(container.querySelectorAll('.message-row').length).toBe(400)

    fireEvent.click(screen.getByText(/加载更早的 100 条消息/))
    expect(container.querySelectorAll('.message-row').length).toBe(500)
    expect(screen.queryByText(/加载更早的/)).toBeNull()
  })

  it('200 条以内不出现「加载更早」，渲染全量（旧口径不变）', () => {
    useChatStore.setState({ messages: makeMessages(30) })
    const { container } = render(<ChatWindow />)
    expect(container.querySelectorAll('.message-row').length).toBe(30)
    expect(screen.queryByText(/加载更早的/)).toBeNull()
  })

  it('切角色重置渲染窗口', () => {
    useChatStore.setState({ messages: makeMessages(500) })
    const { container, rerender } = render(<ChatWindow />)
    fireEvent.click(screen.getByText(/加载更早的 200 条消息/))
    expect(container.querySelectorAll('.message-row').length).toBe(400)

    useChatSessionStore.setState({
      currentSession: { id: 'c2', name: '阿泽', avatar: '🤖', online: true }
    })
    rerender(<ChatWindow />)
    expect(container.querySelectorAll('.message-row').length).toBe(200)
  })
})
