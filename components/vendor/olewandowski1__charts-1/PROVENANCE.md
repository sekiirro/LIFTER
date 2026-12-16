# Provenance

- Component: `olewandowski1/charts-1`, Revenue Bars Chart (demo: Default), component id `15533`, registry record id `29223`.
- Source URL: https://21st.dev (slug: olewandowski1__charts-1)
- Demo URL: https://21st.dev (slug: olewandowski1__charts-1)
- Retrieved source: `C:/Users/NEW LAP/.lifter/p9/s89/src/olewandowski1__charts-1/get.json` (captured 2026-12-04).
- Vendor files: `component.tsx.txt`, `demo.tsx.txt`, and `registry-components/{card,chart,select}.tsx.txt` are extracted verbatim from `componentCode`, `demoCode`, and registry dependency `code` fields in the captured source JSON. No formatting or edits. The `.tsx.txt` suffix keeps archived upstream code out of application compilation; the product adapter is maintained separately.
- Source checksum: `get.json` SHA-256 `62023e7c4f2b7e398113dd02d8eaba4da5a51d1ab601e87b1b5434998aa5e07c`; vendor component SHA-256 `83d6c663b728ecf68a5c334808df0d84e49d106ce50379fb3a5ceeb88a32fbea`.
- Version: public 21st registry record; no semantic version was supplied in the response.
- License: the 21st response marks this component public but does not state a license. Attribution is retained; license status is undisclosed in the retrieved metadata and must not be represented as a specific license.
- Dependencies in the source: `recharts` 3.11.3, `@radix-ui/react-select` 2.4.1, `lucide-react` (source metadata says `latest`; already present in the project; exact resolved project version is managed by the foundation lockfile owner). shadcn-style Card/Chart/Select support sources are included verbatim under `registry-components/`.
- Adaptation: none in this vendor directory. LIFTER adapter changes, including replacing demo data/copy with production data and styling, are maintained outside this directory and documented in the task delta table.
- Attribution: © 21st.dev author `olewandowski1`; source is retained for attribution and fidelity review.

## T-S-PO9 production port (D2)

Production: `components/dashboard/revenue/RevenueBarChart.tsx` (ports `component.tsx.txt`); the shadcn Card/Chart/Select support files are real, byte-faithful copies in `ui/` (`registry-components/*.txt` kept as the verbatim originals). Recharts tree, Bar/LabelList/CartesianGrid/XAxis/ChartTooltip config, classNames (`h-64`, focus outlines), year `Select` and `YEARS` logic retained (about 95 percent of lines).

| Property        | Upstream                                                                             | LIFTER                                                                                                                                | Reason                                   |
| --------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Data            | hard-coded `DATASETS` USD                                                            | `years` prop: monthly EGP aggregated with `lib/packages/fx-core.ts` `buildFxReport` (pinned CBE/SAMA snapshots, one half-up rounding) | PO-9.2 single EGP value; no guessed rate |
| Header          | "Annual Revenue" + demo subtitle "Monthly revenue for Acme Inc., fiscal year {year}" | title `s90.dash.revenue.title`; subtitle removed                                                                                      | PO brief section 10                      |
| Wrapper         | demo `<section>` with padding + `Card max-w-2xl`                                     | `Surface` (squircle) at full width; Card header/content kept                                                                          | D10                                      |
| Currency format | `$` + en-US                                                                          | EGP code, en-US or ar-EG with Western digits                                                                                          | currency                                 |
| Months          | hard-coded English                                                                   | `Intl.DateTimeFormat` month short per locale                                                                                          | i18n                                     |
| RTL             | none                                                                                 | chart wrapper `dir="ltr"` (AR axis left to right, S83-PO-11), Select `dir`                                                            | RTL                                      |
| Motion          | recharts default                                                                     | `isAnimationActive={!reduced}`                                                                                                        | reduced motion                           |
| ui/chart.tsx    | recharts 2 types                                                                     | two type-only props (`payload`, `label`, Legend) added for recharts 3.11                                                              | typecheck                                |
| Pending FX      | n/a                                                                                  | note line when a year has lines awaiting conversion                                                                                   | honest FX state                          |

- Licence: UNSTATED-UPSTREAM (not stated in retrieved upstream payload; local product integration only — blocked for external redistribution until upstream licence evidence is confirmed).
