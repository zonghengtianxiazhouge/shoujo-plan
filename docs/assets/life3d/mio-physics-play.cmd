@echo off
chcp 65001 >nul
setlocal
for %%D in ("%~dp0.") do set "game=%%~fD"
set "profile=%game%\试玩数据\衣发联动"
set "TEMP=%profile%\临时"
set "TMP=%TEMP%"
if not exist "%game%\少女计划.exe" goto missing
if not exist "%game%\resources\app.asar" goto missing
if not exist "%game%\resources\game-assets\" goto missing
if /I "%~1"=="--check" (
  echo "%game%\少女计划.exe"
  echo "%profile%"
  exit /b 0
)
if not exist "%TEMP%\" mkdir "%TEMP%"
if not exist "%TEMP%\" (
  echo 无法建立独立的试玩数据目录。请将游戏完整解压到可写的文件夹。
  pause
  exit /b 1
)
start "" /D "%game%" "%game%\少女计划.exe" "--user-data-dir=%profile%" --no-first-run --disable-background-networking
exit /b %errorlevel%

:missing
echo 请把启动衣发试玩.cmd 放在已解压的「少女计划.exe」旁，再打开本文件。
if /I not "%~1"=="--check" pause
exit /b 1
