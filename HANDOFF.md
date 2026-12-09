# HANDOFF：moli-min 交接状态

> 这是给"新对话"的入口文件。**状态以 `git log` 和实际运行为准**，本文件只是指路，不是权威。
> 每次收工前更新本文件的「当前状态」和「下一步」，不要改任务书（PROMPT-*）。

## 当前状态

- 版本：**1.1.2**（`package.json` / `src-tauri/tauri.conf.json` / `src-tauri/Cargo.toml` 三处）
- HEAD：`fae93bd Release v1.1.2: fix IPC params bridge, token/context UI, unified character form`
- 工作区：**有未提交改动**（本轮代码优化，见「已经做完的」末尾；另 `HANDOFF.md` 本身仍是 untracked）
- 上一个大版本 1.0.9 已发布到 GitHub Release，1.1.x 的发布状态需现场核实（`latest.json` 指向哪个版本）

## 已经做完的（1.1.x）

- 插件系统：`src-tauri/src/plugin/`（mod / theme / prompt_pack）+ `commands/plugin.rs`
  - zip 安装、manifest 校验、zip-slip 与体积白名单、安装回滚
  - 主题包（变量白名单、气泡九宫格、背景、字体）、主题单选
  - 提示词包（单角色生效）、本地包导出
  - 卸载/禁用前检查角色引用
- 插件中心页：`components/plugins/PluginCenter.tsx`（已安装 / 市场两页签）、`PluginInstallDialog.tsx`
- 服务商外置基础：`router.rs` 改动 + token/context UI
- 提示词变量：`lib/promptVars.ts`、`lib/promptAssembly.ts`
- 测试：`plugin-center` / `plugin-prompt` / `plugin-store` / `plugin-theme`

## 本轮优化（未提交）

- 前端：`tokenUsage.formatTokensExact` 修复「114 / 128k」单位不一致 → 现显示 `≈114 / 128,000`（带千分位）；`InputArea` 历史 token 改用 `useMemo`，清掉无用 `void characterId` 与 `.catch` 缩进
- 后端：`router.rs` 空 apiKey 时不再发 `Authorization: Bearer ` 空头（与 provider probe/models 一致）；`chat.rs` 导出过滤拍一拍/表情/红包，不再导出 `[emoji:xxx]` 占位
- 验证：`npm run typecheck` ✅、`npx vitest run` 122 通过 ✅、`cargo test` 104 通过 ✅（构建后已清 cargo 缓存）

## 已知欠账

1. **CHANGELOG 没有 1.1.0 / 1.1.1 / 1.1.2 的记录**，顶部还停在 `[1.0.9]`。下一轮开工先补。
2. 1.1.x 的测试基线未记录在 `TEST_REPORT.md`（仍是 1.0.9 的 90 rust / 82 vitest）。跑一遍实测再写。
3. `README.md` 与 `INSTALL_AND_DATA.md` 里可能还没有插件系统的说明。

## 下一步候选（按性价比）

1. 补 CHANGELOG 1.1.x + 重跑基线（半小时，先把账对上）
2. 写一个示例插件包（主题 + 提示词各一个）放进仓库，给别人当模板，也是答辩演示素材
3. `registry.json` 填真实条目，验证市场页能拉到
4. 插件包版本更新提示（"有新版本"标记已有的话，验证实际能不能装）

## 环境与命令

工程根：`C:\Users\admin\Desktop\moli\moli-min`（Windows，Tauri 2 + React + Vite）。

```powershell
npm run typecheck
npx vitest run
npm run build:renderer        # 注意：没有 npm run build

cd src-tauri
$env:CARGO_TARGET_DIR='D:\moli-cargo-target'
$env:PATH="C:\Users\admin\Desktop\moli\moli-min\src-tauri\.cargo\toolchain\bin;C:\Users\admin\.cargo\bin;" + $env:PATH
& 'C:\Users\admin\.cargo\bin\cargo.exe' test -- --test-threads=1
```

坑：

- cargo 不在默认 PATH，用绝对路径 `C:\Users\admin\.cargo\bin\cargo.exe`
- `cargo test` 前台会超时，必须后台跑 + 输出重定向到日志文件
- 契约测试共享全局 `paths::base()`，**必须串行**（`-- --test-threads=1`）
- 每次构建完清缓存：`pwsh -NoProfile -File scripts/clean-target.ps1 -Target 'D:\moli-cargo-target'`
- 打包：`pwsh -NoProfile -File scripts/build-release.ps1`（归档到 `C:\Users\admin\Desktop\Moli安装包`、刷新 latest.json、自动清缓存）
- 版本：`node scripts/bump-version.js src-tauri/tauri.conf.json package.json <版本>`

## 硬约束

- 不递归删目录、不用通配符删除
- 不动 `knowledge` 与 `data/` 目录
- Git 提交前不要 push 未经确认的内容；发布等用户明确指令
- 数据目录 `%APPDATA%\com.moli.min\`

## 文档索引

| 文件 | 用途 |
| --- | --- |
| `PROMPT-1.1.0-plugin-system.md` | 1.1.0 插件系统的任务书（已完成，留作设计依据） |
| `CHANGELOG.md` | 版本变更，缺 1.1.x |
| `TEST_REPORT.md` | 测试基线，停在 1.0.9 |
| `AUDIT-2026-12-08-round3.md` | 第三轮审计（存储/头像/交互） |
| `ACCEPTANCE.md` | 验收清单 |
| `INSTALL_AND_DATA.md` | 安装与数据目录说明 |
| `ROLLBACK.md` | 回滚 |
