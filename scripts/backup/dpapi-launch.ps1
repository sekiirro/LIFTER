<#
.SYNOPSIS
PO-laptop launcher for the F7 nightly Drive backup and the PO-attended restore test.

.DESCRIPTION
Decrypts a DPAPI (CurrentUser) file in-process and injects the plaintext ONLY into
the child process environment (BACKUP_DB_URL for nightly backup, or a short-lived
age identity file for an attended restore test). Nothing is written to disk as
plaintext except the temporary identity file, which gets a Windows ACL restricted
to the current user and is deleted in `finally`. Fixed stage codes are emitted on
failure; the decrypted value is never emitted or logged.

The scheduled task must run with the Interactive logon type ("Run only when user
is logged on") as the PO user. DPAPI CurrentUser keys live in the user profile;
an S4U / service logon does not load that profile, so decryption would fail.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$RepositoryRoot,
  [Parameter(Mandatory = $true)][ValidateSet('Backup', 'RestoreTest')][string]$Mode,
  [string]$DbUrlFile = $(if ($env:LOCALAPPDATA) { [System.IO.Path]::Combine($env:LOCALAPPDATA, 'LIFTER-Secure', 'db-url.dpapi') } else { '' }),
  [string]$IdentityFile,
  # Test seam: dot-sourced file defining Invoke-DpapiDecrypt -Cipher <byte[]>.
  # Production omits it and uses ProtectedData.CurrentUser directly.
  [string]$DecryptScript,
  [string]$NodeBin,
  [string]$JobScript,
  [string[]]$JobArgs = @(),
  [string]$BackupDir,
  [string]$RestoreLogPath,
  [switch]$DryRun,
  # Prints a fixed DPAPI_ENV_CLEARED / DPAPI_ENV_PRESENT custody marker only.
  [switch]$ReportEnvState
)

$ErrorActionPreference = 'Stop'
$script:LaunchExit = 0
$originalDbUrl = $env:BACKUP_DB_URL

function Emit([string]$Text) {
  [Console]::Out.WriteLine($Text)
}

function Fail-Closed([string]$Code, [int]$ExitCode) {
  Emit "DPAPI_FAILED $Code"
  $script:LaunchExit = $ExitCode
}

function Quote-Arg([string]$Value) {
  '"' + $Value.Replace('"', '\"') + '"'
}

function Read-Secret([string]$Path, [string]$Kind) {
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    Fail-Closed "${Kind}_FILE_MISSING" 10
    return $null
  }
  $cipher = [System.IO.File]::ReadAllBytes($Path)
  try {
    if ($DecryptScript) {
      . $DecryptScript
      $plain = Invoke-DpapiDecrypt -Cipher $cipher
      if ($plain -is [byte[]]) {
        $plain = [System.Text.Encoding]::UTF8.GetString($plain)
      }
      return [string]$plain
    }
    Add-Type -AssemblyName System.Security
    $plain = [System.Security.Cryptography.ProtectedData]::Unprotect(
      $cipher,
      $null,
      [System.Security.Cryptography.DataProtectionScope]::CurrentUser
    )
    return [System.Text.Encoding]::UTF8.GetString($plain)
  } catch {
    Fail-Closed "${Kind}_DECRYPT_FAILED" 11
    return $null
  }
}

$secret = $null
$childArgs = @()
$extraEnv = @{}

if ($Mode -eq 'Backup') {
  if (-not $DbUrlFile) {
    Fail-Closed 'DB_URL_FILE_MISSING' 10
  } else {
    $secret = Read-Secret $DbUrlFile 'DB_URL'
    if ($script:LaunchExit -eq 0) {
      if ([string]::IsNullOrWhiteSpace($secret)) {
        Fail-Closed 'DB_URL_EMPTY' 12
      } else {
        # ProcessStartInfo.EnvironmentVariables affects this child only.
        $extraEnv['BACKUP_DB_URL'] = $secret
        $secret = $null
      }
    }
  }
  if ($script:LaunchExit -eq 0) {
    if (-not $JobScript) {
      $JobScript = [System.IO.Path]::Combine(
        $RepositoryRoot, 'scripts', 'backup', 'drive-backup.mjs'
      )
    }
    $childArgs = @($JobArgs)
    if ($DryRun) { $childArgs += '--dry-run' }
  }
} else {
  if (-not $IdentityFile) {
    Fail-Closed 'IDENTITY_FILE_MISSING' 10
  } else {
    $secret = Read-Secret $IdentityFile 'IDENTITY'
    if (
      $script:LaunchExit -eq 0 -and [string]::IsNullOrWhiteSpace($secret)
    ) {
      Fail-Closed 'IDENTITY_EMPTY' 12
    }
  }
  if ($script:LaunchExit -eq 0) {
    if (-not $JobScript) {
      $JobScript = [System.IO.Path]::Combine(
        $RepositoryRoot, 'scripts', 'backup', 'restore-test.mjs'
      )
    }
    if (-not $BackupDir) { Fail-Closed 'BACKUP_DIR_MISSING' 10 }
  }
}

$tempIdentity = $null
try {
  if ($script:LaunchExit -ne 0) {
    # Fail closed: never start a child after a custody failure.
  } else {
    if ($Mode -eq 'RestoreTest') {
      $tempIdentity = [System.IO.Path]::Combine(
        [System.IO.Path]::GetTempPath(),
        "lifter-age-identity-$([guid]::NewGuid().ToString('N'))"
      )
      [System.IO.File]::WriteAllText($tempIdentity, $secret.Trim() + "`n")
      # PowerShell Core defines $IsWindows as a ReadOnly automatic variable (case-insensitive).
      $onWindows = $PSVersionTable.PSEdition -eq 'Desktop' -or $IsWindows
      if ($onWindows) {
        $acl = Get-Acl -LiteralPath $tempIdentity
        $acl.SetAccessRuleProtection($true, $false)
        $me = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
        $rule = [System.Security.AccessControl.FileSystemAccessRule]::new(
          $me, 'FullControl', 'Allow'
        )
        $acl.SetAccessRule($rule)
        Set-Acl -LiteralPath $tempIdentity -AclObject $acl
      }
      $childArgs = @('--backup', $BackupDir, '--identity-file', $tempIdentity)
      if ($RestoreLogPath) { $childArgs += @('--log', $RestoreLogPath) }
      if ($JobArgs) { $childArgs += $JobArgs }
      $secret = $null
    }

    $node = if ($NodeBin) { $NodeBin } else {
      (Get-Command node -ErrorAction Stop).Source
    }
    $psi = [System.Diagnostics.ProcessStartInfo]::new()
    $psi.FileName = $node
    $psi.WorkingDirectory = $RepositoryRoot
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $argText = Quote-Arg $JobScript
    foreach ($arg in $childArgs) { $argText += ' ' + (Quote-Arg $arg) }
    $psi.Arguments = $argText
    foreach ($key in $extraEnv.Keys) {
      $psi.EnvironmentVariables[$key] = [string]$extraEnv[$key]
    }

    $proc = [System.Diagnostics.Process]::new()
    $proc.StartInfo = $psi
    [void]$proc.Start()
    $stdoutTask = $proc.StandardOutput.ReadToEndAsync()
    $stderrTask = $proc.StandardError.ReadToEndAsync()
    $proc.WaitForExit()
    $childOut = $stdoutTask.GetAwaiter().GetResult()
    $childErr = $stderrTask.GetAwaiter().GetResult()
    if ($childOut) { [Console]::Out.Write($childOut) }
    if ($childErr) { [Console]::Error.Write($childErr) }
    if ($proc.ExitCode -ne 0) { $script:LaunchExit = 13 }
  }
} catch {
  Fail-Closed 'JOB_LAUNCH_FAILED' 14
} finally {
  if ($tempIdentity -and (Test-Path -LiteralPath $tempIdentity)) {
    try {
      Remove-Item -LiteralPath $tempIdentity -Force -ErrorAction SilentlyContinue
    } catch {
      # Best effort; the file held only a transient age identity in a user-only temp path.
    }
  }
  if ($ReportEnvState) {
    if ($env:BACKUP_DB_URL -eq $originalDbUrl) {
      Emit 'DPAPI_ENV_CLEARED'
    } else {
      Emit 'DPAPI_ENV_PRESENT'
    }
  }
}

exit $script:LaunchExit
