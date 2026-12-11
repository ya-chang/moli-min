// src/shared/types.ts
// 前后端共享的类型定义，只放数据结构，不放业务逻辑

export interface Message {
  id: string
  characterId: string
  role: 'user' | 'assistant' | 'system'
  content: string
  type: 'text' | 'voice' | 'image' | 'emoji' | 'pat' | 'red_packet'
  emotion?: string
  quoteId?: string
  metadata?: Record<string, unknown>
  createdAt: string
}

// 引用消息的元数据
export interface QuoteMeta {
  quotedMessageId: string
  quotedContent: string
  quotedRole: 'user' | 'assistant'
}

// 碰一碰的元数据
export interface PatMeta {
  from: string
  to: string
  suffix: string
}

// 红包/转账的元数据（1.5.1）：kind 区分普通红包/拼手气/转账
export interface RedPacketMeta {
  kind: 'normal' | 'lucky' | 'transfer'
  /** 实际金额（元）：转账=金额；拼手气=拆出金额 */
  amount: number
  /** 拼手气总金额（元），仅 kind=lucky */
  totalAmount?: number
  /** 祝福语 / 转账留言 */
  message: string
  /** 封面文案（红包卡片大字） */
  cover?: string
  /** 红包是否已拆（未拆不显示金额，拆开才显示） */
  opened: boolean
  /** 转账状态：pending 待收款 / received 已收款 / refunded 已退还 */
  status: 'pending' | 'received' | 'refunded'
}

// 虚拟账本（仅供娱乐）：金额单位分
export interface LedgerEntry {
  id: string
  direction: 'income' | 'expense' | 'adjust'
  kind: 'red_packet' | 'lucky' | 'transfer' | 'manual'
  amountCents: number
  note: string
  createdAt: number
}

export interface LedgerState {
  balanceCents: number
  entries: LedgerEntry[]
}

// 朋友圈动态（1.6.0 一期）：手动发布（用户以「我」或任一角色的身份模拟发动态），AI 不自主发
export interface Moment {
  id: string
  /** 发布时的身份快照（昵称 + 头像：emoji 或 dataUrl） */
  authorName: string
  authorAvatar: string
  content: string
  /** 图片 dataUrl 列表（≤9 张，九宫格展示） */
  images: string[]
  /** 发布时间（秒） */
  createdAt: number
}

// 贴纸条目（1.5.0 表情图库）：标签一律显式给定（包自带或用户手填），不做自动打标
export interface StickerEntry {
  id: string
  name: string
  source: 'user' | 'plugin' | 'builtin'
  packId: string
  group: string
  emotion: string[]
  scene: string[]
  keywords: string[]
  useCount: number
  lastUsedAt: number
  dataUrl: string
}

export interface StickerSettings {
  enabled: boolean
  frequencyMode: 'rare' | 'normal' | 'often'
  sizePercent: number
}

export interface Character {
  id: string
  name: string
  avatar: string
  persona: string
  traits: string[]
  createdAt: string
  updatedAt: string
}

export interface ChatSession {
  id: string
  characterId: string
  lastMessage: string
  lastMessageTime: string
  unreadCount: number
  pinned: boolean
}

export interface UserProfile {
  name: string
  age?: number
  avatar: string
}

export interface EmotionState {
  characterId: string
  happiness: number
  sadness: number
  anger: number
  anxiety: number
  affection: number
  intimacy: number
  trust: number
  energy: number
  missLevel: number
  patience: number
  currentMood: string
  lastInteraction: string
  conversationStreak: number
}

export interface AppSettings {
  theme: 'default' | 'dark' | 'pink'
  fontSize: number
  windowWidth: number
  windowHeight: number
}

export interface ModelConfig {
  provider: string
  model: string
  apiKey: string
  baseUrl: string
  temperature: number
  maxTokens: number
  supportsCache: boolean
}
