// 朋友圈（1.6.0 一期）：时间显示、发布校验与手动发动态流程

import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { Moment } from '@shared/types'
import { canPublishMoment, formatMomentTime } from '../lib/momentTime'
import { useMomentsStore } from '../stores/momentsStore'
import { useUserStore } from '../stores/userStore'
import { MomentsPage } from '../components/moments/MomentsPage'
import { ConfirmHost } from '../components/ui/ConfirmHost'

describe('朋友圈时间显示', () => {
  const now = new Date(2026, 11, 11, 12, 0, 0).getTime()

  it('刚刚 / 分钟前 / 小时前', () => {
    expect(formatMomentTime(now / 1000 - 10, now)).toBe('刚刚')
    expect(formatMomentTime(now / 1000 - 5 * 60, now)).toBe('5 分钟前')
    expect(formatMomentTime(now / 1000 - 3 * 3600, now)).toBe('3 小时前')
  })

  it('昨天 / 日期', () => {
    const yesterday = new Date(2026, 11, 10, 20, 30, 0).getTime() / 1000
    expect(formatMomentTime(yesterday, now)).toBe('昨天 20:30')
    const older = new Date(2026, 4, 1, 9, 0, 0).getTime() / 1000
    expect(formatMomentTime(older, now)).toBe('5月1日')
    const lastYear = new Date(2025, 0, 2, 9, 0, 0).getTime() / 1000
    expect(formatMomentTime(lastYear, now)).toBe('2025年1月2日')
  })
})

describe('发布校验', () => {
  it('文字与图片至少一样', () => {
    expect(canPublishMoment('', [])).toBe(false)
    expect(canPublishMoment('   ', [])).toBe(false)
    expect(canPublishMoment('你好', [])).toBe(true)
    expect(canPublishMoment('', ['data:image/png;base64,x'])).toBe(true)
  })
})

const invoke = vi.fn()
beforeEach(() => {
  invoke.mockReset()
  invoke.mockImplementation(async (channel: string) => {
    if (channel === 'moments:list') return []
    if (channel === 'character:list') return []
    return null
  })
  window.electronAPI = {
    invoke, send: vi.fn(), on: vi.fn(), off: vi.fn(),
    minimize: vi.fn(), maximize: vi.fn(), close: vi.fn()
  } as never
  useMomentsStore.setState({ moments: [], loaded: false })
  useUserStore.setState({ avatar: '👤', name: '', signature: '' })
})

describe('朋友圈页面', () => {
  it('空时间线提示 + 手动发布走 moments:publish', async () => {
    const published: Moment = {
      id: 'm1', authorName: '我', authorAvatar: '👤', content: '今天天气不错',
      images: [], createdAt: Math.floor(Date.now() / 1000)
    }
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'moments:list') return []
      if (channel === 'character:list') return []
      if (channel === 'moments:publish') return [published]
      return null
    })

    render(<MomentsPage />)
    await waitFor(() => expect(screen.getByText('还没有动态，发第一条吧')).toBeTruthy())

    // 2026-12-12 UI 改版：发布器默认收起，右上角「+」是形变菜单（回归点）
    expect(screen.queryByPlaceholderText('分享新鲜事…')).toBeNull()
    fireEvent.click(screen.getByLabelText('发布动态'))
    await waitFor(() => expect(screen.getByRole('menuitem', { name: /发动态/ })).toBeTruthy())
    fireEvent.click(screen.getByRole('menuitem', { name: /发动态/ }))

    fireEvent.change(screen.getByPlaceholderText('分享新鲜事…'), {
      target: { value: '今天天气不错' }
    })
    fireEvent.click(screen.getByText('发布'))

    // 回归修正（2026-12-12）：调用形参必须是扁平参数对象——ipc-bridge.buildArgs
    // 会把首参映射为 Rust 的顶层 params；此前断言的 { params: { … } } 双重包裹
    // 正是「缺少参数 authorName」的根因形状，已改为与契约一致。
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('moments:publish', {
      authorName: '我',
      authorAvatar: '👤',
      content: '今天天气不错',
      images: []
    }))
    await waitFor(() => expect(screen.getByText('今天天气不错')).toBeTruthy())
  })

  it('删除动态走 moments:delete 且传扁平 { id }（无双重包裹）', async () => {
    const existing: Moment = {
      id: 'm3', authorName: '我', authorAvatar: '👤', content: '待删除',
      images: [], createdAt: Math.floor(Date.now() / 1000)
    }
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'moments:list') return [existing]
      if (channel === 'moments:delete') return []
      return null
    })

    useMomentsStore.getState().load()
    await waitFor(() => expect(useMomentsStore.getState().moments).toHaveLength(1))
    await useMomentsStore.getState().remove('m3')
    expect(invoke).toHaveBeenCalledWith('moments:delete', { id: 'm3' })
  })

  it('头像下方签名可编辑并持久化（user:saveProfile 传扁平参数）', async () => {
    useUserStore.setState({ name: '我', avatar: '👤', signature: '未若柳絮因风起' })
    render(<MomentsPage />)
    const input = screen.getByLabelText('个人签名') as HTMLInputElement
    expect(input.value).toBe('未若柳絮因风起')
    fireEvent.change(input, { target: { value: '柳絮飞时' } })
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('user:saveProfile', { signature: '柳絮飞时' }))
  })

  it('右上角加号是形变菜单：发动态开发布器、可关闭（原加号行为回归）', async () => {
    render(<MomentsPage />)
    fireEvent.click(screen.getByLabelText('发布动态'))
    await waitFor(() => expect(screen.getByRole('menuitem', { name: /发动态/ })).toBeTruthy())
    fireEvent.click(screen.getByRole('menuitem', { name: /发动态/ }))
    expect(screen.getByPlaceholderText('分享新鲜事…')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('关闭发布器'))
    expect(screen.queryByPlaceholderText('分享新鲜事…')).toBeNull()
  })

  it('形变菜单含更换封面背景；有自定义背景时多一项恢复默认封面且可清除', async () => {
    invoke.mockImplementation(async (channel: string, ...args: unknown[]) => {
      if (channel === 'moments:list') return []
      if (channel === 'kv:get' && args[0] === 'moments-cover-image') return 'data:image/jpeg;base64,COVER'
      return null
    })
    render(<MomentsPage />)
    await waitFor(() => expect(document.querySelector('.moments-cover--custom')).toBeTruthy())

    fireEvent.click(screen.getByLabelText('发布动态'))
    await waitFor(() => expect(screen.getByRole('menuitem', { name: /更换封面背景/ })).toBeTruthy())
    expect(screen.getByRole('menuitem', { name: /恢复默认封面/ })).toBeTruthy()

    fireEvent.click(screen.getByRole('menuitem', { name: /恢复默认封面/ }))
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('kv:set', 'moments-cover-image', null))
    expect(document.querySelector('.moments-cover--custom')).toBeNull()
  })

  it('无自定义背景时不出现恢复默认封面项', async () => {
    render(<MomentsPage />)
    fireEvent.click(screen.getByLabelText('发布动态'))
    await waitFor(() => expect(screen.getByRole('menuitem', { name: /更换封面背景/ })).toBeTruthy())
    expect(screen.queryByRole('menuitem', { name: /恢复默认封面/ })).toBeNull()
  })

  it('删除动态：确认框点取消不删、点确定才删（window.confirm 恒真 bug 回归）', async () => {
    const existing: Moment = {
      id: 'm4', authorName: '我', authorAvatar: '👤', content: '待删动态',
      images: [], createdAt: Math.floor(Date.now() / 1000)
    }
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'moments:list') return [existing]
      if (channel === 'moments:delete') return []
      return null
    })
    render(
      <>
        <MomentsPage />
        <ConfirmHost />
      </>
    )
    await waitFor(() => expect(screen.getByText('待删动态')).toBeTruthy())

    fireEvent.click(screen.getByText('删除'))
    await waitFor(() => expect(screen.getByText('删除这条动态？')).toBeTruthy())
    fireEvent.click(screen.getByText('取消'))
    await waitFor(() => expect(screen.queryByText('删除这条动态？')).toBeNull())
    expect(invoke).not.toHaveBeenCalledWith('moments:delete', { id: 'm4' })

    fireEvent.click(screen.getByText('删除'))
    await waitFor(() => expect(screen.getByText('删除这条动态？')).toBeTruthy())
    fireEvent.click(screen.getByText('确定'))
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('moments:delete', { id: 'm4' }))
  })

  it('时间线渲染已发动态（emoji 头像 + 相对时间）', async () => {
    const existing: Moment = {
      id: 'm2', authorName: '絮', authorAvatar: '🌸', content: '柳絮飞',
      images: [], createdAt: Math.floor(Date.now() / 1000) - 60 * 60
    }
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'moments:list') return [existing]
      return null
    })

    render(<MomentsPage />)
    await waitFor(() => expect(screen.getByText('柳絮飞')).toBeTruthy())
    expect(screen.getByText('絮')).toBeTruthy()
    expect(screen.getByText('1 小时前')).toBeTruthy()
  })
})
