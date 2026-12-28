$ErrorActionPreference = 'Continue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$f = Join-Path $here 'saibodan\state\last_run.json'
if (-not (Test-Path $f)) { Write-Output 'no receipt'; exit 0 }

$r = $null
try { $r = Get-Content $f -Raw -Encoding UTF8 | ConvertFrom-Json } catch { Write-Output 'bad receipt'; exit 0 }
$today = Get-Date -Format 'yyyy-MM-dd'
if ($r.date -ne $today) { Write-Output "receipt is for $($r.date), not today"; exit 0 }

$ok = [bool]$r.pushed
$title = if ($ok) { 'egg·BAO 今天已跑' } else { 'egg·BAO 今天跑了，但没推上去' }
$body = "TOP $($r.top) / 抖音 $($r.dy) / 大小厂 $($r.bigsmall) · $(if ($ok) { '推送成功' } else { '等待补推' })"

try {
    [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null
    $tpl = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
    $txt = $tpl.GetElementsByTagName('text')
    $txt.Item(0).AppendChild($tpl.CreateTextNode($title)) | Out-Null
    $txt.Item(1).AppendChild($tpl.CreateTextNode($body)) | Out-Null
    $n = New-Object Windows.UI.Notifications.ToastNotification $tpl
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($n)
    Write-Output "toast sent: $title | $body"
} catch {
    Write-Output "toast failed: $($_.Exception.Message)"
}
