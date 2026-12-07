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
