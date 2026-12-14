@echo off
@chcp 65001 >nul
setlocal
if not exist "%~dp0少女计划.exe" exit /b 1
start "" "%~dp0少女计划.exe" --g1-author-preview
