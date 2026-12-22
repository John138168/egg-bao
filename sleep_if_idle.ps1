# 干完活后休眠，但"有人在用就不睡"。
# 之前 run_all_*.cmd 直接 rundll32 SetSuspendState，19:04 用户正在用也被强制睡眠。
# 规则：整机空闲 >= IdleMinutes 才休眠；否则跳过并写日志。
param(
  [int]$IdleMinutes = 10,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$log = Join-Path $PSScriptRoot 'state\sleep_guard.log'
$logDir = Split-Path $log -Parent
if (-not (Test-Path $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }

function Write-Log($msg) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
  Add-Content -Path $log -Value $line -Encoding utf8
  Write-Host $line
}

# 2026-12-22: 任务改为 S4U（不管是否登录）后在 Session 0 跑，GetLastInputInfo 看不到交互会话的空闲，
# 会误判"无人使用"把正在用的机器睡掉 -> 非交互会话直接跳过休眠判断。
$sessionId = (Get-Process -Id $PID).SessionId
if ($sessionId -eq 0) {
  Write-Log "非交互会话（Session 0），跳过休眠判断（用户是否在用由系统电源策略管）。"
  exit 0
}

Add-Type -Namespace Win32 -Name Power -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)]
public struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
[DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
[DllImport("kernel32.dll")] public static extern uint GetTickCount();
'@

$lii = New-Object Win32.Power+LASTINPUTINFO
$lii.cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf($lii)
[void][Win32.Power]::GetLastInputInfo([ref]$lii)
$idleSec = ([Win32.Power]::GetTickCount() - $lii.dwTime) / 1000.0

# 有正在运行的交互式会话才算用户在；纯无人值守时也允许休眠
$threshold = $IdleMinutes * 60
Write-Log ("空闲 {0:N0} 秒（阈值 {1} 秒）" -f $idleSec, $threshold)

if ($idleSec -lt $threshold) {
  Write-Log "计算机在用（空闲不足），跳过休眠，保持唤醒。"
  exit 0
}

if ($DryRun) {
  Write-Log "[DryRun] 满足休眠条件，但本次不执行。"
  exit 0
}

Write-Log "无人使用，进入睡眠。"
& rundll32.exe powrprof.dll,SetSuspendState 0,1,0
