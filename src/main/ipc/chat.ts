// src/main/ipc/chat.ts
// 最小移植版对话 IPC：chat:send / chat:history / chat:chunk / chat:export。
// 保留：规则预判 → 流式模型调用 → 按标点分片推送 → Humanizer 收尾替换。
// 移除：auto-message / TTS / emoji / knowledge / typing 通道。

import { ipcMain, BrowserWindow, dialog } from 'electron'
import { writeFile } from 'fs/promises'
import { IPC_CHANNELS } from '../../shared/ipc-channels'
import { ChatEngine } from '../engine/ChatEngine'
import { ResponseSplitter } from '../engine/ResponseSplitter'
import { IntentClassifier } from '../engine/IntentClassifier'
import { Humanizer } from '../engine/Humanizer'
import { PatHandler } from '../engine/PatHandler'
import { CharacterManager } from '../character/CharacterManager'
import { loadHistory, saveHistory, type HistoryMessage } from '../utils/kvStore'
import { logger } from '../utils/logger'

interface IpcMessage {
  content: string
  characterId: string
  history: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  persona?: string
  provider?: string
  model?: string
  apiKey?: string
  baseUrl?: string
  quoteContent?: string
  userName?: string
  images?: string[]
  visionProvider?: string
  visionModel?: string
  visionApiKey?: string
  visionBaseUrl?: string
}

interface VisionParams {
  visionProvider?: string
  visionModel?: string
  visionApiKey?: string
  visionBaseUrl?: string
}

const engine = new ChatEngine()
const splitter = new ResponseSplitter()
const intentClassifier = new IntentClassifier()
const humanizer = new Humanizer()
const patHandler = new PatHandler()
const characterManager = new CharacterManager()

export const getChatEngine = (): ChatEngine => engine

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

const findSplitPoint = (text: string): number => {
  const splitChars = ['。', '！', '？', '!', '?', '，', ',', '、', '\n', '～', '…']
  for (const char of splitChars) {
    const idx = text.lastIndexOf(char)
    if (idx > 0 && idx < text.length - 1) return idx + 1
  }
  return text.length > 30 ? 30 : 0
}

const deliverChunks = async (
  senderWindow: BrowserWindow | null,
  msgId: string,
  chunks: string[]
): Promise<void> => {
  for (let i = 0; i < chunks.length; i++) {
    await sleep(100 + Math.random() * 200)
    senderWindow?.webContents.send(IPC_CHANNELS.CHAT_CHUNK, {
      chunkId: `${msgId}_${i}`,
      content: chunks[i],
      index: i,
      total: chunks.length,
      isLast: i === chunks.length - 1
    })
  }
}

/** 有 images 时读取角色 vision 配置；没有则为空对象 */
const resolveVisionParams = (params: IpcMessage): VisionParams => {
  if (!params.images || params.images.length === 0) return {}

  const config = characterManager.get(params.characterId)
  if (!config?.visionEnabled || !config.visionModel) return {}

  const visionParams: VisionParams = {}
  if (config.visionProvider || config.provider) {
    visionParams.visionProvider = config.visionProvider || config.provider
  }
  visionParams.visionModel = config.visionModel
  if (config.visionApiKey || config.apiKey) {
    visionParams.visionApiKey = config.visionApiKey || config.apiKey || ''
  }
  if (config.visionBaseUrl || config.baseUrl) {
    visionParams.visionBaseUrl = config.visionBaseUrl || config.baseUrl || ''
  }
  logger.info(`[视觉] 使用视觉模型: ${visionParams.visionProvider}/${visionParams.visionModel}`)
  return visionParams
}

/** 流式调用模型，按标点自然断句推送 chat:chunk */
const streamToChunks = async (
  senderWindow: BrowserWindow | null,
  msgId: string,
  params: IpcMessage,
  chatEngine: ChatEngine
): Promise<string> => {
  let fullContent = ''
  let sentenceBuffer = ''
  const visionParams = resolveVisionParams(params)

  for await (const chunk of chatEngine.sendMessageStream({
    content: params.content,
    characterId: params.characterId,
    history: params.history,
    persona: params.persona,
    provider: params.provider,
    model: params.model,
    apiKey: params.apiKey,
    baseUrl: params.baseUrl,
    quoteContent: params.quoteContent,
    userName: params.userName,
    images: params.images,
    ...visionParams
  })) {
    fullContent += chunk
    sentenceBuffer += chunk

    const splitPoint = findSplitPoint(sentenceBuffer)
    if (splitPoint > 0) {
      const toSend = sentenceBuffer.slice(0, splitPoint)
      sentenceBuffer = sentenceBuffer.slice(splitPoint)
      senderWindow?.webContents.send(IPC_CHANNELS.CHAT_CHUNK, {
        chunkId: msgId,
        content: toSend,
        index: 0,
        total: 1,
        isLast: false
      })
      await sleep(100 + Math.random() * 200)
    }
  }

  if (sentenceBuffer) {
    senderWindow?.webContents.send(IPC_CHANNELS.CHAT_CHUNK, {
      chunkId: msgId,
      content: sentenceBuffer,
      index: 0,
      total: 1,
      isLast: false
    })
  }

  return fullContent
}

export const registerChatIPC = (): void => {
  // 导出聊天记录：直接从 kvStore 读历史，弹出保存对话框写文件
  ipcMain.handle(
    IPC_CHANNELS.CHAT_EXPORT,
    async (
      _event,
      params: { characterId: string; format: 'txt' | 'json' }
    ) => {
      try {
        const messages = loadHistory(params.characterId)
        const ext = params.format === 'json' ? 'json' : 'txt'
        const result = await dialog.showSaveDialog({
          title: '导出聊天记录',
          defaultPath: `聊天记录_${params.characterId}.${ext}`,
          filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
        })
        if (result.canceled || !result.filePath) return { success: false }

        const content =
          params.format === 'json'
            ? JSON.stringify(messages, null, 2)
            : messages
                .filter((m) => m.type !== 'pat')
                .map((m) => {
                  const time = new Date(m.timestamp as number).toLocaleString('zh-CN')
                  const role = m.role === 'user' ? '我' : 'AI'
                  return `[${time}] ${role}: ${m.content}`
                })
                .join('\n\n')
        await writeFile(result.filePath, content, 'utf-8')
        return { success: true, path: result.filePath }
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : '未知错误'
        logger.error(`聊天记录导出失败: ${errMsg}`)
        return { success: false, error: errMsg }
      }
    }
  )

  /** 聊天历史：{characterId} 读取；{characterId, messages} 写入 */
  ipcMain.handle(
    IPC_CHANNELS.CHAT_HISTORY,
    (
      _event,
      params: { characterId: string; messages?: HistoryMessage[] }
    ) => {
      if (params.messages) {
        return { success: saveHistory(params.characterId, params.messages) }
      }
      return { success: true, data: loadHistory(params.characterId) }
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.CHAT_SEND,
    async (event, params: IpcMessage) => {
      const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
      const senderWindow = BrowserWindow.fromWebContents(event.sender)

      try {
        // 拍一拍：引擎内规则回应，不引入表情包系统
        const patMatch = params.content.match(/^拍了拍.*?(?:的(.+))?$/)
        if (patMatch) {
          const response = patHandler.getResponse('gentle', patMatch[1] || '')
          await deliverChunks(senderWindow, msgId, splitter.split(response))
          return { success: true, data: { id: msgId, content: response, chunks: [response] } }
        }

        // 意图预判
        const intent = intentClassifier.classify(params.content)
        if (intent.action === 'skip') {
          return { success: true, data: { id: msgId, content: '', chunks: [] } }
        }
        if (intent.action === 'template_reply' && intent.template) {
          await deliverChunks(senderWindow, msgId, splitter.split(intent.template))
          return {
            success: true,
            data: { id: msgId, content: intent.template, chunks: [intent.template] }
          }
        }

        // 流式模型调用
        const fullContent = await streamToChunks(senderWindow, msgId, params, engine)

        // Humanizer 打字节奏 / 分段输出，最终以 replace 标记替换全文
        const humanized = humanizer.process(fullContent)
        const contentChanged = humanized.content !== fullContent
        senderWindow?.webContents.send(IPC_CHANNELS.CHAT_CHUNK, {
          chunkId: msgId,
          content: contentChanged ? humanized.content : '',
          index: 0,
          total: 1,
          isLast: true,
          replace: contentChanged
        })

        return {
          success: true,
          data: { id: msgId, content: humanized.content, chunks: [humanized.content] }
        }
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : '未知错误'
        logger.error(`消息处理失败: id=${msgId}`, errMsg)
        return { success: false, error: errMsg }
      }
    }
  )
}
