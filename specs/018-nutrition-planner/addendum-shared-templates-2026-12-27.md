# Addendum: sending nutrition templates to workspaces (owner, 2026-12-27)

- The platform owner writes and changes a template in any workspace, with the normal editor. "Send to workspaces" in its menu gives each chosen workspace a copy of its own. Nobody is chosen beforehand.
- Behind it is one master for each original (`app_private.nutrition_template_masters` → `nutrition_global_templates`). It is brought up to date when a changed original is sent again.
- A workspace gets a template once. Its copy never changes from outside, and nothing it changes reaches the original or another copy.
- One press is all or nothing, and the same press repeated gives the same answer.
- Left out, and said so: closed or archived workspaces, workspaces that have a copy, workspaces that may not use one of its foods.
- Refused: archived originals, a version older than the current one, text with an email, a telephone number or the name of its workspace.
- The goal goes along. Tags, favourites and use counts do not.
- `/nutrition-templates/shared?workspace=…` lists what was sent, from every workspace, and who has it. It opens from the templates of a workspace, whose own come first.
