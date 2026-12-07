// src/main/ipc/settings.ts
// 最小移植版设置 / KV / 用户资料 IPC。
// 注册：settings:get / settings:update / kv:get / kv:set / user:loadProfile / user:saveProfile。
// 其余通道（theme / data / scheduler / import / export）一律不注册。

import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/ipc-channels'
import { logger } from '../utils/logger'
import {
  getSettings,
  updateSettings,
  getKV,
  setKV,
  type SettingsData
} from '../utils/kvStore'

export const registerSettingsIPC = (): void => {
  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, () => getSettings())

  ipcMain.handle(
    IPC_CHANNELS.SETTINGS_UPDATE,
    (_event, patch: SettingsData) => updateSettings(patch ?? {})
  )

  ipcMain.handle(IPC_CHANNELS.KV_GET, (_event, key: string) => getKV(key))

  ipcMain.handle(IPC_CHANNELS.KV_SET, (_event, key: string, value: unknown) =>
    setKV(key, value)
  )

  // 用户资料：复用 kvStore 的 kv.json，键名固定，避免引入新数据文件
  ipcMain.handle(IPC_CHANNELS.USER_LOAD_PROFILE, () => {
    const profile = getKV<{ avatar?: string; name?: string }>('userProfile')
    return profile ?? { avatar: '👤', name: '' }
  })

  ipcMain.handle(
    IPC_CHANNELS.USER_SAVE_PROFILE,
    (_event, params: { avatar?: string; name?: string }) => {
      try {
        const current = getKV<{ avatar?: string; name?: string }>('userProfile') ?? {
          avatar: '👤',
          name: ''
        }
        const next = {
          avatar: params.avatar !== undefined ? params.avatar : current.avatar,
          name: params.name !== undefined ? params.name : current.name
        }
        setKV('userProfile', next)
        return { success: true }
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : '未知错误'
        logger.error(`用户资料保存失败: ${errMsg}`)
        return { success: false, error: errMsg }
      }
    }
  )
}
