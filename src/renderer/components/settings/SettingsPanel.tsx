// src/renderer/components/settings/SettingsPanel.tsx
// 最小移植版设置面板：主题 / 字体大小 / 聊天背景 / 关于。
// 插件、备份、数据导入导出、通知、禁词、音乐音源入口已隐藏（对应主进程通道不注册）。

import { useState, useEffect, useRef, useCallback } from 'react'
import { useChatSessionStore } from '../../stores/chatSessionStore'
import { useChatBgStore } from '../../stores/chatBgStore'
import { APP_VERSION } from '@shared/constants'
import { useOverlay, useEscapeStack } from '../../anim/useOverlay'
import './SettingsPanel.css'

interface SettingsPanelProps {
  onClose: () => void
}

interface LoadedSettings {
  theme?: string
  fontSize?: number
}

const BG_PRESETS = [
  { id: 'default', label: '默认', value: '#FFFFFF' },
  { id: 'warm', label: '暖色', value: '#FFF8F0' },
  { id: 'cool', label: '冷色', value: '#F0F8FF' },
  { id: 'green', label: '清新', value: '#F0FFF0' },
  { id: 'pink', label: '粉色', value: '#FFF0F5' },
  { id: 'dark', label: '深色', value: '#1A1A1A' }
]

export function SettingsPanel({ onClose }: SettingsPanelProps): React.JSX.Element {
  const [theme, setTheme] = useState('default')
  const [fontSize, setFontSize] = useState(14)
  const [chatBg, setChatBg] = useState('#FFFFFF')
  const currentSession = useChatSessionStore((s) => s.currentSession)
  const chatBgStore = useChatBgStore()
  const bgInputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  // p30 底部 sheet：未保存确认条 + Esc 关最上层 + 关闭回焦 + 代次计时器
  const [dirty, setDirty] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const overlay = useOverlay()

  const requestClose = useCallback(() => {
    if (dirty && !showConfirm) {
      setShowConfirm(true)
      return
    }
    setShowConfirm(false)
    overlay.close(onClose)
  }, [dirty, showConfirm, onClose, overlay])

  useEscapeStack(true, requestClose)

  useEffect(() => {
    // p30:611-618 —— 把 CSS 变量钉在面板矩形内（遮罩只覆盖面板）
    const panel = panelRef.current
    if (!panel) return
    const rect = panel.getBoundingClientRect()
    panel.style.setProperty('--pl', `${rect.left}px`)
    panel.style.setProperty('--pw', `${rect.width}px`)
    panel.style.setProperty('--pbot', `${Math.max(0, window.innerHeight - rect.bottom)}px`)
  }, [])

  useEffect(() => {
    window.electronAPI?.invoke('settings:get').then((result) => {
      const settings = result as LoadedSettings | null
      if (!settings) return
      const nextTheme = typeof settings.theme === 'string' ? settings.theme : 'default'
      const nextFontSize = typeof settings.fontSize === 'number' ? settings.fontSize : 14
      setTheme(nextTheme)
      setFontSize(nextFontSize)
      document.documentElement.setAttribute('data-theme', nextTheme)
      document.documentElement.style.setProperty('--font-size-base', `${nextFontSize}px`)
    }).catch(() => {})

    if (currentSession?.id) setChatBg(chatBgStore.getBg(currentSession.id))
  }, [currentSession?.id])

  // 【根因修复】Tauri 无边框窗口的 data-tauri-drag-region 在 TitleBar/ContactList 上。
  // 设置面板 overlay 缺 mousedown/pointerdown 阻断时，滑动事件冒泡到下层 drag-region，
  // 被 Tauri 判定为"拖动窗口"，表现为面板不滚、整窗跟着移动。
  // 只阻断不带 drag-region 的路径；面板自身永远不带该属性。
  const stopDrag = (event: React.MouseEvent | React.PointerEvent): void => {
    const target = event.target as HTMLElement | null
    if (target?.closest?.('[data-tauri-drag-region]')) return
    event.stopPropagation()
  }

  const saveSettings = (updates: LoadedSettings): void => {
    window.electronAPI?.invoke('settings:update', updates).catch(() => {})
  }

  const handleThemeChange = (nextTheme: string): void => {
    setTheme(nextTheme)
    setDirty(true)
    document.documentElement.setAttribute('data-theme', nextTheme)
    saveSettings({ theme: nextTheme })
  }

  const handleFontSizeChange = (size: number): void => {
    setFontSize(size)
    setDirty(true)
    document.documentElement.style.setProperty('--font-size-base', `${size}px`)
    saveSettings({ fontSize: size })
  }

  const handleChatBgChange = (bg: string): void => {
    setChatBg(bg)
    setDirty(true)
    if (currentSession?.id) chatBgStore.setBg(currentSession.id, bg)
  }

  const handleCustomBgUpload = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (loadEvent) => {
      const value = loadEvent.target?.result
      if (typeof value !== 'string') return
      handleChatBgChange(value)
    }
    reader.readAsDataURL(file)
  }

  return (
    <div
      className="settings-overlay"
      data-settings-overlay
      onClick={(event) => { if (event.target === event.currentTarget) requestClose() }}
      onMouseDown={stopDrag}
      onPointerDown={stopDrag}
    >
      <div
        ref={panelRef}
        className={`settings-panel ${showConfirm ? 'settings-panel--confirm' : ''}`}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="设置"
      >
        <div className="settings-header">
          <h3>设置</h3>
          <button
            ref={overlay.setTrigger}
            className="settings-close"
            onClick={requestClose}
            aria-label="关闭设置"
          >×</button>
        </div>

        <div
          className="settings-content"
          data-settings-scroll
          onMouseDown={stopDrag}
          onPointerDown={stopDrag}
        >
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
                <span className="settings-about__label">范围</span>
                <span className="settings-about__value">前端 UI + 对话系统最小移植</span>
              </div>
            </div>
            <p className="settings-about__desc">其余系统由重写版后续接入。</p>
          </div>
        </div>

        {/* p30 未保存确认条：钉在面板矩形底部，仍在面板内部 */}
        {showConfirm && (
          <div className="settings-confirm" role="alertdialog" aria-label="未保存的设置">
            <span>有未保存的设置，仍要关闭？</span>
            <button type="button" className="settings-confirm__stay" onClick={() => setShowConfirm(false)}>继续编辑</button>
            <button type="button" className="settings-confirm__discard" onClick={() => {
              setShowConfirm(false)
              setDirty(false)
              overlay.reset()
              overlay.close(onClose)
            }}>放弃</button>
          </div>
        )}
      </div>
    </div>
  )
}
