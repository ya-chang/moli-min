// src/renderer/components/contacts/ContactDetail.tsx
// 联系人详情 — 显示在中间区域，支持修改头像

import { useState, useEffect, useRef, useCallback } from 'react'
import { PROVIDERS } from '@shared/constants'
import { useContactStore } from '../../stores/contactStore'
import { useChatListStore } from '../../stores/chatListStore'
import { MinimizeIcon, MaximizeIcon, CloseIcon } from '../icons/Icons'
import './ContactList.css'

type FrequencyMode = 'follow_user' | 'every_message' | 'random'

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
  const [emojiFreqMode, setEmojiFreqMode] = useState<FrequencyMode>('follow_user')

  const session = sessions.find((s) => s.id === selectedContactId)

  const [charData, setCharData] = useState<Record<string, unknown> | null>(null)
  const [loading, setLoading] = useState(true)

  // 从后端加载角色数据（包含视觉配置等所有字段）
  const loadCharData = useCallback(async (): Promise<void> => {
    if (!selectedContactId) { setLoading(false); return }
    setLoading(true)
    try {
      const charList = await window.electronAPI?.invoke('character:list') as Array<Record<string, unknown>> | null
      const char = charList?.find(c => c.id === selectedContactId)
      setCharData(char || null)
    } catch {
      setCharData(null)
    } finally {
      setLoading(false)
    }
  }, [selectedContactId])

  useEffect(() => {
    loadCharData()
  }, [loadCharData])

  useEffect(() => {
    if (!selectedContactId) return
    // 从后端加载自定义头像
    const loadAvatar = async () => {
      try {
        const result = await window.electronAPI?.invoke('avatar:load', { id: selectedContactId }) as
          | { success?: boolean; dataUrl?: string }
          | null
        if (result?.success && result.dataUrl) {
          setCustomAvatar(result.dataUrl)
        } else {
          setCustomAvatar(null)
        }
      } catch {
        setCustomAvatar(null)
      }
    }
    loadAvatar()
  }, [selectedContactId, session?.avatarVersion])

  useEffect(() => {
    setShowApiKey(false)
  }, [selectedContactId])

  // 加载表情包频率设置 — 从后端读取
  useEffect(() => {
    if (!selectedContactId) return
    const currentId = selectedContactId

    const loadEmojiConfig = async (): Promise<void> => {
      try {
        const config = await window.electronAPI?.invoke('emoji:get-config', currentId) as { frequencyMode?: FrequencyMode } | null
        // 竞态检查：如果加载期间角色已切换，丢弃结果
        if (currentId !== selectedContactId) return
        if (config?.frequencyMode) {
          setEmojiFreqMode(config.frequencyMode)
        } else {
          setEmojiFreqMode('follow_user')
        }
      } catch {
        if (currentId !== selectedContactId) return
        setEmojiFreqMode('follow_user')
      }
    }
    loadEmojiConfig()
  }, [selectedContactId])

  // 保存表情包频率设置 — 写后端
  const handleEmojiFreqChange = useCallback(async (mode: FrequencyMode): Promise<void> => {
    setEmojiFreqMode(mode)
    if (!selectedContactId) return
    try {
      await window.electronAPI?.invoke('emoji:update-config', selectedContactId, { frequencyMode: mode })
    } catch (err) {
      console.error('保存表情包频率设置失败:', err)
    }
  }, [selectedContactId])

  // 头像上传
  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]
    if (!file || !selectedContactId) return
    const reader = new FileReader()
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string
      if (dataUrl) {
        // 保存到后端文件系统
        window.electronAPI?.invoke('avatar:save', { id: selectedContactId, dataUrl })
        // 更新角色配置中的 avatar 字段
        window.electronAPI?.invoke('character:update', {
          id: selectedContactId,
          updates: { avatar: dataUrl }
        })
        // 通知刷新
        setCustomAvatar(dataUrl)
        bumpAvatarVersion(selectedContactId)
      }
    }
    reader.readAsDataURL(file)
    // 清空 input 允许重复选择同一文件
    e.target.value = ''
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
          <button className="contact-detail__win-btn" onClick={() => window.electronAPI?.minimize()} onMouseDown={stopDrag} title="最小化">
            <MinimizeIcon size={12} />
          </button>
          <button className="contact-detail__win-btn" onClick={() => window.electronAPI?.maximize()} onMouseDown={stopDrag} title="最大化">
            <MaximizeIcon size={12} />
          </button>
          <button className="contact-detail__win-btn contact-detail__win-btn--close" onClick={() => window.electronAPI?.close()} onMouseDown={stopDrag} title="关闭">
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

        {/* 表情包设置 */}
        <div className="contact-detail__section">
          <div className="contact-detail__section-title">表情包设置</div>
          
          <div className="contact-detail__row">
            <span className="contact-detail__label">AI发表情包频率</span>
            <div className="contact-detail__emoji-freq">
              <label className="contact-detail__radio">
                <input 
                  type="radio" 
                  name="emojiFreq" 
                  value="follow_user" 
                  checked={emojiFreqMode === 'follow_user'}
                  onChange={() => handleEmojiFreqChange('follow_user')}
                />
                <span>跟随用户频率</span>
              </label>
              <label className="contact-detail__radio">
                <input 
                  type="radio" 
                  name="emojiFreq" 
                  value="every_message"
                  checked={emojiFreqMode === 'every_message'}
                  onChange={() => handleEmojiFreqChange('every_message')}
                />
                <span>每句话都发</span>
              </label>
              <label className="contact-detail__radio">
                <input 
                  type="radio" 
                  name="emojiFreq" 
                  value="random"
                  checked={emojiFreqMode === 'random'}
                  onChange={() => handleEmojiFreqChange('random')}
                />
                <span>随机概率发</span>
              </label>
            </div>
          </div>
        </div>
      </div>

    </div>
  )
}