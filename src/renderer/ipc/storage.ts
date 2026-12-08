// src/renderer/ipc/storage.ts
// 统一 IPC 存储封装：数据只经主进程 kv:get / kv:set 通道读写。
// 同步读取使用内存缓存（不再直读 localStorage / 文件）。

const cache = new Map<string, unknown>()

type ElectronAPI = {
  invoke?: (channel: string, ...args: unknown[]) => Promise<unknown>
}

const getApi = (): ElectronAPI | null => {
  try {
    return (window as Window & { electronAPI?: ElectronAPI }).electronAPI ?? null
  } catch {
    return null
  }
}

export async function kvGet<T = unknown>(key: string): Promise<T | null> {
  try {
    const api = getApi()
    if (!api?.invoke) return null
    const result = await api.invoke('kv:get', key)
    cache.set(key, result)
    return (result as T) ?? null
  } catch {
    return null
  }
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  try {
    cache.set(key, value)
    const api = getApi()
    if (!api?.invoke) return
    await api.invoke('kv:set', key, value)
  } catch {
    // 静默失败：主进程不可用时保留内存缓存
  }
}

/**
 * 删除一个键：后端 kv_set 收到 null 会真正删掉这个键（原先只清内存缓存，
 * kv.json 里永远留脏数据，键还会被 kvGet 读到旧值）。
 */
export async function kvDelete(key: string): Promise<void> {
  cache.delete(key)
  await kvSet(key, null)
}

/** Zustand 初始化时的同步读取：返回已缓存值 */
export function kvGetSync<T = unknown>(key: string): T | null {
  return cache.has(key) ? (cache.get(key) as T) : null
}

export function kvSetSync(key: string, value: unknown): void {
  if (value === null || value === undefined) {
    cache.delete(key)
    void kvSet(key, null)
    return
  }
  cache.set(key, value)
  void kvSet(key, value)
}

export function kvDeleteSync(key: string): void {
  cache.delete(key)
  void kvDelete(key)
}
