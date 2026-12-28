# LIFTER — Production Readiness (outstanding)

## S97 final state (2026-12-22)

Production is live on `445797c6`; see [release evidence](evidence/s97-production-release.md). Backup was deferred for this release because no real clients were present. DB and Storage backup/restore proof remains required before real clients; historical instructions below do not constitute approval to execute them.

## PO laptop: encrypted Google Drive backup

The F7 job backs up database content only; Storage export is still unsupported.
On the PO laptop, install rclone and run `rclone config` to create a Google Drive
remote using the PO's Google OAuth login. Keep rclone's token in its local
configuration; do not copy it into repository files, command arguments, or logs.
Choose a dedicated folder inside that Drive remote for LIFTER backup copies.

**Key custody (PO-22).** The nightly scheduled job uses ONLY the age recipient
(public key). The age identity (private key) is never needed by the nightly job:
it stays in the PO's external backup and in one DPAPI-protected file on the PO
laptop, used only for an explicitly PO-attended restore verification. The
database URL is already DPAPI-protected at `%LOCALAPPDATA%\LIFTER-Secure\db-url.dpapi`.
No plaintext persistent credential is written by the tooling and no secret is
printed to stdout/logs.

Exact PO steps, in order:

1. **Create the identity DPAPI file.** From a PowerShell prompt running as the PO
   user, with the age identity in a file the PO already keeps offline:

   ```powershell
   Add-Type -AssemblyName System.Security
   $identity = [System.IO.File]::ReadAllBytes('C:\path\to\age-identity.txt')
   $protected = [System.Security.Cryptography.ProtectedData]::Protect($identity, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
   [System.IO.File]::WriteAllBytes("$env:LOCALAPPDATA\LIFTER-Secure\age-identity.dpapi", $protected)
   Remove-Variable identity, protected
   ```

   Confirm the external backup first, then delete the plaintext source from the
   laptop. Keep the recipient (public key) in `BACKUP_RECIPIENT_FILE`.

2. **Set the PO user environment:** `BACKUP_DRIVE_REMOTE` (rclone remote name),
   `BACKUP_DRIVE_FOLDER` (dedicated relative folder), `BACKUP_OUT_ROOT`,
   `BACKUP_RECIPIENT_FILE`, `BACKUP_JOB_LOG`, `BACKUP_JOB_STATE`, and optionally
   `BACKUP_RESTORE_LOG`. Do **not** set `BACKUP_DB_URL` or `BACKUP_IDENTITY_FILE`:
   the launcher supplies the DB URL to the child process from DPAPI, and the
   identity is only passed by the attended restore launcher.

3. **Register the task with `-Register`** (preview without it first):

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\backup\register-task.ps1 -RepositoryRoot . -ScheduleTime 02:00 -Register
   ```

   The task runs as the PO user with **Interactive logon** ("Run only when user
   is logged on"). DPAPI `CurrentUser` keys live in the PO user profile; an S4U /
   service logon does not load that profile, so `Unprotect` would fail. The task
   invokes `scripts/backup/dpapi-launch.ps1`, which decrypts the DB URL in-process,
   sets `BACKUP_DB_URL` only in the child process environment, and clears it on
   exit. Nothing is registered by this repository change; the time is
   operator-configured.

4. **Dry run** (no upload or deletion):

   ```powershell
   npm run backup:dpapi -- -DryRun
   ```

   Confirm the redacted `BACKUP_JOB_LOG` shows `DRY_RUN` / `PLAN_READY` and that
   no rclone upload or delete occurred.

5. **First real upload** (PO present):

   ```powershell
   npm run backup:dpapi
   ```

   Confirm only encrypted artifacts and the plaintext manifest were uploaded,
   integrity verification passed, and only Drive files older than 120 days in
   the dedicated folder were pruned.

6. **Restore verification** (PO-attended): download the chosen backup folder from
   Drive with rclone under the PO's OAuth login, then run:

   ```powershell
   npm run backup:dpapi-restore -- -IdentityFile "$env:LOCALAPPDATA\LIFTER-Secure\age-identity.dpapi" -BackupDir <downloaded-folder> -RestoreLogPath <path>
   ```

   The launcher decrypts the identity in memory into a temporary file with a
   user-only ACL and deletes it after the child exits. `restore-test.mjs` verifies
   hashes, restores into an isolated local stack, compares checks, and appends a
   PASS/FAIL line to the restore log. A failed or missing restore test continues
   to block production migrations; the nightly job merely records a recent PASS
   from that log as `RESTORE_EVIDENCE` and never reads the private key.

7. **Nightly schedule:** once steps 4-6 pass, let the registered daily task run
   at the configured time. It uses the recipient file only and logs a redacted
   outcome; a missing file or undecryptable DPAPI value fails closed with a fixed
   stage code.

**BR-04 stays Open** until the PO records the first real encrypted backup and a
successful restore verification. DP-09 legal/privacy confirmation for 120-day
Drive copies remains Open in [the current readiness register](13-production-readiness.md).

The table below records the PO-approved gates as they stood on 2026-10-27, except the recovery link expiry and recovery-session window rows, which record the PO's ND-F4-3 decisions of 2026-10-29, and the pilot-volumes row, which records the later S31-PO-4 decision of 2026-11-04; its statuses are historical, not a current readiness report. Use [docs/13-production-readiness.md](13-production-readiness.md) for current status and Go-Live sign-off. These gates do not block local development or ordinary PR merges. Any deployment, cloud migration or paid service separately requires explicit PO approval.

D-20 approves Frankfurt (`eu-central-1`), including the legal question: YBS previously operated using German hosting without issues. The dedicated LIFTER org (`qsxknusdawhqqhnqfalf`, plan free verified via API) has one cloud project, `lifter-prod` (`aaxswvjjxdmwbhgcgjyo`, ACTIVE_HEALTHY). Development/testing use local Docker; there is no cloud staging project. Both PO Free slots are used (YBS 1 + LIFTER 1). D-21 fixes the Cloudflare target to the LIFTER Free account (`c3a2ab30d3888eda7071b02916732b69`), PO-confirmed with no paid subscription and pinned in both Wrangler configs; the personal account is never used. Nothing deployed; no cloud migrations.

| Item                                                                     | Source/decision id                         | Status                                                                                                                                        | What closes it                                                                                                                                                                                                                                    | Blocks                                                                  |
| ------------------------------------------------------------------------ | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Client closure retention period                                          | B4 (remaining), D-20                       | OPEN                                                                                                                                          | PO approves the retention period.                                                                                                                                                                                                                 | Production with real client data                                        |
| Audit retention                                                          | B4 (remaining), ND-F5-1                    | OPEN                                                                                                                                          | PO approves the audit retention period.                                                                                                                                                                                                           | Production with real client data                                        |
| Remaining F4 decisions                                                   | ND-F4-1, ND-F4-2, ND-F4-5, ND-F4-6         | OPEN                                                                                                                                          | PO explicitly resolves each decision; no policy defaults are approved.                                                                                                                                                                            | Production with real client data                                        |
| Recovery link expiry                                                     | ND-F4-3; PO 2026-10-29                     | DECIDED — 60 minutes in all environments; single-use; issuing a replacement invalidates earlier unused links for the same account and purpose | Set explicitly (`otp_expiry = 3600`, branch `recovery-timers`, pending merge) and verify the hosted Auth email OTP expiry is 3600 seconds before production. Distinct from the recovery-session window.                                           | Production with real client data                                        |
| Recovery rate limits                                                     | ND-F4-4                                    | OPEN                                                                                                                                          | PO approves rate limits.                                                                                                                                                                                                                          | Production with real client data                                        |
| Recovery-session window                                                  | F4; PO 2026-10-27; PO 2026-10-29 (ND-F4-3) | DECIDED — 15 minutes in all environments (enforced: `RECOVERY_SESSION_MAX_AGE_SECONDS = 900` in `lib/auth/recovery-session.ts`)               | Independent of link expiry: a link verified before it expires starts a fresh 15-minute session. Password recovery never changes client approval status.                                                                                           | Production with real client data                                        |
| Self-service email reset / SMTP                                          | ND-F4-7                                    | OPEN                                                                                                                                          | PO approves SMTP configuration and self-service email reset; configure and validate SMTP after approval.                                                                                                                                          | Production self-service email reset with real client data               |
| Pilot volumes                                                            | ND-F8-1                                    | OPEN                                                                                                                                          | Illustrative pilot input decided by S31-PO-4; schema and units must be verified before measurement; PO-approved clients/workspaces/staff/plans/versions volumes and a dated measurement at those volumes (docs/13-production-readiness.md PI-03). | Production capacity validation remains pending measurement and approval |
| Deployment approval for measured run                                     | ND-F8-2; D-20/D-21                         | OPEN                                                                                                                                          | Explicit PO approval for the measured deployment to the approved LIFTER targets; target selection alone is not deployment approval.                                                                                                               | Deployment and production measurements                                  |
| Dedicated test account                                                   | ND-F8-3; D-20                              | OPEN                                                                                                                                          | PO authorizes a dedicated test account and its use for authenticated route measurements; local Docker or approved lifter-prod only.                                                                                                               | Production authenticated route validation                               |
| Staging restore drill (revised target)                                   | ND-F7-2; D-20                              | OPEN                                                                                                                                          | Complete and record the restore drill against local Docker, or lifter-prod only with explicit PO approval; no cloud staging project.                                                                                                              | Production with real client data                                        |
| First real encrypted backup + restore test                               | D-14; F7 / ND-F7-2                         | OPEN — needs PO age identity                                                                                                                  | PO supplies the age identity through the approved local key-custody process; complete and record the encrypted backup and successful restore test.                                                                                                | Production with real client data                                        |
| Explicit PO approval for any deployment, cloud migration or paid service | PO 2026-10-27; ND-F8-2                     | OPEN                                                                                                                                          | Explicit PO approval for the specific action before it occurs.                                                                                                                                                                                    | Any deployment, cloud migration or paid service                         |
