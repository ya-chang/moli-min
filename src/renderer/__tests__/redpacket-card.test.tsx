// 红包卡片显示口径（用户确认）：未拆时完全不显示金额（不打码），拆开才显示。

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import type { RedPacketMeta } from '@shared/types'
import { RedPacket } from '../components/chat/RedPacket'

const invoke = vi.fn()
beforeEach(() => {
  invoke.mockReset()
  invoke.mockResolvedValue(null)
  window.electronAPI = {
    invoke, send: vi.fn(), on: vi.fn(), off: vi.fn(),
    minimize: vi.fn(), maximize: vi.fn(), close: vi.fn()
  } as never
})
afterEach(() => {
  vi.useRealTimers()
})

function meta(opened: boolean): RedPacketMeta {
  return { kind: 'normal', amount: 6.6, message: '恭喜发财', opened } as unknown as RedPacketMeta
}

describe('红包金额显示口径', () => {
  it('未拆不显示任何金额（不打码，只有点击拆开）', () => {
    const { container } = render(<RedPacket meta={meta(false)} isUser={false} onMetaChange={() => {}} />)
    expect(screen.getByText('点击拆开')).toBeTruthy()
    expect(container.textContent).not.toContain('¥')
    expect(container.textContent).not.toContain('6.60')
  })

  it('拆开后显示金额', () => {
    render(<RedPacket meta={meta(true)} isUser={false} onMetaChange={() => {}} />)
    expect(screen.getByText('¥6.60')).toBeTruthy()
  })

  it('点击拆包动画结束后回调 opened', () => {
    vi.useFakeTimers()
    const onMetaChange = vi.fn()
    render(<RedPacket meta={meta(false)} isUser={false} onMetaChange={onMetaChange} />)
    fireEvent.click(screen.getByRole('button'))
    act(() => {
      vi.advanceTimersByTime(420)
    })
    expect(onMetaChange).toHaveBeenCalledWith({ opened: true })
  })
})
