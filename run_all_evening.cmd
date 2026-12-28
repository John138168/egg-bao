@echo off
REM EggBaoDaily 13:00 pipeline: douyin sweep (EGO LITE) -> danbao render+push (idle sleep removed 2026-12-27)
REM 2026-12-24: switched douyin sweep from Alma/Chrome to ego-browser (user request).
setlocal
set LOG=%~dp0state\task_evening.log
echo ===== %DATE% %TIME% start evening ===== >> "%LOG%"

REM 1) douyin sweep via ego-browser (max 15 min; continue regardless of exit code)
REM NOTE 2026-12-27: EGG_EGO_HOME env does NOT reach ego-browser's nodejs runtime (measured undefined);
REM HOME is now derived from the script's own path in dy_sweep_ego.mjs, so no env prefix here.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0dy_sweep_step.ps1" -TimeoutSec 720 >> "%LOG%" 2>&1
echo [%DATE% %TIME%] douyin step returned (see state\ego_sweep.log for START/TIMEOUT/DONE) >> "%LOG%"

REM 2) danbao render + push (max 15 min)
"C:\Program Files\Git\bin\bash.exe" -lc "cd '/c/Users/Q/AppData/Roaming/alma/workspaces/default/egg-daily' && /usr/bin/timeout -k 30 900 bash run_danbao.sh >> state_cron.log 2>&1" >> "%LOG%" 2>&1
echo [%DATE% %TIME%] danbao done >> "%LOG%"

REM 3) sleep if idle -- DISABLED 2026-12-27 (user: 停掉自动睡眠, the InteractiveToken switch made the idle check fire)
REM powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0sleep_if_idle.ps1" -IdleMinutes 10
REM 4) desktop toast: tell the user the run happened (reads saibodan\state\last_run.json)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0notify.ps1" >> "%LOG%" 2>&1
echo ===== %DATE% %TIME% end evening ===== >> "%LOG%"
endlocal