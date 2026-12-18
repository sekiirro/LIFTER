# DELTA-P05 ibelick__morphing-popover (C37)

| property   | upstream                                 | LIFTER                                                                             | reason        |
| ---------- | ---------------------------------------- | ---------------------------------------------------------------------------------- | ------------- |
| tokens     | shadcn bg/border                         | Apple `--bg-grouped-secondary`, `--separator`, `--shadow-popover` (no blur filter) | DS-08 / S18   |
| transition | base spring `bounce: 0.1, duration: 0.4` | preserved base spring; collapsed to `duration: 0` under `prefers-reduced-motion`   | CMP-02 / G-IX |
| modal a11y | `role="dialog"` without name/trap        | `aria-label`, initial textarea focus on open, Tab/Shift+Tab trap, focus restore    | G-A11Y / S04  |
| content    | demo textarea                            | real `ClientNotes` create form with C41 save & C34 discard confirm                 | GEN-02        |
