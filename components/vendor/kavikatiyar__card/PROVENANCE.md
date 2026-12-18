# Provenance — kavikatiyar__card

- Source: https://21st.dev/@kavikatiyar/components/card
- Retrieved: 2026-12-04 from local retrieval record `C:\Users\NEW LAP\.lifter\p9\s89\src\kavikatiyar__card\get.json`
- Component id/version: 4996 (version not supplied by source record)
- Licence: UNSTATED-UPSTREAM (not stated in retrieved upstream payload; local product integration only — blocked for external redistribution until upstream licence evidence is confirmed).
- Attribution: kavikatiyar
- Dependencies: framer-motion (adaptation must use motion/react); lucide-react; demo shadcn Button for dropdown harness.
- Canonical source: `get.json` componentCode; `.tsx.txt` is the unmodified component source.
- Runnable fidelity demo: `upstream/Card.tsx` is a byte-identical copy of `.tsx.txt`; `upstream/Demo.tsx` is the registry demo with only the component import rewritten from `@/components/ui/card` to `./Card` (harness-only import rewrite).

## T-S-PO9 production port (D6)

Production: `components/dashboard/team/TeamCard.tsx` (AnalyticsCard) + `TeamWorkloadCard.tsx` (wrapper) + `DropdownMenu.tsx`. Card layout, header row, big number, three animated bars with striped track, top handle, expo ease and per-bar delay retained (about 92 percent).

| Property      | Upstream                       | LIFTER                                                                       | Reason                         |
| ------------- | ------------------------------ | ---------------------------------------------------------------------------- | ------------------------------ |
| Title         | `string` "Analytics"           | Team dropdown node (chetanverma16 DropdownMenu) with coach names             | PO D6                          |
| Big number    | `totalAmount` money            | clients assigned to the selected coach                                       | PO D6                          |
| Bars          | `value` percent printed as `%` | `value` = count / shared max * 100 (zero baseline); printed text = the count | PO-10: counts, not percentages |
| Bar 3         | n/a                            | late plans + late follow-ups                                                 | PO-10                          |
| Icon          | decorative arrow               | arrow `Link` to /team (mirrored in RTL)                                      | navigation                     |
| Stripe colour | `hsl(var(--muted))`            | `var(--color-muted)`                                                         | tokens                         |
| Surface       | `max-w-sm border shadow`       | `Surface` squircle, full width                                               | D10                            |
