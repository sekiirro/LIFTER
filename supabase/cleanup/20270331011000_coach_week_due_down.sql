-- Takes 20270331011000 back: coach_weeks as 20270331010400 made it. No data is lost.
begin;
-- Weeks as a coach may see them. Who reviewed is never said: only whether it was me. A refusal and its reason are told for my
-- own report or my own client.
create or replace function app_private.coach_weeks(p_workspace_id uuid, p_actor uuid, p_mine boolean, p_weeks jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(app_private.only_keys(w.v, array['id', 'on', 'until', 'sent', 'seen'])
      || jsonb_build_object('by_me', coalesce(w.v->>'by' = p_actor::text, false))
      || coalesce((select jsonb_build_object('mark', f.state, 'why', f.reason) from app_private.checkin_followups f
        where f.workspace_id = p_workspace_id and f.assignment_id = (w.v->>'id')::uuid and (p_mine or f.reported_by = p_actor)), '{}'::jsonb)
    order by w.n), '[]'::jsonb)
  from jsonb_array_elements(p_weeks) with ordinality w(v, n)
$$;
delete from supabase_migrations.schema_migrations where version = '20270331011000';
notify pgrst, 'reload schema';
commit;
