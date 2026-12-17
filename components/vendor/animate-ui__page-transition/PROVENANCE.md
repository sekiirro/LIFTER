# Provenance: animate-ui__page-transition

- Source URL: https://animate-ui.com/docs/primitives/animate-ui/page-transition
- Demo URL: https://animate-ui.com/r/demo-animate-ui-page-transition.json
- Retrieved: 2026-12-05 (architect retrieval into `~/.lifter/p9/s91/src/animate-ui__page-transition/`; byte copy in `commit-a/source/`)
- Registry id / version: registry item components-page-transition
- Licence: MIT (see LICENSE.md in this directory)
- Commit A (S91 W0-S1): `commit-a/upstream/` holds the original component and demo code extracted verbatim (string payloads written byte-for-byte; plain source files copied byte-for-byte). No edits.
- Upstream files: `registry/components/page-transition/index.tsx`, `registry/components/page-transition/index.tsx`, `demos/animate-ui/page-transition.tsx`
- Registry dependencies (not vendored here): []
- Pinned npm dependencies (exact, from package.json/lockfile):
- `motion@14.14.0`
- `next@16.4.6`
- Fidelity harness: `/dev/vendor/animate-ui__page-transition` (dev only; 404 in production) renders the upstream demo; import specifiers are rewritten ONLY in the generated harness copy under `app/dev/vendor/_gen/`, never in `commit-a/`.
- Adaptation (Commit B) and delta table: written by the page task that uses this component (governance 3.4).

## Adoption (WO remediation UI-3, 2026-12-15)

- Used by `components/shell/wo/WoShell.tsx` for route content transitions (content area only; sidebar and TopBar stay static) via `components/animate-ui/page-transition.tsx`.
- Licence: MIT + Commons Clause, Copyright (c) 2025 Elliot Sutton. `LICENSE.md` and the copyright notice are kept intact. Internal product use only; the component is not sold or redistributed on its own. PO approval: "subject to compliance with its licence terms". Attribution recorded here; see `LICENCE-COMPLIANCE.md` (wo-remediation evidence UI-3).
- `prefers-reduced-motion`: the component's `useShouldReduceMotion` switches to its `instant` effect (no motion).

## Modifications (Commit B delta vs `commit-a/upstream/registry/components/page-transition/index.tsx`, recorded S96 step 4)

| #                                                          | Change in `components/animate-ui/page-transition.tsx`                                                                           | Reason                                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 1                                                          | Added an `instant` effect (opacity 1→1, duration 0) and use it instead of upstream `fade` when `prefers-reduced-motion` is set. | Reduced-motion users get no animation at all (WCAG 2.3.3 / Apple DS motion rule). |
| 2                                                          | Removed `viewTransitionClass` from the inline style; set `view-transition-class` in a `useLayoutEffect` after mount.            | React SSR does not serialize `viewTransitionClass`, causing a hydration mismatch. |
| No other changes; licence header and LICENSE.md unchanged. |
