// 交付前审计回归：快速连发不得穿透 isLoading 闭包检查。
// 原实现 `if (!content.trim() || isLoading) return` 用的是渲染闭包里的旧值，
// 同一帧内两次调用 sendMessage 时 isLoading 都是 false，会发出两条消息并让
// assistantIdRef 指向后一条，前一条流的 chunk 全部串到后一条。

import { describe, expect, it, vi, beforeEach } from 'vitest'
import { useChat, invalidateCharacterConfigCache } from '../hooks/useChat'
import { useChatStore } from '../stores/chatStore'
import { useChatSessionStore } from '../stores/chatSessionStore'
import { renderHook } from '@testing-library/react'

const invoke = vi.fn()
beforeEach(() => {
  invoke.mockReset()
  // 角色配置有 5 秒进程内缓存，测试之间必须清掉，否则会读到上一个用例的模型/人设
  invalidateCharacterConfigCache()
  invoke.mockImplementation(async (channel: string) => {
    if (channel === 'character:list') return []
    if (channel === 'chat:send') return { success: true, data: { content: 'ok', model: 'test' } }
    return null
  })
  window.electronAPI = {
    invoke, send: vi.fn(), on: vi.fn(), off: vi.fn(),
    minimize: vi.fn(), maximize: vi.fn(), close: vi.fn()
  }
  useChatStore.setState({
    messagesByCharacter: {}, messages: [], currentCharacterId: 'c1', isLoading: false
  })
  useChatSessionStore.setState({ currentSession: null })
})

describe('发送并发锁', () => {
  it('同一帧连续两次 sendMessage 只发出一条', async () => {
    const { result } = renderHook(() => useChat())
    // 不 await 第一次，模拟用户快速点击两次
    const p1 = result.current.sendMessage('第一条')
    const p2 = result.current.sendMessage('第二条')
    await Promise.all([p1, p2])

    const invokeCalls = invoke.mock.calls.filter((c) => c[0] === 'chat:send')
    expect(invokeCalls).toHaveLength(1)
    expect(invokeCalls[0][1].content).toBe('第一条')
  })

  it('store 的 isLoading 为 true 时新渲染的 hook 也拒绝发送', async () => {
    useChatStore.setState({ isLoading: true })
    const { result } = renderHook(() => useChat())
    await result.current.sendMessage('被拒绝')
    const calls = invoke.mock.calls.filter((c) => c[0] === 'chat:send')
    expect(calls).toHaveLength(0)
  })

  it('session.id 与 currentCharacterId 不同时，模型与人设取自同一角色', async () => {
    // 后端角色列表：session 角色用 model-session / persona-session，
    // currentCharacterId 角色用 model-store / persona-store
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'character:list') return [
        { id: 'c1', provider: 'openai', model: 'model-store', persona: 'persona-store' },
        { id: 'session-1', provider: 'deepseek', model: 'model-session', persona: 'persona-session' }
      ]
      if (channel === 'chat:send') return { success: true, data: { content: 'ok', model: '' } }
      return null
    })
    useChatStore.setState({ currentCharacterId: 'c1' })
    useChatSessionStore.setState({
      currentSession: { id: 'session-1', name: 'S', avatar: '🌸', online: true }
    })
    const { result } = renderHook(() => useChat())
    await result.current.sendMessage('你好')
    const call = invoke.mock.calls.find((c) => c[0] === 'chat:send')
    expect(call).toBeDefined()
    expect(call![1].model).toBe('model-session')
    // persona 由该角色的人设 + 系统附加的红包/转账标记说明组成，人设来源必须是 session 角色
    expect(call![1].persona).toContain('persona-session')
  })
})
