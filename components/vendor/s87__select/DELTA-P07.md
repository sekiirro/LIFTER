# DELTA-P07 s87__select (C42) — reps mode, set type, load mode, unit, day type, move to day

Used through the existing `LabSelect` adapter (no fork).

| property       | upstream | LIFTER P07                                                                                                              | reason                  |
| -------------- | -------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| trigger height | min-h-11 | `min-height: var(--control-xl)` inside exercise rows and the day header (touch pointers keep 44 pt)                     | density of routine rows |
| options        | demo     | document enums (fixed/range, warmup/working, bodyweight/added weight/assisted, kg/lb, session/rest, other session days) | data binding            |
| copy           | EN       | `s92.wl.*` EN/AR                                                                                                        | GEN-03                  |
