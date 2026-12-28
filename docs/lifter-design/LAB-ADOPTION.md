> **Superseded 2026-12-23.** LIFTER v5 (`docs/lifter-design-v5/`) is the only design authority in this Lab. This file is the history of the RC2 adoption and its tooling. RC2 stays installed as locked data for the design scripts.

# LAB-ADOPTION — LIFTER Design System RC2 (Lab only)

Status: **Lab-only adoption, 2026-12-22.** Applies to the Lab repository at `D:\wt\lifter-lab` only. `D:\wt\lifter-main`, `D:\wt\s98-handoff-docs`, and production configuration are untouched. Runtime changes are limited to the two owner decisions in section 3.

This file is a Lab-local addition inside `docs/lifter-design/`. It is **not** part of the RC2 package manifest (`SHA256SUMS`); every packaged file remains byte-identical to the validated RC2 source. The package validator accepts extra files.

## 1. Source, copy and validation

- RC2 source package (review scratch copy): `C:\Users\NEW LAP\.t3\userdata\providers\antigravity\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32\antigravity-acp\brain\088c52f0-597c-4c44-8e02-c86806b3e67a\scratch\rc2\LIFTER-Design-System-RC2`.
- Installed copy: `docs/lifter-design/` (byte-identical; all 67 `SHA256SUMS` entries verified, `checked=67 bad=0`).
- Pre-adoption backup of every modified file: `D:\wt\lifter-lab-backups\rc2-pre-20261222-2109` with `MANIFEST.txt` (SHA-256 per file).
- RC2 validation before and after installation: `npm run design:validate` (exit 0) and `npm run design:test` (exit 0; 58/58 tests). `npm run design:context -- full tp editor drag prototype`, `npm run design:context -- targeted wo table bulk shared`, `npm run design:context -- repair cp type`, `npm run design:type`, `npm run design:contrast` and `npm run design:tokens-diff` were also exercised from Lab (exit 0). Package `package.json` was never copied over the app manifest; its scripts were namespaced into the root manifest.
- Design authority entry for Lab: `docs/lifter-design/AGENTS.md` and `docs/lifter-design/DESIGN.md`; root `DESIGN.md` points to the adopted entry; root `AGENTS.md`, `CLAUDE.md` and `GEMINI.md` carry additive pointers.

## 2. Governance amendment (owner-authorized, Lab-only)

- `.specify/memory/constitution.md`: version 1.21.0 (MINOR; from 1.20.0), last amended 2026-12-22, Principle VIII only. Default brand in Lab is Apple Blue with tenant workspace customization and WCAG 2.2 AA contrast preserved; design authority is the installed RC2 package; the Frontend Design Gate redirects to the RC2 gate and rubric. Non-design principles, security rules, merge gates, workflow rules and prior amendment history are unchanged.
- Authority: explicit repository-owner authorization for this Lab adoption, required by RC2 `review/ADOPTION.md` for the stale Emerald constitution. Production adoption still requires the normal governance amendment process.
- `docs/09-frontend-design-gate.md` is now a redirect to `docs/lifter-design/quality/frontend-gate.md` and `docs/lifter-design/quality/review-rubric.md`; valid repository checks (tokens-only, accessibility, states, copy, evidence, tests, no new dependency) are preserved.
- `docs/02-architecture.md` UI/Design System row, `docs/08-agent-workflow.md`, `docs/00-START-HERE.md`, `README.md` design section, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` and root `DESIGN.md` point to the adopted workflow and list the namespaced scripts: `design:validate`, `design:context`, `design:type`, `design:contrast`, `design:test`, `design:tokens-diff`.
- `eslint.config.mjs` ignores the installed RC2 package (`docs/lifter-design/**`) so its byte-identical scripts are not linted as application code; the package is reference material, not app runtime.
- Historical records kept intact with a one-line banner (`HISTORICAL — superseded for design by docs/lifter-design (RC2). Do not use as design guidance.`) at the top: `docs/04-changes-and-questions.md`, `docs/p09w/PRE-DESIGN-AUDIT.md`, `specs/002-design-system/spec.md`, `plan.md`, `research.md`, `data-model.md`, `quickstart.md`, `tasks.md`, `contracts/ui-contract.md`. Later passes added the same kind of design-only notice to the remaining 002, 014, 020 and 032 records and `docs/p18w/PRE-DESIGN-AUDIT.md` (see section 5). No history text was rewritten.

## 3. What was not changed

- No page was redesigned. No migration, workflow or dependency was changed, no npm package was installed, and the existing `supabase/config.toml` isolation diff is preserved.
- Runtime changes for the owner decisions of 2026-12-22 (Lab only):
  - **Apple Blue fallback.** `components/ui/BrandScope.tsx`, `lib/design/tokens-css.ts`, `lib/documents/registry.ts`, `components/branding/RegistrationBrand.tsx`, `app/login/page.tsx`, `app/register/[token]/page.tsx` and four CSS modules (payroll, bottom bar, popover menu, finalize month). Custom workspace colours are unchanged. Unbranded document exports that use the workspace colour now use Apple Blue.
  - **Scoped glass and shaders.** `tests/unit/tokens-generated.test.ts` now requires a scoped surface and a static fallback instead of banning effects. No effect was added to any page.
  - `specs/014-workspace-branding/spec.md` records the fallback; `scripts/design-tokens-baseline.json` lost 18 stale emerald allowances.
- Root `package.json` received targeted script entries only; `<!-- BEGIN:nextjs-agent-rules -->` and PC-TOUR-1 sections in `AGENTS.md` are preserved verbatim.
- `scripts/design-tokens-diff.mjs` is informational only: it reads RC2 `foundations/token-reference.json`, `typography.json`, `motion.json` and `design-system/tokens.source.mjs`, writes nothing, and always exits 0. No CSS/TS/DTCG regeneration was run.
- Known baseline repository checks were recorded before this adoption and are unchanged after it: `npm run check:design-tokens` exits 1 with 894 pre-existing token violations (baseline file unchanged); full `npx vitest run` had 3 failed files / 5 failed tests in local-stack contract tests (`tests/unit/local-stack-d.test.ts`, `tests/unit/local-stack-profile-parity.test.ts`, `tests/unit/second-local-stack.test.ts`, including `Invalid local Supabase stack config` at `scripts/local-stack.mjs:100`) and 605 passed files / 6133 passed tests; isolated `second-local-stack.test.ts` has 2 of those failures. These come from the pre-existing Lab `supabase/config.toml` isolation diff and are not caused or hidden by this adoption. `npx tsc --noEmit`, `npm run lint` and `npm run format:check` pass (after ignoring the installed package in lint and formatting the new diff script).

## 4. Pending candidate migration (tokens, type, motion)

- Colour snapshot in RC2 matches the shipped runtime token source (see `npm run design:tokens-diff`), while status/candidate-intent mappings are proposals.
- RC2 typography has role-based candidates (55 roles across desktop/mobile and en/ar) and RC2 motion has candidate scale/timing/curves/springs; neither is applied to runtime. Mapping roles, regenerating CSS and DTCG through the repository token generator, comparing aliases and migrating callers remain separate approved runtime work.
- Requirement: runtime keeps `design-system/tokens.source.mjs` and generated CSS until that migration lands. Do not patch generated CSS or silently change theme-wide aliases.

### Exact value lookup (binding Lab rule, 2026-12-22)

Any exact type, colour, spacing, radius, motion or control value must come from `npm run design:value -- <name> [name...]` run in this session (in its own command, not joined with other output). If a name has no match, run it again with a plain word such as `button` or a name it lists. If there is still no match, say so or ask. Never guess, recall from memory or infer from a similar name, and do not print whole source files, because long output gets cut off. State whether the value is a **shipped runtime token** or an **RC2 candidate** (not yet applied to runtime). Do not quote a single role's values inside policy docs; always look up the active role directly:

| Property | Source of exact value | Status | Lookup method |
| --- | --- | --- | --- |
| Type role by profile (`desktop`/`mobile`) and language (`en`/`ar`) | `docs/lifter-design/foundations/typography.json` (`roles.<role>.<profile>.<lang>`) | RC2 Lab candidate (not applied to runtime) | `npm run design:value -- <role>`. `npm run design:type` prints all opt-in trial CSS (`[data-lifter-type="<role>"]:lang(<en|ar>)`). |
| Shipped runtime type scale | `design-system/tokens.source.mjs` (`typeScale`, `typeScaleAr`), generated to `app/design/tokens.css` | Shipped runtime token | HIG style keys (`ios`/`macos` x `en`/`ar`); zero name overlap with RC2 role IDs (`npm run design:tokens-diff`). |
| Font stacks | `design-system/tokens.source.mjs` (`fonts`), generated to `app/design/tokens.css` | Shipped runtime token | Read `fonts` (`latin`, `rounded`, `arabic`, `arabicRounded`, `mono`); usage policy in `docs/lifter-design/foundations/visual.md`. |
| Colour & semantic intent | `design-system/tokens.source.mjs` (`app/design/tokens.css`); RC2 snapshot/proposed `candidateIntent` in `docs/lifter-design/foundations/token-reference.json` | Shipped tokens + RC2 intent proposals | Look up live CSS variables in `tokens.source.mjs`; run `npm run design:contrast` for contrast snapshot and `npm run design:tokens-diff` for diffs. |
| Motion (durations, curves, springs) | `docs/lifter-design/foundations/motion.json` (RC2) and `design-system/tokens.source.mjs` (`motion`, runtime) | RC2 candidate vs shipped runtime | Compare both via `npm run design:tokens-diff`; guidance in `docs/lifter-design/experience/motion.md`. |
| Control sizes & touch targets | `docs/lifter-design/patterns/controls.md` (reference CSS px) and `design-system/tokens.source.mjs` (`control`, runtime) | RC2 guidance + shipped runtime | Check fine pointer vs touch row for the control type. |

On Windows PowerShell 5.1, read files separately with `-Encoding UTF8` (or use Node / native Read tools). Chaining many files in one unencoded `Get-Content` call corrupts non-ASCII text (Arabic MCQ text and symbols) and increases the risk of stopping before following pointers.

### Mandatory design skill verification (binding Lab amendment, 2026-12-22)

This rule is the single full statement referenced by `AGENTS.md`, `CLAUDE.md` and `GEMINI.md`:

1. **Pre-work check and load proof.** Before any design, UI or frontend work, pick the skills the task needs from `docs/lifter-design/resources/skills.md`, run `npm run design:skills:check -- --provider <claude|codex|pi> [skill...]`, and confirm each skill is actually loaded in this session by opening every `SKILL.md` path the check prints. The check compares the files with `design-system/skills-lock.json` but does not load them. A folder existing on disk or a zero exit code alone is **not** proof. Exit codes distinguish OK, missing/outdated/divergent, and could-not-verify.
2. **Automatic update on drift.** If a needed skill is missing, outdated or divergent, run `npm run design:skills:update -- --provider <claude|codex|pi> [skill...]` automatically with **no** preliminary permission question, read what changed, run the check again, and refresh or restart provider discovery if the provider requires it.
3. **Failure stops dependent work.** If the update, verification or session loading fails, stop the dependent design work immediately and ask the owner one multiple-choice question in the exact format from `docs/lifter-design/resources/availability.md`. No silent fallback or substitute skill.
4. **Evidence.** Record each needed skill's name, version/revision (from `design-system/skills-lock.json`), resolved path and verification result in the task's evidence.
5. **Global install authorization & safety.** Global installation of the approved skill set is explicitly owner-authorised (2026-12-22) and overrides the "avoid global" wording in `docs/lifter-design/resources/availability.md`. Every other rule in `availability.md` stays in force, including inspecting skill content and never running fetched scripts blindly. Updated skills remain **advisory**: RC2 wins on every conflict, and no skill may rewrite `DESIGN.md`, tokens or `docs/lifter-design/`.
6. **Read-only reviews.** Read-only reviews that perform no design work need the check only for the skills they actually use.
7. **Installed versions.** Recorded in `design-system/skills-lock.json` (do not duplicate version tables here).

### Automated preflight (2026-12-23)

`scripts/design-preflight.mjs` runs before file edits. For `*.css`, `*.scss`, `*.tsx` and `*.jsx` under `app/` and `components/`, and for `design-system/`, it blocks the edit until the session log shows an approved skill was opened and its files match the lock. It also blocks edits that add a hex or rgb colour, a px font size or line height, or a `var(--…)` token before `design:value` has run. Other files pass.

- Claude: `.claude/settings.json`, enforced when Claude starts at the Lab root.
- Pi: `.pi/extensions/design-preflight.ts`, enforced.
- Codex: `.codex/hooks.json`, active only after the owner trusts the project and approves the hook with `/hooks`.
- Not covered: files written through shell commands, and spacing, radius or motion literals. The written rules above still apply to those.
- Codex lists each approved skill once because the 15 Lab copies are disabled by path in `~/.codex/config.toml`. Rollback: `D:/wt/lifter-lab-backups/rc2-preflight-20261223/RESTORE.md`.

## 5. Precedence and conflicts

Resolved in the Lab:

| Source | What loaded or enforced it | Resolution |
| --- | --- | --- |
| Constitution Section VIII (Emerald, old gate, escalate every UI decision) | Repository governance | Amended to RC2 (section 2). It is the only constitutional rule that governs visual design. |
| Main's Claude memory (old design rules) | Claude picks its memory folder by Git repository, and the Lab was a worktree of `lifter-main` | With owner approval on 2026-12-23, the Lab became its own Git repository at the same path, with the same branch, HEAD, remote and uncommitted changes. Claude now loads `~/.claude/projects/D--wt-lifter-lab/memory` from every Lab folder and from new worktrees of the Lab, with no settings file. The earlier per-folder settings files and their script are removed. Old design entries carry superseded notices. |
| Global design skills | Provider skill discovery | Root `AGENTS.md`, `CLAUDE.md` and `GEMINI.md` make them advisory under RC2 and enforce the mandatory skill check/update rule above. |
| Same-named global `frontend-design` copy | Pi, Codex and Claude skill discovery | Project and user copies are aligned to the official version tracked in `design-system/skills-lock.json`. Entry files still require verifying the loaded `SKILL.md` text against the lock (because Claude's Skill tool can select the user copy). |
| Pi ignored `.agents/skills` in the Lab | Pi project trust | `D:\wt\lifter-lab` added to `~/.pi/agent/trust.json`. Pi RPC `get_commands` lists 15 Lab skills with trust and 0 without it. |
| Global `impeccable` hooks | `~/.codex/hooks.json`; the same hook is also defined in `~/.claude/settings.local.json` | Disabled for the Lab by `.impeccable/config.json`. With a flawed sample file, both copies report findings without that config and nothing with it, for edit and stop events. Manual detector runs still work. |
| Project design skills with rules that conflict with RC2 (`baseline-ui`, `hallmark`, `impeccable`, `design-taste-frontend`, `better-*`, `interface-review`) | `.agents/skills`, discovered by Codex, Pi and OpenCode | The files match upstream, except for the exclusions in the next row. `AGENTS.md`, `CLAUDE.md` and `GEMINI.md` make every skill advisory under RC2 and forbid any skill or hook from rewriting `DESIGN.md`, tokens or this folder. |
| `hallmark` and `design-taste-frontend` ship hook installers, scripts and media | Upstream packages | Installed without those files, and without the `hooks` block in `design-taste-frontend`. The other 28 match upstream exactly. |
| Product brief: "dark/monochrome with lime-green accents" | `LIFTER_Claude_Files/LIFTER_BRD_PRD_Claude_Master.md` | Superseded note under the paragraph. The `.docx` original is unedited. |
| "No glass, no Lime, no shader" authority text | `design-system/tokens.source.mjs`, `scripts/generate-design-tokens.mjs` and its generated CSS comment | Comments replaced; no token value changed. |
| Historical design records in specs 002, 014, 020 and 032, and in specs 009 to 032 where they carried design rules, the `docs/p*w` page records and `docs/04` | Read during feature work | Design-only superseded notices. Functional, tenant-branding, security and business requirements stay in force. |

Known and left in place:

- `specs/015-forms-intake/fixtures/mandatory-intake-copy-ar.md` mentions an "Emerald accent". It is a test fixture and was not edited.
- `specs/032-design-system-portal-overhaul/decisions/s88-po-10.verbatim.txt` is a verbatim owner record. Its companion decision file carries the notice.
- Code comments that describe one component as having "no glass", and `lib/platform-owner/themes.ts`, which leaves lime out of its theme presets, describe current behavior and were not changed.
- Four older screenshot tests cover 8 view combinations, fewer than the 12 the RC2 gate requires. They do not replace the RC2 gate.
- `~/.lifter` design documents, `D:\wt\s98-handoff-docs` and main's design files are unchanged and non-authoritative for Lab design.
- The Lab no longer shares local branches with `lifter-main`. Move work between them by fetching or pushing. `lifter-main` still lists the Lab in `git worktree list`; that stale entry is kept for rollback, so do not prune or remove it.

The searches covered templates, `.github`, scripts, hooks, docs, specs, skills and the user-level Claude, Codex, Pi, OpenCode and Gemini instruction files. No user-level instruction file exists for any of these providers, and Git has no custom hooks. All 135 memory files, 486 Markdown files, the constitution and all 15 project skills were classified; documents without design terms were checked by keyword only, and global skill bodies were not reviewed one by one.

## 6. Verification

Fresh sessions received neutral questions and a written design task that named neither RC2 nor the expected values.

| Provider | Prior matrix (`root`, `app/`, `components/`, `app/api/`) | 2026-12-22 fresh-session check (`root` + `lib/`, 2 neutral questions) | Launched from T3 (Lab root) |
| --- | --- | --- | --- |
| Codex | Pass in all four | Pass 4/4 (exact `buttonPrimary`, `tableHeaderSortable`, `formLabel`; shipped vs candidate labeled) | Pass on 2026-12-23 after fixes: GPT-6 Luna 2/2 and GPT-6.2 Sol 1/1 on the final files. Earlier Luna rounds failed on lookups or skipped the skill check |
| Claude | Pass in all four; Lab memory loaded | Pass 4/4 with a folder permission that has since been removed. After the repository change, nine Lab folders load Lab memory and `lifter-main` still loads its own | Pass 3/3 on 2026-12-23; Lab memory loaded |
| Pi | Pass in all four | Pass 4/4 (exact values & shipped vs candidate labeled) | Pass 2/2 on 2026-12-23 for authority, type and skills. One session misquoted one surface colour it had not looked up |
| OpenCode | Not tested, excluded by the owner | Not tested, excluded by the owner | Not tested, excluded by the owner |

The first Pi matrix run was cut off by a 90-second limit in the test script, not by a discovery or instruction fault. The rerun allowed seven minutes per session.

Checks: 67 of 67 package hashes match; design scripts, 58 design tests, TypeScript, lint, formatting and the token generator check pass. Vitest has 6,157 passes and the 5 baseline local-stack failures (2026-12-23). `check:design-tokens` reports the 894 baseline violations.

Not verified: RC2 visual output, since no UI was changed, and MCP servers, which RC2 requires to be checked in the active provider when a task needs one. All 30 RC2-approved design skills are installed globally and tracked in `design-system/skills-lock.json`. Whole-repository catalogs, documentation-only registry entries and `Ilm-Alan/frontend-design` are not installed.

Evidence: `D:/wt/lifter-lab-backups/rc2-rules-memory-20261222/` (2026-12-22 backups, 15-folder Claude `memory_paths` probes, 12 fresh-session raw outputs + `claude-lib` rerun), `D:/wt/lifter-lab-backups/rc2-terra-evidence-20261222/` (prior Codex/Claude matrix, check logs), and `D:/wt/lifter-lab-backups/rc2-review-evidence-20261222/` (prior Pi rerun, OpenCode).

## 7. Rollback (not executed)

Check for later edits you want to keep before each step.

1. Identify the adoption-specific changes from the backup manifests and restore only those changes after checking for later work. Do not restore the entire working diff: it includes independent changes, including Lab database isolation and concurrent runtime work. Copies of earlier states are in `D:/wt/lifter-lab-backups/`.
2. Delete the files the adoption created: `CLAUDE.md`, `GEMINI.md`, `scripts/design-tokens-diff.mjs`, `scripts/design-value.mjs`, `scripts/design-skills.mjs`, `design-system/skills-lock.json`, `tests/unit/design-value.test.ts`, `tests/unit/design-skills.test.ts`, `docs/lifter-design/`, `.impeccable/`, `.agents/skills/frontend-design/` and `.claude/skills/frontend-design/`.
3. Restore the entry-file edits from `D:/wt/lifter-lab-backups/rc2-rules-memory-20261222/before/`. To make the Lab a worktree of `lifter-main` again, first fetch any Lab commits into `lifter-main`, then move `D:/wt/lifter-lab/.git` aside, put `D:/wt/lifter-lab-backups/rc2-memory-central-20261222/old-dot-git` back as `D:/wt/lifter-lab/.git`, and run `git status`. Claude then loads main's memory unless `autoMemoryDirectory` is set again in `.claude/settings.local.json`.
4. Remove only the `D:\wt\lifter-lab` entry from `~/.pi/agent/trust.json`.
5. Global skills: follow `D:/wt/lifter-lab-backups/rc2-skills-install-20261222/RESTORE.md`.
6. Delete the Lab-only memory folder `~/.claude/projects/D--wt-lifter-lab/memory`. Never touch `D--wt-lifter-main`.
7. Remove the "LIFTER lab" project from T3 if it is no longer wanted.

The resulting working tree may still contain independent changes; compare it with the pre-adoption state and later work rather than expecting a specific status.
