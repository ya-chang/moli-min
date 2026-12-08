// 2026-12-08 优化审计回归：
// 1. 流式中途退出留下的「空 assistant + sending」占位不再复活成永久打字中；
// 2. 聊天列表与后端角色列表对齐：保留已有会话、补新角色、删掉已删除角色；
// 3. 两处创建入口共用同一份人设模板，角色名一定进 prompt。

import { beforeEach, describe, expect, it } from 'vitest'
import { sanitizeLoadedMessages, type Message } from '../stores/chatStore'
import { useChatListStore } from '../stores/chatListStore'
import { buildPersona } from '../services/character'

const baseMessage: Omit<Message, 'id' | 'role' | 'content'> = {
  characterId: 'c1',
  type: 'text',
  timestamp: 1_700_000_000_000,
  status: 'sent'
}

beforeEach(() => {
  useChatListStore.setState({ sessions: [] })
})

describe('sanitizeLoadedMessages', () => {
  it('丢掉中断留下的空 assistant 占位，保留正常消息', () => {
    const list: Message[] = [
      { ...baseMessage, id: 'u1', role: 'user', content: '你好', status: 'sent' },
      { ...baseMessage, id: 'a1', role: 'assistant', content: '', status: 'sending' },
      { ...baseMessage, id: 'a2', role: 'assistant', content: '在呢', status: 'sent' }
    ]
    const cleaned = sanitizeLoadedMessages(list, 'c1')
    expect(cleaned.map((m) => m.id)).toEqual(['u1', 'a2'])
  })

  it('有内容的 assistant 即使状态是 sending 也保留（可能只是还没收到 END）', () => {
    const list: Message[] = [
      { ...baseMessage, id: 'a1', role: 'assistant', content: '说到一半', status: 'sending' }
    ]
    expect(sanitizeLoadedMessages(list, 'c1')).toHaveLength(1)
  })

  it('补齐缺失的 characterId', () => {
    const list = [
      { ...baseMessage, characterId: '', id: 'u1', role: 'user' as const, content: '嗨' }
    ]
    expect(sanitizeLoadedMessages(list, 'c9')[0].characterId).toBe('c9')
  })
})

describe('chatListStore.syncWithCharacters', () => {
  it('保留已有会话的历史摘要，补新角色、删已删除角色', () => {
    const store = useChatListStore.getState()
    store.addSession({
      id: 'keep',
      name: '保留',
      avatar: '🌸',
      lastMessage: '上次聊到一半',
      time: '21:30',
      unread: 0,
      online: true,
      pinned: false,
      avatarVersion: 0
    })
    store.addSession({
      id: 'gone',
      name: '已删除',
      avatar: '🌿',
      lastMessage: '',
      time: '',
      unread: 0,
      online: true,
      pinned: false,
      avatarVersion: 0
    })

    useChatListStore.getState().syncWithCharacters([
      { id: 'old', name: '老角色', avatar: '🌸' },
      { id: 'keep', name: '保留', avatar: '🌸' },
      { id: 'new', name: '新角色', avatar: '🌙' }
    ])

    const sessions = useChatListStore.getState().sessions
    const ids = sessions.map((s) => s.id)
    // 新角色在后端列表末尾 → 置顶
    expect(ids[0]).toBe('new')
    expect(ids).not.toContain('gone')
    const kept = sessions.find((s) => s.id === 'keep')!
    expect(kept.lastMessage).toBe('上次聊到一半')
    expect(kept.time).toBe('21:30')
  })

  it('重复同步不会产生重复会话', () => {
    const chars = [{ id: 'a', name: 'A', avatar: '🌸' }]
    useChatListStore.getState().syncWithCharacters(chars)
    useChatListStore.getState().syncWithCharacters(chars)
    expect(useChatListStore.getState().sessions).toHaveLength(1)
  })
})

describe('buildPersona', () => {
  it('角色名、性格、口头禅都进入人设，且带统一的聊天规则', () => {
    const persona = buildPersona({
      name: '小薇',
      traits: ['温柔', '体贴'],
      catchphrase: '晚安啦',
      speechStyle: '轻声细语',
      background: '住在海边',
      customPersona: '不要叫用户全名'
    })
    expect(persona).toContain('你是小薇')
    expect(persona).toContain('温柔、体贴')
    expect(persona).toContain('晚安啦')
    expect(persona).toContain('轻声细语')
    expect(persona).toContain('住在海边')
    expect(persona).toContain('不要叫用户全名')
    expect(persona).toContain('不要暴露自己是AI')
  })

  it('没有性格标签时给默认值，不留空人设', () => {
    const persona = buildPersona({ name: '阿岚', traits: [] })
    expect(persona).toContain('你是阿岚')
    expect(persona).toContain('温柔体贴')
  })
})
