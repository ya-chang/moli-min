// Tauri 按 Rust 形参名从 payload 顶层取参数。
// 回归点：`params: Value` 曾把调用方对象直接摊平，导致后端报
// invalid args `params` / missing required key params（主题切换就是这么坏的）。
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }))

vi.mock('@tauri-apps/api/core', () => ({ invoke: invokeMock }))
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn().mockResolvedValue(() => {})
}))
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    minimize: vi.fn().mockResolvedValue(undefined),
    toggleMaximize: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined)
  })
}))

import '../ipc-bridge'

describe('ipc-bridge 参数封装', () => {
  beforeEach(() => {
    invokeMock.mockReset()
    invokeMock.mockResolvedValue({})
  })

  it('params 命令把对象放进 params 键，而不是摊平', async () => {
    await window.electronAPI!.invoke('theme:select', { id: 'dark' })
    expect(invokeMock).toHaveBeenCalledWith('theme_select', { params: { id: 'dark' } })
  })

  it('params 命令传字符串时同样保留包装', async () => {
    await window.electronAPI!.invoke('plugin:uninstall', 'com.you.pack')
    expect(invokeMock).toHaveBeenCalledWith('plugin_uninstall', {
      params: 'com.you.pack'
    })
  })

  it('具名参数命令按形参名封装', async () => {
    await window.electronAPI!.invoke('settings:update', { fontSize: 15 })
    expect(invokeMock).toHaveBeenCalledWith('settings_update', {
      updates: { fontSize: 15 }
    })
  })

  it('无参命令发送空对象', async () => {
    await window.electronAPI!.invoke('plugin:list')
    expect(invokeMock).toHaveBeenCalledWith('plugin_list', {})
  })
})
