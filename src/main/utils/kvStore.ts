// src/main/utils/kvStore.ts
// 最小移植版主进程持久化层。
// 渲染层不直接访问文件：settings / kv / chat:history 全部经此文件读写。

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import { join } from 'path'
import { PATHS } from './dataPath'

export interface SettingsData {
  theme?: string
  fontSize?: number
  [key: string]: unknown
}

export interface HistoryMessage {
  role: string
  content: string
  [key: string]: unknown
}

const readJSON = <T>(filePath: string, fallback: T): T => {
  if (!existsSync(filePath)) return fallback
  try {
    return JSON.parse(readFileSync(filePath, 'utf-8')) as T
  } catch {
    return fallback
  }
}

const writeJSON = (filePath: string, value: unknown): void => {
  const dir = join(filePath, '..')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf-8')
}

const globalDir = (): string => {
  const dir = join(PATHS.base, 'global')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

const settingsPath = (): string => join(globalDir(), 'settings.json')
const kvPath = (): string => join(globalDir(), 'kv.json')
const safeId = (characterId: string): string => characterId.replace(/[^a-zA-Z0-9_-]/g, '_')
const historyPath = (characterId: string): string =>
  join(PATHS.base, 'messages', `${safeId(characterId)}.json`)

export const getSettings = (): SettingsData => readJSON<SettingsData>(settingsPath(), {})

export const updateSettings = (patch: SettingsData): SettingsData => {
  const merged: SettingsData = { ...getSettings(), ...patch }
  writeJSON(settingsPath(), merged)
  return merged
}

export const getKV = <T>(key: string): T | null => {
  const store = readJSON<Record<string, unknown>>(kvPath(), {})
  return key in store ? (store[key] as T) : null
}

export const setKV = (key: string, value: unknown): boolean => {
  try {
    const store = readJSON<Record<string, unknown>>(kvPath(), {})
    store[key] = value
    writeJSON(kvPath(), store)
    return true
  } catch {
    return false
  }
}

export const loadHistory = (characterId: string): HistoryMessage[] =>
  readJSON<HistoryMessage[]>(historyPath(characterId), [])

export const saveHistory = (characterId: string, messages: HistoryMessage[]): boolean => {
  try {
    writeJSON(historyPath(characterId), messages)
    return true
  } catch {
    return false
  }
}
