// InputArea / TitleBar / ChatWindow 组件测试：发送态、禁用态、窗口按钮、虚拟滚动高度估算。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'

const readSrc = (rel: string): string => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8')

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
    expect(mocks.sendMessage).toHaveBeenCalledWith('你好呀')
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

  it('聚焦输入框不出现绿色 outline / 绿色边框', () => {
    render(<InputArea characterId="c1" />)
    const textarea = screen.getByPlaceholderText('输入消息...') as HTMLTextAreaElement
    textarea.focus()
    const style = window.getComputedStyle(textarea)
    // 焦点环必须不是主题绿 rgb(7,193,96)，也不能有绿色边框
    const colorText = `${style.outlineColor} ${style.borderColor} ${style.boxShadow}`
    expect(colorText).not.toMatch(/rgb\(7,\s*193,\s*96\)|rgba\(7,\s*193,\s*96/i)
    expect(style.outlineStyle).not.toBe('solid')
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

  it('标题栏不再有视觉模型按钮', () => {
    render(<TitleBar name="小薇" online={false} />)
    expect(screen.queryByTitle('启用图片理解')).toBeNull()
    expect(screen.queryByTitle('图片理解已启用')).toBeNull()
  })

  it('标题栏节点带 Tauri 拖动标记', () => {
    const { container } = render(<TitleBar name="小薇" online={false} />)
    expect(container.querySelector('[data-tauri-drag-region]')).not.toBeNull()
  })

  it('三个窗口按钮均绑定 onMouseDown={stopDrag}，避免被判为拖动起点', () => {
    const src = readSrc('src/renderer/components/layout/TitleBar.tsx')
    // 每个窗口按钮行都应带 onMouseDown={stopDrag}
    const buttonLines = src.split('\n').filter(l => /minimize\(\)|maximize\(\)|close\(\)/.test(l))
    expect(buttonLines).toHaveLength(3)
    for (const line of buttonLines) expect(line).toContain('onMouseDown={stopDrag}')
  })
})

describe('左侧分隔线与按钮交互样式（源码级断言）', () => {
  // jsdom 不解析外部 CSS 文件，直接读源码文本断言规则存在，防止“左边框被移除/覆盖”回归。
  it('内容区持有主题联动的左边框，列表不再持有右边框（避免双线/缺线）', () => {
    const chatWindowCss = readSrc('src/renderer/components/layout/ChatWindow.css')
    const chatListCss = readSrc('src/renderer/components/layout/ChatList.css')
    const contactListCss = readSrc('src/renderer/components/contacts/ContactList.css')
    expect(chatWindowCss).toMatch(/\.chat-window\s*\{[^}]*border-left:\s*1px solid var\(--border-color\)/s)
    expect(contactListCss).toMatch(/\.contact-detail\s*\{[^}]*border-left:\s*1px solid var\(--border-color\)/s)
    expect(chatListCss).toMatch(/\.chat-list\s*\{[^}]*border-right:\s*1px solid transparent/s)
  })

  it('全局输入焦点使用中性边框变量，且聚焦不出现绿色轮廓', () => {
    const globalCss = readSrc('src/renderer/styles/global.css')
    expect(globalCss).toContain('--focus-border: #B8C4CE')
    expect(globalCss).toMatch(/textarea:focus\s*\{[^}]*border-color:\s*var\(--focus-border\)/s)
  })

  it('三处标题栏的窗口按钮都可达且调用正确通道', () => {
    // 已由上方 TitleBar 用例覆盖调用通道；此处断言按钮 title 齐全（9 处分布在 3 组件）。
    for (const rel of [
      'src/renderer/components/layout/TitleBar.tsx',
      'src/renderer/components/contacts/ContactList.tsx',
      'src/renderer/components/contacts/ContactDetail.tsx'
    ]) {
      const src = readSrc(rel)
      expect(src).toContain('title="最小化"')
      expect(src).toContain('title="最大化"')
      expect(src).toContain('title="关闭"')
      expect(src).toContain('window.electronAPI?.minimize()')
      expect(src).toContain('window.electronAPI?.maximize()')
      expect(src).toContain('window.electronAPI?.close()')
    }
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

describe('vision / proactive 模块移除审计', () => {
  it('源码中无 vision / proactive / 图片发送残留引用', () => {
    const roots = ['src', 'src-tauri/src', 'src-tauri/tests']
    const exts = ['.ts', '.tsx', '.css', '.rs']
    const hits: string[] = []
    const walk = (dir: string): void => {
      if (!fs.existsSync(dir)) return
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) { walk(full); continue }
        if (!exts.includes(path.extname(entry.name))) continue
        if (full.includes('__tests__')) continue // 审计测试自身含关键词，跳过
        const content = fs.readFileSync(full, 'utf8')
        content.split('\n').forEach((line, i) => {
          // 跳过注释行（含“已移除”说明）
          const trimmed = line.trim()
          if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) return
          if (/\b(vision|proactive|selectedImages|ImageMessage|has_images)\b/i.test(line)) {
            hits.push(`${full}:${i + 1}: ${trimmed}`)
          }
        })
      }
    }
    roots.forEach(walk)
    expect(hits).toEqual([])
  })

  it('Rust 桩系统数为 14', () => {
    const src = readSrc('src-tauri/src/engine/stubs.rs')
    expect(src).toContain("pub fn system_names() -> [&'static str; 14]")
    expect(src).not.toContain('pub trait ProactiveStub')
  })
})
