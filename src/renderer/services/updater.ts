// src/renderer/services/updater.ts
// Tauri updater 封装：检查端点、下载安装、重启生效。
// 更新端点在 src-tauri/tauri.conf.json 的 plugins.updater.endpoints 中配置。

import { check, type Update } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'

export interface UpdateCheckResult {
  version: string
  notes?: string
  installed: boolean
}

interface CheckOptions {
  /** false = 只报告可用版本，不下载安装。默认 true */
  install?: boolean
  /** true = 吞掉网络/端点错误，用于启动时的后台检查 */
  silent?: boolean
  /** 检查超时，毫秒 */
  timeout?: number
}

let checking = false

/**
 * 检查更新。返回 null 表示无更新、已有检查在进行或检查失败。
 * 安装阶段 Windows 会退出旧进程，restartAfterInstall=false 后由本函数显式 relaunch。
 */
export async function checkForUpdates(options: CheckOptions = {}): Promise<UpdateCheckResult | null> {
  if (checking) return null
  checking = true

  let update: Update | null = null
  try {
    update = await check({ timeout: options.timeout ?? 8000 })
    if (!update) return null

    const version = update.version
    const notes = update.body

    if (options.install === false) {
      await update.close()
      return { version, notes, installed: false }
    }

    let downloaded = 0
    let contentLength = 0
    await update.downloadAndInstall(
      (event) => {
        if (event.event === 'Started') contentLength = event.data.contentLength ?? 0
        else if (event.event === 'Progress') downloaded += event.data.chunkLength
      },
      { restartAfterInstall: false }
    )

    await relaunch()
    return { version, notes, installed: true }
  } catch (error) {
    if (!options.silent) console.warn('[updater] check/install failed:', error)
    return null
  } finally {
    if (update) await update.close().catch(() => undefined)
    checking = false
  }
}

/**
 * 生产包启动后延迟做一次静默检查，避免与首屏渲染争抢资源。
 * 开发模式（vite dev）不触发。
 */
export function scheduleStartupUpdateCheck(delayMs = 5000): void {
  if (!import.meta.env.PROD) return
  window.setTimeout(() => {
    void checkForUpdates({ silent: true })
  }, delayMs)
}
