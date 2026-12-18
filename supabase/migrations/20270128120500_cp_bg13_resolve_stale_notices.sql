-- CP-BG-13: preserve expiry notices as history, while marking them when an
-- F13 operation changes the date on which they were based.
alter table app_private.client_inbox_notices
  add column if not exists superseded_at timestamptz,
  add column if not exists superseded_by text;

do $$
begin
  if not exists (select 1 from pg_catalog.pg_constraint
    where conrelid = 'app_private.client_inbox_notices'::regclass
      and conname = 'client_inbox_notices_superseded_check') then
    alter table app_private.client_inbox_notices
      add constraint client_inbox_notices_superseded_check check (
        (superseded_at is null and superseded_by is null)
        or (superseded_at is not null and isfinite(superseded_at)
          and superseded_by in ('renewal', 'date_adjustment', 'freeze'))
      );
  end if;
end $$;

create or replace function app_private.f22_guard_client_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE'
    and app_private.retention_purge_context_allows(tg_relid, 'DELETE') then
    return old;
  end if;
  if tg_op = 'UPDATE' and (
    (old.read_at is null and new.read_at is not null
      and new.dismissed_at is not distinct from old.dismissed_at
      and new.superseded_at is not distinct from old.superseded_at
      and new.superseded_by is not distinct from old.superseded_by
      and (to_jsonb(new) - 'read_at') = (to_jsonb(old) - 'read_at'))
    or (old.dismissed_at is null and new.dismissed_at is not null
      and new.read_at is not distinct from old.read_at
      and new.superseded_at is not distinct from old.superseded_at
      and new.superseded_by is not distinct from old.superseded_by
      and (to_jsonb(new) - 'dismissed_at') = (to_jsonb(old) - 'dismissed_at'))
    or (old.superseded_at is null and new.superseded_at is not null
      and new.superseded_by in ('renewal', 'date_adjustment', 'freeze')
      and new.read_at is not distinct from old.read_at
      and new.dismissed_at is not distinct from old.dismissed_at
      and (to_jsonb(new) - 'superseded_at' - 'superseded_by')
        = (to_jsonb(old) - 'superseded_at' - 'superseded_by'))
  ) then
    return new;
  end if;
  raise exception 'client_notice_immutable' using errcode = '23514';
end $$;

create or replace function app_private.f22_resolve_stale_expiry_notices(
  p_workspace_id uuid, p_client_id uuid, p_subscription_id uuid, p_reason text
) returns integer
language plpgsql security definer set search_path = '' as $$
declare end_date text; changed integer;
begin
  if p_reason not in ('renewal', 'date_adjustment', 'freeze') then
    raise exception 'invalid_notice_supersession_reason' using errcode = '22023';
  end if;
  end_date := app_private.f22_subscription_core(p_workspace_id, p_client_id)
    ->> 'effective_end_exclusive';
  update app_private.client_inbox_notices n
  set superseded_at = clock_timestamp(), superseded_by = p_reason
  where n.workspace_id = p_workspace_id and n.client_id = p_client_id
    and n.source_key = p_subscription_id and n.superseded_at is null
    and n.notice_kind in (
      'subscription_expiring_t3', 'subscription_expiring_t3_short_lead',
      'subscription_expiring_t1', 'subscription_expired'
    )
    and n.source_revision is distinct from end_date;
  get diagnostics changed = row_count;
  return changed;
end $$;

create or replace function app_private.f22_supersede_after_f13_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ws uuid; cid uuid; sid uuid; reason text;
begin
  if tg_table_name = 'subscription_renewals' then
    ws := new.workspace_id; cid := new.client_id; sid := new.subscription_id;
    reason := 'renewal';
  elsif tg_table_name = 'subscription_manual_date_adjustments' then
    ws := new.workspace_id; cid := new.client_id; sid := new.subscription_id;
    reason := 'date_adjustment';
  elsif tg_table_name = 'subscription_freezes' then
    ws := new.workspace_id; sid := new.subscription_id; reason := 'freeze';
  elsif tg_table_name = 'subscription_freeze_events' then
    ws := new.workspace_id; sid := new.subscription_id; reason := 'freeze';
  else
    raise exception 'unexpected_f13_notice_source';
  end if;
  if cid is null then
    select s.client_id into cid from public.subscriptions s
      where s.workspace_id = ws and s.id = sid;
  end if;
  if cid is not null then
    perform app_private.f22_resolve_stale_expiry_notices(ws, cid, sid, reason);
  end if;
  return new;
end $$;

drop trigger if exists f22_notice_after_renewal on public.subscription_renewals;
create trigger f22_notice_after_renewal after insert on public.subscription_renewals
  for each row execute function app_private.f22_supersede_after_f13_change();
drop trigger if exists f22_notice_after_date_adjustment on public.subscription_manual_date_adjustments;
create trigger f22_notice_after_date_adjustment after insert on public.subscription_manual_date_adjustments
  for each row execute function app_private.f22_supersede_after_f13_change();
drop trigger if exists f22_notice_after_freeze on public.subscription_freezes;
create trigger f22_notice_after_freeze after insert on public.subscription_freezes
  for each row execute function app_private.f22_supersede_after_f13_change();
drop trigger if exists f22_notice_after_freeze_event on public.subscription_freeze_events;
create trigger f22_notice_after_freeze_event after insert on public.subscription_freeze_events
  for each row execute function app_private.f22_supersede_after_f13_change();

create or replace function public.read_client_notices(p_limit integer default 50, p_before timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare client_row record; notices jsonb;
begin
  select * into client_row from app_private.f22_portal_client();
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  if p_limit is null or p_limit < 1 or p_limit > 100
    or (p_before is not null and not isfinite(p_before)) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'notice_id', x.id, 'notice_kind', x.notice_kind,
      'created_at', x.created_at, 'read_at', x.read_at,
      'expiry_date', case when x.notice_kind in (
        'subscription_expiring_t3', 'subscription_expiring_t3_short_lead',
        'subscription_expiring_t1', 'subscription_expired'
      ) then x.source_revision::date else null end,
      'dismissed_at', x.dismissed_at,
      'superseded_at', x.superseded_at, 'superseded_by', x.superseded_by)
      order by x.created_at desc, x.id desc), '[]'::jsonb) into notices
  from (
    select n.id, n.notice_kind, n.created_at, n.read_at, n.source_revision,
      n.dismissed_at, n.superseded_at, n.superseded_by
    from app_private.client_inbox_notices n
    where n.workspace_id = client_row.workspace_id and n.client_id = client_row.client_id
      and n.dismissed_at is null
      and (p_before is null or n.created_at < p_before)
    order by n.created_at desc, n.id desc limit p_limit
  ) x;
  return jsonb_build_object('status', 'ok', 'notices', notices);
end $$;

alter function app_private.f22_guard_client_notice() owner to postgres;
alter function app_private.f22_resolve_stale_expiry_notices(uuid, uuid, uuid, text) owner to postgres;
alter function app_private.f22_supersede_after_f13_change() owner to postgres;
alter function public.read_client_notices(integer, timestamptz) owner to postgres;
revoke all on function app_private.f22_guard_client_notice(),
  app_private.f22_resolve_stale_expiry_notices(uuid, uuid, uuid, text),
  app_private.f22_supersede_after_f13_change() from public, anon, authenticated, service_role;
revoke all on function public.read_client_notices(integer, timestamptz) from public, anon, service_role;
grant execute on function public.read_client_notices(integer, timestamptz) to authenticated;
