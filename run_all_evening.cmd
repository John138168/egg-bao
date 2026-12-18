@echo off
REM 19:00 一顿全干完：抖音 evening -> 抓赛博鸡蛋+渲染蛋报+推送 -> 休眠
REM 2026-12-17 改：两段互不拖累。上一版是「抖音抓完才跑蛋报」，
REM 结果 19:00 那次抖音段被终止（0xC000013A 控制台关闭），蛋报压根没跑，
REM 页面自然没更新。现在给两段各自加硬超时，且无论第一段成败都跑第二段。
setlocal
set LOG=%~dp0state\task_evening.log
echo ===== %DATE% %TIME% 开始 evening ===== >> "%LOG%"

REM 1) 抖音抓取：最多 12 分钟；超时/被杀都继续往下，不拖死整条流水线
"C:\Program Files\Git\bin\bash.exe" -lc "cd '/c/Users/Q/AppData/Roaming/alma/workspaces/default/saibodan' && /usr/bin/timeout -k 30 720 bash dy_sweep.sh evening >> state/dy_sweep.log 2>&1; echo dy_sweep_EXIT=$?"
echo [%DATE% %TIME%] 抖音段结束 >> "%LOG%"

REM 2) 蛋报：渲染+推送（真正的产出，绝不能因为上一段失败就跳过）；最多 15 分钟
"C:\Program Files\Git\bin\bash.exe" -lc "cd '/c/Users/Q/AppData/Roaming/alma/workspaces/default/egg-daily' && /usr/bin/timeout -k 30 900 bash run_danbao.sh >> state_cron.log 2>&1; echo run_danbao_EXIT=$?"
echo [%DATE% %TIME%] 蛋报段结束 >> "%LOG%"

REM 3) 空闲才休眠
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0sleep_if_idle.ps1" -IdleMinutes 10
echo ===== %DATE% %TIME% 结束 evening ===== >> "%LOG%"
endlocal
