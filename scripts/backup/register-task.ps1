param(
  [Parameter(Mandatory = $true)][string]$RepositoryRoot,
  [Parameter(Mandatory = $true)][string]$ScheduleTime,
  [string]$TaskName = 'LIFTER Encrypted Drive Backup',
  [switch]$Register
)

$root = (Resolve-Path -LiteralPath $RepositoryRoot).Path
$node = (Get-Command node -ErrorAction Stop).Source
$script = Join-Path $root 'scripts\backup\drive-backup.mjs'
if (-not (Test-Path -LiteralPath $script -PathType Leaf)) {
  throw 'drive-backup.mjs was not found under RepositoryRoot.'
}
$time = [DateTime]::ParseExact($ScheduleTime, 'HH:mm', [Globalization.CultureInfo]::InvariantCulture)
$action = New-ScheduledTaskAction -Execute $node -Argument "`"$script`"" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Daily -At $time
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew

if ($Register) {
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Description 'Runs the configured LIFTER encrypted Google Drive backup.' -Force | Out-Null
  Write-Output "Registered task '$TaskName' for daily run at $($time.ToString('HH:mm'))."
} else {
  Write-Output 'Preview only. Review the values below, then add -Register on the PO laptop to create the task:'
  Write-Output "TaskName: $TaskName"
  Write-Output "Daily at: $($time.ToString('HH:mm'))"
  Write-Output "Program: $node"
  Write-Output "Arguments: `"$script`""
  Write-Output "Start in: $root"
  Write-Output 'The job reads BACKUP_DRIVE_REMOTE, BACKUP_DRIVE_FOLDER, BACKUP_OUT_ROOT, BACKUP_JOB_LOG, BACKUP_JOB_STATE, BACKUP_RECIPIENT_FILE, and BACKUP_DB_URL from the task account environment.'
}
