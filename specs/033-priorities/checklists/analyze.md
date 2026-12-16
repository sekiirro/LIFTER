## S96 final-tree consistency revalidation (2026-12-16)

Rechecked current feature-local FR/SC/task references and Analyze freshness after the final-tree documentation updates. No additional product scope or decision was introduced.

# Analyze: Unified Priorities — 2026-12-07 (re-run after S93 backend amendment)

**Result: PASS — 0 open CRITICAL/HIGH findings.** Requirement changes for S93-PO-5/PO-6 and P08W-01/02/03/14 are incorporated before this implementation slice.

## Entry and traceability

- [x] Numbered FR-001..FR-010, measurable SC-001..SC-007, Given/When/Then scenarios are present.
- [x] Clarifications cite S93-PO-4/5/6 and AR-033-01. PO decisions PD-01..05 remain closed; AR-033-01 is an architect technical ruling listed for PO review, not a product decision.
- [x] Tasks T001–T009 retain stable IDs and FR tags; T006–T009 cover mark-all, exact total/unread counts, authorized payment href, and closed typed stage keys.
- [x] Spec 011 directory contract records `urgencySourceAssignmentId` and nullable `urgencySourceSubmissionId` as additive fields.
- [x] Plan and `contracts.md` cover the additive RPC/count contract, forward-only migration, exact source identity, payment destination lineage, documented F15 stage keys, existing behavior parity, and authorization constraints.
- [x] No open CRITICAL/HIGH findings. Implementation tests/gates remain NOT RUN; no task may be checked complete without passing evidence.

## Findings and disposition

- **Closed — PD-01..PD-05:** per S93-PO-6, lifecycle, read-state, no-dismiss, audience and one-item/activity rules are settled.
- **Closed — PD-033-01 technical blocker by AR-033-01:** extend the authorized WO directory urgency projection to emit the selected fact's assignment ID and nullable submission ID. Associate F15 stages only by exact identity, never by client/text/time.
- **Behavior-preservation constraint:** carry forward the existing directory function definition in a new migration; change no authorization, filtering, lifecycle predicates, ordering, or existing result fields. Prove existing-output parity against Cairo and s91-empty.
- **Security:** keep the existing `coaching_work` authorization wall and source predicates; no workspace queue/history access for WO. Any mutation/read source denial remains an error, not empty data.
- **No product ambiguity is reopened.** If implementation reveals that the exact IDs cannot safely identify the corresponding F15 stage using existing data, stop that portion and raise a new PO-DECISION-NEEDED rather than add a fallback key.

## Amendment findings and disposition

- **Closed — P08W-01 / FR-011:** canonical workspace-wide mark-all is explicitly authorized for the WO caller, idempotent and count-returning; mutation is bound to existing feed eligibility and authorization.
- **Closed — P08W-02 / FR-012:** exact full-set open total and unread counts are part of the reader contract and independent of page/cursor.
- **Closed — P08W-03 / FR-013:** payment destination and required workspace/client query values are defined from authorized source lineage.
- **Closed — P08W-14 / FR-014:** six existing database-constrained F15 keys are an explicit closed localization contract; unknown keys cannot be displayed raw.
- No new product choice is needed: these are backend corrections to behavior already identified in the P08W findings and S93-PO-5/6 scope. T006–T009 have required RED→GREEN integration and mutation tests.

## Gate decision

Analyze PASS for the amended spec/plan/contracts/tasks. Implementation may proceed within T006–T009, subject to RED→GREEN tests, auth-predicate mutation evidence, Stack C identity and parity, plus exact-head gates. Dated 2026-12-07.
