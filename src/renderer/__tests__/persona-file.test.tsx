// 人设文件（2026-12-12）：.md/.txt 导入替换人设描述、从人设导出人格补丁包。

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ContactDetail } from '../components/contacts/ContactDetail'
import { ConfirmHost } from '../components/ui/ConfirmHost'
import { useConfirmStore } from '../stores/confirmStore'
import { useContactStore } from '../stores/contactStore'
import { useChatListStore } from '../stores/chatListStore'
import { useChatSessionStore } from '../stores/chatSessionStore'
import { usePluginStore } from '../stores/pluginStore'
import { invalidateCharacterConfigCache } from '../hooks/useChat'

const character = {
  id: 'char-a',
  name: '小甲',
  avatar: '🌸',
  provider: 'deepseek',
  model: 'deepseek-chat',
  apiKey: 'sk-old-key-123456',
  baseUrl: 'https://api.deepseek.com/v1',
  traits: ['温柔'],
  catchphrase: '嗯嗯~',
  persona: '你是小甲，一个温柔的恋人。'
}

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }))

function installBridge(): void {
  Object.assign(window, {
    electronAPI: {
      invoke: mocks.invoke,
      send: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
      minimize: vi.fn(),
      maximize: vi.fn(),
      close: vi.fn()
    }
  })
}

beforeEach(() => {
  invalidateCharacterConfigCache()
  useConfirmStore.setState({ pending: null })
  usePluginStore.setState({ plugins: [], activeTheme: '', themePayload: null, bubble: { exists: false, slice: 8 }, loaded: true })
  mocks.invoke.mockReset()
  mocks.invoke.mockImplementation(async (channel: string, payload?: unknown) => {
    if (channel === 'character:list') return [character]
    if (channel === 'avatar:load') return { success: false }
    if (channel === 'plugin:create-local') {
      return {
        id: 'local.pack-1',
        name: (payload as { name?: string })?.name ?? '补丁',
        version: '1.0.0',
        type: 'prompt',
        author: 'local',
        description: '本地提示词包',
        homepage: '',
        minAppVersion: '2.0.0',
        enabled: true,
        local: true,
        path: 'C:/data/plugins/local.pack-1',
        prompt: {
          name: (payload as { name?: string })?.name ?? '补丁',
          rules: (payload as { rules?: string })?.rules ?? '',
          order: (payload as { order?: number })?.order ?? 0
        }
      }
    }
    if (channel === 'plugin:export') return { path: 'C:/out/exported.xuyu-plugin' }
    return null
  })
  installBridge()

  useContactStore.setState({ selectedContactId: 'char-a' })
  useChatListStore.setState({
    sessions: [
      { id: 'char-a', name: '小甲', avatar: '🌸', lastMessage: '', time: '', unread: 0, online: true, pinned: false, avatarVersion: 0 }
    ]
  })
  useChatSessionStore.setState({
    currentSession: { id: 'char-a', name: '小甲', avatar: '🌸', online: true }
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('人设文件导入 / 导出人格补丁', () => {
  it('导入 .md 整段替换人设描述；已有时先确认，取消不动、确定才替换', async () => {
    render(
      <>
        <ContactDetail />
        <ConfirmHost />
      </>
    )
    await waitFor(() => expect(screen.getByText('deepseek-chat')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '编辑资料' }))
    const textarea = screen.getByPlaceholderText('这段会原样作为角色设定发给模型') as HTMLTextAreaElement
    expect(textarea.value).toContain('你是小甲')

    const input = screen.getByLabelText('选择人设文件')
    const file = new File(['# 新人设\n\n你是全新的测试角色。'], 'persona.md', { type: 'text/markdown' })

    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => expect(screen.getByText(/导入人设文件会替换当前的人设描述/)).toBeTruthy())
    // 编辑模式也有「取消」按钮，必须点确认框里的那个
    fireEvent.click(within(screen.getByRole('alertdialog')).getByText('取消'))
    await waitFor(() => expect(screen.queryByText(/导入人设文件会替换当前的人设描述/)).toBeNull())
    expect(textarea.value).toContain('你是小甲')

    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => expect(screen.getByText(/导入人设文件会替换当前的人设描述/)).toBeTruthy())
    fireEvent.click(within(screen.getByRole('alertdialog')).getByText('确定'))
    await waitFor(() => expect(textarea.value).toContain('你是全新的测试角色'))
    expect(textarea.value).toContain('# 新人设')
    expect(screen.getByText(/已导入「persona.md」/)).toBeTruthy()
  })

  it('人设为空时导入不再弹确认，直接写入', async () => {
    mocks.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'character:list') return [{ ...character, persona: '' }]
      return null
    })
    render(
      <>
        <ContactDetail />
        <ConfirmHost />
      </>
    )
    await waitFor(() => expect(screen.getByText('deepseek-chat')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '编辑资料' }))
    const textarea = screen.getByPlaceholderText('这段会原样作为角色设定发给模型') as HTMLTextAreaElement
    expect(textarea.value).toBe('')

    const input = screen.getByLabelText('选择人设文件')
    const file = new File(['纯文本人设内容'], 'persona.txt', { type: 'text/plain' })
    fireEvent.change(input, { target: { files: [file] } })

    await waitFor(() => expect(textarea.value).toBe('纯文本人设内容'))
    expect(screen.queryByText(/导入人设文件会替换当前的人设描述/)).toBeNull()
  })

  it('从人设导出补丁包：create-local + export 都传正确参数', async () => {
    render(<ContactDetail />)
    await waitFor(() => expect(screen.getByText('人格补丁')).toBeTruthy())

    fireEvent.click(screen.getByText('从人设导出补丁包'))
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('plugin:create-local', {
      name: '小甲·人设补丁',
      rules: '你是小甲，一个温柔的恋人。',
      order: 0
    }))
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('plugin:export', {
      id: 'local.pack-1',
      fileName: '小甲·人设补丁'
    }))
    await waitFor(() => expect(screen.getByText(/已导出「小甲·人设补丁」/)).toBeTruthy())
  })

  it('人设为空时导出给提示且不调 create-local', async () => {
    mocks.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'character:list') return [{ ...character, persona: '' }]
      return null
    })
    render(<ContactDetail />)
    await waitFor(() => expect(screen.getByText('人格补丁')).toBeTruthy())

    fireEvent.click(screen.getByText('从人设导出补丁包'))
    await waitFor(() => expect(screen.getByText('人设描述是空的，先写点内容再导出')).toBeTruthy())
    expect(mocks.invoke).not.toHaveBeenCalledWith('plugin:create-local', expect.anything())
  })
})
