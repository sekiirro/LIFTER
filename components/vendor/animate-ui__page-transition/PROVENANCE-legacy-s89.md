# Animate UI Page Transition provenance

- Component: `components-page-transition` (Next.js App Router)
- Upstream page: https://animate-ui.com/docs/primitives/animate-ui/page-transition
- Registry source: https://animate-ui.com/r/components-page-transition.json
- Retrieved: 2026-12-04
- Registry package version: Animate UI React 2.4.6 (`@animate-ui/react`); the registry file itself has no independent version field.
- Upstream source: `C:/Users/NEW LAP/.lifter/p9/s89/src/animate-ui__page-transition/page-transition.tsx`
- Vendor copy: `components/vendor/animate-ui__page-transition/page-transition.tsx` (extracted from the registry item's `content`, UTF-8 without BOM; byte hash checked against the retrieved source)
- Demo/source JSON: `C:/Users/NEW LAP/.lifter/p9/s89/src/animate-ui__page-transition.json`
- License: MIT + Commons Clause, copyright Elliot Sutton (2025), as declared by `@animate-ui/react` 2.4.6. Redistribution is within the application; preserve attribution and license terms.
- Runtime dependencies: existing pinned `@animate-ui/react` 2.4.6, `motion` 14.14.0, and `next` 16.4.6; no package change.

## Adaptation delta

| Property       | Upstream                   | LIFTER                                            | Reason                                                                              |
| -------------- | -------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Fade enter     | 300 ms                     | 180 ms                                            | PO requires a fast transition no longer than 200 ms.                                |
| Fade exit      | 150 ms                     | 120 ms                                            | Keep the exit within the same short transition window.                              |
| Reduced motion | Uses Fade crossfade        | Instant opacity-preserving targets (0 ms)         | LIFTER requirement is no page motion when reduced motion is requested.              |
| Effect         | configurable; default Fade | Fade keyed by pathname at the root route boundary | Keep route motion separate from same-route locale updates and preserve route state. |

All other effect implementations, easing values, geometry, shared-element behavior, frame capture and browser View Transition wiring are copied unchanged into `components/animate-ui/page-transition.tsx`.
