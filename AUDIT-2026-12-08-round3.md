# 第三轮审计与优化（2026-12-08）

范围：`moli-min` 前端（renderer）、Tauri 命令层与 store、样式与交互细节，以及角色详情编辑页。
基线：1.0.8 已发布版本（`9012c25` + `837d54f`）；本轮改动随 1.0.9 一起发布。
方法：逐文件读真实代码，先记现象与触发条件，再改；每条结论都能在代码里指到具体分支。

验证结果：

| 项 | 结果 |
| --- | --- |
| cargo test（`--test-threads=1`） | **90 passed**（54 lib + 3 audit + 15 commands + 6 concurrency + 12 engine） |
| vitest | **82/82**（17 文件） |
| tsc --noEmit | 0 error |
| vite build | 339.18 kB JS / 63.51 kB CSS |

---

## 一、P0：会造成数据异常或明显卡顿

### 1. kv.json 每次读取都整文件解析，聊天列表按会话数放大

`json_store::get_kv` 的实现是「读文件 → `serde_json::from_slice` → 取字段」。而 `ChatItem` 每个会话都要读一次 `char-avatar-<id>`，`ChatWindow` 切角色还要读 `patSuffix-*` 和头像。20 个角色 = 20 次全文件读取 + 20 次 JSON 解析。kv.json 里存着头像和聊天背景的 base64，文件本身可能到几 MB。

修复：`json_store` 增加进程内快照 `KV_STATE`，只在 `(文件长度, mtime)` 指纹变化时重新读盘。写入路径（`set_kv` / `mutate_kv`）本来就是唯一写者，写完同步刷新指纹；外部进程（旧 Electron 版）改了文件也能靠指纹感知，不会读成死缓存。锁的粒度同时从「一把空锁 + 每次读盘」变成「锁内持有快照」，`mutate_kv` 不再嵌套调用 `get_kv`（原实现持锁调用会自锁死，重构时一并拆开）。

回归：`kv_snapshot_sees_own_writes_and_external_changes`（自己写完立刻读到新值、外部写入后能感知）、以及原有的 8 线程 × 20 键并发写不丢键。

### 2. config.yaml 里存着 base64 头像，每条消息都要背一遍

创建角色/改头像时，前端会把整段 `data:image/...;base64,...` 写进角色的 `avatar` 字段。`character:list` 于是每次返回全部角色的完整 base64；而 `useChat.sendMessage` 在发消息前正好会调一次 `character:list`。

修复分三层：

- 前端不再把 dataURL 写进 config：`ChatList` 创建角色、`ContactDetail` 换头像都只落 `avatars/` 文件 + kv `char-avatar-<id>`；config 里保留 emoji 兜底。
- 后端启动时迁移旧数据：`character_store::migrate_inline_avatar` 把 config 里的 dataURL 写成 `avatars/<id>.<ext>`、补一份 kv、把 `avatar` 换成 `🌸`，再回写 config。落盘失败就保持原样，不为了「干净」丢用户头像。
- `CharacterSelector` 读 kv 头像，迁移后角色管理页的卡片头像不变。

回归：`inline_avatar_is_migrated_to_file_and_kv`、`emoji_avatar_is_left_untouched`。

### 3. 发消息前每次都拉一次全量角色列表

在 2 的基础上，这仍是一次多余的 IPC。`useChat` 增加 5 秒配置缓存，创建/删除角色时显式失效（`invalidateCharacterConfigCache`）。

### 4. 删除角色后，500 ms 的待写队列会把旧消息写回磁盘

`chatStore` 的保存是 500 ms 合并写，待写队列按角色挂在 `pendingSaves`。如果在窗口内删除角色：`clearCharacterMessages` 先写空历史，500 ms 后定时器 flush，把队列里这个角色的旧数组又写回 `messages/<id>.json`——角色目录已被 `purge_character_data` 清掉，等于让聊天记录凭空复活。

修复：`clearCharacterMessages` 里 `pendingSaves.delete(characterId)`；`flushAllPending` 给 `chat:history` 补 catch（后端 Err 是 reject，原先会留未处理拒绝）。

回归：`round3-audit.test.ts` 的「清空角色消息后，500ms 的待写队列不能再把旧消息写回磁盘」。

### 5. webp / gif 头像读回来是坏图

`avatar:load` 原先只有 `jpg → image/jpeg`，其余一律 `image/png`。前端上传 webp（`image.ts` 是允许的）后，联系人详情/标题栏的头像 `<img>` 拿到的是「png 声明的 webp 数据」，直接空白。

修复：按扩展名映射 mime（png / jpeg / gif / webp）。回归：`avatar_webp_and_gif_roundtrip_keep_mime`、单元测试 `stored_extension_to_correct_mime`。

### 6. 快速切角色时，上一个角色的头像/拍一拍后缀会覆盖当前角色

`ChatWindow` 切角色时两个 `kvGet` 没有取消标记。A→B 连点时，A 的响应晚于 B 返回，就把 B 的头像和后缀盖成 A 的。

修复：effect 内 `cancelled` 标记，回调里先判断再 setState。这个坑在 `ContactDetail` 第二轮修过，`ChatWindow` 漏了同一处。

---

## 二、P1：交互与可用性

7. **用户头像两处仍在原图直传**。`TitleBar` 和 `SideNav` 用 `FileReader.readAsDataURL` 把原图直接塞进 kv，手机拍的 3–5 MB 照片 → base64 约 6 MB，写进 `userProfile.avatar`。第二轮把另外四个入口统一压到 256 px，恰好漏了这两个。现已改为 `fileToCompressedDataUrl(file, { size: 256, square: true })`，并补 `e.target.value = ''`（不清空时选同一张图不触发 change，用户会以为点了没反应）。

8. **右键菜单被抢**。消息气泡 `onContextMenu` 无条件 `preventDefault` 再引用，导致用户没法右键复制 AI 的回复。改为：有选中文字时放开系统菜单，空白处右键才当引用。

9. **点开会话会把时间刷成「现在」**。`ChatList.handleSelect` 为了同步预览文案调了 `updateLastMessage`，副作用是重写时间为当前时刻，点一次旧会话，列表时间就跳一次。预览在启动 `primeSession` 和收发消息时已经维护，这段删除。

10. **设置面板拖字号 = 连续整文件写盘**。滑块每动一次 `settings:update` 一次，后端是整文件读-改-写。改为 300 ms 合并写入 + 卸载时 flush，与 `userStore` 的昵称保存同一套策略。

11. **角色创建弹窗挂了两套 Esc 监听**。第二个绕过了 `creating` 判断，创建请求进行中按 Esc 会关弹窗，按钮停在「创建中…」且错误提示看不到。删掉重复的那一个。

12. **删除角色失败在界面上毫无反馈**。`ChatWindow` 原先只 `console.error`。新增顶部提示条（3.2 s 自动消失，`role="alert"`）。

13. **删除模式只能靠菜单退出**。补 Esc 退出并清空选中。

14. **错误文案缺三类高频报错**：余额不足（402 / insufficient / quota）、模型不存在（404 / model_not_found）、上下文超长（context_length / 413）。原先统一落到「发送失败: 原始 JSON」，用户看不懂也不知道下一步做什么。现在各给一句可执行的提示。

15. **搜索框 trim 不一致**。判空用 `keyword.trim()`，匹配用原串，输入前后带空格就一条也搜不到；同时把 `[emoji:xxx]` 这类占位消息排除，结果超过 20 条时明确提示「只显示前 20 条」。

16. **更新弹窗每次启动都弹同一个版本**。新增「跳过此版本」写 kv `skipped-update-version`，`App` 启动检查时比对；下载阶段补进度条（Tauri `Started` 取 contentLength，`Progress` 累加），拿不到总长时用不确定态动画而不是假 0%。

17. **角色页操作提示不消失**。`CharacterSelector` 的 notice 只能手动点掉，改为 4 s 自动淡出；`PROVIDER_LABELS` 改为从 `PROVIDERS` 派生，新接入商家不再显示原始 key。

18. **朋友圈入口是纯空白页**。保留入口，但把占位改成有解释的空状态（「朋友圈还没上线 / 这个入口先留着」），不再像坏页。

---

## 三、P2：样式与主题一致性

19. 深色主题下多处 hover 仍是写死的浅灰，一悬停就是白块：`contact-list__item:hover`、`chat-item:hover`、`titlebar__menu-btn:hover`、两个窗口按钮 hover、三处头像占位底色、红包已拆开态。全部改为 `var(--bg-hover)` / `var(--bg-secondary)`。

20. 粉色主题下创建角色的模板按钮/「创建」按钮仍是微信绿（写死 `#07C160`/`#06AD56`），与粉色主色打架。改为 `var(--primary-color)` / `var(--primary-hover)`，选中底色用 `color-mix` 跟着主色走。

21. 深色主题缺 `--text-link` 与 `--typing-color`，链接蓝在深底上对比不足。补 `#7A90BE` / `#808080`。

22. 设置面板「关于」还写着「前端 UI + 对话系统最小移植 / 其余系统由重写版后续接入」，是开发期文案。换成版本、数据存储（仅本机）、项目地址。

---

## 四、角色详情改为可编辑（1.0.9 追加）

用户要求补上「角色详情不能改模型 / API Key」。落在 `ContactDetail.tsx`，后端 `character:update` 本来就支持字段合并，不需要改命令层。

能改：名字、模型服务、模型、API Key、接口地址（仅自定义中转站）、性格特点、口头禅、人设描述。默认只读，点标题栏「编辑资料」进入表单，保存 / 取消并排，Esc 取消（保存中不响应）。

几个不显眼但必须处理的地方：

1. **人设里写死了旧名字**。`buildPersona` 生成的是「你是小薇，一个温柔体贴的恋人」，只改 `name` 字段的话模型会继续自称小薇。保存时把 persona 里的旧名整体替换成新名（用 `split/join` 而不是正则，避免名字里带特殊字符）。
2. **模型下拉会静默改掉旧值**。config 里的 model 可能已经不在 `PROVIDERS` 列表（旧型号/自定义中转站），`<select>` 找不到匹配项会显示空白并把第一项当值提交。现在把当前值补进选项列表，不匹配也能原样保存。
3. **清空 API Key 必须传 `null`**。后端是 `Option<String>`，传 `""` 会变成 `Some("")`，等于「有 Key 但是空的」，请求头仍会带一个空 Bearer。前端统一 `trim() || null`，`baseUrl`、`catchphrase` 同理。
4. **改完要立刻失效配置缓存**。`useChat` 有 5 秒角色配置缓存，不失效的话下一条消息仍用旧模型/旧 Key，用户会以为没保存成功。
5. **名字同步三处**。`chatListStore.sessions`（列表）、`chatSessionStore.currentSession`（聊天窗口标题/拍一拍）、后端 `config.yaml`。前两处新增 `updateSessionInfo` 同步，否则界面停在旧名字。
6. **快速切人时草稿串角色**。切换对象时重置 `editing / saving / saveError / showApiKey`，避免把上一个人的草稿留在表单里。
7. **商品化的空名字**：名字清空直接拦下并提示，不发请求。

测试 `src/renderer/__tests__/contact-detail-edit.test.tsx`（3 例）：改名+换模型+换 Key 的完整 payload、人设旧名替换、列表与当前会话名字同步、空名字不发请求、清空 Key 传 `null`。

---

## 五、明确没做的事（避免下次重复讨论）

- **朋友圈功能未实现**，只改了空状态文案。
- **每条消息气泡各带一个隐藏 `<input type="file">`**，用于点自己头像换图。合并成一个需要改组件契约，收益小于改动面，暂留。
- **`ChatItem` 每个会话仍有一次 kv IPC**。后端已从「读盘 + 解析」降为内存命中，剩下的只是 IPC 往返；要彻底消掉得加批量通道，暂不做。
- **删除确认仍是 `window.confirm`**，与自绘 UI 风格不一致，但行为正确、无数据风险。
- **流式打字节奏固定 100–300 ms/片**，长回复会偏慢。这是产品取舍，不是 bug。

---

## 六、文件与回滚

改动 37 个文件（+946 / −164），新增测试 `src/renderer/__tests__/round3-audit.test.ts` 与 `contact-detail-edit.test.tsx`。

改动前的原始文件备份在 `tmp/round3-backup/`（保持仓库相对路径），完整补丁 `tmp/round3-backup/round3.diff`，回滚步骤见同目录 `ROLLBACK.md`。注意角色详情的改动是在备份之后做的（`ContactDetail.tsx` + `chatListStore.ts` + `ContactList.css`），回滚时这三个文件要单独 `git checkout`。
