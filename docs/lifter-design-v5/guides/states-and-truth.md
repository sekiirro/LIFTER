# States and truth

Use for anything that loads, saves, fails, counts or handles money. This page protects the business. It has no opinion on looks.

## States worth designing

| State           | What good looks like                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------- |
| First time      | Shows what this place will become and offers the first step                                     |
| Loading         | Under about 150 ms show nothing. Then a layout-shaped placeholder that does not jump            |
| Refreshing      | Keep old content of the same context, update quietly                                            |
| Sparse          | A design of its own: [data](data.md)                                                            |
| All done        | Calm, maybe proud. No fake task                                                                 |
| No results      | Keep the query, offer to clear one filter                                                       |
| Part failed     | The rest stays useful. Retry only the broken part                                               |
| Save failed     | Nothing typed is lost. Say what happened and what to do. "التعديلات لسه ما اتحفظتش. جرّب تاني." |
| Unknown outcome | If the connection dropped after sending, check first, then offer to retry                       |
| No permission   | Say who can help. Reveal nothing                                                                |
| Stale           | Say how old it is when age matters                                                              |

Toasts confirm small things and disappear. Anything a person must act on stays on the page. Do not announce every autosave.

## Rules that protect people

- **Workspaces never mix.** On switching, drop pending reads, selections and open actions from the previous one. Late answers from workspace A never appear in B.
- **Bulk actions** show how many, which, and where before committing. Report success per item and retry only what failed.
- **Optimistic updates** only when the action can really be undone. Never for payment, refund, publish, delete, invitations or permissions.
- **Saving:** show the state near the work. An older response must never overwrite a newer edit.
- **Destructive actions** name the thing and the consequence. Prefer undo when it is real.

## Money and counts

- Keep each currency separate. A converted total says so and lists what is missing, right beside it.
- Collected, recorded, pending and refunded are different words. Use the system's real meaning.
- Unknown is not zero. Not attributed is not "other".
- A percentage needs a whole. If the whole is incomplete, do not draw shares.
- Show the period and scope once, clearly, and make every figure on the page obey it.
- Confirmed email, set password and first sign-in are three facts. Do not infer one from another.

## Ideas ahead of the backend

You may design a feature the server cannot support yet. Build it in the Lab, mark it visibly as a prototype, keep its sample data in one isolated file, and describe the gap using [this optional outline](../templates/BACKEND-GAP.md). It must be impossible for it to reach a production build or to look like real client data.

## Leave alone

The `nextjs-agent-rules` block and the product-tour block in `AGENTS.md`. `data-tour` names on equivalent elements. Generated token files: change `design-system/tokens.source.mjs` and regenerate.
