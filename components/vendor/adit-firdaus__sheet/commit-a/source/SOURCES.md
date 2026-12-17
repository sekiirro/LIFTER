# C25 Sheet upstream CSS provenance

- File: `deps/Sheet.css` (retrieved byte-for-byte; no edits)
- SHA-256: `8acaeb82e6f5170b70fdd506cfacce91f62e493abcb70d6a6a2378bb54a63fed`
- Size: 7,658 bytes
- Upstream raw URL: https://raw.githubusercontent.com/adit-firdaus/may-ui/394e6a6f5ac1813ff8b5ab8ae1c9d94060a53da2/src/components/Sheet/Sheet.css
- Repository: https://github.com/adit-firdaus/may-ui
- Pinned commit: `394e6a6f5ac1813ff8b5ab8ae1c9d94060a53da2` (master at retrieval; 2026-12-05)
- Component entry at the same commit: `src/components/Sheet/index.ts` imports `./Sheet.css?inline` and passes it to `mayStyled('Sheet', SheetBase, componentCss)`.
- Retrieval: HTTP 200 from the raw GitHub URL. SHA-256 computed from the saved file.

## 21st lookup

- Page: https://21st.dev/@adit-firdaus/components/sheet (HTTP 200)
- CLI: `env -u API_KEY_21ST npx -y @21st-dev/cli@latest get 43698 --json`; author search `npx -y @21st-dev/cli@latest search sheet --author adit-firdaus --limit 50 --json`.
- The author search lists demo variants 43698 (Edge drawer sheet) and 43699 (Non-dismissible confirmation sheet). Both `get` payloads return component/demo code, empty registry dependencies, and no CSS file. The two demo variants share the same component code.
- The source CSS was retrieved from the author's implementation repository; no CSS was reconstructed from the registry payload.