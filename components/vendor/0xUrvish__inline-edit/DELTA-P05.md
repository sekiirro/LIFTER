# DELTA-P05 0xUrvish__inline-edit (C22)

| property      | upstream            | LIFTER                                                                                     | reason            |
| ------------- | ------------------- | ------------------------------------------------------------------------------------------ | ----------------- |
| field         | text input          | goal-type select bound to `setClientGoalTypeAction`                                        | real data         |
| commit ctrl   | plain check button  | C41 `ActionButton` (pending/error/success faces) inside C22 sliding shell                  | R1 / S09 / CMP-02 |
| icons         | hugeicons           | lucide `Pencil`, `Check`                                                                   | dependency delta  |
| colours/size  | shadcn tokens, h-12 | Apple tokens, 36px (44pt coarse)                                                           | DS-04             |
| slide offset  | `x: 50`             | `x: -50` in RTL                                                                            | RTL               |
| keyboard/a11y | none                | Escape cancels & reverts, focus restores to Edit on cancel/save, `aria-label`, live status | G-A11Y / S09      |
