# Nutrition templates and the plan picker

Owner approval of the design: 2026-12-24. Applies to the Platform Owner, workspace owners and trainers.

## What the page does

- One question is asked of two libraries at once: the workspace's nutrition templates, and the published nutrition plans of its approved, active clients.
- A plan can be opened, compared with one other plan, copied, archived and brought back. A template can be used with a client: it creates a draft and never changes the plan the client follows now.
- A template has a goal, up to 12 tags of 24 characters, and a favourite mark that belongs to one coach.
- The food of a template is written in Nutrition Lab (`?template=new`, `?template=<id>`).

## Rules

1. Reading needs `coaching_work` in the workspace. It is checked in the database on every read, also when the web server still has the library from a moment ago.
2. A person without it learns nothing: no plan, no name, no count, no suggestion.
3. What leaves the server about another client's plan is food, amounts, meals and totals. Notes, the plan's title and personal targets stay on the server. The page is told only how many notes stayed behind.
4. A template made from a client's plan is read and cleaned on the server. The browser names the plan; it never sends the content. A client's name inside the name of a meal or a day is replaced.
5. A goal is set by a coach or is the client's own recorded goal. It is never worked out from the calories.
6. When the exact version of a food cannot be read, the plan's totals are unknown. They are never shown as zero and never answer a question about numbers.
7. Two coaches changing the same template: the second is told and sees the latest version. Nothing is overwritten.
8. One confirmed press makes one draft and counts as one use, however often it is sent. Uses record the template and the coach, never the client.
9. Facts of a plan version are written in the same transaction as the version. If they cannot be worked out, the plan is still saved.

10. Every copy of a client's nutrition plan for another client follows rule 3, also the one made in the database (`copy_plan_to_draft`, migration `20270302003000`). It carries only the fields that are listed there, so a new field of the document stays behind until somebody decides about it. A copy for the same client keeps everything.
11. Coaches of a workspace may use the plans of every client of that workspace (owner, 2026-12-24). No plan is ever read from another workspace.

## Nutrition Lab

`components/plan-discovery/PlanPicker.tsx` is the same page inside Nutrition Lab. Its promise to the host is `lib/plan-discovery/contract.ts`: it returns a clean, valid copy with new ids, and never writes to a draft.

It is mounted in `components/plans/nutrition/nx/PlanPicker.tsx` and opens from two places:

- **Plans:** starts a new plan from a template or from a client's plan. The plan that is open is saved first and not changed. It replaces the old "from a template" window.
- **Cycle and meals:** adds meals after the ones of the open day. Only an empty draft can take a whole plan, and it keeps its own name, note and targets. One press takes the change back.

The picker opens already asking for the client's recorded goal and the open day's target. A template that was put to use counts as one use; one the draft could not take counts as none. Nothing is published from here.
