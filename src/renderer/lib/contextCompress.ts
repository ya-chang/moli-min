// src/renderer/lib/contextCompress.ts
// 上下文压缩（2026-12-12）：把「较早的对话」压成一份摘要，只随请求携带摘要 + 最近若干条
// 原文，让胶囊占用与实际请求都随压缩下降。语义与口径：
// - 未压缩时，胶囊按全会话估算（与既有行为一致）；
// - 压缩后，较早消息归档进摘要（时间线原文不动，只影响“计入上下文的部分”）；
// - 摘要持久化在 kv（ctx-compressed-<角色id>），重启后仍生效；
// - 这是纯本地提取式压缩（角色+首句截断），不调用模型、不动记忆契约；
//   记忆蒸馏（raw 桶/摘要）是另一条链路，两者互不影响。

import { kvGetSync, kvSetSync, kvDeleteSync } from '../ipc/storage'
import { estimateMessagesTokens, estimateTokens } from './tokenUsage'

/** 压缩后保留原文的最近条数（与 buildHistory 的 slice(-20) 对齐） */
export const KEEP_RECENT = 20
/** 摘要正文总长上限（字符），超出时从最旧处截断 */
export const SUMMARY_CHAR_LIMIT = 8000
const SINGLE_CLIP = 60

export interface CompressedContext {
  /** 压缩摘要正文 */
  summary: string
  /** 压缩到哪条消息为止（含该条）；空串表示还没压缩过 */
  upToId: string
  /** 累计被压缩进摘要的消息条数 */
  removedCount: number
  createdAt: number
}

interface LiteMessage {
  id: string
  role: string
  content: string
  type?: string
  status?: string
}

export const compressedKvKey = (characterId: string): string => `ctx-compressed-${characterId}`

export function loadCompressed(characterId: string): CompressedContext | null {
  if (!characterId) return null
  const raw = kvGetSync<CompressedContext>(compressedKvKey(characterId))
  if (!raw || typeof raw !== 'object' || typeof raw.summary !== 'string' || typeof raw.upToId !== 'string') {
    return null
  }
  return {
    summary: raw.summary,
    upToId: raw.upToId,
    removedCount: Number(raw.removedCount) || 0,
    createdAt: Number(raw.createdAt) || 0
  }
}

export function saveCompressed(characterId: string, data: CompressedContext | null): void {
  if (!characterId) return
  if (!data) {
    kvDeleteSync(compressedKvKey(characterId))
    return
  }
  kvSetSync(compressedKvKey(characterId), data)
}

const clipOne = (content: string): string => {
  const single = (content || '').replace(/\s+/g, ' ').trim()
  return single.length > SINGLE_CLIP ? single.slice(0, SINGLE_CLIP) + '…' : single
}

const isCompressible = (message: LiteMessage): boolean =>
  (message.content || '').trim().length > 0 &&
  message.status !== 'error' &&
  (!message.type || message.type === 'text')

/**
 * 执行一次压缩：把“最早 ~ 倒数第 keepRecent 条”之前的消息并入摘要。
 * 返回 null 表示没有可压缩的新消息（保留段不足）。
 */
export function compressMessages(
  messages: LiteMessage[],
  existing: CompressedContext | null,
  keepRecent: number = KEEP_RECENT
): CompressedContext | null {
  // 先裁掉已归档段（upToId 及之前）
  let liveStart = 0
  if (existing?.upToId) {
    const idx = messages.findIndex((m) => m.id === existing.upToId)
    liveStart = idx >= 0 ? idx + 1 : 0
  }
  const live = messages.slice(liveStart)
  const toCompress = live.slice(0, Math.max(0, live.length - keepRecent))
  if (toCompress.length === 0) return existing

  const chunk = toCompress
    .filter(isCompressible)
    .map((m) => `${m.role === 'user' ? '用户' : 'AI'}：${clipOne(m.content)}`)
    .join('\n')

  let summary = existing?.summary ? `${existing.summary}\n${chunk}` : chunk
  if (summary.length > SUMMARY_CHAR_LIMIT) {
    // 从最旧处截断，保住最新上下文
    summary = '（更早内容已省略）\n' + summary.slice(summary.length - SUMMARY_CHAR_LIMIT)
  }

  return {
    summary,
    upToId: toCompress[toCompress.length - 1].id,
    removedCount: (existing?.removedCount ?? 0) + toCompress.length,
    createdAt: Date.now()
  }
}

/** 归档段之后的“活消息”（还没被压缩的部分） */
export function liveMessages(messages: LiteMessage[], compressed: CompressedContext | null): LiteMessage[] {
  if (!compressed?.upToId) return messages
  const idx = messages.findIndex((m) => m.id === compressed.upToId)
  return idx >= 0 ? messages.slice(idx + 1) : messages
}

/**
 * 计入上下文的估算 token：摘要 + 活消息（未压缩时 = 全量，与旧口径一致）。
 */
export function effectiveContextTokens(messages: LiteMessage[], compressed: CompressedContext | null): number {
  const summaryTokens = compressed?.summary ? estimateTokens(compressed.summary) : 0
  return (
    summaryTokens +
    estimateMessagesTokens(
      liveMessages(messages, compressed).map((m) => ({ role: m.role, content: m.content }))
    )
  )
}

/** 是否还有可压缩的余量（活消息超过保留段） */
export function canCompress(messages: LiteMessage[], compressed: CompressedContext | null, keepRecent: number = KEEP_RECENT): boolean {
  return liveMessages(messages, compressed).length > keepRecent
}

/** 发给模型时的摘要条目（由 useChat 拼进历史最前面） */
export function summaryAsHistoryEntry(compressed: CompressedContext | null): { role: 'user'; content: string } | null {
  if (!compressed?.summary) return null
  return {
    role: 'user',
    content: `【较早对话的压缩摘要】\n${compressed.summary}`
  }
}

/** 测试/设置里“清空压缩”用 */
export function clearCompressed(characterId: string): void {
  saveCompressed(characterId, null)
}
