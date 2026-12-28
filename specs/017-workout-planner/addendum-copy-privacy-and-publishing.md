# Addendum: what a workout plan carries to another client, and what may be published (owner, 2026-12-26)

## To another client (FU-17)

`app_private.workout_for_other_client` is the only rule. `copy_plan_to_draft` uses it, and so does the Exercise Lab's "Bring from another plan" (`workout_plans_to_borrow`).

- **Goes along:** days and their order, exercises, sets, loads, reps, rest, RIR, alternatives, the lines the Exercise Lab writes itself (tempo, drop sets, supersets, exact rests), and a note or description that is word for word the library's own.
- **Stays behind:** the plan's name and note, the notes of its days, every other sentence on an exercise, and a day's title unless it only says what is trained ("Push", "علوي 1"). A coach's own sentence cannot be told apart from a message to the client, so it stays.
- A copy for the same client, and a copy of a template, are unchanged.

## Publishing

`ready_and_publish_plan` answers `invalid_document` with `reason` `empty_day` (a training day without an exercise) or `no_days` (no training day at all), and without a reason when the document breaks the plan's own rules. Nothing is written. Rest days, drafts, templates and versions that are already published are not affected.
