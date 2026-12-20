@echo off
setlocal
if /i "%~1"=="console" goto console
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-setup.ps1"
if errorlevel 1 goto console
set "launch=/start"
if /i "%~1"=="menu" set "launch="
start "" "%~dp0.local-pos\runtime\POSCOFFEE-Setup.exe" %launch%
if not errorlevel 1 exit /b 0
:console
if /i "%~1"=="menu" (
    echo Unable to open the setup window.
    exit /b 1
)
echo Checking Windows prerequisites for Cafe POS...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup.ps1"
if "%errorlevel%"=="3010" (
    echo Restart Windows and sign in to continue setup automatically.
    pause
    exit /b 3010
)
if errorlevel 1 (
    echo Setup failed. See the error above.
    pause
    exit /b 1
)
start "" "http://localhost:18783/"
