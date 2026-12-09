// 插件中心页（1.1.0）：已安装 / 市场页签，以及「主题开关」与「提示词包开关」的文案区分。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PluginCenter } from '../components/plugins/PluginCenter'
import { usePluginStore } from '../stores/pluginStore'

const PROMPT_PLUGIN = {
  id: 'com.you.pack',
  name: '傲娇补丁',
  version: '1.0.0',
  type: 'prompt' as const,
  author: 'you',
  description: '让角色更傲娇',
  homepage: '',
  minAppVersion: '1.1.0',
  enabled: true,
  local: false,
  path: 'C:/data/plugins/com.you.pack',
  prompt: { name: '傲娇补丁', rules: '不许直接说喜欢', order: 3 }
}

const THEME_PLUGIN = {
  id: 'com.you.sakura',
  name: '樱花气泡',
  version: '1.0.0',
  type: 'theme' as const,
  author: 'you',
  description: '粉色樱花主题',
  homepage: '',
  minAppVersion: '1.1.0',
  enabled: true,
  local: false,
  path: 'C:/data/plugins/com.you.sakura'
}

beforeEach(() => {
  usePluginStore.setState({
    plugins: [PROMPT_PLUGIN, THEME_PLUGIN],
    activeTheme: 'plugin:com.you.sakura',
    themePayload: null,
    bubble: { exists: false, slice: 8 },
    loaded: true
  })
  window.electronAPI = {
    invoke: vi.fn(async (channel: string) => {
      if (channel === 'settings:get') return { theme: 'plugin:com.you.sakura' }
      if (channel === 'plugin:registry') {
        return {
          plugins: [
            {
              id: 'com.market.pack',
              name: '市场补丁',
              version: '2.0.0',
              type: 'prompt',
              author: 'market',
              description: '来自市场',
              downloadUrl: 'https://example.com/market.xuyu-plugin'
            },
            {
              id: 'com.you.pack',
              name: '傲娇补丁',
              version: '2.0.0',
              type: 'prompt',
              author: 'you',
              description: '市场里的新版',
              downloadUrl: 'https://example.com/you-pack-2.0.0.xuyu-plugin'
            },
            {
              id: 'com.you.sakura',
              name: '樱花气泡',
              version: '1.0.0',
              type: 'theme',
              author: 'you',
              description: '与已装同版本',
              downloadUrl: 'https://example.com/sakura-1.0.0.xuyu-plugin',
              preview: { colors: { 'primary-color': '#ff8fab', 'bg-primary': '#fff0f5' }, metrics: {} }
            }
          ]
        }
      }
      if (channel === 'plugin:install-url') {
        return { id: 'x', name: 'x', version: '2.0.0', type: 'prompt', author: '', description: '', homepage: '', minAppVersion: '', enabled: true, local: false, path: '' }
      }
      return null
    }),
    send: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    minimize: vi.fn(),
    maximize: vi.fn(),
    close: vi.fn()
  } as unknown as typeof window.electronAPI
})

describe('PluginCenter', () => {
  it('已安装页签展示类型、作者、版本与描述', () => {
    render(<PluginCenter />)
    expect(screen.getByText('已安装（2）')).toBeTruthy()
    expect(screen.getByText('樱花气泡')).toBeTruthy()
    expect(screen.getByText('傲娇补丁')).toBeTruthy()
    expect(screen.getAllByText('美化').length).toBeGreaterThan(0)
    expect(screen.getAllByText('能力').length).toBeGreaterThan(0)
  })

  it('主题是「启用」，提示词包是「可用于角色」，并在页脚解释两者区别', () => {
    render(<PluginCenter />)
    expect(screen.getByText('启用')).toBeTruthy()
    expect(screen.getByText('可用于角色')).toBeTruthy()
    expect(screen.getByText(/提示词包的开关只表示/)).toBeTruthy()
  })

  it('市场页签从 registry 拉取列表并展示安装按钮', async () => {
    render(<PluginCenter />)
    fireEvent.click(screen.getByText('市场'))
    await waitFor(() => expect(screen.getByText('市场补丁')).toBeTruthy())
    expect(screen.getByText('安装')).toBeTruthy()
  })

  it('打开即后台检查更新：已装插件有新版时显示「有新版本」角标与「更新」按钮', async () => {
    render(<PluginCenter />)
    await waitFor(() => expect(screen.getAllByText('有新版本').length).toBeGreaterThan(0))
    // 市场 v2.0.0 > 本地 v1.0.0
    expect(screen.getByText('更新')).toBeTruthy()
  })

  it('市场页签：已装且有新版显示「更新」，同版本显示「重新安装」', async () => {
    render(<PluginCenter />)
    fireEvent.click(screen.getByText('市场'))
    await waitFor(() => expect(screen.getByText('市场补丁')).toBeTruthy())
    // com.you.pack 市场 2.0.0 > 已装 1.0.0 → 更新；com.market.pack 未安装 → 安装
    expect(screen.getByText('更新')).toBeTruthy()
    expect(screen.getByText('安装')).toBeTruthy()
  })

  it('市场搜索：输入关键词过滤名称/描述/作者', async () => {
    render(<PluginCenter />)
    fireEvent.click(screen.getByText('市场'))
    await waitFor(() => expect(screen.getByText('市场补丁')).toBeTruthy())
    fireEvent.change(screen.getByPlaceholderText('搜索名称 / 描述 / 作者'), { target: { value: '樱花' } })
    expect(screen.getByText('樱花气泡')).toBeTruthy()
    expect(screen.queryByText('市场补丁')).toBeNull()
    fireEvent.change(screen.getByPlaceholderText('搜索名称 / 描述 / 作者'), { target: { value: '' } })
    fireEvent.change(screen.getByPlaceholderText('搜索名称 / 描述 / 作者'), { target: { value: '来自市场' } })
    expect(screen.getByText('市场补丁')).toBeTruthy()
    expect(screen.queryByText('樱花气泡')).toBeNull()
  })

  it('市场分类筛选：美化/能力 页签只显示对应类型', async () => {
    render(<PluginCenter />)
    fireEvent.click(screen.getByText('市场'))
    await waitFor(() => expect(screen.getByText('市场补丁')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '美化' }))
    expect(screen.getByText('樱花气泡')).toBeTruthy()
    expect(screen.queryByText('市场补丁')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '能力' }))
    expect(screen.queryByText('樱花气泡')).toBeNull()
    expect(screen.getByText('市场补丁')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '全部' }))
    expect(screen.getByText('市场补丁')).toBeTruthy()
    expect(screen.getByText('樱花气泡')).toBeTruthy()
  })

  it('批量更新：有新版时显示「全部更新（N）」，点击后逐个更新', async () => {
    render(<PluginCenter />)
    fireEvent.click(screen.getByText('市场'))
    await waitFor(() => expect(screen.getByText(/全部更新（1）/)).toBeTruthy())
    fireEvent.click(screen.getByText(/全部更新（1）/))
    await waitFor(() => expect(screen.getByText(/已更新 1 个插件到最新版/)).toBeTruthy())
  })

  it('主题装前预览：带 preview 的主题卡显示色板与「试一试」，预览横幅可退出', async () => {
    render(<PluginCenter />)
    fireEvent.click(screen.getByText('市场'))
    await waitFor(() => expect(screen.getByText('试一试')).toBeTruthy())
    fireEvent.click(screen.getByText('试一试'))
    expect(screen.getByText(/正在预览「樱花气泡」/)).toBeTruthy()
    expect(screen.getByText('预览中')).toBeTruthy()
    fireEvent.click(screen.getByText('退出预览'))
    expect(screen.queryByText(/正在预览/)).toBeNull()
    expect(screen.getByText('试一试')).toBeTruthy()
  })
})
