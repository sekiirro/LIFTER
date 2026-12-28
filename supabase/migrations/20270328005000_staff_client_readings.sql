-- What a coach sees beside a client's readings: what may be added now, and who changed what (owner's decision, 2026-12-27: every trainer of the
-- workspace may add and correct readings, also for a client another trainer coaches). Writing was allowed already, by membership and role,
-- and is asked again after the row is locked; there was no way in, and nobody could see who had corrected a reading.
create function public.staff_client_readings(p_workspace_id uuid, p_client_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.clients%rowtype; form jsonb;
begin
  if auth.uid() is null or p_workspace_id is null or p_client_id is null or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into c from public.clients x where x.workspace_id = p_workspace_id and x.id = p_client_id and x.deletion_state = 'active';
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
  if c.approval_state = 'approved' and c.deactivated_at is null and app_private.workspace_feature_enabled(p_workspace_id, 'progress_tracking') then
    select v.definition into form from app_private.form_assignment_policies p
      join public.form_versions v on v.workspace_id = p.workspace_id and v.form_id = p.form_id and v.version_number = p.version_number and v.status = 'published'
      where p.workspace_id = p_workspace_id and p.trigger_kind = 'weekly_checkin' order by p.active desc limit 1;
  end if;
  return jsonb_build_object('status', 'ok', 'today', (statement_timestamp() at time zone 'Africa/Cairo')::date,
    'asked', coalesce((select jsonb_agg(jsonb_build_object('id', q ->> 'id', 'label', case when jsonb_typeof(q -> 'title') = 'object' then q -> 'title' else q -> 'label' end,
        'unit_en', app_private.f23_unit_text(q, 'en'), 'unit_ar', app_private.f23_unit_text(q, 'ar'),
        'min', q -> 'validation' -> 'min', 'max', q -> 'validation' -> 'max') order by n)
      from jsonb_array_elements(case when jsonb_typeof(form -> 'questions') = 'array' then form -> 'questions' else '[]'::jsonb end) with ordinality x(q, n)
      where app_private.f23_measurement_question(form, q ->> 'id') is not null), '[]'::jsonb),
    -- One line per thing somebody did. A name is given for staff only: the client is "the client".
    'story', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'was', s.was, 'at', s.at, 'by', p.display_name, 'client', s.actor = c.auth_user_id) order by s.at, s.id)
      from (
        select m.id, 'added' as kind, null::numeric as was, m.created_at as at, m.entered_by as actor from public.progress_measurements m
          where m.workspace_id = p_workspace_id and m.client_id = p_client_id and m.source_kind = 'manual'
        union all
        select m.id, 'changed', k.previous_value, k.recorded_at, k.actor_user_id from public.progress_measurements m
          join app_private.progress_measurement_corrections k on k.workspace_id = m.workspace_id and k.measurement_id = m.id
          where m.workspace_id = p_workspace_id and m.client_id = p_client_id and k.previous_value is distinct from k.new_value) s
      left join public.staff_profiles p on p.user_id = s.actor), '[]'::jsonb));
end $$;
alter function public.staff_client_readings(uuid, uuid) owner to postgres;
revoke all on function public.staff_client_readings(uuid, uuid) from public, anon, service_role;
grant execute on function public.staff_client_readings(uuid, uuid) to authenticated;
notify pgrst, 'reload schema';
