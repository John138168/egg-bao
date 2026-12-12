@echo off
REM 19:00 一顿全干完：抖音 evening -> 抓赛博鸡蛋+渲染蛋报+推送 -> 休眠
"C:\Program Files\Git\bin\bash.exe" -lc "cd '/c/Users/Q/AppData/Roaming/alma/workspaces/default/saibodan' && bash dy_sweep.sh evening >> state/dy_sweep.log 2>&1"
"C:\Program Files\Git\bin\bash.exe" -lc "cd '/c/Users/Q/AppData/Roaming/alma/workspaces/default/egg-daily' && bash run_danbao.sh >> state_cron.log 2>&1"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0sleep_if_idle.ps1" -IdleMinutes 10
