> Lab adoption note (2026-12-22): Historical design guidance in this document is superseded by `docs/lifter-design-v5/` for Lab design work. Functional behavior, tenant customization, backend, security, business requirements and historical evidence remain in force; this note does not change deployed defaults.

# P9 Agent Task — <ID> <title>

- **Objective and scope**: <exact surfaces/routes; what is out of scope>
- **Inputs**:
  - approved references: references/<portal>.md (finals 1–3);
  - approved mockup: mockups/<portal>/<option>;
  - Design System: DESIGN.md V<n> at <sha>.
- **Skills to load** (from matrices/skill-responsibility.md; at most 4):
  - mandatory: <…>
  - task-specific: <…>

  DESIGN.md overrides any skill's aesthetic advice.

- **Motion and visual requirements**: <motion tokens/patterns; tools allowed for this task; reduced-motion behavior; assets and their placeholders>
- **Data**: synthetic datasets <states> on Stack <X> via the safe wrapper. Serving slot: <time> per matrices/serving-schedule.md.
- **Acceptance criteria**: <numbered, testable; linked to FR/RD IDs>
- **Evidence required**:
  - Agent Browser screenshots: role × AR-RTL/EN-LTR × light/dark × desktop/tablet/mobile × loading/empty/error/populated;
  - each screenshot before and after, beside the mockup frame;
  - axe report, performance numbers, test results.
- **Definition of Done**: 100% of the acceptance criteria are met with evidence. Any unmet criterion → report it as OPEN or BLOCKED; never claim Done. There is no time pressure, so take the time needed.
- **Never**: change business logic, permissions or RLS; use real data; add a dependency not in the ADR; invent design decisions (escalate gaps to the architect).
- **Final message**: results only, 150–250 tokens: outcomes, open/blocked criteria, evidence paths, SHAs.
