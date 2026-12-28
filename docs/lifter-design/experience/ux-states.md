# States and feedback

Render authorized structure and known table headers early. Load core data immediately. Lazy-load secondary details. During refresh preserve same-context rows, filter, scroll and selection. Reject stale responses. Clear old data on identity changes. Show local partial errors. Never treat unknown as zero or a failed load as empty. For no matches retain the query and allow clearing filters. First use merits a helpful starting action. Complete work can be quiet.

Under 150ms prefer direct response. After that use a local busy indication. After roughly 400ms a layout-shaped skeleton may help. For longer waits expose real progress and recovery. No artificial delay. Reserve layout space to prevent shifts.

Use silent, local, inline, toast, persistent confirmation or celebration according to impact. Compact neutral toast with semantic icon, no focus theft or navigation overlap. Success 3–5 seconds, information 4–6. Two concurrent on desktop, one on phone by default. Merge duplicates and pause timers on hover and focus. Keep critical recovery persistent.

Save descriptions after 600–1000ms idle, other values on settle or blur, order after drop. Publish only the latest confirmed version. Protect input, offer retry, surface conflicts, avoid unapproved sensitive storage. Optimism only for genuinely reversible actions with rollback. Never assume payment, refund, permissions, deletion, publication or delivery succeeded. Explain consequence, correction and known save status. Validate on blur or submission, focus first error or summary. Never shake while typing or blame the user for server failure.

## Design the unhappy path first

Fill one [state matrix](ux-state-matrix.json) per applicable surface. Mark each state applicable with a probe and result or N/A with a reason. Reuse [interaction decisions](interaction-index.md). Keep local feedback near the cause. Avoid a toast for every autosave. Error example “التعديلات لسه ما اتحفظتش. جرّب تاني.” Use it only when the draft remains available. If commit status is unknown, reconcile first. Do not promise delivery just because the request returned successfully.

### Race exercise

Start save revision 4, edit revision 5, deliver the older response last. Only the newest confirmed version may appear saved. Preserve newer input after failure. Separate a manual retry test using a non-auto-retrying failure from a transient automatic retry test. Verify the retry carries the same logical operation. Reconcile ambiguous outcomes before sending again. Protect drafts on navigation without persisting sensitive data arbitrarily.

### Toast comparison

Identify the rendered provider first. The pinned success provider alone does not establish which popup an owner saw. Compare short success, Arabic multiline with Undo, rapid duplicates, focus pause, screen reader announcement, no-motion and bottom navigation collision. Keep compact width and full legibility. Evaluate the current component, Sonner and Sileo only if a change warrants it. Use one product API. A critical recovery action must remain reachable after a timeout.

[Workspace, draft and retry isolation](bulk.md) is mandatory for affected work.
