# LIFTER full-repo audit — handoff (resumable state)

- Branch: `audit/full-repo-hardening-2026-12`, based on `main` @ b5614e5.
- Scope (PO, 2026-12-13): code on GitHub main only; front-end/UI audit deferred to a separate task;
  no production Supabase/Cloudflare changes, no deploys, no merge. Anything that must be applied to
  production is listed under "Production actions" below.
- Governance note: docs/08-agent-workflow.md says Claude does no repo writes; the PO's 2026-12-13
  request for this audit explicitly asks for fixes on a branch + draft PR, which this branch follows.

## Phase status

| Phase                                    | State                                                                                                             |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 1. Discovery, inventory, coverage ledger | done (COVERAGE-LEDGER.md)                                                                                         |
| 1. Baseline (tests/lint/typecheck/build) | done (BASELINE.md)                                                                                                |
| 2. Security                              | static pass done; headers/cookies, CI classifier, error text, payroll after-approval flag fixed; rest in progress |
| 3. Database / RLS                        | automated catalog checks done (PHASES-3-5-NOTES.md)                                                               |
| 4. Architecture / code quality           | static checks done (PHASES-3-5-NOTES.md)                                                                          |
| 5. Performance                           | index checks done (PHASES-3-5-NOTES.md)                                                                           |
| 6. Fixes, verification, draft PR         | not started                                                                                                       |

## Where to resume

Local test stack: `supabase start` (CLI 2.122.0) then
`eval "$(supabase status -o env | sed 's/^/export /')"; export LIFTER_SUPABASE_STACK=a`
and `npx vitest run --config vitest.integration.config.ts --configLoader=runner <files>`.

Detailed findings are kept outside this public repository until fixed (the repo is public);
the PO has the full reports. Next step: fix the confirmed findings one by one, each with a
failing test first.

## Production actions (not applied)

- Migration 20270101005000_audit_payroll_after_approval_flag.sql ships with this branch (read-only
  change to p7_get_payroll_month; no data change).
- Further production steps are listed in the private handoff.

## PO decisions

- 2026-12-14: Telegram webhook and worker routes stay blocked by middleware until Telegram goes
  live. When it does, add only the two exact paths to the public list and keep the secret checks.

## Cloudflare security-audit skill pass (2026-12-15)

A second, tool-driven pass with Cloudflare's security-audit skill reviewed every source unit of `main`
(b5614e5). Its working files and findings are kept private, outside this repository. The run is
complete; any fix that comes from it waits for the product owner's decision.
