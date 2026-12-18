# Provenance: Codehagen__pricing

- Source URL: https://21st.dev/@Codehagen/components/pricing
- Demo URL: https://21st.dev/@Codehagen/components/pricing (demo `PricingBasic`)
- Retrieved: 2026-12-05 (architect retrieval into `~/.lifter/p9/s91/src/Codehagen__pricing/get.json`, sha256 `c46eddc854a8cd079f1a2edfc3a53a35db650348ff45640b82697f2a59f1b812`; byte copy in `commit-a/source/get.json`)
- Registry id / version: 21st component id 924, demo id 1474 (manifest C44, S91-PO-5)
- Licence: MIT — explicitly listed as MIT on the public 21st.dev component page (`https://21st.dev/@Codehagen/components/pricing`, component id 924 / demo id 1474, matching the pinned `commit-a/source/get.json` payload sha256 `c46eddc854a8cd079f1a2edfc3a53a35db650348ff45640b82697f2a59f1b812`). Preserve upstream MIT attribution if redistributed.
- Commit A (S91 P12): `commit-a/upstream/` holds the original component (`component.tsx`), demo (`demo.tsx`) and registry files (`components/ui/{button,checkbox,label,switch}.tsx`) extracted verbatim from the `componentCode` / `demoCode` / `registryDependencies.filesWithRegistry` payload strings. No edits.
- Registry dependencies vendored from payload: button, checkbox, label, switch. Not in payload: `@/hooks/use-media-query` (harness shim `app/dev/vendor/_shadcn/use-media-query.ts`, dev only).
- Pinned npm dependencies (exact, from package.json/lockfile):
  - `@number-flow/react@0.6.2`
  - `canvas-confetti@1.9.4` (+ dev `@types/canvas-confetti@1.9.0`)
  - `framer-motion@15.0.1`
  - `lucide-react@1.87.0`
  - `class-variance-authority@0.7.1`, `@radix-ui/react-slot@1.5.0`, `@radix-ui/react-switch@1.4.1`
- Fidelity harness: `/dev/vendor/Codehagen__pricing` (dev only; 404 in production) renders the upstream demo; import specifiers are rewritten ONLY in the generated harness copy under `app/dev/vendor/_gen/`, never in `commit-a/`.
- Adaptation (Commit B) and delta table: `evidence/P12/delta-table.md` (governance 3.4); product component `app/(app)/packages/` (WO pricing view).

S93-PO-8: retrieval URL api_key redacted; component code unchanged.
