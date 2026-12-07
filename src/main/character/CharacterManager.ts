// src/main/character/CharacterManager.ts
// 最小移植版角色管理器：只保留 config.yaml 的读写。
// 人设模板逻辑、知识库初始化与后台目录初始化均已移除（由后续重写版 X 系统替换）。

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync, rmdirSync } from 'fs'
import { join } from 'path'
import * as yaml from 'yaml'
import { logger } from '../utils/logger'
import { PATHS } from '../utils/dataPath'

export interface CharacterConfig {
  id: string
  name: string
  avatar: string
  persona: string
  traits: string[]
  catchphrase?: string
  provider: string
  model: string
  apiKey?: string
  baseUrl?: string
  temperature: number
  maxTokens: number
  proactiveEnabled: boolean
  visionEnabled?: boolean
  visionProvider?: string
  visionModel?: string
  visionApiKey?: string
  visionBaseUrl?: string
  ttsEnabled: boolean
  ttsVoice: string
  ttsVoiceName: string
  ttsModel?: 'preset' | 'voicedesign' | 'voiceclone'
  ttsVoiceDesignPrompt?: string
  ttsCloneAudioName?: string
  createdAt: string
  updatedAt: string
}

const getDataRoot = (): string => PATHS.characters

export class CharacterManager {
  private characters: Map<string, CharacterConfig> = new Map()
  private activeCharacterId: string | null = null
  private initialized = false
  private activeIdPath: string

  constructor() {
    this.activeIdPath = join(PATHS.base, 'global', 'active_character.json')
  }

  private ensureInitialized(): void {
    if (this.initialized) return
    this.initialized = true
    this.ensureDataRoot()
    this.loadAll()
    this.loadActiveCharacter()
    this.ensureDefaultCharacter()
  }

  /** 首次启动且没有任何角色时，创建一个最小默认角色（无模板） */
  private ensureDefaultCharacter(): void {
    if (this.characters.size > 0) return

    this.createCustom({
      name: '小薇',
      avatar: '🌸',
      persona: '你是用户的小薇，温柔体贴，像真人微信聊天一样自然回应。回复不要太长。',
      traits: ['温柔', '体贴'],
      catchphrase: '嗯嗯~',
      provider: 'deepseek',
      model: 'deepseek-chat'
    })

    logger.info('[CharacterManager] 已创建默认角色: 小薇')
  }

  createCustom(params: {
    name: string
    avatar: string
    persona?: string
    traits?: string[]
    catchphrase?: string
    provider?: string
    model?: string
    apiKey?: string
    baseUrl?: string
    visionProvider?: string
    visionModel?: string
    visionApiKey?: string
    visionBaseUrl?: string
  }): CharacterConfig {
    this.ensureInitialized()

    const id = `char_${Date.now()}`
    const now = new Date().toISOString()
    const character: CharacterConfig = {
      id,
      name: params.name,
      avatar: params.avatar,
      persona: params.persona ?? '',
      traits: params.traits ?? [],
      catchphrase: params.catchphrase,
      provider: params.provider ?? 'deepseek',
      model: params.model ?? 'deepseek-chat',
      apiKey: params.apiKey,
      baseUrl: params.baseUrl,
      temperature: 0.85,
      maxTokens: 1024,
      proactiveEnabled: false,
      visionEnabled: Boolean(params.visionProvider && params.visionModel),
      visionProvider: params.visionProvider,
      visionModel: params.visionModel,
      visionApiKey: params.visionApiKey,
      visionBaseUrl: params.visionBaseUrl,
      ttsEnabled: false,
      ttsVoice: '',
      ttsVoiceName: '',
      createdAt: now,
      updatedAt: now
    }

    this.save(character)
    return character
  }

  getAll(): CharacterConfig[] {
    this.ensureInitialized()
    return Array.from(this.characters.values())
  }

  get(id: string): CharacterConfig | undefined {
    this.ensureInitialized()
    return this.characters.get(id)
  }

  getActive(): CharacterConfig | null {
    this.ensureInitialized()
    if (!this.activeCharacterId) return null
    return this.characters.get(this.activeCharacterId) ?? null
  }

  getActiveId(): string | null {
    this.ensureInitialized()
    return this.activeCharacterId
  }

  setActive(id: string): void {
    this.ensureInitialized()
    if (!this.characters.has(id)) {
      throw new Error(`角色不存在: ${id}`)
    }
    this.activeCharacterId = id
    this.saveActiveCharacter()
  }

  update(id: string, updates: Partial<CharacterConfig>): CharacterConfig {
    this.ensureInitialized()
    const existing = this.characters.get(id)
    if (!existing) {
      throw new Error(`角色不存在: ${id}`)
    }

    const updated: CharacterConfig = {
      ...existing,
      ...updates,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString()
    }

    this.save(updated)
    return updated
  }

  /** 只删除该角色的 config.yaml；目录为空时才移除，不做递归删除 */
  delete(id: string): void {
    this.ensureInitialized()
    const character = this.characters.get(id)
    if (!character) {
      throw new Error(`角色不存在: ${id}`)
    }

    const dir = join(PATHS.characters, id)
    const configPath = join(dir, 'config.yaml')
    if (existsSync(configPath)) unlinkSync(configPath)
    if (existsSync(dir)) {
      try {
        rmdirSync(dir)
      } catch {
        // 目录非空时保留其余文件，由用户自行处理
      }
    }

    this.characters.delete(id)
    if (this.activeCharacterId === id) {
      this.activeCharacterId = null
      this.saveActiveCharacter()
    }
  }

  private loadActiveCharacter(): void {
    try {
      if (!existsSync(this.activeIdPath)) return
      const data: unknown = JSON.parse(readFileSync(this.activeIdPath, 'utf-8'))
      if (typeof data !== 'object' || data === null) return
      const record = data as { activeCharacterId?: unknown }
      if (typeof record.activeCharacterId === 'string' && this.characters.has(record.activeCharacterId)) {
        this.activeCharacterId = record.activeCharacterId
      }
    } catch (err) {
      logger.debug('加载活跃角色失败', err)
    }
  }

  private saveActiveCharacter(): void {
    try {
      const dir = join(PATHS.base, 'global')
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
      writeFileSync(
        this.activeIdPath,
        JSON.stringify({ activeCharacterId: this.activeCharacterId }, null, 2),
        'utf-8'
      )
    } catch (err) {
      logger.debug('保存活跃角色失败', err)
    }
  }

  /** 唯一的角色持久化入口：只写 config.yaml */
  private save(character: CharacterConfig): void {
    this.characters.set(character.id, character)

    const dir = join(PATHS.characters, character.id)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })

    writeFileSync(join(dir, 'config.yaml'), yaml.stringify(character), 'utf-8')
  }

  private loadAll(): void {
    const dataRoot = getDataRoot()
    if (!existsSync(dataRoot)) {
      logger.warn(`[CharacterManager] 目录不存在: ${dataRoot}`)
      return
    }

    const dirs = readdirSync(dataRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)

    for (const dir of dirs) {
      const configPath = join(dataRoot, dir, 'config.yaml')
      if (!existsSync(configPath)) continue
      try {
        const config = yaml.parse(readFileSync(configPath, 'utf-8')) as CharacterConfig
        if (typeof config.id === 'string' && typeof config.name === 'string') {
          this.characters.set(config.id, config)
        }
      } catch {
        logger.warn(`角色加载失败: ${dir}`)
      }
    }

    logger.info(`[CharacterManager] 加载了 ${this.characters.size} 个角色`)
  }

  private ensureDataRoot(): void {
    const dataRoot = getDataRoot()
    if (!existsSync(dataRoot)) mkdirSync(dataRoot, { recursive: true })
  }
}
