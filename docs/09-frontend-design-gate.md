# LIFTER — Frontend Design Gate (Lab, v5)

Binding for every change to rendered UI in this Lab. Design direction comes from [DESIGN.md](lifter-design-v5/DESIGN.md) and [WORKFLOW.md](lifter-design-v5/WORKFLOW.md). This page lists what must be proven. It sets no style and no aesthetic score.

## Repository checks

- Tokens only: consume semantic tokens/CSS variables, no hard-coded colors/spacing/radii/fonts; the 55 v5 type roles are approved inside an assigned redesign's scope as locally scoped tokens ([how](lifter-design-v5/guides/type-and-language.md)), with global runtime tokens and untouched surfaces unchanged; workspace brand override does not alter success/warning/error tokens. Only exception: an experimental 44 to 72 px figure inside a visibly marked prototype that cannot ship.
- Accessibility: WCAG 2.2 AA, keyboard path, visible focus, screen-reader names/roles/live regions, touch targets, reduced motion; axe clean. Details: [accessibility](lifter-design-v5/guides/accessibility.md).
- States: loading, empty, error, success, disabled, pending, interaction (hover/active/focus), and sparse data.
- Copy: bilingual AR/EN from `lib/i18n/messages`, no hard-coded strings; trainer-authored content displayed as authored; generic security copy kept verbatim where specified.
- Tests: unit/e2e/axe coverage for changed UI; no new dependency without approval; `npm run check:design-tokens` and `npm run design:validate` remain repository checks. Known baseline violations are tracked and never used to weaken a gate. An assigned redesign may deliberately update tests that enforce obsolete visual styling, under the rule in [WORKFLOW](lifter-design-v5/WORKFLOW.md); functional, accessibility, security and business invariants stay covered, and no test is weakened merely to pass.

## Evidence

- New or fully redesigned page: at least 12 captures of equivalent states, 390×844, 1366×768 and 1920×951 × EN/AR × light/dark. Check 320 px reflow, and other widths by risk.
- Targeted or polish: the affected states before and after, plus at least one unaffected neighbour. A shared change covers every affected portal.
- Repair of one local defect: the same state before and after, plus one neighbour.
- Exercise the real task in the real shell. A screenshot does not prove keyboard use, persistence or motion.
- Record the revision, route, role, state, viewport, language and theme. Mark each check passed, failed, unverified or not applicable. Never report evidence that was not produced.

## Independent critique

Full redesigns and pivotal surfaces need the [critique](lifter-design-v5/review/CRITIC.md) before final acceptance.

- **Keep:** proceed to the remaining checks.
- **Refine:** address the material findings before final acceptance.
- **Restart:** blocks acceptance until the artistic direction is reconsidered.

One revision and one re-check, then open points go to the owner. Significant designer and critic disagreements go to the owner too. The owner has final aesthetic authority. Technical and accessibility failures block in every case. A missing critique means pending, not accepted.

Passing this gate is design acceptance. It is not approval to release.
