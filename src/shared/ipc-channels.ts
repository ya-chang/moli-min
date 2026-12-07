// src/shared/ipc-channels.ts
// 所有 IPC 通道名统一定义，禁止硬编码字符串。
// 最小移植版只保留实际注册且前端可达的通道；其余系统重写后再按需追加。

export const IPC_CHANNELS = {
  // 聊天
  CHAT_SEND: 'chat:send',
  CHAT_CHUNK: 'chat:chunk',
  CHAT_HISTORY: 'chat:history',
  CHAT_EXPORT: 'chat:export',

  // 角色
  CHARACTER_LIST: 'character:list',
  CHARACTER_ACTIVE: 'character:active',
  CHARACTER_CREATE: 'character:create',
  CHARACTER_SWITCH: 'character:switch',
  CHARACTER_UPDATE: 'character:update',
  CHARACTER_DELETE: 'character:delete',

  // 设置
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',

  // 用户资料
  USER_LOAD_PROFILE: 'user:loadProfile',
  USER_SAVE_PROFILE: 'user:saveProfile',

  // 头像
  AVATAR_LOAD: 'avatar:load',
  AVATAR_SAVE: 'avatar:save',

  // KV 存储（替代 localStorage）
  KV_GET: 'kv:get',
  KV_SET: 'kv:set',
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]
