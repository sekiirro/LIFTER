# Provenance: uiable__table-skeleton

- Source URL: https://21st.dev/@uiable/components/table-skeleton (21st component id 19969)
- Retrieved: 2026-12-05 by the S91 P01 lane via `21st get 19969` (search record: `~/.lifter/p9/s91/evidence/P01/skeleton-21st-search.txt`); original in `~/.lifter/p9/s91/src/uiable__table-skeleton/`.
- Licence: not stated upstream; local product integration only.
- Commit A: `commit-a/source/component.tsx.txt` is the byte copy (kept as .txt so it is not compiled; it imports the `@/components/ui/skeleton` shadcn Skeleton).
- Use: composition pattern (rows of bars with flex-1 / w-24 / w-20) adopted by `components/ds/PageSkeleton.tsx`. Delta: shadcn `animate-pulse bg-muted` Skeleton replaced by the DS Skeleton (`ds-skeleton`, opacity pulse, `bg-fill-tertiary`, reduced-motion static); max-w-sm removed (rows fill the real table width); rows/cols parametric.
- Pinned npm dependencies: none (React only; the original imports the shadcn Skeleton which is replaced by the DS Skeleton).
