@echo off
rem 絮语 Xuyu 上下文自动测试器 —— 用 Windows PowerShell 5.1 启动（WinForms + UIA 需要 STA）
powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0ContextTester.ps1"
if errorlevel 1 pause
