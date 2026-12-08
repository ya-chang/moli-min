// 1.0.5 独立审计回归（2026-12-08）
// 不采信上轮结论；以下用例在修复前必须失败，修复后通过。

import { describe, expect, it, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { render, fireEvent, waitFor } from '@testing-library/react'
import { useChatStore, type Message } from '../stores/chatStore'
import { ChatWindow } from '../components/layout/ChatWindow'
import { useChatSessionStore } from '../stores/chatSessionStore'
import { useEdgeBack } from '../anim/useChatWindowMotion'
import { renderHook, act } from '@testing-library/react'

const readSrc = (rel: string): string => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8')

const invoke = vi.fn()
beforeEach(() => {
  invoke.mockReset()
  invoke.mockImplementation(async () => null)
  window.electronAPI = {
    invoke, send: vi.fn(), on: vi.fn(), off: vi.fn(),
    minimize: vi.fn(), maximize: vi.fn(), close: vi.fn()
  }
  Element.prototype.scrollIntoView = vi.fn()
})

const msg = (id: string, characterId: string): Message => ({
  id, characterId, role: 'user', content: `消息 ${id}`, type: 'text',
  timestamp: 1_700_000_000_000, status: 'sent'
})

describe('P0：手势删除必须落盘到消息归属角色，且不串台', () => {
  it('删除 A 角色消息后 5s 提交，不得落到当前 B 角色', async () => {
    vi.useFakeTimers()
    try {
      const a = msg('a-1', 'A')
      const b = msg('b-1', 'B')
      useChatStore.setState({
        messagesByCharacter: { A: [a], B: [b] },
        messages: [a], currentCharacterId: 'A', isLoading: false
      })
      useChatSessionStore.setState({
        currentSession: { id: 'A', name: 'A', avatar: '🌸', online: true }
      })

      render(<ChatWindow />)
      // 触发手势删除：长按菜单 -> 删除（灰飞 1500ms 后 onCommit）
      const row = document.getElementById('msg-a-1') as HTMLElement
      expect(row).not.toBeNull()
      fireEvent.contextMenu(row)
      const delBtn = await Promise.resolve(document.querySelector('.message-longpress-del')) as HTMLElement
      expect(delBtn).not.toBeNull()
      fireEvent.click(delBtn)

      // 灰飞 1500ms 后提交软删除，再切到 B
      act(() => {
        vi.advanceTimersByTime(1600)
        useChatSessionStore.getState().setCurrentSession({ id: 'B', name: 'B', avatar: '🌸', online: false })
        useChatStore.getState().setCurrentCharacter('B')
      })
      // 撤销窗口 5s 到（从软删除算起）
      act(() => { vi.advanceTimersByTime(5100) })

      const state = useChatStore.getState()
      // 关键断言：A 的消息必须被真正删除，B 的消息必须还在
      expect(state.messagesByCharacter.A.map((m) => m.id)).not.toContain('a-1')
      expect(state.messagesByCharacter.B.map((m) => m.id)).toContain('b-1')
      // 且必须已落盘（chat:history 至少被调用一次，带 A 的空数组）
      const historyCalls = invoke.mock.calls.filter((c) => c[0] === 'chat:history')
      expect(historyCalls.some((c) => c[1]?.characterId === 'A' && c[1]?.messages?.length === 0)).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('软删除期间的撤销窗口内切角色，不得把 A 的删除提交给 B', async () => {
    vi.useFakeTimers()
    try {
      const a = msg('a-2', 'A')
      const b = msg('b-2', 'B')
      useChatStore.setState({
        messagesByCharacter: { A: [a], B: [b] },
        messages: [a], currentCharacterId: 'A', isLoading: false
      })
      useChatSessionStore.setState({ currentSession: { id: 'A', name: 'A', avatar: '🌸', online: true } })
      render(<ChatWindow />)
      const row = document.getElementById('msg-a-2') as HTMLElement
      fireEvent.contextMenu(row)
      const delBtn = document.querySelector('.message-longpress-del') as HTMLElement
      fireEvent.click(delBtn)
      act(() => {
        vi.advanceTimersByTime(1600)
        // 立刻切 B（撤销窗口内）
        useChatStore.getState().setCurrentCharacter('B')
      })
      act(() => { vi.advanceTimersByTime(5100) })
      const state = useChatStore.getState()
      expect(state.messagesByCharacter.A.map((m) => m.id)).not.toContain('a-2')
      expect(state.messagesByCharacter.B.map((m) => m.id)).toContain('b-2')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('P1：侧滑视差不得永久卡住消息区', () => {
  it('滑过半但无 onBack 时松手必须回弹到 0', () => {
    const { result } = renderHook(() => useEdgeBack(120))
    act(() => result.current.onPointerDown({ clientX: 10 } as React.PointerEvent))
    act(() => result.current.onPointerMove({ clientX: 70 } as React.PointerEvent))
    act(() => result.current.onPointerUp())
    expect(result.current.x).toBe(0)
  })

  it('消息区左边缘不得有常驻蓝色渐变（聊天背景左边模糊根因）', () => {
    const css = readSrc('src/renderer/components/layout/ChatWindow.css')
    const block = css.match(/\.chat-window__edge-back\s*\{[^}]*\}/)?.[0] ?? ''
    expect(block).not.toMatch(/background\s*:\s*linear-gradient/)
    expect(block).toMatch(/background\s*:\s*transparent/)
  })
})

describe('P1：标本落地不得只有骨架没有接线', () => {
  it('p14 WebGL glass shader 必须被真实组件编译绘制，不只是测试断言', () => {
    const tsx = readSrc('src/renderer/components/layout/TitleBar.tsx')
    expect(tsx).toMatch(/useMorphGlass|titlebar__dropdown-glass/)
    const hook = readSrc('src/renderer/anim/useMorphGlass.ts')
    expect(hook).toMatch(/MORPH_FS/)
    expect(hook).toMatch(/createProgram/)
    expect(hook).toMatch(/drawArrays/)
    expect(hook).toMatch(/uniform1f\(U\.K, kRef\.current\)/) // k=40 真正送入 shader
    expect(hook).toMatch(/return false/) // idle 注销 rAF
  })

  it('p29 元素消散 spawnStardust 必须被使用，而不是导入后闲置', () => {
    const src = readSrc('src/renderer/anim/useDeleteFx.ts')
    expect(src).toMatch(/spawnStardust\s*\(/)
  })

  it('消息加载失败不得空 catch 吞错', () => {
    const src = readSrc('src/renderer/stores/chatStore.ts')
    expect(src).not.toMatch(/catch\s*\{\s*\n\s*\/\/\s*加载失败/)
  })
})
