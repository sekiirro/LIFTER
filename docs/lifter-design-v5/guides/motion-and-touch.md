# Motion and touch

Use when something moves, opens, drags or answers a press.

Motion here has four jobs: show where something came from, confirm that a touch landed, keep a person oriented when the view changes, and give a small moment of delight when something good happens. If it does none of these, leave it still.

## Feel

- **Answer at once.** Visual response starts on press, not on release. Scale around 0.97 on compact buttons and cards you can press. Large surfaces need less.
- **Springs for things you touch, short curves for things that appear.** Anything a finger moves must be interruptible: grab it midway and it follows.
- **Things come from somewhere.** Popovers grow from their trigger, sheets rise from their edge, a detail opens from its row. Exits are quicker than entrances.
- **How often decides how much.** A command palette opened fifty times a day should be instant. A plan sent to a client can take half a second and feel good.
- **Numbers can roll** when they change in front of the person, not on every page load. Verify installed dependencies.
- **Charts may draw once** in under 600 ms. Data is readable from the first frame.

| Moment                           | In                                    | Out                          |
| -------------------------------- | ------------------------------------- | ---------------------------- |
| Tooltip                          | 120                                   | 80                           |
| Menu, popover                    | 180 to 200                            | 120 to 140                   |
| Dialog, toast                    | 220 to 260                            | 160 to 180                   |
| Panel, sheet                     | 300 to 360, or a spring               | 220 to 260                   |
| A whole place opens from its row | 450 to 750 on a spring without bounce | The same way back, no slower |
| A celebration                    | up to 800, rare                       |                              |

Milliseconds. Candidate values, confirm with `npm run design:value`. Enter with `cubic-bezier(0.23, 1, 0.32, 1)`. Animate `transform`, `opacity` and, sparingly, `filter`. Use the `motion` package. The repo also carries `framer-motion`: do not add new imports of it.

## When a place opens from its row

The row, its name and its light are one thing that grows into the page. This is how it stays one thing:

- **What travels leaves first.** The name, the mark and the light set out on the first frame. Everything underneath is drawn a piece at a time while they are on their way, so nothing heavy shares a frame with the movement.
- **Nobody crosses anybody.** What stands on the path waits until the traveller has passed. On the way back the rows it passes wait too.
- **One identity per frame.** When one record replaces another, its name, its figures and its words change in the same frame. Only the light or the shape glides from one to the other. A number never counts from one gym's value to another's.
- **Going back is the same movement.** It ends where it began, at the same scroll position, with focus on the row.
- **Reordering a list:** the words step out, the shapes move, the words return. Names never slide through each other.

## Moments worth designing

A personal best. The first plan delivered. A streak kept. A check-in answered. A quiet "all done". These are where LIFTER can be loved. One memorable moment on a page beats ten small wiggles.

## Drag and drop

- The item lifts, casts a shadow and settles when dropped. The gap opens where the item will land. Auto-scroll near edges.
- Every drag has another way: move up, move down, "move to…", and arrow keys. Announce the new position. The same limits apply to both.
- Exercises and meals can depend on order. If a move is not allowed, show why at the place it was tried.

## Reduced motion

With `prefers-reduced-motion`, replace travel and scale with a short fade, or nothing. Keep feedback. Everything the motion said must still be visible without it.
