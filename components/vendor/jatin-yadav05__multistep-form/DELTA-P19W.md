# DELTA P19W: C32 jatin-yadav05 multistep-form (21st)

Commit A unchanged under `commit-a/`. Commit B = `components/ui/MultiStepFlow.tsx` (stepper, progress bar, step transition, Back / Continue affordances). The demo's own three text-input steps are demo content and are replaced by host-provided step bodies.

| property           | upstream                                                 | LIFTER                                                                                                                | reason                 |
| ------------------ | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| step bodies        | fixed Name/Email/Goal inputs                             | `children` supplied per step (Package, Client, Payments)                                                              | data binding           |
| circles            | `bg-foreground`, glow `blur-md animate-pulse`, shadow    | solid `bg-tint-fill` (current), `bg-fill-secondary` (done), `bg-fill-quaternary` (upcoming); no glow                  | Apple DS, no glow/blur |
| connector          | 1.5 px line scaling 700 ms                               | same, `transform-origin` flips in RTL                                                                                 | RTL                    |
| progress bar       | `bg-gradient-to-r`                                       | solid `bg-label-secondary`, 700 ms width transition, `role=progressbar`                                               | no gradients, a11y     |
| step labels        | none                                                     | `sr-only sm:not-sr-only` label beside each circle (accessible name includes step number + label), `aria-current=step` | wayfinding, WCAG 2.5.3 |
| targets            | 36 px circles                                            | min 44x44 button hit area                                                                                             | touch targets          |
| Continue / Go back | shadcn Button + text button                              | ds `Button` (host) + `FlowBack` with RTL arrow                                                                        | DS parity, RTL         |
| enter animation    | `animate-in fade-in slide-in-from-bottom-2 duration-700` | `ds-pop-in` 350 ms, `motion-safe` only                                                                                | reduced motion         |
| focus              | `autoFocus` input                                        | step heading receives focus after a step change (not on first mount)                                                  | a11y                   |
| completion card    | built-in "You're all set"                                | removed (host shows ToastSave success)                                                                                | host flow              |
