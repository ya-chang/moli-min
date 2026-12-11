# 贡献指南 · Contributing

感谢你对 **絮语 Xuyu**（本地优先的开源 AI 陪伴桌面应用）的兴趣！本文档说明开发环境、提交规范与测试要求。

## 开始之前

- 先搜 [Issues](https://github.com/ya-chang/xuyu/issues) 避免重复；大改动建议先开 Issue 讨论。
- 插件（主题包 / 提示词包 / 表情包）**不在本仓库提交**，请到社区仓库 [`ya-chang/xuyu-plugins`](https://github.com/ya-chang/xuyu-plugins)（含开发指南与校验 CLI）。

## 开发环境

- Windows x64 + Node.js 22.x + rustup stable（`x86_64-pc-windows-gnu`）
- 首次克隆后运行 `setup-toolchain.bat`（把随项目 llvm-mingw 工具链加入 PATH），重开终端
- `npm install` 后即可 `npm run tauri dev`

详细环境说明见 [README · 快速开始](./README.md#快速开始)。

## 开发规范

- **不碰主题 / 插件契约白名单代码**（`src-tauri/src/plugin/` 的 manifest 校验、CSS 变量白名单、`.xuyu-plugin` 格式），改动会破坏已发布插件兼容性；确需变更必须开 Issue 先讨论并同步社区仓库规范。
- **密钥不进仓库**：签名私钥、SFTP 凭据、API Key、token 一律留在本机（`.gitignore` 已覆盖 `*.key` / `.env` 等），提交前自查。
- **界面图标只用图标包**：`.icon-src/`（lucide-static）+ `gen-icons.js` 生成 `Icons.tsx`，新 UI 不得引入字符图标。
- 前端遵循现有组件 / hooks / stores 分层；样式用 CSS 变量（主题可覆盖的值走白名单变量）。
- Rust 侧命令层 `commands/` 只做参数校验与调度，业务在 `engine/` / `store/` / `plugin/`。

## 测试要求（测试只增不减）

提交前必须全绿：

```bash
npm run typecheck        # tsc --noEmit
npm run test             # vitest（当前基线 193 用例 / 35 文件）
cd src-tauri && cargo test -- --test-threads=1   # 当前基线 134 用例（必须串行）
```

- 新功能请补对应测试（前端 vitest / 后端 cargo），**测试数量只增不减**；基线数字以 [`TEST_REPORT.md`](./TEST_REPORT.md) 为准。
- 契约测试共享临时目录，cargo 必须 `--test-threads=1` 串行执行。
- 构建完成后请用 `scripts/clean-target.ps1`（截断法）清理 cargo 构建缓存。

## 提交规范

- 提交信息用简洁的中文或英文祈使句，说明「改了什么、为什么」，例如：
  - `fix: 修复思考块折叠状态未持久化`
  - `feat: 市场卡片增加分类计数`
  - `docs: README 补数据目录说明`
- 一个提交只做一件事；PR 描述里写清改动点、测试结果（贴门禁输出摘要）与影响范围。
- 版本号由维护者统一通过 `scripts/bump-version.js` 递增，贡献者无需改动。

## Pull Request

- 使用 [PR 模板](./.github/PULL_REQUEST_TEMPLATE.md) 填写。
- CI（`.github/workflows/ci.yml`）会跑类型检查与测试，请保持全绿。
- 涉及 UI 的 PR 请附截图或动图。

## 报告 Bug / 提需求

用模板开 Issue：[Bug 报告](./.github/ISSUE_TEMPLATE/bug-report.yml) / [功能建议](./.github/ISSUE_TEMPLATE/feature-request.yml)。安全相关问题请勿公开开 Issue，直接邮件联系维护者。

## License

贡献即表示同意以 [MIT](./LICENSE) 协议发布你的代码。
