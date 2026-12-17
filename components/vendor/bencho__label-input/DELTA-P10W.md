# DELTA-P10W bencho__label-input

Commit A unchanged. P10W uses the existing Commit B adaptation; only the rows below are new for this page.

| property         | upstream / prior | P10W                                                       | reason                                           |
| ---------------- | ---------------- | ---------------------------------------------------------- | ------------------------------------------------ |
| `inputMode` prop | none             | optional, `numeric` for minor-unit amounts and day offsets | mobile keyboards (a11y)                          |
| `readOnly` prop  | none             | optional; select-all on focus                              | show-once registration URL, manual copy fallback |
| corner           | 20 px            | 14 px in the sheet                                         | Apple radius for stacked fields                  |
