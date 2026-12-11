// 思考过程渲染（1.6.1）：豆包等思考模型的 reasoning_content 在气泡上方可折叠展示
// （1.7.0）设置里可关掉「显示思考过程」，关闭后气泡不再渲染思考块

import { describe, expect, it } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MessageBubble } from '../components/chat/MessageBubble'
import { useUIStore } from '../stores/uiStore'

describe('思考过程块', () => {
  it('已发出的消息：思考过程折叠，点开可见', () => {
    render(
      <MessageBubble
        id="m1"
        role="assistant"
        content="你好呀"
        time="12:00"
        status="sent"
        reasoning="先想想该说什么…"
      />
    )
    expect(screen.getByText('思考过程')).toBeTruthy()
    expect(screen.queryByText('先想想该说什么…')).toBeNull()
    fireEvent.click(screen.getByText('思考过程'))
    expect(screen.getByText('先想想该说什么…')).toBeTruthy()
  })

  it('流式输出中：默认展开并显示思考中', () => {
    render(
      <MessageBubble
        id="m2"
        role="assistant"
        content=""
        time="12:00"
        status="sending"
        reasoning="正在推理"
      />
    )
    expect(screen.getByText('正在推理')).toBeTruthy()
    expect(screen.getByText('思考中…')).toBeTruthy()
  })

  it('没有思考过程不渲染块；用户消息不渲染', () => {
    const { container: withoutReasoning } = render(
      <MessageBubble id="m3" role="assistant" content="普通回复" time="12:00" status="sent" />
    )
    expect(withoutReasoning.querySelector('.reasoning-block')).toBeNull()

    const { container: userMessage } = render(
      <MessageBubble
        id="m4"
        role="user"
        content="我说的话"
        time="12:00"
        status="sent"
        reasoning="不该出现"
      />
    )
    expect(userMessage.querySelector('.reasoning-block')).toBeNull()
  })

  it('关闭「显示思考过程」开关后不再渲染思考块，打开后恢复', () => {
    useUIStore.getState().setShowThinking(false)
    const { container: hidden } = render(
      <MessageBubble
        id="m5"
        role="assistant"
        content="你好呀"
        time="12:00"
        status="sent"
        reasoning="看不到我"
      />
    )
    expect(hidden.querySelector('.reasoning-block')).toBeNull()
    expect(screen.queryByText('思考过程')).toBeNull()

    useUIStore.getState().setShowThinking(true)
    const { container: shown } = render(
      <MessageBubble
        id="m6"
        role="assistant"
        content="你好呀"
        time="12:00"
        status="sent"
        reasoning="看得到我"
      />
    )
    expect(shown.querySelector('.reasoning-block')).not.toBeNull()
  })
})
