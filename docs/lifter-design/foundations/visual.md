# Visual decisions • the smallest legible hierarchy

## Choose by function

Use SF Pro for Latin and SF Arabic for Arabic. Use Rounded only for an assigned role. Confirm actual font, weight, fallback and computed line box at cold load and after settling. Read [typography.json](typography.json) by role, profile and language. Lab values derive from Muse Balanced C with [documented adjustments](../review/TYPE-DELTA.md). A related Muse style is descriptive only. Never silently inherit a different role.

At a reference 16px root divide size and tracking by 16 for rem, and leading by size for unitless line height. Keep Arabic tracking zero. Minimum internal targets for interactive text EN/AR are 14/16 and secondary 13/14. A sortable header must pass the interactive floor. Never scale down an input visually. Use appropriate clickable text styles when plain labels become actions. Use the available space and input context to select the profile. For the first pilot use the mobile type profile unless width is at least 1024 CSS px with a fine primary pointer. Compare 767/768 and 1023/1024, touch tablets and narrow containers. Decide task density, input target and typography independently. Use tableHeaderSortable for clickable table headings and data-inline for inline links inheriting body size. If the surrounding text is below the interactive floor, increase that line or use a separate action.

**Studio example.** Read the full question at 16/26 Arabic and 14/20 English. Let the outline use two lines, then expose the complete question through focus, tap or expansion. A 320px rail is a starting point. A tooltip alone fails touch. Test “إيه أكتر تمرين بتحس إنك مش قادر تعمله بسبب الإصابة؟” with number, drag handle, type icon and trailing action. Collapse a panel before shrinking the text.

## Color decisions

[token-reference.json](token-reference.json) records existing CSS names and selected values at the pinned revision. The live source remains design-system/tokens.source.mjs. Use --bg and --label for core reading, --tint for a brand accent, --tint-text for interactive text and --tint-fill with --on-tint for a primary action. Never infer text contrast from the accent swatch. Recheck composited backgrounds, opacity, high contrast, dark surfaces and any workspace tint. The default separator is decorative unless its measured contrast is sufficient to carry meaning.

| Meaning | Treatment | Example |
|---|---|---|
| Needs a person to act | warm attention + named action | محتاج مراجعتك |
| Waiting on someone else | neutral + responsible party | مستني رد المدرب |
| Operation in flight | local activity, retain width | جاري الحفظ |
| Active or saved | success text / icon after confirmation | اتحفظ |
| Failed or overdue | error text + consequence and route to recovery | الحفظ فشل. جرّب تاني |
| Selection or primary action | vivid blue with a second cue | selected row with check or focus ring |

Resolve the caller and domain state before mapping pending. Keep package tiers and urgency separate. Never globally recolor a business enum. Audit custom and local status maps, raw colors, arbitrary Tailwind values, transparent text, font shorthand and physical direction. Compare changed lines to the prior baseline. For a missing semantic role propose a source token, regenerate and inspect every consumer after separate implementation approval.

## Fonts and status
Use the repository fallback stacks from [tokens](https://github.com/sekiirro/LIFTER/blob/main/app/design/tokens.css). Test SF Arabic Fallback Win/Linux and SF Pro Fallback, system-ui and Segoe UI under delayed loads. Verify intermediate weights 450, 550, 650 and 750 with real fonts and fallbacks. Keep only if distinguishable and stable. Proposed Frozen uses cyan, Approaching uses orange and Expired uses red. The historical status snapshot records the old implementation only. Test on all actual surfaces.
