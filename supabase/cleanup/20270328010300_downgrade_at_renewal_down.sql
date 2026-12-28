-- Takes 20270328010300 out. An intention that is still open would be forgotten without a word, so this refuses while there is one.
do $$ begin
  if exists (select 1 from app_private.subscription_downgrades where closed_at is null) then raise exception 'downgrades_are_planned' using errcode = '55000'; end if;
end $$;
drop trigger close_planned_downgrade on public.subscription_renewals;
drop trigger close_planned_downgrade on public.subscription_upgrades;
drop function public.po_plan_downgrade(jsonb);
drop function public.po_cancel_downgrade(uuid, uuid);
CREATE OR REPLACE FUNCTION public.staff_subscription_state(p_workspace_id uuid, p_client_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  renewal_options jsonb := '[]'::jsonb;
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

    select coalesce(jsonb_agg(jsonb_build_object(
        'offer_id', o.id,
        'name_en', cv.name_en,
        'name_ar', cv.name_ar,
        'amount_minor', cv.price_minor::text,
        'currency', cv.currency,
        'duration_days', cv.duration_days
      ) order by o.tier_rank, cv.duration_days, cv.name_en, o.id), '[]'::jsonb)
      into renewal_options
      from public.package_offers o
      join public.package_versions cv
        on cv.workspace_id = o.workspace_id
       and cv.id = o.current_version_id
       and cv.offer_id = o.id
      where o.workspace_id = p_workspace_id
        and o.available = true;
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
    'renewal', renewal,
    'renewal_options', renewal_options));
end $function$;
drop function app_private.close_subscription_downgrade();
drop function app_private.subscription_downgrade_now(uuid, uuid);
drop function app_private.subscription_last_version(uuid, uuid);
delete from app_private.retention_purge_allowlist where table_oid = 'app_private.subscription_downgrades'::regclass;
drop table app_private.subscription_downgrades;
drop function app_private.guard_subscription_downgrade();
notify pgrst, 'reload schema';
