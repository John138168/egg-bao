@echo off
REM EggBaoDaily 13:00 pipeline: douyin sweep (EGO LITE) -> danbao render+push (idle sleep removed 2026-12-27)
REM 2026-12-24: switched douyin sweep from Alma/Chrome to ego-browser (user request).
setlocal
set LOG=%~dp0state\task_evening.log
echo ===== %DATE% %TIME% start evening ===== >> "%LOG%"

REM 1) douyin sweep via ego-browser (max 15 min; continue regardless of exit code)
REM NOTE 2026-12-27: EGG_EGO_HOME env does NOT reach ego-browser's nodejs runtime (measured undefined);
REM HOME is now derived from the script's own path in dy_sweep_ego.mjs, so no env prefix here.
"C:\Program Files\Git\bin\bash.exe" -lc "cd '/c/Users/Q/AppData/Roaming/alma/workspaces/default/egg-daily' && /usr/bin/timeout -k 30 900 '/c/Users/Q/.local/share/ego/active_version_dir/ego-browser.exe' nodejs -e \"await import('file:///C:/Users/Q/AppData/Roaming/alma/workspaces/default/egg-daily/saibodan/dy_sweep_ego.mjs')\" >> state/ego_sweep.log 2>&1" >> "%LOG%" 2>&1
echo [%DATE% %TIME%] douyin ego done >> "%LOG%"

REM 2) danbao render + push (max 15 min)
"C:\Program Files\Git\bin\bash.exe" -lc "cd '/c/Users/Q/AppData/Roaming/alma/workspaces/default/egg-daily' && /usr/bin/timeout -k 30 900 bash run_danbao.sh >> state_cron.log 2>&1" >> "%LOG%" 2>&1
echo [%DATE% %TIME%] danbao done >> "%LOG%"

REM 3) sleep if idle -- DISABLED 2026-12-27 (user: 停掉自动睡眠, the InteractiveToken switch made the idle check fire)
REM powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0sleep_if_idle.ps1" -IdleMinutes 10
echo ===== %DATE% %TIME% end evening ===== >> "%LOG%"
endlocal