// src/renderer/components/plugins/PluginCenter.tsx
// 插件中心：已安装 / 市场两个页签 + 三种安装方式（拖入、本地文件、URL）。
// 主题包是全局单选；提示词包这里的开关只表示「可用于角色」，实际对谁生效在角色详情里控制。

import { useEffect, useState } from 'react'
import { usePluginStore, type PluginInfo } from '../../stores/pluginStore'
import { PluginInstallDialog } from './PluginInstallDialog'
import { MinimizeIcon, MaximizeIcon, CloseIcon } from '../icons/Icons'
import './PluginCenter.css'

const DEFAULT_REGISTRY_URL = 'https://raw.githubusercontent.com/ya-chang/xuyu-plugins/main/registry.json'

interface RegistryEntry {
  id: string
  name: string
  version: string
  type: 'theme' | 'prompt'
  author?: string
  description?: string
  homepage?: string
  downloadUrl: string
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
    entries.push({
      id: String(record.id ?? ''),
      name: String(record.name ?? '未命名插件'),
      version: String(record.version ?? '0.0.0'),
      type,
      author: typeof record.author === 'string' ? record.author : '',
      description: typeof record.description === 'string' ? record.description : '',
      homepage: typeof record.homepage === 'string' ? record.homepage : '',
      downloadUrl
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

  // 静默拉一次 registry，只为更新角标；失败不打扰用户
  const checkUpdates = async (url: string): Promise<void> => {
    try {
      const value = await window.electronAPI?.invoke('plugin:registry', { url })
      setRegistryEntries(parseRegistry(value))
    } catch {
      /* 更新提示只是锦上添花，拉不到就当没有 */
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
    try {
      const value = await window.electronAPI?.invoke('plugin:registry', { url: registryUrl.trim() })
      setRegistryEntries(parseRegistry(value))
      void window.electronAPI?.invoke('settings:update', { registryUrl: registryUrl.trim() }).catch(() => {})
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
            {marketError && <div className="plugin-center__message plugin-center__message--error" role="alert">{marketError}</div>}
            {!marketError && registryEntries.length === 0 && !marketBusy && (
              <div className="plugin-center__empty">
                <div className="plugin-center__empty-title">市场里还没有可安装的插件</div>
                <div className="plugin-center__empty-sub">可以换一个 registry 地址，或直接从链接 / 本地文件安装。</div>
              </div>
            )}
            <div className="plugin-grid">
              {registryEntries.map((entry) => {
                const installed = installedIds.has(entry.id)
                const installedVersion = plugins.find((plugin) => plugin.id === entry.id)?.version
                const hasMarketUpdate = installedVersion ? isNewer(entry.version, installedVersion) : false
                return (
                  <div className="plugin-card" key={`${entry.id}-${entry.version}`}>
                    <div className="plugin-card__head">
                      <span className="plugin-card__name">{entry.name}</span>
                      <span className={`plugin-badge plugin-badge--${entry.type}`}>{typeLabel(entry.type)}</span>
                      {hasMarketUpdate && <span className="plugin-badge plugin-badge--update">有新版本</span>}
                    </div>
                    <div className="plugin-card__meta">
                      {entry.author || '匿名作者'} · v{entry.version}
                    </div>
                    <div className="plugin-card__desc">{entry.description || '这个插件没有写说明。'}</div>
                    <div className="plugin-card__actions">
                      <div className="plugin-card__spacer" />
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
          <div className="plugin-center__dropzone-text">松手即安装 .moli-plugin</div>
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
