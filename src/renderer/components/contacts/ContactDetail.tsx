// src/renderer/components/contacts/ContactDetail.tsx
// 联系人详情 — 显示在中间区域，支持修改头像、名字、模型服务与 API Key

import { useState, useEffect, useRef } from 'react'
import { PROVIDERS, isCustomProvider } from '@shared/constants'
import { useContactStore } from '../../stores/contactStore'
import { useChatListStore } from '../../stores/chatListStore'
import { useChatSessionStore } from '../../stores/chatSessionStore'
import { invalidateCharacterConfigCache } from '../../hooks/useChat'
import { kvSetSync } from '../../ipc/storage'
import { fileToCompressedDataUrl } from '../../lib/image'
import { MinimizeIcon, MaximizeIcon, CloseIcon } from '../icons/Icons'
import './ContactList.css'

interface CharacterDetailData {
  id?: string
  name?: string
  avatar?: string
  persona?: string
  traits?: string[] | string
  catchphrase?: string
  provider?: string
  model?: string
  apiKey?: string
  baseUrl?: string
  [key: string]: unknown
}

interface Draft {
  name: string
  provider: string
  model: string
  apiKey: string
  baseUrl: string
  traits: string
  catchphrase: string
  persona: string
}

const EMPTY_DRAFT: Draft = {
  name: '',
  provider: 'deepseek',
  model: '',
  apiKey: '',
  baseUrl: '',
  traits: '',
  catchphrase: '',
  persona: ''
}

function parseTraits(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
  }
  if (typeof raw === 'string') {
    return raw.split(/[,，]/).map((item) => item.trim()).filter(Boolean)
  }
  return []
}

export function ContactDetail(): React.JSX.Element | null {
  // Tauri 无边框窗口拖动区内的交互元素需阻止 mousedown 冒泡，否则点击被吞。
  const stopDrag = (e: React.MouseEvent): void => e.stopPropagation()
  const selectedContactId = useContactStore((s) => s.selectedContactId)
  const setSelectedContactId = useContactStore((s) => s.setSelectedContactId)
  const sessions = useChatListStore((s) => s.sessions)
  const bumpAvatarVersion = useChatListStore((s) => s.bumpAvatarVersion)
  const updateSessionInfo = useChatListStore((s) => s.updateSessionInfo)
  const currentSession = useChatSessionStore((s) => s.currentSession)
  const setCurrentSession = useChatSessionStore((s) => s.setCurrentSession)
  const [showApiKey, setShowApiKey] = useState(false)
  const [customAvatar, setCustomAvatar] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const session = sessions.find((s) => s.id === selectedContactId)

  const [charData, setCharData] = useState<CharacterDetailData | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)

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
        const charList = await window.electronAPI?.invoke('character:list') as CharacterDetailData[] | null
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

  // 切换对象时退出编辑态与明文 Key，避免把上一个角色的草稿留在界面上
  useEffect(() => {
    setShowApiKey(false)
    setEditing(false)
    setSaving(false)
    setSaveError('')
  }, [selectedContactId])

  // 编辑态 Esc 取消；保存中不响应，否则会出现「界面关了、请求还在飞」
  useEffect(() => {
    if (!editing) return
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !saving) {
        e.stopPropagation()
        setEditing(false)
        setSaveError('')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [editing, saving])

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
    } catch (error) {
      console.warn('[ContactDetail] avatar save failed:', error)
      return
    }
    // 审计修复：原先这里还会把整段 base64 写进 config.yaml 的 avatar，
    // 导致 character:list 每次带着图片走 IPC（发消息前都会调一次）。
    // 图片只落在 avatars/ + kv，config 保持轻量。
    // 审计修复：原先只改本页状态，聊天列表和聊天窗口的头像都不跟着变。
    // 这两处读的是 kv 里的 char-avatar-<id>，必须同步写入。
    kvSetSync(`char-avatar-${selectedContactId}`, dataUrl)
    setCustomAvatar(dataUrl)
    bumpAvatarVersion(selectedContactId)
  }

  const startEdit = (): void => {
    const data = charData || {}
    setDraft({
      name: String(data.name ?? session?.name ?? ''),
      provider: String(data.provider ?? 'deepseek'),
      model: String(data.model ?? ''),
      apiKey: String(data.apiKey ?? ''),
      baseUrl: String(data.baseUrl ?? ''),
      traits: parseTraits(data.traits).join(','),
      catchphrase: String(data.catchphrase ?? ''),
      persona: String(data.persona ?? '')
    })
    setSaveError('')
    setEditing(true)
  }

  const handleSave = async (): Promise<void> => {
    if (saving || !selectedContactId) return
    const name = draft.name.trim()
    if (!name) {
      setSaveError('名字不能为空')
      return
    }
    const provider = draft.provider
    const custom = isCustomProvider(provider)
    const model = draft.model.trim() || (custom ? '' : (PROVIDERS[provider]?.defaultModel || ''))
    if (!model) {
      setSaveError('请填写模型名称')
      return
    }
    const baseUrl = custom ? draft.baseUrl.trim() : (PROVIDERS[provider]?.baseUrl || '')
    if (custom && !baseUrl) {
      setSaveError('自定义中转站需要填写接口地址')
      return
    }

    // 后端人设里写死了角色名（「你是小薇……」）。改名时不跟着改，
    // 模型会继续自称旧名字，所以这里把简介里的旧名一并替换。
    const oldName = String(charData?.name ?? '')
    let persona = draft.persona
    if (oldName && oldName !== name && persona.includes(oldName)) {
      persona = persona.split(oldName).join(name)
    }

    setSaving(true)
    setSaveError('')
    try {
      const result = await window.electronAPI?.invoke('character:update', {
        id: selectedContactId,
        updates: {
          name,
          provider,
          model,
          baseUrl: baseUrl || null,
          apiKey: draft.apiKey.trim() || null,
          traits: parseTraits(draft.traits),
          catchphrase: draft.catchphrase.trim() || null,
          persona
        }
      }) as CharacterDetailData | null

      // 模型/Key 改完立刻让 5 秒配置缓存失效，否则下一条消息仍用旧配置
      invalidateCharacterConfigCache()
      if (result && typeof result === 'object') setCharData(result)
      updateSessionInfo(selectedContactId, { name })
      if (currentSession?.id === selectedContactId) {
        setCurrentSession({ ...currentSession, name })
      }
      setEditing(false)
    } catch (error) {
      console.warn('[ContactDetail] character:update failed:', error)
      setSaveError(`保存失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSaving(false)
    }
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

  const provider = String(charData?.provider ?? '')
  const model = String(charData?.model ?? '')
  const apiKey = String(charData?.apiKey ?? '')
  const persona = String(charData?.persona ?? '')
  const catchphrase = String(charData?.catchphrase ?? '')
  const traits = parseTraits(charData?.traits)
  const customProvider = isCustomProvider(draft.provider)
  const modelOptions = PROVIDERS[draft.provider]?.models || []
  // 旧配置里的模型可能已经不在列表里（例如已下线的型号），select 会静默跳到第一项。
  // 把当前值补进选项，保存时不会被悄悄改掉。
  const modelChoices = draft.model && !modelOptions.includes(draft.model)
    ? [draft.model, ...modelOptions]
    : modelOptions

  const setField = (patch: Partial<Draft>): void => setDraft((prev) => ({ ...prev, ...patch }))

  const handleProviderChange = (nextProvider: string): void => {
    const nextModels = PROVIDERS[nextProvider]?.models || []
    setDraft((prev) => ({
      ...prev,
      provider: nextProvider,
      // 换商家后旧模型名基本无效，没有就落到该商家的默认模型
      model: nextModels.includes(prev.model) ? prev.model : (nextModels[0] || '')
    }))
  }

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
        {!editing && (
          <button className="contact-detail__edit-btn" onClick={startEdit} onMouseDown={stopDrag}>
            编辑资料
          </button>
        )}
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

        {editing ? (
          <>
            <div className="contact-detail__section">
              <div className="contact-detail__section-title">基本信息</div>

              <label className="contact-detail__field">
                <span className="contact-detail__field-label">名字</span>
                <input
                  className="contact-detail__input"
                  type="text"
                  value={draft.name}
                  onChange={(e) => setField({ name: e.target.value })}
                  placeholder="对方叫什么"
                  autoFocus
                />
              </label>

              <label className="contact-detail__field">
                <span className="contact-detail__field-label">模型服务</span>
                <select
                  className="contact-detail__input"
                  value={draft.provider}
                  onChange={(e) => handleProviderChange(e.target.value)}
                >
                  {Object.entries(PROVIDERS).map(([key, cfg]) => (
                    <option key={key} value={key}>{cfg.name}</option>
                  ))}
                </select>
              </label>

              {customProvider && (
                <label className="contact-detail__field">
                  <span className="contact-detail__field-label">接口地址（OpenAI 兼容 baseUrl）</span>
                  <input
                    className="contact-detail__input"
                    type="text"
                    value={draft.baseUrl}
                    onChange={(e) => setField({ baseUrl: e.target.value })}
                    placeholder="https://你的中转站/v1"
                  />
                  <span className="contact-detail__hint">末尾一般带 /v1；换回预设商家会自动用回官方地址</span>
                </label>
              )}

              <label className="contact-detail__field">
                <span className="contact-detail__field-label">模型</span>
                {customProvider ? (
                  <input
                    className="contact-detail__input"
                    type="text"
                    value={draft.model}
                    onChange={(e) => setField({ model: e.target.value })}
                    placeholder="中转站支持的模型 ID，如 deepseek-chat"
                  />
                ) : (
                  <select
                    className="contact-detail__input"
                    value={draft.model}
                    onChange={(e) => setField({ model: e.target.value })}
                  >
                    {modelChoices.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                )}
              </label>

              <label className="contact-detail__field">
                <span className="contact-detail__field-label">API Key</span>
                <div className="contact-detail__api-key">
                  <input
                    className="contact-detail__input"
                    type={showApiKey ? 'text' : 'password'}
                    value={draft.apiKey}
                    onChange={(e) => setField({ apiKey: e.target.value })}
                    placeholder="sk-..."
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    className="contact-detail__toggle-btn"
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                  >
                    {showApiKey ? '隐藏' : '显示'}
                  </button>
                </div>
                <span className="contact-detail__hint">留空表示清除；Key 只存在本机的角色配置里</span>
              </label>
            </div>

            <div className="contact-detail__section">
              <div className="contact-detail__section-title">性格设定</div>

              <label className="contact-detail__field">
                <span className="contact-detail__field-label">性格特点</span>
                <input
                  className="contact-detail__input"
                  type="text"
                  value={draft.traits}
                  onChange={(e) => setField({ traits: e.target.value })}
                  placeholder="如：温柔,体贴,爱撒娇"
                />
                <span className="contact-detail__hint">逗号分隔</span>
              </label>

              <label className="contact-detail__field">
                <span className="contact-detail__field-label">口头禅</span>
                <input
                  className="contact-detail__input"
                  type="text"
                  value={draft.catchphrase}
                  onChange={(e) => setField({ catchphrase: e.target.value })}
                  placeholder="如：嗯嗯~"
                />
              </label>

              <label className="contact-detail__field">
                <span className="contact-detail__field-label">人设描述</span>
                <textarea
                  className="contact-detail__input contact-detail__textarea"
                  value={draft.persona}
                  onChange={(e) => setField({ persona: e.target.value })}
                  rows={8}
                  placeholder="这段会原样作为角色设定发给模型"
                />
              </label>
            </div>

            <div className="contact-detail__actions">
              {saveError && <span className="contact-detail__error" role="alert">{saveError}</span>}
              <button className="contact-detail__save-btn" onClick={handleSave} disabled={saving}>
                {saving ? '保存中…' : '保存'}
              </button>
              <button
                className="contact-detail__cancel-btn"
                onClick={() => { setEditing(false); setSaveError('') }}
                disabled={saving}
              >
                取消
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="contact-detail__section">
              <div className="contact-detail__section-title">基本信息</div>

              <div className="contact-detail__row">
                <span className="contact-detail__label">模型服务</span>
                <span className="contact-detail__value">{providerLabels[provider] || provider || '未设置'}</span>
              </div>

              <div className="contact-detail__row">
                <span className="contact-detail__label">模型</span>
                <span className="contact-detail__value">{model || '未设置'}</span>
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
          </>
        )}
      </div>

    </div>
  )
}
