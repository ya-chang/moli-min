// src/renderer/components/chat/InputArea.tsx
// 聊天输入区域 — 引用回复 + 文件占位 + 聊天记录搜索

import { useState, useRef, useEffect } from 'react'
import { useChat } from '../../hooks/useChat'
import { FileIcon, HistoryIcon } from '../icons/Icons'
import './InputArea.css'

interface InputAreaProps {
  quoteMessage?: { id: string; content: string } | null
  onClearQuote?: () => void
  /** 没有选中角色：整个输入区不可用 */
  disabled?: boolean
  /** AI 正在回复：可以继续打字，但不能发送 */
  busy?: boolean
  characterId?: string
  onOpenHistory?: () => void
}

const MAX_TEXTAREA_HEIGHT = 160

export function InputArea({ quoteMessage, onClearQuote, disabled, busy, characterId, onOpenHistory }: InputAreaProps): React.JSX.Element {
  const [inputValue, setInputValue] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const { sendMessage } = useChat()
  void characterId

  // 多行输入自动增高（1~5 行左右），不再固定挤在一条线上滚动
  useEffect(() => {
    const element = inputRef.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`
  }, [inputValue])

  const handleSend = (): void => {
    const text = inputValue.trim()
    if (!text || disabled || busy) return
    // 先清空，让输入框立刻有反馈；被并发锁拒绝时再把原文放回去
    setInputValue('')
    const pending = sendMessage(text)
    if (pending && typeof pending.then === 'function') {
      void pending.then((accepted) => {
        if (accepted === false) {
          setInputValue((current) => current || text)
        }
      })
    }
    inputRef.current?.focus()
  }

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    // 中文输入法选词时的 Enter 是「上屏」，不能当发送
    const native = e.nativeEvent as KeyboardEvent & { isComposing?: boolean; keyCode?: number }
    if (native?.isComposing || native?.keyCode === 229) return
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="input-area">
      {quoteMessage && (
        <div className="input-area__quote">
          <span className="input-area__quote-content">{quoteMessage.content}</span>
          <button className="input-area__quote-close" onClick={onClearQuote}>×</button>
        </div>
      )}

      {/* 工具栏（输入框上方） */}
      <div className="input-area__toolbar">
        <div className="input-area__toolbar-left">
          <button
            className="input-area__tool-btn input-area__tool-btn--disabled"
            title="文件发送暂未开放"
            aria-label="文件发送暂未开放"
            disabled
          >
            <FileIcon size={19} />
          </button>
          <button
            className="input-area__tool-btn"
            title="搜索聊天记录 (Ctrl+F)"
            aria-label="搜索聊天记录"
            onClick={onOpenHistory}
            disabled={!onOpenHistory}
          >
            <HistoryIcon size={19} />
          </button>
        </div>
      </div>

      {/* 输入框 */}
      <textarea
        ref={inputRef}
        className="input-area__textarea"
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={
          disabled
            ? '请先选择一个角色'
            : busy
              ? 'TA 正在回复，可以先打字…'
              : '输入消息...'
        }
        disabled={disabled}
        rows={1}
      />

      {/* 底部：发送按钮 */}
      <div className="input-area__footer">
        <span className="input-area__footer-hint">Enter 发送，Shift+Enter 换行</span>
        <button
          className={`input-area__send-btn ${inputValue.trim() && !disabled && !busy ? 'input-area__send-btn--active' : ''}`}
          onClick={handleSend}
          disabled={!inputValue.trim() || disabled || busy}
        >
          发送
        </button>
      </div>
    </div>
  )
}
