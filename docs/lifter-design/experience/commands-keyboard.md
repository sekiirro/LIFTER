# Commands and shortcuts

One permission-aware engine per application. Rank favorite, contextual and recent actions. Use bilingual, typo-tolerant search, multi-step commands and disambiguation for duplicate names. Show target and workspace before commitment. Preserve visible paths for touch. Record whether focus, selection or an active editor is required.

## Dispatch contract

[shortcuts.json](shortcuts.json) is the candidate definition. Bindings, help, settings, hints, menus and palette derive from the same authorized command records. The fixed shortcuts icon belongs in the top bar of every page including mobile, near the theme switcher. Also show helpful inline hints where space permits. Public pages expose only safe local commands. The palette combines contextual actions, multi-step tasks, search, recent and favorites with bilingual aliases and typo tolerance. Add unbound actions with explicit labels and no keys when appropriate. Never infer authorization from visibility.

1. Resolve active portal, workspace, selected entity, top layer and focused element. Drop stale results by request generation. Clear recent labels on account change. Keep active result stable when late matches arrive.
2. During IME composition or dead keys let the platform handle input. Respect native editing, selection, clipboard, assistive technology and browser shortcuts. An open overlay handles Escape after the IME. Then focused control, editor, page, global. Ignore handled or repeated events. Suppress default only for a command actually accepted.
3. Prefer the produced Latin letter on Latin layouts and use physical Key codes when Arabic is active, including Mod+K/S/Z and navigation sequences. Help accepts both ? and ؟. Keep Ctrl+Y as a Windows redo alias when safe. Preserve native IME, clipboard, undo and redo inside editable fields. Test Arabic physical keyboard and remap collisions. Allow disabling or remapping all character shortcuts including Shift letters and sequences. Avoid triggering sequences in editable regions. Cancel a pending G on timeout, blur, context change, Escape or unrelated key. Consume a valid second stroke before evaluating a single-letter action.
4. Keep Mod+S scoped to an active saveable editor and preserve native text undo. Delete requires a reversible selection or confirmation. Recheck authority immediately before execution. No single keystroke executes payment, publication or permanent deletion. Show a visible alternative for every command.
5. Verify keyboard-only search → choose between two clients named أحمد by workspace → open assigned workout → add exercise → focus first useful value → add set → edit reps → save. Nutrition selection moves to quantity. Enforce question dependencies on every reorder. Compare steps and time against ordinary navigation.

Bindings are proposed until tested on Windows and macOS. Keep unresolved collisions disabled in Lab. The validator checks static overlaps. Browser, shortcut manager and assistive technology conflicts require live exercise.

Use keys=null for palette-only commands. Mark final consequential actions effect=final and leave unbound. Keyboard commands can open a confirmation. Apply [workspace isolation](bulk.md). Timeouts come from shortcuts.json. Test on both real OS layouts before enabling.
