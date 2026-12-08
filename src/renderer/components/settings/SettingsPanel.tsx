// src/renderer/components/settings/SettingsPanel.tsx
// 最小移植版设置面板：主题 / 字体大小 / 聊天背景 / 关于。
// 插件、备份、数据导入导出、通知、禁词、音乐音源入口已隐藏（对应主进程通道不注册）。

import { useState, useEffect, useRef } from 'react'
import { useChatSessionStore } from '../../stores/chatSessionStore'
import { useChatBgStore } from '../../stores/chatBgStore'
import { APP_VERSION } from '@shared/constants'
import { fileToCompressedDataUrl } from '../../lib/image'
import './SettingsPanel.css'

interface SettingsPanelProps {
  onClose: () => void
}

interface LoadedSettings {
  theme?: string
  fontSize?: number
}

const BG_PRESETS = [
  { id: 'default', label: '默认', value: 'var(--bg-primary)' },
  { id: 'warm', label: '暖色', value: '#FFF8F0' },
  { id: 'cool', label: '冷色', value: '#F0F8FF' },
  { id: 'green', label: '清新', value: '#F0FFF0' },
  { id: 'pink', label: '粉色', value: '#FFF0F5' },
  { id: 'dark', label: '深色', value: '#1A1A1A' }
]

/**
 * 主题落地：默认主题靠「没有 data-theme」表达，与 App.applySettings 保持同一套规则。
 * 原先这里把 default 也写成 data-theme="default"，与启动逻辑不一致。
 */
function applyTheme(theme: string): void {
  if (theme === 'dark' || theme === 'pink') {
    document.documentElement.setAttribute('data-theme', theme)
  } else {
    document.documentElement.removeAttribute('data-theme')
  }
}

export function SettingsPanel({ onClose }: SettingsPanelProps): React.JSX.Element {
  const [theme, setTheme] = useState('default')
  const [fontSize, setFontSize] = useState(14)
  const [chatBg, setChatBg] = useState('var(--bg-primary)')
  const currentSession = useChatSessionStore((s) => s.currentSession)
  const chatBgStore = useChatBgStore()
  const bgInputRef = useRef<HTMLInputElement>(null)
  // 字号滑块拖动一次会触发几十次 onChange，每一次都是一次整文件读-改-写 settings.json。
  // 合并成 300ms 内的最后一次写入，拖动时不再反复打盘。
  const saveTimerRef = useRef<number | null>(null)
  const pendingSettingsRef = useRef<LoadedSettings>({})

  const flushSettings = (): void => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
    const patch = { ...pendingSettingsRef.current }
    pendingSettingsRef.current = {}
    if (patch.theme === undefined && patch.fontSize === undefined) return
    window.electronAPI?.invoke('settings:update', patch).catch((error) => {
      console.warn('[settings] settings:update failed:', error)
    })
  }

  useEffect(() => () => flushSettings(), [])

  useEffect(() => {
    let cancelled = false
    window.electronAPI?.invoke('settings:get').then((result) => {
      if (cancelled) return
      const settings = result as LoadedSettings | null
      if (!settings) return
      const nextTheme = typeof settings.theme === 'string' ? settings.theme : 'default'
      const nextFontSize = typeof settings.fontSize === 'number' ? settings.fontSize : 14
      setTheme(nextTheme)
      setFontSize(nextFontSize)
      applyTheme(nextTheme)
      document.documentElement.style.setProperty('--font-size-base', `${nextFontSize}px`)
    }).catch((error) => {
      if (cancelled) return
      console.warn('[settings] settings:get failed:', error)
    })

    if (currentSession?.id) {
      const sessionId = currentSession.id
      void chatBgStore.loadBg(sessionId).then(() => {
        if (cancelled) return
        setChatBg(useChatBgStore.getState().getBg(sessionId))
      })
      setChatBg(chatBgStore.getBg(sessionId))
    }
    return () => {
      cancelled = true
    }
  }, [currentSession?.id])

  // 修复：Tauri 无边框窗口的 data-tauri-drag-region 在 TitleBar/ContactList 上。
  // overlay/content 未阻断 mousedown/pointerdown 时，滑动事件冒泡到下层 drag-region，
  // 被判为拖动起点 → 面板不滚、整窗移动。只阻断不带 drag-region 的路径。
  const stopDrag = (event: React.MouseEvent | React.PointerEvent): void => {
    const target = event.target as HTMLElement | null
    if (target?.closest?.('[data-tauri-drag-region]')) return
    event.stopPropagation()
  }

  // Esc 关闭：模态面板只靠点遮罩关闭，键鼠用户都会被卡住
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const saveSettings = (updates: LoadedSettings): void => {
    Object.assign(pendingSettingsRef.current, updates)
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null
      flushSettings()
    }, 300)
  }

  const handleThemeChange = (nextTheme: string): void => {
    setTheme(nextTheme)
    applyTheme(nextTheme)
    saveSettings({ theme: nextTheme })
  }

  const handleFontSizeChange = (size: number): void => {
    setFontSize(size)
    document.documentElement.style.setProperty('--font-size-base', `${size}px`)
    saveSettings({ fontSize: size })
  }

  const handleChatBgChange = (bg: string): void => {
    setChatBg(bg)
    if (currentSession?.id) chatBgStore.setBg(currentSession.id, bg)
  }

  const handleCustomBgUpload = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      // 背景图压到最长边 1600px：原图和头像一样会写进 kv.json，必须控体积
      handleChatBgChange(await fileToCompressedDataUrl(file, { size: 1600, square: false, quality: 0.82 }))
    } catch (error) {
      console.warn('[settings] custom background failed:', error)
    }
  }

  return (
    <div
      className="settings-overlay"
      data-settings-overlay
      onClick={onClose}
      onMouseDown={stopDrag}
      onPointerDown={stopDrag}
    >
      <div className="settings-panel" onClick={(event) => event.stopPropagation()}>
        <div className="settings-header">
          <h3>设置</h3>
          <button className="settings-close" onClick={onClose}>×</button>
        </div>

        <div className="settings-content" data-settings-scroll onMouseDown={stopDrag} onPointerDown={stopDrag}>
          <div className="settings-section">
            <h4>主题</h4>
            <div className="settings-theme-list">
              {[
                { id: 'default', label: '默认绿', color: '#07C160' },
                { id: 'dark', label: '暗色', color: '#1A1A1A' },
                { id: 'pink', label: '粉色', color: '#FF6B9D' }
              ].map((item) => (
                <div
                  key={item.id}
                  className={`settings-theme-item ${theme === item.id ? 'settings-theme-item--active' : ''}`}
                  onClick={() => handleThemeChange(item.id)}
                >
                  <div className="settings-theme-color" style={{ background: item.color }} />
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="settings-section">
            <h4>字体大小</h4>
            <div className="settings-font-preview" style={{ fontSize: `${fontSize}px` }}>
              预览文字 Aa 字体大小
            </div>
            <div className="settings-slider-row">
              <span className="settings-slider-label">小</span>
              <input
                type="range"
                min="12"
                max="20"
                value={fontSize}
                onChange={(event) => handleFontSizeChange(Number(event.target.value))}
                className="settings-slider"
              />
              <span className="settings-slider-label">大</span>
              <span className="settings-slider-value">{fontSize}px</span>
            </div>
          </div>

          <div className="settings-section">
            <h4>聊天背景</h4>
            {currentSession && (
              <p className="settings-hint">当前角色：{currentSession.name}（背景独立设置）</p>
            )}
            <div className="settings-bg-list">
              {BG_PRESETS.map((bg) => (
                <div
                  key={bg.id}
                  className={`settings-bg-item ${chatBg === bg.value ? 'settings-bg-item--active' : ''}`}
                  onClick={() => handleChatBgChange(bg.value)}
                >
                  <div className="settings-bg-preview" style={{ background: bg.value }} />
                  <span>{bg.label}</span>
                </div>
              ))}
              <div className="settings-bg-item" onClick={() => bgInputRef.current?.click()}>
                <div className="settings-bg-preview settings-bg-preview--custom">+</div>
                <span>自定义</span>
              </div>
            </div>
            <input
              ref={bgInputRef}
              type="file"
              accept="image/*"
              onChange={handleCustomBgUpload}
              style={{ display: 'none' }}
            />
          </div>

          <div className="settings-section settings-about">
            <h4>关于 Moli Min</h4>
            <div className="settings-about__info">
              <div className="settings-about__item">
                <span className="settings-about__label">版本</span>
                <span className="settings-about__value">{APP_VERSION}</span>
              </div>
              <div className="settings-about__item">
                <span className="settings-about__label">数据存储</span>
                <span className="settings-about__value">仅本机，聊天记录不上传云端</span>
              </div>
              <div className="settings-about__item">
                <span className="settings-about__label">项目地址</span>
                <span className="settings-about__value">github.com/ya-chang/moli-min</span>
              </div>
            </div>
            <p className="settings-about__desc">对话由你配置的模型服务直接生成，消息只在本机保存。</p>
          </div>
        </div>
      </div>
    </div>
  )
}
