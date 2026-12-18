# Provenance: s87__select

- Source URL: S87 mandatory vendored component (archived in s91/src/s87__select)
- Demo URL: S87 demo.tsx (archived in commit-a/source/demo.tsx)
- Retrieved: 2026-12-05 (architect retrieval into `~/.lifter/p9/s91/src/s87__select/`; byte copy in `commit-a/source/`)
- Registry id / version: 21st id 627
- Licence: UNSTATED-UPSTREAM (not stated in retrieved upstream payload; local product integration only — blocked for external redistribution until upstream licence evidence is confirmed).
- Commit A (S91 W0-S1): `commit-a/upstream/` holds the original component and demo code extracted verbatim (string payloads written byte-for-byte; plain source files copied byte-for-byte). No edits.
- Upstream files: `component.tsx`, `demo.tsx`
- Registry dependencies (not vendored here): []
- Pinned npm dependencies (exact, from package.json/lockfile):
- `framer-motion@15.0.1`
- `lucide-react@1.87.0`
- Fidelity harness: `/dev/vendor/s87__select` (dev only; 404 in production) renders the upstream demo; import specifiers are rewritten ONLY in the generated harness copy under `app/dev/vendor/_gen/`, never in `commit-a/`.
- Adaptation (Commit B) and delta table: written by the page task that uses this component (governance 3.4).
- Harness deltas (in `app/dev/vendor/_gen/s87__select/` only; `commit-a/` untouched): F08: bezier string "0.65, 0, 0.35, 1" -> numeric tuple [0.65, 0, 0.35, 1] for installed Motion API.
