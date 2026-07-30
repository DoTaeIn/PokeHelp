@echo off
setlocal
cd /d "%~dp0"
title Pochamps

:menu
cls
echo.
echo   ==========================================
echo     P O C H A M P S   -   L a u n c h e r
echo   ==========================================
echo.
echo     [1]  Dev server      (hot reload)
echo     [2]  Build           (dist/)
echo     [3]  Preview build   (port 4173)
echo     [4]  Rebuild data    (npm run data)
echo     [Q]  Quit
echo.
set "choice="
set /p choice=  Pick:
if /i "%choice%"=="1" set "cmd=run dev"  & goto run
if /i "%choice%"=="2" set "cmd=run build" & goto run
if /i "%choice%"=="3" set "cmd=run preview" & goto run
if /i "%choice%"=="4" set "cmd=run data"  & goto run
if /i "%choice%"=="q" exit /b 0
goto menu

:run
call :ensure_node || goto fail
if not exist "node_modules" (
  echo.
  echo   [*] Installing dependencies...
  call npm install || goto fail
)
echo.
echo   [*] npm %cmd%
echo.
call npm %cmd%
echo.
pause
goto menu

:ensure_node
where node >nul 2>nul && exit /b 0
echo.
echo   [!] Node.js not found.
where winget >nul 2>nul || (echo   [x] Install it from https://nodejs.org & exit /b 1)
set "yn="
set /p yn=  Install Node.js LTS via winget? [y/N]
if /i not "%yn%"=="y" exit /b 1
winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements || exit /b 1
echo.
echo   [!] Node installed - reopen this launcher so PATH refreshes.
pause
exit /b 1

:fail
echo.
echo   [x] Failed. See output above.
pause
goto menu
