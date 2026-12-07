@echo off
rem Local preview of the site: double-click this file. It serves this folder at http://localhost:8000
rem and opens it in your browser. Close this window to stop the preview.
cd /d "%~dp0"
start "" cmd /c "timeout /t 2 >nul & start http://localhost:8000"
where python >nul 2>nul && (python -m http.server 8000) || (py -m http.server 8000)
pause
