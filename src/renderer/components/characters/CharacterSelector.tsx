// src/renderer/components/characters/CharacterSelector.tsx
// 独立角色选择页 — 列表 / 切换 / 新建 / 删除。
// 从 moli-upstream 的 CharacterSelector 移植并适配 Tauri 桥接（window.electronAPI.invoke）。
// 只依赖现有 character:* IPC 与 shared/constants，不引入新依赖，不改其他 UI。

import { useCallback, useEffect, useRef, useState } from 'react'
import { PROVIDERS, isCustomProvider } from '@shared/constants'
import { useOverlay, useEscapeStack } from '../../anim/useOverlay'
import {
  SparklesIcon,
  CloseIcon,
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

const PROVIDER_LABELS: Record<string, string> = {
  deepseek: 'DeepSeek',
  siliconflow: '硅基流动',
  mimo: 'MiMo',
  zhipu: '智谱AI',
  openai: 'OpenAI',
  ollama: 'Ollama',
}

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
  const overlay = useOverlay()
  const deleteTriggerRef = useRef<HTMLElement | null>(null)

  const cancelDelete = useCallback(() => {
    overlay.close(() => setConfirmDelete(null))
  }, [overlay])
  useEscapeStack(!!confirmDelete, cancelDelete)

  const load = useCallback(async (): Promise<void> => {
    setLoading(true)
    try {
      const list = await window.electronAPI?.invoke('character:list')
      const items = Array.isArray(list)
        ? list.map(toCharacter).filter((c): c is CharacterConfig => c !== null)
        : []
      setCharacters(items)
      const active = toCharacter(await window.electronAPI?.invoke('character:active'))
      setActiveId(active?.id ?? null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const handleSwitch = async (char: CharacterConfig): Promise<void> => {
    if (char.id === activeId) return
    const ok = await window.electronAPI?.invoke('character:switch', { id: char.id })
    if (ok === false) {
      setNotice('切换失败，请重试')
      return
    }
    setActiveId(char.id)
    setNotice(`已切换到「${char.name}」`)
  }

  const handleDelete = async (): Promise<void> => {
    if (!confirmDelete) return
    const ok = await window.electronAPI?.invoke('character:delete', { id: confirmDelete.id })
    setConfirmDelete(null)
    if (ok === false) {
      setNotice('删除失败，请重试')
      return
    }
    setNotice(`已删除「${confirmDelete.name}」`)
    await load()
  }

  return (
    <div className="char-selector">
      <div className="char-selector__header">
        <div className="char-selector__title">
          <span className="char-selector__title-icon"><SparklesIcon size={18} /></span>
          <div>
            <div className="char-selector__title-text">我的角色</div>
            <div className="char-selector__title-sub">共 {characters.length} 个角色</div>
          </div>
        </div>
        <button className="char-selector__add" onClick={() => setShowCreate(true)} title="新建角色">
          <span className="char-selector__add-plus">+</span> 新建
        </button>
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
          const isImage = typeof char.avatar === 'string' && char.avatar.startsWith('data:image')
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
                  <img src={char.avatar} alt="" />
                ) : (
                  <span>{char.avatar || '🌸'}</span>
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
                className="char-selector__delete"
                title={`删除「${char.name}」`}
                aria-label={`删除 ${char.name}`}
                ref={(el) => { if (el && confirmDelete?.id === char.id) deleteTriggerRef.current = el }}
                onClick={(e) => {
                  e.stopPropagation()
                  deleteTriggerRef.current = e.currentTarget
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
            void load()
          }}
        />
      )}

      {confirmDelete && (
        <div className="char-selector__overlay" onClick={cancelDelete}>
          {/* p30 action sheet：危险操作卡 + 取消单独一张卡 */}
          <div className="char-selector__action-wrap" onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true">
            <div className="char-selector__action-card">
              <div className="char-selector__confirm-icon"><WarningIcon size={20} /></div>
              <div className="char-selector__confirm-title">删除角色</div>
              <div className="char-selector__confirm-text">
                确定删除「{confirmDelete.name}」吗？该角色的对话与记忆数据也会一并移除，此操作不可撤销。
              </div>
              <button
                className="char-selector__action-item char-selector__action-item--danger"
                onClick={() => void handleDelete()}
              >删除</button>
            </div>
            <button className="char-selector__action-cancel" onClick={cancelDelete}>取消</button>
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
  const [provider, setProvider] = useState('deepseek')
  const [model, setModel] = useState<string>(PROVIDERS.deepseek?.defaultModel ?? 'deepseek-chat')
  const [apiKey, setApiKey] = useState('')
  const [customBaseUrl, setCustomBaseUrl] = useState('')
  const [customModel, setCustomModel] = useState('')
  const [creating, setCreating] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const handleProviderChange = (next: string): void => {
    setProvider(next)
    const cfg = PROVIDERS[next]
    if (cfg) {
      setModel(cfg.defaultModel)
    }
  }

  const isCustom = isCustomProvider(provider)
  const resolvedBaseUrl = isCustom ? customBaseUrl.trim() : PROVIDERS[provider]?.baseUrl
  const resolvedModel = isCustom ? customModel.trim() : model

  const handleCreate = async (): Promise<void> => {
    if (!name.trim() || creating) return
    setCreating(true)
    try {
      const result = await window.electronAPI?.invoke('character:create', {
        templateId: template,
        name: name.trim(),
        avatar,
        traits: TEMPLATE_TRAITS[template] ?? TEMPLATE_TRAITS.gentle,
        provider,
        model: resolvedModel,
        apiKey: apiKey || undefined,
        baseUrl: resolvedBaseUrl || undefined,
      })
      if (toCharacter(result)) {
        onCreated()
      }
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
              {avatar.startsWith('data:image') ? <img src={avatar} alt="" /> : <span>{avatar}</span>}
            </div>
            <input
              type="text"
              value={avatar}
              onChange={(e) => setAvatar(e.target.value)}
              placeholder="🌸 或粘贴图片地址"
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

        <div className="char-selector__field">
          <label>模型服务</label>
          <select value={provider} onChange={(e) => handleProviderChange(e.target.value)}>
            {Object.entries(PROVIDERS).map(([key, cfg]) => (
              <option key={key} value={key}>{cfg.name}</option>
            ))}
          </select>
        </div>

        {isCustom && (
          <div className="char-selector__field">
            <label>中转站地址（OpenAI 兼容 baseUrl）</label>
            <input
              type="text"
              value={customBaseUrl}
              onChange={(e) => setCustomBaseUrl(e.target.value)}
              placeholder="https://你的中转站/v1"
            />
          </div>
        )}

        <div className="char-selector__field">
          <label>模型名称</label>
          {isCustom ? (
            <input
              type="text"
              value={customModel}
              onChange={(e) => setCustomModel(e.target.value)}
              placeholder="中转站支持的模型 ID，如 deepseek-chat"
            />
          ) : (
            <select value={model} onChange={(e) => setModel(e.target.value)}>
              {(PROVIDERS[provider]?.models ?? []).map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          )}
        </div>

        <div className="char-selector__field">
          <label>API Key</label>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="sk-...（可选，也可用全局配置）"
          />
        </div>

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
