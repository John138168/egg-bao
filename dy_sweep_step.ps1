param([int]$TimeoutSec = 720)

$ErrorActionPreference = 'Continue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$stateDir = Join-Path $here 'state'
if (-not (Test-Path $stateDir)) { New-Item -ItemType Directory -Path $stateDir | Out-Null }
$log = Join-Path $stateDir 'ego_sweep.log'
$run = Join-Path $stateDir 'ego_sweep.run.log'
$errf = Join-Path $stateDir 'ego_sweep.run.err'

$ego = 'C:\Users\Q\.local\share\ego\active_version_dir\ego-browser.exe'
if (-not (Test-Path $ego)) {
    $c = Get-Command ego-browser -ErrorAction SilentlyContinue
    if ($c) { $ego = $c.Source } else { Add-Content $log "===== dy-step ERROR: ego-browser.exe not found ====="; exit 2 }
}

$mjs = ((Join-Path $here 'saibodan\dy_sweep_ego.mjs') -replace '\\', '/')
$js = "await import('file:///$mjs')"

Add-Content $log "===== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') dy-step START (hard timeout ${TimeoutSec}s) ====="
foreach ($f in @($run, $errf)) { if (Test-Path $f) { Remove-Item $f -Force -ErrorAction SilentlyContinue } }

# 2026-12-29 fix: Start-Process 不自动给参数加引号，'-e' 的脚本必须自己包一层双引号，
# 否则命令行变成 `nodejs -e await import(...)`，eval 到的只有裸 `await` →
# ReferenceError: await is not defined at [eval]:1（12-29 13:00 抖音步秒失败的原因）
$p = Start-Process -FilePath $ego -ArgumentList @('nodejs', '-e', "`"$js`"") -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput $run -RedirectStandardError $errf
$t0 = Get-Date   # 2026-12-30 fix: $p.StartTime 取不到时 op_Subtraction 报 MethodException，自己记开始时间
Add-Content $log "dy-step pid=$($p.Id)"

$finished = $p.WaitForExit($TimeoutSec * 1000)
$timedOut = $false
if (-not $finished) {
    $timedOut = $true
    # 2026-12-29 fix: 必须 /T 连子进程一起收。只杀启动器 PID 时 ego 子进程会残留，
    # 继续在后台扫完并写回 dy-<date>.json（今天 16:09 那次 75s 验证就这样多写出一版 20 条）
    Add-Content $log "===== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') dy-step TIMEOUT after ${TimeoutSec}s -> taskkill /F /T /PID $($p.Id) ====="
    & taskkill /F /T /PID $p.Id 2>&1 | ForEach-Object { Add-Content $log "taskkill: $_" }
    Start-Sleep -Seconds 3
    if (-not $p.HasExited) { try { Stop-Process -Id $p.Id -Force -ErrorAction Stop; Add-Content $log "Stop-Process fallback: killed $($p.Id)" } catch { } }
}

foreach ($f in @($run, $errf)) {
    if (Test-Path $f) {
        try { Get-Content -LiteralPath $f -Encoding UTF8 | Add-Content $log } catch { Add-Content $log "dy-step log flush failed: $($_.Exception.Message)" }
        try { Remove-Item $f -Force -ErrorAction SilentlyContinue } catch { }
    }
}

$D = Get-Date -Format 'yyyy-MM-dd'
$dy = Join-Path $here "saibodan\state\dy-$D.json"
if (Test-Path $dy) {
    $n = 0
    try { $n = (Get-Content $dy -Raw -Encoding UTF8 | ConvertFrom-Json).items.Count } catch { }
    $mins = [math]::Round(((Get-Date) - $t0).TotalMinutes, 1)
    Add-Content $log "===== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') dy-step DONE: dy-$D.json items=$n elapsed=${mins}min timedOut=$timedOut ====="
    exit 0
} else {
    Add-Content $log "===== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') dy-step FAILED: dy-$D.json not generated timedOut=$timedOut ====="
    exit 1
}
