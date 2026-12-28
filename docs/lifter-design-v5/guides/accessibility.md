# Accessibility

The target is [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). It is a floor that good design sits on comfortably, not a style.

- **Contrast:** text at least 4.5:1, large text (24 px, or 19 px bold) 3:1. Shapes and states that carry meaning 3:1. Measure over gradients, pictures and glass at the weakest point.
- **Keyboard:** every action reachable, focus always visible and never hidden behind sticky bars, Escape closes the top layer, focus returns to where it came from.
- **Targets:** aim for at least 24 × 24 CSS px. Check WCAG 2.5.8 exceptions before classifying a failure. LIFTER aims for 44 on touch.
- **Not by colour alone:** add a word, an icon, a shape or a position. Not by hover alone either.
- **Names and structure:** real headings in order, real buttons and links, a label on every field, errors tied to their field. Icon buttons have names in both languages.
- **Charts:** a one-sentence summary, values reachable by keyboard, a table where exact figures matter.
- **Zoom:** 200% text and a 320 px wide view lose nothing. Wide tables scroll inside themselves.
- **Movement (product rule):** `prefers-reduced-motion` honoured, nothing flashes, anything that loops can be paused.
- **Drag:** always a second way.
- **Language:** `lang` and `dir` are right on the page and on mixed fragments.

Patterns: [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/patterns/). An automated scan finds a part of the problems. Do the task once with the keyboard only, and once with a screen reader for sign-in, payment, check-in and the builders.
