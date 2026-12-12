// src/renderer/stores/momentsStore.ts
// 朋友圈动态（1.6.0 一期）：时间线状态。一期只有用户手动发布，AI 不自主发。

import { create } from 'zustand'
import type { Moment } from '@shared/types'

interface PublishParams {
  authorName: string
  authorAvatar: string
  content: string
  images: string[]
}

interface MomentsState {
  moments: Moment[]
  loaded: boolean
  load: () => Promise<void>
  publish: (params: PublishParams) => Promise<void>
  remove: (id: string) => Promise<void>
}

async function fetchList(channel: string, params?: unknown): Promise<Moment[]> {
  // 修复（2026-12-12）：此前传 { params } 会被 ipc-bridge.buildArgs 再包一层
  // 变成 { params: { params: … } }，Rust 取不到 authorName 报「缺少参数 authorName」。
  // 桥接层按 ARG_NAMES 把首参映射为顶层 params，这里必须直接传参数对象本身。
  const result = params
    ? await window.electronAPI?.invoke(channel, params)
    : await window.electronAPI?.invoke(channel)
  return Array.isArray(result) ? (result as Moment[]) : []
}

export const useMomentsStore = create<MomentsState>((set) => ({
  moments: [],
  loaded: false,

  load: async () => {
    try {
      const moments = await fetchList('moments:list')
      set({ moments, loaded: true })
    } catch (error) {
      console.warn('[moments] list failed:', error)
    }
  },

  publish: async (params) => {
    const moments = await fetchList('moments:publish', params)
    set({ moments, loaded: true })
  },

  remove: async (id) => {
    const moments = await fetchList('moments:delete', { id })
    set({ moments, loaded: true })
  }
}))
