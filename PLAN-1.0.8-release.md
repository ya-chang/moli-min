# Moli 1.0.8 发布计划

现状：两轮审计（18 + 19 项修复）共 53 个文件改动全部未提交；GitHub Release / latest.json 仍是 1.0.7。
目标：清掉剩余构建缓存 → 版本升 1.0.8 → 全量验证 → NSIS 签名打包 → 归档 + latest.json → 提交推送 + GitHub Release。

## Phase 1 磁盘清理（"顺便清空其他的"）

| 对象 | 现状 | 动作 |
| --- | --- | --- |
| `D:\moli-cargo-target` 残余（x86_64 交叉产物 7.2G + release 1G） | 旧构建缓存 | `scripts/clean-target.ps1 -IncludeRelease` + 删交叉产物目录（截断法，删除被系统拦） |
| `C:\moli-cargo-target` 5.1G | 本轮为绕开 D 盘满临时建的测试缓存 | 同上 `-Target 'C:\moli-cargo-target'` |
| `D:\moli-temp`、`D:\moli-v8-coverage`、tmp 一次性脚本 | 垃圾 | 删 |
| 回收站 | 未知 | 清空（递归删 SID 目录，上次验证可行） |
| `src-tauri/.cargo/toolchain`（738MB） | 构建必需 | **保留，绝不删** |

注意：D 盘删除被系统层拦（File.Delete 假成功），一律走截断释放簇；脚本只碰指定 target 目录，不递归、不通配。

## Phase 2 版本与文档

1. `node scripts/bump-version.js <conf> <pkg> 1.0.8`（三处版本源，stdout 纯版本号）
2. CHANGELOG.md 加 `[1.0.8]`：两轮审计共 37 项修复的用户可感知摘要（去重吞字、并发丢键、头像路径穿越、历史误清空、kv 膨胀、深色主题、创建失败提示、Esc/键盘可达等）
3. AUDIT-2026-12-08.md / -round2.md 保留为审计记录

## Phase 3 全量验证（改完必跑）

```
cargo test --manifest-path src-tauri/Cargo.toml -- --test-threads=1   # 目标 ≥85
npm run test && npm run typecheck && npm run build:renderer           # 目标 75/75, exit 0
```

CARGO_TARGET_DIR 指向 D（缓存已清，全新编译，预计 10 分钟内）。

## Phase 4 打包

```
NSIS_PATH=…/NSIS-3.13/Bin  TAURI_SIGNING_PRIVATE_KEY=…  npm run tauri build -- --bundles nsis
```

- 产物：`D:/moli-cargo-target/x86_64-pc-windows-gnu/release/bundle/nsis/`
- 复制 `Moli-Setup-1.0.8.exe` + `.sig` → `C:\Users\admin\Desktop\Moli安装包\`
- `node scripts/make-latest-json.js` 刷新 latest.json（更新端点 raw.githubusercontent main）

## Phase 5 提交与发布

1. git add 全部（两轮改动 + 测试 + 审计文档 + scripts/clean-target.ps1）→ 一个 commit「Release v1.0.8」→ push main
2. 本机 curl + PAT 建 GitHub Release v1.0.8，上传 exe + .sig（MCP token 无建仓权限，走命令行）
3. 校验 latest.json 里的 url / signature 与 Release 资产一致
4. 工作记录写入 `.workbuddy/memory/2026-12-08.md`

## 风险

- 全新 release 交叉编译耗时较长（后台跑，不阻塞）
- C 盘可用 12.3G，构建如误落 C 盘会挤爆——严格 `CARGO_TARGET_DIR=D:/moli-cargo-target`
- latest.json 推到 main 后更新立即生效，必须在 exe/sig 上传完成后才 commit push
