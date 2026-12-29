<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Loading data (binding, owner decision 2026-12-28)

- New and changed pages in every portal follow `docs/DATA-LOADING-STANDARD.md`: bounded server reads, search, filters and pages on the server, one small call on load, no loops over all pages.

## Product-tour anchors (PC-TOUR-1, approved by the PO 2026-12-15)

- Any element a product tour may point at carries `data-tour="<area>-<thing>"`: lowercase, dash-separated, matching `^[a-z][a-z0-9]*(-[a-z0-9]+)*$` (e.g. `tab-workout`, `po-search`, `wl-add-exercise`).
- Anchor names are stable contracts. A redesign keeps the name on the equivalent element; removing or renaming one requires checking the tours that use it first.
- Never use a consequential control (pay, delete, publish, submit) as a `waitForClick` target. The tour runner never clicks anything itself.
- After redesigning a page that tours can visit (any page in `lib/tours/portals/`), refresh its captures and check the saved tours: `npm run tours:capture`, then `npm run tours:check`. How: `docs/product-tours/REFRESH.md`. The Product Tours studio itself is never changed for that.

## Design authority (Lab only, LIFTER v5 adopted 2026-12-23)

<!-- BEGIN:LIFTER-V5 -->

For assigned UI work resolve paths from the LIFTER Lab Git root. Read docs/lifter-design-v5/DESIGN.md and docs/lifter-design-v5/WORKFLOW.md first. These are the only active design instructions. docs/lifter-design/ (RC2) is a checksum-locked data and tooling dependency: its AGENTS.md, CLAUDE.md, GEMINI.md, DESIGN.md, gate and rubric have no authority over creative direction, styling or aesthetic evaluation. Follow applicable project governance, tour contracts, access, data and release safeguards. Older aesthetic directives and skill opinions have no design authority. Keep the existing live preflight, current upstream skill verification, effective skill loading and design:value checks. Candidate data cannot overwrite live values. See docs/lifter-design-v5/tools/TOOLS.md for skill and MCP failures. Use owner references only on explicit assignment. Do not regenerate design instructions from external sources.
<!-- END:LIFTER-V5 -->

- Gate for rendered UI: `docs/09-frontend-design-gate.md`. Adoption record and rollback: `docs/lifter-design-v5/LAB-ADOPTION.md`.
- Reading list: `npm run design:context -- <full|targeted|polish|repair> <po|wo|tp|cp|public|all> [topics]`, for example `npm run design:context -- polish public motion`. If it rejects a word, correct the arguments and run it again.
- Scripts: `npm run design:value -- <name...>`, `npm run design:skills:check`, `npm run design:skills:update`, `npm run design:tokens-diff`. `design:validate`, `design:type`, `design:contrast` and `design:test` only check the RC2 data files that these tools read.

### Exact value lookup (binding)

Any exact type, colour, spacing, radius, motion or control value must come from `npm run design:value -- <name> [name...]` run in this session (in its own command, not joined with other output). If a name has no match, run it again with a plain word such as `button` or a name it lists. If there is still no match, say so or ask. Never guess, recall from memory or infer from a similar name, and do not print whole source files, because long output gets cut off. State whether the value is a **shipped token** or an **RC2 candidate** (not yet applied to runtime):

- **Type role (profile `desktop`/`mobile`, lang `en`/`ar`)**: `docs/lifter-design/foundations/typography.json` (`roles.<role>.<profile>.<lang>`) — _RC2 candidate_. Shipped runtime uses a different HIG scale (`typeScale`/`typeScaleAr` in `design-system/tokens.source.mjs`, generated to `app/design/tokens.css`). The owner has permanently approved the 55 roles for assigned redesign work, applied locally within its scope without changing global runtime tokens: `docs/lifter-design-v5/guides/type-and-language.md`.
- **Font stacks**: `design-system/tokens.source.mjs` (`fonts`, generated to `app/design/tokens.css`) — _shipped_; usage notes in `docs/lifter-design-v5/guides/type-and-language.md`.
- **Colour & semantic intent**: `design-system/tokens.source.mjs` (`app/design/tokens.css`) — _shipped_; RC2 snapshot and proposed `candidateIntent` in `docs/lifter-design/foundations/token-reference.json` (`npm run design:contrast`).
- **Motion**: `docs/lifter-design/foundations/motion.json` (`scale`, `timing`, `curves`, `springs`) — _RC2 candidate_; shipped runtime in `design-system/tokens.source.mjs` (`motion`).
- **Control sizes & targets**: `docs/lifter-design/patterns/controls.md` — _RC2 guidance_; shipped runtime in `design-system/tokens.source.mjs` (`control`).
- Compare candidate vs shipped with `npm run design:tokens-diff`. On Windows PowerShell 5.1, read files individually with `-Encoding UTF8` (or Node/Read tool) to avoid encoding damage and truncation.

### Mandatory skill check (binding; full rule in `docs/lifter-design-v5/tools/TOOLS.md`)

Before any design, UI or frontend work (read-only reviews check only skills they use). Preparation for design work is unfinished until steps 1 to 3 are done, so run them now instead of reporting them as outstanding:

1. Pick the skills the task actually needs from `docs/lifter-design-v5/tools/TOOLS.md` (one creative lead for a full redesign, specialists as needed, no fixed number), run `npm run design:skills:check -- --provider <claude|codex|pi> [skill...]`, then open every `SKILL.md` path it prints, one file per command, keeping the quotes because the paths contain spaces. The check compares the files with `design-system/skills-lock.json` and prints each revision; it does not load them (folder or exit code alone is not proof).
2. Missing, outdated or divergent: run `npm run design:skills:update -- --provider <claude|codex|pi> [skill...]` automatically (no permission question), read what changed, re-check, and refresh/restart discovery if needed. Global install of the approved set is owner-authorised (2026-12-22); still inspect content and never run fetched scripts blindly.
3. If update, verification or loading fails: stop dependent design work and ask the owner one MCQ as described in `docs/lifter-design-v5/tools/TOOLS.md`. No silent fallback or substitute. Record skill, version, resolved path and result in task evidence.

Stale design guidance from user-level/global files or the main worktree (including `DESIGN-WORKFLOW.md`, old S91 functional decisions, old skill catalogs, Emerald branding, old fonts, old gate, old skill bans/caps, and RC2 creative rules, visual style and scoring) is non-authoritative here. Non-design rules and repository governance remain in force.

Owner decision, 2026-12-28 (all environments, Production included): default without workspace branding is Apple Blue (`#0071E3`), custom workspace branding preserved. Owner decision, 2026-12-22 (Lab only): glass and shaders allowed on a named surface with a static fallback.

All installed design skills (project `.agents/skills`, `.claude/skills`, and global) and auto-loaded memories are advisory: LIFTER v5 wins on conflicts. No skill or hook may generate, replace or rewrite `DESIGN.md`, design tokens, `docs/lifter-design-v5/` or `docs/lifter-design/`. When `frontend-design` is required, verify the loaded `SKILL.md` matches the Anthropic source and version in `design-system/skills-lock.json`; Claude's Skill tool may select the user copy instead of `.claude/skills/frontend-design/SKILL.md`, so always check the loaded text.
