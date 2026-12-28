> Lab adoption note (2026-12-22): Historical design guidance in this document is superseded by `docs/lifter-design-v5/` for Lab design work. Functional behavior, tenant customization, backend, security, business requirements and historical evidence remain in force; this note does not change deployed defaults.

# Implementation Plan: F24 Workspace-Isolated Client Leaderboard

**Branch**: `024-client-leaderboard` | **Date**: 2026-11-14 | **Spec**: [spec.md](spec.md)

**Input**: `specs/024-client-leaderboard/spec.md`

## Summary

Deliver an optional monthly Top-5 leaderboard isolated per workspace. Derive eligibility and scores from F13, F15, F19 and spec 023; expose username-only entries; keep the approved publication visible until the PO approves its successor; apply client opt-out immediately; record PO decisions and opt-outs through the existing audit contract. Implement signup username behavior within F11's existing invitation-link signup boundary. Do not redefine dependency contracts.

## Technical Context

**Language/Version**: TypeScript, existing Next.js application, Node version pinned by the repository.

**Primary Dependencies**: Existing Next.js App Router, Supabase server client, PostgreSQL authorization/RLS, Design System components and i18n.

**Storage**: Supabase PostgreSQL; workspace-scoped leaderboard publication/entry and client opt-out state. Exact schema is proposed in [data-model.md](data-model.md), subject to dependency-contract review.

**Testing**: Existing Vitest unit and integration suites, including real local Supabase RLS/authorization tests; no hosted data. Follow the repo's required local CI-equivalent before implementation PR.

**Target Platform**: Cloudflare-hosted Next.js and Supabase, client and staff web surfaces.

**Project Type**: Multi-tenant web application.

**Performance Goals**: No product-specific latency target is stated. Queries must bound one workspace and at most five visible entries; do not add an invented SLA.

**Constraints**: Two authorization walls; no cross-workspace disclosure; no health values or scoring mechanics in client output/logs; PO-only approval; immediate opt-out; username validation follows S55-PO-9 Q14.

**Scale/Scope**: Monthly workspace result with no more than five displayed clients; reads available to workspace clients, staff, trainers, workspace owners and the PO, subject to existing capabilities.

## Constitution Check (before research)

- **I Strict Workspace Isolation**: PASS in design intent. Every query and mutation is workspace-bound; app authorization and RLS both deny by default; plan includes foreign-workspace negative tests.
- **II Immutable Financial Truth**: N/A. This feature does not touch money or financial snapshots.
- **III PO Governance / Least Privilege**: PASS. Only the PO approves/rejects a result; no staff approval capability is added.
- **IV Approved Scope Only**: PASS. Username format/reserved-name policy is defined by S55-PO-9 Q14 and must not be expanded beyond it.
- **V Versioned Content**: PASS. No plan/form content is edited; dependency snapshots are consumed by reference.
- **VI Human-Governed Decisions**: PASS. Publication approval is a manual PO decision.
- **VII Privacy / Health Data**: PASS in design intent. Score inputs stay server-side; projection and logs use allow-lists; opt-out is audited.
- **VIII Bilingual Accessible UI**: PASS subject to frontend design gate; copy is only proposed in `copy-proposal.md`, English professional and Arabic Egyptian colloquial.
- **IX Reliable Operations**: PASS in design intent. Unique workspace username, opt-out, current publication replacement and decision recording require transaction-safe/idempotent handling.
- Feature flags are cancelled while LIFTER is not live (PO S56-PO-4); this work proceeds without a flag; flags are reconsidered before production.

## Research and Design Outputs

- [research.md](research.md) records source decisions, existing contract reuse, and the Q14 boundary.
- [data-model.md](data-model.md) describes workspace publication, entries, opt-out state, username ownership reference and audit links.
- [contracts/leaderboard-surface.md](contracts/leaderboard-surface.md) defines the proposed read/write boundaries and safe response fields.
- [quickstart.md](quickstart.md) lists the local validation path and acceptance scenarios.

## Architecture and Data Flow

1. A workspace-scoped server operation derives eligibility and current-month score inputs from F13, F15, F19 and spec 023.
2. Ranking orders ALL eligible clients (S57-PO-6). Eligible past winners (the current public Top 5) keep their Top 5 places unless a new candidate scores higher; everyone else follows in score order. An opted-out client is filtered before candidate construction. Goal type (S57-PO-1), monthly mean adherence (S57-PO-4), last scoring input (S57-PO-2) and registration order (S57-PO-3) feed the score and tie-breaks.
3. The server stores the proposed full ranking and exposes it only after the PO records approval. Until approval, clients continue to see the previous approved ranking. A later opt-out immediately hides that client publicly and promotes the next eligible entry without reapproval.
4. Each workspace viewer reads only the public Top 5 display allow-list: rank and client username. Each eligible client also reads their own private rank and the participant total (S57-PO-12). No health metric, check-in answer, score, client code, note, plan detail, or scoring explanation crosses the client boundary.
5. The client sees the Top 5 and private rank inside the Progress page; the old client leaderboard route redirects there (S57-PO-12). Coaching staff set the goal type in a Goals section under Client Details (S57-PO-1).
6. The client username is created/validated in F11's invitation-link signup transaction and edited through the existing account-settings area; both paths enforce workspace uniqueness and the S55-PO-9 Q14 format, case-insensitive uniqueness and reserved-name rules.

## Constitution Check (post-design)

- Tenant-bound data model and APIs preserve Principle I; all entry points need both app authorization and RLS proof.
- The PO-only decision and its audit reference preserve Principles III and VI.
- The client projection, audit payloads and log allow-lists preserve Principle VII.
- Copy and rendered-state validation must satisfy Principle VIII.
- All mutation operations use stable idempotency/concurrency boundaries per Principle IX.
- No unresolved CRITICAL/HIGH product decision blocks the plan. S55-024-Q11 through S55-024-Q14 are resolved.

## Project Structure

```text
app/(app)/workspace-leaderboard/       # staff Top 5 and PO full-ranking review/approval (avoids the client route)
app/(client)/progress/                 # client Top 5 + private rank section (spec 023 page; one F24 component)
app/(client)/leaderboard/              # redirect to the Progress Top 5 section (S57-PO-12)
app/(app)/clients/[clientId]/          # Goals section (S57-PO-1; one F24 component in the F20 page)
app/(client)/account/settings/         # reuse existing account-settings route if present
app/register/[token]/                  # F11 signup field reuse/addition only
lib/leaderboard/                       # eligibility, scoring, publication and DTO boundaries
lib/                                   # existing application modules; no feature-flag prerequisite
supabase/migrations/                   # forward-only workspace-scoped schema/policies
tests/unit/                            # pure score, eligibility and mapping tests
tests/integration/                     # real RLS, approval, opt-out, signup and workspace tests
specs/024-client-leaderboard/          # requirements and design artifacts
```

**Structure Decision**: Extend the existing root Next.js application and Supabase project. Keep feature rules in a focused `lib/leaderboard/` module, reuse established F11 signup and client settings routes, and keep migrations/tests in existing top-level directories. No new project or dependency is proposed.

## Delivery Slices

Target one user-story vertical slice per PR, approximately 400?800 changed lines as permitted by S54 R3/R8. Merge origin/main before a push and run the local CI-equivalent before that push. Feature flags are cancelled while LIFTER is not live (PO S56-PO-4); this work proceeds without a flag; flags are reconsidered before production. Authorization/RLS remain mandatory. Perform one cumulative AI review when the feature is complete.

1. Feature-flag mechanism prerequisite is cancelled under PO S56-PO-4.
2. Client identity/settings slice: F11 invitation-link username, workspace uniqueness, later client edit, and direct opt-out; apply the S55-PO-9 Q14 format, case-insensitive uniqueness and reserved-name rules.
3. Read-only leaderboard slice: eligibility, current-month score, privacy projection, workspace isolation.
4. PO publication slice: candidate result, audit decision, approved-list swap only on approval.
5. Cross-cutting privacy/localization/isolation hardening: data allow-lists, accessible UI, concurrency and regression evidence.

## Complexity Tracking

No constitution exceptions are requested.

## S93 BE-16 Cairo fixture (FR-044)

Extend the existing leaderboard seed adapter with an idempotent P9 Cairo Studio fixture path targeting the existing canonical workspace `8c7b63e6-5cba-4948-b55e-cb76174b2f27`. The adapter MUST verify the target workspace exists and refuse to create a workspace if absent. Discover eligible, non-opted-out client IDs through the authorized candidate-pool reader and the existing eligibility rules (and prepare additive `be16cairo*` clients in that existing workspace only when fewer than 5 eligible clients or current-period `be16cairo*` check-ins exist); create pending and approved current-period candidates through existing PO RPCs. Keep fixture authorization inside the sanctioned Stack C adapter and fixture actor boundary (including a forward migration updating the late-state fixture RPC's workspace check to `8c7b63e6-5cba-4948-b55e-cb76174b2f27`); do not relax production RPC guards. Do not use direct SQL against leaderboard tables or mutate unrelated Cairo data. Integration coverage asserts non-fixture callers remain denied and the public projection contains only eligible, non-opted-out usernames and no health fields.
