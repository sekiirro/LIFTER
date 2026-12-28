# Accessibility • WCAG 2.2 AA

MUST use the [evidence matrix](frontend-gate.md). Meet the applicable 24×24 CSS px minimum including spacing exceptions under WCAG 2.5.8. Use [product control sizing](../patterns/controls.md) as the single product reference. Aim at 7:1 for sustained reading and 4.5:1 for large text. Maintain 3:1 for required non-text distinctions where applicable. Never rely on color or motion alone. On reorder announce the new position and apply identical constraints to keyboard and single-pointer alternatives.

## Manual pass

Run the actual task without a pointer. Inspect role, name, expanded/selected/disabled state, error association, progress announcements and visible focus after return. Test keyboard trap, meaningful headings, label-in-name and scroll into view behind sticky UI. Verify a real screen reader for critical flows. Test 200% text resize and 320 CSS px reflow or equivalent zoom, text spacing overrides and forced colors. Preserve the two-dimensional relationship within genuinely comparative content. Avoid whole-page sideways scroll. Honor safe areas and keyboard insets.

Measure normal text ≥4.5:1 and large ≥3:1 (at least 18pt regular or 14pt bold) subject to WCAG exceptions. Test interactive states after opacity and actual background compositing. Provide names and textual cues alongside status color. Avoid hover-only help. Verify focus remains visible under overlays. Evaluate dragging with single-pointer alternatives as well as keyboard. Allow paste, autofill and accessible authentication. Include axe results and manual evidence separately.

[WCAG 2.2](https://www.w3.org/TR/WCAG22/) · [Patterns](https://www.w3.org/WAI/ARIA/apg/patterns/) · [Playwright guidance](https://playwright.dev/docs/accessibility-testing)
