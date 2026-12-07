// src/main/ipc/index.ts
// 唯一 IPC 注册入口：只注册白名单通道。
// chat:send / chat:chunk / chat:history / chat:export
// character:list / active / create / update / switch / delete
// settings:get / update / kv:get / set / user:loadProfile / saveProfile
// avatar:save / avatar:load

import { registerChatIPC } from './chat'
import { registerCharacterIPC } from './character'
import { registerSettingsIPC } from './settings'
import { registerAvatarIPC } from './avatar'

export const registerAllIPC = (): void => {
  registerChatIPC()
  registerCharacterIPC()
  registerSettingsIPC()
  registerAvatarIPC()
}
