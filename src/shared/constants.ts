// src/shared/constants.ts
// 全局常量

// 应用信息
export const APP_NAME = '微信AI恋人'
// 版本由 vite/vitest 从 package.json 注入（单一真源）；非构建上下文回退到当前版本。
// 审计 1.0.6：原硬编码 '1.4.0' 是上游残留，设置面板"关于"长期显示错误版本。
declare const __APP_VERSION__: string | undefined
export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.7'

// 窗口尺寸
export const WINDOW_WIDTH = 1200
export const WINDOW_HEIGHT = 800
export const MIN_WINDOW_WIDTH = 900
export const MIN_WINDOW_HEIGHT = 600

// 布局尺寸 (微信PC端比例)
export const SIDE_NAV_WIDTH = 54
export const CHAT_LIST_WIDTH = 260
export const CHAT_WINDOW_MIN_WIDTH = 400

// 聊天参数
export const MAX_MESSAGE_HISTORY = 20
export const MAX_MEMORY_RETRIEVE = 5
export const MAX_LEARNING_TOKENS = 300

// 记忆相关
export const MEMORY_WINDOW_OPTIONS = ['1month', '3months', '6months'] as const
export const MEMORY_WINDOW_DEFAULT = '3months'

// 行为策略
export const HUMANIZER_CONFIG = {
  emojiOnlyChance: 0.05,
  longDelayChance: 0.08,
  longDelayRange: [30, 120] as [number, number],
  recallChance: 0.02,
  typoChance: 0.03,
  memoryErrorChance: 0.05
}

// 回复节奏
export const REPLY_RHYTHM = {
  firstDelay: [0.5, 1.5] as [number, number],
  midDelay: [1, 4] as [number, number],
  lastDelay: [1, 6] as [number, number],
  emotionalMultiplier: 0.6,
  seriousMultiplier: 1.5
}

// 碎片化输出
export const SPLIT_CONFIG = {
  minChunkLength: 8,
  maxChunkLength: 50,
  mergeShort: true,
  preserveEmoji: true
}

// Provider 配置（统一定义，避免多处重复）
export interface ProviderConfig {
  name: string
  baseUrl: string
  defaultModel: string
  models: string[]
}

export const PROVIDERS: Record<string, ProviderConfig> = {
  deepseek: {
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-v4-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner']
  },
  siliconflow: {
    name: '硅基流动 SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'deepseek-ai/DeepSeek-V4-Flash',
    models: [
      'deepseek-ai/DeepSeek-V4-Flash', 'deepseek-ai/DeepSeek-V3.2', 'Pro/deepseek-ai/DeepSeek-V3.2',
      'deepseek-ai/DeepSeek-R1', 'Pro/deepseek-ai/DeepSeek-R1',
      'Qwen/Qwen3-8B', 'Qwen/Qwen3-14B', 'Qwen/Qwen3-32B', 'Qwen/Qwen3-30B-A3B',
      'Qwen/Qwen3.5-9B', 'Qwen/Qwen3.5-27B', 'Qwen/Qwen3.5-122B-A10B', 'Qwen/Qwen3.5-397B-A17B',
      'Qwen/Qwen2.5-7B-Instruct', 'Qwen/Qwen2.5-72B-Instruct',
      'THUDM/glm-4-9b-chat', '01-ai/Yi-1.5-9B-Chat-16K',
      'meta-llama/Meta-Llama-3.1-8B-Instruct', 'meta-llama/Meta-Llama-3.1-70B-Instruct'
    ]
  },
  mimo: {
    name: 'MiMo（小米）',
    baseUrl: 'https://api.xiaomimimo.com/v1',
    defaultModel: 'mimo-v2.5',
    models: ['mimo-v2.5-pro', 'mimo-v2.5']
  },
  zhipu: {
    name: '智谱AI（GLM）',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4.7',
    models: ['glm-5.2', 'glm-5.1', 'glm-5', 'glm-5-turbo', 'glm-4.7', 'glm-4.6', 'glm-4.5', 'glm-4.7-flash']
  },
  openai: {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o',
    models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'o1-preview', 'o1-mini']
  },
  qwen: {
    name: '通义千问（阿里云百炼）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    models: ['qwen-plus', 'qwen-max', 'qwen-turbo', 'qwen3-235b-a22b', 'qwen3-30b-a3b', 'deepseek-v3', 'deepseek-r1']
  },
  kimi: {
    name: 'Kimi（月之暗面）',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-8k',
    models: ['moonshot-v1-8k', 'moonshot-v1-32k', 'moonshot-v1-128k', 'kimi-k2-turbo-preview']
  },
  minimax: {
    name: 'MiniMax',
    baseUrl: 'https://api.minimax.cn/v1',
    defaultModel: 'MiniMax-Text-01',
    models: ['MiniMax-Text-01', 'MiniMax-M1', 'MiniMax-M2', 'abab6.5s-chat']
  },
  doubao: {
    name: '豆包（火山方舟）',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    defaultModel: 'doubao-seed-1-6-250615',
    models: ['doubao-seed-1-6-250615', 'doubao-seed-1-6-flash-250615', 'doubao-pro-32k', 'deepseek-r1-250528']
  },
  baidu: {
    name: '百度千帆（文心）',
    baseUrl: 'https://qianfan.baidubce.com/v2',
    defaultModel: 'ernie-4.5-turbo-128k',
    models: ['ernie-4.5-turbo-128k', 'ernie-4.5-turbo-64k', 'ernie-x1-turbo-32k', 'deepseek-v3']
  },
  hunyuan: {
    name: '腾讯混元',
    baseUrl: 'https://api.hunyuan.cloud.tencent.com/v1',
    defaultModel: 'hunyuan-turbo',
    models: ['hunyuan-turbo', 'hunyuan-standard', 'hunyuan-large', 'hunyuan-thinking']
  },
  stepfun: {
    name: '阶跃星辰 StepFun',
    baseUrl: 'https://api.stepfun.com/v1',
    defaultModel: 'step-3-mini',
    models: ['step-3-mini', 'step-2-mini', 'step-1-8k', 'step-1-32k']
  },
  llama: {
    name: '零一万物 Yi',
    baseUrl: 'https://api.lingyiwanwu.com/v1',
    defaultModel: 'yi-lightning',
    models: ['yi-lightning', 'yi-large', 'yi-medium', 'yi-large-turbo']
  },
  openrouter: {
    name: 'OpenRouter（聚合网关）',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'deepseek/deepseek-chat',
    models: [
      'deepseek/deepseek-chat', 'deepseek/deepseek-r1', 'qwen/qwen-2.5-72b-instruct',
      'anthropic/claude-3.5-sonnet', 'google/gemini-2.0-flash-001', 'openai/gpt-4o',
      'moonshotai/kimi-k2', 'meta-llama/llama-3.3-70b-instruct'
    ]
  },
  gemini: {
    name: 'Google Gemini（兼容接口）',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.0-flash',
    models: ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-1.5-pro']
  },
  xai: {
    name: 'xAI Grok',
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-3-mini',
    models: ['grok-3', 'grok-3-mini', 'grok-2-1212', 'grok-beta']
  },
  groq: {
    name: 'Groq（高速推理）',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768', 'gemma2-9b-it']
  },
  mistral: {
    name: 'Mistral AI',
    baseUrl: 'https://api.mistral.ai/v1',
    defaultModel: 'mistral-large-latest',
    models: ['mistral-large-latest', 'mistral-small-latest', 'open-mistral-nemo', 'codestral-latest']
  },
  ollama: {
    name: 'Ollama（本地部署）',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5',
    models: ['qwen2.5', 'llama3', 'mistral', 'codellama', 'deepseek-r1']
  },
  custom: {
    name: '自定义中转站（OpenAI 兼容）',
    baseUrl: '',
    defaultModel: '',
    models: []
  }
}

// 自定义中转站：判断 provider 是否走手填 baseUrl + model 路线
export const CUSTOM_PROVIDER = 'custom'
export function isCustomProvider(provider: string): boolean {
  return provider === CUSTOM_PROVIDER
}
