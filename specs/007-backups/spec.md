# Feature Specification: Encrypted Backups & Restore Test (P0-F7)

**Feature Branch**: `007-backups`
**Created**: 2026-10-27
**Status**: Draft
**Input**: D-14 (encrypted local DB + storage exports with restore testing, $0). Architecture v3 § Backups. Constitution Platform constraints: "A failed or missing restore test blocks production migrations." Roadmap production gate.
**Amended**: 2026-11-29 (S78-PO-6/7/8/9/11/18; S78-R30/R32/R37/R68) — nightly encrypted Google Drive delivery for DB backups, 120-day Drive-copy retention, an open legal/privacy confirmation item, and encrypted definitions for empty Storage buckets.

## User Scenarios & Testing _(mandatory)_

Actors: **Operator** (the PO, or someone acting on the PO's machine), **Reviewer**.

### User Story 1 - Create an encrypted backup (Priority: P1)

The operator runs one command against a database connection string. The command produces a timestamped backup folder containing:

- the encrypted roles, schema and data dumps
- an encrypted verification record (per-table row counts and content checksums)
- a plaintext manifest listing each encrypted file's SHA-256

Plaintext database content is never written to disk.

**Why this priority**: D-14. Supabase Free has no backups, and losing the ledger is unacceptable.

**Independent Test**: Run the backup against the local stack, then inspect the folder.

**Acceptance Scenarios**:

1. **Given** a reachable database and an encryption public key, **When** the backup runs, **Then** the folder contains only encrypted dump files, the encrypted verification record and the manifest, and the command exits 0.
2. **Given** any produced file other than the manifest, **When** scanned, **Then** no plaintext SQL or table data appears in it.
3. **Given** a missing key, an unreachable database or a dump failure, **When** the backup runs, **Then** it exits non-zero, leaves no partial folder marked complete, and prints no secrets or connection strings.

---

### User Story 2 - Retention (Priority: P2)

After each successful backup, older backups are pruned to keep: the newest per day for 14 days, the newest per ISO week for 8 weeks, and the newest per month for 12 months.

**Independent Test**: Unit-test the retention selection with synthetic dates. Integration: pruning deletes only non-retained folders.

**Acceptance Scenarios**:

1. **Given** backups over 18 months, **When** pruned, **Then** exactly the retained set remains, per the rule.
2. **Given** a failed backup, **When** it finishes, **Then** no pruning happens.

---

### User Story 3 - Restore test (Priority: P1)

The operator runs a restore test with a backup folder and the offline private key. The command:

- verifies the manifest hashes
- decrypts in memory
- restores into a fresh, isolated local database stack that is separate from the developer stack
- compares per-table row counts and checksums against the verification record
- runs a smoke query
- appends a pass/fail line to a local results log

**Why this priority**: Constitution: a failed or missing restore test blocks production migrations.

**Independent Test**: Seed data locally, back it up, restore-test it, then tamper with an archive and confirm the test fails.

**Acceptance Scenarios**:

1. **Given** a valid backup and the right key, **When** the restore test runs, **Then** every table's count and checksum match and the result is PASS.
2. **Given** a ciphertext file modified by even one byte, **When** run, **Then** it fails at hash verification (FAIL), and nothing is restored.
3. **Given** the wrong private key, **When** run, **Then** it fails clearly (FAIL).
4. **Given** the restore test, **When** it runs, **Then** the developer's normal local stack and its data are untouched.

### User Story 5 - Preserve empty Storage bucket definitions (Priority: P1)

The operator can back up and restore bucket definitions while Storage objects remain unsupported. Bucket rows are included in the encrypted backup; schema-dump Storage RLS policies are preserved. Any Storage object row blocks the backup before it can be completed or uploaded.

**Independent Test**: Hermetically test zero buckets, multiple empty buckets, and a Storage object row. On the local stack, back up and restore empty buckets, compare all captured definition fields, verify every restored bucket is private and there are no objects, then mutate a captured field and confirm restore-test fails.

**Acceptance Scenarios**:

1. **Given** no Storage buckets, **When** backup runs, **Then** it succeeds and captures an empty bucket-definition set.
2. **Given** N empty Storage buckets, **When** backup and restore-test run, **Then** each bucket is recreated with equal captured definitions, is private, and has no objects.
3. **Given** any row in `storage.objects`, **When** backup runs, **Then** it exits non-zero with `STORAGE_OBJECTS_UNSUPPORTED`, leaves no complete backup, and the Drive job makes no upload call.
4. **Given** a captured bucket definition is changed, **When** restore-test runs, **Then** verification fails.
5. **Given** Storage RLS policies in `pg_policies`, **When** backup and restore-test run, **Then** every policy definition is encrypted, recreated, and compared with the captured set.
6. **Given** any policies in `pg_policies` for schema `storage`, **When** backup and restore-test run, **Then** all policy definitions are encrypted in the backup, recreated on restore, and compared with the captured policy set; dropping or altering one restored policy makes restore-test fail.

### User Story 4 - Scheduled encrypted Google Drive backup (Priority: P1)

The PO configures a nightly Windows Task Scheduler job on the PO laptop to run the existing backup tooling and upload each completed encrypted database backup to the PO's dedicated LIFTER backup folder in Google Drive using rclone authenticated with the PO's own Google OAuth login. Age encryption completes before upload; plaintext database content never leaves the laptop. The job supports a dry run, records a local log, returns non-zero on failure, and removes only backup files older than 120 days inside that dedicated Drive folder. S78-PO-11 confirms deleted client data may remain in Drive backup copies for up to 120 days while live-data retention remains 30 days. Record legal/privacy review as the Open confirmation item DP-09 in `docs/13-production-readiness.md`.

**Independent Test**: Use PATH shims for fake `pg_dump` and rclone executables with temporary local directories; verify command order, encryption before upload, dry-run behavior, failure reporting, and that retention deletes only expired files under the configured backup folder.

**Acceptance Scenarios**:

1. **Given** valid age and rclone configuration on the PO laptop, **When** the scheduled job runs, **Then** it creates a complete encrypted DB backup, uploads only encrypted backup artifacts, logs the outcome locally, and exits 0.
2. **Given** a dump, encryption, upload, integrity, or pruning failure, **When** the job runs, **Then** it logs a redacted failure and exits non-zero; no incomplete backup is treated as uploaded or complete.
3. **Given** Drive backups both inside and outside the dedicated LIFTER backup folder, **When** retention runs, **Then** only files older than 120 days inside that folder are eligible for deletion.
4. **Given** dry-run mode, **When** the job runs, **Then** it reports planned backup, upload, and deletion actions without uploading or deleting Drive content.
5. **Given** a scheduled task setup, **When** configured on the PO laptop, **Then** Windows Task Scheduler runs the job nightly at the operator-configured time and rclone uses the PO's OAuth credentials from the PO's local rclone configuration.

### Edge Cases

- No storage buckets exist: the backup records an empty bucket-definition set and reports "0 buckets".
- Empty Storage buckets may be backed up by recording their definitions. Any row in `storage.objects`, across any bucket, makes backup fail closed with the fixed code `STORAGE_OBJECTS_UNSUPPORTED`; no backup is completed or uploaded until full Storage object backup/restore exists.
- Very large dumps: streaming encryption; memory stays bounded.
- Windows and Linux both supported for the operator (Docker required for the restore test).

## Requirements _(mandatory)_

- **FR-001**: The backup MUST dump roles, schema and data with the pinned database CLI, encrypting each stream to a recipient public key before it touches disk.
- **FR-002**: The backup MUST record per-table row counts and deterministic content checksums for all application tables (non-system schemas created by migrations, plus auth users), encrypted alongside.
- **FR-003**: The manifest MUST list each file's SHA-256, the creation time, the CLI version and the format version. It MUST contain no table data.
- **FR-004**: Retention MUST follow 14 daily / 8 weekly / 12 monthly, applied only after a successful backup.
- **FR-005**: The restore test MUST verify hashes before decrypting, restore into an isolated fresh stack (different project id and ports), compare all counts and checksums, run a smoke query, write a result line (timestamp, backup id, PASS/FAIL, reason code), then tear the stack down.
- **FR-006**: Private keys, connection strings and backup folders MUST never be committed (gitignore) or printed.
- **FR-007**: The scheduling of daily runs on the operator machine is documented (Windows Task Scheduler and cron), not automated by this feature.
- **FR-008**: The retention logic and verification comparisons MUST be unit-tested. The end-to-end backup → restore → tamper flow MUST be verified locally by the reviewer.
- **FR-009**: The PO laptop backup workflow MUST support a nightly Windows Task Scheduler invocation of the existing backup tooling and rclone upload to the dedicated LIFTER backup folder in the PO's Google Drive, authenticated with the PO's own OAuth login. The schedule time is operator-configured.
- **FR-010**: The workflow MUST encrypt database dump streams with age before any backup content leaves the laptop; only a completed backup's encrypted artifacts and non-sensitive manifest may be uploaded. Plaintext dumps and OAuth tokens MUST NOT be uploaded, committed, or written to logs. The rclone OAuth token MUST remain in the PO's local rclone configuration.
- **FR-011**: Drive retention MUST automatically delete only backup files older than 120 days and only within the dedicated LIFTER backup folder. It MUST NOT apply the existing local 14-day / 8-week / 12-month policy to Drive copies. Live data keeps its separate 30-day retention rule. Failed/incomplete backups MUST NOT trigger pruning.
- **FR-012**: The backup workflow MUST verify uploaded artifact integrity against the local manifest and support a periodic restore test using the existing restore-test tooling. A missing or failed restore test continues to block production migrations.
- **FR-013**: The workflow MUST provide a dry-run mode that performs no remote upload or deletion and reports the planned actions.
- **FR-014**: The workflow MUST write a local, redacted job log and return a non-zero exit status for dump, encryption, upload, integrity, retention, or restore-test failures.
- **FR-015**: Hermetic tests MUST use fake dump and rclone executables injected through PATH shims. Tests MUST assert encryption precedes upload, dry-run has no remote side effects, failure visibility is correct, and no path outside the dedicated backup folder is ever deleted.
- **FR-016**: The encrypted backup MUST capture every Storage bucket definition (`id`, `name`, `public`, `file_size_limit`, `allowed_mime_types`, and `owner`/`owner_id` when present), including the empty set when no buckets exist.
- **FR-017**: Before creating a completed backup, the workflow MUST check `storage.objects` across all buckets. If any object row exists, it MUST fail closed with the fixed code `STORAGE_OBJECTS_UNSUPPORTED`, remove any incomplete local backup folder, and prevent the Drive job from uploading anything. This restriction remains until full Storage object backup and restore are implemented.
- **FR-018**: The restore test MUST recreate captured bucket definitions and verify exact equality of the captured fields, that every restored bucket is private, and that `storage.objects` contains zero rows. It MUST fail if any definition differs.
- **FR-019**: The encrypted backup MUST capture every Storage RLS policy exposed by `pg_policies` for schema `storage`, including schema, table, policy name, permissive mode, roles, command, `qual`, and `with_check`. Restore-test MUST recreate the captured policies and compare the restored policy set with the captured set; a missing or altered policy MUST fail verification.

## Success Criteria _(mandatory)_

- **SC-001**: A local end-to-end run yields PASS with 100% of tables matching.
- **SC-002**: The tamper and wrong-key cases yield FAIL 100% of the time.
- **SC-003**: 0 plaintext dump bytes are found on disk after a backup.
- **SC-004**: The retention unit tests cover ≥ 18 months of synthetic history.
- **SC-005**: A hermetic scheduled-job test proves that uploaded database content is encrypted before transfer and that the PO OAuth token never appears in repository files or captured logs.
- **SC-006**: Retention tests prove that only files older than 120 days inside the dedicated LIFTER backup folder are deleted; a sentinel outside that folder and files at or newer than the cutoff remain untouched.
- **SC-007**: Dry-run tests observe zero upload and deletion calls; each injected operational failure produces a local redacted log entry and non-zero exit.
- **SC-008**: The scheduled job verifies uploaded manifest hashes and records a successful periodic restore-test result before the production backup gate can be closed.
- **SC-009**: Local round trips with zero buckets and with N empty buckets pass; the encrypted backup contains the exact captured definitions, and restore-test confirms definition equality, private buckets, and zero objects. A mutated captured definition makes restore-test fail.
- **SC-010**: A hermetic test with at least one `storage.objects` row in any bucket exits non-zero with `STORAGE_OBJECTS_UNSUPPORTED`, leaves no completed backup, and observes zero Drive upload calls.
- **SC-011**: The encrypted backup captures all Storage policy definitions, restore-test recreates and compares them, and a policy drop or alteration causes restore-test to fail.

## Assumptions

- The age format (X25519 recipients) through a pure-JS implementation. The private key is generated and kept offline by the PO; the repo provides a key-generation helper that writes it only where the operator chooses.
- Running against staging or prod requires the PO to supply the connection string at run time. No remote run happens in this feature.
- RPO ≤ 24 h and RTO ≤ 4 h are operational targets checked later in a drill against a fresh Free project (needs PO approval).
- GitHub Actions as an optional runner is out of scope. It would need a secret, which needs PO approval.
- The existing F7 implementation covers database dumps only. This amendment covers empty Storage bucket definitions, but not Storage objects. Any object row remains a fail-closed condition; BR-04 remains Open until full Storage object backup and restore, including integrity/recovery evidence, exists.
- The 120-day Drive retention is explicitly limited to Drive backup copies under S78-PO-8 and S78-PO-11. Deleted client data may remain in those copies for up to 120 days while live data retains the separate 30-day rule. Legal/privacy review is an Open confirmation item DP-09; this amendment records that review item and does not close it.
