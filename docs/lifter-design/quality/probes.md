# Reproducible checks • local pilot

Run the following inside the kit, outside the app, after reviewing the scripts.

| Tool | Evidence | Limit |
|---|---|---|
| npm run design:validate | Local Markdown targets, context paths and cycles, selected token references against snapshot, JSON parsing, type floors, motion ranges, shortcut overlap and rubric totals | No remote link, import graph or current repository verification |
| npm test | Routing cases and deliberately broken fixtures | No actual T3, Pi or role execution |
| node scripts/contrast.mjs | Opaque pairs on the pinned revision, tested before rounding at 4.5 | Does not evaluate alpha, gradients or custom tints |
| node scripts/type.mjs | Opt-in trial CSS printed to stdout | No font assets, build changes or automatic loading |
| scripts/inspect-type.mjs | Computed-style leads for visible text nodes | Syntax checked. Requires a separate Lab browser. Does not inspect shadow DOM, pseudo-elements or actual glyph shaping. |

From a trusted Playwright script next to the extracted kit, adapt the import path, navigate to the authorized fixture, wait for the state you intend to check, then run

```js
import { inspectType } from './scripts/inspect-type.mjs'
await page.evaluate(() => document.fonts.ready.then(() => true))
const observations = await page.evaluate(inspectType)
console.table(observations.findings)
```

Reproduce every finding. Verify real font resources, computed box and RTL at fresh load. A node index is valid only before a rerender. Intentional truncation still requires accessible disclosure. Record false positives. A zero count cannot establish accessible typography.
