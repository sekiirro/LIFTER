# Coverage ledger

Base: main @ b5614e5. One row per tracked file. Status: `todo` / `static-pass` (one reviewer pass, phase 2) / `reviewed+fixed` / `excluded`. `static-pass` means a reviewer read the file for security issues; it is not a full code-quality review.

| Category | Files | Scope |
|---|---|---|
| test | 857 | P2 |
| docs-spec | 457 | read-for-context |
| db-migration | 413 | P1 |
| agent-tooling | 335 | excluded-tooling |
| binary | 300 | excluded-binary |
| lib | 245 | P1 |
| ui-component | 174 | deferred-frontend |
| app-route | 133 | P1-server-code |
| script | 89 | P2 |
| app-dev-only | 40 | P2 |
| config | 24 | P1 |
| api-route | 21 | P1 |
| worker | 11 | P1 |
| vendored | 9 | excluded-vendored |
| ci | 2 | P1 |
| db-sql | 2 | P1 |
| generated | 1 | excluded-generated |
| **total** | 3113 | |

| File | Category | Scope | Lines | Status | Notes |
|---|---|---|---|---|---|
| `.agents/skills/P9-SKILLS-LOCK.json` | agent-tooling | excluded-tooling | 1543 | excluded | |
| `.agents/skills/agent-browser/SKILL.md` | agent-tooling | excluded-tooling | 51 | excluded | |
| `.agents/skills/baseline-ui/SKILL.md` | agent-tooling | excluded-tooling | 85 | excluded | |
| `.agents/skills/better-accessibility/SKILL.md` | agent-tooling | excluded-tooling | 130 | excluded | |
| `.agents/skills/better-accessibility/agents/openai.yaml` | agent-tooling | excluded-tooling | 3 | excluded | |
| `.agents/skills/better-accessibility/focus-and-keyboard.md` | agent-tooling | excluded-tooling | 141 | excluded | |
| `.agents/skills/better-accessibility/forms.md` | agent-tooling | excluded-tooling | 78 | excluded | |
| `.agents/skills/better-accessibility/hit-areas.md` | agent-tooling | excluded-tooling | 94 | excluded | |
| `.agents/skills/better-accessibility/motion-and-zoom.md` | agent-tooling | excluded-tooling | 47 | excluded | |
| `.agents/skills/better-accessibility/reporting.md` | agent-tooling | excluded-tooling | 14 | excluded | |
| `.agents/skills/better-accessibility/screen-readers.md` | agent-tooling | excluded-tooling | 94 | excluded | |
| `.agents/skills/better-accessibility/semantics-and-aria.md` | agent-tooling | excluded-tooling | 79 | excluded | |
| `.agents/skills/better-colors/SKILL.md` | agent-tooling | excluded-tooling | 84 | excluded | |
| `.agents/skills/better-colors/agents/openai.yaml` | agent-tooling | excluded-tooling | 3 | excluded | |
| `.agents/skills/better-colors/color-formats.md` | agent-tooling | excluded-tooling | 86 | excluded | |
| `.agents/skills/better-colors/color-usage.md` | agent-tooling | excluded-tooling | 109 | excluded | |
| `.agents/skills/better-colors/contrast.md` | agent-tooling | excluded-tooling | 68 | excluded | |
| `.agents/skills/better-colors/palette-generation.md` | agent-tooling | excluded-tooling | 108 | excluded | |
| `.agents/skills/better-colors/palette-structure.md` | agent-tooling | excluded-tooling | 70 | excluded | |
| `.agents/skills/better-colors/reporting.md` | agent-tooling | excluded-tooling | 16 | excluded | |
| `.agents/skills/better-colors/token-naming.md` | agent-tooling | excluded-tooling | 95 | excluded | |
| `.agents/skills/better-interface/SKILL.md` | agent-tooling | excluded-tooling | 132 | excluded | |
| `.agents/skills/better-interface/agents/openai.yaml` | agent-tooling | excluded-tooling | 3 | excluded | |
| `.agents/skills/better-interface/review-format.md` | agent-tooling | excluded-tooling | 46 | excluded | |
| `.agents/skills/better-layout/SKILL.md` | agent-tooling | excluded-tooling | 88 | excluded | |
| `.agents/skills/better-layout/agents/openai.yaml` | agent-tooling | excluded-tooling | 3 | excluded | |
| `.agents/skills/better-layout/grouping-and-alignment.md` | agent-tooling | excluded-tooling | 103 | excluded | |
| `.agents/skills/better-layout/reporting.md` | agent-tooling | excluded-tooling | 14 | excluded | |
| `.agents/skills/better-layout/spacing-and-adaptivity.md` | agent-tooling | excluded-tooling | 156 | excluded | |
| `.agents/skills/better-motion/SKILL.md` | agent-tooling | excluded-tooling | 184 | excluded | |
| `.agents/skills/better-motion/agents/openai.yaml` | agent-tooling | excluded-tooling | 3 | excluded | |
| `.agents/skills/better-motion/drag.md` | agent-tooling | excluded-tooling | 107 | excluded | |
| `.agents/skills/better-motion/enter-exit.md` | agent-tooling | excluded-tooling | 206 | excluded | |
| `.agents/skills/better-motion/icon-transitions.md` | agent-tooling | excluded-tooling | 78 | excluded | |
| `.agents/skills/better-motion/layout-animation.md` | agent-tooling | excluded-tooling | 166 | excluded | |
| `.agents/skills/better-motion/performance.md` | agent-tooling | excluded-tooling | 85 | excluded | |
| `.agents/skills/better-motion/reporting.md` | agent-tooling | excluded-tooling | 14 | excluded | |
| `.agents/skills/better-motion/slow-motion.md` | agent-tooling | excluded-tooling | 45 | excluded | |
| `.agents/skills/better-motion/transitions.md` | agent-tooling | excluded-tooling | 186 | excluded | |
| `.agents/skills/better-typography/SKILL.md` | agent-tooling | excluded-tooling | 156 | excluded | |
| `.agents/skills/better-typography/agents/openai.yaml` | agent-tooling | excluded-tooling | 3 | excluded | |
| `.agents/skills/better-typography/choosing-fonts.md` | agent-tooling | excluded-tooling | 29 | excluded | |
| `.agents/skills/better-typography/css-cheat-sheet.md` | agent-tooling | excluded-tooling | 27 | excluded | |
| `.agents/skills/better-typography/details-and-accessibility.md` | agent-tooling | excluded-tooling | 84 | excluded | |
| `.agents/skills/better-typography/reporting.md` | agent-tooling | excluded-tooling | 14 | excluded | |
| `.agents/skills/better-typography/spacing-and-sizing.md` | agent-tooling | excluded-tooling | 78 | excluded | |
| `.agents/skills/better-typography/variable-fonts-and-opentype.md` | agent-tooling | excluded-tooling | 76 | excluded | |
| `.agents/skills/better-typography/wrapping-and-punctuation.md` | agent-tooling | excluded-tooling | 23 | excluded | |
| `.agents/skills/better-ui/SKILL.md` | agent-tooling | excluded-tooling | 67 | excluded | |
| `.agents/skills/better-ui/agents/openai.yaml` | agent-tooling | excluded-tooling | 3 | excluded | |
| `.agents/skills/better-ui/icons.md` | agent-tooling | excluded-tooling | 105 | excluded | |
| `.agents/skills/better-ui/reporting.md` | agent-tooling | excluded-tooling | 14 | excluded | |
| `.agents/skills/better-ui/surfaces.md` | agent-tooling | excluded-tooling | 166 | excluded | |
| `.agents/skills/better-writing/SKILL.md` | agent-tooling | excluded-tooling | 142 | excluded | |
| `.agents/skills/better-writing/agents/openai.yaml` | agent-tooling | excluded-tooling | 3 | excluded | |
| `.agents/skills/better-writing/patterns.md` | agent-tooling | excluded-tooling | 56 | excluded | |
| `.agents/skills/better-writing/reporting.md` | agent-tooling | excluded-tooling | 14 | excluded | |
| `.agents/skills/design-taste-frontend/SKILL.md` | agent-tooling | excluded-tooling | 375 | excluded | |
| `.agents/skills/design-taste-frontend/references/backgrounds.md` | agent-tooling | excluded-tooling | 111 | excluded | |
| `.agents/skills/design-taste-frontend/references/cards.md` | agent-tooling | excluded-tooling | 309 | excluded | |
| `.agents/skills/design-taste-frontend/references/copy-moves.md` | agent-tooling | excluded-tooling | 138 | excluded | |
| `.agents/skills/design-taste-frontend/references/copy-registers.md` | agent-tooling | excluded-tooling | 154 | excluded | |
| `.agents/skills/design-taste-frontend/references/copy-tells.md` | agent-tooling | excluded-tooling | 126 | excluded | |
| `.agents/skills/design-taste-frontend/references/copy-voice.md` | agent-tooling | excluded-tooling | 179 | excluded | |
| `.agents/skills/design-taste-frontend/references/copy.md` | agent-tooling | excluded-tooling | 193 | excluded | |
| `.agents/skills/design-taste-frontend/references/diagrams.md` | agent-tooling | excluded-tooling | 95 | excluded | |
| `.agents/skills/design-taste-frontend/references/effects-creative.md` | agent-tooling | excluded-tooling | 245 | excluded | |
| `.agents/skills/design-taste-frontend/references/effects-objects.md` | agent-tooling | excluded-tooling | 298 | excluded | |
| `.agents/skills/design-taste-frontend/references/effects-usage.md` | agent-tooling | excluded-tooling | 182 | excluded | |
| `.agents/skills/design-taste-frontend/references/gate.md` | agent-tooling | excluded-tooling | 204 | excluded | |
| `.agents/skills/design-taste-frontend/references/icons.md` | agent-tooling | excluded-tooling | 86 | excluded | |
| `.agents/skills/design-taste-frontend/references/layout-v4.md` | agent-tooling | excluded-tooling | 297 | excluded | |
| `.agents/skills/design-taste-frontend/references/moments.md` | agent-tooling | excluded-tooling | 214 | excluded | |
| `.agents/skills/design-taste-frontend/references/motion.md` | agent-tooling | excluded-tooling | 234 | excluded | |
| `.agents/skills/design-taste-frontend/references/perf.md` | agent-tooling | excluded-tooling | 46 | excluded | |
| `.agents/skills/design-taste-frontend/references/photos.md` | agent-tooling | excluded-tooling | 263 | excluded | |
| `.agents/skills/design-taste-frontend/references/scenes.md` | agent-tooling | excluded-tooling | 127 | excluded | |
| `.agents/skills/design-taste-frontend/references/sections-library.md` | agent-tooling | excluded-tooling | 1120 | excluded | |
| `.agents/skills/design-taste-frontend/references/sections.md` | agent-tooling | excluded-tooling | 634 | excluded | |
| `.agents/skills/design-taste-frontend/references/system.md` | agent-tooling | excluded-tooling | 230 | excluded | |
| `.agents/skills/hallmark/LICENSE` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/SKILL.md` | agent-tooling | excluded-tooling | 154 | excluded | |
| `.agents/skills/hallmark/agents/openai.yaml` | agent-tooling | excluded-tooling | 13 | excluded | |
| `.agents/skills/hallmark/references/anatomy.md` | agent-tooling | excluded-tooling | 71 | excluded | |
| `.agents/skills/hallmark/references/brand-truth.md` | agent-tooling | excluded-tooling | 40 | excluded | |
| `.agents/skills/hallmark/references/comp.md` | agent-tooling | excluded-tooling | 104 | excluded | |
| `.agents/skills/hallmark/references/craft.md` | agent-tooling | excluded-tooling | 116 | excluded | |
| `.agents/skills/hallmark/references/dark-mode.md` | agent-tooling | excluded-tooling | 49 | excluded | |
| `.agents/skills/hallmark/references/data-viz.md` | agent-tooling | excluded-tooling | 48 | excluded | |
| `.agents/skills/hallmark/references/design-md.md` | agent-tooling | excluded-tooling | 53 | excluded | |
| `.agents/skills/hallmark/references/direction.md` | agent-tooling | excluded-tooling | 52 | excluded | |
| `.agents/skills/hallmark/references/export-formats.md` | agent-tooling | excluded-tooling | 80 | excluded | |
| `.agents/skills/hallmark/references/flow.md` | agent-tooling | excluded-tooling | 131 | excluded | |
| `.agents/skills/hallmark/references/fonts.md` | agent-tooling | excluded-tooling | 58 | excluded | |
| `.agents/skills/hallmark/references/gates.md` | agent-tooling | excluded-tooling | 243 | excluded | |
| `.agents/skills/hallmark/references/genres/atmospheric.md` | agent-tooling | excluded-tooling | 24 | excluded | |
| `.agents/skills/hallmark/references/genres/editorial.md` | agent-tooling | excluded-tooling | 24 | excluded | |
| `.agents/skills/hallmark/references/genres/modern-minimal.md` | agent-tooling | excluded-tooling | 24 | excluded | |
| `.agents/skills/hallmark/references/genres/playful.md` | agent-tooling | excluded-tooling | 24 | excluded | |
| `.agents/skills/hallmark/references/imagery.md` | agent-tooling | excluded-tooling | 99 | excluded | |
| `.agents/skills/hallmark/references/interaction-and-states.md` | agent-tooling | excluded-tooling | 89 | excluded | |
| `.agents/skills/hallmark/references/layout.md` | agent-tooling | excluded-tooling | 104 | excluded | |
| `.agents/skills/hallmark/references/macrostructures.md` | agent-tooling | excluded-tooling | 119 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/01-bento-grid.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/02-long-document.md` | agent-tooling | excluded-tooling | 35 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/03-marquee-hero.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/04-stat-led.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/05-workbench.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/06-conversational-faq.md` | agent-tooling | excluded-tooling | 28 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/07-manifesto.md` | agent-tooling | excluded-tooling | 28 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/08-photographic.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/09-quote-led.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/10-specimen.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/11-catalogue.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/12-letter.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/13-index-first.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/14-narrative-workflow.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/15-split-studio.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/16-feature-stack.md` | agent-tooling | excluded-tooling | 23 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/17-type-specimen.md` | agent-tooling | excluded-tooling | 19 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/18-portfolio-grid.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/19-map-diagram.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/20-ecosystem-index.md` | agent-tooling | excluded-tooling | 19 | excluded | |
| `.agents/skills/hallmark/references/macrostructures/21-component-playground.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/hallmark/references/microinteractions.md` | agent-tooling | excluded-tooling | 80 | excluded | |
| `.agents/skills/hallmark/references/patterns.md` | agent-tooling | excluded-tooling | 202 | excluded | |
| `.agents/skills/hallmark/references/redesign.md` | agent-tooling | excluded-tooling | 88 | excluded | |
| `.agents/skills/hallmark/references/responsive.md` | agent-tooling | excluded-tooling | 46 | excluded | |
| `.agents/skills/hallmark/references/review-finish.md` | agent-tooling | excluded-tooling | 19 | excluded | |
| `.agents/skills/hallmark/references/review-hero.md` | agent-tooling | excluded-tooling | 20 | excluded | |
| `.agents/skills/hallmark/references/scroll-choreography.md` | agent-tooling | excluded-tooling | 110 | excluded | |
| `.agents/skills/hallmark/references/texture.md` | agent-tooling | excluded-tooling | 90 | excluded | |
| `.agents/skills/hallmark/references/themes/README.md` | agent-tooling | excluded-tooling | 58 | excluded | |
| `.agents/skills/hallmark/references/themes/almanac.md` | agent-tooling | excluded-tooling | 103 | excluded | |
| `.agents/skills/hallmark/references/themes/arcade.md` | agent-tooling | excluded-tooling | 102 | excluded | |
| `.agents/skills/hallmark/references/themes/atelier.md` | agent-tooling | excluded-tooling | 98 | excluded | |
| `.agents/skills/hallmark/references/themes/bloom.md` | agent-tooling | excluded-tooling | 102 | excluded | |
| `.agents/skills/hallmark/references/themes/blueprint.md` | agent-tooling | excluded-tooling | 103 | excluded | |
| `.agents/skills/hallmark/references/themes/broadside.md` | agent-tooling | excluded-tooling | 108 | excluded | |
| `.agents/skills/hallmark/references/themes/brutal.md` | agent-tooling | excluded-tooling | 95 | excluded | |
| `.agents/skills/hallmark/references/themes/carnival.md` | agent-tooling | excluded-tooling | 104 | excluded | |
| `.agents/skills/hallmark/references/themes/cobalt.md` | agent-tooling | excluded-tooling | 101 | excluded | |
| `.agents/skills/hallmark/references/themes/console.md` | agent-tooling | excluded-tooling | 99 | excluded | |
| `.agents/skills/hallmark/references/themes/coral.md` | agent-tooling | excluded-tooling | 102 | excluded | |
| `.agents/skills/hallmark/references/themes/darkroom.md` | agent-tooling | excluded-tooling | 99 | excluded | |
| `.agents/skills/hallmark/references/themes/dose.md` | agent-tooling | excluded-tooling | 98 | excluded | |
| `.agents/skills/hallmark/references/themes/dusk.md` | agent-tooling | excluded-tooling | 105 | excluded | |
| `.agents/skills/hallmark/references/themes/editorial.md` | agent-tooling | excluded-tooling | 97 | excluded | |
| `.agents/skills/hallmark/references/themes/formwork.md` | agent-tooling | excluded-tooling | 107 | excluded | |
| `.agents/skills/hallmark/references/themes/furrow.md` | agent-tooling | excluded-tooling | 98 | excluded | |
| `.agents/skills/hallmark/references/themes/garden.md` | agent-tooling | excluded-tooling | 97 | excluded | |
| `.agents/skills/hallmark/references/themes/grid.md` | agent-tooling | excluded-tooling | 101 | excluded | |
| `.agents/skills/hallmark/references/themes/halftone.md` | agent-tooling | excluded-tooling | 106 | excluded | |
| `.agents/skills/hallmark/references/themes/hedgerow.md` | agent-tooling | excluded-tooling | 104 | excluded | |
| `.agents/skills/hallmark/references/themes/hum.md` | agent-tooling | excluded-tooling | 99 | excluded | |
| `.agents/skills/hallmark/references/themes/index.json` | agent-tooling | excluded-tooling | 2288 | excluded | |
| `.agents/skills/hallmark/references/themes/ink.md` | agent-tooling | excluded-tooling | 106 | excluded | |
| `.agents/skills/hallmark/references/themes/kiln.md` | agent-tooling | excluded-tooling | 108 | excluded | |
| `.agents/skills/hallmark/references/themes/loom.md` | agent-tooling | excluded-tooling | 106 | excluded | |
| `.agents/skills/hallmark/references/themes/lumen.md` | agent-tooling | excluded-tooling | 103 | excluded | |
| `.agents/skills/hallmark/references/themes/manifesto.md` | agent-tooling | excluded-tooling | 101 | excluded | |
| `.agents/skills/hallmark/references/themes/midnight.md` | agent-tooling | excluded-tooling | 97 | excluded | |
| `.agents/skills/hallmark/references/themes/newsprint.md` | agent-tooling | excluded-tooling | 102 | excluded | |
| `.agents/skills/hallmark/references/themes/overprint.md` | agent-tooling | excluded-tooling | 101 | excluded | |
| `.agents/skills/hallmark/references/themes/pasteup.md` | agent-tooling | excluded-tooling | 100 | excluded | |
| `.agents/skills/hallmark/references/themes/piste.md` | agent-tooling | excluded-tooling | 99 | excluded | |
| `.agents/skills/hallmark/references/themes/refract.md` | agent-tooling | excluded-tooling | 101 | excluded | |
| `.agents/skills/hallmark/references/themes/ribbon.md` | agent-tooling | excluded-tooling | 106 | excluded | |
| `.agents/skills/hallmark/references/themes/rim.md` | agent-tooling | excluded-tooling | 96 | excluded | |
| `.agents/skills/hallmark/references/themes/riso.md` | agent-tooling | excluded-tooling | 98 | excluded | |
| `.agents/skills/hallmark/references/themes/solstice.md` | agent-tooling | excluded-tooling | 104 | excluded | |
| `.agents/skills/hallmark/references/themes/specimen.md` | agent-tooling | excluded-tooling | 100 | excluded | |
| `.agents/skills/hallmark/references/themes/spore.md` | agent-tooling | excluded-tooling | 104 | excluded | |
| `.agents/skills/hallmark/references/themes/sport.md` | agent-tooling | excluded-tooling | 101 | excluded | |
| `.agents/skills/hallmark/references/themes/squeeze.md` | agent-tooling | excluded-tooling | 99 | excluded | |
| `.agents/skills/hallmark/references/themes/sticker.md` | agent-tooling | excluded-tooling | 106 | excluded | |
| `.agents/skills/hallmark/references/themes/studio.md` | agent-tooling | excluded-tooling | 99 | excluded | |
| `.agents/skills/hallmark/references/themes/terminal.md` | agent-tooling | excluded-tooling | 96 | excluded | |
| `.agents/skills/hallmark/references/themes/terrazzo.md` | agent-tooling | excluded-tooling | 106 | excluded | |
| `.agents/skills/hallmark/references/themes/ultraviolet.md` | agent-tooling | excluded-tooling | 106 | excluded | |
| `.agents/skills/hallmark/references/themes/vantage.md` | agent-tooling | excluded-tooling | 99 | excluded | |
| `.agents/skills/hallmark/references/themes/vellum.md` | agent-tooling | excluded-tooling | 105 | excluded | |
| `.agents/skills/hallmark/references/themes/wayfind.md` | agent-tooling | excluded-tooling | 105 | excluded | |
| `.agents/skills/hallmark/references/themes/werkstatt.md` | agent-tooling | excluded-tooling | 105 | excluded | |
| `.agents/skills/hallmark/scripts/capture.mjs` | agent-tooling | excluded-tooling | 132 | excluded | |
| `.agents/skills/hallmark/scripts/capture.test.mjs` | agent-tooling | excluded-tooling | 82 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/exemplars/atmospheric.html` | agent-tooling | excluded-tooling | 324 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/exemplars/editorial.html` | agent-tooling | excluded-tooling | 363 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/exemplars/modern-minimal.html` | agent-tooling | excluded-tooling | 527 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/exemplars/playful.html` | agent-tooling | excluded-tooling | 353 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/eyebrow-fail/index.html` | agent-tooling | excluded-tooling | 118 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/eyebrow-pass/index.html` | agent-tooling | excluded-tooling | 137 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/imagegen/imagegen.test.mjs` | agent-tooling | excluded-tooling | 134 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/kept/after.html` | agent-tooling | excluded-tooling | 27 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/kept/before.html` | agent-tooling | excluded-tooling | 26 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/slopped.html` | agent-tooling | excluded-tooling | 145 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/tailwind-fail/Feature.vue` | agent-tooling | excluded-tooling | 14 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/tailwind-fail/Hero.tsx` | agent-tooling | excluded-tooling | 33 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/tailwind-fail/index.html` | agent-tooling | excluded-tooling | 74 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/tailwind-fail/style.css` | agent-tooling | excluded-tooling | 6 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/tailwind-pass/Hero.tsx` | agent-tooling | excluded-tooling | 33 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/tailwind-pass/index.html` | agent-tooling | excluded-tooling | 57 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/tailwind-pass/style.css` | agent-tooling | excluded-tooling | 15 | excluded | |
| `.agents/skills/hallmark/scripts/fixtures/waiver/index.html` | agent-tooling | excluded-tooling | 54 | excluded | |
| `.agents/skills/hallmark/scripts/photos.json` | agent-tooling | excluded-tooling | 1 | excluded | |
| `.agents/skills/hallmark/scripts/picture.mjs` | agent-tooling | excluded-tooling | 71 | excluded | |
| `.agents/skills/hallmark/scripts/refcheck.mjs` | agent-tooling | excluded-tooling | 405 | excluded | |
| `.agents/skills/hallmark/scripts/reroll-exhaustion.test.mjs` | agent-tooling | excluded-tooling | 48 | excluded | |
| `.agents/skills/hallmark/scripts/sloplint-render.mjs` | agent-tooling | excluded-tooling | 1283 | excluded | |
| `.agents/skills/hallmark/scripts/sloplint-render.test.mjs` | agent-tooling | excluded-tooling | 66 | excluded | |
| `.agents/skills/hallmark/scripts/sloplint.mjs` | agent-tooling | excluded-tooling | 4426 | excluded | |
| `.agents/skills/hallmark/scripts/theme.mjs` | agent-tooling | excluded-tooling | 660 | excluded | |
| `.agents/skills/hallmark/scripts/theme.test.mjs` | agent-tooling | excluded-tooling | 44 | excluded | |
| `.agents/skills/impeccable/SKILL.md` | agent-tooling | excluded-tooling | 88 | excluded | |
| `.agents/skills/impeccable/agents/impeccable_asset_producer.toml` | agent-tooling | excluded-tooling | 47 | excluded | |
| `.agents/skills/impeccable/agents/impeccable_documenter.toml` | agent-tooling | excluded-tooling | 27 | excluded | |
| `.agents/skills/impeccable/agents/impeccable_finish_reviewer.toml` | agent-tooling | excluded-tooling | 41 | excluded | |
| `.agents/skills/impeccable/agents/impeccable_manual_edit_applier.toml` | agent-tooling | excluded-tooling | 96 | excluded | |
| `.agents/skills/impeccable/agents/impeccable_motion_reviewer.toml` | agent-tooling | excluded-tooling | 32 | excluded | |
| `.agents/skills/impeccable/agents/openai.yaml` | agent-tooling | excluded-tooling | 4 | excluded | |
| `.agents/skills/impeccable/reference/adapt.md` | agent-tooling | excluded-tooling | 318 | excluded | |
| `.agents/skills/impeccable/reference/adapt.native.md` | agent-tooling | excluded-tooling | 58 | excluded | |
| `.agents/skills/impeccable/reference/android.md` | agent-tooling | excluded-tooling | 46 | excluded | |
| `.agents/skills/impeccable/reference/animate.md` | agent-tooling | excluded-tooling | 106 | excluded | |
| `.agents/skills/impeccable/reference/audit.md` | agent-tooling | excluded-tooling | 157 | excluded | |
| `.agents/skills/impeccable/reference/audit.native.md` | agent-tooling | excluded-tooling | 150 | excluded | |
| `.agents/skills/impeccable/reference/bolder.md` | agent-tooling | excluded-tooling | 33 | excluded | |
| `.agents/skills/impeccable/reference/clarify.md` | agent-tooling | excluded-tooling | 94 | excluded | |
| `.agents/skills/impeccable/reference/colorize.md` | agent-tooling | excluded-tooling | 86 | excluded | |
| `.agents/skills/impeccable/reference/component-review.md` | agent-tooling | excluded-tooling | 63 | excluded | |
| `.agents/skills/impeccable/reference/craft-floor.md` | agent-tooling | excluded-tooling | 50 | excluded | |
| `.agents/skills/impeccable/reference/craft.md` | agent-tooling | excluded-tooling | 5 | excluded | |
| `.agents/skills/impeccable/reference/critique-rubric.md` | agent-tooling | excluded-tooling | 496 | excluded | |
| `.agents/skills/impeccable/reference/critique.md` | agent-tooling | excluded-tooling | 352 | excluded | |
| `.agents/skills/impeccable/reference/degraded/asset-producer.md` | agent-tooling | excluded-tooling | 44 | excluded | |
| `.agents/skills/impeccable/reference/degraded/documenter.md` | agent-tooling | excluded-tooling | 24 | excluded | |
| `.agents/skills/impeccable/reference/degraded/finish-reviewer.md` | agent-tooling | excluded-tooling | 38 | excluded | |
| `.agents/skills/impeccable/reference/degraded/manual-edit-applier.md` | agent-tooling | excluded-tooling | 93 | excluded | |
| `.agents/skills/impeccable/reference/degraded/motion-reviewer.md` | agent-tooling | excluded-tooling | 29 | excluded | |
| `.agents/skills/impeccable/reference/delight.md` | agent-tooling | excluded-tooling | 70 | excluded | |
| `.agents/skills/impeccable/reference/distill.md` | agent-tooling | excluded-tooling | 111 | excluded | |
| `.agents/skills/impeccable/reference/doctor.md` | agent-tooling | excluded-tooling | 58 | excluded | |
| `.agents/skills/impeccable/reference/document.md` | agent-tooling | excluded-tooling | 418 | excluded | |
| `.agents/skills/impeccable/reference/extract.md` | agent-tooling | excluded-tooling | 69 | excluded | |
| `.agents/skills/impeccable/reference/foundations.md` | agent-tooling | excluded-tooling | 44 | excluded | |
| `.agents/skills/impeccable/reference/generate.md` | agent-tooling | excluded-tooling | 101 | excluded | |
| `.agents/skills/impeccable/reference/harden.md` | agent-tooling | excluded-tooling | 362 | excluded | |
| `.agents/skills/impeccable/reference/hooks.md` | agent-tooling | excluded-tooling | 120 | excluded | |
| `.agents/skills/impeccable/reference/init.md` | agent-tooling | excluded-tooling | 133 | excluded | |
| `.agents/skills/impeccable/reference/ios.md` | agent-tooling | excluded-tooling | 51 | excluded | |
| `.agents/skills/impeccable/reference/layout.md` | agent-tooling | excluded-tooling | 84 | excluded | |
| `.agents/skills/impeccable/reference/live-setup.md` | agent-tooling | excluded-tooling | 104 | excluded | |
| `.agents/skills/impeccable/reference/live.md` | agent-tooling | excluded-tooling | 345 | excluded | |
| `.agents/skills/impeccable/reference/mode-operate.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/impeccable/reference/mode-persuade.md` | agent-tooling | excluded-tooling | 19 | excluded | |
| `.agents/skills/impeccable/reference/mode-read.md` | agent-tooling | excluded-tooling | 21 | excluded | |
| `.agents/skills/impeccable/reference/new-work-comp.md` | agent-tooling | excluded-tooling | 24 | excluded | |
| `.agents/skills/impeccable/reference/new-work-world.md` | agent-tooling | excluded-tooling | 20 | excluded | |
| `.agents/skills/impeccable/reference/new-work.md` | agent-tooling | excluded-tooling | 123 | excluded | |
| `.agents/skills/impeccable/reference/onboard.md` | agent-tooling | excluded-tooling | 235 | excluded | |
| `.agents/skills/impeccable/reference/operate.md` | agent-tooling | excluded-tooling | 61 | excluded | |
| `.agents/skills/impeccable/reference/optimize.md` | agent-tooling | excluded-tooling | 257 | excluded | |
| `.agents/skills/impeccable/reference/overdrive.md` | agent-tooling | excluded-tooling | 127 | excluded | |
| `.agents/skills/impeccable/reference/polish.md` | agent-tooling | excluded-tooling | 105 | excluded | |
| `.agents/skills/impeccable/reference/quieter.md` | agent-tooling | excluded-tooling | 99 | excluded | |
| `.agents/skills/impeccable/reference/region-map.md` | agent-tooling | excluded-tooling | 26 | excluded | |
| `.agents/skills/impeccable/reference/routing.md` | agent-tooling | excluded-tooling | 24 | excluded | |
| `.agents/skills/impeccable/reference/shape.md` | agent-tooling | excluded-tooling | 59 | excluded | |
| `.agents/skills/impeccable/reference/typeset.md` | agent-tooling | excluded-tooling | 96 | excluded | |
| `.agents/skills/impeccable/reference/visualize.md` | agent-tooling | excluded-tooling | 47 | excluded | |
| `.agents/skills/impeccable/scripts/VERSION` | agent-tooling | excluded-tooling | 1 | excluded | |
| `.agents/skills/impeccable/scripts/command-metadata.json` | agent-tooling | excluded-tooling | 98 | excluded | |
| `.agents/skills/impeccable/scripts/data/font-index-failures.json` | agent-tooling | excluded-tooling | 121 | excluded | |
| `.agents/skills/impeccable/scripts/data/font-index.json` | agent-tooling | excluded-tooling | 1 | excluded | |
| `.agents/skills/impeccable/scripts/engine-checksums.txt` | agent-tooling | excluded-tooling | 9 | excluded | |
| `.agents/skills/impeccable/scripts/impeccable` | agent-tooling | excluded-tooling | 342 | excluded | |
| `.agents/skills/impeccable/scripts/impeccable.cmd` | agent-tooling | excluded-tooling | 363 | excluded | |
| `.agents/skills/impeccable/scripts/live-browser-dom.js` | agent-tooling | excluded-tooling | 320 | excluded | |
| `.agents/skills/impeccable/scripts/live-browser-ignores.js` | agent-tooling | excluded-tooling | 246 | excluded | |
| `.agents/skills/impeccable/scripts/live-browser-session.js` | agent-tooling | excluded-tooling | 183 | excluded | |
| `.agents/skills/impeccable/scripts/live-browser.js` | agent-tooling | excluded-tooling | 13925 | excluded | |
| `.agents/skills/impeccable/scripts/modern-screenshot.umd.js` | agent-tooling | excluded-tooling | 14 | excluded | |
| `.agents/skills/interface-review/SKILL.md` | agent-tooling | excluded-tooling | 149 | excluded | |
| `.agents/skills/interface-review/agents/openai.yaml` | agent-tooling | excluded-tooling | 5 | excluded | |
| `.agents/skills/interface-review/removed-signals.md` | agent-tooling | excluded-tooling | 43 | excluded | |
| `.agents/skills/interface-review/scope-resolution.md` | agent-tooling | excluded-tooling | 97 | excluded | |
| `.claude/skills/codex-delegate/SKILL.md` | agent-tooling | excluded-tooling | 182 | excluded | |
| `.claude/skills/codex-delegate/references/dispatch-and-poll.md` | agent-tooling | excluded-tooling | 234 | excluded | |
| `.claude/skills/codex-delegate/references/multi-task-queues.md` | agent-tooling | excluded-tooling | 66 | excluded | |
| `.claude/skills/codex-delegate/references/review-and-land.md` | agent-tooling | excluded-tooling | 126 | excluded | |
| `.claude/skills/codex-delegate/references/writing-the-brief.md` | agent-tooling | excluded-tooling | 125 | excluded | |
| `.claude/skills/codex-delegate/scripts/relay.mjs` | agent-tooling | excluded-tooling | 834 | excluded | |
| `.claude/skills/delegate-setup/SKILL.md` | agent-tooling | excluded-tooling | 199 | excluded | |
| `.claude/skills/delegate-setup/references/schema.md` | agent-tooling | excluded-tooling | 102 | excluded | |
| `.claude/skills/delegate-setup/references/setup-dialogue.md` | agent-tooling | excluded-tooling | 102 | excluded | |
| `.claude/skills/delegate-setup/scripts/config.mjs` | agent-tooling | excluded-tooling | 508 | excluded | |
| `.claude/skills/delegate-setup/scripts/discover.mjs` | agent-tooling | excluded-tooling | 472 | excluded | |
| `.claude/skills/delegate-setup/scripts/implementers.mjs` | agent-tooling | excluded-tooling | 470 | excluded | |
| `.claude/skills/delegate-setup/scripts/lane.mjs` | agent-tooling | excluded-tooling | 205 | excluded | |
| `.claude/skills/opencode-delegate/SKILL.md` | agent-tooling | excluded-tooling | 184 | excluded | |
| `.claude/skills/opencode-delegate/references/dispatch-and-poll.md` | agent-tooling | excluded-tooling | 158 | excluded | |
| `.claude/skills/opencode-delegate/references/multi-task-queues.md` | agent-tooling | excluded-tooling | 68 | excluded | |
| `.claude/skills/opencode-delegate/references/review-and-land.md` | agent-tooling | excluded-tooling | 125 | excluded | |
| `.claude/skills/opencode-delegate/references/writing-the-brief.md` | agent-tooling | excluded-tooling | 142 | excluded | |
| `.claude/skills/opencode-delegate/scripts/relay.mjs` | agent-tooling | excluded-tooling | 781 | excluded | |
| `.claude/skills/speckit-analyze/SKILL.md` | agent-tooling | excluded-tooling | 262 | excluded | |
| `.claude/skills/speckit-checklist/SKILL.md` | agent-tooling | excluded-tooling | 386 | excluded | |
| `.claude/skills/speckit-clarify/SKILL.md` | agent-tooling | excluded-tooling | 294 | excluded | |
| `.claude/skills/speckit-constitution/SKILL.md` | agent-tooling | excluded-tooling | 182 | excluded | |
| `.claude/skills/speckit-converge/SKILL.md` | agent-tooling | excluded-tooling | 285 | excluded | |
| `.claude/skills/speckit-implement/SKILL.md` | agent-tooling | excluded-tooling | 229 | excluded | |
| `.claude/skills/speckit-plan/SKILL.md` | agent-tooling | excluded-tooling | 169 | excluded | |
| `.claude/skills/speckit-specify/SKILL.md` | agent-tooling | excluded-tooling | 348 | excluded | |
| `.claude/skills/speckit-tasks/SKILL.md` | agent-tooling | excluded-tooling | 218 | excluded | |
| `.claude/skills/speckit-taskstoissues/SKILL.md` | agent-tooling | excluded-tooling | 120 | excluded | |
| `.coderabbit.yaml` | config | P1 | 8 | static-pass | static pass A/C |
| `.env.example` | config | P1 | 6 | static-pass | static pass A/C |
| `.env.stack-b.example` | config | P1 | 14 | static-pass | static pass A/C |
| `.gitattributes` | config | P1 | 2 | static-pass | static pass A/C |
| `.github/workflows/ci.yml` | ci | P1 | 739 | static-pass | static pass A/C |
| `.github/workflows/deploy.yml` | ci | P1 | 175 | static-pass | static pass A/C |
| `.gitignore` | config | P1 | 107 | static-pass | static pass A/C |
| `.nvmrc` | config | P1 | 1 | static-pass | static pass A/C |
| `.prettierignore` | config | P1 | 15 | static-pass | static pass A/C |
| `.prettierrc` | config | P1 | 4 | static-pass | static pass A/C |
| `.specify/.gitignore` | agent-tooling | excluded-tooling | 14 | excluded | |
| `.specify/init-options.json` | agent-tooling | excluded-tooling | 10 | excluded | |
| `.specify/integration.json` | agent-tooling | excluded-tooling | 15 | excluded | |
| `.specify/integrations/claude.manifest.json` | agent-tooling | excluded-tooling | 17 | excluded | |
| `.specify/integrations/speckit.manifest.json` | agent-tooling | excluded-tooling | 19 | excluded | |
| `.specify/memory/.constitution-template.json` | agent-tooling | excluded-tooling | 4 | excluded | |
| `.specify/memory/constitution.md` | agent-tooling | excluded-tooling | 413 | excluded | |
| `.specify/scripts/powershell/check-prerequisites.ps1` | agent-tooling | excluded-tooling | 194 | excluded | |
| `.specify/scripts/powershell/common.ps1` | agent-tooling | excluded-tooling | 813 | excluded | |
| `.specify/scripts/powershell/create-new-feature.ps1` | agent-tooling | excluded-tooling | 357 | excluded | |
| `.specify/scripts/powershell/resolve-template.ps1` | agent-tooling | excluded-tooling | 38 | excluded | |
| `.specify/scripts/powershell/setup-plan.ps1` | agent-tooling | excluded-tooling | 90 | excluded | |
| `.specify/scripts/powershell/setup-tasks.ps1` | agent-tooling | excluded-tooling | 93 | excluded | |
| `.specify/templates/checklist-template.md` | agent-tooling | excluded-tooling | 45 | excluded | |
| `.specify/templates/constitution-template.md` | agent-tooling | excluded-tooling | 50 | excluded | |
| `.specify/templates/plan-template.md` | agent-tooling | excluded-tooling | 113 | excluded | |
| `.specify/templates/spec-template.md` | agent-tooling | excluded-tooling | 131 | excluded | |
| `.specify/templates/tasks-template.md` | agent-tooling | excluded-tooling | 252 | excluded | |
| `.specify/workflows/speckit/workflow.yml` | agent-tooling | excluded-tooling | 74 | excluded | |
| `.specify/workflows/workflow-registry.json` | agent-tooling | excluded-tooling | 13 | excluded | |
| `AGENTS.md` | docs-spec | read-for-context | 9 | todo | |
| `DESIGN.md` | docs-spec | read-for-context | 287 | todo | |
| `LIFTER_Claude_Files/LIFTER_BRD_PRD_Claude_Master.docx` | binary | excluded-binary | 207 | excluded | |
| `LIFTER_Claude_Files/LIFTER_BRD_PRD_Claude_Master.md` | docs-spec | read-for-context | 360 | todo | |
| `LIFTER_Claude_Files/LIFTER_Claude_Kickoff_Prompt.txt` | docs-spec | read-for-context | 20 | todo | |
| `README.md` | docs-spec | read-for-context | 531 | todo | |
| `app/(app)/actions.ts` | app-route | P1-server-code | 15 | static-pass | static pass A (server code) |
| `app/(app)/catalog-variations/catalog-variations.module.css` | app-route | P1-server-code | 14 | todo | |
| `app/(app)/catalog-variations/page.tsx` | app-route | P1-server-code | 100 | todo | |
| `app/(app)/check-ins/actions.ts` | app-route | P1-server-code | 11 | static-pass | static pass A (server code) |
| `app/(app)/check-ins/page.tsx` | app-route | P1-server-code | 75 | todo | |
| `app/(app)/clients/[clientId]/ClientDetailsTabs.module.css` | app-route | P1-server-code | 50 | todo | |
| `app/(app)/clients/[clientId]/ClientDetailsTabs.tsx` | app-route | P1-server-code | 130 | todo | |
| `app/(app)/clients/[clientId]/actions.ts` | app-route | P1-server-code | 78 | static-pass | static pass A (server code) |
| `app/(app)/clients/[clientId]/error.tsx` | app-route | P1-server-code | 32 | todo | |
| `app/(app)/clients/[clientId]/goal-actions.ts` | app-route | P1-server-code | 33 | static-pass | static pass A (server code) |
| `app/(app)/clients/[clientId]/page.tsx` | app-route | P1-server-code | 93 | todo | |
| `app/(app)/clients/[clientId]/progress/actions.ts` | app-route | P1-server-code | 18 | static-pass | static pass A (server code) |
| `app/(app)/clients/[clientId]/progress/page.tsx` | app-route | P1-server-code | 89 | todo | |
| `app/(app)/clients/page.tsx` | app-route | P1-server-code | 389 | todo | |
| `app/(app)/exercise-library/ExerciseAuthoringForm.tsx` | app-route | P1-server-code | 98 | todo | |
| `app/(app)/exercise-library/ExerciseLibraryResults.tsx` | app-route | P1-server-code | 78 | todo | |
| `app/(app)/exercise-library/[exerciseId]/edit/page.tsx` | app-route | P1-server-code | 96 | todo | |
| `app/(app)/exercise-library/[exerciseId]/page.tsx` | app-route | P1-server-code | 223 | todo | |
| `app/(app)/exercise-library/actions.ts` | app-route | P1-server-code | 476 | static-pass | static pass A (server code) |
| `app/(app)/exercise-library/exercise-library.module.css` | app-route | P1-server-code | 73 | todo | |
| `app/(app)/exercise-library/new/page.tsx` | app-route | P1-server-code | 133 | todo | |
| `app/(app)/exercise-library/page.tsx` | app-route | P1-server-code | 212 | todo | |
| `app/(app)/forms/ProductionFormsConsole.tsx` | app-route | P1-server-code | 61 | todo | |
| `app/(app)/forms/actions.ts` | app-route | P1-server-code | 108 | static-pass | static pass A (server code) |
| `app/(app)/forms/page.tsx` | app-route | P1-server-code | 50 | todo | |
| `app/(app)/layout.tsx` | app-route | P1-server-code | 69 | todo | |
| `app/(app)/notifications/actions.ts` | app-route | P1-server-code | 138 | static-pass | static pass A (server code) |
| `app/(app)/packages/PackagesManager.tsx` | app-route | P1-server-code | 772 | todo | |
| `app/(app)/packages/actions.ts` | app-route | P1-server-code | 28 | static-pass | static pass A (server code) |
| `app/(app)/packages/error.tsx` | app-route | P1-server-code | 30 | todo | |
| `app/(app)/packages/loading.tsx` | app-route | P1-server-code | 15 | todo | |
| `app/(app)/packages/packages.module.css` | app-route | P1-server-code | 208 | todo | |
| `app/(app)/packages/page.tsx` | app-route | P1-server-code | 70 | todo | |
| `app/(app)/packages/tier-names-actions.ts` | app-route | P1-server-code | 13 | static-pass | static pass A (server code) |
| `app/(app)/page.tsx` | app-route | P1-server-code | 62 | todo | |
| `app/(app)/payments/[subscriptionId]/page.tsx` | app-route | P1-server-code | 84 | todo | |
| `app/(app)/payments/error.tsx` | app-route | P1-server-code | 32 | todo | |
| `app/(app)/payments/loading.tsx` | app-route | P1-server-code | 22 | todo | |
| `app/(app)/payments/page.tsx` | app-route | P1-server-code | 120 | todo | |
| `app/(app)/payroll/actions.ts` | app-route | P1-server-code | 62 | static-pass | static pass A (server code) |
| `app/(app)/payroll/page.tsx` | app-route | P1-server-code | 74 | todo | |
| `app/(app)/plans/actions.ts` | app-route | P1-server-code | 14 | static-pass | static pass A (server code) |
| `app/(app)/plans/publish-actions.ts` | app-route | P1-server-code | 14 | static-pass | static pass A (server code) |
| `app/(app)/registration-approvals/[clientId]/page.tsx` | app-route | P1-server-code | 99 | todo | |
| `app/(app)/registration-approvals/actions.ts` | app-route | P1-server-code | 56 | static-pass | static pass A (server code) |
| `app/(app)/registration-approvals/error.tsx` | app-route | P1-server-code | 32 | todo | |
| `app/(app)/registration-approvals/loading.tsx` | app-route | P1-server-code | 22 | todo | |
| `app/(app)/registration-approvals/page.tsx` | app-route | P1-server-code | 127 | todo | |
| `app/(app)/registration-links/actions.ts` | app-route | P1-server-code | 13 | static-pass | static pass A (server code) |
| `app/(app)/registration-links/error.tsx` | app-route | P1-server-code | 20 | todo | |
| `app/(app)/registration-links/loading.tsx` | app-route | P1-server-code | 13 | todo | |
| `app/(app)/registration-links/page.tsx` | app-route | P1-server-code | 76 | todo | |
| `app/(app)/reports/ExportSection.tsx` | app-route | P1-server-code | 316 | todo | |
| `app/(app)/reports/ReportsView.tsx` | app-route | P1-server-code | 961 | todo | |
| `app/(app)/reports/actions.ts` | app-route | P1-server-code | 97 | static-pass | static pass A (server code) |
| `app/(app)/reports/page.tsx` | app-route | P1-server-code | 383 | todo | |
| `app/(app)/reports/reports.module.css` | app-route | P1-server-code | 298 | todo | |
| `app/(app)/staff-brand-scope.module.css` | app-route | P1-server-code | 10 | todo | |
| `app/(app)/trainer-check-ins/page.tsx` | app-route | P1-server-code | 1 | todo | |
| `app/(app)/workforce/check-ins/actions.ts` | app-route | P1-server-code | 239 | static-pass | static pass A (server code) |
| `app/(app)/workforce/check-ins/loading.tsx` | app-route | P1-server-code | 24 | todo | |
| `app/(app)/workforce/check-ins/page.tsx` | app-route | P1-server-code | 225 | todo | |
| `app/(app)/workforce/finalize/actions.ts` | app-route | P1-server-code | 39 | static-pass | static pass A (server code) |
| `app/(app)/workforce/finalize/page.tsx` | app-route | P1-server-code | 106 | todo | |
| `app/(app)/workforce/quality/actions.ts` | app-route | P1-server-code | 13 | static-pass | static pass A (server code) |
| `app/(app)/workforce/quality/loading.tsx` | app-route | P1-server-code | 24 | todo | |
| `app/(app)/workforce/quality/page.tsx` | app-route | P1-server-code | 220 | todo | |
| `app/(app)/workforce/report/actions.ts` | app-route | P1-server-code | 218 | static-pass | static pass A (server code) |
| `app/(app)/workforce/report/page.tsx` | app-route | P1-server-code | 182 | todo | |
| `app/(app)/workforce/report/refund-fault-actions.ts` | app-route | P1-server-code | 120 | static-pass | static pass A (server code) |
| `app/(app)/workforce/sales-projection/page.tsx` | app-route | P1-server-code | 102 | todo | |
| `app/(app)/workforce/strikes/actions.ts` | app-route | P1-server-code | 63 | static-pass | static pass A (server code) |
| `app/(app)/workforce/strikes/loading.tsx` | app-route | P1-server-code | 10 | todo | |
| `app/(app)/workforce/strikes/page.tsx` | app-route | P1-server-code | 65 | todo | |
| `app/(app)/workspace-leaderboard/WorkspacePicker.tsx` | app-route | P1-server-code | 42 | todo | |
| `app/(app)/workspace-leaderboard/actions.ts` | app-route | P1-server-code | 68 | static-pass | static pass A (server code) |
| `app/(app)/workspace-leaderboard/error.tsx` | app-route | P1-server-code | 12 | todo | |
| `app/(app)/workspace-leaderboard/page.tsx` | app-route | P1-server-code | 68 | todo | |
| `app/(app)/workspace-leaderboard/review/ApproveForm.tsx` | app-route | P1-server-code | 182 | todo | |
| `app/(app)/workspace-leaderboard/review/page.tsx` | app-route | P1-server-code | 82 | todo | |
| `app/(app)/workspace-leaderboard/workspaces.ts` | app-route | P1-server-code | 33 | todo | |
| `app/(app)/workspaces/WorkspacesManager.tsx` | app-route | P1-server-code | 147 | todo | |
| `app/(app)/workspaces/actions.ts` | app-route | P1-server-code | 23 | static-pass | static pass A (server code) |
| `app/(app)/workspaces/page.tsx` | app-route | P1-server-code | 12 | todo | |
| `app/(app)/workspaces/workspaces.module.css` | app-route | P1-server-code | 25 | todo | |
| `app/(client)/account/settings/LeaderboardSettingsForms.tsx` | app-route | P1-server-code | 141 | todo | |
| `app/(client)/account/settings/actions.ts` | app-route | P1-server-code | 44 | static-pass | static pass A (server code) |
| `app/(client)/account/settings/error.tsx` | app-route | P1-server-code | 12 | todo | |
| `app/(client)/account/settings/page.tsx` | app-route | P1-server-code | 72 | todo | |
| `app/(client)/account/status/actions.ts` | app-route | P1-server-code | 38 | static-pass | static pass A (server code) |
| `app/(client)/account/status/error.tsx` | app-route | P1-server-code | 32 | todo | |
| `app/(client)/account/status/loading.tsx` | app-route | P1-server-code | 22 | todo | |
| `app/(client)/account/status/page.tsx` | app-route | P1-server-code | 26 | todo | |
| `app/(client)/forms/[assignmentId]/loading.tsx` | app-route | P1-server-code | 19 | todo | |
| `app/(client)/forms/[assignmentId]/page.tsx` | app-route | P1-server-code | 37 | todo | |
| `app/(client)/leaderboard/page.tsx` | app-route | P1-server-code | 10 | todo | |
| `app/(client)/plans/[planId]/export/route.ts` | app-route | P1-server-code | 135 | static-pass | static pass A (server code) |
| `app/(client)/plans/[planId]/page.tsx` | app-route | P1-server-code | 216 | todo | |
| `app/(client)/plans/[planId]/print/page.tsx` | app-route | P1-server-code | 49 | todo | |
| `app/(client)/plans/actions.ts` | app-route | P1-server-code | 51 | static-pass | static pass A (server code) |
| `app/(client)/plans/page.tsx` | app-route | P1-server-code | 94 | todo | |
| `app/(client)/progress/actions.ts` | app-route | P1-server-code | 22 | static-pass | static pass A (server code) |
| `app/(client)/progress/error.tsx` | app-route | P1-server-code | 31 | todo | |
| `app/(client)/progress/page.tsx` | app-route | P1-server-code | 113 | todo | |
| `app/(client)/subscription-expired/page.tsx` | app-route | P1-server-code | 17 | todo | |
| `app/(client)/welcome/page.tsx` | app-route | P1-server-code | 69 | todo | |
| `app/(dashboard)/branding/WorkspaceSwitcher.tsx` | app-route | P1-server-code | 106 | todo | |
| `app/(dashboard)/branding/actions.ts` | app-route | P1-server-code | 91 | static-pass | static pass A (server code) |
| `app/(dashboard)/branding/branding.module.css` | app-route | P1-server-code | 144 | todo | |
| `app/(dashboard)/branding/page.tsx` | app-route | P1-server-code | 228 | todo | |
| `app/(dashboard)/branding/upload-actions.ts` | app-route | P1-server-code | 278 | static-pass | static pass A (server code) |
| `app/(dashboard)/catalog-foods/actions.ts` | app-route | P1-server-code | 190 | static-pass | static pass A (server code) |
| `app/(dashboard)/catalog-variations/actions.ts` | app-route | P1-server-code | 166 | static-pass | static pass A (server code) |
| `app/(dev)/print-sample/page.tsx` | app-dev-only | P2 | 84 | todo | |
| `app/(dev)/print-sample/print.module.css` | app-dev-only | P2 | 68 | todo | |
| `app/(dev)/showcase/ComponentDemos.tsx` | app-dev-only | P2 | 245 | todo | |
| `app/(dev)/showcase/ShellDemo.tsx` | app-dev-only | P2 | 87 | todo | |
| `app/(dev)/showcase/catalog-foods/CatalogFoodsShowcaseClient.tsx` | app-dev-only | P2 | 91 | todo | |
| `app/(dev)/showcase/catalog-foods/catalog-foods.module.css` | app-dev-only | P2 | 7 | todo | |
| `app/(dev)/showcase/catalog-foods/page.tsx` | app-dev-only | P2 | 69 | todo | |
| `app/(dev)/showcase/catalog/CatalogPreview.tsx` | app-dev-only | P2 | 36 | todo | |
| `app/(dev)/showcase/catalog/page.module.css` | app-dev-only | P2 | 86 | todo | |
| `app/(dev)/showcase/catalog/page.tsx` | app-dev-only | P2 | 405 | todo | |
| `app/(dev)/showcase/f14-banner/PreviewForm.tsx` | app-dev-only | P2 | 77 | todo | |
| `app/(dev)/showcase/f14-banner/page.module.css` | app-dev-only | P2 | 215 | todo | |
| `app/(dev)/showcase/f14-banner/page.tsx` | app-dev-only | P2 | 199 | todo | |
| `app/(dev)/showcase/f14-branding/page.module.css` | app-dev-only | P2 | 12 | todo | |
| `app/(dev)/showcase/f14-branding/page.tsx` | app-dev-only | P2 | 37 | todo | |
| `app/(dev)/showcase/f14-hero/HeroPreviewSignup.tsx` | app-dev-only | P2 | 34 | todo | |
| `app/(dev)/showcase/f14-hero/page.tsx` | app-dev-only | P2 | 50 | todo | |
| `app/(dev)/showcase/f14-upload/UploadHardeningShowcase.tsx` | app-dev-only | P2 | 126 | todo | |
| `app/(dev)/showcase/f14-upload/page.module.css` | app-dev-only | P2 | 17 | todo | |
| `app/(dev)/showcase/f14-upload/page.tsx` | app-dev-only | P2 | 22 | todo | |
| `app/(dev)/showcase/f17-planner/F17Interactive.tsx` | app-dev-only | P2 | 127 | todo | |
| `app/(dev)/showcase/f17-planner/fixtures.ts` | app-dev-only | P2 | 228 | todo | |
| `app/(dev)/showcase/f17-planner/page.module.css` | app-dev-only | P2 | 25 | todo | |
| `app/(dev)/showcase/f17-planner/page.tsx` | app-dev-only | P2 | 76 | todo | |
| `app/(dev)/showcase/f18-plan-editor/F18PlanEditorPreview.tsx` | app-dev-only | P2 | 32 | todo | |
| `app/(dev)/showcase/f18-plan-editor/mock.ts` | app-dev-only | P2 | 166 | todo | |
| `app/(dev)/showcase/f18-plan-editor/page.module.css` | app-dev-only | P2 | 49 | todo | |
| `app/(dev)/showcase/f18-plan-editor/page.tsx` | app-dev-only | P2 | 60 | todo | |
| `app/(dev)/showcase/f18-template-manager/F18TemplateManagerPreview.tsx` | app-dev-only | P2 | 80 | todo | |
| `app/(dev)/showcase/f18-template-manager/page.module.css` | app-dev-only | P2 | 49 | todo | |
| `app/(dev)/showcase/f18-template-manager/page.tsx` | app-dev-only | P2 | 82 | todo | |
| `app/(dev)/showcase/forms/page.tsx` | app-dev-only | P2 | 12 | todo | |
| `app/(dev)/showcase/forms/s14/page.tsx` | app-dev-only | P2 | 45 | todo | |
| `app/(dev)/showcase/forms/staff/page.tsx` | app-dev-only | P2 | 25 | todo | |
| `app/(dev)/showcase/monthly-quality/MonthlyQualityPreview.tsx` | app-dev-only | P2 | 96 | todo | |
| `app/(dev)/showcase/monthly-quality/fixtures.ts` | app-dev-only | P2 | 62 | todo | |
| `app/(dev)/showcase/monthly-quality/page.tsx` | app-dev-only | P2 | 27 | todo | |
| `app/(dev)/showcase/page.tsx` | app-dev-only | P2 | 275 | todo | |
| `app/(dev)/showcase/shell/page.tsx` | app-dev-only | P2 | 54 | todo | |
| `app/(dev)/showcase/showcase.module.css` | app-dev-only | P2 | 143 | todo | |
| `app/api/branding/[token]/[role]/route.ts` | api-route | P1 | 53 | static-pass | static pass A/C |
| `app/api/branding/draft-image/route.ts` | api-route | P1 | 100 | static-pass | static pass A/C |
| `app/api/branding/draft/route.ts` | api-route | P1 | 42 | static-pass | static pass A/C |
| `app/api/forms/alerts/route.ts` | api-route | P1 | 80 | static-pass | static pass A/C |
| `app/api/forms/assignments/[assignmentId]/corrections/route.ts` | api-route | P1 | 165 | static-pass | static pass A/C |
| `app/api/forms/assignments/[assignmentId]/draft/route.ts` | api-route | P1 | 138 | static-pass | static pass A/C |
| `app/api/forms/assignments/[assignmentId]/submit/route.ts` | api-route | P1 | 97 | static-pass | static pass A/C |
| `app/api/forms/telegram/link/route.ts` | api-route | P1 | 22 | static-pass | static pass A/C |
| `app/api/forms/telegram/unlink/route.ts` | api-route | P1 | 19 | static-pass | static pass A/C |
| `app/api/health/route.ts` | api-route | P1 | 14 | static-pass | static pass A/C |
| `app/api/internal/forms/telegram-worker/route.ts` | api-route | P1 | 26 | static-pass | static pass A/C |
| `app/api/internal/staff-reset-hook/route.ts` | api-route | P1 | 134 | static-pass | static pass A/C |
| `app/api/progress-coaching/food-replacement/approve/route.ts` | api-route | P1 | 7 | static-pass | static pass A/C |
| `app/api/progress-coaching/food-replacement/reject/route.ts` | api-route | P1 | 7 | static-pass | static pass A/C |
| `app/api/progress-coaching/food-replacement/requests/route.ts` | api-route | P1 | 22 | static-pass | static pass A/C |
| `app/api/progress-coaching/food-replacement/select/route.ts` | api-route | P1 | 7 | static-pass | static pass A/C |
| `app/api/reports/po-export/[jobId]/route.ts` | api-route | P1 | 76 | static-pass | static pass A/C |
| `app/api/reports/po-export/route.ts` | api-route | P1 | 47 | static-pass | static pass A/C |
| `app/api/telegram/webhook/route.ts` | api-route | P1 | 38 | static-pass | static pass A/C |
| `app/api/workouts/copy-prompt/route.ts` | api-route | P1 | 39 | static-pass | static pass A/C |
| `app/api/workouts/print/route.ts` | api-route | P1 | 22 | static-pass | static pass A/C |
| `app/auth/recovery/RecoveryForm.tsx` | app-route | P1-server-code | 70 | todo | |
| `app/auth/recovery/actions.ts` | app-route | P1-server-code | 65 | static-pass | static pass A (server code) |
| `app/auth/recovery/generate-action.ts` | app-route | P1-server-code | 7 | static-pass | static pass A (server code) |
| `app/auth/recovery/page.tsx` | app-route | P1-server-code | 24 | todo | |
| `app/auth/recovery/recovery.module.css` | app-route | P1-server-code | 11 | todo | |
| `app/globals.css` | app-route | P1-server-code | 83 | todo | |
| `app/layout.tsx` | app-route | P1-server-code | 72 | todo | |
| `app/login/LoginForm.tsx` | app-route | P1-server-code | 53 | todo | |
| `app/login/StaffResetRequestForm.tsx` | app-route | P1-server-code | 55 | todo | |
| `app/login/actions.ts` | app-route | P1-server-code | 76 | static-pass | static pass A (server code) |
| `app/login/login.module.css` | app-route | P1-server-code | 11 | todo | |
| `app/login/page.tsx` | app-route | P1-server-code | 26 | todo | |
| `app/register/[token]/SignupForm.tsx` | app-route | P1-server-code | 716 | todo | |
| `app/register/[token]/actions.ts` | app-route | P1-server-code | 69 | static-pass | static pass A (server code) |
| `app/register/[token]/error.tsx` | app-route | P1-server-code | 19 | todo | |
| `app/register/[token]/loading.tsx` | app-route | P1-server-code | 13 | todo | |
| `app/register/[token]/page.tsx` | app-route | P1-server-code | 93 | todo | |
| `app/register/[token]/schema.ts` | app-route | P1-server-code | 99 | todo | |
| `app/register/[token]/signup.module.css` | app-route | P1-server-code | 82 | todo | |
| `app/workouts/print/page.tsx` | app-route | P1-server-code | 23 | todo | |
| `components/auth/AuthPreferences.tsx` | ui-component | deferred-frontend | 35 | excluded | |
| `components/auth/RecoveryLinkDialog.module.css` | ui-component | deferred-frontend | 5 | excluded | |
| `components/auth/RecoveryLinkDialog.tsx` | ui-component | deferred-frontend | 96 | excluded | |
| `components/auth/SignOutForm.tsx` | ui-component | deferred-frontend | 71 | excluded | |
| `components/branding/BrandEditor.tsx` | ui-component | deferred-frontend | 357 | excluded | |
| `components/branding/BrandScopeProvider.tsx` | ui-component | deferred-frontend | 30 | excluded | |
| `components/branding/BrandingUploadManager.module.css` | ui-component | deferred-frontend | 5 | excluded | |
| `components/branding/BrandingUploadManager.tsx` | ui-component | deferred-frontend | 156 | excluded | |
| `components/branding/ClientPortalBrandPreview.tsx` | ui-component | deferred-frontend | 45 | excluded | |
| `components/branding/RegistrationBrand.tsx` | ui-component | deferred-frontend | 87 | excluded | |
| `components/branding/RegistrationHero.tsx` | ui-component | deferred-frontend | 408 | excluded | |
| `components/branding/brand-editor.module.css` | ui-component | deferred-frontend | 178 | excluded | |
| `components/branding/client-portal-brand-preview.module.css` | ui-component | deferred-frontend | 37 | excluded | |
| `components/branding/liquid-glass.module.css` | ui-component | deferred-frontend | 159 | excluded | |
| `components/branding/registration-brand.module.css` | ui-component | deferred-frontend | 75 | excluded | |
| `components/branding/registration-hero.module.css` | ui-component | deferred-frontend | 964 | excluded | |
| `components/branding/registration-hero.ts` | ui-component | deferred-frontend | 243 | excluded | |
| `components/catalog/CatalogListShell.module.css` | ui-component | deferred-frontend | 184 | excluded | |
| `components/catalog/CatalogListShell.tsx` | ui-component | deferred-frontend | 336 | excluded | |
| `components/catalog/DuplicateReview.tsx` | ui-component | deferred-frontend | 138 | excluded | |
| `components/catalog/ExerciseDetailRemove.tsx` | ui-component | deferred-frontend | 97 | excluded | |
| `components/catalog/ExerciseDetailView.module.css` | ui-component | deferred-frontend | 124 | excluded | |
| `components/catalog/ExerciseDetailView.tsx` | ui-component | deferred-frontend | 239 | excluded | |
| `components/catalog/ExerciseEditor.module.css` | ui-component | deferred-frontend | 272 | excluded | |
| `components/catalog/ExerciseEditor.tsx` | ui-component | deferred-frontend | 761 | excluded | |
| `components/catalog/ExerciseOverrideEditor.tsx` | ui-component | deferred-frontend | 668 | excluded | |
| `components/catalog/FoodCreateFlow.tsx` | ui-component | deferred-frontend | 183 | excluded | |
| `components/catalog/FoodEditor.module.css` | ui-component | deferred-frontend | 127 | excluded | |
| `components/catalog/FoodEditor.tsx` | ui-component | deferred-frontend | 698 | excluded | |
| `components/catalog/VideoVariationEditor.tsx` | ui-component | deferred-frontend | 243 | excluded | |
| `components/catalog/VideoVariationFlow.tsx` | ui-component | deferred-frontend | 133 | excluded | |
| `components/client-goals/ClientGoals.module.css` | ui-component | deferred-frontend | 27 | excluded | |
| `components/client-goals/ClientGoals.tsx` | ui-component | deferred-frontend | 110 | excluded | |
| `components/client-notes/ClientNotes.module.css` | ui-component | deferred-frontend | 110 | excluded | |
| `components/client-notes/ClientNotes.tsx` | ui-component | deferred-frontend | 1394 | excluded | |
| `components/client-portal/ClientNotices.tsx` | ui-component | deferred-frontend | 94 | excluded | |
| `components/client-portal/NutritionPlanFrame.tsx` | ui-component | deferred-frontend | 43 | excluded | |
| `components/client-portal/SubscriptionFacts.tsx` | ui-component | deferred-frontend | 58 | excluded | |
| `components/client-portal/client-portal.module.css` | ui-component | deferred-frontend | 144 | excluded | |
| `components/client-portal/format.ts` | ui-component | deferred-frontend | 24 | excluded | |
| `components/forms/AuthorizedClientForm.tsx` | ui-component | deferred-frontend | 33 | excluded | |
| `components/forms/ClientFormUnavailable.tsx` | ui-component | deferred-frontend | 14 | excluded | |
| `components/forms/CorrectionHistory.tsx` | ui-component | deferred-frontend | 154 | excluded | |
| `components/forms/FormBuilder.tsx` | ui-component | deferred-frontend | 2443 | excluded | |
| `components/forms/FormPreview.tsx` | ui-component | deferred-frontend | 474 | excluded | |
| `components/forms/FormsDemo.tsx` | ui-component | deferred-frontend | 82 | excluded | |
| `components/forms/FormsStaffConsole.tsx` | ui-component | deferred-frontend | 406 | excluded | |
| `components/forms/FormsStaffDemo.tsx` | ui-component | deferred-frontend | 41 | excluded | |
| `components/forms/QuestionFlow.module.css` | ui-component | deferred-frontend | 173 | excluded | |
| `components/forms/QuestionFlow.tsx` | ui-component | deferred-frontend | 1206 | excluded | |
| `components/forms/S14ConsentDemo.module.css` | ui-component | deferred-frontend | 9 | excluded | |
| `components/forms/S14ConsentDemo.tsx` | ui-component | deferred-frontend | 98 | excluded | |
| `components/forms/StaffForms.module.css` | ui-component | deferred-frontend | 395 | excluded | |
| `components/forms/StaffIntake.tsx` | ui-component | deferred-frontend | 92 | excluded | |
| `components/forms/StaffSlaAlerts.tsx` | ui-component | deferred-frontend | 131 | excluded | |
| `components/forms/TermsCard.tsx` | ui-component | deferred-frontend | 156 | excluded | |
| `components/forms/TextAnswerField.module.css` | ui-component | deferred-frontend | 67 | excluded | |
| `components/forms/TextAnswerField.tsx` | ui-component | deferred-frontend | 115 | excluded | |
| `components/forms/WelcomeTermsCard.tsx` | ui-component | deferred-frontend | 33 | excluded | |
| `components/icons/Icon.tsx` | ui-component | deferred-frontend | 128 | excluded | |
| `components/leaderboard/ClientLeaderboardSection.tsx` | ui-component | deferred-frontend | 66 | excluded | |
| `components/leaderboard/DashboardNotice.tsx` | ui-component | deferred-frontend | 30 | excluded | |
| `components/leaderboard/LeaderboardError.tsx` | ui-component | deferred-frontend | 30 | excluded | |
| `components/leaderboard/LeaderboardList.tsx` | ui-component | deferred-frontend | 61 | excluded | |
| `components/leaderboard/MyRank.tsx` | ui-component | deferred-frontend | 30 | excluded | |
| `components/leaderboard/leaderboard.module.css` | ui-component | deferred-frontend | 83 | excluded | |
| `components/payroll/PayrollManager.tsx` | ui-component | deferred-frontend | 951 | excluded | |
| `components/payroll/payroll.module.css` | ui-component | deferred-frontend | 219 | excluded | |
| `components/plans/SubscriptionExpiredNotice.module.css` | ui-component | deferred-frontend | 17 | excluded | |
| `components/plans/SubscriptionExpiredNotice.tsx` | ui-component | deferred-frontend | 31 | excluded | |
| `components/plans/nutrition/NutritionAlternativesEditor.module.css` | ui-component | deferred-frontend | 172 | excluded | |
| `components/plans/nutrition/NutritionAlternativesEditor.tsx` | ui-component | deferred-frontend | 454 | excluded | |
| `components/plans/nutrition/NutritionPlanEditor.module.css` | ui-component | deferred-frontend | 222 | excluded | |
| `components/plans/nutrition/NutritionPlanEditor.tsx` | ui-component | deferred-frontend | 522 | excluded | |
| `components/plans/nutrition/NutritionTemplateManager.module.css` | ui-component | deferred-frontend | 154 | excluded | |
| `components/plans/nutrition/NutritionTemplateManager.tsx` | ui-component | deferred-frontend | 245 | excluded | |
| `components/plans/nutrition/display.ts` | ui-component | deferred-frontend | 68 | excluded | |
| `components/plans/nutrition/model.ts` | ui-component | deferred-frontend | 359 | excluded | |
| `components/preferences/LanguageSwitcher.module.css` | ui-component | deferred-frontend | 13 | excluded | |
| `components/preferences/LanguageSwitcher.tsx` | ui-component | deferred-frontend | 48 | excluded | |
| `components/preferences/ThemeSwitcher.module.css` | ui-component | deferred-frontend | 22 | excluded | |
| `components/preferences/ThemeSwitcher.tsx` | ui-component | deferred-frontend | 53 | excluded | |
| `components/progress-coaching/CheckinConfiguration.module.css` | ui-component | deferred-frontend | 44 | excluded | |
| `components/progress-coaching/CheckinConfiguration.tsx` | ui-component | deferred-frontend | 142 | excluded | |
| `components/progress-coaching/MeasurementAdd.tsx` | ui-component | deferred-frontend | 161 | excluded | |
| `components/progress-coaching/MeasurementCorrection.tsx` | ui-component | deferred-frontend | 150 | excluded | |
| `components/progress-coaching/ProgressView.module.css` | ui-component | deferred-frontend | 54 | excluded | |
| `components/progress-coaching/ProgressView.tsx` | ui-component | deferred-frontend | 128 | excluded | |
| `components/registration-approval/ApprovalQueue.tsx` | ui-component | deferred-frontend | 72 | excluded | |
| `components/registration-approval/ApprovalReview.tsx` | ui-component | deferred-frontend | 249 | excluded | |
| `components/registration-approval/ClientStatus.tsx` | ui-component | deferred-frontend | 190 | excluded | |
| `components/registration-approval/PaymentConfirmation.tsx` | ui-component | deferred-frontend | 56 | excluded | |
| `components/registration-approval/PaymentHistory.tsx` | ui-component | deferred-frontend | 293 | excluded | |
| `components/registration-approval/PaymentQueue.tsx` | ui-component | deferred-frontend | 71 | excluded | |
| `components/registration-approval/StatusBadge.tsx` | ui-component | deferred-frontend | 22 | excluded | |
| `components/registration-approval/approval-request-keys.ts` | ui-component | deferred-frontend | 17 | excluded | |
| `components/registration-approval/payment-request-keys.ts` | ui-component | deferred-frontend | 28 | excluded | |
| `components/registration-approval/registration-approval.module.css` | ui-component | deferred-frontend | 95 | excluded | |
| `components/registration-approval/status-polling.ts` | ui-component | deferred-frontend | 168 | excluded | |
| `components/registration-links/RegistrationLinkDialog.tsx` | ui-component | deferred-frontend | 348 | excluded | |
| `components/registration-links/RegistrationLinksManager.tsx` | ui-component | deferred-frontend | 185 | excluded | |
| `components/registration-links/registration-links.module.css` | ui-component | deferred-frontend | 79 | excluded | |
| `components/shell/AccessibleTooltip.module.css` | ui-component | deferred-frontend | 57 | excluded | |
| `components/shell/AccessibleTooltip.tsx` | ui-component | deferred-frontend | 237 | excluded | |
| `components/shell/AppShell.module.css` | ui-component | deferred-frontend | 92 | excluded | |
| `components/shell/AppShell.tsx` | ui-component | deferred-frontend | 102 | excluded | |
| `components/shell/BottomBar.module.css` | ui-component | deferred-frontend | 27 | excluded | |
| `components/shell/BottomBar.tsx` | ui-component | deferred-frontend | 37 | excluded | |
| `components/shell/NavRail.module.css` | ui-component | deferred-frontend | 177 | excluded | |
| `components/shell/NavRail.tsx` | ui-component | deferred-frontend | 50 | excluded | |
| `components/shell/PlatformOwnerHeader.module.css` | ui-component | deferred-frontend | 53 | excluded | |
| `components/shell/PlatformOwnerHeader.tsx` | ui-component | deferred-frontend | 76 | excluded | |
| `components/shell/ShellNavigation.tsx` | ui-component | deferred-frontend | 69 | excluded | |
| `components/shell/StaffNotifications.module.css` | ui-component | deferred-frontend | 223 | excluded | |
| `components/shell/StaffNotifications.tsx` | ui-component | deferred-frontend | 588 | excluded | |
| `components/ui/Alert.module.css` | ui-component | deferred-frontend | 36 | excluded | |
| `components/ui/Alert.tsx` | ui-component | deferred-frontend | 38 | excluded | |
| `components/ui/Bidi.tsx` | ui-component | deferred-frontend | 11 | excluded | |
| `components/ui/BrandScope.tsx` | ui-component | deferred-frontend | 22 | excluded | |
| `components/ui/Button.module.css` | ui-component | deferred-frontend | 75 | excluded | |
| `components/ui/Button.tsx` | ui-component | deferred-frontend | 53 | excluded | |
| `components/ui/Card.module.css` | ui-component | deferred-frontend | 13 | excluded | |
| `components/ui/Card.tsx` | ui-component | deferred-frontend | 21 | excluded | |
| `components/ui/ConfirmDialog.module.css` | ui-component | deferred-frontend | 28 | excluded | |
| `components/ui/ConfirmDialog.tsx` | ui-component | deferred-frontend | 124 | excluded | |
| `components/ui/Field.module.css` | ui-component | deferred-frontend | 38 | excluded | |
| `components/ui/Field.tsx` | ui-component | deferred-frontend | 52 | excluded | |
| `components/ui/States.module.css` | ui-component | deferred-frontend | 58 | excluded | |
| `components/ui/States.tsx` | ui-component | deferred-frontend | 74 | excluded | |
| `components/ui/Toast.module.css` | ui-component | deferred-frontend | 21 | excluded | |
| `components/ui/Toast.tsx` | ui-component | deferred-frontend | 101 | excluded | |
| `components/ui/UploadCard.module.css` | ui-component | deferred-frontend | 212 | excluded | |
| `components/ui/UploadCard.tsx` | ui-component | deferred-frontend | 686 | excluded | |
| `components/ui/glass/GlassActions.module.css` | ui-component | deferred-frontend | 56 | excluded | |
| `components/ui/glass/GlassActions.tsx` | ui-component | deferred-frontend | 62 | excluded | |
| `components/ui/glass/GlassPopoverMenu.module.css` | ui-component | deferred-frontend | 88 | excluded | |
| `components/ui/glass/GlassPopoverMenu.tsx` | ui-component | deferred-frontend | 188 | excluded | |
| `components/ui/glass/GlassSurface.module.css` | ui-component | deferred-frontend | 158 | excluded | |
| `components/ui/glass/GlassSurface.tsx` | ui-component | deferred-frontend | 447 | excluded | |
| `components/workforce/FinalizeMonth.module.css` | ui-component | deferred-frontend | 162 | excluded | |
| `components/workforce/FinalizeMonthView.tsx` | ui-component | deferred-frontend | 225 | excluded | |
| `components/workforce/MonthlyQuality.module.css` | ui-component | deferred-frontend | 263 | excluded | |
| `components/workforce/MonthlyQualityView.tsx` | ui-component | deferred-frontend | 946 | excluded | |
| `components/workforce/PointActionDialog.tsx` | ui-component | deferred-frontend | 334 | excluded | |
| `components/workforce/RefundFaultReviewPanel.module.css` | ui-component | deferred-frontend | 161 | excluded | |
| `components/workforce/RefundFaultReviewPanel.tsx` | ui-component | deferred-frontend | 364 | excluded | |
| `components/workforce/SalesMonthlyTotalView.tsx` | ui-component | deferred-frontend | 221 | excluded | |
| `components/workforce/SalesProjection.module.css` | ui-component | deferred-frontend | 183 | excluded | |
| `components/workforce/StrikeNav.module.css` | ui-component | deferred-frontend | 6 | excluded | |
| `components/workforce/StrikeReview.module.css` | ui-component | deferred-frontend | 236 | excluded | |
| `components/workforce/StrikeReviewView.tsx` | ui-component | deferred-frontend | 428 | excluded | |
| `components/workforce/TrainerCheckins.module.css` | ui-component | deferred-frontend | 369 | excluded | |
| `components/workforce/TrainerCheckinsView.tsx` | ui-component | deferred-frontend | 1030 | excluded | |
| `components/workforce/WorkforceLedgerDisputeEntry.tsx` | ui-component | deferred-frontend | 209 | excluded | |
| `components/workforce/WorkforceReport.module.css` | ui-component | deferred-frontend | 474 | excluded | |
| `components/workforce/WorkforceReportView.tsx` | ui-component | deferred-frontend | 993 | excluded | |
| `components/workout-planner/AlternativesEditor.module.css` | ui-component | deferred-frontend | 128 | excluded | |
| `components/workout-planner/AlternativesEditor.tsx` | ui-component | deferred-frontend | 170 | excluded | |
| `components/workout-planner/DraftPublishBar.module.css` | ui-component | deferred-frontend | 39 | excluded | |
| `components/workout-planner/DraftPublishBar.tsx` | ui-component | deferred-frontend | 109 | excluded | |
| `components/workout-planner/EntryPrescriptionFields.module.css` | ui-component | deferred-frontend | 54 | excluded | |
| `components/workout-planner/EntryPrescriptionFields.tsx` | ui-component | deferred-frontend | 290 | excluded | |
| `components/workout-planner/ExercisePicker.module.css` | ui-component | deferred-frontend | 228 | excluded | |
| `components/workout-planner/ExercisePicker.tsx` | ui-component | deferred-frontend | 445 | excluded | |
| `components/workout-planner/TemplateAssignWizard.module.css` | ui-component | deferred-frontend | 130 | excluded | |
| `components/workout-planner/TemplateAssignWizard.tsx` | ui-component | deferred-frontend | 354 | excluded | |
| `components/workout-planner/TemplateManager.module.css` | ui-component | deferred-frontend | 145 | excluded | |
| `components/workout-planner/TemplateManager.tsx` | ui-component | deferred-frontend | 208 | excluded | |
| `components/workout-planner/VolumePanel.module.css` | ui-component | deferred-frontend | 180 | excluded | |
| `components/workout-planner/VolumePanel.tsx` | ui-component | deferred-frontend | 249 | excluded | |
| `components/workout-planner/WorkoutPlanBuilder.module.css` | ui-component | deferred-frontend | 299 | excluded | |
| `components/workout-planner/WorkoutPlanBuilder.tsx` | ui-component | deferred-frontend | 1037 | excluded | |
| `components/workout-planner/WorkoutPrintView.module.css` | ui-component | deferred-frontend | 195 | excluded | |
| `components/workout-planner/WorkoutPrintView.tsx` | ui-component | deferred-frontend | 262 | excluded | |
| `docs/00-assessment.md` | docs-spec | read-for-context | 39 | todo | |
| `docs/01-traceability.md` | docs-spec | read-for-context | 84 | todo | |
| `docs/02-architecture.md` | docs-spec | read-for-context | 115 | todo | |
| `docs/03-roadmap.md` | docs-spec | read-for-context | 67 | todo | |
| `docs/04-changes-and-questions.md` | docs-spec | read-for-context | 1793 | todo | |
| `docs/05-review-log.md` | docs-spec | read-for-context | 13 | todo | |
| `docs/06-free-tier-report.md` | docs-spec | read-for-context | 64 | todo | |
| `docs/07-production-readiness.md` | docs-spec | read-for-context | 116 | todo | |
| `docs/08-agent-workflow.md` | docs-spec | read-for-context | 130 | todo | |
| `docs/09-frontend-design-gate.md` | docs-spec | read-for-context | 75 | todo | |
| `docs/10-feature-tracker.md` | docs-spec | read-for-context | 29 | todo | |
| `docs/11-second-local-stack.md` | docs-spec | read-for-context | 36 | todo | |
| `docs/12-carried-requirements.md` | docs-spec | read-for-context | 7 | todo | |
| `docs/13-production-readiness.md` | docs-spec | read-for-context | 119 | todo | |
| `docs/15-pre-production-evidence-checklist.md` | docs-spec | read-for-context | 248 | todo | |
| `docs/SECURITY_EXCEPTIONS.md` | docs-spec | read-for-context | 15 | todo | |
| `docs/evidence/hosted-lifter-prod-baseline.md` | docs-spec | read-for-context | 106 | todo | |
| `eslint.config.mjs` | config | P1 | 68 | static-pass | static pass A/C |
| `lib/auth/actor.ts` | lib | P1 | 60 | static-pass | static pass A |
| `lib/auth/authorize.ts` | lib | P1 | 23 | static-pass | static pass A |
| `lib/auth/capabilities.ts` | lib | P1 | 65 | static-pass | static pass A |
| `lib/auth/password-policy.ts` | lib | P1 | 22 | static-pass | static pass A |
| `lib/auth/recovery-link.ts` | lib | P1 | 67 | static-pass | static pass A |
| `lib/auth/recovery-session.ts` | lib | P1 | 41 | static-pass | static pass A |
| `lib/auth/redirect.ts` | lib | P1 | 20 | static-pass | static pass A |
| `lib/auth/results.ts` | lib | P1 | 20 | static-pass | static pass A |
| `lib/auth/staff-reset-hook.ts` | lib | P1 | 137 | static-pass | static pass A |
| `lib/auth/staff-reset.ts` | lib | P1 | 60 | static-pass | static pass A |
| `lib/branding/client-contract.ts` | lib | P1 | 68 | static-pass | static pass A |
| `lib/branding/client-image-validation.ts` | lib | P1 | 22 | static-pass | static pass A |
| `lib/branding/credentials.ts` | lib | P1 | 16 | static-pass | static pass A |
| `lib/branding/image-limits.ts` | lib | P1 | 38 | static-pass | static pass A |
| `lib/branding/image-validation.ts` | lib | P1 | 407 | static-pass | static pass A |
| `lib/branding/object-path.ts` | lib | P1 | 20 | static-pass | static pass A |
| `lib/branding/portal-contract.ts` | lib | P1 | 25 | static-pass | static pass A |
| `lib/branding/proxy-response.ts` | lib | P1 | 147 | static-pass | static pass A |
| `lib/branding/public-read.ts` | lib | P1 | 159 | static-pass | static pass A |
| `lib/branding/reconciliation.ts` | lib | P1 | 69 | static-pass | static pass A |
| `lib/branding/registration-name.ts` | lib | P1 | 15 | static-pass | static pass A |
| `lib/branding/repository.ts` | lib | P1 | 224 | static-pass | static pass A |
| `lib/branding/rpc-contract.ts` | lib | P1 | 85 | static-pass | static pass A |
| `lib/branding/service.ts` | lib | P1 | 176 | static-pass | static pass A |
| `lib/branding/upload-service.ts` | lib | P1 | 357 | static-pass | static pass A |
| `lib/branding/upload-state.ts` | lib | P1 | 198 | static-pass | static pass A |
| `lib/branding/validation.ts` | lib | P1 | 140 | static-pass | static pass A |
| `lib/branding/workspace-response.ts` | lib | P1 | 19 | static-pass | static pass A |
| `lib/branding/workspaces.ts` | lib | P1 | 10 | static-pass | static pass A |
| `lib/catalog/exercise-editor.ts` | lib | P1 | 398 | todo | |
| `lib/catalog/exercise-input.ts` | lib | P1 | 143 | todo | |
| `lib/catalog/exercise-options.ts` | lib | P1 | 38 | todo | |
| `lib/catalog/exercise-override.ts` | lib | P1 | 286 | todo | |
| `lib/catalog/food-editor.ts` | lib | P1 | 207 | todo | |
| `lib/catalog/list.ts` | lib | P1 | 275 | todo | |
| `lib/catalog/mock.ts` | lib | P1 | 144 | todo | |
| `lib/catalog/normalize.ts` | lib | P1 | 95 | todo | |
| `lib/catalog/schemas.ts` | lib | P1 | 826 | todo | |
| `lib/catalog/server.ts` | lib | P1 | 804 | todo | |
| `lib/catalog/showcase-href.ts` | lib | P1 | 26 | todo | |
| `lib/catalog/snapshot.ts` | lib | P1 | 915 | todo | |
| `lib/catalog/uuid.ts` | lib | P1 | 8 | todo | |
| `lib/catalog/video-variation.ts` | lib | P1 | 60 | todo | |
| `lib/client-access/authorize.ts` | lib | P1 | 16 | static-pass | static pass A |
| `lib/client-access/notices-projection.ts` | lib | P1 | 174 | static-pass | static pass A |
| `lib/client-access/notices.ts` | lib | P1 | 90 | static-pass | static pass A |
| `lib/client-access/nutrition-projection.ts` | lib | P1 | 154 | static-pass | static pass A |
| `lib/client-access/plan-export.ts` | lib | P1 | 142 | static-pass | static pass A |
| `lib/client-access/portal-projection.ts` | lib | P1 | 321 | static-pass | static pass A |
| `lib/client-access/portal.ts` | lib | P1 | 94 | static-pass | static pass A |
| `lib/client-access/routes.ts` | lib | P1 | 27 | static-pass | static pass A |
| `lib/client-access/status.ts` | lib | P1 | 57 | static-pass | static pass A |
| `lib/client-accounts/admission.ts` | lib | P1 | 128 | static-pass | static pass A |
| `lib/client-accounts/deletion-policy.ts` | lib | P1 | 87 | static-pass | static pass A |
| `lib/client-accounts/phone.ts` | lib | P1 | 65 | static-pass | static pass A |
| `lib/client-accounts/results.ts` | lib | P1 | 57 | static-pass | static pass A |
| `lib/client-accounts/service.ts` | lib | P1 | 186 | static-pass | static pass A |
| `lib/client-accounts/trusted-ip.ts` | lib | P1 | 57 | static-pass | static pass A |
| `lib/client-accounts/validation.ts` | lib | P1 | 164 | static-pass | static pass A |
| `lib/client-directory/query.ts` | lib | P1 | 387 | todo | |
| `lib/client-directory/service.ts` | lib | P1 | 49 | todo | |
| `lib/client-notes/client-details-context.ts` | lib | P1 | 27 | todo | |
| `lib/client-notes/service.ts` | lib | P1 | 254 | todo | |
| `lib/client-notes/state.ts` | lib | P1 | 736 | todo | |
| `lib/client-notes/validation.ts` | lib | P1 | 29 | todo | |
| `lib/design/color.ts` | lib | P1 | 166 | todo | |
| `lib/design/navigation.ts` | lib | P1 | 38 | todo | |
| `lib/design/preferences.ts` | lib | P1 | 20 | todo | |
| `lib/design/showcase.ts` | lib | P1 | 5 | todo | |
| `lib/design/tokens-css.ts` | lib | P1 | 77 | todo | |
| `lib/design/tokens.ts` | lib | P1 | 80 | todo | |
| `lib/exports/contract.ts` | lib | P1 | 80 | static-pass | static pass A |
| `lib/forms/alert-inbox.ts` | lib | P1 | 76 | static-pass | static pass A |
| `lib/forms/authorization.ts` | lib | P1 | 87 | static-pass | static pass A |
| `lib/forms/authorized-client-adapter.ts` | lib | P1 | 171 | static-pass | static pass A |
| `lib/forms/autosave-timing.ts` | lib | P1 | 48 | static-pass | static pass A |
| `lib/forms/cairo-deadline.ts` | lib | P1 | 177 | static-pass | static pass A |
| `lib/forms/client-answer-state.ts` | lib | P1 | 86 | static-pass | static pass A |
| `lib/forms/client-assignment.ts` | lib | P1 | 157 | static-pass | static pass A |
| `lib/forms/corrections.ts` | lib | P1 | 133 | static-pass | static pass A |
| `lib/forms/drafts.ts` | lib | P1 | 45 | static-pass | static pass A |
| `lib/forms/erasure-targets.ts` | lib | P1 | 160 | static-pass | static pass A |
| `lib/forms/mock-client-adapter.ts` | lib | P1 | 66 | static-pass | static pass A |
| `lib/forms/mock-staff-adapter.ts` | lib | P1 | 301 | static-pass | static pass A |
| `lib/forms/n11-feedback.ts` | lib | P1 | 22 | static-pass | static pass A |
| `lib/forms/persisted-staff-adapter.ts` | lib | P1 | 205 | static-pass | static pass A |
| `lib/forms/policy-sections.ts` | lib | P1 | 16 | static-pass | static pass A |
| `lib/forms/privacy-contract.ts` | lib | P1 | 41 | static-pass | static pass A |
| `lib/forms/profile-prefill.ts` | lib | P1 | 35 | static-pass | static pass A |
| `lib/forms/progression.ts` | lib | P1 | 206 | static-pass | static pass A |
| `lib/forms/s14-starter-content.json` | lib | P1 | 766 | static-pass | static pass A |
| `lib/forms/signup-policy.ts` | lib | P1 | 120 | static-pass | static pass A |
| `lib/forms/staff-contracts.ts` | lib | P1 | 90 | static-pass | static pass A |
| `lib/forms/staff-policy.ts` | lib | P1 | 50 | static-pass | static pass A |
| `lib/forms/submissions.ts` | lib | P1 | 52 | static-pass | static pass A |
| `lib/forms/telegram-delivery.ts` | lib | P1 | 243 | static-pass | static pass A |
| `lib/forms/telegram-link.ts` | lib | P1 | 15 | static-pass | static pass A |
| `lib/forms/telegram-webhook.ts` | lib | P1 | 54 | static-pass | static pass A |
| `lib/forms/telegram-worker.ts` | lib | P1 | 15 | static-pass | static pass A |
| `lib/forms/terms-consent.ts` | lib | P1 | 92 | static-pass | static pass A |
| `lib/forms/types.ts` | lib | P1 | 90 | static-pass | static pass A |
| `lib/forms/validation.ts` | lib | P1 | 935 | static-pass | static pass A |
| `lib/forms/workspace-brand-source.ts` | lib | P1 | 24 | static-pass | static pass A |
| `lib/health.ts` | lib | P1 | 3 | todo | |
| `lib/i18n/format-digits.ts` | lib | P1 | 19 | todo | |
| `lib/i18n/format.ts` | lib | P1 | 38 | todo | |
| `lib/i18n/index.ts` | lib | P1 | 9 | todo | |
| `lib/i18n/messages/ar.ts` | lib | P1 | 1831 | todo | |
| `lib/i18n/messages/en.ts` | lib | P1 | 1906 | todo | |
| `lib/leaderboard/audit.ts` | lib | P1 | 64 | todo | |
| `lib/leaderboard/authorization.ts` | lib | P1 | 39 | todo | |
| `lib/leaderboard/candidate.ts` | lib | P1 | 36 | todo | |
| `lib/leaderboard/client-goal-view.ts` | lib | P1 | 81 | todo | |
| `lib/leaderboard/client-goals.ts` | lib | P1 | 99 | todo | |
| `lib/leaderboard/eligibility.ts` | lib | P1 | 113 | todo | |
| `lib/leaderboard/format.ts` | lib | P1 | 52 | todo | |
| `lib/leaderboard/generation.ts` | lib | P1 | 145 | todo | |
| `lib/leaderboard/goals.ts` | lib | P1 | 76 | todo | |
| `lib/leaderboard/projection.ts` | lib | P1 | 213 | todo | |
| `lib/leaderboard/ranking.ts` | lib | P1 | 73 | todo | |
| `lib/leaderboard/resolvers.ts` | lib | P1 | 230 | todo | |
| `lib/leaderboard/score-inputs.ts` | lib | P1 | 88 | todo | |
| `lib/leaderboard/scoring.ts` | lib | P1 | 68 | todo | |
| `lib/leaderboard/service.ts` | lib | P1 | 268 | todo | |
| `lib/leaderboard/spec023-source.ts` | lib | P1 | 246 | todo | |
| `lib/leaderboard/username.ts` | lib | P1 | 72 | todo | |
| `lib/packages/category-label.ts` | lib | P1 | 28 | todo | |
| `lib/packages/fx-core.ts` | lib | P1 | 382 | todo | |
| `lib/packages/fx.ts` | lib | P1 | 110 | todo | |
| `lib/packages/money.ts` | lib | P1 | 52 | todo | |
| `lib/packages/promotion.ts` | lib | P1 | 61 | todo | |
| `lib/packages/read.ts` | lib | P1 | 178 | todo | |
| `lib/packages/report-pager.ts` | lib | P1 | 96 | todo | |
| `lib/packages/reporting.ts` | lib | P1 | 629 | todo | |
| `lib/packages/results.ts` | lib | P1 | 27 | todo | |
| `lib/packages/service.ts` | lib | P1 | 214 | todo | |
| `lib/packages/tier-label.ts` | lib | P1 | 12 | todo | |
| `lib/packages/tier-names.ts` | lib | P1 | 153 | todo | |
| `lib/packages/validation.ts` | lib | P1 | 148 | todo | |
| `lib/payments/refund-allocation.ts` | lib | P1 | 165 | static-pass | static pass A |
| `lib/payments/refund-auth-lockout-policy.ts` | lib | P1 | 33 | static-pass | static pass A |
| `lib/payments/refund-auth-lockout-store.ts` | lib | P1 | 117 | static-pass | static pass A |
| `lib/payments/refund-auth-lockout.ts` | lib | P1 | 158 | static-pass | static pass A |
| `lib/payments/refund-ledger.ts` | lib | P1 | 184 | static-pass | static pass A |
| `lib/payments/refund-service.ts` | lib | P1 | 184 | static-pass | static pass A |
| `lib/plans/client-contract.ts` | lib | P1 | 98 | todo | |
| `lib/plans/client-projection.ts` | lib | P1 | 44 | todo | |
| `lib/plans/copy.ts` | lib | P1 | 159 | todo | |
| `lib/plans/create.ts` | lib | P1 | 148 | todo | |
| `lib/plans/draft-write.ts` | lib | P1 | 110 | todo | |
| `lib/plans/nutrition/export.ts` | lib | P1 | 1043 | todo | |
| `lib/plans/nutrition/macros.ts` | lib | P1 | 433 | todo | |
| `lib/plans/nutrition/prompt.ts` | lib | P1 | 380 | todo | |
| `lib/plans/nutrition/schema.ts` | lib | P1 | 746 | todo | |
| `lib/plans/nutrition/template-assignment.ts` | lib | P1 | 238 | todo | |
| `lib/plans/nutrition/types.ts` | lib | P1 | 77 | todo | |
| `lib/plans/publish.ts` | lib | P1 | 108 | todo | |
| `lib/plans/ready-and-publish.ts` | lib | P1 | 149 | todo | |
| `lib/po-export/csv.ts` | lib | P1 | 55 | static-pass | static pass A |
| `lib/po-export/manifest.ts` | lib | P1 | 25 | static-pass | static pass A |
| `lib/productivity/points.ts` | lib | P1 | 24 | todo | |
| `lib/progress-coaching/adherence.ts` | lib | P1 | 101 | todo | |
| `lib/progress-coaching/checkins/configuration-types.ts` | lib | P1 | 75 | todo | |
| `lib/progress-coaching/checkins/configuration.ts` | lib | P1 | 77 | todo | |
| `lib/progress-coaching/checkins/schedule.ts` | lib | P1 | 158 | todo | |
| `lib/progress-coaching/constants.ts` | lib | P1 | 48 | todo | |
| `lib/progress-coaching/contract.ts` | lib | P1 | 256 | todo | |
| `lib/progress-coaching/correction-input.ts` | lib | P1 | 155 | todo | |
| `lib/progress-coaching/food-replacement/approval.ts` | lib | P1 | 34 | todo | |
| `lib/progress-coaching/food-replacement/http.ts` | lib | P1 | 63 | todo | |
| `lib/progress-coaching/food-replacement/lifecycle.ts` | lib | P1 | 103 | todo | |
| `lib/progress-coaching/food-replacement/notice-projection.ts` | lib | P1 | 118 | todo | |
| `lib/progress-coaching/food-replacement/notifications.ts` | lib | P1 | 52 | todo | |
| `lib/progress-coaching/food-replacement/requests.ts` | lib | P1 | 50 | todo | |
| `lib/progress-coaching/food-replacement/selection.ts` | lib | P1 | 47 | todo | |
| `lib/progress-coaching/food-replacement/validation.ts` | lib | P1 | 347 | todo | |
| `lib/progress-coaching/parse.ts` | lib | P1 | 126 | todo | |
| `lib/progress-coaching/service.ts` | lib | P1 | 224 | todo | |
| `lib/progress-coaching/types.ts` | lib | P1 | 36 | todo | |
| `lib/registration-approval/money.ts` | lib | P1 | 31 | static-pass | static pass A |
| `lib/registration-approval/read.ts` | lib | P1 | 479 | static-pass | static pass A |
| `lib/registration-approval/results.ts` | lib | P1 | 46 | static-pass | static pass A |
| `lib/registration-approval/service.ts` | lib | P1 | 358 | static-pass | static pass A |
| `lib/registration-approval/validation.ts` | lib | P1 | 121 | static-pass | static pass A |
| `lib/registration-links/grace.ts` | lib | P1 | 29 | static-pass | static pass A |
| `lib/registration-links/open.ts` | lib | P1 | 123 | static-pass | static pass A |
| `lib/registration-links/read.ts` | lib | P1 | 181 | static-pass | static pass A |
| `lib/registration-links/results.ts` | lib | P1 | 16 | static-pass | static pass A |
| `lib/registration-links/service.ts` | lib | P1 | 94 | static-pass | static pass A |
| `lib/registration-links/token.ts` | lib | P1 | 48 | static-pass | static pass A |
| `lib/registration-links/validation.ts` | lib | P1 | 124 | static-pass | static pass A |
| `lib/retention-purge/clocks.ts` | lib | P1 | 33 | todo | |
| `lib/staff/display-name-unicode-ranges.ts` | lib | P1 | 755 | static-pass | static pass A |
| `lib/staff/display-name.ts` | lib | P1 | 47 | static-pass | static pass A |
| `lib/staff/display-names.ts` | lib | P1 | 32 | static-pass | static pass A |
| `lib/subscriptions/entitlement.ts` | lib | P1 | 162 | todo | |
| `lib/subscriptions/freeze-dates.ts` | lib | P1 | 12 | todo | |
| `lib/subscriptions/freeze-service.ts` | lib | P1 | 356 | todo | |
| `lib/subscriptions/manual-date-service.ts` | lib | P1 | 189 | todo | |
| `lib/subscriptions/overdue.ts` | lib | P1 | 95 | todo | |
| `lib/subscriptions/renewal-dates.ts` | lib | P1 | 116 | todo | |
| `lib/subscriptions/renewal-service.ts` | lib | P1 | 225 | todo | |
| `lib/supabase/admin.ts` | lib | P1 | 21 | static-pass | static pass A |
| `lib/supabase/api-key-fetch.ts` | lib | P1 | 13 | static-pass | static pass A |
| `lib/supabase/env.ts` | lib | P1 | 32 | static-pass | static pass A |
| `lib/supabase/public-key.ts` | lib | P1 | 3 | static-pass | static pass A |
| `lib/supabase/public-session.ts` | lib | P1 | 40 | static-pass | static pass A |
| `lib/supabase/secret-key.ts` | lib | P1 | 3 | static-pass | static pass A |
| `lib/supabase/server.ts` | lib | P1 | 25 | static-pass | static pass A |
| `lib/time/cairo-calendar.ts` | lib | P1 | 165 | todo | |
| `lib/workforce/checkins.ts` | lib | P1 | 88 | todo | |
| `lib/workforce/finalize.ts` | lib | P1 | 109 | todo | |
| `lib/workforce/manual-points.ts` | lib | P1 | 101 | todo | |
| `lib/workforce/payroll-money.ts` | lib | P1 | 66 | todo | |
| `lib/workforce/payroll.ts` | lib | P1 | 561 | todo | |
| `lib/workforce/quality-server.ts` | lib | P1 | 210 | todo | |
| `lib/workforce/quality.ts` | lib | P1 | 129 | todo | |
| `lib/workforce/report-types.ts` | lib | P1 | 90 | todo | |
| `lib/workforce/report.ts` | lib | P1 | 76 | todo | |
| `lib/workforce/sales-projection.ts` | lib | P1 | 119 | todo | |
| `lib/workforce/strikes.ts` | lib | P1 | 162 | todo | |
| `lib/workforce/types.ts` | lib | P1 | 31 | todo | |
| `lib/workout-planner/ai-prompt.ts` | lib | P1 | 116 | todo | |
| `lib/workout-planner/alternatives.ts` | lib | P1 | 61 | todo | |
| `lib/workout-planner/assignment.ts` | lib | P1 | 178 | todo | |
| `lib/workout-planner/authorization.ts` | lib | P1 | 61 | todo | |
| `lib/workout-planner/client-export.ts` | lib | P1 | 186 | todo | |
| `lib/workout-planner/client-projection.ts` | lib | P1 | 326 | todo | |
| `lib/workout-planner/copy-prompt.ts` | lib | P1 | 82 | todo | |
| `lib/workout-planner/copy.ts` | lib | P1 | 18 | todo | |
| `lib/workout-planner/document.ts` | lib | P1 | 503 | todo | |
| `lib/workout-planner/entry-prescriptions.ts` | lib | P1 | 118 | todo | |
| `lib/workout-planner/excel-export.ts` | lib | P1 | 198 | todo | |
| `lib/workout-planner/exercise-picker.ts` | lib | P1 | 214 | todo | |
| `lib/workout-planner/exercise-resolution.ts` | lib | P1 | 299 | todo | |
| `lib/workout-planner/export-audit.ts` | lib | P1 | 43 | todo | |
| `lib/workout-planner/export-guards.ts` | lib | P1 | 59 | todo | |
| `lib/workout-planner/export-payload.ts` | lib | P1 | 182 | todo | |
| `lib/workout-planner/export-reader.ts` | lib | P1 | 302 | todo | |
| `lib/workout-planner/id-remap.ts` | lib | P1 | 56 | todo | |
| `lib/workout-planner/live-video.ts` | lib | P1 | 18 | todo | |
| `lib/workout-planner/performance-benchmark.ts` | lib | P1 | 20 | todo | |
| `lib/workout-planner/schema-registry.ts` | lib | P1 | 41 | todo | |
| `lib/workout-planner/volume.ts` | lib | P1 | 94 | todo | |
| `lib/workspaces/create.ts` | lib | P1 | 99 | static-pass | static pass A |
| `middleware.ts` | config | P1 | 89 | static-pass | static pass A/C |
| `next.config.ts` | config | P1 | 23 | static-pass | static pass A/C |
| `open-next.config.ts` | config | P1 | 3 | static-pass | static pass A/C |
| `package-lock.json` | generated | excluded-generated | 13881 | excluded | |
| `package.json` | config | P1 | 83 | static-pass | static pass A/C |
| `playwright.config.ts` | config | P1 | 157 | static-pass | static pass A/C |
| `public/dev/f14-banner-neutral.png` | binary | excluded-binary | 7 | excluded | |
| `public/dev/f14-hero/desktop.webp` | binary | excluded-binary | 562 | excluded | |
| `public/dev/f14-hero/mobile.webp` | binary | excluded-binary | 475 | excluded | |
| `public/dev/f14-hero/worst-bright-variance.png` | binary | excluded-binary | 120 | excluded | |
| `public/dev/f14-hero/worst-dark.png` | binary | excluded-binary | 4 | excluded | |
| `public/images/body-fat/female-18.avif` | binary | excluded-binary | 37 | excluded | |
| `public/images/body-fat/female-18.webp` | binary | excluded-binary | 55 | excluded | |
| `public/images/body-fat/female-20.avif` | binary | excluded-binary | 26 | excluded | |
| `public/images/body-fat/female-20.webp` | binary | excluded-binary | 59 | excluded | |
| `public/images/body-fat/female-22.avif` | binary | excluded-binary | 27 | excluded | |
| `public/images/body-fat/female-22.webp` | binary | excluded-binary | 49 | excluded | |
| `public/images/body-fat/female-25.avif` | binary | excluded-binary | 25 | excluded | |
| `public/images/body-fat/female-25.webp` | binary | excluded-binary | 55 | excluded | |
| `public/images/body-fat/female-28.avif` | binary | excluded-binary | 32 | excluded | |
| `public/images/body-fat/female-28.webp` | binary | excluded-binary | 58 | excluded | |
| `public/images/body-fat/female-30.avif` | binary | excluded-binary | 32 | excluded | |
| `public/images/body-fat/female-30.webp` | binary | excluded-binary | 56 | excluded | |
| `public/images/body-fat/female-32.avif` | binary | excluded-binary | 33 | excluded | |
| `public/images/body-fat/female-32.webp` | binary | excluded-binary | 60 | excluded | |
| `public/images/body-fat/female-35.avif` | binary | excluded-binary | 33 | excluded | |
| `public/images/body-fat/female-35.webp` | binary | excluded-binary | 50 | excluded | |
| `public/images/body-fat/female-38.avif` | binary | excluded-binary | 25 | excluded | |
| `public/images/body-fat/female-38.webp` | binary | excluded-binary | 54 | excluded | |
| `public/images/body-fat/female-40.avif` | binary | excluded-binary | 32 | excluded | |
| `public/images/body-fat/female-40.webp` | binary | excluded-binary | 50 | excluded | |
| `public/images/body-fat/female-42.avif` | binary | excluded-binary | 27 | excluded | |
| `public/images/body-fat/female-42.webp` | binary | excluded-binary | 47 | excluded | |
| `public/images/body-fat/female-45.avif` | binary | excluded-binary | 26 | excluded | |
| `public/images/body-fat/female-45.webp` | binary | excluded-binary | 55 | excluded | |
| `public/images/body-fat/female-50.avif` | binary | excluded-binary | 18 | excluded | |
| `public/images/body-fat/female-50.webp` | binary | excluded-binary | 71 | excluded | |
| `public/images/body-fat/male-10.avif` | binary | excluded-binary | 51 | excluded | |
| `public/images/body-fat/male-10.webp` | binary | excluded-binary | 84 | excluded | |
| `public/images/body-fat/male-12.avif` | binary | excluded-binary | 32 | excluded | |
| `public/images/body-fat/male-12.webp` | binary | excluded-binary | 63 | excluded | |
| `public/images/body-fat/male-15.avif` | binary | excluded-binary | 27 | excluded | |
| `public/images/body-fat/male-15.webp` | binary | excluded-binary | 62 | excluded | |
| `public/images/body-fat/male-18.avif` | binary | excluded-binary | 41 | excluded | |
| `public/images/body-fat/male-18.webp` | binary | excluded-binary | 37 | excluded | |
| `public/images/body-fat/male-20.avif` | binary | excluded-binary | 27 | excluded | |
| `public/images/body-fat/male-20.webp` | binary | excluded-binary | 64 | excluded | |
| `public/images/body-fat/male-22.avif` | binary | excluded-binary | 30 | excluded | |
| `public/images/body-fat/male-22.webp` | binary | excluded-binary | 54 | excluded | |
| `public/images/body-fat/male-25.avif` | binary | excluded-binary | 34 | excluded | |
| `public/images/body-fat/male-25.webp` | binary | excluded-binary | 52 | excluded | |
| `public/images/body-fat/male-28.avif` | binary | excluded-binary | 23 | excluded | |
| `public/images/body-fat/male-28.webp` | binary | excluded-binary | 62 | excluded | |
| `public/images/body-fat/male-30.avif` | binary | excluded-binary | 42 | excluded | |
| `public/images/body-fat/male-30.webp` | binary | excluded-binary | 61 | excluded | |
| `public/images/body-fat/male-32.avif` | binary | excluded-binary | 22 | excluded | |
| `public/images/body-fat/male-32.webp` | binary | excluded-binary | 72 | excluded | |
| `public/images/body-fat/male-35.avif` | binary | excluded-binary | 30 | excluded | |
| `public/images/body-fat/male-35.webp` | binary | excluded-binary | 49 | excluded | |
| `public/images/body-fat/male-40.avif` | binary | excluded-binary | 37 | excluded | |
| `public/images/body-fat/male-40.webp` | binary | excluded-binary | 74 | excluded | |
| `scripts/assert-storage-suite-zero-skips.mjs` | script | P2 | 178 | todo | |
| `scripts/audit-migration-identity.mjs` | script | P2 | 113 | todo | |
| `scripts/backup/backup.mjs` | script | P2 | 155 | todo | |
| `scripts/backup/dpapi-launch.ps1` | script | P2 | 206 | todo | |
| `scripts/backup/drive-backup.mjs` | script | P2 | 14 | todo | |
| `scripts/backup/keygen.mjs` | script | P2 | 19 | todo | |
| `scripts/backup/lib/args.d.mts` | script | P2 | 13 | todo | |
| `scripts/backup/lib/args.mjs` | script | P2 | 29 | todo | |
| `scripts/backup/lib/checks.d.mts` | script | P2 | 7 | todo | |
| `scripts/backup/lib/checks.mjs` | script | P2 | 40 | todo | |
| `scripts/backup/lib/config.mjs` | script | P2 | 41 | todo | |
| `scripts/backup/lib/drive-job.d.mts` | script | P2 | 30 | todo | |
| `scripts/backup/lib/drive-job.mjs` | script | P2 | 271 | todo | |
| `scripts/backup/lib/exec.d.mts` | script | P2 | 33 | todo | |
| `scripts/backup/lib/exec.mjs` | script | P2 | 280 | todo | |
| `scripts/backup/lib/manifest.d.mts` | script | P2 | 16 | todo | |
| `scripts/backup/lib/manifest.mjs` | script | P2 | 48 | todo | |
| `scripts/backup/lib/redact.d.mts` | script | P2 | 2 | todo | |
| `scripts/backup/lib/redact.mjs` | script | P2 | 26 | todo | |
| `scripts/backup/lib/restore.d.mts` | script | P2 | 13 | todo | |
| `scripts/backup/lib/restore.mjs` | script | P2 | 19 | todo | |
| `scripts/backup/lib/retention.d.mts` | script | P2 | 8 | todo | |
| `scripts/backup/lib/retention.mjs` | script | P2 | 37 | todo | |
| `scripts/backup/lib/storage.d.mts` | script | P2 | 39 | todo | |
| `scripts/backup/lib/storage.mjs` | script | P2 | 189 | todo | |
| `scripts/backup/register-task.ps1` | script | P2 | 46 | todo | |
| `scripts/backup/restore-test.mjs` | script | P2 | 232 | todo | |
| `scripts/branding/image-validation-benchmark.mjs` | script | P2 | 158 | todo | |
| `scripts/branding/issue-credential.mjs` | script | P2 | 28 | todo | |
| `scripts/branding/local-playwright-credential.mjs` | script | P2 | 60 | todo | |
| `scripts/branding/run-f16-playwright-stack-c.ps1` | script | P2 | 45 | todo | |
| `scripts/branding/start-playwright-server.mjs` | script | P2 | 45 | todo | |
| `scripts/catalog-schema-fingerprint.mjs` | script | P2 | 69 | todo | |
| `scripts/check-client-secrets.mjs` | script | P2 | 41 | todo | |
| `scripts/check-client-signup-edge.mjs` | script | P2 | 63 | todo | |
| `scripts/check-migration-timestamps.mjs` | script | P2 | 209 | todo | |
| `scripts/ci-local.mjs` | script | P2 | 552 | todo | |
| `scripts/client-accounts-storage-result.d.mts` | script | P2 | 8 | todo | |
| `scripts/client-accounts-storage-result.mjs` | script | P2 | 40 | todo | |
| `scripts/client-signup-edge-proof.mjs` | script | P2 | 56 | todo | |
| `scripts/f16/t068-legacy-inventory.mjs` | script | P2 | 453 | todo | |
| `scripts/format-check-changed.mjs` | script | P2 | 168 | todo | |
| `scripts/free-tier/baseline-031.mjs` | script | P2 | 436 | todo | |
| `scripts/free-tier/check-031-evidence.mjs` | script | P2 | 116 | todo | |
| `scripts/free-tier/db-usage.d.mts` | script | P2 | 1 | todo | |
| `scripts/free-tier/db-usage.mjs` | script | P2 | 61 | todo | |
| `scripts/free-tier/fixtures/tail-sample.jsonl` | script | P2 | 31 | todo | |
| `scripts/free-tier/http-probe.d.mts` | script | P2 | 16 | todo | |
| `scripts/free-tier/http-probe.mjs` | script | P2 | 112 | todo | |
| `scripts/free-tier/lib/authenticated-http.mjs` | script | P2 | 66 | todo | |
| `scripts/free-tier/lib/cli.d.mts` | script | P2 | 7 | todo | |
| `scripts/free-tier/lib/cli.mjs` | script | P2 | 37 | todo | |
| `scripts/free-tier/lib/pilot-volumes.mjs` | script | P2 | 131 | todo | |
| `scripts/free-tier/lib/projection.d.mts` | script | P2 | 20 | todo | |
| `scripts/free-tier/lib/projection.mjs` | script | P2 | 40 | todo | |
| `scripts/free-tier/lib/routes.d.mts` | script | P2 | 2 | todo | |
| `scripts/free-tier/lib/routes.mjs` | script | P2 | 35 | todo | |
| `scripts/free-tier/lib/stats.d.mts` | script | P2 | 3 | todo | |
| `scripts/free-tier/lib/stats.mjs` | script | P2 | 24 | todo | |
| `scripts/free-tier/lib/usage.d.mts` | script | P2 | 25 | todo | |
| `scripts/free-tier/lib/usage.mjs` | script | P2 | 28 | todo | |
| `scripts/free-tier/parse-tail.d.mts` | script | P2 | 19 | todo | |
| `scripts/free-tier/parse-tail.mjs` | script | P2 | 133 | todo | |
| `scripts/free-tier/pilot-volume.mjs` | script | P2 | 32 | todo | |
| `scripts/free-tier/project.d.mts` | script | P2 | 1 | todo | |
| `scripts/free-tier/project.mjs` | script | P2 | 18 | todo | |
| `scripts/free-tier/routes.example.json` | script | P2 | 1 | todo | |
| `scripts/free-tier/volumes.example.json` | script | P2 | 9 | todo | |
| `scripts/gen-ai-prompt.mjs` | script | P2 | 152 | todo | |
| `scripts/generate-password-unicode-ranges.mjs` | script | P2 | 45 | todo | |
| `scripts/generate-staff-display-name-ranges.mjs` | script | P2 | 74 | todo | |
| `scripts/local-stack.mjs` | script | P2 | 139 | todo | |
| `scripts/media/optimize-body-fat-assets.mjs` | script | P2 | 376 | todo | |
| `scripts/p9/README.md` | docs-spec | read-for-context | 52 | todo | |
| `scripts/p9/seed-dataset.mjs` | script | P2 | 1468 | todo | |
| `scripts/perf/glass-tbt-ab.mjs` | script | P2 | 632 | todo | |
| `scripts/perf/server-readiness.mjs` | script | P2 | 66 | todo | |
| `scripts/playwright-port.d.mts` | script | P2 | 9 | todo | |
| `scripts/playwright-port.mjs` | script | P2 | 26 | todo | |
| `scripts/playwright-stack-command.mjs` | script | P2 | 23 | todo | |
| `scripts/size-limit.mjs` | script | P2 | 14 | todo | |
| `scripts/size-report.d.mts` | script | P2 | 1 | todo | |
| `scripts/size-report.mjs` | script | P2 | 103 | todo | |
| `scripts/spec-consistency.mjs` | script | P2 | 406 | todo | |
| `scripts/supabase-status-safe.mjs` | script | P2 | 295 | todo | |
| `scripts/test-client-accounts-storage.ps1` | script | P2 | 86 | todo | |
| `scripts/verify-client-signup-timing.mjs` | script | P2 | 343 | todo | |
| `scripts/wait-storage-ready.mjs` | script | P2 | 45 | todo | |
| `scripts/worker-secrets-file.d.mts` | script | P2 | 7 | todo | |
| `scripts/worker-secrets-file.mjs` | script | P2 | 75 | todo | |
| `skills-lock.json` | config | P1 | 23 | static-pass | static pass A/C |
| `specs/001-project-scaffold-ci/checklists/analyze.md` | docs-spec | read-for-context | 306 | todo | |
| `specs/001-project-scaffold-ci/checklists/requirements.md` | docs-spec | read-for-context | 34 | todo | |
| `specs/001-project-scaffold-ci/contracts/health.md` | docs-spec | read-for-context | 11 | todo | |
| `specs/001-project-scaffold-ci/plan.md` | docs-spec | read-for-context | 158 | todo | |
| `specs/001-project-scaffold-ci/quickstart.md` | docs-spec | read-for-context | 17 | todo | |
| `specs/001-project-scaffold-ci/research.md` | docs-spec | read-for-context | 15 | todo | |
| `specs/001-project-scaffold-ci/spec.md` | docs-spec | read-for-context | 279 | todo | |
| `specs/001-project-scaffold-ci/tasks.md` | docs-spec | read-for-context | 96 | todo | |
| `specs/001-project-scaffold-ci/traceability.md` | docs-spec | read-for-context | 135 | todo | |
| `specs/002-design-system/checklists/analyze.md` | docs-spec | read-for-context | 141 | todo | |
| `specs/002-design-system/checklists/requirements.md` | docs-spec | read-for-context | 36 | todo | |
| `specs/002-design-system/contracts/ui-contract.md` | docs-spec | read-for-context | 63 | todo | |
| `specs/002-design-system/data-model.md` | docs-spec | read-for-context | 15 | todo | |
| `specs/002-design-system/plan.md` | docs-spec | read-for-context | 117 | todo | |
| `specs/002-design-system/print-spike.md` | docs-spec | read-for-context | 24 | todo | |
| `specs/002-design-system/quickstart.md` | docs-spec | read-for-context | 16 | todo | |
| `specs/002-design-system/research.md` | docs-spec | read-for-context | 25 | todo | |
| `specs/002-design-system/spec.md` | docs-spec | read-for-context | 234 | todo | |
| `specs/002-design-system/tasks.md` | docs-spec | read-for-context | 104 | todo | |
| `specs/002-design-system/tbt-gate-evidence.md` | docs-spec | read-for-context | 224 | todo | |
| `specs/002-design-system/traceability.md` | docs-spec | read-for-context | 56 | todo | |
| `specs/003-tenancy-rls/checklists/analyze.md` | docs-spec | read-for-context | 178 | todo | |
| `specs/003-tenancy-rls/checklists/requirements.md` | docs-spec | read-for-context | 33 | todo | |
| `specs/003-tenancy-rls/contracts/db-contract.md` | docs-spec | read-for-context | 36 | todo | |
| `specs/003-tenancy-rls/data-model.md` | docs-spec | read-for-context | 52 | todo | |
| `specs/003-tenancy-rls/plan.md` | docs-spec | read-for-context | 114 | todo | |
| `specs/003-tenancy-rls/quickstart.md` | docs-spec | read-for-context | 13 | todo | |
| `specs/003-tenancy-rls/research.md` | docs-spec | read-for-context | 43 | todo | |
| `specs/003-tenancy-rls/spec.md` | docs-spec | read-for-context | 217 | todo | |
| `specs/003-tenancy-rls/tasks.md` | docs-spec | read-for-context | 75 | todo | |
| `specs/003-tenancy-rls/traceability.md` | docs-spec | read-for-context | 38 | todo | |
| `specs/004-auth/checklists/analyze.md` | docs-spec | read-for-context | 269 | todo | |
| `specs/004-auth/checklists/requirements.md` | docs-spec | read-for-context | 35 | todo | |
| `specs/004-auth/contracts/auth-surface.md` | docs-spec | read-for-context | 48 | todo | |
| `specs/004-auth/copy-proposal.md` | docs-spec | read-for-context | 34 | todo | |
| `specs/004-auth/data-model.md` | docs-spec | read-for-context | 57 | todo | |
| `specs/004-auth/plan.md` | docs-spec | read-for-context | 216 | todo | |
| `specs/004-auth/quickstart.md` | docs-spec | read-for-context | 24 | todo | |
| `specs/004-auth/reports/t032-verification.md` | docs-spec | read-for-context | 39 | todo | |
| `specs/004-auth/reports/t044-verification.md` | docs-spec | read-for-context | 39 | todo | |
| `specs/004-auth/reports/t049-verification.md` | docs-spec | read-for-context | 55 | todo | |
| `specs/004-auth/reports/t051-verification.md` | docs-spec | read-for-context | 35 | todo | |
| `specs/004-auth/research.md` | docs-spec | read-for-context | 104 | todo | |
| `specs/004-auth/spec.md` | docs-spec | read-for-context | 452 | todo | |
| `specs/004-auth/tasks.md` | docs-spec | read-for-context | 229 | todo | |
| `specs/004-auth/traceability.md` | docs-spec | read-for-context | 300 | todo | |
| `specs/005-audit-log/checklists/analyze.md` | docs-spec | read-for-context | 38 | todo | |
| `specs/005-audit-log/checklists/requirements.md` | docs-spec | read-for-context | 10 | todo | |
| `specs/005-audit-log/plan.md` | docs-spec | read-for-context | 70 | todo | |
| `specs/005-audit-log/spec.md` | docs-spec | read-for-context | 105 | todo | |
| `specs/005-audit-log/tasks.md` | docs-spec | read-for-context | 29 | todo | |
| `specs/005-audit-log/traceability.md` | docs-spec | read-for-context | 35 | todo | |
| `specs/006-jobs-outbox/checklists/analyze.md` | docs-spec | read-for-context | 54 | todo | |
| `specs/006-jobs-outbox/checklists/requirements.md` | docs-spec | read-for-context | 7 | todo | |
| `specs/006-jobs-outbox/plan.md` | docs-spec | read-for-context | 60 | todo | |
| `specs/006-jobs-outbox/spec.md` | docs-spec | read-for-context | 89 | todo | |
| `specs/006-jobs-outbox/tasks.md` | docs-spec | read-for-context | 33 | todo | |
| `specs/006-jobs-outbox/traceability.md` | docs-spec | read-for-context | 25 | todo | |
| `specs/007-backups/checklists/analyze.md` | docs-spec | read-for-context | 35 | todo | |
| `specs/007-backups/checklists/requirements.md` | docs-spec | read-for-context | 5 | todo | |
| `specs/007-backups/plan.md` | docs-spec | read-for-context | 76 | todo | |
| `specs/007-backups/spec.md` | docs-spec | read-for-context | 148 | todo | |
| `specs/007-backups/tasks.md` | docs-spec | read-for-context | 25 | todo | |
| `specs/007-backups/traceability.md` | docs-spec | read-for-context | 42 | todo | |
| `specs/008-free-tier-validation/checklists/analyze.md` | docs-spec | read-for-context | 165 | todo | |
| `specs/008-free-tier-validation/checklists/requirements.md` | docs-spec | read-for-context | 13 | todo | |
| `specs/008-free-tier-validation/plan.md` | docs-spec | read-for-context | 58 | todo | |
| `specs/008-free-tier-validation/reports/t012-volume-projection.md` | docs-spec | read-for-context | 113 | todo | |
| `specs/008-free-tier-validation/spec.md` | docs-spec | read-for-context | 99 | todo | |
| `specs/008-free-tier-validation/tasks.md` | docs-spec | read-for-context | 81 | todo | |
| `specs/008-free-tier-validation/traceability.md` | docs-spec | read-for-context | 28 | todo | |
| `specs/009-packages/c5-audit-evidence.md` | docs-spec | read-for-context | 67 | todo | |
| `specs/009-packages/checklists/analyze.md` | docs-spec | read-for-context | 417 | todo | |
| `specs/009-packages/checklists/requirements.md` | docs-spec | read-for-context | 44 | todo | |
| `specs/009-packages/contracts/packages-surface.md` | docs-spec | read-for-context | 174 | todo | |
| `specs/009-packages/data-model.md` | docs-spec | read-for-context | 245 | todo | |
| `specs/009-packages/fx-coverage-verification.md` | docs-spec | read-for-context | 133 | todo | |
| `specs/009-packages/plan.md` | docs-spec | read-for-context | 263 | todo | |
| `specs/009-packages/quickstart.md` | docs-spec | read-for-context | 118 | todo | |
| `specs/009-packages/research.md` | docs-spec | read-for-context | 170 | todo | |
| `specs/009-packages/review.md` | docs-spec | read-for-context | 120 | todo | |
| `specs/009-packages/reviews/s69-t031-t033-t050-verification.md` | docs-spec | read-for-context | 38 | todo | |
| `specs/009-packages/reviews/s69-t032-eight-mutants.md` | docs-spec | read-for-context | 63 | todo | |
| `specs/009-packages/reviews/t034-reconciliation.md` | docs-spec | read-for-context | 52 | todo | |
| `specs/009-packages/reviews/t051-independent-review.md` | docs-spec | read-for-context | 26 | todo | |
| `specs/009-packages/reviews/t062-fx-security-review.md` | docs-spec | read-for-context | 29 | todo | |
| `specs/009-packages/reviews/t064b-security-review-r2.md` | docs-spec | read-for-context | 48 | todo | |
| `specs/009-packages/reviews/t064b-security-review.md` | docs-spec | read-for-context | 29 | todo | |
| `specs/009-packages/reviews/t064b-teardown-design.md` | docs-spec | read-for-context | 145 | todo | |
| `specs/009-packages/reviews/t065-conformance.md` | docs-spec | read-for-context | 92 | todo | |
| `specs/009-packages/reviews/t070-security-review.md` | docs-spec | read-for-context | 108 | todo | |
| `specs/009-packages/spec.md` | docs-spec | read-for-context | 580 | todo | |
| `specs/009-packages/tasks.md` | docs-spec | read-for-context | 278 | todo | |
| `specs/009-packages/traceability.md` | docs-spec | read-for-context | 248 | todo | |
| `specs/010-registration-links/addendum-f12-flexible-installments.md` | docs-spec | read-for-context | 37 | todo | |
| `specs/010-registration-links/checklists/analyze.md` | docs-spec | read-for-context | 131 | todo | |
| `specs/010-registration-links/checklists/requirements.md` | docs-spec | read-for-context | 42 | todo | |
| `specs/010-registration-links/contracts/registration-links-surface.md` | docs-spec | read-for-context | 102 | todo | |
| `specs/010-registration-links/data-model.md` | docs-spec | read-for-context | 151 | todo | |
| `specs/010-registration-links/plan.md` | docs-spec | read-for-context | 105 | todo | |
| `specs/010-registration-links/quickstart.md` | docs-spec | read-for-context | 100 | todo | |
| `specs/010-registration-links/research.md` | docs-spec | read-for-context | 84 | todo | |
| `specs/010-registration-links/spec.md` | docs-spec | read-for-context | 139 | todo | |
| `specs/010-registration-links/tasks.md` | docs-spec | read-for-context | 207 | todo | |
| `specs/010-registration-links/traceability.md` | docs-spec | read-for-context | 31 | todo | |
| `specs/011-client-accounts/checklists/analyze.md` | docs-spec | read-for-context | 759 | todo | |
| `specs/011-client-accounts/checklists/requirements.md` | docs-spec | read-for-context | 46 | todo | |
| `specs/011-client-accounts/contracts/client-signup-surface.md` | docs-spec | read-for-context | 100 | todo | |
| `specs/011-client-accounts/data-model.md` | docs-spec | read-for-context | 119 | todo | |
| `specs/011-client-accounts/plan.md` | docs-spec | read-for-context | 257 | todo | |
| `specs/011-client-accounts/quickstart.md` | docs-spec | read-for-context | 140 | todo | |
| `specs/011-client-accounts/research.md` | docs-spec | read-for-context | 136 | todo | |
| `specs/011-client-accounts/research/ad-f11-1-spikes.md` | docs-spec | read-for-context | 173 | todo | |
| `specs/011-client-accounts/research/purge-scheduling.md` | docs-spec | read-for-context | 54 | todo | |
| `specs/011-client-accounts/research/s40-new-workspace-copy-proposal.md` | docs-spec | read-for-context | 41 | todo | |
| `specs/011-client-accounts/research/s40-pending-mcqs.md` | docs-spec | read-for-context | 203 | todo | |
| `specs/011-client-accounts/research/s41-new-copy-proposal.md` | docs-spec | read-for-context | 75 | todo | |
| `specs/011-client-accounts/spec.md` | docs-spec | read-for-context | 674 | todo | |
| `specs/011-client-accounts/tasks.md` | docs-spec | read-for-context | 322 | todo | |
| `specs/011-client-accounts/traceability.md` | docs-spec | read-for-context | 89 | todo | |
| `specs/012-registration-approval/checklists/analyze.md` | docs-spec | read-for-context | 487 | todo | |
| `specs/012-registration-approval/checklists/requirements.md` | docs-spec | read-for-context | 51 | todo | |
| `specs/012-registration-approval/contracts/feature-handoffs.md` | docs-spec | read-for-context | 45 | todo | |
| `specs/012-registration-approval/contracts/registration-approval-surface.md` | docs-spec | read-for-context | 88 | todo | |
| `specs/012-registration-approval/data-model.md` | docs-spec | read-for-context | 141 | todo | |
| `specs/012-registration-approval/plan.md` | docs-spec | read-for-context | 226 | todo | |
| `specs/012-registration-approval/quickstart.md` | docs-spec | read-for-context | 115 | todo | |
| `specs/012-registration-approval/research.md` | docs-spec | read-for-context | 184 | todo | |
| `specs/012-registration-approval/research/spec-debate-r1.md` | docs-spec | read-for-context | 116 | todo | |
| `specs/012-registration-approval/review.md` | docs-spec | read-for-context | 63 | todo | |
| `specs/012-registration-approval/spec.md` | docs-spec | read-for-context | 307 | todo | |
| `specs/012-registration-approval/tasks.md` | docs-spec | read-for-context | 184 | todo | |
| `specs/012-registration-approval/traceability.md` | docs-spec | read-for-context | 141 | todo | |
| `specs/013-freeze-renewal-refunds/checklists/analyze.md` | docs-spec | read-for-context | 527 | todo | |
| `specs/013-freeze-renewal-refunds/checklists/requirements.md` | docs-spec | read-for-context | 35 | todo | |
| `specs/013-freeze-renewal-refunds/contracts/authorization-audit-and-operations.md` | docs-spec | read-for-context | 14 | todo | |
| `specs/013-freeze-renewal-refunds/contracts/lifecycle-and-entitlement.md` | docs-spec | read-for-context | 40 | todo | |
| `specs/013-freeze-renewal-refunds/contracts/payment-queue.md` | docs-spec | read-for-context | 7 | todo | |
| `specs/013-freeze-renewal-refunds/contracts/refund-and-ledger.md` | docs-spec | read-for-context | 29 | todo | |
| `specs/013-freeze-renewal-refunds/data-model.md` | docs-spec | read-for-context | 39 | todo | |
| `specs/013-freeze-renewal-refunds/debate.md` | docs-spec | read-for-context | 72 | todo | |
| `specs/013-freeze-renewal-refunds/ledger-architecture.md` | docs-spec | read-for-context | 100 | todo | |
| `specs/013-freeze-renewal-refunds/plan.md` | docs-spec | read-for-context | 102 | todo | |
| `specs/013-freeze-renewal-refunds/quickstart.md` | docs-spec | read-for-context | 40 | todo | |
| `specs/013-freeze-renewal-refunds/research.md` | docs-spec | read-for-context | 147 | todo | |
| `specs/013-freeze-renewal-refunds/spec.md` | docs-spec | read-for-context | 1024 | todo | |
| `specs/013-freeze-renewal-refunds/tasks.md` | docs-spec | read-for-context | 185 | todo | |
| `specs/013-freeze-renewal-refunds/traceability.md` | docs-spec | read-for-context | 248 | todo | |
| `specs/014-workspace-branding/checklists/analyze.md` | docs-spec | read-for-context | 511 | todo | |
| `specs/014-workspace-branding/checklists/requirements.md` | docs-spec | read-for-context | 46 | todo | |
| `specs/014-workspace-branding/contracts/branding-workflow.md` | docs-spec | read-for-context | 50 | todo | |
| `specs/014-workspace-branding/contracts/ci-and-ui.md` | docs-spec | read-for-context | 24 | todo | |
| `specs/014-workspace-branding/contracts/public-branding.md` | docs-spec | read-for-context | 33 | todo | |
| `specs/014-workspace-branding/data-model.md` | docs-spec | read-for-context | 42 | todo | |
| `specs/014-workspace-branding/hero-implementation-plan.md` | docs-spec | read-for-context | 69 | todo | |
| `specs/014-workspace-branding/plan.md` | docs-spec | read-for-context | 192 | todo | |
| `specs/014-workspace-branding/quickstart.md` | docs-spec | read-for-context | 164 | todo | |
| `specs/014-workspace-branding/reports/banner-prototype.md` | docs-spec | read-for-context | 191 | todo | |
| `specs/014-workspace-branding/reports/f14-ui-evidence-2026-10-30.md` | docs-spec | read-for-context | 253 | todo | |
| `specs/014-workspace-branding/reports/s16-architect-rulings-evidence-2026-10-30.md` | docs-spec | read-for-context | 217 | todo | |
| `specs/014-workspace-branding/reports/s17-r25-r26-evidence.md` | docs-spec | read-for-context | 90 | todo | |
| `specs/014-workspace-branding/reports/s17-r3-implementation-evidence.md` | docs-spec | read-for-context | 193 | todo | |
| `specs/014-workspace-branding/research.md` | docs-spec | read-for-context | 50 | todo | |
| `specs/014-workspace-branding/research/proxy-credential-critique.md` | docs-spec | read-for-context | 102 | todo | |
| `specs/014-workspace-branding/research/spec-debate-r1.md` | docs-spec | read-for-context | 112 | todo | |
| `specs/014-workspace-branding/research/spec-debate-r2-scope.md` | docs-spec | read-for-context | 54 | todo | |
| `specs/014-workspace-branding/spec.md` | docs-spec | read-for-context | 313 | todo | |
| `specs/014-workspace-branding/tasks.md` | docs-spec | read-for-context | 268 | todo | |
| `specs/014-workspace-branding/traceability.md` | docs-spec | read-for-context | 213 | todo | |
| `specs/015-forms-intake/assets/body-fat/PROVENANCE.md` | docs-spec | read-for-context | 59 | todo | |
| `specs/015-forms-intake/checklists/analyze.md` | docs-spec | read-for-context | 402 | todo | |
| `specs/015-forms-intake/checklists/requirements.md` | docs-spec | read-for-context | 61 | todo | |
| `specs/015-forms-intake/contracts/authorization-and-audit.md` | docs-spec | read-for-context | 35 | todo | |
| `specs/015-forms-intake/contracts/forms-api.md` | docs-spec | read-for-context | 108 | todo | |
| `specs/015-forms-intake/contracts/retention-and-alerts.md` | docs-spec | read-for-context | 31 | todo | |
| `specs/015-forms-intake/contracts/signup-extension.md` | docs-spec | read-for-context | 34 | todo | |
| `specs/015-forms-intake/correction-matrix.md` | docs-spec | read-for-context | 48 | todo | |
| `specs/015-forms-intake/data-model.md` | docs-spec | read-for-context | 69 | todo | |
| `specs/015-forms-intake/debate.md` | docs-spec | read-for-context | 69 | todo | |
| `specs/015-forms-intake/fixtures/mandatory-intake-copy-ar.md` | docs-spec | read-for-context | 188 | todo | |
| `specs/015-forms-intake/fixtures/s14-po-decisions.json` | docs-spec | read-for-context | 72 | todo | |
| `specs/015-forms-intake/fixtures/s34-approved-intake-en.json` | docs-spec | read-for-context | 410 | todo | |
| `specs/015-forms-intake/plan.md` | docs-spec | read-for-context | 231 | todo | |
| `specs/015-forms-intake/quickstart.md` | docs-spec | read-for-context | 115 | todo | |
| `specs/015-forms-intake/reports/D1-amendment-security-review.md` | docs-spec | read-for-context | 65 | todo | |
| `specs/015-forms-intake/reports/F15-text-limits-report.md` | docs-spec | read-for-context | 103 | todo | |
| `specs/015-forms-intake/reports/S14-design-and-consistency-review.md` | docs-spec | read-for-context | 111 | todo | |
| `specs/015-forms-intake/reports/S14-terms-draft.md` | docs-spec | read-for-context | 75 | todo | |
| `specs/015-forms-intake/reports/S16-q2-design-gate.md` | docs-spec | read-for-context | 92 | todo | |
| `specs/015-forms-intake/reports/S16-q2-duplicate-copy-draft.md` | docs-spec | read-for-context | 10 | todo | |
| `specs/015-forms-intake/reports/S18-r4-frontend-design-gate.md` | docs-spec | read-for-context | 83 | todo | |
| `specs/015-forms-intake/reports/S27-T018-mutation-evidence.md` | docs-spec | read-for-context | 35 | todo | |
| `specs/015-forms-intake/reports/S27-h2-verification.md` | docs-spec | read-for-context | 67 | todo | |
| `specs/015-forms-intake/reports/S28-h3-verification.md` | docs-spec | read-for-context | 51 | todo | |
| `specs/015-forms-intake/reports/S28-h4-verification.md` | docs-spec | read-for-context | 51 | todo | |
| `specs/015-forms-intake/reports/S29-h5-verification.md` | docs-spec | read-for-context | 155 | todo | |
| `specs/015-forms-intake/reports/S30-h6-verification.md` | docs-spec | read-for-context | 92 | todo | |
| `specs/015-forms-intake/reports/S30-h7-verification.md` | docs-spec | read-for-context | 45 | todo | |
| `specs/015-forms-intake/reports/S30-h8-verification.md` | docs-spec | read-for-context | 234 | todo | |
| `specs/015-forms-intake/reports/S31-h10-verification.md` | docs-spec | read-for-context | 149 | todo | |
| `specs/015-forms-intake/reports/S31-h9-verification.md` | docs-spec | read-for-context | 114 | todo | |
| `specs/015-forms-intake/reports/S32-h11-intake-review.md` | docs-spec | read-for-context | 34 | todo | |
| `specs/015-forms-intake/reports/S40-r11-verification.md` | docs-spec | read-for-context | 35 | todo | |
| `specs/015-forms-intake/reports/S40-r13-verification.md` | docs-spec | read-for-context | 21 | todo | |
| `specs/015-forms-intake/reports/S64-T095-rendered-matrix.md` | docs-spec | read-for-context | 61 | todo | |
| `specs/015-forms-intake/reports/T013-round-f3.md` | docs-spec | read-for-context | 26 | todo | |
| `specs/015-forms-intake/reports/T020-client-ui-report.md` | docs-spec | read-for-context | 114 | todo | |
| `specs/015-forms-intake/reports/T021-staff-ui-report.md` | docs-spec | read-for-context | 122 | todo | |
| `specs/015-forms-intake/reports/T022-round-f3.md` | docs-spec | read-for-context | 134 | todo | |
| `specs/015-forms-intake/reports/evidence/s16-q2/ar-dark-desktop-0.png` | binary | excluded-binary | 96 | excluded | |
| `specs/015-forms-intake/reports/evidence/s16-q2/ar-dark-mobile-0.png` | binary | excluded-binary | 90 | excluded | |
| `specs/015-forms-intake/reports/evidence/s16-q2/ar-light-desktop-0.png` | binary | excluded-binary | 109 | excluded | |
| `specs/015-forms-intake/reports/evidence/s16-q2/ar-light-mobile-0.png` | binary | excluded-binary | 95 | excluded | |
| `specs/015-forms-intake/reports/evidence/s16-q2/en-dark-desktop-0.png` | binary | excluded-binary | 164 | excluded | |
| `specs/015-forms-intake/reports/evidence/s16-q2/en-dark-mobile-0.png` | binary | excluded-binary | 162 | excluded | |
| `specs/015-forms-intake/reports/evidence/s16-q2/en-light-desktop-0.png` | binary | excluded-binary | 165 | excluded | |
| `specs/015-forms-intake/reports/evidence/s16-q2/en-light-mobile-0.png` | binary | excluded-binary | 139 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/INDEX.md` | docs-spec | read-for-context | 58 | todo | |
| `specs/015-forms-intake/reports/evidence/s18-r4/health-context-ar-dark-desktop.png` | binary | excluded-binary | 32 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/health-context-ar-dark-mobile.png` | binary | excluded-binary | 31 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/health-context-ar-dark-tablet.png` | binary | excluded-binary | 24 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/health-context-ar-light-desktop.png` | binary | excluded-binary | 38 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/health-context-ar-light-mobile.png` | binary | excluded-binary | 35 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/health-context-ar-light-tablet.png` | binary | excluded-binary | 24 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/health-context-en-dark-desktop.png` | binary | excluded-binary | 48 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/health-context-en-dark-mobile.png` | binary | excluded-binary | 62 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/health-context-en-dark-tablet.png` | binary | excluded-binary | 48 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/health-context-en-light-desktop.png` | binary | excluded-binary | 45 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/health-context-en-light-mobile.png` | binary | excluded-binary | 56 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/health-context-en-light-tablet.png` | binary | excluded-binary | 61 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/onboarding-builder-ar-dark-desktop.png` | binary | excluded-binary | 776 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/onboarding-builder-ar-dark-mobile.png` | binary | excluded-binary | 634 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/onboarding-builder-ar-dark-tablet.png` | binary | excluded-binary | 667 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/onboarding-builder-ar-light-desktop.png` | binary | excluded-binary | 703 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/onboarding-builder-ar-light-mobile.png` | binary | excluded-binary | 641 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/onboarding-builder-ar-light-tablet.png` | binary | excluded-binary | 670 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/onboarding-builder-en-dark-desktop.png` | binary | excluded-binary | 1186 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/onboarding-builder-en-dark-mobile.png` | binary | excluded-binary | 1505 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/onboarding-builder-en-dark-tablet.png` | binary | excluded-binary | 1253 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/onboarding-builder-en-light-desktop.png` | binary | excluded-binary | 1108 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/onboarding-builder-en-light-mobile.png` | binary | excluded-binary | 1498 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/onboarding-builder-en-light-tablet.png` | binary | excluded-binary | 1148 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-ar-dark-desktop.png` | binary | excluded-binary | 35 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-ar-dark-mobile.png` | binary | excluded-binary | 26 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-ar-dark-tablet.png` | binary | excluded-binary | 26 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-ar-light-desktop.png` | binary | excluded-binary | 17 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-ar-light-mobile.png` | binary | excluded-binary | 28 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-ar-light-tablet.png` | binary | excluded-binary | 18 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-en-dark-desktop.png` | binary | excluded-binary | 40 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-en-dark-mobile.png` | binary | excluded-binary | 41 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-en-dark-tablet.png` | binary | excluded-binary | 24 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-en-light-desktop.png` | binary | excluded-binary | 25 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-en-light-mobile.png` | binary | excluded-binary | 48 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-en-light-tablet.png` | binary | excluded-binary | 22 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-keyboard-terms-focus.png` | binary | excluded-binary | 26 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/s14-reduced-motion-en.png` | binary | excluded-binary | 41 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/welcome-ar-dark-desktop.png` | binary | excluded-binary | 18 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/welcome-ar-dark-mobile.png` | binary | excluded-binary | 6 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/welcome-ar-dark-tablet.png` | binary | excluded-binary | 13 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/welcome-ar-light-desktop.png` | binary | excluded-binary | 13 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/welcome-ar-light-mobile.png` | binary | excluded-binary | 8 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/welcome-ar-light-tablet.png` | binary | excluded-binary | 6 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/welcome-en-dark-desktop.png` | binary | excluded-binary | 17 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/welcome-en-dark-mobile.png` | binary | excluded-binary | 25 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/welcome-en-dark-tablet.png` | binary | excluded-binary | 17 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/welcome-en-light-desktop.png` | binary | excluded-binary | 21 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/welcome-en-light-mobile.png` | binary | excluded-binary | 33 | excluded | |
| `specs/015-forms-intake/reports/evidence/s18-r4/welcome-en-light-tablet.png` | binary | excluded-binary | 21 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/INDEX.md` | docs-spec | read-for-context | 27 | todo | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-ar-dark-1440.png` | binary | excluded-binary | 40 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-ar-dark-390.png` | binary | excluded-binary | 110 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-ar-light-1440.png` | binary | excluded-binary | 47 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-ar-light-390.png` | binary | excluded-binary | 128 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-en-dark-1440.png` | binary | excluded-binary | 103 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-en-dark-390.png` | binary | excluded-binary | 71 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-en-light-1440.png` | binary | excluded-binary | 113 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-en-light-390.png` | binary | excluded-binary | 76 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-t021-staff-ar-dark-1440.png` | binary | excluded-binary | 691 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-t021-staff-ar-dark-390.png` | binary | excluded-binary | 690 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-t021-staff-ar-light-1440.png` | binary | excluded-binary | 702 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-t021-staff-ar-light-390.png` | binary | excluded-binary | 653 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-t021-staff-en-dark-1440-alerts.png` | binary | excluded-binary | 248 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-t021-staff-en-dark-1440-intake.png` | binary | excluded-binary | 265 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-t021-staff-en-dark-1440.png` | binary | excluded-binary | 1172 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-t021-staff-en-dark-390.png` | binary | excluded-binary | 1579 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-t021-staff-en-light-1440.png` | binary | excluded-binary | 1189 | excluded | |
| `specs/015-forms-intake/reports/evidence/t024-acceptance/lifter-f15-t021-staff-en-light-390.png` | binary | excluded-binary | 1515 | excluded | |
| `specs/015-forms-intake/research.md` | docs-spec | read-for-context | 132 | todo | |
| `specs/015-forms-intake/spec.md` | docs-spec | read-for-context | 826 | todo | |
| `specs/015-forms-intake/tasks.md` | docs-spec | read-for-context | 390 | todo | |
| `specs/015-forms-intake/traceability.md` | docs-spec | read-for-context | 314 | todo | |
| `specs/016-exercise-food-catalogs/S27-library-evidence.md` | docs-spec | read-for-context | 56 | todo | |
| `specs/016-exercise-food-catalogs/benchmark-s25.md` | docs-spec | read-for-context | 55 | todo | |
| `specs/016-exercise-food-catalogs/checklists/analyze.md` | docs-spec | read-for-context | 1060 | todo | |
| `specs/016-exercise-food-catalogs/checklists/requirements.md` | docs-spec | read-for-context | 38 | todo | |
| `specs/016-exercise-food-catalogs/contracts/catalog-api.md` | docs-spec | read-for-context | 136 | todo | |
| `specs/016-exercise-food-catalogs/contracts/export-read-isolation.md` | docs-spec | read-for-context | 8 | todo | |
| `specs/016-exercise-food-catalogs/critique-response.md` | docs-spec | read-for-context | 157 | todo | |
| `specs/016-exercise-food-catalogs/data-model.md` | docs-spec | read-for-context | 85 | todo | |
| `specs/016-exercise-food-catalogs/debate.md` | docs-spec | read-for-context | 73 | todo | |
| `specs/016-exercise-food-catalogs/decision-register.md` | docs-spec | read-for-context | 387 | todo | |
| `specs/016-exercise-food-catalogs/evidence/t068-stack-a-inventory-2026-11-10.json` | docs-spec | read-for-context | 122 | todo | |
| `specs/016-exercise-food-catalogs/impact-s35-redesign.md` | docs-spec | read-for-context | 64 | todo | |
| `specs/016-exercise-food-catalogs/plan.md` | docs-spec | read-for-context | 183 | todo | |
| `specs/016-exercise-food-catalogs/quickstart.md` | docs-spec | read-for-context | 33 | todo | |
| `specs/016-exercise-food-catalogs/release-gate-s25.md` | docs-spec | read-for-context | 32 | todo | |
| `specs/016-exercise-food-catalogs/research.md` | docs-spec | read-for-context | 77 | todo | |
| `specs/016-exercise-food-catalogs/spec.md` | docs-spec | read-for-context | 443 | todo | |
| `specs/016-exercise-food-catalogs/tasks.md` | docs-spec | read-for-context | 179 | todo | |
| `specs/016-exercise-food-catalogs/traceability.md` | docs-spec | read-for-context | 351 | todo | |
| `specs/016-exercise-food-catalogs/ui-handoff.md` | docs-spec | read-for-context | 142 | todo | |
| `specs/016-exercise-food-catalogs/verification-s40-po5.md` | docs-spec | read-for-context | 26 | todo | |
| `specs/017-workout-planner/checklists/analyze.md` | docs-spec | read-for-context | 409 | todo | |
| `specs/017-workout-planner/contracts/copy-ai-prompt.md` | docs-spec | read-for-context | 46 | todo | |
| `specs/017-workout-planner/contracts/export-and-ai-prompt.md` | docs-spec | read-for-context | 67 | todo | |
| `specs/017-workout-planner/contracts/template-assignment.md` | docs-spec | read-for-context | 69 | todo | |
| `specs/017-workout-planner/contracts/workout-plan-document.md` | docs-spec | read-for-context | 96 | todo | |
| `specs/017-workout-planner/data-model.md` | docs-spec | read-for-context | 116 | todo | |
| `specs/017-workout-planner/plan.md` | docs-spec | read-for-context | 103 | todo | |
| `specs/017-workout-planner/research/conflicts.md` | docs-spec | read-for-context | 88 | todo | |
| `specs/017-workout-planner/research/po-decision-matrix.md` | docs-spec | read-for-context | 140 | todo | |
| `specs/017-workout-planner/research/section-b-assessment.md` | docs-spec | read-for-context | 39 | todo | |
| `specs/017-workout-planner/spec.md` | docs-spec | read-for-context | 379 | todo | |
| `specs/017-workout-planner/tasks.md` | docs-spec | read-for-context | 154 | todo | |
| `specs/017-workout-planner/traceability.md` | docs-spec | read-for-context | 133 | todo | |
| `specs/017-workout-planner/verification.md` | docs-spec | read-for-context | 479 | todo | |
| `specs/017-workout-planner/verification/t048-property-test.md` | docs-spec | read-for-context | 9 | todo | |
| `specs/018-nutrition-planner/checklists/analyze.md` | docs-spec | read-for-context | 195 | todo | |
| `specs/018-nutrition-planner/contracts/copy-ai-prompt.md` | docs-spec | read-for-context | 74 | todo | |
| `specs/018-nutrition-planner/contracts/nutrition-api.md` | docs-spec | read-for-context | 136 | todo | |
| `specs/018-nutrition-planner/contracts/nutrition-document.md` | docs-spec | read-for-context | 143 | todo | |
| `specs/018-nutrition-planner/contracts/template-assignment.md` | docs-spec | read-for-context | 78 | todo | |
| `specs/018-nutrition-planner/data-model.md` | docs-spec | read-for-context | 202 | todo | |
| `specs/018-nutrition-planner/nutrition-benchmark-envelope.json` | docs-spec | read-for-context | 23 | todo | |
| `specs/018-nutrition-planner/plan.md` | docs-spec | read-for-context | 157 | todo | |
| `specs/018-nutrition-planner/research/conflicts.md` | docs-spec | read-for-context | 115 | todo | |
| `specs/018-nutrition-planner/research/po-decision-matrix.md` | docs-spec | read-for-context | 102 | todo | |
| `specs/018-nutrition-planner/research/section-b-assessment.md` | docs-spec | read-for-context | 132 | todo | |
| `specs/018-nutrition-planner/spec.md` | docs-spec | read-for-context | 404 | todo | |
| `specs/018-nutrition-planner/tasks.md` | docs-spec | read-for-context | 113 | todo | |
| `specs/018-nutrition-planner/traceability.md` | docs-spec | read-for-context | 187 | todo | |
| `specs/018-nutrition-planner/verification.md` | docs-spec | read-for-context | 317 | todo | |
| `specs/019-plan-core/checklists/analyze.md` | docs-spec | read-for-context | 127 | todo | |
| `specs/019-plan-core/contracts/plan-core-client.md` | docs-spec | read-for-context | 45 | todo | |
| `specs/019-plan-core/contracts/plan-core-delivery-projection.md` | docs-spec | read-for-context | 23 | todo | |
| `specs/019-plan-core/data-model.md` | docs-spec | read-for-context | 102 | todo | |
| `specs/019-plan-core/plan.md` | docs-spec | read-for-context | 44 | todo | |
| `specs/019-plan-core/spec.md` | docs-spec | read-for-context | 211 | todo | |
| `specs/019-plan-core/tasks.md` | docs-spec | read-for-context | 56 | todo | |
| `specs/019-plan-core/traceability.md` | docs-spec | read-for-context | 73 | todo | |
| `specs/019-plan-core/verification.md` | docs-spec | read-for-context | 26 | todo | |
| `specs/020-client-notes/checklists/analyze.md` | docs-spec | read-for-context | 526 | todo | |
| `specs/020-client-notes/contracts/client-notes-api.md` | docs-spec | read-for-context | 32 | todo | |
| `specs/020-client-notes/contracts/client-notes-rls.md` | docs-spec | read-for-context | 56 | todo | |
| `specs/020-client-notes/data-model.md` | docs-spec | read-for-context | 60 | todo | |
| `specs/020-client-notes/plan.md` | docs-spec | read-for-context | 101 | todo | |
| `specs/020-client-notes/research.md` | docs-spec | read-for-context | 37 | todo | |
| `specs/020-client-notes/spec.md` | docs-spec | read-for-context | 356 | todo | |
| `specs/020-client-notes/tasks.md` | docs-spec | read-for-context | 68 | todo | |
| `specs/020-client-notes/traceability.md` | docs-spec | read-for-context | 116 | todo | |
| `specs/020-client-notes/verification-record-t007.md` | docs-spec | read-for-context | 70 | todo | |
| `specs/021-staff-display-names/checklists/analyze.md` | docs-spec | read-for-context | 79 | todo | |
| `specs/021-staff-display-names/plan.md` | docs-spec | read-for-context | 97 | todo | |
| `specs/021-staff-display-names/spec.md` | docs-spec | read-for-context | 221 | todo | |
| `specs/021-staff-display-names/tasks.md` | docs-spec | read-for-context | 42 | todo | |
| `specs/021-staff-display-names/traceability.md` | docs-spec | read-for-context | 24 | todo | |
| `specs/022-client-portal-delivery/checklists/analyze.md` | docs-spec | read-for-context | 103 | todo | |
| `specs/022-client-portal-delivery/checklists/requirements.md` | docs-spec | read-for-context | 35 | todo | |
| `specs/022-client-portal-delivery/contracts/client-portal.md` | docs-spec | read-for-context | 36 | todo | |
| `specs/022-client-portal-delivery/contracts/staff-client-directory.md` | docs-spec | read-for-context | 16 | todo | |
| `specs/022-client-portal-delivery/copy-proposal.md` | docs-spec | read-for-context | 65 | todo | |
| `specs/022-client-portal-delivery/data-model.md` | docs-spec | read-for-context | 30 | todo | |
| `specs/022-client-portal-delivery/plan.md` | docs-spec | read-for-context | 67 | todo | |
| `specs/022-client-portal-delivery/quickstart.md` | docs-spec | read-for-context | 16 | todo | |
| `specs/022-client-portal-delivery/research.md` | docs-spec | read-for-context | 17 | todo | |
| `specs/022-client-portal-delivery/review.md` | docs-spec | read-for-context | 40 | todo | |
| `specs/022-client-portal-delivery/spec.md` | docs-spec | read-for-context | 251 | todo | |
| `specs/022-client-portal-delivery/tasks.md` | docs-spec | read-for-context | 222 | todo | |
| `specs/022-client-portal-delivery/traceability.md` | docs-spec | read-for-context | 10 | todo | |
| `specs/023-client-progress-coaching/checklists/analyze.md` | docs-spec | read-for-context | 103 | todo | |
| `specs/023-client-progress-coaching/checklists/requirements.md` | docs-spec | read-for-context | 35 | todo | |
| `specs/023-client-progress-coaching/contracts/progress-coaching-surface.md` | docs-spec | read-for-context | 27 | todo | |
| `specs/023-client-progress-coaching/copy-proposal.md` | docs-spec | read-for-context | 69 | todo | |
| `specs/023-client-progress-coaching/data-model.md` | docs-spec | read-for-context | 36 | todo | |
| `specs/023-client-progress-coaching/plan.md` | docs-spec | read-for-context | 88 | todo | |
| `specs/023-client-progress-coaching/quickstart.md` | docs-spec | read-for-context | 55 | todo | |
| `specs/023-client-progress-coaching/research.md` | docs-spec | read-for-context | 23 | todo | |
| `specs/023-client-progress-coaching/spec.md` | docs-spec | read-for-context | 281 | todo | |
| `specs/023-client-progress-coaching/tasks.md` | docs-spec | read-for-context | 195 | todo | |
| `specs/023-client-progress-coaching/traceability.md` | docs-spec | read-for-context | 85 | todo | |
| `specs/024-client-leaderboard/checklists/analyze.md` | docs-spec | read-for-context | 63 | todo | |
| `specs/024-client-leaderboard/checklists/requirements.md` | docs-spec | read-for-context | 41 | todo | |
| `specs/024-client-leaderboard/contracts/leaderboard-surface.md` | docs-spec | read-for-context | 50 | todo | |
| `specs/024-client-leaderboard/copy-proposal.md` | docs-spec | read-for-context | 87 | todo | |
| `specs/024-client-leaderboard/data-model.md` | docs-spec | read-for-context | 75 | todo | |
| `specs/024-client-leaderboard/plan.md` | docs-spec | read-for-context | 100 | todo | |
| `specs/024-client-leaderboard/quickstart.md` | docs-spec | read-for-context | 26 | todo | |
| `specs/024-client-leaderboard/research.md` | docs-spec | read-for-context | 46 | todo | |
| `specs/024-client-leaderboard/spec.md` | docs-spec | read-for-context | 335 | todo | |
| `specs/024-client-leaderboard/tasks.md` | docs-spec | read-for-context | 150 | todo | |
| `specs/024-client-leaderboard/traceability.md` | docs-spec | read-for-context | 46 | todo | |
| `specs/026-retention-purge/checklists/analyze.md` | docs-spec | read-for-context | 117 | todo | |
| `specs/026-retention-purge/plan.md` | docs-spec | read-for-context | 133 | todo | |
| `specs/026-retention-purge/spec.md` | docs-spec | read-for-context | 223 | todo | |
| `specs/026-retention-purge/tasks.md` | docs-spec | read-for-context | 63 | todo | |
| `specs/026-retention-purge/traceability.md` | docs-spec | read-for-context | 23 | todo | |
| `specs/027-workforce-management/checklists/analyze.md` | docs-spec | read-for-context | 218 | todo | |
| `specs/027-workforce-management/checklists/critique.md` | docs-spec | read-for-context | 39 | todo | |
| `specs/027-workforce-management/checklists/po-mcqs.md` | docs-spec | read-for-context | 112 | todo | |
| `specs/027-workforce-management/checklists/requirements.md` | docs-spec | read-for-context | 35 | todo | |
| `specs/027-workforce-management/contracts/authorization-and-projections.md` | docs-spec | read-for-context | 41 | todo | |
| `specs/027-workforce-management/contracts/workforce-rpc-api.md` | docs-spec | read-for-context | 56 | todo | |
| `specs/027-workforce-management/copy-approved-cb01-cb03.md` | docs-spec | read-for-context | 154 | todo | |
| `specs/027-workforce-management/copy-approved-cb02-cb04-cb05.md` | docs-spec | read-for-context | 267 | todo | |
| `specs/027-workforce-management/copy-approved-sales-s74-po-2.md` | docs-spec | read-for-context | 50 | todo | |
| `specs/027-workforce-management/copy-table.md` | docs-spec | read-for-context | 55 | todo | |
| `specs/027-workforce-management/data-model.md` | docs-spec | read-for-context | 66 | todo | |
| `specs/027-workforce-management/plan.md` | docs-spec | read-for-context | 128 | todo | |
| `specs/027-workforce-management/quickstart.md` | docs-spec | read-for-context | 34 | todo | |
| `specs/027-workforce-management/research.md` | docs-spec | read-for-context | 46 | todo | |
| `specs/027-workforce-management/spec.md` | docs-spec | read-for-context | 248 | todo | |
| `specs/027-workforce-management/tasks.md` | docs-spec | read-for-context | 80 | todo | |
| `specs/027-workforce-management/traceability.md` | docs-spec | read-for-context | 125 | todo | |
| `specs/028-subscription-expiry/checklists/analyze.md` | docs-spec | read-for-context | 40 | todo | |
| `specs/028-subscription-expiry/checklists/critique-sol-medium.md` | docs-spec | read-for-context | 19 | todo | |
| `specs/028-subscription-expiry/checklists/po-mcqs.md` | docs-spec | read-for-context | 51 | todo | |
| `specs/028-subscription-expiry/checklists/requirements.md` | docs-spec | read-for-context | 23 | todo | |
| `specs/028-subscription-expiry/contracts/rpc-and-authorization.md` | docs-spec | read-for-context | 35 | todo | |
| `specs/028-subscription-expiry/copy-proposal.md` | docs-spec | read-for-context | 55 | todo | |
| `specs/028-subscription-expiry/data-model.md` | docs-spec | read-for-context | 31 | todo | |
| `specs/028-subscription-expiry/plan.md` | docs-spec | read-for-context | 68 | todo | |
| `specs/028-subscription-expiry/quickstart.md` | docs-spec | read-for-context | 13 | todo | |
| `specs/028-subscription-expiry/research.md` | docs-spec | read-for-context | 49 | todo | |
| `specs/028-subscription-expiry/spec.md` | docs-spec | read-for-context | 159 | todo | |
| `specs/028-subscription-expiry/tasks.md` | docs-spec | read-for-context | 44 | todo | |
| `specs/028-subscription-expiry/traceability.md` | docs-spec | read-for-context | 61 | todo | |
| `specs/029-po-reporting-drilldown/checklists/analyze.md` | docs-spec | read-for-context | 41 | todo | |
| `specs/029-po-reporting-drilldown/checklists/critique-sol-medium.md` | docs-spec | read-for-context | 20 | todo | |
| `specs/029-po-reporting-drilldown/checklists/po-mcqs.md` | docs-spec | read-for-context | 9 | todo | |
| `specs/029-po-reporting-drilldown/contracts/report-rpc-and-permissions.md` | docs-spec | read-for-context | 22 | todo | |
| `specs/029-po-reporting-drilldown/copy-approved-pager-s74-po-4.md` | docs-spec | read-for-context | 11 | todo | |
| `specs/029-po-reporting-drilldown/copy-proposal.md` | docs-spec | read-for-context | 10 | todo | |
| `specs/029-po-reporting-drilldown/data-model.md` | docs-spec | read-for-context | 13 | todo | |
| `specs/029-po-reporting-drilldown/plan.md` | docs-spec | read-for-context | 46 | todo | |
| `specs/029-po-reporting-drilldown/quickstart.md` | docs-spec | read-for-context | 11 | todo | |
| `specs/029-po-reporting-drilldown/research.md` | docs-spec | read-for-context | 18 | todo | |
| `specs/029-po-reporting-drilldown/spec.md` | docs-spec | read-for-context | 77 | todo | |
| `specs/029-po-reporting-drilldown/tasks.md` | docs-spec | read-for-context | 23 | todo | |
| `specs/029-po-reporting-drilldown/traceability.md` | docs-spec | read-for-context | 16 | todo | |
| `specs/030-po-full-export/checklists/analyze.md` | docs-spec | read-for-context | 39 | todo | |
| `specs/030-po-full-export/checklists/critique-sol-medium.md` | docs-spec | read-for-context | 21 | todo | |
| `specs/030-po-full-export/checklists/po-mcqs.md` | docs-spec | read-for-context | 17 | todo | |
| `specs/030-po-full-export/contracts/export-api-and-permissions.md` | docs-spec | read-for-context | 28 | todo | |
| `specs/030-po-full-export/copy-proposal.md` | docs-spec | read-for-context | 30 | todo | |
| `specs/030-po-full-export/data-model.md` | docs-spec | read-for-context | 12 | todo | |
| `specs/030-po-full-export/plan.md` | docs-spec | read-for-context | 49 | todo | |
| `specs/030-po-full-export/quickstart.md` | docs-spec | read-for-context | 11 | todo | |
| `specs/030-po-full-export/research.md` | docs-spec | read-for-context | 19 | todo | |
| `specs/030-po-full-export/spec.md` | docs-spec | read-for-context | 85 | todo | |
| `specs/030-po-full-export/tasks.md` | docs-spec | read-for-context | 28 | todo | |
| `specs/030-po-full-export/traceability.md` | docs-spec | read-for-context | 28 | todo | |
| `specs/031-security-performance-readiness/checklists/analyze.md` | docs-spec | read-for-context | 42 | todo | |
| `specs/031-security-performance-readiness/checklists/critique-sol-medium.md` | docs-spec | read-for-context | 21 | todo | |
| `specs/031-security-performance-readiness/checklists/po-mcqs.md` | docs-spec | read-for-context | 17 | todo | |
| `specs/031-security-performance-readiness/contracts/readiness-gates-and-permissions.md` | docs-spec | read-for-context | 38 | todo | |
| `specs/031-security-performance-readiness/copy-proposal.md` | docs-spec | read-for-context | 10 | todo | |
| `specs/031-security-performance-readiness/data-model.md` | docs-spec | read-for-context | 10 | todo | |
| `specs/031-security-performance-readiness/plan.md` | docs-spec | read-for-context | 46 | todo | |
| `specs/031-security-performance-readiness/quickstart.md` | docs-spec | read-for-context | 11 | todo | |
| `specs/031-security-performance-readiness/reports/coverage-map.md` | docs-spec | read-for-context | 50 | todo | |
| `specs/031-security-performance-readiness/reports/docs-acceptance.md` | docs-spec | read-for-context | 37 | todo | |
| `specs/031-security-performance-readiness/reports/evidence-index.md` | docs-spec | read-for-context | 29 | todo | |
| `specs/031-security-performance-readiness/reports/pen-test-readiness.md` | docs-spec | read-for-context | 78 | todo | |
| `specs/031-security-performance-readiness/reports/perf-baseline-2026-11-27.json` | docs-spec | read-for-context | 260 | todo | |
| `specs/031-security-performance-readiness/reports/perf-baseline-2026-11-27.md` | docs-spec | read-for-context | 68 | todo | |
| `specs/031-security-performance-readiness/reports/perf-baseline-2026-11-28.json` | docs-spec | read-for-context | 372 | todo | |
| `specs/031-security-performance-readiness/reports/perf-baseline-2026-11-28.md` | docs-spec | read-for-context | 78 | todo | |
| `specs/031-security-performance-readiness/reports/perf-route-matrix.json` | docs-spec | read-for-context | 41 | todo | |
| `specs/031-security-performance-readiness/research.md` | docs-spec | read-for-context | 21 | todo | |
| `specs/031-security-performance-readiness/spec.md` | docs-spec | read-for-context | 90 | todo | |
| `specs/031-security-performance-readiness/tasks.md` | docs-spec | read-for-context | 27 | todo | |
| `specs/031-security-performance-readiness/traceability.md` | docs-spec | read-for-context | 26 | todo | |
| `specs/032-design-system-portal-overhaul/checklists/analyze.md` | docs-spec | read-for-context | 79 | todo | |
| `specs/032-design-system-portal-overhaul/checklists/analyze.r1.md` | docs-spec | read-for-context | 53 | todo | |
| `specs/032-design-system-portal-overhaul/checklists/analyze.r2.md` | docs-spec | read-for-context | 74 | todo | |
| `specs/032-design-system-portal-overhaul/checklists/analyze.r3.md` | docs-spec | read-for-context | 83 | todo | |
| `specs/032-design-system-portal-overhaul/checklists/analyze.r4.md` | docs-spec | read-for-context | 74 | todo | |
| `specs/032-design-system-portal-overhaul/checklists/analyze.r5.md` | docs-spec | read-for-context | 84 | todo | |
| `specs/032-design-system-portal-overhaul/matrices/role-nav-permission-map.md` | docs-spec | read-for-context | 506 | todo | |
| `specs/032-design-system-portal-overhaul/matrices/skill-responsibility.md` | docs-spec | read-for-context | 39 | todo | |
| `specs/032-design-system-portal-overhaul/matrices/skills.lock.json` | docs-spec | read-for-context | 104 | todo | |
| `specs/032-design-system-portal-overhaul/plan.md` | docs-spec | read-for-context | 92 | todo | |
| `specs/032-design-system-portal-overhaul/research/skill-inventory.md` | docs-spec | read-for-context | 4327 | todo | |
| `specs/032-design-system-portal-overhaul/research/skill-reviews/agent-browser.md` | docs-spec | read-for-context | 7 | todo | |
| `specs/032-design-system-portal-overhaul/research/skill-reviews/baseline-ui.md` | docs-spec | read-for-context | 8 | todo | |
| `specs/032-design-system-portal-overhaul/research/skill-reviews/better-interface-suite.md` | docs-spec | read-for-context | 8 | todo | |
| `specs/032-design-system-portal-overhaul/research/skill-reviews/hallmark.md` | docs-spec | read-for-context | 9 | todo | |
| `specs/032-design-system-portal-overhaul/research/skill-reviews/impeccable.md` | docs-spec | read-for-context | 9 | todo | |
| `specs/032-design-system-portal-overhaul/research/skill-reviews/taste-skill.md` | docs-spec | read-for-context | 8 | todo | |
| `specs/032-design-system-portal-overhaul/spec.md` | docs-spec | read-for-context | 326 | todo | |
| `specs/032-design-system-portal-overhaul/tasks.md` | docs-spec | read-for-context | 48 | todo | |
| `specs/032-design-system-portal-overhaul/templates/agent-task.md` | docs-spec | read-for-context | 23 | todo | |
| `supabase-stack-b/supabase/config.toml` | config | P1 | 52 | static-pass | static pass A/C |
| `supabase-stack-c/supabase/config.toml` | config | P1 | 48 | static-pass | static pass A/C |
| `supabase-stack-d/supabase/config.toml` | config | P1 | 56 | static-pass | static pass A/C |
| `supabase/.gitignore` | config | P1 | 5 | static-pass | static pass A/C |
| `supabase/cleanup/20261111_t077_legacy_package_offers.sql` | db-sql | P1 | 49 | static-pass | static pass B (final-state scan) |
| `supabase/cleanup/20261121_t065_c5_mock_package_teardown.sql` | db-sql | P1 | 599 | static-pass | static pass B (final-state scan) |
| `supabase/config.toml` | config | P1 | 57 | static-pass | static pass A/C |
| `supabase/migrations/20261027120000_tenancy.sql` | db-migration | P1 | 144 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261027130000_workspaces_update_columns.sql` | db-migration | P1 | 8 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261027140000_access_capability_for_po.sql` | db-migration | P1 | 18 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261027150000_audit_log.sql` | db-migration | P1 | 110 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261027150100_audited_tables_no_delete.sql` | db-migration | P1 | 25 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261027160000_jobs.sql` | db-migration | P1 | 139 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261027160100_audit_jobs.sql` | db-migration | P1 | 70 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261028120000_auth_recovery_links.sql` | db-migration | P1 | 195 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261029120000_packages.sql` | db-migration | P1 | 355 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261030120000_registration_links.sql` | db-migration | P1 | 353 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261031120000_client_accounts.sql` | db-migration | P1 | 113 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261031121000_client_accounts_model.sql` | db-migration | P1 | 329 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261031122000_client_accounts_signup.sql` | db-migration | P1 | 271 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261031123000_signup_password_parity.sql` | db-migration | P1 | 147 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261031123500_signup_duplicate_result.sql` | db-migration | P1 | 122 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261031123600_client_accounts_admission.sql` | db-migration | P1 | 173 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261031123700_signup_admission_po_decisions.sql` | db-migration | P1 | 99 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261031124000_client_accounts_recovery.sql` | db-migration | P1 | 6 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261031125000_client_signup_admission_before_bcrypt.sql` | db-migration | P1 | 129 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261031130000_purge_scheduling_pg_cron.sql` | db-migration | P1 | 47 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261101120000_registration_approval_model.sql` | db-migration | P1 | 594 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261101121000_registration_approval_operations.sql` | db-migration | P1 | 224 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261101122000_payment_operations.sql` | db-migration | P1 | 148 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261101123000_registration_approval_reads.sql` | db-migration | P1 | 142 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261101125000_registration_approval_correction_read.sql` | db-migration | P1 | 75 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261101130000_registration_approval_correction_ambiguity.sql` | db-migration | P1 | 91 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261101131000_flexible_registration_link_terms_forward.sql` | db-migration | P1 | 97 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261101132000_registration_approval_unpaid_state_forward.sql` | db-migration | P1 | 65 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102120000_workspace_branding_identities.sql` | db-migration | P1 | 102 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102121000_workspace_branding_render_handles.sql` | db-migration | P1 | 83 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102122000_workspace_branding_asset_resolve.sql` | db-migration | P1 | 74 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102123000_workspace_branding_definer_owner.sql` | db-migration | P1 | 224 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102124000_workspace_branding_validator_upload_binding.sql` | db-migration | P1 | 87 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102125000_workspace_branding_validator_binding_acl.sql` | db-migration | P1 | 84 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102130000_workspace_branding_remove_superseded_binding.sql` | db-migration | P1 | 41 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102131000_manage_branding_capability.sql` | db-migration | P1 | 33 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102132000_workspace_branding_owner_operations.sql` | db-migration | P1 | 367 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102132100_workspace_branding_gc_claim_concurrency.sql` | db-migration | P1 | 45 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102132200_workspace_branding_gc_and_owner_acl.sql` | db-migration | P1 | 50 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102132300_workspace_branding_definer_storage_access.sql` | db-migration | P1 | 5 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102132400_workspace_branding_actor_claim.sql` | db-migration | P1 | 135 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102132500_workspace_branding_jwt_subject_fallback.sql` | db-migration | P1 | 14 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102132600_workspace_branding_validator_gc_guard.sql` | db-migration | P1 | 37 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102132700_workspace_branding_published_asset_paths.sql` | db-migration | P1 | 8 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102132800_workspace_branding_gc_cron_rpc.sql` | db-migration | P1 | 17 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102132900_workspace_branding_gc_reference_serialization.sql` | db-migration | P1 | 285 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102133000_branding_gc_service_role_isolation.sql` | db-migration | P1 | 33 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102134000_branding_upload_recovery.sql` | db-migration | P1 | 216 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102135000_branding_public_projection.sql` | db-migration | P1 | 53 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102136000_branding_projection_acl.sql` | db-migration | P1 | 14 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102137000_branding_scoped_draft_read.sql` | db-migration | P1 | 127 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102138000_branding_draft_read_without_write.sql` | db-migration | P1 | 70 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102139000_workspace_branding_audit_extension.sql` | db-migration | P1 | 203 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102140000_branding_gc_attached_uploads.sql` | db-migration | P1 | 46 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102141000_branding_publish_expired_claim_and_alt_guards.sql` | db-migration | P1 | 68 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102142000_branding_gc_generation_safe_paths.sql` | db-migration | P1 | 63 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102143000_branding_validator_gc_serialized_guard.sql` | db-migration | P1 | 9 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102144000_branding_rpc_field_validation_and_stale_status.sql` | db-migration | P1 | 47 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102145000_branding_require_nonblank_name.sql` | db-migration | P1 | 25 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102150000_branding_draft_read_global_access.sql` | db-migration | P1 | 62 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102151000_branding_current_only_version_retention.sql` | db-migration | P1 | 134 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261102152000_branding_shared_asset_retention.sql` | db-migration | P1 | 157 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103120000_refund_auth_lockout_hook.sql` | db-migration | P1 | 53 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103121000_f13_capability_scope.sql` | db-migration | P1 | 24 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103122000_f13_freeze.sql` | db-migration | P1 | 306 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103123000_f13_refund_ledger.sql` | db-migration | P1 | 240 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103124000_f13_entitlement.sql` | db-migration | P1 | 97 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103125000_f13_refund_operations.sql` | db-migration | P1 | 422 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103126000_f13_renewal.sql` | db-migration | P1 | 466 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103127000_f13_renewal_package_lookup_fix.sql` | db-migration | P1 | 187 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103127900_f13_unpaid_obligations_boolean_forward.sql` | db-migration | P1 | 78 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103128000_f13_authorization_before_validation.sql` | db-migration | P1 | 328 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103129000_f13_refund_lockout_alerts.sql` | db-migration | P1 | 173 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103129100_f13_refund_alert_reader_fail_closed.sql` | db-migration | P1 | 31 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103129200_f13_f14_capability_reconciliation.sql` | db-migration | P1 | 36 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103130000_f13_review_guards_projection.sql` | db-migration | P1 | 201 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103130100_f13_stop_after_remove_guard.sql` | db-migration | P1 | 25 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103130200_f13_stop_remove_date_bounds.sql` | db-migration | P1 | 26 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103130300_f13_renewal_activation_freeze_seam.sql` | db-migration | P1 | 209 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103130400_f13_reject_chained_unstarted_renewal.sql` | db-migration | P1 | 159 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103130500_f13_reject_deactivated_client_operations.sql` | db-migration | P1 | 187 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103130600_f13_renewal_lineage_tail.sql` | db-migration | P1 | 191 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261103130700_f13_renewal_required_keys.sql` | db-migration | P1 | 158 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261104001000_f15_signup_profile.sql` | db-migration | P1 | 175 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106090000_catalog_taxonomy.sql` | db-migration | P1 | 95 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106091000_catalog_global_identities.sql` | db-migration | P1 | 145 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106092000_catalog_workspace_exercises.sql` | db-migration | P1 | 85 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106093000_catalog_food_versions_and_servings.sql` | db-migration | P1 | 85 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106094000_catalog_food_alternatives.sql` | db-migration | P1 | 31 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106095000_catalog_search_read.sql` | db-migration | P1 | 81 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106100000_catalog_operation_keys.sql` | db-migration | P1 | 177 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106101000_catalog_privileges.sql` | db-migration | P1 | 46 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106102000_catalog_rls.sql` | db-migration | P1 | 63 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106103000_catalog_search_indexes.sql` | db-migration | P1 | 173 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106104000_catalog_private_projections.sql` | db-migration | P1 | 79 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106104100_catalog_search_payload_compat.sql` | db-migration | P1 | 117 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106105000_catalog_video_resolution.sql` | db-migration | P1 | 37 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106110000_catalog_exercise_operations.sql` | db-migration | P1 | 146 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106111000_catalog_workspace_exercise_operations.sql` | db-migration | P1 | 78 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106112000_catalog_variation_operations.sql` | db-migration | P1 | 146 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106113000_catalog_exercise_lifecycle_merge.sql` | db-migration | P1 | 161 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106114000_catalog_food_duplicate_keys.sql` | db-migration | P1 | 116 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106115000_catalog_food_operations.sql` | db-migration | P1 | 234 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106115100_catalog_food_lifecycle_merge.sql` | db-migration | P1 | 165 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106115200_catalog_food_addition_limits.sql` | db-migration | P1 | 100 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106115300_catalog_search_auth_first.sql` | db-migration | P1 | 130 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106115400_catalog_search_browse_perf.sql` | db-migration | P1 | 161 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106120000_catalog_food_version_authorization.sql` | db-migration | P1 | 25 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106121000_catalog_food_defaults_and_search.sql` | db-migration | P1 | 514 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106122000_catalog_food_alternatives_bounds.sql` | db-migration | P1 | 107 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106123000_catalog_round3_fixes.sql` | db-migration | P1 | 262 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261106124000_catalog_food_near_duplicate_index.sql` | db-migration | P1 | 80 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261107032002_branding_function_convergence.sql` | db-migration | P1 | 244 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261108100000_catalog_exercise_detail.sql` | db-migration | P1 | 156 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261108100100_catalog_workspace_exercise_remove.sql` | db-migration | P1 | 189 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261108230000_signup_username_unavailable.sql` | db-migration | P1 | 197 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261111170857_packages_tier_rank.sql` | db-migration | P1 | 107 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261111170858_f13_continuous_renewal.sql` | db-migration | P1 | 552 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261111170859_f13_refund_renewal_purchase_selection.sql` | db-migration | P1 | 187 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261111221000_f13_manual_date_adjustment.sql` | db-migration | P1 | 138 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261111222000_f13_trainer_productivity_points.sql` | db-migration | P1 | 44 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261111222100_f13_manual_date_projection.sql` | db-migration | P1 | 169 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261111233600_f13_subscription_upgrades.sql` | db-migration | P1 | 313 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112005000_client_notes.sql` | db-migration | P1 | 240 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112010200_f13_refund_upgrade_purchase_selection.sql` | db-migration | P1 | 356 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112012100_client_notes_mutations.sql` | db-migration | P1 | 131 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112015500_f13_review_continuity_commission_fixes.sql` | db-migration | P1 | 484 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112020000_f15_terms_consent.sql` | db-migration | P1 | 152 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112020100_f15_s14_forms.sql` | db-migration | P1 | 161 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112020200_f15_s14_privacy.sql` | db-migration | P1 | 239 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112020300_f15_auth_identity_collisions_and_reader_policies.sql` | db-migration | P1 | 200 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112020400_f15_workspace_composite_form_key.sql` | db-migration | P1 | 17 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112020500_f15_single_audited_answer_reader.sql` | db-migration | P1 | 72 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112020600_f15_approval_selection_assignment_consumer.sql` | db-migration | P1 | 221 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112020700_f15_answer_draft_autosave.sql` | db-migration | P1 | 93 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112020800_f15_server_validation_contract.sql` | db-migration | P1 | 114 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112020900_f15_atomic_form_submission.sql` | db-migration | P1 | 247 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112021000_f15_lifecycle_purge_submissions.sql` | db-migration | P1 | 76 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112021100_f15_immutable_answer_corrections.sql` | db-migration | P1 | 221 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112021200_f15_purge_correction_content.sql` | db-migration | P1 | 109 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112021300_f15_immutable_answer_revisions.sql` | db-migration | P1 | 23 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112021400_f15_workspace_default_onboarding.sql` | db-migration | P1 | 164 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112021500_f15_default_retirement_guard.sql` | db-migration | P1 | 149 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112021600_f15_persisted_form_builder.sql` | db-migration | P1 | 607 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112021700_f15_default_provisioning_configuration.sql` | db-migration | P1 | 191 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112021800_f15_shared_forms_capability_reconciliation.sql` | db-migration | P1 | 38 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112021900_f15_recheck_assignment_authorization_after_wait.sql` | db-migration | P1 | 64 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112022000_f15_form_assignment_policy.sql` | db-migration | P1 | 165 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112022100_f15_assignment_occurrence_binding.sql` | db-migration | P1 | 8 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112022200_f15_initial_assignment_occurrence_conflict.sql` | db-migration | P1 | 46 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112022300_f15_assignment_s25_r2_eligibility.sql` | db-migration | P1 | 64 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112022400_f15_assignment_occurrence_audit.sql` | db-migration | P1 | 68 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112022500_f15_cohort_recurrence.sql` | db-migration | P1 | 100 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112022600_f15_renewal_service_start_idempotency.sql` | db-migration | P1 | 64 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112022700_f15_assignment_evaluation_date_core.sql` | db-migration | P1 | 76 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112022800_f15_alert_schedules.sql` | db-migration | P1 | 308 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112022900_f15_alert_evaluation_scope.sql` | db-migration | P1 | 154 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112023000_f15_alert_authorization_audit.sql` | db-migration | P1 | 95 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112023100_f15_alert_in_app_inbox.sql` | db-migration | P1 | 188 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112023200_f15_telegram_links.sql` | db-migration | P1 | 74 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112023300_f15_telegram_delivery_worker.sql` | db-migration | P1 | 43 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112023400_f15_alert_jobs_claim.sql` | db-migration | P1 | 23 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112023500_f15_staff_alert_rpc_guard.sql` | db-migration | P1 | 27 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112023600_f15_telegram_link_client_guard.sql` | db-migration | P1 | 16 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112023700_f15_telegram_webhook_replay.sql` | db-migration | P1 | 27 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112023800_f15_telegram_delivery_retry_state.sql` | db-migration | P1 | 63 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112023900_f15_client_assignment_route.sql` | db-migration | P1 | 69 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112024000_f15_client_route_destination_ambiguity_fix.sql` | db-migration | P1 | 35 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112024100_f15_closure_retention_facts.sql` | db-migration | P1 | 185 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112024200_f15_purge_owner_consumer.sql` | db-migration | P1 | 101 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112024300_f15_client_profile_prefill.sql` | db-migration | P1 | 25 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112024400_f15_submission_completion_contract.sql` | db-migration | P1 | 24 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112024500_f15_answer_purge_trigger_auth.sql` | db-migration | P1 | 42 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112024600_f15_purge_completion_ledger.sql` | db-migration | P1 | 115 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112024700_f15_alert_candidate_filter.sql` | db-migration | P1 | 171 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112024800_f15_telegram_active_chat_uniqueness.sql` | db-migration | P1 | 7 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112024900_f15_review_fixes.sql` | db-migration | P1 | 504 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112025000_f15_approval_assignment_facts_fix.sql` | db-migration | P1 | 55 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112025100_f15_slider_middle_label_required.sql` | db-migration | P1 | 289 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112025200_f15_builder_n12_b06_selector.sql` | db-migration | P1 | 289 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112025300_f15_telegram_active_chat_conflict_result.sql` | db-migration | P1 | 34 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112025400_f15_telegram_stale_delivery_recovery.sql` | db-migration | P1 | 129 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112025500_f15_correction_context_reader.sql` | db-migration | P1 | 32 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112025600_f15_active_client_initial_occurrences.sql` | db-migration | P1 | 121 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112025700_f15_retirement_default_lock.sql` | db-migration | P1 | 64 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112025800_f15_allowlisted_job_error_codes.sql` | db-migration | P1 | 49 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112025900_f15_signup_username_character_policy.sql` | db-migration | P1 | 166 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112030000_f15_builder_selector_null_safety.sql` | db-migration | P1 | 292 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112030100_f15_reject_autosave_after_submission.sql` | db-migration | P1 | 108 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112030200_f15_correction_note_bounds.sql` | db-migration | P1 | 105 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112030300_f15_cancel_alerts_after_lifecycle_end.sql` | db-migration | P1 | 328 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112030400_f15_reject_unknown_draft_answer_keys.sql` | db-migration | P1 | 109 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112030500_f15_correct_answer_snapshot_keys.sql` | db-migration | P1 | 32 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112030600_f15_n08_budget_answer_consistency.sql` | db-migration | P1 | 51 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112030700_f15_signup_name_component_count.sql` | db-migration | P1 | 167 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112030800_f15_builder_slider_validation_guard.sql` | db-migration | P1 | 292 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112030900_f15_builder_slider_validation_guard_localized.sql` | db-migration | P1 | 289 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112031000_f15_signup_main_reconciliation.sql` | db-migration | P1 | 214 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112031100_f15_client_late_owner_notices.sql` | db-migration | P1 | 168 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112031200_f15_prewrite_answer_bounds.sql` | db-migration | P1 | 257 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112031300_f15_review16_forward_fixes.sql` | db-migration | P1 | 221 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112031400_f15_review16_followup.sql` | db-migration | P1 | 328 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112031500_f15_po12_decisions.sql` | db-migration | P1 | 491 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112031600_f15_direct_rpc_answer_validation.sql` | db-migration | P1 | 516 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112031700_f15_correction_required_answer_guard.sql` | db-migration | P1 | 167 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112031800_f15_explicit_correction_removals.sql` | db-migration | P1 | 204 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112035000_client_notes_route_and_uniform_denial.sql` | db-migration | P1 | 161 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112050000_f13_upgrade_coverage_commission.sql` | db-migration | P1 | 240 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130000_catalog_canonical_exercise_video.sql` | db-migration | P1 | 126 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130001_catalog_video_host_policy.sql` | db-migration | P1 | 10 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130002_catalog_exercise_overrides.sql` | db-migration | P1 | 61 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130003_catalog_exercise_override_alternatives.sql` | db-migration | P1 | 135 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130004_catalog_exercise_audit_allowlist.sql` | db-migration | P1 | 200 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130005_catalog_exercise_override_write.sql` | db-migration | P1 | 176 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130006_catalog_canonical_exercise_description.sql` | db-migration | P1 | 60 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130007_catalog_exercise_version_storage.sql` | db-migration | P1 | 142 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130008_catalog_exercise_effective_resolution.sql` | db-migration | P1 | 334 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130009_catalog_exercise_video_source.sql` | db-migration | P1 | 144 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130010_catalog_private_video_read_filter.sql` | db-migration | P1 | 50 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130011_catalog_exercise_cutover.sql` | db-migration | P1 | 280 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130012_catalog_search_invoker_security.sql` | db-migration | P1 | 76 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130013_catalog_exercise_payload_contract.sql` | db-migration | P1 | 252 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130014_catalog_workspace_private_exercise_contract.sql` | db-migration | P1 | 200 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130015_catalog_workspace_library.sql` | db-migration | P1 | 169 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130016_catalog_search_effective_names_and_variation_pagination.sql` | db-migration | P1 | 258 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130017_catalog_detail_override_version.sql` | db-migration | P1 | 58 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130018_catalog_override_alternative_carry_forward.sql` | db-migration | P1 | 87 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130019_catalog_exercise_notes_video_text_cap.sql` | db-migration | P1 | 61 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112130020_catalog_exercise_payload_text_cap.sql` | db-migration | P1 | 869 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112133858_f13_settled_upgrade_guard.sql` | db-migration | P1 | 159 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112152326_f13_upgrade_receipt_commission_omission.sql` | db-migration | P1 | 160 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112175511_f13_review_integrity_corrections.sql` | db-migration | P1 | 735 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261112234800_f13_unconsumed_freeze_removal.sql` | db-migration | P1 | 145 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261113000200_catalog_workspace_variation_editor_state.sql` | db-migration | P1 | 63 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261113023322_client_notes_list_order_index.sql` | db-migration | P1 | 2 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261113024100_f13_payment_queue_currency_totals.sql` | db-migration | P1 | 48 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261113060900_f13_review_findings.sql` | db-migration | P1 | 326 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261113073600_client_notes_lock_reauthorization.sql` | db-migration | P1 | 215 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261113082500_f13_payment_queue_currency_details.sql` | db-migration | P1 | 64 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261113101500_f13_bound_freeze_removal_renewal_reflow.sql` | db-migration | P1 | 148 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261113120000_catalog_workspace_detail_alternative_filter.sql` | db-migration | P1 | 73 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261113130000_f13_freeze_removal_per_event.sql` | db-migration | P1 | 148 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261113130100_f15_renewal_assignment_ids.sql` | db-migration | P1 | 72 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261113130200_f13_freeze_removal_term_floor.sql` | db-migration | P1 | 161 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261113130300_f13_freeze_removal_no_renewal_floor.sql` | db-migration | P1 | 165 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261113140100_f13_reflow_carried_freeze_removal.sql` | db-migration | P1 | 140 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261114120000_f19_plan_roots_drafts_revisions.sql` | db-migration | P1 | 391 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261114120100_f15_default_n11_slider_reconciliation.sql` | db-migration | P1 | 85 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261114130000_staff_display_names.sql` | db-migration | P1 | 305 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261114140000_staff_display_name_final_slice.sql` | db-migration | P1 | 137 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261114150000_f19_continuity_delivery_projection.sql` | db-migration | P1 | 508 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118000000_f9_package_markets_types_currency.sql` | db-migration | P1 | 200 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118010000_f19_initial_activation_units.sql` | db-migration | P1 | 316 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118010100_f19_platform_owner_override.sql` | db-migration | P1 | 177 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118100000_f22_client_portal_directory.sql` | db-migration | P1 | 241 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118100100_f22_client_notice_inbox.sql` | db-migration | P1 | 162 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118100200_f22_refund_scope_status.sql` | db-migration | P1 | 167 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118120000_f11_responsible_trainer_assignment.sql` | db-migration | P1 | 200 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118120100_f11_defer_unassigned_client_list.sql` | db-migration | P1 | 2 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118200000_f23_weekly_checkin_policy_and_adherence.sql` | db-migration | P1 | 163 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118200100_f23_progress_measurements.sql` | db-migration | P1 | 205 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118200200_f23_weekly_checkin_schedule.sql` | db-migration | P1 | 166 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118200300_f23_measurement_operations.sql` | db-migration | P1 | 204 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118200400_f23_client_timeline.sql` | db-migration | P1 | 85 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118200500_f23_adherence_store_and_contract_grants.sql` | db-migration | P1 | 196 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118200600_f23_contract_readers_no_owner_bypass.sql` | db-migration | P1 | 115 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118200700_f23_measurement_question_title.sql` | db-migration | P1 | 50 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118200800_f23_client_measurement_edit_and_checkin_config.sql` | db-migration | P1 | 163 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118220000_f19_override_operations_force_rls.sql` | db-migration | P1 | 4 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118220001_f9_legacy_package_publication_compatibility.sql` | db-migration | P1 | 113 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118220100_f11_assignment_workspace_serialization.sql` | db-migration | P1 | 101 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118220200_f19_renewal_continuity_guard.sql` | db-migration | P1 | 135 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261118220300_f11_unassigned_client_read.sql` | db-migration | P1 | 48 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119010000_f18_nutrition_plan_version_contents.sql` | db-migration | P1 | 67 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119010500_f18_nutrition_compute_values.sql` | db-migration | P1 | 328 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119020000_f17_workout_templates_identities_versions.sql` | db-migration | P1 | 271 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119030000_f18_nutrition_templates.sql` | db-migration | P1 | 579 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119040000_f17_workout_plan_content.sql` | db-migration | P1 | 114 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119050000_f19_template_plan_copy.sql` | db-migration | P1 | 257 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119050100_f19_template_plan_copy_fixes.sql` | db-migration | P1 | 191 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119060000_f18_publish_nutrition_revision.sql` | db-migration | P1 | 419 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119060100_f18_block_generic_nutrition_publish.sql` | db-migration | P1 | 298 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119070000_f18_template_assignment_promotion.sql` | db-migration | P1 | 281 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119080000_f17_workout_template_rpcs_governance.sql` | db-migration | P1 | 396 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119081000_f17_workspace_template_private_ref_tenancy.sql` | db-migration | P1 | 97 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119090000_f17_workout_template_assignment_ledgers.sql` | db-migration | P1 | 212 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119110000_f17_add_workout_exercise_rpc.sql` | db-migration | P1 | 535 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119110100_f17_add_exercise_auth_order.sql` | db-migration | P1 | 336 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119110200_f17_dedup_foreign_private_ref_helper.sql` | db-migration | P1 | 38 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119130000_f19_nutrition_template_copy.sql` | db-migration | P1 | 314 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119140000_f18_nutrition_alternative_selections.sql` | db-migration | P1 | 493 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119140100_f18_selection_self_read_policy_definer.sql` | db-migration | P1 | 58 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261119150000_f18_nutrition_selection_carry_forward.sql` | db-migration | P1 | 224 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261120090000_f10_registration_link_issuance_limit.sql` | db-migration | P1 | 14 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261120110100_f18_nutrition_audit_allowlist.sql` | db-migration | P1 | 123 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261120110200_f18_selection_audit_verified_ids.sql` | db-migration | P1 | 94 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261120170000_f17_workout_template_assign_run.sql` | db-migration | P1 | 272 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261120180000_f19_plan_revision_contributors.sql` | db-migration | P1 | 389 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261120190001_f17_promote_workspace_template.sql` | db-migration | P1 | 148 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261120200100_f18_uuid_item_alternative_ids.sql` | db-migration | P1 | 246 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261120210000_f18_nutrition_export_audit.sql` | db-migration | P1 | 243 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261121000000_f17_workout_publish_intake_gate.sql` | db-migration | P1 | 50 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261121010000_f17_load_workout_template_version.sql` | db-migration | P1 | 169 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261121100000_f9_c5_package_preflight.sql` | db-migration | P1 | 269 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261121110000_f9_c5_package_preflight_v2.sql` | db-migration | P1 | 332 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261121200000_f18_export_audit_uuid_guard.sql` | db-migration | P1 | 125 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261122000000_f17_workout_assignment_idempotency.sql` | db-migration | P1 | 293 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261122010000_f17_workout_export_audit.sql` | db-migration | P1 | 167 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261122030000_f17_revision_contributor_actions.sql` | db-migration | P1 | 71 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261122040000_f3_governance_and_departure.sql` | db-migration | P1 | 126 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261122060000_auth_recovery_limits_t031.sql` | db-migration | P1 | 87 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261122120000_f15_copy_remap_question_references.sql` | db-migration | P1 | 127 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261123000000_f22_client_nutrition_plan_view.sql` | db-migration | P1 | 81 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261124020000_f9_package_promotion_periods.sql` | db-migration | P1 | 156 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261124040000_f11_client_trainer_distribution.sql` | db-migration | P1 | 227 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261124090000_trainer_recovery_link_capability.sql` | db-migration | P1 | 47 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261124110000_f9_package_version_market_reads.sql` | db-migration | P1 | 82 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261124120000_f12_approval_distribution_job_emit.sql` | db-migration | P1 | 65 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261124130000_f17_client_workout_projection.sql` | db-migration | P1 | 472 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261125010000_f11_client_code.sql` | db-migration | P1 | 126 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261125020000_f13_overdue_access_input.sql` | db-migration | P1 | 130 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261125030000_f23_food_replacement_requests.sql` | db-migration | P1 | 523 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261125030100_f23_timeline_replacement_events.sql` | db-migration | P1 | 69 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261125030200_f23_notifications.sql` | db-migration | P1 | 263 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261125030300_f23_measurements_overdue_restriction.sql` | db-migration | P1 | 20 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261125030400_f23_review_fixes.sql` | db-migration | P1 | 322 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261203000000_f24_client_leaderboard.sql` | db-migration | P1 | 828 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261203000100_f24_client_goal_types.sql` | db-migration | P1 | 145 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261203000200_f24_full_ranking.sql` | db-migration | P1 | 152 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261203000300_f24_goal_read_no_answer_tables.sql` | db-migration | P1 | 33 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261203000400_f24_private_rank_eligible.sql` | db-migration | P1 | 58 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261203000500_f24_dashboard_notice_once.sql` | db-migration | P1 | 45 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261203000600_f24_overdue_gating.sql` | db-migration | P1 | 74 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261215010000_f11_account_deletion.sql` | db-migration | P1 | 2204 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261215010100_f11_account_deletion_fixes.sql` | db-migration | P1 | 183 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261215010200_f11_f24_username_guard_composition.sql` | db-migration | P1 | 122 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261215020000_branding_upload_application_seam.sql` | db-migration | P1 | 114 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261215020100_branding_upload_terminalize.sql` | db-migration | P1 | 56 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261215030000_f15_d1_privacy_erasure.sql` | db-migration | P1 | 615 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261215040000_staff_password_reset_hook_limits.sql` | db-migration | P1 | 141 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261215050000_f9_workspace_package_categories_init.sql` | db-migration | P1 | 49 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261215060000_packages_reporting.sql` | db-migration | P1 | 294 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261215060100_packages_reporting_fx_save_fix.sql` | db-migration | P1 | 62 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261215090000_f11_financial_confirmation_null_guard.sql` | db-migration | P1 | 45 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261216030000_f9_tier_display_names.sql` | db-migration | P1 | 162 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261216030001_f9_tier_display_name_limits_and_po_overrides.sql` | db-migration | P1 | 86 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261217010000_f13_sales_productivity_units.sql` | db-migration | P1 | 144 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261218010000_f9_reporting_po_wo_client_names.sql` | db-migration | P1 | 97 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261223020000_f11_distribution_terminal_role_change.sql` | db-migration | P1 | 160 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261223050000_f22_overdue_plan_restriction.sql` | db-migration | P1 | 521 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261223050100_f22_delivery_notice_hook.sql` | db-migration | P1 | 225 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261223050200_f22_directory_assignment_filter.sql` | db-migration | P1 | 135 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261223050300_f22_nutrition_export_audit_overdue.sql` | db-migration | P1 | 130 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261223050400_f22_directory_username_search.sql` | db-migration | P1 | 129 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261223060000_t057_client_late_trainer_alert.sql` | db-migration | P1 | 369 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261223070000_retention_purge_eligibility.sql` | db-migration | P1 | 67 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261223070001_retention_purge_authz.sql` | db-migration | P1 | 15 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261223090000_f22_directory_new_check_ins.sql` | db-migration | P1 | 144 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261223100000_retention_purge_refund_hold.sql` | db-migration | P1 | 45 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261223100100_retention_purge_apply.sql` | db-migration | P1 | 396 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261223110000_retention_purge_audit_pseudonymization.sql` | db-migration | P1 | 214 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225010000_p7_checkin_followup_transitions.sql` | db-migration | P1 | 245 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225020100_p7_earned_points.sql` | db-migration | P1 | 121 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225030000_p7_payroll_money.sql` | db-migration | P1 | 477 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225080000_p7_retention_purge.sql` | db-migration | P1 | 61 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225100000_p7_own_compensation_read.sql` | db-migration | P1 | 67 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225120000_p7_month_close_and_period_fence.sql` | db-migration | P1 | 152 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225130000_p7_monthly_quality_and_reminders.sql` | db-migration | P1 | 821 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225135000_p7_quality_review_fixes.sql` | db-migration | P1 | 593 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225140000_workforce_strikes.sql` | db-migration | P1 | 385 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225150000_p7_sales_earned_points.sql` | db-migration | P1 | 118 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225190000_p7_channels_audit_exclusion.sql` | db-migration | P1 | 18 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225200000_p7_workforce_report.sql` | db-migration | P1 | 236 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225210000_p7_checkin_delay_penalty.sql` | db-migration | P1 | 213 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261225220000_p7_sales_monthly_projection.sql` | db-migration | P1 | 91 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226020000_po_reporting_drilldown.sql` | db-migration | P1 | 204 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226030000_po_export_backend.sql` | db-migration | P1 | 354 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226100000_workforce_strike_reason_codes.sql` | db-migration | P1 | 142 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226110000_s72_p7_s1_forward_fixes.sql` | db-migration | P1 | 199 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226120000_p7_checkin_history_forward_fix.sql` | db-migration | P1 | 108 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226130000_p7_payroll_resume_and_currency_fix.sql` | db-migration | P1 | 159 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226140000_p7_quality_access_and_lock_order.sql` | db-migration | P1 | 51 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226160000_p7_sales_funnel_read.sql` | db-migration | P1 | 85 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226170000_p7_sales_refund_reversal.sql` | db-migration | P1 | 308 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226180000_workforce_plan_delay.sql` | db-migration | P1 | 188 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226180100_workforce_plan_delay_reattribution.sql` | db-migration | P1 | 172 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226200000_po_reporting_refunds_counts.sql` | db-migration | P1 | 318 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226201000_f23_subscription_expiry_notices.sql` | db-migration | P1 | 432 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261226202000_f22_client_expiry_notices.sql` | db-migration | P1 | 676 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261227020000_f23_reattached_expiry_min_activation.sql` | db-migration | P1 | 218 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261227020100_p7_strike_correction_history_read.sql` | db-migration | P1 | 52 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261227030000_p7_manual_point_adjustments.sql` | db-migration | P1 | 332 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261227040000_p7_workforce_report_manual_lineage.sql` | db-migration | P1 | 252 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261229000000_p7_revoke_anon_own_compensation.sql` | db-migration | P1 | 6 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261230000000_po_export_review_fixes.sql` | db-migration | P1 | 30 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261230000100_po_reporting_rounding.sql` | db-migration | P1 | 195 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261230000200_po_reporting_page_size.sql` | db-migration | P1 | 127 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261230010000_p7_quality_net_points.sql` | db-migration | P1 | 346 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261230120000_p7_quality_finalized_month_fence.sql` | db-migration | P1 | 230 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261230130000_export_guards_and_reporting_source_cleanup.sql` | db-migration | P1 | 216 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261230140000_p7_sales_funnel_event_facts.sql` | db-migration | P1 | 194 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261230160000_po_export_retrieval_failure_audit.sql` | db-migration | P1 | 27 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261230170000_p7_sales_refund_reversal_category.sql` | db-migration | P1 | 283 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261230190000_expiry_notice_retention.sql` | db-migration | P1 | 51 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261230210000_po_export_retrieval_failure_server_only.sql` | db-migration | P1 | 30 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261230220000_p7_workforce_report_ordered_aggregates.sql` | db-migration | P1 | 285 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261231000000_p7_followup_disputes.sql` | db-migration | P1 | 427 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261231010000_p7_drop_legacy_sales_monthly_alias.sql` | db-migration | P1 | 2 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261231020000_p7_workforce_report_dispute_entry.sql` | db-migration | P1 | 303 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261231030000_retention_purge_po_identity.sql` | db-migration | P1 | 45 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261231040000_staff_display_name_required.sql` | db-migration | P1 | 40 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20261231050000_staff_display_names_batch.sql` | db-migration | P1 | 25 | static-pass | static pass B (final-state scan) |
| `supabase/migrations/20270101000000_packages_reporting_fx_resolver.sql` | db-migration | P1 | 41 | static-pass | static pass B (final-state scan) |
| `tests/contract/refund-operation.contract.test.ts` | test | P2 | 96 | todo | |
| `tests/contracts/f19-plan-copy.test.ts` | test | P2 | 251 | todo | |
| `tests/contracts/f19-plan-core-client.test.ts` | test | P2 | 78 | todo | |
| `tests/contracts/nutrition-export-contract.test.ts` | test | P2 | 1224 | todo | |
| `tests/contracts/nutrition-publish.test.ts` | test | P2 | 631 | todo | |
| `tests/contracts/nutrition-selection.test.ts` | test | P2 | 742 | todo | |
| `tests/e2e/a11y.spec.ts` | test | P2 | 47 | todo | |
| `tests/e2e/auth.spec.ts` | test | P2 | 514 | todo | |
| `tests/e2e/branding-banner-loaded.spec.ts` | test | P2 | 743 | todo | |
| `tests/e2e/branding-editor.spec.ts` | test | P2 | 202 | todo | |
| `tests/e2e/branding-preview-nojs.spec.ts` | test | P2 | 13 | todo | |
| `tests/e2e/branding-production-ui.spec.ts` | test | P2 | 472 | todo | |
| `tests/e2e/branding-registration.spec.ts` | test | P2 | 442 | todo | |
| `tests/e2e/branding-upload-hardening.spec.ts` | test | P2 | 132 | todo | |
| `tests/e2e/branding-upload-visual.spec.ts` | test | P2 | 110 | todo | |
| `tests/e2e/catalog-ui.spec.ts` | test | P2 | 315 | todo | |
| `tests/e2e/client-accounts-a11y.spec.ts` | test | P2 | 182 | todo | |
| `tests/e2e/client-accounts-storage.spec.ts` | test | P2 | 162 | todo | |
| `tests/e2e/client-accounts.spec.ts` | test | P2 | 1529 | todo | |
| `tests/e2e/client-notes.spec.ts` | test | P2 | 430 | todo | |
| `tests/e2e/client-portal-screenshots.spec.ts` | test | P2 | 453 | todo | |
| `tests/e2e/client-signup-username-screenshots.spec.ts` | test | P2 | 163 | todo | |
| `tests/e2e/client-signup.spec.ts` | test | P2 | 593 | todo | |
| `tests/e2e/client-welcome.spec.ts` | test | P2 | 109 | todo | |
| `tests/e2e/components.spec.ts` | test | P2 | 245 | todo | |
| `tests/e2e/disposable-stack.ts` | test | P2 | 22 | todo | |
| `tests/e2e/egyptian-mobile.ts` | test | P2 | 16 | todo | |
| `tests/e2e/exercise-authoring-t040.spec.ts` | test | P2 | 473 | todo | |
| `tests/e2e/exercise-library-production.spec.ts` | test | P2 | 470 | todo | |
| `tests/e2e/f17-design-gate.spec.ts` | test | P2 | 156 | todo | |
| `tests/e2e/f17-ui-matrix.spec.ts` | test | P2 | 230 | todo | |
| `tests/e2e/f18-t025-ui-matrix.spec.ts` | test | P2 | 267 | todo | |
| `tests/e2e/f19-subscription-expired.spec.ts` | test | P2 | 165 | todo | |
| `tests/e2e/forms-authorized-route.spec.ts` | test | P2 | 1300 | todo | |
| `tests/e2e/forms-builder-s14.spec.ts` | test | P2 | 325 | todo | |
| `tests/e2e/forms-client.spec.ts` | test | P2 | 179 | todo | |
| `tests/e2e/forms-default-starter-s18.spec.ts` | test | P2 | 89 | todo | |
| `tests/e2e/forms-production-route.spec.ts` | test | P2 | 330 | todo | |
| `tests/e2e/forms-staff.spec.ts` | test | P2 | 367 | todo | |
| `tests/e2e/glass.spec.ts` | test | P2 | 223 | todo | |
| `tests/e2e/health.spec.ts` | test | P2 | 36 | todo | |
| `tests/e2e/leaderboard-opt-out.spec.ts` | test | P2 | 149 | todo | |
| `tests/e2e/leaderboard-screenshots.spec.ts` | test | P2 | 481 | todo | |
| `tests/e2e/leaderboard-session.ts` | test | P2 | 60 | todo | |
| `tests/e2e/monthly-quality.spec.ts` | test | P2 | 210 | todo | |
| `tests/e2e/packages.spec.ts` | test | P2 | 475 | todo | |
| `tests/e2e/print.spec.ts` | test | P2 | 55 | todo | |
| `tests/e2e/progress-coaching-screenshots.spec.ts` | test | P2 | 547 | todo | |
| `tests/e2e/q16-sidebar-verify.spec.ts` | test | P2 | 153 | todo | |
| `tests/e2e/registration-approval-a11y.spec.ts` | test | P2 | 220 | todo | |
| `tests/e2e/registration-approval-fixture.ts` | test | P2 | 50 | todo | |
| `tests/e2e/registration-approval.spec.ts` | test | P2 | 326 | todo | |
| `tests/e2e/registration-hero-evidence.ts` | test | P2 | 1084 | todo | |
| `tests/e2e/registration-hero-glisse-screenshots.spec.ts` | test | P2 | 185 | todo | |
| `tests/e2e/registration-hero-glisse.spec.ts` | test | P2 | 443 | todo | |
| `tests/e2e/registration-issue-actor.ts` | test | P2 | 10 | todo | |
| `tests/e2e/registration-links.spec.ts` | test | P2 | 759 | todo | |
| `tests/e2e/reports.spec.ts` | test | P2 | 325 | todo | |
| `tests/e2e/s14-consent-showcase.spec.ts` | test | P2 | 206 | todo | |
| `tests/e2e/s14-onboarding-journey.spec.ts` | test | P2 | 31 | todo | |
| `tests/e2e/sales-monthly-total.spec.ts` | test | P2 | 254 | todo | |
| `tests/e2e/server-log-capture-state.ts` | test | P2 | 27 | todo | |
| `tests/e2e/server-log-capture.ts` | test | P2 | 24 | todo | |
| `tests/e2e/server-log-global-teardown.ts` | test | P2 | 70 | todo | |
| `tests/e2e/server-log-privacy.ts` | test | P2 | 41 | todo | |
| `tests/e2e/shell-fallback-matrix.spec.ts` | test | P2 | 185 | todo | |
| `tests/e2e/shell-q16.spec.ts` | test | P2 | 221 | todo | |
| `tests/e2e/shell.spec.ts` | test | P2 | 380 | todo | |
| `tests/e2e/start-server-capture.mjs` | test | P2 | 116 | todo | |
| `tests/e2e/storage-readiness.ts` | test | P2 | 20 | todo | |
| `tests/e2e/t055-browser-evidence.md` | docs-spec | read-for-context | 48 | todo | |
| `tests/e2e/theme-locale.spec.ts` | test | P2 | 124 | todo | |
| `tests/e2e/tooltip-geometry.ts` | test | P2 | 32 | todo | |
| `tests/e2e/workforce-checkins.spec.ts` | test | P2 | 620 | todo | |
| `tests/e2e/workforce-quality-staff-names.spec.ts` | test | P2 | 187 | todo | |
| `tests/e2e/workforce-sales-funnel.spec.ts` | test | P2 | 206 | todo | |
| `tests/e2e/workforce-strikes-staff-names.spec.ts` | test | P2 | 160 | todo | |
| `tests/e2e/workspace-creation.spec.ts` | test | P2 | 425 | todo | |
| `tests/fixtures/approved-f16-copy.json` | test | P2 | 977 | todo | |
| `tests/fixtures/catalog-role-parity.sql.json` | test | P2 | 130 | todo | |
| `tests/fixtures/catalog-snapshots/exercise-v2-planner-entry.json` | test | P2 | 26 | todo | |
| `tests/fixtures/catalog-snapshots/exercise-with-secondary-muscles.json` | test | P2 | 22 | todo | |
| `tests/fixtures/catalog-snapshots/food-cooked.json` | test | P2 | 25 | todo | |
| `tests/fixtures/catalog-snapshots/food-raw.json` | test | P2 | 25 | todo | |
| `tests/fixtures/client-accounts-auth-schema.json` | test | P2 | 364 | todo | |
| `tests/fixtures/dpapi-fake-job.mjs` | test | P2 | 30 | todo | |
| `tests/fixtures/f11-attestation-vectors.json` | test | P2 | 95 | todo | |
| `tests/fixtures/f17/export-headings.approved.txt` | test | P2 | 20 | todo | |
| `tests/fixtures/f17/workout-copy-prompt-route-golden-ar.txt` | test | P2 | 38 | todo | |
| `tests/fixtures/f17/workout-copy-prompt-route-golden-en.txt` | test | P2 | 38 | todo | |
| `tests/fixtures/f17/workout-excel-golden-ar.json` | test | P2 | 132 | todo | |
| `tests/fixtures/f17/workout-excel-golden-en.json` | test | P2 | 132 | todo | |
| `tests/fixtures/f17/workout-print-route-golden-ar.json` | test | P2 | 73 | todo | |
| `tests/fixtures/f17/workout-print-route-golden-en.json` | test | P2 | 73 | todo | |
| `tests/fixtures/f17/workout-prompt-golden-ar.txt` | test | P2 | 48 | todo | |
| `tests/fixtures/f17/workout-prompt-golden-en.txt` | test | P2 | 48 | todo | |
| `tests/fixtures/forms/approved-f15-copy.json` | test | P2 | 1502 | todo | |
| `tests/fixtures/forms/approved-terms-copy.json` | test | P2 | 3 | todo | |
| `tests/fixtures/forms/body-fat-derivative-manifest.json` | test | P2 | 494 | todo | |
| `tests/fixtures/forms/mandatory-intake-copy.test-fixture.json` | test | P2 | 12 | todo | |
| `tests/fixtures/forms/s14-po-decision-cases.json` | test | P2 | 59 | todo | |
| `tests/fixtures/forms/s14-privacy-cases.json` | test | P2 | 9 | todo | |
| `tests/fixtures/password-policy-vectors.json` | test | P2 | 277 | todo | |
| `tests/fixtures/registration-hero-bright-artwork.png` | binary | excluded-binary | 3 | excluded | |
| `tests/fixtures/registration-links-clock.ts` | test | P2 | 18 | todo | |
| `tests/fixtures/supabase-status-fake.json` | test | P2 | 11 | todo | |
| `tests/golden/nutrition-export-ar-en.test.ts` | test | P2 | 946 | todo | |
| `tests/golden/nutrition-macros.ts` | test | P2 | 574 | todo | |
| `tests/helpers/staff-display-name.ts` | test | P2 | 4 | todo | |
| `tests/integration/000-tenancy-governance-amendments.test.ts` | test | P2 | 912 | todo | |
| `tests/integration/audit.test.ts` | test | P2 | 457 | todo | |
| `tests/integration/auth-recovery.test.ts` | test | P2 | 1657 | todo | |
| `tests/integration/auth-signup-policy.test.ts` | test | P2 | 29 | todo | |
| `tests/integration/branding-audit.test.ts` | test | P2 | 133 | todo | |
| `tests/integration/branding-banner-fixture.ts` | test | P2 | 303 | todo | |
| `tests/integration/branding-banner-pipeline.test.ts` | test | P2 | 27 | todo | |
| `tests/integration/branding-credentials.test.ts` | test | P2 | 154 | todo | |
| `tests/integration/branding-current-read.test.ts` | test | P2 | 63 | todo | |
| `tests/integration/branding-dashboard-fixture.ts` | test | P2 | 82 | todo | |
| `tests/integration/branding-draft-publish-contract.test.ts` | test | P2 | 245 | todo | |
| `tests/integration/branding-draft-read.test.ts` | test | P2 | 156 | todo | |
| `tests/integration/branding-function-privileges.test.ts` | test | P2 | 447 | todo | |
| `tests/integration/branding-owner-gc.test.ts` | test | P2 | 664 | todo | |
| `tests/integration/branding-proxy-resolution.test.ts` | test | P2 | 391 | todo | |
| `tests/integration/branding-publish.test.ts` | test | P2 | 370 | todo | |
| `tests/integration/branding-render-handle.test.ts` | test | P2 | 86 | todo | |
| `tests/integration/branding-security-fixture.ts` | test | P2 | 71 | todo | |
| `tests/integration/branding-security-verification.md` | docs-spec | read-for-context | 106 | todo | |
| `tests/integration/branding-storage-context.test.ts` | test | P2 | 450 | todo | |
| `tests/integration/branding-storage-policy.test.ts` | test | P2 | 112 | todo | |
| `tests/integration/branding-storage-verification.md` | docs-spec | read-for-context | 208 | todo | |
| `tests/integration/branding-upload-recovery.test.ts` | test | P2 | 205 | todo | |
| `tests/integration/branding-upload-seam.test.ts` | test | P2 | 354 | todo | |
| `tests/integration/branding-upload-terminalize.test.ts` | test | P2 | 154 | todo | |
| `tests/integration/branding-validator.test.ts` | test | P2 | 347 | todo | |
| `tests/integration/catalog-alternatives.test.ts` | test | P2 | 135 | todo | |
| `tests/integration/catalog-cutover-guard.test.ts` | test | P2 | 211 | todo | |
| `tests/integration/catalog-exercise-alternatives.test.ts` | test | P2 | 176 | todo | |
| `tests/integration/catalog-exercise-audit.test.ts` | test | P2 | 73 | todo | |
| `tests/integration/catalog-exercise-detail.test.ts` | test | P2 | 327 | todo | |
| `tests/integration/catalog-exercise-effective-resolution.test.ts` | test | P2 | 265 | todo | |
| `tests/integration/catalog-exercise-lifecycle.test.ts` | test | P2 | 200 | todo | |
| `tests/integration/catalog-exercise-operations.test.ts` | test | P2 | 198 | todo | |
| `tests/integration/catalog-exercise-override-write.test.ts` | test | P2 | 530 | todo | |
| `tests/integration/catalog-exercise-overrides.test.ts` | test | P2 | 138 | todo | |
| `tests/integration/catalog-exercise-t037-contract.test.ts` | test | P2 | 1432 | todo | |
| `tests/integration/catalog-exercise-t051.test.ts` | test | P2 | 289 | todo | |
| `tests/integration/catalog-exercise-t075.test.ts` | test | P2 | 372 | todo | |
| `tests/integration/catalog-exercise-version-storage.test.ts` | test | P2 | 281 | todo | |
| `tests/integration/catalog-exercise-video-t050.test.ts` | test | P2 | 607 | todo | |
| `tests/integration/catalog-food-duplicates.test.ts` | test | P2 | 328 | todo | |
| `tests/integration/catalog-food-lifecycle.test.ts` | test | P2 | 219 | todo | |
| `tests/integration/catalog-food-limits.test.ts` | test | P2 | 198 | todo | |
| `tests/integration/catalog-food-operations.test.ts` | test | P2 | 565 | todo | |
| `tests/integration/catalog-foods.test.ts` | test | P2 | 175 | todo | |
| `tests/integration/catalog-global-reads.test.ts` | test | P2 | 178 | todo | |
| `tests/integration/catalog-identities.test.ts` | test | P2 | 292 | todo | |
| `tests/integration/catalog-mutations.test.ts` | test | P2 | 1419 | todo | |
| `tests/integration/catalog-operation-keys.test.ts` | test | P2 | 173 | todo | |
| `tests/integration/catalog-privileges.test.ts` | test | P2 | 133 | todo | |
| `tests/integration/catalog-projections.test.ts` | test | P2 | 237 | todo | |
| `tests/integration/catalog-rls.test.ts` | test | P2 | 84 | todo | |
| `tests/integration/catalog-schema.test.ts` | test | P2 | 81 | todo | |
| `tests/integration/catalog-search.test.ts` | test | P2 | 170 | todo | |
| `tests/integration/catalog-server.test.ts` | test | P2 | 648 | todo | |
| `tests/integration/catalog-variation-operations.test.ts` | test | P2 | 236 | todo | |
| `tests/integration/catalog-video-resolution.test.ts` | test | P2 | 19 | todo | |
| `tests/integration/catalog-workspace-exercise-lifecycle.test.ts` | test | P2 | 220 | todo | |
| `tests/integration/catalog-workspace-exercise-operations.test.ts` | test | P2 | 178 | todo | |
| `tests/integration/catalog-workspace-library.test.ts` | test | P2 | 327 | todo | |
| `tests/integration/catalog-workspace.test.ts` | test | P2 | 335 | todo | |
| `tests/integration/client-accounts-admission-fixture.ts` | test | P2 | 83 | todo | |
| `tests/integration/client-accounts-admission.test.ts` | test | P2 | 600 | todo | |
| `tests/integration/client-accounts-audit.test.ts` | test | P2 | 164 | todo | |
| `tests/integration/client-accounts-auth.test.ts` | test | P2 | 266 | todo | |
| `tests/integration/client-accounts-catalog.test.ts` | test | P2 | 425 | todo | |
| `tests/integration/client-accounts-deletion.test.ts` | test | P2 | 1772 | todo | |
| `tests/integration/client-accounts-fixture.ts` | test | P2 | 612 | todo | |
| `tests/integration/client-accounts-integrity.test.ts` | test | P2 | 778 | todo | |
| `tests/integration/client-accounts-provision.mjs` | test | P2 | 155 | todo | |
| `tests/integration/client-accounts-purge-schedule.test.ts` | test | P2 | 180 | todo | |
| `tests/integration/client-accounts-recovery.test.ts` | test | P2 | 516 | todo | |
| `tests/integration/client-accounts-schema.test.ts` | test | P2 | 291 | todo | |
| `tests/integration/client-accounts-signup.test.ts` | test | P2 | 1040 | todo | |
| `tests/integration/client-accounts-timing.test.ts` | test | P2 | 13 | todo | |
| `tests/integration/client-accounts-verification.md` | docs-spec | read-for-context | 5976 | todo | |
| `tests/integration/client-code.test.ts` | test | P2 | 311 | todo | |
| `tests/integration/client-directory-assignment.test.ts` | test | P2 | 639 | todo | |
| `tests/integration/client-directory.test.ts` | test | P2 | 172 | todo | |
| `tests/integration/client-notes-boundaries.test.ts` | test | P2 | 1055 | todo | |
| `tests/integration/client-notes-fixture.ts` | test | P2 | 219 | todo | |
| `tests/integration/client-notes-pagination.test.ts` | test | P2 | 97 | todo | |
| `tests/integration/client-notes-persistence.test.ts` | test | P2 | 423 | todo | |
| `tests/integration/client-nutrition-plan.test.ts` | test | P2 | 304 | todo | |
| `tests/integration/client-portal-access.test.ts` | test | P2 | 207 | todo | |
| `tests/integration/client-portal-db-mutation.test.ts` | test | P2 | 344 | todo | |
| `tests/integration/client-portal-delivery-notices.test.ts` | test | P2 | 285 | todo | |
| `tests/integration/client-portal-export-audit-overdue.test.ts` | test | P2 | 155 | todo | |
| `tests/integration/client-portal-fixture.ts` | test | P2 | 202 | todo | |
| `tests/integration/client-portal-isolation.test.ts` | test | P2 | 159 | todo | |
| `tests/integration/client-portal-notices.test.ts` | test | P2 | 269 | todo | |
| `tests/integration/client-portal-overdue.test.ts` | test | P2 | 187 | todo | |
| `tests/integration/client-portal-refund-scope.test.ts` | test | P2 | 141 | todo | |
| `tests/integration/client-signup-transaction.test.ts` | test | P2 | 457 | todo | |
| `tests/integration/client-subscription-expiry-notices.test.ts` | test | P2 | 468 | todo | |
| `tests/integration/client-trainer-assignment.test.ts` | test | P2 | 689 | todo | |
| `tests/integration/client-trainer-distribution.test.ts` | test | P2 | 719 | todo | |
| `tests/integration/client-workout-db-mutation.test.ts` | test | P2 | 387 | todo | |
| `tests/integration/client-workout-export.test.ts` | test | P2 | 247 | todo | |
| `tests/integration/client-workout-fixture.ts` | test | P2 | 275 | todo | |
| `tests/integration/client-workout-projection.test.ts` | test | P2 | 452 | todo | |
| `tests/integration/client-workout-wall-mutation.test.ts` | test | P2 | 436 | todo | |
| `tests/integration/entitlement-projection.test.ts` | test | P2 | 115 | todo | |
| `tests/integration/evidence/f12-u9/registration-payment-correction-en-light-desktop1440.png` | binary | excluded-binary | 86 | excluded | |
| `tests/integration/evidence/f12-u9/registration-review-en-light-desktop1440.png` | binary | excluded-binary | 167 | excluded | |
| `tests/integration/evidence/f12-u9/registration-status-ar-dark-desktop1440.png` | binary | excluded-binary | 25 | excluded | |
| `tests/integration/evidence/f12-u9/registration-status-ar-dark-mobile390.png` | binary | excluded-binary | 22 | excluded | |
| `tests/integration/evidence/f12-u9/registration-status-ar-dark-tablet768x1024.png` | binary | excluded-binary | 16 | excluded | |
| `tests/integration/evidence/f12-u9/registration-status-ar-light-desktop1440.png` | binary | excluded-binary | 24 | excluded | |
| `tests/integration/evidence/f12-u9/registration-status-ar-light-mobile390.png` | binary | excluded-binary | 26 | excluded | |
| `tests/integration/evidence/f12-u9/registration-status-ar-light-tablet768x1024.png` | binary | excluded-binary | 15 | excluded | |
| `tests/integration/evidence/f12-u9/registration-status-en-dark-desktop1440.png` | binary | excluded-binary | 27 | excluded | |
| `tests/integration/evidence/f12-u9/registration-status-en-dark-mobile390.png` | binary | excluded-binary | 214 | excluded | |
| `tests/integration/evidence/f12-u9/registration-status-en-dark-tablet768x1024.png` | binary | excluded-binary | 30 | excluded | |
| `tests/integration/evidence/f12-u9/registration-status-en-light-desktop1440.png` | binary | excluded-binary | 46 | excluded | |
| `tests/integration/evidence/f12-u9/registration-status-en-light-mobile390.png` | binary | excluded-binary | 53 | excluded | |
| `tests/integration/evidence/f12-u9/registration-status-en-light-tablet768x1024.png` | binary | excluded-binary | 34 | excluded | |
| `tests/integration/evidence/f12-u9/workspace-brand-ar-dark.png` | binary | excluded-binary | 115 | excluded | |
| `tests/integration/evidence/f12-u9/workspace-brand-ar-light.png` | binary | excluded-binary | 135 | excluded | |
| `tests/integration/evidence/f12-u9/workspace-brand-en-dark.png` | binary | excluded-binary | 188 | excluded | |
| `tests/integration/evidence/f12-u9/workspace-brand-en-light.png` | binary | excluded-binary | 205 | excluded | |
| `tests/integration/evidence/f14-banner/render-metrics.json` | test | P2 | 1028 | todo | |
| `tests/integration/evidence/f14-banner/variant-a--ar--dark--desktop-1440x900.png` | binary | excluded-binary | 69 | excluded | |
| `tests/integration/evidence/f14-banner/variant-a--ar--dark--mobile-390x844.png` | binary | excluded-binary | 71 | excluded | |
| `tests/integration/evidence/f14-banner/variant-a--ar--dark--tablet-768x1024.png` | binary | excluded-binary | 94 | excluded | |
| `tests/integration/evidence/f14-banner/variant-a--ar--light--desktop-1440x900.png` | binary | excluded-binary | 61 | excluded | |
| `tests/integration/evidence/f14-banner/variant-a--ar--light--mobile-390x844.png` | binary | excluded-binary | 81 | excluded | |
| `tests/integration/evidence/f14-banner/variant-a--ar--light--tablet-768x1024.png` | binary | excluded-binary | 124 | excluded | |
| `tests/integration/evidence/f14-banner/variant-a--en--dark--desktop-1440x900.png` | binary | excluded-binary | 139 | excluded | |
| `tests/integration/evidence/f14-banner/variant-a--en--dark--mobile-390x844.png` | binary | excluded-binary | 140 | excluded | |
| `tests/integration/evidence/f14-banner/variant-a--en--dark--tablet-768x1024.png` | binary | excluded-binary | 143 | excluded | |
| `tests/integration/evidence/f14-banner/variant-a--en--light--desktop-1440x900.png` | binary | excluded-binary | 161 | excluded | |
| `tests/integration/evidence/f14-banner/variant-a--en--light--mobile-390x844.png` | binary | excluded-binary | 179 | excluded | |
| `tests/integration/evidence/f14-banner/variant-a--en--light--tablet-768x1024.png` | binary | excluded-binary | 188 | excluded | |
| `tests/integration/evidence/f14-banner/variant-b--ar--dark--desktop-1440x900.png` | binary | excluded-binary | 77 | excluded | |
| `tests/integration/evidence/f14-banner/variant-b--ar--dark--mobile-390x844.png` | binary | excluded-binary | 75 | excluded | |
| `tests/integration/evidence/f14-banner/variant-b--ar--dark--tablet-768x1024.png` | binary | excluded-binary | 83 | excluded | |
| `tests/integration/evidence/f14-banner/variant-b--ar--light--desktop-1440x900.png` | binary | excluded-binary | 69 | excluded | |
| `tests/integration/evidence/f14-banner/variant-b--ar--light--mobile-390x844.png` | binary | excluded-binary | 75 | excluded | |
| `tests/integration/evidence/f14-banner/variant-b--ar--light--tablet-768x1024.png` | binary | excluded-binary | 97 | excluded | |
| `tests/integration/evidence/f14-banner/variant-b--en--dark--desktop-1440x900.png` | binary | excluded-binary | 125 | excluded | |
| `tests/integration/evidence/f14-banner/variant-b--en--dark--mobile-390x844.png` | binary | excluded-binary | 163 | excluded | |
| `tests/integration/evidence/f14-banner/variant-b--en--dark--tablet-768x1024.png` | binary | excluded-binary | 153 | excluded | |
| `tests/integration/evidence/f14-banner/variant-b--en--light--desktop-1440x900.png` | binary | excluded-binary | 156 | excluded | |
| `tests/integration/evidence/f14-banner/variant-b--en--light--mobile-390x844.png` | binary | excluded-binary | 205 | excluded | |
| `tests/integration/evidence/f14-banner/variant-b--en--light--tablet-768x1024.png` | binary | excluded-binary | 136 | excluded | |
| `tests/integration/evidence/f14-banner/variant-c--ar--dark--desktop-1440x900.png` | binary | excluded-binary | 79 | excluded | |
| `tests/integration/evidence/f14-banner/variant-c--ar--dark--mobile-390x844.png` | binary | excluded-binary | 65 | excluded | |
| `tests/integration/evidence/f14-banner/variant-c--ar--dark--tablet-768x1024.png` | binary | excluded-binary | 90 | excluded | |
| `tests/integration/evidence/f14-banner/variant-c--ar--light--desktop-1440x900.png` | binary | excluded-binary | 74 | excluded | |
| `tests/integration/evidence/f14-banner/variant-c--ar--light--mobile-390x844--missing-image.png` | binary | excluded-binary | 71 | excluded | |
| `tests/integration/evidence/f14-banner/variant-c--ar--light--mobile-390x844.png` | binary | excluded-binary | 76 | excluded | |
| `tests/integration/evidence/f14-banner/variant-c--ar--light--tablet-768x1024.png` | binary | excluded-binary | 106 | excluded | |
| `tests/integration/evidence/f14-banner/variant-c--en--dark--desktop-1440x900.png` | binary | excluded-binary | 121 | excluded | |
| `tests/integration/evidence/f14-banner/variant-c--en--dark--mobile-390x844.png` | binary | excluded-binary | 165 | excluded | |
| `tests/integration/evidence/f14-banner/variant-c--en--dark--tablet-768x1024.png` | binary | excluded-binary | 144 | excluded | |
| `tests/integration/evidence/f14-banner/variant-c--en--light--desktop-1440x900.png` | binary | excluded-binary | 133 | excluded | |
| `tests/integration/evidence/f14-banner/variant-c--en--light--mobile-390x844.png` | binary | excluded-binary | 186 | excluded | |
| `tests/integration/evidence/f14-banner/variant-c--en--light--tablet-768x1024.png` | binary | excluded-binary | 133 | excluded | |
| `tests/integration/evidence/f14-banner/workspace-brand-override--en--light--desktop-1440x900.png` | binary | excluded-binary | 129 | excluded | |
| `tests/integration/evidence/f14-ui/banner-loaded-ar-dark-desktop-1440.png` | binary | excluded-binary | 64 | excluded | |
| `tests/integration/evidence/f14-ui/banner-loaded-ar-dark-mobile-390.png` | binary | excluded-binary | 140 | excluded | |
| `tests/integration/evidence/f14-ui/banner-loaded-ar-dark-tablet-768.png` | binary | excluded-binary | 49 | excluded | |
| `tests/integration/evidence/f14-ui/banner-loaded-ar-light-desktop-1440.png` | binary | excluded-binary | 59 | excluded | |
| `tests/integration/evidence/f14-ui/banner-loaded-ar-light-mobile-390.png` | binary | excluded-binary | 137 | excluded | |
| `tests/integration/evidence/f14-ui/banner-loaded-ar-light-tablet-768.png` | binary | excluded-binary | 39 | excluded | |
| `tests/integration/evidence/f14-ui/banner-loaded-en-dark-desktop-1440.png` | binary | excluded-binary | 100 | excluded | |
| `tests/integration/evidence/f14-ui/banner-loaded-en-dark-mobile-390.png` | binary | excluded-binary | 74 | excluded | |
| `tests/integration/evidence/f14-ui/banner-loaded-en-dark-tablet-768.png` | binary | excluded-binary | 80 | excluded | |
| `tests/integration/evidence/f14-ui/banner-loaded-en-light-desktop-1440.png` | binary | excluded-binary | 84 | excluded | |
| `tests/integration/evidence/f14-ui/banner-loaded-en-light-mobile-390.png` | binary | excluded-binary | 83 | excluded | |
| `tests/integration/evidence/f14-ui/banner-loaded-en-light-tablet-768.png` | binary | excluded-binary | 82 | excluded | |
| `tests/integration/evidence/f14-ui/editor-ar-dark-desktop-1440.png` | binary | excluded-binary | 188 | excluded | |
| `tests/integration/evidence/f14-ui/editor-ar-dark-mobile-390.png` | binary | excluded-binary | 128 | excluded | |
| `tests/integration/evidence/f14-ui/editor-ar-dark-tablet-768.png` | binary | excluded-binary | 170 | excluded | |
| `tests/integration/evidence/f14-ui/editor-ar-light-desktop-1440.png` | binary | excluded-binary | 176 | excluded | |
| `tests/integration/evidence/f14-ui/editor-ar-light-mobile-390.png` | binary | excluded-binary | 145 | excluded | |
| `tests/integration/evidence/f14-ui/editor-ar-light-tablet-768.png` | binary | excluded-binary | 173 | excluded | |
| `tests/integration/evidence/f14-ui/editor-en-dark-desktop-1440.png` | binary | excluded-binary | 286 | excluded | |
| `tests/integration/evidence/f14-ui/editor-en-dark-mobile-390.png` | binary | excluded-binary | 317 | excluded | |
| `tests/integration/evidence/f14-ui/editor-en-dark-tablet-768.png` | binary | excluded-binary | 326 | excluded | |
| `tests/integration/evidence/f14-ui/editor-en-light-desktop-1440.png` | binary | excluded-binary | 291 | excluded | |
| `tests/integration/evidence/f14-ui/editor-en-light-mobile-390.png` | binary | excluded-binary | 255 | excluded | |
| `tests/integration/evidence/f14-ui/editor-en-light-tablet-768.png` | binary | excluded-binary | 311 | excluded | |
| `tests/integration/evidence/f14-ui/editor-preview-ar-dark-mobile-390.png` | binary | excluded-binary | 48 | excluded | |
| `tests/integration/evidence/f14-ui/editor-preview-ar-light-mobile-390.png` | binary | excluded-binary | 61 | excluded | |
| `tests/integration/evidence/f14-ui/editor-preview-en-dark-mobile-390.png` | binary | excluded-binary | 83 | excluded | |
| `tests/integration/evidence/f14-ui/editor-preview-en-light-mobile-390.png` | binary | excluded-binary | 81 | excluded | |
| `tests/integration/evidence/f14-ui/loaded-banner-geometry.json` | test | P2 | 170 | todo | |
| `tests/integration/evidence/f14-ui/production-editor-ar-dark-desktop-1440.png` | binary | excluded-binary | 81 | excluded | |
| `tests/integration/evidence/f14-ui/production-editor-ar-dark-mobile-390.png` | binary | excluded-binary | 56 | excluded | |
| `tests/integration/evidence/f14-ui/production-editor-ar-dark-tablet-768.png` | binary | excluded-binary | 69 | excluded | |
| `tests/integration/evidence/f14-ui/production-editor-ar-light-desktop-1440.png` | binary | excluded-binary | 94 | excluded | |
| `tests/integration/evidence/f14-ui/production-editor-ar-light-mobile-390.png` | binary | excluded-binary | 64 | excluded | |
| `tests/integration/evidence/f14-ui/production-editor-ar-light-tablet-768.png` | binary | excluded-binary | 96 | excluded | |
| `tests/integration/evidence/f14-ui/production-editor-en-dark-desktop-1440.png` | binary | excluded-binary | 124 | excluded | |
| `tests/integration/evidence/f14-ui/production-editor-en-dark-mobile-390.png` | binary | excluded-binary | 113 | excluded | |
| `tests/integration/evidence/f14-ui/production-editor-en-dark-tablet-768.png` | binary | excluded-binary | 117 | excluded | |
| `tests/integration/evidence/f14-ui/production-editor-en-light-desktop-1440.png` | binary | excluded-binary | 135 | excluded | |
| `tests/integration/evidence/f14-ui/production-editor-en-light-mobile-390.png` | binary | excluded-binary | 114 | excluded | |
| `tests/integration/evidence/f14-ui/production-editor-en-light-tablet-768.png` | binary | excluded-binary | 107 | excluded | |
| `tests/integration/evidence/f14-ui/production-staff-ar-dark-desktop-1440.png` | binary | excluded-binary | 39 | excluded | |
| `tests/integration/evidence/f14-ui/production-staff-ar-dark-mobile-390.png` | binary | excluded-binary | 76 | excluded | |
| `tests/integration/evidence/f14-ui/production-staff-ar-dark-tablet-768.png` | binary | excluded-binary | 37 | excluded | |
| `tests/integration/evidence/f14-ui/production-staff-ar-light-desktop-1440.png` | binary | excluded-binary | 60 | excluded | |
| `tests/integration/evidence/f14-ui/production-staff-ar-light-mobile-390.png` | binary | excluded-binary | 137 | excluded | |
| `tests/integration/evidence/f14-ui/production-staff-ar-light-tablet-768.png` | binary | excluded-binary | 46 | excluded | |
| `tests/integration/evidence/f14-ui/production-staff-en-dark-desktop-1440.png` | binary | excluded-binary | 83 | excluded | |
| `tests/integration/evidence/f14-ui/production-staff-en-dark-mobile-390.png` | binary | excluded-binary | 72 | excluded | |
| `tests/integration/evidence/f14-ui/production-staff-en-dark-tablet-768.png` | binary | excluded-binary | 66 | excluded | |
| `tests/integration/evidence/f14-ui/production-staff-en-light-desktop-1440.png` | binary | excluded-binary | 88 | excluded | |
| `tests/integration/evidence/f14-ui/production-staff-en-light-mobile-390.png` | binary | excluded-binary | 66 | excluded | |
| `tests/integration/evidence/f14-ui/production-staff-en-light-tablet-768.png` | binary | excluded-binary | 68 | excluded | |
| `tests/integration/evidence/f14-ui/registration-ar-dark-desktop-1440.png` | binary | excluded-binary | 49 | excluded | |
| `tests/integration/evidence/f14-ui/registration-ar-dark-mobile-390.png` | binary | excluded-binary | 178 | excluded | |
| `tests/integration/evidence/f14-ui/registration-ar-dark-tablet-768.png` | binary | excluded-binary | 47 | excluded | |
| `tests/integration/evidence/f14-ui/registration-ar-light-desktop-1440.png` | binary | excluded-binary | 63 | excluded | |
| `tests/integration/evidence/f14-ui/registration-ar-light-mobile-390.png` | binary | excluded-binary | 65 | excluded | |
| `tests/integration/evidence/f14-ui/registration-ar-light-tablet-768.png` | binary | excluded-binary | 42 | excluded | |
| `tests/integration/evidence/f14-ui/registration-en-dark-desktop-1440.png` | binary | excluded-binary | 79 | excluded | |
| `tests/integration/evidence/f14-ui/registration-en-dark-mobile-390.png` | binary | excluded-binary | 69 | excluded | |
| `tests/integration/evidence/f14-ui/registration-en-dark-tablet-768.png` | binary | excluded-binary | 56 | excluded | |
| `tests/integration/evidence/f14-ui/registration-en-light-desktop-1440.png` | binary | excluded-binary | 73 | excluded | |
| `tests/integration/evidence/f14-ui/registration-en-light-mobile-390.png` | binary | excluded-binary | 84 | excluded | |
| `tests/integration/evidence/f14-ui/registration-en-light-tablet-768.png` | binary | excluded-binary | 85 | excluded | |
| `tests/integration/evidence/f14-ui/registration-geometry.json` | test | P2 | 122 | todo | |
| `tests/integration/evidence/f14-ui/registration-invalid-en-light-mobile-390.png` | binary | excluded-binary | 48 | excluded | |
| `tests/integration/evidence/f15-builder/builder-ar-dark-1440.png` | binary | excluded-binary | 641 | excluded | |
| `tests/integration/evidence/f15-builder/builder-ar-dark-390.png` | binary | excluded-binary | 231 | excluded | |
| `tests/integration/evidence/f15-builder/builder-ar-dark-768.png` | binary | excluded-binary | 425 | excluded | |
| `tests/integration/evidence/f15-builder/builder-ar-light-1440.png` | binary | excluded-binary | 696 | excluded | |
| `tests/integration/evidence/f15-builder/builder-ar-light-390.png` | binary | excluded-binary | 232 | excluded | |
| `tests/integration/evidence/f15-builder/builder-ar-light-768.png` | binary | excluded-binary | 434 | excluded | |
| `tests/integration/evidence/f15-builder/builder-en-dark-1440.png` | binary | excluded-binary | 719 | excluded | |
| `tests/integration/evidence/f15-builder/builder-en-dark-390.png` | binary | excluded-binary | 367 | excluded | |
| `tests/integration/evidence/f15-builder/builder-en-dark-768.png` | binary | excluded-binary | 578 | excluded | |
| `tests/integration/evidence/f15-builder/builder-en-light-1440.png` | binary | excluded-binary | 711 | excluded | |
| `tests/integration/evidence/f15-builder/builder-en-light-390.png` | binary | excluded-binary | 347 | excluded | |
| `tests/integration/evidence/f15-builder/builder-en-light-768.png` | binary | excluded-binary | 537 | excluded | |
| `tests/integration/evidence/f15-signup/client-signup-ar-dark-desktop1440.png` | binary | excluded-binary | 77 | excluded | |
| `tests/integration/evidence/f15-signup/client-signup-ar-dark-mobile390.png` | binary | excluded-binary | 147 | excluded | |
| `tests/integration/evidence/f15-signup/client-signup-ar-light-desktop1440.png` | binary | excluded-binary | 64 | excluded | |
| `tests/integration/evidence/f15-signup/client-signup-ar-light-mobile390.png` | binary | excluded-binary | 144 | excluded | |
| `tests/integration/evidence/f15-signup/client-signup-en-dark-desktop1440.png` | binary | excluded-binary | 111 | excluded | |
| `tests/integration/evidence/f15-signup/client-signup-en-dark-mobile390.png` | binary | excluded-binary | 129 | excluded | |
| `tests/integration/evidence/f15-signup/client-signup-en-light-desktop1440.png` | binary | excluded-binary | 101 | excluded | |
| `tests/integration/evidence/f15-signup/client-signup-en-light-mobile390.png` | binary | excluded-binary | 94 | excluded | |
| `tests/integration/evidence/f15-ui/s14-ar-dark-desktop.png` | binary | excluded-binary | 279 | excluded | |
| `tests/integration/evidence/f15-ui/s14-ar-dark-mobile.png` | binary | excluded-binary | 279 | excluded | |
| `tests/integration/evidence/f15-ui/s14-ar-dark-tablet.png` | binary | excluded-binary | 275 | excluded | |
| `tests/integration/evidence/f15-ui/s14-ar-light-desktop.png` | binary | excluded-binary | 313 | excluded | |
| `tests/integration/evidence/f15-ui/s14-ar-light-mobile.png` | binary | excluded-binary | 298 | excluded | |
| `tests/integration/evidence/f15-ui/s14-ar-light-tablet.png` | binary | excluded-binary | 303 | excluded | |
| `tests/integration/evidence/f15-ui/s14-en-dark-desktop.png` | binary | excluded-binary | 506 | excluded | |
| `tests/integration/evidence/f15-ui/s14-en-dark-mobile.png` | binary | excluded-binary | 584 | excluded | |
| `tests/integration/evidence/f15-ui/s14-en-dark-tablet.png` | binary | excluded-binary | 589 | excluded | |
| `tests/integration/evidence/f15-ui/s14-en-light-desktop.png` | binary | excluded-binary | 563 | excluded | |
| `tests/integration/evidence/f15-ui/s14-en-light-mobile.png` | binary | excluded-binary | 591 | excluded | |
| `tests/integration/evidence/f15-ui/s14-en-light-tablet.png` | binary | excluded-binary | 566 | excluded | |
| `tests/integration/evidence/f15-ui/s14-keyboard-terms-focus.png` | binary | excluded-binary | 595 | excluded | |
| `tests/integration/evidence/f15-ui/s14-reduced-motion-en.png` | binary | excluded-binary | 566 | excluded | |
| `tests/integration/evidence/f15-ui/welcome-ar-dark-desktop.png` | binary | excluded-binary | 17 | excluded | |
| `tests/integration/evidence/f15-ui/welcome-ar-dark-mobile.png` | binary | excluded-binary | 12 | excluded | |
| `tests/integration/evidence/f15-ui/welcome-ar-dark-tablet.png` | binary | excluded-binary | 15 | excluded | |
| `tests/integration/evidence/f15-ui/welcome-ar-light-desktop.png` | binary | excluded-binary | 22 | excluded | |
| `tests/integration/evidence/f15-ui/welcome-ar-light-mobile.png` | binary | excluded-binary | 15 | excluded | |
| `tests/integration/evidence/f15-ui/welcome-ar-light-tablet.png` | binary | excluded-binary | 32 | excluded | |
| `tests/integration/evidence/f15-ui/welcome-en-dark-desktop.png` | binary | excluded-binary | 28 | excluded | |
| `tests/integration/evidence/f15-ui/welcome-en-dark-mobile.png` | binary | excluded-binary | 39 | excluded | |
| `tests/integration/evidence/f15-ui/welcome-en-dark-tablet.png` | binary | excluded-binary | 24 | excluded | |
| `tests/integration/evidence/f15-ui/welcome-en-light-desktop.png` | binary | excluded-binary | 25 | excluded | |
| `tests/integration/evidence/f15-ui/welcome-en-light-mobile.png` | binary | excluded-binary | 29 | excluded | |
| `tests/integration/evidence/f15-ui/welcome-en-light-tablet.png` | binary | excluded-binary | 29 | excluded | |
| `tests/integration/f13-cross-feature-contract.test.ts` | test | P2 | 167 | todo | |
| `tests/integration/f13-overdue-access.test.ts` | test | P2 | 478 | todo | |
| `tests/integration/f13-stack-readiness.test.ts` | test | P2 | 39 | todo | |
| `tests/integration/f14-banner/capture.mjs` | test | P2 | 389 | todo | |
| `tests/integration/f14-banner/no-env-preload.cjs` | test | P2 | 52 | todo | |
| `tests/integration/f15-scheduler-activation.test.ts` | test | P2 | 679 | todo | |
| `tests/integration/f17-add-exercise-rpc.test.ts` | test | P2 | 571 | todo | |
| `tests/integration/f17-plan-content.test.ts` | test | P2 | 234 | todo | |
| `tests/integration/f17-plan-create.test.ts` | test | P2 | 235 | todo | |
| `tests/integration/f17-plan-draft-write.test.ts` | test | P2 | 169 | todo | |
| `tests/integration/f17-plan-performance.test.ts` | test | P2 | 171 | todo | |
| `tests/integration/f17-plan-publish-fixture.ts` | test | P2 | 88 | todo | |
| `tests/integration/f17-plan-publish.test.ts` | test | P2 | 142 | todo | |
| `tests/integration/f19-plan-activation.test.ts` | test | P2 | 831 | todo | |
| `tests/integration/f19-plan-copy.test.ts` | test | P2 | 1262 | todo | |
| `tests/integration/f19-plan-core-schema.test.ts` | test | P2 | 317 | todo | |
| `tests/integration/f19-plan-delivery.test.ts` | test | P2 | 363 | todo | |
| `tests/integration/f19-plan-expiry.test.ts` | test | P2 | 124 | todo | |
| `tests/integration/f19-plan-override.test.ts` | test | P2 | 698 | todo | |
| `tests/integration/f19-plan-renewal.test.ts` | test | P2 | 235 | todo | |
| `tests/integration/f19-trainer-deletion.test.ts` | test | P2 | 362 | todo | |
| `tests/integration/forms-alert-channels.test.ts` | test | P2 | 284 | todo | |
| `tests/integration/forms-alert-fixture-cleanup.ts` | test | P2 | 28 | todo | |
| `tests/integration/forms-alert-inbox.test.ts` | test | P2 | 549 | todo | |
| `tests/integration/forms-alert-mutations.test.ts` | test | P2 | 805 | todo | |
| `tests/integration/forms-alert-scheduler.test.ts` | test | P2 | 80 | todo | |
| `tests/integration/forms-alerts.test.ts` | test | P2 | 1189 | todo | |
| `tests/integration/forms-assignment-mutations.test.ts` | test | P2 | 841 | todo | |
| `tests/integration/forms-audit-compatibility.test.ts` | test | P2 | 63 | todo | |
| `tests/integration/forms-builder-mutations.test.ts` | test | P2 | 244 | todo | |
| `tests/integration/forms-builder-persistence.test.ts` | test | P2 | 1212 | todo | |
| `tests/integration/forms-cohort-assignment.test.ts` | test | P2 | 874 | todo | |
| `tests/integration/forms-correction-context.test.ts` | test | P2 | 58 | todo | |
| `tests/integration/forms-d1-erasure.test.ts` | test | P2 | 675 | todo | |
| `tests/integration/forms-default-onboarding.test.ts` | test | P2 | 746 | todo | |
| `tests/integration/forms-draft-concurrency.test.ts` | test | P2 | 99 | todo | |
| `tests/integration/forms-policy-fixtures.test.ts` | test | P2 | 68 | todo | |
| `tests/integration/forms-policy-fixtures.ts` | test | P2 | 401 | todo | |
| `tests/integration/forms-purge.test.ts` | test | P2 | 330 | todo | |
| `tests/integration/forms-r3-assignment-consumer.test.ts` | test | P2 | 603 | todo | |
| `tests/integration/forms-r3-assignment-invariants.test.ts` | test | P2 | 123 | todo | |
| `tests/integration/forms-r3-assignment-races.test.ts` | test | P2 | 324 | todo | |
| `tests/integration/forms-r3-client-route.test.ts` | test | P2 | 182 | todo | |
| `tests/integration/forms-r3-core.test.ts` | test | P2 | 146 | todo | |
| `tests/integration/forms-r3-correction-matrix.test.ts` | test | P2 | 390 | todo | |
| `tests/integration/forms-r3-corrections.test.ts` | test | P2 | 742 | todo | |
| `tests/integration/forms-r3-drafts.test.ts` | test | P2 | 488 | todo | |
| `tests/integration/forms-r3-purge.test.ts` | test | P2 | 315 | todo | |
| `tests/integration/forms-r3-reader.test.ts` | test | P2 | 300 | todo | |
| `tests/integration/forms-r3-submissions.test.ts` | test | P2 | 441 | todo | |
| `tests/integration/forms-recurring-assignment.test.ts` | test | P2 | 186 | todo | |
| `tests/integration/forms-renewal-assignment.test.ts` | test | P2 | 293 | todo | |
| `tests/integration/forms-s14-persistence.test.ts` | test | P2 | 236 | todo | |
| `tests/integration/forms-s14-privacy.test.ts` | test | P2 | 458 | todo | |
| `tests/integration/forms-telegram-links.test.ts` | test | P2 | 127 | todo | |
| `tests/integration/forms-verification.md` | docs-spec | read-for-context | 57 | todo | |
| `tests/integration/freeze-lifecycle.test.ts` | test | P2 | 776 | todo | |
| `tests/integration/function-drift-guard.test.ts` | test | P2 | 72 | todo | |
| `tests/integration/function-drift-guard.ts` | test | P2 | 331 | todo | |
| `tests/integration/governance.test.ts` | test | P2 | 452 | todo | |
| `tests/integration/harness.ts` | test | P2 | 163 | todo | |
| `tests/integration/isolation.test.ts` | test | P2 | 185 | todo | |
| `tests/integration/jobs.test.ts` | test | P2 | 514 | todo | |
| `tests/integration/leaderboard-dashboard-notice.test.ts` | test | P2 | 121 | todo | |
| `tests/integration/leaderboard-fixture.ts` | test | P2 | 179 | todo | |
| `tests/integration/leaderboard-full-ranking.test.ts` | test | P2 | 318 | todo | |
| `tests/integration/leaderboard-generation.test.ts` | test | P2 | 259 | todo | |
| `tests/integration/leaderboard-goal-types.test.ts` | test | P2 | 231 | todo | |
| `tests/integration/leaderboard-opt-out.test.ts` | test | P2 | 141 | todo | |
| `tests/integration/leaderboard-overdue.test.ts` | test | P2 | 175 | todo | |
| `tests/integration/leaderboard-privacy.test.ts` | test | P2 | 230 | todo | |
| `tests/integration/leaderboard-publication.test.ts` | test | P2 | 305 | todo | |
| `tests/integration/leaderboard-rls.test.ts` | test | P2 | 167 | todo | |
| `tests/integration/leaderboard-spec023-contract.test.ts` | test | P2 | 188 | todo | |
| `tests/integration/leaderboard-username.test.ts` | test | P2 | 226 | todo | |
| `tests/integration/leaderboard-workspace-isolation.test.ts` | test | P2 | 130 | todo | |
| `tests/integration/local-docker.ts` | test | P2 | 8 | todo | |
| `tests/integration/matrix-parity.test.ts` | test | P2 | 673 | todo | |
| `tests/integration/nutrition-assign.test.ts` | test | P2 | 436 | todo | |
| `tests/integration/nutrition-audit.test.ts` | test | P2 | 151 | todo | |
| `tests/integration/nutrition-benchmark.test.ts` | test | P2 | 333 | todo | |
| `tests/integration/nutrition-carry-forward.test.ts` | test | P2 | 426 | todo | |
| `tests/integration/nutrition-concurrency.test.ts` | test | P2 | 475 | todo | |
| `tests/integration/nutrition-content.test.ts` | test | P2 | 260 | todo | |
| `tests/integration/nutrition-contributors.test.ts` | test | P2 | 305 | todo | |
| `tests/integration/nutrition-export.test.ts` | test | P2 | 1071 | todo | |
| `tests/integration/nutrition-make-global.test.ts` | test | P2 | 170 | todo | |
| `tests/integration/nutrition-multi-plan.test.ts` | test | P2 | 148 | todo | |
| `tests/integration/nutrition-parity.test.ts` | test | P2 | 446 | todo | |
| `tests/integration/nutrition-publish.test.ts` | test | P2 | 613 | todo | |
| `tests/integration/nutrition-release-gate.test.ts` | test | P2 | 164 | todo | |
| `tests/integration/nutrition-security-matrix.test.ts` | test | P2 | 1294 | todo | |
| `tests/integration/nutrition-selection.test.ts` | test | P2 | 783 | todo | |
| `tests/integration/nutrition-snapshots.test.ts` | test | P2 | 289 | todo | |
| `tests/integration/nutrition-template-rpcs.test.ts` | test | P2 | 352 | todo | |
| `tests/integration/nutrition-templates.test.ts` | test | P2 | 137 | todo | |
| `tests/integration/nutrition-versioning.test.ts` | test | P2 | 156 | todo | |
| `tests/integration/p7-manual-point-adjustment.test.ts` | test | P2 | 476 | todo | |
| `tests/integration/p7-monthly-quality.test.ts` | test | P2 | 1084 | todo | |
| `tests/integration/p7-quality-review-fixes.test.ts` | test | P2 | 861 | todo | |
| `tests/integration/p7-sales-monthly-total.test.ts` | test | P2 | 292 | todo | |
| `tests/integration/p7-workforce-month-close.test.ts` | test | P2 | 477 | todo | |
| `tests/integration/p7-workforce-report.test.ts` | test | P2 | 497 | todo | |
| `tests/integration/p9-seed-dataset.test.ts` | test | P2 | 444 | todo | |
| `tests/integration/packages-availability.test.ts` | test | P2 | 158 | todo | |
| `tests/integration/packages-c5-inventory.test.ts` | test | P2 | 118 | todo | |
| `tests/integration/packages-c5-preflight-contract.ts` | test | P2 | 121 | todo | |
| `tests/integration/packages-c5-preflight.test.ts` | test | P2 | 424 | todo | |
| `tests/integration/packages-c5-teardown.test.ts` | test | P2 | 1817 | todo | |
| `tests/integration/packages-cleanup.test.ts` | test | P2 | 124 | todo | |
| `tests/integration/packages-commercial-terms.test.ts` | test | P2 | 639 | todo | |
| `tests/integration/packages-fixture.ts` | test | P2 | 219 | todo | |
| `tests/integration/packages-fx-resolver.test.ts` | test | P2 | 178 | todo | |
| `tests/integration/packages-markets-types.test.ts` | test | P2 | 465 | todo | |
| `tests/integration/packages-promotion-lifecycle.test.ts` | test | P2 | 295 | todo | |
| `tests/integration/packages-publish.test.ts` | test | P2 | 474 | todo | |
| `tests/integration/packages-reads.test.ts` | test | P2 | 291 | todo | |
| `tests/integration/packages-reporting.test.ts` | test | P2 | 575 | todo | |
| `tests/integration/packages-retirement.test.ts` | test | P2 | 309 | todo | |
| `tests/integration/packages-tier-names.test.ts` | test | P2 | 378 | todo | |
| `tests/integration/packages-verification.md` | docs-spec | read-for-context | 272 | todo | |
| `tests/integration/password-policy-parity.test.ts` | test | P2 | 74 | todo | |
| `tests/integration/plan-delivery-activation.test.ts` | test | P2 | 220 | todo | |
| `tests/integration/plan-delivery-authorization.test.ts` | test | P2 | 171 | todo | |
| `tests/integration/plan-delivery-recipient.test.ts` | test | P2 | 141 | todo | |
| `tests/integration/po-export-security.test.ts` | test | P2 | 861 | todo | |
| `tests/integration/po-export-snapshot-boundaries.test.ts` | test | P2 | 354 | todo | |
| `tests/integration/po-reporting-drilldown.test.ts` | test | P2 | 797 | todo | |
| `tests/integration/progress-coaching-activation-anchor.test.ts` | test | P2 | 146 | todo | |
| `tests/integration/progress-coaching-client-edit.test.ts` | test | P2 | 289 | todo | |
| `tests/integration/progress-coaching-food-replacement-fixture.ts` | test | P2 | 210 | todo | |
| `tests/integration/progress-coaching-food-replacement-mutations.test.ts` | test | P2 | 315 | todo | |
| `tests/integration/progress-coaching-food-replacement-notifications.test.ts` | test | P2 | 346 | todo | |
| `tests/integration/progress-coaching-food-replacement-rls.test.ts` | test | P2 | 246 | todo | |
| `tests/integration/progress-coaching-food-replacement.test.ts` | test | P2 | 508 | todo | |
| `tests/integration/progress-coaching-mutations.test.ts` | test | P2 | 294 | todo | |
| `tests/integration/progress-coaching-overdue-access.test.ts` | test | P2 | 177 | todo | |
| `tests/integration/progress-coaching-reminders.test.ts` | test | P2 | 323 | todo | |
| `tests/integration/progress-coaching-review-fixes.test.ts` | test | P2 | 502 | todo | |
| `tests/integration/progress-coaching-timeline-retention.test.ts` | test | P2 | 67 | todo | |
| `tests/integration/progress-coaching.test.ts` | test | P2 | 608 | todo | |
| `tests/integration/refund-audit.test.ts` | test | P2 | 188 | todo | |
| `tests/integration/refund-auth-lockout-hook.test.ts` | test | P2 | 237 | todo | |
| `tests/integration/refund-ledger-integrity.test.ts` | test | P2 | 170 | todo | |
| `tests/integration/refund-lockout-alerts.test.ts` | test | P2 | 334 | todo | |
| `tests/integration/refund-lockout-retry.test.ts` | test | P2 | 188 | todo | |
| `tests/integration/refund-operations.test.ts` | test | P2 | 364 | todo | |
| `tests/integration/refund-races.test.ts` | test | P2 | 645 | todo | |
| `tests/integration/registration-approval-activation.test.ts` | test | P2 | 89 | todo | |
| `tests/integration/registration-approval-audit.test.ts` | test | P2 | 275 | todo | |
| `tests/integration/registration-approval-client-access.test.ts` | test | P2 | 356 | todo | |
| `tests/integration/registration-approval-correction-ambiguity.test.ts` | test | P2 | 55 | todo | |
| `tests/integration/registration-approval-corrections.test.ts` | test | P2 | 175 | todo | |
| `tests/integration/registration-approval-decisions.test.ts` | test | P2 | 152 | todo | |
| `tests/integration/registration-approval-fixture.ts` | test | P2 | 115 | todo | |
| `tests/integration/registration-approval-integrity.test.ts` | test | P2 | 287 | todo | |
| `tests/integration/registration-approval-operations-fixture.ts` | test | P2 | 232 | todo | |
| `tests/integration/registration-approval-operations.test.ts` | test | P2 | 697 | todo | |
| `tests/integration/registration-approval-payment-fixture.ts` | test | P2 | 111 | todo | |
| `tests/integration/registration-approval-payments.test.ts` | test | P2 | 205 | todo | |
| `tests/integration/registration-approval-reads.test.ts` | test | P2 | 318 | todo | |
| `tests/integration/registration-approval-replay.test.ts` | test | P2 | 572 | todo | |
| `tests/integration/registration-approval-schema.test.ts` | test | P2 | 137 | todo | |
| `tests/integration/registration-approval-verification.md` | docs-spec | read-for-context | 1313 | todo | |
| `tests/integration/registration-links-audit.test.ts` | test | P2 | 304 | todo | |
| `tests/integration/registration-links-fixture.ts` | test | P2 | 199 | todo | |
| `tests/integration/registration-links-flexible.test.ts` | test | P2 | 173 | todo | |
| `tests/integration/registration-links-integrity.test.ts` | test | P2 | 468 | todo | |
| `tests/integration/registration-links-issuance-limit.test.ts` | test | P2 | 177 | todo | |
| `tests/integration/registration-links-issue.test.ts` | test | P2 | 522 | todo | |
| `tests/integration/registration-links-open.test.ts` | test | P2 | 239 | todo | |
| `tests/integration/registration-links-reads.test.ts` | test | P2 | 324 | todo | |
| `tests/integration/registration-links-verification.md` | docs-spec | read-for-context | 151 | todo | |
| `tests/integration/renewal-operations.test.ts` | test | P2 | 1111 | todo | |
| `tests/integration/retention-purge-audit.test.ts` | test | P2 | 325 | todo | |
| `tests/integration/retention-purge-authz.test.ts` | test | P2 | 136 | todo | |
| `tests/integration/retention-purge-context-authz.test.ts` | test | P2 | 146 | todo | |
| `tests/integration/retention-purge-dryrun-evidence.test.ts` | test | P2 | 522 | todo | |
| `tests/integration/retention-purge-eligibility.test.ts` | test | P2 | 199 | todo | |
| `tests/integration/retention-purge-guard-catalog.test.ts` | test | P2 | 102 | todo | |
| `tests/integration/retention-purge-hold-restart.test.ts` | test | P2 | 258 | todo | |
| `tests/integration/retention-purge-scheduler-disabled.test.ts` | test | P2 | 36 | todo | |
| `tests/integration/rls-catalog.test.ts` | test | P2 | 4090 | todo | |
| `tests/integration/sales-funnel.test.ts` | test | P2 | 253 | todo | |
| `tests/integration/sales-productivity-award.test.ts` | test | P2 | 648 | todo | |
| `tests/integration/sales-refund-points.test.ts` | test | P2 | 428 | todo | |
| `tests/integration/staff-display-names-batch.test.ts` | test | P2 | 122 | todo | |
| `tests/integration/staff-display-names-client-notes.test.ts` | test | P2 | 114 | todo | |
| `tests/integration/staff-display-names-foundation.test.ts` | test | P2 | 514 | todo | |
| `tests/integration/staff-reset-hook-schema.test.ts` | test | P2 | 273 | todo | |
| `tests/integration/staff-reset-hook.test.ts` | test | P2 | 528 | todo | |
| `tests/integration/subscription-expiry-access-control.test.ts` | test | P2 | 381 | todo | |
| `tests/integration/subscription-expiry-notices.test.ts` | test | P2 | 874 | todo | |
| `tests/integration/subscription-expiry-read-state-fixtures.test.ts` | test | P2 | 339 | todo | |
| `tests/integration/subscription-expiry-retention.test.ts` | test | P2 | 377 | todo | |
| `tests/integration/subscription-expiry-scan-idempotency.test.ts` | test | P2 | 208 | todo | |
| `tests/integration/subscription-manual-dates.test.ts` | test | P2 | 372 | todo | |
| `tests/integration/supabase-api-keys.test.ts` | test | P2 | 44 | todo | |
| `tests/integration/terms-consent.test.ts` | test | P2 | 355 | todo | |
| `tests/integration/trainer-productivity-points.test.ts` | test | P2 | 245 | todo | |
| `tests/integration/unassigned-clients.test.ts` | test | P2 | 298 | todo | |
| `tests/integration/upgrade-operations.test.ts` | test | P2 | 2536 | todo | |
| `tests/integration/workforce-checkin-delay.test.ts` | test | P2 | 280 | todo | |
| `tests/integration/workforce-checkin-disputes.test.ts` | test | P2 | 821 | todo | |
| `tests/integration/workforce-checkins.test.ts` | test | P2 | 716 | todo | |
| `tests/integration/workforce-immutable-truncate.test.ts` | test | P2 | 50 | todo | |
| `tests/integration/workforce-p7-channels.test.ts` | test | P2 | 827 | todo | |
| `tests/integration/workforce-payroll-money.test.ts` | test | P2 | 871 | todo | |
| `tests/integration/workforce-plan-delay.test.ts` | test | P2 | 464 | todo | |
| `tests/integration/workforce-strikes.test.ts` | test | P2 | 1437 | todo | |
| `tests/integration/workout-assign-run.test.ts` | test | P2 | 393 | todo | |
| `tests/integration/workout-assignment-schema.test.ts` | test | P2 | 431 | todo | |
| `tests/integration/workout-assignment-state-visibility.test.ts` | test | P2 | 431 | todo | |
| `tests/integration/workout-contributors.test.ts` | test | P2 | 152 | todo | |
| `tests/integration/workout-export-audit.test.ts` | test | P2 | 380 | todo | |
| `tests/integration/workout-negative-matrix.test.ts` | test | P2 | 2234 | todo | |
| `tests/integration/workout-print-route.test.ts` | test | P2 | 214 | todo | |
| `tests/integration/workout-rls-grants.test.ts` | test | P2 | 292 | todo | |
| `tests/integration/workout-template-rpcs.test.ts` | test | P2 | 805 | todo | |
| `tests/integration/workout-templates-schema.test.ts` | test | P2 | 447 | todo | |
| `tests/integration/workspace-creation.test.ts` | test | P2 | 192 | todo | |
| `tests/unit/NutritionAlternativesEditor.test.tsx` | test | P2 | 408 | todo | |
| `tests/unit/NutritionPlanEditor.test.tsx` | test | P2 | 308 | todo | |
| `tests/unit/NutritionPlanEditorModel.test.ts` | test | P2 | 323 | todo | |
| `tests/unit/NutritionTemplateManager.test.tsx` | test | P2 | 254 | todo | |
| `tests/unit/WorkoutPlanBuilder.test.tsx` | test | P2 | 1099 | todo | |
| `tests/unit/accessible-tooltip.test.tsx` | test | P2 | 187 | todo | |
| `tests/unit/account-deletion-worker.test.ts` | test | P2 | 248 | todo | |
| `tests/unit/actor.test.ts` | test | P2 | 153 | todo | |
| `tests/unit/assert-storage-suite-zero-skips.test.ts` | test | P2 | 168 | todo | |
| `tests/unit/audit-migration-identity.test.ts` | test | P2 | 50 | todo | |
| `tests/unit/auth-actions.test.ts` | test | P2 | 306 | todo | |
| `tests/unit/auth-env.test.ts` | test | P2 | 56 | todo | |
| `tests/unit/auth-logs.test.ts` | test | P2 | 59 | todo | |
| `tests/unit/auth-middleware.test.ts` | test | P2 | 237 | todo | |
| `tests/unit/authorize.test.ts` | test | P2 | 106 | todo | |
| `tests/unit/backup-checks.test.ts` | test | P2 | 32 | todo | |
| `tests/unit/backup-config.test.ts` | test | P2 | 32 | todo | |
| `tests/unit/backup-dpapi-custody.test.ts` | test | P2 | 103 | todo | |
| `tests/unit/backup-dpapi-launcher.test.ts` | test | P2 | 200 | todo | |
| `tests/unit/backup-drive-job.test.ts` | test | P2 | 299 | todo | |
| `tests/unit/backup-manifest.test.ts` | test | P2 | 55 | todo | |
| `tests/unit/backup-redact.test.ts` | test | P2 | 72 | todo | |
| `tests/unit/backup-restore.test.ts` | test | P2 | 60 | todo | |
| `tests/unit/backup-retention.test.ts` | test | P2 | 95 | todo | |
| `tests/unit/backup-storage-policies.test.ts` | test | P2 | 58 | todo | |
| `tests/unit/backup-storage.test.ts` | test | P2 | 123 | todo | |
| `tests/unit/backup-streams.test.ts` | test | P2 | 198 | todo | |
| `tests/unit/baseline-031.test.ts` | test | P2 | 117 | todo | |
| `tests/unit/brand-fuzz.test.ts` | test | P2 | 42 | todo | |
| `tests/unit/branding-banner-alt-i18n.test.ts` | test | P2 | 73 | todo | |
| `tests/unit/branding-client-image-validation.test.ts` | test | P2 | 61 | todo | |
| `tests/unit/branding-contrast-matrix.test.ts` | test | P2 | 32 | todo | |
| `tests/unit/branding-draft-cache.test.ts` | test | P2 | 67 | todo | |
| `tests/unit/branding-editor-ui.test.tsx` | test | P2 | 97 | todo | |
| `tests/unit/branding-gc-cron.test.ts` | test | P2 | 118 | todo | |
| `tests/unit/branding-image-validation.test.ts` | test | P2 | 351 | todo | |
| `tests/unit/branding-object-path.test.ts` | test | P2 | 36 | todo | |
| `tests/unit/branding-portal-contract.test.ts` | test | P2 | 30 | todo | |
| `tests/unit/branding-portal-preview.test.tsx` | test | P2 | 40 | todo | |
| `tests/unit/branding-production-editor-page.test.tsx` | test | P2 | 140 | todo | |
| `tests/unit/branding-proxy-response.test.ts` | test | P2 | 130 | todo | |
| `tests/unit/branding-proxy-route.test.ts` | test | P2 | 58 | todo | |
| `tests/unit/branding-public-read.test.ts` | test | P2 | 69 | todo | |
| `tests/unit/branding-publish-action.test.ts` | test | P2 | 173 | todo | |
| `tests/unit/branding-registration-name.test.ts` | test | P2 | 18 | todo | |
| `tests/unit/branding-registration-page.test.tsx` | test | P2 | 75 | todo | |
| `tests/unit/branding-registration-ui.test.tsx` | test | P2 | 117 | todo | |
| `tests/unit/branding-repository.test.ts` | test | P2 | 175 | todo | |
| `tests/unit/branding-rpc-contract.test.ts` | test | P2 | 73 | todo | |
| `tests/unit/branding-service.test.ts` | test | P2 | 342 | todo | |
| `tests/unit/branding-storage-ci-contract.test.ts` | test | P2 | 236 | todo | |
| `tests/unit/branding-upload-actions.test.ts` | test | P2 | 135 | todo | |
| `tests/unit/branding-upload-card.test.tsx` | test | P2 | 341 | todo | |
| `tests/unit/branding-upload-contract.test.ts` | test | P2 | 89 | todo | |
| `tests/unit/branding-upload-service.test.ts` | test | P2 | 372 | todo | |
| `tests/unit/branding-upload-state.test.ts` | test | P2 | 186 | todo | |
| `tests/unit/branding-validation.test.ts` | test | P2 | 110 | todo | |
| `tests/unit/branding-workspace-response.test.ts` | test | P2 | 29 | todo | |
| `tests/unit/branding-workspaces.test.ts` | test | P2 | 37 | todo | |
| `tests/unit/catalog-approved-copy.test.ts` | test | P2 | 75 | todo | |
| `tests/unit/catalog-exercise-editor.test.tsx` | test | P2 | 447 | todo | |
| `tests/unit/catalog-exercise-input.test.ts` | test | P2 | 109 | todo | |
| `tests/unit/catalog-exercise-override.test.ts` | test | P2 | 193 | todo | |
| `tests/unit/catalog-food-actions.test.ts` | test | P2 | 255 | todo | |
| `tests/unit/catalog-food-editor.test.tsx` | test | P2 | 448 | todo | |
| `tests/unit/catalog-food-validation.test.ts` | test | P2 | 123 | todo | |
| `tests/unit/catalog-list-ui.test.tsx` | test | P2 | 170 | todo | |
| `tests/unit/catalog-list.test.ts` | test | P2 | 249 | todo | |
| `tests/unit/catalog-normalize.test.ts` | test | P2 | 109 | todo | |
| `tests/unit/catalog-po-copy.test.ts` | test | P2 | 32 | todo | |
| `tests/unit/catalog-role-parity.test.ts` | test | P2 | 115 | todo | |
| `tests/unit/catalog-schemas.test.ts` | test | P2 | 361 | todo | |
| `tests/unit/catalog-server-session.test.ts` | test | P2 | 52 | todo | |
| `tests/unit/catalog-server.test.ts` | test | P2 | 1112 | todo | |
| `tests/unit/catalog-showcase-href.test.ts` | test | P2 | 38 | todo | |
| `tests/unit/catalog-snapshot-v2.test.ts` | test | P2 | 297 | todo | |
| `tests/unit/catalog-snapshot.test.ts` | test | P2 | 230 | todo | |
| `tests/unit/catalog-variation-actions.test.ts` | test | P2 | 371 | todo | |
| `tests/unit/catalog-variation-page.test.tsx` | test | P2 | 36 | todo | |
| `tests/unit/catalog-variation-workspace-gate.test.tsx` | test | P2 | 78 | todo | |
| `tests/unit/catalog-video-variation-flow.test.tsx` | test | P2 | 91 | todo | |
| `tests/unit/catalog-video-variation.test.tsx` | test | P2 | 200 | todo | |
| `tests/unit/ci-local-e2e.test.ts` | test | P2 | 574 | todo | |
| `tests/unit/ci-local.test.ts` | test | P2 | 209 | todo | |
| `tests/unit/client-access.test.ts` | test | P2 | 111 | todo | |
| `tests/unit/client-accounts-actions.test.ts` | test | P2 | 536 | todo | |
| `tests/unit/client-accounts-admission-fixture.test.ts` | test | P2 | 18 | todo | |
| `tests/unit/client-accounts-admission.test.ts` | test | P2 | 207 | todo | |
| `tests/unit/client-accounts-boundary.test.ts` | test | P2 | 14 | todo | |
| `tests/unit/client-accounts-ci-provision.test.ts` | test | P2 | 92 | todo | |
| `tests/unit/client-accounts-form.test.ts` | test | P2 | 170 | todo | |
| `tests/unit/client-accounts-headers.test.ts` | test | P2 | 58 | todo | |
| `tests/unit/client-accounts-messages.test.ts` | test | P2 | 125 | todo | |
| `tests/unit/client-accounts-storage-readiness.test.ts` | test | P2 | 32 | todo | |
| `tests/unit/client-accounts-storage-result.test.ts` | test | P2 | 50 | todo | |
| `tests/unit/client-details-context-error-page.test.tsx` | test | P2 | 76 | todo | |
| `tests/unit/client-details-context.test.ts` | test | P2 | 67 | todo | |
| `tests/unit/client-details-route.test.tsx` | test | P2 | 145 | todo | |
| `tests/unit/client-directory-expiry.test.ts` | test | P2 | 220 | todo | |
| `tests/unit/client-directory.test.ts` | test | P2 | 518 | todo | |
| `tests/unit/client-goals.test.tsx` | test | P2 | 197 | todo | |
| `tests/unit/client-notes-authorization-parity.test.ts` | test | P2 | 63 | todo | |
| `tests/unit/client-notes-service.test.ts` | test | P2 | 350 | todo | |
| `tests/unit/client-notes-signout-recovery.test.tsx` | test | P2 | 138 | todo | |
| `tests/unit/client-notes-state.test.ts` | test | P2 | 321 | todo | |
| `tests/unit/client-notes-ui.test.tsx` | test | P2 | 4097 | todo | |
| `tests/unit/client-notes-validation.test.ts` | test | P2 | 35 | todo | |
| `tests/unit/client-nutrition-fixture.ts` | test | P2 | 118 | todo | |
| `tests/unit/client-nutrition-plan.test.ts` | test | P2 | 195 | todo | |
| `tests/unit/client-plan-export-route.test.ts` | test | P2 | 180 | todo | |
| `tests/unit/client-plan-export.test.ts` | test | P2 | 225 | todo | |
| `tests/unit/client-portal-end-date.test.ts` | test | P2 | 45 | todo | |
| `tests/unit/client-portal-notices.test.ts` | test | P2 | 408 | todo | |
| `tests/unit/client-portal-projection.test.ts` | test | P2 | 368 | todo | |
| `tests/unit/client-portal-status-labels.test.ts` | test | P2 | 163 | todo | |
| `tests/unit/client-signup-focus.test.tsx` | test | P2 | 823 | todo | |
| `tests/unit/client-signup-form.test.tsx` | test | P2 | 120 | todo | |
| `tests/unit/client-signup-session.test.ts` | test | P2 | 173 | todo | |
| `tests/unit/client-signup-validation.test.ts` | test | P2 | 86 | todo | |
| `tests/unit/client-workout-export.test.ts` | test | P2 | 187 | todo | |
| `tests/unit/client-workout-fixture.ts` | test | P2 | 99 | todo | |
| `tests/unit/client-workout-print-view.test.tsx` | test | P2 | 58 | todo | |
| `tests/unit/client-workout-projection.test.ts` | test | P2 | 266 | todo | |
| `tests/unit/clients-directory-expiry-badges.test.tsx` | test | P2 | 180 | todo | |
| `tests/unit/clients-directory-pager.test.tsx` | test | P2 | 188 | todo | |
| `tests/unit/color.test.ts` | test | P2 | 64 | todo | |
| `tests/unit/cron-drain.test.ts` | test | P2 | 666 | todo | |
| `tests/unit/cron-po-export-log-hygiene.test.ts` | test | P2 | 52 | todo | |
| `tests/unit/cron-rpc-timeout.test.ts` | test | P2 | 36 | todo | |
| `tests/unit/e2e-disposable-stack.test.ts` | test | P2 | 30 | todo | |
| `tests/unit/entitlement-projection.test.ts` | test | P2 | 82 | todo | |
| `tests/unit/exercise-detail-page.test.tsx` | test | P2 | 570 | todo | |
| `tests/unit/exercise-detail-remove.test.tsx` | test | P2 | 132 | todo | |
| `tests/unit/exercise-editor-alternatives.test.tsx` | test | P2 | 317 | todo | |
| `tests/unit/exercise-library-actions.test.ts` | test | P2 | 501 | todo | |
| `tests/unit/exercise-library-new-page.test.tsx` | test | P2 | 148 | todo | |
| `tests/unit/exercise-library-page.test.tsx` | test | P2 | 213 | todo | |
| `tests/unit/exercise-library-results.test.tsx` | test | P2 | 68 | todo | |
| `tests/unit/exercise-override-actions.test.ts` | test | P2 | 129 | todo | |
| `tests/unit/exercise-override-editor.test.tsx` | test | P2 | 396 | todo | |
| `tests/unit/export-actions.test.ts` | test | P2 | 256 | todo | |
| `tests/unit/export-ui.test.tsx` | test | P2 | 680 | todo | |
| `tests/unit/f13-manual-date-migration.test.ts` | test | P2 | 87 | todo | |
| `tests/unit/f13-overdue-access.test.ts` | test | P2 | 152 | todo | |
| `tests/unit/f13-renewal-package-lookup.test.ts` | test | P2 | 66 | todo | |
| `tests/unit/f13-review-forward-migration.test.ts` | test | P2 | 58 | todo | |
| `tests/unit/f13-stack-readiness.test.ts` | test | P2 | 79 | todo | |
| `tests/unit/f16-playwright-launcher.test.ts` | test | P2 | 61 | todo | |
| `tests/unit/finalize-revalidate.test.ts` | test | P2 | 87 | todo | |
| `tests/unit/food-create-flow.test.tsx` | test | P2 | 213 | todo | |
| `tests/unit/format-check-changed.test.ts` | test | P2 | 83 | todo | |
| `tests/unit/forms-alert-inbox.test.ts` | test | P2 | 60 | todo | |
| `tests/unit/forms-alerts-route.test.ts` | test | P2 | 48 | todo | |
| `tests/unit/forms-approved-copy-s27.test.ts` | test | P2 | 121 | todo | |
| `tests/unit/forms-auth-capability-audit-contract.test.ts` | test | P2 | 157 | todo | |
| `tests/unit/forms-authorization.test.ts` | test | P2 | 280 | todo | |
| `tests/unit/forms-authorized-client-adapter.test.ts` | test | P2 | 153 | todo | |
| `tests/unit/forms-authorized-evidence.test.ts` | test | P2 | 23 | todo | |
| `tests/unit/forms-autosave-timing.test.ts` | test | P2 | 31 | todo | |
| `tests/unit/forms-body-fat-assets.test.ts` | test | P2 | 146 | todo | |
| `tests/unit/forms-builder-s14.test.tsx` | test | P2 | 365 | todo | |
| `tests/unit/forms-cairo-deadline.test.ts` | test | P2 | 79 | todo | |
| `tests/unit/forms-client-answer-state.test.ts` | test | P2 | 37 | todo | |
| `tests/unit/forms-client-assignment.test.ts` | test | P2 | 174 | todo | |
| `tests/unit/forms-client-deadline.test.ts` | test | P2 | 121 | todo | |
| `tests/unit/forms-client-profile-assignment.test.ts` | test | P2 | 74 | todo | |
| `tests/unit/forms-client-route-allowlist.test.ts` | test | P2 | 28 | todo | |
| `tests/unit/forms-client-ui.test.ts` | test | P2 | 550 | todo | |
| `tests/unit/forms-correction-history.test.tsx` | test | P2 | 159 | todo | |
| `tests/unit/forms-corrections.test.ts` | test | P2 | 179 | todo | |
| `tests/unit/forms-d1-erasure-migration.test.ts` | test | P2 | 87 | todo | |
| `tests/unit/forms-digit-localization.test.ts` | test | P2 | 81 | todo | |
| `tests/unit/forms-drafts.test.ts` | test | P2 | 86 | todo | |
| `tests/unit/forms-erasure-targets.test.ts` | test | P2 | 312 | todo | |
| `tests/unit/forms-mandatory-intake-copy.test.ts` | test | P2 | 63 | todo | |
| `tests/unit/forms-n11-feedback.test.ts` | test | P2 | 70 | todo | |
| `tests/unit/forms-n12-series.test.ts` | test | P2 | 16 | todo | |
| `tests/unit/forms-navigation.test.ts` | test | P2 | 74 | todo | |
| `tests/unit/forms-persisted-staff-adapter.test.ts` | test | P2 | 317 | todo | |
| `tests/unit/forms-privacy-contract.test.ts` | test | P2 | 52 | todo | |
| `tests/unit/forms-profile-prefill.test.ts` | test | P2 | 191 | todo | |
| `tests/unit/forms-progression.test.ts` | test | P2 | 155 | todo | |
| `tests/unit/forms-question-flow-autosave.test.tsx` | test | P2 | 481 | todo | |
| `tests/unit/forms-question-flow-clear.test.tsx` | test | P2 | 322 | todo | |
| `tests/unit/forms-review-documentation.test.ts` | test | P2 | 42 | todo | |
| `tests/unit/forms-s14-decision-fixture.test.ts` | test | P2 | 173 | todo | |
| `tests/unit/forms-s14-privacy-contract.test.ts` | test | P2 | 62 | todo | |
| `tests/unit/forms-s14-progression.test.ts` | test | P2 | 83 | todo | |
| `tests/unit/forms-s14-validation.test.ts` | test | P2 | 438 | todo | |
| `tests/unit/forms-s32-approved-intake.test.ts` | test | P2 | 239 | todo | |
| `tests/unit/forms-safe-error-sinks.test.ts` | test | P2 | 156 | todo | |
| `tests/unit/forms-scheduler-cleanup-contract.test.ts` | test | P2 | 18 | todo | |
| `tests/unit/forms-signup-username.test.ts` | test | P2 | 62 | todo | |
| `tests/unit/forms-staff-console-revision.test.tsx` | test | P2 | 167 | todo | |
| `tests/unit/forms-staff-policy.test.ts` | test | P2 | 16 | todo | |
| `tests/unit/forms-staff-production-boundary.test.ts` | test | P2 | 130 | todo | |
| `tests/unit/forms-staff-ui.test.ts` | test | P2 | 294 | todo | |
| `tests/unit/forms-submission-routes.test.ts` | test | P2 | 376 | todo | |
| `tests/unit/forms-submissions.test.ts` | test | P2 | 151 | todo | |
| `tests/unit/forms-telegram-app-url.test.ts` | test | P2 | 21 | todo | |
| `tests/unit/forms-telegram-t083.test.ts` | test | P2 | 95 | todo | |
| `tests/unit/forms-telegram.test.ts` | test | P2 | 362 | todo | |
| `tests/unit/forms-terms-fixture-rollback.test.ts` | test | P2 | 314 | todo | |
| `tests/unit/forms-text-answer-field.test.ts` | test | P2 | 118 | todo | |
| `tests/unit/forms-validation.test.ts` | test | P2 | 578 | todo | |
| `tests/unit/forms-workspace-brand-source.test.ts` | test | P2 | 37 | todo | |
| `tests/unit/free-tier-cli.test.ts` | test | P2 | 34 | todo | |
| `tests/unit/free-tier-db.test.ts` | test | P2 | 74 | todo | |
| `tests/unit/free-tier-pilot-volumes.test.ts` | test | P2 | 59 | todo | |
| `tests/unit/free-tier-projection.test.ts` | test | P2 | 37 | todo | |
| `tests/unit/free-tier-routes.test.ts` | test | P2 | 79 | todo | |
| `tests/unit/free-tier-stats.test.ts` | test | P2 | 47 | todo | |
| `tests/unit/free-tier-tail.test.ts` | test | P2 | 156 | todo | |
| `tests/unit/freeze-calendar.test.ts` | test | P2 | 57 | todo | |
| `tests/unit/freeze-lifecycle.test.ts` | test | P2 | 371 | todo | |
| `tests/unit/function-drift-guard.test.ts` | test | P2 | 57 | todo | |
| `tests/unit/fx-snapshot-resolver.test.ts` | test | P2 | 244 | todo | |
| `tests/unit/glass-popover-menu.test.tsx` | test | P2 | 87 | todo | |
| `tests/unit/glass-surface.test.tsx` | test | P2 | 91 | todo | |
| `tests/unit/glisse-vendored.test.ts` | test | P2 | 39 | todo | |
| `tests/unit/health.test.ts` | test | P2 | 23 | todo | |
| `tests/unit/i18n-s14.test.ts` | test | P2 | 48 | todo | |
| `tests/unit/leaderboard-authorization.test.ts` | test | P2 | 40 | todo | |
| `tests/unit/leaderboard-dashboard-notice.test.tsx` | test | P2 | 43 | todo | |
| `tests/unit/leaderboard-eligibility.test.ts` | test | P2 | 255 | todo | |
| `tests/unit/leaderboard-goal-progress.test.ts` | test | P2 | 347 | todo | |
| `tests/unit/leaderboard-notice.test.tsx` | test | P2 | 372 | todo | |
| `tests/unit/leaderboard-privacy.test.ts` | test | P2 | 226 | todo | |
| `tests/unit/leaderboard-private-rank.test.tsx` | test | P2 | 132 | todo | |
| `tests/unit/leaderboard-scoring.test.ts` | test | P2 | 205 | todo | |
| `tests/unit/leaderboard-spec023-source.test.ts` | test | P2 | 325 | todo | |
| `tests/unit/leaderboard-username.test.ts` | test | P2 | 126 | todo | |
| `tests/unit/local-stack-d.test.ts` | test | P2 | 104 | todo | |
| `tests/unit/local-stack-harness.test.ts` | test | P2 | 66 | todo | |
| `tests/unit/local-stack-profile-parity.test.ts` | test | P2 | 68 | todo | |
| `tests/unit/logical-css.test.ts` | test | P2 | 39 | todo | |
| `tests/unit/manual-date-service.test.ts` | test | P2 | 182 | todo | |
| `tests/unit/messages.test.ts` | test | P2 | 32 | todo | |
| `tests/unit/migration-timestamps.test.ts` | test | P2 | 180 | todo | |
| `tests/unit/minor-unit-display.test.tsx` | test | P2 | 254 | todo | |
| `tests/unit/monthly-quality-actions.test.ts` | test | P2 | 220 | todo | |
| `tests/unit/monthly-quality-copy.test.ts` | test | P2 | 119 | todo | |
| `tests/unit/monthly-quality-interaction.test.tsx` | test | P2 | 429 | todo | |
| `tests/unit/monthly-quality-navigation.test.tsx` | test | P2 | 45 | todo | |
| `tests/unit/monthly-quality-page.test.tsx` | test | P2 | 185 | todo | |
| `tests/unit/monthly-quality-ui.test.tsx` | test | P2 | 167 | todo | |
| `tests/unit/nav-rail.test.tsx` | test | P2 | 54 | todo | |
| `tests/unit/navigation.test.ts` | test | P2 | 35 | todo | |
| `tests/unit/nutrition-assignment.test.ts` | test | P2 | 302 | todo | |
| `tests/unit/nutrition-plan-frame.test.tsx` | test | P2 | 106 | todo | |
| `tests/unit/nutrition-prompt.test.ts` | test | P2 | 398 | todo | |
| `tests/unit/nutrition-schema.test.ts` | test | P2 | 659 | todo | |
| `tests/unit/optimize-body-fat-assets.test.ts` | test | P2 | 271 | todo | |
| `tests/unit/p7-quality-math.test.ts` | test | P2 | 261 | todo | |
| `tests/unit/p9-seed-dataset.test.ts` | test | P2 | 44 | todo | |
| `tests/unit/packages-actions.test.ts` | test | P2 | 440 | todo | |
| `tests/unit/packages-approved-copy.test.ts` | test | P2 | 153 | todo | |
| `tests/unit/packages-category-label.test.ts` | test | P2 | 23 | todo | |
| `tests/unit/packages-commercial-terms.test.ts` | test | P2 | 302 | todo | |
| `tests/unit/packages-fx-adapter.test.ts` | test | P2 | 557 | todo | |
| `tests/unit/packages-fx-red.test.ts` | test | P2 | 440 | todo | |
| `tests/unit/packages-manager.test.tsx` | test | P2 | 675 | todo | |
| `tests/unit/packages-market-type.test.ts` | test | P2 | 109 | todo | |
| `tests/unit/packages-money.test.ts` | test | P2 | 38 | todo | |
| `tests/unit/packages-page.test.ts` | test | P2 | 149 | todo | |
| `tests/unit/packages-promotion-red.test.ts` | test | P2 | 446 | todo | |
| `tests/unit/packages-read.test.ts` | test | P2 | 211 | todo | |
| `tests/unit/packages-reporting.test.ts` | test | P2 | 128 | todo | |
| `tests/unit/packages-tier-label.test.ts` | test | P2 | 15 | todo | |
| `tests/unit/packages-tier-names.test.ts` | test | P2 | 323 | todo | |
| `tests/unit/packages-validation.test.ts` | test | P2 | 96 | todo | |
| `tests/unit/password-policy-unicode-ranges.test.ts` | test | P2 | 25 | todo | |
| `tests/unit/password-policy.test.ts` | test | P2 | 40 | todo | |
| `tests/unit/payroll-actions.test.ts` | test | P2 | 584 | todo | |
| `tests/unit/payroll-hydration-ui.test.tsx` | test | P2 | 346 | todo | |
| `tests/unit/payroll-money.test.ts` | test | P2 | 62 | todo | |
| `tests/unit/payroll-retry-ui.test.tsx` | test | P2 | 139 | todo | |
| `tests/unit/payroll-ui.test.tsx` | test | P2 | 219 | todo | |
| `tests/unit/plan-create.test.ts` | test | P2 | 131 | todo | |
| `tests/unit/plan-draft-write.test.ts` | test | P2 | 179 | todo | |
| `tests/unit/plan-publish.test.ts` | test | P2 | 107 | todo | |
| `tests/unit/plan-ready-and-publish.test.ts` | test | P2 | 171 | todo | |
| `tests/unit/playwright-port.test.ts` | test | P2 | 36 | todo | |
| `tests/unit/playwright-server-log-config.test.ts` | test | P2 | 46 | todo | |
| `tests/unit/po-export-csv.test.ts` | test | P2 | 58 | todo | |
| `tests/unit/po-export-download-route.test.ts` | test | P2 | 138 | todo | |
| `tests/unit/po-export-expiry.test.ts` | test | P2 | 53 | todo | |
| `tests/unit/po-export-handler.test.ts` | test | P2 | 151 | todo | |
| `tests/unit/po-export-manifest.test.ts` | test | P2 | 43 | todo | |
| `tests/unit/po-export-worker.test.ts` | test | P2 | 177 | todo | |
| `tests/unit/po-reporting-drilldown-fix.test.tsx` | test | P2 | 1352 | todo | |
| `tests/unit/policy-sections.test.ts` | test | P2 | 67 | todo | |
| `tests/unit/preferences.test.ts` | test | P2 | 58 | todo | |
| `tests/unit/productivity-points.test.ts` | test | P2 | 21 | todo | |
| `tests/unit/progress-coaching-adherence.test.ts` | test | P2 | 81 | todo | |
| `tests/unit/progress-coaching-checkin-schedule.test.ts` | test | P2 | 107 | todo | |
| `tests/unit/progress-coaching-client-entry.test.ts` | test | P2 | 340 | todo | |
| `tests/unit/progress-coaching-contract.test.ts` | test | P2 | 142 | todo | |
| `tests/unit/progress-coaching-copy.test.ts` | test | P2 | 85 | todo | |
| `tests/unit/progress-coaching-correction.test.ts` | test | P2 | 163 | todo | |
| `tests/unit/progress-coaching-food-replacement-services.test.ts` | test | P2 | 277 | todo | |
| `tests/unit/progress-coaching-food-replacement-validation.test.ts` | test | P2 | 309 | todo | |
| `tests/unit/progress-coaching-measurements-ui.test.tsx` | test | P2 | 195 | todo | |
| `tests/unit/progress-coaching-staff-notices.test.ts` | test | P2 | 98 | todo | |
| `tests/unit/progress-coaching-timeline.test.ts` | test | P2 | 123 | todo | |
| `tests/unit/q16-sidebar.test.tsx` | test | P2 | 153 | todo | |
| `tests/unit/quality-reminder-worker.test.ts` | test | P2 | 87 | todo | |
| `tests/unit/recovery-config.test.ts` | test | P2 | 16 | todo | |
| `tests/unit/recovery-link.test.ts` | test | P2 | 223 | todo | |
| `tests/unit/recovery-session.test.ts` | test | P2 | 109 | todo | |
| `tests/unit/redirect.test.ts` | test | P2 | 32 | todo | |
| `tests/unit/refund-allocation.test.ts` | test | P2 | 222 | todo | |
| `tests/unit/refund-auth-lockout-drain.test.ts` | test | P2 | 117 | todo | |
| `tests/unit/refund-auth-lockout-store.test.ts` | test | P2 | 130 | todo | |
| `tests/unit/refund-auth-lockout-worker.test.ts` | test | P2 | 103 | todo | |
| `tests/unit/refund-auth-lockout.test.ts` | test | P2 | 226 | todo | |
| `tests/unit/refund-fault-actions.test.ts` | test | P2 | 80 | todo | |
| `tests/unit/refund-fault-review.test.tsx` | test | P2 | 258 | todo | |
| `tests/unit/refund-ledger.test.ts` | test | P2 | 113 | todo | |
| `tests/unit/refund-migration-order.test.ts` | test | P2 | 23 | todo | |
| `tests/unit/refund-migration-source.test.ts` | test | P2 | 71 | todo | |
| `tests/unit/refund-service.test.ts` | test | P2 | 223 | todo | |
| `tests/unit/registration-approval-actions.test.ts` | test | P2 | 395 | todo | |
| `tests/unit/registration-approval-capabilities.test.ts` | test | P2 | 7 | todo | |
| `tests/unit/registration-approval-components.test.ts` | test | P2 | 313 | todo | |
| `tests/unit/registration-approval-messages.test.ts` | test | P2 | 100 | todo | |
| `tests/unit/registration-approval-money.test.ts` | test | P2 | 63 | todo | |
| `tests/unit/registration-approval-page.test.ts` | test | P2 | 324 | todo | |
| `tests/unit/registration-approval-payment-request-keys.test.ts` | test | P2 | 48 | todo | |
| `tests/unit/registration-approval-read.test.ts` | test | P2 | 357 | todo | |
| `tests/unit/registration-approval-request-keys.test.ts` | test | P2 | 24 | todo | |
| `tests/unit/registration-approval-status-page.test.ts` | test | P2 | 248 | todo | |
| `tests/unit/registration-approval-status-route.test.ts` | test | P2 | 115 | todo | |
| `tests/unit/registration-approval-validation.test.ts` | test | P2 | 155 | todo | |
| `tests/unit/registration-hero.test.ts` | test | P2 | 734 | todo | |
| `tests/unit/registration-issue-actor.test.ts` | test | P2 | 34 | todo | |
| `tests/unit/registration-links-actions.test.ts` | test | P2 | 419 | todo | |
| `tests/unit/registration-links-dialog.test.ts` | test | P2 | 685 | todo | |
| `tests/unit/registration-links-flexible-ui.test.ts` | test | P2 | 296 | todo | |
| `tests/unit/registration-links-flexible.test.ts` | test | P2 | 132 | todo | |
| `tests/unit/registration-links-grace.test.ts` | test | P2 | 134 | todo | |
| `tests/unit/registration-links-manager.test.tsx` | test | P2 | 64 | todo | |
| `tests/unit/registration-links-open.test.ts` | test | P2 | 190 | todo | |
| `tests/unit/registration-links-page.test.ts` | test | P2 | 226 | todo | |
| `tests/unit/registration-links-read.test.ts` | test | P2 | 403 | todo | |
| `tests/unit/registration-links-token.test.ts` | test | P2 | 100 | todo | |
| `tests/unit/registration-links-validation.test.ts` | test | P2 | 154 | todo | |
| `tests/unit/renewal-migration.test.ts` | test | P2 | 124 | todo | |
| `tests/unit/renewal-projection.test.ts` | test | P2 | 187 | todo | |
| `tests/unit/renewal-service.test.ts` | test | P2 | 201 | todo | |
| `tests/unit/reports-a11y-s73.test.tsx` | test | P2 | 248 | todo | |
| `tests/unit/reports-drilldown-pager.test.tsx` | test | P2 | 469 | todo | |
| `tests/unit/reports-drilldown.test.tsx` | test | P2 | 556 | todo | |
| `tests/unit/reports-pager-design-gate.test.tsx` | test | P2 | 191 | todo | |
| `tests/unit/reports-pager-validation.test.ts` | test | P2 | 511 | todo | |
| `tests/unit/reports-view.test.tsx` | test | P2 | 284 | todo | |
| `tests/unit/retention-purge-clocks.test.ts` | test | P2 | 41 | todo | |
| `tests/unit/retention-purge-idempotency.test.ts` | test | P2 | 22 | todo | |
| `tests/unit/s14-draft-copy-review.test.ts` | test | P2 | 69 | todo | |
| `tests/unit/s50-exercise-resolution-migration.test.ts` | test | P2 | 118 | todo | |
| `tests/unit/sales-projection-ui.test.tsx` | test | P2 | 301 | todo | |
| `tests/unit/second-local-stack.test.ts` | test | P2 | 169 | todo | |
| `tests/unit/server-log-capture-state.test.ts` | test | P2 | 28 | todo | |
| `tests/unit/server-log-privacy.test.ts` | test | P2 | 22 | todo | |
| `tests/unit/shell-navigation.test.ts` | test | P2 | 37 | todo | |
| `tests/unit/showcase-gate.test.ts` | test | P2 | 19 | todo | |
| `tests/unit/size-report.test.ts` | test | P2 | 35 | todo | |
| `tests/unit/size-workers.test.ts` | test | P2 | 58 | todo | |
| `tests/unit/spec-consistency.test.ts` | test | P2 | 441 | todo | |
| `tests/unit/staff-display-name.test.ts` | test | P2 | 129 | todo | |
| `tests/unit/staff-display-names.test.ts` | test | P2 | 72 | todo | |
| `tests/unit/staff-notifications-bell-count.test.tsx` | test | P2 | 131 | todo | |
| `tests/unit/staff-notifications-locale.test.tsx` | test | P2 | 87 | todo | |
| `tests/unit/staff-notifications.test.tsx` | test | P2 | 1079 | todo | |
| `tests/unit/staff-reset-hook.test.ts` | test | P2 | 192 | todo | |
| `tests/unit/staff-reset.test.ts` | test | P2 | 261 | todo | |
| `tests/unit/strike-review-numerals.test.tsx` | test | P2 | 68 | todo | |
| `tests/unit/strike-review-ui.test.tsx` | test | P2 | 132 | todo | |
| `tests/unit/subscription-expired-notice.test.tsx` | test | P2 | 103 | todo | |
| `tests/unit/subscription-expiry-notices-ui.test.tsx` | test | P2 | 624 | todo | |
| `tests/unit/supabase-api-key-headers.test.ts` | test | P2 | 42 | todo | |
| `tests/unit/supabase-status-safe.test.ts` | test | P2 | 203 | todo | |
| `tests/unit/t068-legacy-inventory.test.ts` | test | P2 | 150 | todo | |
| `tests/unit/t091-text-cap-migration.test.ts` | test | P2 | 67 | todo | |
| `tests/unit/telegram-webhook-route.test.ts` | test | P2 | 59 | todo | |
| `tests/unit/template-assign-wizard.test.tsx` | test | P2 | 236 | todo | |
| `tests/unit/terms-card.test.tsx` | test | P2 | 69 | todo | |
| `tests/unit/terms-consent.test.ts` | test | P2 | 77 | todo | |
| `tests/unit/tokens-contrast.test.ts` | test | P2 | 83 | todo | |
| `tests/unit/tokens-css.test.ts` | test | P2 | 79 | todo | |
| `tests/unit/trainer-checkins-ui.test.tsx` | test | P2 | 942 | todo | |
| `tests/unit/worker-secrets-file.test.ts` | test | P2 | 112 | todo | |
| `tests/unit/workforce-finalize-ui.test.tsx` | test | P2 | 165 | todo | |
| `tests/unit/workforce-report-dispute-actions.test.ts` | test | P2 | 82 | todo | |
| `tests/unit/workforce-report-points-actions.test.ts` | test | P2 | 249 | todo | |
| `tests/unit/workforce-report-points-ui.test.tsx` | test | P2 | 567 | todo | |
| `tests/unit/workforce-report.test.tsx` | test | P2 | 1170 | todo | |
| `tests/unit/workforce-sales-funnel.test.tsx` | test | P2 | 243 | todo | |
| `tests/unit/workforce-strikes-service.test.ts` | test | P2 | 115 | todo | |
| `tests/unit/workout-ai-prompt.test.ts` | test | P2 | 145 | todo | |
| `tests/unit/workout-alternatives-ui.test.tsx` | test | P2 | 201 | todo | |
| `tests/unit/workout-assignment-state-visibility.test.tsx` | test | P2 | 172 | todo | |
| `tests/unit/workout-assignment.test.ts` | test | P2 | 241 | todo | |
| `tests/unit/workout-authorization.test.ts` | test | P2 | 488 | todo | |
| `tests/unit/workout-copy-prompt-route.test.ts` | test | P2 | 189 | todo | |
| `tests/unit/workout-copy.test.ts` | test | P2 | 100 | todo | |
| `tests/unit/workout-document-property.test.ts` | test | P2 | 269 | todo | |
| `tests/unit/workout-document.test.ts` | test | P2 | 354 | todo | |
| `tests/unit/workout-draft-publish-bar.test.tsx` | test | P2 | 210 | todo | |
| `tests/unit/workout-entry-prescriptions.test.ts` | test | P2 | 102 | todo | |
| `tests/unit/workout-excel-export.test.ts` | test | P2 | 467 | todo | |
| `tests/unit/workout-exercise-picker.test.tsx` | test | P2 | 318 | todo | |
| `tests/unit/workout-exercise-resolution.test.ts` | test | P2 | 184 | todo | |
| `tests/unit/workout-export-goldens.test.tsx` | test | P2 | 619 | todo | |
| `tests/unit/workout-export-guards.test.ts` | test | P2 | 84 | todo | |
| `tests/unit/workout-export-reader.test.ts` | test | P2 | 265 | todo | |
| `tests/unit/workout-export-route-goldens.test.tsx` | test | P2 | 467 | todo | |
| `tests/unit/workout-f17-showcase.test.tsx` | test | P2 | 200 | todo | |
| `tests/unit/workout-id-remap.test.ts` | test | P2 | 193 | todo | |
| `tests/unit/workout-live-video.test.ts` | test | P2 | 49 | todo | |
| `tests/unit/workout-performance-benchmark.test.ts` | test | P2 | 31 | todo | |
| `tests/unit/workout-prescription-ui.test.tsx` | test | P2 | 362 | todo | |
| `tests/unit/workout-prescription-validation.test.ts` | test | P2 | 127 | todo | |
| `tests/unit/workout-print-route.test.ts` | test | P2 | 159 | todo | |
| `tests/unit/workout-print-view.test.tsx` | test | P2 | 325 | todo | |
| `tests/unit/workout-schema-registry.test.ts` | test | P2 | 52 | todo | |
| `tests/unit/workout-template-manager.test.tsx` | test | P2 | 174 | todo | |
| `tests/unit/workout-volume-ui.test.tsx` | test | P2 | 227 | todo | |
| `tests/unit/workout-volume.test.ts` | test | P2 | 165 | todo | |
| `tsconfig.json` | config | P1 | 32 | static-pass | static pass A/C |
| `vendor/glisse/LICENSE` | vendored | excluded-vendored | 21 | excluded | |
| `vendor/glisse/NOTICE.md` | vendored | excluded-vendored | 8 | excluded | |
| `vendor/glisse/README.md` | vendored | excluded-vendored | 34 | excluded | |
| `vendor/glisse/dist/index.cjs` | vendored | excluded-vendored | 2687 | excluded | |
| `vendor/glisse/dist/index.d.cts` | vendored | excluded-vendored | 102 | excluded | |
| `vendor/glisse/dist/index.d.ts` | vendored | excluded-vendored | 102 | excluded | |
| `vendor/glisse/dist/index.js` | vendored | excluded-vendored | 2677 | excluded | |
| `vendor/glisse/dist/styles.css` | vendored | excluded-vendored | 1083 | excluded | |
| `vendor/glisse/package.json` | vendored | excluded-vendored | 55 | excluded | |
| `vitest.config.ts` | config | P1 | 14 | static-pass | static pass A/C |
| `vitest.integration.config.ts` | config | P1 | 13 | static-pass | static pass A/C |
| `workers/cron/src/account-deletion.ts` | worker | P1 | 328 | static-pass | static pass A/C |
| `workers/cron/src/branding-gc.ts` | worker | P1 | 101 | static-pass | static pass A/C |
| `workers/cron/src/drain.ts` | worker | P1 | 245 | static-pass | static pass A/C |
| `workers/cron/src/fx-snapshot-resolver.ts` | worker | P1 | 233 | static-pass | static pass A/C |
| `workers/cron/src/handlers.ts` | worker | P1 | 134 | static-pass | static pass A/C |
| `workers/cron/src/index.ts` | worker | P1 | 87 | static-pass | static pass A/C |
| `workers/cron/src/po-export-expiry.ts` | worker | P1 | 39 | static-pass | static pass A/C |
| `workers/cron/src/refund-auth-lockout.ts` | worker | P1 | 142 | static-pass | static pass A/C |
| `workers/cron/src/rpc.ts` | worker | P1 | 59 | static-pass | static pass A/C |
| `workers/cron/src/types.ts` | worker | P1 | 10 | static-pass | static pass A/C |
| `workers/cron/wrangler.jsonc` | worker | P1 | 10 | static-pass | static pass A/C |
| `wrangler.jsonc` | config | P1 | 12 | static-pass | static pass A/C |
