// src/shared/constants.ts
// 全局常量

// 服务商表外置（1.1.0）：数据放 renderer/data/providers.json，方便单独更新。
import providersData from '../renderer/data/providers.json'

// 应用信息
export const APP_NAME = '微信AI恋人'
// 版本由 vite/vitest 从 package.json 注入（单一真源）；非构建上下文回退到当前版本。
// 审计 1.0.6：原硬编码 '1.4.0' 是上游残留，设置面板"关于"长期显示错误版本。
declare const __APP_VERSION__: string | undefined
export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.1.0'

// 窗口尺寸
export const WINDOW_WIDTH = 1200
export const WINDOW_HEIGHT = 800
export const MIN_WINDOW_WIDTH = 900
export const MIN_WINDOW_HEIGHT = 600

// 布局尺寸 (微信PC端比例)
export const SIDE_NAV_WIDTH = 54
export const CHAT_LIST_WIDTH = 260
export const CHAT_WINDOW_MIN_WIDTH = 400

// 聊天参数
export const MAX_MESSAGE_HISTORY = 20
export const MAX_MEMORY_RETRIEVE = 5
export const MAX_LEARNING_TOKENS = 300

// 记忆相关
export const MEMORY_WINDOW_OPTIONS = ['1month', '3months', '6months'] as const
export const MEMORY_WINDOW_DEFAULT = '3months'

// 行为策略
export const HUMANIZER_CONFIG = {
  emojiOnlyChance: 0.05,
  longDelayChance: 0.08,
  longDelayRange: [30, 120] as [number, number],
  recallChance: 0.02,
  typoChance: 0.03,
  memoryErrorChance: 0.05
}

// 回复节奏
export const REPLY_RHYTHM = {
  firstDelay: [0.5, 1.5] as [number, number],
  midDelay: [1, 4] as [number, number],
  lastDelay: [1, 6] as [number, number],
  emotionalMultiplier: 0.6,
  seriousMultiplier: 1.5
}

// 碎片化输出
export const SPLIT_CONFIG = {
  minChunkLength: 8,
  maxChunkLength: 50,
  mergeShort: true,
  preserveEmoji: true
}

// Provider 配置（统一定义，避免多处重复）
// 1.1.0：数据外置到 src/renderer/data/providers.json，这里只负责载入与合并，
// 创建角色页 / 角色详情页的调用方式保持不变（仍是 PROVIDERS[key].name 这一套）。
export type ProviderAuth = 'bearer' | 'x-api-key' | 'query'

export interface ProviderConfig {
  name: string
  baseUrl: string
  defaultModel: string
  models: string[]
  auth?: ProviderAuth
  compat?: boolean
}

// 静态基线：随安装包发布的 21 家（20 家 + 自定义）。
// 不直接导出，避免调用方绕过覆盖逻辑改到基线。
const BASE_PROVIDERS: Record<string, ProviderConfig> =
  providersData as unknown as Record<string, ProviderConfig>

/** 运行时生效的服务商表；设置面板「更新服务商列表」会就地合并覆盖项。 */
export const PROVIDERS: Record<string, ProviderConfig> = cloneProviders(BASE_PROVIDERS)

function cloneProviders(source: Record<string, ProviderConfig>): Record<string, ProviderConfig> {
  const next: Record<string, ProviderConfig> = {}
  for (const [key, value] of Object.entries(source)) {
    next[key] = { ...value, models: [...(value.models || [])] }
  }
  return next
}

const VALID_AUTH: ProviderAuth[] = ['bearer', 'x-api-key', 'query']
// 服务商 key 会被当作设置里的标识与角色配置字段，只允许安全字符集
const PROVIDER_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/**
 * 合并远端服务商覆盖表。
 * 只接受已知字段与合法取值，坏条目跳过而不是把整张表写坏；
 * 返回实际合并的条目数，调用方据此给用户可读提示。
 */
export function applyProviderOverrides(
  overrides: Record<string, unknown> | null | undefined
): number {
  if (!overrides || typeof overrides !== 'object') return 0
  let applied = 0
  for (const [key, raw] of Object.entries(overrides)) {
    if (!PROVIDER_KEY_PATTERN.test(key)) continue
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    if (!name) continue
    const existing = PROVIDERS[key]
    const models = Array.isArray(item.models)
      ? item.models.filter((model): model is string => typeof model === 'string' && !!model.trim())
      : (existing?.models ?? [])
    const auth = VALID_AUTH.includes(item.auth as ProviderAuth)
      ? (item.auth as ProviderAuth)
      : existing?.auth || 'bearer'
    // 覆盖表只改它明确给出的字段，未给出的沿用本地现有值（避免「更新名字把 baseUrl 清空」）
    PROVIDERS[key] = {
      name,
      baseUrl:
        typeof item.baseUrl === 'string' && item.baseUrl.trim()
          ? item.baseUrl.trim()
          : (existing?.baseUrl ?? ''),
      defaultModel:
        typeof item.defaultModel === 'string' && item.defaultModel.trim()
          ? item.defaultModel.trim()
          : (existing?.defaultModel || models[0] || ''),
      models,
      auth,
      compat: item.compat === undefined ? (existing?.compat ?? true) : Boolean(item.compat)
    }
    applied += 1
  }
  return applied
}

/** 测试与「恢复默认」用：把运行时表还原成安装包基线。 */
export function resetProviders(): void {
  for (const key of Object.keys(PROVIDERS)) delete PROVIDERS[key]
  Object.assign(PROVIDERS, cloneProviders(BASE_PROVIDERS))
}


// 自定义中转站：判断 provider 是否走手填 baseUrl + model 路线
export const CUSTOM_PROVIDER = 'custom'
export function isCustomProvider(provider: string): boolean {
  return provider === CUSTOM_PROVIDER
}
