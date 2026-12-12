// src/renderer/components/characters/CharacterSelector.tsx
// 独立角色选择页 — 列表 / 切换 / 新建 / 删除。
// 从 moli-upstream 的 CharacterSelector 移植并适配 Tauri 桥接（window.electronAPI.invoke）。
// 只依赖现有 character:* IPC 与 shared/constants，不引入新依赖，不改其他 UI。

import { useCallback, useEffect, useRef, useState } from 'react'
import { PROVIDERS } from '@shared/constants'
import { buildPersona } from '../../services/character'
import { invalidateCharacterConfigCache } from '../../hooks/useChat'
import { useChatSessionStore } from '../../stores/chatSessionStore'
import { useChatStore } from '../../stores/chatStore'
import { useChatListStore } from '../../stores/chatListStore'
import { kvGet, kvSetSync } from '../../ipc/storage'
import { fileToCompressedDataUrl } from '../../lib/image'
import { WindowControls } from '../layout/WindowControls'
import { AvatarFallback, isPlaceholderAvatar } from '../ui/AvatarIcon'
import {
  ModelConfigFields,
  resolvedBaseUrlOf,
  resolvedModelOf,
  type ModelFieldValue,
} from './ModelConfigFields'
import { TtsConfigFields, EMPTY_TTS_FIELD, type TtsFieldValue } from './TtsConfigFields'
import {
  SparklesIcon,
  CloseIcon,
  FileIcon,
  PlusIcon,
  WarningIcon,
  UserPlaceholderIcon,
} from '../icons/Icons'
import './CharacterSelector.css'

interface CharacterConfig {
  id: string
  name: string
  avatar: string
  persona?: string
  traits?: string[]
  provider?: string
  model?: string
  apiKey?: string
  baseUrl?: string
  [key: string]: unknown
}

const TEMPLATE_LABELS: Record<string, string> = {
  gentle: '温柔体贴',
  funny: '活泼搞笑',
  tsundere: '高冷傲娇',
  cute: '活泼可爱',
  yandere: '病娇',
  intellectual: '知性文艺',
}

// 后端 build_from_params 不读取 templateId，性格靠 traits 落地，这里补上默认标签。
const TEMPLATE_TRAITS: Record<string, string[]> = {
  gentle: ['温柔', '体贴', '善解人意'],
  funny: ['活泼', '幽默', '爱开玩笑'],
  tsundere: ['高冷', '傲娇', '毒舌'],
  cute: ['活泼', '可爱', '元气满满'],
  yandere: ['病娇', '占有欲强', '极端执着'],
  intellectual: ['知性', '文艺', '有深度'],
}

const PROVIDER_LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(PROVIDERS).map(([key, cfg]) => [key, cfg.name])
)

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function toCharacter(value: unknown): CharacterConfig | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') {
    return null
  }
  return value as unknown as CharacterConfig
}

export function CharacterSelector(): React.JSX.Element {
  const [characters, setCharacters] = useState<CharacterConfig[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<CharacterConfig | null>(null)
  const [notice, setNotice] = useState('')
  // 自定义头像存在 kv（char-avatar-<id>）而不是 config.yaml：
  // 后端启动时会把旧版内联 base64 迁出去，这里读回来保持卡片头像不变。
  const [avatarMap, setAvatarMap] = useState<Record<string, string>>({})

  const load = useCallback(async (): Promise<void> => {
    setLoading(true)
    try {
      const list = await window.electronAPI?.invoke('character:list')
      const items = Array.isArray(list)
        ? list.map(toCharacter).filter((c): c is CharacterConfig => c !== null)
        : []
      setCharacters(items)
      const avatars = await Promise.all(
        items.map(async (item) => [item.id, await kvGet<string>(`char-avatar-${item.id}`)] as const)
      )
      const nextAvatars: Record<string, string> = {}
      for (const [id, dataUrl] of avatars) {
        if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image')) nextAvatars[id] = dataUrl
      }
      setAvatarMap(nextAvatars)
      // 让聊天列表跟着角色列表走：新建的角色立刻出现，删掉的角色立刻消失
      useChatListStore.getState().syncWithCharacters(
        items.map((item) => ({ id: item.id, name: item.name, avatar: item.avatar }))
      )
      const active = toCharacter(await window.electronAPI?.invoke('character:active'))
      setActiveId(active?.id ?? null)
    } catch (error) {
      // 读不到列表时不要把页面清空：保留上一次结果并提示
      console.warn('[CharacterSelector] load failed:', error)
      setNotice('角色列表加载失败，请重试')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // 操作反馈自动淡出：原先必须手动点一下提示条才会消失
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  const handleSwitch = async (char: CharacterConfig): Promise<void> => {
    if (char.id === activeId) return
    try {
      const ok = await window.electronAPI?.invoke('character:switch', { id: char.id })
      if (ok === false) {
        setNotice('切换失败，请重试')
        return
      }
    } catch (error) {
      console.warn('[CharacterSelector] switch failed:', error)
      setNotice('切换失败，请重试')
      return
    }
    setActiveId(char.id)
    // 审计修复：这里的「切换」原先只写后端 active 文件，聊天窗口仍停在旧角色。
    // 现在同步会话与 chatStore，回到聊天页就是刚选的角色。
    useChatSessionStore.getState().setCurrentSession({
      id: char.id,
      name: char.name,
      avatar: char.avatar || '🌸',
      online: true
    })
    useChatStore.getState().setCurrentCharacter(char.id)
    if (!useChatListStore.getState().sessions.some((session) => session.id === char.id)) {
      useChatListStore.getState().addSession({
        id: char.id,
        name: char.name,
        avatar: char.avatar || '🌸',
        lastMessage: '开始聊天吧~',
        time: '',
        unread: 0,
        online: true,
        pinned: false,
        avatarVersion: 0
      })
    }
    setNotice(`已切换到「${char.name}」`)
  }

  const handleDelete = async (): Promise<void> => {
    if (!confirmDelete) return
    const deleted = confirmDelete
    let ok: unknown = true
    try {
      ok = await window.electronAPI?.invoke('character:delete', { id: deleted.id })
    } catch (error) {
      // 后端「角色不存在」等错误会以 reject 形式返回，原先没有 catch → 未处理拒绝
      console.warn('[CharacterSelector] delete failed:', error)
      ok = false
    }
    setConfirmDelete(null)
    if (ok === false) {
      setNotice('删除失败，请重试')
      return
    }

    // 审计修复：删除后聊天列表里还留着这个角色，点进去能发消息但后端已经没有配置。
    invalidateCharacterConfigCache()
    useChatStore.getState().clearCharacterMessages(deleted.id)
    useChatListStore.getState().removeSession(deleted.id)
    if (useChatSessionStore.getState().currentSession?.id === deleted.id) {
      const next = useChatListStore.getState().sessions[0]
      if (next) {
        useChatSessionStore.getState().setCurrentSession({
          id: next.id,
          name: next.name,
          avatar: next.avatar,
          online: next.online
        })
        useChatStore.getState().setCurrentCharacter(next.id)
      } else {
        useChatSessionStore.getState().setCurrentSession(null)
      }
    }

    setNotice(`已删除「${deleted.name}」`)
    await load()
  }

  const handleImportShare = async (): Promise<void> => {
    try {
      const result = await window.electronAPI?.invoke('character:share-import') as
        { id?: string; name?: string; promptPackCount?: number } | null
      if (result?.id) {
        invalidateCharacterConfigCache()
        const packs = result.promptPackCount ?? 0
        setNotice(`已导入「${result.name ?? '角色'}」${packs > 0 ? `，含 ${packs} 个提示词包` : ''}`)
        await load()
      } else {
        setNotice('已取消导入')
      }
    } catch (error) {
      // 后端「已取消导入 / 分享包不合法」等错误以 reject 返回
      const message = error instanceof Error ? error.message : String(error)
      console.warn('[CharacterSelector] share import failed:', error)
      setNotice(message.includes('取消') ? '已取消导入' : `导入失败：${message.slice(0, 60)}`)
    }
  }

  const handleExportShare = async (char: CharacterConfig): Promise<void> => {
    try {
      const result = await window.electronAPI?.invoke('character:share-export', {
        id: char.id,
        fileName: char.name
      }) as { path?: string } | null
      setNotice(result?.path ? `「${char.name}」的分享包已导出` : '已取消导出')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.warn('[CharacterSelector] share export failed:', error)
      setNotice(message.includes('取消') ? '已取消导出' : `导出失败：${message.slice(0, 60)}`)
    }
  }

  return (
    <div className="char-selector">
      <div className="char-selector__header" data-tauri-drag-region>
        <div className="char-selector__title" data-tauri-drag-region>
          <span className="char-selector__title-icon"><SparklesIcon size={18} /></span>
          <div>
            <div className="char-selector__title-text">我的角色</div>
            <div className="char-selector__title-sub">共 {characters.length} 个角色</div>
          </div>
        </div>
        <button
          className="char-selector__import"
          onClick={() => void handleImportShare()}
          onMouseDown={(e) => e.stopPropagation()}
          title="导入角色分享包（.xuyu-share）"
        >
          导入分享包
        </button>
        <button
          className="char-selector__add"
          onClick={() => setShowCreate(true)}
          onMouseDown={(e) => e.stopPropagation()}
          title="新建角色"
        >
          <span className="char-selector__add-plus"><PlusIcon size={14} /></span> 新建
        </button>
        {/* 2026-12-12：右上角窗口控制按钮（Windows 惯例） */}
        <WindowControls />
      </div>

      {notice && (
        <div className="char-selector__notice" onClick={() => setNotice('')}>{notice}</div>
      )}

      <div className="char-selector__list">
        {loading && <div className="char-selector__empty">加载中…</div>}
        {!loading && characters.length === 0 && (
          <div className="char-selector__empty">
            <div className="char-selector__empty-icon"><UserPlaceholderIcon size={48} /></div>
            <div className="char-selector__empty-text">还没有角色</div>
            <div className="char-selector__empty-hint">点击右上角「新建」创建第一个聊天对象</div>
          </div>
        )}
        {characters.map((char) => {
          const avatarSrc = avatarMap[char.id] || char.avatar
          const isImage = typeof avatarSrc === 'string' && avatarSrc.startsWith('data:image')
          const isActive = char.id === activeId
          return (
            <div
              key={char.id}
              className={`char-selector__card ${isActive ? 'char-selector__card--active' : ''}`}
              onClick={() => void handleSwitch(char)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  void handleSwitch(char)
                }
              }}
            >
              <div className="char-selector__avatar">
                {isImage ? (
                  <img src={avatarSrc} alt="" />
                ) : isPlaceholderAvatar(avatarSrc) ? (
                  <AvatarFallback kind="bot" size={26} />
                ) : (
                  <span>{avatarSrc}</span>
                )}
              </div>
              <div className="char-selector__info">
                <div className="char-selector__name-row">
                  <span className="char-selector__name">{char.name}</span>
                  {isActive && <span className="char-selector__active-tag">当前</span>}
                </div>
                <div className="char-selector__meta">
                  {char.traits && char.traits.length > 0
                    ? char.traits.slice(0, 3).join(' · ')
                    : (char.persona ? String(char.persona).slice(0, 30) : '未设置性格')}
                </div>
                <div className="char-selector__provider">
                  {PROVIDER_LABELS[char.provider ?? ''] ?? char.provider ?? '默认'} · {char.model ?? '默认模型'}
                </div>
              </div>
              <button
                className="char-selector__share"
                title={`导出「${char.name}」分享包`}
                aria-label={`分享 ${char.name}`}
                onClick={(e) => {
                  e.stopPropagation()
                  void handleExportShare(char)
                }}
              >
                <FileIcon size={12} />
              </button>
              <button
                className="char-selector__delete"
                title={`删除「${char.name}」`}
                aria-label={`删除 ${char.name}`}
                onClick={(e) => {
                  e.stopPropagation()
                  setConfirmDelete(char)
                }}
              >
                <CloseIcon size={12} />
              </button>
            </div>
          )
        })}
      </div>

      {showCreate && (
        <CreateCharacterDialog
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            setShowCreate(false)
            setNotice('角色已创建')
            invalidateCharacterConfigCache()
            void load()
          }}
        />
      )}

      {confirmDelete && (
        <div className="char-selector__overlay" onClick={() => setConfirmDelete(null)}>
          <div className="char-selector__confirm" onClick={(e) => e.stopPropagation()}>
            <div className="char-selector__confirm-icon"><WarningIcon size={20} /></div>
            <div className="char-selector__confirm-title">删除角色</div>
            <div className="char-selector__confirm-text">
              确定删除「{confirmDelete.name}」吗？该角色的对话与记忆数据也会一并移除，此操作不可撤销。
            </div>
            <div className="char-selector__confirm-actions">
              <button className="char-selector__btn" onClick={() => setConfirmDelete(null)}>取消</button>
              <button className="char-selector__btn char-selector__btn--danger" onClick={() => void handleDelete()}>删除</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// 新建角色对话框（精简版：名称 / 头像 / 性格模板 / 模型服务 / API Key）
// 与 ChatList 内完整版并存，调用同一 character:create IPC。
// ---------------------------------------------------------------------------
function CreateCharacterDialog({ onClose, onCreated }: {
  onClose: () => void
  onCreated: () => void
}): React.JSX.Element {
  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState('🌸')
  const [template, setTemplate] = useState('gentle')
  const [modelConfig, setModelConfig] = useState<ModelFieldValue>({
    provider: 'deepseek',
    model: PROVIDERS.deepseek?.defaultModel ?? 'deepseek-chat',
    customModel: '',
    apiKey: '',
    baseUrl: '',
    availableModels: []
  })
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const dialogRef = useRef<HTMLDivElement>(null)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  // Esc 关闭创建弹窗（创建中不允许打断）。
  // 审计修复：这里原先还挂了第二个 Esc 监听，绕过了 creating 判断，
  // 创建请求进行中按 Esc 会把弹窗关掉，按钮一直停在「创建中…」且看不到错误提示。
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !creating) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [creating, onClose])

  const patchModelConfig = (patch: Partial<ModelFieldValue>): void => {
    setModelConfig((prev) => ({ ...prev, ...patch }))
  }
  // 2.0：每角色音色 / 语速（存角色 config）
  const [ttsField, setTtsField] = useState<TtsFieldValue>(EMPTY_TTS_FIELD)
  const patchTtsField = (patch: Partial<TtsFieldValue>): void => {
    setTtsField((prev) => ({ ...prev, ...patch }))
  }

  // 本地图片直接压成 base64 预览；创建成功后走 avatar:save 落盘
  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      setAvatar(await fileToCompressedDataUrl(file, { size: 256, square: true }))
    } catch (error) {
      console.warn('[CharacterSelector] avatar compress failed:', error)
      setCreateError('头像处理失败，请换一张图片')
    }
  }

  const handleCreate = async (): Promise<void> => {
    if (!name.trim() || creating) return
    const normalizedKey = modelConfig.apiKey.trim()
    if (normalizedKey && !/^[\x21-\x7e]+$/.test(normalizedKey)) {
      setCreateError('API Key 里不能有空格、换行或中文，也不要带引号；请重新粘贴')
      return
    }
    setCreating(true)
    setCreateError('')
    try {
      const traits = TEMPLATE_TRAITS[template] ?? TEMPLATE_TRAITS.gentle
      // 审计修复：这里原先不带 persona，新建出来的角色人设是空的，
      // 名字根本不进 system prompt，回复变成通用恋人。
      const persona = buildPersona({ name: name.trim(), traits })
      const pendingAvatar = avatar.startsWith('data:') ? avatar : ''
      const result = await window.electronAPI?.invoke('character:create', {
        templateId: template,
        name: name.trim(),
        // config.yaml 只存 emoji 兜底，图片单独落盘，避免每次 character:list 背几十 KB
        avatar: pendingAvatar ? '🌸' : avatar,
        persona,
        traits,
        provider: modelConfig.provider,
        model: resolvedModelOf(modelConfig),
        apiKey: normalizedKey || undefined,
        baseUrl: resolvedBaseUrlOf(modelConfig) || undefined,
        ttsVoice: ttsField.ttsVoice || undefined,
        ttsVoiceName: ttsField.ttsVoiceName || undefined,
        ttsRate: ttsField.ttsRate ?? undefined,
      })
      if (toCharacter(result)) {
        if (pendingAvatar) {
          const created = result as { id?: string }
          if (created.id) {
            await window.electronAPI?.invoke('avatar:save', { id: created.id, dataUrl: pendingAvatar })
            kvSetSync(`char-avatar-${created.id}`, pendingAvatar)
          }
        }
        onCreated()
      } else {
        setCreateError('创建失败：后端未返回角色信息，请重试')
      }
    } catch (error) {
      console.warn('[CharacterSelector] create failed:', error)
      setCreateError(`创建失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="char-selector__overlay" onClick={onClose}>
      <div className="char-selector__dialog" onClick={(e) => e.stopPropagation()} ref={dialogRef}>
        <div className="char-selector__dialog-header">
          <h3>创建新角色</h3>
          <button className="char-selector__dialog-close" onClick={onClose} aria-label="关闭">
            <CloseIcon size={12} />
          </button>
        </div>

        <div className="char-selector__field">
          <label>名称 *</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="给角色起个名字"
            maxLength={30}
            autoFocus
          />
        </div>

        <div className="char-selector__field">
          <label>头像（emoji 或图片）</label>
          <div className="char-selector__avatar-row">
            <div className="char-selector__avatar-preview">
              {avatar.startsWith('data:image') ? (
                <img src={avatar} alt="" />
              ) : isPlaceholderAvatar(avatar) ? (
                <AvatarFallback kind="bot" size={30} />
              ) : (
                <span>{avatar}</span>
              )}
            </div>
            <input
              type="text"
              value={avatar.startsWith('data:image') ? '' : avatar}
              onChange={(e) => setAvatar(e.target.value)}
              placeholder="🌸 或粘贴图片地址"
            />
            <button
              type="button"
              className="char-selector__avatar-upload"
              onClick={() => avatarInputRef.current?.click()}
            >
              上传图片
            </button>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleAvatarUpload(e)}
              style={{ display: 'none' }}
            />
          </div>
        </div>

        <div className="char-selector__field">
          <label>性格模板</label>
          <div className="char-selector__templates">
            {Object.entries(TEMPLATE_LABELS).map(([id, label]) => (
              <button
                key={id}
                className={`char-selector__template ${template === id ? 'char-selector__template--active' : ''}`}
                onClick={() => setTemplate(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <ModelConfigFields value={modelConfig} onChange={patchModelConfig} />

        <TtsConfigFields value={ttsField} onChange={patchTtsField} />

        {createError && <div className="char-selector__form-error" role="alert">{createError}</div>}

        <div className="char-selector__dialog-actions">
          <button className="char-selector__btn" onClick={onClose}>取消</button>
          <button
            className="char-selector__btn char-selector__btn--primary"
            onClick={() => void handleCreate()}
            disabled={!name.trim() || creating}
          >
            {creating ? '创建中…' : '创建'}
          </button>
        </div>
      </div>
    </div>
  )
}
