// src/renderer/components/icons/Icons.tsx
// 功能性图标统一取自 lucide-static v1.88.0（图标包.zip），currentColor 描边，跟随主题。
// 由 tmp/icon-pack-backup/gen-icons.js 生成；改图标请改映射表后重跑，勿手改本文件。
// 注意：作为"数据"的头像 emoji（🌸🤖👤💬）不在此列，仍由业务层提供。

import type { JSX } from 'react'

interface IconProps {
  size?: number
  className?: string
  strokeWidth?: number
}

const svgProps = (size: number, className?: string, strokeWidth = 2) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className,
  'aria-hidden': true as const,
  focusable: 'false' as const,
})

/** 消息 / 聊天 — lucide: message-circle */
export const ChatIcon = ({ size = 22, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719" />
  </svg>
)

/** 通讯录 / 联系人 — lucide: users-round */
export const ContactsIcon = ({ size = 22, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M18 21a8 8 0 0 0-16 0" />
    <circle cx="10" cy="8" r="5" />
    <path d="M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3" />
  </svg>
)

/** 角色管理 — lucide: sparkles */
export const SparklesIcon = ({ size = 22, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" />
    <path d="M20 2v4" />
    <path d="M22 4h-4" />
    <circle cx="4" cy="20" r="2" />
  </svg>
)

/** 朋友圈 / 相机 — lucide: camera */
export const CameraIcon = ({ size = 22, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z" />
    <circle cx="12" cy="13" r="3" />
  </svg>
)

/** 设置 / 齿轮 — lucide: settings */
export const SettingsIcon = ({ size = 22, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" />
    <circle cx="12" cy="12" r="3" />
  </svg>
)

/** 插件 / 拼图 — lucide: puzzle */
export const PuzzleIcon = ({ size = 22, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z" />
  </svg>
)

/** 搜索 — lucide: search */
export const SearchIcon = ({ size = 16, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="m21 21-4.34-4.34" />
    <circle cx="11" cy="11" r="8" />
  </svg>
)

/** 图片 — lucide: image */
export const ImageIcon = ({ size = 20, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
    <circle cx="9" cy="9" r="2" />
    <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
  </svg>
)

/** 文件夹 / 文件 — lucide: folder */
export const FileIcon = ({ size = 20, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
  </svg>
)

/** 聊天记录 / 历史 — lucide: history */
export const HistoryIcon = ({ size = 20, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <path d="M3 3v5h5" />
    <path d="M12 7v5l4 2" />
  </svg>
)

/** 表情包 / 贴纸 — lucide: sticker */
export const StickerIcon = ({ size = 20, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M21 9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2z" />
    <path d="M15 3v5a1 1 0 0 0 1 1h5" />
    <path d="M8 13h.01" />
    <path d="M16 13h.01" />
    <path d="M10 16s.8 1 2 1c1.3 0 2-1 2-1" />
  </svg>
)

/** 内置表情（插到文字后面） — lucide: smile-plus */
export const EmojiIcon = ({ size = 20, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M13.267 2.08a10 10 0 1 0 8.653 8.653" />
    <path d="M15 10V9" />
    <path d="M16 5h6" />
    <path d="M16.472 15a6 6 0 0 1-8.943 0" />
    <path d="M19 2v6" />
    <path d="M9 10V9" />
  </svg>
)

/** 红包 / 转账 — lucide: gift */
export const RedPacketIcon = ({ size = 20, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M12 7v14" />
    <path d="M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8" />
    <path d="M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5" />
    <rect x="3" y="7" width="18" height="4" rx="1" />
  </svg>
)

/** 更多菜单 / 省略号 — lucide: ellipsis */
export const MoreIcon = ({ size = 18, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <circle cx="12" cy="12" r="1" />
    <circle cx="19" cy="12" r="1" />
    <circle cx="5" cy="12" r="1" />
  </svg>
)

/** 新建 / 添加 — lucide: plus */
export const PlusIcon = ({ size = 16, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M5 12h14" />
    <path d="M12 5v14" />
  </svg>
)

/** 上传 — lucide: upload */
export const UploadIcon = ({ size = 16, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M12 3v12" />
    <path d="m17 8-5-5-5 5" />
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
  </svg>
)

/** 导入文件夹 — lucide: folder-plus */
export const FolderPlusIcon = ({ size = 16, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M12 10v6" />
    <path d="M9 13h6" />
    <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
  </svg>
)

/** 刷新 / 更新 — lucide: refresh-cw */
export const RefreshIcon = ({ size = 16, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
    <path d="M21 3v5h-5" />
    <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
    <path d="M8 16H3v5" />
  </svg>
)

/** 返回 — lucide: arrow-left */
export const ArrowLeftIcon = ({ size = 15, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="m12 19-7-7 7-7" />
    <path d="M19 12H5" />
  </svg>
)

/** 展开 / 下拉 — lucide: chevron-down */
export const ChevronDownIcon = ({ size = 14, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="m6 9 6 6 6-6" />
  </svg>
)

/** 收起 / 向右 — lucide: chevron-right */
export const ChevronRightIcon = ({ size = 14, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="m9 18 6-6-6-6" />
  </svg>
)

/** 空状态：对话气泡 — lucide: message-circle */
export const EmptyChatIcon = ({ size = 56, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth ?? 1.5)}>
    <path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719" />
  </svg>
)

/** 空状态：挥手 / 你好 — lucide: hand */
export const WaveIcon = ({ size = 56, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth ?? 1.5)}>
    <path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2" />
    <path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2" />
    <path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" />
    <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
  </svg>
)

/** 空状态：未找到 — lucide: search-x */
export const NotFoundIcon = ({ size = 44, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth ?? 1.5)}>
    <path d="m13.5 8.5-5 5" />
    <path d="m8.5 8.5 5 5" />
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" />
  </svg>
)

/** 空状态：选择对象 — lucide: user-round */
export const UserPlaceholderIcon = ({ size = 48, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth ?? 1.5)}>
    <circle cx="12" cy="8" r="5" />
    <path d="M20 21a8 8 0 0 0-16 0" />
  </svg>
)

/** 警告 / 发送失败 — lucide: triangle-alert */
export const WarningIcon = ({ size = 14, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
  </svg>
)

/** 朗读这条消息 — lucide: volume-2 */
export const SpeakerIcon = ({ size = 14, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
    <path d="M16 9a5 5 0 0 1 0 6" />
    <path d="M19.364 18.364a9 9 0 0 0 0-12.728" />
  </svg>
)

/** 停止朗读 — lucide: square */
export const StopIcon = ({ size = 11, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <rect width="18" height="18" x="3" y="3" rx="2" />
  </svg>
)

/** 窗口：最小化 — lucide: minus */
export const MinimizeIcon = ({ size = 12, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M5 12h14" />
  </svg>
)

/** 窗口：最大化 — lucide: square */
export const MaximizeIcon = ({ size = 12, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <rect width="18" height="18" x="3" y="3" rx="2" />
  </svg>
)

/** 窗口 / 关闭 — lucide: x */
export const CloseIcon = ({ size = 12, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
)

/** 默认头像：用户（替代单色 emoji 占位） — lucide: circle-user-round */
export const DefaultUserIcon = ({ size = 44, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth ?? 1.75)}>
    <path d="M17.925 20.056a6 6 0 0 0-11.851.001" />
    <circle cx="12" cy="11" r="4" />
    <circle cx="12" cy="12" r="10" />
  </svg>
)

/** 默认头像：AI 角色 — lucide: bot */
export const DefaultBotIcon = ({ size = 44, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth ?? 1.75)}>
    <path d="M12 8V4H8" />
    <rect width="16" height="12" x="4" y="8" rx="2" />
    <path d="M2 14h2" />
    <path d="M20 14h2" />
    <path d="M15 13v2" />
    <path d="M9 13v2" />
  </svg>
)

/** 默认头像：群组 — lucide: users-round */
export const DefaultGroupIcon = ({ size = 44, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth ?? 1.75)}>
    <path d="M18 21a8 8 0 0 0-16 0" />
    <circle cx="10" cy="8" r="5" />
    <path d="M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3" />
  </svg>
)

/** 压缩上下文 — lucide: minimize-2 */
export const CompressIcon = ({ size = 15, className, strokeWidth }: IconProps): JSX.Element => (
  <svg {...svgProps(size, className, strokeWidth)}>
    <path d="m14 10 7-7" />
    <path d="M20 10h-6V4" />
    <path d="m3 21 7-7" />
    <path d="M4 14h6v6" />
  </svg>
)
