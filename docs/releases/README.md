# Releases and What's New

The Platform Owner writes an update once (`/studio/releases`), sees it in the four apps, and publishes it. Trainers, workspace owners, sales and clients read it in **What's New** (Arabic: **التحديثات**). Accepted by the owner on 2026-12-27.

## Rules

1. **Who gets it.** The chosen apps, in all or in chosen workspaces. One database rule (`app_private.my_releases`) answers this for the list, for what somebody did with it and for its pictures. Whoever the app itself turns away (access ended, workspace suspended or archived) gets nothing.
2. **Updates switched off.** A workspace whose switch `client_tours` is off gives its clients nothing: no entry in the menu, no list, no must-read, no tour, no picture, and nothing is kept about them. The publish window says how many workspaces that is, and which.
3. **Opening by itself.** Only when the owner chose it, at most one in a visit, must-read first. A visit ends after half an hour away. It waits while somebody types, has something open, or fills in a form.
4. **Must read.** It comes back in every new visit until its last button is pressed. _Later_, the cross and Escape close it without finishing it.
5. **New.** Not opened yet. What went out before somebody joined is in their list, but is not counted and does not open by itself (unless it must be read).
6. **Buttons.** An update cannot go out to an app that does not have the page or the tour a button opens. The owner can fix it or publish without that app. If a page or tour goes away later, the button closes the update.
7. **Publishing.** One press has one key. When no answer comes, the page asks what happened; after "it did not go out" that press can never do anything any more, however late it arrives. Asking cancels only that press; the words stay as they are.
8. **Two windows.** A save says which version it was made from. Another window's words are never written over; the page asks.
9. **Planned.** A planned update goes back to the drafts before it is changed. Its time is kept and offered again. Once its minute has passed it cannot be pulled back, only taken down.
10. **Taken down.** It disappears for everybody at once, with its pictures. Publishing it again does not reopen it for people who finished or closed it; a copy does.
11. **Pictures** are private and only open through `/api/release-media/<name>` for somebody who gets an update that shows them. No address works for anybody else, and none expires.

"Opened" counts everybody who opened it or did anything with it. "Read to the end" counts those who pressed the last main button.

## Where

| Part                                  | Place                                                                                                                 |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Database                              | `supabase/migrations/20270326000000_releases_whats_new.sql`                                                           |
| The page                              | `components/po/releases-desk/` (`port.tsx` is what it needs, `live.tsx` the server, `sample-port.ts` the sample page) |
| The message, in every app and preview | `components/releases/message/`, its light in `components/releases/light/`                                             |
| What's New in the apps                | `components/releases/ReleaseHost.tsx`, `components/releases/whats-new/`                                               |
| Rules shared by page and server       | `lib/releases/`, shapes in `lib/platform-owner/releases.ts`                                                           |
| Addresses                             | `app/api/platform-releases`, `app/api/whats-new`, `app/api/release-media`                                             |
| Keys of the page in the shell's list  | `components/po/deck/pageKeys.ts`                                                                                      |
| Samples                               | `/showcase/releases/{day,empty,one,many,long,loading,error}/studio/releases`                                          |
| Tests                                 | `tests/integration/po-releases.test.ts`, `tests/unit/releases/`, `tests/e2e/releases.spec.ts`                         |

Product Tours are a part of their own (`docs/product-tours/REFRESH.md`). A tour that a published or planned update starts cannot be deleted.
