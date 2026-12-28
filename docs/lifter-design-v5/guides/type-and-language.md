# Type and language

Use when setting text, figures or Arabic. Board: `two-scripts.png`.

## Roles

The 55 roles have separate values for desktop, phone, English and Arabic. The owner has permanently approved them for all assigned redesign work, within the surface or component in scope. Do not ask again and do not fall back to the old runtime scale. `design:value` still labels them candidates because the global runtime has not migrated.

Apply them locally: take exact values from `design:value`, define them as semantic CSS custom properties scoped to the assigned surface or component, and consume those with `var()`. Do not edit global runtime tokens or generated token files. When a shared component also appears on surfaces outside the assignment, scope the change or add an opt-in variant so those surfaces stay as they are. A global migration needs separate approval.

Look one up instead of guessing:

    npm run design:value -- pageTitle

A screen normally needs five or six of them. More than that usually means hierarchy is being done by naming instead of by contrast.

Figures of 44 to 72 px are experimental. Use them only in a visibly marked Lab prototype, as local values in that prototype. They need a reviewed and owner-approved semantic token before any shipping screen uses them. Until then a shipping screen leads with the largest suitable one of the 55 roles plus space, surface and position. The names below are proposals and no such token exists. The two smaller rows are proposals too: outside a prototype use one of the 55 roles.

| Token              | Phone to wide | Use                                 |
| ------------------ | ------------- | ----------------------------------- |
| `--lx-figure-hero` | 44 to 72 px   | The one figure or phrase that leads |
| `--lx-figure-1`    | 32 to 44 px   | Main value of an important card     |
| `--lx-figure-2`    | 24 to 30 px   | Supporting values                   |

Figures: bold, slightly tight tracking in Latin, tabular digits where values line up or tick. Make units and decimals smaller and quieter than the number. SF Pro Rounded suits rings, reps and playful client moments, not finance.

## Arabic

- Usually one or two pixels larger than the Latin beside it, with leading of about 1.5 to 1.7 for reading text and 1.3 for headlines. Tracking is always zero. No all-caps tricks, no italics.
- Weight reads heavier in Arabic at small sizes and lighter at display sizes. Judge by eye.
- Arabic headlines can lead a page as strongly as a number. Use that.
- Copy is Egyptian Arabic, short, warm and gender-neutral. Write it in Arabic first. Do not translate your English placeholder.
- Western digits stay, as in the rest of the app.

## Mixed text and direction

- Lay out with logical properties: `ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`.
- Isolate names, codes, emails, amounts and units with the project's `Bidi` component or `<bdi>`. Without it, "96 kg" at the end of an Arabic line jumps to the wrong side.
- Mirror: layout, back and forward arrows, progress, sliders. Do not mirror: chart time axes (oldest left, newest right, owner decision S83-PO-11), digits, clocks, play buttons, logos, checkmarks, photos.
- Test with `أحمد Ali`, `6,000.00 EGP`, a long workspace name and a two-line Arabic title at 390 px.

Preserve current font variables and loading. Verify actual faces and fallback. Interactive floors EN/AR are 14/16px at default scale, secondary 13/14px, inputs at least 16px. Apply interactive floors to sortable headers and inline links. Give Arabic zero tracking. Adapt the container before reducing type.
