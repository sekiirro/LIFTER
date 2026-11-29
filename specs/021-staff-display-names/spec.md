# Feature Specification: F21 — Staff Display Names

**Feature Branch**: `021-staff-display-names`
**Status**: Spec-only. NAME-1..NAME-20 are resolved by PO S51-PO-4, S51-PO-7, S51-PO-8 and S52-PO-2 (see Clarifications). S77-PO-6 selects WF-UUID-01-NAME option D: every staff account must have a display name, enforced by a database NOT NULL constraint; zero real clients exist, so no historical-data handling is required. The post-purge retry behavior is fixed by architect ruling S52-R10, derived from NAME-16=B, NAME-18=B and NAME-19=A; it is not a PO decision. No implementation is authorized by this spec-only change.
**Scope**: Add a server-owned staff display-name source and authorized read path. The first implementation uses the name in the Client Notes author line only, including search or sort there only if those controls already exist. Other existing and future surfaces, including other displays, search, sorting, and exports, are out of scope and require separate proposals. This does not change roles, tenant boundaries, or account-closure behavior.

## Binding source quotations

PO source `C:/Users/NEW LAP/.lifter/runs/s51-po/s51-po-4.verbatim.txt` (sha256 `4be9e250bb55be1e0d70bc1c01d69c78942a0fab118891990491eee377fc5e35`), answering architect MCQs NAME-1..NAME-8. Verbatim:

```text
NAME-1=A: Workspace Owner or Platform Owner sets the name when provisioning the staff account; required.
NAME-2=A: readable by staff in the same workspace and by the Platform Owner; never by clients.
NAME-3=A: required, 1-80 characters after trim, any letters, not unique.
NAME-4=A: one name field used for both AR and EN.
NAME-5=B: used for display AND search, sorting and exports.
NAME-6=A: name change is audited with actor + timestamp, without old/new name values.
NAME-7=A: on deactivation/closure the name is kept; past notes show it marked "(deactivated)".
NAME-8=A: retention follows the existing open retention decision DP-02; no new retention decision now.
```

Architect MCQ source for NAME-1..NAME-8: S51 chat after S51-PO-3 (`#90 question 30: A`). Evidence source: `C:/Users/NEW LAP/.lifter/runs/s51-beam-names/evidence.md`.

## User Scenarios & Testing

### Story 1 — Provision a staff display name (P1)

A Workspace Owner or Platform Owner sets a required display name when provisioning a staff account. The name becomes the authorized server-owned identity label for that staff member.

**Independent test**: Provision synthetic staff accounts under PO and WO fixtures and assert every account requires a valid name, the database rejects missing or NULL names, and unauthorized writes fail.

**Acceptance scenarios**

1. **Given** a Platform Owner or a Workspace Owner provisioning a staff account, **When** they submit a valid name and the Workspace Owner controls that staff member's workspace, **Then** the name is stored as the staff member's required server-owned display name (NAME-1; NAME-3; NAME-12; FR-001; FR-002).
2. **Given** a Workspace Owner provisioning a staff account outside their own workspace, **When** the request is made, **Then** the request is denied; a Platform Owner may provision it (NAME-12; FR-005).
3. **Given** a name consisting only of Unicode letters, combining marks, U+0020 SPACE characters, hyphens, apostrophes, and periods whose trimmed, NFC-normalized form contains 1-80 code points, **When** provisioning is attempted, **Then** the name is accepted and stored in its trimmed, NFC-normalized form; a value whose trimmed, NFC-normalized form contains a disallowed character or falls outside the 1-80 code-point range is refused and no name is persisted (NAME-3; NAME-13; NAME-14; NAME-20; FR-002; SC-007).
4. **Given** any staff account insert or update, **When** `display_name` is omitted or set to NULL, **Then** the database rejects the write with a not-null violation; every persisted staff account has a valid display name (S77-PO-6 option D; FR-001).
5. **Given** a client, Sales actor, Trainer, or anonymous caller, **When** they attempt to set or change a staff name, **Then** the request is denied by both application and database boundaries (NAME-1; FR-005; FR-010).
6. **Given** an existing surface other than the Client Notes author line, **When** the first implementation is delivered, **Then** that surface and its search/sort/export behavior remain unchanged and out of scope (NAME-10; FR-013).
7. **Given** a submitted name whose trimmed, NFC-normalized form contains a Unicode White_Space code point other than U+0020 SPACE at an interior position — an interior tab, non-breaking space, line break, form feed or any other White_Space code point — **When** provisioning or a name change is attempted, **Then** the request is refused, no name is persisted and the stored name is unchanged; the same code points are removed and the value accepted only when they occur at the ends and the remaining value satisfies FR-002 (NAME-13; NAME-14; NAME-20; FR-002; SC-010).

### Story 2 — Read a staff name where authorized (P1)

Staff in the same workspace and the Platform Owner read a staff display name for authorized surfaces. Clients never read it.

**Independent test**: Authenticate synthetic role fixtures in workspace A and B and assert same-workspace visibility, PO visibility, and client denial through both walls.

**Acceptance scenarios**

1. **Given** an active Trainer or Workspace Owner in workspace A, **When** they read an authorized surface for another active staff member in workspace A, **Then** the display name is returned (NAME-2; FR-003; FR-004).
2. **Given** a Platform Owner, **When** they read an authorized surface in any workspace, **Then** the display name is returned under the existing platform-wide PO rule (NAME-2; FR-003; FR-004).
3. **Given** a client, Sales actor, anonymous caller, revoked-membership staff member, or foreign-workspace staff member, **When** they read a staff name directly or through the application, **Then** access is denied (NAME-2; FR-004; FR-005; FR-010).
4. **Given** a deactivated staff member's retained name, **When** an authorized reader reads an existing note by that author, **Then** the retained name is shown with the approved deactivated marker (NAME-7; FR-006; FR-007).

### Story 3 — Use a staff name in Client Notes bylines (P1)

Client Notes no longer uses the approved unavailable-author fallback when a trustworthy authorized staff name exists. It uses the server-owned name and marks deactivated authors.

**Independent test**: Create notes under synthetic authors, deactivate one author, and assert the Client Notes author line uses the stored name with the exact approved suffix marker; confirm no other surface is changed.

**Acceptance scenarios**

1. **Given** an authorized reader and a note whose author has an authorized server-owned name, **When** the note list is rendered, **Then** the Client Notes author line uses that name instead of `clientNotes.unavailableAuthor` (NAME-10; FR-006; FR-007).
2. **Given** an author whose account is deactivated or closed, **When** an authorized reader views their note, **Then** the retained name is followed by the approved marker strings "(deactivated)" in EN and "(متوقف)" in AR, and no client PII is exposed (NAME-7; NAME-9; FR-006; FR-007; FR-011).
3. **Given** no authorized name source is available for an author, **When** the note is rendered, **Then** the existing approved `clientNotes.unavailableAuthor` fallback remains in use (FR-006; FR-007).
4. **Given** a user-editable auth metadata value that resembles a name, **When** the Client Notes author line is rendered, **Then** that metadata value is never used (FR-010; FR-006).

### Story 4 — Audit and lifecycle (P2)

Name changes and lifecycle events are audited without exposing old or new name values. Retention follows the existing open decision.

**Independent test**: Change a synthetic staff name and assert one metadata-only audit event with actor and timestamp but no name values.

**Acceptance scenarios**

1. **Given** an authorized name change, **When** it succeeds, **Then** exactly one audit event records actor and timestamp and contains no old or new name value (NAME-6; FR-008; FR-011).
2. **Given** a staff deactivation or closure, **When** it completes, **Then** the name is retained and the closure follows the existing PII pseudonymization and retention rules (NAME-7; NAME-8; FR-009; FR-011).
3. **Given** an unauthorized name change or a change that fails, **When** it is attempted, **Then** no successful name-change audit event is emitted (FR-008; FR-011).
4. **Given** an authorized name change whose outcome the caller did not receive, **When** the caller retries it with the same request key while the request-key record still exists under the approved operation-key retention — a key the client generated for that intended change and re-sends unchanged — **Then** the retry returns the original outcome status, the stored name is unchanged by the retry, no second name-change audit event is emitted, and the reply carries no name value, so the caller reads the current name through the authorized read path (NAME-15; NAME-17; NAME-19; FR-014; FR-016; SC-008; SC-011).
5. **Given** two authorized name changes for the same staff member, **When** the second change presents an expected version older than the stored version, **Then** the second change is rejected with a conflict indication that carries no name value, the stored name keeps the first change's value, no name-change audit event is emitted, and the caller re-reads the current name through the authorized read path before retrying (NAME-16; NAME-18; FR-015; SC-009; SC-012).
6. **Given** the request-key record created for a staff display-name write, **When** the record is inspected, **Then** it holds only the scope, the request key, a request fingerprint and the outcome status, holds no staff-name value, and follows the existing operation-key retention and purge with no new retention rule (NAME-19; FR-011; FR-016; SC-011).
7. **Given** a staff display-name write whose request-key record has since been removed by the approved operation-key purge, **When** the caller retries that intended change with the same request key, **Then** the server holds no record of that key and processes the retry as a new attempt under the expected-version check of FR-015: if the original write was applied, the stored version has changed, so the retry is rejected as stale with a conflict indication that carries no name value, the stored name stays as the original write left it, no second write is applied and no name-change audit event is emitted for the retry; if the original write was never applied, the presented expected version still matches unless another change has intervened, so the retry applies the change once and emits exactly one name-change audit event, and after an intervening change the ordinary stale rejection of FR-015 applies instead (S52-R10 architect ruling, derived from NAME-16; NAME-18; NAME-19; FR-014; FR-015; FR-016; SC-013).

## Functional Requirements

- **FR-001**: Every staff account MUST have a server-owned staff display name. Provisioning by a Workspace Owner for staff in that owner's own workspace or by a Platform Owner in any workspace MUST supply a valid name (NAME-1; NAME-3; NAME-12). The database MUST enforce `public.staff_profiles.display_name NOT NULL`, so inserts omitting the name and updates setting it to NULL fail with a not-null violation (S77-PO-6 option D). Existing rows require no historical-data handling because there are zero real clients (S71-R10).
- **FR-002**: A staff display name MUST allow only Unicode letters, combining marks, U+0020 SPACE, hyphens, apostrophes, and periods; MUST be trimmed by removing leading and trailing Unicode White_Space; and MUST contain 1-80 Unicode code points after trimming and NFC normalization. The trimmed value MUST be normalized to Unicode NFC before validation and before storage, so the stored value is the NFC form of the trimmed input and the character and length checks apply to that NFC form (NAME-3; NAME-13; NAME-14). No Unicode White_Space code point other than U+0020 SPACE may appear inside a name: an interior tab, non-breaking space, line break, form feed or any other White_Space code point MUST be refused with no name persisted and the stored name unchanged, while those same code points are removed when they occur only at the ends (NAME-20). Names need not be unique. A value failing the resolved rule MUST be refused and no name persisted.
- **FR-003**: A staff display name MUST be readable only by staff with active membership in the same workspace and by the Platform Owner; clients, Sales actors, anonymous callers, revoked staff, and foreign-workspace staff MUST be denied (NAME-2; FR-005; FR-010).
- **FR-004**: Platform Owner read access MUST follow the existing merged F3 platform-wide `app_private.has_workspace_access` rule, including its Platform Owner branch without a membership row, and no constitution change is made (FR-003; `specs/020-client-notes/spec.md:92`; `specs/020-client-notes/plan.md:22`).
- **FR-005**: Application authorization and database RLS MUST enforce the same deny-by-default policy for name read and write; UI visibility MUST NOT act as a security boundary (`specs/020-client-notes/spec.md:93`).
- **FR-006**: Where an authorized server-owned staff name exists within current schema and authorization boundaries, the Client Notes author line MUST render that name instead of `clientNotes.unavailableAuthor`; otherwise it MUST retain the approved unavailable-author fallback (NAME-10; F20 FR-002; `specs/020-client-notes/spec.md:90`; the F20 byline rendering that reads `clientNotes.unavailableAuthor` is on the F20 implementation branch `020-impl-s48` at `components/client-notes/ClientNotes.tsx:644`).
- **FR-007**: For a deactivated or closed staff author, the Client Notes author line MUST retain and display the server-owned name followed by the approved EN marker "(deactivated)" or AR marker "(متوقف)", according to the interface language (NAME-7; NAME-9).
- **FR-008**: A successful staff display-name change MUST emit exactly one audit event containing actor and timestamp, and MUST NOT contain old or new name values (NAME-6). Exactly one audit event is emitted per successful change, including when the change is retried under the same request key (NAME-15; FR-014).
- **FR-009**: On staff deactivation or closure, the display name MUST be retained, and closure MUST continue to deactivate access and pseudonymize PII while keeping legally required ledger and audit records (NAME-7; NAME-8; `.specify/memory/constitution.md:96-100`).
- **FR-010**: No user-editable `user_metadata`/`raw_user_meta_data` value may be rendered as a staff name or used to set one (F20's equivalent author-label rule is recorded as F20 SC-010 on the F20 implementation branch `020-impl-s48`; F20 on `origin/main` carries the approved unavailable-author label in F20 FR-002 at `specs/020-client-notes/spec.md:90` and carries no auth-metadata criterion). At this head no `lib/` or `app/` reference to `user_metadata`, `raw_user_meta_data` or `raw_app_meta_data` exists; search performed.
- **FR-011**: Audit and lifecycle behavior for staff names MUST follow the existing `public.audit_events` retention and append-only policy; no new retention setting or purge is added (NAME-8; DP-02; `docs/13-production-readiness.md:41`; `supabase/migrations/20261027150000_audit_log.sql:29-41`). The staff display-name request-key record MUST follow the existing operation-key retention and purge and MUST NOT introduce a new retention rule (NAME-19; FR-016).
- **FR-012**: The staff display name MUST use one field for both AR and EN; no separate localized name fields are defined (NAME-4).
- **FR-013**: The first implementation MUST use the staff display name in the Client Notes author line only. Search or sort may use the name only if that behavior already exists within the Client Notes surface. All other existing or future surfaces and their search, sorting, and exports are out of scope for this implementation and require separate proposals (NAME-5; NAME-10).
- **FR-014**: Every staff display-name write MUST carry a stable request key that identifies the requested change. The request key MUST be generated by the client for each intended change and re-sent unchanged on every retry of that change (NAME-17). While the request-key record exists under the existing operation-key retention, a retry of the same requested change that carries the same key MUST return the original outcome status and no name value, MUST NOT change the stored name again, and MUST NOT emit a second name-change audit event (NAME-15; NAME-19; FR-016). Once that record has been removed by the approved purge, the server no longer holds the key, so the retry is governed by the expected-version check of FR-015 instead (S52-R10 architect ruling; FR-016). A request key MUST NOT be usable as proof of identity, scope, or permission, and MUST NOT be treated as name content (NAME-15; FR-005; FR-010).
- **FR-015**: Every staff display-name write MUST present the expected current version of that staff member's name. A write whose expected version does not match the stored version MUST be rejected without changing the stored name and without emitting a name-change audit event, and the caller MUST reload the current name before retrying (NAME-16). The rejection MUST carry only a conflict indication and MUST NOT carry a name value; the caller re-reads the current name through the authorized read path (NAME-18; FR-003; FR-004). The same check governs a late retry whose request-key record has been purged: if the original write was applied, the stored version has changed and the retry is rejected as stale, so the retry applies no second write and emits no name-change audit event; if the original write was never applied, the presented expected version still matches unless another change has intervened, so the retry applies the change once, and after an intervening change the same stale rejection applies (S52-R10 architect ruling; FR-014; FR-016). The version check MUST NOT be used as identity, scope, or permission proof (NAME-16; FR-005; FR-010).
- **FR-016**: The staff display-name request-key record MUST be content-free with respect to the name: it MUST store only the scope, the request key, a request fingerprint and the outcome status, and MUST NOT store a staff-name value. While the record exists, a retry under the same request key MUST return that outcome status only, with no name value, so the caller reads the current name through the authorized read path (NAME-19; FR-003; FR-004); a duplicate that races an attempt whose status is not yet stored follows the existing shared consumer transaction rule of the operation-key contract, so only one effect occurs: the duplicate waits on the key row and then returns the identical saved outcome, or an action/fingerprint conflict when the same key is reused for a different request (`specs/016-exercise-food-catalogs/contracts/catalog-api.md:67`). The record MUST follow the existing operation-key retention and purge, and no new retention rule is introduced (NAME-19; FR-011). Because the purge removes the record, the server keeps no record of an expired key: a retry that arrives after the purge MUST be processed as a new attempt under the expected-version check of FR-015, so a retry of a write that was applied is rejected as stale with a conflict indication carrying no name value, applies no second write, changes no stored name and emits no name-change audit event, while a retry of a write that was never applied applies the change exactly once unless another change has intervened, in which case the same stale rejection applies (S52-R10 architect ruling, derived from NAME-16=B; NAME-18=B; NAME-19=A; FR-014; FR-015; SC-013).

## Success Criteria

- **SC-001**: 100% of valid new-account provisioning attempts by an authorized Workspace Owner for their own workspace or Platform Owner persist one server-owned name; 100% of invalid, unauthorized, or out-of-scope attempts are refused with no persisted name. Database integration tests prove that an omitted name and an explicit NULL both fail with a not-null violation, and that every persisted staff account has a valid display name.
- **SC-002**: 100% of authorized same-workspace staff and Platform Owner reads return the name; 100% of client, Sales, anonymous, revoked, and foreign-workspace reads are denied through application authorization and RLS.
- **SC-003**: 100% of Client Notes author lines for authors with an authorized server-owned name use that name; 100% without such a source retain `clientNotes.unavailableAuthor`; 100% never render a UUID or auth metadata value. No other surface is changed.
- **SC-004**: 100% of successful name changes produce exactly one metadata-only audit event with actor and timestamp and no old/new name values; 100% of failed or unauthorized changes produce no successful name-change event.
- **SC-005**: 100% of deactivated or closed authors with a retained name render that name followed by the exact approved EN "(deactivated)" or AR "(متوقف)" marker in the Client Notes author line.
- **SC-006**: No new retention, purge, or closure behavior is added; staff-name retention inherits DP-02 and constitution VII (`docs/13-production-readiness.md:40-41`; `.specify/memory/constitution.md:90-100`).
- **SC-007**: 100% of stored staff display names equal the NFC-normalized form of the trimmed submitted value, so two submissions that differ only by Unicode normalization form store identically; 100% of submitted values whose trimmed and NFC-normalized form contains a disallowed character, or has 0 or more than 80 code points, are refused with no name persisted (FR-002; NAME-13; NAME-14).
- **SC-008**: While the request-key record exists under the approved operation-key retention, 100% of retried name changes that carry the same request key return the original outcome, leave the stored name unchanged by the retry, and emit exactly one name-change audit event for the original change (FR-014; NAME-15).
- **SC-009**: 100% of name changes that present a stale expected version are rejected with the stored name unchanged and no name-change audit event emitted, and the rejected caller can retry successfully after reloading the current name (FR-015; NAME-16).
- **SC-010**: 100% of submitted values whose trimmed, NFC-normalized form contains a Unicode White_Space code point other than U+0020 SPACE at an interior position — tab, non-breaking space, line break, form feed or any other White_Space code point — are refused with no name persisted and the stored name unchanged; 100% of submitted values whose only such code points are leading or trailing are trimmed and accepted when the remaining value satisfies FR-002 (FR-002; NAME-13; NAME-14; NAME-20).
- **SC-011**: 100% of staff display-name writes carry a request key generated by the client for the intended change; 100% of retries of the same intended change carry the identical key; 100% of request-key records store only the scope, the key, a request fingerprint and the outcome status and contain no staff-name value; and 100% of retried outcomes whose request-key record still exists return that outcome status only, with the current name obtained through the authorized read path (FR-014; FR-016; NAME-15; NAME-17; NAME-19).
- **SC-012**: 100% of stale rejections carry a conflict indication and no staff-name value; 100% of rejected stale writes leave the stored name unchanged and emit no name-change audit event; and 100% of callers obtain the current name through the authorized read path before a successful retry (FR-015; NAME-16; NAME-18).
- **SC-013**: 100% of retries that arrive after their request-key record has been removed by the approved operation-key purge are processed as new attempts under the expected-version check: 100% of retries whose original write was applied are rejected as stale with no name value, no second applied write and no name-change audit event; 100% of retries whose original write was never applied and whose presented expected version still matches apply the change exactly once with exactly one name-change audit event; and 100% of retries whose presented expected version no longer matches are rejected as stale per SC-012 (FR-014; FR-015; FR-016; S52-R10 architect ruling).

## Clarifications

### PO decision register (NAME-1..NAME-16)

NAME-1..NAME-8 are resolved by PO S51-PO-4. NAME-9..NAME-13 are resolved by PO S51-PO-7: NAME-9=A (parenthetical suffix and the approved marker strings quoted above); NAME-10=A (Client Notes author line only, including search/sort only if present there); NAME-11=B (Workspace Owner backfills their workspace; Platform Owner backfills platform/PO-owned accounts; no access block); NAME-12=A (Workspace Owner writes only within their own workspace); NAME-13=E (Unicode letters, combining marks, space, hyphen, apostrophe, period; trimmed; 1-80 code points). NAME-14..NAME-16 are resolved by PO S51-PO-8 and are recorded in the PO decision register (NAME-14..NAME-16) section below. NAME-17..NAME-20 are resolved by PO S52-PO-2 and are recorded in the PO decision register (NAME-17..NAME-20) section below. The post-purge retry behavior is fixed by architect ruling S52-R10 and is recorded in the Architect ruling S52-R10 section below. No product decision remains open in this feature.

Verbatim S51-PO-4 decision source, copied byte-for-byte from `C:/Users/NEW LAP/.lifter/runs/s51-arch/pdn-s51-names.txt` (SHA-256 `72c0fd7a194beecf94bfa975187ecbaa9ee3eef4756a124f0e2f43e24e2cc2a6`):

```text
Source: PO S51-PO-4 (C:/Users/NEW LAP/.lifter/runs/s51-po/s51-po-4.verbatim.txt, sha256 4be9e250bb55be1e0d70bc1c01d69c78942a0fab118891990491eee377fc5e35) answering architect MCQs NAME-1..8 (asked in S51 chat after S51-PO-3 "#90 question 30: A"). Option meanings as asked:
NAME-1=A: Workspace Owner or Platform Owner sets the name when provisioning the staff account; required.
NAME-2=A: readable by staff in the same workspace and by the Platform Owner; never by clients.
NAME-3=A: required, 1-80 characters after trim, any letters, not unique.
NAME-4=A: one name field used for both AR and EN.
NAME-5=B: used for display AND search, sorting and exports.
NAME-6=A: name change is audited with actor + timestamp, without old/new name values.
NAME-7=A: on deactivation/closure the name is kept; past notes show it marked "(deactivated)".
NAME-8=A: retention follows the existing open retention decision DP-02; no new retention decision now.
Open (not decided by PO): exact copy of the "(deactivated)" marker in EN/AR; which exports/search/sort surfaces exist today (5=B covers them only where those surfaces exist). The earlier question about backfill is resolved by S77-PO-6 option D; there are zero real clients (S71-R10), so no historical-data handling is required. Workspace Owner provisioning remains limited to their own workspace (NAME-12).
```

Verbatim S51-PO-7 decision source, copied byte-for-byte from `C:/Users/NEW LAP/.lifter/runs/s51-arch/pdn-s51-names-2.txt` (SHA-256 `24d61a7ab75ffdf067eace524b2178289c5128a1101e4a99ab026c499fb76bbc`):

```text
Source: PO S51-PO-7 (C:/Users/NEW LAP/.lifter/runs/s51-po/s51-po-7.verbatim.txt, sha256 1c00821505ac69fd1baca276ee16d4cd6373ff5dc66ab0d9ac70a2937ccdc801) "N9A N10A N11B N12A N13E", answering architect-presented options (S51 chat) for spec MCQs NAME-9..13 in specs/021-staff-display-names/spec.md.
NAME-9=A: deactivated author shown as the name followed by a parenthetical marker. Approved marker strings (as presented to PO): EN "(deactivated)"; AR "(متوقف)". Example presented: "Sara Ali (deactivated)" / "سارة علي (متوقف)".
NAME-10=A: first implementation uses the name in the Client Notes author line only (incl. its search/sort if that surface has them); other surfaces are separate scoped proposals later.
NAME-11=B: Workspace Owner backfills names for staff in their own workspace; Platform Owner backfills the rest (platform/PO-owned accounts); no access block meanwhile.
NAME-12=A: Workspace Owner may set names only for staff in their own workspace.
NAME-13=E: allowed characters = Unicode letters, combining marks (accents/Arabic vowel marks), space, hyphen, apostrophe, period; trimmed; 1-80 code points.
```

### PO decision register (NAME-1..NAME-8)

Source: `C:/Users/NEW LAP/.lifter/runs/s51-po/s51-po-4.verbatim.txt`, sha256 `4be9e250bb55be1e0d70bc1c01d69c78942a0fab118891990491eee377fc5e35`; architect MCQs asked in S51 after S51-PO-3. Verbatim register entries are quoted in the Binding source quotations section above. NAME-1=A, NAME-2=A, NAME-3=A, NAME-4=A, NAME-5=B, NAME-6=A, NAME-7=A, NAME-8=A.

### PO decision register (NAME-14..NAME-16)

NAME-14..NAME-16 are resolved by PO S51-PO-8: NAME-14=B (trim Unicode White_Space at both ends, then normalize to NFC before validation and storage); NAME-15=A (stable request/idempotency key; a retry with the same key returns the original outcome and emits no second audit event); NAME-16=B (expected-version optimistic concurrency; stale update rejected; caller must reload before retrying).

Verbatim S51-PO-8 decision source, copied byte-for-byte from `C:/Users/NEW LAP/.lifter/runs/s51-arch/pdn-s51-names-3.txt` (SHA-256 `ddf82bee4fb0a7ee17f85dad6792c3050bcd43e30d3c233e42494311361a4dad`):

```text
Source: PO S51-PO-8 (C:/Users/NEW LAP/.lifter/runs/s51-po/s51-po-8.verbatim.txt, sha256 45d2e25c1fdfc21d4236bbd45c67da4fca380b62db1d00ff38c6a25ca905acdd) "N14B N15A N16B", answering NAME-14..16 in specs/021-staff-display-names/spec.md (options as listed there).
NAME-14=B: trim Unicode White_Space at both ends, then normalize to NFC before validation and storage.
NAME-15=A: stable request/idempotency key; a retry with the same key returns the original outcome and emits no second audit event.
NAME-16=B: expected-version (optimistic concurrency); stale update rejected; caller must reload before retrying.
```

The underlying PO answer file `C:/Users/NEW LAP/.lifter/runs/s51-po/s51-po-8.verbatim.txt` (SHA-256 `45d2e25c1fdfc21d4236bbd45c67da4fca380b62db1d00ff38c6a25ca905acdd`) contains exactly:

```text
N14B N15A N16B
```

Architect mapping (not PO words; the PO answered only with the option letters above): NAME-14=B is encoded as FR-002 and SC-007 — the trim set is the Unicode White_Space property (the same definition F20 already uses for the Client Notes body trim at `specs/020-client-notes/spec.md:90`), the NFC form is the value that is validated and stored, and the stored form is what every later read returns. NAME-15=A is encoded as FR-014, SC-008 and Story 4 scenario 4; NAME-16=B is encoded as FR-015, SC-009 and Story 4 scenario 5.

### PO decision register (NAME-17..NAME-20)

NAME-17..NAME-20 are resolved by PO S52-PO-2. The PO answer file `C:/Users/NEW LAP/.lifter/runs/s52-po/s52-po-2.verbatim.txt` (sha256 `ceb4357d4db1b57f0e0acae17da160f1f02f59f37a297dfaba75602f87731628`) contains exactly:

```text
N17A N18B N19A N20A
```

Architect mapping (not PO words; the PO answered only with the option letters above; the mapping is recorded in the S52 architect rulings S52-R2 and S52-R4):

- NAME-17=A: the client generates the key per intended change and re-sends it on retry.
- NAME-18=B: the stale rejection carries only a conflict indication, no name value, and the caller re-reads the name via the authorized read path.
- NAME-19=A: the key record is content-free (scope, key, request fingerprint, outcome status), follows the existing operation-key retention and purge, adds no new retention rule, and the retry returns the status only.
- NAME-20=A: only U+0020 SPACE is allowed inside a name; other Unicode White_Space is trimmed at the ends only, so an interior tab, non-breaking space or line break is refused.

Encoding: NAME-17=A is encoded as FR-014, SC-011 and Story 4 scenario 4; NAME-18=B as FR-015, SC-012 and Story 4 scenario 5; NAME-19=A as FR-016, FR-011, SC-011 and Story 4 scenario 6; NAME-20=A as FR-002, SC-010 and Story 1 scenario 7.

### Architect ruling S52-R10 (not a PO decision)

This ruling answers the finding raised in review thread `PRRT_kwDOVYgYQ8623T4y` (anchored at `spec.md:100` in the reviewed revision, on FR-016): a retry cannot receive the original outcome once the request-key record has been purged. It derives the answer from existing PO decisions and adds no product choice, so no PO decision was reopened and no new MCQ is needed.

- What the ruling derives from: NAME-16=B (expected-version optimistic concurrency; a stale update is rejected and the caller reloads before retrying), NAME-18=B (the stale rejection carries only a conflict indication, no name value) and NAME-19=A (the request-key record stores only scope, key, request fingerprint and outcome status, follows the existing operation-key retention and purge, and adds no new retention rule).
- Ruling: after the purge the server keeps no record of the key, so a retry cannot return an "original outcome" and is processed as a new attempt. If the original write was applied, the version has changed and the retry is rejected as stale under FR-015 with no name value (NAME-18=B) — no second write, no second audit event. If the original write was never applied, applying the change is correct and yields exactly one applied write and one audit event, unless another change advanced the version first, in which case the ordinary stale rejection applies.
- Withdrawal: the question raised in the previous lane as NAME-21 is withdrawn from PO-DECISION-NEEDED as "resolved by architect ruling S52-R10, derived from NAME-16=B/NAME-18=B/NAME-19=A". No MCQ remains open.
- Not a new retention rule (NAME-19=A): the operation-key record is still purged on the existing schedule. Option "exempt staff-name keys from the purge" was rejected because it would add the retention rule NAME-19=A excludes.
- What this rules out: no separate "expired key" error state is added to the write API, and no record of expired keys is kept anywhere else.
- Encoding: FR-014, FR-015 and FR-016, SC-013, Story 4 scenario 7, plan "Write safety" and "Risks", and T012.

### Resolved decisions

- NAME-1..NAME-20 are resolved by S51-PO-4, S51-PO-7, S51-PO-8 and S52-PO-2 and are encoded in FR-001..FR-016 above.
- The post-purge retry behavior is fixed by architect ruling S52-R10 (derived from NAME-16=B, NAME-18=B and NAME-19=A) and is encoded in FR-014, FR-015, FR-016, SC-013, Story 4 scenario 7 and T012. It is an architect ruling, not a PO decision, and it is not recorded as one.
- F20's unavailable-author fallback remains valid until an authorized name source exists (`specs/020-client-notes/spec.md:90`).
- S77-PO-6 resolves WF-UUID-01-NAME as option D: every staff account requires a display name enforced by database NOT NULL. This supersedes the earlier NAME-11 backfill path; zero real clients exist (S71-R10), so no historical-data handling is required.
- No product decision is open in this feature: the PO-DECISION-NEEDED list is empty.

### Constraints and evidence notes

- Staff profiles currently have no display-name column (`supabase/migrations/20261027120000_tenancy.sql:4-8`).
- `public.clients` has `name`, but that is client profile data, not staff (`supabase/migrations/20261031121000_client_accounts_model.sql:62-78`, name at `:70`).
- Client metadata clearing claim in the earlier evidence pack (`specs/011-client-accounts/plan.md:201`) was checked and is not supported by that line; treat it as UNVERIFIED unless a future evidence pass finds the real line. This spec does not rely on it.
- Auth metadata is not used for staff names (no `lib/` or `app/` references to `raw_user_meta_data`, `raw_app_meta_data`, or `user_metadata`; search performed). F20 on `origin/main` carries no auth-metadata criterion; its equivalent rule is F20 SC-010 on the F20 implementation branch `020-impl-s48`.

### No open behavioural ambiguities

The addendum C sweep was run again after S52-PO-2 resolved NAME-17..NAME-20, and again after architect ruling S52-R10 fixed the post-purge retry behavior. NAME-17 (request-key origin), NAME-18 (stale-rejection response shape), NAME-19 (request-key record contents and retention, and the retried outcome) and NAME-20 (which code points "space" denotes inside the allowed set) are now resolved and encoded in FR-002, FR-011, FR-014, FR-015, FR-016, SC-010, SC-011, SC-012, Story 1 scenario 7 and Story 4 scenarios 4-6. The retry guarantee is bounded by the existing operation-key purge and the post-purge path is fixed by S52-R10 and encoded in FR-014, FR-015, FR-016, SC-013 and Story 4 scenario 7, so no retry outcome is assumed and no outcome is left undefined. No open ambiguity remains in this feature and no outcome is assumed anywhere. No UI deletion behavior is added; staff closure/retention follows FR-009 and the existing DP-02 decision. No new user-visible copy is introduced by this spec: the Client Notes author line keeps the approved marker strings and the existing `clientNotes.unavailableAuthor` fallback, and no staff-name write surface exists yet in this repository, so the rejected-write and retry behavior carry no new visible string at this point.
