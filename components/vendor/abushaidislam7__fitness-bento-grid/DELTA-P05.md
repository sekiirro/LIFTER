# DELTA-P05 abushaidislam7__fitness-bento-grid (C29)

P05 restores the upstream C29 asymmetric bento grid hierarchy in `components/client-record/ProgressPanel.tsx` (R3/S07): top hero card with nested rounded-start embedded chart tile + bottom two-column bento (`1.06fr / 1fr`, matching upstream `365px / 353px`) with nested inner Stats card for monthly bars and stacked real-data cards on the right.

| property                                    | upstream                            | LIFTER                                                                                           | reason                    |
| ------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------- |
| data                                        | hardcoded demo values               | real client measurements & timeline                                                              | GEN-02                    |
| lime/neon glow                              | `#9EF600` glow filter & gradients   | flat Apple `--tint` stroke & `--fill` bars                                                       | DS-02 / DS-09             |
| fontshare CDN & trainer portraits           | external Satoshi import + portraits | removed; local Apple typography tokens                                                           | DS-05 / no CDN            |
| sparkles / decorative stars tile            | present                             | removed                                                                                          | demo content removed (R3) |
| multisport rings & workout badges tile      | present                             | removed                                                                                          | demo content removed (R3) |
| world's top trainers portraits tile         | present                             | removed                                                                                          | demo content removed (R3) |
| chart interactivity & a11y                  | static SVG path                     | pointer/touch/keyboard point inspection, true zero-month hairlines, single-point date, `<table>` | dataviz / G-A11Y / S15    |
| kept tiles: hero + nested chart, stats card | asymmetric bento + nested subcards  | preserved hierarchy on solid Apple surfaces with explicit scope labels                           | R3 / S07 / S15            |
