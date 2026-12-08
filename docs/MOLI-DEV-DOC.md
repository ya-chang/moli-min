# Moli Min 现阶段开发文档

> 版本：1.0.4（2026-12-08）
> 适用对象：接手本项目的开发者、需要理解设计决策与踩坑记录的协作者
> 资料来源：moli 分组历史会话、`.workbuddy/memory/2026-12-07.md`、完整 transcript、本机实测

---

## 1. 项目定位与技术栈

Moli Min 是上游 `moli-upstream`（Electron 33 + React 19 的 AI 聊天客户端 v1.7.0）的**轻量化最小移植版**：保留 Fluent 风格聊天界面与完整对话链路，把 Electron 运行时壳换成 Tauri 2，只做 UI + 对话系统，其余 15 个系统以空桩保留接口位置（1.0.2 起为 14 个，见 §8）。

| 层 | 技术 | 说明 |
| --- | --- | --- |
| 桌面壳 | Tauri 2（Rust + WebView2） | 替代 Electron；无边框窗口 `decorations:false`，靠 `data-tauri-drag-region` 拖动 |
| 后端 | Rust（stable-x86_64-pc-windows-gnu） | 本机无 MSVC，用 llvm-mingw ucrt 工具链；工具链 738MB 随仓库忽略 |
| 前端 | React 19 + Zustand 5 + 纯 CSS | 不引入组件库；图标为 lucide SVG 提取（`Icons.tsx`，零新增 npm 依赖） |
| 数据 | 本地 JSON / YAML，无数据库 | 上游 AGENTS.md 声称 SQLite 实为虚构；moli-min 实测无 DB |
| 测试 | vitest 3 + jsdom + @testing-library/react；cargo test | 详见 §11 |
| 构建 | Vite 6（renderer）+ tauri CLI（bundle） | NSIS 中文安装包 + updater 签名 |

**关键边界**：memory / emotion 两个系统已填实（真实算法实现）；knowledge 桩与 `data/` 数据结构是用户定的待定区，禁止改动。

---

## 2. 仓库与版本演进

| 阶段 | 版本 | 关键事件 |
| --- | --- | --- |
| 上游审计 | moli-upstream v1.7.0 | 克隆只读基线；204 文件 / 32,709 行；实测发现存储是 JSON 非 SQLite |
| 最小移植 | — | renderer 110 文件搬入；主进程保留 engine + stubs；15 系统空桩；IPC 白名单 10 通道 |
| 裁剪审计 | — | 补 character:switch/delete、avatar、userProfile、chat:export；删 60 个死代码文件；通道精简为 18 |
| Electron→Tauri 换壳 | — | 新增 `src-tauri/`，24 个 command、3 事件、engine 四模块；仅加 `ipc-bridge.ts` 一行 |
| 流式乱序修复 | — | END 事件保证最后、残留先 flush；3 条回归测试 |
| 工具链自包含 | — | llvm-mingw 移入 `.cargo/toolchain/`，三个干净 target 目录验证零外部依赖 |
| 轻量化验收 + 打包 | 0.1.0 | P0 基线对比（Tauri 28.3MiB vs Electron 180MiB）；NSIS 汉化；茉莉图标 |
| 图标全量 lucide | 0.1.1 | 18 图标替换，零新增依赖 |
| 6 bug 修复 + 角色选择页 | 0.1.2 | 记忆时钟单调、共情 hint 接线、豆包三态机落盘等；角色管理独立页 |
| 1.0 上线测试套件 | 1.0.0 | 70 项 Rust + 27 项 vitest + CI 串行；LICENSE / CHANGELOG / ACCEPTANCE / TEST_REPORT |
| 中转站 + 推送 GitHub | 1.0.1 | PROVIDERS 6→20 家 + 自定义中转站；仓库 `ya-chang/moli-min` public；Release v1.0.1 |
| 收尾四项 | 1.0.2 | ①输入框绿线与交互修复 ②覆盖安装数据继承查证 ③删除 vision/proactive ④本文档整合上传 |
| 独立审计修复 | 1.0.3 | ①修复 2 个 P1 跨角色数据流缺陷 ②修复 4 个 P2（焦点环 / 报告结论 / 更新端点 / 空 catch）③签名打包与 latest.json |
| **当前：更新确认弹窗** | **1.0.4** | 启动只检查不安装；弹窗显示新版本与说明，用户点「立即更新」才下载安装重启 |

**仓库**：https://github.com/ya-chang/moli-min （main 分支，本机 git credential manager 的 PAT 可 push；GitHub MCP token 无建仓权限）。

---

## 3. 模块全景表：14 个系统桩现状（1.0.2）

`src-tauri/src/engine/stubs.rs` 的 `Stubs` 聚合结构持有各系统，每个 impl 上方保留"此处后续由重写版 X 系统替换"注释，ChatEngine 的调用行保留（这是项目约定）。

| # | 系统 | 状态 | 说明 |
| --- | --- | --- | --- |
| 1 | memory | **已填实** | `engine/memory/mod.rs` 55KB；NMAFC 三层衰减 + 两级存储 + 倒排索引 + 256 维向量 |
| 2 | learning | 空桩 | trait 默认返回 `EmotionalState::default()` |
| 3 | emotion | **已填实** | `engine/emotion/mod.rs` + recognizer.rs + tests.rs；11 维 FSM + 豆包三态机 |
| 4 | knowledge | 空桩（**待定区**） | 用户明确不改；772 行上游逻辑未移植 |
| 5 | filter | 空桩 | `quality::check()` 单独生效，桩 `filter()` 返回原文 |
| 6 | music | 空桩 | 上游 1773 行未移植 |
| 7 | awareness | 空桩 | `build_prompt()` 返回空 |
| 8 | tts | 空桩 | `synthesize()` 空操作 |
| 9 | plugins | 空桩 | 上游 Node vm 沙箱，Tauri 换壳阻塞项 |
| 10 | emojis | 空桩 | 前端有频率设置 UI，后端返回 None |
| ~~11~~ | ~~proactive~~ | **1.0.2 移除** | trait/struct/impl/聚合字段/tick 调用行全部删除 |
| 11 | social | 空桩 | pat 意图时 `observe()` |
| 12 | backup | 空桩 | `snapshot()` 空操作 |
| 13 | store | 空桩 | `get/set` 空实现 |
| 14 | notification | 空桩 | `dispatch()` 空操作 |

> vision 从来不是 15 桩之一，它是 ChatEngine 内联的 `has_images` 分支；1.0.2 一并移除。`system_names()` 从 15 变 14。

### 前端 UI 移植清单

| 已移植（8 类） | 未移植（6 块，空桩无 UI） |
| --- | --- |
| 聊天窗口 ChatWindow / 输入区 InputArea / 气泡 MessageBubble | 音乐（MusicPage / Player / Lyrics / Comments） |
| 聊天列表 ChatList / ChatItem / 搜索 SearchBar | 插件（PluginPage / Card / Config / Scope） |
| 联系人 ContactList / ContactDetail | 表情（EmojiPanel / Uploader / Message） |
| 角色管理 CharacterSelector（本版新增可用页） | TTS（VoicePanel / VoiceMessage） |
| 布局 SideNav / TitleBar / AppLayout | 通知中心（NotificationCenter） |
| 设置面板 SettingsPanel | 朋友圈（占位视图） |
| 图标 Icons.tsx（18 导出） | — |
| 错误边界 ErrorBoundary | — |

---

## 4. 对话引擎完整链路

`src-tauri/src/engine/chat_engine.rs` 的 `send_stream()` 顺序（1.0.2 起 14 桩调用行保留）：

```
1. 规则分析      intent::pat_target() → 拍一拍直接回复（不走模型）
2. 情感桩        stubs.emotion.process_message() —— 真实现，LISTEN→LABEL→SUPPORT
3. 记忆桩        stubs.memory.get_context() —— 真实现，相关记忆+摘要+recent
4. 人设强化      persona_prompt + 共情 hint（get_response_hint 已接进 system prompt）
5. system prompt 组装  角色 traits / catchphrase / 用户名 / 记忆上下文
6. 采样          sampling::SamplingParams（temperature / top_p 等）
7. 模型调用      router::ChatRequest → reqwest 流式 SSE
8. 质检          quality::check()（只打印日志，不拦截）
9. 分片 + Humanizer  splitter::split() → humanizer 节奏化（3% emoji 替换）
10. 禁词桩        stubs.filter.filter()（空桩，返回原文）
11. 返回          deliver_stream() 逐片 emit chat:chunk，最后 emit END
```

**SSE 流式与 END 顺序**（P0 修复点）：`deliver_stream(rx, emit_id, emit, with_delay)` 内先冲刷残留 buffer，再 emit `is_last=true` 的 END 事件。三种分支实测：MODEL 未变内容正确、MODEL 变不重复、PAT 多片保序（`A。B。C。`）。前端 `ipc-bridge` 监听 `chat:chunk`，按 `chunkId` 聚合，`replace=true` 时替换累积文本。

**模型调用**：`router.rs::endpoint()` 只要显式填了 `baseUrl` 就直连（本地网关免密场景），key 缺省空串；provider/model 从 `models.yaml` 的 20 家默认值取。

---

## 5. 记忆系统机制（engine/memory/mod.rs）

NMAFC（Neuromodulated Adaptive Memory Framework）三层 + 两级存储：

| 机制 | 实现 |
| --- | --- |
| 三层衰减 | CoreAnchor（核心锚点，不衰减）/ ActiveContext（活跃上下文）/ EphemeralState（短暂状态），按 dt 与重要度衰减 |
| LTP 强化 | 反复提及的条目提升权重，时间戳用消息 id 保证单调 |
| REM 巩固 | `current_turn() % 10 == 0` 时把活跃项巩固到核心层 |
| 梦境整理 | 按 interval 触发，去噪 + 合并相似条目 |
| 两级存储 | `memory/<id>/` 下 core.json + session.json，按角色隔离 |
| 倒排索引 | 主题 → 消息 id 列表，加速相关记忆检索 |
| 256 维向量 | bigram hash 向量做语义去重，余弦相似度阈值判定 |
| token 预算 | 600 token 上限，recent + 摘要 + relevant 按预算裁剪（relevant 命中永不裁，单条截 120 字符） |

**踩坑**：`current_turn()` 曾用 `raw.len()/2`，环形缓冲轮转后长度锁 250~500，第 500 条时 turn 骤降到 188，衰减/LTP/梦境时钟全部冻结。已改为 `raw.last().id`（单调）。

---

## 6. 情感系统（engine/emotion/）

| 层 | 文件 | 机制 |
| --- | --- | --- |
| 11 维 FSM | `emotion/mod.rs` | happiness / sadness / anger / anxiety / affection / intimacy / trust / energy / miss_level / patience / current_mood；默认值上游对齐（happy70/sadness10/...） |
| 本地识别 | `recognizer.rs` | 情感词典打分，替代 learning 空桩 |
| 豆包三态机 | `recognizer.rs` | LISTEN → LABEL → SUPPORT，生成 `get_response_hint()` 共情话术，已接进 system prompt |
| 落盘 | `emotions/<id>.json` | doubao 状态 + response_hint 双向持久化；原子写（临时文件 + rename） |

**踩坑**：三态机字段最初未进 `EmotionFile`，每轮 `chat_send` 新建引擎都从 LISTEN 重启，跨轮衰减与 confirmed 全是假跨轮。已补齐 `load/save` 双向接通，旧 JSON 靠 serde default 兼容。

---

## 7. IPC 通道映射

- **18 个通道**（`src/shared/ipc-channels.ts`）：chat:send/chunk/history/export、character:list/active/create/switch/update/delete、settings:get/update、user:loadProfile/saveProfile、avatar:load/save、kv:get/set。
- **24 个 tauri command**（`src-tauri/src/commands/`，`#[tauri::command]` 计数）。
- **映射规则**（`src/renderer/ipc-bridge.ts`）：Electron 风格 `channel.replace(/[:-]/g, '_')` → Rust command 名（`chat:send` → `chat_send`）；事件通道保留原名；`ARG_NAMES` 表保证实参名与 Rust 形参一致；单 `params: Value` 形参直接透传对象不二次包裹。
- **窗口控制**：`getCurrentWindow().minimize()/toggleMaximize()/close()`，需在 `capabilities/default.json` 显式授权 `core:window:allow-minimize/allow-toggle-maximize/allow-close/allow-start-dragging`。

---

## 8. 数据存储布局与覆盖安装 / 数据继承结论

| 路径 | 内容 |
| --- | --- |
| `C:\Users\admin\AppData\Roaming\com.moli.min\` | 应用数据（identifier com.moli.min）：`global/`、`characters/`、`messages/`、`memory/`、`emotions/` |
| `C:\Users\admin\AppData\Local\Moli Min\` | 程序文件：exe / uninstall.exe / WebView2Loader.dll |

**实测结论**（详见仓库 `INSTALL_AND_DATA.md`）：
1. 直接双击新安装包覆盖安装——**可以**，无需先卸载；`/S` 静默覆盖 2.2s 退出码 0。
2. 覆盖安装后 Roaming 数据 SHA-256 **零变化**；NSIS 模板里 `$UpdateMode=1` 时即使勾选删数据也不删。
3. 卸载时不勾选"删除应用数据"——Roaming 数据**原样保留**（该复选框确实存在于 `SimpChinese.nsh` 的 `deleteAppData` 文案）。
4. 两个 installMode 别混淆：`plugins.updater.windows.installMode=passive`（自动更新的静默安装）vs `bundle.windows.nsis.installMode`（安装范围 perUser/perMachine/both，当前默认 perUser）。当前配置正确，未改动。
5. 自动更新端点已从本机回环改为 `https://raw.githubusercontent.com/ya-chang/moli-min/main/latest.json`（1.0.3 起），`dangerousInsecureTransportProtocol` 已删除；`latest.json` 推送到 `main` 且 Release asset 上传后端点可达。

---

## 9. 测试体系

| 套件 | 数量（1.0.4） | 位置 |
| --- | --- | --- |
| Rust lib 单测 | 42 | engine/chat_engine.rs、emotion/tests.rs、memory/mod.rs、engine/router.rs、commands/chat.rs |
| Rust 契约测试 | 28 | `src-tauri/tests/`：commands_contract 12 + engine_contract 12 + concurrency_contract 4 |
| vitest 前端 | 35 | `src/renderer/__tests__/`：ipc-bridge 9 + components-chat 16 + components-character 5 + stores 5 |
| 合计 | 105 | — |

**必须串行跑 Rust 测试**：`cargo test -- --test-threads=1`。原因：契约测试共享全局临时目录 `paths::base()`，并行会互相污染（list count 3≠2、KV 串值，每次失败用例随机）。CI 已改为串行。

**环境坑**：`CARGO_TARGET_DIR=D:/moli-cargo-target`（C 盘被 12G target 撑满过，导致所有工具无法写临时文件）；bash 会话不继承新设的用户 PATH，需显式注入 `PATH="/c/Users/admin/.cargo/bin:.../.cargo/toolchain/bin:$PATH"`；构建前杀掉残留进程 `Get-Process moli-min-tauri | Stop-Process -Force`（占用 build_script 输出句柄会报 `os error 32`）。

---

## 10. 模型商家配置（20 家 + 自定义中转站）

`src/shared/constants.ts` 的 `PROVIDERS` 从 6 家扩到 20 家：deepseek / qwen / kimi / minimax / doubao / baidu / hunyuan / stepfun / llama / openrouter / gemini / xai / groq / mistral / openai / zhipu / siliconflow / moonshot / custom 等，全部 OpenAI 兼容端点 + `${ENV_VAR}` key。`data/global/models.yaml` 同步 20 家。

**自定义中转站**：provider 选 "custom"，手填 baseUrl + model + apiKey；两个创建框（ChatList / CharacterSelector）都接了 `isCustomProvider()` 分支，ContactDetail 的 providerLabels 从 PROVIDERS 派生。后端修复：`router.rs::endpoint()` 只要显式 baseUrl 就直连、key 缺省空串（原先要求 baseUrl 和 key 都填）。

---

## 11. 已知问题与待办

1. **knowledge 桩与 `data/` 目录结构**：用户定的待定区，未改动；启用需移植上游 772 行 knowledge 逻辑。
2. **12 个空桩**：learning/filter/music/awareness/tts/plugins/emojis/social/backup/store/notification + knowledge，按"轻量版只做 UI+对话"范围本就不移植。
3. **未移植 6 块前端 UI**：音乐 / 插件 / 表情 / TTS / 通知中心 / 朋友圈。
4. **自动更新端点**：1.0.3 起为 `https://raw.githubusercontent.com/ya-chang/moli-min/main/latest.json` + 无 `dangerousInsecureTransportProtocol`；1.0.4 起启动只检查、弹窗由用户决定是否更新；需随发行推送根 `latest.json` 并上传对应版本 Release 的 exe/sig。
5. **msi 未产出**：WiX 37.9MB 在本机代理限速 13KB/s 下载不完（非配置错误），`bundle.targets` 含 msi 但 Release 只分发 nsis。
6. **算法层已知缺陷（继承上游，未修）**：emotion `apply_decay` 只衰减 5 维（anxiety/energy/patience/trust/miss_level 不向基线回落）；沉默惩罚在 apply_decay 与 process_message 双算；safe_id 只保留 ascii alnum/_-（中文角色名映射成下划线，实际 ID 是 ascii 时间戳风险低）。
7. `quality::check` 只打日志不拦截回复；`relevant` 命中永不裁剪（设计取舍）。

---

## 12. 关键踩坑记录

| 类别 | 坑 | 解法 |
| --- | --- | --- |
| 工具链 | 本机无 MSVC | rustup stable + llvm-mingw ucrt，设 `stable-x86_64-pc-windows-gnu`；`.cargo/config.toml` 相对路径 linker |
| 工具链 | `dlltool.exe` 由 build script 按 PATH 查找，Cargo `[env]` PATH 无效 | `setup-toolchain.bat` 幂等写用户 PATH |
| WebView2 | 0x80040c01：两安装进程并发导致 EdgeUpdate 注册项缺失 | 补写 HKCU/HKLM `EdgeUpdate\Clients\{F3017226-...}` 的 pv/name/location |
| 打包 | NSIS stub 2.5KB 报 `Unable to start child process, error 0x5` | 设 `NSIS_PATH=<NSIS根>/Bin` 指向完整 468KB makensis.exe |
| 打包 | 图标 `icon.png` 实为 JPEG（扩展名骗人） | 以 `file` 为准，canvas 转真 PNG 后 `tauri icon --fit cover` |
| 汉化 | Tauri 模板键名拼写 `choowHowToInstall`（非 choose） | 两个都写进 SimpChinese.nsh 避免空串 |
| 能力层 | `core:default` 不含窗口控制命令，9 个按钮点击无反应 | capabilities/default.json 加 4 个 allow |
| 拖动区 | `decorations:false` 只认 `data-tauri-drag-region`，`-webkit-app-region` 无效 | 三处标题栏补属性；按钮 `onMouseDown={stopDrag}` 阻止冒泡 |
| 滚动 | 5 个 flex 容器缺 `min-height:0`，内容撑开不出现滚动条 | 补 `min-height:0` + `overscroll-behavior:contain` |
| flaky test | humanizer 3% emoji 替换导致断言偶发失败 | 断言改为容忍 emoji-only 输出 |
| 时间测试 | `emotion/tests.rs` 固定 12:00，UTC>14:00 后沉默惩罚 +2 必失败 | 改 `emotion_at(&base,"trait",Utc::now())` |
| 版本 | Cargo.toml 与 conf/pkg 版本不同步 | `scripts/bump-version.js` 三文件同步，stdout 只输出纯版本号 |
| 焦点绿线 | `:focus-visible` 用 `--focus-ring` 绿 + create-input focus 硬编码 `#07C160` | 1.0.2 改中性 `--focus-border`，保留发送按钮主色绿 |
| 左侧线 | 分隔线只靠 `.chat-list` 的 border-right，内容区无独立左边框 | 1.0.2 内容区持 `border-left`，气泡尖角加描边 |
| 数据 | `tauri add` 触发 `cargo fmt` 破坏逐字节一致约束 | 从备份还原 stubs.rs/chat_engine.rs 后重签 |
| 数据 | `tauri add` 的 npm install 裁掉 electron 类型包暴露 TS 报错 | tsconfig exclude `src/main`/`src/preload`，1.0.2 直接删除这两个死代码目录 |

---

## 13. 1.0.2 收尾变更 + 1.0.3 审计修复 + 1.0.4 更新弹窗（本次）

| 任务 | 交付 |
| --- | --- |
| ①输入框绿线与交互 | 三主题中性焦点变量；输入控件 focus 无绿色；`.chat-window`/`.contact-detail`/`.app-layout__placeholder` 补左边框；气泡尖角描边；滚动/按钮状态审计；vitest 32→35 |
| ②覆盖安装数据继承 | 实测覆盖安装 / 卸载 / 重装全链路；数据 SHA-256 零变化；结论写入 `INSTALL_AND_DATA.md`；配置无需改动 |
| ③删除 vision/proactive | 后端字段/解析/分支/trait/调用行删除，桩 15→14；前端图片发送与视觉 UI 全删；删除 Electron 遗留死代码；README/CHANGELOG/TEST_REPORT 更新；版本 1.0.2 |
| ④文档整合 | 本文档；上传资料库团体空间 moli 与个人资料库 |
| ⑤1.0.3 审计修复 | P1：`chatStore.ts` 按角色挂起延迟保存、`findMessageCharacter(id)` 纠正流式归属；P2：焦点环恢复、空 catch 记录并提示、报告结论刷新、更新端点改 HTTPS；vitest 35→40，覆盖率 67.21%→71.77% |
| ⑥1.0.4 更新弹窗 | `updater.ts` 默认只检查、显式 `install:true` 才下载安装；`UpdateDialog.tsx` 显示版本/说明并让用户选「稍后再说」或「立即更新」；`main.tsx` 不再自动触发；vitest 40→45，覆盖率 70.71% |

**回滚依据**：`tmp/task1-input-fix-backup/`、`tmp/task2-install-backup/`、`tmp/task3-remove-modules-backup/`，各含原件、diff、ROLLBACK.md；`tmp/baseline-backup/` 为开工前全量源码快照；1.0.3 修复在 `tmp/audit-fix-backup/` 与 `tmp/audit-p2-backup/`，见 `ROLLBACK.md` 第 6、7 节。
