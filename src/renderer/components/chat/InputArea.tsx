// src/renderer/components/chat/InputArea.tsx
// 聊天输入区域 — 引用回复 + 文件占位 + 聊天记录搜索

import { useState, useRef, useEffect, useCallback } from 'react'
import { useChat } from '../../hooks/useChat'
import { FileIcon, HistoryIcon } from '../icons/Icons'
import { createGenTimer } from '../../anim/timers'
import './InputArea.css'

interface InputAreaProps {
  quoteMessage?: { id: string; content: string } | null
  onClearQuote?: () => void
  disabled?: boolean
  characterId?: string
  onOpenHistory?: () => void
}

interface SnackState {
  text: string
  undo: () => void
}

export function InputArea({ quoteMessage, onClearQuote, disabled, characterId, onOpenHistory }: InputAreaProps): React.JSX.Element {
  const [inputValue, setInputValue] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const { sendMessage } = useChat()

  // p30 snackbar：5 秒自动消失 + 撤销；代次编号保证切视图不串状态
  const [snack, setSnack] = useState<SnackState | null>(null)
  const snackTimer = useRef(createGenTimer())
  useEffect(() => () => snackTimer.current.clear(), [])

  const showSnack = useCallback((text: string, undo: () => void): void => {
    snackTimer.current.reset()
    setSnack({ text, undo })
    snackTimer.current.after(() => setSnack(null), 5000)
  }, [])

  const handleSend = (): void => {
    const text = inputValue.trim()
    if (!text) return
    const sent = text
    sendMessage(sent)
    setInputValue('')
    inputRef.current?.focus()
    // 发送完成后给一条可撤销提示（撤销仅恢复输入框文本，不回滚已发送协议）
    showSnack('消息已发送', () => {
      setInputValue((prev) => (prev ? `${prev}\n${sent}` : sent))
      inputRef.current?.focus()
    })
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

      {/* p30 snackbar：位于发送按钮上方，5s 后自动收起，带撤销动作 */}
      {snack && (
        <div className="input-area__snackbar" role="status" aria-live="polite">
          <span className="input-area__snackbar-text">{snack.text}</span>
          <button type="button" className="input-area__snackbar-undo" onClick={() => {
            snack.undo()
            snackTimer.current.reset()
            setSnack(null)
          }}>撤销</button>
          <i className="input-area__snackbar-bar" />
        </div>
      )}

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
