# Provenance: kemiljk__color-picker

- Source URL: https://21st.dev/@kemiljk/components/color-picker (21st component id 46041, "Color Picker", demo "Accent color"; upstream repo https://github.com/kemiljk/kernel-ui)
- Retrieved: 2026-12-08 via paid CLI `env -u API_KEY_21ST npx -y @21st-dev/cli get 46041 --json` (P18W lane, S93-PO-11 / W9 sourcing, approved on selection per S93-PO-16); original in `~/.lifter/p9/s91/src/kemiljk__color-picker/`.
- Missing upstream utility modules retrieved 2026-12-08 byte-identical from `github.com/kemiljk/kernel-ui` (`main` branch):
  - `packages/react/src/utils/polymorphic.ts` -> `commit-a/upstream/color-picker-utils/polymorphic.ts` (`SHA256: D23EC085F7F9275EE6ADAE7247193CBC3CAC42584C88B534D6AE647D1E9ADB52`)
  - `packages/react/src/utils/useControllableState.ts` -> `commit-a/upstream/color-picker-utils/use-controllable-state.ts` (`SHA256: B1766BF2481C73BD5EC48E096A74526BB4C8E4E3AFEDE1600EA977C3B07D5DBC`)
  - `packages/react/src/utils/changeDetails.ts` -> `commit-a/upstream/color-picker-utils/changeDetails.ts` (`SHA256: F3D826235ACCC2F884097F0038D96161C1B6384B4A19207F066FDD400BD63BA0`)
  - `packages/react/src/components/ColorPicker/ColorPicker.module.css` -> `commit-a/upstream/color-picker-utils/color-picker.module.css` (`SHA256: B600192983D90629B027EC841D111FAB7CD4DDE6BEAE65B6BFEDBC43227E6990`)
  - `packages/styles/src/tokens.css` -> `commit-a/source/kernel-tokens.css` (harness-only CSS tokens for `/dev/vendor/kemiljk__color-picker`)
  - `LICENSE` -> `commit-a/source/kernel-ui-LICENSE`
- Author/library: kemiljk (Karl Koch, `@kernelui-lib`, https://github.com/kemiljk/kernel-ui).
- Licence: MIT License (`Copyright (c) 2026 Karl Koch`, confirmed in `commit-a/source/kernel-ui-LICENSE`).
- Manifest status: S93-PO-11 addition (pending PO review), COMPONENT-MANIFEST row C59.
- Commit A: `commit-a/source/get.json` is the byte copy of the CLI response; `commit-a/upstream/component.tsx` and `demo.tsx` hold componentCode and demoCode verbatim; `commit-a/upstream/color-picker-utils/*` holds the exact upstream modules from `kemiljk/kernel-ui`.
- Pinned npm dependencies: none (React only).
- Adaptation (Commit B) and delta table: `DELTA-P18W.md`.
