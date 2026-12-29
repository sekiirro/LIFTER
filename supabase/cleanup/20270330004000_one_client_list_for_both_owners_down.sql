-- Undo of 20270330004000. Put the files of the list back first: the new page asks for functions this removes.
begin;
drop index if exists public.subscription_installments_subscription_idx;
drop index if exists public.payment_events_subscription_idx;
drop function if exists public.wo_client_rows(uuid, uuid[]);
drop function if exists public.wo_client_place(uuid, jsonb, uuid, integer);
drop function if exists public.po_client_place(jsonb, uuid, integer);
create function public.po_client_place(p_query jsonb, p_client uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare result jsonb; down boolean := p_query->'sort'->>'direction' = 'desc'; size integer;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if not app_private.po_client_question(p_query) then return jsonb_build_object('status', 'invalid_input'); end if;
  size := (p_query->'page'->>'limit')::integer;
  with l as materialized (
    select x.id, x.workspace_id, x.name, x.lifecycle_state, x.sort_key, row_number() over (order by case when not down then x.sort_key end asc, case when down then x.sort_key end desc, x.id asc) as n
    from app_private.po_client_list(p_query) x
  ), me as (select l.n from l where l.id = p_client)
  select jsonb_build_object('status', 'ok', 'total', (select count(*) from l), 'position', (select n from me),
    -- Who it is, also when they are not in this list.
    'me', (select jsonb_build_object('name', coalesce(nullif(btrim(c.name), ''), c.client_code), 'life', case c.approval_state when 'pending-approval' then 'pending_approval' when 'rejected' then 'rejected'
        else coalesce((select x.lifecycle_state from l join lateral (select l.lifecycle_state) x on true where l.id = c.id), app_private.f22_subscription_core(c.workspace_id, c.id)->>'status', 'other') end)
      from public.clients c where c.id = p_client and c.deletion_state = 'active'),
    'prev', (select jsonb_build_object('id', l.id, 'ws', l.workspace_id, 'name', l.name) from l, me where l.n = me.n - 1),
    'next', (select jsonb_build_object('id', l.id, 'ws', l.workspace_id, 'name', l.name) from l, me where l.n = me.n + 1),
    'cursors', coalesce((select jsonb_agg(rtrim(translate(replace(encode(convert_to(jsonb_build_object('id', l.id, 'key', l.sort_key)::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') order by l.n)
      from l where l.n % size = 0 and l.n < (select count(*) from l) and l.n <= size * 700), '[]'::jsonb)) into result;
  return result;
end $$;
alter function public.po_client_place(jsonb, uuid) owner to postgres;
revoke all on function public.po_client_place(jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function public.po_client_place(jsonb, uuid) to authenticated;
create or replace function public.po_client_rows(p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare today date := (statement_timestamp() at time zone 'Africa/Cairo')::date; result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_ids is null or cardinality(p_ids) > 100 then return jsonb_build_object('status', 'invalid_input'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'coach', k.coach, 'term', t.v - 'payments' - 'was', 'from', x.anchor,
      'ice', coalesce((select jsonb_agg(jsonb_build_array(f.applied_on, app_private.f13_freeze_contribution(f.workspace_id, f.subscription_id, f.id)) order by f.applied_on) from public.subscription_freezes f
        join public.subscriptions s on s.workspace_id = f.workspace_id and s.id = f.subscription_id where s.workspace_id = c.workspace_id and s.client_id = c.id), '[]'::jsonb),
      'weeks', case when t.v->>'start' is null then '[]'::jsonb else app_private.client_weeks(c.workspace_id, c.id, (t.v->>'start')::date, (t.v->>'end')::date) end,
      'line', (select jsonb_build_object('type', m.measurement_type, 'unit_en', max(m.unit_en), 'unit_ar', max(m.unit_ar), 'points', jsonb_agg(jsonb_build_array(m.recorded_on, m.value) order by m.recorded_on))
        from public.progress_measurements m where m.workspace_id = c.workspace_id and m.client_id = c.id and m.recorded_on >= (t.v->>'start')::date and m.recorded_on < (t.v->>'end')::date and m.recorded_on <= today
        group by m.measurement_type order by m.measurement_type = 'bodyWeight' desc, count(*) desc, m.measurement_type limit 1))), '[]'::jsonb)
    into result
  from public.clients c
  cross join lateral (select app_private.client_terms(c.workspace_id, c.id, today) as v offset 0) h
  left join lateral (select e.v from jsonb_array_elements(h.v) with ordinality e(v, n) order by coalesce(e.v->>'start' is null or (e.v->>'start')::date <= today, false) desc,
    case when e.v->>'start' is null or (e.v->>'start')::date <= today then e.n else -e.n end desc limit 1) t on true
  left join lateral (select app_private.f23_client_checkin_anchor(c.workspace_id, c.id) as anchor) x on true
  left join lateral (select jsonb_build_object('id', p.user_id, 'name', p.display_name, 'look', p.look) as coach from public.staff_profiles p where p.user_id = app_private.current_assigned_trainer(c.workspace_id, c.id)) k on true
  where c.id = any(p_ids) and c.deletion_state = 'active';
  return jsonb_build_object('status', 'ok', 'today', today, 'now', statement_timestamp(), 'rows', result);
end $$;
CREATE OR REPLACE FUNCTION public.staff_client_trainer_facets(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  trainer_facets jsonb;
  unassigned_count integer;
begin
  if auth.uid() is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id,'coaching_work') then
    raise exception 'not_permitted' using errcode='42501';
  end if;

  with directory_rows as (
    select assignment.trainer_user_id, c.approval_state, c.deletion_state
    from public.clients c
    left join lateral (
      select app_private.current_assigned_trainer(c.workspace_id,c.id) as trainer_user_id
    ) assignment on true
    where c.workspace_id=p_workspace_id
  ), trainer_options as (
    select directory_rows.trainer_user_id as id, profile.display_name
    from directory_rows
    join public.staff_profiles profile on profile.user_id=directory_rows.trainer_user_id
    -- TP-PO-1 (TP-BG-02): a non-owner only ever gets their own facet.
    where app_private.current_staff_role() in
        ('platform_owner'::public.staff_role,'workspace_owner'::public.staff_role)
      or directory_rows.trainer_user_id=auth.uid()
    group by directory_rows.trainer_user_id, profile.display_name
  )
  select coalesce((select jsonb_agg(jsonb_build_object('id',id,'display_name',display_name)
      order by display_name,id) from trainer_options),'[]'::jsonb),
    (select count(*)::integer from directory_rows where trainer_user_id is null
      and approval_state='approved' and deletion_state='active')
  into trainer_facets,unassigned_count;

  if not app_private.has_workspace_access(p_workspace_id,'coaching_work') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  return jsonb_build_object('status','ok','trainers',trainer_facets,'unassigned_count',unassigned_count);
end
$function$;
drop function if exists app_private.owns_client_list(uuid);
drop function if exists app_private.client_list_facts(uuid, uuid[]);
drop function if exists app_private.client_list_place(jsonb, uuid, integer, uuid, uuid);
delete from supabase_migrations.schema_migrations where version = '20270330004000';
commit;
notify pgrst, 'reload schema';
