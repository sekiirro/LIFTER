-- "Mark all as read" in the bell read the whole feed anew for each hundred items and then wrote item by item: 7.9 s for 7,962 of
-- them, and the limit is 8 s. Now it reads the feed once and writes in sets. Who may do it, what is marked and the answer stay.
CREATE OR REPLACE FUNCTION public.mark_all_priorities_read(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  affected integer;
begin
  if actor is null
    or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id,'coaching_work') then
    return jsonb_build_object('status','not_permitted');
  end if;
  -- One statement, so one picture of the gym: what arrives while it runs is not in it and stays unopened.
  with unseen as materialized (
    select distinct f.event_key as item_key, split_part(f.event_key,':',1) as prefix
    from app_private.wo_priorities_feed(p_workspace_id,actor,false) f
    where f.read_at is null
  ), told as materialized (
    select n.id as notice_id, n.source_key as swap_id
    from app_private.staff_inbox_notices n
    where n.workspace_id=p_workspace_id and n.recipient_user_id=actor
      and n.notice_kind='food_replacement_open'
  ), due as materialized (
    select t.notice_id from unseen u join told t on t.swap_id=split_part(u.item_key,':',2)::uuid
    where u.prefix='replacement'
    union
    select split_part(u.item_key,':',2)::uuid from unseen u where u.prefix='notice'
  ), notices as (
    update app_private.staff_inbox_notices n set read_at=clock_timestamp()
    from due d
    where n.id=d.notice_id and n.workspace_id=p_workspace_id and n.recipient_user_id=actor
      and n.notice_kind in ('food_replacement_open','subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired')
      and n.read_at is null
    returning 1
  ), marks as (
    -- An open swap of which this owner has no notice: its mark stands with the others.
    insert into app_private.priority_read_states as s(recipient_user_id,workspace_id,event_key,read_at,updated_at)
    select actor,p_workspace_id,u.item_key,clock_timestamp(),clock_timestamp()
    from unseen u
    where u.prefix not in ('replacement','notice')
      or (u.prefix='replacement' and not exists (
        select 1 from told t where t.swap_id=split_part(u.item_key,':',2)::uuid))
    order by u.item_key
    on conflict(recipient_user_id,workspace_id,event_key) do update
      set read_at=excluded.read_at, updated_at=excluded.updated_at
      where s.read_at is null
    returning 1
  )
  select (select count(*) from notices)::integer + (select count(*) from marks)::integer into affected;
  return jsonb_build_object('status','ok','affected_count',affected);
exception when others then
  if sqlstate='42501' then return jsonb_build_object('status','not_permitted'); end if;
  raise exception 'priority_state_unavailable' using errcode='P0001';
end
$function$;
