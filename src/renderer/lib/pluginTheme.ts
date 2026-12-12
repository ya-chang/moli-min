// src/renderer/lib/pluginTheme.ts
// 主题落地：只把校验过的「数据值」写成 CSS 变量，绝不注入 CSS 文本。
// 切主题时先整体清除再写，避免上一套主题的变量残留。

export const THEME_COLOR_KEYS = [
  'primary-color',
  'primary-hover',
  'bg-primary',
  'bg-secondary',
  'bg-hover',
  'bg-nav',
  'bg-nav-hover',
  'bg-nav-active',
  'text-primary',
  'text-secondary',
  'text-link',
  'border-color',
  'bubble-self',
  'bubble-other',
  'unread-badge',
  'typing-color'
] as const

export const THEME_METRIC_KEYS = ['message-gap', 'bubble-radius', 'bubble-padding'] as const

/** 动效白名单：与 theme.rs 的 MOTION_PRESETS 一致。值只是预设名枚举，映射到内置 keyframes，不注入 CSS 文本。
 * 2026-12-12 契约扩展（只增不改）：bubble-enter 增 settle、toggle 增 soft、background-flow 增 mist。 */
export const THEME_MOTION_PRESETS: Record<string, readonly string[]> = {
  'bubble-enter': ['none', 'fade-rise', 'jelly', 'glass-float', 'pop', 'settle'],
  toggle: ['default', 'apple', 'jelly', 'glass', 'metal', 'cyber', 'soft'],
  'background-flow': ['none', 'aurora', 'sheen', 'scan', 'drift', 'mist'],
  speed: ['slow', 'normal', 'fast']
}

/** 布局白名单（2026-12-12 契约扩展）：与 theme.rs 的 LAYOUT_KEYS / LAYOUT_PX_RANGES 一致。 */
export const THEME_LAYOUT_KEYS = ['sidebar-width', 'sidebar-gap', 'list-gap', 'list-item-radius', 'density'] as const
export const THEME_LAYOUT_PX_RANGES: Record<string, [number, number]> = {
  'sidebar-width': [160, 480],
  'sidebar-gap': [0, 32],
  'list-gap': [0, 32],
  'list-item-radius': [0, 32]
}
export const THEME_DENSITY_PRESETS = ['compact', 'cozy', 'relaxed'] as const
/** density 枚举 → --density-space 的数据映射（紧凑 / 适中 / 宽松）。 */
const DENSITY_SPACE: Record<string, string> = { compact: '4px', cozy: '8px', relaxed: '12px' }

/** 组件槽位白名单（2026-12-12 契约扩展）：工具栏 / 操作行按钮只在固定宇宙内增删改，
 * 与 theme.rs 的 COMPONENT_GROUPS 一致。分组按视觉行划分。 */
export const THEME_COMPONENT_GROUPS: Record<string, readonly string[]> = {
  toolbar: ['emoji', 'sticker', 'red-packet', 'file', 'history'],
  actionRow: ['send']
}

/** speed 预设 → 动画时长倍率（CSS calc 乘数），越小越快。 */
const MOTION_SPEED_FACTOR: Record<string, string> = { slow: '1.5', normal: '1', fast: '0.7' }

export interface ThemeBubbleSpec {
  image: string
  slice: number
  width?: number
}

export interface ThemePayload {
  name?: string
  colors?: Record<string, string>
  metrics?: Record<string, string>
  motion?: Record<string, string>
  /** 布局规则（2026-12-12 契约扩展） */
  layout?: Record<string, string>
  /** 组件槽位（2026-12-12 契约扩展）：工具栏 / 操作行按钮的增删改与样式 */
  components?: ThemeComponents
  /** 可调参数声明（2026-12-12 契约扩展） */
  params?: PluginParamDecl[]
  backgroundChat?: string
  bubbleSelf?: ThemeBubbleSpec
  bubbleOther?: ThemeBubbleSpec
  font?: { family: string; dataUrl: string }
}

export interface ThemeSlotSpec {
  id: string
  visible?: boolean
  order?: number
  size?: string
  color?: string
  radius?: string
}

export interface ThemeComponents {
  toolbar?: ThemeSlotSpec[]
  actionRow?: ThemeSlotSpec[]
}

/** 可调参数声明：与 theme.rs 的 ParamPayload 一致，值全部是数据（数字+px / 颜色 / 枚举）。 */
export interface PluginParamDecl {
  key: string
  label: string
  desc?: string
  type: 'number' | 'enum' | 'color'
  target: string
  default: string
  min?: string
  max?: string
  step?: string
  options?: string[]
}

export interface BubbleSpec {
  image: string
  slice: number
  width?: number
}

const CSS_VAR: Record<string, string> = {}
for (const key of THEME_COLOR_KEYS) CSS_VAR[key] = `--${key}`
for (const key of THEME_METRIC_KEYS) CSS_VAR[key] = `--${key}`

const PLUGIN_FONT_ID = 'xuyu-plugin-font'
const CACHE_KEY = 'xuyu-theme-cache-v1'
const BUBBLE_VARS = [
  '--bubble-self-image',
  '--bubble-self-slice',
  '--bubble-self-width',
  '--bubble-other-image',
  '--bubble-other-slice',
  '--bubble-other-width'
]

interface ThemeCache {
  themeId: string
  colors: Record<string, string>
  metrics: Record<string, string>
  motion: Record<string, string>
  /** 布局规则（可选，2026-12-12 契约扩展） */
  layout?: Record<string, string>
  plugin: boolean
}

function root(): HTMLElement {
  return document.documentElement
}

const COLOR_PATTERN = /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{4}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{8}|(rgb|rgba|hsl|hsla)\([0-9.,%\s]+\))$/
const METRIC_PATTERN = /^\d{1,3}(\.\d{1,2})?px$/

/** 后端已校验；前端再兜一层，避免任何来源的 payload 把非法值写进 DOM。 */
function sanitizeColors(source: unknown): Record<string, string> {
  if (!source || typeof source !== 'object') return {}
  const result: Record<string, string> = {}
  for (const key of THEME_COLOR_KEYS) {
    const value = (source as Record<string, unknown>)[key]
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (trimmed.length === 0 || trimmed.length > 64) continue
    if (!COLOR_PATTERN.test(trimmed)) continue
    result[key] = trimmed
  }
  return result
}

function sanitizeMetrics(source: unknown): Record<string, string> {
  if (!source || typeof source !== 'object') return {}
  const result: Record<string, string> = {}
  for (const key of THEME_METRIC_KEYS) {
    const value = (source as Record<string, unknown>)[key]
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (!METRIC_PATTERN.test(trimmed)) continue
    result[key] = trimmed
  }
  return result
}

/** 动效只接受白名单预设名，任意自由文本都会被丢弃（与后端校验双保险）。 */
function sanitizeMotion(source: unknown): Record<string, string> {
  if (!source || typeof source !== 'object') return {}
  const result: Record<string, string> = {}
  for (const [key, allowed] of Object.entries(THEME_MOTION_PRESETS)) {
    const value = (source as Record<string, unknown>)[key]
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (!allowed.includes(trimmed)) continue
    result[key] = trimmed
  }
  return result
}

/** 写动效：预设名 → data-motion-* 属性（CSS 按属性选内置 keyframes），speed 另写时长倍率变量。 */
function applyMotion(motion: Record<string, string>): void {
  const el = root()
  const clean = sanitizeMotion(motion)
  for (const key of Object.keys(THEME_MOTION_PRESETS)) {
    const value = clean[key]
    if (value) el.setAttribute(`data-motion-${key}`, value)
    else el.removeAttribute(`data-motion-${key}`)
  }
  const factor = clean['speed'] ? MOTION_SPEED_FACTOR[clean['speed']] : undefined
  if (factor) el.style.setProperty('--motion-speed', factor)
  else el.style.removeProperty('--motion-speed')
}

function removeMotion(): void {
  const el = root()
  for (const key of Object.keys(THEME_MOTION_PRESETS)) el.removeAttribute(`data-motion-${key}`)
  el.style.removeProperty('--motion-speed')
}

const LAYOUT_VAR: Record<string, string> = {
  'sidebar-width': '--sidebar-width',
  'sidebar-gap': '--sidebar-gap',
  'list-gap': '--list-gap',
  'list-item-radius': '--list-item-radius'
}

/** 布局值清洗：px 键按各自区间钳位，density 只认三档枚举。 */
function sanitizeLayout(source: unknown): Record<string, string> {
  if (!source || typeof source !== 'object') return {}
  const result: Record<string, string> = {}
  for (const key of THEME_LAYOUT_KEYS) {
    const raw = (source as Record<string, unknown>)[key]
    if (typeof raw !== 'string') continue
    const value = raw.trim()
    if (key === 'density') {
      if ((THEME_DENSITY_PRESETS as readonly string[]).includes(value)) result[key] = value
      continue
    }
    const number = Number.parseFloat(value)
    if (!Number.isFinite(number) || !/^[\d.]+px$/.test(value)) continue
    const [min, max] = THEME_LAYOUT_PX_RANGES[key]
    result[key] = `${Math.min(max, Math.max(min, number))}px`
  }
  return result
}

const COMPONENT_SLOT_KEYS = ['id', 'visible', 'order', 'size', 'color', 'radius'] as const
const COMPONENT_ALL_SLOTS = [...THEME_COMPONENT_GROUPS.toolbar, ...THEME_COMPONENT_GROUPS.actionRow]

function sanitizeSlot(raw: unknown, allowed: readonly string[]): ThemeSlotSpec | null {
  if (!raw || typeof raw !== 'object') return null
  const source = raw as Record<string, unknown>
  for (const key of Object.keys(source)) {
    if (!(COMPONENT_SLOT_KEYS as readonly string[]).includes(key)) return null
  }
  const id = typeof source.id === 'string' ? source.id.trim() : ''
  if (!allowed.includes(id)) return null
  const slot: ThemeSlotSpec = { id }
  if (typeof source.visible === 'boolean') slot.visible = source.visible
  if (typeof source.order === 'number' && Number.isInteger(source.order) && source.order >= 0 && source.order <= 99) {
    slot.order = source.order
  }
  for (const key of ['size', 'radius'] as const) {
    const value = source[key]
    if (typeof value !== 'string') continue
    const number = Number.parseFloat(value)
    if (!Number.isFinite(number) || !/^[\d.]+px$/.test(value)) continue
    const limit = key === 'size' ? [12, 48] : [0, 24]
    slot[key] = `${Math.min(limit[1], Math.max(limit[0], number))}px`
  }
  if (typeof source.color === 'string') {
    const value = source.color.trim()
    if (/^#[\da-fA-F]{3,8}$/.test(value)) slot.color = value
  }
  return slot
}

function sanitizeComponents(source: unknown): ThemeComponents {
  if (!source || typeof source !== 'object') return {}
  const result: ThemeComponents = {}
  for (const [group, allowed] of Object.entries(THEME_COMPONENT_GROUPS)) {
    const list = (source as Record<string, unknown>)[group]
    if (!Array.isArray(list)) continue
    const slots: ThemeSlotSpec[] = []
    for (const item of list.slice(0, allowed.length)) {
      const slot = sanitizeSlot(item, allowed)
      if (slot && !slots.some((seen) => seen.id === slot.id)) slots.push(slot)
    }
    if (slots.length) {
      if (group === 'toolbar') result.toolbar = slots
      else result.actionRow = slots
    }
  }
  return result
}

function applyLayout(layout: unknown): void {
  const el = root()
  const clean = sanitizeLayout(layout)
  for (const [key, cssVar] of Object.entries(LAYOUT_VAR)) {
    if (clean[key]) el.style.setProperty(cssVar, clean[key])
    else el.style.removeProperty(cssVar)
  }
  if (clean.density) el.style.setProperty('--density-space', DENSITY_SPACE[clean.density])
  else el.style.removeProperty('--density-space')
}

function removeLayout(): void {
  const el = root()
  for (const cssVar of Object.values(LAYOUT_VAR)) el.style.removeProperty(cssVar)
  el.style.removeProperty('--density-space')
}

function applyComponents(components: ThemeComponents): void {
  const el = root()
  const clean = sanitizeComponents(components)
  const all = [...(clean.toolbar || []), ...(clean.actionRow || [])]
  for (const slot of COMPONENT_ALL_SLOTS) {
    for (const prop of ['order', 'size', 'color', 'radius']) {
      el.style.removeProperty(`--tb-${slot}-${prop}`)
    }
  }
  const hidden: string[] = []
  for (const slot of all) {
    if (slot.order !== undefined) el.style.setProperty(`--tb-${slot.id}-order`, String(slot.order))
    if (slot.size) el.style.setProperty(`--tb-${slot.id}-size`, slot.size)
    if (slot.color) el.style.setProperty(`--tb-${slot.id}-color`, slot.color)
    if (slot.radius) el.style.setProperty(`--tb-${slot.id}-radius`, slot.radius)
    if (slot.visible === false) hidden.push(slot.id)
  }
  if (hidden.length) el.setAttribute('data-components-hidden', hidden.join(' '))
  else el.removeAttribute('data-components-hidden')
  // 只有真的有槽位配置时才打开样式闸门，保证无插件时零覆盖、零回归
  if (all.length) el.setAttribute('data-components-styled', '')
  else el.removeAttribute('data-components-styled')
}

function removeComponents(): void {
  const el = root()
  for (const slot of COMPONENT_ALL_SLOTS) {
    for (const prop of ['order', 'size', 'color', 'radius']) {
      el.style.removeProperty(`--tb-${slot}-${prop}`)
    }
  }
  el.removeAttribute('data-components-hidden')
  el.removeAttribute('data-components-styled')
}

/** 内置主题：default 靠「没有 data-theme」表达，与 App/SettingsPanel 保持同一规则。 */
export function applyBuiltinTheme(themeId: string): void {
  const el = root()
  for (const key of Object.keys(CSS_VAR)) el.style.removeProperty(CSS_VAR[key])
  el.style.removeProperty('--font-family')
  el.style.removeProperty('--chat-bg-image')
  el.removeAttribute('data-theme-plugin')
  removeBubbleImages()
  removePluginFont()
  removeMotion()
  removeLayout()
  removeComponents()
  if (themeId === 'dark' || themeId === 'pink') {
    el.setAttribute('data-theme', themeId)
  } else {
    el.removeAttribute('data-theme')
  }
  cacheTheme({ themeId, colors: {}, metrics: {}, motion: {}, plugin: false })
}

/** 插件主题：清掉内置 data-theme，再把白名单变量写成内联覆盖。 */
export function applyPluginTheme(themeId: string, payload: ThemePayload): void {
  const el = root()
  el.removeAttribute('data-theme')
  el.setAttribute('data-theme-plugin', themeId)
  for (const key of Object.keys(CSS_VAR)) el.style.removeProperty(CSS_VAR[key])
  el.style.removeProperty('--font-family')
  el.style.removeProperty('--chat-bg-image')
  removePluginFont()

  const colors = sanitizeColors(payload.colors)
  for (const [key, value] of Object.entries(colors)) {
    el.style.setProperty(CSS_VAR[key], value)
  }
  const metrics = sanitizeMetrics(payload.metrics)
  for (const [key, value] of Object.entries(metrics)) {
    if (/^\d{1,3}(\.\d{1,2})?px$/.test(value)) el.style.setProperty(CSS_VAR[key], value)
  }
  const motion = sanitizeMotion(payload.motion)
  applyMotion(motion)
  applyLayout(payload.layout || {})
  applyComponents(payload.components || {})

  if (payload.backgroundChat && /^data:image\/(png|jpeg|webp);base64,/.test(payload.backgroundChat)) {
    el.style.setProperty('--chat-bg-image', `url("${payload.backgroundChat}")`)
  }

  if (payload.font?.family && payload.font.dataUrl.startsWith('data:font/woff2;base64,')) {
    const style = document.createElement('style')
    style.id = PLUGIN_FONT_ID
    style.textContent = `@font-face{font-family:"${payload.font.family}";src:url("${payload.font.dataUrl}") format("woff2");font-display:swap;}`
    document.head.appendChild(style)
    // 只覆盖字体家族，不动用户设置的字号
    el.style.setProperty(
      '--font-family',
      `"${payload.font.family}", -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif`
    )
  }

  applyBubbleImages(null, null)
  cacheTheme({ themeId, colors, metrics, motion, layout: sanitizeLayout(payload.layout), plugin: true })
}

/**
 * 气泡图优先级：用户自传 > 主题包自带 > 内置纯色。
 * user 传 null 表示没有自传图；theme 传 null 表示当前是内置主题。
 */
export function applyBubbleImages(
  user: BubbleSpec | null,
  theme: ThemePayload | null
): void {
  const el = root()
  removeBubbleImages()
  const sides: Array<[string, BubbleSpec | undefined]> = [
    ['self', user ?? theme?.bubbleSelf],
    ['other', user ?? theme?.bubbleOther]
  ]
  for (const [side, spec] of sides) {
    if (!spec?.image) continue
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(spec.image)) continue
    const slice = Number.isFinite(spec.slice) ? Math.min(64, Math.max(1, Math.round(spec.slice))) : 8
    // 与 theme.rs 的 bubble.width 校验范围一致（1~600，默认 24）；此前前端下限 16 会把合法的窄边框悄悄改成 16
    const width = Number.isFinite(spec.width) ? Math.min(600, Math.max(1, Math.round(spec.width!))) : 24
    el.style.setProperty(`--bubble-${side}-image`, `url("${spec.image}")`)
    el.style.setProperty(`--bubble-${side}-slice`, `${slice}`)
    el.style.setProperty(`--bubble-${side}-width`, `${width}px`)
    el.classList.add(`has-bubble-${side}`)
  }
}

export function removeBubbleImages(): void {
  const el = root()
  for (const name of BUBBLE_VARS) el.style.removeProperty(name)
  el.classList.remove('has-bubble-self', 'has-bubble-other')
}

function removePluginFont(): void {
  document.getElementById(PLUGIN_FONT_ID)?.remove()
}

/**
 * 市场「装前预览」：只把颜色/尺寸/动效的预设数据值临时写进 DOM，不写缓存、不动气泡图和字体。
 * 退出预览由调用方走 store.applyActiveTheme() 恢复正式主题。
 */
export function applyThemePreview(payload: {
  colors?: Record<string, unknown>
  metrics?: Record<string, unknown>
  motion?: Record<string, unknown>
  layout?: Record<string, unknown>
}): void {
  const el = root()
  el.removeAttribute('data-theme')
  el.setAttribute('data-theme-plugin', 'preview')
  for (const key of Object.keys(CSS_VAR)) el.style.removeProperty(CSS_VAR[key])
  const colors = sanitizeColors(payload.colors)
  for (const [key, value] of Object.entries(colors)) {
    el.style.setProperty(CSS_VAR[key], value)
  }
  const metrics = sanitizeMetrics(payload.metrics)
  for (const [key, value] of Object.entries(metrics)) {
    el.style.setProperty(CSS_VAR[key], value)
  }
  applyMotion(sanitizeMotion(payload.motion))
  applyLayout(payload.layout || {})
}

function cacheTheme(cache: ThemeCache): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    // localStorage 不可用（隐私模式）时只是失去首屏预应用，不影响功能
  }
}

/**
 * 首屏预应用：main.tsx 在 React 渲染前同步调用，避免默认主题闪一下再变。
 * 只缓存颜色与内置主题标识，图片/字体体积大，仍由异步加载补齐。
 */
export function bootstrapThemeFromCache(): void {
  let cache: ThemeCache | null = null
  try {
    const raw = window.localStorage.getItem(CACHE_KEY)
    if (raw) cache = JSON.parse(raw) as ThemeCache
  } catch {
    cache = null
  }
  if (!cache || typeof cache.themeId !== 'string') return
  const el = root()
  if (!cache.plugin) {
    el.removeAttribute('data-theme-plugin')
    for (const key of Object.keys(CSS_VAR)) el.style.removeProperty(CSS_VAR[key])
    removeMotion()
    removeLayout()
    removeComponents()
    if (cache.themeId === 'dark' || cache.themeId === 'pink') {
      el.setAttribute('data-theme', cache.themeId)
    } else {
      el.removeAttribute('data-theme')
    }
    return
  }
  el.removeAttribute('data-theme')
  el.setAttribute('data-theme-plugin', cache.themeId)
  const colors = sanitizeColors(cache.colors)
  for (const [key, value] of Object.entries(colors)) el.style.setProperty(CSS_VAR[key], value)
  const metrics = sanitizeMetrics(cache.metrics)
  for (const [key, value] of Object.entries(metrics)) {
    if (/^\d{1,3}(\.\d{1,2})?px$/.test(value)) el.style.setProperty(CSS_VAR[key], value)
  }
  applyMotion(sanitizeMotion(cache.motion))
  applyLayout(cache.layout || {})
}
