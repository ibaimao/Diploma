@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
where.exe node.exe >nul 2>&1
if errorlevel 1 if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
where.exe node.exe >nul 2>&1
if errorlevel 1 goto needNode
node.exe scripts\start-local.mjs
if errorlevel 1 goto failed
popd
exit /b 0

:needNode
echo Windows не нашла node.exe. Если Node.js уже установлен, перезапустите Windows.
echo Установщик Node.js доступен на https://nodejs.org/en/download
:failed
echo.
pause
popd
exit /b 1
