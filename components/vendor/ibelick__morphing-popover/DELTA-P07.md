# DELTA-P07 ibelick__morphing-popover (C37) — plan, day and exercise notes

Reuses the P06 vendored with-textarea variant (spring bounce 0.05, duration 0.3, shared `layoutId` label); P07 only binds data.

| property         | upstream       | LIFTER P07                                                                                                                 | reason             |
| ---------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| textarea binding | local state    | plan notes (`updatePlanNotes`), day notes (`updateWorkoutDay`), exercise notes (`updateWorkoutItem`), saved with the draft | data binding       |
| trigger          | 'Open Popover' | label + one-line preview (`dir=auto`, ellipsis)                                                                            | Apple tokens, copy |
| popover anchor   | fixed          | `inset-inline-start` (RTL mirrored); `wl-note-pop-end` variant anchors to the inline end                                   | RTL                |
| copy             | EN             | `s92.wl.*` / `s92.lab.note*` EN/AR                                                                                         | GEN-03             |
