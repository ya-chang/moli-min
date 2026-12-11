# GitHub 仓库门面配置指南（About / Topics / Social preview / Release）

> 本页汇总仓库门面（GitHub Settings / Release）的文案与配置建议。**About / Topics / Release 文案已于 2026-12-11 通过 API 应用到仓库**；社交预览图需手动上传。

## 1. GitHub About（✅ 已应用）

**Repository description**（一句话，中英关键词）：

```
絮语 Xuyu · 本地优先的开源 AI 陪伴桌面应用 — local-first open-source AI companion desktop app, lightweight Tauri 2 client with plugin market
```

**Website**（✅ 已应用）：

```
https://xuyu.lxi.be/
```

## 2. Topics 建议清单（✅ 已应用，可按需增删）

在 `Settings → Topics` 添加（手动，或 `gh repo edit --add-topic`）：

```
tauri
ai-companion
chat
local-first
plugin-system
desktop-app
react
vite
windows
open-source
```

> 与产品四支柱（高度自定义 / 轻量化 / 本地数据 / 插件市场）和核心关键词（AI 陪伴、本地优先、开源 AI 桌面软件）对应，便于 GitHub 与搜索引擎检索。

## 3. 社交预览图（Social preview）

- 文件：[`docs/social-preview-1280x640.jpg`](./social-preview-1280x640.jpg)（1280×640，JPEG，约 156 KB）
- 内容：絮蓝 #5B6CE8 品牌渐变、产品名「絮语 Xuyu」、slogan「未若柳絮因风起」、四支柱图标卡（高度自定义 / 轻量化 / 本地数据 / 插件市场）
- **放置步骤（手动）**：仓库 `Settings → General → Social preview → Edit → Upload an image`，选中上述文件保存。要求 ≤1MB，本图满足。
- 同一张图已作为官网 OG 图发布到 `https://xuyu.lxi.be/og.jpg`（发布页 Open Graph / Twitter Card 引用）。

## 4. Release 页美化模板（✅ v1.7.0 已应用）

v1.7.0 Release（https://github.com/ya-chang/xuyu/releases/tag/v1.7.0 ）已按下述结构美化。后续版本复制骨架、替换内容即可：

````markdown
> 本地优先的开源 AI 陪伴桌面应用 · Windows x64 · 安装包 <X.Y> MB · MIT 开源

## ✨ Added
- <新增功能要点，粗体关键词 + 一句话说明>

## 🔧 Changed
- <改动要点>

## 🐛 Fixed
- <修复要点（无则省略本节）>

## ✅ 验证数据
- `tsc --noEmit` exit 0
- vitest **<n>/<n>（<m> 文件）**
- cargo test 串行 **<k> passed**
- NSIS 签名构建通过

## 📦 安装与校验
- 下载 `Xuyu-Setup-<X.Y.Z>.exe`（<X.Y> MB，NSIS，带 updater 签名）
- SHA256：`<发布脚本归档时输出的哈希>`
- 校验：`Get-FileHash Xuyu-Setup-<X.Y.Z>.exe -Algorithm SHA256`
- 双击 exe 覆盖安装即可，聊天记录与角色数据本地保留；覆盖安装 / 数据继承说明：[INSTALL_AND_DATA](https://github.com/ya-chang/xuyu/blob/main/INSTALL_AND_DATA.md)
- 官网发布页（SHA256 一键复制 / 更新日志 / 插件市场）：https://xuyu.lxi.be/

> 絮语 Xuyu —— 本地优先的开源 AI 陪伴桌面应用，也是一款开源 AI 桌面软件：数据本地化、轻量 AI 聊天 Windows 客户端，插件市场提供主题美化包与提示词能力包，支持 AI 角色扮演对话。
````

结构说明：`Release 名 = 絮语 Xuyu vX.Y.Z`（标题）→ 一行定位 → Added / Changed / Fixed 亮点分节 → ✅ 验证数据（tsc / vitest / cargo 基线）→ 📦 安装与校验（exe + SHA256 + 校验命令 + 安装说明链接）→ 结尾自然句带关键词。
