param(
  [Parameter(Mandatory = $true)][string]$RepositoryRoot,
  [Parameter(Mandatory = $true)][string]$ScheduleTime,
  [string]$TaskName = 'LIFTER Encrypted Drive Backup',
  [string]$DbUrlFile = "$env:LOCALAPPDATA\LIFTER-Secure\db-url.dpapi",
  [switch]$Register
)

$root = (Resolve-Path -LiteralPath $RepositoryRoot).Path
$launcher = [System.IO.Path]::Combine($root, 'scripts', 'backup', 'dpapi-launch.ps1')
if (-not (Test-Path -LiteralPath $launcher -PathType Leaf)) {
  throw 'dpapi-launch.ps1 was not found under RepositoryRoot.'
}
$pwsh = (Get-Command pwsh -ErrorAction SilentlyContinue).Source
$powershell = (Get-Command powershell.exe -ErrorAction SilentlyContinue).Source
$shell = if ($pwsh) { $pwsh } else { $powershell }
if (-not $shell) { throw 'Neither pwsh nor powershell.exe was found.' }
$time = [DateTime]::ParseExact($ScheduleTime, 'HH:mm', [Globalization.CultureInfo]::InvariantCulture)

# The task runs the DPAPI launcher as the PO user with "Run only when user is
# logged on" (Interactive). DPAPI CurrentUser keys live in that user's profile;
# an S4U/service logon ("Run whether user is logged on or not" without a stored
# password) does not load the profile, so Unprotect would fail. Interactive
# logon keeps decryption in-process under the PO account and never stores a
# task password on this machine.
$arguments = '-NoProfile -ExecutionPolicy Bypass -File "' + $launcher +
  '" -RepositoryRoot "' + $root + '" -Mode Backup -DbUrlFile "' + $DbUrlFile + '"'
$action = New-ScheduledTaskAction -Execute $shell -Argument $arguments -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Daily -At $time
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew
$user = "$env:USERDOMAIN\$env:USERNAME"
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive

if ($Register) {
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Runs the PO-laptop DPAPI-protected nightly encrypted Google Drive backup.' -Force | Out-Null
  Write-Output "Registered task '$TaskName' for daily run at $($time.ToString('HH:mm')) as $user (Interactive logon; runs only while the PO user is logged on)."
} else {
  Write-Output 'Preview only. Review the values below, then add -Register on the PO laptop to create the task:'
  Write-Output "TaskName: $TaskName"
  Write-Output "Daily at: $($time.ToString('HH:mm'))"
  Write-Output "Program: $shell"
  Write-Output "Arguments: $arguments"
  Write-Output "Start in: $root"
  Write-Output "Principal: $user (Interactive - run only when the PO user is logged on; required for DPAPI CurrentUser)"
  Write-Output 'The launcher decrypts the DPAPI DB URL in-process and sets BACKUP_DB_URL only in the child process environment. The job reads BACKUP_DRIVE_REMOTE, BACKUP_DRIVE_FOLDER, BACKUP_OUT_ROOT, BACKUP_RECIPIENT_FILE, BACKUP_JOB_LOG, BACKUP_JOB_STATE, and BACKUP_RESTORE_LOG from the PO user environment. The age identity is NOT used by the nightly job.'
}
