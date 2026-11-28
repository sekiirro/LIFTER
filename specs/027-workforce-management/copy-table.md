# P7 Copy Table - AR (Egyptian Colloquial) / EN

**Authority**: S70-PO-18 answer #4 requires per-screen batches: draft that screen's AR/EN text and obtain PO approval before its UI slice. No Arabic or English UI copy is approved by the records currently supplied, so this inventory intentionally contains no invented strings. Backend work can proceed independently.

**Approval update (S70-PO-19, 2026-11-25)**: P7-CB-01 and P7-CB-03 are APPROVED. Approved strings are recorded verbatim in `specs/027-workforce-management/copy-approved-cb01-cb03.md` (CB-01 table and CB-03 table). Other batches remain unapproved.

**Approval update (S73-PO-1)**: This update only records pre-existing PO approvals; it writes no copy and changes no shipped EN/AR string. PO words, verbatim: `s70-po-21.verbatim.txt` and `s70-po-23.verbatim.txt` — "Approve all (Recommended)"; `s73-po-1.verbatim.txt` — `"CB-02,CB-04,CB-05 :  A"`. Approved draft strings for CB-02 and CB-04 are in `s70-hy4-p7copy2/copy-batches.reviewed.md`; for CB-05 in `s70-hy4-p7copy3/copy-batches.reviewed.md` (external reviewed artifacts; not copied into this repo). 74 PO-approved keys are not yet shipped (28 in CB-02, 0 in CB-04, 46 in CB-05); key lists are in the S73 copy pack and are tracked as a separate follow-up.

**Inventory reconciliation (S76)**: Verified against fresh `origin/main` (`lib/i18n/messages/{en,ar}.ts`). Across 128 distinct PO-approved keys (CB-02 66, CB-04 10, CB-05 71; 19 cross-batch reuses): 113 keys are SHIPPED-EXACT, 0 SHIPPED-DIFFERENT, and 15 MISSING (pending unbuilt UI). The 15 missing keys comprise 5 CB-02 keys for the PO workforce-report ledger dispute UI and 10 CB-05 keys for the Check-ins follow-up dispute resolution UI (T037).

| Batch    | Screen / UI slice                       | Copy inventory required for PO review                                                                              | AR (Egyptian colloquial)                    | EN                                          | Approval state / task                                                                                                                                                                                                                                      |
| -------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P7-CB-01 | Trainer Check-ins                       | Form/follow-up states, fields, action, empty/loading/error/permission states, late warning                         | Approved — S70-PO-19 (2026-11-25)           | Approved — S70-PO-19 (2026-11-25)           | APPROVED (S70-PO-19); approved strings: copy-approved-cb01-cb03.md (CB-01 table). T005 complete; T006 may proceed.                                                                                                                                         |
| P7-CB-02 | PO workforce report                     | Totals, ledger categories, corrections, dispute, strike review, empty/loading/error states                         | Approved — S70-PO-21 (2026-11-25), S73-PO-1 | Approved — S70-PO-21 (2026-11-25), S73-PO-1 | APPROVED (S70-PO-21 "Approve all (Recommended)"; S73-PO-1 `"CB-02,CB-04,CB-05 :  A"`); approved strings: copy-approved-cb02-cb04-cb05.md; 5 approved keys not shipped / pending UI (ledger dispute; owned by T037 per CB02-LEDGER-01 A); T012 before T013. |
| P7-CB-03 | Monthly quality and payroll             | Transformation/feedback entry, salary, monetary input, snapshot review, paid approval, own compensation and errors | Approved — S70-PO-19 (2026-11-25)           | Approved — S70-PO-19 (2026-11-25)           | APPROVED (S70-PO-19); approved strings: copy-approved-cb01-cb03.md (CB-03 table). T018 complete; T019 may proceed.                                                                                                                                         |
| P7-CB-04 | Sales monthly projection                | Own finalized total, post-month-end availability and permitted empty state only                                    | Approved — S70-PO-21 (2026-11-25), S73-PO-1 | Approved — S70-PO-21 (2026-11-25), S73-PO-1 | APPROVED (S70-PO-21 "Approve all (Recommended)"; S73-PO-1 `"CB-02,CB-04,CB-05 :  A"`); approved strings: copy-approved-cb02-cb04-cb05.md; no approved keys missing; T024 before T025.                                                                      |
| P7-CB-05 | Remaining month-close/workforce screens | Screen-specific labels, review states, errors and access-denied states                                             | Approved — S70-PO-23 (2026-11-25), S73-PO-1 | Approved — S70-PO-23 (2026-11-25), S73-PO-1 | APPROVED (S70-PO-23 "Approve all (Recommended)"; S73-PO-1 `"CB-02,CB-04,CB-05 :  A"`); approved strings: copy-approved-cb02-cb04-cb05.md; 10 approved keys not shipped / pending UI (T037 dispute resolution; see below); T034 before each UI slice.       |

Scheduled, Awaiting Client, Client Overdue, Submitted, Pending, Followed Up, Late, Disputed and Approved are requirement/status identifiers, not approved localized UI copy. This table records the approval workflow only. Each approval applies to its screen batch and must not be inferred for another screen.

## Approved copy inventory: shipped vs pending keys (S76 reconciliation)

Verified inventory of all 128 approved keys across CB-02, CB-04, and CB-05:

- **Total distinct approved keys**: 128 (CB-02: 66, CB-04: 10, CB-05: 71, minus 19 cross-batch reuses).
- **SHIPPED-EXACT**: 113 keys (61 CB-02, 10 CB-04, 61 CB-05).
- **SHIPPED-DIFFERENT**: 0 keys.
- **MISSING**: 15 keys (5 CB-02, 0 CB-04, 10 CB-05).

### Pending / missing keys by batch and owning task

#### CB-02 — PO workforce report ledger dispute UI (5 keys)

These 5 approved keys belong to the PO workforce report ledger dispute action and feedback. Per CB02-LEDGER-01 A (PO source `s76-po-4.verbatim.txt`: "T037 : A"; architect mapping S76-R40), they are owned by **T037**, together with the ten CB-05 dispute resolution keys below. T013 implemented the PO report UI without ledger dispute flows; this entry point remains unbuilt UI and the keys remain MISSING until T037 runs. No copy string is changed by this ownership update.

- `workforce.report.dispute.action` ("Dispute this entry" / "اعترض على القيد ده") — Owning task: T037 (PO ledger -0.5 dispute entry point)
- `workforce.report.dispute.hint` ("An open dispute pauses deletion of the linked client record until it is resolved." / "الاعتراض المفتوح بيوقّف حذف سجل العميل المرتبط لحد ما يتقفل.") — Owning task: T037 (PO ledger -0.5 dispute entry point)
- `workforce.report.dispute.reason` ("Dispute reason" / "سبب الاعتراض") — Owning task: T037 (PO ledger -0.5 dispute entry point)
- `workforce.report.dispute.status` ("Disputed" / "عليه اعتراض") — Owning task: T037 (PO ledger -0.5 dispute entry point)
- `workforce.report.dispute.success` ("Dispute recorded." / "اتسجل الاعتراض.") — Owning task: T037 (PO ledger -0.5 dispute entry point)

#### CB-05 — Check-ins follow-up dispute resolution UI (10 keys)

These 10 approved keys belong to the Check-ins follow-up dispute resolution UI and are owned by task **T037** in `tasks.md` ("Dispute resolution UI using the CB-05 follow-up dispute keys (PO-approved, S70-PO-23)").

- `workforce.checkin.dispute.resolve.additionalPenalty` ("Additional penalty (optional)" / "خصم إضافي (اختياري)") — Owning task: T037
- `workforce.checkin.dispute.resolve.confirmTitle` ("Resolve this dispute?" / "تقفل الاعتراض ده؟") — Owning task: T037
- `workforce.checkin.dispute.resolve.denied` ("Only the Platform Owner can resolve follow-up disputes." / "مالك المنصة بس اللي يقدر يقفل اعتراضات التواصل.") — Owning task: T037
- `workforce.checkin.dispute.resolve.duplicate` ("This dispute was already resolved." / "الاعتراض ده اتقفل خلاص.") — Owning task: T037
- `workforce.checkin.dispute.resolve.error` ("Could not resolve the dispute. Try again." / "مقدرناش نقفل الاعتراض. حاول تاني.") — Owning task: T037
- `workforce.checkin.dispute.resolve.falseFollowUp` ("False follow-up" / "التواصل مش صحيح") — Owning task: T037
- `workforce.checkin.dispute.resolve.hint` ("Your decision closes the dispute." / "قرارك بيقفل الاعتراض.") — Owning task: T037
- `workforce.checkin.dispute.resolve.success` ("Dispute resolved." / "اتقفل الاعتراض.") — Owning task: T037
- `workforce.checkin.dispute.resolve.valid` ("Valid follow-up" / "التواصل صحيح") — Owning task: T037
- `workforce.checkin.dispute.resolveTitle` ("Resolve follow-up dispute" / "اقفل اعتراض التواصل") — Owning task: T037
