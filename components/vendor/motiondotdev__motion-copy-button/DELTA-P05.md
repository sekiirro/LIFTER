# DELTA-P05 motiondotdev__motion-copy-button (C24)

| property         | upstream             | LIFTER                                                                         | reason         |
| ---------------- | -------------------- | ------------------------------------------------------------------------------ | -------------- |
| clipboard        | simulated state      | real `navigator.clipboard.writeText`; rejected write announces retryable error | G-FN / S21     |
| layout stability | auto width           | reserved `min-inline-size: 5.5rem` prevents rail CLS on Copy ↔ Copied swap     | G-IX / S20     |
| tokens & i18n    | hardcoded EN/colours | Apple tokens (`--fill-3`, `--tinted-green`, `--tinted-red`), EN/AR labels      | DS-08 / BIZ-01 |
| reduced motion   | always spring        | `duration: 0`, static check path, no hover/tap scale under reduced motion      | G-IX           |
