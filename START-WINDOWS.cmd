@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
where node.exe >nul 2>&1
if errorlevel 1 goto needNode
node -e "process.exit(process.versions.node.split('.')[0] === '24' ? 0 : 1)"
if errorlevel 1 goto needNode
node scripts\start-local.mjs
if errorlevel 1 goto failed
popd
exit /b 0

:needNode
echo Установите Node.js 24 LTS с https://nodejs.org/dist/latest-v24.x/ и снова откройте этот файл.
:failed
echo.
pause
popd
exit /b 1
