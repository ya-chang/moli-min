// 表情图库引擎前端逻辑测试（1.5.0）
// 只测纯逻辑：面板排序（最近使用置顶）与纯文本打分（与 Rust score_entry 同规则）。
// 硬规则回归：未打标标签的贴纸永远检索不到。

import { describe, it, expect } from 'vitest'
import { orderForPanel, scoreStickerLocal } from '../stores/stickerStore'
import type { StickerEntry } from '@shared/types'

function sticker(overrides: Partial<StickerEntry>): StickerEntry {
  return {
    id: 's1',
    name: '测试',
    source: 'user',
    packId: '',
    group: '',
    emotion: [],
    scene: [],
    keywords: [],
    useCount: 0,
    lastUsedAt: 0,
    dataUrl: 'data:image/png;base64,x',
    ...overrides
  }
}

describe('orderForPanel — 最近使用置顶', () => {
  it('最近用过的排前，最多 8 个', () => {
    const stickers = [
      sticker({ id: 'a', lastUsedAt: 100 }),
      sticker({ id: 'b', lastUsedAt: 300 }),
      sticker({ id: 'c', lastUsedAt: 200 }),
      sticker({ id: 'd', lastUsedAt: 0 })
    ]
    const { recent, rest } = orderForPanel(stickers, ['b', 'c', 'a'])
    expect(recent.map((s) => s.id)).toEqual(['a', 'b', 'c'])
    expect(rest.map((s) => s.id)).toEqual(['d'])
  })

  it('超过 8 个最近 id 只取前 8 个置顶', () => {
    const stickers = Array.from({ length: 10 }, (_, index) =>
      sticker({ id: `s${index}`, lastUsedAt: index + 1 })
    )
    const recentIds = stickers.map((s) => s.id).reverse()
    const { recent, rest } = orderForPanel(stickers, recentIds)
    expect(recent).toHaveLength(8)
    expect(rest).toHaveLength(2)
  })
})

describe('scoreStickerLocal — 纯文本打分（dsh 思路）', () => {
  it('情绪命中权重高于关键词', () => {
    const emotionHit = sticker({ emotion: ['难过'] })
    const keywordHit = sticker({ keywords: ['难过'] })
    expect(scoreStickerLocal('我好难过', emotionHit)).toBeGreaterThan(
      scoreStickerLocal('我好难过', keywordHit)
    )
  })

  it('场景词命中记 2 分', () => {
    const s = sticker({ scene: ['庆祝'] })
    expect(scoreStickerLocal('来庆祝一下', s)).toBe(2)
  })

  it('没打标的裸图永远 0 分（检索不到）', () => {
    const bare = sticker({})
    expect(scoreStickerLocal('开心 难过 庆祝 耶', bare)).toBe(0)
  })

  it('空查询 0 分', () => {
    const s = sticker({ emotion: ['开心'] })
    expect(scoreStickerLocal('   ', s)).toBe(0)
  })

  it('短词（单字）不做模糊匹配，避免误命中', () => {
    const s = sticker({ emotion: ['喜'] })
    // "喜" 是单字标签；查询里出现 "喜欢" 时 query.includes('喜') 命中
    expect(scoreStickerLocal('喜欢', s)).toBe(3)
    // 查询词单字 "好" 长度 < 2 不参与 contains 匹配
    expect(scoreStickerLocal('好', sticker({ keywords: ['好像'] }))).toBe(0)
  })
})
