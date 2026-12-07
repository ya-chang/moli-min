// src/renderer/components/layout/TitleBar.tsx
// 聊天窗口标题栏 — "⋯"菜单 + 语音合成按钮

import { useState, useRef, useEffect } from 'react'
import { EyeIcon, EyeOffIcon, MinimizeIcon, MaximizeIcon, CloseIcon } from '../icons/Icons'
import './TitleBar.css'

interface TitleBarProps {
  name: string
  avatar?: string
  online: boolean
  isTyping?: boolean
  onPatSuffixChange?: (suffix: string) => void
  onAvatarChange?: (dataUrl: string) => void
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
  const [visionEnabled, setVisionEnabled] = useState(false)
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const suffixInputRef = useRef<HTMLInputElement>(null)

  // Tauri 无边框窗口：标题栏靠 data-tauri-drag-region 拖动。
  // 交互式元素必须阻止 mousedown 冒泡，否则会被 Tauri 判定为拖动起点，点击被吞。
  const stopDrag = (e: React.MouseEvent): void => e.stopPropagation()

  useEffect(() => {
    setSuffixValue(currentPatSuffix || '小脑袋')
  }, [currentPatSuffix])

  // 加载视觉模型状态
  useEffect(() => {
    if (!characterId) return
    const loadVisionState = async (): Promise<void> => {
      try {
        const charList = await window.electronAPI?.invoke('character:list') as Array<Record<string, unknown>> | null
        const charData = charList?.find(c => c.id === characterId)
        if (charData) {
          setVisionEnabled(!!charData.visionEnabled)
        }
      } catch { /* ignore */ }
    }
    loadVisionState()
  }, [characterId])

  // 切换视觉模型
  const handleToggleVision = async (): Promise<void> => {
    if (!characterId) return
    const newState = !visionEnabled
    setVisionEnabled(newState)
    await window.electronAPI?.invoke('character:update', {
      id: characterId,
      updates: { visionEnabled: newState }
    })
  }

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

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]
    if (!file || !onAvatarChange) return
    const reader = new FileReader()
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string
      if (dataUrl) onAvatarChange(dataUrl)
    }
    reader.readAsDataURL(file)
  }

  const handleDelete = (): void => {
    setShowMenu(false)
    if (!characterId || !onDelete) return
    const confirmed = window.confirm(`确定要删除「${name}」吗？\n\n所有聊天记录和数据将被永久删除，不可恢复。`)
    if (confirmed) {
      onDelete()
    }
  }

  const handleExport = async (format: 'txt' | 'json'): Promise<void> => {
    if (!characterId) return
    try {
      const result = await window.electronAPI?.invoke('chat:export', { characterId, format }) as { success?: boolean; path?: string }
      if (result?.success && result.path) {
        // 可以加个 toast 提示
      }
    } catch (err) {
      console.error('导出失败:', err)
    }
  }

  return (
    <div className="titlebar chat-window__titlebar" data-tauri-drag-region>
      <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarUpload} style={{ display: 'none' }} />

      <div className="titlebar__left">
        <span className="titlebar__name">
          {isTyping ? '对方正在输入中...' : name}
        </span>
        {!isTyping && online && <span className="titlebar__online">在线</span>}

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

        {!isTyping && !showSuffixInput && (
          <div className="titlebar__menu-wrapper" ref={menuRef}>
            <button
              className="titlebar__menu-btn"
              onClick={() => setShowMenu(!showMenu)}
              onMouseDown={stopDrag}
              title="更多设置"
            >
              ···
            </button>
            {showMenu && (
              <div className="titlebar__dropdown" onMouseDown={stopDrag}>
                <div className="titlebar__dropdown-item" onClick={handleEditAvatar}>
                  修改对象头像
                </div>
                <div className="titlebar__dropdown-item" onClick={handleEditPatSuffix}>
                  修改拍一拍后缀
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
        {/* 视觉模型按钮 */}
        <button
          className={`titlebar__btn ${visionEnabled ? 'titlebar__btn--vision-active' : ''}`}
          title={visionEnabled ? '图片理解已启用' : '启用图片理解'}
          onClick={handleToggleVision}
          onMouseDown={stopDrag}
        >
          {visionEnabled ? <EyeIcon size={17} /> : <EyeOffIcon size={17} />}
        </button>

        <button className="titlebar__btn" onClick={() => window.electronAPI?.minimize()} onMouseDown={stopDrag} title="最小化">
          <MinimizeIcon size={12} />
        </button>
        <button className="titlebar__btn" onClick={() => window.electronAPI?.maximize()} onMouseDown={stopDrag} title="最大化">
          <MaximizeIcon size={12} />
        </button>
        <button className="titlebar__btn titlebar__btn--close" onClick={() => window.electronAPI?.close()} onMouseDown={stopDrag} title="关闭">
          <CloseIcon size={12} />
        </button>
      </div>

    </div>
  )
}
