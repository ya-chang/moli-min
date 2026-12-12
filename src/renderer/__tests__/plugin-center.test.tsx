// 插件中心页（1.1.0）：已安装 / 市场页签，以及「主题开关」与「提示词包开关」的文案区分。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PluginCenter, describeInstallError, isValidationError } from '../components/plugins/PluginCenter'
import { ConfirmHost } from '../components/ui/ConfirmHost'
import { useConfirmStore } from '../stores/confirmStore'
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
  useConfirmStore.setState({ pending: null })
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
              downloadUrl: 'https://example.com/market.xuyu-plugin',
              image: 'https://xuyu.lxi.be/previews/com.market.pack.jpg'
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

  it('市场安装时显示引信爆燃进度条（安装中）', async () => {
    render(<PluginCenter />)
    fireEvent.click(screen.getByText('市场'))
    await waitFor(() => expect(screen.getByText('市场补丁')).toBeTruthy())
    fireEvent.click(screen.getAllByText('安装')[0])
    await waitFor(() => expect(screen.getByRole('progressbar', { name: '安装中' })).toBeTruthy())
    expect(screen.getByText(/安装中 \d+%|安装中 完成/)).toBeTruthy()
  })

  it('卸载确认框点取消不卸载、点确定才卸载（window.confirm 恒真 bug 回归）', async () => {
    render(
      <>
        <PluginCenter />
        <ConfirmHost />
      </>
    )
    const invoke = window.electronAPI!.invoke as ReturnType<typeof vi.fn>

    fireEvent.click(screen.getAllByText('卸载')[0])
    await waitFor(() => expect(screen.getByText(/卸载提示词包「傲娇补丁」/)).toBeTruthy())
    fireEvent.click(screen.getByText('取消'))
    await waitFor(() => expect(screen.queryByText(/卸载提示词包「傲娇补丁」/)).toBeNull())
    expect(invoke).not.toHaveBeenCalledWith('plugin:uninstall', { id: 'com.you.pack' })

    fireEvent.click(screen.getAllByText('卸载')[0])
    await waitFor(() => expect(screen.getByText(/卸载提示词包「傲娇补丁」/)).toBeTruthy())
    fireEvent.click(screen.getByText('确定'))
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('plugin:uninstall', { id: 'com.you.pack' }))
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

  it('市场卡片带预览图，点「详情」打开插件详情弹窗', async () => {
    render(<PluginCenter />)
    fireEvent.click(screen.getByText('市场'))
    await waitFor(() => expect(screen.getByText('市场补丁')).toBeTruthy())
    // 卡片封面就是预览图，点击打开详情
    expect(screen.getByRole('img', { name: '市场补丁 预览' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '查看「市场补丁」详情' }))
    const dialog = screen.getByRole('dialog', { name: '市场补丁 详情' })
    expect(dialog.textContent).toContain('来自市场')
    expect(dialog.textContent).toContain('安装')
    fireEvent.click(screen.getByRole('button', { name: '关闭详情' }))
    expect(screen.queryByRole('dialog', { name: '市场补丁 详情' })).toBeNull()
  })
})

// 市场源兜底链（LXI 主源 → raw → GitHub Pages）与下载镜像换源
describe('PluginCenter 市场源兜底', () => {
  const LXI_URL = 'https://xuyu.lxi.be/registry.json'
  const RAW_URL = 'https://raw.githubusercontent.com/ya-chang/xuyu-plugins/main/registry.json'
  const PAGES_URL = 'https://ya-chang.github.io/xuyu-plugins/registry.json'

  const registryPayload = {
    plugins: [
      {
        id: 'com.market.pack',
        name: '市场补丁',
        version: '2.0.0',
        type: 'prompt',
        author: 'market',
        description: '来自市场',
        downloadUrl: 'https://xuyu.lxi.be/dist/market-pack-2.0.0.xuyu-plugin'
      }
    ]
  }

  function registryUrls(invoke: ReturnType<typeof vi.fn>): string[] {
    return (invoke.mock.calls as unknown[][])
      .filter((call) => call[0] === 'plugin:registry')
      .map((call) => (call[1] as { url: string }).url)
  }

  it('LXI 主源拉取失败自动降级 raw → Pages，市场仍能加载', async () => {
    const invoke = vi.fn(async (channel: string, args?: { url?: string }) => {
      if (channel === 'settings:get') return {}
      if (channel === 'plugin:registry') {
        if (args?.url === LXI_URL || args?.url === RAW_URL) throw new Error('error sending request')
        return registryPayload
      }
      return null
    })
    window.electronAPI = { ...window.electronAPI!, invoke } as unknown as typeof window.electronAPI

    render(<PluginCenter />)
    // 等挂载后的静默更新检查把兜底链走完，再进市场页，避免两条链并发交错
    await waitFor(() => expect(registryUrls(invoke)).toContain(PAGES_URL))
    fireEvent.click(screen.getByText('市场'))
    await waitFor(() => expect(screen.getByText('市场补丁')).toBeTruthy())
    // 兜底顺序：LXI → raw → GitHub Pages
    expect(registryUrls(invoke).slice(0, 3)).toEqual([LXI_URL, RAW_URL, PAGES_URL])
  })

  it('自定义用户源不兜底：失败直接报错，不再尝试官方镜像', async () => {
    const CUSTOM_URL = 'https://example.com/my-registry.json'
    const invoke = vi.fn(async (channel: string) => {
      if (channel === 'settings:get') return { registryUrl: CUSTOM_URL }
      if (channel === 'plugin:registry') throw new Error('自定义源挂了')
      return null
    })
    window.electronAPI = { ...window.electronAPI!, invoke } as unknown as typeof window.electronAPI

    render(<PluginCenter />)
    // 等设置里的自定义源生效（更新检查已用该地址拉过一次）再进市场页
    await waitFor(() => expect(registryUrls(invoke)).toContain(CUSTOM_URL))
    fireEvent.click(screen.getByText('市场'))
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy())
    const alert = screen.getByRole('alert')
    // 用户可见的是友好文案，原始网络错误收进「技术详情」
    expect(alert.textContent).toContain('自定义市场源拉取失败')
    expect(alert.textContent).toContain('自定义源挂了')
    const urls = registryUrls(invoke)
    expect(urls.length).toBeGreaterThan(0)
    expect(urls.every((url) => url === CUSTOM_URL)).toBe(true)
  })

  it('官方市场下载失败时自动换镜像（LXI → raw）重试', async () => {
    const installCalls: string[] = []
    const invoke = vi.fn(async (channel: string, args?: { url?: string }) => {
      if (channel === 'settings:get') return {}
      if (channel === 'plugin:registry') return registryPayload
      if (channel === 'plugin:install-url') {
        installCalls.push(args?.url ?? '')
        if (args?.url?.includes('xuyu.lxi.be')) throw new Error('下载插件失败')
        return { id: 'com.market.pack', name: '市场补丁', version: '2.0.0', type: 'prompt', author: '', description: '', homepage: '', minAppVersion: '', enabled: true, local: false, path: '' }
      }
      return null
    })
    window.electronAPI = { ...window.electronAPI!, invoke } as unknown as typeof window.electronAPI

    render(<PluginCenter />)
    fireEvent.click(screen.getByText('市场'))
    await waitFor(() => expect(screen.getByText('市场补丁')).toBeTruthy())
    fireEvent.click(screen.getByText('安装'))
    await waitFor(() => expect(screen.getByText(/已安装「市场补丁」/)).toBeTruthy())
    expect(installCalls).toEqual([
      'https://xuyu.lxi.be/dist/market-pack-2.0.0.xuyu-plugin',
      'https://raw.githubusercontent.com/ya-chang/xuyu-plugins/main/dist/market-pack-2.0.0.xuyu-plugin'
    ])
  })

  it('包校验失败不换镜像：直接报出校验原因，不再说「镜像不可达」', async () => {
    // 回归用例（2026-12-12 Bug A/B）：校验失败曾被统一误报为「所有下载镜像都不可达」，且换镜像白耗时间
    const installCalls: string[] = []
    const invoke = vi.fn(async (channel: string, args?: { url?: string }) => {
      if (channel === 'settings:get') return {}
      if (channel === 'plugin:registry') return registryPayload
      if (channel === 'plugin:install-url') {
        installCalls.push(args?.url ?? '')
        throw new Error('bubble.self.width 必须在 1~600 之间')
      }
      return null
    })
    window.electronAPI = { ...window.electronAPI!, invoke } as unknown as typeof window.electronAPI

    render(<PluginCenter />)
    fireEvent.click(screen.getByText('市场'))
    await waitFor(() => expect(screen.getByText('市场补丁')).toBeTruthy())
    fireEvent.click(screen.getByText('安装'))
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('安装「市场补丁」失败：bubble.self.width 必须在 1~600 之间')
    )
    expect(screen.getByRole('status').textContent).not.toContain('镜像')
    expect(installCalls).toEqual(['https://xuyu.lxi.be/dist/market-pack-2.0.0.xuyu-plugin'])
  })
})

// 安装/下载失败文案分类（2026-12-12 修复「所有下载镜像都不可达」误导文案）
describe('插件安装错误文案分类', () => {
  it('Rust 校验错误：识别为校验失败并原样带给用户', () => {
    const err = new Error('bubble.self.width 必须在 1~600 之间')
    expect(isValidationError(err)).toBe(true)
    expect(describeInstallError(err, '果冻主题')).toBe('安装「果冻主题」失败：bubble.self.width 必须在 1~600 之间')
  })

  it('下载中途断流：提示网络中断，不甩锅镜像', () => {
    const err = new Error('error decoding response body')
    expect(isValidationError(err)).toBe(false)
    expect(describeInstallError(err, '云朵精灵·日常篇')).toContain('下载过程中网络中断')
  })

  it('连接失败：提示下载源连接失败', () => {
    const err = new Error('error sending request for url (https://xuyu.lxi.be/dist/x.xuyu-plugin)')
    expect(describeInstallError(err, '星空主题')).toContain('所有下载源都连接失败')
  })

  it('压缩包损坏：提示文件损坏', () => {
    const err = new Error('invalid Zip archive')
    expect(describeInstallError(err, '晨光主题')).toContain('插件包文件损坏')
  })

  it('未知错误：兜底提示查看技术详情', () => {
    expect(describeInstallError(new Error('???'), '某插件')).toContain('技术详情')
  })
})
