// 联系人详情切换竞态回归：先发的请求后返回时不能把详情刷成上一个人。

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { ContactDetail } from '../components/contacts/ContactDetail'
import { useContactStore } from '../stores/contactStore'
import { useChatListStore } from '../stores/chatListStore'

const characterA = { id: 'char-a', name: '小甲', avatar: '🌸', provider: 'deepseek', model: 'deepseek-chat' }
const characterB = { id: 'char-b', name: '小乙', avatar: '🌼', provider: 'deepseek', model: 'deepseek-chat' }

beforeEach(() => {
  useContactStore.setState({ selectedContactId: 'char-a' })
  useChatListStore.setState({
    sessions: [
      { id: 'char-a', name: '小甲', avatar: '🌸', lastMessage: '', time: '', unread: 0, online: true, pinned: false, avatarVersion: 0 },
      { id: 'char-b', name: '小乙', avatar: '🌼', lastMessage: '', time: '', unread: 0, online: true, pinned: false, avatarVersion: 0 }
    ]
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ContactDetail 请求竞态', () => {
  it('先发请求后返回时不覆盖当前联系人', async () => {
    let releaseFirst: ((value: unknown) => void) | null = null
    const firstCall = new Promise<unknown>((resolve) => {
      releaseFirst = resolve
    })
    let listCalls = 0

    window.electronAPI = {
      invoke: vi.fn((channel: string) => {
        if (channel === 'character:list') {
          listCalls += 1
          if (listCalls === 1) return firstCall
          return Promise.resolve([characterA, characterB])
        }
        return Promise.resolve(null)
      }),
      send: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
      minimize: vi.fn(),
      maximize: vi.fn(),
      close: vi.fn()
    }

    render(<ContactDetail />)

    // 切到第二个联系人，等它加载完成
    useContactStore.setState({ selectedContactId: 'char-b' })
    await waitFor(() => expect(screen.getByText('小乙')).toBeTruthy())

    // 第一个联系人的响应此时才回来，必须被丢弃
    releaseFirst!([characterA])
    await waitFor(() => expect(screen.getByText('小乙')).toBeTruthy())
    expect(screen.queryByText('小甲')).toBeNull()
  })
})
