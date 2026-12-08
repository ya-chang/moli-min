// 图片入库前的守卫回归：非图片、超大图必须在读盘前就拒绝，
// 避免把十几 MB 的 base64 写进 kv.json。

import { describe, expect, it } from 'vitest'
import { AVATAR_MAX_INPUT_BYTES, fileToCompressedDataUrl } from '../lib/image'

describe('fileToCompressedDataUrl 守卫', () => {
  it('拒绝非图片文件', async () => {
    const file = new File(['hello'], 'a.txt', { type: 'text/plain' })
    await expect(fileToCompressedDataUrl(file, { size: 256 })).rejects.toThrow('请选择图片文件')
  })

  it('拒绝超过头像上限的图片', async () => {
    const big = new File([new Uint8Array(AVATAR_MAX_INPUT_BYTES + 1024)], 'big.png', { type: 'image/png' })
    await expect(fileToCompressedDataUrl(big, { size: 256, square: true })).rejects.toThrow('图片太大')
  })
})
