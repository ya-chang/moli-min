// src/renderer/components/chat/InputArea.tsx
// 聊天输入区域 — 引用回复 + 文件占位 + 聊天记录搜索

import { useState, useRef } from 'react'
import { useChat } from '../../hooks/useChat'
import { FileIcon, HistoryIcon } from '../icons/Icons'
import './InputArea.css'

interface InputAreaProps {
  quoteMessage?: { id: string; content: string } | null
  onClearQuote?: () => void
  disabled?: boolean
  characterId?: string
  onOpenHistory?: () => void
}

export function InputArea({ quoteMessage, onClearQuote, disabled, characterId, onOpenHistory }: InputAreaProps): React.JSX.Element {
  const [inputValue, setInputValue] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const { sendMessage } = useChat()

  const handleSend = (): void => {
    const text = inputValue.trim()
    if (!text) return
    sendMessage(text)
    setInputValue('')
    inputRef.current?.focus()
  }

  const handleKeyDown = (e: React.KeyboardEvent): void => {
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
        placeholder={disabled ? '请先选择一个角色' : '输入消息...'}
        disabled={disabled}
        rows={1}
      />

      {/* 底部：发送按钮 */}
      <div className="input-area__footer">
        <span className="input-area__footer-hint">Enter 发送，Shift+Enter 换行</span>
        <button
          className={`input-area__send-btn ${inputValue.trim() ? 'input-area__send-btn--active' : ''}`}
          onClick={handleSend}
          disabled={!inputValue.trim() || disabled}
        >
          发送
        </button>
      </div>
    </div>
  )
}
