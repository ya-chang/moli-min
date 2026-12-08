// src/renderer/components/chat/ChatItem.tsx
// 单个聊天列表项 — 支持图片头像

import { useState, useEffect } from 'react'
import { kvGetSync, kvGet } from '../../ipc/storage'
import { useDragReorder } from '../../anim/usePageMotion'
import './ChatItem.css'

interface ChatItemProps {
  id: string
  name: string
  avatar: string
  lastMessage: string
  time: string
  unread: number
  online: boolean
  pinned: boolean
  selected: boolean
  onClick: () => void
  avatarVersion?: number
  /** p24 拖拽排序：索引/总数/行高/重排回调 */
  sortIndex?: number
  sortCount?: number
  itemHeight?: number
  onReorder?: (from: number, to: number) => void
}

export function ChatItem({
  id,
  name,
  avatar,
  lastMessage,
  time,
  unread,
  online,
  selected,
  onClick,
  avatarVersion,
  sortIndex,
  sortCount,
  itemHeight = 64,
  onReorder,
}: ChatItemProps): React.JSX.Element {
  const [customAvatar, setCustomAvatar] = useState<string | null>(() => {
    return kvGetSync<string>(`char-avatar-${id}`)
  })

  // p24 拖拽排序（长按 350ms / k320,c26）；仅在提供排序上下文时启用
  const reorder = useDragReorder(sortIndex ?? 0, sortCount ?? 1, itemHeight, onReorder ?? (() => {}))
  const sortEnabled = sortIndex !== undefined && !!onReorder

  useEffect(() => {
    kvGet<string>(`char-avatar-${id}`).then((saved) => {
      setCustomAvatar(saved && saved.startsWith('data:image') ? saved : null)
    })
  }, [id, avatarVersion])

  const isImage = (customAvatar && customAvatar.startsWith('data:image')) || avatar.startsWith('data:image')
  const displayAvatar = isImage ? (customAvatar || avatar) : avatar

  return (
    <div
      ref={sortEnabled ? reorder.ref : undefined}
      className={`chat-item ${selected ? 'chat-item--selected' : ''} ${reorder.dragging ? 'chat-item--dragging' : ''}`}
      onClick={onClick}
      onPointerDown={sortEnabled ? reorder.onPointerDown : undefined}
      onPointerMove={sortEnabled ? reorder.onPointerMove : undefined}
      onPointerUp={sortEnabled ? reorder.onPointerUp : undefined}
      onPointerCancel={sortEnabled ? reorder.onPointerUp : undefined}
    >
      <div className="chat-item__avatar">
        <div className="chat-item__avatar-img">
          {isImage ? (
            <img src={displayAvatar} alt="avatar" />
          ) : (
            <span className="chat-item__avatar-emoji">{displayAvatar}</span>
          )}
        </div>
        {online && <span className="chat-item__online-dot" />}
      </div>

      <div className="chat-item__info">
        <div className="chat-item__header">
          <span className="chat-item__name">{name}</span>
          <span className="chat-item__time">{time}</span>
        </div>
        <div className="chat-item__footer">
          <span className="chat-item__message">{lastMessage}</span>
          {unread > 0 && (
            <span className="chat-item__badge">{unread}</span>
          )}
        </div>
      </div>
    </div>
  )
}
