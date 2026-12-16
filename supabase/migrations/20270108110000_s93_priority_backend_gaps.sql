-- S93-PO-5/6 backend contract fixes for P08W-01/02/03/14.
-- Keep the established canonical reader predicates and source behavior intact.
do $migration$
declare
  reader_definition text := pg_get_functiondef('public.read_priorities(uuid,jsonb,integer)'::regprocedure);
  changed_definition text;
begin
  changed_definition := reader_definition;
  if position('  total_rows integer := 0;' in changed_definition) = 0
    or position('''href'',''/subscriptions/''||p.subscription_id::text' in changed_definition) = 0 then
    raise exception 'unexpected read_priorities definition; refusing unsafe contract patch';
  end if;
  changed_definition := replace(changed_definition,
    '  total_rows integer := 0;',
    E'  total_rows integer := 0;\n  exact_total integer := 0;');
  changed_definition := replace(changed_definition,
    '''href'',''/subscriptions/''||p.subscription_id::text',
    '''href'',''/payments/''||p.subscription_id::text||''?workspace=''||p_workspace_id::text||''&client=''||p.client_id::text');
  changed_definition := replace(changed_definition,
    'and app_private.f15_alert_recipient_authorized(i.workspace_id,actor,i.stage)',
    E'and app_private.f15_alert_recipient_authorized(i.workspace_id,actor,i.stage)\n            and i.stage in (''client_owners_immediate'',''client_trainer_24h'',''client_owners_24h'',''client_owners_48h'',''trainer_initial'',''trainer_owners_24h'')');
  changed_definition := replace(changed_definition,
    E'where value->>''read_at'' is null;\n  select coalesce(jsonb_agg(value order by (value->>''created_at'')::timestamptz desc,value->>''event_key''),''[]''::jsonb)',
    E'where value->>''read_at'' is null;\n  select count(*) into exact_total from jsonb_array_elements(all_items);\n  select coalesce(jsonb_agg(value order by (value->>''created_at'')::timestamptz desc,value->>''event_key''),''[]''::jsonb)');
  changed_definition := replace(changed_definition,
    '''unread_count'',unread_total);',
    '''unread_count'',unread_total,''total_count'',exact_total);');
  if changed_definition = reader_definition
    or position('''total_count'',exact_total' in changed_definition) = 0
    or position('''?workspace=''||p_workspace_id::text||''&client=''||p.client_id::text' in changed_definition) = 0 then
    raise exception 'read_priorities contract patch did not apply completely';
  end if;
  execute changed_definition;
end
$migration$;

create or replace function public.mark_all_priorities_read(p_workspace_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  page_result jsonb;
  page_cursor text := null;
  cursor_json jsonb := null;
  all_items jsonb := '[]'::jsonb;
  item jsonb;
  event_key text;
  prefix text;
  source_id uuid;
  changed integer;
  affected integer := 0;
begin
  if actor is null
    or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id,'coaching_work') then
    return jsonb_build_object('status','not_permitted');
  end if;
  -- Snapshot the complete canonical item set before changing read state so cursor
  -- movement cannot skip items as the unread set shrinks.
  loop
    page_result := public.read_priorities(p_workspace_id,cursor_json,100);
    if page_result->>'status' <> 'ok' then
      if page_result->>'status' = 'not_permitted' then
        return jsonb_build_object('status','not_permitted');
      end if;
      raise exception 'priority_source_unavailable' using errcode='P0001';
    end if;
    all_items := all_items || coalesce(page_result->'items','[]'::jsonb);
    page_cursor := nullif(page_result->>'next_cursor','');
    exit when page_cursor is null;
    cursor_json := convert_from(decode(
      replace(replace(page_cursor,'-','+'),'_','/') ||
      repeat('=',(4-length(page_cursor)%4)%4),'base64'),'UTF8')::jsonb;
  end loop;

  for item in select value from jsonb_array_elements(all_items) loop
    if item->>'read_at' is not null then continue; end if;
    event_key := item->>'event_key';
    prefix := split_part(event_key,':',1);
    changed := 0;
    if prefix in ('replacement','notice') then
      source_id := split_part(event_key,':',2)::uuid;
      if prefix='replacement' then
        update app_private.staff_inbox_notices
          set read_at=clock_timestamp()
          where workspace_id=p_workspace_id and recipient_user_id=actor
            and source_key=source_id and notice_kind='food_replacement_open'
            and read_at is null;
      else
        update app_private.staff_inbox_notices
          set read_at=clock_timestamp()
          where workspace_id=p_workspace_id and recipient_user_id=actor
            and id=source_id
            and notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired')
            and read_at is null;
      end if;
      get diagnostics changed = row_count;
    else
      insert into app_private.priority_read_states(
        recipient_user_id,workspace_id,event_key,read_at,updated_at
      ) values(actor,p_workspace_id,event_key,clock_timestamp(),clock_timestamp())
      on conflict(recipient_user_id,workspace_id,event_key) do update
        set read_at=coalesce(app_private.priority_read_states.read_at,clock_timestamp()),
            updated_at=clock_timestamp()
        where app_private.priority_read_states.read_at is null
      returning 1 into changed;
      changed := coalesce(changed,0);
    end if;
    affected := affected + changed;
  end loop;
  return jsonb_build_object('status','ok','affected_count',affected);
exception when others then
  if sqlstate='42501' then return jsonb_build_object('status','not_permitted'); end if;
  raise exception 'priority_state_unavailable' using errcode='P0001';
end
$$;
alter function public.mark_all_priorities_read(uuid) owner to postgres;
revoke all on function public.mark_all_priorities_read(uuid) from public,anon,authenticated,service_role;
grant execute on function public.mark_all_priorities_read(uuid) to authenticated;
notify pgrst,'reload schema';
