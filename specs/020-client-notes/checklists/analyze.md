> Lab adoption note (2026-12-22): Historical design guidance in this document is superseded by `docs/lifter-design-v5/` for Lab design work. Functional behavior, tenant customization, backend, security, business requirements and historical evidence remain in force; this note does not change deployed defaults.

## S96 final-tree consistency revalidation (2026-12-16)

Rechecked current feature-local FR/SC/task references and Analyze freshness after the final-tree documentation updates. No additional product scope or decision was introduced.

# Spec Kit Analyze — F20 Client Notes

## S88 shared-font supersession re-analysis (2026-12-03)

- **Scope:** Documentation-only reconciliation of the Geist / IBM Plex Sans Arabic font reference in `plan.md` with spec 032 typography requirement and S88-PO-7/8. The old reference is marked historical/superseded for shared Base44-redesign UI; Client Notes behavior, permissions, copy, layout and feature acceptance remain unchanged.
- **Cross-artifact check:** `spec.md` has no independent font requirement beyond its existing DESIGN.md/component contract; `tasks.md` and `traceability.md` contain no font-specific task/evidence claim. No FR, SC, GWT scenario, data contract or PO decision changed.
- **Clarification:** No open ambiguity for this visual-only reference reconciliation; no implementation is authorized by this analysis.
- **Findings:** 0 open CRITICAL, 0 open HIGH. No app code/tests changed or run.

## S67 T007 dated evidence line (2026-11-19)

- **Analysis date: 2026-11-19.** S67-T007 adds only execution-evidence artifacts on tested head `5f997301b29376f092186138d5f61dcdffa3ab58`: `verification-record-t007.md`, FR→Task→Test→Evidence rows in `traceability.md`, and a status line in `tasks.md`. No FR/SC/requirement/PO-decision/copy text changes, so no re-Analyze is required. Findings remain 0 open CRITICAL/HIGH and 0 open ambiguities; scope and requirement text are unchanged from the 2026-11-13 re-analysis.

## S53-R37 pagination refresh and retry re-analysis

- **Analysis date:** 2026-11-13T09:23:07Z, after edits to `spec.md`, `plan.md`, and `tasks.md` for S53-R37.
- **Scope:** first-page refresh after continuation loading, editor snapshot visibility, standalone edit Retry denial, and pagination client scoping.
- **Requirements:** FR-001/SC-009/T017 now explicitly reset continuation rows and cursor to the changed first-page source; edited active or successfully saved older notes remain separately visible through editor snapshots and never own the cursor. Existing approved `clientNotes.permissionRefused` is used for a denied standalone Retry while retaining the body; other pending edit failures keep the approved save-error title.
- **Test coverage:** the 200-row UI refresh regression verifies reset, refreshed cursor and no duplicate/missing resumed row; existing dirty-editor, saved-older-note, delete/in-flight-page and unknown-edit tests verify separate snapshots and pending state; the real-query pagination integration test verifies a readable same-workspace sibling-client row is excluded from the requested client's pages. Retry-denial UI test asserts the retained body/action and approved refusal copy, then verifies other failure and success transitions.
- **Cross-reference review:** FR-001, FR-007, FR-008, SC-009, T017, GWT scenario 6 and the T017 traceability row are aligned. No behavior outside S53-R37 is changed. No new copy, data retention, permission, or authorization rule is introduced.
- **Ambiguities:** none. The loaded-page retention behavior was implementation wording from commit `b53aed6f`, not a PO decision; S53-R20's visibility requirement is preserved through separate edited-note snapshots.
- **Findings:** 0 open CRITICAL, 0 open HIGH. Retry state transitions and first-page refresh/active-edit interaction have explicit tested outcomes; no further PO decision is required.

## S53-R28 concurrency re-analysis

- **Analysis date:** 2026-11-13T08:09:00Z, after edits to `spec.md`, `plan.md`, and `tasks.md` for S53-R28.
- **Scope:** create idempotency replay and delete key-row waits; authorization changes while those locks are held; save-in-flight exit protection after Discard; duplicate per-note delete requests and synchronous repeated save/load-more activation.
- **Requirements:** FR-005 now requires a current authorization/scope check after each waited-on note or key lock and before note/key outcome is inspected, returned, or mutated. Story 2 scenario 9 and Story 3 scenario 10 specify revocation/downgrade lock races and unchanged note/key/audit state. FR-007 and Story 3 scenario 9 keep exit guards armed through an in-flight save after Discard. Story 3 scenario 11 disables only the deleting note's Delete control until the request settles.
- **Authorization boundary review:** create checks the current actor, coaching-work access, and workspace/client scope after both fresh-key acquisition and duplicate-key lock acquisition; delete re-checks Platform Owner, workspace access, and client scope after the note-row and create-key-row locks; update already re-checks workspace and author/owner authorization after the note-row lock. The read-only client-context RPC has no lock or mutation path. No list RPC is implemented as a SECURITY DEFINER function; list reads remain under RLS and workspace access.
- **Synchronous activation review:** repeated same-turn activations of create, update, or load-more reached the handler twice before React rendered the disabled state. A synchronous in-flight ref now closes that race; the same-turn tests failed before and passed after the guard.
- **Failure and recovery states:** lock-wait denials use the existing generic `42501` authorization denial; the delete transaction rolls back key state and note/audit effects on denial. Existing UI warning and refusal strings remain unchanged; no new product copy is introduced. Per-note delete state clears on both success and refusal/error.
- **Cross-reference review:** T004/T011 map database hardening and race coverage to FR-005 and scenarios 9/10; T005/T013 map pending-save guards and duplicate-delete UI behavior to FR-007 and scenarios 9/11. Executed evidence is recorded in `traceability.md` after final-head verification.
- **Ambiguities:** none open for this scope; the S53-R28 architect ruling determines the lock re-check and pending-action behavior. No additional product decision or copy change is needed.
- **Findings:** 0 open CRITICAL, 0 open HIGH. No requirement conflicts, data-retention changes, new user states without an outcome, or changes outside F20 were identified.

**Analysis date**: 2026-11-09T22:18Z (round 17, re-run after fixing the one round-16 CodeRabbit finding in review 5833166638 and the follow-up Major in review 5833569785 before the second review request: a failed pre-dispatch `sessionStorage` write now falls back to page memory without blocking the create and without a same-tab reload guarantee; every spec, plan, tasks, contracts, data-model, research and analyze edit precedes this analysis)
**Inputs**: spec.md, plan.md, tasks.md, data-model.md, research.md, contracts/client-notes-api.md, contracts/client-notes-rls.md
**Scope**: Spec-only. No code, SQL, migrations, or runtime work.

## Verdict

**Historical rounds 1-37 are time-stamped snapshots; current analysis is Round 38. Current findings: 0 open CRITICAL/HIGH. CN-MCQ-26..30 are resolved; future staff display-name modeling is assigned to separate feature 021-staff-display-names.** CN-MCQ-01..14 are RESOLVED by the PO. CN-MCQ-16 (exit-protection copy and Save Draft) is RESOLVED by S38-PO-10 ("CN-MCQ-16 approved: unsaved-changes warning, no Save Draft. Approve proposed copy.") and S38-PO-11 ("Approved", confirming the draft strings in `runs/s38-po/cn-mcq-16-proposed-copy.md` rows 30-33). CN-MCQ-17 (Discard with an in-flight save) is RESOLVED by S39-PO-8, option A. CN-MCQ-18 (idempotent save/retry with DB-level duplicate prevention) is RESOLVED by S39-PO-9, option A. CN-MCQ-19 (in-flight exit-warning copy) is RESOLVED by S40-PO-3, option Variant 1 (Recommended); its exact EN and Egyptian Arabic strings are encoded byte-exact as spec.md row 34, key `clientNotes.exitWarning.bodyInFlight`. CN-MCQ-20 (retry after a hard delete) and CN-MCQ-21 (note field read-only while a save is in flight) are RESOLVED by S40-PO-6, options A: the PO selected “CN-MCQ-20: A: Never recreate (Rec.)” and “CN-MCQ-21: A: Read-only (Rec.)”; the parenthesised mapping in that section is architect words, not PO words, and is labelled as such. CN-MCQ-22 (same-key retry with a different body) is RULED by architect ruling S40-R9, option A (not a PO question): a same-key create with a different body is rejected as a key/body mismatch. CN-MCQ-15 was removed by architect ruling S38-R9 under S38-PO-3 and its ID is not reused. CN-MCQ-23 (exit-warning copy and Stay/Discard behavior while a save outcome is unknown) is RESOLVED by S40-PO-10, option A: the PO selected “CN-MCQ-23: A: Existing error copy (Rec.)”; the parenthesised mapping in that section is architect words, not PO words, and is labelled as such. Encoded: the unknown-result exit warning uses the approved title, Stay and Discard rows 30, 32 and 33 with the approved generic save-error body CN-MCQ-08 row 18; rows 31 and 34 are not reused; leaving cancels nothing; the unresolved create keeps its key for Retry; no new copy. CN-MCQ-24 (unresolved-create recovery state) is RESOLVED by S40-PO-12, option A: the PO selected “CN-MCQ-24: A: Browser session (Rec.)”; the parenthesised mapping is architect words: the text, key and original body are kept in that tab's browser `sessionStorage` until the server result is known, then cleared; same-tab reload only; no server-side pending body; no new copy; Principle VII device-local privacy. Round 14 also encodes that opener-copied records are ignored and removed, and that an unresolved edit is current-page only; round 15 refines the original-refusal rule so the key is reconciled with the server before the record clears when a retry of that create could have committed (a refused Retry does not clear it). CN-MCQ-25 (Platform Owner access versus Principle I) is RESOLVED by S40-PO-12, option A: the PO selected “CN-MCQ-25: A: Existing PO rule (Rec.)”; the parenthesised mapping is architect words: follows the existing merged F3 platform-wide `app_private.has_workspace_access` rule, recorded in plan.md Complexity tracking; no constitution change.

Scope note (not an F20 ambiguity): the app-wide audit retention period (DP-02 / ND-F5-1 / B4, `docs/13-production-readiness.md`) is an open pre-production decision. CN-MCQ-13 makes Client Notes follow the existing `public.audit_events` retention unchanged, so F20 does not depend on it and does not decide it. It is tracked outside this feature.

## Counts verified against the artifacts

- CN-MCQ IDs in the register: 24 defined (01-14, 16-25; CN-MCQ-15 removed, ID not reused). PO-resolved: 23 (01-14, 16, 17, 18, 19, 20, 21, 23, 24 and 25). Architect-ruled: 1 (22). Open PO decisions: 0.
- Functional requirements: 11 (FR-001..FR-011). Success criteria: 8 (SC-001..SC-008). Tasks: 16 (T001..T016; T008..T015 are test tasks). Acceptance scenarios: Story 1 = 4, Story 2 = 8, Story 3 = 8.
- Task ticks: 0 (`grep "\[x\]"` on tasks.md returns no match). All tasks remain unticked (spec-only; S38-R8).
- Approved copy: CN-MCQ-08 rows 1–29 (S38-PO-2), CN-MCQ-16 rows 30–33 (S38-PO-11) and CN-MCQ-19 row 34 (S40-PO-3). All 34 copy-table rows were re-verified byte-exact against the PO sources in round 16 (34/34 identical, including row 34 EN 60 / AR 48 code points); no copy row changed in rounds 15–16.
- Authority byte verification: the S40-PO-12 two PO lines “CN-MCQ-24: A: Browser session (Rec.)” and “CN-MCQ-25: A: Existing PO rule (Rec.)” and its parenthesised architect-mapping sentence are present byte-exact in spec.md; the earlier S40-PO-10, S40-PO-6, S40-PO-3 and S40-R9 quotations remain byte-exact. Script: `runs/s40-ds-cn-r12/verify-authority.cjs` (ALL PASS).
- CN-MCQ-20 is encoded in FR-011, the data-model content-free create-idempotency record, SC-007, T003, T004 and T015.
- CN-MCQ-21 is encoded in FR-007, Story 2 scenario 6, Story 3 scenario 8, plan.md, the API contract, T005 and T013.
- CN-MCQ-22 is encoded in FR-011, SC-002, SC-007, the data-model create-key rule, the API and RLS contracts and T015.
- CN-MCQ-23 is encoded in FR-007, Story 2 scenario 6, Story 3 scenario 8, plan.md, the API contract, T005, T013 and the register, using only the approved rows 30, 32, 33 and 18.
- CN-MCQ-24 is encoded in FR-007, Story 2 scenario 6, plan.md (UI, risk and phases), data-model.md, the API and RLS contracts, T005, T013 and the register: the unresolved create's text, key and original body live in that tab's browser `sessionStorage` until the resolution, survive a same-tab reload only when written, clear on resolution and tab close, and are never a server-side pending body; a failed pre-dispatch `sessionStorage` write (for example `QuotaExceededError`) is treated as unavailable storage, so the create still proceeds and the state is page-memory only; no new copy; Principle VII device-local privacy.
- CN-MCQ-25 is encoded in FR-004, SC-001, plan.md (authorization and Complexity tracking), data-model.md invariant 3, both contracts, T006, T011 and the register: Platform Owner access follows the existing merged F3 platform-wide `app_private.has_workspace_access` rule, including its no-membership-check branch; no constitution change.
- Round-11 CodeRabbit review 5827032656 on `cc5da506` raised two findings, both valid and fixed: the edit-retry contract is now explicit (an edit retry is a new save, not an idempotent replay; creates alone carry an idempotency key; a retry follows last save wins and each successful write emits its own audit event) in FR-009, Story 3 scenario 8 and T010; and the tasks coverage table now has an SC-007 row mapped to T004/T015.
- Round-11 CodeRabbit review 5827278025 on `f858f120` carried one unverified Minor additional comment on data-model.md:41 (key-state transition in the delete transaction). Addressed as a data-integrity clarification within FR-010/FR-011: the hard delete must set the surviving key record's deleted state, remove the note row and write its audit event atomically, and a failed key-state update rolls the delete back. Stated in FR-011, the data-model entity paragraph and invariant 9, T004 and T015; no product decision is changed.
- No new user-visible string is added. The mismatch and deleted/not-found outcomes use the existing generic save-error state (CN-MCQ-08 row 18); the architect ruling S40-R9 states "no user copy added (generic existing save-failed state)". The unknown-result recovery uses the existing save-error and Retry rows 18 and 17 under PO-approved DESIGN.md Q51.
- Contracts (`client-notes-api.md`, `client-notes-rls.md`): the create row carries same-key/same-body return with trimmed body equality while the note is live, same-key/different-body mismatch refusal while the note is live, retry-after-delete deleted/not-found regardless of the retry body, a no-key-record reconciliation create path, note-side uniqueness and the atomic hardened boundary; the display section carries the read-only-while-in-flight rule and the unknown-result recovery; the RLS contract adds duplicate-key, live-note mismatch, retry-after-delete (including a different body), no-key-record create, retry-after-edit and content-free-record test rows and requires the fingerprint. The RLS contract's "no row persisted" rows apply only to refused writes, not to Discard or to a duplicate-key return.
- Round-10 CodeRabbit review 5826069631 raised five findings (2 Major, 3 Minor). All five are fixed: the fingerprint is required and retry-after-edit compares the original submission (RLS contract); the note row has its own unique constraint plus a hardened atomic write boundary (data-model, FR-011, T003, T015); retry body equality is defined after trimming (FR-011, data-model, API contract, T015); Story 2 scenarios 7-8 and SC-007 now qualify live/matching-body returns and state the mismatch and deleted outcomes; the unknown-result state retains text and offers the existing Retry/save-error states under PO-approved DESIGN.md Q51. None is a new product question.

## Findings

| Severity | Open count | Findings                                                                                                                                                                                                                                                                                                                                                                                     |
| -------- | ---------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CRITICAL |          0 | None. Authorization, tenant isolation and deny-by-default are explicit in FR-004/FR-005, the RLS contract and T006/T011. Create idempotency is not an authorization path (FR-011).                                                                                                                                                                                                           |
| HIGH     |          0 | None.                                                                                                                                                                                                                                                                                                                                                                                        |
| MEDIUM   |          0 | None. CN-MCQ-16..CN-MCQ-25 are resolved (24 and 25 by S40-PO-12) or ruled and encoded; no open PO question remains.                                                                                                                                                                                                                                                                          |
| LOW      |          1 | FR-006/FR-007 name the reusable components by family (textarea, button, dialog, toast, States). The repository has `components/ui/` with Button, ConfirmDialog, Field, Toast, States and Bidi; the textarea mapping is not verified in this spec-only round. **Not an ambiguity**: it is a check for the implementation task that uses the component (T005), under the existing design gate. |

### Inconsistency check (round 14 edits)

- Status lines in spec.md, plan.md and tasks.md agree: CN-MCQ-20 and CN-MCQ-21 RESOLVED by S40-PO-6, CN-MCQ-22 RULED by S40-R9, CN-MCQ-23 RESOLVED by S40-PO-10, no open behavioural ambiguity, no implementation authorized.
- CN-MCQ-20 (content-free idempotency record; retry after a hard delete returns deleted/not-found regardless of the retry body and never recreates the note) is stated consistently in FR-011, SC-007, the data-model entity, invariant 9 and migration description, the API and RLS contracts, T003, T004 and T015, and the register.
- CN-MCQ-21 (note field read-only while a save is in flight; only row 34 applies; no combined warning state; no new copy) is stated consistently in FR-007, Story 2 scenario 6, Story 3 scenario 8, the copy-table note, plan.md, the API contract, T005 and T013, and the register.
- CN-MCQ-22 (same-key different-body mismatch while the note is live: no second note, no body change, no create audit event, body equality after trimming; after a hard delete the deleted/not-found outcome takes precedence regardless of the retry body) is stated consistently in FR-011, SC-002, SC-007, Story 2 scenarios 7-8, the data-model create-key rule and invariants, the API and RLS contracts, T004 and T015, and the register. The architect ruling is labelled as not a PO question.
- The note-side unique constraint and the hardened atomic write boundary are stated in FR-011, the data-model `idempotency_key` attribute, the create-key entity and invariant 9, the API and RLS contracts, T003 and T015. At most one live note can reference a key; the key record survives a hard delete.
- The unknown-result recovery is stated consistently in FR-007, Story 2 scenario 6, Story 3 scenario 8, the API contract, plan.md (UI and risk), and T005/T013. It reuses the existing save-error and Retry rows 18 and 17 under PO-approved DESIGN.md Q51; no new copy is added.
- CN-MCQ-23 (unknown-result exit warning: title/Stay/Discard rows 30/32/33 with the generic save-error body row 18; rows 31 and 34 not reused; leaving cancels nothing; the unresolved create keeps its key for Retry; no new copy) is stated consistently in FR-007, Story 2 scenario 6, Story 3 scenario 8, the API contract, plan.md, T005/T013, Clarifications item 16 and the register.
- CN-MCQ-24 (unresolved-create recovery state: text, key and original body in that tab's browser `sessionStorage`; the record is written before dispatch when storage is available, so a same-tab reload during the in-flight request retains it; same-tab reload only when written; cleared only on creation/deleted-not-found/known key outcome after reconciliation, not on a definite original refusal alone when a retry could have committed; retained after a refused Retry; opener-copied records ignored and removed; bound to the signed-in actor and cleared on sign-out/account switch; no server-side pending body; no new copy; device-local under Principle VII; page-memory fallback when storage is unavailable or its pre-dispatch write fails (for example `QuotaExceededError`), with the create still proceeding; unresolved edit state current-page only) is stated consistently in FR-007, Story 2 scenario 6, Story 3 scenario 8, plan.md (UI, risk, phases), data-model.md, the API and RLS contracts, T005, T013, T015, Clarifications items 18 and 21 and the register. The reconciliation outcomes are the existing note, deleted/not-found, or, when no content-free key record exists because the earlier retry never reached the server, the normal create path creating the first note with its one create audit event; an existing key record is never used to create a new note. FR-007 also states that editing resumes only when the original attempt is resolved or, when no retry of that create was ever sent, definitely refused, and that an explicit Discard in the unknown-result state does not clear the recovery record because the submitted create is not cancelled or resolved.
- FR-002 now rejects a body containing U+0000 at both the application and database boundaries, with no row persisted and the existing generic save-error state (CN-MCQ-08 row 18); no new copy. Stated in FR-002, Story 2 scenario 1, SC-002, plan.md, data-model.md, the API/RLS contracts, T009, T014 and Clarifications item 20. Round 15 reconciles the acceptance conflict: Story 2 scenario 1 and SC-002 now exclude a U+0000 body from the success cases and name it among the refusals, so the acceptance text agrees with FR-002.
- CN-MCQ-25 (Platform Owner access follows the existing merged F3 platform-wide `app_private.has_workspace_access` rule, including its no-membership-check branch; no constitution amendment is made) is stated consistently in FR-004, SC-001, plan.md (authorization and Complexity tracking), data-model.md invariant 3, both contracts, T006, T011, Clarifications item 19 and the register. The plan's Complexity-tracking entry records the Principle I deviation as OPEN for implementation approval until the constitution is formally amended or the access rule is reconciled; this spec-only PR does not implement it.
- Status lines in spec.md, plan.md and tasks.md now agree that no PO decision is open: CN-MCQ-24 and CN-MCQ-25 are resolved by S40-PO-12, options A, and encoded.
- The CN-MCQ-08 table (rows 1–29), CN-MCQ-16 rows (30–33) and CN-MCQ-19 row 34 are unchanged; no new copy row was added. Row 31 (body) is limited to unsubmitted text; rows 30, 32 and 33 (title, Stay, Discard) also label the in-flight warning.
- The idempotency rule is stated identically in FR-011, SC-002, SC-007, Story 2 scenarios 7–8, plan.md (data section, risk and phases 4/6), data-model.md (column, entity, invariant 9 and migration description), both contracts, T003, T004 and T015.
- No statement in spec.md, plan.md, tasks.md or the contracts promises cancellation, "no row persisted" or "no audit event" for a save that has already been submitted. The remaining "no row persisted" statements are refused-write cases only (Story 2 scenario 2, FR-002, SC-002, RLS contract body rows).
- Round-16 live-note precedence: same-body returns and key/body mismatch refusals apply only while the note is live; after a hard delete the retry returns deleted/not-found regardless of the retry body, and that outcome takes precedence over the mismatch rule. Stated consistently in FR-011, Story 2 scenarios 7-8, SC-007, the data-model `idempotency_key`/`body_fingerprint` rules and invariant 9, the API and RLS contracts, plan.md and T015 (including a different-body retry-after-deletion case).
- Round-16 no-key-record reconciliation: when no content-free key record exists because the earlier retry never reached the server, the same-key reconciliation retry follows the normal create path and creates the first note with its one create audit event, and that confirmation resolves the attempt and clears the recovery state; an existing key record is never used to create a new note. Stated consistently in FR-007, Story 2 scenarios 6-7, the data-model create-key rule and invariant 9, the API and RLS contracts, plan.md and T005/T013/T015 (S41-R14).
- Round-16 in-flight persistence: when `sessionStorage` is available, the recovery record is written before the create request is dispatched, so a same-tab reload while the request is in flight retains the key and original body and a later create cannot duplicate the note. Stated consistently in FR-007, Story 2 scenario 6, the API contract, data-model.md, plan.md and T005/T013/T015, with a reload-in-flight test. This is the CN-MCQ-24 ordering required by the existing recovery rule, not a new product decision.
- Round-17 failed-write fallback: when `sessionStorage` exists but the pre-dispatch write throws (for example `QuotaExceededError`, or any other storage write error), the failure is treated as unavailable storage - the create request still proceeds, the recovery state is held in page memory only for the current page, and the same-tab reload guarantee does not apply; the duplicate-prevention guarantee does not apply across that reload and a later create can duplicate the note, with no new user-visible copy added. Stated consistently in FR-007, Story 2 scenario 6, plan.md, the API and RLS contracts, data-model.md, T005/T013/T015, Clarifications item 24 and the register, with a failed-write test. This extends the CN-MCQ-24 storage-unavailable fallback; no new copy and no PO decision.
- Round-16 Analyze consistency: the checked gate cites this round-16 analysis timestamp; the Constitution check now matches plan.md Complexity tracking by recording the Principle I deviation as OPEN for implementation approval rather than claiming no open deviation.
- Task ordering text (tasks.md "Dependency order") names CN-MCQ-16, CN-MCQ-17, CN-MCQ-18, CN-MCQ-19, CN-MCQ-20, CN-MCQ-21, CN-MCQ-22, CN-MCQ-23, CN-MCQ-24 and CN-MCQ-25 as resolved/ruled with their encodings. The S38-R8 rule is unchanged: a test task is ticked only after its tests execute and pass. Tasks remain at 0 ticks.

### PO decisions resolved in round 14

- **CN-MCQ-24 (RESOLVED, S40-PO-12, option A).** Where does an unresolved create's recovery state (text, idempotency key, original body) live after the actor leaves the editor or reloads the page, and for how long? Answer: that tab's browser `sessionStorage` until the server result is known, then cleared; same-tab reload only (a failed pre-dispatch write falls back to page memory; item 24); no server-side pending body; no new copy; device-local under Principle VII. Encoded in FR-007, Story 2 scenario 6, plan.md, data-model.md and the API/RLS contracts; tests in T005/T013. Thread `PRRT_kwDOVYgYQ861UQmo` is answered by this decision and resolved. Source: CodeRabbit review 5828143091, spec.md:95 (Minor).
- **CN-MCQ-25 (RESOLVED, S40-PO-12, option A).** Constitution Principle I requires access by actual membership; the existing Platform Owner rule (`app_private.has_workspace_access`) does not check membership, and FR-004 and SC-001 follow it. Answer: Client Notes Platform Owner access follows the existing merged F3 platform-wide PO rule, recorded in plan.md Complexity tracking; no constitution change. Encoded in FR-004, SC-001, plan.md, data-model.md and both contracts; tests in T006/T011. Source: CodeRabbit review 5828143091, analyze.md:57 (Minor).

### Constitution check (round 14)

The constitution is present at `.specify/memory/constitution.md` (version 1.4.0). Governance requires every spec, plan and review to include this check. Result per principle:

- **I. Strict Workspace Isolation: PASS for non-PO actors; the Platform Owner branch follows the PO-decided existing platform-wide rule, with the constitutional deviation recorded OPEN as a governance precondition for implementation approval.** Tenant-scoped records carry `workspace_id` and the note and create-idempotency records carry `(workspace_id, id)` unique keys (data-model.md; FR-005; contracts/client-notes-rls.md). Access is denied by default at both walls, and foreign-workspace negative tests are in T011 and T014. The constitution requires access "by actual membership"; for non-PO actors that is enforced. For Platform Owner, CN-MCQ-25 (S40-PO-12, option A) decides that Client Notes follows the existing merged F3 platform-wide `app_private.has_workspace_access` rule, whose Platform Owner branch does not check membership. plan.md Complexity tracking records the PO decision as following the current platform-wide rule but keeps the Principle I deviation OPEN for implementation approval; no constitution change is made, and implementation is not authorized until the constitution is formally amended or the access rule is reconciled.
- **II. Immutable Financial Truth: NOT APPLICABLE.** No ledger, payroll or subscription data.
- **III. Platform Owner Governance & Least Privilege: PASS.** Hard delete is PO-only; the existing role set is reused; Sales and Client are denied (FR-004, FR-005).
- **IV. Approved Scope Only: PASS.** Client Notes is PO-approved (S36-PO-5, S37-PO-6, S37-PO-7). No PRD-12 exclusion or YBS behaviour is built.
- **V. Versioned, Non-Retroactive Content: NOT APPLICABLE.** Notes are not plans, forms or catalog entries. The PO's "no version history" rule is FR-003.
- **VI. Human-Governed People Decisions: NOT APPLICABLE.** No KPI, incentive, deduction or termination behaviour.
- **VII. Privacy & Health-Data Protection: PASS for the spec, with an implementation check.** Audit is metadata-only (FR-010; CN-MCQ-07). Round 12 adds to FR-010 that note text is not written to logs. An author who leaves is kept as "Unavailable author" (CN-MCQ-06). CN-MCQ-24 keeps an unresolved create's text, key and original body only in that tab's browser `sessionStorage` (page memory only when storage is unavailable or its pre-dispatch write fails), never in logs or audit, and clears the state when the create is resolved (same-tab reload only; no server-side pending body). The log-scrub and no-storage-leak checks run at implementation (T012, T013 and the merge gates).
- **VIII. Bilingual, Accessible, Design-System UI: PASS for the spec; implementation gate pending.** FR-006 and FR-007 require DESIGN.md and the existing components, AR RTL and EN LTR, and `Bidi` wrapping with no machine translation. The Frontend Design Gate (real screenshots for AR/EN × light/dark × mobile/desktop, all states, accessibility) applies at implementation (T013, SC-005).
- **IX. Reliable, Idempotent Operations: PASS.** Create idempotency and the note write are atomic; the hard delete's key-state update, note removal and audit event are atomic (FR-010, FR-011; T003, T004, T015).
- **Development Workflow: PASS.** Spec Kit order is followed (Specify, Clarify, Plan, Tasks, Analyze). No implementation is authorized by this spec-only PR, and no task is ticked (0 `[x]`).
- **Deviations:** one recorded and OPEN for implementation approval — the Platform Owner divergence from a literal membership check. PO decision CN-MCQ-25 selects the existing platform-wide PO rule, which resolves the behavioural question but does not amend the constitution; plan.md Complexity tracking records the deviation and no constitution change is made. This does not block the spec-only PR, and implementation is not authorized until the constitution is formally amended or the access rule is reconciled.

The lifter Spec Kit gate applies as well: zero open CRITICAL/HIGH before implementation and zero open ambiguities in approved behaviour. All F20 PO questions are resolved, and the one architect ruling is encoded. This analysis does not authorize implementation.

## Architect rulings and review findings applied to date

- **S40-PO-6 (PO)**: CN-MCQ-20 and CN-MCQ-21 answered, options A (“Never recreate (Rec.)” and “Read-only (Rec.)”). The parenthesised mapping is architect words, labelled as such in spec.md. Encoded in round 10.
- **S40-R9 (architect ruling, not PO)**: CN-MCQ-22 decided as option A: a same-idempotency-key create with a different body is rejected as a key/body mismatch: no second note, no body change, no create audit event; no user copy added. Encoded in round 10.
- **S40-PO-10 (PO)**: CN-MCQ-23 answered, option A, “Existing error copy (Rec.)”. The parenthesised mapping is architect words, labelled as such in spec.md: the unknown-result exit uses the approved generic save-error body CN-MCQ-08 row 18 with title/Stay/Discard rows 30/32/33; rows 31 and 34 are not reused; leaving cancels nothing; the unresolved create keeps its key for Retry; no new copy. Encoded in round 11.
- **CodeRabbit review 5827032656 on `cc5da506`** (CHANGES_REQUESTED, 2 inline findings): both fixed. `PRRT_kwDOVYgYQ861SRXa` (spec.md:85) asked for the edit-retry contract; the spec now states that an edit retry is a new save, not an idempotent replay (no edit idempotency key), so a later edit is replaced under last save wins (CN-MCQ-11; FR-009) and each successful write emits its own audit event (FR-010), in FR-009, Story 3 scenario 8 and T010. `PRRT_kwDOVYgYQ861SRXm` (tasks.md:49) asked for an SC-007 coverage row; added and mapped to T004/T015.
- **CodeRabbit review 5827871352 on `36db167e`** (CHANGES_REQUESTED, 3 inline findings, all valid, none a new product question): (1) `analyze.md:55` constitution check, fixed by the Constitution check section above (the file exists; checked per principle). (2) `data-model.md:20`, fixed: the note and the create-idempotency record carry `(workspace_id, id)` unique keys (constitution Principle I), in data-model.md, the migration description, T003, the RLS contract and plan.md. (3) `spec.md:95` (FR-007), fixed: a Retry refused by the server does not resolve the original create attempt; the text, read-only field and key stay, and no new create starts (CN-MCQ-23 rule, no new copy), in FR-007, Story 2 scenario 6, the API contract and T015 (refused-Retry test). FR-010 also now states that note text is not written to logs (constitution Principle VII).
- **CodeRabbit review 5828143091 on `baf12be7`** (CHANGES_REQUESTED, 2 inline findings, both Minor, plus one Trivial nitpick in the review body): (1) `analyze.md:57` (Principle I): the assessment is now UNRESOLVED and the deviation is recorded in plan.md Complexity tracking; the membership conflict needs PO decision CN-MCQ-25, so the thread is answered with that status. (2) `spec.md:95` (FR-007, leave/reload recovery of an unresolved create): a new product and privacy question, CN-MCQ-24, OPEN and not encoded; the thread is answered and left open. (3) Nitpick `tasks.md:22` (T010): `idempotency_key` is added to the immutable-column refusal in FR-003, Story 3 scenario 6, data-model invariant 6, the RLS contract, T003 and T010 (valid, in scope).
- **S40-PO-12 (PO, round 14)**: CN-MCQ-24 answered, option A “Browser session (Rec.)”, and CN-MCQ-25 answered, option A “Existing PO rule (Rec.)”. The parenthesised mapping is architect words, labelled as such in spec.md. CN-MCQ-24 is encoded as the tab-local `sessionStorage` recovery state (FR-007, Story 2 scenario 6, plan.md, data-model.md, API/RLS contracts, T005/T013) and clears thread `PRRT_kwDOVYgYQ861UQmo`. CN-MCQ-25 is encoded as the existing merged F3 platform-wide `app_private.has_workspace_access` rule in FR-004, SC-001, plan.md Complexity tracking, data-model invariant 3, both contracts and T006/T011; no constitution change. This closes both round-13 Minor findings without a new product question.
- **CodeRabbit review 5829432034 on `e534bbb0`** (CHANGES_REQUESTED, 3 actionable comments in 2 threads): (1) `spec.md:95` (Major): a definite refusal of the original create request must resolve the attempt, clear the `sessionStorage` record and allow editing, while a refused Retry keeps it. Fixed in FR-007, Story 2 scenario 6, plan.md, the API contract, T005/T013/T015 and Clarifications item 18; round 15 narrows the original-refusal rule so the key is reconciled first when a retry of that create could have committed. (2) `spec.md:95` (Minor): browsers can copy `sessionStorage` into an opener-created tab; the spec now binds the record to the originating tab with a per-tab identifier, ignores and removes copied records, and adds an opener test in T013. (3) `spec.md:85` (Minor): edit-save recovery after a lost response was undefined; FR-007 and Story 3 scenario 8 now define the unresolved edit state as current-page only (CN-MCQ-24 applies to creates; extending it to edits would be a new product decision), and T013 adds a reload/navigation test for that defined behavior. No new copy; all F20 files updated before the next review request.
- **CodeRabbit review 5830707269 on `3bfce881`** (CHANGES_REQUESTED, 2 actionable comments): both valid technical findings, fixed in the next commit. (1) `spec.md:90` (FR-002): a body containing U+0000 had no defined behavior; FR-002, plan.md, data-model.md, the API/RLS contracts, T009/T014 and Clarifications item 20 now reject it at both walls with no row persisted and the existing generic save-error state (CN-MCQ-08 row 18); no new copy. (2) `spec.md:95` (FR-007): the tab-local recovery record was not bound to the signed-in actor; FR-007, Story 2 scenario 6, plan.md, the API/RLS contracts, T013 and Clarifications item 18/20 now bind it to the verified author, clear it on sign-out or an account switch, and prevent another actor from reading or retrying it through direct `sessionStorage` access, while preserving same-actor recovery and duplicate prevention. No product decision changed.
- **CodeRabbit review 5832334951 on `034d4cba` (CHANGES_REQUESTED, 4 actionable comments):** all four fixed before the second request, no product decision changed. (1) `analyze.md:152` (Minor): Story 2 scenario 1 and SC-002 now exclude a body containing U+0000 from the success cases and state that it is refused without a persisted row, matching FR-002, T009 and T014. (2) `contracts/client-notes-api.md:18` (Minor): the approved-copy list now includes CN-MCQ-19 row 34 for the in-flight body alongside CN-MCQ-08 rows 1–29 and CN-MCQ-16 rows 30–33; all other strings remain excluded. (3) `plan.md:71` (Major): the Complexity-tracking Principle I entry is now OPEN for implementation approval — PO decision CN-MCQ-25 selects the existing platform-wide PO rule but does not amend the constitution text, so the deviation stays recorded until formal amendment (PO approval, decision-register entry, semantic version bump) or reconciliation; this does not block the spec-only PR, and implementation is not authorized. (4) `spec.md:95` (Major): a definite refusal of the original create request no longer clears the recovery record when a retry of that create could have committed; the key is reconciled with the server first (same-key retry returns the existing note or deleted/not-found), and the record clears and editing resumes only once no retry could have committed or the key's outcome is known; T013/T015 add the ordering test. No new copy; no new PO question.
- **CodeRabbit review 5832548224 on `3d3663e2` (CHANGES_REQUESTED, 3 actionable comments):** all three valid technical consistency fixes within decided scope (S41-R14), fixed before the round-16 request, no product decision changed. (1) `analyze.md:147` (Minor): the checked Analyze gate now records the round-16 analysis timestamp instead of the stale round-14/19:52Z reference. (2) `contracts/client-notes-rls.md:47` (Minor): same-body returns and key/body mismatch refusals are limited to live notes; after a hard delete the retry returns deleted/not-found regardless of the retry body, taking precedence over the mismatch rule; API, data model, FR-011, Story 2 and T015 aligned, and T015 adds a different-body retry-after-deletion case. (3) `spec.md:95` (Minor): reconciliation now includes the no-key-record case (the earlier retry never reached the server), which follows the normal create path and creates the first note with its one create audit event, resolving the attempt; an existing content-free key record is never used to create a new note; data model, API/RLS contracts, plan, T005/T013/T015 aligned (S41-R14).
- **CodeRabbit review 5833044682 on `1e172513` (CHANGES_REQUESTED, 1 actionable comment, Major):** valid technical ordering within CN-MCQ-24, fixed before the second request, no product decision changed. FR-007, Story 2 scenario 6, the API contract, data-model.md, plan.md and T005/T013/T015 now require the `sessionStorage` recovery record to be written before the create request is dispatched when storage is available, so a same-tab reload while the request is in flight retains the key and original body and a later create cannot duplicate the note; T013/T015 add the reload-in-flight test. No new copy.
- **CodeRabbit review 5833166638 on `47159c31` (CHANGES_REQUESTED, 1 actionable comment, Minor):** valid technical edge case within CN-MCQ-24, fixed before the round-17 request, no product decision changed. If `sessionStorage` exists but its pre-dispatch write throws `QuotaExceededError` (or another storage write error), the failure is treated as unavailable storage: the create request still proceeds, the recovery state is held in page memory only for the current page, and the same-tab reload guarantee does not apply; the duplicate-prevention guarantee does not apply across that reload and a later create can duplicate the note, with no new user-visible copy added. Stated in FR-007, Story 2 scenario 6, plan.md, the API and RLS contracts, data-model.md, T005/T013/T015, Clarifications item 24 and the register, with a failed-write test. No new copy.
- **CodeRabbit review 5833569785 on `1c7ed725` (CHANGES_REQUESTED, 1 actionable comment, Major):** the finding repeats the storage-failure scenario and asks either for durable recovery before dispatch or for a product decision plus an approved warning. Neither change is made because both are outside the decided scope: S41-R17 requires the create to proceed and not be blocked when storage is unavailable or its write fails, and CN-MCQ-24/S40-PO-12 approves no new copy, so a warning would be a new product question. The spec now states the exact reduced guarantee - a same-tab reload does not recover the state, the duplicate-prevention guarantee does not apply across that reload, a later create can duplicate the note, and no new user-visible message is added - in FR-007, Story 2 scenario 6, plan.md, the API and RLS contracts, data-model.md and T005/T013/T015. No product decision is encoded and no new copy is added.
- **S38-R8** (CodeRabbit thread `PRRT_kwDOVYgYQ861E1-8`, tasks.md dependency order): a test task is ticked only after its tests execute and pass (constitution §3); red runs are recorded as evidence with the box unticked. Unchanged in round 10.
- **S38-R9** (CN-MCQ-15, DESIGN.md §11 UI values): removed as a PO question (S38-PO-3). The Client Notes UI reuses existing Design System components and values and introduces no new breakpoint, touch-size, focus or token value. Unchanged in round 10.
- **CodeRabbit review 5820142764 on `e2b6a6e3`** (revoked-membership scope): fixed in `f080dc77`; non-PO scope in SC-001, Story 3 scenario 4, both contracts, plan.md and T006.
- **CodeRabbit review 5820103675 on `c428158d`** (exit protection): behaviour encoded in `e2b6a6e3`; the copy is approved (CN-MCQ-16, S38-PO-11) and encoded in round 6.
- **CodeRabbit review 5820602643 on `ccdf5b45`** (CHANGES_REQUESTED, 1 inline finding on `contracts/client-notes-api.md:18`, Minor · Functional Correctness): **valid**. Fixed in round 6; the line now names rows 30–33 for the exit-protection warning and keeps rows 1–29 for all other copy.
- **CodeRabbit review 5820674376 on `0611ae89`** (CHANGES_REQUESTED, 1 inline finding on `spec.md:65`, Major · Data Integrity & Integration; thread `PRRT_kwDOVYgYQ861GZGQ`): **valid**. A PO decision was raised as CN-MCQ-17 and answered by S39-PO-8, option A. Fixed in round 7 and carried into rounds 8, 9 and 10.
- **CodeRabbit review 5822122189 on `38581d78`** (CHANGES_REQUESTED, 2 inline findings, both PO decisions):
  - `PRRT_kwDOVYgYQ861JMXx` `spec.md:93` (Major · Data Integrity & Integration): recovery for a save with no observable result and duplicate-safe retry. **Valid**; answered by S39-PO-9 as CN-MCQ-18 option A and encoded in FR-011, SC-007, Story 2 scenarios 7–8, plan.md, data-model.md, the API contract, T003, T004 and T015. No migration file is added. Resolved in phase 1 of round 8.
  - `PRRT_kwDOVYgYQ861JMX2` `spec.md:190` (Major · Functional Correctness): the warning body overpromises loss for an in-flight save. **Valid**; answered by S40-PO-3 as CN-MCQ-19 option Variant 1 (Recommended), copy encoded byte-exact as row 34, and referenced from FR-006, FR-007, SC-004, Story 2 scenario 6, Story 3 scenario 8, plan.md, the API contract and T005/T013. Replied with the fixing SHA and file:line (comment `4512357886`) and resolved.
- **CodeRabbit review 5825479902 on `62e3cea5`** (CHANGES_REQUESTED, 5 inline findings):
  - `PRRT_kwDOVYgYQ861PcVq` `data-model.md:27` (Major · Data Integrity & Integration): keep retry deduplication after a hard delete. **Valid product question**; answered by S40-PO-6 as CN-MCQ-20 option A. Encoded in FR-011, data-model, SC-007, T003, T004 and T015.
  - `PRRT_kwDOVYgYQ861PcVx` `plan.md:42` (Minor · Functional Correctness): allow the shared title, Stay and Discard controls in the in-flight warning. **Valid editorial**; fixed in `2272ca83` (rows 30, 32 and 33 also label the in-flight warning; only row 31 body is limited to unsubmitted text).
  - `PRRT_kwDOVYgYQ861PcV6` `research.md:5` (Minor · Functional Correctness): include later PO decisions in the source hierarchy. **Valid editorial**; fixed in `2272ca83` (S36 block is the baseline, later PO decisions supplement it).
  - `PRRT_kwDOVYgYQ861PcV-` `spec.md:95` (Major · Functional Correctness): simultaneous pending and unsubmitted changes, plus warning labels. **Valid product question**; the labels part was fixed in `2272ca83`; the behaviour part is answered by S40-PO-6 as CN-MCQ-21 option A (field read-only while in flight; only row 34 applies). Encoded in FR-007, Story 2 scenario 6, Story 3 scenario 8, T005 and T013.
  - `PRRT_kwDOVYgYQ861PcWG` `spec.md:99` (Minor · Data Integrity & Integration): reject same-key retries with a different body. **Valid**; ruled by S40-R9 as CN-MCQ-22 option A. Encoded in FR-011, SC-002, SC-007, both contracts, T004 and T015.
- **PRRT_kwDOVYgYQ861FR0f** (spec.md, "obtain approval for bilingual copy and add exit-protection scenarios"): the copy is approved (S38-PO-11) and the exit-protection scenarios exist. Replied and resolved in the round-6 step.
- **CodeRabbit review 5826069631 on `40748f79`** (CHANGES_REQUESTED, 5 inline findings): all five fixed. `PRRT_kwDOVYgYQ861QhiN` (rls.md:47) requires the original-body fingerprint and adds retry-after-edit coverage; `PRRT_kwDOVYgYQ861QhiU` (data-model.md:27) adds the note-side unique constraint and hardened atomic write boundary; `PRRT_kwDOVYgYQ861QhiY` (data-model.md:40) defines retry body equality after trimming; `PRRT_kwDOVYgYQ861Qhie` (spec.md:68) qualifies Story 2 scenarios 7-8 and SC-007 for live/matching-body, mismatch and deleted outcomes; `PRRT_kwDOVYgYQ861Qhig` (spec.md:95) defines the unknown-result recovery using existing save-error/Retry rows 17-18 under PO-approved DESIGN.md Q51.
- **CodeRabbit review 5826336129 on `cd068d3d`** (CHANGES_REQUESTED, 4 inline findings): three fixed, one new PO question. `PRRT_kwDOVYgYQ861RA5t` (spec.md:67) now compares the retry body with the original submission fingerprint, not the edited body; `PRRT_kwDOVYgYQ861RA6B` (spec.md:99) gives the deleted/not-found outcome precedence over the mismatch refusal after a hard delete, aligned in scenario 8, SC-007 and T015; `PRRT_kwDOVYgYQ861RA6H` (spec.md:104) makes SC-002 apply only to new creates, with retries under FR-011/SC-007. `PRRT_kwDOVYgYQ861RA54` (spec.md:95) asked for approved exit-warning copy and Stay/Discard behavior while a save outcome is unknown; it was recorded as CN-MCQ-23 and is now RESOLVED by S40-PO-10 (option A) and encoded in FR-007, Story 2 scenario 6, Story 3 scenario 8, the API contract, plan.md and T005/T013; no copy was guessed.

## Round-4 CodeRabbit history (kept for traceability)

- Review `5819883866` on `cdb89424`: 1 inline finding on tasks.md:51 (T014 ordering and the dependency gate). The gate part was fixed in `dd5a896f`. The T014 tick part is S38-R8.
- Review `5819936996` on `dd5a896f`: COMMENTED, empty body, one reply that the thread stays open for the architect ruling.

## Coverage map (FR / SC → tasks)

| Requirement                                                                                                                                                                                                                                                                                                                                                                                                                              | Tasks                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| FR-001 tab placement                                                                                                                                                                                                                                                                                                                                                                                                                     | T005, T013                        |
| FR-002 body rule, unavailable-author label                                                                                                                                                                                                                                                                                                                                                                                               | T003, T004, T009, T013, T014      |
| FR-003 edit, no history                                                                                                                                                                                                                                                                                                                                                                                                                  | T003, T004, T010                  |
| FR-004 role × action                                                                                                                                                                                                                                                                                                                                                                                                                     | T002, T006, T011                  |
| FR-005 isolation, RLS                                                                                                                                                                                                                                                                                                                                                                                                                    | T003, T006, T011, T014            |
| FR-006 PO decisions, reuse rule                                                                                                                                                                                                                                                                                                                                                                                                          | T001, T007                        |
| FR-007 states, copy rows 1–34, Bidi, no icon, exit protection, no Save Draft, field read-only while in flight, unknown-result recovery with existing Retry/save-error rows, unknown-result exit warning rows 30/32/33 + body row 18, unresolved-create storage recovery with page-memory fallback on unavailable storage or a failed pre-dispatch write (CN-MCQ-21; CN-MCQ-23; CN-MCQ-24; S40-PO-6; S40-PO-10; S40-PO-12; DESIGN.md Q51) | T005, T013, T015                  |
| FR-008 ordering                                                                                                                                                                                                                                                                                                                                                                                                                          | T008                              |
| FR-009 last write wins, local time                                                                                                                                                                                                                                                                                                                                                                                                       | T004, T010, T013                  |
| FR-010 audit                                                                                                                                                                                                                                                                                                                                                                                                                             | T004, T012                        |
| FR-011 create idempotency, duplicate returns existing note, trimmed body equality, note-side uniqueness and hardened boundary, mismatch refusal, retry-after-delete deleted/not-found, retry-after-edit fingerprint (CN-MCQ-20, CN-MCQ-22)                                                                                                                                                                                               | T003, T004, T015                  |
| SC-001..SC-008                                                                                                                                                                                                                                                                                                                                                                                                                           | mapped in tasks.md coverage table |

Every FR and SC has at least one task. No task lacks a requirement mapping.

## Gate checklist (Spec Kit entry check, spec-only PR)

- [x] FRs have stable IDs and traceable tasks (FR-001..FR-011 each appear in tasks.md and in the coverage map).
- [x] Success criteria are measurable (SC-001..SC-008), each mapped to tasks in the coverage map.
- [x] Given/When/Then scenarios cover read, create (trim, boundary and idempotent retry), edit (including overlapping saves and immutable columns), delete, tenancy, role denial, Trainer cross-client access, restored membership, last save wins and exit protection (unsubmitted discard and in-flight saves, with the in-flight warning key named and the field read-only while in flight).
- [x] Current role/membership model and backend/RLS enforcement are described; create idempotency is explicitly not an authorization factor.
- [x] No SQL/migration version is invented; the migration scan is not relied upon; no migration file is added by this PR.
- [x] Clarifications: CN-MCQ-01..14, CN-MCQ-16..CN-MCQ-25 resolved (CN-MCQ-24 and CN-MCQ-25 by S40-PO-12); CN-MCQ-22 ruled by S40-R9; no open question; CN-MCQ-08 copy (rows 1–29), CN-MCQ-16 copy (rows 30–33) and CN-MCQ-19 row 34 recorded byte-exact; CN-MCQ-23 encoded using only the approved rows 30, 32, 33 and 18; CN-MCQ-24 uses no new copy.
- [x] UI follows the authority hierarchy; no icon; horizontal tab placement; text-only copy bound to the approved tables; no new UI value introduced; exit-protection behaviour from DESIGN.md §5 encoded; Save Draft not offered; no cancellation promise for an in-flight save (CN-MCQ-17); in-flight body is the approved row 34 (CN-MCQ-19); field read-only while a save is in flight (CN-MCQ-21).
- [x] PO binding text quoted byte-exact in spec.md: S37-PO-6, S37-PO-7, S37-PO-14, S37-PO-16 (Client Notes line), S38-PO-2 (item 2), S38-PO-10, S38-PO-11, S39-PO-8 (Client Notes line), S39-PO-9 (both lines), S40-PO-3 (`Variant 1 (Recommended)`), S40-PO-6 (both PO lines) and S40-PO-10 (`CN-MCQ-23: A: Existing error copy (Rec.)`), with the S40-PO-3, S40-PO-6 and S40-PO-10 parenthesised mappings labelled as not PO words; the S40-R9 architect ruling is quoted and labelled as not a PO question.
- [x] Analyze dated after the last change to spec, plan, tasks, data-model, research and contracts (this analysis 2026-11-09T22:18Z round 17 follows every round-17 edit, including the failed pre-dispatch storage-write fallback and its explicit reduced duplicate-prevention guarantee).
- [x] Revoked-membership scope matches the existing PO rule (FR-004; spec.md Clarifications item 2): SC-001, Story 3 scenario 4, the RLS and API contracts, plan.md and T006 say non-PO revoked membership.
- [x] Tasks: 0 ticks; T003/T004/T015 cover the content-free idempotency record, trimmed body equality, note-side uniqueness/hardened boundary, mismatch and retry-after-delete/after-edit; T005/T013 cover the exit-protection rows 30–34, the read-only-while-in-flight rule, the unknown-result recovery with existing rows 17-18, the unknown-result exit warning with rows 30/32/33 plus body row 18, and the tab-local `sessionStorage` recovery state with same-tab reload, clearing, no server-side pending body, the storage-unavailable fallback and the failed pre-dispatch write fallback (CN-MCQ-24); T006/T011 cover the existing platform-wide Platform Owner rule (CN-MCQ-25).

## Result

PASS for the spec-only PR analysis gate on severity: 0 open CRITICAL, 0 open HIGH and 0 open MEDIUM. All F20 PO questions are resolved (CN-MCQ-20 and CN-MCQ-21 by S40-PO-6; CN-MCQ-23 by S40-PO-10; CN-MCQ-24 and CN-MCQ-25 by S40-PO-12) and the one architect ruling (CN-MCQ-22 by S40-R9) is encoded. No open ambiguities remain. The five CodeRabbit review 5826069631 findings are fixed within decided scope, all four CodeRabbit review 5826336129 findings are fixed (the fourth was CN-MCQ-23, resolved by S40-PO-10), both CodeRabbit review 5827032656 findings are fixed, the one unverified additional comment in CodeRabbit review 5827278025 is addressed, and the two round-13 findings are closed by S40-PO-12 (CN-MCQ-24, CN-MCQ-25). The round-14 addendum C gap sweep found no new product question; it closed the technical gaps for the tab-local `sessionStorage` recovery state (scope, reconciled clearing, refused Retry, tab close, new tab, opener-copied records, actor binding, storage-unavailable fallback, no server-side pending body and the non-resolving refusal), for the current-page-only edit recovery state, and for the existing platform-wide Platform Owner rule. The two follow-up CodeRabbit findings (U+0000 body rule and actor binding of the recovery record) are fixed as technical requirements without a product decision. The four round-15 CodeRabbit findings are fixed: Story 2 scenario 1 and SC-002 exclude U+0000 bodies, the API contract includes approved row 34, the Principle I deviation is recorded OPEN in Complexity tracking for implementation approval, and FR-007 reconciles the key before clearing recovery state on an original refusal. The three round-16 CodeRabbit findings are fixed: the checked Analyze gate cites the round-16 analysis, same-body returns and mismatch refusals are limited to live notes with deleted/not-found regardless of retry body after a hard delete, and reconciliation now includes the no-key-record case that follows the normal create path and creates the first note with its one audit event while an existing key record is never used to create a new note. The follow-up round-16 finding is fixed: the `sessionStorage` recovery record is written before the create request is dispatched when storage is available, so a same-tab reload during the in-flight request retains the key and body and a later create cannot duplicate the note. The round-17 finding is fixed: a failed pre-dispatch `sessionStorage` write (for example `QuotaExceededError`) is treated as unavailable storage, so the create request still proceeds, the recovery state is held in page memory only and the same-tab reload guarantee does not apply; the duplicate-prevention guarantee does not apply across that reload and a later create can duplicate the note, with no new user-visible copy. The follow-up Major repeats this scenario and asks for durable recovery or a new warning; both are outside the decided scope (S41-R17 requires the create to proceed; CN-MCQ-24/S40-PO-12 approves no new copy), and the spec now states the reduced guarantee explicitly. The Principle I deviation is a governance precondition recorded for implementation approval, not an open spec ambiguity, and does not block this spec-only PR. One LOW implementation-time check (textarea component mapping) remains. This result does not approve product decisions and does not authorize implementation.

## Round 19 — S49 implementation entry revalidation

**Analysis date:** 2026-11-12T01:18:47Z (after the 2026-11-11 plan.md reconciliation at lines 69–71).
**Inputs:** `spec.md`, `plan.md`, `tasks.md`, `.specify/memory/constitution.md` 1.13.0, and S47-PO-14.
**Scope:** Revalidate F20's Spec Kit implementation entry gate after S47-PO-14 and the current plan reconciliation; no behavior or scope changes.

- **Entry gate: PASS.** `spec.md` has numbered FR-001..FR-011, measurable SC-001..SC-008, and Given/When/Then scenarios for the user stories. The Clarifications register (spec.md:111–139) records all PO resolutions, the S40-R9 ruling, and explicitly states that no open behavioural ambiguities remain.
- **Plan/task mapping: PASS.** `plan.md` covers the Client Notes persistence, authorization, and UI scope. Its Complexity tracking row at lines 69–71 resolves the former Principle I deviation against constitution 1.13.0 and cites S47-PO-14. `tasks.md` maps T002 [FR-004, FR-005] and T003 [FR-002, FR-003, FR-005, FR-010, FR-011], followed by the remaining ordered tasks.
- **Constitution check: PASS.** Constitution 1.13.0 Principle I explicitly permits verified Platform Owner access without a workspace-membership row, citing the merged F3 rule; this matches CN-MCQ-25 and the resolved plan row. S47-PO-13 authorizes F20 implementation; S47-PO-14 resolves the former deviation.
- **Findings:** 0 open CRITICAL, 0 open HIGH, and 0 open behavioral ambiguities. This round supersedes the historical round-17 analysis for current implementation-entry status. No product decision was made.

## Round 20 — S49 verified task evidence

**Analysis date:** 2026-11-12T01:18:47Z (after T002/T003 task-status updates in `tasks.md`).
**Inputs:** `spec.md`, `plan.md`, `tasks.md`, `traceability.md`, constitution 1.13.0, and the T002/T003 evidence on commit `f891fcca7e3fd6e56d543d7d23f7d079bbee2e59`.
**Scope:** Acceptance evidence for completed T002/T003 only; no product requirement or behavior text changed.

- **Gate:** PASS. FR/SC/GWT and clarified behavior remain as revalidated in round 19. T002 and T003 are mapped to their FRs and their tests/evidence are recorded in `traceability.md`.
- **Verification:** T002 app/database authorization parity checks and T003 Stack D persistence/RLS/audit/idempotency integration checks passed on the implementation head. T003 mutation evidence shows the note-side unique constraint is required.
- **Findings:** 0 open CRITICAL, 0 open HIGH, and 0 open behavioral ambiguities. No PO decision was made.

## Round 21 — S49 T004 acceptance

**Analysis date:** 2026-11-12T01:36:32Z (after the T004 status update in `tasks.md`).
**Inputs:** `spec.md`, `plan.md`, `tasks.md`, `traceability.md`, constitution 1.13.0, and T004 commit `0e1fcc5b006a82be162283b1b06c858fb8536044`.
**Scope:** Verify T004 acceptance and current Spec Kit entry state; no requirement text or product behavior changed.

- **Gate:** PASS. FR/SC/GWT and resolved clarifications remain as revalidated in Round 19. The T004 task remains mapped to FR-002, FR-003, FR-004, FR-008, FR-009, FR-010, and FR-011.
- **Verification:** T004 boundary and normalization evidence is recorded in `traceability.md`; Stack D integration suites passed 11/11, unit suite passed 180 files / 2,398 tests, lint and typecheck passed, and migration timestamp/cross-ref scans passed.
- **Findings:** 0 open CRITICAL, 0 open HIGH, and 0 open behavioral ambiguities. No PO decision was made.

## Round 18 — S49-PO-7 route scope, S49-R18 and S49-R22 revalidation (2026-11-12)

- Scope: S49-PO-7 is recorded verbatim in spec.md with its source path and byte hash. S49-R21 maps the approved outcome to FR-001/SC-008 and task T016: staff Client Details route, one functional Notes tab, no placeholder or unrelated panels, existing app authorization plus database second wall, indistinguishable denial/404 for unknown and unauthorized clients.
- Cross-reference sweep: FR-001..FR-011 and SC-001..SC-008 each map to task IDs; T016 is tagged FR-001/003/004/005; plan step 7 and task dependency order include route work; decision register has no unresolved product question.
- Entry gate: numbered FRs, measurable SCs and GWT route scenarios present; PO clarification is cited; route plan and task are present; this Analyze is dated after spec/plan/tasks edits.
- Constitution Principle I: the existing Platform Owner access rule remains recorded as the resolved S40-PO-12 decision and implementation-time governance note; no constitution text is changed.
- S49-R18: migration work is forward-only and will preserve function security/search_path/grants; tests must prove an unauthorized actor sees the same generic denial code/message for existing and absent note IDs, with not-found available only after access is proven.
- S49-R22: candidate behavior tests require no raw server error rendering and a local-time assertion under a fixed TZ with exact expected output.
- PO decision sweep: no unresolved product behavior or new UI copy is needed for the approved route shape; use existing approved Notes strings and the existing staff route denial behavior. Any additional user-visible copy or design-system gap remains blocked for MCQ escalation.

### Result

PASS for implementation entry: 0 open CRITICAL, 0 open HIGH. No open ambiguities for the authorized S49-PO-7 route slice.

### Round 18 addendum — numbering and final cross-reference check (2026-11-12)

After the final spec numbering edit, rechecked GWT scenario numbering (1–4), FR/SC/task mappings, plan step 7, T016 placement after T006 and before T007, and task tags. Result: no open CRITICAL or HIGH finding; no ambiguity.

## Round 22 - route refinement and implementation traceability (2026-11-12)

- Re-analyzed the T016 plan refinement: the session-bound database resolver exposes only client/workspace identifiers after the coaching_work access check; the route separately checks the verified actor and active membership, then reads notes through the RLS/RPC boundary. Unknown, foreign, revoked and unauthorized IDs use the same notFound behavior. No user-visible copy or product behavior was added.
- Marked T005 and T016 complete only after exact-head unit, route, Stack D integration, E2E, lint, typecheck, format and migration evidence was recorded in traceability.md. Rechecked FR/SC/task references and resolved decision statuses.
- Focused F20 Stack D evidence is green (5/5); the repository-wide integration suite remains an operational blocker with unrelated fixture/schema failures (26/95 files, 238/1,500 tests failed), recorded in the run report. Analyze findings: 0 open CRITICAL/HIGH; no PO ambiguity.

## Round 23 - final documentation formatting review (2026-11-12)

- The required changed-document Prettier gate found all five F20 Markdown artifacts needed canonical formatting. Applied Prettier; the only non-whitespace change is the ordered-list index for S49-F20-MCQ-1 changing from 20 to 25 to follow the preceding 24 clarification entries. The stable MCQ ID, PO source, requirement text, task tags and all FR/SC IDs are unchanged. The S49-PO-7 source hash and exact quoted substring still match.
- Rechecked cross-references and no-open-ambiguities status after formatting. Result: 0 open CRITICAL/HIGH, no PO decision needed.

## Round 24 - refreshed Spec Kit cross-reference counts (2026-11-12)

- Refreshed the Analyze counts after the approved S49-PO-7 route scenario and SC-008: FRs 11, SCs 8, tasks 16, Story 1 scenarios 4, Story 2 scenarios 8, Story 3 scenarios 8. Verified each FR and SC is mapped in tasks.md and the coverage table.
- Updated the implementation-scope line to include T016 in its specified position before T007. No behavior, PO wording or copy changed. Result: 0 open CRITICAL/HIGH; no ambiguity.

## Round 25 - implementation scope cross-reference (2026-11-12)

- Rechecked the updated task-gate scope line against T002-T006, T016, T007 and test tasks T008-T015. Task order, completion status, FR/SC coverage and the Round 24 scenario counts agree.
- No requirement or PO decision changed. Result: 0 open CRITICAL/HIGH; no open ambiguities.

## Round 26 - S50 test acceptance evidence (2026-11-12)

**Analysis date:** 2026-11-12T08:33:42Z, after T006/T008-T012/T014 status and `traceability.md` evidence updates.
**Inputs:** `spec.md`, `plan.md`, `tasks.md`, `traceability.md`, S50-R23/S50-R24, current exact-head test evidence in the S50 Luna run report.
**Scope:** Test acceptance and cross-reference review only; no behavior, requirement, permission, retention, or copy decisions changed.

- Independent review: S50-R23 accepts implementation and identifies the unticked test tasks as its blocker. S50-R24 clause map is candidate-only; this lane verified the cases against actual test sources.
- T006, T008, T009, T010, T011, T012, and T014 are marked complete with passing unit/Stack D integration evidence in `traceability.md`.
- T013 and T015 remain unchecked because their full clause-by-clause acceptance is not yet demonstrated; the run report names remaining gaps. T007 remains unchecked pending the complete PR gate sequence and architect handoff.
- Rechecked FR-to-task mappings, task tags, traceability test names and references. PO decision register remains resolved; no open behavior/copy ambiguity was found.

**Findings:** 0 open CRITICAL, 0 open HIGH. No open ambiguities for already authorized behavior. This Analyze does not mark incomplete test tasks accepted.

## Round 27 - T013 UI acceptance (2026-11-12)

**Analysis date:** 2026-11-12T08:37:51Z, after the T013 checkbox/traceability update.
**Inputs:** `spec.md`, `plan.md`, `tasks.md`, `traceability.md`, S50-R23/S50-R24, final-head E2E and unit evidence in the S50 Luna run report.
**Scope:** Confirm the existing approved UI and its tests; no rendered UI, copy, token, or behavior change.

- T013 clauses verified: the UI test compares spec rows 1–34 against EN/AR message values byte-for-byte; the E2E checks the text-only horizontal tab, names/roles, keyboard focus visibility, reduced motion, RTL/LTR, 390/1440 viewports, and axe across light/dark; screenshot matrix is stored and reviewed. Existing `branding-contrast-matrix.test.ts` covers sample brand colors in light/dark.
- T006, T008-T014 verified task states and their test evidence remain consistent. T015 remains unchecked for its delayed-original-response reconciliation clause, as noted in the report. T007 remains unchecked pending remaining PR gates.
- **Findings:** 0 open CRITICAL, 0 open HIGH. No open ambiguities. This analysis does not infer a product decision or resolve T015's test gap.

## Round 28 - T015 stale-response reconciliation (2026-11-12)

**Analysis date:** 2026-11-12T08:46:47Z, after T015 task/traceability update.
**Inputs:** `spec.md`, `plan.md`, `tasks.md`, `traceability.md`, S50-R23/S50-R24, delayed-response unit regression and implementation diff.
**Scope:** Complete the specified idempotency recovery edge case; no product requirement, user-visible copy, role, or retention rule changed.

- The delayed definite refusal now compares the persisted attempt's idempotency key to the request it is resolving before removal. A stale response cannot remove a newer unresolved record. The test exercises original pending request, same-key retry resolution, a new attempt, then the original refusal.
- T015 RED reproduced the bug (`sessionStorage` became null where the newer record was expected); GREEN passed after the key-scoped clear. Mutation with the key comparison removed reproduced the same failure. Restored implementation passes.
- Rechecked FR-007/FR-011 mappings and traceability. No open behavioral ambiguity or copy question.

**Findings:** 0 open CRITICAL, 0 open HIGH.

## Round 29 - T015 FR cross-reference (2026-11-12)

**Analysis date:** 2026-11-12T08:55:06Z, after the T015 task and traceability tags were aligned.
**Inputs:** `spec.md`, `plan.md`, `tasks.md`, `traceability.md`, S50-R23/S50-R24, T015 final-head tests.
**Scope:** Cross-reference consistency only. T015's delayed refusal/recovery-state clauses span FR-007 and FR-011; task and traceability tags now name both. No behavior, copy, or scope changed.

- T015 tests cover delayed definite refusal preserving a newer tab recovery record, same-key idempotency, and resolution flows. Evidence is recorded with the implementation and test commit.
- FR-007 and FR-011 map to T015 in task and traceability records; no stale unchecked status for T015.
- S50-R23 is the independent architect review; remaining T007 PR-gate checks are still pending and T007 remains unticked.

**Findings:** 0 open CRITICAL, 0 open HIGH. No open ambiguities.

## Round 30 - T015 trace evidence update (2026-11-12)

**Analysis date:** 2026-11-12T08:55:47Z, after the T015 traceability evidence and FR tags were updated.
**Inputs:** `spec.md`, `plan.md`, `tasks.md`, `traceability.md`, S50-R23/S50-R24, final-head test results.
**Scope:** Trace evidence precision only; no requirement, behavior, copy, or scope changed.

- T015's FR-007, FR-011 tags agree between task and traceability rows. Traceability names the delayed-response test and fix commit 9bea24d9; the Stack D suites passed after the fix.
- Analyze confirms T015 clauses are verified and ticked. T007 remains unticked until the required PR gates are completed.
- S50-R23 is cited as the independent architect review; no open ambiguity remains.

**Findings:** 0 open CRITICAL, 0 open HIGH.

## Round 31 — S50-R24 findings revalidation (2026-11-12)

**Analysis date:** 2026-11-12T10:06:45Z, after the current spec/plan cross-reference corrections and before implementation acceptance.
**Inputs:** `spec.md`, `plan.md`, `tasks.md`, `traceability.md`, S50-R23/S50-R24, current implementation findings.
**Scope:** Review-driven revalidation. No requirement or PO decision is encoded by this analysis. The prior Round 30 status is historical; this section is current.

- The stale Principle I deviation, spec-only authorization claim, and no-migration claim in `plan.md` are corrected against constitution 1.13.0, S47-PO-14, S47-PO-13 and S49-PO-7.
- FR-007 task coverage includes T015; S50-R23 is the independent architect review for T007.
- Three product questions are escalated in the run report as PDN-01..03: pagination beyond the effective 1,000-row service cap, author display-name source, and reachable retry behavior after discarding an unknown-result edit. No defaults or copy are inferred.
- Technical gaps in this review batch are within already approved scope. The product-dependent portions above remain blocked pending PO direction.

**Findings:** 0 open CRITICAL, 0 open HIGH. 3 PO decisions remain open; T007 remains unticked until decision-dependent coverage and final gates are resolved.

## Round 32 — 2026-11-12 (after S50-PO-6 amendment)

**Analysis date:** 2026-11-12T12:32Z (round 32; after the S50-PO-6 decision register, FR-001/FR-002 amendment, plan.md and tasks.md T017–T019 edits)
**Scope:** Revalidation of the new decisions and contracts only; no code or SQL changed.
**Findings:** 0 open CRITICAL; 0 open HIGH. Existing approved behavior decisions are explicit: pagination beyond 1,000; author label sourced from existing staff profile; unknown-result edit Discard closes editor with Retry elsewhere in the tab. Existing Retry key can be reused unchanged.
**PO-decision gate:** OPEN for CN-MCQ-26–29. This does not represent a CRITICAL/HIGH technical finding; it blocks only dependent new/changed copy and author-label implementation until PO selection. `staff_profiles` schema has no display/name field, so the selected source's exact label semantics remain unanswered. No new string is in runtime bundles. No implementation started in this round.
**Spec Kit entry result for implementation:** FAIL for T017/T018 pending the open PO decisions; independent work may resume after PO answers and Analyze is rerun. T019's copy can reuse the existing approved key, but no T019 implementation was started in this round.

## Round 33 - S51-PO-1 implementation revalidation (2026-11-12)

**Analysis date:** 2026-11-12T13:29:38Z. After the S51 decision register, FR-001/FR-002, SC-009/SC-010, copy-table, plan.md and tasks.md updates.
**Inputs:** S51-PO-1 exact source/hash; approved copy source/hash; S50-PO-6 behavior decisions with S50-R32 mapping; schema/RLS audit for staff profile/auth metadata; current route/service/UI plan.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Ambiguity status:** No open ambiguities remain for T017-T019. CN-MCQ-30 was resolved by S51-PO-3: future staff display-name modeling belongs to separate feature 021-staff-display-names; F20 keeps the approved unavailable-author fallback until that feature ships.
**Security/design:** No migration or user-metadata name read is authorized. Load-more uses bounded keyset pagination under existing session and RLS boundaries. New UI copy is limited to byte-approved CN-MCQ-26/28 strings; 27A remains unchanged. Existing Design System tokens/components only.

## Round 34 - T017-T019 final evidence review (2026-11-12)

**Analysis date:** 2026-11-12T13:57:47Z. After final task state and traceability updates.
**Scope:** T017-T019 implementation and verification; S51-PO-1 copy/behavior resolution and S50-PO-6 behavior mapping.
**Independent review context:** Architect S50-R23 is recorded as the independent review context; final PR review remains pending.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Ambiguity status:** No open ambiguity within T017-T019. CN-MCQ-30 is resolved by S51-PO-3; future staff display-name modeling belongs to separate feature 021-staff-display-names. F20 uses the approved unavailable-author fallback and adds no schema.

## Round 35 - post-review spec consistency correction (2026-11-12)

**Analysis date:** 2026-11-12T14:07:43Z. After correcting the S50-PO-6 author-label acceptance scenario to match S51-PO-1 29B, updating current decision status, and clarifying the copy-table label.
**Cross-reference sweep:** T017-T019, FR-001/002/007/008/009, SC-005/009/010, and CN-MCQ-26..30 align across spec, plan, tasks and traceability. Historical S50/S51 analysis entries remain dated snapshots; current status is recorded in this round.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Ambiguity status:** No ambiguity remains in T017-T019. CN-MCQ-30 is resolved by S51-PO-3 for separate feature 021-staff-display-names; current author fallback behavior remains unchanged in F20.

## Round 36 - final requirement consistency (2026-11-12)

**Analysis date:** 2026-11-12T14:13:47Z. After the author-source wording was aligned in FR-002 and the S50 plan status was normalized to reflect S51-PO-1.
**Cross-reference sweep:** FR-002, SC-010, Story 3 author scenario, S51-PO-1 decision register, T018 and CN-MCQ-30 is resolved and the requirements consistently require an authorized trustworthy source or the approved unavailable-author fallback.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Ambiguity status:** No in-scope ambiguity remains. CN-MCQ-30 is resolved by S51-PO-3; future display-name modeling is assigned to 021-staff-display-names and the F20 fallback is implementable.

## Round 37 - S51-R14 CodeRabbit fix-batch analysis (2026-11-12)

**Analysis date:** 2026-11-12T16:00:19Z. After the S51-PO-1 FR/SC and plan/task reconciliation and the current review-fix implementation plan.
**Inputs:** S51-R14; review 5876694890 (all inline and body findings); current FR-001/002/007/008/009, SC-005/009/010, plan and T017-T019; current SQL lock ordering and actor/session recovery behavior.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Cross-reference sweep:** T017-T019 remain tagged to FR-001/008, FR-002/008, and FR-007/009 respectively. Pagination stays ordered and bounded; author label uses the approved unavailable fallback; unknown edit retry remains actor/tab scoped with unchanged approved Retry copy. T005 behavior-test coverage remains applicable. No spec or user-visible copy is introduced by this fix batch.
**Authorization and data integrity:** Update/delete denial remains generic until workspace and author/platform-owner access are proven. Update must check authorization before row-lock acquisition and recheck after the lock; delete checks platform-owner status before lock and checks scope after it. Existing SECURITY DEFINER, empty search path, ownership, grants, and revokes remain required. Create-key inserts remain content-free and tied to the exact note scope/body fingerprint.
**Failure and retry states:** Sign-out failure preserves session-local note recovery; successful sign-out clears it only after the server action succeeds. Actor changes remount the panel. A deleted create outcome clears its unresolved key before exposing a fresh editor; discard closes the create editor and the approved existing create action reopens it. Retry remains reachable for an unknown edit after closing its editor. Server errors remain mapped to approved generic copy.
**Ambiguity status:** No new in-scope ambiguity found. CN-MCQ-30 is resolved by S51-PO-3; future display-name modeling is assigned to 021-staff-display-names, and the F20 fallback requires no schema change.
**Verification:** Implementation and integration test evidence is recorded below in the report and will be attached to traceability after the final fix-batch commit. The baseline full-suite failure-ID delta remains inconclusive because the one authorized main baseline run lacked local signup provisioning and its exact failure IDs were not retained; no unrelated-failure claim is made.

## Round 38 - S51-PO-3 decision closure (2026-11-12)

**Analysis date:** 2026-11-12T20:07:43Z, after the S51-PO-3 decision was recorded and CN-MCQ-30 references were reconciled in spec.md, plan.md, and tasks.md.
**Decision evidence:** S51-PO-3 verbatim `#90 question 30: A`; source SHA-256 `f6390b7ed9c0a3a9aadcef7282c5fa2bdfb645979dfcb43e3f1adcde0b15acf3`.
**Mapping:** CN-MCQ-30 is resolved. Future staff display-name data-model work belongs to separate feature 021-staff-display-names. F20 retains the approved unavailable-author fallback until 021 ships; no migration or behavior change is in scope here.
**Cross-reference sweep:** spec.md, plan.md, tasks.md and the current analysis all identify CN-MCQ-30 as resolved and the 021 follow-up consistently. Existing tests and implementation are unchanged.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Ambiguity status:** No open ambiguities remain for the current F20 scope.

## Round 39 - S52-R17 fix-batch reanalysis (2026-11-13)

**Analysis date:** 2026-11-13T00:34:36Z, after the T013 row 26 byte-copy correction and S52-R17 implementation/test changes.
**Inputs:** S52-R17; review 5883729698; FR-001/002/007/009 and T013/T015; current page refresh, editor-generation and idempotency-key boundaries.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Ambiguity status:** No new in-scope ambiguity. CN-MCQ-30 remains answered by S51-PO-3; display-name modeling remains a separate 021 feature. No new user-visible copy is introduced.
**Cross-reference and copy:** T013 row 26 Arabic cell is copied from spec.md row 26 and verified byte-for-byte (41 UTF-8 bytes; SHA-256 160d2eff2f546de00d8fa7150f5bfb65d07fc6770182c157bbda9664e059dca2). S52-R17 findings map to existing FR-001/007/009 requirements and tests; no task scope change.

## Round 40 - S53-R2 pagination and navigation fix-batch analysis (2026-11-13)

**Analysis date:** 2026-11-13T02:24:24Z, after FR-001, SC-009, plan.md and T017 were amended for concurrent list mutations and cursor ownership.
**Inputs:** S53-R2; Greptile review 5885002200; existing FR-007 exit protection; updated FR-001/SC-009, plan, T017 and route/UI contracts.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Cross-reference sweep:** FR-001/FR-008 and SC-009 map to T017; acceptance coverage now includes insertion/deletion between page requests and excludes editor-only retained snapshots from the keyset cursor. FR-007 already covers navigating away from an unsaved editor and approved Stay/Discard copy, so no new copy or behavior decision is required.
**Ambiguity status:** No open in-scope ambiguity. The existing approved exit warning covers in-app navigation; list ordering uses immutable server-created `created_at` plus unique `id`, and the cursor remains the last row in the prior server page.

## Round 41 - S53-R2 post-format cross-reference reanalysis (2026-11-13)

**Analysis date:** 2026-11-13T02:38:27Z, after the final formatting pass over spec.md, plan.md, and tasks.md.
**Inputs:** S53-R2; Greptile 5885002200; FR-001/FR-007/FR-008; SC-009; Story 1 pagination and Story 2/3 exit scenarios; plan, T017 and traceability links.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Cross-reference sweep:** FR-001/FR-008 → SC-009 → T017 is consistent in spec, plan and tasks. Existing FR-007 and Story 2/3 GWT scenarios cover navigation-away exit warning with resolved approved copy; no copy amendment. Decision register contains no open issue for this fix batch. Traceability will receive final current-head test evidence before T017 is re-ticked.
**Ambiguity status:** No open ambiguity in the amended pagination/exit behavior.

## Round 42 - S53-R2 Stack D plan-evidence cross-reference (2026-11-13)

**Analysis date:** 2026-11-13T02:40:04Z, after T017 and plan.md were updated to record the evidence-gated list-order index.
**Inputs:** Stack D `EXPLAIN (ANALYZE, BUFFERS)` on 20,012 realistic matching rows; S53-R2; FR-001/FR-008, SC-009, T017 and the new forward migration.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Cross-reference sweep:** The server-page keyset cursor and mutation guarantees are consistent across FR-001, SC-009, GWT scenario, plan.md and T017. The index condition is tied directly to observed sequential scan and explicit `(created_at DESC, id DESC)` sort evidence; migration remains forward-only and does not alter any applied migration.
**Ambiguity status:** No open ambiguity; no PO-decision or new copy is required.

## Round 43 - S53-R2 in-app navigation task traceability (2026-11-13)

**Analysis date:** 2026-11-13T02:41:19Z, after T005 was reopened for same-origin in-app navigation and T017 was expanded for the evidence-gated index.
**Inputs:** S53-R2; Greptile 5885002200; existing FR-007 GWT exit protection; FR-001/FR-008/SC-009 keyset behavior; tasks and plan.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Cross-reference sweep:** T005 covers the FR-007 warning on in-app navigation and preserves modified/external/download/new-tab handling; T017 covers FR-001/FR-008/SC-009 and evidence-based indexing. Both remain unticked until final-head focused tests (including Stack D UI verification) pass.
**Ambiguity status:** Existing approved Stay/Discard copy and navigation behavior apply; no PO decision or new string is needed.

## Round 44 - S53-R2 migration-context reconciliation (2026-11-13)

**Analysis date:** 2026-11-13T02:46:33Z, after plan.md replaced the stale “migration described only” statement with the evidence-gated forward-index decision.
**Inputs:** Stack D 20,012-row list EXPLAIN showing sequential scan and explicit sort; S53-R2; migration `20261113023322_client_notes_list_order_index.sql`; FR-001/FR-008/SC-009/T017.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Cross-reference sweep:** Plan, T017 and the new forward migration now agree that only an index matching `(workspace_id, client_id, created_at DESC, id DESC)` is authorized by the observed plan. No applied migration, new behavior, PO decision, or copy changed.
**Ambiguity status:** No open ambiguity.

## Round 45 - S53-R2 final test evidence and task tick (2026-11-13)

**Analysis date:** 2026-11-13T05:08:00Z, after T005/T017 were ticked and traceability.md recorded their evidence.
**Inputs:** implementation commit b53aed6f; focused UI/service unit tests, full unit suite, Stack D Client Notes integration, route e2e/axe matrix, Stack D query plan.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Cross-reference sweep:** T005 maps FR-001/FR-007 and existing approved warning copy; T017 maps FR-001/FR-008/SC-009 and the stable keyset cursor plus evidence-gated index. Traceability rows cite asserting tests, commit and final verification evidence. Broader integration failures are recorded separately and are outside this Client Notes scope.
**Ambiguity status:** No open in-scope ambiguity; no new user-visible copy or PO decision was introduced.

## Round 46 - S53-R2 task status reconciliation (2026-11-13)

**Analysis date:** 2026-11-13T03:25:04Z, after the task summary was aligned with the completed T005/T017 checkboxes and traceability evidence.
**Inputs:** S53-R2; implementation commit b53aed6f; traceability rows for FR-001/FR-007/FR-008/SC-009 and tasks T005/T017.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Cross-reference sweep:** The tasks.md summary now identifies T005/T017 as complete and T007/PR gates as remaining; detailed task rows and traceability agree. No FR, SC, task tag, copy, behavior or product decision changed.
**Ambiguity status:** No open in-scope ambiguity.

## Round 47 - S53-R20 loaded-page edit retention and NUL copy classification (2026-11-13)

**Analysis date:** 2026-11-13T05:06:32Z, after the final spec, plan, and task edits; no requirement text changed in this batch.
**Inputs:** S53-R20; Greptile review PRR_kwDOVYgYQ88AAAABXtmUfA; existing FR-001/FR-002, SC-009, T005/T013; approved clientNotes.saveError and clientNotes.tooLongError bundle entries.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Cross-reference sweep:** FR-001's existing stable ordering and server-page cursor remain unchanged; the saved loaded-page note is merged by ID into its prior position and the refresh cursor stays tied to the refreshed server page. FR-002 already rejects NUL and uses the approved generic save-error state; create and update now share that classification while length guidance remains limited to real length violations. T005/T013 tests and traceability rows cover the behavior. No spec/plan/task requirement, copy, schema, or product decision changed.
**Ambiguity status:** No open in-scope ambiguity.

## Round 49 - S53-R23 unknown-edit exit guard, deletion/page race, and register reconciliation (2026-11-13)

**Analysis date:** 2026-11-13T06:35:06.358Z. After the FR-001/FR-004, SC-001/SC-009, Story 1 pagination scenario, T005/T017 and traceability updates for S53-R23.

**Inputs:** S53-R23; CodeRabbit review PRR_kwDOVYgYQ88AAAABXuI_wQ; S53-R2 pagination edits; constitution 1.13.0 and S47-PO-14; T005/T017; current ClientNotes state transitions and targeted UI regressions.

**Severity:** 0 open CRITICAL, 0 open HIGH. No open ambiguity remains in this fix batch.

**Findings and disposition:** (1) pendingEdits holds unknown-result edit bodies after Discard closes the active editor. It is now part of hasUnsavedChanges, and the existing approved unknown-result warning remains selected for in-app navigation and beforeunload; no copy changed. (2) A successful delete removes the matching row from the current page scope loaded extra rows while preserving the server cursor. A scope-local deleted-ID set filters any already-running page response so it cannot resurrect that row; new scope loads discard the prior scope set. (3) SC-009 newer-row wording was S53-R2 implementation wording introduced in b53aed6f, not a PO decision; it now promises complete traversal only for the original set surviving rows, with later inserts appearing on refresh or a new first-page load. Deletion retains stable ordering/cursor and cannot restore a deleted row from a late response. FR-001, SC-009, GWT, T017 and traceability align. (4) CN-MCQ-25 and FR-004 now cite the already-merged constitution 1.13.0 Principle I amendment, S47-PO-14 and PR #82 (de7df3b7); no new policy wording was added.

**Test-first evidence:** the two new tests were RED on the entry code, then GREEN in the focused Client Notes UI run (63/63). Mutation A removed pendingEdits from the guard and the navigation/beforeunload regression failed. Mutation B removed deleted-ID filtering and the late response reintroduced the deleted row, failing the delete regression.

**Cross-reference sweep:** FR-001/FR-008/SC-009 -> T017; FR-007 and exit warning/navigation behavior -> T005. Task tags unchanged; approved warning strings unchanged. CN-MCQ-25 and FR-004/SC-001 agree with plan.md:72 and constitution 1.13.0. Traceability lists both new asserting test names. No migration, schema change, or new UI string.

## Round 50 - Final cross-reference and task wording revalidation (2026-11-13)

**Analysis date:** 2026-11-13T06:36:50.338Z, after the final FR/SC/GWT, T005/T017 and decision-register wording edits for S53-R23.

**Severity:** 0 open CRITICAL, 0 open HIGH.

**Cross-reference sweep:** FR-001/FR-008/SC-009 -> T017; FR-007 exit protection -> T005. T005 records that unknown-result edit Retry remains protected by the existing approved warning; T017 records original-set traversal, later-insert refresh behavior, stable cursor and deleted-row filtering. CN-MCQ-25, FR-004 and SC-001 point to constitution 1.13.0 / S47-PO-14 and the plan.md:72 reconciliation. No stale open status or new product decision. Both new tests map to those existing tasks and the tested implementation.

## Round 51 - S53-R41 warning target and deleted recovery revalidation (2026-11-13)

**Analysis date:** 2026-11-13T10:56:07Z, after the S53-R41 source changes and after confirming no additional spec, plan, or task requirement edits were needed.

**Inputs:** S53-R41; CodeRabbit review 5889306205; FR-007/T019; ClientNotes state × event table and dialog/async interleaving table; current unit tests.

**Findings:** 0 open CRITICAL; 0 open HIGH. No open in-scope ambiguity.

**Review:** Discard now acts only on the captured editor/draft identity and generation. If the captured editor has already resolved, the warning closes without clearing another draft or replaying stale navigation. Successful deletion clears only that note's retained pending edit. Save/delete overlap is serialized per note and rendered controls reflect pending work. Existing approved copy is reused; no behavior or copy requiring PO input was added.

**Coverage and traceability:** T019 remains tagged FR-007/FR-009/SC-005 and is already complete. `traceability.md` maps the S53-R41 state transitions to asserting unit tests and implementation commit `1af09730`. The expanded state table covers delete cleanup and warning/async interleavings. No FR, SC, GWT, plan requirement, task tag, permission, data-retention rule, schema, or product decision changed.

**Ambiguity status:** No open ambiguity; no PO decision or new user-visible string is required.

## Round 52 - S53-R45 recovery reducer and lifecycle fencing (2026-11-13)

**Analysis date:** 2026-11-13T14:15:41Z, after the S53-R45 plan and task status changes.

**Inputs:** S53-R45; CodeRabbit review 5890217767; FR-001/FR-007/FR-008; T020; framework-free recovery reducer; seeded event-sequence test; component regression tests; Stack D Playwright/axe run.

**Findings:** 0 open CRITICAL; 0 open HIGH. No open in-scope ambiguity.

**Review:** Session/mount generations prevent asynchronous create, update/retry, delete, and load-more continuations from writing recovery or state after sign-out/unmount. Request sequence ownership is cleared on account change and unmount. Complete refreshes prune absent completed-edit snapshots while active editor snapshots remain separate. Pending-only navigation records a captured Discard target. The existing generic save/permission copy, role matrix, data-retention rules, and schema remain unchanged; no migration or dependency was added.

**Coverage and traceability:** T020 is tagged FR-001/FR-007/FR-008 and is complete after implementation commit `b84c213eed7a4a15f0bde0440b244eef91d2a635` passed the focused 78-test Client Notes suite, including 1,000 seeded × 48 events, the Client Notes E2E/axe suite, format checks, typecheck, ESLint, and size. `traceability.md` records the asserting test names and mutation evidence.

**Cross-reference sweep:** FR-001/SC-009 and refresh GWT remain consistent with cursor ownership and complete/incomplete refresh behavior; FR-007 covers pending exit protection and session state; FR-008 remains aligned with pagination. T020's tags match these FRs. No permission, copy, retention, schema, migration, or product-decision artifact changed. No stale pending/absent status remains for T020.

**Ambiguity status:** No open ambiguity; no PO decision is required.

## Round 53 - S63 docs-only evidence refresh (2026-11-17; date update only)

**Analysis date:** 2026-11-17, after the T001 tick and T007 status-note update in `tasks.md` plus the T001 traceability row.
**Scope:** Task-status/traceability evidence refresh only. T001 ticked with Evidence (S63) citing the spec-only artifacts and S40-PO-12 resolutions; T007 records Status (S63) not-done. No requirement text changed; refresh evidence only, no requirement text changed.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Ambiguity status:** No open ambiguity; no PO decision is required.

## Round 54 - S64 docs-only gate record (2026-11-18; date update only)

**Analysis date:** 2026-11-18, after appending the T007 implementation-head gate execution record to `traceability.md` and the T007 Status (S64) note to `tasks.md`.
**Scope:** Task-status/traceability evidence refresh only. No FR, SC, acceptance, plan-design, copy, permission, retention, schema, or product-decision text changed; this lane made no code, migration, test, or hosted change.
**Findings:** 0 open CRITICAL; 0 open HIGH.
**Ambiguity status:** No open ambiguity; no PO decision is required. (The 004 README-gate sentence wording was decided by S64-PO-4: evidence recorded in `specs/004-auth/tasks.md:194` and `specs/004-auth/checklists/analyze.md:14`; it is not a 020 ambiguity and no longer pending.)

## 2026-12-28 Analyze: design system v5 and the Platform Owner redesign

Compared this change with its base commit, line by line, for `spec.md`, `plan.md`, `tasks.md` and the traceability file.

- **Changed:** Only the design note. No FR, SC or task changed.
- **Result:** Consistent. CRITICAL 0, HIGH 0, MEDIUM 0, LOW 0.
