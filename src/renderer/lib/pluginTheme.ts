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

/** 动效白名单：与 theme.rs 的 MOTION_PRESETS 一致。值只是预设名枚举，映射到内置 keyframes，不注入 CSS 文本。 */
export const THEME_MOTION_PRESETS: Record<string, readonly string[]> = {
  'bubble-enter': ['none', 'fade-rise', 'jelly', 'glass-float', 'pop'],
  toggle: ['default', 'apple', 'jelly', 'glass', 'metal', 'cyber'],
  'background-flow': ['none', 'aurora', 'sheen', 'scan', 'drift'],
  speed: ['slow', 'normal', 'fast']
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
  backgroundChat?: string
  bubbleSelf?: ThemeBubbleSpec
  bubbleOther?: ThemeBubbleSpec
  font?: { family: string; dataUrl: string }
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
  cacheTheme({ themeId, colors, metrics, motion, plugin: true })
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
    const width = Number.isFinite(spec.width) ? Math.min(600, Math.max(16, Math.round(spec.width!))) : 24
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
}
