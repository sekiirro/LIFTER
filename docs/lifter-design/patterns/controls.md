# Controls and surfaces

Prefer semantic primitives with shared product variants. Adapt examples to the project. Compare alternatives for a central interaction. Maintain an explicit primary action for each independent task. Design resting, hover, pressed, focus, loading, disabled and result states as applicable. Keep loading dimensions stable and protect against duplicate intent.

| Element | Fine pointer | Touch |
|---|---|---|
| Button compact / default / large / prominent | 32 / 40 / 48 / 52 | 44 / 48 / 52 / 56 |
| Menu row | 36–40 | 48–52 |
| Main field | 40–44 | 48–52 |
| Close glyph | 14–16 | 16–18 |
| Close disc | 24–28 | 28–32 |
| Close target | 32–40 | 44–48 |

Reference CSS px. Aim for 48–52 on primary phone actions. Use a single consistent icon family. Typical sizes are 14–16 with text, 16–20 in buttons, 20–22 in rails and 22–26 in bottom navigation. Give icon-only controls accessible names. Keep visible keyboard focus and avoid overlapping hit targets.

Select for simple choice, action menu for commands, combobox for searchable choices, dedicated filtering for complex selection. Fit the content and viewport. When removing a desktop X verify selection, Escape, outside click and focus return. Preserve a discoverable close in a sheet. Never hide an interactive close control from the accessibility tree.

Visible labels persist after entry. Floating labels may suit authentication. Prefer stable labels for sustained editing. Associate errors and preserve values. Start confirmation dialogs at 360–440px, small 400–480, ordinary 480–600, large 640–800, side drawer 360–520. Bound by available width. Prefer a page for deep work. Trap and restore modal focus and keep actions visible above the keyboard.

## Card decision

Start with alignment, spacing and hierarchy. Add a divider, background, border or elevation only to convey grouping. A movable, self-contained entity with an independent preview or action can earn a card. Continuous fields usually need a section. Repeated numeric comparison needs stable alignment, including in mobile cards. One meal may be a card and ingredients rows. Four connected totals may share a surface. Do not frame what is already clearly separated. Nest only for functional grouping and review any third level. Make the whole surface clickable only for one clear action. With multiple actions separate focus targets and avoid nested controls.
