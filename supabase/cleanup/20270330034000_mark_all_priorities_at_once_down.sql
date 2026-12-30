-- Undo of 20270330034000_mark_all_priorities_at_once.sql: the function exactly as it was. Marks already made stay valid.
BEGIN;
CREATE OR REPLACE FUNCTION public.mark_all_priorities_read(p_workspace_id uuid)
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
  all_items jsonb := '[]'::jsonb;
  item jsonb;
  v_event_key text;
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
    v_event_key := item->>'event_key';
    prefix := split_part(v_event_key,':',1);
    changed := 0;
    if prefix in ('replacement','notice') then
      source_id := split_part(v_event_key,':',2)::uuid;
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
      -- An open swap of which this owner has no notice: its mark stands with the others.
      if changed = 0 and prefix = 'replacement' then
        insert into app_private.priority_read_states(recipient_user_id,workspace_id,event_key,read_at,updated_at)
        values(actor,p_workspace_id,v_event_key,clock_timestamp(),clock_timestamp())
        on conflict(recipient_user_id,workspace_id,event_key) do update set read_at=excluded.read_at,updated_at=excluded.updated_at;
        changed := 1;
      end if;
    else
      insert into app_private.priority_read_states(
        recipient_user_id,workspace_id,event_key,read_at,updated_at
      ) values(actor,p_workspace_id,v_event_key,clock_timestamp(),clock_timestamp())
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
$function$;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20270330034000';
COMMIT;
NOTIFY pgrst, 'reload schema';
