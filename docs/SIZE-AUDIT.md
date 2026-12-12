# 工程瘦身体检（2026-12-11，v1.7.0）

> 体检范围：安装包体积、renderer 产物体积、依赖冗余。原则：**只列有把握的项**，不动主题 / 插件契约白名单代码。数据全部本机实测，附复测命令。

## 一、现状实测

### 安装包

| 版本 | 大小 | 说明 |
|---|---|---|
| 1.4.2 | 7,523,409 B（7.17 MiB） | 内置表情入包前 |
| 1.5.0 起 | ≈11,557,163 B（11.02 MiB） | **+4.0 MB**：8 张内置表情 PNG `include_bytes!` 进 exe |
| **1.7.0** | **11,554,064 B（11.02 MiB）** | NSIS + updater 签名，`SetCompressor /SOLID lzma` 已是最高压缩 |
| **2.0.0-rc.1（当前）** | **9,281,553 B（8.85 MiB）** | P0 表情 PNG 量化（−2.28 MB）+ P1 tokio 收敛落地后实测；便携 zip 13,380,375 B（12.76 MiB） |

产物路径：`%CARGO_TARGET_DIR%\x86_64-pc-windows-gnu\release\bundle\nsis\`；归档 `C:\Users\admin\Desktop\Moli安装包\Xuyu-Setup-<版本>.exe`。

### renderer 产物（out/renderer，63 文件，1,499,391 B）

| 产物 | 大小 | 说明 |
|---|---|---|
| index-*.js | 429,328 B | 主 bundle（minify 后） |
| index-*.css | 111,233 B | 全量样式 |
| public/emoji/ | 935.6 KB（60 张 GIF） | 内置表情，单张 17–18 KB，已紧凑 |

### 仓库内大体积资产（不入安装包）

| 资产 | 大小 | 说明 |
|---|---|---|
| `assets/app-icon.png` | 1,434,301 B | 1024px 图标母版，仅构建期用 |
| `.icon-src/` | 2,506 SVG / 1.16 MB | lucide-static 图标包源（入库），构建生成 `Icons.tsx` |
| `src-tauri/resources/builtin-stickers/` | 8 × 512×512 PNG / **3,035,034 B** | **入包**，单张 329–538 KB |

## 二、依赖冗余扫描

| 生态 | 结论 |
|---|---|
| npm（7 个 runtime 依赖） | **无冗余**：yaml（5 处）、zustand（15）、@tauri-apps/api（9）、plugin-updater（2）、plugin-process（2）均有引用；devDeps 全部在用（vitest / jsdom / testing-library / vite / tsc） |
| Cargo（11 个依赖） | **无未使用依赖**：tokio（57 处）、base64（47）、zip（18）、chrono（6）、reqwest（6）、regex（3）、serde_yaml（3）、futures-util（1）均有引用；`zip` 已只开 `deflate` |
| NSIS 打包 | `installer-template.nsi` 已 `SetCompressor /SOLID lzma`，无压缩优化空间 |

## 三、可执行优化清单（按性价比排序）

### ✅ P0：压缩内置表情 PNG（**已落地**，资源体积 −75%）

`src-tauri/resources/builtin-stickers/*.png` 为 512×512 RGBA，单张 330–538 KB，明显未压满（渐变+噪点的插画 PNG 经量化通常可到 1/4–1/5）。

- 做法：用 upng-js（纯 JS）128 色量化后**同名同路径覆盖**，`include_bytes!` 不需要改代码。
- 实测：8 张合计 3,035,034 → 754,923 B（−75%）；视觉抽查 sleep / happy 全尺寸无明显色带。
- 验收：`cargo test -- --test-threads=1` 134 全绿（含 sticker_store 播种用例）；安装包实测体积在 2.0.0-rc 出包时回填。

### ✅ P1：tokio features 从 `full` 收敛（**已落地**）

`Cargo.toml` 当前 `tokio = { features = ["full"] }`，实际只用了 rt / macros / time / io / net / sync 级别能力（57 处引用集中在 HTTP 流式与异步命令）。
- 实际收敛为 `["rt-multi-thread", "macros", "fs", "time", "io-util", "net", "sync"]`（比原清单多补 `"fs"`：plugin.rs / chat.rs 有 `tokio::fs` 读写）。
- 验收：cargo check + 全量 `cargo test -- --test-threads=1` 134 全绿；不改任何运行逻辑。

### 🔶 P2：主 bundle 代码分割（首屏 JS 减少，属中性重构）

`index-*.js` 429 KB 单包。插件中心（PluginCenter.tsx 38.8 KB 源码）、设置面板、朋友圈等面板可用 `React.lazy` 按需加载，首屏 JS 预计降 30–40%。
注意：涉及组件挂载方式调整，建议单独一轮做并补加载态测试，不与功能改动混提。

### 🔸 P3：仓库资产瘦身（不影响安装包，仅克隆体积）

- `assets/app-icon.png`（1.43 MB）可用 oxipng 压到 ~500 KB，或保留母版但在 README 注明仅构建期使用。
- `public/emoji/` 60 张 GIF（935 KB）已紧凑；如继续压需转 APNG/WebP 并改加载格式，收益有限，**不建议**。

## 四、复测命令

```powershell
# 安装包 / 产物体积
Get-Item "C:\Users\admin\Desktop\Moli安装包\Xuyu-Setup-<版本>.exe" | Select-Object Length
Get-ChildItem out\renderer -Recurse -File | Measure-Object Length -Sum
Get-ChildItem src-tauri\resources\builtin-stickers -File | Measure-Object Length -Sum

# 依赖引用核查（npm）
# 见 CONTRIBUTING.md 测试要求；Cargo 侧 grep 各 crate 名计数即可
```

## 五、边界说明

- **不动**：主题 / 插件契约白名单代码（manifest 校验、CSS 变量白名单、`.xuyu-plugin` 格式）、`stubs.rs` 空桩系统、运行时数据目录结构。
- P0 仅动资源文件、P1 仅动 Cargo feature 列表，均不改业务代码，符合「只列有把握的项」。
