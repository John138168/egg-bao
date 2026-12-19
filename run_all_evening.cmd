@echo off
REM EggBaoDaily 19:00 pipeline: douyin sweep -> danbao render+push -> idle sleep
REM 2026-12-19: ASCII-only comments + CRLF (cmd.exe parse safety)
setlocal
set LOG=%~dp0state\task_evening.log
echo ===== %DATE% %TIME% start evening ===== >> "%LOG%"

REM 1) douyin sweep (max 12 min; continue regardless of exit code)
"C:\Program Files\Git\bin\bash.exe" -lc "cd '/c/Users/Q/AppData/Roaming/alma/workspaces/default/saibodan' && /usr/bin/timeout -k 30 720 bash dy_sweep.sh evening >> state/dy_sweep.log 2>&1; echo dy_sweep_EXIT=$?"
echo [%DATE% %TIME%] douyin done >> "%LOG%"

REM 2) danbao render + push (max 15 min)
"C:\Program Files\Git\bin\bash.exe" -lc "cd '/c/Users/Q/AppData/Roaming/alma/workspaces/default/egg-daily' && /usr/bin/timeout -k 30 900 bash run_danbao.sh >> state_cron.log 2>&1; echo run_danbao_EXIT=$?"
echo [%DATE% %TIME%] danbao done >> "%LOG%"

REM 3) sleep if idle
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0sleep_if_idle.ps1" -IdleMinutes 10
echo ===== %DATE% %TIME% end evening ===== >> "%LOG%"
endlocal
