// src/renderer/__tests__/avatar-default.test.tsx
// 2026-12-12：默认头像改走图标包（替代 Windows 单色 emoji 占位）的回归测试。
// 规则：占位值（空 / 👤 / 🤖 / 💬 / 🌸）渲染 .avatar-fallback 图标；用户自选
// emoji 照常显示；图片头像（data:image）照常显示。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { MessageBubble } from '../components/chat/MessageBubble'
import { TitleBar } from '../components/layout/TitleBar'
import { ChatItem } from '../components/chat/ChatItem'
import { AvatarFallback, isPlaceholderAvatar } from '../components/ui/AvatarIcon'
import { useUserStore } from '../stores/userStore'

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  window.electronAPI = {
    invoke: vi.fn().mockResolvedValue(null),
    send: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    minimize: vi.fn(),
    maximize: vi.fn(),
    close: vi.fn()
  }
  useUserStore.setState({ avatar: '', name: '' })
})

describe('默认头像走图标包', () => {
  it('占位判定：空与 👤🤖💬🌸 算占位，自选 emoji 不算', () => {
    expect(isPlaceholderAvatar('')).toBe(true)
    expect(isPlaceholderAvatar(undefined)).toBe(true)
    expect(isPlaceholderAvatar('👤')).toBe(true)
    expect(isPlaceholderAvatar('🤖')).toBe(true)
    expect(isPlaceholderAvatar('💬')).toBe(true)
    expect(isPlaceholderAvatar('🌸')).toBe(true)
    expect(isPlaceholderAvatar('🐱')).toBe(false)
    expect(isPlaceholderAvatar('data:image/png;base64,xx')).toBe(false)
  })

  it('消息气泡：占位头像渲染图标包图标（svg），不渲染 emoji 字形', () => {
    const { container } = render(
      <MessageBubble id="a1" role="assistant" content="你好" time="12:00" status="sent" avatar="🌸" />
    )
    expect(container.querySelector('.avatar-fallback svg')).not.toBeNull()
    expect(container.querySelector('.message-avatar__emoji')).toBeNull()
  })

  it('消息气泡：用户自选 emoji 头像照常显示', () => {
    useUserStore.setState({ avatar: '🐱', name: '猫猫' })
    const { container } = render(
      <MessageBubble id="a2" role="user" content="你好" time="12:00" status="sent" />
    )
    expect(container.querySelector('.message-avatar__emoji')?.textContent).toBe('🐱')
    expect(container.querySelector('.avatar-fallback')).toBeNull()
  })

  it('消息气泡：图片头像照常显示 img', () => {
    useUserStore.setState({ avatar: 'data:image/png;base64,AA', name: '图图' })
    const { container } = render(
      <MessageBubble id="a3" role="user" content="你好" time="12:00" status="sent" />
    )
    expect(container.querySelector('.message-avatar img')).not.toBeNull()
    expect(container.querySelector('.avatar-fallback')).toBeNull()
  })

  it('标题栏：无头像时渲染图标包默认图标，不再显示 💬 字形', () => {
    const { container } = render(<TitleBar name="小薇" online />)
    expect(container.querySelector('.titlebar__avatar .avatar-fallback svg')).not.toBeNull()
    expect(container.querySelector('.titlebar__avatar-emoji')).toBeNull()
  })

  it('聊天列表项：占位头像渲染图标包图标', () => {
    const { container } = render(
      <ChatItem
        id="c1"
        name="小薇"
        avatar="🌸"
        lastMessage=""
        time=""
        unread={0}
        online
        pinned={false}
        selected={false}
        onClick={() => {}}
      />
    )
    expect(container.querySelector('.chat-item__avatar .avatar-fallback svg')).not.toBeNull()
  })

  it('聊天列表项：自选 emoji 与图片头像不受影响', () => {
    const emojiView = render(
      <ChatItem
        id="c2"
        name="阿汪"
        avatar="🐶"
        lastMessage=""
        time=""
        unread={0}
        online={false}
        pinned={false}
        selected={false}
        onClick={() => {}}
      />
    )
    expect(emojiView.container.querySelector('.chat-item__avatar-emoji')?.textContent).toBe('🐶')
    const imgView = render(
      <ChatItem
        id="c3"
        name="图图"
        avatar="data:image/png;base64,BB"
        lastMessage=""
        time=""
        unread={0}
        online={false}
        pinned={false}
        selected={false}
        onClick={() => {}}
      />
    )
    expect(imgView.container.querySelector('.chat-item__avatar img')).not.toBeNull()
  })

  it('AvatarFallback 三类图标均可渲染', () => {
    const user = render(<AvatarFallback kind="user" />)
    expect(user.container.querySelector('svg')).not.toBeNull()
    const bot = render(<AvatarFallback kind="bot" />)
    expect(bot.container.querySelector('svg')).not.toBeNull()
    const group = render(<AvatarFallback kind="group" />)
    expect(group.container.querySelector('svg')).not.toBeNull()
  })
})
