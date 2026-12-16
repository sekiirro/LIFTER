# DELTA-P05 originui__alert-dialog (C34)

| property       | upstream                       | LIFTER                                                                                 | reason             |
| -------------- | ------------------------------ | -------------------------------------------------------------------------------------- | ------------------ |
| tokens         | bg-black/80, bg-background     | `--overlay`, `--bg-grouped-secondary`, `--shadow-sheet`                                | DS-08              |
| animation      | `duration-200` fade/zoom/slide | CSS keyframes `200ms` open & close fade + `scale(0.95)` + `-48%` slide; static in RM   | S17 / no tw plugin |
| confirm button | `buttonVariants`               | C41 `ActionButton` with loading state                                                  | CMP-01             |
| coverage       | demo confirm                   | used for ALL P05 destructive & unsaved-changes discard dialogs (legacy dialog removed) | R2 / S17           |
| RTL            | none                           | mirrored horizontal translate (`+50%` in RTL)                                          | RTL                |
