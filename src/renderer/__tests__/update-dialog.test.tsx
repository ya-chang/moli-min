// 更新提示回归：启动检查只检查不安装；用户点「立即更新」才下载安装并重启。

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'

const mocks = vi.hoisted(() => ({
  check: vi.fn(),
  downloadAndInstall: vi.fn(),
  close: vi.fn(),
  relaunch: vi.fn()
}))

vi.mock('@tauri-apps/plugin-updater', () => ({ check: mocks.check }))
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: mocks.relaunch }))

import { checkForUpdates, type UpdateCheckResult } from '../services/updater'
import { UpdateDialog } from '../components/update/UpdateDialog'

const fakeUpdate = {
  version: '1.0.4',
  body: '修复若干问题',
  downloadAndInstall: mocks.downloadAndInstall,
  close: mocks.close
}

beforeEach(() => {
  mocks.check.mockReset()
  mocks.downloadAndInstall.mockReset()
  mocks.close.mockReset()
  mocks.relaunch.mockReset()
  mocks.check.mockResolvedValue(fakeUpdate)
  mocks.downloadAndInstall.mockResolvedValue(undefined)
  mocks.close.mockResolvedValue(undefined)
  mocks.relaunch.mockResolvedValue(undefined)
})

describe('更新检查', () => {
  it('checkForUpdates 默认只检查，返回版本但不下载安装', async () => {
    const result = await checkForUpdates()

    expect(result).toEqual({ version: '1.0.4', notes: '修复若干问题', installed: false })
    expect(mocks.downloadAndInstall).not.toHaveBeenCalled()
    expect(mocks.relaunch).not.toHaveBeenCalled()
    expect(mocks.close).toHaveBeenCalledTimes(1)
  })

  it('入口文件不再自动触发更新检查', () => {
    const main = fs.readFileSync(path.resolve(process.cwd(), 'src/renderer/main.tsx'), 'utf8')
    expect(main).not.toContain('scheduleStartupUpdateCheck')
  })
})

describe('更新弹窗', () => {
  const info: UpdateCheckResult = { version: '1.0.4', notes: '修复若干问题', installed: false }

  it('显示版本号与更新说明，稍后再说只关闭弹窗', () => {
    const onDismiss = vi.fn()
    render(<UpdateDialog info={info} onDismiss={onDismiss} />)

    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByText(/1\.0\.4/)).toBeTruthy()
    expect(screen.getByText('修复若干问题')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '稍后再说' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(mocks.downloadAndInstall).not.toHaveBeenCalled()
  })

  it('点击立即更新才下载安装并重启，完成后关闭弹窗', async () => {
    const onDismiss = vi.fn()
    render(<UpdateDialog info={info} onDismiss={onDismiss} />)

    fireEvent.click(screen.getByRole('button', { name: '立即更新' }))

    await waitFor(() => expect(mocks.downloadAndInstall).toHaveBeenCalledTimes(1))
    expect(mocks.downloadAndInstall.mock.calls[0][1]).toEqual({ restartAfterInstall: false })
    expect(mocks.relaunch).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(onDismiss).toHaveBeenCalledTimes(1))
  })

  it('无更新时不渲染弹窗', () => {
    const { container } = render(<UpdateDialog info={null} onDismiss={vi.fn()} />)
    expect(container.querySelector('[role="dialog"]')).toBeNull()
  })
})
