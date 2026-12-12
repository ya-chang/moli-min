// src/renderer/stores/pluginStore.ts
// 插件中心与主题状态的唯一入口：安装/卸载/启停、主题单选落地、气泡图读写。
// 只信任后端返回的校验结果；前端这里不再做「猜测式」修补。

import { create } from 'zustand'
import {
  applyBuiltinTheme,
  applyBubbleImages,
  applyPluginTheme,
  type BubbleSpec,
  type ThemePayload
} from '../lib/pluginTheme'
import { applyParamsToPayload, type PluginParamValues } from '../lib/pluginParams'
import type { PromptPackLike } from '../lib/promptAssembly'

export interface PluginInfo {
  id: string
  name: string
  version: string
  type: 'theme' | 'prompt' | 'sticker-pack'
  author: string
  description: string
  homepage: string
  minAppVersion: string
  enabled: boolean
  local: boolean
  path: string
  prompt?: { name: string; rules: string; order: number }
}

interface BubbleState {
  exists: boolean
  dataUrl?: string
  slice: number
}

interface PluginListResult {
  plugins: PluginInfo[]
  activeTheme: string
}

interface ThemeSelectResult {
  theme: string
  payload?: ThemePayload
  enabled?: boolean
}

interface PluginStoreState {
  plugins: PluginInfo[]
  activeTheme: string
  themePayload: ThemePayload | null
  bubble: BubbleState
  loaded: boolean
  /** 可调参数自定义值（2026-12-12 契约扩展）：插件 id → 参数值，持久化在 settings.json */
  paramValues: Record<string, PluginParamValues>
  bootstrap: () => Promise<void>
  refresh: () => Promise<void>
  applyActiveTheme: () => Promise<void>
  selectTheme: (themeId: string) => Promise<void>
  setEnabled: (id: string, enabled: boolean) => Promise<void>
  installFile: (file: File) => Promise<PluginInfo>
  installUrl: (url: string) => Promise<PluginInfo>
  installDialog: () => Promise<PluginInfo>
  uninstall: (id: string) => Promise<void>
  saveBubble: (dataUrl: string, slice: number) => Promise<void>
  clearBubble: () => Promise<void>
  loadBubble: () => Promise<void>
  loadParamValues: () => Promise<void>
  setParamValues: (id: string, values: PluginParamValues) => Promise<void>
  createLocalPack: (name: string, rules: string, order?: number) => Promise<PluginInfo>
  updateLocalPack: (id: string, name: string, rules: string, order?: number) => Promise<PluginInfo>
  forkPack: (id: string, name?: string) => Promise<PluginInfo>
  exportPack: (id: string, fileName?: string) => Promise<string>
}

function api(): NonNullable<typeof window.electronAPI> {
  const bridge = window.electronAPI
  if (!bridge) throw new Error('IPC 不可用，请重启应用后重试')
  return bridge
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return window.btoa(binary)
}

function userBubbleSpec(bubble: BubbleState): BubbleSpec | null {
  if (!bubble.exists || !bubble.dataUrl) return null
  return { image: bubble.dataUrl, slice: bubble.slice, width: 24 }
}

/** 把插件参数自定义值合并进主题载荷；无自定义时原样返回。
 * themePayload 始终保存「包内原始载荷」，合并只发生在应用到 DOM 的一刻。 */
function mergedPayload(
  themeId: string,
  payload: ThemePayload,
  paramValues: Record<string, PluginParamValues>
): ThemePayload {
  if (!themeId.startsWith('plugin:')) return payload
  const values = paramValues[themeId.slice('plugin:'.length)]
  if (!values || !payload.params?.length) return payload
  return applyParamsToPayload(payload, payload.params, values)
}

export const usePluginStore = create<PluginStoreState>((set, get) => ({
  plugins: [],
  activeTheme: 'default',
  themePayload: null,
  bubble: { exists: false, slice: 8 },
  loaded: false,
  paramValues: {},

  refresh: async () => {
    const result = (await api().invoke('plugin:list')) as PluginListResult | null
    set({
      plugins: Array.isArray(result?.plugins) ? result!.plugins : [],
      activeTheme: result?.activeTheme || 'default',
      loaded: true
    })
  },

  applyActiveTheme: async () => {
    const { activeTheme, bubble, paramValues } = get()
    if (activeTheme.startsWith('plugin:')) {
      try {
        const payload = (await api().invoke('plugin:theme', {
          id: activeTheme.slice('plugin:'.length)
        })) as ThemePayload
        set({ themePayload: payload })
        const merged = mergedPayload(activeTheme, payload, paramValues)
        applyPluginTheme(activeTheme, merged)
        applyBubbleImages(userBubbleSpec(bubble), merged)
        return
      } catch (error) {
        // 主题插件损坏/被删时退回默认，绝不把界面留在半套变量里
        console.warn('[plugin] 主题加载失败，回退默认：', errorMessage(error))
        set({ themePayload: null, activeTheme: 'default' })
      }
    }
    set({ themePayload: null })
    applyBuiltinTheme(get().activeTheme)
    applyBubbleImages(userBubbleSpec(get().bubble), null)
  },

  bootstrap: async () => {
    await Promise.all([get().refresh(), get().loadBubble(), get().loadParamValues()])
    await get().applyActiveTheme()
  },

  loadBubble: async () => {
    try {
      const result = (await api().invoke('bubble:info')) as
        | { exists?: boolean; dataUrl?: string; slice?: number }
        | null
      set({
        bubble: {
          exists: Boolean(result?.exists),
          dataUrl: result?.dataUrl,
          slice: typeof result?.slice === 'number' ? result.slice : 8
        }
      })
    } catch (error) {
      console.warn('[plugin] bubble:info failed:', errorMessage(error))
    }
  },

  selectTheme: async (themeId) => {
    const result = (await api().invoke('theme:select', { id: themeId })) as ThemeSelectResult
    const nextTheme = result?.theme || themeId
    const payload = result?.payload
    set({ activeTheme: nextTheme, themePayload: payload || null })
    if (payload) {
      const merged = mergedPayload(nextTheme, payload, get().paramValues)
      applyPluginTheme(nextTheme, merged)
      applyBubbleImages(userBubbleSpec(get().bubble), merged)
    } else {
      applyBuiltinTheme(nextTheme)
      applyBubbleImages(userBubbleSpec(get().bubble), null)
    }
    await get().refresh()
  },

  setEnabled: async (id, enabled) => {
    const result = (await api().invoke('plugin:set-enabled', { id, enabled })) as
      | ThemeSelectResult
      | null
    if (result?.payload) {
      set({ activeTheme: result.theme, themePayload: result.payload })
      const merged = mergedPayload(result.theme, result.payload, get().paramValues)
      applyPluginTheme(result.theme, merged)
      applyBubbleImages(userBubbleSpec(get().bubble), merged)
    } else if (typeof result?.theme === 'string' && result.theme !== get().activeTheme) {
      set({ activeTheme: result.theme, themePayload: null })
      applyBuiltinTheme(result.theme)
      applyBubbleImages(userBubbleSpec(get().bubble), null)
    }
    await get().refresh()
  },

  installFile: async (file) => {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (bytes.length > 20 * 1024 * 1024) throw new Error('插件包超过 20 MB，已拒绝安装')
    const info = (await api().invoke('plugin:install-data', {
      data: toBase64(bytes),
      fileName: file.name
    })) as PluginInfo
    await get().refresh()
    return info
  },

  installUrl: async (url) => {
    const info = (await api().invoke('plugin:install-url', { url })) as PluginInfo
    await get().refresh()
    return info
  },

  installDialog: async () => {
    const info = (await api().invoke('plugin:install-dialog')) as PluginInfo
    await get().refresh()
    return info
  },

  uninstall: async (id) => {
    await api().invoke('plugin:uninstall', { id })
    await get().refresh()
    await get().applyActiveTheme()
  },

  saveBubble: async (dataUrl, slice) => {
    await api().invoke('bubble:save', { dataUrl, slice })
    set({ bubble: { exists: true, dataUrl, slice } })
    applyBubbleImages({ image: dataUrl, slice, width: 24 }, get().themePayload)
  },

  clearBubble: async () => {
    await api().invoke('bubble:clear')
    set({ bubble: { exists: false, dataUrl: undefined, slice: get().bubble.slice } })
    applyBubbleImages(null, get().themePayload)
  },

  loadParamValues: async () => {
    try {
      const settings = (await api().invoke('settings:get')) as Record<string, unknown> | null
      const raw = settings?.pluginParams
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        set({ paramValues: raw as Record<string, PluginParamValues> })
      }
    } catch (error) {
      console.warn('[plugin] 参数设置读取失败：', errorMessage(error))
    }
  },

  setParamValues: async (id, values) => {
    const paramValues = { ...get().paramValues, [id]: values }
    set({ paramValues })
    // 持久化：settings.json 原子写，卸载后残留键无害（安装回来自动生效）
    try {
      await api().invoke('settings:update', { pluginParams: paramValues })
    } catch (error) {
      console.warn('[plugin] 参数设置保存失败：', errorMessage(error))
    }
    const { activeTheme, themePayload } = get()
    if (themePayload && activeTheme === `plugin:${id}`) {
      const merged = mergedPayload(activeTheme, themePayload, paramValues)
      applyPluginTheme(activeTheme, merged)
      applyBubbleImages(userBubbleSpec(get().bubble), merged)
    }
  },

  createLocalPack: async (name, rules, order = 0) => {
    const info = (await api().invoke('plugin:create-local', { name, rules, order })) as PluginInfo
    await get().refresh()
    return info
  },

  updateLocalPack: async (id, name, rules, order = 0) => {
    const info = (await api().invoke('plugin:update-local', {
      id,
      name,
      rules,
      order
    })) as PluginInfo
    await get().refresh()
    return info
  },

  forkPack: async (id, name = '') => {
    const info = (await api().invoke('plugin:fork', { id, name })) as PluginInfo
    await get().refresh()
    return info
  },

  exportPack: async (id, fileName = 'plugin') => {
    const result = (await api().invoke('plugin:export', { id, fileName })) as { path?: string }
    return result?.path || ''
  }
}))

/** 把角色启用的 pack id 解析成可拼 prompt 的内容，忽略已卸载/被停用的包。 */
export function resolvePromptPacks(ids: string[]): PromptPackLike[] {
  if (!ids?.length) return []
  const plugins = usePluginStore.getState().plugins
  const result: PromptPackLike[] = []
  for (const id of ids) {
    const plugin = plugins.find((item) => item.id === id && item.type === 'prompt')
    if (!plugin || !plugin.prompt) continue
    // 插件中心里关掉「可用」开关后，不再参与任何角色的 prompt
    if (!plugin.enabled) continue
    result.push({ id: plugin.id, name: plugin.prompt.name, rules: plugin.prompt.rules, order: plugin.prompt.order })
  }
  return result
}

/** 只返回提示词类型的插件，按名称排序。 */
export function promptPlugins(plugins: PluginInfo[]): PluginInfo[] {
  return plugins.filter((plugin) => plugin.type === 'prompt')
}
