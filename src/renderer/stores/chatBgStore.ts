// src/renderer/stores/chatBgStore.ts
// 聊天背景状态 — 按角色存 kv，启动/切换角色时回读

import { create } from 'zustand'
import { kvGet, kvSetSync } from '../ipc/storage'

interface ChatBgState {
  backgrounds: Record<string, string>
  getBg: (characterId: string) => string
  /** 从 kv 回读某个角色的背景；已缓存则跳过 */
  loadBg: (characterId: string) => Promise<void>
  setBg: (characterId: string, bg: string) => void
}

/** 默认背景跟随主题，深色主题下不再是刺眼的白块 */
const DEFAULT_BG = 'var(--bg-primary)'

export const useChatBgStore = create<ChatBgState>((set, get) => ({
  backgrounds: {},

  getBg: (characterId: string) => {
    return get().backgrounds[characterId] || DEFAULT_BG
  },

  loadBg: async (characterId: string) => {
    if (get().backgrounds[characterId]) return
    try {
      const saved = await kvGet<string>(`chatBg-${characterId}`)
      if (typeof saved === 'string' && saved) {
        set((state) => ({
          backgrounds: { ...state.backgrounds, [characterId]: saved }
        }))
      }
    } catch (error) {
      console.warn('[chatBg] load failed:', characterId, error)
    }
  },

  setBg: (characterId: string, bg: string) => {
    kvSetSync(`chatBg-${characterId}`, bg)
    set((state) => ({
      backgrounds: { ...state.backgrounds, [characterId]: bg }
    }))
  }
}))
