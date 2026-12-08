// 独立审计回归：跨角色延迟保存丢数据、流式 chunk 在切角色后写错消息。
// 这两条在修复前必须 FAIL，修复后必须 PASS。

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useChatStore, type Message } from '../stores/chatStore'
import { useChat, invalidateCharacterConfigCache } from '../hooks/useChat'

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  on: vi.fn(),
  off: vi.fn()
}))

const chunkHandlers: Record<string, (...args: unknown[]) => void> = {}

beforeEach(() => {
  vi.useFakeTimers()
  // 角色配置缓存是模块级的，不清会把上一个用例的 list 带进来
  invalidateCharacterConfigCache()
  mocks.invoke.mockReset()
  mocks.invoke.mockImplementation(async (channel: string) => {
    if (channel === 'character:list') return []
    if (channel === 'chat:send') return { success: true, data: { content: '完成', model: 'test' } }
    return { success: true }
  })
  mocks.on.mockImplementation((channel: string, handler: (...args: unknown[]) => void) => {
    chunkHandlers[channel] = handler
    return () => {}
  })
  Object.assign(window, { electronAPI: { invoke: mocks.invoke, on: mocks.on, off: mocks.off } })
  useChatStore.setState({
    messagesByCharacter: { a: [], b: [] },
    messages: [],
    currentCharacterId: 'a',
    isLoading: false
  })
})

afterEach(() => {
  vi.useRealTimers()
})

const historyCalls = (): Array<{ characterId: string; messages: Message[] }> =>
  mocks.invoke.mock.calls
    .filter((call) => call[0] === 'chat:history')
    .map((call) => call[1] as { characterId: string; messages: Message[] })

describe('跨角色持久化回归', () => {
  it('500ms 内切角色并给两个角色各发一条消息，两个角色的历史都要落盘', () => {
    useChatStore.getState().addMessage({ role: 'user', content: 'A消息', type: 'text' })
    useChatStore.getState().setCurrentCharacter('b')
    useChatStore.getState().addMessage({ role: 'user', content: 'B消息', type: 'text' })

    vi.advanceTimersByTime(600)

    const calls = historyCalls()
    expect(calls.some((c) => c.characterId === 'a' && c.messages.some((m) => m.content === 'A消息'))).toBe(true)
    expect(calls.some((c) => c.characterId === 'b' && c.messages.some((m) => m.content === 'B消息'))).toBe(true)
  })

  it('切角色后收到上一条角色的流式 chunk，仍写回原角色而非当前角色', () => {
    const assistant: Message = {
      id: 'msg_stream_1',
      characterId: 'a',
      role: 'assistant',
      content: '旧',
      type: 'text',
      timestamp: 1,
      status: 'sending'
    }
    useChatStore.setState({
      messagesByCharacter: { a: [assistant], b: [] },
      messages: [],
      currentCharacterId: 'b'
    })

    useChatStore.getState().updateMessage('msg_stream_1', { content: '新', status: 'sent' })

    expect(useChatStore.getState().messagesByCharacter.a[0].content).toBe('新')
    expect(useChatStore.getState().messagesByCharacter.a[0].status).toBe('sent')
    expect(useChatStore.getState().messagesByCharacter.b).toHaveLength(0)
  })

  it('useChat 在流式输出期间切角色，chunk 仍落到发起消息的 assistant 消息上', async () => {
    useChatStore.setState({
      messagesByCharacter: { a: [], b: [] },
      messages: [],
      currentCharacterId: 'a'
    })
    // 模拟 chat:send 仍在等待模型时用户切到角色 b，随后才收到流式 chunk。
    mocks.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'character:list') return []
      if (channel === 'chat:send') {
        useChatStore.setState({ currentCharacterId: 'b', messages: [] })
        chunkHandlers['chat:chunk']?.({
          chunkId: 'chunk_audit_1',
          content: '流式内容',
          index: 0,
          total: 1,
          isLast: true
        })
        return { success: true, data: { content: '完成', model: 'test' } }
      }
      return { success: true }
    })

    const { result, unmount } = renderHook(() => useChat())
    await act(async () => {
      await result.current.sendMessage('你好')
    })

    const beforeSwitch = useChatStore.getState().messagesByCharacter.a
    const assistantMsg = beforeSwitch.find((m) => m.role === 'assistant')!
    expect(assistantMsg).toBeDefined()

    const afterSwitch = useChatStore.getState()
    expect(afterSwitch.messagesByCharacter.a.find((m) => m.id === assistantMsg.id)?.content).toBe('流式内容')
    expect(afterSwitch.messagesByCharacter.b).toHaveLength(0)
    unmount()
  })

  it('角色配置读取失败时记录警告并提示用户，不再静默用默认 key 发请求', async () => {
    mocks.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'character:list') throw new Error('ipc down')
      return { success: true }
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    useChatStore.setState({
      messagesByCharacter: { a: [], b: [] },
      messages: [],
      currentCharacterId: 'a'
    })

    const { result, unmount } = renderHook(() => useChat())
    await act(async () => {
      await result.current.sendMessage('你好')
    })

    expect(mocks.invoke.mock.calls.some((call) => call[0] === 'chat:send')).toBe(false)
    expect(warn).toHaveBeenCalledWith('[chat] character:list failed:', expect.any(Error))
    expect(useChatStore.getState().messagesByCharacter.a.some(
      (m) => m.status === 'error' && m.content.includes('角色配置读取失败')
    )).toBe(true)
    warn.mockRestore()
    unmount()
  })
})
