// src/renderer/lib/notify.ts
// 消息通知提示音（2026-12-12）：对方完整回复到达时播放一次。
// 音频文件 src/renderer/assets/notify.mp3（用户提供），本地打包资源、不走网络。
// 设置里「消息提示音」开关持久化在 settings.json（uiStore.soundEnabled 为运行时投影）。

import { useUIStore } from '../stores/uiStore'

let audio: HTMLAudioElement | null = null

/** 播放消息通知音；开关关闭或环境不支持（测试/无声）时静默跳过 */
export function playNotifySound(): void {
  if (!useUIStore.getState().soundEnabled) return
  try {
    if (!audio) {
      // new URL(..., import.meta.url) 由 Vite 打包为最终资源 URL
      audio = new Audio(new URL('../assets/notify.mp3', import.meta.url).href)
      audio.volume = 0.6
    }
    audio.currentTime = 0
    // jsdom 的 play() 可能返回 undefined；Promise.resolve 兜底
    void Promise.resolve(audio.play()).catch(() => {})
  } catch {
    // 无音频设备/被浏览器策略拦截时不影响聊天
  }
}

/** 测试用：重置单例 */
export function resetNotifySound(): void {
  audio = null
}
