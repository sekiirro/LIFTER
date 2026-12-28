# LIFTER — Design authority (Lab)

Lab-only adoption of LIFTER Design System v5 (2026-12-23).

Start with [DESIGN.md](docs/lifter-design-v5/DESIGN.md) and [WORKFLOW.md](docs/lifter-design-v5/WORKFLOW.md), then open only the guides the task needs. Rendered UI passes the [frontend design gate](docs/09-frontend-design-gate.md).

Scope: this Lab repository only. Global runtime tokens and typography stay on the shipped `design-system/tokens.source.mjs` until a separate approved migration. The 55 type roles are approved for assigned redesign work, applied [locally within its scope](docs/lifter-design-v5/guides/type-and-language.md); other candidate values are proposals (compare with `npm run design:tokens-diff`). `docs/lifter-design/` (RC2) remains only as locked data for the design tools and has no creative, styling or aesthetic authority. Non-design repository rules (security, PC-TOUR-1 anchors, Next.js agent-rules block, governance) remain in force.

Adoption record, remaining conflicts and rollback: [LAB-ADOPTION.md](docs/lifter-design-v5/LAB-ADOPTION.md).
