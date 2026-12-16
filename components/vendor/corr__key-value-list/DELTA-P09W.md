# DELTA-P09W corr__key-value-list (C53) — review details

Commit A byte-identical under `commit-a/`. Commit B: `components/ui/KeyValueList.tsx`.

| property                                        | upstream                | LIFTER                                           | reason                                                |
| ----------------------------------------------- | ----------------------- | ------------------------------------------------ | ----------------------------------------------------- |
| import `cn`                                     | `@/lib/utils`           | relative `../../lib/utils`                       | build without alias                                   |
| typography                                      | `text-sm`, `text-xs`    | Apple scale `text-subheadline` / `text-footnote` | DS-04                                                 |
| colours                                         | `text-muted-foreground` | `text-label-secondary` / `text-label`            | DS-08                                                 |
| bordered variant                                | optional bordered box   | removed (flat rows, no card wrapping)            | SH-02                                                 |
| row spacing                                     | `px-3 py-2`             | `py-2.5` (flat, aligned to page edge)            | density                                               |
| value truncation                                | `truncate`              | wrapping (`break-words`)                         | worst-case long/mixed-script names must stay readable |
| label column                                    | `10rem`                 | `minmax(7rem,9rem)`                              | 320 px / AR labels                                    |
| `aria-label`                                    | none                    | optional pass-through                            | a11y                                                  |
| structure, `<dl>`, item shape, description slot |                         | unchanged                                        |                                                       |
