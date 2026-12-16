# DELTA-P05 adit-firdaus__sheet (C25)

P05 imports the shared foundation adaptation `components/ui/sheet-c25/Sheet.tsx` (deltas: `components/shell/wo/DELTAS.md`); no P05-specific change to the component.

| property  | upstream            | LIFTER                                                                                                                                                          | reason                           |
| --------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| use       | demo trigger button | controlled `open`, opened by tapping a check-in row below the desktop breakpoint; desktop renders the same detail inline (Front-style list left / detail right) | IA                               |
| content   | demo copy           | check-in answers, measurements and Mark as reviewed action (title = check-in date, close label localized)                                                       | data binding, i18n               |
| recording | n/a                 | BLOCKED: the P9 Cairo Studio dataset contains no `weekly_checkin` assignment rows, so no check-in row exists to open the sheet (BACKEND-GAP/dataset)            | S92-PO-3 forbids fixture changes |
