// src/renderer/stores/userStore.ts
// 用户状态 — 头像 + 名字持久化到文件系统

import { create } from 'zustand'

interface UserState {
  avatar: string
  name: string
  setAvatar: (avatar: string) => void
  setName: (name: string) => void
  loadAvatar: () => void
  loadAll: () => void
}

export const useUserStore = create<UserState>((set) => ({
  avatar: '👤',
  name: '',

  setAvatar: (avatar) => {
    set({ avatar })
    window.electronAPI?.invoke('user:saveProfile', { avatar }).catch(() => {})
  },

  setName: (name) => {
    set({ name })
    window.electronAPI?.invoke('user:saveProfile', { name }).catch(() => {})
  },

  loadAvatar: () => {
    window.electronAPI?.invoke('user:loadProfile').then((result) => {
      const profile = result as { avatar?: string } | null
      if (profile?.avatar) set({ avatar: profile.avatar })
    }).catch(() => {})
  },

  loadAll: () => {
    window.electronAPI?.invoke('user:loadProfile').then((result) => {
      const profile = result as { avatar?: string; name?: string } | null
      if (profile) {
        set({
          avatar: profile.avatar || '👤',
          name: profile.name || ''
        })
      }
    }).catch(() => {})
  }
}))
