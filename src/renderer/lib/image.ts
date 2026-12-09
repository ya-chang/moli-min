// 头像 / 背景图统一入口：读文件 → 居中裁切 → 缩到目标尺寸 → 压缩成 JPEG dataURL。
//
// 为什么必须压缩：kv.json 是「整文件读-改-写」，头像和自定义聊天背景都塞在 kv 里。
// 一张手机原图（3~8MB）转成 base64 会把 kv.json 撑到 10MB+，
// 之后每次 kv:get（切角色要读头像、碰一碰后缀、聊天背景）都要解析整个文件。

export const AVATAR_MAX_INPUT_BYTES = 8 * 1024 * 1024
export const BACKGROUND_MAX_INPUT_BYTES = 16 * 1024 * 1024

export interface ImageOptions {
  /** 输出边长（正方形裁切）或最长边（背景） */
  size: number
  /** 输出质量 0~1 */
  quality?: number
  /** true：居中正方形裁切；false：按最长边等比缩放 */
  square?: boolean
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (event) => {
      const result = event.target?.result
      if (typeof result === 'string' && result) resolve(result)
      else reject(new Error('读取图片失败'))
    }
    reader.onerror = () => reject(reader.error ?? new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('图片解码失败'))
    image.src = src
  })
}

/**
 * 把用户选的图片压成可直接入库的 dataURL。
 * 抛错由调用方展示，不要静默吞掉——用户需要知道「这张图为什么没上去」。
 */
export async function fileToCompressedDataUrl(file: File, options: ImageOptions): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('请选择图片文件')
  }
  const limit = options.square ? AVATAR_MAX_INPUT_BYTES : BACKGROUND_MAX_INPUT_BYTES
  if (file.size > limit) {
    throw new Error(`图片太大（${(file.size / 1024 / 1024).toFixed(1)}MB），请换一张小于 ${limit / 1024 / 1024}MB 的`)
  }

  const raw = await readAsDataUrl(file)
  // GIF 动图直接保留原样，压缩会丢帧
  if (file.type === 'image/gif') return raw

  const image = await loadImage(raw)
  const square = options.square !== false
  const size = Math.max(16, Math.round(options.size))
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) return raw

  if (square) {
    canvas.width = size
    canvas.height = size
    const side = Math.min(image.width, image.height)
    const sx = (image.width - side) / 2
    const sy = (image.height - side) / 2
    context.drawImage(image, sx, sy, side, side, 0, 0, size, size)
  } else {
    const scale = Math.min(1, size / Math.max(image.width, image.height))
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
  }

  return canvas.toDataURL('image/jpeg', options.quality ?? 0.86)
}
