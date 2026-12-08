# moli-min 测试与工程配置改动回滚说明

本轮只新增测试与工程配置，未改产品代码（`src-tauri/src/engine`、`src-tauri/src/commands`、`src/renderer/components` 下既有文件、`src/main`、`src/preload` 均只读）。

## 1. 备份位置

`tmp/testing-backup/`：

- `package.json`、`package-lock.json`、`README.md`、`tsconfig.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json` 的原件
- `BASELINE_HASHES.txt`（6 个原件的 SHA-256）
- 对应 `*.diff`（`package.json.diff`、`package-lock.json.diff`、`README.md.diff`，其余 3 个 diff 为空说明未改）
- `ignore-git/`（临时 bare git 仓库，仅用于 `git status --ignored` 验证）

## 2. 一键回滚（只恢复被修改的既有文件）

```bash
cd C:/Users/admin/Desktop/moli/moli-min
cp tmp/testing-backup/package.json package.json
cp tmp/testing-backup/package-lock.json package-lock.json
cp tmp/testing-backup/README.md README.md
cp tmp/testing-backup/tsconfig.json tsconfig.json
cp tmp/testing-backup/Cargo.toml src-tauri/Cargo.toml
cp tmp/testing-backup/tauri.conf.json src-tauri/tauri.conf.json
sha256sum -c <(sed 's/\*/  /' tmp/testing-backup/BASELINE_HASHES.txt)
```

最后一条命令若全部输出 `OK`，说明 6 个文件逐字节回到开工前状态。

## 3. 需要单独移除的新增文件（确认后逐个删除，勿用通配符）

```text
.github/workflows/ci.yml
.gitignore
vitest.config.ts
TEST_REPORT.md
ACCEPTANCE.md
src-tauri/tests/commands_contract.rs
src-tauri/tests/engine_contract.rs
src-tauri/tests/concurrency_contract.rs
src/renderer/__tests__/ipc-bridge.test.ts
src/renderer/__tests__/stores.test.ts
src/renderer/__tests__/components-character.test.tsx
src/renderer/__tests__/components-chat.test.tsx
scripts/coverage.mjs
scripts/acceptance-evidence.sh
coverage/（报告目录）
tmp/acceptance-evidence/（证据目录）
tmp/testing-backup/（备份目录；回滚完成后再删）
```

删除 `node_modules` 中新增的 3 个 devDependency 由 `npm ci` 在恢复 package-lock.json 后自动完成。

## 4. 环境痕迹（不属于仓库改动，无需回滚）

- 构建目标目录 `D:/moli-cargo-target`（C 盘空间不足时临时指定）；正常构建仍用默认 `src-tauri/target`。
- `coverage/.v8` 是指向 `D:/moli-v8-coverage` 的目录 junction，用于把 V8 临时数据写到 D 盘；删除 junction 本身不影响 D 盘数据。
- `C:/Users/admin/Desktop/moli/moli-min/src-tauri/target` 已用 `cargo clean` 清理（3.7 GiB 构建缓存，可再生）。
- `C:/Users/admin/Desktop/moli/tmp/upstream-bench` 与 `src-tauri/target` 曾用 NTFS `compact` 压缩以释放空间；文件内容和可用性不变。

## 5. 验证回滚成功

```bash
npm run typecheck && npm run build:renderer
export PATH="/c/Users/admin/.cargo/bin:/c/Users/admin/Desktop/moli/moli-min/src-tauri/.cargo/toolchain/bin:$PATH"
cargo check --manifest-path src-tauri/Cargo.toml
```

## 6. 2026-12-08 独立审计修复的回滚（P1 两项）

审计发现两个跨角色数据流缺陷并已修复，备份在 `tmp/audit-fix-backup/`：

- `chatStore.ts`（原件 + `chatStore.ts.diff`）：按角色分别挂起延迟保存；`updateMessage` 按消息 id 找归属角色。
- `useChat.ts`（原件 + `useChat.ts.diff`）：`handleChunk` 的 replace / 累积 / lastMessage 三条路径都写回归属角色。
- `chatStore-audit-regression.test.ts`（新增文件 + 对应 diff）：3 条回归测试。
- `BASELINE_HASHES.txt`：两个被修改文件的开工前 SHA-256。

一键回滚：

```bash
cd C:/Users/admin/Desktop/moli/moli-min
cp tmp/audit-fix-backup/chatStore.ts src/renderer/stores/chatStore.ts
cp tmp/audit-fix-backup/useChat.ts src/renderer/hooks/useChat.ts
rm src/renderer/__tests__/chatStore-audit-regression.test.ts   # 单个已确认文件，勿用通配符
sha256sum -c tmp/audit-fix-backup/BASELINE_HASHES.txt          # 两条均应为 OK
npm run test && npm run typecheck && npm run build:renderer
```

修复前回归证据：`tmp/audit-regression-before.log`（2 failed）；修复后：`tmp/audit-regression-after3.log`（3 passed）；全量前端复验：`tmp/audit-vitest-after.log`（38/38）。

## 7. 2026-12-08 P2 修复与 1.0.3 发布的回滚

备份在 `tmp/audit-p2-backup/`，含 8 个被修改文件的原件、`BASELINE_HASHES.txt`、对应 `*.diff`，以及新增 `latest.json` / `global-css-focus.test.ts` 的 diff。

改动范围：

- `src/renderer/styles/global.css`：追加高特异性 `:focus-visible` 恢复规则。
- `src/renderer/hooks/useChat.ts`：角色配置读取失败改为记录警告 + 在气泡上提示，不再静默盲发。
- `TEST_REPORT.md` / `README.md` / `CHANGELOG.md` / `docs/MOLI-DEV-DOC.md` / `ACCEPTANCE.md`：把结论、端点、版本刷新到 1.0.3。
- `src-tauri/tauri.conf.json` / `package.json` / `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock`：版本 1.0.3；更新端点改为 `https://raw.githubusercontent.com/ya-chang/moli-min/main/latest.json`，删除 `dangerousInsecureTransportProtocol`。
- 新增仓库根 `latest.json`，`src/renderer/__tests__/global-css-focus.test.ts`，以及 `chatStore-audit-regression.test.ts` 的第 4 条用例。

一键回滚到 1.0.2：

```bash
cd C:/Users/admin/Desktop/moli/moli-min
cp tmp/audit-p2-backup/global.css src/renderer/styles/global.css
cp tmp/audit-p2-backup/useChat.ts src/renderer/hooks/useChat.ts
cp tmp/audit-p2-backup/TEST_REPORT.md TEST_REPORT.md
cp tmp/audit-p2-backup/tauri.conf.json src-tauri/tauri.conf.json
cp tmp/audit-p2-backup/package.json package.json
cp tmp/audit-p2-backup/Cargo.toml src-tauri/Cargo.toml
cp tmp/audit-p2-backup/Cargo.lock src-tauri/Cargo.lock
cp tmp/audit-p2-backup/CHANGELOG.md CHANGELOG.md
cp tmp/audit-p2-backup/README.md README.md
cp tmp/audit-p2-backup/chatStore-audit-regression.test.ts src/renderer/__tests__/chatStore-audit-regression.test.ts
rm src/renderer/__tests__/global-css-focus.test.ts latest.json   # 两个已确认文件，勿用通配符
sha256sum -c tmp/audit-p2-backup/BASELINE_HASHES.txt
npm run test && npm run typecheck && npm run build:renderer
```

`README.md` / `CHANGELOG.md` / `docs/MOLI-DEV-DOC.md` / `ACCEPTANCE.md` 在 P2 轮又被文档同步修改，原件只在 `tmp/audit-p2-backup/` 中保存了 README / CHANGELOG；其余两文件的 1.0.2 状态可从提交 `213bfce` 用 `git show 213bfce:<path>` 取回。

发行物：1.0.3 安装包在 `C:\Users\admin\Desktop\Moli安装包\Moli-Setup-1.0.3.exe`（SHA-256 `c4b7b92db7edb2b6e7e28d4edafd85baec3a03d4e6ff6c39216d8d40b27a1543`），签名同名 `.sig`。回滚程序版本时双击历史安装包覆盖即可，应用数据保留。

## 8. 2026-12-08 更新确认弹窗（1.0.4）的回滚

备份在 `tmp/update-prompt-backup/`：`main.tsx` / `App.tsx` / `updater.ts` 原件 + `BASELINE_HASHES.txt`，版本文件原件带 `.v103` 后缀，全部改动另有 `*.diff`（文档类从 git HEAD `3d69708` 取 diff）。

改动范围：

- `services/updater.ts`：`checkForUpdates` 默认只检查；`scheduleStartupUpdateCheck(delayMs, onResult)` 返回清理函数。
- `App.tsx`：启动后 5 秒只检查，发现新版本把结果交给 `UpdateDialog`。
- `main.tsx`：移除启动自动检查调用。
- 新增 `components/update/UpdateDialog.tsx` / `.css` 与 `__tests__/update-dialog.test.tsx`。
- 版本升到 1.0.4；根 `latest.json` 指向 v1.0.4 Release。

一键回滚到 1.0.3（提交 `3d69708` 的状态）：

```bash
cd C:/Users/admin/Desktop/moli/moli-min
cp tmp/update-prompt-backup/main.tsx src/renderer/main.tsx
cp tmp/update-prompt-backup/App.tsx src/renderer/App.tsx
cp tmp/update-prompt-backup/updater.ts src/renderer/services/updater.ts
cp tmp/update-prompt-backup/package.json.v103 package.json
cp tmp/update-prompt-backup/tauri.conf.json.v103 src-tauri/tauri.conf.json
cp tmp/update-prompt-backup/Cargo.toml.v103 src-tauri/Cargo.toml
cp tmp/update-prompt-backup/Cargo.lock.v103 src-tauri/Cargo.lock
git checkout 3d69708 -- CHANGELOG.md README.md TEST_REPORT.md ACCEPTANCE.md docs/MOLI-DEV-DOC.md latest.json
rm src/renderer/components/update/UpdateDialog.tsx src/renderer/components/update/UpdateDialog.css src/renderer/__tests__/update-dialog.test.tsx
sha256sum -c tmp/update-prompt-backup/BASELINE_HASHES.txt
npm run test && npm run typecheck && npm run build:renderer
```

发行物：1.0.4 安装包在 `C:\Users\admin\Desktop\Moli安装包\Moli-Setup-1.0.4.exe`（SHA-256 `ed6bccf07df1aa78865d50a31083ad4a07f01ff9f8d2eb5b1d5228a84101b500`），签名同名 `.sig`。

---

## 第 9 节：1.0.5 六视觉标本落地 + 设置面板拖动修复

### 改动清单（MODIFIED）
20 个既有文件改动 + 17 个新增文件：
- 新增 `src/renderer/anim/`：spring / reduced / canvas / timers / gl / morphMenu（p14）/ edgeGlow（p25）/ searchGlass（p16）/ useMorphDropdown / usePageMotion（p24）/ useChatWindowMotion（p24）/ useDeleteFx（p29）/ useOverlay（p30）
- 新增 `components/search/useSearchGlass.ts`、`components/update/useEdgeGlow.ts`
- 新增测试 `settings-panel-drag.test.tsx`、`specimens-motion.test.ts`
- 改动组件：SearchBar / TitleBar / SettingsPanel / UpdateDialog / CharacterSelector / InputArea / ChatList / ChatItem / ChatWindow / MessageBubble 的 .tsx/.css

### 备份与 DIFF
- 改动前原件备份：`tmp/specimens-backup/<原路径>`（29 个文件）
- 统一 diff：`tmp/specimens-backup/specimens.diff`（61063 字节）
- 改动清单：`tmp/specimens-backup/MODIFIED.txt` / `UNTRACKED.txt`

### 验证（VERIFICATION，2026-12-08）
- `npm run typecheck`：0 error
- `npm run test`：9 文件 / 72 passed（原 45 + 新增 27：settings 5 + specimens 22）
- `npm run build:renderer`：103 modules，out/renderer 生成成功
- 静态审计：无新增 npm 依赖、无外部字体/CDN/图片、reduced-motion 全模块守卫、rAF idle 停、timer 代次

### 一键回滚（ROLLBACK，回到 1.0.4 提交 a2c9960）
```bash
cd C:/Users/admin/Desktop/moli/moli-min
# 1. 恢复 20 个既有文件
cp -r tmp/specimens-backup/src/renderer/components src/renderer/
cp tmp/specimens-backup/src/renderer/App.tsx src/renderer/App.tsx
cp tmp/specimens-backup/src/renderer/styles/global.css src/renderer/styles/global.css
cp tmp/specimens-backup/src/renderer/stores/chatStore.ts src/renderer/stores/chatStore.ts
cp tmp/specimens-backup/package.json package.json
cp tmp/specimens-backup/src-tauri/tauri.conf.json src-tauri/tauri.conf.json
cp tmp/specimens-backup/src-tauri/Cargo.toml src-tauri/Cargo.toml
cp tmp/specimens-backup/README.md tmp/specimens-backup/CHANGELOG.md tmp/specimens-backup/latest.json ./
# 2. 删除 17 个新增文件
rm -rf src/renderer/anim
rm -f src/renderer/components/search/useSearchGlass.ts
rm -f src/renderer/components/update/useEdgeGlow.ts
rm -f src/renderer/__tests__/settings-panel-drag.test.tsx src/renderer/__tests__/specimens-motion.test.ts
# 3. 回退文档与版本
git checkout a2c9960 -- CHANGELOG.md README.md TEST_REPORT.md ACCEPTANCE.md latest.json
# 4. 复验
npm run typecheck && npm run test && npm run build:renderer
```

---

## 第 10 节：1.0.5 独立审计修复（2026-12-08 12:47–13:05）

### 审计发现与改动清单（MODIFIED）
独立审计不采信上轮结论，逐行核对后发现 6 项问题，修复 6 项（P0×1、P1×5）：
1. **P0 手势删除跨角色串台**：`ChatWindow.handleRequestDelete` 只改 `messages` 视图，5s 后 `deleteMessages()` 用 `currentCharacterId` 落盘 → 切角色后把 A 的删除落到 B。修复：`chatStore.removeMessagesForCharacter(characterId, ids)` 按消息归属角色删除并立即持久化；ChatWindow 软删除/撤销/切角色三路径全部按 `ownerId` 处理。
2. **P1 空 catch**：`chatStore.loadCharacterMessages` 的空 catch 吞错 → 改为 `console.warn` 并保留旧缓存。
3. **P1 侧滑视差永久卡住**：`useEdgeBack(120)` 未传 onBack，滑过半后 `setX(width)` 无复位 → 无 onBack 时一律回弹 0。
4. **P1 "聊天背景左边模糊"**：`.chat-window__edge-back` 常驻 `linear-gradient(90deg, rgba(61,123,255,.12), transparent)` 覆盖消息区左 24px → 改 `background: transparent`。
5. **P1 p14 WebGL glass 未接线**：`MORPH_FS/MORPH_VS/packShapes` 只有测试引用 → 新增 `anim/useMorphGlass.ts` 在 TitleBar 下拉真实编译绘制（smin k=40 送入 shader），菜单关闭 return false 注销 rAF。
6. **P1 p29 元素消散未接线**：`spawnStardust` 导入后闲置 → 长按菜单加「元素消散」入口调用之。

新增回归测试 `src/renderer/__tests__/audit-125-regression.test.tsx`（7 项），修复前 7/7 失败、修复后 7/7 通过。

### 备份与 DIFF
- 原件备份：`tmp/audit-125-backup/<原路径>`（37 文件，来自提交 fc949b6）
- 统一 diff：`tmp/audit-125-backup/audit-125.diff`（12692 字节）；清单 `MODIFIED.txt`

### 验证（VERIFICATION）
- POC：修复前 7 failed → 修复后 7 passed
- `npm run test`：**79/79**（10 文件；审计前 72 + 新增 7）
- `npm run typecheck`：exit 0
- `npm run build:renderer`：exit 0（104 modules）
- `cargo test -- --test-threads=1`：exit 0（含 12 项 engine_contract）

### 一键回滚（回到 fc949b6 的 1.0.5 发布态）
```bash
cd C:/Users/admin/Desktop/moli/moli-min
for f in src/renderer/anim/useChatWindowMotion.ts src/renderer/anim/useDeleteFx.ts \
  src/renderer/components/chat/MessageBubble.css src/renderer/components/chat/MessageBubble.tsx \
  src/renderer/components/layout/ChatWindow.css src/renderer/components/layout/ChatWindow.tsx \
  src/renderer/components/layout/TitleBar.css src/renderer/components/layout/TitleBar.tsx \
  src/renderer/stores/chatStore.ts; do cp "tmp/audit-125-backup/$f" "$f"; done
rm -f src/renderer/anim/useMorphGlass.ts src/renderer/__tests__/audit-125-regression.test.tsx
npm run test && npm run typecheck && npm run build:renderer
```

---

## 第 11 节：删除六标本 + 交付前优化（2026-12-08 13:55–14:06）

### 改动清单
- **删除 p14/p16/p24/p25/p29/p30 全部标本效果**：`src/renderer/anim/` 整目录（14 模块）、`useSearchGlass.ts`/`useEdgeGlow.ts`、标本测试（`specimens-motion.test.ts`/`audit-125-regression.test.tsx`）、18 个组件及 CSS 恢复 1.0.4 基线。
- **保留的非标本修复**：内部版本号自动派生（vite/vitest/constants/app-version.test）、NSIS 覆盖安装不弹卸载（`nsis/` 模板）、设置面板拖动隔离、chatStore 空 catch 修复。
- **交付前审计修复 3 项 P1**：
  1. `useChat.sendMessage` 用闭包旧 `isLoading`，同帧连发穿透 → 改 `useChatStore.getState().isLoading` 实时读 + 同步置位。
  2. `avatar_save`/`find_avatar` 的 id 未走 safe_id，路径穿越风险 → 统一 `paths::safe_id`，更新契约测试断言。
  3. 角色配置读取用 `actualCharId`，人设却用 `charId`，两者不一致时模型/人设混用 → 统一 `actualCharId`。
- 新增 `send-race.test.tsx`（3 项）、avatar 路径安全单测（2 项）。

### 备份与 DIFF
- 原件备份：`tmp/remove-specimens-backup/`（58 文件）
- 统一 diff：`tmp/remove-specimens-backup/remove-specimens.diff`（163327 字节）

### 验证
- cargo test 串行：44+12+4+12 = 72 passed（含新增头像测试）
- vitest：57/57（10 文件）；typecheck exit 0；build exit 0
- 产物体积：JS 365.05→323.94 kB、CSS 68.95→59.29 kB（标本代码净删除 3428 行）

### 一键回滚（回到 d73bebc 的 1.0.6 含标本态）
```bash
cd C:/Users/admin/Desktop/moli/moli-min
git checkout d73bebc -- src/renderer/anim src/renderer/components src/renderer/stores/chatStore.ts \
  src/renderer/__tests__/specimens-motion.test.ts src/renderer/__tests__/audit-125-regression.test.tsx \
  src-tauri/src/commands/avatar.rs src-tauri/tests/commands_contract.rs
git clean -fd src/renderer/anim
rm -f src/renderer/__tests__/send-race.test.tsx
npm run test && npm run typecheck && npm run build:renderer
```

## 12. 2026-12-08 前后端 / UI / 交互优化审计（audit-optimize）

### 改了什么（按层）
- Rust：`chat_send` 复用进程级单例引擎（跨轮防复读与内存索引不再每次重建）；SSE 末尾无换行时补解析残留 buffer；`json_store` 改原子写 + 损坏文件留 `.corrupt` 快照 + kv 写 null 即删键；`character_store` 列表按 createdAt 排序、删除角色时清理历史/情感/记忆/头像；共情 hint 只在识别到情绪时注入；历史消息 role 折算（system→user、丢空内容）；整条回复换 emoji 仅限 ≤20 字短句。
- 前端：启动恢复主题/字号（settings.json）、用户名（loadAll）、上次会话；聊天窗口去掉 60px 估算虚拟滚动，全量渲染 + 原生滚动；输入框支持中文输入法 Enter、自动增高、发送被拒不再吞字、回复中可继续打字；会话列表搜索改为纯联系人过滤（会话内搜索统一走 Ctrl+F）；聊天列表与角色列表双向同步（新建/删除/切换）；聊天背景与拍一拍后缀重启后回读；联系人头像改动同步到列表与聊天窗口；删除消息确认文案改成「会写回本地」；导出后给 toast。
- 新增 `src/renderer/services/character.ts`：角色列表/人设模板/历史预载/会话同步的唯一入口。

### 备份与 DIFF
- 原件备份：`tmp/audit-optimize-backup/`（24 个被改文件 + 3 个新文件副本）
- 统一 diff：`tmp/audit-optimize-backup/audit-optimize.diff`

### 验证
- cargo test 串行：50 lib + 3 audit + 12 commands + 12 engine + 4 concurrency = 81 passed
- vitest：64/64（11 文件）；typecheck exit 0；build:renderer exit 0

### 回滚
```powershell
cd C:/Users/admin/Desktop/moli/moli-min
git checkout -- src-tauri/src src/renderer src/shared
Remove-Item src-tauri/tests/audit_optimize.rs, src/renderer/__tests__/audit-optimize.test.ts, src/renderer/services/character.ts
npm run typecheck; npm run test; npm run build:renderer
cargo test --manifest-path src-tauri/Cargo.toml -- --test-threads=1
```
只回滚单个文件时，用 `tmp/audit-optimize-backup/<原路径>` 覆盖回去即可。
