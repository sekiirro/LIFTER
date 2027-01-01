-- T02-B R5: the forms a coach's clients have not sent, past their stored deadline. Weekly check-ins are history, never here.
-- Own number, never part of the open work. Needs app_private.is_active_coach_in (T02-A).
create function public.coach_overdue_forms(p_workspace_id uuid, p_search text default null, p_after text default null, p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  needle text := nullif(btrim(app_private.normalize_search_text_v2(ltrim(btrim(coalesce(p_search, '')), '@'))), '');
  handle text := nullif(lower(ltrim(btrim(coalesce(p_search, '')), '@')), '');
  after_rank integer;
  after_at timestamptz;
  after_id uuid;
  answer jsonb;
begin
  if not app_private.is_active_coach_in(p_workspace_id, actor)
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_limit is null or p_limit not between 1 and 30 or length(p_search) > 100 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_after is not null then
    begin
      after_rank := split_part(p_after, '|', 1)::integer;
      after_at := split_part(p_after, '|', 2)::timestamptz;
      after_id := split_part(p_after, '|', 3)::uuid;
    exception when others then
      raise exception 'invalid_input' using errcode = '22023';
    end;
  end if;

  with own as materialized (
    select a.client_id from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
      and m.user_id = a.trainer_user_id and m.revoked_at is null
    where a.workspace_id = p_workspace_id and a.trainer_user_id = actor and a.ended_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = actor)
  ), overdue as materialized (
    select a.id, c.id as client_id, c.name, c.telegram_username, v.preset as drawing, a.version_snapshot -> 'title' as title,
      coalesce(p.trigger_kind in ('joining', 'onboarding'), false) as required, a.client_deadline_at as deadline_at
    from own o
    join public.clients c on c.workspace_id = p_workspace_id and c.id = o.client_id
    left join app_private.client_avatars v on v.workspace_id = c.workspace_id and v.client_id = c.id
    join public.form_assignments a on a.workspace_id = p_workspace_id and a.client_id = o.client_id
    left join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id
    where a.client_deadline_at < sampled
      and p.trigger_kind is distinct from 'weekly_checkin'
      and a.occurrence_key not like 'weekly\_checkin:%'
      and not exists (select 1 from app_private.form_submissions s where s.workspace_id = a.workspace_id and s.assignment_id = a.id)
      and not exists (select 1 from app_private.superseded_form_assignments x where x.workspace_id = a.workspace_id and x.assignment_id = a.id)
      and app_private.f15_client_alert_lifecycle_active(a.workspace_id, a.id)
  ), matched as materialized (
    select o.*, case when o.required then 0 else 1 end as rank from overdue o
    where handle is null
      or (needle is not null and position(needle in app_private.normalize_search_text_v2(o.name)) > 0)
      or position(handle in lower(coalesce(o.telegram_username, ''))) > 0
  ), page as materialized (
    select m.*, row_number() over (order by m.rank, m.deadline_at, m.id) as n from matched m
    where after_id is null or (m.rank, m.deadline_at, m.id) > (after_rank, after_at, after_id)
    order by m.rank, m.deadline_at, m.id
    limit p_limit + 1
  )
  select jsonb_build_object(
    'status', 'ok', 'ws', p_workspace_id, 'as_of', sampled,
    'total', (select count(*) from overdue),
    'matched', (select count(*) from matched),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'client', jsonb_build_object('id', g.client_id, 'name', g.name, 'telegram', g.telegram_username, 'drawing', g.drawing),
        'title', g.title, 'required', g.required, 'deadline_at', g.deadline_at, 'assignment', g.id) order by g.n)
      from page g where g.n <= p_limit), '[]'::jsonb),
    'next', (select g.rank || '|' || g.deadline_at || '|' || g.id from page g
      where g.n = p_limit and exists (select 1 from page h where h.n > p_limit))
  ) into answer;
  return answer;
end $$;
alter function public.coach_overdue_forms(uuid, text, text, integer) owner to postgres;
revoke all on function public.coach_overdue_forms(uuid, text, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.coach_overdue_forms(uuid, text, text, integer) to authenticated;
notify pgrst, 'reload schema';
