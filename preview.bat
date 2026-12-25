@echo off
chcp 65001 >nul
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (py -3 build\build_site.py --serve %*) else (python build\build_site.py --serve %*)
pause
