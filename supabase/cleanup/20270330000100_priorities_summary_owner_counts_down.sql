-- Rollback for 20270330000100_priorities_summary_owner_counts.sql
-- Restores public.read_priorities_summary to its exact 20270329001000 definition.

CREATE OR REPLACE FUNCTION public.read_priorities_summary(p_workspace_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  result jsonb;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  with keys as (
    select f.vkind as kind, (f.read_at is null) as is_unread
    from app_private.wo_priorities_feed(p_workspace_id, actor, false) f
  )
  select jsonb_build_object(
    'status', 'ok',
    'total_count', count(*)::integer,
    'unread_count', count(*) filter (where is_unread)::integer,
    'kind_counts', jsonb_build_object(
      'approval', count(*) filter (where kind = 'approval')::integer,
      'payment', count(*) filter (where kind = 'payment')::integer,
      'plan', count(*) filter (where kind = 'plan')::integer,
      'review', count(*) filter (where kind = 'review')::integer,
      'replacement', count(*) filter (where kind = 'replacement')::integer,
      'exp_soon', count(*) filter (where kind = 'exp_soon')::integer,
      'expired', count(*) filter (where kind = 'expired')::integer,
      'notice', count(*) filter (where kind in ('exp_soon', 'expired'))::integer
    ),
    'unread_kind_counts', jsonb_build_object(
      'approval', count(*) filter (where is_unread and kind = 'approval')::integer,
      'payment', count(*) filter (where is_unread and kind = 'payment')::integer,
      'plan', count(*) filter (where is_unread and kind = 'plan')::integer,
      'review', count(*) filter (where is_unread and kind = 'review')::integer,
      'replacement', count(*) filter (where is_unread and kind = 'replacement')::integer,
      'exp_soon', count(*) filter (where is_unread and kind = 'exp_soon')::integer,
      'expired', count(*) filter (where is_unread and kind = 'expired')::integer,
      'notice', count(*) filter (where is_unread and kind in ('exp_soon', 'expired'))::integer
    )
  ) into result from keys;

  return result;
exception when others then
  if sqlstate = '42501' then return jsonb_build_object('status', 'not_permitted'); end if;
  raise exception 'priority_source_unavailable' using errcode = 'P0001';
end $function$;

REVOKE ALL ON FUNCTION public.read_priorities_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_priorities_summary(uuid) TO authenticated;
delete from supabase_migrations.schema_migrations where version = '20270330000100';
