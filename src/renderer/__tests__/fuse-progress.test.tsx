// 插件安装进度条（引信爆燃风格，改编自 xiaxia-motion-library 27-progress-fuse.js，MIT）：
// 渲染结构与完成态行为。

import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { FuseProgressBar } from '../components/plugins/FuseProgressBar'

describe('FuseProgressBar', () => {
  it('渲染引信、燃点、雷管帽，并把进度暴露给无障碍', () => {
    const { container } = render(<FuseProgressBar percent={42} label="安装中" />)
    const bar = screen.getByRole('progressbar', { name: '安装中' })
    expect(bar.getAttribute('aria-valuenow')).toBe('42')
    expect(bar.getAttribute('aria-valuemax')).toBe('100')
    expect(container.querySelector('.fuse-bar__rope')).toBeTruthy()
    expect(container.querySelector('.fuse-bar__ember')).toBeTruthy()
    expect(container.querySelector('.fuse-bar__tip')).toBeTruthy()
    expect(container.querySelector('.fuse-bar__cap')).toBeTruthy()
    expect(screen.getByText('安装中 42%')).toBeTruthy()
  })

  it('100% 时进入终爆完成态，燃点收起', () => {
    const { container, rerender } = render(<FuseProgressBar percent={100} label="安装中" />)
    expect(container.querySelector('.fuse-bar--done')).toBeTruthy()
    expect(container.querySelector('.fuse-bar__burst')).toBeTruthy()
    expect(container.querySelector('.fuse-bar__tip')).toBeNull()
    expect(screen.getByText('安装中 完成')).toBeTruthy()

    rerender(<FuseProgressBar percent={0} label="更新中" />)
    expect(container.querySelector('.fuse-bar--done')).toBeNull()
    expect(screen.getByText('更新中 0%')).toBeTruthy()
  })
})
