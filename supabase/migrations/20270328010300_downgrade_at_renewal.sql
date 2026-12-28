-- A client moves to a smaller package at their next renewal (owner's decision, 2026-12-27: Now, a chosen date, or At next renewal).
--
-- Only the last one needs nothing that is still open: a renewal has always been recorded on any package that is on sale, at its price of that
-- day (013 FR-011, FR-039). So what is kept here is an intention and nothing more. It is no renewal, payment, refund, payout or point, it moves no
-- date, and it does nothing by itself: whoever records the renewal starts from the smaller package and can still choose another.
-- Now and a chosen date fall inside a term that is paid for. How much goes back and whether the end moves is not decided, so po_plan_downgrade
-- answers 'undecided' to them before it reads anything, whatever a page may send.
create table app_private.subscription_downgrades (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  client_id uuid not null,
  subscription_id uuid not null,
  package_offer_id uuid not null,
  -- What the owner was shown and agreed to. The renewal itself goes by the price of its own day.
  seen_version_id uuid not null,
  seen_price_minor bigint not null check (seen_price_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  created_by uuid not null references public.staff_profiles(user_id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  request_key uuid not null,
  request_hash bytea not null,
  closed_at timestamptz,
  closed_by uuid,
  closed_as text check (closed_as in ('cancelled', 'replaced', 'renewed', 'renewed_other', 'upgraded')),
  unique (created_by, request_key),
  check ((closed_at is null) = (closed_as is null)),
  foreign key (workspace_id, subscription_id, client_id) references public.subscriptions(workspace_id, id, client_id) on delete restrict,
  foreign key (workspace_id, seen_version_id, package_offer_id) references public.package_versions(workspace_id, id, offer_id) on delete restrict
);
create unique index subscription_downgrades_one_open on app_private.subscription_downgrades(workspace_id, subscription_id) where closed_at is null;
comment on table app_private.subscription_downgrades is 'Agreed: the next renewal is on a smaller package. An intention, never a payment or a date.';
alter table app_private.subscription_downgrades owner to postgres;
revoke all on app_private.subscription_downgrades from public, anon, authenticated, service_role;
alter table app_private.subscription_downgrades enable row level security;
alter table app_private.subscription_downgrades force row level security;
insert into app_private.retention_purge_allowlist(table_oid, can_delete, can_update, traverse)
  values ('app_private.subscription_downgrades'::regclass, true, false, true);

create function app_private.guard_subscription_downgrade()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and app_private.retention_purge_context_allows(tg_relid, 'DELETE') then return old; end if;
  -- It is closed once, and nothing else about it ever changes.
  if tg_op = 'UPDATE' and old.closed_at is null and new.closed_at is not null
    and to_jsonb(new) - 'closed_at' - 'closed_by' - 'closed_as' = to_jsonb(old) - 'closed_at' - 'closed_by' - 'closed_as' then return new; end if;
  raise exception 'immutable_subscription_downgrade' using errcode = '23514';
end $$;
create trigger subscription_downgrades_guard before update or delete on app_private.subscription_downgrades
  for each row execute function app_private.guard_subscription_downgrade();
create trigger subscription_downgrades_no_truncate before truncate on app_private.subscription_downgrades
  for each statement execute function app_private.forbid_delete();

-- What they are on: the last terms written for them, as the renewal starts from them.
create function app_private.subscription_last_version(ws uuid, sid uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce((select x.package_version_id from (
      select r.package_version_id, r.recorded_at from public.subscription_renewals r where r.workspace_id = ws and app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) = sid
      union all
      select u.package_version_id, u.recorded_at from public.subscription_upgrades u where u.workspace_id = ws and app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id) = sid
    ) x order by x.recorded_at desc limit 1), (select s.package_version_id from public.subscriptions s where s.workspace_id = ws and s.id = sid))
$$;

-- The open one as it stands today: `ready`; `price`, the smaller package costs something else now; `higher`, it is not the smaller one any more;
-- `gone`, not on sale. The last two are never started from.
create function app_private.subscription_downgrade_now(ws uuid, sid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'offer_id', d.package_offer_id, 'name_en', v.name_en, 'name_ar', v.name_ar, 'amount_minor', v.price_minor::text, 'currency', v.currency,
    'duration_days', v.duration_days, 'seen_minor', d.seen_price_minor::text, 'at', d.created_at,
    'state', case when not o.available or v.currency <> d.currency then 'gone' when v.price_minor >= b.price_minor then 'higher'
      when v.price_minor <> d.seen_price_minor or v.duration_days <> s.duration_days then 'price' else 'ready' end)
  from app_private.subscription_downgrades d
  join public.package_offers o on o.workspace_id = d.workspace_id and o.id = d.package_offer_id
  join public.package_versions v on v.workspace_id = o.workspace_id and v.id = o.current_version_id
  join public.package_versions s on s.workspace_id = d.workspace_id and s.id = d.seen_version_id
  join public.package_versions b on b.workspace_id = d.workspace_id and b.id = app_private.subscription_last_version(ws, sid)
  where d.workspace_id = ws and d.subscription_id = sid and d.closed_at is null
$$;

-- A renewal or an upgrade answers the question, so the intention is over, in the same transaction.
create function app_private.close_subscription_downgrade()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update app_private.subscription_downgrades d set closed_at = clock_timestamp(), closed_by = auth.uid(),
    closed_as = case when tg_table_name = 'subscription_upgrades' then 'upgraded' when d.package_offer_id = new.package_offer_id then 'renewed' else 'renewed_other' end
    where d.workspace_id = new.workspace_id and d.subscription_id = app_private.f19_resolve_subscription_id(new.workspace_id, new.subscription_id) and d.closed_at is null;
  return new;
end $$;
create trigger close_planned_downgrade after insert on public.subscription_renewals for each row execute function app_private.close_subscription_downgrade();
create trigger close_planned_downgrade after insert on public.subscription_upgrades for each row execute function app_private.close_subscription_downgrade();

create function public.po_plan_downgrade(p_plan jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ws uuid; cid uuid; sid uuid; offer uuid; key uuid; hash bytea; c public.clients%rowtype; s public.subscriptions%rowtype;
  o public.package_offers%rowtype; v public.package_versions%rowtype; b public.package_versions%rowtype; d app_private.subscription_downgrades%rowtype; state text; rev integer; made uuid;
  one constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  if jsonb_typeof(p_plan) is distinct from 'object' then return jsonb_build_object('status', 'invalid_input'); end if;
  -- Money already paid would have to go back, and nobody has decided how much, from when, or until when.
  if p_plan ->> 'when' in ('now', 'date') then return jsonb_build_object('status', 'undecided'); end if;
  if p_plan ->> 'when' is distinct from 'renewal' or coalesce(p_plan ->> 'ws', '') !~* one or coalesce(p_plan ->> 'client', '') !~* one or coalesce(p_plan ->> 'sub', '') !~* one
    or coalesce(p_plan ->> 'offer', '') !~* one or coalesce(p_plan ->> 'key', '') !~* one or coalesce(p_plan ->> 'price', '') !~ '^[1-9][0-9]{0,17}$'
    or coalesce(p_plan ->> 'rev', '') !~ '^(0|[1-9][0-9]{0,8})$' or coalesce(p_plan ->> 'cur', '') !~ '^[A-Z]{3}$' then return jsonb_build_object('status', 'invalid_input'); end if;
  ws := (p_plan ->> 'ws')::uuid; cid := (p_plan ->> 'client')::uuid; sid := (p_plan ->> 'sub')::uuid; offer := (p_plan ->> 'offer')::uuid; key := (p_plan ->> 'key')::uuid;
  hash := extensions.digest(convert_to(jsonb_build_array(ws, cid, sid, offer, p_plan ->> 'price', p_plan ->> 'cur', p_plan ->> 'rev')::text, 'UTF8'), 'sha256');
  -- The order every other change of a subscription takes, so a renewal, an upgrade or a refund at the same moment is seen.
  select * into c from public.clients x where x.workspace_id = ws and x.id = cid for update;
  if not found then return jsonb_build_object('status', 'invalid_input'); end if;
  select * into s from public.subscriptions x where x.workspace_id = ws and x.client_id = cid and x.id = sid and x.kind = 'initial' for update;
  if not found then return jsonb_build_object('status', 'invalid_input'); end if;
  select * into d from app_private.subscription_downgrades x where x.created_by = auth.uid() and x.request_key = key;
  if found then return case when d.request_hash = hash then jsonb_build_object('status', 'ok', 'id', d.id) else jsonb_build_object('status', 'key_conflict') end; end if;
  if c.deactivated_at is not null or c.approval_state <> 'approved' or c.deletion_state <> 'active' then return jsonb_build_object('status', 'closed'); end if;
  state := app_private.f13_project_entitlement(ws, sid, (clock_timestamp() at time zone 'Africa/Cairo')::date) ->> 'status';
  if state not in ('active', 'frozen') then return jsonb_build_object('status', case state when 'expired' then 'expired' when 'refunded' then 'closed' else 'waits' end); end if;
  select (select count(*) from public.subscription_renewals x where x.workspace_id = ws and x.subscription_id = sid) + (select count(*) from public.subscription_upgrades x where x.workspace_id = ws and x.subscription_id = sid) into rev;
  select * into o from public.package_offers x where x.workspace_id = ws and x.id = offer for share;
  select * into v from public.package_versions x where x.workspace_id = ws and x.id = o.current_version_id and x.offer_id = offer;
  select * into strict b from public.package_versions x where x.workspace_id = ws and x.id = app_private.subscription_last_version(ws, sid);
  if rev <> (p_plan ->> 'rev')::integer or v.id is null or not o.available or v.price_minor::text <> p_plan ->> 'price' or v.currency <> p_plan ->> 'cur' then return jsonb_build_object('status', 'changed'); end if;
  if v.currency <> b.currency or v.price_minor >= b.price_minor or v.offer_id = b.offer_id then return jsonb_build_object('status', 'not_lower'); end if;
  update app_private.subscription_downgrades x set closed_at = clock_timestamp(), closed_by = auth.uid(), closed_as = 'replaced' where x.workspace_id = ws and x.subscription_id = sid and x.closed_at is null;
  insert into app_private.subscription_downgrades(workspace_id, client_id, subscription_id, package_offer_id, seen_version_id, seen_price_minor, currency, created_by, request_key, request_hash)
    values (ws, cid, sid, offer, v.id, v.price_minor, v.currency, auth.uid(), key, hash) returning id into made;
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (auth.uid(), 'subscription.downgrade_planned', 'subscription_downgrades', made, ws, jsonb_build_object('client_id', cid, 'subscription_id', sid, 'package_version_id', v.id, 'price_minor', v.price_minor::text, 'currency', v.currency));
  return jsonb_build_object('status', 'ok', 'id', made);
end $$;

create function public.po_cancel_downgrade(p_workspace_id uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d app_private.subscription_downgrades%rowtype;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then raise exception 'not_permitted' using errcode = '42501'; end if;
  select * into d from app_private.subscription_downgrades x where x.workspace_id = p_workspace_id and x.id = p_id for update;
  if not found then return jsonb_build_object('status', 'invalid_input'); end if;
  -- Pressed twice, or by two people: it is cancelled either way. Used or replaced meanwhile is another matter.
  if d.closed_at is not null then return jsonb_build_object('status', case d.closed_as when 'cancelled' then 'ok' else 'changed' end); end if;
  update app_private.subscription_downgrades x set closed_at = clock_timestamp(), closed_by = auth.uid(), closed_as = 'cancelled' where x.id = d.id;
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (auth.uid(), 'subscription.downgrade_cancelled', 'subscription_downgrades', d.id, d.workspace_id, jsonb_build_object('client_id', d.client_id, 'subscription_id', d.subscription_id));
  return jsonb_build_object('status', 'ok');
end $$;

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
  planned jsonb;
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

    -- The next renewal was agreed to be on a smaller package: whoever records it starts from that one, at the price it has now.
    planned := app_private.subscription_downgrade_now(p_workspace_id, sub.id);
    if planned ->> 'state' in ('ready', 'price') then
      renewal := jsonb_build_object('offer_id', planned -> 'offer_id', 'name_en', planned -> 'name_en', 'name_ar', planned -> 'name_ar',
        'amount_minor', planned -> 'amount_minor', 'currency', planned -> 'currency', 'duration_days', planned -> 'duration_days',
        'installments_allowed', app_private.f13_actor_preflight(p_workspace_id, 'configure_installment_schedule', false), 'planned', true);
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
    'renewal', renewal,
    'renewal_options', renewal_options, 'planned', planned));
end $function$;

do $$ declare f text; begin
  foreach f in array array['app_private.guard_subscription_downgrade()', 'app_private.subscription_last_version(uuid, uuid)', 'app_private.subscription_downgrade_now(uuid, uuid)', 'app_private.close_subscription_downgrade()'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  foreach f in array array['public.po_plan_downgrade(jsonb)', 'public.po_cancel_downgrade(uuid, uuid)'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
