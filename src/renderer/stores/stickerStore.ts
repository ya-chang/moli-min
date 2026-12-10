// src/renderer/stores/stickerStore.ts
// 表情图库前端状态（1.5.0）：列表 / 最近使用 / 设置，走 IPC 与 Rust 图库引擎同步。
//
// 硬规则：标签只能来自插件包或用户手填，前端不做任何自动/视觉打标。

import { create } from 'zustand'
import type { StickerEntry, StickerSettings } from '@shared/types'

const DEFAULT_SETTINGS: StickerSettings = {
  enabled: true,
  frequencyMode: 'normal',
  sizePercent: 100
}

interface StickerState {
  stickers: StickerEntry[]
  settings: StickerSettings
  loaded: boolean
  load: () => Promise<void>
  add: (params: {
    name: string
    dataUrl: string
    emotion: string[]
    scene: string[]
    keywords: string[]
    group: string
  }) => Promise<StickerEntry | null>
  update: (id: string, patch: {
    name?: string
    emotion?: string[]
    scene?: string[]
    keywords?: string[]
    group?: string
  }) => Promise<void>
  remove: (id: string) => Promise<void>
  saveSettings: (patch: Partial<StickerSettings>) => Promise<void>
  touch: (id: string) => void
  recentIds: () => string[]
}

export const useStickerStore = create<StickerState>((set, get) => ({
  stickers: [],
  settings: DEFAULT_SETTINGS,
  loaded: false,

  load: async () => {
    try {
      const result = await window.electronAPI?.invoke('sticker:list') as {
        stickers?: Array<Omit<StickerEntry, 'dataUrl'> & { dataUrl?: string }>
        settings?: StickerSettings
      }
      if (!result) return
      set({
        stickers: (result.stickers ?? []).map((item) => ({ ...item, dataUrl: item.dataUrl ?? '' })),
        settings: { ...DEFAULT_SETTINGS, ...(result.settings ?? {}) },
        loaded: true
      })
    } catch (error) {
      console.warn('[stickerStore] 加载表情库失败:', error)
    }
  },

  add: async (params) => {
    const created = await window.electronAPI?.invoke('sticker:add', params) as StickerEntry | null
    await get().load()
    return created ?? null
  },

  update: async (id, patch) => {
    await window.electronAPI?.invoke('sticker:update', { id, ...patch })
    await get().load()
  },

  remove: async (id) => {
    await window.electronAPI?.invoke('sticker:delete', { id })
    await get().load()
  },

  saveSettings: async (patch) => {
    const next = { ...get().settings, ...patch }
    set({ settings: next })
    try {
      await window.electronAPI?.invoke('sticker:settings', patch)
    } catch (error) {
      console.warn('[stickerStore] 保存设置失败:', error)
    }
  },

  touch: (id) => {
    // 最近使用置顶依据：本地先记，Rust 侧留痕用于检索去重
    set((state) => ({
      stickers: state.stickers.map((item) =>
        item.id === id
          ? { ...item, useCount: item.useCount + 1, lastUsedAt: Date.now() }
          : item
      )
    }))
    void window.electronAPI?.invoke('sticker:touch', { id })
  },

  recentIds: () => {
    const used = get()
      .stickers.filter((item) => item.lastUsedAt > 0)
      .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
    return used.map((item) => item.id)
  }
}))

/** 面板排序：最近用过的置顶（最多 8 个），其余保持库内顺序 */
export function orderForPanel(
  stickers: StickerEntry[],
  recentIds: string[]
): { recent: StickerEntry[]; rest: StickerEntry[] } {
  const recentSet = new Set(recentIds.slice(0, 8))
  const recent = stickers.filter((item) => recentSet.has(item.id))
  const rest = stickers.filter((item) => !recentSet.has(item.id))
  return { recent, rest }
}

/** 纯文本检索打分（与 Rust score_entry 同规则；面板搜索框即时过滤用） */
export function scoreStickerLocal(
  query: string,
  sticker: Pick<StickerEntry, 'emotion' | 'scene' | 'keywords'>
): number {
  const q = query.trim()
  if (!q) return 0
  const tagHit = (tag: string): boolean =>
    q.includes(tag) ||
    (tag.length >= 2 &&
      q
        .split(/[^\p{L}\p{N}]+/u)
        .filter((token) => token.length >= 2)
        .some((token) => tag.includes(token)))
  let score = 0
  for (const tag of sticker.emotion) if (tagHit(tag)) score += 3
  for (const tag of sticker.scene) if (tagHit(tag)) score += 2
  for (const tag of sticker.keywords) if (tagHit(tag)) score += 1
  return score
}
