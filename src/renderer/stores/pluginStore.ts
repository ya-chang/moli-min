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

export const usePluginStore = create<PluginStoreState>((set, get) => ({
  plugins: [],
  activeTheme: 'default',
  themePayload: null,
  bubble: { exists: false, slice: 8 },
  loaded: false,

  refresh: async () => {
    const result = (await api().invoke('plugin:list')) as PluginListResult | null
    set({
      plugins: Array.isArray(result?.plugins) ? result!.plugins : [],
      activeTheme: result?.activeTheme || 'default',
      loaded: true
    })
  },

  applyActiveTheme: async () => {
    const { activeTheme, bubble } = get()
    if (activeTheme.startsWith('plugin:')) {
      try {
        const payload = (await api().invoke('plugin:theme', {
          id: activeTheme.slice('plugin:'.length)
        })) as ThemePayload
        set({ themePayload: payload })
        applyPluginTheme(activeTheme, payload)
        applyBubbleImages(userBubbleSpec(bubble), payload)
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
    await Promise.all([get().refresh(), get().loadBubble()])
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
      applyPluginTheme(nextTheme, payload)
      applyBubbleImages(userBubbleSpec(get().bubble), payload)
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
      applyPluginTheme(result.theme, result.payload)
      applyBubbleImages(userBubbleSpec(get().bubble), result.payload)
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
