# Baseline — main @ b5614e5 (2026-12-13)

Environment: Linux cloud container, Node v24.24.0, npm 11.21.3, `npm ci` from package-lock.json
(install scripts for esbuild/unrs-resolver/workerd not approved by npm allowScripts; build still passed).
Local Supabase via CLI 2.122.0 (same as CI), Docker, all 413 migrations applied cleanly.

| Check                                 | Result                                    | Time  |
| ------------------------------------- | ----------------------------------------- | ----- |
| `npm run typecheck`                   | pass                                      | 55 s  |
| `npm run lint` (max-warnings 0)       | pass                                      | 38 s  |
| `npm run format:check`                | pass                                      | 27 s  |
| `npm run check:migration-timestamps`  | pass (413, 11 documented exceptions)      | <1 s  |
| `npm test` (vitest unit)              | 4900 passed, 6 failed of 4906 (434 files) | 130 s |
| `npm run build` (next build)          | pass                                      | 70 s  |
| `npm run check:secrets` (after build) | pass                                      | <1 s  |
| `supabase start` + migrations         | pass                                      | 139 s |
| Integration: catalog* + p7* suites    | 43 files, 386 passed, 1 expected-fail     | 111 s |

The 6 unit failures are all in `tests/unit/backup-dpapi-launcher.test.ts`; they need PowerShell
(`pwsh`), which this container doesn't have. Environment-only, not a code regression.

## npm audit (2026-12-13)

- Production deps: 8 advisories (2 high, 6 moderate), all through `exceljs@4.4.0`
  (`unzipper` zip-slip, `archiver`/`glob`/`uuid`). LIFTER uses exceljs only to _write_ exports
  (lib/plans/nutrition/export.ts, lib/workout-planner/excel-export.ts), never to read uploaded
  archives, so the zip-slip path isn't reachable today. `npm audit fix --force` would downgrade
  exceljs to 1.7.0 (breaking).
- All deps: 25 (1 critical, 6 high, 18 moderate). The critical is `cross-spawn` (Windows-only
  command injection) via dev tooling; highs include `happy-dom` (test env), `wrangler`/`miniflare`/`ws`
  (dev). None ship in the Worker bundle.
