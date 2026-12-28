# LIFTER: start here

This is the single entry point for working on LIFTER. Read it before you open a
branch.

## Source of truth

- **GitHub `main`** (`sekiirro/LIFTER`) is the only source of truth. It is
  protected: changes land through pull requests with the required checks
  `validate`, `integration` and `storage` green. Nobody pushes to `main`
  directly, and force pushes and deletions are blocked.
- **Merging does not deploy.** Production releases are a separate, approved step
  (see [Release](#release)).

## Local layout

| Path                     | Purpose                                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| `D:/wt/lifter-main`      | Canonical clean checkout of `main`. Fast-forward only (`git pull`). Never edit or commit here.          |
| `D:/wt/<session>-<lane>` | One linked worktree per task, created from fresh `origin/main`.                                         |
| `~/.lifter/`             | Private, per-machine material: run evidence, briefs, recovery points. Never committed.                  |
| Ignored files            | Secrets (`.env*`, `.dev.vars`), licensed fonts, local stack identity. Never committed, never in briefs. |

The other worktrees share the Git data of the original checkout, so never
delete or move that checkout's `.git` while linked worktrees depend on it.

## Workflow for every change

1. Update the canonical checkout: `git -C D:/wt/lifter-main pull`.
2. Create an isolated worktree from fresh `origin/main`:
   `git -C D:/wt/lifter-main fetch origin && git -C D:/wt/lifter-main worktree add D:/wt/<session>-<lane> -b <session>/<lane> origin/main`,
   then run `npm ci` inside it.
3. Develop and test locally on your own Supabase stack (see
   [Local stacks](#local-stacks)). Keep one writer per file at a time.
4. Run the gates below, then push the branch and open a pull request. Keep PRs
   small and coherent (about 400–800 reviewable lines), and keep business
   changes separate from visual changes.
5. After review and a green CI run on the exact PR head, the PR is merged by the
   authorized merger.
6. Fast-forward the canonical checkout, then remove your worktree with
   `git worktree remove <path>` (never `--force`) once nothing in it is unique.

## Gates

Run these before you open or update a PR (full list in [README](../README.md)):

`npm run format:check` · `npm run typecheck` · `npm run lint` ·
`npm run check:design-tokens` · `npm run check:secrets` ·
`npm run check:migration-timestamps` · `npm test` · `npm run build` ·
`npm run ci:local` (integration, Playwright and Storage on your stack).

Never weaken tests, add skips, loosen assertions, suppress diagnostics or bump
baselines to make a gate pass. Fix the root cause.

## Local stacks

Each lane uses its own local Supabase stack, selected with
`LIFTER_SUPABASE_STACK` (see [docs/11-second-local-stack.md](11-second-local-stack.md)
and `scripts/local-stack.mjs`). Only reset or restart a stack that your lane
owns.

## Map of the project

| Topic                     | Where                                                                                                                                                                                                                                  |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture              | [02-architecture.md](02-architecture.md)                                                                                                                                                                                               |
| Design system (v5, Lab)   | [DESIGN.md](lifter-design-v5/DESIGN.md), [WORKFLOW.md](lifter-design-v5/WORKFLOW.md), [LAB-ADOPTION.md](lifter-design-v5/LAB-ADOPTION.md), [gate](09-frontend-design-gate.md), `npm run design:context`, `npm run check:design-tokens` |
| Feature specs             | `specs/<NNN-feature>/` (spec, plan, tasks)                                                                                                                                                                                             |
| Database schema           | `supabase/migrations/` (timestamped, append-only; versions must be valid clock times)                                                                                                                                                  |
| Requirements traceability | [01-traceability.md](01-traceability.md), [10-feature-tracker.md](10-feature-tracker.md)                                                                                                                                               |
| Agent workflow            | [08-agent-workflow.md](08-agent-workflow.md), [AGENTS.md](../AGENTS.md)                                                                                                                                                                |
| Production readiness      | [13-production-readiness.md](13-production-readiness.md), [15-pre-production-evidence-checklist.md](15-pre-production-evidence-checklist.md)                                                                                           |
| Security exceptions       | [SECURITY_EXCEPTIONS.md](SECURITY_EXCEPTIONS.md)                                                                                                                                                                                       |

## Project skills

Reviewed project skills are versioned in the repository: `.claude/skills/`
and `.agents/skills/` (pinned in `.agents/skills/P9-SKILLS-LOCK.json`). Add a
skill only after review, with its source and version recorded in the lock file.
Personal or global skill caches stay outside the repository.

Design skills and MCP tools follow `docs/lifter-design-v5/tools/TOOLS.md`, with the
approved versions in `design-system/skills-lock.json`. Never fabricate a tool result
or a skill verification.

## Release

Production deploys run only through the manual `Manual Cloudflare deploy`
workflow (`.github/workflows/deploy.yml`) on an approved full commit SHA, after
separate approval that names the SHA, migrations, backup, Auth configuration
(hosted email templates and redirects are configured outside migrations) and
rollback plan. Verify the deployed revision and health afterwards.
