# v1.2.0 「絮语 Xuyu」迁移计划

> 状态：**已执行**（2026-12-09 提前于原计划 2027-01 中旬完成，用户指示先行迁移）。执行结果见 CHANGELOG `[1.2.0]`。
> 命名结论来自 grill-me 共识轮：中文名「絮语」，英文 Xuyu，副题「本地优先的 AI 陪伴桌面应用」。撞名初查已排除 Moli（球藻君MOLI / MG MOLI）、伴星、寄居蟹、仓鼠、青梅等候选；Xuyu/絮语 无已知占用（非正式商标检索，执行前建议再查一次商标网）。

## 0. 迁移原则

1. **一次性**：品牌名、仓库名、appId、文档、发布物料在 v1.2.0 一个版本内全部切换完毕，不做半新半旧的过渡版本。
2. **数据零丢失**：升级用户的角色、聊天记录、插件、设置全部无缝迁移（首启数据迁移，见 §2）。
3. **更新链不断**：已安装的 1.1.x 用户能通过内置 updater 直接升到 1.2.0，不需要手动重装。
4. **可回滚**：每一步都有对应撤销方式（§6）。

## 1. 迁移清单（按执行顺序）

### A. 代码内品牌切换（半天）

| 项 | 现状 | 目标 |
|---|---|---|
| `tauri.conf.json` `productName` | `Moli Min` | `絮语 Xuyu`（安装包名变 `Xuyu-Setup-1.2.0.exe`） |
| `tauri.conf.json` `identifier` | `com.moli.min` | `app.xuyu.desktop`（**决策点 D1**，见 §4） |
| 窗口标题 | `Moli` | `絮语 Xuyu` |
| `src/shared/constants.ts` `APP_NAME` | 已是 `絮语`（1.1.4 改） | 无需动 |
| 仓库内旧品牌字样 | README/HANDOFF/脚本中的 Moli Min | 全部替换；历史文档（AUDIT-*、PROMPT-*）保留 |
| 品牌色 / 碰一碰 | 1.1.4 已完成 | 无需动 |

### B. appId 迁移 + 首启数据迁移（1 天，唯一有真实风险的部分）

现状：数据根目录 = `tauri::Manager::app_data_dir()` = `%APPDATA%\com.moli.min\`（`src-tauri/src/store/paths.rs` 的 `init()` 绑定），内含 角色配置 / 消息 / kv.json / avatars / plugins / memory / emotions / assets。

方案（若 D1 决定迁 appId）：

1. `paths::init()` 里加一次性迁移：新目录（`%APPDATA%\app.xuyu.desktop\`）不存在或为空、且旧目录 `%APPDATA%\com.moli.min\` 存在 → **整体 move**（同盘 rename，秒级）；目标已存在则不覆盖、跳过并记日志。
2. 幂等标记：迁移完成后写 `migrated-from-com.moli.min` 标记文件，防止重复执行。
3. 失败回退：move 失败时保留旧目录原样，应用用新目录空启动，不崩溃；下次启动重试。
4. 测试：`paths.rs` 补 3 个用例（迁移执行 / 幂等跳过 / 目标已存在不覆盖），串行跑。
5. **开发态**注意 `paths.rs:18` 已有"仓库 data/ → app_data_dir"的迁移逻辑，新迁移放在它之后，避免两条链打架。

### C. GitHub 仓库改名（半小时）

1. REST API `PATCH /repos/ya-chang/moli-min` → `xuyu`（GitHub 自动 301 重定向旧 clone / raw / release URL，star、issue、Release、Actions 全保留）。
2. `latest.json` 重新生成（下载 URL 用新仓库名）并提交 main——**必须**，否则 updater 清单里是旧 URL（虽有重定向，但不长期依赖它）。
3. README / HANDOFF / `xuyu-plugins` 文档里的仓库链接改新名。
4. 本地 `git remote -v` 自动跟随重定向，无需改；CI workflow 无需改（相对路径）。
5. `ya-chang/xuyu-plugins` **不动**（名字已就位）。

### D. 安装与更新链连续性（1 天）

风险：productName 从 `Moli Min` 变 `絮语 Xuyu` 后，NSIS 的安装目录、开始菜单、卸载注册表项都跟着变——updater 静默装新版时会当"另一个产品"安装，旧版残留成孤儿。

对策（三选一，推荐 a）：
- **a. 新安装包内置旧版清理**：NSIS 脚本加一段——安装时检测旧产品卸载项（`com.moli.min` / `Moli Min`）存在则先执行其卸载（静默），再装新版。数据目录不受卸载影响（卸载默认不删 `%APPDATA%` 数据），再由 §B 的首启迁移接管。
- b. Release 文案 + 更新弹窗说明写"请先手动卸载旧版"（体验差，不推荐）。
- c. productName 内部保持不变、只改展示文案（迁移不彻底，违背一次性原则，不推荐）。

更新链核对清单：
- [ ] 1.1.4 客户端 `check()` → 旧 URL `raw.githubusercontent.com/ya-chang/moli-min/main/latest.json`（重定向到新仓库）→ 返回 1.2.0 清单 → 下载新安装包 → 静默安装（含旧版清理）→ 重启 → 首启数据迁移。全链路本机回环实测一遍（README「本机回环验证」方法）。
- [ ] 签名密钥**沿用**现有 `moli-min.key`（`.sig` 链不断；改名不影响签名有效性；私钥路径与 gitignore 不动）。**决策点 D2**。

### E. 归档 moli-upstream（十分钟）

- GitHub `ya-chang/moli-upstream`（或其实际名字）打 **Archive** 标（REST API `PATCH /repos/:owner/:repo` `archived: true`），README 顶部加"已冻结归档，主线在 xuyu"横幅。
- 本地 `C:\Users\admin\Desktop\moli\moli-upstream` 保持只读基线，README「回滚」一节的引用改新名。

### F. 发布物料（1 天）

- GitHub Release **v1.2.0** 文案（改名公告 + 数据迁移说明 + 更新方式）。
- 3 分钟演示动线脚本：创建角色 → 聊天（碰一碰彩蛋）→ 换主题 → 装插件（xuyu-plugins 市场）→ 本地数据导出。全程有 B 案兜底（本地数据 + 已装插件）。
- 现场备份清单：安装包 ×2（U 盘 + 云盘）、录屏兜底、演示数据包（预置角色 + 预装插件 + 预置聊天记录）。
- 演示稿 / 答辩材料 / 求职作品集页面统一换品牌。

## 2. 风险表

| 风险 | 等级 | 缓解 |
|---|---|---|
| appId 迁移丢数据 | **高** | §B 整体 move + 幂等标记 + 失败保旧目录 + 3 个回归用例；执行前手工备份 `%APPDATA%\com.moli.min` |
| NSIS 产品更名孤儿残留 | 中 | §D-a 安装器内置旧版清理；本机升级实测 |
| 仓库改名后旧 URL 失效 | 低 | GitHub 全量 301；`latest.json` 立即用新 URL |
| updater 跨产品名升级失败 | 中 | 全链路回环实测（§D 核对清单） |
| 商标/撞名复现 | 低 | 执行前商标网复查「絮语」9/42 类 |
| CI / webhook 丢配 | 低 | 仓库改名不影响 Actions；改名后人工看一眼 workflow 状态 |

## 3. 工作量与排期

| 阶段 | 内容 | 工时 |
|---|---|---|
| D-2 | A 品牌切换 + B 数据迁移 + 测试 | 1.5 天 |
| D-1 | C 仓库改名 + D 安装/更新链实测 | 1 天 |
| D 日 | E 归档 + F 发布物料 + Release v1.2.0 | 1 天 |
| 合计 | | **约 3.5 天**（单人），预留 0.5 天缓冲 |

时间盒：2026-12-09 起约 5 周，v1.2.0 目标 **2027-01 中旬**。

## 4. 待确认决策点

- **D1（appId 是否随迁）**：推荐**迁**（`app.xuyu.desktop`）+ 首启数据迁移，一次痛完；保守方案是 appId 不动只改展示名，v1.3.0 再迁。
- **D2（签名密钥）**：推荐**沿用**现有密钥；若想品牌彻底切割可换新钥对，代价是必须让旧版信任新公钥（做不到，会断链），所以实际上只能沿用。
- **D3（仓库名）**：推荐 `ya-chang/xuyu`；备选 `xuyu-desktop`（若想给"絮语"生态留主名空间）。

## 5. 与共识的关系

- 本迁移 = 共识第 ⑥ 条的完整展开；⑦（1 月中旬 v1.2.0 Release + 3 分钟演示 + 现场备份）的物料部分并入 §F。
- 迁移**不改变**四支柱定位、两层制（探索仓 / 主线三问准入）、"1 月中旬前移动端不做"的约束。

## 6. 回滚

| 步骤 | 回滚方式 |
|---|---|
| 品牌切换（A） | git revert 对应 commit |
| 数据迁移（B） | 旧目录 move 前的整包备份还原；标记文件删除后重试逻辑可重跑 |
| 仓库改名（C） | GitHub 改名可再次改回（301 反向跟随） |
| Release v1.2.0 | 保留旧 Release；`latest.json` 回滚提交到 1.1.4 版本即可让 updater 停在旧版 |
| NSIS 旧版清理（D-a） | 清理段逻辑包在 `If` 里，可整段禁用；卸载动作本身不动数据目录 |
