// 朋友圈（1.6.0 一期）：时间显示、发布校验与手动发动态流程

import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { Moment } from '@shared/types'
import { canPublishMoment, formatMomentTime } from '../lib/momentTime'
import { useMomentsStore } from '../stores/momentsStore'
import { MomentsPage } from '../components/moments/MomentsPage'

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

    fireEvent.change(screen.getByPlaceholderText('分享新鲜事…'), {
      target: { value: '今天天气不错' }
    })
    fireEvent.click(screen.getByText('发布'))

    await waitFor(() => expect(invoke).toHaveBeenCalledWith('moments:publish', {
      params: {
        authorName: '我',
        authorAvatar: '👤',
        content: '今天天气不错',
        images: []
      }
    }))
    await waitFor(() => expect(screen.getByText('今天天气不错')).toBeTruthy())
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
