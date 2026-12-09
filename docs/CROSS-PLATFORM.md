# 跨平台技术验证笔记（macOS / Linux）

> 状态：**仅为规划与验证清单，本轮不写跨平台代码**（共识：2027-01 中旬前移动端不做，跨平台后续推进，本轮只做技术验证笔记）。
> 范围：把 moli-min（絮语 Xuyu）从 Windows-only 推到 macOS / Linux 需要核实的每一项，按「现在什么样 → 对面平台要什么 → 怎么验证」记录。

## 1. 现状盘点（Windows 侧的事实）

| 项 | 现状 |
|---|---|
| 桌面壳 | Tauri 2.x（`tauri` / `tauri-build` / `wry` / `tao`） |
| Rust 目标 | `x86_64-pc-windows-gnu`，链接器/ar/dlltool 随项目走 `src-tauri/.cargo/toolchain/bin/`（llvm-mingw），`setup-toolchain.bat` 注入用户 PATH |
| 前端 | React 19 + TS 5 + Vite 6 + Zustand 5，纯 Web 渲染，无原生 UI 依赖 |
| WebView | WebView2（Windows 系统组件，运行时缺失报 `0x80040c01`） |
| 打包 | NSIS（`Moli-Setup-x.y.z.exe`）+ MSI，`bundle.targets = ["nsis","msi"]` |
| 更新 | `tauri-plugin-updater` + minisign 签名（`.sig`），`latest.json` 发布到 GitHub Release |
| 数据 | 本地 JSON（`data/`：角色配置、消息、kv.json、avatars/），无外部数据库、无云同步 |
| 外壳功能 | 自绘标题栏（拖拽区）、最小化/最大化/关闭、单实例、通知（`tauri-plugin-notification`） |

## 2. 按平台的验证清单

### 2.1 macOS（arm64 优先，x86_64 兼容）

- [ ] **工具链**：目标换成 `aarch64-apple-darwin`；废弃 windows-gnu + llvm-mingw 那套，改用 Xcode Command Line Tools（`clang`/`ld`）。`src-tauri/.cargo/config.toml` 里的 linker/ar 段需要按平台条件化，不能写死 mingw 路径。
- [ ] **WebView**：WKWebView（系统自带，无运行时安装问题）；重点验证 CSS 差异——自绘标题栏在 macOS 要不要保留（红绿灯按钮 vs 自绘三键），拖拽区 `TAURI_DRAG_RESIZE_WINDOW` 在 WKWebView 的行为。
- [ ] **打包**：`bundle.targets` 加 `"app"` + `"dmg"`；产物签名（Developer ID）+ 公证（notarization），否则 Gatekeeper 拦截。updater 签名密钥与 Windows 分开维护。
- [ ] **菜单/快捷键**：`muda` 菜单在 macOS 顶部栏；`Ctrl` → `Cmd` 的快捷键映射（Enter 发送、Shift+Enter 换行、Ctrl+F 搜索）。
- [ ] **数据路径**：`paths::base()` 若用 `%APPDATA%` / `dirs` 类路径，macOS 是 `~/Library/Application Support/...`；确认 `dirs` crate 用法跨平台一致，`INSTALL_AND_DATA.md` 的数据位置说明要按平台分节。
- [ ] **通知**：`tauri-plugin-notification` 在 macOS 需要通知权限授权（首次弹系统授权框）。

### 2.2 Linux（Ubuntu 22.04+ / Fedora 为基准）

- [ ] **WebView**：webkit2gtk-4.1（发行版包 `libwebkit2gtk-4.1-dev`）；构建期与运行期依赖都要写进 README，缺失时的报错兜底。
- [ ] **工具链**：目标 `x86_64-unknown-linux-gnu`，系统 gcc 即可；`config.toml` 同样条件化。
- [ ] **打包**：`deb` + `AppImage`（Tauri 2 支持）；AppImage 便于"免安装绿色版"叙事，deb 进软件源。
- [ ] **托盘/窗口**：Wayland 与 X11 下自绘标题栏、窗口阴影表现不同；无边框窗口在部分 WM 下最大化行为异常，需实测 GNOME/KDE 各一遍。
- [ ] **数据路径**：`~/.local/share/...`（`dirs::data_dir`），遵守 XDG。

### 2.3 两端共同

- [ ] **updater 签名**：每个平台独立的 minisign 密钥对；`latest.json` 需要带平台字段（Tauri 2 updater 的 `platforms` map），发布脚本 `build-release.ps1` 要拆成按平台的构建矩阵。
- [ ] **CI**：`.github/workflows/` 加 `macos-latest` / `ubuntu-latest` matrix；Windows 的 `cargo test -- --test-threads=1` 串行约定在其他平台是否仍必要（契约测试共享临时目录，与平台无关，保留）。
- [ ] **测试**：vitest 不受影响；Rust 侧 `paths::base()` 临时目录、文件锁、`fs` 路径分隔符全部跑一遍；`chat.rs` 导出、`character_store` 迁移逻辑含路径拼接，重点回归。
- [ ] **7MB 轻量叙事**：实测三平台安装包体积（macOS .app 打 dmg 后、Linux AppImage），若某平台显著膨胀，在发布页按平台标注。

## 3. 风险与顺序建议

1. **最高风险：自绘标题栏 + 无边框窗口**——三平台窗口管理器行为差异最大，建议最先做 macOS 的窗口壳验证（半天可出结论）。
2. **次高风险：updater 签名/公证链**——macOS 公证需要 Apple Developer 账号（$99/年），是唯一有金钱/账号前置的项，提前决定要不要买。
3. **低风险：前端**——纯 Web 技术栈，CSS 已用主题变量，预计只需微调。
4. **建议顺序**：macOS 窗口壳验证 → macOS 打包+公证 → Linux 打包 → CI 矩阵 → updater 多平台。合计约 2~3 周（单人），放在 v1.2.0 发布之后。

## 4. 明确不做（本轮）

- 移动端（Android / iOS）——共识时间盒内不启动。
- 云同步 / 账号体系——"本地数据"是四支柱之一，跨平台不改变这一点；多设备同步留作插件市场生态课题。
