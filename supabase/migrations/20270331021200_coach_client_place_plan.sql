-- The coach's client list asked for one coach's clients (20270331010400). The list function keeps that filter to its end, so the
-- planner expected one row, joined with nested loops and read lists of thousands of rows again for every client: "my clients"
-- was slower than all clients. Nested loops are off for this function and what it calls, only here; the owners' door to the
-- same list is not touched. Same answers.
-- The real repair is in app_private.po_client_list: narrow the clients to the asked coach before the gym-wide parts are
-- computed, instead of filtering at the end; then this setting can go.
alter function public.coach_client_place(uuid, jsonb, uuid, integer) set enable_nestloop = off;
