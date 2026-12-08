// src/renderer/lib/promptAssembly.ts
// 拼 prompt 的唯一入口：角色 persona → 该角色启用的提示词包（按 order / 数组顺序）→ 基础规则。
// 基础规则永远最后附加，且只从原 persona 里搬移，不允许插件覆盖或删改。

import { renderPromptVars, type PromptVarContext } from './promptVars'

export const BASE_RULES_HEADING = '## 基础规则'

export interface PromptPackLike {
  id?: string
  name: string
  rules: string
  order?: number
}

export interface AssembledPersona {
  text: string
  /** 实际参与的包 id，按生效顺序排列；测试与调试用。 */
  appliedPackIds: string[]
}

/** 把 persona 拆成「正文」与「基础规则」两段；没有基础规则时 baseRules 为空。 */
export function splitBaseRules(persona: string): { body: string; baseRules: string } {
  const index = persona.indexOf(BASE_RULES_HEADING)
  if (index < 0) return { body: persona.trimEnd(), baseRules: '' }
  return {
    body: persona.slice(0, index).trimEnd(),
    baseRules: persona.slice(index).trimEnd()
  }
}

function sortPacks(packs: PromptPackLike[]): PromptPackLike[] {
  // 稳定排序：order 相同保持调用方（角色配置数组）里的先后
  return packs
    .map((pack, index) => ({ pack, index }))
    .sort((a, b) => {
      const orderA = Number.isFinite(a.pack.order) ? Number(a.pack.order) : 0
      const orderB = Number.isFinite(b.pack.order) ? Number(b.pack.order) : 0
      return orderA - orderB || a.index - b.index
    })
    .map((item) => item.pack)
}

export function assemblePersona(
  persona: string,
  packs: PromptPackLike[] = [],
  context: PromptVarContext = {}
): AssembledPersona {
  const { body, baseRules } = splitBaseRules(persona || '')
  const usable = sortPacks(packs.filter((pack) => pack && pack.name && (pack.rules || '').trim()))
  const sections: string[] = []
  const head = renderPromptVars(body, context).trim()
  if (head) sections.push(head)
  for (const pack of usable) {
    sections.push(`## ${pack.name}\n${renderPromptVars(pack.rules, context).trim()}`)
  }
  if (baseRules) sections.push(baseRules)
  return {
    text: sections.join('\n\n'),
    appliedPackIds: usable.map((pack) => pack.id || '').filter(Boolean)
  }
}
