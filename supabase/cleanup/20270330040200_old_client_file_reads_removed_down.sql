-- Undo of 20270330040200: both readers as they were, with their rights. Reads only, so no data is involved.
begin;
CREATE OR REPLACE FUNCTION public.po_client_file(p_workspace_id uuid, p_client_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare c public.clients%rowtype; now_at timestamptz := statement_timestamp(); today date := (statement_timestamp() at time zone 'Africa/Cairo')::date; core jsonb; life text; form jsonb; terms jsonb; weeks jsonb; coach uuid;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) or p_workspace_id is null or p_client_id is null then raise exception 'not_permitted' using errcode = '42501'; end if;
  select * into c from public.clients x where x.workspace_id = p_workspace_id and x.id = p_client_id and x.deletion_state = 'active';
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  core := app_private.f22_subscription_core(p_workspace_id, p_client_id);
  life := case when c.approval_state = 'pending-approval' then 'pending_approval' when c.approval_state = 'rejected' then 'rejected'
    when core->>'status' = 'active' and app_private.f23_cairo_date_start((core->>'effective_end_exclusive')::date) <= now_at + interval '72 hours' then 'expiring' else coalesce(core->>'status', 'other') end;
  terms := app_private.client_terms(p_workspace_id, p_client_id, today);
  weeks := app_private.client_weeks(p_workspace_id, p_client_id, null, null);
  coach := app_private.current_assigned_trainer(p_workspace_id, p_client_id);
  select v.definition into form from app_private.form_assignment_policies p join public.form_versions v on v.workspace_id = p.workspace_id and v.form_id = p.form_id and v.version_number = p.version_number and v.status = 'published'
    where p.workspace_id = p_workspace_id and p.trigger_kind = 'weekly_checkin' order by p.active desc limit 1;
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details) values (auth.uid(), 'progress.measurements_read', 'clients', p_client_id, p_workspace_id, '{}'::jsonb);
  return jsonb_build_object('status', 'ok', 'now', now_at, 'today', today, 'life', life, 'from', app_private.f23_client_checkin_anchor(p_workspace_id, p_client_id),
    'client', jsonb_build_object('id', c.id, 'ws', c.workspace_id, 'ws_name', (select w.name from public.workspaces w where w.id = c.workspace_id), 'name', coalesce(nullif(btrim(c.name), ''), c.client_code),
      'username', c.username_normalized, 'telegram', c.telegram_username, 'code', c.client_code, 'joined', (c.created_at at time zone 'Africa/Cairo')::date, 'approval', c.approval_state, 'closed', c.deactivated_at is not null),
    'coach', coach, 'terms', terms, 'weeks', weeks,
    'refund', (select jsonb_build_object('on', max(r.effective_on), 'minor', sum(r.amount_minor), 'cur', max(r.currency)) from public.refund_operations r
      join public.subscriptions s on s.workspace_id = r.workspace_id and s.id = r.subscription_id where r.workspace_id = p_workspace_id and s.client_id = p_client_id having count(*) > 0),
    'readings', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'type', m.measurement_type, 'value', m.value, 'unit_en', m.unit_en, 'unit_ar', m.unit_ar, 'on', m.recorded_on, 'from', m.source_kind,
        'by', case when m.source_kind = 'manual' then m.entered_by end, 'week', m.source_assignment_id, 'stamp', m.updated_at,
        'label', case when m.source_assignment_id is null then null else (select q->'label' from public.form_assignments a, jsonb_array_elements(a.version_snapshot->'questions') q
          where a.workspace_id = m.workspace_id and a.id = m.source_assignment_id and q->>'id' = m.measurement_type limit 1) end,
        'was', (select jsonb_agg(jsonb_build_object('value', k.previous_value, 'at', k.recorded_at, 'by', k.actor_user_id) order by k.recorded_at, k.id) from app_private.progress_measurement_corrections k
          where k.workspace_id = m.workspace_id and k.measurement_id = m.id and k.previous_value is distinct from k.new_value)) order by m.recorded_on, m.id)
      from public.progress_measurements m where m.workspace_id = p_workspace_id and m.client_id = p_client_id and m.recorded_on <= today), '[]'::jsonb),
    -- What staff may add: the measurements this workspace asks for now, with the limits the client has.
    'asked', case when c.approval_state <> 'approved' or c.deactivated_at is not null or not app_private.workspace_feature_enabled(p_workspace_id, 'progress_tracking') then '[]'::jsonb
      else coalesce((select jsonb_agg(jsonb_build_object('type', q->>'id', 'label', q->'label', 'unit_en', app_private.f23_unit_text(q, 'en'), 'unit_ar', app_private.f23_unit_text(q, 'ar'),
        'min', q->'validation'->'min', 'max', q->'validation'->'max') order by n) from jsonb_array_elements(case when jsonb_typeof(form->'questions') = 'array' then form->'questions' else '[]'::jsonb end) with ordinality x(q, n)
        where app_private.f23_measurement_question(form, q->>'id') is not null), '[]'::jsonb) end,
    'intake', (select jsonb_build_object('title', coalesce(a.version_snapshot->'title', v.definition->'title'), 'sent', s.submitted_at, 'given', a.id is not null) from (select 1) one
      left join app_private.form_assignment_selections k on k.workspace_id = p_workspace_id and k.client_id = p_client_id
      left join lateral (select x.id, x.version_snapshot from public.form_assignments x where x.workspace_id = p_workspace_id and x.client_id = p_client_id
        and x.occurrence_key in ('initial', 'initial:' || p_client_id::text) order by x.created_at desc, x.id desc limit 1) a on true
      left join app_private.form_submissions s on s.workspace_id = p_workspace_id and s.assignment_id = a.id
      left join public.form_versions v on v.workspace_id = p_workspace_id and v.form_id = k.form_id and v.version_number = k.version_number
      where a.id is not null or k.form_id is not null),
    'forms', coalesce((select jsonb_agg(jsonb_build_object('id', x.form_id, 'version', x.version_number, 'title', x.definition->'title') order by x.form_id) from (
      select distinct on (v.form_id) v.* from public.form_versions v where v.workspace_id = p_workspace_id and v.status = 'published' and app_private.f15_current_terms_policy(v.terms_policy_version)
        and not exists (select 1 from app_private.form_assignment_policies w where w.workspace_id = v.workspace_id and w.form_id = v.form_id and w.trigger_kind = 'weekly_checkin')
      order by v.form_id, v.version_number desc) x
      where not exists (select 1 from public.form_versions z where z.workspace_id = x.workspace_id and z.form_id = x.form_id and z.version_number > x.version_number and z.status = 'retired')), '[]'::jsonb),
    'people', coalesce((select jsonb_object_agg(p.user_id, jsonb_build_object('name', p.display_name, 'role', p.role, 'look', p.look, 'here', p.role = 'trainer' and exists (select 1 from public.workspace_memberships m
          where m.workspace_id = p_workspace_id and m.user_id = p.user_id and m.revoked_at is null))) from public.staff_profiles p
      where p.user_id = auth.uid() or p.user_id = coach or exists (select 1 from public.workspace_memberships m where m.workspace_id = p_workspace_id and m.user_id = p.user_id)
        or exists (select 1 from public.client_notes n where n.workspace_id = p_workspace_id and n.client_id = p_client_id and n.author_user_id = p.user_id)
        or exists (select 1 from jsonb_array_elements(weeks) w where w->>'by' = p.user_id::text)), '{}'::jsonb),
    'twins', case when c.name is null then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'ws', x.workspace_id, 'ws_name', x.ws_name, 'username', x.username_normalized)) from (
      select o.id, o.workspace_id, w.name as ws_name, o.username_normalized from public.clients o join public.workspaces w on w.id = o.workspace_id
      where o.id <> c.id and o.deletion_state = 'active' and app_private.registration_name_key(o.name) = app_private.registration_name_key(c.name) order by o.workspace_id = c.workspace_id desc, o.created_at desc, o.id limit 5) x), '[]'::jsonb) end);
end $function$
;
CREATE OR REPLACE FUNCTION public.po_client_answers(p_workspace_id uuid, p_client_id uuid, p_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) or p_workspace_id is null or p_client_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then raise exception 'not_permitted' using errcode = '42501'; end if;
  if p_ids is null or cardinality(p_ids) not between 1 and 60 then return jsonb_build_object('status', 'invalid_input'); end if;
  with mine as materialized (
    select a.id, a.form_id, a.version_number, a.version_snapshot from public.form_assignments a
    join app_private.form_assignment_policies p on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where a.workspace_id = p_workspace_id and a.client_id = p_client_id and a.id = any(p_ids))
  select jsonb_build_object('status', 'ok',
    'answers', coalesce((select jsonb_object_agg(m.id, jsonb_build_object('form', m.form_id || ':' || m.version_number, 'said', public.read_form_answer(p_workspace_id, m.id))) from mine m), '{}'::jsonb),
    'forms', coalesce((select jsonb_object_agg(f.k, f.q) from (select distinct on (m.form_id, m.version_number) m.form_id || ':' || m.version_number as k, jsonb_build_object('questions', m.version_snapshot->'questions') as q
      from mine m order by m.form_id, m.version_number, m.id) f), '{}'::jsonb)) into result;
  return result;
end $function$
;
revoke all on function public.po_client_file(uuid, uuid), public.po_client_answers(uuid, uuid, uuid[]) from public, anon, service_role;
grant execute on function public.po_client_file(uuid, uuid), public.po_client_answers(uuid, uuid, uuid[]) to authenticated;
delete from supabase_migrations.schema_migrations where version = '20270330040200';
commit;
