// 第三轮审计回归：错误文案要说人话、删角色前未落盘的消息不能写回。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useChat, invalidateCharacterConfigCache } from '../hooks/useChat'
import { useChatStore } from '../stores/chatStore'
import { useChatSessionStore } from '../stores/chatSessionStore'

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }))

function installBridge(): void {
  Object.assign(window, {
    electronAPI: {
      invoke: mocks.invoke,
      on: vi.fn(),
      off: vi.fn(),
      minimize: vi.fn(),
      maximize: vi.fn(),
      close: vi.fn()
    }
  })
}

beforeEach(() => {
  invalidateCharacterConfigCache()
  mocks.invoke.mockReset()
  mocks.invoke.mockImplementation(async (channel: string) => {
    if (channel === 'character:list') {
      return [{ id: 'a', provider: 'deepseek', model: 'deepseek-chat', persona: 'p' }]
    }
    if (channel === 'chat:send') {
      return { success: false, error: '402 {"error":{"message":"Insufficient Balance"}}' }
    }
    return { success: true }
  })
  installBridge()
  useChatStore.setState({
    messagesByCharacter: { a: [] },
    messages: [],
    currentCharacterId: 'a',
    isLoading: false
  })
  useChatSessionStore.setState({ currentSession: null })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('发送错误文案', () => {
  it('402 / 余额不足要提示充值，而不是吐原始 JSON', async () => {
    const { result } = renderHook(() => useChat())
    await act(async () => {
      await result.current.sendMessage('你好')
    })
    const messages = useChatStore.getState().messagesByCharacter.a
    const error = messages.find((m) => m.status === 'error')
    expect(error).toBeDefined()
    expect(error!.content).toContain('余额不足')
    expect(error!.content).not.toContain('{')
  })
})

describe('删除角色的延迟保存', () => {
  it('清空角色消息后，500ms 的待写队列不能再把旧消息写回磁盘', () => {
    vi.useFakeTimers()
    useChatStore.getState().addMessage({ role: 'user', content: '旧消息', type: 'text', characterId: 'gone' })
    // 此刻 debouncedSave 里压着这个角色的旧数组
    useChatStore.getState().clearCharacterMessages('gone')
    vi.advanceTimersByTime(800)

    const historyCalls = mocks.invoke.mock.calls
      .filter((call) => call[0] === 'chat:history' && call[1]?.characterId === 'gone')
      .map((call) => call[1].messages as unknown[])
    expect(historyCalls.length).toBeGreaterThan(0)
    expect(historyCalls[historyCalls.length - 1]).toHaveLength(0)
  })
})
