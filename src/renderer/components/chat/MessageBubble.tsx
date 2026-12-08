// src/renderer/components/chat/MessageBubble.tsx
// 消息气泡 — 支持文本/拍一拍/红包/引用/语音/表情包/图片等类型

import { useRef, useCallback } from 'react'
import { QuoteMessage } from './QuoteMessage'
import { PatMessage } from './PatMessage'
import { RedPacket } from './RedPacket'
import { useUserStore } from '../../stores/userStore'
import type { QuoteMeta, PatMeta, RedPacketMeta } from '@shared/types'
import { WarningIcon } from '../icons/Icons'
import { useDeleteFx } from '../../anim/useDeleteFx'
import './MessageBubble.css'

interface MessageBubbleProps {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  type?: string
  time: string
  avatar?: string
  status?: 'sending' | 'sent' | 'error'
  metadata?: Record<string, unknown>
  onQuote?: (messageId: string) => void
  onPat?: (targetName: string, suffix: string) => void
  highlight?: boolean
  selectMode?: boolean
  selected?: boolean
  onSelect?: (id: string, selected: boolean) => void
  /** p29 手势删除：启用后长按弹菜单/左滑露删除按钮；删除意图交给上层提交 */
  gestureDelete?: boolean
  onRequestDelete?: (id: string, mode: 'dust' | 'element' | 'swipe') => void
}

export function MessageBubble({
  id,
  role,
  content,
  type = 'text',
  time,
  avatar,
  status,
  metadata,
  onQuote,
  onPat,
  highlight,
  selectMode = false,
  selected = false,
  onSelect,
  gestureDelete = false,
  onRequestDelete,
}: MessageBubbleProps): React.JSX.Element {
  const userAvatar = useUserStore((s) => s.avatar)
  const setUserAvatar = useUserStore((s) => s.setAvatar)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)

  // p29 手势删除（hooks 必须在早返回之前调用）
  const commitDelete = useCallback((mode: 'dust' | 'element' | 'swipe') => {
    onRequestDelete?.(id, mode)
  }, [id, onRequestDelete])
  const getRect = useCallback(() => {
    const r = rowRef.current?.getBoundingClientRect()
    const parent = rowRef.current?.parentElement?.getBoundingClientRect()
    if (!r || !parent) return { x: 0, y: 0, w: 1, h: 1 }
    return { x: r.left - parent.left, y: r.top - parent.top, w: r.width, h: r.height }
  }, [])
  const del = useDeleteFx(getRect, commitDelete)

  if (role === 'system') {
    return (
      <div className="message-system">
        <span className="message-system__text">{content}</span>
        <span className="message-system__time">{time}</span>
      </div>
    )
  }

  if (type === 'pat' && metadata) {
    const pat = metadata as unknown as PatMeta
    return <PatMessage from={pat.from} to={pat.to} suffix={pat.suffix} time={time} />
  }

  const isUser = role === 'user'
  const displayAvatar = isUser ? userAvatar : (avatar || '🤖')

  // 检查是否有语音数据
  const voiceAudio = metadata?.voiceAudio as string | undefined

  const handleAvatarClick = (): void => {
    if (isUser) {
      fileInputRef.current?.click()
    }
  }

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string
      if (dataUrl) {
        setUserAvatar(dataUrl)
      }
    }
    reader.readAsDataURL(file)
  }

  return (
    <div
      ref={rowRef}
      id={`msg-${id}`}
      className={`message-row ${isUser ? 'message-row--self' : 'message-row--other'} ${highlight ? 'message-row--highlight' : ''} ${selectMode ? 'message-row--select-mode' : ''} ${selected ? 'message-row--selected' : ''} ${gestureDelete ? 'message-row--gesture' : ''} ${del.dissolving ? 'message-row--dissolving' : ''}`}
      onPointerDown={gestureDelete ? del.onPointerDown : undefined}
      onPointerMove={gestureDelete ? del.onPointerMove : undefined}
      onPointerUp={gestureDelete ? del.onPointerUp : undefined}
      onPointerCancel={gestureDelete ? del.onPointerUp : undefined}
      onContextMenu={gestureDelete ? del.onContextMenu : undefined}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarUpload}
        style={{ display: 'none' }}
      />

      {/* p29 左滑露出的删除按钮（红色 #FF3B30） */}
      {gestureDelete && (
        <div className="message-swipe-actions" style={{ width: `${Math.max(0, -del.slideX)}px` }}>
          <button type="button" className="message-swipe-del" onClick={del.swipeDelete}>删除</button>
        </div>
      )}

      {/* p29 粒子画布：相对气泡定位，灰飞/星尘在此绘制 */}
      {gestureDelete && <canvas ref={del.canvasRef} className="message-fx-canvas" aria-hidden="true" />}

      {selectMode && (
        <label className="message-checkbox" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={selected}
            onChange={(e) => onSelect?.(id, e.target.checked)}
          />
        </label>
      )}

      <div
        className="message-avatar"
        onClick={isUser ? handleAvatarClick : undefined}
        onDoubleClick={!isUser && onPat ? () => onPat(displayAvatar, '') : undefined}
        title={isUser ? '点击上传头像' : '双击拍一拍'}
        style={gestureDelete ? { transform: `translateX(${del.slideX}px)` } : undefined}
      >
        {displayAvatar.startsWith('data:image') ? (
          <img src={displayAvatar} alt="avatar" />
        ) : (
          <span className="message-avatar__emoji">{displayAvatar}</span>
        )}
      </div>

      <div
        className="message-content"
        style={gestureDelete ? { transform: `translateX(${del.slideX}px)`, transition: del.slideX === 0 ? 'transform .32s cubic-bezier(.2,.9,.3,1)' : 'none' } : undefined}
      >
        {metadata && (metadata as unknown as QuoteMeta).quotedMessageId && (
          <QuoteMessage
            quotedContent={(metadata as unknown as QuoteMeta).quotedContent}
            quotedRole={(metadata as unknown as QuoteMeta).quotedRole}
          />
        )}

        {type === 'red_packet' && metadata ? (
          <RedPacket
            amount={(metadata as unknown as RedPacketMeta).amount}
            message={(metadata as unknown as RedPacketMeta).message}
            opened={(metadata as unknown as RedPacketMeta).opened}
          />
        ) : (
          <div
            className={`message-bubble ${isUser ? 'message-bubble--self' : 'message-bubble--other'} ${status === 'error' ? 'message-bubble--error' : ''}`}
            onContextMenu={(e) => {
              e.preventDefault()
              onQuote?.(id)
            }}
          >
            {status === 'sending' && !content ? (
              <span className="message-text message-text--typing">
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
              </span>
            ) : status === 'error' ? (
              <span className="message-text message-text--error">
                <span className="message-error-icon"><WarningIcon size={13} /></span>
                {content || '消息发送失败'}
              </span>
            ) : (
              <span className="message-text">{content}</span>
            )}
          </div>
        )}

        <span className="message-time">{time}</span>
      </div>

      {/* p29 长按「删除 / 取消」菜单 */}
      {gestureDelete && del.showMenu && (
        <div className="message-longpress-menu" role="menu" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" role="menuitem" className="message-longpress-del" onClick={del.menuDelete}>删除（灰飞）</button>
          <button type="button" role="menuitem" className="message-longpress-element" onClick={del.elementDissolve}>元素消散</button>
          <button type="button" role="menuitem" onClick={del.menuCancel}>取消</button>
        </div>
      )}
    </div>
  )
}
