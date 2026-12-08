# 2026-12-08 第二轮：前端交互 / UI / 后端并发审计

范围：`src-tauri/src`（commands / store）+ `src/renderer`（stores / hooks / 组件 / CSS）。
约束遵守：未加 npm 依赖、未碰 `knowledge` 与 `data/`、未复活视觉标本、12 个空桩保持原样。
与第一轮的关系：第一轮（`AUDIT-2026-12-08.md`）的 18 项修复保留，本轮在其之上再修 19 项，两轮改动同处一个未提交工作区。

## 1. 结论

- 全绿：cargo test 串行 85 passed（lib 51 + commands 13 + engine 12 + concurrency 6 + 3）；vitest 75/75（15 文件）；typecheck exit 0；build:renderer 成功（329.49 kB js / 60.44 kB css）。
- 净增 13 条测试：Rust 4（头像 mime 白名单、history 参数守卫、kv 并发、用户资料并发），前端 11 个用例（去重 3、资料防抖 3、详情竞态 1、暗色令牌 2、图片守卫 2）。
- 备份 + diff + 回滚：`tmp/ui-backend-audit-backup/`（`round2.diff`、`ROLLBACK.md`）。

## 2. 后端

| 级别 | 问题 | 证据 | 处理 |
| --- | --- | --- | --- |
| P1 | `avatar_save` 把 dataURL 里的 mime 直接当扩展名拼路径 | `data:image/../../evil;base64,...` → 拼出 avatars 目录之外的路径；`svg+xml` 之类还会写出永不加载的文件 | `extension_for_mime` 白名单 png/jpeg/gif/webp，其余返回 Err |
| P1 | kv.json 是整文件读-改-写，无互斥 | 切角色时前端并发写 `char-avatar-*` / `patSuffix-*` / `chatBg-*`，后写者用旧快照覆盖，实测只剩一个键 | `KV_LOCK` / `SETTINGS_LOCK` 串行化读改写 |
| P1 | `user_save_profile` = get + set 两步 | 昵称每敲一下保存一次，同时换头像会丢一边 | 新增 `mutate_kv` 原子合并，profile 一次锁内改完 |
| P2 | `character_create` 先落盘后取锁，id 取毫秒时间戳 | 同毫秒两次创建 → 同一目录，后者覆盖前者 config.yaml；原并发测试自认「8 次只出 5~6 个 id」 | 持锁后生成 id，撞车加 `_<n>` 后缀；并发测试改为强断言 8 个 id 全不同 |
| P2 | `chat_history` 写入时 `messages` 非数组按空数组落盘 | 参数写错一次就清空整段历史 | 非数组返回 Err，并加「参数错误不得清空历史」回归 |

## 3. 前端：状态与接线

| 级别 | 问题 | 处理 |
| --- | --- | --- |
| P1 | `userStore` 每敲一个字就 `user:saveProfile` | kv 是整文件读改写，等于打字时反复全量重写 kv.json；改为 400ms 合并补丁 + `beforeunload` flush |
| P1 | 头像 / 聊天背景用 `FileReader` 原图直存 | 一张手机原图 base64 让 kv.json 到 10MB 级，之后每次切角色读头像都要解析整个文件；新增 `lib/image.ts` 统一压缩（头像 256 方图、背景最长边 1600、GIF 原样、8/16MB 上限） |
| P1 | `ContactDetail` 详情/头像请求无取消 | 快速点 A→B，A 晚返回把详情刷成 A；加 cancelled 标记丢弃过期响应 |
| P1 | `ChatList` 创建角色失败完全静默 | 弹窗没反应，用户只会重复点「创建」；补错误条 + 切后端 active |
| P2 | 切会话 / 删除角色只改前端 | 后端 `active_character.json` 停在旧角色，角色管理页「当前」标签错位；`ChatList.handleSelect`、删除后落位都补 `character:switch` |
| P2 | `CharacterSelector` 切换/删除没有 catch | 后端 Err 走 reject，`void` 调用变未处理拒绝且无提示；三处补齐 try/catch + notice |
| P3 | 空 catch 散落 | `App.tsx`、`SettingsPanel`、`userStore` 的 `.catch(() => {})` 全部改 `console.warn` |

## 4. 前端：交互与布局

| 级别 | 问题 | 处理 |
| --- | --- | --- |
| P1 | `deduplicateText` 把同字重复当复读 | 「哈哈哈哈」被压成「哈哈」，笑声被吞一半；改为同字连续段不折叠 |
| P2 | `ChatWindow` 三个定时器不清理 | 3s 高亮、切会话 rAF 在卸载/切角色后仍会 setState；统一登记 ref 并在卸载时清 |
| P2 | 搜索框 100ms 聚焦定时器不取消 | 面板关了还会抢焦点；改为可取消 |
| P2 | 模态弹窗只能点遮罩关闭 | 设置面板、两个创建角色弹窗补 Esc；创建中不打断 |
| P2 | 列表项与窗口按钮不可键盘操作 | `ChatItem` / `ContactListItem` 加 role/tabIndex/Enter/Space/`aria-current`；三处窗口按钮补 `aria-label` |
| P2 | `ErrorBoundary` 写死白底红字 | 深色主题下整页刺眼；改主题变量 |
| P3 | 设置面板把 `default` 写成 `data-theme="default"` | 与启动 `applySettings` 的 removeAttribute 规则不一致；统一 |

## 5. 样式

- 创建角色对话框（`ChatList.css`）整块改主题变量：卡片、输入、模板按钮、次要按钮在深色下不再是「白卡片」。
- 删除 7 个文件里 9 处暗色会发白的硬编码底色（`#F0F0F0`、`#fff0f0`、`#fff3cd`、`#fff1f0`、`#E0E0E0`），改主题变量或半透明色；新增 `dark-theme-tokens.test.ts` 静态守护，防止回归。
- 新增 `.create-error`、`.char-selector__form-error` 错误提示样式（红底半透明，深浅主题都成立）。

## 6. 本轮新增测试

- `commands_contract.rs`：`chat_history_rejects_non_array_messages_without_wiping_history`。
- `concurrency_contract.rs`：`concurrent_kv_writes_do_not_lose_keys`（8 线程 × 20 键全在）、`concurrent_user_profile_merge_keeps_both_fields`；`paths_singleton...` 改为断言「基址稳定」而非等于本次临时目录（同二进制里已被其它用例先 init）。
- `avatar.rs`：`mime_is_whitelisted_before_becoming_extension`。
- `ui-audit-dedupe.test.ts`：去重保留语气词 / 资料写盘合并与 flush。
- `contact-detail-race.test.tsx`：过期响应不覆盖当前联系人。
- `dark-theme-tokens.test.ts`：8 个组件 CSS 不含浅色硬编码背景。
- `image-util.test.ts`：非图片、超大图在读盘前拒绝。

## 7. 剩余风险

1. D 盘（`D:/moli-cargo-target`）已 0 可用，且删除 `debug/build` 缓存被环境安全包装拦下（`目录不是空的`，单文件也删不掉）。本轮测试改用 `C:/moli-cargo-target`，**发布打包前必须先腾出 D 盘**，否则 NSIS 交叉编译会失败。
2. 工作区同时含两轮未提交改动（43 文件），提交前建议整体过一遍 `git diff`，按一个版本一起提。
3. `engine/splitter.rs` 缓冲区恰好以句号结尾时不切分，要等下一片才出泡；属观感问题，改它会动流式契约测试，未动。
4. `router.rs` 超时仍是 300s（注释写 30s），注释误导，行为未改。
5. 拍一拍后缀、聊天背景、头像仍以 dataURL 存 kv（已压缩）；彻底拆成文件需存储格式迁移。
