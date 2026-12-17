# DELTA P19W: C31 PasswordStrengthInput and C27 date picker use

C31 (`components/ui/PasswordStrengthInput.tsx`): added optional props `showLabel`, `hideLabel`, `hint`, `error`, `required` (localised toggle names, helper + error text linked by `aria-describedby`, `aria-invalid`); the input is forced `dir=ltr`. Styles in `primitives.module.css` `.field/.passwordControl` moved to Apple tokens (flat fill, tint focus outline, red invalid outline, full width, `--control-lg` height) so it matches `ds/TextField`. Behaviour (strength bars, toggle) unchanged.

C27 (`GlassDatePicker`) was evaluated for date of birth and NOT used: it only offers month navigation (previous/next/PageUp/PageDown), so a client aged 30 needs about 360 month steps. Date of birth is therefore composed from three approved C42 Selects (day, month, searchable year) and validated with `isPastCalendarDate`. This is a recorded adapter limitation, not a workaround of the manifest.
