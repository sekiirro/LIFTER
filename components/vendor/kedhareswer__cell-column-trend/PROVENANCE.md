# Cell Column Trend (21st.dev)

- Manifest status: S93-PO-11 addition (21st picks auto-approved, S93-PO-16)
- Source URL: https://21st.dev/@kedhareswer/components/cell-column-trend
- Demo id: 44655, author @kedhareswer, via the 21st MCP `get_component`
- Retrieved: 2026-12-11
- Licence: published on the 21st.dev catalogue; the API returned no licence field
- Pinned npm dependencies: none beyond the app's React
- `commit-a/`: unmodified source and demo; the app does not import them
- Adaptation: `components/workforce/checkins-board/DeadlineCells.tsx`

## Delta from upstream

`DeadlineCells.tsx` is a rewrite that keeps the idea, not the code: columns of discrete cells that
rise in a wave and dim around the hovered column. Differences: one focusable button per open
check-in (upstream cells stand for a magnitude), six unequal time-left columns with a deadline
divider, "+n" overflow past 12, project tokens, logical CSS and reduced-motion support.
