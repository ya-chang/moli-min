// src/renderer/components/layout/ChatWindow.tsx
// 右侧聊天窗口 — 自动滚到底部 + 引用 + 背景 + 正在输入

import { useState, useCallback, useRef, useEffect } from 'react'
import { MessageBubble } from '../chat/MessageBubble'
import { InputArea } from '../chat/InputArea'
import { TitleBar } from './TitleBar'
import { SearchBar } from '../search/SearchBar'
import { useChatStore } from '../../stores/chatStore'
import { useChatSessionStore } from '../../stores/chatSessionStore'
import { useChatBgStore } from '../../stores/chatBgStore'
import { useChatListStore } from '../../stores/chatListStore'
import { kvGet, kvSetSync, kvDeleteSync } from '../../ipc/storage'
import { EmptyChatIcon, WaveIcon } from '../icons/Icons'
import './ChatWindow.css'

interface QuoteTarget {
  id: string
  content: string
}

export function ChatWindow(): React.JSX.Element {
  const messages = useChatStore((s) => s.messages)
  const isLoading = useChatStore((s) => s.isLoading)
  const currentSession = useChatSessionStore((s) => s.currentSession)
  const chatBgStore = useChatBgStore()
  const [quoteMessage, setQuoteMessage] = useState<QuoteTarget | null>(null)
  const [patSuffix, setPatSuffixState] = useState('小脑袋')
  const [objectAvatar, setObjectAvatar] = useState<string | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [isAutoScroll, setIsAutoScroll] = useState(true)
  const [showSearch, setShowSearch] = useState(false)
  const [highlightMessageId, setHighlightMessageId] = useState<string | null>(null)
  const [deleteMode, setDeleteMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  // 定时器统一登记，切角色 / 卸载时清掉，避免对已卸载组件 setState
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const scrollFrameRef = useRef<number | null>(null)

  useEffect(() => () => {
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
    if (scrollFrameRef.current !== null) cancelAnimationFrame(scrollFrameRef.current)
  }, [])

  // Ctrl+F 打开搜索
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.ctrlKey && e.key === 'f') {
        e.preventDefault()
        setShowSearch(true)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // 跳转到消息：全部消息都在 DOM 里，直接滚动即可
  const handleJumpToMessage = useCallback((messageId: string): void => {
    const msgElement = document.getElementById(`msg-${messageId}`)
    if (!msgElement) return
    setHighlightMessageId(messageId)
    msgElement.scrollIntoView({ behavior: 'smooth', block: 'center' })
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
    highlightTimerRef.current = setTimeout(() => {
      highlightTimerRef.current = null
      setHighlightMessageId(null)
    }, 3000)
  }, [])

  // 监听搜索跳转事件
  useEffect(() => {
    const handleJump = (e: Event): void => {
      const detail = (e as CustomEvent).detail
      if (detail?.messageId) {
        handleJumpToMessage(detail.messageId)
      }
    }
    window.addEventListener('search:jumpTo', handleJump)
    return () => window.removeEventListener('search:jumpTo', handleJump)
  }, [handleJumpToMessage])

  // 滚动只用来判断「是否贴着底部」：在底部才自动跟随，往上翻时不打断阅读
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const handleScroll = (): void => {
      const { scrollTop, scrollHeight, clientHeight } = container
      setIsAutoScroll(scrollHeight - scrollTop - clientHeight < 100)
    }
    container.addEventListener('scroll', handleScroll, { passive: true })
    return () => container.removeEventListener('scroll', handleScroll)
  }, [])

  // 消息变化时自动滚到底部
  useEffect(() => {
    if (isAutoScroll && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'auto' })
    }
  }, [messages, isLoading, isAutoScroll])

  // 切换角色：清掉上一段会话的临时 UI 状态并回读该角色的背景/头像/拍一拍后缀
  useEffect(() => {
    setIsAutoScroll(true)
    setQuoteMessage(null)
    setDeleteMode(false)
    setSelectedIds(new Set())
    setHighlightMessageId(null)

    const charId = currentSession?.id
    if (!charId) {
      setPatSuffixState('小脑袋')
      setObjectAvatar(null)
      return
    }

    void useChatBgStore.getState().loadBg(charId)
    kvGet<string>(`patSuffix-${charId}`).then((saved) => {
      setPatSuffixState(saved || '小脑袋')
    }).catch(() => setPatSuffixState('小脑袋'))
    kvGet<string>(`char-avatar-${charId}`).then((saved) => {
      setObjectAvatar(saved && saved.startsWith('data:image') ? saved : null)
    }).catch(() => setObjectAvatar(null))

    if (scrollFrameRef.current !== null) cancelAnimationFrame(scrollFrameRef.current)
    scrollFrameRef.current = requestAnimationFrame(() => {
      scrollFrameRef.current = null
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto' })
    })
  }, [currentSession?.id])
  const chatBg = currentSession?.id ? chatBgStore.getBg(currentSession.id) : '#FFFFFF'

  const handleQuote = useCallback((messageId: string): void => {
    const msg = messages.find((m) => m.id === messageId)
    if (msg) {
      setQuoteMessage({ id: msg.id, content: msg.content })
    }
  }, [messages])

  const handlePat = useCallback((_targetAvatar: string, suffix: string): void => {
    const charId = useChatStore.getState().currentCharacterId || 'default'
    const { addMessage } = useChatStore.getState()
    const targetName = currentSession?.name || '对方'
    const finalSuffix = suffix || patSuffix

    addMessage({
      role: 'system',
      content: `你拍了拍${targetName}的${finalSuffix}`,
      type: 'pat',
      metadata: { from: '我', to: targetName, suffix: finalSuffix }
    })

    const { updateLastMessage } = useChatListStore.getState()
    updateLastMessage(charId, `你拍了拍${targetName}的${finalSuffix}`)
  }, [currentSession?.name, patSuffix])

  const handlePatSuffixChange = useCallback((suffix: string): void => {
    const next = suffix || '小脑袋'
    const charId = useChatSessionStore.getState().currentSession?.id
    if (charId) kvSetSync(`patSuffix-${charId}`, next)
    setPatSuffixState(next)
  }, [])

  const handleAvatarChange = useCallback((dataUrl: string): void => {
    setObjectAvatar(dataUrl)
    const charId = useChatSessionStore.getState().currentSession?.id
    if (charId) {
      kvSetSync(`char-avatar-${charId}`, dataUrl)
      useChatListStore.getState().bumpAvatarVersion(charId)
    }
  }, [])

  const handleDelete = useCallback(async (): Promise<void> => {
    if (!currentSession?.id) return
    const deletedId = currentSession.id

    try {
      await window.electronAPI?.invoke('character:delete', { id: deletedId })

      kvDeleteSync(`char-data-${deletedId}`)
      kvDeleteSync(`char-avatar-${deletedId}`)
      kvDeleteSync(`patSuffix-${deletedId}`)
      kvDeleteSync(`chatBg-${deletedId}`)

      useChatStore.getState().clearCharacterMessages(deletedId)
      useChatListStore.getState().removeSession(deletedId)
      useChatSessionStore.getState().setCurrentSession(null)
      setObjectAvatar(null)

      // 删除后自动落到下一个会话，不留空白窗口
      const next = useChatListStore.getState().sessions[0]
      if (next) {
        useChatSessionStore.getState().setCurrentSession({
          id: next.id,
          name: next.name,
          avatar: next.avatar,
          online: next.online
        })
        useChatStore.getState().setCurrentCharacter(next.id)
        // 后端 active_character.json 还指向刚删掉的角色时会被清空，
        // 这里同步切到下一个角色，重启/角色管理页才不会显示「无当前角色」。
        void window.electronAPI?.invoke('character:switch', { id: next.id }).catch((error) => {
          console.warn('[ChatWindow] character:switch after delete failed:', error)
        })
      }
    } catch (error) {
      console.error('删除角色失败:', error)
    }
  }, [currentSession])

  const handleClearQuote = useCallback((): void => {
    setQuoteMessage(null)
  }, [])

  // 删除模式相关函数
  const toggleDeleteMode = useCallback((): void => {
    setDeleteMode(prev => !prev)
    setSelectedIds(new Set())
  }, [])

  const handleSelectMessage = useCallback((id: string, selected: boolean): void => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (selected) {
        next.add(id)
      } else {
        next.delete(id)
      }
      return next
    })
  }, [])

  const handleSelectAll = useCallback((): void => {
    if (selectedIds.size === messages.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(messages.map(m => m.id)))
    }
  }, [messages, selectedIds.size])

  const handleDeleteSelected = useCallback((): void => {
    if (selectedIds.size === 0) return

    const confirmed = window.confirm(`确定要删除选中的 ${selectedIds.size} 条消息吗？\n删除后会同步写回本地聊天记录，无法恢复。`)
    if (!confirmed) return

    useChatStore.getState().deleteMessages(Array.from(selectedIds))
    setSelectedIds(new Set())
  }, [selectedIds])

  const handleClearAll = useCallback((): void => {
    const confirmed = window.confirm('确定要清空当前聊天的所有消息吗？\n清空后会同步写回本地聊天记录，无法恢复。')
    if (!confirmed) return

    useChatStore.getState().clearMessages()
    setSelectedIds(new Set())
    setDeleteMode(false)
  }, [])

  const displayName = currentSession?.name || '选择一个聊天'
  const isOnline = currentSession?.online ?? false

  const displayAvatar = (objectAvatar && objectAvatar.startsWith('data:image'))
    ? objectAvatar
    : (currentSession?.avatar || '💬')

  const bgStyle: React.CSSProperties = chatBg.startsWith('data:') || chatBg.startsWith('http')
    ? { backgroundImage: `url(${chatBg})`, backgroundSize: 'cover', backgroundPosition: 'center' }
    : { backgroundColor: chatBg }

  return (
    <div className="chat-window">
      <TitleBar
        name={displayName}
        avatar={objectAvatar || displayAvatar}
        online={isOnline}
        isTyping={isLoading}
        currentPatSuffix={patSuffix}
        onPatSuffixChange={handlePatSuffixChange}
        onAvatarChange={handleAvatarChange}
        onDelete={handleDelete}
        onSearch={() => setShowSearch(true)}
        onToggleDeleteMode={toggleDeleteMode}
        deleteMode={deleteMode}
        characterId={currentSession?.id}
      />

      <SearchBar
        visible={showSearch}
        onClose={() => setShowSearch(false)}
        onJumpTo={handleJumpToMessage}
      />

      {/* 删除模式工具栏 */}
      {deleteMode && (
        <div className="chat-window__delete-toolbar">
          <label className="chat-window__delete-select-all">
            <input
              type="checkbox"
              checked={selectedIds.size === messages.length && messages.length > 0}
              onChange={handleSelectAll}
            />
            <span>全选 ({selectedIds.size}/{messages.length})</span>
          </label>
          <button
            className="chat-window__delete-btn chat-window__delete-btn--danger"
            onClick={handleDeleteSelected}
            disabled={selectedIds.size === 0}
          >
            删除选中
          </button>
          <button
            className="chat-window__delete-btn chat-window__delete-btn--warning"
            onClick={handleClearAll}
          >
            清空全部
          </button>
          <button
            className="chat-window__delete-btn"
            onClick={toggleDeleteMode}
          >
            取消
          </button>
        </div>
      )}

      <div className="chat-window__messages" ref={containerRef} style={bgStyle}>
        {!currentSession ? (
          <div className="chat-window__empty">
            <div className="chat-window__empty-icon"><EmptyChatIcon size={56} /></div>
            <div className="chat-window__empty-title">选择一个聊天</div>
            <div className="chat-window__empty-subtitle">从左侧列表选择一个对话开始</div>
          </div>
        ) : messages.length === 0 ? (
          <div className="chat-window__empty">
            <div className="chat-window__empty-icon"><WaveIcon size={56} /></div>
            <div className="chat-window__empty-title">开始聊天吧</div>
            <div className="chat-window__empty-subtitle">发送一条消息，和TA说说话</div>
          </div>
        ) : (
          <>
            {messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                id={msg.id}
                role={msg.role}
                content={msg.content}
                type={msg.type}
                time={new Date(msg.timestamp).toLocaleTimeString('zh-CN', {
                  hour: '2-digit',
                  minute: '2-digit'
                })}
                avatar={msg.role === 'assistant' ? displayAvatar : undefined}
                status={msg.status}
                metadata={msg.metadata}
                onQuote={handleQuote}
                onPat={handlePat}
                highlight={msg.id === highlightMessageId}
                selectMode={deleteMode}
                selected={selectedIds.has(msg.id)}
                onSelect={handleSelectMessage}
              />
            ))}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      <InputArea
        quoteMessage={quoteMessage}
        onClearQuote={handleClearQuote}
        disabled={!currentSession?.id}
        busy={isLoading}
        characterId={currentSession?.id}
        onOpenHistory={() => setShowSearch(true)}
      />
    </div>
  )
}
