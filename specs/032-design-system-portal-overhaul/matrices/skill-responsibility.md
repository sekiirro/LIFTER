# Skill responsibility matrix — P9 (spec 032)

**Version**: v1 (Phase 0–1 scope), 2026-11-30. Authored by the architect (S79-PO-12; FR-004).
**Authority rule**: DESIGN.md (V2 from Phase 5) is the **sole aesthetic authority**. Every skill below is advisory inside its single role, and on any conflict DESIGN.md wins. Before V2 exists, the audits judge against the current DESIGN.md and the PO decisions (S79-PO-10/12). They do not judge against any skill's taste.
**Adoption is staged**: a skill enters this matrix only after the architect has read its documentation in full and written a review in `research/skill-reviews/`. The reference skills (Phase 2) and the motion/visual skills (Phases 4–6) are read and added before those phases start. Until then they are **not adopted** and may not be loaded.

## Adopted (v1)

| Skill | Pinned source | Single role | Phases | Use exactly | Never |
|---|---|---|---|---|---|
| agent-browser (CLI 0.45.0 + core/dogfood guides) | vercel-labs/agent-browser @3f43a2a | **Evidence tool** | 1–11 | Named session per lane; `--allowed-domains localhost,127.0.0.1`; `set viewport` 1440×900 / 834×1194 / 390×844; `set media light\|dark [reduced-motion]`; `a11y --tags wcag2a,wcag2aa,wcag21aa,wcag22aa --json`; `vitals --json`; dogfood repro-first discipline | HAR, `network route`, unreviewed `--init-script`, echoing credentials, `doctor --fix` unattended |
| impeccable (v4.12.0) | pbakaus/impeccable @89dd7ea | **Critique + technical audit** | 1, 8–11 | `audit` (5 dimensions 0–4, P0–P3) and `critique` in delegated read-only mode (degraded banner, `Questions skipped: delegated run`); `detect --json` at 1440/834/390; craft-floor as a checklist; Operate mode for portals, Persuade mode for the public landing page | Signing in to an Impeccable account; enabling hooks; `new-work`/redesign flows that write or replace DESIGN.md/PRODUCT.md; `bolder`/`overdrive`/`delight` without architect instruction |
| better-interface + better-accessibility, -layout, -writing, -typography, -colors, -ui, -motion | jakubkrehel/skills @672ae44 | **Review hub + domain rule-checks** | 1, 5 (colors method), 8–11 | Screen/flow review in the fixed domain order; one ranked table (HIGH/MEDIUM/LOW; escalation triggers always HIGH); `Not reviewed` and `Not verified` stated honestly | Making taste findings against DESIGN.md choices |
| interface-review | jakubkrehel/skills @672ae44 | **PR-scoped UI review** | 8–10 | Every UI PR: Introduced/Regression/Pre-existing; blast-radius expansion; read-only (never check out) | Whole-repo audits (use better-interface) |
| hallmark (v2.0.0) | Nutlope/hallmark @04977e1 | **Anti-slop floor (rule-check)** | 1, 8–11 | `/hallmark audit <route>` with `sloplint --scope app --render --before --url` (read-only); Floor + app-screen gates as acceptance checks | Theme dealing, macrostructures, photo library, imagegen.mjs, install(-hook).mjs, TOGETHER_API_KEY |
| baseline-ui | ibelick/ui-skills @8185e64 | **Code-level rule-check** | 1 (code findings), 8–10 | `/baseline-ui <file>` on changed UI files; the stack lines bind only if ADR-0001 selects that stack | Overriding DS V2 motion tokens (its "no animation unless requested" is satisfied by DS V2) |
| taste-skill / design-taste-frontend (v2.5.1) | Leonxlnx/taste-skill @952435f | **"Generic / AI-made" critique lens; primary skill for the public landing page and the login brand moment only** | 1, 6 (landing/login), 11 | Its "Your eyes", one-system, keyboard/head and 320–1440 overflow/tap-size checklist applied by judgment | Its Stop hook; its gate/dealers on portal routes (marketing-page rules false-fail Operate screens); photos.mjs/icons.mjs network runs |

## Precedence for overlapping concerns

| Concern | Owner | Secondary (input only) |
|---|---|---|
| Aesthetic direction, tokens, components | DESIGN.md (V2) | — |
| Accessibility findings | better-accessibility (criteria) + agent-browser axe (evidence) | impeccable audit dim 1, hallmark Floor 6–7 |
| Contrast measurement and colour roles | better-colors | impeccable audit, baseline-ui |
| Layout, RTL mirroring, overflow | better-layout | impeccable audit dim 4, taste checklist |
| Copy (EN) | better-writing | — (Arabic copy follows S48-PO-4 Egyptian colloquial) |
| Typography mechanics | better-typography | hallmark Floor |
| Motion values | DS V2 motion tokens → better-motion defaults where silent | baseline-ui, impeccable craft-floor |
| Overall design quality score | impeccable critique (Nielsen /40) + audit (/20) | better-interface verdict |
| "Looks generated" detection | impeccable design-specificity verdict | hallmark sloplint, taste "Your eyes" |

## Severity mapping (audit reports)

P0 = blocks a task. P1 = an escalation trigger (better-interface) or a WCAG 2.2 AA failure. P2 = MEDIUM. P3 = LOW.

## Loading rule per task

Each brief names at most 4 skills from this table plus agent-browser. A skill not listed in the brief is not loaded.
