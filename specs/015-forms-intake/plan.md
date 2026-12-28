> Lab adoption note (2026-12-22): Historical design guidance in this document is superseded by `docs/lifter-design-v5/` for Lab design work. Functional behavior, tenant customization, backend, security, business requirements and historical evidence remain in force; this note does not change deployed defaults.

# Implementation Plan: F15 — Forms/Intake

**Branch**: `015-forms-intake` | **Date**: 2026-10-29 | **Spec**: [spec.md](spec.md)

**Plan status**: Base plan approved by PO 2026-10-29 (session 13); S14 amendment reflects binding decisions dated 2026-10-30. This documentation update is not a new implementation/merge approval.

## S32 scope — migration collision and PO-approved F15 intake review

S32-PO-3 authorizes renaming only the conflicting F15 slider-validator migration to a unique valid version, preserving the F16 migration on #43, reconciling Stack D migration history without replaying SQL, and rerunning gates. Task T055 covers the rename, filename consumer, Stack D read/repair/readiness proof and timestamp uniqueness scan; it uses the existing slider validation contract (FR-004/006/007/026/036/037).

S32-PO-5 approves B01, B06, T03, T08, N07, N08, N11 and N12 as listed in `spec.md`, including exact English labels where supplied. S32-PO-8 Q5 authorizes the 2–6 values in both locales. S32-PO-8 Q6 supplies exact N07 English timing strings and authorizes dynamic options. S33-PO-3 now approves Arabic T03 labels exactly `2`, `3`, `4`, `5`, `6` (Western digits) and Arabic N07 dynamic label `الوجبة رقم {number}`; English T03/N07 copy remains unchanged. T061 records this PO clarification, updates the spec and analyzes the scope before implementation. T062 implements the approved Arabic-only copy with RED-first exact-string unit tests and updates the canonical/test fixtures and PO register. T063 verifies the rendered AR-RTL T03/N07 copy in light/dark at 390px and 1024px, with Bidi digit-order assertions, axe scans, screenshots, and evidence. T064–T070 track CodeRabbit corrections within existing F15 scope: server validation, SQL validator parity, Telegram link/delivery reliability, guarded RLS test harnesses, concurrency-test execution, and evidence encoding. All unrelated EN rows stay pending PO review.

T078 reconciles the F15 copy inventory with the exact S33-PO-3 Arabic approvals while preserving all unrelated pending rows. T079 strengthens the existing FR-025 T005 safety test and database boundary so provider diagnostics cannot become persisted job or dead-letter audit text; it uses a synthetic canary and a mutation check.

## S34 review remediation

The S34 tasks T080–T102 re-verify open CodeRabbit findings and apply only the explicit S34-PO-4..6 and PD-S34-NEW-01 decisions recorded in the PO decision register. Restack uses no-ff merge commits; no rebase or force push. Tasks with database behavior use Stack D only; changes to pushed migrations are prohibited except the single explicitly authorized S34-PO-6 edit to `20261112030100_f15_reject_autosave_after_submission.sql`. All new migration IDs must be checked across origin refs immediately before commit and push. Test changes are RED-first. Security findings require mutation evidence. No other product behavior, copy, permissions, defaults, or retention policy is authorized.

T080 applies NFKC then lowercase and the approved S32-PO-7 username set. T081–T085 and T087–T095 retain their round-2 scope. S34-PO-5=B resolves T086: a saved draft requires nonblank English `forms.name`; Arabic-only drafts are rejected, using the existing approved `forms.required` message key. S34-PO-4, S34-PO-6, and PD-S34-NEW-01 approve the exact English intake copy in T096. S34-PO-2 caps correction notes at the existing text bound (1,000 Unicode code points and 4 KiB UTF-8), checked before RPC and in a new forward migration. S34-PO-3 requires client-late alert evaluation to stop when the relationship closes, with related alert records handled by the lifecycle purge contract; implement by forward migration and tests. S34-PO-6 authorizes the only pushed-migration edit: change the named autosave migration to CREATE OR REPLACE FUNCTION and add per-question max_chars validation.

T090 covers correction-history GET authorization and filtering to the current assignment snapshot; it does not cover correction-write revision validation. T082 owns correction RPC validation against stale or unauthorized revision context. T091–T094 cover signup field-error handling, localized boolean history labels, RTL/LTR rendering of derived FormPreview labels, and copied-form reference integrity. T095 captures the real T03/N07 matrix at 390px, 1024px, and 1440px in AR-RTL/EN-LTR and light/dark, then aligns the evidence index exactly with the captures. This is evidence-only; it adds no visual or product decision.

**Input**: Feature specification from `specs/015-forms-intake/spec.md`. This is a plan, not implementation authorization; implementation starts only after PO plan approval.

## Summary

Build a tenant-scoped Forms/Intake engine around immutable published form versions and assignment snapshots, conflict-safe drafts, immutable submissions/corrections, distinct client-submission and D-03 Trainer-delivery deadlines, and channel-aware ID-only alerts: in-app always, Telegram for explicitly linked staff, and no email. S17 sets Your First Step as an ordinary editable default onboarding form in Forms. Previously supplied intake questions may be editable starter content; Workspace Owners may edit, replace, or select another onboarding form. Per-form audience and delivery timing follow Q3=D. Health guidance is minimal and contextual only where useful; there is no standalone health notice. Preserve F15 validation and authored requiredness, immutable published versions/snapshots, sex-dependent N12 mapping, read-only-source media derivatives, signup extension without T&C consent, post-Nutrition Terms consent, and Welcome flow. Implement approved audiences/recurrence; recurrence resumes after freeze without catch-up (F1). D1 design/security is approved by D-29: automatic server-validated erasure selects every answer value whose question is currently inapplicable under authoritative answers, across versions and its answer-change/access-view audit rows; legal hold defers and alerts; the process is idempotent, tenant-isolated, fail-closed, emits counts only to its control record, and never logs answer content. No person or service-role caller can directly trigger/delete. RET-3 requires all-copy purge within 30 days. The exact database migration remains blocked pending F12/F14 integration and verified Stack D. Client-late notices go immediately to authorized owners after the configured deadline passes without accepted submission; client-to-Trainer assignment/routing and the Trainer alert are deferred to F11/F12 under PDN-S39-F15-01. Preserve D-03 Trainer-late Q4 rules exactly. No role may correct after relationship end (Q1). No MVP attachment feature/storage. Real data and scheduler remain gated by retention review and authoritative P4 facts.

### S25-PO-8 and S25-R4 alert delivery plan

The PO approved In-App + Telegram, no Email, preservation of escalation rules and duplicate prevention, sensitive-data protection, and a disabled scheduler pending approval. In-app is mandatory for each authorized stage recipient. Telegram is an additional staff-only channel after one-time `/start` deep-link account linking; usernames do not establish identity. Link and webhook state uses hashed short-lived tokens, a verified webhook secret header and persisted chat IDs. Membership loss revokes the link; staff can unlink. Messages remain generic and link to the authorized in-app inbox. No client name, answer text or health data enters Telegram, jobs, audit or logs. Use a fake Telegram transport in tests; no test network calls. Server config key names are `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET`; values are managed outside the repository. Email is out of scope. Delivery idempotency is per occurrence/stage/recipient/channel. No migration activates the scheduler; separate PO approval is required.

## Technical Context

**Language/Version**: TypeScript (repository Node engine 24), SQL/PostgreSQL migrations
**Primary Dependencies**: Next.js App Router, React, Supabase Auth/SSR/PostgreSQL/RLS, existing `lib/auth`, `lib/i18n`, DESIGN.md components
**Storage**: PostgreSQL only for MVP Forms data; no Forms attachment storage. Hosted encryption and 30-day all-copy purge behavior require pre-production evidence.
**Testing**: Vitest unit/contract; isolated Supabase integration tests; Playwright/axe and rendered screenshots for UI. Tests are written first and observed RED before implementation.
**Target Platform**: LIFTER web application and PostgreSQL-backed Supabase deployment
**Project Type**: Next.js web application with SQL/RLS backend
**Performance Goals**: No numeric product latency promises. Approved bounds: 20 questions per section, 60 per form, 400 conditions, 16 per-question conditions, 4,000 evaluation steps, 131,072 definition bytes, 4,096 UTF-8 bytes per textual answer, 50 choices, and 262,144 answer-value JSON UTF-8 bytes per draft/submission. Short/long text maxima are 150/1,000 Unicode code points; a per-question `charLimit` may lower but never exceed its type maximum. Payload bytes sum serialized answer values only, excluding keys, envelope fields and transport framing. The worst-case valid form of 60 long answers × 1,000 four-byte code points measures 240,120 serialized bytes including the JSON string quotes and fits. New answer types and N7/N8 derived options remain subject to the same bounds; profile-bound and computed values are not client-editable answers. Measure and review autosave debounce/max-unsaved behavior before UI/publication ships.
**Constraints**: Sensitive health data; forced tenant RLS; two authorization walls; audited fail-closed reads; append-only versioning except the D-29 erasure exception; no browser persistence, cache, Realtime or service-role answer path; fixed Cairo D-03 calendar; no real-data alerting without complete P4 facts. D1 erasure is automatic and server-validated only; no human trigger or direct PO/WO/Trainer/Client/service-role delete. It deletes inapplicable answer values across versions and their answer-change/access-view audit rows only, never financial/authentication/authorization/security/unrelated audit; it is legal-hold defer+alert, idempotent, tenant-isolated and fail-closed. The control record stores counts only with no IDs; answer content is never logged; RET-3 purges all recoverable copies within 30 days.
**Scale/Scope**: Six user stories, FR-001-FR-040; Q3 audiences include all active workspace clients, joining/onboarding clients, searched specific clients, custom recurrence, and renewal actual-start triggers.

### BE-13 read-only sending-rules seam

Add one SECURITY DEFINER RPC returning the existing persisted per-form assignment-policy rows, approved client ID/name options, and a boolean derived from the existing `lifter-f15-alerts` cron job's presence and active state. Authorization mirrors `configure_intake_assignment_policy`: the existing PO/WO/Trainer `assign_intake_form` capability plus current workspace access; authenticated denied/unknown targets use the generic `not_found` shape and anonymous EXECUTE remains revoked. Read only; no audit/write side effects, policy changes, assignment creation, or scheduler activation. The typed server-only adapter consumes this RPC. S93-PO-16 withdraws PDN-S93-BE13-SOL-07: FR-037 nested conditions and budget-derived option sets are independently in scope for T162; this is not added to the read RPC scope.

## Constitution Check

- **I Strict Workspace Isolation**: pass by design only when every tenant relation uses `(workspace_id,id)`, forced RLS, current app authorization, generic foreign/nonexistent denials and cross-tenant negative tests.
- **II Immutable Financial Truth**: no financial writes. P2 reads only required F12 identities/facts and never changes subscriptions or ledgers.
- **III Least Privilege**: approved F15-1/F15-3/correction matrix; Sales denied; PO workspace action requires an explicit existing workspace; unknown capability strings deny.
- **IV Approved Scope**: F15-6's BRD-06 exception is recorded in the spec; no arbitrary rules, attachments, discipline or P4 behavior.
- **V Versioned Content**: immutable published versions, assignment snapshots, answer/submission/correction revisions.
- **VI Human-Governed Decisions**: alerts do not cause strikes, deductions, firing or compensation changes.
- **VII Privacy/Health Data**: no-store answers, IDs-only audit, fail-closed audited reads, redacted safe errors, encrypted backup gates, retention review.
- **VIII UI System**: existing components/tokens and bilingual authored content; every rendered UI brief appends the Frontend Design Gate and follows DESIGN.md.
- **IX Reliability**: idempotent assignment/save/submit/alert flows, concurrency controls, fixed D-03 and DST fixtures.

All checks are design requirements; none is runtime-verified by this DB-free planning lane. Re-check each gate after design and before release.

## Architecture and Unit Boundaries

The detailed ownership and DB classification is in [tasks.md](tasks.md). Body-fat source originals are documented, with source hashes, in [PROVENANCE.md](assets/body-fat/PROVENANCE.md); reproducible derivatives go under `public/images/body-fat/` (WebP/AVIF, max 2x display width, target <=150 KB). Original binaries are never committed. DB-dependent F15 units require the PO-approved **Stack D**, verified isolated from Stacks A/B/C and against latest merged F12/F14. Pure helpers, policy logic, media and component tests use no DB. No F15 integration run, migration, Docker or Supabase operation is part of this specification amendment.

### Default onboarding template and signup plan

- Your First Step is the ordinary editable default onboarding form in Forms. Previously supplied S14 questions may be initial editable starter content, not an invariant inventory; do not require all 26 parents or substantive section completeness. Workspace Owners may edit, replace, or select another onboarding form.
- Replace T009's old “wait for PO-supplied inventory” gate: content and rules are now specified. T009 remains dependent on the approved Builder/version pipeline and immutable assignment snapshots. Configure N7 maximum five meals and meal-timing choices as dependent data, N8 budget food lists as editable versioned options, N11 slider with 150-250ms motion and reduced-motion bypass, and N12 image cards last. The P4 N7 maximum-five rule is an explicit PO-approved deviation; canonical Arabic source remains unchanged.
- Forms use the normal Builder. Authors may add/remove/reorder sections and questions, revise bilingual copy/options/types/conditions/assets, and publish Draft → Preview → Publish. Published versions and assignment snapshots remain immutable; edits create a new version. Each form controls audience, trigger, delivery timing, recurrence and stop conditions under Q3=D.
- Signup is an F11 surface extension delivered by F15: preserve transactional Auth/link consumption, pending approval, no-session signup, and all existing F11 protections. Add DOB, three-part name, workspace-scoped unique normalized username, optional Telegram and sex as personal data. Signup creates the pending account without T&C consent; the unchecked required T&C consent with policy version/server timestamp is captured only at the post-Nutrition Terms Card; marketing remains separate and optional. The detailed cross-feature contract is `contracts/signup-extension.md`.
- Terms consent remains at the post-Nutrition Terms Card with an unchecked required box and no signup-time consent; marketing consent is separate and optional. There is no standalone health notice or acknowledgment. Use minimal contextual health guidance only where genuinely useful. Do not change Terms Card consent rules. Terms AR/EN wording and B06 sex labels were approved verbatim by S30-PO-1 Q2; remaining authored English translations stay pending unless a later PO record approves them.
- New F15 migration timestamps must be `20261104000000` or later, and strictly later than the complete F12/F14 migration sets actually merged at implementation time. This lower bound does not remove the requirement to re-inspect merged history. DB work uses Stack D only, after Stack D isolation and F12/F14 integration are verified; all other new S14 units are DB-free.

### Data/security boundaries

1. App/server routes derive actor and client identity from signed Auth context; client requests never supply client/workspace targets.
2. SQL/RLS independently checks tenant, client association, role capability and current membership. PO scope binds an explicitly existing `public.workspaces` row.
3. Every sensitive-answer/current-answer/history read uses one audited reader. Append IDs-only access evidence first; return no answer content if audit append fails. Direct table, embedding, PostgREST and unaudited RPC paths are denied.
4. Mutations append safe audit atomically. Audit contains identifiers and allow-listed operation codes only, never answer values, labels, authored text, correction notes, identity PII or request bodies.
5. Assignment snapshots and answer versions are immutable. Original submission/SLA facts never change after correction.

### Locking and idempotency

Use the existing F12 order whenever F12 rows are involved: **client → subscription → obligations/ledger**. P2 lock order is: **client → subscription → selected-form/assignment policy → assignment/SLA obligation → answer revision**, with authorization rechecked after every lock wait. Never acquire a P2 selection lock before a client/subscription lock. Keep audit append in the same transaction as the mutation. Stable operation keys bind canonical intent; independent unique constraints protect initial assignment, original submission and SLA against distinct-key races.

## Migration and Shared-Function Ordering

- F15 migrations must be `20261104000000` or later and strictly later than every F12 and F14 migration actually merged at implementation time, including later review fixes. Reinspect both full integrated histories before allocating any exact timestamp; this plan creates none.
- F15 DB work uses the PO-approved Stack D exception only, after verifying isolation from Stacks A/B/C and the latest F12/F14 shared contracts. Never use Stack A, Stack B or Stack C for this lane.
- Rebuild the full latest `audit_row_change()` body after F12 and F14 integration, preserving all mappings and scrubbed allow-lists; never copy a stale function body.

<!-- prettier-ignore-start -->
- Extend SQL `app_private.role_has_capability` and TypeScript `lib/auth/capabilities.ts` only after F12's Sales `approve_registration` removal and F14's `manage_branding` change are integrated. Add `assign_intake_form` for PO/WO/Trainer, deny Sales, and require bidirectional parity for known and unknown strings.
- Capability additions approved by architect; keep their shared SQL/TypeScript mappings pending final F14/F13 reconciliation:

  | Capability | Staff roles | Source and scope |
  | --- | --- | --- |
  | `assign_intake_form` | PO, WO, Trainer | F15-3; `spec.md` FR-022 and SC-017. Sales and unknown capabilities deny. |
  | `author_forms` | PO, WO, Trainer | F15-1; `spec.md` FR-004/030, SC-017, and the approved workspace builder operation matrix. Trainers may publish and retire workspace forms. Workspace membership is a separate check; global template governance is PO-only. |
  | `read_form_answers` | PO, WO, Trainer | `correction-matrix.md`, “Approved operations × roles × field classes”: current ordinary/sensitive answers and version history allow these staff roles in authorized workspace scope; Sales denies. PO scope requires an explicitly existing workspace. Clients read only their own assigned form through the client authorization path and are not granted this staff capability. PO final correction approval (2026-10-29) and Q1 relationship-end denial also apply. |

  These capability names and role sets are approved, but do not edit `role_has_capability` or `lib/auth/capabilities.ts` until F14 and F13 have merged and the full matrices can be reconciled.
<!-- prettier-ignore-end -->

- Extend `app_private.has_workspace_access` only from its latest integrated definition. PO global authority must additionally join a real existing workspace for workspace-scoped F15 actions.
- Preserve F12 `f12_guard_client_transition`, private approval-event contract, `client_self_status()`/client access contracts and F14 branding contract. Use forward-only migrations; do not replace shared functions from stale branches.

## Cross-Feature Dependencies and Integration Order

<!-- prettier-ignore-start -->
| Area | F15 dependency / owner seam | Required order / guard |
| --- | --- | --- |
| Shared tables/FKs | F11 client/Auth binding; F12 clients, subscriptions, approval event; P2-owned workspace-bound templates, assignments, answers, SLA, jobs and alerts | F11 identity and F12 schema/functions must be merged and inspected before DB design is finalized. Consume F13 entitlement projection for actual renewed-subscription service start (including freeze shifts) and frozen/inactive state. No financial payload reads. |
| Shared functions | `audit_row_change`, `role_has_capability`, `has_workspace_access`, F12 client guards/access helpers | F12 then F14 latest bodies first; F15 adds forward extensions only. |
| Capability TS/SQL | `lib/auth/capabilities.ts`, SQL `app_private.role_has_capability`; reconcile `author_forms`, `assign_intake_form`, and `read_form_answers` | Final shared mapping follows F12/F14/F13 merges; retain Sales/unknown denial and full SQL/TypeScript matrix parity. |
| i18n | `lib/i18n/messages/ar.ts`, `lib/i18n/messages/en.ts` | One i18n copy owner owns both shared message files; bilingual authored form content and the canonical Arabic fixture remain separate from UI chrome strings. |
| Dashboard/nav | `app/(app)/page.tsx`, authorized dashboard routes, `app/(client)/account/status/`, future intake routes | F12 status navigation remains intact; F15 registers only an existing authorized route, no guessed route or staff redirect. |
| Branding | F14-8 published workspace brand contract | F14 merge first; per-request scope, neutral fallback, no shared actor/workspace cache. No editor/storage copied into F15. |
| Alerts/delivery | P4 authoritative first-pair delivery facts; D4 client-late and existing Q4 D-03 policies; S25-PO-8 in-app/Telegram channels | Synthetic fixtures first; in-app always; Telegram only for explicitly linked staff. Late intake immediately notifies authorized owners. Client-to-Trainer assignment/routing and client-late Trainer alerts are deferred to F11/F12 under PDN-S39-F15-01; D-03 Trainer-late remains unchanged. Reauthorize at delivery/read; no email. Scheduler stays disabled pending PO activation approval. |
| Retention/CI | F11 owner-only `pg_cron` pattern; docs/13 readiness gates; encrypted backups | Reuse pattern without activation in migration. Retention is DECIDED: 30 days (client, audit, payment, refund, invoice data; S70-PO-3/4) with "PO states Egyptian legal advice was obtained" (S70-PO-3/4); all-copy/backup (PITR) evidence remains an open pre-production gate (`docs/13-production-readiness.md` BR-04) with T019/T025 UNTICKED. Private CI billing remains an external gate; do not change visibility. |
<!-- prettier-ignore-end -->

Merge readiness of F12 and F14 is not asserted by this plan; their latest integrated source must be revalidated at implementation time.

## OPEN Items, Exact Blocking Tasks, and Gates

<!-- prettier-ignore-start -->
| OPEN item | What it blocks |
| --- | --- |
| Remaining authored English translations | Only rows not approved by S31-R2/S32-PO-8 remain pending; do not invent or change them. Terms AR/EN and B06 sex labels are approved by S30-PO-1 Q2. The standalone health notice is superseded; minimal contextual health guidance may use the PO-given label where useful. |
| 30-day retention technical/legal review (including backup/PITR and exceptions) | Retention is DECIDED: 30 days (client, audit, payment, refund, invoice data; S70-PO-3/4) with "PO states Egyptian legal advice was obtained" (S70-PO-3/4); T019 evidence gathering and T025 production readiness remain UNTICKED pending the all-copies/backup proof (BR-04) for real client data and purge acceptance against hosted recoverable copies. S70-PO-5 resolves S70-R3-MCQ-1/2: clock start is closure/deletion for client, payment, refund and invoice data and creation for audit events; deletion pauses for records tied to an open refund/dispute and the 30 days restart when it is resolved. The legal basis stays recorded only as "PO states Egyptian legal advice was obtained" (S70-PO-3/4); implementing the hold in purge code is a pre-production item (docs/13 DP-08). Synthetic local/CI work may continue. |
| Authoritative P4 first-pair delivery and responsible-Trainer coverage | T016 synthetic alert engine can proceed; T017 real-data scheduler activation and T025 production readiness stay blocked. |
| Future attachment storage lifecycle | No MVP attachment task is authorized. FR-032 remains no attachment feature/storage until separately specified; future attachment implementation requires a new scoped decision/design and RET-2/3 proof. |
| D1 exact deletion migration | DB-dependent implementation task T029 is blocked pending F12/F14 merge and verified Stack D. The pure DB-free selector task T026 is unblocked under D-29; no SQL or database operation is part of this lane. |
<!-- prettier-ignore-end -->

## Project Structure

```text
specs/015-forms-intake/
├── plan.md
├── research.md
├── data-model.md
├── contracts/
│   ├── authorization-and-audit.md
│   ├── forms-api.md
│   ├── retention-and-alerts.md
│   └── signup-extension.md
├── fixtures/mandatory-intake-copy-ar.md
├── assets/body-fat/PROVENANCE.md
└── reports/S14-terms-draft.md
├── quickstart.md
├── tasks.md
└── checklists/analyze.md

lib/forms/                         # domain services, validation, dates, repositories
lib/auth/capabilities.ts           # shared TS capability parity
app/api/forms/                     # authorized server routes
components/forms/                  # authored and client form UI
supabase/migrations/               # forward F15 migrations after F12/F14
tests/unit/                        # no-DB invariants and UI units
tests/contract/                    # route/safe-response contracts
tests/integration/                 # isolated F15 stack only
tests/e2e/                         # rendered user journeys and Design Gate
```

**Structure Decision**: Extend the existing Next.js/Supabase application with bounded `lib/forms`, `app/api/forms`, and `components/forms` modules. Database authority remains in forward SQL/RLS migrations and explicit repositories; no separate service or attachment store is introduced.

## Complexity Tracking

D-29 approves a material Constitution VII expansion; the MINOR version bump to 1.4.0 follows the Constitution's semantic-version rule. D1's accepted loss of who-viewed evidence for the erased answer is recorded as a security consequence. The exact migration still requires F12/F14 merge and verified Stack D. Any missing DESIGN.md decision stops only its rendered-UI unit and is escalated through the Frontend Design Gate.

## S35 existing-PR remediation

S35 fixes only verified CodeRabbit/hosted-CI defects within existing F15 requirements. T101 pins integration Vitest to the runner config loader because the native loader's Vite source-map formatter replaces the actionable setup/test error with `code.charCodeAt`. T102 validates derived N08 budget choices at server boundaries. T103 validates correction answer keys against the assignment snapshot in the RPC. T104 client-to-Trainer assignment/routing and the client-late Trainer alert are deferred to the F11/F12 specification work under PDN-S39-F15-01; S36-01=A preserves the existing F12 client assignment as the future authoritative source. T105 preserves the approved three-nonempty-name-component contract in SQL. T106-T111 repair tests and historical operator/evidence documentation. T112 guards the existing signup field blur validation while submission is pending, with no visual/copy change. T113 aligns the existing approved EN copy in the spec and provisioned starter. T114 keeps DOB tests exercising the future-date rule with a stable far-future fixture.

S36 T136 repairs the F15 migration-source drift guard for both stacked heads. Prefer the localized N11 starter migration when present on B, then fall back to A's latest migration that defines the same function. This only restores test harness compatibility; it changes no product behavior or security checks.

### S36 N11 and ALERTS

T137 adds the exact S35-PO-3 N11 English feedback strings to the EN message catalog, preserves current Arabic feedback, and tests every inclusive boundary from 0 through 10. T138 records S35-PO-3 / S36-R7 timing and S38-PO-5 S36-01=A/S36-02=A: client-late means the configured submission deadline passes without an accepted submission, and authorized owner notifications remain immediate. Client-to-Trainer assignment/routing and the client-late Trainer alert are deferred by PDN-S39-F15-01 to the separate F11/F12 spec work; S36-01=A remains the future source rule. Existing D-03 Trainer-late behavior, the five-working-day plan deadline, WO day-five alert, PO day-seven escalation and deduplication remain distinct and unchanged.

## S40 existing-PR migration-order remediation

For PR #57, first apply the PO-approved filename-only migration rename after auditing all origin refs. Reconcile later main definitions against the approved F15 contracts under FR-004/006/008/024/025/038/039: each final function/policy/table definition must preserve main behavior and approved F15 behavior. Do not edit pushed SQL; use one forward migration only where a tested conflict requires it. Migration SQL must be replayed on the PO-approved Stack D, with before/after container StartedAt recorded. Security-definer/RLS changes require executed mutation/restore evidence. If approved behavior is genuinely in conflict, stop that item and request a PO decision.

## S40 F15 round-11 migration-order execution

Apply S40-PO-4's revised PDN-S40-03 mapping: retain only the SQL-proven minimal prefix at original versions, with per-file gate-check exceptions; restore those filenames with new `git mv` commits; preserve every pushed SQL blob; rename remaining migrations above main/all origin refs in original relative order; then use one all-refs-unique forward migration to reconcile main and approved F15 signup definitions. Verify with clean Stack D reset and migration replay, mutation/restore/diff evidence, and the three specified integration suites. Keep #58 and workflow files untouched.

## S40 F15 round-11 integration defects

Keep T115's approved F15 normalized username rule aligned with its transaction mutation regression; update the matcher to the current function source without weakening the assertion. Complete existing T117 within the single forward migration: provide the SQL slider-label validator referenced by the latest builder validator, keep its null/missing-middle checks, and prove the missing-middle mutation fails and restores. These changes repair existing FR-004/006/038/039 implementation and test drift; no new product behavior is introduced.

## S40 F15 round-13 CodeRabbit remediation

Task T140 implements the four already-approved fixes in S40-R17 on existing PR #57, without changing product scope: align the client-late helper, inbox allow-list and integration drift guard with SQL evaluation to immediate PO+WO notices with no client-late Trainer or +24h/+48h stages while preserving D-03 and binding the accepted-submission check to app_private.form_submissions; serialize owner-membership revocation at enqueue; add correction RPC per-answer UTF-8 byte and snapshot charLimit checks before insert; return {"status":"invalid"} for inconsistent N08 draft answers before write; document local ffmpeg libaom-av1/libwebp prerequisites without skipping tests. All SQL changes are forward-only, new versions are unique across all origin refs, and Stack D direct-RPC/integration verification plus SECURITY DEFINER mutation evidence is required. No open ambiguities remain for these architect-approved fixes.

### S41 round-16 follow-up (T142)

Address verified CodeRabbit findings in existing FR scope, using RED-first regression tests and forward-only database changes. PO-MCQ-2/3/4 are decided by S41-PO-12 and are implemented under T143. Refresh Analyze after any spec, plan, or task edit; verify touched integrations only on isolated Stack D and retain security mutation/restore evidence.

### S41-PO-12 approved behavior (T143)

Requirements: FR-017/018/035/038/039; success criterion SC-028.

Implement stale, unconsumed Terms-selection replacement by appending the current published version while retaining the prior selection as immutable history; preserve approval serialization and fail closed when no current version exists. Implement the seven-day client-late catch-up bound and legacy owner-stage de-duplication without changing D-03 Trainer-late behavior. Reject compact-empty usernames before invite/Auth consumption and reuse existing generic username feedback. Use forward-only migrations, RED/GREEN direct integration coverage on Stack D, and SECURITY DEFINER mutation/restore evidence. No user-visible copy changes.

### S47-PO-7 correction required-answer rule (T144)

Requirements: FR-013; success criterion SC-029. Preserve the PO wording exactly by source pointer and keep the architect mapping separately identified. Add a direct-RPC RED regression showing a required applicable answer can currently be cleared, plus a successful unrelated-field correction. Implement the rule in a new forward-only migration copied from the current function definition; do not edit or rename pushed migrations. A correction cannot clear a required applicable answer, and rejection returns the existing `invalid` result without state changes. Supplied values retain snapshot type/choice/range validation; unsupplied fields are not requiredness re-checked. Prove the check with a mutation that removes the clear-required guard and must fail. Scan every local/remote ref (T052), run `npm run check:migration-versions:remote`, and execute direct integration coverage before commit/push.

## S50 F15 explicit correction removals

T145 records the S49-PO-5 and S50-PO-2 decisions byte-exact and separates architect mappings. T146 is RED-first across the TypeScript validator and Stack A RPC integration, covering the S50-R12 invalid/success matrix, replay hashing and audit. T147/T148 make the TypeScript validator and new forward RPC migration identical for removal shape, snapshot question IDs, duplicate/count/conflict behavior, complete canonical request cap, and required-answer applicability. Preserve SECURITY DEFINER, empty `search_path`, owner, and grants. Before Stack A, check that node.exe has no Playwright/Next process and verify stack identity; never use Stack B/C/D. The existing RPC appends ordinary correction state even when no supplied value changes; this behavior is preserved. T149 defers any clear-answer control and its exact EN/Egyptian Arabic copy to a future PO MCQ; no copy is created in this PR.

## S51 verified review fixes (T151)

Within FR-013, re-evaluate correction staff role/capability and workspace access after acquiring the assignment row lock; a concurrent membership revocation while waiting must return the established `not_permitted` result without writes. Audit effective F15 SECURITY DEFINER writers for equivalent check-before-wait patterns; cover public Builder save, publish, copy and retire, and recheck after every idempotency, workspace-default, and resource lock that can wait. Within FR-004/030, preserve the existing retirement RPC result contract (success has no form definition) and let the persisted adapter represent that success. Use RED-first unit and controlled lock-race integration tests; execute database coverage on Stack A only after its current user releases it. No UI, copy, RPC contract, or new product behavior is introduced.

### S52-PO-1 retired-form assignment eligibility (T152-T153)

Requirements: FR-003/005; success criterion SC-018. Before every new assignment or occurrence is written, serialize on the same per-form lock used by retirement and evaluate the latest form-version status after acquiring that lock. Cover manual and all initial, audience, renewal, backfill, reconciliation, and recurring writers. A retired form yields no new assignment/occurrence; assignments serialized before retirement retain their existing snapshots. Inventory all effective SQL and application writers before editing. Add RED regressions per writer, including a recurring-policy case, a retirement-ordering case, and a preserved-snapshot case; implement the minimum guard in the relevant PR-only migration(s) without changing SECURITY DEFINER, empty `search_path`, owner, or grants. Prove each retirement guard with a mutation that removes it and causes its named regression to fail, then restore it. No user-visible copy or RPC response change is authorized. T153 refreshes Analyze, validates task/spec/contract/traceability links, and records final evidence; implementation acceptance is Stack A only after its busy and identity checks.

## S53 Greptile retirement-result compatibility (T154)

Requirements: FR-004/030; success criterion SC-030. Keep `FormsStaffAdapter.retire` assignable to the established `FormsStaffResult` so stacked callers can safely access `result.form.id`. The retirement RPC contract is unchanged and its success payload has no definition. After an exact successful acknowledgement, read `get_staff_forms` through the existing authorized adapter path and return only the matching form whose status and revision match the acknowledgement. A failed/missing/mismatched read must not be represented as bare success; map it to the existing `invalid` adapter result. Cover RED/GREEN and a mutation that drops the form from the success arm with the unit/contract suite. No database access, migration, UI, copy, or change to retirement/assignment semantics is in scope. Record the exact #58 restack caller updates separately; never edit #58.

## S54 continuous-renewal occurrence identity (T155)

Under FR-003/031, keep renewal assignment idempotency keyed to the immutable renewal row. Resolve its current revised service start by `renewal_id`, then confirm that the row belongs to the eligible client and continuous subscription before checking F13 active entitlement. Test two renewals on one subscription, each delivered once at its own boundary, plus a mutation that substitutes subscription identity for renewal identity. Use a forward migration preserving the existing security attributes and grants; Stack C only.

This S53 contract supersedes the interim T151 adapter mapping that accepted the RPC acknowledgement as bare success; the RPC response itself remains unchanged.

## S88 C18 scoped architecture note

The S88 C18 dismissal slice uses the architect-assigned Stack B and migration range 20270104000000–20270104235959. This lane assignment governs over historical Stack D-only notes above. Extend the existing recipient-only F15 inbox with dismissal state/RPC and hide only the acting recipient's dismissed rows. No new notification surface is introduced.
