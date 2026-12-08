// src/renderer/anim/timers.ts
// 带代次编号的 setTimeout：切视图 epoch++ 后旧计时器回调自动失效。
// 源码依据：p29/删除的四种手法/index.html:612-623(my=epoch 守卫)、779-816(undoTick 守卫)

export interface GenTimer {
  /** 当前代次 */
  gen: () => number
  /** 切视图：递增代次并清空全部计时器 */
  reset: () => number
  /** 排定回调；回调执行前校验代次，跨代自动丢弃 */
  after: (fn: () => void, ms: number) => number
  /** 清空全部计时器（不改变代次，用于组件卸载） */
  clear: () => void
  /** 取回当前计时器数量（便于断言） */
  size: () => number
}

export function createGenTimer(): GenTimer {
  let generation = 0
  const ids = new Set<number>()

  const clear = (): void => {
    ids.forEach((id) => window.clearTimeout(id))
    ids.clear()
  }

  return {
    gen: () => generation,
    reset: () => {
      generation += 1
      clear()
      return generation
    },
    after: (fn: () => void, ms: number): number => {
      const mine = generation
      const id = window.setTimeout(() => {
        ids.delete(id)
        if (mine !== generation) return
        fn()
      }, ms)
      ids.add(id)
      return id
    },
    clear,
    size: () => ids.size
  }
}
