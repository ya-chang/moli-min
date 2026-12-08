# 提示词：moli-min 1.1.0 插件系统（壳 + 插件市场）

> 直接整段复制发给新对话即可开工。项目实际路径见下。

---

你要在 `C:\Users\admin\Desktop\moli\moli-min`（Windows）上开发一个功能版本 **1.1.0**：给这个「AI 恋人桌面端」加一套**插件系统**（主题包 + 提示词包）、把模型服务商表外置、支持提示词变量，并新增一个**插件中心页**（侧边栏入口）。

产品定位是「毛胚房 / 壳」：不登录、不联网托管、不带 Key。用户自己接 API、自己写提示词、自己装插件，数据全在本机。所以：**不要引入账号体系、云同步、任何服务端**。

## 一、工程速览

- 栈：Tauri 2 + React 18 + TypeScript + Vite + zustand；后端 Rust。
- 前端 `src/renderer/`，共享常量 `src/shared/constants.ts`，后端 `src-tauri/src/`。
- 数据目录 `%APPDATA%\com.moli.min\`：`global/kv.json`、`settings.json`、`characters/<id>/config.yaml`、`avatars/`、`messages/<id>.json`、`memory/`、`emotions/`。
- 命令：`npm run typecheck`、`npx vitest run`、`npm run build:renderer`（**没有** `npm run build`）。
- 后端测试必须串行：`cargo test -- --test-threads=1`；cargo 不在 PATH，用 `C:\Users\admin\.cargo\bin\cargo.exe`；`$env:CARGO_TARGET_DIR='D:\moli-cargo-target'`；前台跑会超时，用后台任务 + 日志文件。
- 当前基线：cargo 90 passed、vitest 82/82（17 文件）、typecheck 0。**不要降低这个数字**，新功能要带测试。
- 打包：`pwsh -NoProfile -File scripts/build-release.ps1`（自动归档到 `C:\Users\admin\Desktop\Moli安装包`、刷新 latest.json、清构建缓存）。版本用 `node scripts/bump-version.js src-tauri/tauri.conf.json package.json 1.1.0`（三处版本源：package.json / tauri.conf.json / Cargo.toml）。
- **每次构建完必须清构建缓存**（用户硬性要求），脚本已内置；手动清用 `pwsh -NoProfile -File scripts/clean-target.ps1 -Target 'D:\moli-cargo-target'`。
- 硬约束：不递归删目录、不用通配符删除、不动 `knowledge` 与 `data/` 目录。

开工前请先读这几个文件建立上下文（不要只看测试绿灯就动手）：

`AUDIT-2026-12-08-round3.md`、`CHANGELOG.md`（顶部）、`src/shared/constants.ts`、`src-tauri/src/store/character_store.rs`、`src-tauri/src/store/json_store.rs`、`src/renderer/components/layout/SideNav.tsx`、`src/renderer/components/layout/AppLayout.tsx`、`src/renderer/styles/global.css`、`src/renderer/components/chat/MessageBubble.css`、`src/renderer/components/contacts/ContactDetail.tsx`、`src/renderer/services/character.ts`、`src-tauri/tauri.conf.json`。

## 二、相关现状（避免重复实现）

- 服务商是硬编码：`src/shared/constants.ts` 的 `PROVIDERS`（20 家 + `custom`），字段 `name / baseUrl / defaultModel / models`。
- 主题是 CSS 变量 + `data-theme` 属性（`default` 无属性，`dark` / `pink` 有），定义在 `styles/global.css`；设置面板的 `applyTheme` 里按这个规则落地。
- 字号由设置覆盖 `--font-size-base`。
- 角色配置是 `characters/<id>/config.yaml`，结构体 `CharacterConfig`（`src-tauri/src/store/character_store.rs`，`serde(rename_all="camelCase")`，带 `#[serde(flatten)] extra` 保留未知字段）；`character:update` 已支持任意字段合并。
- 人设由 `services/character.ts` 的 `buildPersona()` 拼出（含 5 条基础规则）。
- 消息气泡：`components/chat/MessageBubble.css` 用 `--bubble-self` / `--bubble-other` 背景色 + `border-radius`。
- 侧边栏：`components/layout/SideNav.tsx`，宽度常量 `SIDE_NAV_WIDTH = 54`；主区域渲染在 `AppLayout.tsx`。
- CSP 在 `src-tauri/tauri.conf.json` 的 `security.csp`，当前 `font-src 'self' data:`，`img-src` 已含 `asset:`。
- 角色详情 `components/contacts/ContactDetail.tsx` 已支持编辑名字 / provider / model / apiKey / baseUrl / traits / catchphrase / persona。

## 三、需求（五块）

### 1. 服务商表外置

新增 `src/renderer/data/providers.json`，把 20 家迁过去，补两个字段：`auth`（`bearer` / `x-api-key` / `query`）、`compat`（是否 OpenAI 兼容，先全填 true）。

`constants.ts` 的 `PROVIDERS` 改为从该 JSON 载入并保持原有导出与类型，创建角色页和角色详情页**不改调用方式**。

设置面板加「更新服务商列表」：从一个可配置 URL 拉 JSON，合并进本地覆盖（存 `provider-overrides.json`）。拉取失败要给出可读提示，不能静默。

**不要把服务商做成插件**：一个 provider 插件就能把用户的 API Key 指向恶意服务器，这个口子不开。

### 2. 主题包（美化插件）

`theme.json` 能力范围：

- `colors`：16 个白名单颜色键（`primary-color`、`primary-hover`、`bg-primary`、`bg-secondary`、`bg-hover`、`bg-nav`、`bg-nav-hover`、`bg-nav-active`、`text-primary`、`text-secondary`、`text-link`、`border-color`、`bubble-self`、`bubble-other`、`unread-badge`、`typing-color`）。
- `metrics`：只允许 `message-gap`、`bubble-radius`、`bubble-padding` 三个，值为「数字 + px」。
- `background.chat`：包内相对路径图片。
- `bubble.self` / `bubble.other`：`{ image, slice, width }`，九宫格。
- `font`：`{ family, file }`，包内 `.woff2` ≤ 3 MB，需动态注入 `@font-face`。

**主题包单选**：同一时间只有一个主题生效，启用 B 自动停用 A；内置 3 套（default / dark / pink）也算候选，与插件包在同一列表里单选。

主题包**不覆盖**用户设置的字号。首屏必须在渲染前应用主题，避免默认主题闪一下再变。

实现方式：只接受数据值，不接受 CSS 文本；落地为 `document.documentElement.style.setProperty` 的变量覆盖（切主题时整体清除再写），气泡图用 `border-image` 九宫格。

### 3. 全局气泡图（用户自传）

设置面板加「聊天气泡」：上传一张九宫格 PNG + 调 `slice` + 实时预览。全局一套，不做按角色覆盖。

优先级：**用户自传 > 主题包自带 > 内置纯色**。纯色是默认分支，不传图的用户视觉上必须零变化。提供「改用主题自带」选项以撤销自传。

图片存 `<数据目录>/assets/bubble.png`（覆盖式只留一张），**不要写进 kv、不要存 base64**。

### 4. 提示词包（能力包，只对单个角色生效）

`prompt.json`：`{ name, rules, order }`，`order` 越大越靠后。

`CharacterConfig` 新增 `prompt_packs: Vec<String>`（YAML 里是 `promptPacks`），按顺序生效。

拼 prompt 顺序固定：**角色 persona → 该角色启用的包（按 order / 数组顺序）→ 基础规则**。基础规则永远最后附加，不可被插件覆盖。

角色详情页新增「人格补丁」区块：列出已启用的包、增删、开关、顺序调整。用户自己写的规则也存成一个**本地包**（`author: local`），能一键导出 `.moli-plugin` 分享；导入的包也能改成自己的。**同一套数据结构、同一套 UI**。

多个提示词包之间可以共存（不同于主题包的单选）。

卸载提示词包时，若有角色仍在引用，**拦下并列出角色名**，要求先取消启用；不要静默改坏配置。

### 5. 插件中心页（侧边栏新增入口）

侧边栏加一个「插件」图标（放在设置之上），点击后主区域渲染 `PluginCenter` 页面（占满 `ChatWindow` 的位置，类似 `ContactDetail` 的布局）。

页面两个页签：

- **已安装**：卡片列表，每项显示名称、类型（美化 / 能力）、作者、版本、描述，带**启用开关**、卸载按钮、「有新版本」标记。
- **市场**：读 `registry.json`（URL 可配置，默认指向本仓库 raw 地址），展示可安装的插件，带安装按钮。

安装三种方式：拖入 `.moli-plugin` 到页面、选择本地文件、粘贴 URL。

主题包的启用开关走单选逻辑（开一个关其他）；提示词包的开关在插件中心里只表示「已安装且可用于选择」，实际是否对某角色生效在角色详情里控制——**这个区别要在 UI 文案上说清楚**，否则用户会以为打开就全角色生效。

## 四、契约与目录

`plugin.json`：

```json
{ "id":"com.you.sakura", "name":"樱花气泡", "version":"1.0.0",
  "type":"theme", "minAppVersion":"1.1.0", "author":"", "homepage":"",
  "entry": { "theme":"theme.json" }, "permissions": [] }
```

`type` 只接受 `theme` / `prompt`，其余拒装。`minAppVersion` 高于当前版本时提示不兼容并拒绝。

插件目录：

```
<数据目录>/plugins/<plugin-id>/
    plugin.json
    theme.json | prompt.json
    assets/*
<数据目录>/plugins/state.json      # { "<id>": true }
<数据目录>/assets/bubble.png       # 用户自传气泡图
```

新增 Rust 模块 `src-tauri/src/plugin/`（`mod.rs` / `theme.rs` / `prompt_pack.rs`），负责解析、校验、安装、卸载、启停状态。只加一个 `zip` crate 依赖。

新增前端：`stores/pluginStore.ts`、`components/plugins/PluginCenter.tsx`、`PluginInstallDialog.tsx`、`lib/promptVars.ts`（`{{char}}` / `{{user}}` / `{{time}}` 替换）、`lib/pluginTheme.ts`（变量落地 + `@font-face` + 气泡九宫格）。

## 五、安全规则（必须写进代码，不能只写文档）

1. 主题只接受数据值；`position`、`z-index`、`transform`、`url(javascript:)` 一律拒绝。
2. 单图 ≤ 2 MB、字体 ≤ 3 MB、只允许 png/jpg/webp/woff2；路径必须是包内相对路径（拒绝绝对路径与 `..`）。
3. zip 解压防 zip-slip；安装失败要回滚，不留半装目录。
4. 安装前校验 `plugin.json` 完整性；缺字段、类型未知、版本不兼容都必须在安装阶段报错。
5. 卸载时检查引用（提示词包被角色引用 → 拦下；主题包正在生效 → 先切回 default）。

`tauri.conf.json`：`assetProtocol` 开且 scope 指向插件目录与 `assets/`；CSP 的 `font-src` 补 `asset:`。

## 六、明确不做

QQ / 微信登录、脚本插件（任意 JS 执行）、插件服务器与审核评分、按角色的气泡图覆盖、布局密度（侧栏宽度 / 头像尺寸）、群聊、朋友圈、语音。这些都不在本次范围，不要顺手做。

## 七、顺序与验收

| | 内容 |
| --- | --- |
| D1 | providers.json 外置 + 提示词变量 + 主题白名单定稿 |
| D2–D3 | 插件运行时（zip / manifest / 校验 / state / 卸载引用检查）+ 后端测试 |
| D3–D4 | 主题落地（颜色 / 间距 / 背景 / 气泡九宫格 / 字体 / 首屏无闪烁） |
| D5 | 侧边栏入口 + 插件中心页（已安装 / 市场）+ 三种安装方式 |
| D6 | 提示词包 + 单角色开关 + 导出 `.moli-plugin` |
| D7 | 全量回归、打包 1.1.0 |

验收标准：

- 不装任何插件时，界面与 1.0.9 完全一致（像素级不回归）。
- 装一个主题包 → 颜色/间距/气泡图/字体全部生效，重启后仍然生效。
- 主题包单选：启用第二个，第一个自动停用。
- 用户自传气泡图能覆盖主题包图标，也能撤销回主题自带。
- 提示词包只影响被启用的那个角色，其他角色 prompt 不变。
- 卸载被引用的提示词包会被拦下并列出角色名。
- 恶意包（`../` 路径、超大图、`position:fixed` 主题、未知 type）全部拒装且有可读错误。
- cargo / vitest / typecheck / build 全部通过，且测试数不低于 90 / 82。
- 打包产物归档、缓存已清。

## 八、工作方式

- 每条改动都要能指到具体代码分支，别靠测试绿灯推断正确性。
- 新功能配测试：至少覆盖「白名单拒绝」「zip-slip 拒绝」「主题单选」「提示词包只影响单角色」「未装插件时 UI 不回归」。
- 提交信息用中文或英文均可，但要说明改了什么、为什么。
- 打包完成后**停在这里**，发布（上传 GitHub Release、刷新 latest.json）等用户明确指令。
