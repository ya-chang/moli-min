// src/renderer/__tests__/context-compress.test.ts
// 2026-12-12：上下文压缩（摘要 + 保留最近 20 条）的单元测试。
// 口径：胶囊显示的是“计入上下文的占用”——未压缩=全量；压缩后=摘要+活消息。

import { beforeEach, describe, expect, it } from 'vitest'
import {
  KEEP_RECENT,
  SUMMARY_CHAR_LIMIT,
  compressMessages,
  effectiveContextTokens,
  canCompress,
  liveMessages,
  summaryAsHistoryEntry,
  saveCompressed,
  loadCompressed,
  clearCompressed,
  compressedKvKey
} from '../lib/contextCompress'
import { estimateMessagesTokens, estimateTokens } from '../lib/tokenUsage'

const makeMessages = (count: number, content = '这是一段测试消息内容'): Array<{
  id: string
  role: string
  content: string
  type?: string
  status?: string
}> =>
  Array.from({ length: count }, (_, i) => ({
    id: `m${i + 1}`,
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `${content} ${i + 1}`,
    type: 'text',
    status: 'sent'
  }))

describe('上下文压缩', () => {
  beforeEach(() => {
    clearCompressed('char-test')
  })

  it('30 条压缩一次：归档最早 10 条、保留最近 20 条原文', () => {
    const messages = makeMessages(30)
    const next = compressMessages(messages, null)
    expect(next).not.toBeNull()
    expect(next?.removedCount).toBe(30 - KEEP_RECENT)
    expect(next?.upToId).toBe('m10')
    expect(liveMessages(messages, next).map((m) => m.id)).toEqual(
      messages.slice(10).map((m) => m.id)
    )
  })

  it('摘要含被归档消息要点（用户/AI 标注）', () => {
    const messages = makeMessages(25)
    const next = compressMessages(messages, null)
    expect(next?.summary).toContain('用户：这是一段测试消息内容 1')
    expect(next?.summary).toContain('AI：这是一段测试消息内容 2')
    // 最近 20 条不该进摘要
    expect(next?.summary).not.toContain('25')
  })

  it('保留段不足时返回原状（没有可压缩的新消息）', () => {
    const messages = makeMessages(20)
    expect(compressMessages(messages, null)).toBeNull()
    const existing = { summary: '旧摘要', upToId: 'm5', removedCount: 5, createdAt: 0 }
    // 活消息 = m6..m20（15 条）< 20，无可压缩
    expect(compressMessages(messages, existing)).toBe(existing)
  })

  it('二次压缩累积：摘要追加、removedCount 累计、upToId 前移', () => {
    const messages = makeMessages(50)
    const first = compressMessages(messages, null)
    expect(first?.upToId).toBe('m30')
    expect(first?.removedCount).toBe(30)
    // 又聊了 20 条新消息后再压一次：新归档 m31..m50，保留 m51..m70
    const extended = makeMessages(70)
    const second = compressMessages(extended, first)
    expect(second?.upToId).toBe('m50')
    expect(second?.removedCount).toBe(50)
    expect(second?.summary).toContain('消息内容 31')
  })

  it('胶囊口径：未压缩=全量；压缩后显著下降', () => {
    const messages = makeMessages(60, '今天聊了很多很多内容')
    const before = effectiveContextTokens(messages, null)
    expect(before).toBe(estimateMessagesTokens(messages.map((m) => ({ role: m.role, content: m.content }))))
    const next = compressMessages(messages, null)
    const after = effectiveContextTokens(messages, next)
    expect(after).toBeLessThan(before)
    // 压缩后 = 摘要估算 + 活消息估算
    expect(after).toBe(
      (next ? estimateTokens(next.summary) : 0) +
        estimateMessagesTokens(
          liveMessages(messages, next).map((m) => ({ role: m.role, content: m.content }))
        )
    )
  })

  it('摘要超长时从最旧处截断并标注', () => {
    const messages = makeMessages(200, '很长很长的测试消息'.repeat(20))
    let compressed = compressMessages(messages, null)
    // 连续压缩几轮直到超出上限
    for (let i = 0; i < 4 && (compressed?.summary.length ?? 0) <= SUMMARY_CHAR_LIMIT; i += 1) {
      compressed = compressMessages(messages, compressed)
    }
    expect(compressed).not.toBeNull()
    expect((compressed?.summary.length ?? 0)).toBeLessThanOrEqual(SUMMARY_CHAR_LIMIT + 20)
    expect(compressed?.summary.startsWith('（更早内容已省略）')).toBe(true)
  })

  it('canCompress：活消息超过保留段才可压', () => {
    expect(canCompress(makeMessages(21), null)).toBe(true)
    expect(canCompress(makeMessages(20), null)).toBe(false)
  })

  it('摘要条目用于发给模型：有摘要才出现，前缀可识别', () => {
    expect(summaryAsHistoryEntry(null)).toBeNull()
    const next = compressMessages(makeMessages(30), null)
    const entry = summaryAsHistoryEntry(next)
    expect(entry?.role).toBe('user')
    expect(entry?.content.startsWith('【较早对话的压缩摘要】')).toBe(true)
    expect(entry?.content).toContain('消息内容 1')
  })

  it('压缩状态按角色持久化（kv 键 ctx-compressed-<id>）', () => {
    const messages = makeMessages(30)
    const next = compressMessages(messages, null)
    saveCompressed('char-test', next)
    const loaded = loadCompressed('char-test')
    expect(loaded?.upToId).toBe(next?.upToId)
    expect(loaded?.summary).toBe(next?.summary)
    expect(compressedKvKey('char-test')).toBe('ctx-compressed-char-test')
    clearCompressed('char-test')
    expect(loadCompressed('char-test')).toBeNull()
  })

  it('容错：损坏的 kv 数据按未压缩处理', () => {
    saveCompressed('char-test', { summary: 123, upToId: null } as never)
    expect(loadCompressed('char-test')).toBeNull()
    clearCompressed('char-test')
  })
})
