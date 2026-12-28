# Scoring

Use integer points from 0 to the maximum. A full score requires observed success. Document every deduction with expected behavior, actual result, user impact, environment and evidence. Unobserved required evidence leaves a pending verdict. Never normalize away a missing category. Review restraint when an effect is intentionally absent.

## Page
| Dimension | Max | Observable question |
|---|---:|---|
| Task | 20 | Can the assigned role finish and recover? |
| Hierarchy | 15 | Is the next action legible before secondary details? |
| Typography | 10 | Are both scripts readable with real content? |
| Spacing | 10 | Does available width serve the task? |
| Components | 10 | Does the same variant behave consistently? |
| Mobile | 10 | Can the user act with the keyboard visible? |
| Access | 10 | Are focus, labels, alternatives and contrasts verified? |
| States | 5 | Are missing, stale and failed data distinct? |
| Motion | 5 | Is feedback immediate, interruptible and reducible? |
| Craft | 5 | Does each distinctive choice earn its place? |

## Journey
| Dimension | Max | Observable question |
|---|---:|---|
| Completion | 25 | Does the final record match the user's intent? |
| Efficiency | 20 | Steps, clicks, wait time and re-entry versus baseline? |
| Navigation | 15 | Can the user navigate, refresh and return safely? |
| Context | 10 | Are entity, filters, units and drafts preserved? |
| Recovery | 10 | Can a failure be corrected without duplicated work? |
| Consistency | 10 | Do commands and vocabulary retain meaning? |
| Access | 5 | Can the entire flow be completed without a pointer? |
| Mobile | 5 | Can a phone user finish across screens? |

95–100 exceptional, 90–94 strong, 85–89 acceptable, 75–84 revise, below 75 rethink. Require ≥85 separately for each page and each journey. A failed boundary blocks that journey. No average.

Block regardless of score for data loss, permission failure, broken core task, essential clipping or obstruction, broken keyboard or language path, confirmed in-scope WCAG 2.2 AA violation or binding decision breach. A deliberately labeled Lab simulation can pass concept review with an explicit integration gap. Never report that gap as working in production.

## Verdict before total
BLOCKED overrides every score for a hard failure. Required missing evidence means PENDING. Otherwise REVISE if below 85 total, below 70% on Task or Completion, Access, Mobile or Typography, or below 50% on any other dimension. Compare exact ratios, no rounding up. Apply the same rules to each stage separately. PASS requires independent evidence. PROVISIONAL requires both same-family fresh review and an owner walk and is Lab-only. See [weights](weights.json) and [decision helper](../scripts/rules.mjs).
