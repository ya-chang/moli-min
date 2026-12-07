// Zustand store 单测：视图切换、联系人选中态、会话增删与未读数。

import { beforeEach, describe, expect, it } from 'vitest'
import { useUIStore, type ViewType } from '../stores/uiStore'
import { useContactStore } from '../stores/contactStore'
import { useChatListStore, type Session } from '../stores/chatListStore'

function session(id: string, overrides: Partial<Session> = {}): Session {
  return {
    id,
    name: id,
    avatar: '🌸',
    lastMessage: '',
    time: '10:00',
    unread: 0,
    online: false,
    pinned: false,
    avatarVersion: 0,
    ...overrides
  }
}

beforeEach(() => {
  useUIStore.setState({ currentView: 'chat' })
  useContactStore.setState({ selectedContactId: null })
  useChatListStore.setState({ sessions: [] })
})

describe('uiStore', () => {
  it('默认视图为 chat，切换后状态立即更新', () => {
    expect(useUIStore.getState().currentView).toBe('chat')
    const views: ViewType[] = ['contacts', 'characters', 'moments', 'music', 'chat']
    for (const view of views) {
      useUIStore.getState().setView(view)
      expect(useUIStore.getState().currentView).toBe(view)
    }
  })
})

describe('contactStore', () => {
  it('选中态可设置、可清空', () => {
    expect(useContactStore.getState().selectedContactId).toBeNull()
    useContactStore.getState().setSelectedContactId('c1')
    expect(useContactStore.getState().selectedContactId).toBe('c1')
    useContactStore.getState().setSelectedContactId(null)
    expect(useContactStore.getState().selectedContactId).toBeNull()
  })
})

describe('chatListStore', () => {
  it('新增会话去重且新会话置顶', () => {
    const store = useChatListStore.getState()
    store.addSession(session('old'))
    store.addSession(session('new'))
    store.addSession(session('new', { name: '重名不应覆盖' }))
    const sessions = useChatListStore.getState().sessions
    expect(sessions).toHaveLength(2)
    expect(sessions[0].id).toBe('new')
    expect(sessions[0].name).toBe('new')
  })

  it('删除会话后未读数随之重算，不留悬空引用', () => {
    const store = useChatListStore.getState()
    store.addSession(session('a', { unread: 2 }))
    store.addSession(session('b', { unread: 3 }))
    expect(store.getTotalUnread()).toBe(5)

    // 当前产品未暴露 deleteSession action；通过 zustand setState 验证删除后的派生状态。
    useChatListStore.setState((state) => ({
      sessions: state.sessions.filter((item) => item.id !== 'a')
    }))
    expect(useChatListStore.getState().sessions.map((item) => item.id)).toEqual(['b'])
    expect(useChatListStore.getState().getTotalUnread()).toBe(3)
  })

  it('消息、未读与头像版本号更新只作用于目标会话', () => {
    const store = useChatListStore.getState()
    store.addSession(session('a'))
    store.addSession(session('b'))
    store.updateLastMessage('a', '你好')
    store.addUnread('a')
    store.bumpAvatarVersion('a')
    store.markRead('a')

    const sessions = useChatListStore.getState().sessions
    const a = sessions.find((item) => item.id === 'a')!
    const b = sessions.find((item) => item.id === 'b')!
    expect(a.lastMessage).toBe('你好')
    expect(a.time).toMatch(/^\d{2}:\d{2}$/)
    expect(a.unread).toBe(0)
    expect(a.avatarVersion).toBe(1)
    expect(b.lastMessage).toBe('')
    expect(b.unread).toBe(0)
    expect(b.avatarVersion).toBe(0)
  })
})
