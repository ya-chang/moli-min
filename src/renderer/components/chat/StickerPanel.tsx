// src/renderer/components/chat/StickerPanel.tsx
// 表情面板（1.5.0）：网格选图 + 最近使用置顶 + 上传（多选/文件夹）+ 管理（改标签/删除/分组）+ 控制项。
//
// 标签规则（硬约束）：上传的裸图一律手动打标——上传后弹出打标表单引导填 情绪/场景/关键词，
// 不填也能存（检索不到）；这里绝不做任何自动/视觉打标。

import { useEffect, useMemo, useRef, useState } from 'react'
import { useStickerStore, orderForPanel, scoreStickerLocal } from '../../stores/stickerStore'
import { fileToCompressedDataUrl } from '../../lib/image'
import { PlusIcon, FolderPlusIcon } from '../icons/Icons'
import type { StickerEntry } from '@shared/types'
import './StickerPanel.css'

interface StickerPanelProps {
  onPick: (sticker: StickerEntry) => void
  onClose: () => void
}

const FREQUENCY_OPTIONS: Array<{ value: 'rare' | 'normal' | 'often'; label: string }> = [
  { value: 'rare', label: '少' },
  { value: 'normal', label: '正常' },
  { value: 'often', label: '多' }
]

export function StickerPanel({ onPick, onClose }: StickerPanelProps): React.JSX.Element {
  const {
    stickers,
    settings,
    load,
    add,
    update,
    remove,
    saveSettings,
    touch,
    recentIds
  } = useStickerStore()
  const [query, setQuery] = useState('')
  const [manageMode, setManageMode] = useState(false)
  const [editing, setEditing] = useState<StickerEntry | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!useStickerStore.getState().loaded) void load()
  }, [load])

  // 点面板外关闭
  useEffect(() => {
    const handleDown = (event: MouseEvent): void => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) onClose()
    }
    document.addEventListener('mousedown', handleDown)
    return () => document.removeEventListener('mousedown', handleDown)
  }, [onClose])

  const { recent, rest } = useMemo(
    () => orderForPanel(stickers, recentIds()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stickers]
  )

  // 搜索：纯文本打分，有命中的排前（不做看图选图）
  const filtered = useMemo(() => {
    const q = query.trim()
    if (!q) return { recent, rest }
    const scored = [...stickers]
      .map((item) => ({ item, score: scoreStickerLocal(q, item) }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((row) => row.item)
    return { recent: scored, rest: [] }
  }, [query, recent, rest, stickers])

  const handlePick = (sticker: StickerEntry): void => {
    if (manageMode) {
      setEditing(sticker)
      return
    }
    touch(sticker.id)
    onPick(sticker)
    onClose()
  }

  // 上传：多选图/文件夹 → 压缩 → 上传后引导手动打标（不填也能存，但检索不到）
  const handleFiles = async (files: FileList | null): Promise<void> => {
    if (!files || files.length === 0) return
    setUploading(true)
    try {
      const images = Array.from(files).filter((file) => file.type.startsWith('image/'))
      let first: StickerEntry | null = null
      for (const file of images.slice(0, 50)) {
        const dataUrl = await fileToCompressedDataUrl(file, { size: 256, square: false })
        // 裸图入库：标签留空（检索不到），紧接着弹打标表单引导补标签
        const created = await add({
          name: file.name.replace(/\.[^.]+$/, ''),
          dataUrl,
          emotion: [],
          scene: [],
          keywords: [],
          group: ''
        })
        if (!first && created) first = created
      }
      // 上传后 UI 提示引导打标：直接打开第一张的打标表单
      if (first) setEditing(first)
    } catch (error) {
      console.warn('[StickerPanel] 上传失败:', error)
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="sticker-panel" ref={panelRef} role="dialog" aria-label="表情面板">
      <div className="sticker-panel__header">
        <input
          className="sticker-panel__search"
          placeholder="搜情绪 / 场景 / 关键词"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          className={`sticker-panel__tool-btn ${manageMode ? 'sticker-panel__tool-btn--active' : ''}`}
          onClick={() => setManageMode((mode) => !mode)}
          title="管理：改标签 / 删除 / 分组"
        >
          管理
        </button>
      </div>

      <div className="sticker-panel__controls">
        <label className="sticker-panel__control">
          <span>AI 发表情</span>
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) => void saveSettings({ enabled: e.target.checked })}
          />
        </label>
        <label className="sticker-panel__control">
          <span>发送频率</span>
          <select
            value={settings.frequencyMode}
            onChange={(e) =>
              void saveSettings({ frequencyMode: e.target.value as 'rare' | 'normal' | 'often' })
            }
          >
            {FREQUENCY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="sticker-panel__control sticker-panel__control--slider">
          <span>显示大小 {settings.sizePercent}%</span>
          <input
            type="range"
            min={50}
            max={200}
            step={10}
            value={settings.sizePercent}
            onChange={(e) => void saveSettings({ sizePercent: Number(e.target.value) })}
          />
        </label>
      </div>

      <div className="sticker-panel__grid-wrap">
        {query.trim() && filtered.recent.length === 0 ? (
          <div className="sticker-panel__empty">没有命中标签的表情，换个情绪词试试</div>
        ) : (
          <>
            {filtered.recent.length > 0 && (
              <>
                {!query.trim() && <div className="sticker-panel__section-title">最近使用</div>}
                <div className="sticker-panel__grid">
                  {filtered.recent.map((sticker) => (
                    <StickerCell key={sticker.id} sticker={sticker} manageMode={manageMode} onPick={handlePick} />
                  ))}
                </div>
              </>
            )}
            {filtered.rest.length > 0 && (
              <>
                {!query.trim() && <div className="sticker-panel__section-title">全部表情</div>}
                <div className="sticker-panel__grid">
                  {filtered.rest.map((sticker) => (
                    <StickerCell key={sticker.id} sticker={sticker} manageMode={manageMode} onPick={handlePick} />
                  ))}
                </div>
              </>
            )}
            {stickers.length === 0 && (
              <div className="sticker-panel__empty">
                还没有表情。点下方「+」上传图片，填上情绪/场景/关键词就能被搜到
              </div>
            )}
          </>
        )}
      </div>

      <div className="sticker-panel__footer">
        <button
          className="sticker-panel__tool-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          title="上传图片（可多选）"
        >
          {uploading ? '导入中…' : <><PlusIcon size={13} /> 表情</>}
        </button>
        <button
          className="sticker-panel__tool-btn"
          onClick={() => folderInputRef.current?.click()}
          disabled={uploading}
          title="导入整个文件夹"
        >
          <FolderPlusIcon size={13} /> 文件夹
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            void handleFiles(e.target.files)
            e.target.value = ''
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          // 文件夹导入：webkitdirectory 是私有属性，用 any 绕过类型检查
          {...({ webkitdirectory: '' } as Record<string, string>)}
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            void handleFiles(e.target.files)
            e.target.value = ''
          }}
        />
      </div>

      {editing && (
        <StickerEditDialog
          sticker={editing}
          onSave={async (patch) => {
            await update(editing.id, patch)
            setEditing(null)
          }}
          onDelete={async () => {
            await remove(editing.id)
            setEditing(null)
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function StickerCell({
  sticker,
  manageMode,
  onPick
}: {
  sticker: StickerEntry
  manageMode: boolean
  onPick: (sticker: StickerEntry) => void
}): React.JSX.Element {
  const untagged =
    sticker.emotion.length === 0 && sticker.scene.length === 0 && sticker.keywords.length === 0
  return (
    <button
      type="button"
      className={`sticker-panel__cell ${manageMode ? 'sticker-panel__cell--manage' : ''}`}
      onClick={() => onPick(sticker)}
      title={untagged ? `${sticker.name}（未打标，检索不到）` : sticker.name}
    >
      <img src={sticker.dataUrl} alt={sticker.name} />
      {untagged && <span className="sticker-panel__cell-badge">未打标</span>}
    </button>
  )
}

function StickerEditDialog({
  sticker,
  onSave,
  onDelete,
  onClose
}: {
  sticker: StickerEntry
  onSave: (patch: {
    name: string
    emotion: string[]
    scene: string[]
    keywords: string[]
    group: string
  }) => Promise<void>
  onDelete: () => Promise<void>
  onClose: () => void
}): React.JSX.Element {
  const [name, setName] = useState(sticker.name)
  const [emotion, setEmotion] = useState(sticker.emotion.join('、'))
  const [scene, setScene] = useState(sticker.scene.join('、'))
  const [keywords, setKeywords] = useState(sticker.keywords.join('、'))
  const [group, setGroup] = useState(sticker.group)

  const split = (value: string): string[] =>
    value
      .split(/[、,，\s]+/)
      .map((item) => item.trim())
      .filter(Boolean)

  return (
    <div className="sticker-panel__dialog-mask">
      <div className="sticker-panel__dialog" role="dialog" aria-label="编辑表情标签">
        <div className="sticker-panel__dialog-title">编辑标签（手动打标）</div>
        <img className="sticker-panel__dialog-preview" src={sticker.dataUrl} alt={sticker.name} />
        <label>
          名称
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          情绪（顿号分隔）
          <input
            value={emotion}
            onChange={(e) => setEmotion(e.target.value)}
            placeholder="如：开心、兴奋"
          />
        </label>
        <label>
          场景（顿号分隔）
          <input
            value={scene}
            onChange={(e) => setScene(e.target.value)}
            placeholder="如：庆祝、日常"
          />
        </label>
        <label>
          关键词（顿号分隔）
          <input
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="如：耶、好耶"
          />
        </label>
        <label>
          分组
          <input value={group} onChange={(e) => setGroup(e.target.value)} placeholder="如：日常" />
        </label>
        <div className="sticker-panel__dialog-actions">
          <button
            className="sticker-panel__dialog-btn sticker-panel__dialog-btn--danger"
            onClick={() => void onDelete()}
          >
            删除
          </button>
          <button className="sticker-panel__dialog-btn" onClick={onClose}>
            取消
          </button>
          <button
            className="sticker-panel__dialog-btn sticker-panel__dialog-btn--primary"
            onClick={() =>
              void onSave({
                name,
                emotion: split(emotion),
                scene: split(scene),
                keywords: split(keywords),
                group
              })
            }
          >
            保存
          </button>
        </div>
      </div>
    </div>
  )
}
