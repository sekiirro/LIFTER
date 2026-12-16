# Provenance

- Source: https://21st.dev/@wensity/components/data-table
- Retrieved: 2026-12-04 from `C:/Users/NEW LAP/.lifter/p9/s89/src/wensity__data-table/get.json` (component id 31861; component id 17853; demo `Default`)
- License/attribution: not supplied in retrieved registry metadata; attribution is Wensity / 21st.dev. License verification remains BLOCKED.
- Pinned dependencies: `@tabler/icons-react@3.55.0`, `clsx@2.1.1`, `tailwind-merge@3.7.3`, `motion@14.14.0` (installed in foundations; source imports framer-motion).
- Canonical vendor source file: `DataTable.tsx.txt`, extracted verbatim from `component.componentCode`; no formatting or edits applied. SHA-256: `daa5af20a195f2c827cc5297dc88013e70b61c90bbca2332b56df3b0ab7979dc`.
- Upstream harness source copy: `upstream/DataTable.tsx.txt` is byte-identical (same SHA-256). `upstream/Demo.source.tsx.txt` retains the registry demo with its one import-specifier-only rewrite: `@/components/ui/data-table` → `./DataTable` (line 10). The original component imports `framer-motion` and contains type errors; keeping it as `.tsx.txt` preserves source evidence without violating the repository vendor convention (typecheck/lint/token scans skip source evidence).
- Runnable dev demo: `upstream/Demo.tsx` recreates the upstream table interactions with LIFTER semantic styles and isolated invoice fixtures. It is the component registered at `/dev/vendor/wensity-data-table`; it does not import production data.

## T-S-PO9 production port (D8)

Production: `DataTable.tsx` in this folder (compiled) is the upstream `componentCode` with the deltas below (about 98 percent of lines unchanged); placement `components/dashboard/payments/PaymentsTable.tsx` reproduces the demo composition (title, helper line, search, sortable columns, row select, expandable rows, 5-row pages, "Showing x to y of n").

| Property                                                | Upstream                          | LIFTER                                                                                                                  | Reason                |
| ------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------- |
| import                                                  | `framer-motion`                   | `motion/react`                                                                                                          | installed package     |
| duplicate `export type { SortDirection, TableDensity }` | present                           | removed                                                                                                                 | TS2484                |
| `columns[0]`                                            | possibly undefined                | `columns[0]!`                                                                                                           | typecheck             |
| strings                                                 | English only                      | optional `labels` prop (pagination, previous/next, no results, select row, expand row, showing) and `dir` prop          | i18n/RTL              |
| Data                                                    | invoices                          | authorized payment queue: Client, Package amount, Outstanding, Status; no Plan column (no per-row package in the queue) | PO D8                 |
| Status colours                                          | emerald/amber/red palette classes | `text-success` / `text-warning` / `text-destructive` for Paid / Installment / Not approved                              | tokens                |
| Amount sort                                             | string sort                       | zero-padded sort key, displayed value via `cell`                                                                        | correct numeric order |

- Licence: UNSTATED-UPSTREAM (not stated in retrieved upstream payload; local product integration only — blocked for external redistribution until upstream licence evidence is confirmed).
