# Product decision register - P7 Workforce Management

All listed decisions are ANSWERED. S70-PO-16 decisions are not reopened. The original identifiers remain for traceability; no affected FR is PENDING-PO.

## P7-MCQ-01 - Closed-month correction rule - ANSWERED

**Verbatim S70-PO-18 answer #1**: "Carry to current month" - the closed month never changes; a correction/refund reversal belonging to a finalized month is booked in the current open month, linked back to the original month.

**Applied to**: FR-014/FR-021, period fence and late source handling. Closed snapshots and Sales totals remain immutable. A late correction uses the current open month with an original-month link.

## P7-MCQ-02 - Basic Salary - ANSWERED

**Verbatim S70-PO-18 answer #2**: "1 monthly salary/person (Recommended)" - one monthly Basic Salary per employee, in a PO-picked currency from that market's currencies (Egypt: EGP; International: EGP/USD/SAR); points reports stay separate per workspace.

**Applied to**: FR-008/FR-028 and compensation/payroll model/API. S70-R95 specifies that the platform PO owns the person-level entitlement across the employee's workspaces and staff self-read is per person.

## SOL-08 - Initial point month - ANSWERED

**Verbatim S70-PO-18 answer #3**: "Month it happened (Recommended)" - each item counts in the month (Africa/Cairo) its trigger happened: Sales +1 when approved and first payment confirmed; Trainer +1 when client activates; check-in penalty when the 24h deadline passes; plan penalty when the plan deadline passes.

**Applied to**: FR-001/002/003/010/022. Store trigger/effective time separately from recorded time.

## SOL-09 - Salary ownership across workspaces - ANSWERED

**Verbatim S70-PO-18 answer #2**: "1 monthly salary/person (Recommended)" - one monthly Basic Salary per employee, in a PO-picked currency from that market's currencies (Egypt: EGP; International: EGP/USD/SAR); points reports stay separate per workspace.

**S70-R95 detail**: the PO of the employee's workspaces is the platform PO role; own-compensation reads are per person, not per workspace; there is no duplicate workspace salary entitlement.

## SOL-20 - Copy approval sequence - ANSWERED

**Verbatim S70-PO-18 answer #4**: "Per screen batch (Recommended)" - before each UI slice, PO approves its drafted AR/EN texts; back-end work continues meanwhile.

**Applied to**: FR-029, copy inventory and every UI task dependency. No unapproved copy is treated as approved or shipped.

## P7-MCQ-03 - Strike source and attribution - ANSWERED

**Verbatim S70-PO-20**: "Late plan deliveries (Recommended)". Each client whose initial workout/nutrition plan is delivered after the persisted F15 D-03 deadline is one strike event for the Trainer responsible at that instant. Count strikes automatically over a rolling 90 days; show 3/6/9 to the PO for review only, never automatic discipline. Strike records remain separate from P7 point penalties; the PO corrects strikes separately.

**S70-R109**: This answer changes FR-016, FR-026 and T033; reuse the persisted D-03 deadline and never recompute it.

**Applied to**: FR-016/FR-026, the strike event and correction entities, PO-only RPC contract, and T033.

## Decision status

- Open product MCQs: 0.

## P7-MCQ-04 - PO strike correction semantics - RESOLVED BY S70-R110

S70-R110 rules that PO-only append-only corrections may void a strike, reinstate the latest void, or reattribute it to a Trainer in the same workspace who held access at breach time. The latest correction determines effective state; reason is required and audit contains an opaque reference only.

## P7-MCQ-05 - Rolling 90-day count clock - RESOLVED BY S70-R110

The strike instant is when the persisted F15 D-03 deadline passes without a successful initial plan pair, even if no later delivery occurs. A later delivery does not move the strike instant or create another strike. Count `breach_at > now() - interval '90 days' AND breach_at <= now()` using `timestamptz`; Cairo is display-only.

- PENDING-PO requirements: none.
- Remaining governance dependency: Constitution C1/C2 are resolved by the pending separate Constitution 1.20.0 amendment PR in lane s70-gemini-const120; this is not a product question.

## S73-PO-6 - Follow-up dispute decisions - RESOLVED (2026-11-28)

PO source: `C:/Users/NEW LAP/.lifter/runs/s73-po/s73-po-6.verbatim.txt` ("all recommended"); PDN-01..PDN-08 in `C:/Users/NEW LAP/.lifter/runs/s73-hungerg-dispute/report.md` lines 115-169; Recommended option taken verbatim for each.

- **PDN-01** (who may enter/resolve follow-up `Disputed`): RESOLVED by S73-PO-6 — PO-only review marker; PO enters and resolves, Trainers/Sales read-only.
- **PDN-02** (dispute scope): RESOLVED by S73-PO-6 — follow-up accuracy and its -0.5 event only.
- **PDN-03** (transition graph): RESOLVED by S73-PO-6 — `Late`/`Followed Up` -> `Disputed` -> resolved; resolved display derives from immutable history.
- **PDN-04** (the -0.5 while/after dispute): RESOLVED by S73-PO-6 — original -0.5 stays posted and immutable; any financial change is a separate PO append-only correction.
- **PDN-05** (resolution outcomes): RESOLVED by S73-PO-6 — PO chooses `valid`, `falseFollowUp` or `additionalPenalty`, each mapped to an explicit ledger action.
- **PDN-06** (PO report dispute as separate case): RESOLVED by S73-PO-6 — no separate case; "dispute" uses the existing append-only correction/reattribution path.
- **PDN-07** (reason/evidence): RESOLVED by S73-PO-8 — required controlled reason code, no client PII in retained dispute data. Code list and EN/AR labels approved; see `specs/027-workforce-management/copy-approved-cb02-cb04-cb05.md` section "S73-PO-8 — follow-up dispute reason codes".
- **PDN-08** (cardinality/reopen/purge clock): RESOLVED by S73-PO-6 — one active dispute per follow-up; resolution is final; resolution restarts the 30-day clock.

Applied to: FR-004, FR-006, FR-018, FR-020, FR-029; follow-up dispute record entity; T036-T038.

## S74-PO-1 - Follow-up dispute outcome ledger mapping (PDN-09) - RESOLVED (2026-11-28)

PO source: `C:/Users/NEW LAP/.lifter/runs/s74-po/s74-po-1.verbatim.txt` ("* PDN-09: A — additional penalty amount manually entered by PO per dispute"; cited as S74-PO-1).

- **PDN-09** (outcome-to-ledger action mapping): RESOLVED by S74-PO-1 Option A:
  - `valid`: +0.5 reversal of the follow-up penalty, recorded as an append-only ledger entry.
  - `falseFollowUp`: the -0.5 penalty stands (penalty unchanged).
  - `additionalPenalty`: an extra deduction whose amount the PO enters manually per dispute (no fixed amount), recorded as an append-only ledger entry.
    All as append-only ledger entries.

Applied to: FR-004, FR-006, FR-018, FR-020; follow-up dispute record entity; T036-T037.

## S74-PO-4 - Follow-up additional penalty amount (PDN-10) - RESOLVED (2026-11-28)

PO source: `C:/Users/NEW LAP/.lifter/runs/s74-po/s74-po-4.verbatim.txt` ("PDN-10 A"; architect mapping S74-R55).

- **PDN-10** (additionalPenalty amount): RESOLVED by S74-PO-4 Option A. The PO enters a positive amount per dispute with exactly 2 decimal places, maximum 99,999,999.99, using the same validation as T013 manual deductions in `supabase/migrations/20261227030000_p7_manual_point_adjustments.sql`; it is stored as an append-only negative ledger entry.

Applied to: FR-004, FR-006, FR-018, FR-020; T036.

## Decision status (updated 2026-11-28)

- Open product MCQs: 0.
- PENDING-PO requirements: none. PDN-07 reason-code code list and EN/AR labels approved under S73-PO-8; PDN-09 outcome-to-ledger action mapping resolved under S74-PO-1; PDN-10 additionalPenalty amount resolved under S74-PO-4; T036-01 resolved under S76-PO-3; CB02-LEDGER-01 resolved under S76-PO-4.

## S76-PO-3 - T036-01 (follow-up dispute precondition) - RESOLVED (2026-11-28)

PO source: `C:/Users/NEW LAP/.lifter/runs/s76-po/s76-po-3.verbatim.txt` ("T036-01 : C"; cited verbatim, never rewritten).

- **T036-01** (dispute of a Followed Up with no -0.5 entry): RESOLVED by option C. A follow-up dispute may be opened only when its -0.5 `checkin_delay` ledger entry exists; otherwise the request is refused with no change. A `valid` resolution always appends the +0.5 reversal.

Applied to: FR-004, FR-006, T036, T037; ledger entry point in the PO workforce report.

## S76-PO-4 - CB02-LEDGER-01 (ledger dispute task ownership) - RESOLVED (2026-11-28)

PO source: `C:/Users/NEW LAP/.lifter/runs/s76-po/s76-po-4.verbatim.txt` ("T037 : A"; architect mapping S76-R40, recorded in `C:/Users/NEW LAP/.lifter/runs/s76-rulings.md`). The question text (CB02-LEDGER-01) was whether the five approved CB-02 keys `workforce.report.dispute.{action,hint,reason,status,success}` had no owning task; option A adds them to T037.

- **CB02-LEDGER-01**: RESOLVED by option A. T037 owns the PO workforce-report ledger dispute entry point: the PO opens a dispute from the -0.5 check-in-delay ledger row using those five approved CB-02 keys and resolves it with the existing CB-05 resolution keys. The five keys are approved strings in `specs/027-workforce-management/copy-approved-cb02-cb04-cb05.md`; no new copy or role is created.

Applied to: FR-004, FR-006, FR-029, T037, copy-table.md.

## S93 BE-16 — PO-DECISION-NEEDED

### MCQ BE16-PD-01 — `/team` period default

Which period should `/team` request when the user has not selected explicit bounds?

- A. Current Cairo calendar month (**recommended**): aligns the displayed period to the workspace's operating calendar.
- B. Trailing 30 days: continuously moving window.
- C. All time: cumulative history.

Impact: BE-16 exposes an explicit start/end aggregate read. Until this is answered, the reader accepts explicit bounds only and the existing page default remains unchanged.

### MCQ BE16-PD-02 — late follow-up label

Approve exact visible label for the new late-follow-up aggregate (EN and Egyptian AR)?

- A. Proposed EN “Late follow-ups” / AR “متابعات متأخرة” (**recommended for review**).
- B. Provide different exact EN and Egyptian AR strings.

Impact: No new label is rendered until the PO approves exact wording. The RPC and reader keep `late_followups` separate from `late_plans`.

Decision status: MCQ BE16-PD-01 and MCQ BE16-PD-02 are open; no approval is inferred.
