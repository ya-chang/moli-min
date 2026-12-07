// InputArea / TitleBar / ChatWindow 组件测试：发送态、禁用态、窗口按钮、虚拟滚动高度估算。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ sendMessage: vi.fn() }))

vi.mock('../hooks/useChat', () => ({
  useChat: () => ({ sendMessage: mocks.sendMessage })
}))

import { InputArea } from '../components/chat/InputArea'
import { TitleBar } from '../components/layout/TitleBar'
import { ChatWindow } from '../components/layout/ChatWindow'
import { useChatStore, type Message } from '../stores/chatStore'
import { useChatSessionStore } from '../stores/chatSessionStore'

const invoke = vi.fn()

beforeEach(() => {
  mocks.sendMessage.mockReset()
  invoke.mockReset()
  invoke.mockImplementation(async () => null)
  window.electronAPI = {
    invoke,
    send: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    minimize: vi.fn(),
    maximize: vi.fn(),
    close: vi.fn()
  }
  Element.prototype.scrollIntoView = vi.fn()
})

describe('InputArea', () => {
  it('Enter 发送文本并把输入清空', () => {
    render(<InputArea characterId="c1" />)
    const textarea = screen.getByPlaceholderText('输入消息...') as HTMLTextAreaElement
    fireEvent.change(textarea, { target: { value: '你好呀' } })
    fireEvent.keyDown(textarea, { key: 'Enter', code: 'Enter' })
    expect(mocks.sendMessage).toHaveBeenCalledWith('你好呀', undefined, undefined)
    expect(textarea.value).toBe('')
  })

  it('发送按钮在空输入时禁用，有内容时启用', () => {
    render(<InputArea characterId="c1" />)
    const button = screen.getByRole('button', { name: '发送' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    fireEvent.change(screen.getByPlaceholderText('输入消息...'), { target: { value: '你好' } })
    expect(button.disabled).toBe(false)
  })

  it('disabled 态文本域和发送按钮都不可交互', () => {
    render(<InputArea disabled characterId="c1" />)
    expect((screen.getByPlaceholderText('请先选择一个角色') as HTMLTextAreaElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: '发送' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByLabelText('文件发送暂未开放') as HTMLButtonElement).disabled).toBe(true)
  })

  it('Shift+Enter 不发送，历史按钮转发 onOpenHistory', () => {
    const onOpenHistory = vi.fn()
    render(<InputArea characterId="c1" onOpenHistory={onOpenHistory} />)
    const textarea = screen.getByPlaceholderText('输入消息...')
    fireEvent.change(textarea, { target: { value: '第一行' } })
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true })
    expect(mocks.sendMessage).not.toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('搜索聊天记录'))
    expect(onOpenHistory).toHaveBeenCalledTimes(1)
  })
})

describe('TitleBar', () => {
  it('三个窗口按钮分别调用 minimize / maximize / close', async () => {
    render(<TitleBar name="小薇" online={false} />)
    fireEvent.click(screen.getByTitle('最小化'))
    fireEvent.click(screen.getByTitle('最大化'))
    fireEvent.click(screen.getByTitle('关闭'))
    await waitFor(() => {
      expect(window.electronAPI?.minimize).toHaveBeenCalledTimes(1)
      expect(window.electronAPI?.maximize).toHaveBeenCalledTimes(1)
      expect(window.electronAPI?.close).toHaveBeenCalledTimes(1)
    })
  })

  it('标题栏节点带 Tauri 拖动标记', () => {
    const { container } = render(<TitleBar name="小薇" online={false} />)
    expect(container.querySelector('[data-tauri-drag-region]')).not.toBeNull()
  })
})

describe('ChatWindow 虚拟滚动', () => {
  it('按 60px 行高估算上下占位，滚动后只保留可见窗口', async () => {
    const messages: Message[] = Array.from({ length: 100 }, (_, index) => ({
      id: `m-${index}`,
      characterId: 'c1',
      role: index % 2 === 0 ? 'user' : 'assistant',
      content: `消息 ${index}`,
      type: 'text',
      timestamp: 1_700_000_000_000 + index,
      status: 'sent'
    }))
    useChatSessionStore.setState({
      currentSession: { id: 'c1', name: '小薇', avatar: '🌸', online: true }
    })
    useChatStore.setState({ messages, currentCharacterId: 'c1', isLoading: false })

    const { container } = render(<ChatWindow />)
    const scroller = container.querySelector('.chat-window__messages') as HTMLElement
    expect(scroller).not.toBeNull()
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 600 })
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 6000 })
    Object.defineProperty(scroller, 'scrollTop', { configurable: true, writable: true, value: 3000 })

    fireEvent.scroll(scroller)
    await waitFor(() => {
      const spacers = Array.from(scroller.children).filter(
        (child) => (child as HTMLElement).style.flexShrink === '0'
      ) as HTMLElement[]
      expect(spacers).toHaveLength(2)
      // start = floor(3000/60) - 15 = 35 → 35*60 = 2100px
      expect(spacers[0].style.height).toBe('2100px')
      // end = ceil((3000+600)/60) + 15 = 75 → (100-75)*60 = 1500px
      expect(spacers[1].style.height).toBe('1500px')
    })
  })

  it('没有会话时显示空状态，不渲染消息列表', () => {
    useChatSessionStore.setState({ currentSession: null })
    useChatStore.setState({ messages: [], isLoading: false })
    const { container } = render(<ChatWindow />)
    expect(container.querySelector('.chat-window__empty-title')?.textContent).toBe('选择一个聊天')
  })
})
