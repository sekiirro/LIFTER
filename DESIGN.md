# LIFTER Design System (Apple-based)

Version 1.0.0 (S91 W0-S1, 2026-12-05). Authority: S91-PO-1/PO-2 and governance DESIGN-WORKFLOW v2.0.0.
This file REPLACES the previous DESIGN.md; nothing visual was carried over. It is the single visual authority for the WO Portal.
Business and copy rules live in `C:/Users/NEW LAP/.lifter/p9/s91/FUNCTIONAL-DECISIONS.md` (not here).

## 1. Principles

1. **Apple HIG is the only visual authority** (color, typography, layout, materials, accessibility, dark mode). apple.com is a marketing site: its hero typography, section layouts and promo styling are recorded in section 12 and are NOT used for app chrome.
2. **Flat and solid.** No Liquid Glass, no blur, no glow, no background shader, no gradients as decoration. Depth comes from the semantic background levels and hairline separators; shadows exist only for floating layers (popover, sheet).
3. **Hierarchy before containers.** Cards are not a default. Use spacing, type weight and grouped lists. `Surface` only for genuine containment.
4. **Semantic tokens only.** Components never hard-code colours, sizes, radii or fonts. One source: `design-system/tokens.source.mjs`.
5. **Accessibility is a baseline.** WCAG 2.2 AA contrast for every semantic text pair (enforced by `scripts/check-token-contrast.mjs`), 44 pt touch targets, visible focus, reduced motion, Dynamic-Type-style scaling by scale switch.
6. **Bilingual by construction.** Arabic has its own metrics (section 4.3), Western digits, mirrored layout via logical properties.

## 2. Token pipeline (single source)

`design-system/tokens.source.mjs` -> `node scripts/generate-design-tokens.mjs` writes:

| Output                         | Purpose                                                                             |
| ------------------------------ | ----------------------------------------------------------------------------------- |
| app/design/tokens.css          | CSS variables, light + dark, type scale, motion, controls                           |
| app/design/tailwind-theme.css  | Tailwind v4 `@theme inline` (utilities such as `bg-grouped-secondary`, `text-body`) |
| app/design/shadcn-theme.css    | shadcn variable contract (`--background`, `--primary` ...)                          |
| app/design/legacy-aliases.css  | TRANSITIONAL names for pages not yet rebuilt; deleted page by page                  |
| design-system/tokens.dtcg.json | W3C DTCG export                                                                     |

`--check` fails CI on drift. `app/globals.css` holds element resets only.

## 3. Colour

Light is default. Dark follows `[data-theme=dark]` or the OS when no explicit choice exists. `[data-scope-theme=light|dark]` forces a mode on a subtree (previews).

### 3.1 Semantic (HIG)

| token                | light                   | dark                    |
| -------------------- | ----------------------- | ----------------------- |
| bg                   | #FFFFFF                 | #000000                 |
| bg-secondary         | #F2F2F7                 | #1C1C1E                 |
| bg-tertiary          | #FFFFFF                 | #2C2C2E                 |
| bg-grouped           | #F2F2F7                 | #000000                 |
| bg-grouped-secondary | #FFFFFF                 | #1C1C1E                 |
| bg-grouped-tertiary  | #F2F2F7                 | #2C2C2E                 |
| label                | #000000                 | #FFFFFF                 |
| label-2              | rgb(60 60 67 / 0.78)    | rgb(235 235 245 / 0.6)  |
| label-3              | rgb(60 60 67 / 0.3)     | rgb(235 235 245 / 0.3)  |
| label-4              | rgb(60 60 67 / 0.18)    | rgb(235 235 245 / 0.18) |
| label-2-solid        | #6C6C70                 | #98989D                 |
| fill                 | rgb(120 120 128 / 0.2)  | rgb(120 120 128 / 0.36) |
| fill-2               | rgb(120 120 128 / 0.16) | rgb(120 120 128 / 0.32) |
| fill-3               | rgb(118 118 128 / 0.12) | rgb(118 118 128 / 0.24) |
| fill-4               | rgb(116 116 128 / 0.08) | rgb(118 118 128 / 0.18) |
| separator            | rgb(60 60 67 / 0.29)    | rgb(84 84 88 / 0.6)     |
| separator-opaque     | #C6C6C8                 | #38383A                 |
| overlay              | rgb(0 0 0 / 0.4)        | rgb(0 0 0 / 0.6)        |
| on-color             | #FFFFFF                 | #FFFFFF                 |

`label-2` is deliberately more opaque than HIG's 60% so it passes AA (4.5:1) on every background; `label-3` / `label-4` are for decoration and disabled states only (never for text a user must read; placeholders use `label-2`).
Tint: `tint` (systemBlue) for graphics and large elements; `tint-fill` is the AA-safe fill behind white label text; `tint-text` is the AA-safe link / plain-button text. Focus ring: 2 px `tint` outline, 2 px offset.

### 3.2 System colours (graphic / AA text variant)

| name   | light   | dark    | text light | text dark |
| ------ | ------- | ------- | ---------- | --------- |
| red    | #FF3B30 | #FF453A | #C20013    | #FF6961   |
| orange | #FF9500 | #FF9F0A | #9C4400    | #FFB340   |
| yellow | #FFCC00 | #FFD60A | #8A5A00    | #FFD426   |
| green  | #34C759 | #30D158 | #16692D    | #30DB5B   |
| mint   | #00C7BE | #63E6E2 | #0A6F6A    | #63E6E2   |
| teal   | #30B0C7 | #40C8E0 | #00707F    | #5DE6FF   |
| cyan   | #32ADE6 | #64D2FF | #0A6A99    | #70D7FF   |
| blue   | #007AFF | #0A84FF | #0058C8    | #409CFF   |
| indigo | #5856D6 | #5E5CE6 | #3634A3    | #9A98FF   |
| purple | #AF52DE | #BF5AF2 | #8944AB    | #DA8FFF   |
| pink   | #FF2D55 | #FF375F | #BE0D3C    | #FF6482   |
| brown  | #A2845E | #AC8E68 | #7F6544    | #B59469   |

Status pill = colour at 14.000000000000002% (light) / 22% (dark) over the surface, text = AA text variant. Graphic variants are for dots, sparklines and charts, never for body text.

| gray  | light   | dark    |
| ----- | ------- | ------- |
| gray  | #8E8E93 | #8E8E93 |
| gray2 | #AEAEB2 | #636366 |
| gray3 | #C7C7CC | #48484A |
| gray4 | #D1D1D6 | #3A3A3C |
| gray5 | #E5E5EA | #2C2C2E |
| gray6 | #F2F2F7 | #1C1C1E |

### 3.3 Product-state mapping

| state              | colour | meaning                               |
| ------------------ | ------ | ------------------------------------- |
| active             | green  | Subscription active (> 72h remaining) |
| pending            | blue   | Pending / awaiting review             |
| expiring           | red    | Expiring soon (<= 72h)                |
| expired            | red    | Subscription expired                  |
| frozen             | blue   | Subscription frozen                   |
| awaitingActivation | gray   | Awaiting activation (neutral)         |
| packageHighest     | green  | Package tier: highest                 |
| packageMiddle      | blue   | Package tier: middle                  |
| packageLowest      | purple | Package tier: lowest                  |
| urgencyHigh        | red    | Urgency HIGH: overdue or <= 1 day     |
| urgencyMid         | yellow | Urgency MID: > 1 to 3 days            |
| urgencyLow         | green  | Urgency LOW: > 3 days                 |

Colour is never the only carrier of meaning: every pill carries a text label.

## 4. Typography

Fonts: SF Pro (variable, optical sizing automatic), SF Pro Rounded, SF Arabic, SF Arabic Rounded. Local files only (`public/fonts/apple/`, git-ignored; licence). Fallback stack: `-apple-system, BlinkMacSystemFont, system-ui`. Western digits everywhere, including Arabic. `font-variant-numeric: tabular-nums` on body.

### 4.1 Which scale applies when

- **iOS scale (default):** viewport < 1024 px OR any coarse pointer. Touch UIs need Large-size Dynamic Type metrics and 44 pt targets.
- **macOS scale:** viewport >= 1024 px with a fine pointer. This is the density Apple uses for pointer-driven desktop apps and what removes the oversized-card feel.
- Switch is CSS-only (`@media (min-width: 1024px) and (pointer: fine)`); no JS.

### 4.2 English text styles (px size / line-height / tracking / weight / emphasized weight)

iOS scale

| style       | size | leading | tracking | weight | emph |
| ----------- | ---- | ------- | -------- | ------ | ---- |
| large-title | 34   | 41      | 0.4      | 400    | 700  |
| title-1     | 28   | 34      | 0.38     | 400    | 700  |
| title-2     | 22   | 28      | -0.26    | 400    | 700  |
| title-3     | 20   | 25      | -0.45    | 400    | 600  |
| headline    | 17   | 22      | -0.41    | 600    | 600  |
| body        | 17   | 22      | -0.41    | 400    | 600  |
| callout     | 16   | 21      | -0.32    | 400    | 600  |
| subheadline | 15   | 20      | -0.24    | 400    | 600  |
| footnote    | 13   | 18      | -0.08    | 400    | 600  |
| caption-1   | 12   | 16      | 0        | 400    | 500  |
| caption-2   | 11   | 13      | 0.07     | 400    | 600  |

macOS scale

| style       | size | leading | tracking | weight | emph |
| ----------- | ---- | ------- | -------- | ------ | ---- |
| large-title | 26   | 32      | 0.22     | 400    | 700  |
| title-1     | 22   | 26      | -0.26    | 400    | 700  |
| title-2     | 17   | 22      | -0.43    | 400    | 700  |
| title-3     | 15   | 20      | -0.23    | 400    | 600  |
| headline    | 13   | 16      | -0.08    | 700    | 700  |
| body        | 13   | 16      | -0.08    | 400    | 600  |
| callout     | 12   | 15      | 0        | 400    | 600  |
| subheadline | 11   | 14      | 0.06     | 400    | 600  |
| footnote    | 10   | 13      | 0.12     | 400    | 600  |
| caption-1   | 10   | 13      | 0.12     | 400    | 500  |
| caption-2   | 10   | 13      | 0.12     | 500    | 600  |

### 4.3 Arabic text styles (own metrics; never derived from EN)

SF Arabic sits visually smaller and needs more leading; tracking is always 0.

iOS scale

| style       | size | leading | tracking | weight | emph |
| ----------- | ---- | ------- | -------- | ------ | ---- |
| large-title | 36   | 52      | 0        | 400    | 700  |
| title-1     | 30   | 44      | 0        | 400    | 700  |
| title-2     | 24   | 36      | 0        | 400    | 700  |
| title-3     | 22   | 32      | 0        | 400    | 600  |
| headline    | 18   | 28      | 0        | 600    | 600  |
| body        | 18   | 28      | 0        | 400    | 600  |
| callout     | 17   | 26      | 0        | 400    | 600  |
| subheadline | 16   | 24      | 0        | 400    | 600  |
| footnote    | 14   | 22      | 0        | 400    | 600  |
| caption-1   | 13   | 20      | 0        | 400    | 500  |
| caption-2   | 12   | 18      | 0        | 400    | 600  |

macOS scale

| style       | size | leading | tracking | weight | emph |
| ----------- | ---- | ------- | -------- | ------ | ---- |
| large-title | 28   | 40      | 0        | 400    | 700  |
| title-1     | 24   | 34      | 0        | 400    | 700  |
| title-2     | 19   | 28      | 0        | 400    | 700  |
| title-3     | 17   | 26      | 0        | 400    | 600  |
| headline    | 14   | 22      | 0        | 700    | 700  |
| body        | 14   | 22      | 0        | 400    | 600  |
| callout     | 13   | 20      | 0        | 400    | 600  |
| subheadline | 12   | 18      | 0        | 400    | 600  |
| footnote    | 11   | 17      | 0        | 400    | 600  |
| caption-1   | 11   | 17      | 0        | 400    | 500  |
| caption-2   | 11   | 16      | 0        | 500    | 600  |

Utilities: `.t-<style>` (+ `.t-em`) or Tailwind `text-<style>`. No minimum font size beyond these Apple styles.

## 5. Spacing and layout

4 pt grid: `0=0`, `1=4`, `2=8`, `3=12`, `4=16`, `5=20`, `6=24`, `7=28`, `8=32`, `9=36`, `10=40`, `11=44`, `12=48`, `16=64`, `0.5=2`. Page margin 16 (compact) / 20 (>= 768). Readable width 672, content max 1280. Use logical properties (`ms-`, `ps-`, `inset-inline-start`) so RTL mirrors automatically.

## 6. Shape

Radii: `xs=4`, `sm=6`, `md=8`, `lg=10`, `xl=12`, `2xl=16`, `3xl=20`, `sheet=24`, `capsule=9999`. Controls use `lg` (10), grouped lists `xl` (12), dialogs `3xl` (20), sheets 24. `.continuous` applies `corner-shape: squircle` where supported (Apple continuous corners); falls back to circular.

## 7. Controls

Heights: pointer sm/md/lg/xl = 24/28/32/40 px; coarse pointer = 36/44/50/56 px (44 pt minimum). Icons 14/16/20/24 px. Button styles: filled, tinted, gray, plain; destructive is a role. Primitives live in `components/ds`: Button, TextField, SegmentedControl, Toggle, StatusPill, ListGroup/ListRow/SectionHeader, Toolbar, Popover/Menu, Dialog/Sheet, Skeleton, Divider, Icon, Surface. Showcase: `/dev/foundations` (dev only).

## 8. Elevation

None for in-flow content. Popover: `0 0 0 0.5px rgb(0 0 0 / 0.08), 0 8px 24px rgb(0 0 0 / 0.12)`. Sheet: `0 0 0 0.5px rgb(0 0 0 / 0.08), 0 16px 48px rgb(0 0 0 / 0.18)`. Dark mode uses a lighter hairline ring plus heavier shadow.

## 9. Motion

Durations instant 100ms, fast 150ms, base 250ms, slow 350ms, page 500ms. Easings: standard `cubic-bezier(0.25, 0.1, 0.25, 1)`; out `cubic-bezier(0.32, 0.72, 0, 1)`; in `cubic-bezier(0.4, 0, 1, 1)`; inOut `cubic-bezier(0.4, 0, 0.2, 1)`. Springs (motion library): smooth {duration 0.5, bounce 0}; snappy {duration 0.35, bounce 0.15}; bouncy {duration 0.5, bounce 0.3}. Press feedback scale 0.97. Reduced motion: durations collapse to 0.01 ms, springs become cross-fades, no looping or parallax. Do not force these onto PO-selected components (CMP-03): their motion is preserved.

## 10. Accessibility

AA contrast proven in light and dark for all semantic pairs (210 pairs); focus ring on every focusable element; touch targets >= 44; `prefers-reduced-motion`, `forced-colors` handled; alerts use `role=alert`; form fields link hint/error via `aria-describedby`.

## 11. Banned in the global layer

Lime, `.lifter-surface`, Skiper63 paint filter, squircle card surface, internal background shader, glass utilities, Inter Tight / Thmanyah / Nofex. Enforced by `tests/unit/tokens-generated.test.ts`.

## 12. Marketing styles (recorded, not used for app chrome)

apple.com Designlang extraction (`~/.lifter/p9/s91/designlang/apple-com`): hero display 56/60 weight 600, product-grid sections, 1024 content column, promo gradients, pill CTAs (`#0071e3`, 980 px radius), large imagery. Useful only for a future public marketing surface; the app never imports them. The only marketing value adopted is the AA-safe action blue `#0071e3` (our `tint-fill`).
