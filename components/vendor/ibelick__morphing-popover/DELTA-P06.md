# DELTA-P06 ibelick__morphing-popover (C37) — Lab notes

Uses the P05 Commit B `components/client-record/morphing-popover.tsx` with the canonical `with-textarea` demo parameters (21st id 1671, `commit-a/upstream/demo-textarea.tsx`, harness `/dev/vendor/ibelick__morphing-popover`, S06-08).

| property     | upstream `with-textarea` (id 1671)                               | LIFTER P06                                                                                          | reason                                                |
| ------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| transition   | spring `bounce: 0.05, duration: 0.3`                             | spring `bounce: 0.05, duration: 0.3` (collapsed to `duration: 0` under reduced motion)              | CMP-02 / CMP-03 exact match to selected textarea demo |
| shared label | `<motion.span layoutId>` between trigger label and content label | `<motion.span layoutId>` shared between trigger label and content heading                           | CMP-02 / S06-08 visual morph parity                   |
| content      | textarea + close/submit footer                                   | meal note and food note textareas live-bound to draft (`setMealNote` / `setItemNote`) + Done button | GEN-02 existing autosave notes behaviour              |
| trigger      | "Add Note" button                                                | trigger pill shows label + one-line note preview (ellipsis)                                         | glanceable state                                      |
| surface      | `bg-white` / `dark:bg-zinc-700`                                  | `--bg-tertiary` solid, `--shadow-popover`, width `min(22rem, calc(100vw - 3rem))`                   | DS-08 Apple tokens; stay inside panel at min widths   |
