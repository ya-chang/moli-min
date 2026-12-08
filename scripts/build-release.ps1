# 一键发布打包：tauri build → 归档安装包 → 刷新 latest.json → 清理构建缓存。
#
# 为什么单独写这个包装：用户要求「每次构建完都要清理构建缓存」，而 cargo clean / 删除
# 在本机被系统层拦下（File.Delete 假成功），只能走截断法。这里把「构建 → 归档 → 清理」
# 固化成一条命令，避免每次手工漏清或清早了把产物删掉。
#
# 用法：
#   pwsh -NoProfile -File scripts/build-release.ps1
#
# 环境要求（缺一不可）：
#   - src-tauri/.cargo/toolchain/bin 里的 llvm-mingw 工具链
#   - NSIS 在 %NSIS_PATH%
#   - 签名私钥 %TAURI_SIGNING_PRIVATE_KEY% + tmp/updater-backup/updater-password.txt

[CmdletBinding()]
param(
    [string]$TargetDir = 'D:\moli-cargo-target',
    [string]$ArchiveDir = 'C:\Users\admin\Desktop\Moli安装包'
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repo

$version = (Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json).version
Write-Output "== moli-min $version 开始打包 =="

$env:CARGO_TARGET_DIR = $TargetDir
$env:PATH = "C:\Users\admin\.cargo\bin;$repo\src-tauri\.cargo\toolchain\bin;$env:PATH"
$env:NSIS_PATH = 'C:/Users/admin/AppData/Local/tauri/NSIS-3.13/Bin'
$env:TAURI_SIGNING_PRIVATE_KEY = 'C:/Users/admin/.tauri/moli-min.key'
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = (Get-Content -LiteralPath 'tmp/updater-backup/updater-password.txt' -Raw).Trim()

$buildLog = Join-Path $repo "tmp\tauri-build-$version.log"
& npm run tauri build -- --bundles nsis 2>&1 | Tee-Object -FilePath $buildLog
if ($LASTEXITCODE -ne 0) {
    Write-Output "构建失败，保留缓存便于排查。日志：$buildLog"
    exit $LASTEXITCODE
}

$bundleDir = Join-Path $TargetDir 'x86_64-pc-windows-gnu\release\bundle\nsis'
# Tauri 产物名是 "<productName>_<version>_x64-setup.exe"（productName = "Moli Min"），
# 归档统一改名成 Moli-Setup-<version>.exe，latest.json 里的 url 也按这个文件名生成。
$bundleExe = Get-ChildItem -LiteralPath $bundleDir -Filter "*_$version`_x64-setup.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
$bundleSig = if ($bundleExe) { Get-Item -LiteralPath "$($bundleExe.FullName).sig" -ErrorAction SilentlyContinue } else { $null }
if (-not $bundleExe -or -not $bundleSig) {
    Write-Output "找不到 $version 的 exe/sig，构建产物不完整。目录：$bundleDir"
    exit 1
}

$archiveExe = Join-Path $ArchiveDir "Moli-Setup-$version.exe"
$archiveSig = Join-Path $ArchiveDir "Moli-Setup-$version.exe.sig"

# 归档：先复制产物，确认落盘后再清缓存
if (-not (Test-Path -LiteralPath $ArchiveDir)) { New-Item -ItemType Directory -Path $ArchiveDir | Out-Null }
Copy-Item -LiteralPath $bundleExe.FullName -Destination $archiveExe -Force
Copy-Item -LiteralPath $bundleSig.FullName -Destination $archiveSig -Force
$archived = Get-Item -LiteralPath $archiveExe
Write-Output ("归档：{0}（{1:N1} MB，SHA256 {2}）" -f $archived.FullName, ($archived.Length / 1MB),
    (Get-FileHash -LiteralPath $archived.FullName -Algorithm SHA256).Hash)

# latest.json 的 url 指向 GitHub Release 资产，BaseURL 必须带版本号
$releaseBaseUrl = "https://github.com/ya-chang/moli-min/releases/download/v$version"
& node scripts/make-latest-json.js src-tauri/tauri.conf.json $ArchiveDir $version $releaseBaseUrl
if ($LASTEXITCODE -ne 0) { Write-Output 'latest.json 刷新失败'; exit $LASTEXITCODE }
Copy-Item -LiteralPath (Join-Path $ArchiveDir 'latest.json') -Destination (Join-Path $repo 'latest.json') -Force

# 构建缓存清理（用户明确要求：每次构建完都清）
& pwsh -NoProfile -File (Join-Path $PSScriptRoot 'clean-target.ps1') -Target $TargetDir

Write-Output "== $version 打包完成：产物已归档，缓存已清 =="
