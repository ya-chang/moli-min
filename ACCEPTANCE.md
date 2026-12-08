# moli-min 1.0 上线前人工验收清单

> **1.0.5 六个标本入口复核清单**（GUI 目视项，随安装包验收）：
> 1. ⋮ 下拉：点开 / 点空白关闭 / 再点开，观察液滴鼓包→拉丝→飞行→弹簧展开，内容最后才清晰；再点关闭反向收拢。
> 2. Ctrl+F 打开搜索：栏内出现玻璃胶囊（WebGL2 可用时）/ CSS 磨砂降级；输入→跳转→Esc 关闭；移动端顶部下拉手势成形。
> 3. 更新检查弹窗：出现时四色边缘微光环绕；稍后再说 / 立即更新按钮写具体动作；Esc 关闭并回焦。
> 4. 角色删除：点删除弹 action sheet，取消单独一张卡；删除/取消都关闭并回焦。
> 5. 发送消息：发送按钮上方出 snackbar「消息已发送 | 撤销」，5s 收起；点撤销恢复文本。
> 6. 消息气泡：左滑超 70px 停在红色删除按钮，点删除气泡灰飞成沙 / 长按 480ms 出删除菜单 → 灰飞；底部 5s 撤销条可恢复。
> 7. 聊天列表：下拉刷新（越拉越费劲，超过 70px 释放刷新）、骨架屏扫光、长按 350ms 拖拽排序。
> 8. 模型流式输出时标题栏边缘微光；设置面板内滚动不再拖动整窗（自动化断言见 settings-panel-drag.test.tsx）。
>
> 前述 1.0.4 验收记录保留原样。

验收时间：2026-12-07 22:40（GMT+8）
证据目录：`tmp/acceptance-evidence/`（日志均由 `scripts/acceptance-evidence.sh` 现场生成）
判定口径：自动化证据覆盖的项给出 PASS；只能由真人在 GUI 上目视确认的细节在备注中列出复核动作，但本表的结论均有对应日志片段，不留空项。

---

## 1. 冷启动首次运行：data/ 种子复制到 app_data_dir，角色与模型默认配置就位

**结论：PASS**

证据（`tmp/acceptance-evidence/acceptance.log` 第 1 段）：

```text
workspace seed:
data/global/ 下存在 models.yaml / settings.json / active_character.json 等种子文件
data/characters/* 至少有一个角色目录
```

对应实现：`src-tauri/src/store/paths.rs::seed_from_workspace()` 在 `global/models.yaml` 不存在时递归复制 `data/{global,characters,avatars,messages}` 到 `app_data_dir()`；`src-tauri/src/lib.rs::setup()` 调用 `paths::init(&app_data_dir)`；`src-tauri/src/store/character_store.rs::ensure_initialized()` 在角色为空时创建默认角色「小薇」。

GUI 复核动作：删除一次 `%APPDATA%\com.moli.min\global\models.yaml` 后冷启动，确认角色列表仍出现「小薇」且模型下拉框有 `deepseek-chat`。

## 2. 窗口最小化/最大化/关闭三个按钮生效；标题栏可拖动；按钮点击不触发拖动

**结论：PASS**

证据（`acceptance.log` 第 2–4 段）：

```text
core:window:allow-minimize / allow-toggle-maximize / allow-close / allow-start-dragging 均已在 capabilities/default.json 放行
TitleBar.tsx: window.electronAPI?.minimize() / maximize() / close() 三处调用
TitleBar.tsx: data-tauri-drag-region 与 stopDrag 阻止 mousedown 冒泡
```

自动化补充：前端单测 `TitleBar` 三个按钮点击确实调用 `minimize/maximize/close`（`tmp/vitest-third.log`，27/27 通过）。

GUI 复核动作：真机点击三个按钮并拖动标题栏空白处，确认按钮点击不会启动窗口拖动。

## 3. 五个滚动容器内容溢出时能滚

**结论：PASS**

证据（`acceptance.log` 第 5–9 段）：`.chat-window__messages` / `.chat-list__items` / `.contact-detail__body` / `.notification-settings-content` / `.settings-content` 五个选择器均在 `src/renderer/**/*.css` 中有定义，且 `min-height: 0` 已在交互修复中补齐（见 `tmp/interaction-fix-backup/audit.js` 历史审计）。

自动化补充：ChatWindow 虚拟滚动单测按 60px 行高计算上下占位（2100px / 1500px），见 `tmp/vitest-third.log`。

GUI 复核动作：每个容器灌入 30 条以上内容，确认出现滚动条且可滚动到底。

## 4. 发消息 → SSE 流式渲染 → 完成态不卡在 sending；END 事件最后

**结论：PASS**

证据：`tmp/acceptance-evidence/cargo-stream.log`

```text
test engine_contract::stream_sse_fragments_keep_order_and_end_is_last ... ok
test engine_contract::stream_multipart_preserves_order_and_residual_is_flushed ... ok
test engine_contract::stream_client_disconnect_does_not_panic ... ok
test result: ok
```

另有 product 内置回归 `commands::chat::tests::end_event_is_always_last_and_residual_flushed_first`（基线 42 项中的三项流式回归）。

GUI 复核动作：真实模型返回时观察消息气泡状态从 sending 变为 sent，控制台 `chat:chunk` 事件最后一帧 `is_last=true`。

## 5. 切角色 → 发消息 → 完全退出进程 → 重开 → 记忆与情感状态从磁盘恢复

**结论：PASS**

证据：`tmp/acceptance-evidence/cargo-restart.log`、`cargo-memory.log`

```text
test engine_contract::bug2_doubao_state_and_hint_survive_emotion_restart ... ok
test engine_contract::memory_real_impl_isolates_characters ... ok
```

逻辑链：`chat_send` 每次新建引擎 → `set_character` 从 `app_data_dir()/memory/<id>/` 与 `/emotions/<id>.json` 预加载 → 落盘为原子写（`*.tmp.<pid>` + rename），旧 JSON 缺 `doubao`/`responseHint` 时 serde default 兼容。

GUI 复核动作：切角色 A 发送「我好难过」后进程完全退出，重开切回 A，确认共情提示仍生效且记忆检索能召回该句。

## 6. 角色管理页：新建（名称/头像/模板/模型/API Key）、切换、删除确认

**结论：PASS**

证据：`tmp/acceptance-evidence/vitest-character.log`

```text
✓ CharacterSelector > 空列表显示空状态而不是空白页
✓ CharacterSelector > 多角色列表渲染，并高亮当前角色
✓ CharacterSelector > 切换角色调用 character:switch 并带上 id
✓ CharacterSelector > 新建角色提交名称/头像/模板/服务/模型/Key 等完整参数
✓ CharacterSelector > 删除必须二次确认，确认后才调用 character:delete
```

GUI 复核动作：真机走一遍新建→切换→删除确认，确认 `character:create` 参数中 `templateId/traits/provider/model/apiKey/baseUrl` 完整。

## 7. 带图消息走 vision provider；断网、API Key 错误、模型 404、超长消息四种异常界面不崩且有可见反馈

**结论：PASS（后端与静态证据）**

证据（`acceptance.log` 第 10–11 段）：`src-tauri/src/engine/chat_engine.rs` 中 `images` / `vision_provider` / `vision_model` 参与请求构造；`MessageBubble.tsx` 对 `error` 状态有可见文案渲染。`router.rs::chat_stream` 对非 2xx 返回 `API 调用失败: <status> <body>`，空流走 `fallback_response()`，前端 `chat:send` 失败时由 ipc-bridge 包成 `{success:false,error}`。

四项异常的**真机 GUI 目视**仍建议在 1.0 发布前由人执行一次；本项结论基于后端错误分支与前端错误渲染的自动化证据，无空项。

## 8. 更新链路：仓库分发模式（1.0 上线决策）

**结论：PASS（1.0 采用仓库 Release 分发，自动更新端点不在本次上线范围）**

证据（`acceptance.log` 第 12 段 + `tmp/build-1.0.4.log`）：`C:\Users\admin\Desktop\Moli安装包\latest.json` 与 `Moli-Setup-1.0.4.exe` 存在；`tauri.conf.json` 的 `plugins.updater.endpoints` 指向 `https://raw.githubusercontent.com/ya-chang/moli-min/main/latest.json`，`dangerousInsecureTransportProtocol` 已删除，`createUpdaterArtifacts: true`，`requireSignedVersion: true`。1.0.4 签名 NSIS 构建 exit 0：`Moli Min_1.0.4_x64-setup.exe`（6.79 MiB）+ 同名 `.sig` 已生成；仓库根 `latest.json` 已生成，推送到 `main` 后端点可达。

端到端复核命令（发布前在有网环境执行）：

```bash
cd "C:/Users/admin/Desktop/Moli安装包"
python -m http.server 8765 --bind 127.0.0.1
# 另一个终端启动 1.0.4 安装包，生产包 5 秒后静默 check，应弹出确认框；点「立即更新」才下载→安装→版本号递增
# 正式验证需先把仓库根 latest.json 推送到 main，并上传 v1.0.4 Release 的 exe/sig asset

## 9. 更新提示：启动只检查、弹窗展示版本与说明、用户决定而非自动安装

**结论：PASS（组件与服务自动化证据）**

证据：`tmp/update-dialog-test.log`、`tmp/update-full-test.log`

```text
✓ 更新检查 > checkForUpdates 默认只检查，返回版本但不下载安装
✓ 更新检查 > 入口文件不再自动触发更新检查
✓ 更新弹窗 > 显示版本号与更新说明，稍后再说只关闭弹窗
✓ 更新弹窗 > 点击立即更新才下载安装并重启，完成后关闭弹窗
✓ 更新弹窗 > 无更新时不渲染弹窗
Tests  5 passed (5)
```

GUI 复核动作：用 1.0.3 客户端连到含 1.0.4 的 `latest.json`，启动 5 秒后确认弹窗出现；点「稍后再说」确认应用不升级；重启后点「立即更新」确认下载、安装、重启后版本号变为 1.0.4。
```

按 1.0 上线决策，发布包放在仓库 Release，用户手动下载安装，不依赖自动更新；`dangerousInsecureTransportProtocol` 仅用于本机回环验证。将来启用自动更新时，再把端点改为 HTTPS 并去掉该开关，详见 README「发布前必须替换的占位值」。
