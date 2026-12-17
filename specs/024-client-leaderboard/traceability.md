# Traceability: F24 Client Leaderboard

Evidence recorded from PR #110 (exact-head CI green at `6c31a261`) and T030 design-gate validation in `tests/e2e/leaderboard-screenshots.spec.ts` (8 tests, 72 captures across client Top 5 available/empty/error, client account settings, staff Top 5 / PO review available/empty/error, staff client goals; 0 axe WCAG 2.2 AA violations). `VERIFIED (CI)` means every mapped task is ticked in tasks.md with passing test evidence. T011 and T015 are verified now that the F22 client dashboard is on main (once-only notice on `app/(client)/plans/page.tsx`). T001 and T035 are cancelled (S56-PO-4).

| Requirement   | Planned tasks                            | Evidence status                                                                           |
| ------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| FR-001        | T003, T005, T006, T007, T031, T032       | VERIFIED (CI)                                                                             |
| FR-002        | T020, T027, T028, T038                   | VERIFIED (CI)                                                                             |
| FR-003        | T021, T022, T023, T024, T025, T026       | VERIFIED (CI)                                                                             |
| FR-004        | T026, T029                               | VERIFIED (CI)                                                                             |
| FR-005        | T011, T015, T030                         | VERIFIED (CI)                                                                             |
| FR-006        | T012, T015                               | VERIFIED (CI)                                                                             |
| FR-007-FR-009 | T004, T009, T010, T014, T038             | VERIFIED (CI)                                                                             |
| FR-010-FR-014 | T016, T018, T036, T041                   | VERIFIED (CI)                                                                             |
| FR-015-FR-021 | T017, T019, T020, T036, T037, T038       | VERIFIED (CI)                                                                             |
| FR-022        | T008, T012, T013, T028, T029, T030       | VERIFIED (CI)                                                                             |
| FR-023-FR-024 | T020, T027, T028, T029                   | VERIFIED (CI)                                                                             |
| FR-025        | T009, T010, T014                         | VERIFIED (CI)                                                                             |
| FR-026        | T004, T021, T022, T023, T024, T025, T026 | VERIFIED (CI)                                                                             |
| FR-027        | T003, T026, T029, T032, T041             | VERIFIED (CI)                                                                             |
| FR-028-FR-030 | T021, T022, T023, T024, T025, T026, T038 | VERIFIED (CI)                                                                             |
| FR-031-FR-034 | T002, T016, T017, T018, T019, T020       | VERIFIED (CI)                                                                             |
| FR-035        | T003, T005, T006, T007, T031, T032       | VERIFIED (CI)                                                                             |
| FR-036        | T004, T025                               | VERIFIED (CI)                                                                             |
| FR-037        | T002, T008, T012, T013, T031, T032       | VERIFIED (CI)                                                                             |
| FR-038        | T015, T028, T029, T030, T040, T041       | VERIFIED (CI)                                                                             |
| FR-039        | T004, T009, T010, T014, T025             | VERIFIED (CI)                                                                             |
| FR-040        | T004, T027, T028                         | VERIFIED (CI)                                                                             |
| FR-041        | T039, T041                               | VERIFIED (CI)                                                                             |
| FR-042        | T029, T040                               | VERIFIED (CI)                                                                             |
| FR-043        | T036                                     | VERIFIED (CI)                                                                             |
| FR-044        | T042, T043, T044, T045                   | VERIFIED (local; BE-16c implementation commit `a3fe94777891e1d70ae9a9fd48e85526c6478cb2`) |

## Success criteria coverage

| Criterion | Planned tasks                |
| --------- | ---------------------------- |
| SC-001    | T018, T019, T020, T028, T031 |
| SC-002    | T024, T025, T026             |
| SC-003    | T009, T014                   |
| SC-004    | T028, T029, T030             |
| SC-005    | T003, T005, T006, T031, T032 |
| SC-006    | T004, T009, T014, T025       |
| SC-007    | T015, T030                   |
| SC-008    | T019, T020, T027, T030       |
| SC-009    | T039                         |
| SC-010    | T038                         |

## S93 BE-16 Cairo fixture (FR-044 / SC-011)

| FR     | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                              | Status                                                                                                                                                                                                                                                                                                                                                                                            |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-044 | T042–T045; sanctioned fixture adapter, refuse-create guard, and forward migration `20270108190000` targeting canonical `8c7b63e6-5cba-4948-b55e-cb76174b2f27`. `tests/unit/seed-be16-adapter.test.ts`, `tests/unit/be16-fixture-migration.test.ts`, `tests/integration/be16-fixture-guard.test.ts`, `tests/integration/workforce-checkins.test.ts`, `tests/integration/leaderboard-publication.test.ts`, `tests/integration/leaderboard-rls.test.ts`. | VERIFIED (local): BE-16c commit `a3fe94777891e1d70ae9a9fd48e85526c6478cb2`; RED->GREEN adapter guard (9/9 unit); full static (495 files / 5,337 unit, lint, clean typecheck, format, 474 migrations, changed-format, diffcheck), named Stack C integration (4 files / 26/26), build, and `check:secrets` passed; canonical `b55e` fixture IDs and idempotent repeat run recorded in BE-16 report. |
