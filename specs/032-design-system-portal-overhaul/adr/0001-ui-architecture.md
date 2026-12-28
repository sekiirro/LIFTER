> Lab adoption note (2026-12-22): Historical design guidance in this document is superseded by `docs/lifter-design-v5/` for Lab design work. Functional behavior, tenant customization, backend, security, business requirements and historical evidence remain in force; this note does not change deployed defaults.

﻿# ADR-0001: Lifter1 frontend architecture and implementation workflow

Status: Accepted with conditions (S85-PO-1); amended per S87-PO-3/4/5/11 — pending architect review
Date: 2026-12-02

## Acceptance conditions (S85-PO-1)

- C1 Worker startup (hard <=1,000 ms, target <=700 ms) measured on the main build before the first deploy.
- C2 Radix combobox keyboard selection coverage tested before any combobox ships.
- C3 Glisse on a physical phone (plus PO acceptance) before any mobile Glisse use.
- C4 ADR-0002 text corrected: Mantine planner CSS 37,649 B exceeds the 8,192 B planner cap and its all-chunk CSS 42,392 B exceeds 40,000 B; "all three candidates pass" is false for Mantine.
- UI implementation still requires PO approval of the design directions (S81-PO-4).

## S88 amendment (2026-12-03)

Authority: S87-PO-3, S87-PO-4, S87-PO-5 and S87-PO-11 sections 1–6, read through `C:/Users/NEW LAP/.lifter/briefs/s88-startup-prompt.lean.md`, plus S88-PO-1 and S88-PO-2 (`C:/Users/NEW LAP/.lifter/runs/s88-po/`). This section records PO decisions only. It introduces no product decision and does not change the accepted five-criterion ranking (Radix + current CSS 4.0, Mantine 3.7, Chakra 3.5). Status: pending architect review. Each changed decision is tagged with the PO record that made it; architect rulings R3/R4 are implementation details, not new PO decisions.

### D-S88-1 — Controlled Tailwind and Motion (S87-PO-3; direction S87-PO-11 §4)

Baseline (S85-PO-1): project-owned design tokens / CSS Modules and product-owned wrappers, CSS/WAAPI motion by default, Motion/GSAP by justified exception. Changed by S87-PO-3, verbatim: "Allow controlled Tailwind and Motion usage where necessary." and "Adapt everything to Lifter1 rather than unnecessarily rewriting components." The record's effect is: "ADR S85-PO-1 amended for P9 mockups: controlled Tailwind + Motion allowed where necessary (stack decision answered = B, scoped \"where necessary\"). Free licensed sources only (MIT/Apache etc.; no paid Pro)." It also states: "Implementation-phase ADR text change (C4) still to be drafted for the repo spec lane." This section is that implementation-phase text change.

S87-PO-11 §4 adds the implementation direction, verbatim: "Existing Next.js + TypeScript, Tailwind CSS v4, Radix UI, shadcn-compatible component architecture, Motion, and selective Three.js/WebGL." and "Consider additional libraries only where justified. Reconcile this with the latest ADR rather than blindly installing dependencies." S88-PO-2 (2026-12-03) now decides brief item C17; its record is quoted verbatim in the S88-PO-2 clarification in spec 032, and its effect is, verbatim: 'C17 stack: PO "§4 stack, scoped (Recommended)" = Tailwind v4 + Radix + shadcn-style components/ui + `motion` package + three.js, heavy libs route-scoped (login smoke, packages coin, nav glass); Lifter1 tokens wired into Tailwind theme; token check blocks other colours; ADR-0001 amended accordingly. Closes C17.' C17 is therefore DECIDED (S88-PO-2), not OPEN. The original CSS-Modules baseline is superseded for Phase 12 by this PO ruling: Tailwind v4 + Radix + shadcn-style `components/ui` + one runtime `motion` package + selective three.js, with heavy libraries route-scoped to login smoke, packages coin and nav glass. Lifter1 tokens are wired into the Tailwind theme and the token check blocks any other colour. The one runtime motion package is `motion` (`motion/react`); `framer-motion` imports are aliased/ported and GSAP is not a second runtime (architect ruling R3, recorded in the S88 joint-critique brief). Settings is the Settings Sidebar Accordion PO-mandated component, ported from its Base UI accordion to Radix Accordion with identical appearance and animation (architect ruling R4 at `C:/Users/NEW LAP/.lifter/runs/s88-pi-sol-critique/brief.txt` line 8, an implementation detail of a PO-mandated component, not a new PO decision). Dependencies in this stack are authorized by S88-PO-2; ADR-0002 budgets, reduced motion and the token check still apply, and this ADR amendment remains pending architect review.

### D-S88-2 — 21st Liquid Glass / Glisse scope (S87-PO-4, narrowed by S87-PO-5; C16)

S87-PO-4, verbatim: "They can find glassmorphism on 21st they can use instead of glisse if it will give good performance but make it to all dashboard also let me know your opinion". S87-PO-5 narrows that, verbatim: "Restart but don't make all of the platform Liquid Glass just few things like Sidebars, floating headers, mobile bottom navigation, floating toolbars, dropdowns, popovers, notification panels, search bars, segmented controls, toggles, and floating action buttons."

Amended decision: 21st.dev (or another approved free library) glassmorphism MAY replace or complement Glisse, but ONLY on the listed scope: sidebars, floating headers, mobile bottom navigation, floating toolbars, dropdowns, popovers, notification panels, search bars, segmented controls, toggles and floating action buttons. Everything else — cards, tables, forms, content panels and dialogs/drawers unless they are one of the listed surfaces — stays solid Lifter1. C16, verbatim: "Use Liquid Glass components from 21st.dev within the approved glass scope." The existing Glisse per-surface gates, CSS fallback, measured 100 ms per-surface cutoff, accessibility fallbacks and the physical-phone/PO gate (C3) remain unchanged and apply to any glass used in that scope. This supersedes S87-PO-4's "all dashboard" wording and the brief's wider re-evaluation framing; it does not approve new glass surfaces.

### D-S88-3 — Mandatory PO-selected components (S87-PO-11 §2)

S87-PO-11 §2, verbatim: "The components I personally selected are mandatory implementation choices, NOT merely references, suggestions, or visual inspiration." These are implementation choices, not inspiration. Integration rules, verbatim: "Use the original component implementation rather than recreating a generic approximation."; "Preserve its distinctive appearance, animations, interaction patterns, and premium visual characteristics."; "Do not replace, substantially simplify, or discard my selected components without my explicit approval."; "If a component presents a technical or performance issue, attempt to resolve it while preserving its visual quality before proposing a replacement."; "Record every PO-selected component in the shared component registry as mandatory, including its original source, implementation path, integration status, and adaptation details."

| Use                                                                                                                                                                                            | Exact source (PO-selected)                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Packages                                                                                                                                                                                       | https://21st.dev/@emiralbayrak038/components/coin-plan-picker                                                                |
| Authentication                                                                                                                                                                                 | https://21st.dev/@aakashmehra/components/smoke-login                                                                         |
| Navigation                                                                                                                                                                                     | https://21st.dev/@gughigug/components/liquid-glass-navbar                                                                    |
| Add Client and relevant selection controls                                                                                                                                                     | https://21st.dev/@geekles007/components/select                                                                               |
| Workspace Switcher (plus button = New Workspace only where authorized)                                                                                                                         | https://21st.dev/@ravikatiyar162/components/profile-selector                                                                 |
| Animated Badges                                                                                                                                                                                | https://21st.dev/@starc007/components/be-ui-animated-badge                                                                   |
| Profile Dropdown                                                                                                                                                                               | https://21st.dev/@kokonutd/components/profile-dropdown                                                                       |
| Save Feedback                                                                                                                                                                                  | https://21st.dev/@yadwinder/components/toast-save                                                                            |
| Settings — choose exactly one; do not ship both                                                                                                                                                | https://21st.dev/@aadixc0de/components/settings-panel OR https://21st.dev/@cnippet-dev/components/settings-sidebar-accordion |
| Client Pending Approval — replace "404", "You are lost" and all error messaging with pending registration approval copy in Arabic and English; preserve its distinctive visuals and animations | https://21st.dev/?q=+pending+page&preview=%2F%40minhxthanh%2Fcomponents%2F404-page-not-found%2Fpage-not-found                |
| Pagination — Morphing Page Dots                                                                                                                                                                | https://21st.dev/@ruixen.ui/components/morphing-page-dots                                                                    |

"A component merely documented in the registry or mentioned as inspiration does not count as implemented" (S87-PO-11 §6). The PO grants creative freedom for additional components on remaining interfaces.

### D-S88-4 — Mandatory tokens, shader colours and external requests (S87-PO-11 §4; finding 10)

S87-PO-11 §4, verbatim: "The approved LIFTER design color tokens are mandatory. No agent may introduce independent palettes, hardcoded colors, unapproved typography, or unauthorized glass effects. Enforce this through automated checks where practical, including shader colors." Tokens from the startup prompt §1: dark bg/surfaces `#0A0A0B`, `#141416`, `#1C1C1F`, `#242428`; light `#FAFAF7`, `#FFFFFF`, `#F2F2EC`, `#E6E6DF`; lime `#B8F34A`; light lime ink `#3F6212`. S84 typography (S84-PO-3, recorded in spec 032 Clarifications) is Inter Tight 96% EN, Thmanyah Sans AR, Nofex wordmark; Arabic copy is Egyptian colloquial with Western digits; font loading must be verified with `document.fonts` and dark captures must use canvas `rgb(10,10,11)`. Shader code and shader colours are inside this token check, not exempt from it.

S87-PO-11 finding 10, verbatim: "Prohibit unnecessary external assets, fonts, tracking and CDN dependencies, not legitimate requests to Supabase or approved platform services." This is a network/dependency boundary, not a ban on approved platform services.

### D-S88-5 — Acceptance conditions after S88 (S85-PO-1; S87-PO-11 §6)

- C1 (unchanged): "Worker startup (hard <=1,000 ms, target <=700 ms) measured on the main build before the first deploy."
- C2 (unchanged): "Radix combobox keyboard selection coverage tested before any combobox ships."
- C3 (unchanged): "Glisse on a physical phone (plus PO acceptance) before any mobile Glisse use."
- C4 (CLOSED — fix recorded here and already applied in ADR-0002): "ADR-0002 text corrected: Mantine planner CSS 37,649 B exceeds the 8,192 B planner cap and its all-chunk CSS 42,392 B exceeds 40,000 B; \"all three candidates pass\" is false for Mantine." ADR-0002's route table and A3 note carry the corrected figures and state that Radix and Chakra pass every route ceiling; no false "all three candidates pass" claim remains in the body.

The S81-PO-4 hold on UI implementation is superseded for this program: S87-PO-11 sections 5–6 authorise implementation after the required discovery audit and single joint Claude+Sol critique. Final PO visual and functional acceptance still precedes any implementation PR or merge, and the post-acceptance performance audit remains a release gate (ADR-0002; S87-PO-11 §6).

### D-S88-6 — Fit Force references (S87-PO-11 §1)

Verbatim: "Use the Fit Force screenshots only as functional references for Workout and Nutrition Labs, not as visual designs to copy." They describe supported objects and actions only; no visual style, palette, density or styling transfers from them.

### D-S88-7 — Coin metallic material exception (S88-PO-2)

S88-PO-2, verbatim:

> Q11 Coin finish: PO "Keep metallic colours" = narrow exception: bronze/silver/gold metallic colours for the Coin Plan Picker coin MATERIAL only; nowhere else in UI (token-check allowlist scoped to that shader/material file).

DECIDED (S88-PO-2): bronze/silver/gold metallic colours are allowed for the Coin Plan Picker coin material only. This is the sole exception to D-S88-4 and FR-064/SC-010: the token-check allowlist is scoped to that shader/material file, and no other UI surface or shader may use metallic colours.

### D-S88-8 — Pending Approval GIF and reduced-motion frame (S88-PO-2)

S88-PO-2, verbatim:

> Q12 Pending art: PO "Use original, stored locally" = download the 21st GIF once, store in app (no runtime CDN), regrade to Lifter1 colours, static frame for reduced motion; PO accepts the rights question.

DECIDED (S88-PO-2): download the 21st Pending Approval GIF once, store it in the app with no runtime CDN request, regrade it to Lifter1 colours and provide a static frame for reduced motion. The PO accepts the rights question; no further PO question blocks this asset. The existing D-S88-3 rule that replaces "404"/"You are lost" copy with pending-registration-approval copy in Arabic and English is unchanged.

### D-S88-9 — Self-hosted Inter Tight (S88-PO-2)

S88-PO-2, verbatim:

> Inter Tight: PO "Yes, self-host OFL (Recommended)" = download once from official Google Fonts OFL repo, record version+checksum, serve self-hosted.

DECIDED (S88-PO-2): Inter Tight is downloaded once from the official Google Fonts OFL repository, its version and checksum are recorded, and it is served self-hosted. This narrows D-S88-4's font sentence for Inter Tight; no runtime font CDN is authorized. Thmanyah Sans AR and the Nofex wordmark remain in the S84 set.

OPEN, not decided here: C23 (`/catalog-variations`) has no PO ruling and remains OPEN in spec 032 Clarifications and in the Analyze PO-DECISION-NEEDED list. C12 is DECIDED by S88-PO-3 (check-ins use the same configurable Forms Sending Rules; no separate hardcoded weekly scheduling system), C17 by S88-PO-2 (D-S88-1), and C18 by S88-PO-1 (spec 032 Clarifications and §Dependencies on other lanes). S88-PO-4 authorises the local Lifter1/lime preview and leaves the constitution VIII amendment DRAFT pending explicit PO `merge at <sha>`; no deploy/merge gate changes. No approval is inferred from brief recommendations or a skipped MCQ.

## Decision requested

Use the existing Next.js 16.4.6 App Router, React Server Components by default, project-owned design tokens/CSS Modules and UI wrappers, Radix Primitives for accessible interaction mechanics, visx for charts, CSS/WAAPI for routine motion, and OpenNext on Cloudflare Workers. Keep the approved type system from TYPOGRAPHY-S84.md. Glisse is already vendored in `vendor/glisse` and wrapped by `components/ui/glass/GlassSurface.tsx`; use the existing optimized wrapper only on surfaces where approved refraction materially improves the locked target, with CSS fallback. The library ranking below reflects five equally weighted criteria; Radix + existing project CSS remains recommended.

For Phase 12 this architecture is amended by S88-PO-2 (C17 DECIDED): Tailwind v4 themed with Lifter1 tokens, Radix primitives in shadcn-style `components/ui`, one `motion` runtime, selective three.js with heavy libraries route-scoped, and the D-S88-7/8/9 exceptions. The five-criterion ranking and this ADR's product-behaviour boundary are unchanged.

This ADR selects architecture, not new product behavior. Product implementation follows spec 032, locked references, accessibility gates and budgets in ADR-0002.

## Verified main baseline (A1)

Source checkout: read-only archive of `origin/main` at `b5614e5c7d3fc88bfdb3ddeda0ee682e3d57d989`, extracted to `C:/Users/NEW LAP/.lifter/p9/scratch/main-snapshot/`. Main facts replace stale r2 checkout observations:

- `package.json`: Next 16.4.6, React 19.3.1, `glisse: file:vendor/glisse`, Wrangler 4.153.0 and OpenNext 1.20.13.
- Existing design control is `lib/design/tokens.ts` + `tokens-css.ts`, loaded by `app/layout.tsx`; styling uses global CSS, CSS Modules and logical properties.
- Existing glass implementation is `components/ui/glass/GlassSurface.tsx` plus its CSS; the registration hero exists at `components/branding/registration-hero.module.css`. They were falsely described as absent in r2.
- Main currently declares Geist and IBM Plex Sans Arabic in `app/layout.tsx`. The approved target system below supersedes them for this design-system work.
- i18n is `lib/i18n/messages/{en,ar}.ts`; `lib/design/preferences.ts` reads locale/theme preferences, and root layout sets `lang`/`dir`.
- Main has product-owned `components/ui` primitives and shell/preferences; it has no Chakra, Mantine or Radix dependency. Radix is proposed as a primitive source, wrapped in the existing product-owned tokens/components.
- `open-next.config.ts` uses `defineCloudflareConfig()`; `wrangler.jsonc` points at `.open-next/worker.js` and `.open-next/assets` with `nodejs_compat`.

## Candidate evaluation (five criteria equally weighted)

Scores are ordinal 1–5, averaged equally. Criteria order is visual fidelity, AI productivity, centralized design control, maintainability, performance. Trial details are in `p9/scratch/arch-spike-r3/{chakra,mantine,radix}/report.md`; tooling probes are in `ai-tooling.md`. Each was a single same-model task run, not replicated productivity science.

| Candidate           | Visual |  AI | Design control | Maintainability | Performance |    Mean | Evidence and trade-off                                                                                                                                                                                                                                                                        |
| ------------------- | -----: | --: | -------------: | --------------: | ----------: | ------: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chakra v3           |    4.0 | 4.0 |            3.5 |             3.0 |         3.0 |     3.5 | 6.54% normalized RGB MAE; 2 passes; 174.11 KB JS / 2.37 KB CSS gzip; LCP p75 492 ms both viewports. Official skills, MCP and LLM docs were callable; MCP includes component examples/theme tools. Root provider/style system is additional central configuration alongside current CSS.       |
| Mantine v9          |    4.0 | 4.0 |            3.5 |             3.5 |         3.5 |     3.7 | 6.67% EN / 6.74% AR pixel diff; 4 iterations; 144.40 KB JS / 38.94 KB CSS gzip; LCP 348/316 ms desktop/mobile; font delta +24/+8 ms. Official skills, llms.txt and MCP docs/search tools ran. CSS is close to the 40 KB route cap.                                                            |
| Radix + current CSS |    3.5 | 2.5 |            5.0 |             4.0 |         5.0 | **4.0** | 7.72% pixels beyond RGB threshold 32; 6 iterations; 111.16 KB JS / 2.89 KB CSS gzip; LCP 92/80 ms, synthetic interaction proxy 24 ms. Radix has no first-party AI skills/MCP/llms found; shadcn MCP/registry is an adjacent tool. Existing tokens and product UI wrappers stay authoritative. |

The component runs use matched task/target but differing implementation pipelines and visual diff metrics; timings are synthetic, not production RUM. Axe was 0 for all. Coverage varied: Radix did not measure combobox keyboard selection and Mantine did not measure INP. Chakra route split and approved-font LCP A/B are now measured (see ADR-0002 and the G3 correction below). All candidate routes remain below 180,000 B JS gzip; Chakra all-chunk union is 176,016 B, leaving little headroom. The five PO criteria remain equally weighted and the ranking remains Radix + current CSS 4.0, Mantine 3.7, Chakra 3.5. Radix remains recommended for preserving one token authority and lower measured route cost; Chakra and Mantine remain viable if implementation validation materially improves visual fidelity or authoring time without fragmenting token ownership.

### Official AI tooling inventory (checked 2026-12-02)

- Chakra: official skills for build/migrate/refactor, `@chakra-ui/react-mcp`, and LLM docs. MCP tools for theme and component APIs/examples were called successfully.
- Mantine: official `llms.txt`/`llms-full.txt`, three skills and `@mantine/mcp-server`; local doc search/API tools succeeded.
- Radix: official primitive docs contain no first-party AI skill/MCP/llms offering identified in this audit. Official shadcn MCP/registry supports adjacent code search/examples but is not Radix-specific.
- No global Codex/Claude config changed. References: https://chakra-ui.com/docs/get-started/ai/skills ; https://next.chakra-ui.com/docs/get-started/ai/mcp-server ; https://mantine.dev/guides/llms/ ; https://www.radix-ui.com/primitives/docs/overview/introduction ; https://ui.shadcn.com/docs/mcp .

## Styling and interaction boundaries

| Layer        | Recommendation                                                                                                | Boundary                                                                                                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Rendering    | Next App Router, React, RSC                                                                                   | Server Components by default; client boundaries only for interaction/browser APIs/charts.                                                                                                                                |
| Styling      | Tailwind v4 themed with Lifter1 tokens (S88-PO-2, C17 DECIDED); existing CSS Modules remain outside Phase 12  | The Tailwind theme owns brand, spacing, type and light/dark values from the Lifter1 tokens; the token check blocks any other colour, with only the D-S88-7 coin-material allowlist. Avoid a second global design system. |
| Interactions | Radix, wrapped in product-owned components                                                                    | Use for dialog/menu/popover/combobox mechanics; the Settings Sidebar Accordion is ported from Base UI to Radix Accordion (architect ruling R4). App owns copy, labels, focus treatment, layout and state.                |
| Locale/theme | Existing `lib/i18n` and preferences                                                                           | Server sets `lang`/`dir`; logical CSS, EN/AR and both themes are required validation states.                                                                                                                             |
| Charts       | visx, loaded on dashboard chart routes                                                                        | Provide accessible summary/table and keyboardable controls. Keep client code route-scoped.                                                                                                                               |
| Motion       | One runtime: `motion` (`motion/react`), plus CSS/WAAPI for simple transitions (S88-PO-2; architect ruling R3) | No GSAP and no second motion runtime; `framer-motion` imports are aliased/ported. Lazy-load route-specific motion, obey reduced motion and ADR-0002.                                                                     |
| Cloudflare   | Current OpenNext adapter/Workers                                                                              | Preserve compatibility; Linux OpenNext build and Wrangler dry-run passed at 19,388.28 KiB uncompressed / 3,921.55 KiB gzip, below the 64 MiB cap. Startup remains unmeasured and is a pre-release gate.                  |

## Glisse optimization and use

**Status: ACCEPTED WITH CONDITIONS (S85-PO-1).** No ruling ID is introduced. The PO's five criteria remain equally weighted. The r2 shared-shell comparison cannot restrict shell use because it measured the unoptimized fork; the r5 optimized fork is the basis for this per-surface proposal.

The r5 trace found the root cause: `afterInitialPaintAndLcp()` waited 6-7 seconds after LCP/load before creating the map-backed hero, which then became a late LCP candidate. The r5 fork replaces that delay with first-LCP + 300 ms quiet then idle, retains CSS until the enhanced frame settles, serializes mounts, caps displacement/rim maps at .5 DPR, and pauses the mounted loop while offscreen or the document is hidden. See `C:/Users/NEW LAP/.lifter/runs/s84-p9-luna-glisse-r5/report.md` and the r6 shared-shell report at `C:/Users/NEW LAP/.lifter/runs/s84-p9-luna-glisse-r6/report.md`.

### Proposed per-surface policy

| Shared-shell surface     | Default           | Glisse boundary                                                                                                                         |
| ------------------------ | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Top glass bar            | Shared CSS recipe | CSS remains default: the locked crop was closer with CSS. Glisse requires route-specific visual/performance evidence and PO acceptance. |
| Icon rail                | Shared CSS recipe | CSS remains default: the persistent surface gains no measured shell LCP/CLS benefit from enhancement.                                   |
| Popover/menu             | Shared CSS recipe | CSS remains default; mobile init p75 exceeded 100 ms and the r5 cutoff selected static CSS in 6/15 emulated contexts.                   |
| Bottom sheet             | Shared CSS recipe | CSS remains default pending an approved open-state target and physical-device evidence.                                                 |
| Dialog                   | Shared CSS recipe | CSS remains default; no locked open-state target demonstrates a refraction need.                                                        |
| Mobile bottom navigation | Shared CSS recipe | CSS remains default pending physical-device testing and PO acceptance.                                                                  |

Glisse remains eligible for separately approved route artwork where refraction is part of the visual requirement, including the r5 registration hero on capable desktop clients. The r6 fixture measured the six shell surfaces together: desktop p75 LCP/interaction/CLS was CSS 64 ms/<16 ms/.000246 and Glisse 64 ms/16 ms/.000246; mobile emulation was 540 ms/16 ms/.008783 for CSS and 540 ms/32 ms/.008783 for Glisse. Glisse added 19,027 B JS+CSS gzip. Mobile popover init p75 was 208.1 ms; its >100 ms per-surface cutoff reverted it to CSS in 6/15 contexts. These are local fixture measurements, not production route predictions or real-device acceptance.

The locked crop favors CSS for the measured shell: desktop bar MAE 2.95% CSS vs 5.99% Glisse; rail 7.72% vs 9.81%. Mobile light bar MAE was 9.77% vs 10.43%, and bottom nav was 8.83% vs 9.07%. The locked PNG has no open popover, sheet or dialog states; these remain CSS until route-specific approved-state comparisons exist. All recipe/text combinations cleared the 4.5:1 readability floor in both themes. Reduced motion, reduced transparency, increased contrast and forced-colors checks selected static CSS for Glisse; CSS recipes preserve matching fallbacks.

### Gates

- Use actual production capability detection; the spike's forced non-constrained-device override must not ship.
- Start after first LCP + 300 ms quiet then idle; mount one surface at a time; keep CSS until the enhanced frame is ready.
- If an individual surface init exceeds 100 ms, revert it to CSS. Cap displacement/rim map density at .5 DPR.
- Pause the mounted frame loop when offscreen and when `document.hidden`; resume without hook unmount/remount. Keep aggregate page-wide rAF JavaScript callback work p95 <=16.7 ms in every 5 s window or revert to CSS.
- Preserve CSS fallback for reduced motion, reduced transparency, increased contrast, forced colors, unsupported filters and explicit solid fallback.
- Validate route-class LCP/interaction/CLS, visual diffs, gzip, and keyboard/accessibility behavior on the same route before expanding use. Mobile requires physical-device results and PO acceptance.

### Risk

main's current GlassSurface waits >= 6-7 s after LCP (afterInitialPaintAndLcp), which made the map-backed hero a late LCP candidate (7,304 ms p75 desktop on hardware); fix in implementation with the r5 scheduler. Evidence: `C:/Users/NEW LAP/.lifter/runs/s84-p9-luna-glisse-r5/report.md`, including `C:/Users/NEW LAP/.lifter/p9/scratch/arch-spike-r5/glass-main/trace-rootcause.json` and `trace-rootcause.trace.json`.

## Corrections

- **A1:** Archived main at `b5614e5c7d3fc88bfdb3ddeda0ee682e3d57d989`; corrected dependency versions, vendored Glisse path, existing GlassSurface/registration hero, tokens/CSS, UI primitives, fonts, locale/theme behavior and OpenNext config. Evidence: `p9/scratch/main-snapshot/package.json`, `app/layout.tsx`, `components/ui/glass/GlassSurface.tsx`, `lib/design/`, `lib/i18n/`, `open-next.config.ts`, `wrangler.jsonc`.
- **A2:** Linux build and Wrangler dry-run closed the main Worker-size gap: 19,388.28 KiB uncompressed / 3,921.55 KiB gzip, below 64 MiB. Startup remains unmeasured. Details in ADR-0002 and the r4 lane report.
- **A3:** All three route splits are complete. Chakra approved-font production fixture measures 176,990 B base JS+CSS gzip and 178,552 B all-chunk union; every candidate remains under 180,000 B JS gzip. Exact route data and Chakra font LCP delta are in ADR-0002 and the r4 report.
- **A4:** Approved fonts and 274 KiB budget remain. Replaced rejected r4 Glisse evidence with r5 hardware-GPU trace, four same-runner optimization steps, target diffs and scoped proposed usage. See the Glisse section and `C:/Users/NEW LAP/.lifter/runs/s84-p9-luna-glisse-r5/report.md`.

## References

- OpenNext: https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/
- Cloudflare limits (accessed 2026-12-02): https://developers.cloudflare.com/workers/platform/limits/
- Locked typography: `C:/Users/NEW LAP/.lifter/p9/evidence/t050/lifter1/locked/TYPOGRAPHY-S84.md`
- Governance SHA-256: `8FC1F70A2075A187ABBF4868A791ABBC5BDCA25D3B4317A7903B361B5C6D3B89`.
