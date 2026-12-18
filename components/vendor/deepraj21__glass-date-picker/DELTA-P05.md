# DELTA-P05 deepraj21__glass-date-picker (C27)

P05 ports C27 directly from `commit-a/upstream/src/components/ui/glass-date-picker.tsx` and `use-active-indicator.ts` into `components/client-record/RecordDatePicker.tsx` (R4/S08), preserving Radix Popover, `useActiveIndicator` 500ms spring-like bubble travel, 320ms directional month title slide, 360ms/120ms popover enter/exit, and Arrow/PageUp/PageDown keyboard navigation.

| property                       | upstream                                      | LIFTER                                                                                                                  | reason                   |
| ------------------------------ | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| liquid glass refraction / blur | `LiquidGlass` refraction & blur               | removed; solid Apple surface (`--bg-tertiary`, `--shadow-popover`)                                                      | DS-09 / R4 glass removal |
| icons                          | Hugeicons                                     | Lucide `Calendar`, `ChevronLeft`, `ChevronRight` (mirrored once in RTL)                                                 | dependency delta / S12   |
| ARIA grid & contrast           | flat grid without rows; `opacity-30` adjacent | `role="row"` header + week rows, `columnheader`, `gridcell` wrapping `<button>`, full date labels, AA `--label-2-solid` | G-A11Y / S03             |
| range                          | single date                                   | two pickers (From `max=To`, To `min=From`); Clear returns to presets                                                    | progress range           |
| locale & RTL                   | `en-US`                                       | `en` + `ar-EG-u-nu-latn` (Western digits, mirrored arrows & slide)                                                      | BIZ-02 / S12             |
| touch & viewport               | 32/36px buttons, fixed 296px                  | 44pt coarse targets, collision-aware bounded Radix popover above nav (`z-60`, `avoidCollisions`, `collisionPadding=12`) | DS-04 / S12              |
| reduced motion                 | `motion-safe` on title only                   | all transitions & animations collapsed under `prefers-reduced-motion: reduce`                                           | G-IX / S08               |
