@echo off
cd /d "%~dp0"
where py >nul 2>nul && (py meu_telescopio.py) || (python meu_telescopio.py)
pause
