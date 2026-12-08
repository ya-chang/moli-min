// src/renderer/stores/chatListStore.ts
// 聊天列表状态 — 防止组件重挂载时数据重置 + 实时更新 lastMessage + 头像变更通知

import { create } from 'zustand'

export interface Session {
  id: string
  name: string
  avatar: string
  lastMessage: string
  time: string
  unread: number
  online: boolean
  pinned: boolean
  avatarVersion: number
}

interface ChatListState {
  sessions: Session[]
  addSession: (session: Session) => void
  markRead: (id: string) => void
  updateLastMessage: (id: string, message: string) => void
  /** 首次载入历史时用：直接给出「最后一条消息 + 时间」，不把时间改写成 now() */
  primeSession: (id: string, lastMessage: string, time: string) => void
  /** 与后端角色列表对齐：保留已有会话状态，补新角色，删已不存在的角色 */
  syncWithCharacters: (characters: Array<{ id: string; name: string; avatar?: string }>) => void
  /** 角色详情改名后同步列表，否则列表和聊天窗口会停在旧名字 */
  updateSessionInfo: (id: string, patch: { name?: string; avatar?: string }) => void
  removeSession: (id: string) => void
  addUnread: (id: string) => void
  getTotalUnread: () => number
  bumpAvatarVersion: (id: string) => void
}

export const useChatListStore = create<ChatListState>((set, get) => ({
  sessions: [],

  addSession: (session: Session) => {
    const exists = get().sessions.some((s) => s.id === session.id)
    if (!exists) {
      set((state) => ({
        sessions: [{ ...session, avatarVersion: 0 }, ...state.sessions]
      }))
    }
  },

  markRead: (id: string) => {
    set((state) => ({
      sessions: state.sessions.map((s) =>
        s.id === id ? { ...s, unread: 0 } : s
      )
    }))
  },

  updateLastMessage: (id: string, message: string) => {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`
    set((state) => ({
      sessions: state.sessions.map((s) =>
        s.id === id ? { ...s, lastMessage: message, time } : s
      )
    }))
  },

  primeSession: (id: string, lastMessage: string, time: string) => {
    set((state) => ({
      sessions: state.sessions.map((s) =>
        s.id === id ? { ...s, lastMessage, time } : s
      )
    }))
  },

  syncWithCharacters: (characters) => {
    const known = new Set(characters.map((item) => item.id))
    set((state) => {
      const kept = state.sessions.filter((session) => known.has(session.id))
      // 后端按创建时间升序返回，这里补进来的会话置顶，最终是「最新创建的排最前」
      const added = characters
        .filter((character) => !state.sessions.some((session) => session.id === character.id))
        .map((character) => ({
          id: character.id,
          name: character.name,
          avatar: character.avatar || '🌸',
          lastMessage: '开始聊天吧~',
          time: '',
          unread: 0,
          online: true,
          pinned: false,
          avatarVersion: 0
        }))
      return { sessions: [...added.reverse(), ...kept] }
    })
  },

  removeSession: (id: string) => {
    set((state) => ({ sessions: state.sessions.filter((session) => session.id !== id) }))
  },

  updateSessionInfo: (id, patch) => {
    set((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === id ? { ...session, ...patch } : session
      )
    }))
  },

  addUnread: (id: string) => {
    set((state) => ({
      sessions: state.sessions.map((s) =>
        s.id === id ? { ...s, unread: s.unread + 1 } : s
      )
    }))
  },

  getTotalUnread: () => {
    return get().sessions.reduce((sum, s) => sum + s.unread, 0)
  },

  bumpAvatarVersion: (id: string) => {
    set((state) => ({
      sessions: state.sessions.map((s) =>
        s.id === id ? { ...s, avatarVersion: (s.avatarVersion || 0) + 1 } : s
      )
    }))
  }
}))
