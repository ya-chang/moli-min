@echo off
setlocal
REM ============================================================
REM Moli Min - Tauri 2 / Rust 工具链初始化（幂等，可重复运行）
REM
REM 作用：
REM   1. 把项目内的 llvm-mingw bin 目录加入当前用户 PATH（cc crate 的
REM      build script 调用 dlltool.exe / windres.exe 时按 PATH 查找）。
REM   2. 校验 linker / ar / dlltool 三个关键可执行文件存在。
REM
REM 为什么需要它：
REM   src-tauri/.cargo/config.toml 只设置 linker 与 ar，两者走绝对路径；
REM   但 windows-sys / parking_lot_core 等 crate 的 build script 会直接
REM   调用 dlltool.exe，Cargo 的 [env] PATH 对 build script 进程不生效，
REM   所以必须落在真实的用户 PATH 上。
REM
REM 用法：双击运行，或在 cmd 里执行  setup-toolchain.bat
REM 运行后需重开终端 / IDE，再执行 cargo build 或 npm run tauri dev。
REM ============================================================

set "TOOLCHAIN_BIN=%~dp0src-tauri\.cargo\toolchain\bin"

if not exist "%TOOLCHAIN_BIN%\x86_64-w64-mingw32-gcc.exe" (
    echo [ERROR] linker not found: %TOOLCHAIN_BIN%\x86_64-w64-mingw32-gcc.exe
    exit /b 1
)
if not exist "%TOOLCHAIN_BIN%\llvm-ar.exe" (
    echo [ERROR] ar not found: %TOOLCHAIN_BIN%\llvm-ar.exe
    exit /b 1
)
if not exist "%TOOLCHAIN_BIN%\dlltool.exe" (
    echo [ERROR] dlltool not found: %TOOLCHAIN_BIN%\dlltool.exe
    exit /b 1
)

REM 读取用户级 PATH，去掉已存在的旧条目后再追加（保证幂等）
for /f "usebackq delims=" %%P in (`powershell.exe -NoProfile -Command "[Environment]::GetEnvironmentVariable('PATH','User')"`) do set "USER_PATH=%%P"

set "FOUND=0"
for %%D in ("%USER_PATH:;=" "%") do (
    if /I "%%~D"=="%TOOLCHAIN_BIN%" set "FOUND=1"
)

if "%FOUND%"=="1" (
    echo [OK] PATH already contains toolchain bin. Nothing to do.
) else (
    if "%USER_PATH%"=="" (
        set "NEW_PATH=%TOOLCHAIN_BIN%"
    ) else (
        set "NEW_PATH=%USER_PATH%;%TOOLCHAIN_BIN%"
    )
    powershell.exe -NoProfile -Command "[Environment]::SetEnvironmentVariable('PATH', '%NEW_PATH%', 'User')"
    echo [OK] Added to user PATH: %TOOLCHAIN_BIN%
)

echo [OK] Toolchain verified:
echo      linker  : %TOOLCHAIN_BIN%\x86_64-w64-mingw32-gcc.exe
echo      ar      : %TOOLCHAIN_BIN%\llvm-ar.exe
echo      dlltool : %TOOLCHAIN_BIN%\dlltool.exe
echo.
echo Reopen your terminal / IDE, then run: cargo build  or  npm run tauri dev
endlocal
