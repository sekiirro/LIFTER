# lavikatiyar__activity-stats-card

- Source: https://21st.dev/@lavikatiyar/components/activity-stats-card
- Retrieved: 2026-12-04 from `C:/Users/NEW LAP/.lifter/p9/s89/src/lavikatiyar__activity-stats-card/get.json`.
- Author: LaviKatiyar (@lavikatiyar). Component record id 7797; registry component id 5145; no semantic version was supplied. Published 2025-09-19.
- License: not stated in the retrieved registry response or public component page; 21st.dev does not state a blanket license on this listing.
- Dependencies reported by the source: `framer-motion`, `lucide-react`. Existing pins: `motion` 14.14.0 and lucide-react (lockfile pin); adaptation maps framer-motion imports to `motion/react` per the task.
- `get.json` preserves the complete registry response and all embedded code strings. `component.tsx.txt` and `demo.tsx.txt` are exact UTF-8 decoded code fields from that response; the `.txt` suffix keeps archived upstream code out of the application typecheck. Source integrity was checked byte-for-byte after decoding.
- Modifications: none in this vendor directory. LIFTER adaptations belong in `components/dashboard/**` and are recorded in the task delta table.

- Upstream harness: upstream/Component.tsx is the componentCode payload; upstream/Demo.tsx is demoCode with only @/components/ui/activity-stats-card rewritten to ./Component.

- Harness dependency: official shadcn new-york-v4 utils.ts source was retained byte-identically in upstream/utils.ts; the original source keeps its @/lib/utils import resolved via the app alias.
- Harness note: upstream source files are excluded from production TypeScript checking by `tsconfig.json`; preserve originals and rewrite only demo import specifiers.
- Harness route: the imported upstream `Demo.tsx` is registered at `/dev/vendor/lavikatiyar__activity-stats-card`; the LIFTER adapter is registered separately at `/dev/vendor/lavikatiyar__activity-stats-card-lifter`. The app `@/*` TypeScript alias resolves the retained upstream utility import.

## LIFTER adaptation deltas (T-FIX-QP2a)

| Property                    | Upstream                                       | LIFTER                                                                                                 | Reason                                                                                  |
| --------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Root surface and navigation | `div.flex.w-full.max-w-xs...`                  | Shared `Surface` section with an approvals link and a separate action area                             | Use the app's card surface, responsive dashboard width, and real approval route/action. |
| Icon and title              | Caller supplied icon and title string          | `UserRoundCheck` icon and localized approval-count title                                               | Bind the approved dashboard data and copy.                                              |
| Heading and metric elements | Title `p`; animated metric `h2`                | Title `h2`; visual metric `p` with `type-card-title` / `type-kpi-value` classes                        | Keep section heading order and the app's typography roles.                              |
| Metric formatting           | `toFixed(2)` on every animation frame          | Localized integer count using `en-US` or `ar-EG-u-nu-latn`                                             | Approval count data is integral and uses Western digits in both locales.                |
| Metric unit                 | Optional `metricUnit` span                     | Omitted because the approval-count contract has no unit field                                          | No corresponding LIFTER data exists for this display-only field.                        |
| Subtext                     | Required free-form `subtext`                   | Existing localized unavailable/zero-pending copy; action explanation stays with the publish control    | Preserve truthful product states without inventing positive-count copy.                 |
| Live announcement           | Metric heading announces every animation frame | Animated visual value is hidden from AT; stable `role=status` announces the final formatted value once | Avoid repeated announcements while retaining a final update.                            |
| Motion adapter              | `framer-motion` `animate`, 1.5s `easeOut`      | `motion/react` with the same duration/easing and immediate final value under reduced motion            | Match installed dependency path and accessibility rules while preserving motion.        |

- Licence: UNSTATED-UPSTREAM (not stated in retrieved upstream payload; local product integration only — blocked for external redistribution until upstream licence evidence is confirmed).
