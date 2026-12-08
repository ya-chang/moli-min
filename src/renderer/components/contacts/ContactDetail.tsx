// src/renderer/components/contacts/ContactDetail.tsx
// 联系人详情 — 显示在中间区域，支持修改头像

import { useState, useEffect, useRef } from 'react'
import { PROVIDERS } from '@shared/constants'
import { useContactStore } from '../../stores/contactStore'
import { useChatListStore } from '../../stores/chatListStore'
import { kvSetSync } from '../../ipc/storage'
import { fileToCompressedDataUrl } from '../../lib/image'
import { MinimizeIcon, MaximizeIcon, CloseIcon } from '../icons/Icons'
import './ContactList.css'

export function ContactDetail(): React.JSX.Element | null {
  // Tauri 无边框窗口拖动区内的交互元素需阻止 mousedown 冒泡，否则点击被吞。
  const stopDrag = (e: React.MouseEvent): void => e.stopPropagation()
  const selectedContactId = useContactStore((s) => s.selectedContactId)
  const setSelectedContactId = useContactStore((s) => s.setSelectedContactId)
  const sessions = useChatListStore((s) => s.sessions)
  const bumpAvatarVersion = useChatListStore((s) => s.bumpAvatarVersion)
  const [showApiKey, setShowApiKey] = useState(false)
  const [customAvatar, setCustomAvatar] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const session = sessions.find((s) => s.id === selectedContactId)

  const [charData, setCharData] = useState<Record<string, unknown> | null>(null)
  const [loading, setLoading] = useState(true)

  // 从后端加载角色数据。
  // 审计修复：快速连点不同联系人时，先发的请求可能后返回，把详情刷成上一个人的；
  // 这里用 cancelled 标记丢弃过期响应，并保留告警而不是空 catch。
  useEffect(() => {
    let cancelled = false
    if (!selectedContactId) {
      setCharData(null)
      setLoading(false)
      return () => { cancelled = true }
    }
    setLoading(true)
    const load = async (): Promise<void> => {
      try {
        const charList = await window.electronAPI?.invoke('character:list') as Array<Record<string, unknown>> | null
        if (cancelled) return
        setCharData(charList?.find((c) => c.id === selectedContactId) || null)
      } catch (error) {
        if (cancelled) return
        console.warn('[ContactDetail] character:list failed:', error)
        setCharData(null)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [selectedContactId])

  useEffect(() => {
    if (!selectedContactId) {
      setCustomAvatar(null)
      return
    }
    let cancelled = false
    // 从后端加载自定义头像
    const loadAvatar = async (): Promise<void> => {
      try {
        const result = await window.electronAPI?.invoke('avatar:load', { id: selectedContactId }) as
          | { success?: boolean; dataUrl?: string }
          | null
        if (cancelled) return
        if (result?.success && result.dataUrl) {
          setCustomAvatar(result.dataUrl)
        } else {
          setCustomAvatar(null)
        }
      } catch (error) {
        if (cancelled) return
        // 没有头像文件是正常情况，但仍记录日志方便排查读盘失败
        console.warn('[ContactDetail] avatar:load failed:', error)
        setCustomAvatar(null)
      }
    }
    void loadAvatar()
    return () => { cancelled = true }
  }, [selectedContactId, session?.avatarVersion])

  useEffect(() => {
    setShowApiKey(false)
  }, [selectedContactId])

  // 头像上传：先压到 256px，再落盘 + 更新角色 + 同步列表缓存
  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !selectedContactId) return
    let dataUrl: string
    try {
      dataUrl = await fileToCompressedDataUrl(file, { size: 256, square: true })
    } catch (error) {
      console.warn('[ContactDetail] avatar compress failed:', error)
      return
    }
    try {
      await window.electronAPI?.invoke('avatar:save', { id: selectedContactId, dataUrl })
      await window.electronAPI?.invoke('character:update', {
        id: selectedContactId,
        updates: { avatar: dataUrl }
      })
    } catch (error) {
      console.warn('[ContactDetail] avatar save failed:', error)
      return
    }
    // 审计修复：原先只改本页状态，聊天列表和聊天窗口的头像都不跟着变。
    // 这两处读的是 kv 里的 char-avatar-<id>，必须同步写入。
    kvSetSync(`char-avatar-${selectedContactId}`, dataUrl)
    setCustomAvatar(dataUrl)
    bumpAvatarVersion(selectedContactId)
  }

  if (!session || !selectedContactId) return null

  if (loading) {
    return (
      <div className="contact-detail">
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
          加载中...
        </div>
      </div>
    )
  }

  const isImage = customAvatar && customAvatar.startsWith('data:image')
  const displayAvatar = isImage ? customAvatar : session.avatar

  const maskApiKey = (key: string): string => {
    if (!key) return '未设置'
    if (key.length <= 8) return '****'
    return key.slice(0, 4) + '****' + key.slice(-4)
  }

  // 标签从统一 PROVIDERS 派生，新增商家无需再改这里
  const providerLabels: Record<string, string> = Object.fromEntries(
    Object.entries(PROVIDERS).map(([key, cfg]) => [key, cfg.name])
  )

  const provider = (charData?.provider as string) || '未知'
  const model = (charData?.model as string) || '未知'
  const apiKey = (charData?.apiKey as string) || ''
  const persona = (charData?.persona as string) || ''
  const catchphrase = (charData?.catchphrase as string) || ''
  const traitsRaw = charData?.traits
  const traits: string[] = Array.isArray(traitsRaw)
    ? traitsRaw
    : typeof traitsRaw === 'string'
      ? traitsRaw.split(/[,，]/).map((t: string) => t.trim()).filter(Boolean)
      : []

  return (
    <div className="contact-detail">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarUpload}
        style={{ display: 'none' }}
      />

      <div className="contact-detail__titlebar" data-tauri-drag-region>
        <button className="contact-detail__back" onClick={() => setSelectedContactId(null)} onMouseDown={stopDrag}>
          ← 返回通讯录
        </button>
        <span className="contact-detail__title">对象详情</span>
        <div className="contact-detail__window-controls">
          <button className="contact-detail__win-btn" onClick={() => window.electronAPI?.minimize()} onMouseDown={stopDrag} title="最小化" aria-label="最小化">
            <MinimizeIcon size={12} />
          </button>
          <button className="contact-detail__win-btn" onClick={() => window.electronAPI?.maximize()} onMouseDown={stopDrag} title="最大化" aria-label="最大化">
            <MaximizeIcon size={12} />
          </button>
          <button className="contact-detail__win-btn contact-detail__win-btn--close" onClick={() => window.electronAPI?.close()} onMouseDown={stopDrag} title="关闭" aria-label="关闭窗口">
            <CloseIcon size={12} />
          </button>
        </div>
      </div>

      <div className="contact-detail__body">
        <div className="contact-detail__profile">
          <div className="contact-detail__avatar contact-detail__avatar--editable" onClick={() => fileInputRef.current?.click()}>
            {isImage ? (
              <img src={displayAvatar} alt="avatar" />
            ) : (
              <span className="contact-detail__avatar-emoji">{displayAvatar}</span>
            )}
            <div className="contact-detail__avatar-overlay">修改头像</div>
          </div>
          <div className="contact-detail__name">{session.name}</div>
        </div>

        <div className="contact-detail__section">
          <div className="contact-detail__section-title">基本信息</div>

          <div className="contact-detail__row">
            <span className="contact-detail__label">模型服务</span>
            <span className="contact-detail__value">{providerLabels[provider] || provider}</span>
          </div>

          <div className="contact-detail__row">
            <span className="contact-detail__label">模型</span>
            <span className="contact-detail__value">{model}</span>
          </div>

          <div className="contact-detail__row">
            <span className="contact-detail__label">API Key</span>
            <div className="contact-detail__api-key">
              <span className="contact-detail__value">
                {showApiKey ? (apiKey || '未设置') : maskApiKey(apiKey)}
              </span>
              <button
                className="contact-detail__toggle-btn"
                onClick={() => setShowApiKey(!showApiKey)}
              >
                {showApiKey ? '隐藏' : '显示'}
              </button>
            </div>
          </div>
        </div>

        <div className="contact-detail__section">
          <div className="contact-detail__section-title">性格设定</div>

          {traits.length > 0 && (
            <div className="contact-detail__traits">
              {traits.map((trait, i) => (
                <span key={i} className="contact-detail__trait-tag">{trait}</span>
              ))}
            </div>
          )}

          {catchphrase && (
            <div className="contact-detail__row">
              <span className="contact-detail__label">口头禅</span>
              <span className="contact-detail__value contact-detail__value--catchphrase">{catchphrase}</span>
            </div>
          )}
        </div>

        {persona && (
          <div className="contact-detail__section">
            <div className="contact-detail__section-title">人设描述</div>
            <div className="contact-detail__persona">{persona}</div>
          </div>
        )}
      </div>

    </div>
  )
}
