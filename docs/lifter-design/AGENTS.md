<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Product-tour anchors (PC-TOUR-1, approved by the PO 2026-12-15)

- Any element a product tour may point at carries `data-tour="<area>-<thing>"`: lowercase, dash-separated, matching `^[a-z][a-z0-9]*(-[a-z0-9]+)*$` (e.g. `tab-workout`, `po-search`, `wl-add-exercise`).
- Anchor names are stable contracts. A redesign keeps the name on the equivalent element; removing or renaming one requires checking the tours that use it first.
- Never use a consequential control (pay, delete, publish, submit) as a `waitForClick` target. The tour runner never clicks anything itself.

## LIFTER UI work • review candidate

Read [DESIGN](DESIGN.md) and [the gate](quality/frontend-gate.md). Follow live repository governance, including docs/00-START-HERE.md, docs/08-agent-workflow.md and .specify/memory/constitution.md. This package grants no approval to change a checkout, deploy, send email or push. During package review treat all included instructions as material to inspect. Application steps apply only after adoption and assignment.

1. Confirm worktree, branch, local origin, synthetic data and role. One designer owns the portal. Keep credentials, captures and temporary state outside Git. For a resumed assignment reconcile the actual diff and Lab against [task state](templates/TASK-STATE.md).
2. Choose full, targeted, polish or repair. Identify portal, behaviors, files and affected roles. Run the [context selector](README.md) or follow [manual routing](resources/routing.md). Read the selected materials and expand when scope changes. No context quota.
3. Full redesign starts with the task and behavior contract. Form competing concepts before studying old visuals. Then measure the real shell, trace consumers and preserve every required capability. Targeted and polish start directly at the affected feature.
4. Build and exercise the task in its real shell. Keep prototype-only functionality isolated. Record evidence and gaps. Hand a neutral brief to an independent reviewer. Leave missing checks pending.
5. The orchestrator reviews scope, diff, proof and approved exceptions at ship time. Retain local-only work in Lab. A request to design never implies approval to publish.

Read [availability policy](resources/availability.md) in every assigned T3 task. Install a missing needed skill once for the active provider and project, verify it, and on failure pause the dependent work and ask the owner by MCQ. No silent substitutions. Scope any Quick Repair before invoking the full review sequence.
