# Provenance — rhllom/cinematic-theme-switcher

- Source: https://21st.dev/@rhllom/components/cinematic-theme-switcher (registry component id 9363; component id 6262)
- Retrieved: 2026-12-04 using `env -u API_KEY_21ST npx -y @21st-dev/cli@latest get 9363 --json`.
- Raw response: `C:/Users/NEW LAP/.lifter/p9/s89/src/rhllom__cinematic-theme-switcher/retrieval.json` (unmodified); byte-identical component and demo text are stored as `default.tsx.txt` and `demo.tsx.txt`.
- Author: rhllom. Public component. The retrieval response does not state a separate license; no license was inferred. Attribution is retained here.
- Upstream files: `upstream/CinematicThemeSwitcher.tsx` is the component with import-specifier-only rewrites (`framer-motion` → `motion/react`; `next-themes` → local `theme-adapter`). `upstream/demo.tsx` changes only the component import path to the adjacent runnable copy. The adapter provides a minimal theme context for the isolated demo.
- Upstream package declarations: `next-themes`, `lucide-react`, `framer-motion`; repository runtime uses existing `motion` and `lucide-react`, so no dependency or lockfile changes were made.
- Fidelity harness: `/dev/vendor/rhllom-cinematic-theme-switcher` renders `upstream/demo.tsx` through `UpstreamDemoHarness` and is unavailable in production.
