-- Unsaved work kept in a browser is encrypted there. The key for it is made here, for one person and one place, and only
-- while that person may still save in that place. It is never stored in the browser. The secret behind the keys leaves
-- the database in no form, and goes with the account.
create table app_private.device_draft_secrets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  secret bytea not null check (octet_length(secret) = 32)
);
comment on table app_private.device_draft_secrets is
  'One random secret per account. Keys for unsaved work in a browser are derived from it. Read only by device_draft_key.';
alter table app_private.device_draft_secrets enable row level security;
revoke all on table app_private.device_draft_secrets from public, anon, authenticated, service_role;

-- The key for one place, as base64. The check is the one the save of that place makes. An account that is being deleted,
-- or has no staff role, has access to nothing here.
create function public.device_draft_key(p_kind text, p_workspace_id uuid default null, p_client_id uuid default null)
returns text
language plpgsql volatile security definer set search_path to '' as $$
declare
  actor uuid := auth.uid();
  own bytea;
  allowed boolean := false;
begin
  if actor is null then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_kind in ('nutrition_plan', 'workout_plan') then
    allowed := p_workspace_id is not null and p_client_id is not null
      and app_private.has_workspace_access(p_workspace_id, 'coaching_work')
      and exists (select 1 from public.clients c where c.workspace_id = p_workspace_id and c.id = p_client_id);
  elsif p_kind in ('nutrition_template', 'workout_template') then
    allowed := p_workspace_id is not null and p_client_id is null
      and app_private.has_workspace_access(p_workspace_id, 'coaching_work');
  elsif p_kind in ('release', 'tour') then
    allowed := p_workspace_id is null and p_client_id is null and app_private.is_platform_owner();
  end if;
  if allowed is not true then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  select s.secret into own from app_private.device_draft_secrets s where s.user_id = actor;
  if own is null then
    -- Two tabs may ask first at the same moment: one of them writes, both read the same one.
    insert into app_private.device_draft_secrets (user_id, secret)
      values (actor, extensions.gen_random_bytes(32)) on conflict (user_id) do nothing;
    select s.secret into strict own from app_private.device_draft_secrets s where s.user_id = actor;
  end if;

  return pg_catalog.encode(extensions.hmac(
    pg_catalog.convert_to(pg_catalog.concat_ws('|', 'lifter.draft.v1', p_kind,
      coalesce(p_workspace_id::text, '-'), coalesce(p_client_id::text, '-')), 'UTF8'), own, 'sha256'), 'base64');
end $$;
revoke all on function public.device_draft_key(text, uuid, uuid) from public, anon, service_role;
grant execute on function public.device_draft_key(text, uuid, uuid) to authenticated;

-- Where an older copy belongs, which says only the plan's or template's own id: its workspace and client, for somebody
-- who may work there. Null when it is not there any more, or not theirs.
create function public.device_draft_place(p_kind text, p_item_id uuid)
returns jsonb
language sql stable security definer set search_path to '' as $$
  select pg_catalog.jsonb_build_object('kind', f.kind, 'workspace', f.workspace_id, 'client', f.client_id)
  from (
    select r.plan_kind || '_plan' as kind, r.workspace_id, r.client_id
      from public.plan_roots r where r.id = p_item_id and r.plan_kind = p_kind
    union all
    select 'nutrition_template', t.workspace_id, null::uuid
      from public.nutrition_workspace_templates t where t.id = p_item_id and p_kind = 'nutrition'
  ) f
  where app_private.has_workspace_access(f.workspace_id, 'coaching_work')
  limit 1
$$;
revoke all on function public.device_draft_place(text, uuid) from public, anon, service_role;
grant execute on function public.device_draft_place(text, uuid) to authenticated;
