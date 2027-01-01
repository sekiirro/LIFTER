-- Takes 20270331021000 back. No data is lost. Run before the 020000 undo (it reads that table).
begin;
drop function public.coach_food_request(uuid, uuid);
drop function public.coach_food_queue(uuid, text, text, text, integer, uuid);
drop function app_private.coach_food_draft(uuid, uuid);
drop function app_private.coach_food_latest(uuid, uuid);
drop function app_private.coach_food_published(uuid, uuid, text);
drop function app_private.coach_food_item_map(jsonb, jsonb);
drop function app_private.coach_food_day(jsonb, text);
create or replace function app_private.coach_food_json(p_workspace_id uuid, p_request uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
      'food', app_private.coach_names(coalesce(n.entry->'names', n.entry->'snapshot'->'names')),
      'request_text', q.request_text, 'asked_at', q.created_at,
      'state', case when q.prepared_at is null then 'open' else 'prepared' end,
      'plan_id', q.plan_id, 'item_id', q.item_id)
    || case when q.prepared_alternative_id is null then '{}'::jsonb else coalesce((
      select jsonb_build_object('prepared_food', app_private.coach_names(jsonb_build_object('ar', f.name_ar, 'en', f.name_en)))
      from public.plan_drafts d
      cross join lateral jsonb_path_query_first(d.content, '$.** ? (@.id == $a)',
        jsonb_build_object('a', q.prepared_alternative_id::text)) alt
      join public.food_versions f on f.food_id = (alt->>'foodId')::uuid and f.version = (alt->>'foodVersion')::integer
      where d.workspace_id = q.workspace_id and d.plan_id = q.plan_id), '{}'::jsonb) end
  from public.food_replacement_requests q
  left join lateral (
    select c.snapshot_map -> app_private.nutrition_snapshot_map_key(
        i.item->>'foodId', (i.item->>'foodVersion')::integer, i.item->'quantity'->'unit') as entry
    from public.nutrition_plan_version_contents c
    cross join lateral jsonb_path_query_first(c.document, '$.**.items[*] ? (@.id == $i)',
      jsonb_build_object('i', q.item_id)) i(item)
    where c.workspace_id = q.workspace_id and c.revision_id = q.plan_version_id and i.item is not null
  ) n on true
  where q.workspace_id = p_workspace_id and q.id = p_request
$$;
delete from supabase_migrations.schema_migrations where version = '20270331021000';
notify pgrst, 'reload schema';
commit;
