# Implementation Plan: Encrypted Backups & Restore Test (P0-F7)

**Branch**: `007-backups` (from `main`, independent of the stack) | **Spec**: [spec.md](spec.md)
**Amended**: 2026-11-29 (S78-PO-6/7/8/9/11/18; S78-R30/R32/R37/R68)

## Summary

This feature adds Node ESM operator scripts in `scripts/backup/`:

- `keygen.mjs`
- `backup.mjs`
- `restore-test.mjs`
- `lib/*.mjs`, pure and unit-tested

They use the pinned Supabase CLI (`npx supabase@2.122.0`) for dumps, `age-encryption` for streaming encryption, `postgres` for verification queries, and `docker exec` with `psql` inside the isolated restore stack's DB container for restores. This follows the Supabase CLI backup/restore procedure: roles → schema → `SET session_replication_role = replica` → data, in a single transaction with `ON_ERROR_STOP`.

The scheduled delivery extends the existing backup command with an operator-configured Windows Task Scheduler nightly invocation and an rclone Google Drive upload. Configure rclone on the PO laptop with the PO's OAuth login; its token stays in the local rclone config. Upload is allowed only after the age-encrypted backup and manifest are complete and verified. A dedicated LIFTER backup folder is the sole root for Drive retention: prune backup files older than 120 days there, leaving all other Drive paths untouched. This retention applies to Drive copies only; local backup retention remains FR-004, and live data remains governed by its 30-day rule. Add explicit dry-run mode, local redacted job logging, non-zero operational failure exits, upload integrity verification, and periodic restore-test invocation/evidence.

The backup supports empty Storage buckets by checking `storage.objects` across all buckets before writing backup artifacts, then encrypting a normalized bucket-definition list in `storage-buckets.json.age`. The list includes `id`, `name`, `public`, `file_size_limit`, `allowed_mime_types`, and `owner`/`owner_id` where present; zero buckets is a valid empty list. Any object row fails with `STORAGE_OBJECTS_UNSUPPORTED`, removes the incomplete backup, and prevents the Drive job from uploading. Restore-test recreates the captured definitions only after the database schema is restored, then verifies exact equality of the captured fields, private buckets, and zero object rows. Because the schema dump omits Storage RLS policies, the encrypted backup also captures every `pg_policies` row for schema `storage` and its definition fields, recreates those policies after schema restoration, and compares the restored set with the captured set. A missing or altered policy must fail restore-test. This does not provide object backup/restore, so BR-04 remains Open.

## Technical Context

- **Runtime**: Node 24.
- **New dependencies (exact)**: `age-encryption@0.3.1` (BSD-3-Clause, devDependency, operator tooling only) and `postgres@3.4.9` (devDependency, already used by F3 on another branch).
- **Restore target**: a temporary Supabase workdir in the OS temp folder with `project_id = "lifter-restore"` and every port shifted by +1000. `supabase start --workdir <tmp>` without migrations, then the dumps are applied. Afterwards `supabase stop --no-backup --workdir <tmp>` and the temp folder is deleted.
- **Testing**: unit tests (`tests/unit/backup-*.test.ts`) for retention, manifest building/verification, checksum comparison, CLI arg parsing and log redaction. The end-to-end test is run by the reviewer (Docker).
- **Scheduled job tests**: hermetic integration tests create temporary PATH shims for fake `pg_dump` and rclone executables. Capture arguments and stdin/file payloads to establish that encryption completes before upload; provide a fake Drive tree and verify only expired files within the dedicated LIFTER backup folder can be removed. Cover dry-run with zero upload/delete calls, token redaction, integrity mismatch, and non-zero/log behavior for each failure stage. Tests must not call the real dump or rclone executable or access the network.
- **Storage tests**: unit tests inject database query results for zero buckets, multiple empty buckets, and any object row. The object-row case must fail with `STORAGE_OBJECTS_UNSUPPORTED`, leave no completed local artifact, and prevent Drive upload. Restore tests verify reconstructed definitions and fail after a captured-field mutation. Policy tests capture all `pg_policies` rows for schema `storage`, recreate and compare them, and fail after a policy is dropped or altered. A local Stack C round trip verifies bucket definitions and policy equality after restore.
- **Scheduling**: document a Windows Task Scheduler action and nightly trigger configured by the operator on the PO laptop. Do not embed credentials in task arguments, repository files, or logs. The operator-configured time is not fixed by this spec.

## Design

- **Dump.** `supabase db dump --db-url <url>` three times: `--role-only`, default (schema) and `--data-only --use-copy`. Stdout is piped into the age `Encrypter` stream, then to the file `<id>/{roles,schema,data}.sql.age`, so nothing is written in plaintext. stderr is captured and passed through a redaction filter that strips URLs and passwords.
- **Checks.** Connect with `postgres(url)`. For every table in non-system schemas, excluding `pg_*`, `information_schema`, Supabase-managed schemas other than `auth.users`, `storage`, `realtime`, `supabase_*`, `extensions`, `graphql*`, `vault`, `pgsodium*`, `net`, `cron` and `_realtime`, compute `count(*)` and `md5(coalesce(string_agg(md5(t::text), '' order by md5(t::text)), ''))`. Order-independent. Also `auth.users` (count + checksum of `id` only). Encrypt to `checks.json.age`.
- **Manifest.** `manifest.json` = `{ format: 1, id, created_at, cli: '2.122.0', files: { name: sha256 } }`. Written last, and its presence marks the backup complete. Folders without a manifest are treated as incomplete and pruned.
- **Retention.** `selectRetained(ids: Date[], now)` returns the set to keep, using UTC calendar days, ISO weeks and months as in the spec.
- **Restore test.**
  1. Verify the manifest hashes.
  2. Decrypt the files to memory buffers.
  3. Create the temp workdir with `supabase/config.toml` (copied from the repo with project_id and ports rewritten).
  4. `supabase start -x <same exclusions as CI>`.
  5. `docker exec -i supabase_db_lifter-restore psql -v ON_ERROR_STOP=1 --single-transaction -U postgres -d postgres`, with stdin = roles + schema + `SET session_replication_role = replica;` + data.
  6. Recompute the checks against the restore stack's DB_URL and compare (an exact equality map).
  7. Smoke query: `select count(*) from information_schema.tables where table_schema='public'` > 0, or the manifest says there are no public tables.
  8. Append `<iso>\t<id>\tPASS|FAIL\t<code>` to `<backup-root>/restore-tests.log`.
  9. Tear down in `finally`.

  Exit codes: 0 PASS, 1 FAIL, 2 usage.

- **Keygen.** `keygen.mjs --out <path>` writes the identity, refusing to overwrite, and prints only the public recipient.
- **Scripts.** `backup`, `backup:restore-test` and `backup:keygen` in package.json.
- **Gitignore.** `backups/`, `*.age`, `age-identity*.txt`.

## Constitution Check

| Principle                     | Status                                                                                    |
| ----------------------------- | ----------------------------------------------------------------------------------------- |
| VII Privacy                   | Encryption before disk. The private key stays offline. Logs are redacted. ✅              |
| Platform (D-14, restore gate) | Delivers the backup and the restore test. $0. ✅                                          |
| IV Scope                      | Exactly D-14 and the Architecture design. Nothing deployed or scheduled automatically. ✅ |

## NEEDS DECISION

- ND-F7-1: The backup folder location on the PO machine, and the key custody procedure. Documented as operator inputs.
- ND-F7-2: The first real backup and restore drill against staging. Needs a staging project, which is a deploy-time PO approval.
- ND-F7-3: Legal/privacy review confirming the 120-day maximum persistence of deleted client data in Google Drive backup copies remains Open in `docs/13-production-readiness.md` DP-09. S78-PO-11 confirms the 120-day Drive-copy period and separate 30-day live-data rule; it records the review item without closing it.
- Storage object exports/restores are not covered. Bucket-definition support alone does not close BR-04 or establish Storage backup readiness.

## Structure

```text
scripts/backup/{keygen,backup,restore-test}.mjs
scripts/backup/lib/{retention,manifest,checks,redact,args,exec}.mjs
tests/unit/backup-retention.test.ts  backup-manifest.test.ts  backup-checks.test.ts  backup-redact.test.ts
README.md "Backups & restore test"
```
