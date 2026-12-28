# Language and direction

Treat Arabic as a design input from the first sketch. Resolve locale, direction and theme at first paint. Use the feature’s bilingual catalog. Match its approved Egyptian Arabic voice and concise English. Preserve exact security wording. Never translate database identifiers or derive permissions from displayed text.

- Prefer logical inline and block properties. Mirror directional navigation once. Keep logos, media controls, numeric values and non-directional icons in their intended orientation.
- Use [Bidi](https://github.com/sekiirro/LIFTER/blob/445797c6/components/ui/Bidi.tsx) or appropriate native isolation for names, codes, email addresses and mixed units. Keep Western digits in the existing app conventions. Exercise real examples such as `أحمد Ali`, `96 kg`, `6,000.00 EGP` and `name@example.test`.
- Preserve meaningful DOM and Tab order in both directions. Verify caret movement, selection and copy/paste. Leave room for Arabic ascenders and descenders. Review multi-line labels at narrow widths.
- Keep labels visible after entry. Explain the next action in the user’s language. Example recovery actions are “حاول تاني” and “Try again” when the approved catalog permits them.
