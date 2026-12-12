// src/renderer/stores/userStore.ts
// 用户状态 — 头像 + 名字持久化到文件系统

import { create } from 'zustand'

/**
 * 昵称是逐字输入的，原实现每敲一个字就 `user:saveProfile` 一次，
 * 而 kv 是整文件读-改-写，等于每敲一下就把 kv.json 全量重写一遍。
 * 这里合并成 400ms 一次的补丁写入，丢字风险由 beforeunload 兜底。
 */
const PROFILE_SAVE_DELAY = 400
let profileTimer: ReturnType<typeof setTimeout> | null = null
const pendingProfile: { avatar?: string; name?: string; signature?: string } = {}

const flushProfileSave = (): void => {
  if (profileTimer) {
    clearTimeout(profileTimer)
    profileTimer = null
  }
  const patch = { ...pendingProfile }
  if (patch.avatar === undefined && patch.name === undefined && patch.signature === undefined) return
  delete pendingProfile.avatar
  delete pendingProfile.name
  delete pendingProfile.signature
  window.electronAPI?.invoke('user:saveProfile', patch).catch((error) => {
    console.warn('[user] saveProfile failed:', error)
  })
}

const queueProfileSave = (patch: { avatar?: string; name?: string; signature?: string }): void => {
  if (patch.avatar !== undefined) pendingProfile.avatar = patch.avatar
  if (patch.name !== undefined) pendingProfile.name = patch.name
  if (patch.signature !== undefined) pendingProfile.signature = patch.signature
  if (profileTimer) clearTimeout(profileTimer)
  profileTimer = setTimeout(flushProfileSave, PROFILE_SAVE_DELAY)
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', flushProfileSave)
}

interface UserState {
  avatar: string
  name: string
  signature: string
  setAvatar: (avatar: string) => void
  setName: (name: string) => void
  setSignature: (signature: string) => void
  loadAvatar: () => void
  loadAll: () => void
}

export const useUserStore = create<UserState>((set) => ({
  avatar: '👤',
  name: '',
  signature: '',

  setAvatar: (avatar) => {
    set({ avatar })
    queueProfileSave({ avatar })
  },

  setName: (name) => {
    set({ name })
    queueProfileSave({ name })
  },

  setSignature: (signature) => {
    set({ signature })
    queueProfileSave({ signature })
  },

  loadAvatar: () => {
    window.electronAPI?.invoke('user:loadProfile').then((result) => {
      const profile = result as { avatar?: string } | null
      if (profile?.avatar) set({ avatar: profile.avatar })
    }).catch((error) => {
      console.warn('[user] loadProfile failed:', error)
    })
  },

  loadAll: () => {
    window.electronAPI?.invoke('user:loadProfile').then((result) => {
      const profile = result as { avatar?: string; name?: string; signature?: string } | null
      if (profile) {
        set({
          avatar: profile.avatar || '👤',
          name: profile.name || '',
          signature: profile.signature || ''
        })
      }
    }).catch((error) => {
      console.warn('[user] loadProfile failed:', error)
    })
  }
}))

/** 供测试与退出流程立即落盘 */
export { flushProfileSave }
