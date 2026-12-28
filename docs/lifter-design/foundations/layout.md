# Layout and density

Base spacing 8px, detail 4px, optical correction 2px. Use 4–8 for label/icon or title/description, 12–16 for small groups, 20–24 containment and 32–48 between major sections. Use 64 deliberately. Use media queries for shell changes and container queries for component space.

| Task | Trial content width in CSS px |
|---|---|
| Editors and dense tables | Fluid, limit internal groups when useful |
| Dashboard | Fluid up to 1760 |
| Management and client details | 1200–1440 |
| Settings | 800–960 |
| Focused intake | 640–880 |
| Reading | About 672 adjusted by line length |
| Login and recovery | 400–480 |

| Width | Margin | Column gap |
|---|---|---|
| 320–374 | 12 | 12 |
| 375–767 | 16 | 12–16 |
| 768–1023 | 20 | 16 |
| 1024–1365 | 24 | 16–20 |
| 1366–1599 | 24 | 20–24 |
| 1600–1919 | 32 | 24 |
| ≥1920 | 32–40 | 24–32 |

| Density | Card padding | Item gap | Section gap | Min table row |
|---|---|---|---|---|
| Dense | 16 | 8 | 20 | 44 |
| Standard | 20 | 12 | 24 | 52 |
| Comfortable | 24 | 16 | 32 | 60 |

A specific control target takes precedence over the density default. Start with an adjustable 320 outline and 320–360 properties only if the canvas still works.

## Measurement record

At 1920×951 measure html → shell → navigation → main → content wrapper → grid track → component. At each boundary record actual inline size, padding, min/max inline size, overflow and the winning selector. Subtract rail, gaps and insets exactly once. Compare rail expanded and collapsed. On 1366×768 measure the vertical remainder after sticky bars and the software keyboard. At 390×844 test the last action over safe-area insets.

Example at 1920 with 256 rail and two 32 gutters leaves 1600 for a fluid grid before any other chrome. A 1280 cap wastes 320 only if the task benefits from it. Keep a short reading column even beside a full-width table. Use minmax(0,1fr) where appropriate. Do not hide layout defects by clipping the root.

Mobile may reorder, split or merge steps, use inline editing, drill-down, a sheet, cards or a scrollable comparison area. Preserve sorting, filters, totals, selection, undo and return position. Test a concrete comparison such as two clients’ balances and due dates. Do not force the desktop DOM order if it produces a confusing reading order.

## Short viewport rule
Protect P0 current work first, P1 frequent tools second, P2 supporting context third and P3 outer navigation last. At 1366×768 a 256 rail, 48 outer gutters, 320 outline, 320–360 properties and 40–48 gaps leave 334–382. Measure the live shell. Trial a 560px working canvas for Forms Studio. If cramped collapse outer navigation, move properties into a drawer, then move outline. At phone width show one active pane with a clear path back. Preserve focus, draft and scroll. Never force 560px onto a narrow screen or every editor.
