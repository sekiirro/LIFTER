# LAB-ADOPTION — LIFTER Design System v5 (Lab only)

Adopted 2026-12-23 with the owner's written approval. Applies to `D:/wt/lifter-lab` only. This file and `REFERENCES.md` are Lab-local; every other file here matches the corrected v5 package.

## What is active

- Direction: `DESIGN.md` and `WORKFLOW.md` in this folder. Proof: `docs/09-frontend-design-gate.md`. Governance: constitution 1.22.0, Principle VIII.
- `docs/lifter-design/` (RC2) is locked data for `design:value`, `design:tokens-diff`, `design:validate`, `design:type`, `design:contrast` and `design:test`. It has no creative, styling or evaluation authority. Its own `CLAUDE.md` is excluded for Claude in `.claude/settings.json`, and `AGENTS.override.md` replaces its `AGENTS.md` for Codex.
- `npm run design:context` runs `scripts/design-context.mjs`, which lists v5 files only.

## Owner decisions in this adoption

- Chart time axes run left to right in Arabic and English (S83-PO-11).
- No numerical aesthetic score. The critique verdict binds: Keep, Refine or Restart. The owner has final aesthetic authority. Technical and accessibility failures always block.
- 44 to 72 px figures only in marked prototypes until a token is approved.
- Amendment, 2026-12-23: the 55 type roles are permanently approved for all assigned redesign work within its surface or component scope, applied as local tokens. Untouched surfaces and global runtime tokens stay unchanged.
- Amendment, 2026-12-23: an assigned redesign may deliberately update legacy tests that enforce obsolete visual styling. Functional, accessibility, security and business invariants stay covered, and tests are never weakened merely to pass.
- Amendment, 2026-12-25 (owner, with the visual acceptance of the Workspaces page): depth and gradients are one hue in several strengths that dissolves on every side; a workspace's colour stays inside its mark on pages that show several workspaces; semantic colours stay. `guides/surface-and-colour.md`, `guides/motion-and-touch.md`, `DESIGN.md` sections 2 and 4, `TASTE.md` and the boards `surfaces.png` and `colour.png` were corrected to say so. Three runtime tokens were added, `--light-faint`, `--light-lit` and `--light-strong`: strengths, so they follow any brand. The numbers are starting points, not limits. No approved page was restyled.
- Amendment, 2026-12-28 (owner): Apple Blue is the default for unbranded workspaces in all environments, Production included. Custom workspace branding is preserved.
- Full redesigns research components and interactions, 21st.dev first. Reuse is optional.
- Skills stay globally installed and are checked and repaired by `design:skills:check` and `design:skills:update`.
- Fabricated results, evidence or functionality are forbidden. Original design work is not restricted.

## Known and left in place

- Global runtime still uses the shipped type scale and flat, hairline-based primitives (`components/ds`, `design-system/tokens.source.mjs`). Code comments such as "no glass" describe that code; they are not design rules.
- `check:design-tokens` reports 894 baseline violations.
- `.codex/hooks.json` still shows the label "Checking RC2 design preflight". Changing that file could require the owner to approve the hook again.
- `design:value` labels type and motion data "RC2 CANDIDATE". That is where the data comes from, not a style instruction.
- `specs/015-forms-intake/fixtures/mandatory-intake-copy-ar.md` mentions an Emerald accent. It is a test fixture.
- `~/.lifter` design documents and the main checkout are unchanged and have no authority here.

## Updating or rolling back

Preserve `REFERENCES.md`, `TASTE.md` and this file when replacing the package. Backup, hashes and rollback script: `D:/wt/lifter-lab-backups/v5-install-20261223/`.
