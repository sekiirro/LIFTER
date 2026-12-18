# Provenance: animate-ui__typing-text

- Source URL: https://animate-ui.com/docs/primitives/animate-ui/typing-text
- Registry URL: https://animate-ui.com/r/primitives-texts-typing.json
- Demo URLs: https://animate-ui.com/r/demo-animate-ui-typing-text.json, https://animate-ui.com/r/demo-primitives-texts-typing.json
- Retrieved: 2026-12-05 (retrieved unmodified into `C:/Users/NEW LAP/.lifter/p9/s91/src/animate-ui__typing-text/`; byte-identical copy in `commit-a/source/`)
- Registry id / version: `primitives-texts-typing` / `demo-animate-ui-typing-text` (supersedes `skiper__skiper106` per S91-PO-9 item 2 / LOG-TT-1)
- Licence: MIT (Animate UI / `@animate-ui/react`)
- Commit A (S91 P02 Neon pass): `commit-a/source/` holds the exact unmodified registry JSON payloads (`primitives-texts-typing.json` sha256 `bd230c37eaa2...`, `demo-animate-ui-typing-text.json` sha256 `0c5c68d78ea4...`, `demo-primitives-texts-typing.json` sha256 `92f6269d0bf1...`, `deps/hooks-use-is-in-view.json` sha256 `e2dbbce6f82c...`, `deps/lib-get-strict-context.json` sha256 `0e9e369d7d47...`). `commit-a/upstream/` holds the extracted source files byte-for-byte with zero edits.
- Upstream files:
  - `registry/primitives/texts/typing/index.tsx`
  - `demos/animate-ui/typing-text.tsx`
  - `registry/demo/primitives/texts/typing/index.tsx`
  - `registry/hooks/use-is-in-view/index.tsx`
  - `registry/lib/get-strict-context/index.tsx`
- Registry dependencies (vendored in `commit-a/source/deps/`): `["@animate-ui/v1/hooks-use-is-in-view", "@animate-ui/v1/lib-get-strict-context"]`
- Pinned npm dependencies (from package.json/lockfile):
  - `motion` (exact installed version in `package-lock.json`)
- Fidelity harness: `/dev/vendor/animate-ui__typing-text` (dev only; `notFound()` in production) renders the upstream demo; import specifiers are rewritten ONLY in the harness copy under `app/dev/vendor/_gen/animate-ui__typing-text/`, never in `commit-a/`.
- Adaptation (Commit B): `components/auth/TypingTextHeadline.tsx` (delta table in `evidence/P02/delta-tables.md`).
