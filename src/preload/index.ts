// src/preload/index.ts
// 最小移植版 Preload：只放行白名单通道。
// 窗口控制与未注册通道返回空实现，前端对应入口隐藏。

import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'

export interface ElectronAPI {
  minimize: () => void
  maximize: () => void
  close: () => void
  send: (channel: string, ...args: unknown[]) => void
  on: (channel: string, callback: (...args: unknown[]) => void) => void
  off: (channel: string, callback: (...args: unknown[]) => void) => void
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>
}

const INVOKE_CHANNELS = new Set<string>([
  'chat:send',
  'chat:history',
  'character:list',
  'character:active',
  'character:create',
  'character:update',
  'character:switch',
  'character:delete',
  'settings:get',
  'settings:update',
  'kv:get',
  'kv:set',
  'user:loadProfile',
  'user:saveProfile',
  'avatar:load',
  'avatar:save',
  'chat:export'
])

const EVENT_CHANNELS = new Set<string>(['chat:chunk'])

const listeners = new Map<string, Set<(...args: unknown[]) => void>>()

const electronAPI: ElectronAPI = {
  // 窗口控制通道未注册，保留方法签名作为空实现
  minimize: () => {},
  maximize: () => {},
  close: () => {},

  send: () => {},

  on: (channel: string, callback: (...args: unknown[]) => void) => {
    if (!EVENT_CHANNELS.has(channel)) return
    const wrapper = (_event: IpcRendererEvent, ...args: unknown[]): void => callback(...args)
    ipcRenderer.on(channel, wrapper)
    if (!listeners.has(channel)) listeners.set(channel, new Set())
    listeners.get(channel)!.add(callback)
    ;(callback as unknown as { __wrapper__?: typeof wrapper }).__wrapper__ = wrapper
  },

  off: (channel: string, callback: (...args: unknown[]) => void) => {
    const wrapper = (
      callback as unknown as { __wrapper__?: (...args: unknown[]) => void }
    ).__wrapper__
    if (wrapper) ipcRenderer.removeListener(channel, wrapper)
    listeners.get(channel)?.delete(callback)
  },

  invoke: (channel: string, ...args: unknown[]) => {
    if (!INVOKE_CHANNELS.has(channel)) return Promise.resolve(null)
    return ipcRenderer.invoke(channel, ...args)
  }
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)
