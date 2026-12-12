// src/renderer/components/layout/TitleBar.tsx
// 聊天窗口标题栏 — "⋯"菜单 + 语音合成按钮

import { useState, useRef, useEffect } from 'react'
import { MinimizeIcon, MaximizeIcon, CloseIcon, MoreIcon } from '../icons/Icons'
import { confirmAction } from '../../stores/confirmStore'
import { fileToCompressedDataUrl } from '../../lib/image'
import { AvatarFallback, isPlaceholderAvatar } from '../ui/AvatarIcon'
import './TitleBar.css'

interface TitleBarProps {
  name: string
  avatar?: string
  online: boolean
  isTyping?: boolean
  onPatSuffixChange?: (suffix: string) => void
  onAvatarChange?: (dataUrl: string) => void
  /** 点击标题栏头像打开角色详情页 */
  onOpenDetail?: () => void
  onDelete?: () => void
  onSearch?: () => void
  onToggleDeleteMode?: () => void
  deleteMode?: boolean
  currentPatSuffix?: string
  characterId?: string
}

export function TitleBar({
  name,
  avatar,
  online,
  isTyping,
  onPatSuffixChange,
  onAvatarChange,
  onOpenDetail,
  onDelete,
  onSearch,
  onToggleDeleteMode,
  deleteMode,
  currentPatSuffix,
  characterId
}: TitleBarProps): React.JSX.Element {
  const [showMenu, setShowMenu] = useState(false)
  const [showSuffixInput, setShowSuffixInput] = useState(false)
  const [suffixValue, setSuffixValue] = useState(currentPatSuffix || '小脑袋')
  const [toast, setToast] = useState('')
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const suffixInputRef = useRef<HTMLInputElement>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = (text: string): void => {
    setToast(text)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(''), 2400)
  }

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
  }, [])

  // Tauri 无边框窗口：标题栏靠 data-tauri-drag-region 拖动。
  // 交互式元素必须阻止 mousedown 冒泡，否则会被 Tauri 判定为拖动起点，点击被吞。
  const stopDrag = (e: React.MouseEvent): void => e.stopPropagation()

  useEffect(() => {
    setSuffixValue(currentPatSuffix || '小脑袋')
  }, [currentPatSuffix])

  useEffect(() => {
    if (!showMenu) return
    const handleClickOutside = (e: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [showMenu])

  useEffect(() => {
    if (showSuffixInput && suffixInputRef.current) {
      suffixInputRef.current.focus()
      suffixInputRef.current.select()
    }
  }, [showSuffixInput])

  const handleEditPatSuffix = (): void => {
    setShowMenu(false)
    setShowSuffixInput(true)
  }

  const handleSuffixConfirm = (): void => {
    if (onPatSuffixChange) {
      onPatSuffixChange(suffixValue.trim() || '小脑袋')
    }
    setShowSuffixInput(false)
  }

  const handleSuffixKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter') {
      handleSuffixConfirm()
    } else if (e.key === 'Escape') {
      setShowSuffixInput(false)
      setSuffixValue(currentPatSuffix || '小脑袋')
    }
  }

  const handleEditAvatar = (): void => {
    setShowMenu(false)
    avatarInputRef.current?.click()
  }

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0]
    // 重置 value：不清空时选同一张图不会触发 change，用户会以为「点了没反应」
    e.target.value = ''
    if (!file || !onAvatarChange) return
    try {
      // 审计修复：这里原先直接 FileReader 原图，几 MB 的 base64 全写进 kv.json；
      // 其余入口都压到 256px，只有标题栏漏了，导致 kv 被单张照片撑大。
      onAvatarChange(await fileToCompressedDataUrl(file, { size: 256, square: true }))
    } catch (error) {
      console.warn('[TitleBar] avatar compress failed:', error)
      showToast('头像处理失败，请换一张图片')
    }
  }

  const handleDelete = (): void => {
    setShowMenu(false)
    if (!characterId || !onDelete) return
    // 应用内确认框：window.confirm 在本应用 webview 里返回值恒为 true，不能用
    void confirmAction(`确定要删除「${name}」吗？\n\n所有聊天记录和数据将被永久删除，不可恢复。`, {
      danger: true
    }).then((confirmed) => {
      if (confirmed) onDelete()
    })
  }

  const handleExport = async (format: 'txt' | 'json'): Promise<void> => {
    if (!characterId) return
    try {
      const result = await window.electronAPI?.invoke('chat:export', { characterId, format }) as { success?: boolean; path?: string }
      if (result?.success && result.path) {
        showToast(`已导出到 ${result.path.split(/[\\/]/).pop() || result.path}`)
      } else {
        showToast('导出已取消')
      }
    } catch (err) {
      console.error('导出失败:', err)
      showToast('导出失败，请重试')
    }
  }

  return (
    <div className="titlebar chat-window__titlebar" data-tauri-drag-region>
      <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarUpload} style={{ display: 'none' }} />

      <div className="titlebar__left">
        <div
          className={`titlebar__avatar ${onOpenDetail ? 'titlebar__avatar--clickable' : ''}`}
          onClick={onOpenDetail ? () => onOpenDetail() : undefined}
          onMouseDown={stopDrag}
          title={onOpenDetail ? '查看对象详情' : undefined}
        >
          {avatar && avatar.startsWith('data:image') ? (
            <img src={avatar} alt="" />
          ) : isPlaceholderAvatar(avatar) ? (
            <AvatarFallback kind="bot" size={22} />
          ) : (
            <span className="titlebar__avatar-emoji">{avatar}</span>
          )}
        </div>
        <span className="titlebar__name">{name}</span>
        {isTyping ? (
          <span className="titlebar__typing">正在输入中...</span>
        ) : (
          online && <span className="titlebar__online">在线</span>
        )}

        {showSuffixInput && (
          <div className="titlebar__suffix-input-wrap">
            <input
              ref={suffixInputRef}
              className="titlebar__suffix-input"
              value={suffixValue}
              onChange={(e) => setSuffixValue(e.target.value)}
              onKeyDown={handleSuffixKeyDown}
              onBlur={handleSuffixConfirm}
              onMouseDown={stopDrag}
              placeholder="输入后缀"
              maxLength={20}
            />
          </div>
        )}

        {!showSuffixInput && (
          <div className="titlebar__menu-wrapper" ref={menuRef}>
            <button
              className="titlebar__menu-btn"
              onClick={() => setShowMenu(!showMenu)}
              onMouseDown={stopDrag}
              title="更多设置"
              aria-label="更多设置"
            >
              <MoreIcon size={16} />
            </button>
            {showMenu && (
              <div className="titlebar__dropdown" onMouseDown={stopDrag}>
                <div className="titlebar__dropdown-item" onClick={handleEditAvatar}>
                  修改对象头像
                </div>
                <div className="titlebar__dropdown-item" onClick={handleEditPatSuffix}>
                  修改碰一碰后缀
                </div>
                <div className="titlebar__dropdown-divider" />
                <div className="titlebar__dropdown-item" onClick={() => { setShowMenu(false); handleExport('txt') }}>
                  导出聊天记录 (TXT)
                </div>
                <div className="titlebar__dropdown-item" onClick={() => { setShowMenu(false); handleExport('json') }}>
                  导出聊天记录 (JSON)
                </div>
                <div className="titlebar__dropdown-divider" />
                <div className="titlebar__dropdown-item" onClick={() => { setShowMenu(false); onToggleDeleteMode?.() }}>
                  {deleteMode ? '退出删除模式' : '删除消息'}
                </div>
                <div className="titlebar__dropdown-divider" />
                <div className="titlebar__dropdown-item titlebar__dropdown-item--danger" onClick={handleDelete}>
                  删除对象
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="titlebar__right">
        <button className="titlebar__btn" onClick={() => window.electronAPI?.minimize()} onMouseDown={stopDrag} title="最小化" aria-label="最小化">
          <MinimizeIcon size={12} />
        </button>
        <button className="titlebar__btn" onClick={() => window.electronAPI?.maximize()} onMouseDown={stopDrag} title="最大化" aria-label="最大化">
          <MaximizeIcon size={12} />
        </button>
        <button className="titlebar__btn titlebar__btn--close" onClick={() => window.electronAPI?.close()} onMouseDown={stopDrag} title="关闭" aria-label="关闭窗口">
          <CloseIcon size={12} />
        </button>
      </div>

      {toast && <div className="titlebar__toast">{toast}</div>}

    </div>
  )
}
