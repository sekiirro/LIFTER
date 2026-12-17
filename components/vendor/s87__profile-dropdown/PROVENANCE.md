# Provenance: s87__profile-dropdown

- Source URL: S87 mandatory vendored component (archived in s91/src/s87__profile-dropdown)
- Demo URL: S87 demo.tsx (archived in commit-a/source/demo.tsx)
- Retrieved: 2026-12-05 (architect retrieval into `~/.lifter/p9/s91/src/s87__profile-dropdown/`; byte copy in `commit-a/source/`)
- Registry id / version: 21st id 8507
- Licence: UNSTATED-UPSTREAM (not stated in retrieved upstream payload; local product integration only — blocked for external redistribution until upstream licence evidence is confirmed).
- Commit A (S91 W0-S1): `commit-a/upstream/` holds the original component and demo code extracted verbatim (string payloads written byte-for-byte; plain source files copied byte-for-byte). No edits.
- Upstream files: `component.tsx`, `demo.tsx`
- Registry dependencies (not vendored here): []
- Pinned npm dependencies (exact, from package.json/lockfile):
- `lucide-react@1.87.0`
- `next@16.4.6`
- Fidelity harness: `/dev/vendor/s87__profile-dropdown` (dev only; 404 in production) renders the upstream demo; import specifiers are rewritten ONLY in the generated harness copy under `app/dev/vendor/_gen/`, never in `commit-a/`.
- Adaptation (Commit B) and delta table: written by the page task that uses this component (governance 3.4).
- Harness deltas (in `app/dev/vendor/_gen/s87__profile-dropdown/` only; `commit-a/` untouched): F19: replaced external CDN fixture image URLs with local /dev-fixtures/avatar-placeholder.svg.
