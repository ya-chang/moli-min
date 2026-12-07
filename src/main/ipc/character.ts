// src/main/ipc/character.ts
// 最小移植版角色 IPC：注册 character:list / create / update / switch / delete。
// switch / delete 为 ChatWindow 删除角色、角色切换的必需通道，保持与上游一致的签名。

import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/ipc-channels'
import { CharacterManager, type CharacterConfig } from '../character/CharacterManager'
import { logger } from '../utils/logger'

const manager = new CharacterManager()

export const registerCharacterIPC = (): void => {
  ipcMain.handle(IPC_CHANNELS.CHARACTER_LIST, () => manager.getAll())

  ipcMain.handle(IPC_CHANNELS.CHARACTER_ACTIVE, () => manager.getActive())

  ipcMain.handle(
    IPC_CHANNELS.CHARACTER_CREATE,
    (
      _event,
      params: {
        name: string
        avatar: string
        persona?: string
        traits?: string[]
        catchphrase?: string
        provider?: string
        model?: string
        apiKey?: string
        baseUrl?: string
        visionProvider?: string
        visionModel?: string
        visionApiKey?: string
        visionBaseUrl?: string
      }
    ) => {
      try {
        return manager.createCustom(params)
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : '未知错误'
        logger.error(`角色创建失败: ${errMsg}`)
        return { error: errMsg }
      }
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.CHARACTER_UPDATE,
    (_event, params: { id: string; updates: Partial<CharacterConfig> }) => {
      try {
        return manager.update(params.id, params.updates)
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : '未知错误'
        logger.error(`角色更新失败: ${errMsg}`)
        return { error: errMsg }
      }
    }
  )

  // 切换活跃角色：CharacterSelector 与 VoicePanel 均以此通道同步磁盘状态
  ipcMain.handle(
    IPC_CHANNELS.CHARACTER_SWITCH,
    (_event, params: { characterId: string }) => {
      try {
        manager.setActive(params.characterId)
        return { success: true }
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : '未知错误'
        logger.error(`角色切换失败: ${errMsg}`)
        return { success: false, error: errMsg }
      }
    }
  )

  // 删除角色：只删该角色 config.yaml，目录非空时保留其余文件
  ipcMain.handle(IPC_CHANNELS.CHARACTER_DELETE, (_event, params: { id: string }) => {
    try {
      manager.delete(params.id)
      return { success: true }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : '未知错误'
      logger.error(`角色删除失败: ${errMsg}`)
      return { success: false, error: errMsg }
    }
  })
}

export { manager as characterManager }
