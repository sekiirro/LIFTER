# DELTA-P05 sean0205__table-loading-skeleton (C09 — animation only)

| property    | upstream                                                         | LIFTER                                                                                   | reason        |
| ----------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------- |
| host layout | data-grid-table cells                                            | real Client Details record footprint (header, back/nav row, tab strip, main + rail)      | CMP-02 / S16  |
| animation   | Tailwind `animate-pulse` (`2s cubic-bezier(0.4,0,0.6,1)`, `0.5`) | `.rec-c09-pulse` exact `2s cubic-bezier(0.4, 0, 0.6, 1) infinite`, `50% { opacity: .5 }` | S16 / CMP-03  |
| reduced     | none                                                             | `animation: none` under `prefers-reduced-motion: reduce`                                 | G-IX / G-A11Y |
