// 2.0 TTS 语音线：朗读 / 停止 / 自动朗读。
// 纯逻辑（normalizeTtsSettings / shouldAutoRead）可单测；播放走 tts:speak 通道——
// SAPI 由后端进程朗读，云端返回音频（base64）由前端 <audio> 播放。
// apiKey 只存在本机 settings.json，绝不进前端代码与仓库。

export interface TtsCloudSettings {
  baseUrl: string
  apiKey: string
  model: string
  voice: string
}

export interface TtsSettings {
  /** 'sapi'（默认，系统语音）或 'cloud'（云端 TTS，服务商外置） */
  provider: 'sapi' | 'cloud'
  /** 全局默认音色（SAPI 音色名或云端 voice id） */
  voice: string
  /** 语速，SAPI 刻度 -10..=10 */
  rate: number
  /** 新消息自动朗读开关 */
  autoRead: boolean
  cloud: TtsCloudSettings
}

export const DEFAULT_TTS_SETTINGS: TtsSettings = {
  provider: 'sapi',
  voice: '',
  rate: 0,
  autoRead: false,
  cloud: { baseUrl: '', apiKey: '', model: '', voice: '' }
}

const clampRate = (value: unknown): number => {
  const num = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0
  return Math.max(-10, Math.min(10, num))
}

const asString = (value: unknown): string => (typeof value === 'string' ? value : '')

/** 把 settings.json 里的 tts 块整理成完整结构；缺块/坏字段回默认值。 */
export function normalizeTtsSettings(raw: unknown): TtsSettings {
  const block = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const cloudRaw = (block.cloud && typeof block.cloud === 'object' ? block.cloud : {}) as Record<string, unknown>
  return {
    provider: block.provider === 'cloud' ? 'cloud' : 'sapi',
    voice: asString(block.voice),
    rate: clampRate(block.rate),
    autoRead: block.autoRead === true,
    cloud: {
      baseUrl: asString(cloudRaw.baseUrl),
      apiKey: asString(cloudRaw.apiKey),
      model: asString(cloudRaw.model),
      voice: asString(cloudRaw.voice)
    }
  }
}

export interface AutoReadCandidate {
  role: string
  type?: string
  content: string
  status?: string
}

/** 自动朗读判定：只读完整的对方文本消息；表情/红包/报错/占位符一律不读。 */
export function shouldAutoRead(autoRead: boolean, message: AutoReadCandidate): boolean {
  if (!autoRead) return false
  if (message.role !== 'assistant') return false
  if (message.type && message.type !== 'text') return false
  if (message.status === 'error') return false
  const text = (message.content || '').trim()
  if (!text || text.startsWith('[')) return false
  return true
}

// ---------- 播放 ----------

let cloudAudio: HTMLAudioElement | null = null

interface SpeakResult {
  provider?: 'sapi' | 'cloud'
  audioBase64?: string
  mime?: string
}

/** 朗读一条消息（打断上一条）。返回实际使用的通道。 */
export async function speak(text: string, characterId?: string): Promise<'sapi' | 'cloud'> {
  stopSpeak()
  const result = (await window.electronAPI?.invoke('tts:speak', {
    text,
    characterId
  })) as SpeakResult | null
  if (!result?.provider) throw new Error('语音通道不可用')
  if (result.provider === 'cloud' && result.audioBase64) {
    const mime = result.mime || 'audio/mpeg'
    cloudAudio = new Audio(`data:${mime};base64,${result.audioBase64}`)
    await cloudAudio.play()
  }
  return result.provider
}

/** 停止朗读（系统语音杀进程、云端停 <audio>），幂等。 */
export function stopSpeak(): void {
  if (cloudAudio) {
    cloudAudio.pause()
    cloudAudio = null
  }
  void window.electronAPI?.invoke('tts:stop').catch(() => {})
}

// 自动朗读按消息 id 去重：replace 与 isLast 两个收尾路径都可能触发，只读一次。
const autoReadDone = new Set<string>()

/** 新消息收尾时调用：开了自动朗读才读，同一消息只读一次，失败静默。 */
export async function maybeAutoRead(
  messageId: string,
  message: AutoReadCandidate,
  characterId?: string
): Promise<void> {
  try {
    if (autoReadDone.has(messageId)) return
    const settings = (await window.electronAPI?.invoke('settings:get')) as { tts?: unknown } | null
    const tts = normalizeTtsSettings(settings?.tts)
    if (!shouldAutoRead(tts.autoRead, message)) return
    autoReadDone.add(messageId)
    if (autoReadDone.size > 300) {
      const first = autoReadDone.values().next().value
      if (first) autoReadDone.delete(first)
    }
    await speak(message.content, characterId)
  } catch {
    // 自动朗读失败不打断聊天
  }
}
