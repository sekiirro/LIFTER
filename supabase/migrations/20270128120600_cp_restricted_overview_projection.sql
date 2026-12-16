create or replace function public.client_portal_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  client_row record;
  summary jsonb;
  plans jsonb;
  milestones jsonb;
  subscription_details jsonb;
  v_subscription_id uuid;
begin
  select c.workspace_id, c.client_id, cl.name
    into client_row
  from app_private.f22_portal_client() c
  join public.clients cl on cl.workspace_id=c.workspace_id and cl.id=c.client_id;
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  summary := app_private.f22_subscription_summary(client_row.workspace_id, client_row.client_id);
  if summary is null then return jsonb_build_object('status', 'invalid'); end if;
  v_subscription_id := (summary->>'subscription_id')::uuid;

  select jsonb_build_object(
      'startDate', (a.activated_at at time zone 'Africa/Cairo')::date,
      'packageName', pv.name_en,
      'freezeUntil', (
        select max(f.applied_on + app_private.f13_freeze_contribution(
          s.workspace_id, s.id, f.id) - 1)
        from public.subscription_freezes f
        where f.workspace_id=s.workspace_id and f.subscription_id=s.id
          and app_private.f13_freeze_contribution(s.workspace_id, s.id, f.id) > 0
          and (statement_timestamp() at time zone 'Africa/Cairo')::date >= f.applied_on
          and (statement_timestamp() at time zone 'Africa/Cairo')::date <
            f.applied_on + app_private.f13_freeze_contribution(s.workspace_id, s.id, f.id)
      ))
    into subscription_details
  from public.subscriptions s
  left join public.subscription_activations a
    on a.workspace_id=s.workspace_id and a.subscription_id=s.id
  join public.package_versions pv
    on pv.workspace_id=s.workspace_id and pv.id=s.package_version_id
  where s.workspace_id=client_row.workspace_id
    and s.id=(summary->>'subscription_id')::uuid;

  summary := (summary - 'subscription_id') || coalesce(subscription_details, '{}'::jsonb);
  if summary->>'status' is distinct from 'active' or coalesce((summary->>'overdue')::boolean, true) then
    return jsonb_build_object('status', 'restricted',
      'subscription', jsonb_build_object('status', summary->'status',
        'effective_end_exclusive', summary->'effective_end_exclusive',
        'overdue', summary->'overdue'));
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
        = v_subscription_id
    order by d.plan_id, r.revision_number desc
  ) x;
  select coalesce(jsonb_object_agg(m.kind, jsonb_build_object('value', m.value, 'seenAt', m.seen_at)), '{}'::jsonb)
    into milestones from app_private.client_milestones m where m.client_id = client_row.client_id;
  return jsonb_build_object('status', 'ok', 'displayName', nullif(split_part(btrim(client_row.name), ' ', 1), ''),
    'subscription', summary, 'plans', plans, 'milestones', milestones);
end $$;

alter function public.client_portal_overview() owner to postgres;
revoke all on function public.client_portal_overview() from public, anon, service_role;
grant execute on function public.client_portal_overview() to authenticated;
notify pgrst, 'reload schema';
