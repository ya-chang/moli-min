// 插件 store（1.1.0）：安装 / 启停 / 主题单选落地 / 气泡图 / 错误透传。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resolvePromptPacks, usePluginStore, type PluginInfo } from '../stores/pluginStore'

const PROMPT_PLUGIN: PluginInfo = {
  id: 'com.you.pack',
  name: '傲娇补丁',
  version: '1.0.0',
  type: 'prompt',
  author: 'you',
  description: '让角色更傲娇',
  homepage: '',
  minAppVersion: '1.1.0',
  enabled: true,
  local: false,
  path: 'C:/data/plugins/com.you.pack',
  prompt: { name: '傲娇补丁', rules: '不许直接说喜欢', order: 3 }
}

const THEME_PLUGIN: PluginInfo = {
  id: 'com.you.sakura',
  name: '樱花气泡',
  version: '1.0.0',
  type: 'theme',
  author: 'you',
  description: '粉色樱花主题',
  homepage: '',
  minAppVersion: '1.1.0',
  enabled: true,
  local: false,
  path: 'C:/data/plugins/com.you.sakura'
}

function setApi(handler: (channel: string, params?: Record<string, unknown>) => unknown): void {
  window.electronAPI = {
    invoke: vi.fn(async (channel: string, params?: Record<string, unknown>) => handler(channel, params)),
    send: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    minimize: vi.fn(),
    maximize: vi.fn(),
    close: vi.fn()
  } as unknown as typeof window.electronAPI
}

beforeEach(() => {
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.removeAttribute('data-theme-plugin')
  document.documentElement.removeAttribute('style')
  document.documentElement.className = ''
  window.localStorage.clear()
  usePluginStore.setState({
    plugins: [],
    activeTheme: 'default',
    themePayload: null,
    bubble: { exists: false, slice: 8 },
    loaded: false
  })
})

describe('pluginStore.bootstrap', () => {
  it('加载插件列表、应用插件主题并叠加用户气泡图', async () => {
    setApi((channel) => {
      if (channel === 'plugin:list') {
        return { plugins: [PROMPT_PLUGIN, THEME_PLUGIN], activeTheme: 'plugin:com.you.sakura' }
      }
      if (channel === 'plugin:theme') {
        return { colors: { 'primary-color': '#FF6B9D' }, metrics: { 'bubble-radius': '12px' } }
      }
      if (channel === 'bubble:info') {
        return { exists: true, dataUrl: 'data:image/png;base64,USER', slice: 9 }
      }
      return null
    })
    await usePluginStore.getState().bootstrap()
    expect(usePluginStore.getState().plugins).toHaveLength(2)
    expect(document.documentElement.style.getPropertyValue('--primary-color')).toBe('#FF6B9D')
    expect(document.documentElement.classList.contains('has-bubble-self')).toBe(true)
    expect(document.documentElement.style.getPropertyValue('--bubble-self-slice')).toBe('9')
  })

  it('主题插件加载失败时回退默认，不把界面留在半套变量里', async () => {
    setApi((channel) => {
      if (channel === 'plugin:list') {
        return { plugins: [THEME_PLUGIN], activeTheme: 'plugin:com.you.sakura' }
      }
      if (channel === 'plugin:theme') throw new Error('theme.json 已损坏')
      if (channel === 'bubble:info') return { exists: false, slice: 8 }
      return null
    })
    await usePluginStore.getState().bootstrap()
    expect(usePluginStore.getState().activeTheme).toBe('default')
    expect(document.documentElement.getAttribute('data-theme-plugin')).toBeNull()
  })
})

describe('pluginStore.selectTheme', () => {
  it('选中内置主题时清掉插件变量，并把单选结果写回状态', async () => {
    setApi((channel) => {
      if (channel === 'theme:select') return { theme: 'pink' }
      if (channel === 'plugin:list') return { plugins: [], activeTheme: 'pink' }
      return null
    })
    await usePluginStore.getState().selectTheme('pink')
    expect(usePluginStore.getState().activeTheme).toBe('pink')
    expect(document.documentElement.getAttribute('data-theme')).toBe('pink')
  })
})

describe('pluginStore 安装与卸载', () => {
  it('本地文件转 base64 后走 install-data，并刷新列表', async () => {
    const calls: Array<{ channel: string; params?: Record<string, unknown> }> = []
    setApi((channel, params) => {
      calls.push({ channel, params })
      if (channel === 'plugin:install-data') return PROMPT_PLUGIN
      if (channel === 'plugin:list') return { plugins: [PROMPT_PLUGIN], activeTheme: 'default' }
      return null
    })
    const file = {
      name: 'pack.xuyu-plugin',
      arrayBuffer: async () => new Uint8Array([80, 75, 3, 4]).buffer
    } as unknown as File
    const info = await usePluginStore.getState().installFile(file)
    expect(info.id).toBe('com.you.pack')
    const installCall = calls.find((call) => call.channel === 'plugin:install-data')
    expect(typeof installCall?.params?.data).toBe('string')
    expect(usePluginStore.getState().plugins).toHaveLength(1)
  })

  it('卸载被引用的提示词包时把后端错误原样抛出（UI 用来提示角色名）', async () => {
    setApi((channel) => {
      if (channel === 'plugin:uninstall') throw new Error('提示词包仍被以下角色启用：小薇')
      return null
    })
    await expect(usePluginStore.getState().uninstall('com.you.pack')).rejects.toThrow('小薇')
  })
})

describe('resolvePromptPacks', () => {
  it('只返回已安装、已启用且属于提示词类型的包', () => {
    usePluginStore.setState({
      plugins: [
        PROMPT_PLUGIN,
        { ...PROMPT_PLUGIN, id: 'com.you.off', enabled: false, prompt: { name: '关掉的', rules: 'x', order: 0 } },
        THEME_PLUGIN
      ]
    })
    const packs = resolvePromptPacks(['com.you.pack', 'com.you.off', 'com.you.sakura', 'missing'])
    expect(packs).toHaveLength(1)
    expect(packs[0].rules).toBe('不许直接说喜欢')
  })
})
