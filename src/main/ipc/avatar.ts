// src/main/ipc/avatar.ts
// 最小移植版头像 IPC：avatar:save / avatar:load。
// 仅做 base64 图片与磁盘文件的互转，不含任何不移植系统的依赖。

import { ipcMain } from 'electron'
import { writeFileSync, existsSync, mkdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { IPC_CHANNELS } from '../../shared/ipc-channels'
import { PATHS } from '../utils/dataPath'
import { logger } from '../utils/logger'

const AVATAR_DIR = PATHS.avatars

const ensureDir = (): void => {
  if (!existsSync(AVATAR_DIR)) mkdirSync(AVATAR_DIR, { recursive: true })
}

export const registerAvatarIPC = (): void => {
  ipcMain.handle(IPC_CHANNELS.AVATAR_SAVE, (_event, params: { id: string; dataUrl: string }) => {
    try {
      ensureDir()
      const matches = params.dataUrl.match(/^data:image\/(\w+);base64,(.+)$/)
      if (!matches) return { success: false, error: '无效的图片格式' }

      const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1]
      const filePath = join(AVATAR_DIR, `${params.id}.${ext}`)
      writeFileSync(filePath, Buffer.from(matches[2], 'base64'))
      logger.info(`头像保存成功: ${params.id}.${ext}`)
      return { success: true, path: filePath }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : '未知错误'
      logger.error(`头像保存失败: ${errMsg}`)
      return { success: false, error: errMsg }
    }
  })

  ipcMain.handle(IPC_CHANNELS.AVATAR_LOAD, (_event, params: { id: string }) => {
    try {
      for (const ext of ['png', 'jpg', 'jpeg', 'gif', 'webp']) {
        const filePath = join(AVATAR_DIR, `${params.id}.${ext}`)
        if (existsSync(filePath)) {
          const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`
          const dataUrl = `data:${mime};base64,${readFileSync(filePath).toString('base64')}`
          return { success: true, dataUrl }
        }
      }
      return { success: false, error: '头像文件不存在' }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : '未知错误'
      logger.error(`头像加载失败: ${errMsg}`)
      return { success: false, error: errMsg }
    }
  })
}
