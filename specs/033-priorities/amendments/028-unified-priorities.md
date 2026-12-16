# Amendment notes — `specs/028-subscription-expiry`

Architect/spec-owner follow-up required; owning spec is not edited in this docs-only feature branch. S93-PO-5/6 supersede prior separate-surface wording and dismiss UI contract for WO Priorities. This amendment changes only the WO consumer projection; F15/F23 source lifecycle, authorization and other-role surfaces remain authoritative and unchanged.

## Required amendments

- **FR-013 / surface wording:** F15 form-alert events and F23 staff notices remain source records/lifecycle authorities. For workspace owners, applicable events are projected through spec 033's single canonical Priorities contract. The sidebar `/priority` page is full view; bell is compact view. Both use identical canonical events, read state and exact unread-open count. No separate Notifications feed or business aggregation in either WO view.
- **FR-016 / state wording:** preserve recipient-only F15/F23 read/unread authorization. Reuse existing `read_at` state where canonical identity maps 1:1. PLAN/REVIEW is one item with F15 stages as activity and one read state. Do not create duplicate event/read state merely because an alert stage exists.
- **Dismiss wording and dismissed_at:** no Dismiss/archive control in either WO Priorities view. This feature does not migrate, clear, or otherwise specify legacy handling for existing `dismissed_at` values. Retain source schema/source contracts unless separately amended; no Priorities interpretation as an action/state.
- **Audience:** this unified consumer contract is WO-only. Other roles keep their current surfaces and authorization unchanged.
- **Source identity:** preserve F15 stage and F23 request/expiry episode identity. PLAN/REVIEW association is based on existing source lineage and PO-approved one-item/activity relationship, not display text/client ID. Do not duplicate an associated F15 stage as another work item.
- **Cross-reference:** spec 033 owns the canonical WO feed, count, shared read-state projection, contracts, sync, and atomic consumer cutover. Spec 028 retains source-specific access predicates and lifecycle writers.

## Replacement scenarios

- **Given** one eligible WO Priorities item is read in the full page, **When** the bell panel next renders, **Then** it displays that same persisted recipient state and exact canonical count without a duplicate item.
- **Given** an open PLAN/REVIEW work item has associated F15 alert stages, **When** the WO feed renders, **Then** one work-item row contains the stages as activity and one read state.
- **Given** a source lifecycle resolves an item, **When** either WO view revalidates, **Then** it is absent from both views/count and no resolved history is created.
- **Given** an actor lacks source-level recipient/workspace access, **When** the canonical reader/count is called, **Then** no source row or count is disclosed. Existing role-specific surfaces remain governed by their current contracts.

Do not mark this amendment applied until the owning spec author merges the changes and reruns its required analysis. No migrations, RPCs, or runtime behavior changed in this lane.
