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

// 红包的元数据
export interface RedPacketMeta {
  amount: number
  message: string
  opened: boolean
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
