@echo off
REM 抖音巡检（纯脚本，不依赖大模型）：参数 morning / evening
setlocal
set MODE=%~1
if "%MODE%"=="" set MODE=morning
"C:\Program Files\Git\bin\bash.exe" -lc "cd /c/Users/Q/AppData/Roaming/alma/workspaces/default/saibodan && bash dy_sweep.sh %MODE% >> state/dy_sweep.log 2>&1"
if "%MODE%"=="morning" (
  if not errorlevel 1 (
    REM 早上跑完休眠省电；到点由晚间任务 WakeToRun 自动唤醒
    rundll32.exe powrprof.dll,SetSuspendState 0,1,0
  )
)
endlocal
