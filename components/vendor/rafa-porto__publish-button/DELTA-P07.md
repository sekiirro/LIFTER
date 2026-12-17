# DELTA-P07 rafa-porto__publish-button (C39) — Ready & Publish

Reuses the accepted P06 adaptation `components/lab/PublishHold.tsx` unchanged (see DELTA-P06.md); structure, hold timing (2000 ms), ring, 'Sure?' label and motion are upstream.

| property       | upstream          | LIFTER P07                                                                                                                                             | reason                   |
| -------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------ |
| publish action | fake 600 ms delay | `useWorkoutLabWrite.publish()` → existing `publishWorkoutPlanAction` (expected draft version + published revision, operation key)                      | G-FN, no fake action     |
| disabled       | none              | disabled while dirty, saving, invalid input, no exercise, stale or failed; reason in sr-only help (`s92.wl.publishBlocked` / `s92.lab.publishInvalid`) | preserve existing guards |
| labels         | hard-coded EN     | `s92.lab.publish*` EN/AR                                                                                                                               | GEN-03                   |
