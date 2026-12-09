// CharacterSelector 组件测试：空列表 / 多角色 / 当前高亮 / 新建参数 / 删除二次确认。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CharacterSelector } from '../components/characters/CharacterSelector'

const invoke = vi.fn()

beforeEach(() => {
  invoke.mockReset()
  window.electronAPI = {
    invoke,
    send: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    minimize: vi.fn(),
    maximize: vi.fn(),
    close: vi.fn()
  }
})

function mockList(characters: Array<Record<string, unknown>>, activeId: string | null): void {
  invoke.mockImplementation(async (channel: string, args?: Record<string, unknown>) => {
    if (channel === 'character:list') return characters
    if (channel === 'character:active') {
      return characters.find((item) => item.id === activeId) ?? null
    }
    if (channel === 'character:create') return { id: 'new-id', name: '新角色' }
    if (channel === 'character:delete' || channel === 'character:switch') return true
    if (channel === 'character:share-export') {
      const fileName = (args?.params as { fileName?: string } | undefined)?.fileName ?? '角色'
      return { path: `C:\\share\\${fileName}.xuyu-share` }
    }
    if (channel === 'character:share-import') {
      return { id: 'imported-id', name: '导入角色', promptPackCount: 2 }
    }
    return null
  })
}

describe('CharacterSelector', () => {
  it('空列表显示空状态而不是空白页', async () => {
    mockList([], null)
    render(<CharacterSelector />)
    expect(await screen.findByText('还没有角色')).toBeTruthy()
    expect(screen.getByText('共 0 个角色')).toBeTruthy()
    expect(invoke).toHaveBeenCalledWith('character:list')
    expect(invoke).toHaveBeenCalledWith('character:active')
  })

  it('多角色列表渲染，并高亮当前角色', async () => {
    mockList(
      [
        { id: 'a', name: '小薇', avatar: '🌸', traits: ['温柔'], provider: 'deepseek', model: 'deepseek-chat' },
        { id: 'b', name: '阿泽', avatar: '🤖', provider: 'openai', model: 'gpt-4o' }
      ],
      'a'
    )
    const { container } = render(<CharacterSelector />)
    expect(await screen.findByText('共 2 个角色')).toBeTruthy()
    expect(screen.getByText('小薇')).toBeTruthy()
    expect(screen.getByText('阿泽')).toBeTruthy()
    const active = container.querySelector('.char-selector__card--active')
    expect(active?.textContent).toContain('小薇')
    expect(screen.getByText('当前')).toBeTruthy()
  })

  it('切换角色调用 character:switch 并带上 id', async () => {
    mockList(
      [
        { id: 'a', name: '小薇', avatar: '🌸' },
        { id: 'b', name: '阿泽', avatar: '🤖' }
      ],
      'a'
    )
    render(<CharacterSelector />)
    const card = (await screen.findByText('阿泽')).closest('.char-selector__card')
    fireEvent.click(card as Element)
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('character:switch', { id: 'b' })
    })
  })

  it('新建角色提交名称/头像/模板/服务/模型/Key 等完整参数', async () => {
    mockList([], null)
    render(<CharacterSelector />)
    fireEvent.click(await screen.findByTitle('新建角色'))
    const nameInput = screen.getByPlaceholderText('给角色起个名字')
    fireEvent.change(nameInput, { target: { value: '  新同学  ' } })
    const keyInput = screen.getByPlaceholderText('sk-...（可选，也可用全局配置）')
    fireEvent.change(keyInput, { target: { value: 'sk-test' } })
    fireEvent.click(screen.getByRole('button', { name: '创建' }))

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('character:create', expect.objectContaining({
        templateId: 'gentle',
        name: '新同学',
        avatar: '🌸',
        traits: ['温柔', '体贴', '善解人意'],
        provider: 'deepseek',
        model: 'deepseek-chat',
        apiKey: 'sk-test'
      }))
    })
  })

  it('删除必须二次确认，确认后才调用 character:delete', async () => {
    mockList([{ id: 'a', name: '小薇', avatar: '🌸' }], null)
    render(<CharacterSelector />)
    fireEvent.click(await screen.findByLabelText('删除 小薇'))
    expect(screen.getByText('确定删除「小薇」吗？该角色的对话与记忆数据也会一并移除，此操作不可撤销。')).toBeTruthy()
    expect(invoke).not.toHaveBeenCalledWith('character:delete', { id: 'a' })

    fireEvent.click(screen.getByRole('button', { name: '删除' }))
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('character:delete', { id: 'a' })
    })
  })

  it('卡片分享按钮调用 character:share-export 并带 id/fileName', async () => {
    mockList([{ id: 'a', name: '小薇', avatar: '🌸' }], null)
    render(<CharacterSelector />)
    fireEvent.click(await screen.findByLabelText('分享 小薇'))
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('character:share-export', {
        id: 'a',
        fileName: '小薇'
      })
    })
    expect(await screen.findByText('「小薇」的分享包已导出')).toBeTruthy()
  })

  it('导入分享包按钮调用 character:share-import 并刷新列表', async () => {
    mockList([{ id: 'a', name: '小薇', avatar: '🌸' }], null)
    render(<CharacterSelector />)
    fireEvent.click(await screen.findByTitle('导入角色分享包（.xuyu-share）'))
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('character:share-import')
    })
    expect(await screen.findByText('已导入「导入角色」，含 2 个提示词包')).toBeTruthy()
    // 导入后重新拉取列表
    expect(invoke.mock.calls.filter(([channel]) => channel === 'character:list').length).toBeGreaterThanOrEqual(2)
  })
})
