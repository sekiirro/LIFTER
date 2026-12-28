> Lab adoption note (2026-12-22): Historical design guidance in this document is superseded by `docs/lifter-design-v5/` for Lab design work. Functional behavior, tenant customization, backend, security, business requirements and historical evidence remain in force; this note does not change deployed defaults.

﻿# ADR-0002: Lifter1 performance budgets

Status: ACCEPTED WITH CONDITIONS (S85-PO-1, 2026-12-02; runs/s85-po/s85-po-1.verbatim.txt)
Date: 2026-12-02

## Acceptance conditions (S85-PO-1)

- C1 Worker startup (hard <=1,000 ms, target <=700 ms) measured on the main build before the first deploy.
- C2 Radix combobox keyboard selection coverage tested before any combobox ships.
- C3 Glisse on a physical phone (plus PO acceptance) before any mobile Glisse use.
- C4 ADR-0002 text corrected: Mantine planner CSS 37,649 B exceeds the 8,192 B planner cap and its all-chunk CSS 42,392 B exceeds 40,000 B; "all three candidates pass" is false for Mantine.
- UI implementation still requires PO approval of the design directions (S81-PO-4).

## User experience gates

At p75 separately on mobile and desktop, target LCP <=2,500 ms, INP <=200 ms, CLS <=0.10. Until field RUM exists, use lab interaction proxy <=150 ms p75 for product routes. Lab event duration is not field INP. These budgets apply to route delivery and runtime, not a single package-size veto.

## Route transfer budgets

Measure cold route transfer, gzip level 9, including code/styles loaded before first paint; fonts are locale-specific. JS cap is per route class. Route chunking must not pull chart, planner drag/drop, command palette or date picker into unrelated initial routes.

| Route class     | JS gzip max | CSS gzip max | Font transfer max EN / AR / both | Raster | Evidence                                                                                                       |
| --------------- | ----------: | -----------: | -------------------------------: | -----: | -------------------------------------------------------------------------------------------------------------- |
| Auth            |   120,000 B |      8,192 B |     45,000 / 236,000 / 281,000 B |    0 B | Provisional; locked-route measurement required.                                                                |
| Dashboard/chart |   200,000 B |     40,000 B |     45,000 / 236,000 / 281,000 B |    0 B | Three same-task route totals: Chakra 174,110/2,370; Mantine 144,400/38,940; Radix 111,160/2,890 B JS/CSS gzip. |
| List/table      |   180,000 B |      8,192 B |     45,000 / 236,000 / 281,000 B |    0 B | r2 fixture was 167,070/1,987 B; recheck from main snapshot before release.                                     |
| Planner         |   180,000 B |      8,192 B |     45,000 / 236,000 / 281,000 B |    0 B | r2 fixture was 151,056/1,987 B; recheck from main snapshot before release.                                     |
| Public          |    90,000 B |      8,192 B |     45,000 / 236,000 / 281,000 B |    0 B | Provisional.                                                                                                   |

The selected font files measured 44,872 B Inter Tight Latin plus 236,000 B Thmanyah Sans three weights = 280,872 B (~274 KiB), plus wordmark subset. Budget rounds this to 45,000 B EN and 236,000 B AR. Preload Latin only for EN; preload Arabic only for AR. Do not fetch both locales' faces on initial route. WOFF2 transfer is compressed asset size; include subset on applicable brand routes. No locked screen raster asset was identified.

## A3 interaction code and route split

The old monolithic interaction fixture was 255,664 B JS gzip. That size is not a library veto. Follow-up builds split the same shell/table/dialog/menu/combobox task from chart, planner DnD, palette and date picker. Chart code is loaded only on dashboard, DnD only on planner, palette on invocation, and date picker on invocation. Each library's measured JS route sizes are below 180,000 B gzip; CSS has a separate ceiling, preserving headroom per route.

| Stack       |   Base JS/CSS gzip | Dashboard + chart JS/CSS | Planner + DnD JS/CSS | Palette / date invocation delta (JS/CSS) |                                            All chunk union JS/CSS |
| ----------- | -----------------: | -----------------------: | -------------------: | ---------------------------------------: | ----------------------------------------------------------------: |
| Chakra v3   |  174,454 / 2,536 B |        175,054 / 2,536 B |    174,829 / 2,536 B |                       +292/+0; +295/+0 B |                                                 176,016 / 2,536 B |
| Mantine v9  | 140,968 / 37,455 B |       141,639 / 37,840 B |   155,862 / 37,649 B |              +391/+133; +18,981/+4,225 B | All chunks: 175,905/42,392; dashboard+palette+date 161,011/42,198 |
| Radix + CSS |  111,516 / 2,894 B |        112,263 / 3,036 B |    126,416 / 3,131 B |           +4,808/+262; +25,171/+2,025 B* |                                                 152,331 / 5,297 B |

*Radix date delta is measured after palette on dashboard; combined case is 137,434/5,061 B JS/CSS, not a pure single-module delta. See per-library `route-transfer.json` for exact request and cumulative transfer figures. Mantine planner CSS 37,649 B exceeds the 8,192 B planner CSS cap, and Mantine all-chunk CSS 42,392 B exceeds the 40,000 B dashboard CSS cap; Radix and Chakra pass every route ceiling. Chakra all-chunk JS union is 176,016 B and CSS 2,536 B. Radix union is 152,331/5,297 B. For Radix and Chakra, palette/date invocation routes and every route are within the respective separate JS/CSS caps (S85-PO-1 C4). Font assets are separate and governed by locale budgets.

The prior 255,664 B stress route is now represented by explicit route chunks; the base route excludes all optional modules. The CI requirement is to preserve these import boundaries and assert cold route transfer by role; do not load optional chunks globally. Per-stack evidence: `arch-spike-r3/{chakra,mantine,radix}/report.md`, each `route-transfer.json`.

## Current Cloudflare Workers limits (official docs, accessed 2026-12-02)

| Gate                      | Free                                   | Paid                                          | ADR threshold / check                                                                                                                                        |
| ------------------------- | -------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Worker script upload size | 64 MiB uncompressed                    | 64 MiB uncompressed                           | Wrangler `Total Upload` must be <64 MiB. Record gzip as diagnostic only; Cloudflare documents no compressed-size limit. Internal target <=48 MiB for margin. |
| Startup time              | 1,000 ms                               | 1,000 ms                                      | Hard <=1,000 ms; target <=700 ms.                                                                                                                            |
| Memory                    | 128 MB                                 | 128 MB                                        | Hard <=128 MB; target p95 <=96 MB where telemetry permits.                                                                                                   |
| CPU per invocation        | 10 ms default                          | 30,000 ms default; configurable to 300,000 ms | Measure SSR CPU; mark Free plan unsupported if >10 ms. Paid route must remain within configured plan limit.                                                  |
| Subrequests               | 50 external + 1,000 Cloudflare service | 10,000 default; adjustable                    | Budget by exact bindings/upstream class; stay within selected plan limits.                                                                                   |
| Static assets             | 20,000 files                           | 100,000 files                                 | Enforce file count; each asset <=25 MiB. Static asset payload served without Worker execution is separate from Worker script size.                           |

Official sources: https://developers.cloudflare.com/workers/platform/limits/ (updated 2026-11-25; accessed 2026-12-02); https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ (updated 2026-11-12; accessed 2026-12-02); https://developers.cloudflare.com/changelog/post/2026-02-11-subrequests-limit/ (accessed 2026-12-02). Confirm these limits again before production release if Cloudflare changes its plan table.

## Worker-size measurement and A2

The real gate is Wrangler's dry-run upload summary, not total `.open-next` directory size:

1. Build the real app in scratch without secrets.
2. Run `wrangler deploy --dry-run --outdir <scratch-output>`; capture Wrangler's uncompressed `Total Upload` for Worker script separately from static assets. Gzip may be reported as a diagnostic, not a pass/fail limit.
3. Require <64 MiB, target <=48 MiB; confirm startup, memory, CPU, subrequests and asset counts against the table above.

Linux re-run closed the Windows-only packaging gap. Copied the main archive at `b5614e5c7d3fc88bfdb3ddeda0ee682e3d57d989` into WSL distro `lifter-ci`, ran Node 24.22.2 `npm ci`, and completed OpenNext 1.20.13 build. Wrangler 4.153.0 `deploy --dry-run --outdir` reported **Total Upload 19,388.28 KiB uncompressed / 3,921.55 KiB gzip**. This passes the <64 MiB script limit; gzip is informational. Startup was not reported and remains unmeasured. No login, deploy, secrets or env values were used. The WSL home copy and output were removed after the dry-run. Earlier r2 spike size remains separate evidence and is not a proxy for the main app.

## Glass optimization and measurement (A4)

**Status: ACCEPTED WITH CONDITIONS (S85-PO-1).** The r4 SwiftShader/IO unmount result and r2 unoptimized shell comparison do not restrict Glisse. The r5 optimized hardware fork is used for the current policy. The r5 scheduler addresses the delayed map-backed LCP candidate; evidence is in `C:/Users/NEW LAP/.lifter/runs/s84-p9-luna-glisse-r5/report.md`.

The r6 fixture measured all six shared-shell surfaces together in 15 cold contexts per variant and viewport on Chromium 158.0.8127.37 / NVIDIA RTX 4050 D3D11, without software rendering. Desktop p75 LCP/interaction/CLS: CSS 64 ms/<16 ms/.000246; optimized Glisse 64 ms/16 ms/.000246. Mobile emulation: CSS 540 ms/16 ms/.008783; Glisse 540 ms/32 ms/.008783. Glisse added 19,027 B JS+CSS gzip. Visible-surface init p75 was 16.5 ms desktop and 62.9 ms across the emulated mobile shell, but mobile popover init p75 alone was 208.1 ms and reverted to CSS in 6/15 contexts under the 100 ms per-surface cutoff. This harness is not a production route or physical phone.

| Glass budget / requirement                     | Proposed gate                                                                                                                                                                                                                                                           |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Route p75 LCP / interaction proxy / CLS        | <=2,500 ms / <=150 ms / <=0.10; lab Event Timing is not field INP.                                                                                                                                                                                                      |
| Incremental JS+CSS gzip attributable to Glisse | <=20,000 B per route; r6 measured +19,027 B for the shared-shell fixture. Keep route totals within their existing budgets.                                                                                                                                              |
| Per-surface enhancement init                   | <=100 ms or revert that surface to CSS; CSS remains until the enhanced frame settles.                                                                                                                                                                                   |
| Scheduling and density                         | First LCP + 300 ms quiet then idle; serialize mounts; displacement/rim maps <=.5 DPR.                                                                                                                                                                                   |
| Frame work                                     | Page-wide aggregated rAF JavaScript callback work p95 <=16.7 ms in each 5 s window, otherwise revert to CSS. r6's p75 of per-context frame-work p95 was .10 ms desktop / .70 ms mobile emulation; no observed groups exceeded 16.7 ms. GPU/compositor time is excluded. |
| Lifecycle                                      | Pause the mounted loop offscreen and on `document.hidden`; resume without hook unmount/remount.                                                                                                                                                                         |
| Accessibility fallback                         | Preserve CSS for reduced motion, reduced transparency, increased contrast, forced colors, unsupported backdrop filters and explicit solid fallback.                                                                                                                     |
| Visual fidelity                                | Compare approved locked surface crops and open-state targets. Do not enable a shell surface without a matching approved-state comparison.                                                                                                                               |

**Proposed use:** all six measured shared-shell surfaces (top bar, icon rail, popover/menu, bottom sheet, dialog, mobile bottom navigation) stay on the shared CSS recipe. CSS was closer to locked top-bar, rail and mobile-navigation crops. Glisse remains eligible for separately approved route artwork that needs refraction (r5 registration hero) on clients passing production capability and gates. Shared-shell desktop/mobile route metrics showed no LCP or CLS improvement and increased transfer; mobile emulation showed popover fallback. Mobile Glisse requires physical-device results and PO acceptance before rollout. Detailed per-surface measurements, light/dark contrast, fallbacks and visual diffs: `C:/Users/NEW LAP/.lifter/runs/s84-p9-luna-glisse-r6/report.md` and `C:/Users/NEW LAP/.lifter/p9/scratch/arch-spike-r6/glass-main/`.

## Candidate route performance evidence

| Trial route |                        JS/CSS gzip |        LCP p75 desktop/mobile |             Interaction proxy / CLS | Limits                                                                             |
| ----------- | ---------------------------------: | ----------------------------: | ----------------------------------: | ---------------------------------------------------------------------------------- |
| Chakra      | 174,110 / 2,370 B (original trial) | 492 / 492 ms (original trial) | 24 ms / .0012 desktop, .0041 mobile | axe 0; route split complete; approved-font LCP delta +4 ms desktop / -44 ms mobile |
| Mantine     |                 144,400 / 38,940 B |                  348 / 316 ms |                  INP unmeasured / 0 | axe 0; EN/AR visual diff 6.67/6.74%; no route split                                |
| Radix + CSS |                  111,160 / 2,890 B |                    92 / 80 ms |                           24 ms / 0 | axe 0; synthetic event proxy; 7.72% pixels >32 diff; no route split                |

All candidate-stack timings are local fixture measurements, not production app predictions. The separate main-wrapper Glisse r4 run used 15 cold contexts per viewport; its desktop LCP distribution was bimodal, so retain its observed p75 and error bars. Implementations differ slightly in metrics and key-path coverage; retain error bars and rerun on locked routes.

## Measurement protocol

- Chromium, 15 fresh contexts per viewport, cache disabled, mobile 390x844 at 4x CPU/9 Mbps/150 ms, desktop 1440x900. Report p75, metric definition, and route bytes. For exact library comparisons use one shared runner/task/target.
- Axe WCAG 2.2 AA and keyboard paths for EN/AR x light/dark and open overlays. Any axe violation or missing required keyboard/focus/reduced-motion behavior fails. Axe zero is not a human assistive-tech signoff.
- CI asserts per-route transferred gzip budgets and font locale loading. Keep bundle and CWV budgets as separate gates.
- After launch, collect approved web-vitals LCP/INP/CLS by route class and viewport; use 28-day p75 with sample counts. Lab values are not field metrics.

## Corrections

- **A1:** All app facts reconciled to main archive SHA `b5614e5c7d3fc88bfdb3ddeda0ee682e3d57d989`; see ADR-0001 and `p9/scratch/main-snapshot/` evidence. Next is 16.4.6, Glisse is vendored, Wrangler 4.153.0, tokens/glass/i18n/primitives/fonts/OpenNext were verified.
- **A2:** Main Linux OpenNext build and Wrangler dry-run pass: Total Upload 19,388.28 KiB uncompressed / 3,921.55 KiB gzip (<64 MiB). Startup remains unmeasured. WSL copy cleaned after measurement.
- **A3:** Completed Chakra route split and approved-font A/B using local Inter Tight. Base/all-chunk JS+CSS gzip: 176,990/178,552 B. Font LCP with/fallback p75: desktop 160/156 ms (+4 ms), mobile 164/208 ms (-44 ms). The existing equal-weight library ranking remains Radix 4.0, Mantine 3.7, Chakra 3.5.
- **A4:** Replaced rejected SwiftShader/unmount evidence with the r5 hardware-GPU trace and four same-runner 15-context steps. Proposed scoped desktop registration-hero use, mounted offscreen pause, .5 DPR cap, 100 ms fallback, and mobile real-device/PO acceptance; full measurements and five-criterion assessment are in the Glisse section above.

## Sources and evidence

- Lane reports: `C:/Users/NEW LAP/.lifter/runs/s84-p9-luna-arch-r3/report.md`; `C:/Users/NEW LAP/.lifter/runs/s84-p9-luna-arch-r4/report.md`.
- Main snapshot: `C:/Users/NEW LAP/.lifter/p9/scratch/main-snapshot/`.
- Library trials: `C:/Users/NEW LAP/.lifter/p9/scratch/arch-spike-r3/{chakra,mantine,radix}/`; r4 Glisse and Chakra addendum: `C:/Users/NEW LAP/.lifter/p9/scratch/arch-spike-r4/`.
- Cloudflare limits: https://developers.cloudflare.com/workers/platform/limits/ ; static asset rules: https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ ; subrequest update: https://developers.cloudflare.com/changelog/post/2026-02-11-subrequests-limit/ . Accessed 2026-12-02.
- Core Web Vitals: https://web.dev/articles/defining-core-web-vitals-thresholds .
- Governance SHA-256: `8FC1F70A2075A187ABBF4868A791ABBC5BDCA25D3B4317A7903B361B5C6D3B89`.
