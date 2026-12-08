// 前端审计回归：流式去重不能吞掉正常语气词；用户资料写盘要合并防抖。

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deduplicateText } from '../hooks/useChat'
import { useUserStore, flushProfileSave } from '../stores/userStore'

describe('deduplicateText', () => {
  it('保留同一个字重复的语气词', () => {
    expect(deduplicateText('哈哈哈哈')).toBe('哈哈哈哈')
    expect(deduplicateText('嗯嗯嗯嗯')).toBe('嗯嗯嗯嗯')
    expect(deduplicateText('今天好开心哈哈哈哈哈')).toBe('今天好开心哈哈哈哈哈')
  })

  it('仍然折叠真正的整段复读', () => {
    expect(deduplicateText('今天天气不错今天天气不错')).toBe('今天天气不错')
    expect(deduplicateText('好的好的')).toBe('好的')
    expect(deduplicateText('我想你了 我想你了')).toBe('我想你了')
  })

  it('短文本和正常文本原样返回', () => {
    expect(deduplicateText('在吗')).toBe('在吗')
    expect(deduplicateText('我今天去看了海，风很大')).toBe('我今天去看了海，风很大')
  })
})

describe('userStore 资料写盘', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    flushProfileSave()
    vi.clearAllMocks()
    window.electronAPI = {
      invoke: vi.fn(async () => null),
      send: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
      minimize: vi.fn(),
      maximize: vi.fn(),
      close: vi.fn()
    }
    useUserStore.setState({ avatar: '👤', name: '' })
  })

  afterEach(() => {
    flushProfileSave()
    vi.useRealTimers()
  })

  it('连续输入只写一次，且带最后一次的值', () => {
    const invoke = window.electronAPI!.invoke as ReturnType<typeof vi.fn>
    useUserStore.getState().setName('小')
    useUserStore.getState().setName('小明')
    useUserStore.getState().setName('小明同学')

    expect(invoke).not.toHaveBeenCalled()
    vi.advanceTimersByTime(400)
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke).toHaveBeenCalledWith('user:saveProfile', { name: '小明同学' })
  })

  it('头像与昵称合并成一次补丁写入，不互相覆盖', () => {
    const invoke = window.electronAPI!.invoke as ReturnType<typeof vi.fn>
    useUserStore.getState().setAvatar('data:image/png;base64,AAA')
    useUserStore.getState().setName('小明')
    vi.advanceTimersByTime(400)

    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke).toHaveBeenCalledWith('user:saveProfile', {
      avatar: 'data:image/png;base64,AAA',
      name: '小明'
    })
  })

  it('flushProfileSave 可立即落盘（退出前调用）', () => {
    const invoke = window.electronAPI!.invoke as ReturnType<typeof vi.fn>
    useUserStore.getState().setName('要走的人')
    flushProfileSave()
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke).toHaveBeenCalledWith('user:saveProfile', { name: '要走的人' })
    // 定时器已清掉，不会再写第二次
    vi.advanceTimersByTime(1000)
    expect(invoke).toHaveBeenCalledTimes(1)
  })
})
