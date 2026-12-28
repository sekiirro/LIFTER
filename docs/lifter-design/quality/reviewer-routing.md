# Blind review



The coordinator routes reviews by the designer’s actual model family. These are project preferences, subject to availability.

| Designer | Independent reviewer | Dispute reviewer |
| --- | --- | --- |
| GPT, including Terra and Astra | Gemini Neon | Claude Opus 5.6 |
| Gemini, including Helium and Neon | GPT 6.3 Astra | Claude Opus 5.6 |
| Claude, including Sonnet and Opus | GPT 6.3 Astra | Gemini Neon |
| DeepSeek, GLM or another family | GPT 6.3 Astra or Gemini Neon | Claude Opus 5.6 |

Use a fresh, read-only review context without inherited design discussion. Supply the role, task, constraints, reference states, anonymized captures and access to a working Lab with synthetic data. Withhold designer identity, rationale, self-score and previous verdicts until the first assessment is recorded. Remove identifying metadata from evidence. Obtain the first verdict before sharing implementation diffs or asking the author for context.

The reviewer exercises the flow independently. If access is limited to images, mark interaction unverified. If routing is unavailable, choose an available independent family with the necessary capabilities and document the substitution. If none is available, leave review pending. Disclose any loss of blindness. Never count the author, a contributor to the design or a repeat pass by the same model as independent. Reserve arbitration for substantive disputes. Use an uninvolved reviewer for arbitration.

### Three checkpoints

1. **Page** — after each page is ready, evaluate its actual states against the page scorecard. A designer self-check stays private until the independent verdict.
2. **Connected flow** — as soon as linked pages work, test their boundaries. Record pass, fail or blocked for navigation, data continuity, back/refresh, transitions and error recovery. For example, follow registration through approval into intake with appropriate test roles. Retest affected boundaries after changes. Do not repeat unrelated page scores.
3. **Journey** — when the portal is complete, perform realistic goals end to end for each relevant role. Score each required journey independently using the journey scorecard. Never average page scores to infer completion. Keep any failing path visible.

## Limited coverage
Record a five-second first impression before opening the designer rationale. Name the task, first noticed item and primary action. If another family is unavailable, independent status stays pending. Lab work can continue. A fresh same-family read-only review plus owner walkthrough may yield PROVISIONAL for Lab only. Self-check alone stays PENDING. Never report either as independent acceptance. A new page, shared work, core task, money, permissions or persistence requires normal review. Quick Repair follows the isolated path in DESIGN.
