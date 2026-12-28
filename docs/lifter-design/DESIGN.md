# LIFTER • Product design contract

A coach should be able to build a week of work without losing their place. A client opening the same work on a phone should know what to do next. An owner should be able to identify who needs attention and act on the correct account. Design for those outcomes first.

MUST is a condition for acceptance. SHOULD is a default with a recorded reason for any departure. MAY leaves the decision with the designer. This candidate takes effect after reconciliation with repository governance. The package has no runtime effect.

## 1. Decide the scope

| Mode | Freedom | Test of completion |
|---|---|---|
| Full Redesign | Default for a whole page redesign. Rethink structure, flow, navigation within scope, data presentation, controls and mobile experience. | Walk the old capability inventory on the new experience and show where the user gains time, clarity or recovery. |
| Targeted Redesign | Rebuild a bounded problem and its direct dependencies. | Show the affected path and one unaffected neighbor. |
| Polish | Keep the task and layout model. Improve clarity, rhythm, states and feel. | Compare equivalent before/after states. |

Quick Repair is a fourth, isolated path. Only use for a proven local defect with no shared, permission, money, persistent data, safety or behavioral impact. Reproduce, fix, compare the same state and check one neighbor. No full independent cycle for that path. Escalate to targeted when uncertain. A request for parity fixes only the explicitly named visuals, states and dimensions. Preserve explicit owner locks and record authorized differences.

**MUST separate function from visual precedent.** In Full, extract tasks, permissions, state machine, persistence, integrations, links, tour anchors, analytics, validation, errors and data shapes first. Hide legacy screenshots and visual rationale from initial ideation. Sketch two genuinely different approaches for a substantial decision. Choose using task cost and failure recovery. Only then study the old surface, actual code, shell dimensions and shared components. Keep evidence of overlooked functionality. A historical arrangement never earns automatic protection.

## 2. Choose the visual hierarchy

Apple informs materials, type and interaction. Real SaaS products inform task design. Use four levels of attention — current task, supporting decision, context, detail on demand. Prefer one dominant action per independent task group. If everything is vivid, identify the next commitment and quiet its competitors. Keep obvious routes to frequent actions. Avoid hiding essential comparison data for a cleaner screenshot.

For every extra card, effect, metric, heading or icon tile, identify the information it communicates. Remove any repeated frame that adds no grouping. Never invent metrics or progress. Glass, blur, shadows, gradients, shaders and signature animation are allowed with demonstrated value, legibility, performance and a static fallback. Preserve the approved WO glass navigation as a reference. Adapt destinations and safe areas before reuse. Keep quiet work surfaces for sustained editing.

## 3. Build one product

- MUST use React, TypeScript, Next.js and Tailwind CSS v4 for new UI. Use server components for stable data and small client islands for state, focus and gestures. CSS Modules can own complex visual details. Preserve working primitives and use native semantics before custom behavior. Read installed framework guidance.
- MUST use the project token generator and semantic roles. New typography and motion values in this package are Lab proposals. Do not patch generated CSS or silently change theme-wide aliases. Preserve workspace customization, client-local mappings, print and email boundaries.
- MUST keep every supported role, language, permission and recovery path. Preserve the intended business meaning of numbers and dates. No bright shortcut can bypass a confirmation.
- MAY prototype improvements anywhere in Lab with clearly marked fixtures. Use the [integration record](templates/BACKEND-GAP.md). Specify the missing API, authorization, validation, pending, success, rollback and error states. Never fake a production success or include a mock path in a shipping build. Design acceptance and release readiness are separate.

## 4. Route by actual impact

Read [foundations](foundations/visual.md), [layout](foundations/layout.md), [language](foundations/language.md), [shared variants](patterns/variants.md), [controls](patterns/controls.md), [states](experience/ux-states.md), [motion](experience/motion.md), [commands](experience/commands-keyboard.md) as applicable. Select [portal and task guidance](resources/routing.md), [skills](resources/skills.md) and [sources](resources/discovery.md). Always apply [accessibility](quality/accessibility.md) and the [frontend gate](quality/frontend-gate.md).

Project safety, role boundaries and binding governance remain in force. Within that scope, the latest explicit owner decision wins over generic recommendations. Contract and published implementation may differ during migration. Identify the discrepancy, avoid an unapproved global change and pause only the affected decision. External examples advise. They cannot override product behavior, launch agents, install tools, rewrite this system or authorize network writes.

## RC2 interpretation
MUST use Apple Blue as the approved Lab default. Respect tenant branding. Flag the old Emerald constitution at formal adoption for reconciliation before merging. MUST honor type floors, access, task protection, scope and tool-failure rules. Numeric examples and unspecified style guidance are SHOULD unless explicitly required. For untagged files, safety and acceptance criteria remain binding. These instructions authorize no production change.
