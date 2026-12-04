@echo off
rem Menjalankan notifier dan menyalakannya lagi jika berhenti.
cd /d "%~dp0"
:loop
python notifier.py --send >> notifier.log 2>&1
timeout /t 30 /nobreak >nul
goto loop
