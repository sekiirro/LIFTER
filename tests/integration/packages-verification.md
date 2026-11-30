# F9 implementation verification

Executed locally on 2026-10-27, branch `009-packages`. R1 artifact correction is commit `60c8684`. This is implementer evidence; independent reviewer acceptance remains pending (T031-T034).

## Gates

| Gate                                                                  | Result                                                                              |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `npm run typecheck`                                                   | PASS; 0 diagnostics                                                                 |
| `npm run lint`                                                        | PASS; 0 errors, 0 warnings                                                          |
| `npm run format:check`                                                | PASS                                                                                |
| `npm test`                                                            | PASS; 39 files, 1,032 tests; 0 failed/skipped                                       |
| `npm run build`                                                       | PASS                                                                                |
| `npm run build:edge`                                                  | PASS; local build only                                                              |
| `npm run check:secrets`                                               | PASS                                                                                |
| `npm run size`                                                        | PASS; web 6,054.67 KiB and cron 2.85 KiB uncompressed against 65,536 KiB each       |
| `npx --yes supabase@2.122.0 db reset` then `npm run test:integration` | PASS; 10 files, 390 tests; 0 failed/skipped                                         |
| `CI=1 npm run e2e` with local harness and app env                     | PASS; 73 tests, 8 existing desktop/mobile shell exclusions; all 5 F9 cases executed |

The final browser run includes actual PO sessions, every non-PO role/no-profile/revoked identity, AR/EN RTL/LTR, light/dark narrow viewport axe checks, explicit blank terms, preset/custom publication, focus/cancel/confirmed availability, failed transport/retry, and a held save response across workspace navigation.

Credentials were captured in-process from pinned local Supabase status. No credentials were printed or written to evidence. Size invokes local Wrangler dry-run bundling only; no deploy or cloud API operation was run.

## Database mutation checks

Each break below was made only against the disposable local database. No migration file was altered to create a mutant. Each negative command ran the listed integration files with `vitest run --config vitest.integration.config.ts`. Immediately afterward, `npx --yes supabase@2.122.0 db reset` restored the migration state and the entire integration suite ran green: **390/390 tests across 10 files, zero skips**, independently for every row. All negative commands exited 1; all resets and restored suites exited 0.

Removing just the redundant explicit PO predicate leaves the PO-only workspace capability check in place. The publication-authority mutation therefore removes both publication authority predicates to exercise the effective DB wall, while leaving the separate insert guard intact. Non-PO replay denial fails, independently of insert protection.

### update-guard

Dropped package_versions_no_update.

Negative counts: Test Files 2 failed (2); Tests 3 failed | 70 passed (73). Restored: 10 files / 390 tests PASS.

Failed tests:

- `tests/integration/packages-publish.test.ts > package publication > all DML roles hit update/delete guards independently of grants`
- `tests/integration/rls-catalog.test.ts > audit security catalog (T005) > attaches all emitters plus row and statement immutability guards`
- `tests/integration/rls-catalog.test.ts > package security catalog > package_versions forces RLS, scoped SELECT and no API writes`

### delete-guard

Dropped package_versions_no_delete.

Negative counts: Test Files 2 failed (2); Tests 2 failed | 71 passed (73). Restored: 10 files / 390 tests PASS.

Failed tests:

- `tests/integration/packages-publish.test.ts > package publication > all DML roles hit update/delete guards independently of grants`
- `tests/integration/rls-catalog.test.ts > package security catalog > package_versions forces RLS, scoped SELECT and no API writes`

### truncate-guard

Dropped package_versions_no_truncate. Test removes incoming FKs inside a transaction and forces rollback if the guard is missing.

Negative counts: Test Files 2 failed (2); Tests 2 failed | 71 passed (73). Restored: 10 files / 390 tests PASS.

Failed tests:

- `tests/integration/packages-publish.test.ts > package publication > truncate guards raise 23514 even for postgres/service_role after removing incoming FKs in rollback`
- `tests/integration/rls-catalog.test.ts > package security catalog > package_versions forces RLS, scoped SELECT and no API writes`

### commission-grant

Granted SELECT(commission_rate_bp) on package_versions to authenticated.

Negative counts: Test Files 2 failed (2); Tests 2 failed | 30 passed (32). Restored: 10 files / 390 tests PASS.

Failed tests:

- `tests/integration/packages-reads.test.ts > scoped package reads and commission secrecy > explicit, wildcard, embedded commission requests fail for every authenticated SQL role`
- `tests/integration/rls-catalog.test.ts > package security catalog > grants only safe columns and uses an exact-text security-invoker view`

### publication-authority

Removed explicit PO and workspace-pricing predicates from publish_package_version; retained signed-identity requirement and the independent insert guard. Exact-term replay then leaked a protected version id to staff.

Negative counts: Test Files 2 failed (2); Tests 2 failed | 288 passed (290). Restored: 10 files / 390 tests PASS.

Failed tests:

- `tests/integration/matrix-parity.test.ts > package operation parity > pricing and registration scope match app/DB for active, revoked, null-role and membership-free PO`
- `tests/integration/packages-publish.test.ts > package publication > enforces role x own/foreign publication before target lookup`

### historical-replay

Changed v.id = offer.current_version_id to true in the replay lookup, reproducing the full-history R1 bug.

Negative counts: Test Files 1 failed (1); Tests 1 failed | 47 passed (48). Restored: 10 files / 390 tests PASS.

Failed tests:

- `tests/integration/packages-publish.test.ts > package publication > R1: current replay is no-op; v1 -> v2 -> v1 terms appends v3 and moves current`

### commission-role

Removed PO/WO role clause from get_package_version_commissions while retaining workspace authorization.

Negative counts: Test Files 1 failed (1); Tests 1 failed | 6 passed (7). Restored: 10 files / 390 tests PASS.

Failed tests:

- `tests/integration/packages-reads.test.ts > scoped package reads and commission secrecy > covers every identity x workspace on offers, safe/base versions, packages, rate RPC and audit`

### publication-locks

Removed publication advisory lock and FOR UPDATE row locking; retained unique constraints. Independent connections synchronize their publication start.

Negative counts: Test Files 1 failed (1); Tests 1 failed | 47 passed (48). Restored: 10 files / 390 tests PASS.

Failed tests:

- `tests/integration/packages-publish.test.ts > package publication > serializes independent first/later distinct publications and identical calls`

### same-offer-fk

Dropped package_offers_current_same_offer_fk, retaining the workspace-pair FK.

Negative counts: Test Files 2 failed (2); Tests 2 failed | 71 passed (73). Restored: 10 files / 390 tests PASS.

Failed tests:

- `tests/integration/packages-publish.test.ts > package publication > rejects cross-workspace FKs, same-workspace wrong-offer pointer and duration snapshot mismatches`
- `tests/integration/rls-catalog.test.ts > package security catalog > has all restrictive foreign keys including workspace pair and same-offer triple`

### availability-audit

Removed the actual-boolean-change predicate from the offer audit branch, so pointer maintenance also emitted availability events.

Negative counts: Test Files 1 failed (1); Tests 3 failed | 2 passed (5). Restored: 10 files / 390 tests PASS.

Failed tests:

- `tests/integration/packages-availability.test.ts > package availability > denies non-PO x workspace; missing and foreign offers are generic`
- `tests/integration/packages-availability.test.ts > package availability > confirms false -> true -> false with exact events, no-op retry and unchanged history`
- `tests/integration/packages-availability.test.ts > package availability > audit failure rolls back availability`

### legacy-audit

Returned before recovery_link.generated and job.dead_lettered audit emission.

Negative counts: Test Files 2 failed (2); Tests 7 failed | 23 passed (30). Restored: 10 files / 390 tests PASS.

Failed tests:

- `tests/integration/auth-recovery.test.ts > recovery > po / A: preflight, record and exact audit attribution`
- `tests/integration/auth-recovery.test.ts > recovery > po / B: preflight, record and exact audit attribution`
- `tests/integration/auth-recovery.test.ts > recovery > woA / A: preflight, record and exact audit attribution`
- `tests/integration/auth-recovery.test.ts > recovery > enforces the per-target limit across actors without a fourth row or event`
- `tests/integration/jobs.test.ts > jobs outbox (T005) > (d) dead-letters at max attempts exactly once, with scoped allow-listed audit details`
- `tests/integration/jobs.test.ts > jobs outbox (T005) > dead-letters an expired lease at max attempts exactly once instead of reclaiming it`
- `tests/integration/jobs.test.ts > jobs outbox (T005) > permanent failure dead-letters a platform job on its first attempt`

### price-projection

Recreated package_versions_safe with numeric bigint price_minor instead of price_minor::text, retaining invoker security and grants.

Negative counts: Test Files 2 failed (2); Tests 2 failed | 30 passed (32). Restored: 10 files / 390 tests PASS.

Failed tests:

- `tests/integration/packages-reads.test.ts > scoped package reads and commission secrecy > retains unavailable and historical rows and exact text above 2^53`
- `tests/integration/rls-catalog.test.ts > package security catalog > grants only safe columns and uses an exact-text security-invoker view`

## Boundaries and remaining review

- No data-model or public-contract deviation. Initial availability remains false; duration representation stays fixed; older terms append a new current version; current-only equality is replay.
- No capability matrix, dependencies, lockfile, pre-existing migrations, production catalog, protected deleted files, `.agents/`, `docs/SESSION_HANDOFF.md` or `.env.local` was changed. No push was run.
- Workflow exception: the SQL migration draft preceded its integration story tests during the original sandboxed pass. Application unit tests were authored before their implementations; the later live mutation runs supply behavioral negative evidence for the SQL boundaries.
- The eight existing shell skips are viewport/project exclusions, not missing F9 authentication. All five package e2e tests execute with the local environment.
- App-source mutation and a permissive-duration mutant were not applied: this run's temporary breaks were restricted to the local DB, with the four mandatory mutations and eight additional DB mutations above. Accepting-RPC app-denial tests and preset/custom validation boundaries pass normally. Other unlisted variants of the quickstart mutation examples were not executed.
- ND-F9-1..5 remain unresolved. Production deployment, remote data, physical-device/manual assistive-technology review, and independent reviewer acceptance are not claimed.

Raw negative/reset/restored logs and structured per-mutation JSON remain in `%TEMP%/lifter-f9-mutation-evidence/` on this machine. The truncate case was repeated after adding unconditional rollback on unexpected success; this record uses the final two-failure run. No mutant remains installed.

## T064b teardown design and T076 retirement test (2026-11-16)

- T064b: the teardown design for protected immutable version rows and the `packages_no_delete`/`packages_no_truncate` guards is authored in `specs/009-packages/review.md`. The independent security review is **REQUESTED / PENDING**; no reviewer has signed off and the gate has not passed. No deletion, migration or data change was made.
- T076: `tests/integration/packages-retirement.test.ts` holds planned `it.todo` cases. The retirement operation (FR-023) has no approved contract and does not exist on main (owners T054/T055/T066), so no failing or passing test was authored. T076 stays unticked until the test passes on an implementation head.

## S66-R3 PR #273 review-fix attempt (2026-11-18)

- Added a T068 integration case for a synthetic pre-migration USD payment event with no reporting snapshot: pending insert, pending-to-ready update, and ready immutability retry.
- Initial lane attempt stopped before test discovery after running outside the safe wrapper; the wrapper's env injection was corrected in the continuation below. No secrets were read or printed.
- No task is ticked on this attempt. See `C:/Users/NEW LAP/.lifter/runs/s66-luna-fix273/report.md`.

## S66-R3 continuation — PR #273 review fix (2026-11-18)

- Stack E was reset through `C:/Users/NEW LAP/.lifter/tools/supabase-safe.mjs` and provisioned after each reset. The worktree-local profile links `supabase-stack-e/supabase/migrations` to the tracked migrations directory so CLI resets apply the repository migrations.
- RED / kill: temporarily removed `20261215060100_packages_reporting_fx_save_fix.sql` from the migration directory, safely reset Stack E, provisioned Vault, and ran `packages-reporting.test.ts`: the USD, EGP and SAR missing-snapshot regressions failed with SQLSTATE `42703` from the old insert, while 8 other tests passed.
- Restore: moved the exact forward migration back to its original path, safely reset and reprovisioned Stack E. No migration mutant remains installed.
- GREEN: safe-wrapper integration run covering `packages-*`, `rls-catalog`, and `branding-function-privileges`: 13 files, 238 passed, 5 todo, 1 skipped. This includes all 11 `packages-reporting.test.ts` tests.
- The new cases verify missing EGP snapshot creation at identity rate and missing SAR snapshot creation followed by pending-to-ready conversion; the existing USD case verifies pending-to-ready and ready immutability.

## T054/T055 verification and mutation checks (2026-11-18, Stack E; fix round 1 re-verified 2026-11-18 on Stack A)

- Targeted integration suites (`packages-commercial-terms`, `packages-markets-types`, `packages-reads`, `packages-publish`, `packages-availability`, `packages-promotion-lifecycle`, `packages-c5-inventory`, `packages-c5-preflight`, `rls-catalog`, `matrix-parity`): `10/10` files passed (`625/625` tests, `--maxWorkers=1 --no-file-parallelism`) after `supabase-safe db reset --local` + `client-accounts-provision.mjs` with migration `20261215050000_f9_workspace_package_categories_init.sql` (renamed from `20261124170000` / `20261130050000` per S65-PO-17 / S66-R2 standing rule; reserved range `20261215050000-20261215055959`).
- No-write snapshots for denied DB calls (`tests/integration/packages-commercial-terms.test.ts`): the non-PO initialization test snapshots category/package rows, offers, versions, promotion periods and audit rows before the denial loop and asserts byte-identical state afterward; the PO/WO commercial-terms test snapshots the same surfaces after PO setup and asserts the WO (own workspace) plus all other non-PO publish/availability/promotion denials change nothing.
- `write without auth check` (`tests/integration/packages-commercial-terms.test.ts::mutation 4 (write without auth check)`): rolled-back DB mutant removing the PO wall in `initialize_workspace_package_categories` let a WO call write all four category rows (mutant returned 4 ids), so the new no-write snapshot comparison (`after` vs `before`) FAILED as required; rolled back with zero residual rows (`restored` equals `before`).
- `allow 5th category`: rolled-back DB mutant dropping `packages_market_check` allowed a 5th category `'MENA'` (`tests/integration/packages-commercial-terms.test.ts::mutation 1 (allow 5th category)`), whereas intact schema rejects with `23514`; zero residual rows.
- `allow duplicate (ws,market,type)`: rolled-back DB mutant dropping `packages_workspace_market_type_key` allowed duplicate `('Egypt', 'Year-round')` (`tests/integration/packages-commercial-terms.test.ts::mutation 2 (allow duplicate (ws,market,type))`), whereas intact schema rejects with `23505`; zero residual rows.
- `allow non-PO terms` (DB + app):
  - DB: rolled-back mutant removing PO wall in `publish_package_version` + guards allowed `woA` publication (`tests/integration/packages-commercial-terms.test.ts::mutation 3 (allow non-PO terms)`), whereas intact DB denies `woA` with `42501`.
  - App: removed PO role + `set_package_pricing` wall in `lib/packages/service.ts::pricingContext`; `tests/unit/packages-commercial-terms.test.ts` FAILED (`5 failed | 4 passed`, exit 1); restored `lib/packages/service.ts` and re-ran `tests/unit/packages-commercial-terms.test.ts` (`9/9` passed, exit 0).

## T065 C5 teardown conformance & mutation verification (2026-11-18)

- Scope: operator cleanup script `supabase/cleanup/20261121_t065_c5_mock_package_teardown.sql`, test suite `tests/integration/packages-c5-teardown.test.ts`, and conformance matrix `specs/009-packages/reviews/t065-conformance.md` against `specs/009-packages/reviews/t064b-teardown-design.md` (T064b round-2 PASS).
- Stack & versions: Stack E (`lifter-stack-e`), PostgreSQL `17.11`, Node `v24.19.0`, Vitest `5.1.0`.
- RED -> GREEN: unmodified `origin/main` draft script FAILED `8 failed | 40 passed (48)` on the Section-7 conformance tests; amended script PASSED `48 passed (48)`, 0 skipped.
- Executed mutations on `supabase/cleanup/20261121_t065_c5_mock_package_teardown.sql` (all killed, restored, byte-identical):
  1. Widen trigger disablement (`:380`, `disable trigger user;`): `14 failed | 34 passed (48)`, exit 1 (`c5_refused:post_trigger_state_unexpected`).
  2. Skip preflight (`:328`, `if false then`): `14 failed | 34 passed (48)`, exit 1 (refusal/dependency cases killed).
  3. Drop owner assertion (`:157`, `if false then`): `1 failed | 47 passed (48)`, exit 1 (`not_database_owner` killed).

## T078 tier display names verification (2026-11-19, Stack A)

- Scope: migration `supabase/migrations/20261216030000_f9_tier_display_names.sql` (`public.package_tier_names`, `public.package_tier_name_overrides`, RPCs `set_package_tier_name`, `set_package_tier_name_override`, `get_package_tier_names`, guards `guard_package_tier_name_update()`/`guard_package_tier_name_override_update()`), `lib/packages/tier-names.ts`, `app/(app)/packages/tier-names-actions.ts`. FR-035/SC-025; decision S43-PO-8 line 4.
- Stack & method: Stack A via `supabase-safe.mjs` (`db reset --local` + `client-accounts-provision.mjs` before every run), Vitest `5.1.0`, PostgreSQL local stack.
- TDD: RED first. Unit RED confirmed (missing module) then 38/38 GREEN (`tests/unit/packages-tier-names.test.ts`). Integration RED on missing RPCs, then GREEN 10/10 (`tests/integration/packages-tier-names.test.ts`) after fixing the `on conflict (columns)` 42702 ambiguity with named-constraint targets (house pattern). `tests/integration/rls-catalog.test.ts` 48/48 GREEN after appending the T078 catalog block and inserting the two new `app_private` guard names into the shared T007 exhaustive + authenticated-revoked lists (same extension pattern as PR #269).
- Final clean-reset gates: lint PASS; typecheck PASS; both format gates PASS; `scripts/check-migration-timestamps.mjs` PASS (339 timestamps); full unit with `TZ=Africa/Cairo` PASS (354 files, 4011 tests); touched integration `packages-tier-names` + `rls-catalog` PASS 58/58 on a fresh reset; wider canary (packages-publish/reads/availability/markets-types, matrix-parity, governance, isolation, function-drift-guard) 543/544 - the one failure is `packages-markets-types.test.ts > keeps issued client and subscription snapshots stable after a new commercial version` failing at the `SIGNUP_* env missing` fixture env-check, a pre-existing local safe-wrapper limitation (SIGNUP_* are injected only in CI via GitHub Actions provisioning; the failing assertion never touches T078 surfaces and fails identically without this diff).
- Coverage: PO global per-locale rename visible in every workspace read (override > global > PO-approved default); WO override visible only in its own workspace; WO foreign-workspace, PO-on-override (fail-closed per Constitution III: FR-035 grants the PO only the global rename), Sales/Trainer/revoked/non-staff/anonymous denied 42501 before validation with no existence disclosure; invalid inputs 22023 after the wall; resolved read scoped to active staff with `generate_registration_link`; identity columns immutable (23514) and direct table edits denied (42501); deletes/truncates denied (23514); renames/overrides change zero package/package_offers/package_versions rows and add zero `audit_events` rows (FR-011 enumerates only creation/publication/availability; a dedicated rename audit action is MCQ-S67-T078-3 and was NOT invented); defaults stay the shipped PO-approved EN/AR bytes (`lib/packages/tier-label.ts`), resolved app-side when no stored row exists; no length cap is imposed (MCQ-S67-T078-2).
- Mutation evidence (each: drop guard -> RED -> restore -> `git diff --exit-code` clean -> clean reset -> GREEN; DB mutants for the four SECURITY DEFINER walls were file-level mutants replayed by `db reset`, grants/trigger mutants were live-DB statements restored from the migration text):
  1. `set_package_tier_name` PO wall removed (`is_platform_owner`): `1 failed | 9 passed (10)`, exit 1 - `denies the global rename for every non-PO identity`; restored + reset -> 10/10 PASS.
  2. `set_package_tier_name_override` workspace_owner role check removed: `1 failed | 9 passed`, exit 1 - `denies overrides for foreign workspaces, PO, Sales, Trainer and anonymous`; restored + reset -> 10/10 PASS.
  3. `set_package_tier_name_override` membership check removed (`has_workspace_access`): `1 failed | 9 passed`, exit 1 - same test (woA->wsB foreign override); restored + reset -> 10/10 PASS.
  4. `get_package_tier_names` read-scope condition removed: `1 failed | 9 passed`, exit 1 - `scopes the resolved read to active staff of that workspace`; restored + reset -> 10/10 PASS.
  5. API grant + permissive policy drift on both tables: `2 failed | 46 passed (48)` in `rls-catalog` - both T078 lockdown tests; revoked/dropped -> 48/48 PASS.
  6. Both guard triggers dropped: `1 failed | 9 passed`, exit 1 - `keeps rank and locale identity immutable and blocks direct table edits and deletes`; restored + reset -> 10/10 PASS.
  7. Guard actor walls removed (identity checks kept): `1 failed | 9 passed`, exit 1 - same test (direct name edits); restored + reset -> 10/10 PASS.
  8. App PO wall removed in `lib/packages/tier-names.ts::renamePlatformTierName`: unit `4 failed | 34 passed (38)`, exit 1 - forged accepting-RPC actors wo/woOther/sales/trainer; restored (`git diff --exit-code` clean) -> 38/38 PASS.
  9. App WO role + own-workspace wall removed in `setWorkspaceTierNameOverride`: unit `5 failed | 33 passed (38)`, exit 1 - po/woOther/sales/trainer plus the foreign-workspace wall; restored (`git diff --exit-code` clean) -> 38/38 PASS.
- No mutant remains installed; the temp mutation helper directory was deleted before commit.
- Format gates: `npm run format:check` PASS repo-wide; `node scripts/format-check-changed.mjs` PASS under the CI `pull_request` base semantics for this merge-commit head (first-parent base `99b93029` => 9 changed Markdown/YAML/JSON files, all from green-merged main). The stricter merge-base invocation flags only the pre-existing hand-formatted `specs/009-packages/traceability.md` tables: verified pre-existing at `origin/main` and at merged PR #274's head (`30a717fc`), `specs/` is deliberately `.prettierignore`d, and the whole-file reformat was rejected to keep the shared-ledger edit append-only and conflict-free for open PRs #269/#273. No T078-authored file fails any format gate (`tests/integration/packages-verification.md`, `tests/integration/packages-tier-names.test.ts`, `tests/unit/packages-tier-names.test.ts`, `lib/packages/tier-names.ts`, `app/(app)/packages/tier-names-actions.ts` all API-prettier-clean).

## T079 mutation evidence (2026-11-19, Stack C)

Each mutation followed drop guard → RED → restore → `git diff --exit-code` (exit 0) → GREEN. DB mutations were installed by temporarily editing the new T079 migration, resetting Stack C through `supabase-safe`, then reprovisioning with `tests/integration/client-accounts-provision.mjs`; no mutant remains installed.

| Guard                              | Mutation and RED evidence                                                                                                                                                                                                                          | Restored GREEN evidence                                                                                        |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Database 1–120 length constraint   | Removed the 120 upper bound from both tier-name table checks. `tests/integration/packages-tier-names.test.ts::enforces the 1–120 name constraint directly in both tables` failed (1 failed, 11 passed), because a 121-code-point insert succeeded. | Restored migration; `git diff --exit-code` clean; clean reset + provision; tier-name integration 12/12 passed. |
| Database PO override authorization | Removed the PO allowance from `set_package_tier_name_override`. `::lets the PO set a workspace override in any workspace` failed with 42501 (1 failed, 11 passed).                                                                                 | Restored migration; `git diff --exit-code` clean; clean reset + provision; tier-name integration 12/12 passed. |
| Database Workspace Owner scope     | Removed the membership check from `set_package_tier_name_override`. `::denies overrides for foreign workspaces, Sales, Trainer and anonymous` failed for `woA->wsB` (1 failed, 11 passed).                                                         | Restored migration; `git diff --exit-code` clean; clean reset + provision; tier-name integration 12/12 passed. |
| App 1–120 length validation        | Raised `isTierName` cap to 121. Unit tests had 3 failures (40 passed), covering 121 BMP, astral global, and 121 override names.                                                                                                                    | Restored app file; `git diff --exit-code` clean; tier-name unit 43/43 passed.                                  |
| App PO override authorization      | Replaced PO-or-own-workspace check with Workspace-Owner-only. Unit tests had 2 failures (41 passed), including PO override in another workspace.                                                                                                   | Restored app file; `git diff --exit-code` clean; tier-name unit 43/43 passed.                                  |
| App Workspace Owner scope          | Removed the own-workspace membership requirement. Unit tests had 3 failures (40 passed), including `woOther` and cross-workspace target attempts.                                                                                                  | Restored app file; `git diff --exit-code` clean; tier-name unit 43/43 passed.                                  |

Final T079 targeted baseline: tier-name unit 43/43; tier-name integration 12/12; RLS catalog 49/49. The existing zero-audit assertion remains in `tests/integration/packages-tier-names.test.ts` and passes with PO and Workspace Owner mutations.

Final repository gates: full unit 4,032 passed / 24 expected failures; lint, typecheck, `npm run format:check`, `node scripts/format-check-changed.mjs`, migration timestamps (342 validated, 11 documented exceptions), `npm run check:secrets`, and `npm run build:cron` passed. `npm run build:edge` compiled Next.js, typecheck, and static pages, then failed bundling with Windows `EPERM` creating a symlink under `.open-next`; the dependent `npm run size` check could not pass because `.open-next/worker.js` was not produced. This platform build limitation is recorded for exact-head CI verification.

## S69-PO-6 mutation kills (Stack B)

Disposable transactional probes in `tests/integration/stack-b-mutations.tmp.test.ts` applied each database mutant inside a transaction and forced rollback after the focused denial assertion proved it would fail:

- `package_monthly_collections`: removing the PO/WO role guard let Sales through; the expected `not_permitted` assertion failed (KILLED).
- `package_installment_report`: removing the PO/WO role guard let Trainer through; the expected `not_permitted` assertion failed (KILLED).
- `package_installment_report`: removing `has_workspace_access(workspace_id, null)` let a foreign-workspace WO through; the expected `not_permitted` assertion failed (KILLED).
- `lib/packages/reporting.ts`: removing the app PO/WO role check caused `tests/unit/packages-reporting.test.ts` to fail 3 denial cases (Sales, Trainer, Client) and prove RPC setup was reached (KILLED); source restored byte-for-byte in `finally`.

All three database function mutations rolled back at transaction end; the app source mutation restored byte-for-byte. The final Stack B reporting suite and app-wall unit suite passed on the restored implementation.

## T080 FX snapshot resolver (2026-11-30, Stack B)

- Green: `tests/unit/fx-snapshot-resolver.test.ts` plus `tests/unit/packages-fx.test.ts` (58/58); full unit suite (4,906/4,906); `tests/integration/packages-fx-resolver.test.ts` (2/2), `tests/integration/rls-catalog.test.ts` (76/76), and `tests/integration/packages-reporting.test.ts` (11/11) after restored migration reset and provisioning.
- Role-guard mutation: removed `auth.role() = 'service_role'` guard from `list_pending_package_reporting_fx_snapshots`; focused integration failed because anon/authenticated JWT claims retrieved two pending rows. Restored migration SHA-256 `F6B6FB15CEA76F9D6BDBFBC4F7958AD190F6CF643A0587ADC703C1C0C48903C3`; zero diff, clean reset/provision, focused integration green.
- Request minimization/payload privacy: unit assertions cover one request per provider/date window and exclude workspace/payment identifiers from provider requests. Resolver rerun finds no pending rows and makes no second provider request.
- Migration `20270101000000_packages_reporting_fx_resolver.sql` applied successfully on Stack B; it is bounded to 100 pending rows, oldest first, and executable only by `service_role`.
- Exact-head CI attempts `46532297914` and `46537507314` exposed fixture/inventory assumptions: a populated global pending queue left unrelated rows after the three T080 rows were saved, the service-role wrapper inventory omitted the new RPC, and other pending rows generated a second provider/date-window fetch. The T080 integration test now counts saves for its own event IDs and accepts unrelated pending rows without imposing a global request count; unit tests assert one request per provider/date window. The privileges inventory includes the approved wrapper. Clean Stack B rerun: T080 + privileges 10/10.
- The same CI attempt caught an existing `workforce-checkin-disputes.test.ts` UTC/Cairo month-boundary mismatch. Its fixture now computes `effective_month` in `Africa/Cairo`, matching the report query; isolated Stack B rerun passed 4/4.
