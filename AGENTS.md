<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Product-tour anchors (PC-TOUR-1, approved by the PO 2026-12-15)

- Any element a product tour may point at carries `data-tour="<area>-<thing>"`: lowercase, dash-separated, matching `^[a-z][a-z0-9]*(-[a-z0-9]+)*$` (e.g. `tab-workout`, `po-search`, `wl-add-exercise`).
- Anchor names are stable contracts. A redesign keeps the name on the equivalent element; removing or renaming one requires checking the tours that use it first.
- Never use a consequential control (pay, delete, publish, submit) as a `waitForClick` target. The tour runner never clicks anything itself.
