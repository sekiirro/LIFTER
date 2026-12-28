# Addendum: one shared video, and a workspace's own in its place (owner, 2026-12-26)

Replaces every earlier rule about "video variations". Lab only until released.

1. **Effective video = the workspace's own video, or else the shared one.** There is no third state: a workspace cannot hide the shared video.
2. The Platform Owner writes the shared video. The Platform Owner, the workspace's owner and its coaches write the same single record of the workspace (`public.exercise_overrides`). The last authorized save wins; somebody who looks at an older one is told before writing over it.
3. Taking a workspace's own video away brings the shared one back at once, and never touches its note or numbers.
4. A link that was given is the workspace's own even when it equals the shared one, so it stays when the shared one changes.
5. Records written before `20270320001000` may carry `video_url` in `blank_fields`. They are read as following; the next save drops the mark. No version was rewritten.
6. It lives in the Exercise Library, in the exercise's Video row. `/catalog-variations` only redirects there and keeps the workspace and the exercise.

Readers that agree (tested together in `tests/integration/exercise-videos.test.ts`): `workspace_exercise_index`, `catalog_exercise_detail` (exports, PDFs, the Exercise Lab) and `catalog_resolve_exercise_video` (the client's app).

## Kept for a separate review, not dropped

- Tables `exercise_variations`, `exercise_variation_versions` and the older functions around them (`catalog_workspace_variation_editor_state`, `catalog_search_variation`, `catalog_search_pre_cutover`): no page calls them any more, contract tests still do.
- `writeVariation`, `exerciseVariationEditorState` and `authoringWorkspaces` in `lib/catalog/server.ts`: same reason.
- `lib/catalog/video-variation.ts` holds only the rule about which hosts a video may come from. It is in use.
