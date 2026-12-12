# 絮语 Xuyu 覆盖安装与数据继承说明

> 本文实测日期：2026-12-08（实测版本 1.0.1，安装包 `Moli-Setup-1.0.1.exe`），结论对后续版本持续有效。
> **当前版本 2.0.0-rc.1**（安装包 `Xuyu-Setup-2.0.0-rc.1.exe`；另有便携绿色版 `Xuyu-Portable-2.0.0-rc.1.zip`，解压 xuyu.exe 即用，数据与安装版共用 `%APPDATA%\app.xuyu.desktop`，便携版不携带数据、换机器请自行拷贝该目录）；1.2.0 品牌迁移后产品名为「絮语 Xuyu」、identifier 为 `app.xuyu.desktop`，下文历史记录中的 `com.moli.min` / `Moli Min` 路径现对应 `%APPDATA%\app.xuyu.desktop` 与安装目录 `Local\絮语 Xuyu`（迁移带幂等标记自动移交）。

## 结论速览

| 问题 | 结论 |
| --- | --- |
| 能否直接双击新安装包覆盖安装？ | **能**。无需先卸载，安装程序自动完成覆盖，`/S` 静默模式实测 2.2 秒退出码 0。 |
| 是否必须卸载？ | **不必须**。图形界面下若检测到已安装版本，会提示"添加/重新安装组件"，选中后直接覆盖；自动更新（updater）下由 `installMode: passive` 静默覆盖，不弹卸载确认。 |
| 覆盖安装后应用数据是否保留？ | **完整保留**。实测 `AppData\Roaming\com.moli.min\` 下所有文件 SHA-256 零变化（DIFF COUNT = 0）。 |
| 卸载时不勾选"删除应用数据"能否保留？ | **能**。"删除应用数据"复选框存在于中文安装包（LangString `deleteAppData` = "删除应用数据"）。不勾选（默认）时卸载只删安装目录，Roaming 数据原样保留。 |
| 是否需要改配置？ | **不需要**。当前配置行为正确，未改动 `tauri.conf.json` / NSIS 配置。 |

## 配置说明（两个容易混淆的 installMode）

项目里有两个名字相同但作用完全不同的字段，不要混淆：

1. `plugins.updater.windows.installMode = "passive"`（当前配置）
   - 作用：**自动更新**下载新版本后执行安装的方式。
   - `passive` = 显示一个轻量进度窗口，用户无需点击"下一步"，不弹卸载确认。
   - 这是 updater 插件的合法字段，目前配置正确。

2. `bundle.windows.nsis.installMode`（当前**未**设置，默认 `perUser`）
   - 作用：**手动安装包**的安装范围（perUser / perMachine / both），决定装到 `%LOCALAPPDATA%` 还是 `Program Files`。
   - 当前默认 `perUser`，所以安装目录是 `C:\Users\admin\AppData\Local\Moli Min`，与实测一致。
   - 这与"是否覆盖安装/是否删数据"无关，无需改动。

> 数据来源：Tauri 2 官方文档 `Windows 安装程序` 与 `tauri-plugin-updater` 配置；本机 `installer.nsi` 生成脚本实测。

## 数据存储布局

| 路径 | 内容 | 覆盖安装 | 卸载（不勾删除数据） | 卸载（勾删除数据） |
| --- | --- | --- | --- | --- |
| `C:\Users\admin\AppData\Roaming\app.xuyu.desktop\global\` | 全局配置、模型配置 | 保留 | **保留** | 删除 |
| `...\characters\` | 角色 config.yaml | 保留 | **保留** | 删除 |
| `...\messages\` | 聊天记录（生成后） | 保留 | **保留** | 删除 |
| `...\memory\` | 记忆系统数据（生成后） | 保留 | **保留** | 删除 |
| `...\emotions\`、`...\stickers\` | 表情包 / 贴纸库 | 保留 | **保留** | 删除 |
| `...\plugins\`、`...\avatars\` | 已装插件、角色头像 | 保留 | **保留** | 删除 |
| `C:\Users\admin\AppData\Local\絮语 Xuyu\` | 程序文件 xuyu.exe / uninstall.exe / WebView2Loader.dll | 覆盖更新 | 删除 | 删除 |

> 1.2.0 之前的旧路径为 `%APPDATA%\com.moli.min\` 与 `Local\Moli Min\`；品牌迁移后自动移交到上表路径（幂等标记 `.migrated-from-com.moli.min`），历史记录保留原名便于对照。

应用数据放在 `Roaming`（由 Tauri `app_data_dir()` 按 identifier `app.xuyu.desktop` 决定），与程序安装目录 `Local` 完全分离——这是覆盖安装能保留数据的根本原因。

## NSIS 实际删除逻辑（来自生成的 installer.nsi）

```
${GetOptions} $CMDLINE "/DELETEAPPDATA" $DeleteAppDataCheckboxState
${IfNot} ${Errors}
  StrCpy $DeleteAppDataCheckboxState 1
${EndIf}
...
${If} $DeleteAppDataCheckboxState = 1
${AndIf} $UpdateMode <> 1
  RmDir /r "$APPDATA\${BUNDLEID}"
  RmDir /r "$LOCALAPPDATA\${BUNDLEID}"
${EndIf}
```

两个条件同时满足才删数据：
1. 勾选了"删除应用数据"（或静默传 `/DELETEAPPDATA`）；
2. `$UpdateMode <> 1`（不是覆盖安装/更新）。

**覆盖安装时 `$UpdateMode = 1`，即使勾选了删除数据也不会删**——这是 Tauri 内置保护。

## 实测过程记录

基线：已安装 1.0.1，`Roaming\com.moli.min\characters\char_1796695997086\config.yaml` SHA-256 = `D2D778E98B632AE77CE053FFB122A1DDB3B7C2CB0B30E183C0A0A6F8D9233294`。

### 1. 覆盖安装

```powershell
# 记录安装前哈希
Get-ChildItem 'C:\Users\admin\AppData\Roaming\com.moli.min' -Recurse -File |
  ForEach-Object { (Get-FileHash $_.FullName -Algorithm SHA256).Hash }

# 静默覆盖安装（无需先卸载）
Start-Process 'C:\Users\admin\Desktop\Moli安装包\Moli-Setup-1.0.1.exe' -ArgumentList '/S' -Wait
```

结果：ExitCode 0，耗时 2.2s；注册表 `DisplayVersion` 仍为 1.0.1（同版本覆盖）；数据哈希 DIFF COUNT = 0。

### 2. 卸载（不删数据）

```powershell
Start-Process 'C:\Users\admin\AppData\Local\Moli Min\uninstall.exe' -ArgumentList '/S' -Wait
```

结果：ExitCode 0；`Local\Moli Min\` 安装目录删除、注册表卸载项移除；`Roaming\com.moli.min\` 下 config.yaml 哈希不变（数据保留）。

### 3. 恢复安装

再次 `/S` 安装 1.0.1：ExitCode 0；数据哈希仍不变，版本 1.0.1——证明"卸载不删数据 → 重装后数据继承"链路成立。

## 覆盖安装步骤（给用户）

1. 直接双击新版 `Xuyu-Setup-X.Y.Z.exe`（无需卸载旧版）。
2. 若弹出"已安装"提示，选择"添加/重新安装组件"→ 下一步。
3. 安装完成后启动应用，角色、聊天记录、记忆、情感数据全部自动继承。
4. 若通过应用内自动更新，无需任何操作，`passive` 模式自动覆盖。

## 回滚方法

- **回滚程序版本**：桌面 `Moli安装包\` 归档了 0.1.0 ～ 1.7.0 全部历史安装包（1.2.0 起为 `Xuyu-Setup-<版本>.exe`），直接双击旧版即可覆盖降级（同版本系列支持；跨大版本建议先卸载）。
- **回滚应用数据**：本次实测前的数据备份在 `tmp/task2-install-backup/Roaming-data-before/`，需要时把该目录内容复制回 `C:\Users\admin\AppData\Roaming\com.moli.min\` 覆盖即可。
- **完全清空数据**：卸载时勾选"删除应用数据"，或手动删除 `C:\Users\admin\AppData\Roaming\com.moli.min\`（会丢失全部角色与聊天记录，谨慎）。
