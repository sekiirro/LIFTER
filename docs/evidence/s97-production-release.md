# S97 production release — 2026-12-22

## Observed release

- `https://lifterclub.io` runs `445797c6c1682e6a748b674376d9301e71900bc6`, deployed 2026-12-21 22:35–22:48 UTC. Previous release: `62bd7bedc81c55c7fc2f9b45b8a438cd32f3b818` on 2026-12-17. Main CI was green.
- Production Supabase: `lifter-prod`, project ref `aaxswvjjxdmwbhgcgjyo`; `sakvtstauikdrlthhlij` is not production. Sixteen migrations (`20270201000000` through `20270221000000`) applied; 562 applied, zero pending.
- GitHub Actions web run `50916089444`, Cloudflare `lifter-web` version `55d32591` (previous `dc5256a5`). Cron run `50917413577`, `lifter-cron` version `f99a1f1a` (previous `92962d81`).
- Hosted Auth custom access-token hook `public.custom_access_token_hook` re-enabled for refund lockout. Exact redirect allowlist: `https://lifterclub.io/auth/recovery?locale=en`, `https://lifterclub.io/auth/recovery?locale=ar`, `https://lifterclub.io/auth/confirm`, `https://lifterclub.io/auth/callback`; no wildcard. Email rate 30/hour; OTP expiry 3600 seconds. SMTP remains Resend `smtp.resend.com:465`, sender `auth@lifterclub.io` / `LIFTER Club`; send-email hook disabled.
- Six Barebone Auth templates and EN/AR subjects applied with `npm run auth:templates` (`scripts/auth/deploy-email-templates.mjs`) and verified 12/12. Pre-change backup: `C:/Users/NEW LAP/.lifter/runs/s97/release/templates-backup`.
- F15 form-delivery pg_cron scheduler installed but not activated; separate PO decision required.

Release record: `C:/Users/NEW LAP/.lifter/runs/s97/release/RELEASE-LOG.md`; S97 STOP 4 plan and T21–T24 reports: `C:/Users/NEW LAP/.lifter/runs/s97/stop4/`. This is an observed release, not approval for future production changes.

## Open work and boundaries

- PO: add DMARC TXT `_dmarc.lifterclub.io` = `v=DMARC1; p=none; rua=mailto:dmarc@lifterclub.io`; DNS-write credentials are unavailable. Verify first real login with hook enabled (rollback: disable hook in dashboard), EN/AR invite and recovery delivery, and Resend domain status (domain-read key unavailable).
- Licensing for 18 21st.dev components, Bencho holder and Halaska year, and changing the currently PUBLIC repository to PRIVATE are exclusively PO-owned. The SF fonts committed to the public repo in #560 were explicitly PO-approved; original fonts are archived at `D:/lifter-archive/fonts-sf-originals`.
- Backups were deferred for this release because there are no real clients. Complete and verify DB plus Storage backup and restore before real clients. Existing readiness gates remain open unless all of their criteria are individually evidenced; release alone is not a general go-live sign-off.
- For deferred engineering work see [S97 follow-ups](../../backlog/s97-followups.md) and [flaky tests](../../backlog/flakes.md).
- Future deployments use `.github/workflows/deploy.yml`, `deploy-web` or `deploy-cron`, `ref_sha` and the production environment approval. No deployment, merge or production change without explicit PO approval.
