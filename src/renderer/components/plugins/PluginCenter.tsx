// src/renderer/components/plugins/PluginCenter.tsx
// 插件中心：已安装 / 市场两个页签 + 三种安装方式（拖入、本地文件、URL）。
// 主题包是全局单选；提示词包这里的开关只表示「可用于角色」，实际对谁生效在角色详情里控制。

import { useEffect, useMemo, useRef, useState } from 'react'
import { usePluginStore, type PluginInfo } from '../../stores/pluginStore'
import { confirmAction } from '../../stores/confirmStore'
import { applyThemePreview, type ThemePayload } from '../../lib/pluginTheme'
import { PluginInstallDialog } from './PluginInstallDialog'
import { PluginParamPanel } from './PluginParamPanel'
import { FuseProgressBar } from './FuseProgressBar'
import { MinimizeIcon, MaximizeIcon, CloseIcon } from '../icons/Icons'
import './PluginCenter.css'

// 市场源：LXI 站点托管主源（xuyu.lxi.be）；拉取/下载失败或超时自动静默降级 GitHub 兜底
// （raw → GitHub Pages），对用户透明，切换记录打在 console 便于排查。自定义用户源不兜底。
const DEFAULT_REGISTRY_URL = 'https://xuyu.lxi.be/registry.json'
const FALLBACK_REGISTRY_URLS = [
  'https://raw.githubusercontent.com/ya-chang/xuyu-plugins/main/registry.json',
  'https://ya-chang.github.io/xuyu-plugins/registry.json'
]
const OFFICIAL_REGISTRY_URLS = [DEFAULT_REGISTRY_URL, ...FALLBACK_REGISTRY_URLS]

interface RegistryEntry {
  id: string
  name: string
  version: string
  type: 'theme' | 'prompt' | 'sticker-pack'
  author?: string
  description?: string
  homepage?: string
  downloadUrl: string
  image?: string
  preview?: {
    colors?: Record<string, string>
    metrics?: Record<string, string>
    motion?: Record<string, string>
    layout?: Record<string, string>
  }
}

function versionParts(version: string): number[] {
  return version.split('.').map((part) => Number.parseInt(part, 10) || 0)
}

function isNewer(candidate: string, current: string): boolean {
  const left = versionParts(candidate)
  const right = versionParts(current)
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const a = left[index] ?? 0
    const b = right[index] ?? 0
    if (a !== b) return a > b
  }
  return false
}

function parseRegistry(value: unknown): RegistryEntry[] {
  const raw = Array.isArray(value)
    ? value
    : Array.isArray((value as { plugins?: unknown })?.plugins)
      ? ((value as { plugins: unknown[] }).plugins)
      : []
  const entries: RegistryEntry[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const type =
      record.type === 'theme' || record.type === 'prompt' || record.type === 'sticker-pack'
        ? record.type
        : null
    const downloadUrl = typeof record.downloadUrl === 'string' ? record.downloadUrl : ''
    if (!type || !downloadUrl) continue
    const previewRaw =
      (record.preview as
        | { colors?: unknown; metrics?: unknown; motion?: unknown; layout?: unknown }
        | undefined) ?? {}
    entries.push({
      id: String(record.id ?? ''),
      name: String(record.name ?? '未命名插件'),
      version: String(record.version ?? '0.0.0'),
      type,
      author: typeof record.author === 'string' ? record.author : '',
      description: typeof record.description === 'string' ? record.description : '',
      homepage: typeof record.homepage === 'string' ? record.homepage : '',
      downloadUrl,
      image: typeof record.image === 'string' ? record.image : '',
      preview:
        previewRaw.colors && typeof previewRaw.colors === 'object'
          ? {
              colors: previewRaw.colors as Record<string, string>,
              metrics: (previewRaw.metrics ?? {}) as Record<string, string>,
              motion:
                previewRaw.motion && typeof previewRaw.motion === 'object'
                  ? (previewRaw.motion as Record<string, string>)
                  : undefined,
              layout:
                previewRaw.layout && typeof previewRaw.layout === 'object'
                  ? (previewRaw.layout as Record<string, string>)
                  : undefined
            }
          : undefined
    })
  }
  return entries
}

function typeLabel(type: PluginInfo['type']): string {
  return type === 'theme' ? '美化' : type === 'sticker-pack' ? '表情' : '能力'
}

// 官方源按 LXI → raw → GitHub Pages 顺序兜底；自定义用户源只试一次，失败直接报错
async function fetchRegistryChain(url: string): Promise<unknown> {
  const chain = OFFICIAL_REGISTRY_URLS.includes(url) ? OFFICIAL_REGISTRY_URLS : [url]
  let lastError: unknown = new Error('拉取插件市场失败')
  for (let index = 0; index < chain.length; index += 1) {
    try {
      return await window.electronAPI?.invoke('plugin:registry', { url: chain[index] })
    } catch (err) {
      lastError = err
      if (index + 1 < chain.length) {
        console.warn(`[插件市场] 拉取失败，静默降级 ${chain[index]} → ${chain[index + 1]}：`, err)
      }
    }
  }
  throw lastError
}

// 插件包镜像：官方市场域名的同一文件路径换主机重试（LXI → raw → Pages），其余地址原样单试
function marketMirrorUrls(url: string): string[] {
  try {
    const parsed = new URL(url)
    let path = ''
    if (parsed.host === 'xuyu.lxi.be') {
      path = parsed.pathname
    } else if (parsed.host === 'ya-chang.github.io' && parsed.pathname.startsWith('/xuyu-plugins')) {
      path = parsed.pathname.slice('/xuyu-plugins'.length)
    } else if (
      parsed.host === 'raw.githubusercontent.com' &&
      parsed.pathname.startsWith('/ya-chang/xuyu-plugins/main')
    ) {
      path = parsed.pathname.slice('/ya-chang/xuyu-plugins/main'.length)
    } else {
      return [url]
    }
    if (!path.startsWith('/')) path = `/${path}`
    return [
      `https://xuyu.lxi.be${path}`,
      `https://raw.githubusercontent.com/ya-chang/xuyu-plugins/main${path}`,
      `https://ya-chang.github.io/xuyu-plugins${path}`
    ]
  } catch {
    return [url]
  }
}

function rawErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

// 安装/下载失败的用户文案：区分「包校验失败」「下载中断」「连接不上」「文件损坏」。
// 修复：此前不管什么原因都报「所有下载镜像都不可达」，弱网中断/包校验失败都被误导（2026-12-12）。
const CJK_PATTERN = /[一-龥]/
const VALIDATION_PATTERN = /必须|不合法|不是合法|缺少|不允许|不正确|为空|超过|未知|重复|太大|太小|拒收|不存在/
const NETWORK_INTERRUPT_PATTERN = /decoding|unexpected eof|broken|reset|partial|stream|timed?\s*out|timeout|incomplete/i
const CONNECT_PATTERN = /error sending|connection|dns|unreachable|refused|resolve|socket/i
const CORRUPT_PATTERN = /zip|archive|invalid|corrupt|signature/i

/** Rust 侧的插件包校验信息是中文且含校验措辞，网络库错误是英文——据此区分两类失败 */
export function isValidationError(err: unknown): boolean {
  const raw = rawErrorMessage(err)
  return CJK_PATTERN.test(raw) && VALIDATION_PATTERN.test(raw)
}

/** 生成安装/下载失败的用户可读文案（含插件名，不甩锅镜像） */
export function describeInstallError(err: unknown, name: string): string {
  const raw = rawErrorMessage(err)
  if (isValidationError(err)) return `安装「${name}」失败：${raw}`
  if (NETWORK_INTERRUPT_PATTERN.test(raw)) {
    return `下载「${name}」失败：下载过程中网络中断（文件较大时容易发生），请稍后重试。`
  }
  if (CONNECT_PATTERN.test(raw)) {
    return `下载「${name}」失败：所有下载源都连接失败，请检查网络后重试。`
  }
  if (CORRUPT_PATTERN.test(raw)) {
    return `安装「${name}」失败：插件包文件损坏或格式不正确，请联系插件作者。`
  }
  return `安装「${name}」失败：请展开「技术详情」查看原因。`
}

// registry 里的图片/预览图地址同样按 LXI → raw → Pages 镜像换源，失败即隐藏占位
function previewImageChain(url: string): string[] {
  return [...new Set(marketMirrorUrls(url))]
}

const COLOR_LABELS: Record<string, string> = {
  'primary-color': '主色',
  'primary-hover': '悬停',
  'bg-primary': '背景',
  'bg-secondary': '次级背景',
  'bubble-self': '我的气泡',
  'bubble-other': '对方气泡',
  'text-primary': '正文',
  'text-secondary': '次要文字',
  'border-color': '描边'
}

const MOTION_LABELS: Record<string, string> = {
  'bubble-enter': '气泡入场',
  toggle: '开关动效',
  'background-flow': '背景流动',
  speed: '速度'
}

export function PluginCenter(): React.JSX.Element {
  const plugins = usePluginStore((s) => s.plugins)
  const loaded = usePluginStore((s) => s.loaded)
  const setEnabled = usePluginStore((s) => s.setEnabled)
  const uninstall = usePluginStore((s) => s.uninstall)
  const exportPack = usePluginStore((s) => s.exportPack)
  const forkPack = usePluginStore((s) => s.forkPack)
  const installUrl = usePluginStore((s) => s.installUrl)
  const installFile = usePluginStore((s) => s.installFile)
  const refresh = usePluginStore((s) => s.refresh)

  const [tab, setTab] = useState<'installed' | 'market'>('installed')
  const [showInstall, setShowInstall] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  // 安装进度条（2026-12-12 引信爆燃风格）：installUrl 无下载进度回调，
  // 进度是动画式伪进度（起步→逼近 90%→完成瞬时 100%），只做安装中的视觉反馈
  const [installingId, setInstallingId] = useState('')
  const [installPercent, setInstallPercent] = useState(0)
  const fuseTimerRef = useRef<number | null>(null)
  const [registryUrl, setRegistryUrl] = useState(DEFAULT_REGISTRY_URL)
  const [registryEntries, setRegistryEntries] = useState<RegistryEntry[]>([])
  const [marketBusy, setMarketBusy] = useState(false)
  const [marketError, setMarketError] = useState('')
  const [marketErrorDetail, setMarketErrorDetail] = useState('')
  const [errorDetail, setErrorDetail] = useState('')
  const [detailEntry, setDetailEntry] = useState<RegistryEntry | null>(null)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | 'theme' | 'prompt' | 'sticker-pack'>('all')
  const [previewEntry, setPreviewEntry] = useState<RegistryEntry | null>(null)
  const previewEntryRef = useRef<RegistryEntry | null>(null)
  previewEntryRef.current = previewEntry
  const [paramTarget, setParamTarget] = useState<{ id: string; name: string; payload: ThemePayload } | null>(null)
  const [batchRunning, setBatchRunning] = useState(false)
  const applyActiveTheme = usePluginStore((s) => s.applyActiveTheme)

  // 静默拉一次 registry，只为更新角标；失败不打扰用户（兜底链在 fetchRegistryChain 里静默降级）
  const checkUpdates = async (url: string): Promise<void> => {
    try {
      const value = await fetchRegistryChain(url)
      setRegistryEntries(parseRegistry(value))
    } catch {
      /* 更新提示只是锦上添花 */
    }
  }

  useEffect(() => {
    let cancelled = false
    window.electronAPI?.invoke('settings:get').then((result) => {
      if (cancelled) return
      const saved = (result as { registryUrl?: unknown } | null)?.registryUrl
      // 官方地址（含旧版默认值）一律回到 LXI 主源走兜底链；自定义用户源保持不动
      const trimmed = typeof saved === 'string' ? saved.trim() : ''
      const url = trimmed && !OFFICIAL_REGISTRY_URLS.includes(trimmed) ? trimmed : DEFAULT_REGISTRY_URL
      setRegistryUrl(url)
      // 打开即后台检查一次更新角标，不切到市场页也能看到「有新版本」
      void checkUpdates(url)
    }).catch(() => {})
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 关掉插件中心（组件卸载）时如果还在预览，恢复正式主题，绝不把预览留在界面上
  useEffect(() => {
    return () => {
      if (previewEntryRef.current) void usePluginStore.getState().applyActiveTheme()
    }
  }, [])

  const notify = (text: string): void => {
    setError('')
    setErrorDetail('')
    setMessage(text)
    window.setTimeout(() => setMessage(''), 4000)
  }

  const reportError = (err: unknown): void => {
    setMessage('')
    setError(err instanceof Error ? err.message : String(err))
    setErrorDetail('')
  }

  const loadMarket = async (): Promise<void> => {
    if (marketBusy) return
    setMarketBusy(true)
    setMarketError('')
    const url = registryUrl.trim()
    try {
      // 官方源走 LXI → raw → Pages 兜底链（静默降级）；自定义用户源不兜底，失败直接报错
      const value = await fetchRegistryChain(url)
      setRegistryEntries(parseRegistry(value))
      setMarketErrorDetail('')
      void window.electronAPI?.invoke('settings:update', { registryUrl: url }).catch(() => {})
    } catch (err) {
      setMarketEntriesError(err)
    } finally {
      setMarketBusy(false)
    }
  }

  // 错误提示只给用户能看懂的话；原始网络错误（error sending request…）收进「技术详情」和 console
  const setMarketEntriesError = (err: unknown): void => {
    setRegistryEntries([])
    const custom = !OFFICIAL_REGISTRY_URLS.includes(registryUrl.trim())
    setMarketError(
      custom
        ? '自定义市场源拉取失败，请检查地址或网络后重试。'
        : '连接插件市场失败：官方源与所有镜像都不可达，请检查网络后重试。'
    )
    setMarketErrorDetail(rawErrorMessage(err))
    console.warn('[插件市场] 拉取失败：', err)
  }

  useEffect(() => {
    if (tab === 'market' && registryEntries.length === 0 && !marketError && !marketBusy) {
      void loadMarket()
    }
    // 只在切换到市场页时自动拉一次，避免每次渲染都打网络
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  const handleToggle = async (plugin: PluginInfo): Promise<void> => {
    setBusyId(plugin.id)
    setError('')
    try {
      await setEnabled(plugin.id, !plugin.enabled)
      notify(plugin.enabled ? `已停用「${plugin.name}」` : `已启用「${plugin.name}」`)
    } catch (err) {
      reportError(err)
    } finally {
      setBusyId('')
    }
  }

  const handleUninstall = async (plugin: PluginInfo): Promise<void> => {
    const tip = plugin.type === 'theme'
      ? `卸载美化包「${plugin.name}」？正在使用时会先切回默认主题。`
      : `卸载提示词包「${plugin.name}」？被角色引用时会被拦下。`
    // 修复（2026-12-12）：window.confirm 在本应用 webview 里返回值恒为 true，
    // 点「取消」也会直接卸载；改用应用内确认框拿真实选择。
    if (!(await confirmAction(tip, { danger: true }))) return
    setBusyId(plugin.id)
    setError('')
    try {
      await uninstall(plugin.id)
      notify(`已卸载「${plugin.name}」`)
    } catch (err) {
      reportError(err)
    } finally {
      setBusyId('')
    }
  }

  const handleExport = async (plugin: PluginInfo): Promise<void> => {
    setBusyId(plugin.id)
    try {
      const path = await exportPack(plugin.id, plugin.name)
      if (path) notify(`已导出到 ${path}`)
    } catch (err) {
      reportError(err)
    } finally {
      setBusyId('')
    }
  }

  const handleFork = async (plugin: PluginInfo): Promise<void> => {
    setBusyId(plugin.id)
    try {
      const created = await forkPack(plugin.id)
      notify(`已复制为本地包「${created.name}」，可在角色详情里编辑`)
    } catch (err) {
      reportError(err)
    } finally {
      setBusyId('')
    }
  }

  // 引信爆燃进度条：安装动画式伪进度的起止控制
  const startFuseProgress = (id: string): void => {
    setInstallingId(id)
    setInstallPercent(2)
    if (fuseTimerRef.current !== null) window.clearInterval(fuseTimerRef.current)
    fuseTimerRef.current = window.setInterval(() => {
      setInstallPercent((prev) => (prev >= 90 ? prev : Math.min(90, prev + 3)))
    }, 110)
  }

  const finishFuseProgress = (ok: boolean): void => {
    if (fuseTimerRef.current !== null) {
      window.clearInterval(fuseTimerRef.current)
      fuseTimerRef.current = null
    }
    if (ok) {
      setInstallPercent(100)
      window.setTimeout(() => {
        setInstallingId('')
        setInstallPercent(0)
      }, 900)
    } else {
      setInstallingId('')
      setInstallPercent(0)
    }
  }

  useEffect(() => {
    return () => {
      if (fuseTimerRef.current !== null) window.clearInterval(fuseTimerRef.current)
    }
  }, [])

  // 从市场下载安装/更新到最新版（覆盖安装，配置保留）。
  // 官方源下载失败时按 LXI → raw → Pages 镜像静默换源重试；自定义用户源的下载地址不兜底。
  const installFromMarket = async (entry: RegistryEntry): Promise<PluginInfo> => {
    const urls = OFFICIAL_REGISTRY_URLS.includes(registryUrl.trim())
      ? [...new Set(marketMirrorUrls(entry.downloadUrl))]
      : [entry.downloadUrl]
    let lastError: unknown = new Error('下载插件失败')
    for (let index = 0; index < urls.length; index += 1) {
      try {
        return await installUrl(urls[index])
      } catch (err) {
        lastError = err
        // 包本身校验不过（中文错误信息）时换镜像没有意义，直接报错
        if (isValidationError(err)) break
        if (index + 1 < urls.length) {
          console.warn(`[插件市场] 下载失败，静默换镜像 ${urls[index]} → ${urls[index + 1]}：`, err)
        }
      }
    }
    throw lastError
  }

  const handleMarketInstall = async (entry: RegistryEntry): Promise<void> => {
    const wasInstalled = plugins.some((plugin) => plugin.id === entry.id)
    setBusyId(entry.id)
    setError('')
    startFuseProgress(entry.id)
    let ok = false
    try {
      const info = await installFromMarket(entry)
      ok = true
      notify(wasInstalled ? `已更新「${info.name}」到 v${entry.version}` : `已安装「${info.name}」`)
    } catch (err) {
      setMessage('')
      setError(describeInstallError(err, entry.name))
      setErrorDetail(rawErrorMessage(err))
      console.warn('[插件市场] 下载失败：', err)
    } finally {
      finishFuseProgress(ok)
      setBusyId('')
    }
  }

  const handleUpdate = async (entry: RegistryEntry): Promise<void> => {
    await handleMarketInstall(entry)
  }

  // 批量更新：逐个串行更新所有有新版的已装插件，单个失败不影响其余
  const pendingUpdates = useMemo(() => {
    return registryEntries.filter((entry) => {
      const installed = plugins.find((plugin) => plugin.id === entry.id)
      return installed ? isNewer(entry.version, installed.version) : false
    })
  }, [registryEntries, plugins])

  const handleUpdateAll = async (): Promise<void> => {
    if (batchRunning || pendingUpdates.length === 0) return
    setBatchRunning(true)
    setError('')
    let ok = 0
    const failed: string[] = []
    for (const entry of pendingUpdates) {
      setBusyId(entry.id)
      startFuseProgress(entry.id)
      let entryOk = false
      try {
        await installFromMarket(entry)
        entryOk = true
        ok += 1
      } catch {
        failed.push(entry.name)
      }
      finishFuseProgress(entryOk)
    }
    setBusyId('')
    setBatchRunning(false)
    if (failed.length === 0) {
      notify(`已更新 ${ok} 个插件到最新版`)
    } else {
      notify(`已更新 ${ok} 个插件，${failed.join('、')} 更新失败`)
    }
  }

  // 装前预览：主题包先把 registry 里的颜色/尺寸/布局快照临时套到界面上，不满意一键恢复
  const handlePreview = (entry: RegistryEntry): void => {
    if (!entry.preview?.colors) return
    setPreviewEntry(entry)
    applyThemePreview({
      colors: entry.preview.colors,
      metrics: entry.preview.metrics,
      motion: entry.preview.motion,
      layout: entry.preview.layout
    })
  }

  const handleExitPreview = (): void => {
    setPreviewEntry(null)
    void applyActiveTheme()
  }

  // 可视化调参（2026-12-12 契约扩展）：只对声明了 params 的主题包开放
  const handleOpenParams = async (plugin: PluginInfo): Promise<void> => {
    try {
      let payload: ThemePayload | null = usePluginStore.getState().themePayload
      if (usePluginStore.getState().activeTheme !== `plugin:${plugin.id}` || !payload) {
        payload = (await window.electronAPI?.invoke('plugin:theme', { id: plugin.id })) as ThemePayload
      }
      if (!payload?.params?.length) {
        notify(`「${plugin.name}」没有可调参数`)
        return
      }
      setParamTarget({ id: plugin.id, name: plugin.name, payload })
    } catch (err) {
      reportError(err)
    }
  }

  // 市场搜索 + 分类筛选
  const filteredEntries = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    return registryEntries.filter((entry) => {
      if (typeFilter !== 'all' && entry.type !== typeFilter) return false
      if (!keyword) return true
      return [entry.name, entry.description, entry.author, entry.id]
        .some((text) => (text || '').toLowerCase().includes(keyword))
    })
  }, [registryEntries, search, typeFilter])

  const handleDrop = async (event: React.DragEvent): Promise<void> => {
    event.preventDefault()
    setDragActive(false)
    const file = event.dataTransfer.files?.[0]
    if (!file) return
    setError('')
    try {
      const info = await installFile(file)
      notify(`已安装「${info.name}」`)
    } catch (err) {
      reportError(err)
    }
  }

  const installedIds = new Set(plugins.map((plugin) => plugin.id))

  // 详情弹窗统一入口：已装插件优先用市场条目（含预览图 / 色板），没有市场条目就用本地信息
  const detailFor = (plugin: PluginInfo): RegistryEntry =>
    registryEntries.find((entry) => entry.id === plugin.id) ?? {
      id: plugin.id,
      name: plugin.name,
      version: plugin.version,
      type: plugin.type,
      author: plugin.author,
      description: plugin.description,
      homepage: plugin.homepage,
      downloadUrl: ''
    }

  const thumbFallback = (entry: RegistryEntry) => (event: React.SyntheticEvent<HTMLImageElement>): void => {
    const img = event.currentTarget
    const chain = previewImageChain(entry.image || '')
    const next = Number(img.dataset.try || '0') + 1
    if (next < chain.length) {
      img.dataset.try = String(next)
      img.src = chain[next]
    } else {
      img.style.visibility = 'hidden'
    }
  }

  return (
    <div
      className="plugin-center"
      onDragOver={(event) => { event.preventDefault(); setDragActive(true) }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(event) => void handleDrop(event)}
    >
      <div className="plugin-center__titlebar" data-tauri-drag-region>
        <span className="plugin-center__title">插件中心</span>
        <button className="plugin-center__install-btn" onClick={() => setShowInstall(true)} onMouseDown={(e) => e.stopPropagation()}>
          + 安装插件
        </button>
        <div className="plugin-center__window-controls">
          <button className="plugin-center__win-btn" onClick={() => window.electronAPI?.minimize()} onMouseDown={(e) => e.stopPropagation()} title="最小化" aria-label="最小化">
            <MinimizeIcon size={12} />
          </button>
          <button className="plugin-center__win-btn" onClick={() => window.electronAPI?.maximize()} onMouseDown={(e) => e.stopPropagation()} title="最大化" aria-label="最大化">
            <MaximizeIcon size={12} />
          </button>
          <button className="plugin-center__win-btn plugin-center__win-btn--close" onClick={() => window.electronAPI?.close()} onMouseDown={(e) => e.stopPropagation()} title="关闭" aria-label="关闭窗口">
            <CloseIcon size={12} />
          </button>
        </div>
      </div>

      <div className="plugin-center__tabs">
        <button
          className={`plugin-tab ${tab === 'installed' ? 'plugin-tab--active' : ''}`}
          onClick={() => setTab('installed')}
        >
          已安装（{plugins.length}）
        </button>
        <button
          className={`plugin-tab ${tab === 'market' ? 'plugin-tab--active' : ''}`}
          onClick={() => setTab('market')}
        >
          市场
        </button>
      </div>

      {(message || error) && (
        <div className={`plugin-center__message ${error ? 'plugin-center__message--error' : ''}`} role="status">
          <span>{error || message}</span>
          {errorDetail && (
            <details className="plugin-center__tech">
              <summary>技术详情</summary>
              <div className="plugin-center__tech-body">{errorDetail}</div>
            </details>
          )}
        </div>
      )}

      <div className="plugin-center__body">
        {tab === 'installed' && (
          <>
            {!loaded && <div className="plugin-center__empty">正在读取本机插件…</div>}
            {loaded && plugins.length === 0 && (
              <div className="plugin-center__empty">
                <div className="plugin-center__empty-title">还没有安装任何插件</div>
                <div className="plugin-center__empty-sub">
                  可以装一套主题换个配色，或装一个提示词包给某个角色加人格补丁。
                </div>
              </div>
            )}
            <div className="plugin-grid">
              {plugins.map((plugin) => {
                const market = registryEntries.find((entry) => entry.id === plugin.id)
                const hasUpdate = market ? isNewer(market.version, plugin.version) : false
                return (
                  <div className="plugin-card" key={plugin.id}>
                    {market?.image && (
                      <button
                        type="button"
                        className="plugin-card__thumb"
                        onClick={() => setDetailEntry(detailFor(plugin))}
                        aria-label={`查看「${plugin.name}」详情`}
                      >
                        <img src={market.image} alt={`${plugin.name} 预览`} loading="lazy" data-try="0" onError={thumbFallback({ ...detailFor(plugin), image: market.image })} />
                      </button>
                    )}
                    <div className="plugin-card__head">
                      <span className="plugin-card__name">{plugin.name}</span>
                      <span className={`plugin-badge plugin-badge--${plugin.type}`}>{typeLabel(plugin.type)}</span>
                      {hasUpdate && <span className="plugin-badge plugin-badge--update">有新版本</span>}
                    </div>
                    <div className="plugin-card__meta">
                      {plugin.author || '匿名作者'} · v{plugin.version}
                      {plugin.local && <span className="plugin-card__local">本地</span>}
                    </div>
                    <div className="plugin-card__desc">{plugin.description || '这个插件没有写说明。'}</div>
                    <div className="plugin-card__actions">
                      <label className="plugin-switch" title={plugin.type === 'prompt' ? '打开后才会出现在角色详情的人格补丁里；对哪个角色生效要在角色详情里勾选' : '主题为全局单选，打开即切换到这个主题'}>
                        <input
                          type="checkbox"
                          checked={plugin.enabled}
                          disabled={busyId === plugin.id}
                          onChange={() => void handleToggle(plugin)}
                        />
                        <span className="plugin-switch__slider" />
                        <span className="plugin-switch__label">
                          {plugin.type === 'prompt' ? '可用于角色' : '启用'}
                        </span>
                      </label>
                      <button className="plugin-link" onClick={() => setDetailEntry(detailFor(plugin))}>详情</button>
                      {plugin.type === 'theme' && (
                        <button
                          className="plugin-link"
                          disabled={busyId === plugin.id}
                          title="调整主题参数（圆角/间距/配色等），立即生效并保存"
                          onClick={() => void handleOpenParams(plugin)}
                        >
                          调参
                        </button>
                      )}
                      <div className="plugin-card__spacer" />
                      {hasUpdate && market && (
                        installingId === plugin.id ? (
                          <FuseProgressBar percent={installPercent} label="更新中" />
                        ) : (
                          <button className="plugin-link plugin-link--update" disabled={busyId === plugin.id} onClick={() => void handleUpdate(market)}>
                            更新
                          </button>
                        )
                      )}
                      {plugin.type === 'prompt' && (
                        <>
                          <button className="plugin-link" disabled={busyId === plugin.id} onClick={() => void handleExport(plugin)}>
                            导出
                          </button>
                          {!plugin.local && (
                            <button className="plugin-link" disabled={busyId === plugin.id} onClick={() => void handleFork(plugin)}>
                              复制为我的人
                            </button>
                          )}
                        </>
                      )}
                      <button className="plugin-link plugin-link--danger" disabled={busyId === plugin.id} onClick={() => void handleUninstall(plugin)}>
                        卸载
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
            {plugins.some((plugin) => plugin.type === 'prompt') && (
              <p className="plugin-center__note">
                提示词包的开关只表示「已安装且可用于选择」；某个角色是否生效，要在该角色的详情页「人格补丁」里单独勾选。
              </p>
            )}
          </>
        )}

        {tab === 'market' && (
          <>
            <div className="plugin-market__bar">
              <input
                className="plugin-input"
                type="text"
                value={registryUrl}
                onChange={(event) => setRegistryUrl(event.target.value)}
                placeholder="registry.json 地址"
                spellCheck={false}
              />
              <button className="plugin-btn" disabled={marketBusy} onClick={() => void loadMarket()}>
                {marketBusy ? '拉取中…' : '刷新'}
              </button>
            </div>
            <div className="plugin-market__bar">
              <input
                className="plugin-input plugin-market__search"
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索名称 / 描述 / 作者"
              />
              <div className="plugin-market__filters">
                {([['all', '全部'], ['theme', '美化'], ['prompt', '能力'], ['sticker-pack', '表情']] as const).map(([value, label]) => (
                  <button
                    key={value}
                    className={`plugin-chip ${typeFilter === value ? 'plugin-chip--active' : ''}`}
                    onClick={() => setTypeFilter(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {pendingUpdates.length > 0 && (
                <button
                  className="plugin-btn plugin-btn--primary"
                  disabled={batchRunning || marketBusy}
                  onClick={() => void handleUpdateAll()}
                  title="把所有有新版本的已装插件更新到最新版"
                >
                  {batchRunning ? `更新中 ${busyId ? `(${pendingUpdates.findIndex((e) => e.id === busyId) + 1}/${pendingUpdates.length})` : ''}` : `全部更新（${pendingUpdates.length}）`}
                </button>
              )}
            </div>
            {previewEntry && (
              <div className="plugin-preview__bar" role="status">
                <span className="plugin-preview__dot" />
                正在预览「{previewEntry.name}」，点「退出预览」恢复当前主题
                <button className="plugin-btn plugin-btn--primary" disabled={busyId === previewEntry.id} onClick={() => void handleMarketInstall(previewEntry)}>
                  安装此主题
                </button>
                <button className="plugin-btn" onClick={handleExitPreview}>退出预览</button>
              </div>
            )}
            {marketError && (
              <div className="plugin-center__message plugin-center__message--error plugin-center__message--alert" role="alert">
                <div className="plugin-center__alert-text">
                  {marketError}
                  {marketErrorDetail && (
                    <details className="plugin-center__tech">
                      <summary>技术详情</summary>
                      <div className="plugin-center__tech-body">{marketErrorDetail}</div>
                    </details>
                  )}
                </div>
                <button className="plugin-btn" disabled={marketBusy} onClick={() => void loadMarket()}>
                  {marketBusy ? '重试中…' : '重试'}
                </button>
              </div>
            )}
            {!marketError && registryEntries.length === 0 && !marketBusy && (
              <div className="plugin-center__empty">
                <div className="plugin-center__empty-title">市场里还没有可安装的插件</div>
                <div className="plugin-center__empty-sub">可以换一个 registry 地址，或直接从链接 / 本地文件安装。</div>
              </div>
            )}
            {!marketError && registryEntries.length > 0 && filteredEntries.length === 0 && (
              <div className="plugin-center__empty">
                <div className="plugin-center__empty-title">没有匹配的插件</div>
                <div className="plugin-center__empty-sub">换个关键词，或把分类切回「全部」。</div>
              </div>
            )}
            <div className="plugin-grid">
              {filteredEntries.map((entry) => {
                const installed = installedIds.has(entry.id)
                const installedVersion = plugins.find((plugin) => plugin.id === entry.id)?.version
                const hasMarketUpdate = installedVersion ? isNewer(entry.version, installedVersion) : false
                return (
                  <div className={`plugin-card ${previewEntry?.id === entry.id ? 'plugin-card--previewing' : ''}`} key={`${entry.id}-${entry.version}`}>
                    {entry.image && (
                      <button
                        type="button"
                        className="plugin-card__thumb"
                        onClick={() => setDetailEntry(entry)}
                        aria-label={`查看「${entry.name}」详情`}
                      >
                        <img src={entry.image} alt={`${entry.name} 预览`} loading="lazy" data-try="0" onError={thumbFallback(entry)} />
                      </button>
                    )}
                    <div className="plugin-card__head">
                      <span className="plugin-card__name">{entry.name}</span>
                      <span className={`plugin-badge plugin-badge--${entry.type}`}>{typeLabel(entry.type)}</span>
                      {hasMarketUpdate && <span className="plugin-badge plugin-badge--update">有新版本</span>}
                    </div>
                    <div className="plugin-card__meta">
                      {entry.author || '匿名作者'} · v{entry.version}
                    </div>
                    {entry.preview?.colors && (
                      <div className="plugin-card__swatches" aria-hidden="true">
                        {(['primary-color', 'bg-primary', 'bubble-self', 'bubble-other', 'text-primary'] as const).map((key) => (
                          <span
                            key={key}
                            className="plugin-swatch"
                            style={{ background: entry.preview?.colors?.[key] || 'transparent' }}
                            title={key}
                          />
                        ))}
                      </div>
                    )}
                    <div className="plugin-card__desc">{entry.description || '这个插件没有写说明。'}</div>
                    <div className="plugin-card__actions">
                      <button className="plugin-link" onClick={() => setDetailEntry(entry)}>详情</button>
                      <div className="plugin-card__spacer" />
                      {entry.type === 'theme' && entry.preview?.colors && (
                        <button
                          className="plugin-link"
                          disabled={previewEntry?.id === entry.id}
                          onClick={() => handlePreview(entry)}
                        >
                          {previewEntry?.id === entry.id ? '预览中' : '试一试'}
                        </button>
                      )}
                      {installingId === entry.id ? (
                        <FuseProgressBar percent={installPercent} label="安装中" />
                      ) : (
                        <button
                          className="plugin-btn"
                          disabled={marketBusy || busyId === entry.id}
                          onClick={() => void handleMarketInstall(entry)}
                        >
                          {installed ? (hasMarketUpdate ? '更新' : '重新安装') : '安装'}
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>

      {detailEntry && (() => {
        const installedInfo = plugins.find((plugin) => plugin.id === detailEntry.id)
        const installedVersion = installedInfo?.version
        const hasUpdate = installedVersion ? isNewer(detailEntry.version, installedVersion) : false
        const colors = detailEntry.preview?.colors
        const motion = detailEntry.preview?.motion
        const homepage = detailEntry.homepage ?? ''
        return (
          <div className="plugin-dialog__overlay" onClick={() => setDetailEntry(null)}>
            <div
              className="plugin-detail"
              role="dialog"
              aria-label={`${detailEntry.name} 详情`}
              onClick={(event) => event.stopPropagation()}
            >
              <button className="plugin-dialog__close plugin-detail__close" onClick={() => setDetailEntry(null)} aria-label="关闭详情">
                <CloseIcon size={12} />
              </button>
              {detailEntry.image && (
                <img
                  className="plugin-detail__image"
                  src={detailEntry.image}
                  alt={`${detailEntry.name} 预览`}
                  data-try="0"
                  onError={thumbFallback(detailEntry)}
                />
              )}
              {!detailEntry.image && colors && (
                <div className="plugin-detail__colorbar" aria-hidden="true">
                  {Object.values(colors).slice(0, 6).map((color, index) => (
                    <span key={`${color}-${index}`} style={{ background: color }} />
                  ))}
                </div>
              )}
              <div className="plugin-detail__body">
                <div className="plugin-detail__badges">
                  <span className={`plugin-badge plugin-badge--${detailEntry.type}`}>{typeLabel(detailEntry.type)}</span>
                  <span className="plugin-badge">v{detailEntry.version}</span>
                  {installedVersion && (
                    <span className={`plugin-badge ${hasUpdate ? 'plugin-badge--update' : ''}`}>
                      {hasUpdate ? `已装 v${installedVersion} · 有新版本` : `已安装 v${installedVersion}`}
                    </span>
                  )}
                </div>
                <h3 className="plugin-detail__name">{detailEntry.name}</h3>
                <div className="plugin-detail__meta">
                  {detailEntry.author || '匿名作者'} · {detailEntry.id}
                </div>
                <p className="plugin-detail__desc">{detailEntry.description || '这个插件没有写说明。'}</p>
                {colors && (
                  <div className="plugin-detail__palette">
                    {Object.entries(colors).slice(0, 8).map(([key, color]) => (
                      <div className="plugin-detail__palette-item" key={key}>
                        <span className="plugin-detail__palette-color" style={{ background: color }} />
                        <span>{COLOR_LABELS[key] || key}</span>
                        <code>{color}</code>
                      </div>
                    ))}
                  </div>
                )}
                {motion && Object.keys(motion).length > 0 && (
                  <div className="plugin-detail__motion">
                    {Object.entries(motion).map(([key, value]) => (
                      <span className="plugin-detail__motion-chip" key={key}>
                        {MOTION_LABELS[key] || key}：{value}
                      </span>
                    ))}
                  </div>
                )}
                <div className="plugin-detail__actions">
                  {detailEntry.type === 'theme' && detailEntry.preview?.colors && (
                    <button
                      className="plugin-btn"
                      disabled={previewEntry?.id === detailEntry.id}
                      onClick={() => { handlePreview(detailEntry); setDetailEntry(null) }}
                    >
                      {previewEntry?.id === detailEntry.id ? '预览中' : '试一试'}
                    </button>
                  )}
                  {detailEntry.downloadUrl && (
                    <button
                      className="plugin-btn plugin-btn--primary"
                      disabled={marketBusy || busyId === detailEntry.id}
                      onClick={() => void handleMarketInstall(detailEntry)}
                    >
                      {installedIds.has(detailEntry.id) ? (hasUpdate ? '更新到最新版' : '重新安装') : '安装'}
                    </button>
                  )}
                  {homepage && (
                    <button
                      className="plugin-link"
                      onClick={() => {
                        void navigator.clipboard?.writeText(homepage).then(
                          () => notify('主页链接已复制到剪贴板'),
                          () => notify(`主页：${homepage}`)
                        )
                      }}
                    >
                      复制主页链接
                    </button>
                  )}
                  <div className="plugin-card__spacer" />
                  <button className="plugin-link" onClick={() => setDetailEntry(null)}>关闭</button>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {dragActive && (
        <div className="plugin-center__dropzone">
          <div className="plugin-center__dropzone-text">松手即安装 .xuyu-plugin</div>
        </div>
      )}

      {showInstall && (
        <PluginInstallDialog
          onClose={() => setShowInstall(false)}
          onInstalled={(name) => { notify(`已安装「${name}」`); void refresh() }}
        />
      )}
      {paramTarget && (
        <PluginParamPanel
          pluginId={paramTarget.id}
          pluginName={paramTarget.name}
          payload={paramTarget.payload}
          onClose={() => setParamTarget(null)}
        />
      )}
    </div>
  )
}
