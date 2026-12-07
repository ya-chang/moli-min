@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul

REM Moli Min 一键发布：递增补丁版本 -> 构建 -> 按版本归档到桌面 -> 生成更新清单
REM 用法：release.bat [major|minor|patch]   默认 patch
REM 例：release.bat minor   0.1.0 -> 0.2.0

cd /d "%~dp0"

set "BUMP=%~1"
if "%BUMP%"=="" set "BUMP=patch"

set "CONF=%~dp0src-tauri\tauri.conf.json"
set "PKG=%~dp0package.json"
set "DESK=C:\Users\admin\Desktop\Moli安装包"
set "NSIS_PATH=C:\Users\admin\AppData\Local\tauri\NSIS-3.13\Bin"
set "SIGN_KEY=C:\Users\admin\.tauri\moli-min.key"
set "SIGN_PASS_FILE=%~dp0config\updater-password.txt"
set "CARGO_BIN=C:\Users\admin\.cargo\bin"
set "TOOLCHAIN_BIN=%~dp0src-tauri\.cargo\toolchain\bin"

REM 读取密码
set /p SIGN_PASS=<"%SIGN_PASS_FILE%"

REM 用 node 递增版本并回写两个文件
for /f "delims=" %%v in ('node "%~dp0scripts\bump-version.js" "%CONF%" "%PKG%" %BUMP% 2^>nul') do set "NEWVER=%%v"
if errorlevel 1 goto :fail
echo [1/5] 版本已递增到 %NEWVER%

REM 构建
set "PATH=%CARGO_BIN%;%TOOLCHAIN_BIN%;%PATH%"
set "NSIS_PATH=%NSIS_PATH%"
set "TAURI_SIGNING_PRIVATE_KEY=%SIGN_KEY%"
set "TAURI_SIGNING_PRIVATE_KEY_PASSWORD=%SIGN_PASS%"
call npm run tauri build -- --bundles nsis
if errorlevel 1 goto :fail
echo [2/5] 构建完成

REM 归档
set "BUNDLE=%~dp0src-tauri\target\x86_64-pc-windows-gnu\release\bundle\nsis"
if not exist "%DESK%" mkdir "%DESK%"
copy /y "%BUNDLE%\Moli Min_%NEWVER%_x64-setup.exe" "%DESK%\Moli-Setup-%NEWVER%.exe" >nul
copy /y "%BUNDLE%\Moli Min_%NEWVER%_x64-setup.exe.sig" "%DESK%\Moli-Setup-%NEWVER%.exe.sig" >nul
echo [3/5] 安装包已归档到 %DESK%\Moli-Setup-%NEWVER%.exe

REM 生成 latest.json
node "%~dp0scripts\make-latest-json.js" "%CONF%" "%DESK%" "%NEWVER%"
if errorlevel 1 goto :fail
echo [4/5] 更新清单 latest.json 已生成

echo [5/5] 完成。安装包版本 %NEWVER%
echo.
echo 下一步：把 %DESK% 整个目录托管到 HTTPS 地址，端点是 该地址/latest.json
goto :eof

:fail
echo 发布失败，请查看上方错误。
exit /b 1
