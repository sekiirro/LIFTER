# S93 BE-16 PO decisions — spec 024

## MCQ BE16-PD-03 — explicit leaderboard opt-in data

The Cairo fixture brief requires opted-in clients only. The existing candidate pool reports eligibility and opt-out, but has no affirmative opt-in field.

- A. Add an affirmative consent field/flow, then seed only clients with recorded opt-in (**recommended**; matches the literal fixture requirement).
- B. Treat “not opted out” as opted in (changes the privacy meaning of existing data).
- C. Keep the Cairo publication fixture blocked until an affirmative opt-in source already exists.

Impact: The adapter stops before candidate creation without an affirmative opt-in signal. The current Stack C authorized candidate-pool read also returns `not_permitted` for the named workspace; no leaderboard rows or publications were created.

Decision status: open; no option is approved or treated as existing consent.
