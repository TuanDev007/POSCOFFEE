@echo off
setlocal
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
start "" "http://localhost:18783/pos"
