# FR-005 intake destination evidence

Migration `20270128130000_fr005_intake_destination_excludes_checkins.sql` was applied to the isolated Stack S96 database. It changes only `public.read_client_intake_destination()` and retains its return shape, security-definer settings, search path, and authenticated grant.

S96 verification from `D:/wt/s93-po-live`:

- `client-intake-destination.test.ts`: 1 passed (check-in only, intake only, and intake plus check-in).
- `arch003-intake-selection-read.test.ts`: 3 passed.
- `function-drift-guard.test.ts` via `integration-mutants`: 1 passed; the guard restores the function from the new migration.
- `rls-catalog.test.ts`: 80 passed.

Total: 85 tests passed. Stack B was not started or reset; the W23 task instructions restrict this verification to Stack S96.
