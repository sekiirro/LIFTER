# Motion • decide what changes and why

| Purpose | Example | Failure test |
|---|---|---|
| Feedback | press, focus, rejection | keyboard can act before visual feedback completes |
| Functional | expand details, popover | rapid reopen never drops focus |
| Spatial | move set to another day | destination and source stay understandable |
| Signature | theme switch, glass nav, meal carousel | static path communicates the same result |

Use [motion.json](../foundations/motion.json). A named timing pair takes precedence over the generic scale. Durations are ms. Convert once for APIs expecting seconds. Standard for local changes, Enter for appearance, Exit for dismissal, Spatial for movement through space. Linear only for constant-rate motion. Use duration + bounce for tuned springs or physical velocity with mass, stiffness and damping for live gestures. Never combine both models.

Give state immediately. Prefer CSS for simple transitions, Motion for React for interruption or gestures. Check both motion and framer-motion imports before adapting examples. Prefer transform and opacity. Avoid transition-all, physical left/right movement, layout-changing animation, blanket list staggers and scroll hijacking. Keep orientation in RTL. Measure any justified exception. Never delay typing, saving or navigation for choreography.

Invalid input can receive one decaying 3–5px feedback motion over 240–360ms after rejected submit. Never shake while typing or on server failure. Reduced motion removes travel, shake, looping and elaborate morphs, preserves focus and final meaning. Check theme switch, interrupted sheet, long list, rapid reversal and a cold font load. Record device, frame trace, dropped frames and layout shift. Aim for 60 fps on reference hardware. Field INP p75 target ≤200ms. Do not infer field performance from a local trace.
