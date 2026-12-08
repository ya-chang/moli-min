# 清理 cargo 构建缓存，回收磁盘空间。
#
# 为什么不用 Remove-Item / rd：
#   本机上对这些 target 目录的删除会被系统层拦下——File.Delete 返回成功、
#   文件却还在，rd /s /q 报 "The directory is not empty" 且 0 字节都不释放。
#   实测「打开文件 → SetLength(0)」可以正常释放磁盘簇，所以这里先截断再删目录。
#
# 用法：
#   pwsh -NoProfile -File scripts/clean-target.ps1                     # 清默认 target 下所有子目录
#   pwsh -NoProfile -File scripts/clean-target.ps1 -Target 'C:\moli-cargo-target'
#   pwsh -NoProfile -File scripts/clean-target.ps1 -Keep 'x86_64-pc-windows-gnu'   # 保留交叉编译产物
#
# 只处理 $Target 下的直接子目录（debug / release / <target-triple>），不去别处递归。

[CmdletBinding()]
param(
    [string]$Target = 'D:\moli-cargo-target',
    [string[]]$Keep = @()
)

$ErrorActionPreference = 'Continue'

if (-not (Test-Path -LiteralPath $Target)) {
    Write-Output "target 不存在，跳过：$Target"
    exit 0
}

$driveLetter = (Resolve-Path -LiteralPath $Target).Path.Substring(0, 1)
$freeBefore = (Get-PSDrive -Name $driveLetter).Free

$directories = Get-ChildItem -LiteralPath $Target -Directory -Force -ErrorAction SilentlyContinue |
    Where-Object { $Keep -notcontains $_.Name }

$totalFreed = 0L
$totalFiles = 0
$skipped = 0

foreach ($directory in $directories) {
    $files = Get-ChildItem -LiteralPath $directory.FullName -Recurse -File -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.Length -gt 0 } |
        Sort-Object Length -Descending

    $freed = 0L
    $count = 0
    foreach ($file in $files) {
        try {
            $stream = [System.IO.File]::Open($file.FullName, 'Open', 'Write', 'None')
            $length = $file.Length
            $stream.SetLength(0)
            $stream.Dispose()
            $freed += $length
            $count++
        } catch {
            # 正在被占用（app 在跑 / 编译器在写）的文件跳过，下次再清
            $skipped++
        }
    }

    # 截断后目录里只剩 0 字节文件，这时才能删掉目录本身
    cmd /c rd /s /q "$($directory.FullName)" 2>$null | Out-Null

    $totalFreed += $freed
    $totalFiles += $count
    Write-Output ("{0}: 截断 {1} 个文件，释放 {2:N2} GB，已删={3}" -f `
            $directory.Name, $count, ($freed / 1GB), (-not (Test-Path -LiteralPath $directory.FullName)))
}

$freeAfter = (Get-PSDrive -Name $driveLetter).Free
Write-Output ("合计：{0} 个文件，{1:N2} GB，跳过占用 {2} 个；{3} 盘可用 {4:N2} GB（清理前 {5:N2} GB）" -f `
        $totalFiles, ($totalFreed / 1GB), $skipped, $driveLetter, ($freeAfter / 1GB), ($freeBefore / 1GB))
