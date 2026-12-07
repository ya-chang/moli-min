// src/main/engine/stubs.ts
// 最小移植版统一桩层。
//
// 本文件集中承载 ChatEngine 对"不移植系统"的全部依赖，避免桩逻辑散落到业务代码。
// 每个桩都标注了后续替换来源：此处后续由重写版 X 系统替换。
// 所有调用点在 ChatEngine 中一行不删，只是 import 来源改为本文件。
//
// 对应不移植目录（15 个）：
//   memory/ knowledge/ learning/ emotion/ music/ plugins/ tts/ emojis/
//   proactive/ social/ awareness/ backup/ filter/ store/ notification/

import type { ModelRouter } from './ModelRouter'

/* ------------------------------------------------------------------ *
 * 公共数据类型（与原系统结构对齐，字段值全部为默认空值）
 * ------------------------------------------------------------------ */

export interface ShortTermMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
  timestamp: number
}

export interface LongTermMemory {
  id: string
  content: string
  grade: string
  importance: number
  createdAt: string
}

export interface ConversationSummary {
  date: string
  topics: string[]
  keyEvents: string[]
  moodSummary: string
  summary: string
  messageCount: number
}

export interface MemoryContext {
  recentMessages: ShortTermMessage[]
  relevantMemories: LongTermMemory[]
  summaries: ConversationSummary[]
}

export interface EmotionalState {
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

export interface StructuredMemory {
  l1_core: {
    name: string
    role: string
    core_personality: string[]
    speech_style: string
    relationship_start: string
  }
  l2_important: {
    preferences: Record<string, {
      likes: string[]
      dislikes: string[]
      weight: 'high' | 'medium' | 'low'
      lastMentioned: string
    }>
    key_events: Array<{
      date: string
      event: string
      details: string
      emotional_weight: 'high' | 'medium' | 'low'
      lastMentioned: string
    }>
    taboos: string[]
    milestones: string[]
  }
}

export interface GenerateContext {
  characterId: string
  characterName: string
  persona: string
  messages: Array<{ role: 'user' | 'assistant'; content: string; timestamp: number }>
  apiKey?: string
  baseUrl?: string
}

export interface KnowledgeGenerationTriggers {
  triggerStyleLearning: boolean
  triggerChatSummary: boolean
  triggerUserProfile: boolean
}

export type Topic = string
export type FrequencyMode = 'follow_user' | 'every_message' | 'random'

export interface EmojiConfigStub {
  maxCount: number
  maxSize: number
  frequencyMode: FrequencyMode
}

export interface EmojiStatsStub {
  totalMessages: number
  emojiMessages: number
  userEmojiRatio: number
}

export interface EmojiDataStub {
  id: string
  name: string
  filePath: string
}

export interface FullSongInfoStub {
  detail: {
    name: string
    artist: string
    album: string
  }
  lyrics: unknown[]
  hotComments: unknown[]
}

export interface ComposeConfigStub {
  name: string
  personality: string
  style: string
  catchphrases: string[]
  bannedWords: string[]
}

/* ------------------------------------------------------------------ *
 * 1. memory/ —— 此处后续由重写版 memory 系统替换
 * ------------------------------------------------------------------ */

export class MemoryManager {
  constructor(_characterId: string) {
    // 桩：不读写任何记忆文件
  }

  addMessage(_message: ShortTermMessage): void {
    // 桩：不保存
  }

  async getContext(_query?: string, _tokenBudget?: number): Promise<MemoryContext> {
    return { relevantMemories: [], summaries: [], recentMessages: [] }
  }

  save(): void {
    // 桩：无持久化
  }
}

/* ------------------------------------------------------------------ *
 * 2. learning/ —— 此处后续由重写版 learning 系统替换
 * ------------------------------------------------------------------ */

export class LearningEngine {
  analyzeMessage(_content: string): { emotion: string } {
    return { emotion: 'neutral' }
  }
}

/* ------------------------------------------------------------------ *
 * 3. emotion/ —— 此处后续由重写版 emotion 系统替换
 * ------------------------------------------------------------------ */

const NEUTRAL_STATE: EmotionalState = {
  happiness: 70,
  sadness: 0,
  anger: 0,
  anxiety: 0,
  affection: 50,
  intimacy: 40,
  trust: 50,
  energy: 80,
  missLevel: 0,
  patience: 80,
  currentMood: 'neutral',
  lastInteraction: '',
  conversationStreak: 0
}

export class EmotionFSM {
  constructor(_characterId: string) {
    // 桩：无状态文件
  }

  getState(): EmotionalState {
    return { ...NEUTRAL_STATE }
  }

  processMessage(_content: string, _emotion?: string): EmotionalState {
    return { ...NEUTRAL_STATE }
  }

  shouldReconcile(): boolean {
    return false
  }

  reconcile(): void {
    // 桩：中性状态下无需和好
  }

  startFighting(): void {
    // 桩：无状态变更
  }
}

/* ------------------------------------------------------------------ *
 * 4. knowledge/ —— 此处后续由重写版 knowledge 系统替换
 *    （KnowledgeManager / TopicClassifier / KnowledgeGenerator 三个桩）
 * ------------------------------------------------------------------ */

const EMPTY_STRUCTURED_MEMORY: StructuredMemory = {
  l1_core: {
    name: '',
    role: '',
    core_personality: [],
    speech_style: '',
    relationship_start: ''
  },
  l2_important: {
    preferences: {},
    key_events: [],
    taboos: [],
    milestones: []
  }
}

export class KnowledgeManager {
  constructor(_characterId: string) {
    // 桩：不读 MD 文件
  }

  readStructuredMemory(): StructuredMemory {
    return {
      l1_core: {
        ...EMPTY_STRUCTURED_MEMORY.l1_core,
        core_personality: []
      },
      l2_important: {
        ...EMPTY_STRUCTURED_MEMORY.l2_important,
        preferences: {},
        key_events: [],
        taboos: [],
        milestones: []
      }
    }
  }

  touchMemory(_topic: string): void {
    // 桩：不写回
  }

  readChatSummary(): string {
    return ''
  }

  readArchive(_name: string): string {
    return ''
  }

  readStyleLearning(): string {
    return ''
  }

  readPersona(): string {
    return ''
  }
}

export class TopicClassifier {
  classify(_text: string): Topic[] {
    return []
  }
}

export class KnowledgeGenerator {
  constructor(_router?: ModelRouter) {
    // 桩：保留构造签名，不触发模型调用
  }

  incrementAndCheck(_characterId: string): KnowledgeGenerationTriggers {
    return {
      triggerStyleLearning: false,
      triggerChatSummary: false,
      triggerUserProfile: false
    }
  }

  async generateStructuredMemory(_ctx: GenerateContext): Promise<void> {}

  async generateStyleLearning(_ctx: GenerateContext): Promise<void> {}

  async generateChatSummary(_ctx: GenerateContext): Promise<void> {}

  async generateUserProfile(_ctx: GenerateContext): Promise<void> {}
}

/* ------------------------------------------------------------------ *
 * 5. filter/ —— 此处后续由重写版 filter 系统替换
 * ------------------------------------------------------------------ */

export class BannedWordFilter {
  filter<T extends string>(text: T): T {
    return text
  }

  buildPromptSection(): string {
    return ''
  }
}

/* ------------------------------------------------------------------ *
 * 6. music/ —— 此处后续由重写版 music 系统替换
 * ------------------------------------------------------------------ */

export class MusicContextInjector {
  buildContext(_songInfo: FullSongInfoStub): string {
    return ''
  }
}

/* ------------------------------------------------------------------ *
 * 7. awareness/ —— 此处后续由重写版 awareness 系统替换
 * ------------------------------------------------------------------ */

export class AwarenessManager {
  buildPrompt(): string {
    return ''
  }
}

/* ------------------------------------------------------------------ *
 * 8. tts/ —— 此处后续由重写版 tts 系统替换
 * ------------------------------------------------------------------ */

export class TTSService {
  constructor(_baseDir?: string) {}
}

export class TTSState {}

export const filterForTTS = (text: string): string => text

/* ------------------------------------------------------------------ *
 * 9. plugins/ —— 此处后续由重写版 plugins 系统替换
 * ------------------------------------------------------------------ */

export const pluginPromptStore = {
  getGlobalPrompts(): string[] {
    return []
  },
  getCharacterPrompts(_characterId: string): string[] {
    return []
  }
}

/* ------------------------------------------------------------------ *
 * 10. emojis/ —— 此处后续由重写版 emojis 系统替换
 * ------------------------------------------------------------------ */

export class EmojiManager {
  constructor(_baseDir?: string) {}

  getConfig(_characterId: string): EmojiConfigStub | null {
    return null
  }

  getStats(_characterId: string): EmojiStatsStub {
    return { totalMessages: 0, emojiMessages: 0, userEmojiRatio: 0 }
  }

  getAll(_characterId: string): EmojiDataStub[] {
    return []
  }

  getFilePath(_characterId: string, _emojiId: string): string | null {
    return null
  }

  updateUsage(_characterId: string, _emojiId: string): void {
    // 桩：不写统计
  }
}

export class EmojiSelector {
  select(
    _currentEmotion: string,
    _userMessage: string,
    _emojis: EmojiDataStub[]
  ): EmojiDataStub | null {
    return null
  }
}

export class EmojiFrequency {
  constructor(_config?: { mode?: FrequencyMode }) {}

  shouldSend(_totalMessages: number, _emojiMessages: number): boolean {
    return false
  }
}

/* ------------------------------------------------------------------ *
 * 11. proactive/ —— 此处后续由重写版 proactive 系统替换
 * ------------------------------------------------------------------ */

export class ProactiveController {
  start(_characterId: string): void {}
  stop(_characterId: string): void {}
  stopAll(): void {}
  setLastMessageTime(_characterId: string, _time: number): void {}
}

/* ------------------------------------------------------------------ *
 * 12. social/ —— 此处后续由重写版 social 系统替换
 * ------------------------------------------------------------------ */

export class SocialManager {
  getAll(): unknown[] {
    return []
  }

  buildPrompt(): string {
    return ''
  }
}

/* ------------------------------------------------------------------ *
 * 13. backup/ —— 此处后续由重写版 backup 系统替换
 * ------------------------------------------------------------------ */

export class BackupManager {
  check(): void {}
  cleanup(): void {}
  stop(): void {}
}

/* ------------------------------------------------------------------ *
 * 14. store/ —— 此处后续由重写版 store 系统替换
 * ------------------------------------------------------------------ */

export class StoreProxy {
  get<T>(_key: string, fallback: T): T {
    return fallback
  }

  set(_key: string, _value: unknown): void {}
}

/* ------------------------------------------------------------------ *
 * 15. notification/ —— 此处后续由重写版 notification 系统替换
 * ------------------------------------------------------------------ */

export class NotificationDispatcher {
  show(_name: string, _content: string, _avatar: string): void {}
}

/* ------------------------------------------------------------------ *
 * 统一上下文：一次构造，覆盖全部被替换系统
 * ------------------------------------------------------------------ */

export interface CharacterContext {
  memoryManager: MemoryManager
  learningEngine: LearningEngine
  emotionFSM: EmotionFSM
  knowledgeManager: KnowledgeManager
  topicClassifier: TopicClassifier
  knowledgeGenerator: KnowledgeGenerator
  bannedWordFilter: BannedWordFilter
  musicContextInjector: MusicContextInjector
  awarenessManager: AwarenessManager
  ttsService: TTSService
  ttsState: TTSState
  pluginPromptStore: typeof pluginPromptStore
  emojiManager: EmojiManager
  proactiveController: ProactiveController
  socialManager: SocialManager
  backupManager: BackupManager
  storeProxy: StoreProxy
  notificationDispatcher: NotificationDispatcher
}

export function createCharacterContext(characterId: string, router?: ModelRouter): CharacterContext {
  return {
    memoryManager: new MemoryManager(characterId),
    learningEngine: new LearningEngine(),
    emotionFSM: new EmotionFSM(characterId),
    knowledgeManager: new KnowledgeManager(characterId),
    topicClassifier: new TopicClassifier(),
    knowledgeGenerator: new KnowledgeGenerator(router),
    bannedWordFilter: new BannedWordFilter(),
    musicContextInjector: new MusicContextInjector(),
    awarenessManager: new AwarenessManager(),
    ttsService: new TTSService(),
    ttsState: new TTSState(),
    pluginPromptStore,
    emojiManager: new EmojiManager(),
    proactiveController: new ProactiveController(),
    socialManager: new SocialManager(),
    backupManager: new BackupManager(),
    storeProxy: new StoreProxy(),
    notificationDispatcher: new NotificationDispatcher()
  }
}

export { NEUTRAL_STATE }
