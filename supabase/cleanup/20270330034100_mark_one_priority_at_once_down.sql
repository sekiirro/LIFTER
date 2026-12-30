-- Undo of 20270330034100_mark_one_priority_at_once.sql: the function exactly as it was. Marks already made stay valid.
BEGIN;
CREATE OR REPLACE FUNCTION public.set_priority_read_state(p_workspace_id uuid, p_event_key text, p_is_read boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  page_result jsonb;
  page_cursor text := null;
  cursor_json jsonb := null;
  current_item jsonb;
  valid_item boolean := false;
  source_id uuid;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null or not app_private.has_workspace_access(p_workspace_id,'coaching_work')
    or p_event_key is null or char_length(p_event_key)>256 or p_is_read is null
    or split_part(p_event_key,':',1) not in ('approval','payment','plan','review','replacement','notice') then
    return jsonb_build_object('status','not_found');
  end if;
  -- Validate against the same authorized, current feed to reject forged, stale,
  -- foreign-workspace and resolved keys without leaking existence.
  loop
    page_result := public.read_priorities(p_workspace_id,cursor_json,100);
    if page_result->>'status' <> 'ok' then return jsonb_build_object('status','not_found'); end if;
    for current_item in select value from jsonb_array_elements(page_result->'items') loop
      if current_item->>'event_key'=p_event_key then valid_item := true; exit; end if;
    end loop;
    exit when valid_item or nullif(page_result->>'next_cursor','') is null;
    page_cursor := page_result->>'next_cursor';
    cursor_json := convert_from(decode(replace(replace(page_cursor,'-','+'),'_','/') ||
      repeat('=',(4-length(page_cursor)%4)%4),'base64'),'UTF8')::jsonb;
  end loop;
  if not valid_item then return jsonb_build_object('status','not_found'); end if;
  if split_part(p_event_key,':',1) in ('replacement','notice') then
    if split_part(p_event_key,':',1)='replacement' then
      source_id := split_part(p_event_key,':',2)::uuid;
      update app_private.staff_inbox_notices set read_at=case when p_is_read
        then coalesce(read_at,clock_timestamp()) else null end
        where workspace_id=p_workspace_id and recipient_user_id=actor and source_key=source_id
          and notice_kind='food_replacement_open';
      -- Somebody who became the owner later has no notice of it: the mark stands with the others.
      if not found then
        insert into app_private.priority_read_states(recipient_user_id,workspace_id,event_key,read_at,updated_at)
        values(actor,p_workspace_id,p_event_key,case when p_is_read then clock_timestamp() else null end,clock_timestamp())
        on conflict(recipient_user_id,workspace_id,event_key) do update set read_at=excluded.read_at,updated_at=excluded.updated_at;
      end if;
    else
      source_id := split_part(p_event_key,':',2)::uuid;
      update app_private.staff_inbox_notices set read_at=case when p_is_read
        then coalesce(read_at,clock_timestamp()) else null end
        where workspace_id=p_workspace_id and recipient_user_id=actor and id=source_id
          and notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired');
    end if;
    if not found then return jsonb_build_object('status','not_found'); end if;
    return jsonb_build_object('status','ok');
  end if;
  insert into app_private.priority_read_states(recipient_user_id,workspace_id,event_key,read_at,updated_at)
  values(actor,p_workspace_id,p_event_key,case when p_is_read then clock_timestamp() else null end,clock_timestamp())
  on conflict(recipient_user_id,workspace_id,event_key) do update
    set read_at=case when p_is_read then coalesce(app_private.priority_read_states.read_at,clock_timestamp()) else null end,
        updated_at=clock_timestamp();
  return jsonb_build_object('status','ok');
exception when others then
  if sqlstate='42501' then return jsonb_build_object('status','not_found'); end if;
  raise exception 'priority_state_unavailable' using errcode='P0001';
end
$function$;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20270330034100';
COMMIT;
NOTIFY pgrst, 'reload schema';
