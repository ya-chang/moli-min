// src/renderer/components/search/SearchBar.tsx
// 聊天记录搜索 — Ctrl+F 或点击🔍图标触发

import { useState, useRef, useEffect, useCallback } from 'react'
import { useChatStore } from '../../stores/chatStore'
import { SearchIcon, NotFoundIcon, CloseIcon } from '../icons/Icons'
import './SearchBar.css'

interface SearchResult {
  id: string
  content: string
  role: string
  timestamp: number
}

interface SearchBarProps {
  visible: boolean
  onClose: () => void
  onJumpTo: (messageId: string) => void
}

export function SearchBar({ visible, onClose, onJumpTo }: SearchBarProps): React.JSX.Element | null {
  const [keyword, setKeyword] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [hasSearched, setHasSearched] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (visible) {
      // 定时器要能取消：面板在 100ms 内被关掉时不能再抢焦点
      const timer = setTimeout(() => inputRef.current?.focus(), 100)
      return () => clearTimeout(timer)
    }
    setKeyword('')
    setResults([])
    setHasSearched(false)
    return undefined
  }, [visible])

  const handleSearch = useCallback((): void => {
    // 审计修复：判空用 trim 后的关键词，匹配却用原串，输入「 你好 」时一条也搜不到
    const kw = keyword.trim().toLowerCase()
    if (!kw) return

    const messages = useChatStore.getState().messages
    const matched = messages
      // 表情包/碰一碰/红包的正文只是 [emoji:xxx] 之类占位符，搜到也没有跳转意义
      .filter((m) => (!m.type || m.type === 'text') && !m.content.startsWith('[emoji:'))
      .filter((m) => m.content.toLowerCase().includes(kw))
      .map((m) => ({
        id: m.id,
        content: m.content,
        role: m.role,
        timestamp: m.timestamp
      }))

    setResults(matched)
    setHasSearched(true)
  }, [keyword])

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter') handleSearch()
    if (e.key === 'Escape') onClose()
  }

  const highlightText = (text: string, kw: string): React.ReactNode => {
    if (!kw.trim()) return text
    const parts = text.split(new RegExp(`(${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'))
    return parts.map((part, i) =>
      part.toLowerCase() === kw.toLowerCase()
        ? <mark key={i} className="search-highlight">{part}</mark>
        : part
    )
  }

  if (!visible) return null

  return (
    <div className="search-bar">
      <div className="search-bar__header">
        <span className="search-bar__icon"><SearchIcon size={16} /></span>
        <input
          ref={inputRef}
          className="search-bar__input"
          type="text"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="搜索当前对话..."
        />
        <button className="search-bar__close" onClick={onClose} aria-label="关闭搜索">
          <CloseIcon size={12} />
        </button>
      </div>

      {hasSearched && (
        <div className="search-bar__results">
          {results.length > 0 ? (
            <>
              <div className="search-bar__count">
                找到 {results.length} 条结果
                {results.length > 20 && <span className="search-bar__count-hint">（只显示前 20 条）</span>}
              </div>
              {results.slice(0, 20).map((r) => (
                <div key={r.id} className="search-bar__result">
                  <div className="search-bar__result-time">
                    {new Date(r.timestamp).toLocaleString('zh-CN', {
                      month: '2-digit', day: '2-digit',
                      hour: '2-digit', minute: '2-digit'
                    })}
                  </div>
                  <div className="search-bar__result-content">
                    {highlightText(r.content, keyword)}
                  </div>
                  <button
                    className="search-bar__jump-btn"
                    onClick={() => { onJumpTo(r.id); onClose() }}
                  >
                    跳转
                  </button>
                </div>
              ))}
            </>
          ) : (
            <div className="search-bar__empty">
              <div className="search-bar__empty-icon"><NotFoundIcon size={40} /></div>
              <div>没有找到相关消息</div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}