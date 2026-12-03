@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
if not exist "dist\life.html" (
  echo 请先完整解压试玩包。若下载的是源代码，请先运行 npm ci 和 npm run build:3d。
  pause
  exit /b 1
)
set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>&1
if errorlevel 1 (
  echo 请先安装 Node.js 24，再双击本文件。
  pause
  exit /b 1
)
echo 玩游戏时请保留这个窗口。退出时可以关掉它。
node tools\serve-town-model.mjs --3d
if errorlevel 1 pause
