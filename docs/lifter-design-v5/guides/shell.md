# Shell, shortcuts and the command palette

Use for navigation work and for anything keyboard-driven. Redesigning the shell is its own assignment. Do not redesign it as a side effect of a page, and do not let its current shape limit a page: note what the page wishes the shell did.

## The shell as an assignment

Follow the full-redesign lane. Map what people really do: where they enter, what they return to, how often they change workspace, what must survive the change. Then question everything: how many levels, side or top or both, what is always visible, what appears with context, whether the portals should even share a skeleton.

Test both directions against four real workloads, as light sketches: an owner scanning, a coach editing a plan for an hour, a coach on a phone between clients, a client in the gym with one hand. The frame wins if the work gets more room and people never wonder where they are.

Keep whatever the direction: active workspace always clear, permission-aware items, deep links and browser Back, scroll and filters restored on return, drafts protected when the workspace changes, safe areas on phones, tour anchors (`data-tour`) on the equivalent elements.

## Commands

One shared permission-aware command registry filtered by portal feeds the palette, menus, hints and the shortcuts sheet, so they never disagree. `data/shortcuts.json` holds the current proposal: IDs, keys, Arabic and English names, when each is allowed. None of these bindings is live until tested on real Windows and macOS keyboards.

- `Mod+K` opens the palette everywhere. It searches people, places and actions in Arabic and English, forgives typing mistakes, puts recent and contextual things first, and shows which workspace an action will touch.
- Single letters and sequences such as `G C` work only outside text fields, and can be turned off.
- **Context decides.** The top layer gets the key first: input method, open menu or dialog, focused control, editor, page, then global. `A` adds an exercise in a workout and an ingredient in a meal plan.
- With an Arabic layout active, match the physical key. `؟` opens help just like `?`.
- Never hijack browser, screen reader or text-editing keys. `Mod+Z` inside a field belongs to the field.
- No single key pays, publishes, deletes for good or sends to a client. A key may open the confirmation.
- Every command also has a visible way to do it.

## Helping people discover shortcuts

Show shortcut hints inline when helpful and uncluttered. Allow remapping or disabling character shortcuts. Ignore IME composition and repeated or handled keys. Keep a shortcuts button near the theme switch on desktop, let it adapt on tablet, and place it under help or account on phones. Offer a gentle hint after someone does the same thing by mouse several times, once, and let them dismiss it for good.
