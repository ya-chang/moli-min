// src/renderer/components/plugins/PluginCenter.tsx
// 插件中心：已安装 / 市场两个页签 + 三种安装方式（拖入、本地文件、URL）。
// 主题包是全局单选；提示词包这里的开关只表示「可用于角色」，实际对谁生效在角色详情里控制。

import { useEffect, useMemo, useRef, useState } from 'react'
import { usePluginStore, type PluginInfo } from '../../stores/pluginStore'
import { applyThemePreview } from '../../lib/pluginTheme'
import { PluginInstallDialog } from './PluginInstallDialog'
import { MinimizeIcon, MaximizeIcon, CloseIcon } from '../icons/Icons'
import './PluginCenter.css'

// 市场源：GitHub Pages 部署（CDN 边缘加速），raw.githubusercontent 兜底
const DEFAULT_REGISTRY_URL = 'https://ya-chang.github.io/xuyu-plugins/registry.json'
const FALLBACK_REGISTRY_URL = 'https://raw.githubusercontent.com/ya-chang/xuyu-plugins/main/registry.json'

interface RegistryEntry {
  id: string
  name: string
  version: string
  type: 'theme' | 'prompt'
  author?: string
  description?: string
  homepage?: string
  downloadUrl: string
  preview?: {
    colors?: Record<string, string>
    metrics?: Record<string, string>
    motion?: Record<string, string>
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
    const type = record.type === 'theme' || record.type === 'prompt' ? record.type : null
    const downloadUrl = typeof record.downloadUrl === 'string' ? record.downloadUrl : ''
    if (!type || !downloadUrl) continue
    const previewRaw =
      (record.preview as { colors?: unknown; metrics?: unknown; motion?: unknown } | undefined) ?? {}
    entries.push({
      id: String(record.id ?? ''),
      name: String(record.name ?? '未命名插件'),
      version: String(record.version ?? '0.0.0'),
      type,
      author: typeof record.author === 'string' ? record.author : '',
      description: typeof record.description === 'string' ? record.description : '',
      homepage: typeof record.homepage === 'string' ? record.homepage : '',
      downloadUrl,
      preview:
        previewRaw.colors && typeof previewRaw.colors === 'object'
          ? {
              colors: previewRaw.colors as Record<string, string>,
              metrics: (previewRaw.metrics ?? {}) as Record<string, string>,
              motion:
                previewRaw.motion && typeof previewRaw.motion === 'object'
                  ? (previewRaw.motion as Record<string, string>)
                  : undefined
            }
          : undefined
    })
  }
  return entries
}

function typeLabel(type: PluginInfo['type']): string {
  return type === 'theme' ? '美化' : '能力'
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
  const [registryUrl, setRegistryUrl] = useState(DEFAULT_REGISTRY_URL)
  const [registryEntries, setRegistryEntries] = useState<RegistryEntry[]>([])
  const [marketBusy, setMarketBusy] = useState(false)
  const [marketError, setMarketError] = useState('')
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | 'theme' | 'prompt'>('all')
  const [previewEntry, setPreviewEntry] = useState<RegistryEntry | null>(null)
  const previewEntryRef = useRef<RegistryEntry | null>(null)
  previewEntryRef.current = previewEntry
  const [batchRunning, setBatchRunning] = useState(false)
  const applyActiveTheme = usePluginStore((s) => s.applyActiveTheme)

  // 静默拉一次 registry，只为更新角标；失败不打扰用户
  const checkUpdates = async (url: string): Promise<void> => {
    try {
      const value = await window.electronAPI?.invoke('plugin:registry', { url })
      setRegistryEntries(parseRegistry(value))
    } catch {
      // 主源失败自动切 raw 兜底，拉不到就当没有
      try {
        const value = await window.electronAPI?.invoke('plugin:registry', { url: FALLBACK_REGISTRY_URL })
        setRegistryEntries(parseRegistry(value))
      } catch {
        /* 更新提示只是锦上添花 */
      }
    }
  }

  useEffect(() => {
    let cancelled = false
    window.electronAPI?.invoke('settings:get').then((result) => {
      if (cancelled) return
      const saved = (result as { registryUrl?: unknown } | null)?.registryUrl
      const url = typeof saved === 'string' && saved.trim() ? saved.trim() : DEFAULT_REGISTRY_URL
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
    setMessage(text)
    window.setTimeout(() => setMessage(''), 4000)
  }

  const reportError = (err: unknown): void => {
    setMessage('')
    setError(err instanceof Error ? err.message : String(err))
  }

  const loadMarket = async (): Promise<void> => {
    if (marketBusy) return
    setMarketBusy(true)
    setMarketError('')
    const url = registryUrl.trim()
    try {
      let value
      try {
        value = await window.electronAPI?.invoke('plugin:registry', { url })
      } catch (err) {
        // 主源失败自动切 raw 兜底；用户自定义地址不兜底，直接报错
        if (url !== DEFAULT_REGISTRY_URL) throw err
        value = await window.electronAPI?.invoke('plugin:registry', { url: FALLBACK_REGISTRY_URL })
      }
      setRegistryEntries(parseRegistry(value))
      void window.electronAPI?.invoke('settings:update', { registryUrl: url }).catch(() => {})
    } catch (err) {
      setMarketEntriesError(err)
    } finally {
      setMarketBusy(false)
    }
  }

  const setMarketEntriesError = (err: unknown): void => {
    setRegistryEntries([])
    setMarketError(err instanceof Error ? err.message : String(err))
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
    if (!window.confirm(tip)) return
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

  // 从市场下载安装/更新到最新版（覆盖安装，配置保留）
  const handleMarketInstall = async (entry: RegistryEntry): Promise<void> => {
    const wasInstalled = plugins.some((plugin) => plugin.id === entry.id)
    setBusyId(entry.id)
    setError('')
    try {
      const info = await installUrl(entry.downloadUrl)
      notify(wasInstalled ? `已更新「${info.name}」到 v${entry.version}` : `已安装「${info.name}」`)
    } catch (err) {
      reportError(err)
    } finally {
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
      try {
        await installUrl(entry.downloadUrl)
        ok += 1
      } catch {
        failed.push(entry.name)
      }
    }
    setBusyId('')
    setBatchRunning(false)
    if (failed.length === 0) {
      notify(`已更新 ${ok} 个插件到最新版`)
    } else {
      notify(`已更新 ${ok} 个插件，${failed.join('、')} 更新失败`)
    }
  }

  // 装前预览：主题包先把 registry 里的颜色/尺寸快照临时套到界面上，不满意一键恢复
  const handlePreview = (entry: RegistryEntry): void => {
    if (!entry.preview?.colors) return
    setPreviewEntry(entry)
    applyThemePreview({
      colors: entry.preview.colors,
      metrics: entry.preview.metrics,
      motion: entry.preview.motion
    })
  }

  const handleExitPreview = (): void => {
    setPreviewEntry(null)
    void applyActiveTheme()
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
          {error || message}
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
                      <div className="plugin-card__spacer" />
                      {hasUpdate && market && (
                        <button className="plugin-link plugin-link--update" disabled={busyId === plugin.id} onClick={() => void handleUpdate(market)}>
                          更新
                        </button>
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
                {([['all', '全部'], ['theme', '美化'], ['prompt', '能力']] as const).map(([value, label]) => (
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
            {marketError && <div className="plugin-center__message plugin-center__message--error" role="alert">{marketError}</div>}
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
                      <button
                        className="plugin-btn"
                        disabled={marketBusy || busyId === entry.id}
                        onClick={() => void handleMarketInstall(entry)}
                      >
                        {installed ? (hasMarketUpdate ? '更新' : '重新安装') : '安装'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>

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
    </div>
  )
}
