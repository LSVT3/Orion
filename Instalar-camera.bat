@echo off
where py >nul 2>nul && (py -m pip install pywin32) || (python -m pip install pywin32)
pause
