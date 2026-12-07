// src/main/index.ts
// 最小移植版 Electron 主进程入口：只创建窗口 + 注册白名单 IPC。
// 音乐 / 插件 / 备份 / TTS / 通知 / 自动消息等初始化全部不移植。

import { app, BrowserWindow } from 'electron'
import { join } from 'path'
import { registerAllIPC } from './ipc'
import { logger } from './utils/logger'

process.on('uncaughtException', (error) => {
  logger.error('未捕获异常', error.message, error.stack)
})

process.on('unhandledRejection', (reason) => {
  logger.error('未处理的 Promise 拒绝', String(reason))
})

let mainWindow: BrowserWindow | null = null

const isDev = !app.isPackaged

// 与上游一致：禁用 GPU 加速，避免无 GPU 环境下渲染进程白屏
app.commandLine.appendSwitch('disable-gpu')
app.commandLine.appendSwitch('disable-gpu-compositing')
// 无桌面 GPU 的容器环境需要关闭 Chromium 沙箱，否则 GPU 子进程退出后主进程终止
app.commandLine.appendSwitch('no-sandbox')
app.commandLine.appendSwitch('disable-gpu-sandbox')
app.commandLine.appendSwitch('disable-software-rasterizer')

const createWindow = (): void => {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  registerAllIPC()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

export { mainWindow }
