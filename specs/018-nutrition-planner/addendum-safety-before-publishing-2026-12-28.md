# Addendum: safety warnings before a nutrition plan is published (owner, 2026-12-28)

## The decision, in the owner's words

> Nutrition safety warnings: critical warnings should block publishing. Non-critical warnings require explicit acknowledgement. Finalize the classification during clinical review.

> Remove the pregnancy question from the Master Intake Form. I never requested it. Preserve existing historical submissions and remove any unintended dependencies.

Later the same day, on what is critical:

> - Leave the pregnancy question removal as implemented.
> - Under 18: warning requiring acknowledgement, publishing allowed.
> - Underweight with a calorie deficit: warning requiring acknowledgement, publishing allowed.
> - Below 800 kcal/day: retain the hard publishing block.
> - Other warnings require acknowledgement.
>
> Apply consistently across all publishing paths and update the tests and specifications. Keep clinical review pending.

## What the page and the server do

- **Critical (a day under 800 kcal):** the plan cannot be published while the warning is there. Nobody can acknowledge it away. The coach changes the plan, or corrects the client's details in the calculator when those are wrong.
- **Not critical:** one box under the warnings says that they were reviewed. Publishing waits for it. The yes covers exactly the warnings on the screen: a new one asks again.
- **What could not be checked asks too:** a missing age, weight, height or daily need, a food that cannot be counted, and an allergy the client wrote.
- The server repeats the check from the saved draft and the client's own answers (`nx/publish-check.server.ts`). A page that is old or changed gets `safety_blocked` or `safety_not_acknowledged`, and nothing is sent. Reading the answers for it is recorded like every other reading.
- `readyAndPublishPlanAction` no longer sends nutrition plans. No page used it for them, and it would have gone around the check.
- Templates and drafts are not stopped. They reach nobody.

## Classification (owner, 2026-12-28; clinical review pending)

The levels live in `guards()` in `lib/nutrition-lab/energy.ts`. `large-deficit` is added in `nx/safety.ts`.

| Level        | Warning                                                                                                                                                                                                                                                                                                                                |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Critical     | A day under 800 kcal: target, food or rest day                                                                                                                                                                                                                                                                                         |
| Not critical | Under 18 · underweight with a calorie deficit · below resting energy · below 1,500 (men) or 1,200 (women) · losing more than 1% a week · deficit of 30% or more · underweight · BMI 40 or above · over 65 · a long-term condition with a deficit · low energy availability · allergy · uncounted food · facts missing from the answers |

In the calculator only a critical warning is written out in red. The others are behind the warning mark beside the target.

For the clinical review:

1. The whole classification, first of all under 18 and underweight with a deficit, which can be published once acknowledged.
2. A coach's typed correction counts over the client's answer, also for the age.
3. With the pregnancy question gone, nothing in the app knows about pregnancy or breastfeeding. A long-term condition the client writes is the nearest thing that still warns.

## The pregnancy question

- **It was never in the Master Intake Form.** None of its 35 questions, no migration and no other form in the repository asks it. It stood in the coach's nutrition calculator, for women, and its answer lived only in the open tab.
- Removed: the calculator's question, the "pregnancy" warning, and the reminder that asked for an answer before a deficit.
- Nothing was stored, so no submission or record changes and there is no migration.

## Limits

- The check is in the app's server. The database function `publish_nutrition_revision` still accepts a direct call from a signed-in coach.
- The acknowledgement is required but not stored as a record of its own.
