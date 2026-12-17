create or replace function public.client_portal_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  client_row record;
  summary jsonb;
  plans jsonb;
begin
  select c.workspace_id, c.client_id, cl.name
    into client_row
  from app_private.f22_portal_client() c
  join public.clients cl on cl.workspace_id=c.workspace_id and cl.id=c.client_id;
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  summary := app_private.f22_subscription_summary(client_row.workspace_id, client_row.client_id);
  if summary is null then return jsonb_build_object('status', 'invalid'); end if;
  if summary->>'status' is distinct from 'active' or coalesce((summary->>'overdue')::boolean, true) then
    return jsonb_build_object('status', 'restricted', 'displayName', nullif(split_part(btrim(client_row.name), ' ', 1), ''),
      'subscription', summary - 'subscription_id');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'plan_id', x.plan_id, 'plan_kind', x.plan_kind,
      'revision_number', x.revision_number, 'published_at', x.published_at)
      order by x.plan_kind, x.published_at desc, x.plan_id), '[]'::jsonb)
    into plans
  from (
    select distinct on (d.plan_id) d.plan_id, d.plan_kind, r.revision_number, r.published_at
    from public.plan_deliveries d
    join public.plan_revisions r
      on r.workspace_id = d.workspace_id and r.plan_id = d.plan_id and r.id = d.revision_id
    where d.workspace_id = client_row.workspace_id
      and d.client_id = client_row.client_id
      and app_private.f19_resolve_subscription_id(d.workspace_id, d.subscription_id)
        = (summary->>'subscription_id')::uuid
    order by d.plan_id, r.revision_number desc
  ) x;
  return jsonb_build_object('status', 'ok', 'displayName', nullif(split_part(btrim(client_row.name), ' ', 1), ''),
    'subscription', summary - 'subscription_id', 'plans', plans);
end $$;

create or replace function public.client_support_contact()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  client_row record;
  trainer_id uuid;
  trainer_name text;
begin
  select c.workspace_id, c.client_id into client_row from app_private.f22_portal_client() c;
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  trainer_id := app_private.current_assigned_trainer(client_row.workspace_id, client_row.client_id);
  if trainer_id is null then
    return jsonb_build_object('trainerDisplayName', null, 'telegramUsername', null, 'workspaceSupportUrl', null);
  end if;
  select p.display_name into trainer_name from public.staff_profiles p
  where p.user_id=trainer_id and p.role='trainer'::public.staff_role;
  return jsonb_build_object('trainerDisplayName', trainer_name, 'telegramUsername', null, 'workspaceSupportUrl', null);
end $$;

alter function public.client_portal_overview() owner to postgres;
alter function public.client_support_contact() owner to postgres;
revoke all on function public.client_support_contact() from public, anon, authenticated, service_role;
grant execute on function public.client_support_contact() to authenticated;
notify pgrst, 'reload schema';