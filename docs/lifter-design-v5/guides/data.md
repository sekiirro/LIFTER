# Numbers, charts and overviews

Use when a screen shows quantities, change or status.

## Ask what the person wants to know

Pick the question first. The form follows, and there is almost always more than one good form. Optional study in boards/one-fact.png.

| The question           | Some honest forms                                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| How much, right now?   | A big figure alone. A figure inside a sentence. A dial if there is a real limit or goal                                            |
| Is it changing?        | Area or line that bleeds to the edge. Bars with one lit. This period over a ghost of the last. A slope between two points          |
| What is it made of?    | One thick segmented bar. Unit dots, where each dot is a person. Nested areas. A donut for two to four parts, when one part matters |
| How did we get here?   | A bridge: start, added, lost, now                                                                                                  |
| Who or what is ahead?  | Rows whose own background is the bar. A podium. Faces placed along a line                                                          |
| When does it happen?   | A calendar of tones. A 24 hour ring. A strip of days                                                                               |
| How close to the goal? | A path with a marker. A ring. A range with a tick                                                                                  |
| Is anyone in trouble?  | Names and faces with the reason, not a count. The longest wait first                                                               |
| What just happened?    | A short feed with faces. A before and after                                                                                        |
| What does it all mean? | One sentence in the user's language, with the numbers set inside it                                                                |

If your answer is always a list with progress bars, you stopped at the first idea. If the page has six charts and nobody can say what changed, you chose pictures before questions.

## An overview

The platform owner opens it to feel the pulse of the platform and notice what moved: new people, active and quiet workspaces, coaches carrying too much, renewals coming, money, things waiting. Money is one voice in it, not the frame. The structure is yours. Useful raw material: change since last visit, unusual versus normal, one thing worth celebrating, one thing worth a call, where the platform is alive right now.

- Mix time scales: now, this week, the long arc.
- Separate "a state" from "an event" and from "something to do".
- Show names where a name helps more than a count.
- Offer drill-down where a useful authorized destination exists. Coming back lands on the same spot.
- Test it on a normal day, a very good day, a bad day, and an empty first week as relevant. These are possible probes, not required fixtures.

## When there is little data

Try the thinnest credible case early. Optional study in `boards/little-data.png`.

- **One period:** zoom in only when real finer-grained data exists. Otherwise show the known observation with its period. Show the time not yet lived as open, not as zero.
- **One item:** stop ranking. Make it a portrait: name, picture, what it holds, what comes next.
- **A handful of people:** consider individual context only for authorized users.
- **Zero that is good news:** say so in words, with the next date to care about. "كله مدفوع" beats "0".
- **Zero that means "not started":** offer the first step.
- **Several zeros in a row:** fold them into one sentence. Never draw empty tracks for them.
- **Nothing to compare with:** show the next comparison date only if known.
- **Part of the total is unknown:** keep it beside the total, visibly different, with the action that resolves it. Never draw it to scale.

If a section still has nothing to say, remove it until it does.

## Craft

- The chart is a designed object: choose curve, thickness, end cap, fill, fade and highlight. Default library styling is a draft.
- Name things on the chart before reaching for a legend. Mark the event that explains the bump.
- Drop axis furniture people do not need. Keep bars starting at zero.
- Point at something: the latest, the peak, the odd one.
- Hover and tap give exact values, arrow keys move between points, and one short sentence describes the chart to a screen reader. Offer the figures as a table where people need to read them exactly.
- No second vertical scale. Two measures become two pictures or one shared index.
- Use verified accessible colors consistently. Up to three hues for scattered marks. Yellow on white needs a label beside it.
- Time-series charts run left to right in both Arabic and English, oldest on the left and newest on the right (owner decision S83-PO-11). Mirror the surrounding layout, never the time axis. Digits and units never flip. Label the first and last date when direction could be misread. Calendar grids are not time axes and follow the page direction.
- Check the available chart stack. For dials, dots, bridges, calendars and rows-as-bars, plain SVG or CSS is usually shorter and looks better.

## Honest numbers

Unknown is not zero. Partial totals say so next to the number, at a size people notice. Never add currencies together. Never draw parts of a whole when the whole is incomplete. Details: [states and truth](states-and-truth.md).
