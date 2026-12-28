# Product tours after a portal redesign

For every session that redesigns a page of the trainer portal, the client app, the Workspace Owner portal or the sales pages. The Product Tours studio reads everything below by itself: **you never change, rebuild or restyle the studio.**

## In five steps

1. **Keep the names.** A tour points at `data-tour="tp-today-queue"`, never at a position. Move the name to the element that does the same job now. That is all most redesigns need.
2. **Keep the sample true.** `/showcase/<portal>/…` has to draw the redesigned components on made-up data. The studio points and plays on it.
3. **Update your portal's file**, `lib/tours/portals/<portal>.ts`, if a page, a name or a word changed (next section).
4. **Capture again**, with the app running with `LIFTER_SHOWCASE=1`:

   ```
   npm run tours:capture -- --portal trainer --base http://localhost:3000
   ```

   One page: add `--page requests`. A portal takes under a minute.

5. **Check the tours people made, and the captures:**

   ```
   npm run tours:check -- --portal trainer --base http://localhost:3000
   npx vitest run tests/unit/tours tests/unit/platform-owner/tour-anchors.test.ts
   ```

   Both must pass. Commit the photographs and `public/platform-owner/tours/<portal>.json` together with your page.

Then open `/studio/tours` once and look: the list shows by itself which tours need a repair.

## What belongs where

| What                                                               | Where                                                    | Who changes it               |
| ------------------------------------------------------------------ | -------------------------------------------------------- | ---------------------------- |
| The name of an element                                             | `data-tour` on the element itself                        | The portal's session         |
| Pages, words, what may be pressed, renames                         | `lib/tours/portals/<portal>.ts`, one file per portal     | The portal's session         |
| Photographs, and where each part is on them                        | `public/platform-owner/tours/`, one JSON file per portal | `npm run tours:capture` only |
| Spotlights, the light under the pointer, search, the list of parts | Worked out from the three above                          | Nobody                       |

A saved tour holds a page address and a name. It holds no coordinates, so nothing in the database has to change when a layout does. While somebody is looking at a page, the place is measured on the live element; the captured positions only serve the pictures and the search.

The studio asks for the JSON files again each time it opens, and a photograph's address changes with its content. Replaced captures therefore show without a new build. Only a page or a word you add to a portal's file needs the ordinary build your redesign needs anyway.

## The portal's file

```ts
pages: [{ path: '/requests', preview: '/showcase/trainer/requests', name: n('Food requests', 'طلبات البدائل'),
          keeps: ['tp-requests-list', 'tp-requests-filter', 'tp-requests-answer'] }],
places: { 'tp-requests-filter': { name: n('Request filters', 'فلاتر الطلبات') } },
renamed: { 'tp-requests-tabs': 'tp-requests-filter' },
replaced: {},
```

- **`name`**: the words on the page itself, in both languages. A name on the page without an entry works too: it is called by its label or heading.
- **`keeps`**: three to six names the page promises. Capturing fails when one is gone.
- **`press`**: only for controls that move around the app or open a menu. Never for one that changes, sends or pays; the runner refuses to wait for those.
- **`renamed`**: the same part under a new name. Saved tours follow by themselves, for people too. Prefer keeping the old name.
- **`replaced`**: another part does the job now. The owner is offered it as a repair; it is never applied by itself.

| Your redesign…                    | Do this                                                                                                                      |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| moved, resized or restyled a part | Keep its name, capture                                                                                                       |
| gave a part a new name            | `renamed`, capture                                                                                                           |
| merged two parts into one         | Keep one name; put the other in `renamed`                                                                                    |
| removed a part                    | Remove its entry. `tours:check` lists the tours that lost it; the owner repairs or removes the step                          |
| added a part                      | Put `data-tour` on it, capture; add an entry if its own label is not clear enough                                            |
| added a page                      | A showcase page with sample data, an entry in `pages`, capture                                                               |
| removed a page                    | Remove the entry and its photographs. Steps on it say so in the studio and are passed over or shown in the middle for people |

Names follow PC-TOUR-1 in `AGENTS.md`: `<area>-<thing>`, lowercase, with dashes. A menu item is `<area>-nav-<thing>` or `tab-<thing>`; the studio keeps those out of the way because they are on every page.

## Reading the answers

```
~ trainer /requests desktop      14 parts  gone: tp-requests-tabs; new: tp-requests-filter; looks different (61 %)
! client /home phone             /showcase/client/home is closed or gone (404). The app has to run with LIFTER_SHOWCASE=1.

  Answering food requests: trainer, people have it now (2.5)
    step 2, /requests: "tp-requests-tabs" is gone, perhaps "tp-requests-filter" now. People see it in the middle of the page.
```

- `~` something changed, `!` it could not be captured. A page on one screen is written only when both languages and both themes worked; otherwise its old captures stay.
- `tours:check` changes nothing. It ends with an error when captures are out of date, a promised name is gone, or a saved tour lost a place.
- Tours are read from the local database only, never from a remote one. For another copy, save its tours as JSON and use `--tours tours.json`; `--tours none` leaves them out.

All options are at the top of `scripts/product-tours/tours.mjs`. The two screens (desktop 1280 × 1000, phone 390 × 780), the languages and the themes are set there, once.

## If something is wrong

- **"fewer than three named parts, or never stopped loading"**: the sample shows a loading state forever, or lost its `data-tour` names.
- **A place is on the page but the studio says it is gone**: it is hidden on both screen sizes, or its `data-tour` is on an element without a size (`display: contents`).
- **The wrong element is lit**: two visible elements carry one name. The first one wins; the studio warns about it.
- **A page "looks different, which may be the hour of the day"**: its sample data moves with the clock (`clock: true` in the portal's file), so this alone is not an error. Capture such a page by day: late in the evening the trainer's Today shows tomorrow's work.
- **Everything "looks different"**: another font or browser version drew the pages. Compare one picture by eye before you replace them all.
