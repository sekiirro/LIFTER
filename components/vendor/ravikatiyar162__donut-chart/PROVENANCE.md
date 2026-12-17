# Provenance

- Component: `ravikatiyar162/donut-chart`, Donut Chart (demo: `default.tsx`), component id `6273`, registry record id `9377`.
- Source URL: https://21st.dev (slug: ravikatiyar162__donut-chart)
- Demo URL: https://21st.dev (slug: ravikatiyar162__donut-chart)
- Retrieved source: `C:/Users/NEW LAP/.lifter/p9/s89/src/ravikatiyar162__donut-chart/get.json` (captured 2026-12-04).
- Vendor files: `component.tsx.txt`, `demo.tsx.txt`, and `registry-components/card.tsx.txt` are extracted verbatim from `componentCode`, `demoCode`, and registry dependency `code` fields in the captured source JSON. No formatting or edits. The `.tsx.txt` suffix keeps archived upstream code out of application compilation; the product adapter is maintained separately. `get.json` SHA-256: `58e191b06dd2688b764be25180687f5645e69ca26b81f8ceef59d58c02743e81`.
- Version: public 21st registry record; no semantic version was supplied in the response.
- License: the 21st response marks this component public but does not state a license. Attribution is retained; license status is undisclosed in the retrieved metadata and must not be represented as a specific license.
- Dependencies in the source: `framer-motion` (adapted outside this immutable directory to `motion/react`, using project `motion` 14.14.0); `lucide-react` is imported by the demo and included in the existing lockfile. No new dependency is requested.
- Adaptation: none in this vendor directory. LIFTER adapter changes, including data binding, currency separation, accessibility and reduced motion, are maintained outside this directory and documented in the task delta table.
- Attribution: © 21st.dev author `ravikatiyar162`; source is retained for attribution and fidelity review.

## T-S-PO9 production port (D3)

Production: `components/dashboard/package-donut/DonutChart.tsx` (component, diff of 3 lines plus a type) and `PackageDonut.tsx` (demo composition: title, ring with animated centre content, legend list with counts). All SVG geometry, `motion.circle` animation, hover glow/scale, centre `AnimatePresence`, legend stagger retained (about 93 percent).

| Property             | Upstream                       | LIFTER                                                                                        | Reason                                  |
| -------------------- | ------------------------------ | --------------------------------------------------------------------------------------------- | --------------------------------------- |
| import               | `framer-motion`, `@/lib/utils` | `motion/react`, relative utils                                                                | installed package                       |
| Ring track           | `hsl(var(--border) / 0.5)`     | `var(--color-border)`                                                                         | tokens are hex, `hsl(var())` is invalid |
| `[key: string]: any` | any                            | unknown                                                                                       | lint                                    |
| Data                 | financial demo                 | segment = package, value = active clients on it, `totalValue` = all active clients (S90-PO-1) | PO D3                                   |
| Centre               | "Total Objections" + count     | "Total" + EGP total (FX rules); hover shows package, clients, percentage                      | PO D3                                   |
| Legend               | label + count                  | package + "{n} clients"                                                                       | PO D3                                   |
| Colours              | hard-coded hsl                 | `--color-chart-1..5` tokens; tail folded to "Other packages" in muted                         | tokens / dataviz no-cycling             |
| RTL                  | none                           | ring `dir=ltr`, legend `rtl:space-x-reverse`, `bdi` for numbers                               | RTL                                     |
| Wrapper              | `Card ... max-w-md`            | `Surface` full height                                                                         | D10                                     |

- Licence: UNSTATED-UPSTREAM (not stated in retrieved upstream payload; local product integration only — blocked for external redistribution until upstream licence evidence is confirmed).
