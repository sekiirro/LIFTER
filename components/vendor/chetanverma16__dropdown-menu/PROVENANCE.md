# Provenance — chetanverma16__dropdown-menu

- Source: https://21st.dev/@chetanverma16/components/dropdown-menu
- Retrieved: 2026-12-04 from local retrieval record `C:\Users\NEW LAP\.lifter\p9\s89\src\chetanverma16__dropdown-menu\get.json`
- Component id/version: 1070 (version not supplied by source record)
- Licence: UNSTATED-UPSTREAM (not stated in retrieved upstream payload; local product integration only — blocked for external redistribution until upstream licence evidence is confirmed).
- Attribution: chetanverma16
- Dependencies: framer-motion (adaptation must use motion/react); lucide-react; demo shadcn Button for dropdown harness.
- Canonical source: `get.json` componentCode; `.tsx.txt` is the unmodified component source.
- Runnable fidelity demo: `upstream/DropdowmMenu.tsx` is a byte-identical copy of `.tsx.txt`; `upstream/Demo.tsx` is the registry demo with only the component import rewritten from `@/components/ui/dropdown-menu` to `./DropdowmMenu` (harness-only import rewrite).

## T-S-PO9 production port (D6)

Production: `components/dashboard/team/DropdownMenu.tsx` using the real shadcn Button copy in `ui/button.tsx`. Motion (blur/scale/spring, staggered items, chevron rotate) retained (about 90 percent).

| Property  | Upstream                                    | LIFTER                                                                                                    | Reason            |
| --------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------- |
| Colours   | `bg-[#11111198]`, `text-white`, rgba shadow | `bg-popover text-popover-foreground`, `shadow-lg`, hover `var(--color-muted)`                             | light/dark tokens |
| Direction | `ml-2`, `text-left`                         | `ms-2`, `text-start`, popup `start-0`                                                                     | RTL               |
| A11y      | none                                        | `aria-haspopup/expanded`, `role=menu/menuitem`, Escape + outside click close, menu closes after selection | a11y              |
| Copy      | "No options"                                | prop `emptyLabel`                                                                                         | i18n              |
