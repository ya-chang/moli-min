#莫里敏

Moli 最小版：保留 Fluent 风格聊天界面与对话系统，用 Tauri 2 (Rust + WebView2) 替代 Electron 运行时壳。相对于上游 `莫利上游` 的完整版（含音乐、插件、TTS、通知、社交等 15 个系统），本仓库只实现 UI + 对话链路，其余系统全部以空桩保留接口位置；1.0.2 起移除 vision（视觉模型）与 proactive（主动消息）两项。

## 技术栈

| 层 | 选型 |
|---|---|
|桌面壳|Tauri2(`陶里` 2.x、`@tauri-apps/api` 2.x） |
| 后端 | Rust（stable，`x86_64-pc-windows-gnu` 目标，随项目 llvm-mingw 工具链） |
| 前端 |react19+TypeScript5+Vite6+Zustand5|
| 窗口 | WebView2（Windows 系统组件） |
| 数据 | 本地 JSON（角色配置、消息、KV），无外部数据库 |

## 视觉标本实验（已于 1.0.7 移除）

1.0.5 曾在 TitleBar / SearchBar / ChatList / ChatWindow / MessageBubble / SettingsPanel 等组件落地六个视觉标本（p14/p16/p24/p25/p29/p30），配套 src/renderer/anim/ 动画基础设施。2026-12-08 按交付精简要求**全部移除**，组件恢复到 1.0.4 基线；仅保留与该实验无关的三项修复：内部版本号自动派生、NSIS 覆盖安装不弹卸载询问、设置面板滑动不拖动整窗。标本源码仍保留在工作区 tmp/specimens-source/repo/packs/ 供参考，不参与构建。

## 环境要求

- **Node.js**：22.x（实测 v22.23.4 / npm 10.9.9），需支持 ESM 与 `import.meta`。
- **生锈**：rustup stable，目标三元组 `x86_64-pc-windows-gnu`。链接器、ar、dlltool 全部随项目放在 `src-tauri/.cargo/工具链/bin/`，无需本机安装 MSVC。
- **WebView2运行时**：Windows上需已安装MicrosoftEdge webview2runtime(观测158.0.470.61)。未安装时会报`0x80040c01`，可从微软官网下载 Evergreen Runtime Bootstrapper 安装。
- **Windows**：仅 Windows 目标；`bundle.targets` 为 `MSI` 与 `NSIs`。

## 首次配置工具链

`src-tauri/.cargo/config.toml` 里的 linker/ar 走相对路径，但 `windows-sys`、`停车场核心` 等 crate 的 build script 会按 PATH 查找 `dlltool.exe` / `windres.exe`，Cargo 的 `[env]PATH` 对 build script 进程不生效，因此必须把工具链 bin 落到真实的用户 PATH 上。

在项目根目录执行（幂等，可重复运行）：

```蝙蝠
setup-toolchain.bat
```

它校验 `x86_64-w64-mingw32-gcc.exe` / `llvm-ar.exe` / `dlltool.exe` 是否存在，并把 `src-tauri\.cargo\toolchain\bin` 追加到当前用户 PATH。**运行后需重开终端 / IDE** 才能继承新 PATH。

若已运行的 bash 会话不想重开，手动注入：

```
#莫里敏
```

猛击

在项目根目录（`moli-min/```猛击）：

```猛击
npm安装编号安装前端委托(Tauri转变后已移除电子/电子-维特)
npm run dev:vite            # 仅启动 Vite 渲染进程（http://localhost:5173）
npm run build:renderer#构建前端到out/renderer/
npm run typecheck           # TypeScript 全量类型检查
npm run tauri dev           # Vite + Tauri 联合开发（自动执行 beforeDevCommand）
npm run tauri build         # 构建 Release 并产出 msi / nsis 安装包
```

Rust 侧单独验证（在 `src-tauri/` 目录，需先注入 PATH）：

```猛击
cargo check
cargo test                  # 全量单元测试 + 集成测试（数量以 TEST_REPORT.md 实测为准）
货物建造--放行

```

##目录结构

```
moli-min/
├--src/
 技术栈
import.meta
`
`
├── src-tauri/
│├--src/
│   │   ├── commands/        # Tauri commands（chat / character / settings / avatar / extra）
││├--引擎/#对话引擎：路由器/采样/质量/人性化/意图/分割器/存根
│   │   ├── store/           # 本地 JSON 存储与角色/模型数据结构
││├--lib.RS#Tauri应用装配与命令注册
│   │   └── main.rs          # 入口
│├--.cargo/
│   │   ├── config.toml      # GNU 目标 + 相对路径 linker/ar
│   │   └── toolchain/bin/   # 随项目 llvm-mingw ucrt 工具链（约 738 MB）
│├--icons/#32/128/256/1024 PNG与多尺寸ico
│├--能力/#Tauri权限声明
│   └── tauri.conf.json      # 窗口 / CSP / bundle 配置
├── out/renderer/            # 前端构建产物（tauri.conf.json 的 frontendDist）
├── data/                    # 运行时生成：角色配置 / 消息 / KV / 日志
├── tmp/                     # 各轮改动前的备份与工具，约 1.4 MB，暂不删除（见「回滚」）
├── setup-toolchain.bat      # 工具链 PATH 初始化
└── vite.config.ts           # 前端构建配置（outDir = out/renderer）
```

## 14 个空桩系统

以下系统在 `src-tauri/src/引擎/stubs.rs` 中只有类型与 trait 默认实现，调用方（`chat_engine.rs`）的桩调用行保持原样，不实现、不重写、不补全：

`内存`、`学习`、`情感`、`知识`、`筛选`、`音乐`、`意识`、`tts`、`插件`、`emojis`、`social`、`备份`、`商店`、`通知`。

> 1.0.2 已移除 `视野`（前端图片理解 UI + 后端 image_url 分支）与 `积极主动的`（主动消息 UI + tick 桩），两项功能不再提供。

对应的前端入口（音乐、插件、TTS、emoji、通知等组件）在先前死代码清理中已移除；与主对话链路无关。若将来要启用某个系统，替换 `stubs.rs` 中对应 impl 即可，`chat_engine.rs` 无需改动。

## 轻量化基线（2026-12-07 本机实测）

Moli Min（Tauri 2）与 moli-upstream v1.7.0（Electron 33）在本机同环境对比。两版功能范围不同：upstream 是完整版（音乐 / 插件 / TTS / 通知 / 社交等 15 系统齐全），本仓库仅 UI + 对话链路（14 系统为空桩），因此差值不等于纯换壳收益。

| 指标 | Moli Min（Tauri 2） |摩尔上游(电子33)| 来源 |
|---|---|---|---|
|主exe体积| 29,655,552 B（28.3 MiB，`moli-min-tauri.exe`） | 188,784,128 B（180 MiB，`electron.exe`）；运行时目录 269 MiB | 两版均本机实测（`查找` / `du -sb`） |
| 构建产物总体积 |release目录797，741，890 B(761 MiB，含deps/增量松弛)；前端361，192b(353kib)| 完整运行时目录 281,064,609 B（269 MiB，`电子/距离`）；前端 `out/` 1,265,854 B（1.21 MiB，main 339 KB + renderer 919 KB） | 本机实测；Tauri release 目录含编译缓存，不可与 Electron `out/` 直接相比 |
| 常驻内存（稳定态，进程合计） | WorkingSet 34.9 MiB / Private 6.3 MiB（1 进程） | WorkingSet 333.3 MiB / Private 151.5 MiB（4 进程：main/renderer/gpu/network） | 两版均本机实测（PowerShell `Get-Process` 6 次采样均值， warmed up 6–8 s） |
| 冷启动（进程启动→窗口标题出现） |449 ms(3次：476/665/449 ms)| 1.6 s（1614 / 1718 / 1631 ms） | 两版均本机实测（Stopwatch 高精度计时，3 次取代表值） |
| 首 token 延迟 | 未测（无 API Key，无法发起真实模型请求） |未测（同上）| 未测 |

结论：**更轻**。同机实测下 Tauri 版 exe 约为 Electron 的 1/6、常驻 WorkingSet 约为 1/9.5、冷启动约快 3.6 倍。注意以上对比混入了功能裁剪因素（upstream 完整版 vs 当前 UI+对话），差异不全是换壳收益。

复现命令：

```猛击
#体积（Moli min）
找到src-tauri/target/x86_64-pc-windows-gnu/release-maxdepth1-name'*.exe"-printf"%s\n"
du-SB src-tauri/target/x86_64-pc-windows-gnu/release out/renderer

# 内存 / 冷启动（两版统一方法）
PowerShell-无配置文件-执行策略绕过-文件tmp/bench-name.ps1\
  -ExePath <exe绝对路径> -ProcessName <进程名> -WarmupMs 6000 -Samples 6
```

电子基线在`tmp/upstream-bench/`（从只读的 `莫利上游`复制后`npm安装--ignore-scripts`+电子镜像下载+`npx电子访问构建`），未改动原始基线目录。

## 打包（Windows）

`bundle.targets` 已收敛为 `["msi"，"nsis"]`。

**NSIS 已本机实测成功**：

```猛击
path="/c/Users/admin/。cargo/bin:/c/Users/admin/Desktop/moli/moli-min/src-tauri/。货物/工具链/箱：$路径"\
NSIs_PATH="/c/Users/admin/AppData/Local/tauri/NSIS-3。13/Bin"\
npm运行Tauri构建---包nsis
```

产物：`src-tauri/target/x86_64-pc-windows-gnu/release/bundle/nsis/Moli min_0.1.2_x64-setup。exe`（接入 updater 并带签名后为 6,915,688 B / 6.60 MiB；接入前未签名版为 5,653,353 B / 5.39 MiB）。

|---|---|---|---|NSIs_PATH` 必须指向 `NSIS-3.13/Bin`（含完整 `makensis.exe` 468 KB）。若指向 NSIS 根目录，tauri 会调用 2.5 KB 的 stub `makensis.exe`，以错误 CWD 启动子进程失败：`无法启动子进程，错误0x5` / `无法捆绑项目：无法将应用程序与makensis捆绑在一起`。

**MSI 未在本机产出**：`npm运行Tauri生成`（默认含 msi）会触发 WiX 3.14 工具下载（`https://github.com/wixtoolset/wix3/releases/download/wix3141rtm/wix314-binaries.zip`，37.9 MiB）。本机代理限速约 13 KB/s，下载 20+ 分钟未完成；`ghproxy.net` 镜像更慢（100 s 仅 0.66 MB）。这是网络下载限制，非配置错误——Rust 编译与 exe 打包阶段均 exit 0，仅卡在 WiX 工具获取。

在有正常网络或已装 WiX 的机器上，补齐 msi 的命令：

```猛击
# 方式 A：让 tauri 自动下载 WiX（网络通畅时）
npm运行Tauri构建----包msi

# 方式 B：预装 WiX 3.14 后把 bin 目录加入 PATH，再执行方式 A
# 官方安装包：https://github.com/wixtoolset/wix3/releases/download/wix3141rtm/wix3141rtm.exe
#安装后PATH追加C：\Program Files(x86)\WiX Toolset v3.14\bin
```

## 自动更新（Tauri Updater）

已接入官方 updater，链路为：客户端 `检查()` → 端点返回最新清单 → 校验 `.sig` 签名 → 下载安装包 → 安装 → 重启生效。**这是自更新，不是进程内热替换**：Windows 安装阶段会退出旧进程，新版本在重启后运行。

du-SB src-tauri/target/x86_64-pc-windows-gnu/release out/renderer 内存 / 冷启动（两版统一方法） 已落地的改动

| 文件 | 改动 |
|---|---|
| `src-tauri/Cargo.toml` | 新增 `Tauri-plugin-updater="2"`（桌面目标）与 `tauri-plugin-process="2"` |
| `src-tauri/src/lib.rs` | 注册两个插件 |
| `package.json` | 新增 `@tauri-apps/plugin-updater`、`@tauri-apps/plugin-process` |
| `src-tauri/tauri.conf.json` | `bundle.createUpdater对象：true`；`plugins.updater` 配置 pubkey / endpoints / `windows.install模式：被动` / `requireSignedVersion:true` |
| `src-tauri/capabilities/desktop.json` | 新增 `更新程序：默认`、`进程：默认` |
| `src/renderer/services/updater.ts` | 封装 `CheckForUpdates()` 与 `scheduleStartupUpdateCheck()` |
| `src/renderer/main.tsx` | 生产包启动 5 秒后静默检查一次；dev 模式不触发 |
| `tsconfig.json` | 排除 `src/main`、`src/预加载`旧电子源码；加入`拜访/客户` 类型（npm 裁剪掉 electron 类型后的必要修正） |

### 当前更新端点（1.0.3 起）

`src-tauri/tauri.conf.json` 的 `plugins.updater.endpoints` 为：

```文本
https://raw.githubusercontent.com/ya-chang/moli-min/main/latest.json
```

`dangerousInsecureTransportProtocol` 已删除，端点走 HTTPS。仓库本身就是静态托管：根目录 `latest.json` 由 `scripts/make-lastest-json.js` 生成，其中 `url` 指向 GitHub Release 的 `Moli-Setup-<版本>.exe`；安装包与 `.sig` 上传为该 Release 的 asset。发布新版本时把新的 `latest.json` 提交到 `主要的`，客户端 5 秒后静默「只检查」，发现新版本弹出对话框显示版本号和更新说明，由用户选择「稍后再说」或「立即更新」——点击后者才会下载、安装并重启。旧版启动时静默自动安装的逻辑已移除。

本机回环验证仍可用：归档目录 `C：\Users\admin\Desktop\Moli安装包\` 内执行 `Python-m http.server8765--绑定127.0.0.1`，把端点临时改回 `http://127.0.0.1:8765/latest.json` 做端到端验证；验证完必须改回 HTTPS 端点。

换用自己的部署地址时：① 用 `release.bat补丁|次要|主要` 递增版本、签名构建并归档；② 用 `node scripts/make-latest-json.js src-tauri/tauri.conf.json <归档目录> <版本> <对外HTTPS目录>` 生成清单；③ 把 `latest.json`、`.exe`、`.sig` 三者放到同一可匿名 GET 的 HTTPS 目录（Nginx / OSS / CDN / GitHub Pages 均可）；④ 把 `endpoints` 改为 `https://<你的域名>/latest.json`。动态端点在无新版本时返回 `204 No Content`；静态清单版本号与当前版本相同即视为无更新。可用变量：`{{target}}`(windows/linux/darwin)、`{{arch}}`(x86_64/aarch64/i686/armv7)、`{{当前版本}}`。

### 密钥

- 私钥：`C：\Users\admin\.tauri\moli-min.key`（**绝不提交、绝不外发**）
- 公钥：`C：\Users\admin\.tauri\moli-min.key.pub`（已写入 `tauri.conf.json` 的 `pubkey`）
- 密码：`tmp/updater-backup/updater-password.txt`（当前机器）
- 重新生成：`npm run tauri signer generate -- -w "C:/Users/admin/.tauri/moli-min.key" -p '<密码>' -f --ci`

私钥或密码丢失后，已发布用户将再也收不到有效更新。

注意：`npm run tauri add <plugin>` 会自动执行 `cargo fmt`，本次它重新排版了 `src-tauri/src/` 下多个 Rust 文件。受硬约束保护的两个文件已按基线哈希原样还原：`stubs.rs` = `2b2f37cf...`，`chat_engine.rs` = `f967ca1b...`，与开工前逐字节一致。其余 Rust 文件只有空白/换行变化，语义不变。

### 带签名构建

```bash
export TAURI_SIGNING_PRIVATE_KEY="C:/Users/admin/.tauri/moli-min.key"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(cat tmp/updater-backup/updater-password.txt)"
export NSIS_PATH="/c/Users/admin/AppData/Local/tauri/NSIS-3.13/Bin"
PATH="/c/Users/admin/.cargo/bin:/c/Users/admin/Desktop/moli/moli-min/src-tauri/.cargo/toolchain/bin:$PATH" \
  npm run tauri build -- --bundles nsis
```

`.env` 文件不生效，必须走环境变量。产物在 `src-tauri/target/x86_64-pc-windows-gnu/release/bundle/nsis/`：`Moli Min_0.1.2_x64-setup.exe` 与同名 `.sig`。

### 更新清单（静态 JSON）

，客户端 5 秒后静默「只检查」，发现新版本弹出对话框显示版本号和更新说明，由用户选择「稍后再说」或「立即更新」——点击后者才会下载、安装并重启。旧版启动时静默自动安装的逻辑已移除。`.sig` 上传到 HTTPS 静态托管，并提供 `latest.json`：

```json
{
  "version": "0.1.1",
  "notes": "修复与改进",
  "pub_date": "2026-12-07T19:00:00Z",
  "platforms": {
    "windows-x86_64": {
      "signature": "<.sig 文件全文，不是 URL>",
      "url": "https://your-host.example/Moli%20Min_0.1.1_x64-setup.exe"
    }
  }
}
```

`version` 必须是合法 SemVer；`signature` 必须是签名文件全文字符串。动态端点则返回 `{ version, url, signature, notes, pub_date }`，无更新返回 204。发布新版本前记得同步提升 `tauri.conf.json` 的 `version`。

### 验证清单

- 未签名包：`check()` 会被 `requireSignedVersion: true` 拒绝
- 清单版本号 ≤ 当前版本：无更新
- 签名不匹配：安装被拒，旧版本继续运行
- 本机无公网更新端点时启动检查会静默失败，不影响正常使用

## CSP 配置说明

`tauri.conf.json` 的 `app.security.csp` 从 `null` 改为最小可用策略：

```
default-src 'self'; img-src 'self' asset: http://asset.localhost blob: data:;
style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'self';
connect-src 'self' ipc: http://ipc.localhost; object-src 'none'; base-uri 'self'
```

放行项依据：`default-src 'self'` 覆盖本地 JS/CSS；`style-src 'unsafe-inline'` 因为 React 组件用 `style={{}}` 内联样式；`img-src` / `connect-src` 放行 `asset:` / `ipc:` 与 `*.localhost` 供 Tauri 资源与 IPC 使用；前端无外部 `fetch`（模型 baseUrl 只是展示常量，真实请求由 Rust 后端发出）。

**白屏排查结论**：本机无 GPU 环境用 PrintWindow 截图时窗口呈白色，但对照实验证明与 CSP 无关——`csp:null` 与上述策略两版 exe 的窗口截图 SHA-256 完全一致（`f7c37c96…`），且 WebView2 Runtime 158.0.4370.61 注册正常、窗口标题 `Moli` 正常出现。判断为无 GPU 容器下 WebView2 合成层无法被截图捕获的环境限制，非打包后白屏。若在有 GPU 的真实桌面仍白屏，先临时改回 `csp: null` 复现，再逐条放宽 `script-src` / `connect-src`。

## 回滚

所有备份位于 `moli-min/tmp/`，原样保留，不参与构建：

| 目录 | 内容 | 回滚方式 |
|---|---|---|
| `tmp/final-backup/` | 本次收尾改动前的 `package.json`、`vite.config.ts`、旧壳配置与产物、图标、`tauri.conf.json`、`stubs.rs`、`chat_engine.rs` 原件与基线哈希 | 按路径 `cp` 回原位；删除项从备份拷回即可 |
| `tmp/updater-backup/` | updater 接入前的 `Cargo.toml`、`package.json`、`tauri.conf.json`、`capabilities/default.json`、`lib.rs`、`tsconfig.json`、`main.tsx`、基线哈希与密码文件 | 按路径 `cp` 回原位；删除 `src/renderer/services/updater.ts`；私钥在 `C:\Users\admin\.tauri\` |
| `tmp/tauri-migration-backup/` | Electron → Tauri 换壳前的完整文件清单、备份与 diff | 见目录内 `ROLLBACK.md` / `FILE_PLAN.md` |
| `tmp/fix-backup-round3/` | P0 流式乱序修复前的 `chat.rs`、`chat_engine.rs`、`Cargo.toml` 原件与 diff | 见目录内文件 |
| `tmp/fix-backup-round2/` / `tmp/fix-backup-20261207/` | IPC 缺口补齐前的原件与 diff | 按文件名对应拷回 |
| `tmp/deadcode-backup-20261207/` | 死代码清理前的 110 个 renderer 文件 | 整体拷回 `src/renderer/` |
| `src/main/`、`src/preload/` | 原 Electron 主进程与 preload 源码（从未删除） | 直接参考或拷回 |

`tmp/` 下备份合计约 1.4 MB，暂不删除。`C:/Users/admin/Desktop/moli/moli-upstream` 是上游只读基线，从未修改；如需重建对照环境，从该目录复制到 `tmp/` 后再装依赖，不要直接写入原目录。


