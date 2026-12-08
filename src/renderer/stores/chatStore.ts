// src/renderer/stores/chatStore.ts
// 聊天状态管理 — 按角色隔离消息 + 文件系统持久化

import { create } from 'zustand'

export interface Message {
  id: string
  characterId: string
  role: 'user' | 'assistant' | 'system'
  content: string
  type: 'text' | 'pat' | 'red_packet' | 'emoji'
  timestamp: number
  status: 'sending' | 'sent' | 'error'
  error?: string
  metadata?: Record<string, unknown>
}

type AddMessageInput = Omit<Message, 'id' | 'timestamp' | 'status' | 'characterId'> & {
  type?: Message['type']
  metadata?: Record<string, unknown>
}

// 延迟保存 — 避免每条消息都写文件。
// 按角色分别挂起：切角色时不能覆盖上一个角色尚未落盘的消息。
let saveTimer: ReturnType<typeof setTimeout> | null = null
const pendingSaves = new Map<string, Message[]>()

const flushAllPending = (): void => {
  for (const [characterId, messages] of pendingSaves) {
    window.electronAPI?.invoke('chat:history', { characterId, messages })
  }
  pendingSaves.clear()
}

const debouncedSave = (characterId: string, messages: Message[]): void => {
  pendingSaves.set(characterId, messages)
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    flushAllPending()
  }, 500)
}

// 立即保存所有待写入的消息（退出时调用）
const flushPendingSave = (): void => {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  flushAllPending()
}

// 退出前立即保存
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', flushPendingSave)
}

interface ChatState {
  messagesByCharacter: Record<string, Message[]>
  messages: Message[]
  currentCharacterId: string | null
  isLoading: boolean

  setCurrentCharacter: (characterId: string) => void
  loadCharacterMessages: (characterId: string) => Promise<void>
  addMessage: (msg: AddMessageInput) => string
  findMessageCharacter: (id: string) => string | undefined
  updateMessage: (id: string, updates: Partial<Message>, targetCharacterId?: string) => void
  setLoading: (loading: boolean) => void
  deleteMessages: (ids: string[]) => void
  /** 按消息归属角色删除（手势撤销提交用）：绝不依赖 currentCharacterId，避免跨角色串台 */
  removeMessagesForCharacter: (characterId: string, ids: string[]) => void
  clearMessages: () => void
  clearCharacterMessages: (characterId: string) => void
}

export const useChatStore = create<ChatState>((set, get) => ({
  messagesByCharacter: {},
  messages: [],
  currentCharacterId: null,
  isLoading: false,

  // 切换角色 — 从文件加载该角色的消息
  setCurrentCharacter: (characterId: string) => {
    const state = get()
    // 如果已有缓存，直接切换
    if (state.messagesByCharacter[characterId]) {
      set({ currentCharacterId: characterId, messages: state.messagesByCharacter[characterId] })
      return
    }
    // 否则异步加载
    set({ currentCharacterId: characterId, messages: [] })
    get().loadCharacterMessages(characterId)
  },

  // 从文件系统加载消息
  loadCharacterMessages: async (characterId: string) => {
    try {
      const result = await window.electronAPI?.invoke('chat:history', { characterId }) as {
        success: boolean
        data?: Message[]
      }
      if (result?.success && result.data) {
        // 补齐 characterId（旧数据可能没有）
        const data = result.data.map(m => ({
          ...m,
          characterId: m.characterId || characterId
        }))
        set((state) => ({
          messagesByCharacter: { ...state.messagesByCharacter, [characterId]: data },
          messages: state.currentCharacterId === characterId ? data : state.messages
        }))
      }
    } catch (error) {
      // 审计 1.0.5：不得空 catch 吞错——加载失败时保留旧缓存并显式告警
      console.warn('[chatStore] 加载消息失败:', characterId, error)
    }
  },

  addMessage: (msg) => {
    const state = get()
    const characterId = state.currentCharacterId || 'default'

    const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const message: Message = {
      ...msg,
      id,
      characterId,
      timestamp: Date.now(),
      status: 'sending'
    }

    const characterMessages = state.messagesByCharacter[characterId] || []
    const updatedMessages = [...characterMessages, message]
    const newData = {
      ...state.messagesByCharacter,
      [characterId]: updatedMessages
    }

    set({
      messagesByCharacter: newData,
      messages: updatedMessages
    })

    // 延迟保存到文件
    debouncedSave(characterId, updatedMessages)

    return id
  },

  findMessageCharacter: (id) => {
    const state = get()
    return Object.entries(state.messagesByCharacter)
      .find(([, list]) => list.some((m) => m.id === id))?.[0]
  },

  updateMessage: (id, updates, targetCharacterId?) => {
    const state = get()
    // 流式 chunk 可能晚于用户切角色到达；按消息 id 找到真正的归属角色，避免串台。
    const characterId = targetCharacterId
      || Object.entries(state.messagesByCharacter).find(([, list]) => list.some((m) => m.id === id))?.[0]
      || state.currentCharacterId
      || 'default'

    const characterMessages = state.messagesByCharacter[characterId] || []
    const updatedMessages = characterMessages.map((m) =>
      m.id === id ? { ...m, ...updates } : m
    )
    const newData = {
      ...state.messagesByCharacter,
      [characterId]: updatedMessages
    }

    // 只有当目标角色是当前聊天角色时，才更新 messages
    const shouldUpdateMessages = characterId === state.currentCharacterId

    set({
      messagesByCharacter: newData,
      ...(shouldUpdateMessages ? { messages: updatedMessages } : {})
    })

    // 延迟保存到文件
    debouncedSave(characterId, updatedMessages)
  },

  setLoading: (loading) => set({ isLoading: loading }),

  deleteMessages: (ids: string[]) => {
    const state = get()
    const characterId = state.currentCharacterId || 'default'
    const characterMessages = state.messagesByCharacter[characterId] || []
    const updatedMessages = characterMessages.filter((m) => !ids.includes(m.id))
    const newData = {
      ...state.messagesByCharacter,
      [characterId]: updatedMessages
    }

    set({
      messagesByCharacter: newData,
      messages: updatedMessages
    })

    // 延迟保存到文件
    debouncedSave(characterId, updatedMessages)
  },

  removeMessagesForCharacter: (characterId: string, ids: string[]) => {
    const state = get()
    const list = state.messagesByCharacter[characterId] || []
    const updated = list.filter((m) => !ids.includes(m.id))
    const newData = { ...state.messagesByCharacter, [characterId]: updated }
    set({
      messagesByCharacter: newData,
      // 只有当被删角色仍是当前角色时才改视图，避免串台
      messages: state.currentCharacterId === characterId ? updated : state.messages
    })
    // 立即落盘到归属角色（不是当前角色）
    void window.electronAPI?.invoke('chat:history', { characterId, messages: updated })
  },

  clearMessages: () => {
    const state = get()
    const characterId = state.currentCharacterId || 'default'
    const newData = {
      ...state.messagesByCharacter,
      [characterId]: []
    }

    set({
      messagesByCharacter: newData,
      messages: []
    })

    debouncedSave(characterId, [])
  },

  clearCharacterMessages: (characterId: string) => {
    const state = get()
    const newData = { ...state.messagesByCharacter }
    delete newData[characterId]

    set({
      messagesByCharacter: newData,
      messages: state.currentCharacterId === characterId ? [] : state.messages
    })

    // 通过 chat:history 写入空历史
    window.electronAPI?.invoke('chat:history', { characterId, messages: [] })
  }
}))
