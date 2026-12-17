-- TP-BG-14 / TP-BG-15: staff read of the facts the freeze and renewal writers bind to,
-- and client -> auth user resolution for account recovery.
create or replace function public.staff_subscription_state(p_workspace_id uuid, p_client_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.clients%rowtype;
  sub public.subscriptions%rowtype;
  version public.package_versions%rowtype;
  offer public.package_offers%rowtype;
  current_version public.package_versions%rowtype;
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  projected jsonb;
  freezes jsonb;
  renewal jsonb;
  activated boolean;
  freeze_revision integer;
  renewal_revision integer;
  extension integer;
  effective_end date;
begin
  -- Coaching wall and freeze capability (platform owner, workspace owner, trainer).
  if p_workspace_id is null or p_client_id is null
    or not app_private.f13_actor_preflight(p_workspace_id, 'coaching_work', false)
    or not app_private.f13_actor_preflight(p_workspace_id, 'manage_freeze', false) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  select * into c from public.clients
    where workspace_id = p_workspace_id and id = p_client_id and deletion_state = 'active';
  if not found then return jsonb_build_object('status', 'not_permitted'); end if;
  select s.* into sub from public.subscriptions s
    where s.workspace_id = p_workspace_id and s.client_id = p_client_id and s.kind = 'initial'
      and app_private.f19_resolve_subscription_id(s.workspace_id, s.id) = s.id
    order by s.created_at desc, s.id desc limit 1;
  if not found then return jsonb_build_object('status', 'ok', 'subscription', null); end if;

  activated := exists(select 1 from public.subscription_activations a
    where a.workspace_id = p_workspace_id and a.subscription_id = sub.id);
  projected := app_private.f13_project_entitlement(p_workspace_id, sub.id, today);
  effective_end := (projected->>'effective_end_exclusive')::date;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', f.id, 'applied_on', f.applied_on, 'duration_days', f.duration_days,
      'stopped_on', (select min(e.effective_on) from public.subscription_freeze_events e
        where e.workspace_id = f.workspace_id and e.subscription_id = f.subscription_id
          and e.freeze_id = f.id and e.kind = 'stop'),
      'removed', exists(select 1 from public.subscription_freeze_events e
        where e.workspace_id = f.workspace_id and e.subscription_id = f.subscription_id
          and e.freeze_id = f.id and e.kind = 'remove')
    ) order by f.recorded_at, f.id), '[]'::jsonb),
    coalesce(sum(app_private.f13_freeze_contribution(p_workspace_id, sub.id, f.id)), 0)::integer
    into freezes, extension
    from public.subscription_freezes f
    where f.workspace_id = p_workspace_id and f.subscription_id = sub.id;

  -- Same counts as subscription_freeze_operation / record_renewal expected_revision.
  select (select count(*) from public.subscription_freezes f
            where f.workspace_id = p_workspace_id and f.subscription_id = sub.id)
       + (select count(*) from public.subscription_freeze_events e
            where e.workspace_id = p_workspace_id and e.subscription_id = sub.id)
    into freeze_revision;
  select (select count(*) from public.subscription_renewals r
            where r.workspace_id = p_workspace_id and r.client_id = p_client_id
              and app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) = sub.id
              and app_private.f19_resolve_subscription_id(r.workspace_id, r.predecessor_subscription_id) = sub.id)
       + (select count(*) from public.subscription_upgrades u
            where u.workspace_id = p_workspace_id and u.client_id = p_client_id
              and app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id) = sub.id)
    into renewal_revision;

  -- Renewal offer: the client's current package, at the offer's current approved version.
  select v.* into version from public.package_versions v
    where v.workspace_id = p_workspace_id and v.id = coalesce((
      select x.package_version_id from (
        select r.package_version_id, r.recorded_at from public.subscription_renewals r
          where r.workspace_id = p_workspace_id
            and app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) = sub.id
        union all
        select u.package_version_id, u.recorded_at from public.subscription_upgrades u
          where u.workspace_id = p_workspace_id
            and app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id) = sub.id
      ) x order by x.recorded_at desc limit 1), sub.package_version_id);
  if activated and c.approval_state = 'approved' and c.deactivated_at is null
    and projected->>'status' <> 'refunded' then
    select * into offer from public.package_offers o
      where o.workspace_id = p_workspace_id and o.id = version.offer_id and o.available;
    if found then
      select * into current_version from public.package_versions v
        where v.workspace_id = p_workspace_id and v.id = offer.current_version_id
          and v.offer_id = offer.id;
      if found then
        renewal := jsonb_build_object(
          'offer_id', offer.id, 'name_en', current_version.name_en, 'name_ar', current_version.name_ar,
          'amount_minor', current_version.price_minor::text, 'currency', current_version.currency,
          'duration_days', current_version.duration_days,
          'installments_allowed', app_private.f13_actor_preflight(p_workspace_id, 'configure_installment_schedule', false));
      end if;
    end if;
  end if;

  return jsonb_build_object('status', 'ok', 'subscription', jsonb_build_object(
    'subscription_id', sub.id,
    'revision', freeze_revision,
    'renewal_revision', renewal_revision,
    'activated', activated,
    'status', projected->>'status',
    'today', today,
    'base_end_exclusive', effective_end - extension,
    'effective_end_exclusive', effective_end,
    'freezes', freezes,
    'renewal', renewal));
end $$;
alter function public.staff_subscription_state(uuid,uuid) owner to postgres;
revoke all on function public.staff_subscription_state(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.staff_subscription_state(uuid,uuid) to authenticated;

-- Returns the client's sign-in user id only to a caller who may issue its recovery link.
-- Denials and rate limits are recovery_link_guard's, identical for every unknown target.
create or replace function public.recovery_link_authorize_client(p_workspace_id uuid, p_client_id uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if not app_private.has_workspace_access(p_workspace_id, 'generate_recovery_link') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select c.auth_user_id into target from public.clients c
    where c.workspace_id = p_workspace_id and c.id = p_client_id and c.deletion_state = 'active';
  if target is null then raise exception 'not_permitted' using errcode = '42501'; end if;
  if app_private.recovery_link_guard(target) is distinct from p_workspace_id then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return target;
end $$;
alter function public.recovery_link_authorize_client(uuid,uuid) owner to postgres;
revoke all on function public.recovery_link_authorize_client(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.recovery_link_authorize_client(uuid,uuid) to authenticated;

-- Canonical 20261215010000 definition, restated: an interrupted auth-recovery test run
-- can leave its test_recovery_targets stub installed, which breaks every real recovery.
create or replace function app_private.recovery_target_workspace(target uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.workspace_id
  from public.clients as c
  where c.auth_user_id = target and c.deletion_state = 'active';
$$;
