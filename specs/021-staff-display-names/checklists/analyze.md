## S78 date-only status revalidation — 2026-11-29 UTC

Revalidated after status-only task ticks for T014/T015 evidenced by PR #480 MERGED `751dab3e2bdce11a035045b5c1dfd9fef7df7270`, exact-head CI `46218513142` on `be9e92da77e60e53bbceec3c703775a60a6bf0cf`: task ticks and traceability evidence only; no FR/SC requirement text, plan or approved copy changed, so no full Analyze rerun is required for this status-only update. The earlier statement in this file that T014/T015 "remain unticked" is superseded by those ticks. **0 open CRITICAL / 0 open HIGH.**

# Analyze: F21 Staff Display Names

Date: 2026-11-29. Full re-Analyze after S77-PO-6 option D changed FR-001, Story 1 acceptance scenario 4, SC-001, the implementation plan and tasks. The decision requires a database NOT NULL invariant for every staff account; S71-R10 confirms zero real clients, so no historical-data handling is in scope.

## Entry check

- `specs/021-staff-display-names/spec.md` has numbered FRs (FR-001..FR-016), measurable SCs (SC-001..SC-013), and Given/When/Then scenarios. Story 1 scenario 4 now tests that omitted and NULL names are rejected by the database; no backfill path is required (S77-PO-6; S71-R10): PASS.
- PO clarifications and source evidence are recorded, including S77-PO-6 WF-UUID-01-NAME option D. The earlier NAME-11 backfill decision is explicitly superseded for persisted rows; the scoped decision has no open ambiguity: PASS.
- `specs/021-staff-display-names/plan.md` covers mandatory names and database NOT NULL; `tasks.md` adds T014 for migration/RED/mutation and T015 for all insert paths and fixtures, tagged FR-001/SC-001: PASS.
- `specs/021-staff-display-names/checklists/analyze.md` is dated after the last change to spec/plan/tasks: PASS.
- `specs/021-staff-display-names/traceability.md` maps the existing FR-001..FR-016 work; T014/T015 remain unticked until implementation tests pass: PASS.

## Findings

- Open CRITICAL: 0.
- Open HIGH: 0.
- Open product decisions: none. NAME-17 (request-key origin), NAME-18 (stale-rejection response shape), NAME-19 (request-key record contents and retention, and the retried outcome) and NAME-20 (which code points "space" denotes inside the allowed set) are resolved by PO S52-PO-2 and encoded in FR-002, FR-011, FR-014, FR-015, FR-016, SC-010, SC-011, SC-012, Story 1 scenario 7 and Story 4 scenarios 4-6. The post-purge retry outcome is not a product decision: it follows necessarily from NAME-16=B, NAME-18=B and NAME-19=A and is recorded as architect ruling S52-R10.
- No code, migration, schema, or database changes are part of this pass.

## S77-PO-6 option D re-analysis

- Requirement: every `public.staff_profiles` row must have a valid `display_name`; PostgreSQL NOT NULL rejects omitted inserts and updates setting it to NULL.
- Compatibility: S71-R10 establishes zero real clients. No backfill migration, default, or historical-data procedure is needed. Provisioning RPCs that already require names remain unchanged; other insert paths and fixtures must supply valid names.
- Verification: RED integration assertions cover omitted and explicit NULL writes and must fail on main before the migration. A rolled-back NOT NULL-drop mutation must make the assertions detect the regression. Existing name-validity CHECK and guard remain in force.
- Cross-feature consistency: spec 027 records that workforce projections may rely on staff display names being present.
- Findings: Open CRITICAL: 0. Open HIGH: 0. Open product decisions for this change: none. Migration and insert-path updates are implementation work in the dependent PR.

## Architect ruling S52-R10 — gap closed in this pass

- The review finding was valid as a gap: FR-016 promised an outcome status on every retry while the approved NAME-19=A rule leaves the request-key record on the existing operation-key purge, after which `app_private.operation_key_result()` returns null (`supabase/migrations/20261106100000_catalog_operation_keys.sql:61`) and `app_private.purge_operation_keys()` deletes the row after `app_private.operation_key_retention_days()` = 30 days (`:74-92`).
- The gap is not a product question, because the approved decisions already determine the outcome. After the purge the server keeps no record of the key (NAME-19=A forbids a second record and a new retention rule), so the retry cannot be recognized as a replay and is processed as a new attempt under the expected-version check (NAME-16=B). If the original write applied, the stored version has changed and the retry is rejected as stale (NAME-18=B: conflict indication only, no name value), so no second write and no second audit event occur; if the original write never applied, the retry applies the change once, which is the correct result (or is rejected as stale if another change advanced the version first, exactly as for any other write).
- NAME-21 (raised as a PO-DECISION-NEEDED MCQ in the previous lane) is WITHDRAWN: resolved by architect ruling S52-R10, derived from NAME-16=B/NAME-18=B/NAME-19=A. No PO decision and no MCQ remains open in this feature.
- The alternative "exempt staff-name keys from the purge" is excluded by NAME-19=A itself ("existing retention and purge, no new retention rule") and is recorded as considered-and-excluded, not reopened.
- Encoding: FR-014 (retry guarantee bounded by the record's lifetime, post-purge path delegated to FR-015), FR-015 (the expected-version check also governs a late retry after the purge), FR-016 (no key record after the purge, both branches stated), new SC-013, new Story 4 scenario 7, plan "Write safety" and "Risks / Unknown result", plan phases, tasks T012, and the traceability note. No new API error state and no second key record were introduced, because either would add state or retention that the approved decisions exclude.
- No second applied write and no second audit event is asserted for the applied-original branch, so NAME-15=A's "no second audit event" intent holds for every retry, including one that arrives after the purge.

## Addendum C gap sweep

- In-flight, unknown result, and retry: NAME-15=A is encoded as FR-014, SC-008 and Story 4 scenario 4; NAME-17=A fixes the key origin (client-generated per intended change, re-sent unchanged on retry) and is encoded in FR-014, SC-011 and Story 4 scenario 4; NAME-19=A fixes the record as content-free (scope, key, request fingerprint, outcome status) with a status-only retry and is encoded in FR-016, FR-011, SC-011 and Story 4 scenario 6. A retry therefore discloses no name value, and the caller reads the current name through the authorized read path. The previously undefined state — a retry after the record is purged — is now defined by S52-R10 in FR-014, FR-015, FR-016, SC-013 and Story 4 scenario 7, with both branches (applied original, never-applied original) stated. A duplicate that arrives while the first attempt has not yet stored its status is not an undefined state either: FR-016 and plan "Write safety" follow the existing shared consumer transaction rule of the operation-key contract (one effect: the duplicate waits on the key row and then returns the identical saved outcome, or an action/fingerprint conflict when the same key is reused for a different request; `specs/016-exercise-food-catalogs/contracts/catalog-api.md:67`), which is an existing contract, not a new product choice.
- Delete, deactivation, and closure: retained author names and existing closure/PII/DP-02 behavior are stated; this feature adds no delete or purge behavior.
- Data retention of the replay record: the existing feature-neutral operation-key ledger stores an immutable result under its own retention and purge (`supabase/migrations/20261106100000_catalog_operation_keys.sql:2-49,74-90`). NAME-19=A keeps the staff-name request-key record on that existing retention and purge, holds no staff-name value, and adds no new retention rule, so FR-011's "no new retention setting or purge is added" holds and no second copy of staff-name personal data is created. S52-R10 adds no retention rule either: it accepts the purge and defines only what happens after it.
- Concurrent changes and crash between steps: NAME-16=B is encoded as FR-015, SC-009 and Story 4 scenario 5; NAME-18=B fixes the rejection to a conflict indication with no name value, encoded in FR-015, SC-012 and Story 4 scenario 5. The caller re-reads the current name through the authorized read path, so a rejected write is never a second disclosure point for a staff name. Audit stays atomic with each successful mutation, and failed changes emit no success event. A crash between the write and the retry leaves exactly the two states S52-R10 covers.
- Copy and scope: marker strings are copied byte-for-byte from the PO-7 source and were re-verified against it in this pass (EN "(deactivated)", AR "(متوقف)", byte-identical); only the Client Notes author line is in first implementation scope. Other surfaces and their search/sort/export behavior are explicitly out of scope. No staff-name write surface exists in this repository, so the retry, stale-rejection, late-retry and interior-whitespace behavior adds no visible string and no copy is proposed.
- Permissions: Workspace Owner is own-workspace only; a Platform Owner may set a name when provisioning in any workspace (FR-001; Story 1 scenarios 1-2); Platform Owner backfill covers platform/PO-owned accounts (NAME-11; Story 1 scenario 4); same-workspace active staff and the existing PO read rule remain; clients/Sales/anonymous/revoked/foreign workspace are denied. The request key and the expected version are explicitly not identity, scope, or permission proof (FR-014; FR-015; T013), and a late retry after the purge does not become an authorization shortcut: it is still subject to the same write authorization (FR-005) and the same expected-version check.
- Validation: NAME-13 fixes the allowed character set and the 1-80 code-point count; NAME-14=B fixes the trim set to Unicode White_Space and requires NFC normalization before validation and storage, so the checks run on the NFC form and canonically equivalent submissions store identically (FR-002; SC-007; T011). NAME-20=A fixes "space" to U+0020 SPACE only, so an interior tab, non-breaking space, line break or form feed is refused while the same code points are trimmed at the ends (FR-002; SC-010; T011).
- Retention/deletion: name retention follows NAME-7 and DP-02; no new purge/retention behavior. The request-key record stays on the existing operation-key retention and purge (NAME-19; FR-011; FR-016).
- FR/SC/task/traceability cross-references: FR-001..FR-016, SC-001..SC-013 and T001..T013 are accounted for; traceability rows exist for every FR; SC-013 is mapped to FR-014/FR-015/FR-016 and T012; no task is ticked and traceability remains unverified until implementation tests run.

## Review-thread fixes in this pass

- Greptile thread `PRRT_kwDOVYgYQ8623T4y` (anchored at `spec.md:100` in the reviewed revision, on FR-016, "Old retries lose their result"): fixed by architect ruling S52-R10. FR-016 no longer promises an outcome status on every retry; it states the status-only retry while the record exists, and the two post-purge branches (stale rejection with no name value when the original write applied; exactly one applied change when it did not, or the ordinary stale rejection after an intervening change). FR-014, FR-015, SC-013, Story 4 scenario 7, plan "Write safety"/"Risks", T012 and traceability were aligned in the same commit.
- Earlier fixes retained: Greptile thread `PRRT_kwDOVYgYQ8621xiw` (`tasks.md` T002) split provisioning from backfill so the Platform Owner provisioning path is not narrowed; Greptile thread `PRRT_kwDOVYgYQ8621xii` (`tasks.md` T012) states the resolved NAME-19=A record instead of asserting an open question.

## Constitution check

- Principle VII: PASS for spec scope. Staff names are personal data, with least-privilege reads, no old/new name audit values, no name disclosure on a rejected write or on a retried outcome (including a late retry after the purge), and existing closure/retention treatment (`.specify/memory/constitution.md:90-100`; spec FR-003, FR-008, FR-009, FR-011, FR-016).
- Principle I: PASS for non-PO actors. Platform Owner access inherits the existing F20 recorded rule; no constitution change is made (`specs/020-client-notes/plan.md:71`).
- No constitution, DESIGN.md, or canonical PO decision record is changed. The S52-PO-2 decision is recorded in this feature's own spec decision register with its verbatim source and SHA-256, following the same pattern already used for S51-PO-4, S51-PO-7 and S51-PO-8. S52-R10 is recorded as an architect ruling and is not presented as a PO decision.

## Cross-reference sweep

- FR-001..FR-016 occur in `spec.md` and are mapped by `tasks.md` and `traceability.md`; SC-013 occurs in `spec.md` and is referenced by `tasks.md`, `traceability.md` and this analysis.
- SC-001..SC-013 are measurable and correspond to acceptance scenarios and requirements.
- NAME-1..NAME-20 are resolved and encoded; no NAME id appears only as an open decision or blocker. NAME-21 is withdrawn as resolved by architect ruling S52-R10, so the review finding was closed by ruling rather than by a product choice and no MCQ is open.
- S52-R10 is cited consistently as an architect ruling in `spec.md` (status line, Clarifications, FR-014, FR-015, FR-016, SC-013, Story 4 scenario 7), `plan.md` (status line, Write safety, Risks, phases, PO decisions), `tasks.md` (status line, T012, Notes) and `traceability.md`; no file presents it as a PO decision.
- The F20 unavailable-author fallback and auth-metadata exclusion remain cited (`specs/020-client-notes/spec.md:90`).
- No stale pending/absent status remains for NAME-9..NAME-13 or NAME-14..NAME-16; the PO-4 quote is retained as historical verbatim and superseded by PO-7 for NAME-9..NAME-13 and by PO-8 for NAME-14..NAME-16.

## Result

Analyze passes for this spec-only change with 0 open CRITICAL/HIGH findings. NAME-17..NAME-20 are resolved by PO S52-PO-2 and encoded; the write-API request and rejection shapes, the request-key record contents and retention, and the exact allowed-character rule are fixed. Architect ruling S52-R10 closes the post-purge retry gap without a new retention rule and without a product decision. No product decision is open, and no implementation is authorized by this change.

## Addendum S52-R19 (2026-11-13)

- Fix for Greptile thread `PRRT_kwDOVYgYQ8625hBq` (valid, self-inflicted in `3fde7d79`): FR-016's racing-duplicate rule now states the duplicate waits on the key row and then returns the identical saved outcome, or an action/fingerprint conflict when the same key is reused for a different request; plan `Write safety` and this analyze entry are aligned to the same rule. SC-008, SC-011 and T012 were checked and are consistent (no edit). 0 open CRITICAL/HIGH.

## 2026-12-28 Analyze: design system v5 and the Platform Owner redesign

Compared this change with its base commit, line by line, for `spec.md`, `plan.md`, `tasks.md` and the traceability file.

- **Changed:** Only the design note, in `plan.md`. No FR, SC or task changed.
- **Result:** Consistent. CRITICAL 0, HIGH 0, MEDIUM 0, LOW 0.
