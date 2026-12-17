# Provenance: joyco__file-dropzone

- Source URL: https://21st.dev/@joyco/components/file-dropzone (21st component id 19201, "File Dropzone", demo Default; upstream registry https://registry.joyco.studio/r/file-dropzone.json)
- Retrieved: 2026-12-08 via paid CLI `env -u API_KEY_21ST npx -y @21st-dev/cli get 19201 --json` (P18W lane, S93-PO-11 / W9 sourcing, approved on selection per S93-PO-16); original in `~/.lifter/p9/s91/src/joyco__file-dropzone/`.
- Missing upstream hook module retrieved 2026-12-08 byte-identical from `https://registry.joyco.studio/r/file-dropzone.json` (`registry/hooks/use-file-upload.tsx`):
  - `commit-a/upstream/file-dropzone-utils/use-file-upload.tsx` (`SHA256: 3536F8CD2D4CE35C32B20006635CF02F4D75B134F645DDDC841B87C57A2B64AB`)
  - `commit-a/source/joyco-registry-file-dropzone.json` (raw registry JSON snapshot)
- Author/library: joyco, imported from registry.joyco.studio (JOYCO).
- Licence: not stated in the retrieved payload; local product integration only, blocked for external redistribution until upstream licence evidence is confirmed.
- Manifest status: S93-PO-11 addition (pending PO review), COMPONENT-MANIFEST row C60.
- Commit A: `commit-a/source/get.json` is the byte copy of the CLI response; `commit-a/upstream/component.tsx` and `demo.tsx` hold componentCode and demoCode verbatim; `commit-a/upstream/file-dropzone-utils/use-file-upload.tsx` holds the exact upstream hook from `registry.joyco.studio`.
- Pinned npm dependencies: lucide-react (already in package.json).
- Adaptation (Commit B) and delta table: `DELTA-P18W.md`.
