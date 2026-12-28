# Components

Use when you need a component, want to change one, or found a good one elsewhere.

## Where to get it

The owner likes ready components and pays for a 21st.dev account so agents can use them. Check existing components first. A Full redesign includes real component and interaction research, see [workflow](../WORKFLOW.md). For smaller scopes choose external sources by need. Reuse is always optional.

1. **In LIFTER already?** Search `components/ds`, `components/ui` and the feature folder. Reuse behaviour that works, even when the look has to change.
2. **On 21st.dev** through its MCP server, for finished, characterful pieces: charts, cards, headers, sheets, onboarding, empty states. Search several phrasings and look at the previews as pictures. Verify access, license, terms and cost first. Its `create` tool spends AI credits: ask the owner first.
3. **shadcn/ui and ReUI** for solid behaviour: comboboxes, data grids, date pickers, command menus. Verify installed versions locally.
4. **Build it** when the idea is specific to LIFTER. The most memorable thing on the page usually should be.

If a required source is unavailable, follow the failure rule in [tools](../tools/TOOLS.md).

## Making it ours

A page assembled from five authors looks like five products. Adapt permitted pieces to the product and preserve required attribution.

- Read the licence on its page. MIT is fine with its notice kept. If no licence is shown, use it as inspiration only and write your own.
- Read the code before running it. Remove tracking, remote images, demo data, fonts and unused dependencies. A new package needs a reason, and an entry in `THIRD_PARTY_NOTICES.md` if its licence asks for one.
- Replace colours, type, radius, shadow and timing with LIFTER tokens. Check dark mode and a workspace brand.
- Replace left and right with logical properties and then _design_ the Arabic version.
- Give it a keyboard path, focus, names for screen readers and a reduced-motion version. Many showcase components have none.
- Feed it real shapes: long Arabic names, zero, one, three hundred, missing.
- Keep the idea, not the arrangement. If someone could recognise the original by its layout, you have copied it.

## Change exactly what was meant

| The owner says                       | Change                                                                           |
| ------------------------------------ | -------------------------------------------------------------------------------- |
| "هنا بس"                             | This one place, through a prop or a local variant. Its siblings stay as they are |
| "في كل مكان" about one kind of thing | The shared implementation of that variant, everywhere it is used                 |
| "كل القوائم"                         | The whole family, after listing the exceptions                                   |

Same intent and same look means one shared component, so a fix reaches every page. Different intent means a separate variant, so a fix does not leak. The data/component-registry.json inventory is historical and incomplete. Before editing a shared one, find who uses it: imports, re-exports, copied markup. Say in the handover which pages changed. Check one page that should not have changed.

Prefer small composable parts over a component with many boolean switches.

Shared pieces that are easy to miss. All existed at commit 445797c:

| Piece                    | Where                                                                                                                         | Remember                                                       |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Select, popover or sheet | `components/ui/Select.tsx`                                                                                                    | Used in every portal. Check its close control and focus return |
| Toast                    | `components/ui/Toast.tsx`                                                                                                     | Some screens have their own copy. Find which one you see       |
| Command palettes         | `components/po/shell/PlatformPalette.tsx`, `components/shell/wo/CommandPalette.tsx`, `components/tp/shell/TrainerPalette.tsx` | Three separate ones today. One shared core is the goal         |
| Shortcut handling        | `lib/trainer-portal/shortcuts.ts`, `lib/client-portal/shortcuts.ts`                                                           | Guards for typing and open layers live here                    |
| Mixed-direction text     | `components/ui/Bidi.tsx`                                                                                                      | Names, codes, amounts                                          |
| Workspace branding       | `components/ui/BrandScope.tsx`                                                                                                | Sets `--brand-*`, not `--tint`                                 |

## Sidebar

LIFTER already has a sidebar (`components/shell`, `components/shell/wo`, `components/po/shell`). Evolve it: grouping, icon drawing, active state, collapse, density, workspace switcher, how it feels to move through. Replace it only if a rethought shell needs a different idea, and explain what the old one could not do.

## States every control needs

Rest, hover, press, focus, selected, disabled, busy, success, error. Busy keeps its width. Touch targets are at least 44 px on phones, and 48 or more for the main action. On desktop, compact buttons are about 32, standard 40, prominent 48. Confirm exact sizes with `npm run design:value`.
