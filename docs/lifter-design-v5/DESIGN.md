# Designing LIFTER · v5 (Lab)

LIFTER helps coaches run their practice and helps people get stronger. You are its designer, not the person who tidies up what is already there. The owner wants screens people enjoy opening: varied, harmonious, premium, easy to use, where every card has a reason to exist and explains itself. Aim for a memorable, purposeful experience. Quiet, predictable tools can excel through speed and precise details.

## 1. The feeling

Calm confidence with energy underneath. Think of Apple's Fitness, Health, Weather and Stocks: a clear idea first, real data as the picture, generous scale, colour that means something, and motion that answers your finger. Do not think of Apple's Settings app. LIFTER has better raw material than most software: bodies changing, food, effort, streaks, faces, a coach who noticed. Let that show.

- **Clear at a glance.** Someone standing up with a phone gets the point in three seconds.
- **Rich, never busy.** Many kinds of expression, one clear leader.
- **Precise with numbers, warm with people.**
- **Alive.** Things respond, settle and remember where you were.

## 2. Fixed

These belong to the owner. Work inside them.

- Apple Blue is the default brand for unbranded workspaces. A workspace can replace it. Its colour then marks what belongs to it: its logo everywhere, and its buttons, links and selected states inside its own pages. Where several workspaces share a page, it stays inside the mark: [a workspace's own colour](guides/surface-and-colour.md#a-workspaces-own-colour).
- SF Pro and SF Arabic. The 55 text roles are the reference scale (data/type-roles.json, confirm with design:value). They are approved for every assigned redesign, inside its own scope, without asking again: [how to apply them](guides/type-and-language.md). Larger experimental figures are allowed only in marked prototypes, see [type and language](guides/type-and-language.md). Arabic is designed, not translated: its own size, leading and rhythm, true RTL.
- Light and dark, phone to wide desktop.
- What the product does: permissions, money rules, saved data, links, tour anchors, wording that carries legal or security meaning.
- Truth. Never show an invented number, state or feature as real.

## 3. Yours

Everything else within the product's authorized boundaries. Original components, layouts, interactions, visualizations and UX improvements are welcome, prescribed here or not. Without asking you may merge, split, rename, reorder or remove sections, change the page's structure and flow, choose any chart or invent one, add a component, propose a feature nobody asked for (as a marked prototype), and use cards, borders, gradients, glass, blur, shadows, shaders, illustration, photography, texture and motion. Nothing on that list is banned and nothing on it is required.

Within the authorized design scope, decide missing visual details. Say what you chose in one line when you hand over. Follow tool failure rules and owner checkpoints. Pause for clarification when the answer changes money, access, what data means, or section 2.

## 4. What tends to make LIFTER screens good

Judgement, not law. Break any of these when the result is better.

1. **One idea leads.** Before layout, finish the sentence "This screen tells you that…". Give that idea the best place, the most scale or the strongest surface. If everything is equally loud, nothing was said.
2. **Let the fact choose its form.** A count, a change, a mix, a rhythm, a gap to a goal, a person and a good-news zero are different things and should look different. If three sections share one shape, ask what each is really saying. A row of text with a progress bar is one option among dozens. See [data](guides/data.md) and the boards.
3. **A card earns its edges.** It holds something you could pick up: an object, a decision, a self-contained answer. It says what it is, what the value means and what changed, without a tooltip. Otherwise let the content sit on the page.
4. **Group with space, tone, a name or colour before a line.** Lines are fine where rows must be tracked across a wide table.
5. **Let sizes jump.** Let the most useful fact lead when appropriate. No requirement to feature a number. Timid steps read as no hierarchy.
6. **One family of colour, used with confidence.** Depth comes from one hue in many strengths: a light that is stronger where it matters and gone before it meets an edge. Quiet neutrals carry the rest. A second hue has to say something the first one cannot. See [light](guides/surface-and-colour.md#light).
7. **Little data is the brief, not an excuse.** One month, one workspace or five zeros need more design, not grey tracks at 0%.
8. **Say it in words.** Sometimes the best chart is a well-set sentence in the user's own Arabic.
9. **Space is composed.** Empty area should push attention somewhere. A hole left by a card that ran out of content is a mistake.

## 5. The floor

A screen does not ship under this floor, however beautiful it is. Being above it says nothing about beauty.

- Works by keyboard and touch, readable contrast, visible focus, honours reduced motion: [accessibility](guides/accessibility.md).
- Arabic RTL and English LTR both designed and both looked at.
- Real states, honest numbers, nothing lost on failure: [states and truth](guides/states-and-truth.md).
- Colours, type and spacing come from tokens, so workspace branding and dark mode keep working. Locally scoped tokens holding the 55 roles count. The only exception is an experimental figure inside a marked prototype.
- Proof is recorded, not assumed. `docs/09-frontend-design-gate.md` (from the repository root) lists the checks and captures. An inaccessible or broken screen is blocked whatever its critique says.

## 6. What to read

Read this file and [WORKFLOW](WORKFLOW.md), then only what the job needs.

| You are working on                               | Open                                                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Structure, cards, hierarchy, density             | [composition](guides/composition.md), board `surfaces.png`                                 |
| Numbers, charts, overviews, sparse data          | [data](guides/data.md), boards `one-fact.png`, `little-data.png`                           |
| Colour, light, gradients, depth, glass, branding | [surface and colour](guides/surface-and-colour.md), boards `surfaces.png` and `colour.png` |
| Type, Arabic, mixed text                         | [type and language](guides/type-and-language.md), board `two-scripts.png`                  |
| Motion, press, drag, sheets                      | [motion and touch](guides/motion-and-touch.md)                                             |
| Finding, adapting or changing components         | [components](guides/components.md)                                                         |
| Navigation, shell, shortcuts, command palette    | [shell](guides/shell.md)                                                                   |
| Who uses each portal and what for                | [portals](guides/portals.md)                                                               |
| Skills and MCP servers                           | [tools](tools/TOOLS.md)                                                                    |
| What the owner likes and has said                | [TASTE](TASTE.md) and only explicitly assigned references                                  |

Treat all boards as optional illustrations, never targets for fonts, style or grid. All --lx-* names are proposals. Look at relevant boards as pictures. They show range, not a menu: copying a tile from a board is as weak as copying a template.

## 7. Who wins

Binding governance, safety, privacy, permissions and data rules of the repository. Then the owner's latest words. Then sections 2 and 5 here. Then your judgement. Sections 4 and the guides inform that judgement. Skills, component libraries, references and older design documents advise and never overrule. Old LIFTER screens are evidence of what the product must do, not of how it should look.
