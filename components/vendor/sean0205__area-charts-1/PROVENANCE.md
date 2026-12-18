# sean0205__area-charts-1

- Source: https://21st.dev/@sean0205/components/area-charts-1
- Retrieved: 2026-12-04 from `C:/Users/NEW LAP/.lifter/p9/s89/src/sean0205__area-charts-1/get.json`.
- Author: Sean Hello (@sean0205). Component record id 4453; registry component id 3451; no semantic version was supplied. Published 2025-07-24.
- License: MIT License, as listed on the component page.
- Dependencies reported by the source: `recharts`, `lucide-react`, plus registry dependencies `radix-ui` and card/button/badge/avatar source files. Existing pins: Recharts 3.11.3, radix-ui 1.8.1, lucide-react (lockfile pin).
- `get.json` preserves the complete registry response and all embedded code strings. `component.tsx.txt`, `demo.tsx.txt`, and the registry `.tsx.txt` files are exact UTF-8 decoded code fields from that response; the `.txt` suffix keeps archived upstream code out of the application typecheck. Source integrity was checked byte-for-byte after decoding.
- Modifications: none in this vendor directory. LIFTER adaptations belong in `components/dashboard/**` and are recorded in the task delta table.

- Upstream harness: upstream/Component.tsx is the componentCode payload; upstream/Demo.tsx is demoCode with only @/components/ui/card rewritten to ./card; registry dependencies are retained byte-identically in upstream/.

- Harness dependencies: upstream/card.tsx, button-1.tsx, badge-2.tsx and avatar.tsx are the registry payloads byte-identically; official shadcn new-york-v4 utils.ts source was retained in upstream/utils.ts. Their existing @/lib/utils imports resolve via the app alias.
- Harness note: upstream source files are excluded from production TypeScript checking by `tsconfig.json`; preserve originals and rewrite only demo import specifiers.
- Harness route: the imported upstream `Demo.tsx` is registered at `/dev/vendor/sean0205__area-charts-1`; the LIFTER adapter is registered separately at `/dev/vendor/sean0205__area-charts-1-lifter`. The app `@/*` TypeScript alias resolves the retained upstream utility imports.

- Licence: UNSTATED-UPSTREAM (not stated in retrieved upstream payload; local product integration only — blocked for external redistribution until upstream licence evidence is confirmed).
