# DELTA-P06 sean0205__table-loading-skeleton (C09) — Nutrition Lab skeleton

Animation-only extraction (governance §3.5): reuses the C09 pulse timing (`rec-c09-pulse`, `2s cubic-bezier(0.4, 0, 0.6, 1)`, opacity `1 -> 0.5 -> 1`; static under `prefers-reduced-motion`) on the Nutrition Lab's exact toolbar + 3-panel desktop frame / mobile drill-down geometry (`components/plans/nutrition/lab/NutritionLabSkeleton.tsx`, S06-15, S06-17).

| property  | upstream                                      | LIFTER P06                                                                              | reason                                           |
| --------- | --------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------ |
| structure | generic data-grid table rows                  | Nutrition Lab toolbar + 3-panel split frame (desktop) / single-pane drill-down (mobile) | NAV-03 / S06-15 match settled geometry, zero CLS |
| animation | `animate-pulse` (2s cubic-bezier 0.4/0/0.6/1) | preserved verbatim via `.rec-c09-pulse`; disabled under `prefers-reduced-motion`        | CMP-02 / G-A11Y                                  |
| tokens    | Tailwind gray                                 | canonical `--fill-3`, `--bg`, `--separator`, `--space-*`, `--radius-*`                  | DS-08                                            |
