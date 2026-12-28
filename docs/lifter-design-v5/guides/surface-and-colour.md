# Depth, light and colour

Look at `boards/surfaces.png` and `boards/colour.png`. They show range and the usual mistakes, not a style to copy. Verify every exact value with `npm run design:value`.

The rules below describe what the approved pages have in common. The numbers are starting points that already passed the owner's eye. Move away from them when the result is better, and look at it in both themes when you do. They must never make two pages look alike: what a page's light _means_ is its own idea.

## Light

A gradient is a light on one material, not two paints.

- **One hue.** Lightness, opacity and strength carry the change. The hue stays where it is. If someone can name two colours in it, it is two paints.
- **It dissolves on every side.** Where a light meets the edge of a card, a page or another section, it is already gone. No straight cut, no clipped glow, no place where it suddenly stops.
- **One light at a time.** Two lights with unrelated hues never overlap. Two of the same hue may, when they read as one.
- **It says something.** It marks the thing that leads, the thing under the hand, the place that just opened, or a figure. If nothing would be lost without it, leave it out.
- **Atmosphere and measurement are separate.** A light that measures something ends where the figure ends, and says so in words next to it. A light that is only air carries no edge that could be read as a value.
- **Nothing depends on it.** Text is measured against the brightest and the darkest point behind it. The page still works without the light: no WebGL, reduced transparency, print.

### Building it

| Need                 | Starting point                                                                                                                                       |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| A lit card           | `radial-gradient(130% 170px at <corner>, color-mix(in oklab, var(--tint-fill) var(--light-lit), transparent), transparent 72%)` over the card colour |
| Strength             | `--light-faint`, `--light-lit`, `--light-strong`. They are strengths, not colours, so the light follows the workspace's own `--tint-fill`            |
| Mixing               | `in oklab`, into the surface's own grey. Never through `srgb`, never towards another hue                                                             |
| A soft end           | Four or five stops on an eased curve, or a mask that fades. Two stops always show where they end                                                     |
| A wide or dark light | Fine, still noise of about one step of brightness. Without it a dark gradient over about 400 px shows stripes                                        |
| A light that moves   | Draw it once on a canvas or move it with `transform`. Never animate a gradient's stops                                                               |

### What goes wrong

| It looks like                           | The cause                             | Instead                              |
| --------------------------------------- | ------------------------------------- | ------------------------------------ |
| Teal at one end, violet at the other    | The hue travels with the fade         | Hold the hue, fade the strength      |
| A bright block with a cut side          | The gradient fills a box              | Let it end inside the box            |
| Vertical stripes in a dark room         | Too few steps over too many pixels    | Add noise, or make it shorter        |
| A brown or red glow on a shared page    | A logo's colour was used on a surface | Keep it inside the mark              |
| A blue haze on every card               | Light used as decoration              | Light one thing                      |
| A page that looks like last week's page | The recipe was used as the idea       | Start from what this page has to say |

## A workspace's own colour

Its colour belongs to things that are its own: its mark, and inside its own pages its buttons, links and selected states. `deriveBrand` in `lib/design/color.ts` gives the readable versions.

Where several workspaces are on one page, the colour stays inside each mark. It does not tint a row, a panel, a hover state, a chart or the page. That is what keeps any two brands from clashing, and it is how the owner recognises a gym: by its mark.

Never do either of these: paint a surface with `var(--brand)` mixed by hand, or change what a tenant chose. If a brand fails on contrast, use the derived pair and keep the original in the mark.

## Colour in data

One hue in several strengths is the default for parts of one thing and for how much. Two hues with grey between them are for below and above a reference. Separate hues are for things that are truly different kinds and stand next to each other, and then they stay the same through the whole view.

Success, attention, error and waiting keep their own colours, always with an icon and a word. Nothing else borrows them.

## Surfaces

Build groups with closeness, alignment, tone and type before a line. A surface holds an answer that stands on its own. A well holds what can be typed in or set. Leave reading and comparing connected on the page. Do not stretch a small group to match its neighbour. Glass and shaders are allowed on a named surface with a still fallback, when they show something behind or beneath.

## Seen on the approved pages

Use these to see how differently the same rules can look. Do not take their layouts.

| Page                         | What its light means                                                                                                                            | Where                                             |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Workspaces, "Daylight"       | Each workspace is a sheet that reaches as far as its figure. The bright line under it is LIFTER's percentage                                    | `components/po/daylight/light.ts`                 |
| Forms Studio                 | The question that is open is lit from its corner. The others stay in the page's grey                                                            | `components/forms-studio/editor.css`, `.fr-ln-in` |
| Registration approvals       | The light stands at the step a person has reached, and moves on with them. The page is about one workspace, so it is in that workspace's colour | `components/po/approvals/arrival.css`, `.ar-glow` |
| Registration links           | The chosen package and the finished pass are lit, nothing else is                                                                               | `components/po/links/dialog.css`, `.rx-pass`      |
| Workspace Studio, "The Year" | None. Twelve months carry the page                                                                                                              | `components/po/studio/year.css`                   |

## Checking

Measure text and the graphics that carry meaning on the weakest real backdrop in both themes, with a nearly white brand and with a saturated one. Use `tint-fill` with `on-tint` where that pair is verified. Handles and controls that sit in a light need their own contrast: dark on a light page, light on a dark one. Then cover the light with your hand and ask whether the page still says the same thing.
