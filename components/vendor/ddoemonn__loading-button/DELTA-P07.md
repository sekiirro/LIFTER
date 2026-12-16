# DELTA-P07 ddoemonn__loading-button (C41) — Create plan, Save as Draft

Reuses `components/client-record/ActionButton` (P05/P06 adaptation).

| property      | upstream         | LIFTER P07                                                                                                              | reason |
| ------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------- | ------ |
| status source | onAction promise | Create plan: `useFormStatus().pending`; Save as Draft: real `busy` / `status` / invalid state from `useWorkoutLabWrite` | G-FN   |
| labels        | EN               | `s92.lab.saving/saved/retry`, `planner.saveAsDraft` EN/AR                                                               | GEN-03 |
